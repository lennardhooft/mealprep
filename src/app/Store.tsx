import { createContext, useCallback, useContext, useEffect, useMemo, useRef, useState, type ReactNode } from 'react';
import * as db from '../lib/db';
import type { Dataset } from '../lib/db';
import * as offline from '../lib/offline';
import type { QueuedOp } from '../lib/offline';
import { useSession } from './AppData';
import type { IngredientRow, MealIngredientRow, MealRow, MealStepRow } from '../lib/database.types';
import {
  bestBefore,
  freezerStatus,
  macrosPerPortion,
  portionsLeft,
  todayISO,
  STATUS_ORDER,
  type FreezerStatus,
  type IngredientLookup,
  type IngredientValues,
  type Macros,
  type RecipeLine,
} from '../lib/calc';

export interface MealView {
  meal: MealRow;
  lines: MealIngredientRow[];
  recipe: RecipeLine[];
  steps: MealStepRow[];
  perPortion: Macros;
  /** Porties in de vriezer (alles wat er nog ligt, ook over datum). */
  inFreezer: number;
  /** Slechtste status van de batches die nog porties hebben. */
  freezerStatus: FreezerStatus | null;
  lastEaten: string | null;
  /** Namen van de ingrediënten, voor zoeken. */
  ingredientNames: string;
}

interface Store {
  data: Dataset;
  ing: IngredientLookup;
  ingredientById: Map<string, IngredientRow>;
  meals: MealView[];
  mealById: Map<string, MealView>;
  today: string;
  refresh: () => Promise<void>;
  /** Lokaal bijwerken zonder te herladen (bv. na een bewaard ingrediënt). */
  patch: (fn: (d: Dataset) => Dataset) => void;
  loadedAt: number;
  /** Is er verbinding met de database? */
  online: boolean;
  /** Toont de app een kopie van dit toestel (nog niet bijgewerkt)? */
  fromCache: boolean;
  /** Wat offline gebeurde en nog verstuurd moet worden. */
  pending: number;
  /** Proberen te versturen; lukt het niet door het netwerk, dan in de wachtrij. Geeft 'sent' of 'queued'. */
  runOrQueue: (op: QueuedOp) => Promise<'sent' | 'queued'>;
  /** Rechtstreeks in de wachtrij zetten (na een netwerkfout). */
  enqueue: (op: QueuedOp) => Promise<void>;
  /** Een wachtende actie schrappen (bv. "Maak ongedaan" op iets dat nog niet verstuurd is). */
  dropQueued: (opId: string) => Promise<void>;
}

const Ctx = createContext<Store | null>(null);

export function useStore(): Store {
  const v = useContext(Ctx);
  if (!v) throw new Error('useStore buiten StoreProvider');
  return v;
}

export type StoreState = { status: 'loading' } | { status: 'error'; error: string } | { status: 'ready' };

const toValues = (i: IngredientRow): IngredientValues => ({
  id: i.id,
  kcal: Number(i.kcal),
  protein: Number(i.protein),
  fat: Number(i.fat),
  carbs: Number(i.carbs),
  gramsPerPiece: i.grams_per_piece,
});

export function StoreProvider({ children, fallback }: { children: ReactNode; fallback: (s: StoreState, retry: () => void) => ReactNode }) {
  const { session } = useSession();
  const uid = session?.user.id ?? 'anon';
  const k = useMemo(() => offline.keys(uid), [uid]);
  const [state, setState] = useState<StoreState>({ status: 'loading' });
  // base = laatste kopie uit de database; queue = wat offline gebeurde. Wat je ziet = base + queue.
  const [base, setBase] = useState<Dataset | null>(null);
  const [queue, setQueue] = useState<QueuedOp[]>([]);
  const [loadedAt, setLoadedAt] = useState(0);
  const [online, setOnline] = useState(typeof navigator === 'undefined' ? true : navigator.onLine);
  const [fromCache, setFromCache] = useState(false);
  const loading = useRef<Promise<void> | null>(null);
  const queueRef = useRef<QueuedOp[]>([]);

  const saveQueue = useCallback(
    async (q: QueuedOp[]) => {
      queueRef.current = q;
      setQueue(q);
      await offline.setItem(k.queue, q);
    },
    [k],
  );

  /** Wachtrij versturen, in volgorde. Stopt bij een netwerkfout; andere fouten worden overgeslagen. */
  const flush = useCallback(async (): Promise<string[]> => {
    const problems: string[] = [];
    let q = [...queueRef.current];
    while (q.length) {
      const op = q[0];
      try {
        if (op.kind === 'eat') await db.markEaten(op.input);
        else await db.updateShoppingItem(op.itemId, op.patch);
      } catch (e) {
        if (offline.isNetworkError(e)) break;
        problems.push((e as Error).message);
      }
      q = q.slice(1);
      await saveQueue(q);
    }
    return problems;
  }, [saveQueue]);

  const refresh = useCallback(async () => {
    if (loading.current) return loading.current;
    loading.current = (async () => {
      try {
        if (queueRef.current.length) await flush();
        const d = await db.loadDataset();
        setBase(d);
        setLoadedAt(Date.now());
        setFromCache(false);
        setOnline(true);
        setState({ status: 'ready' });
        void offline.setItem(k.base, d);
        void offline.setItem(k.at, Date.now());
      } catch (e) {
        if (offline.isNetworkError(e)) setOnline(false);
        setState((s) => (s.status === 'ready' ? s : { status: 'error', error: (e as Error).message }));
        throw e;
      } finally {
        loading.current = null;
      }
    })();
    return loading.current;
  }, [flush, k]);

  // Eerst de kopie van dit toestel tonen (snel, ook offline), dan bijwerken uit de database.
  useEffect(() => {
    let alive = true;
    (async () => {
      const [cached, q, at] = await Promise.all([offline.getItem<Dataset>(k.base), offline.getItem<QueuedOp[]>(k.queue), offline.getItem<number>(k.at)]);
      if (!alive) return;
      queueRef.current = q ?? [];
      setQueue(q ?? []);
      if (cached) {
        setBase(cached);
        setLoadedAt(at ?? 0);
        setFromCache(true);
        setState({ status: 'ready' });
      }
      refresh().catch(() => {});
    })();
    return () => {
      alive = false;
    };
  }, [k, refresh]);

  // Terug in de app na een tijdje, of terug online: bijwerken (en de wachtrij versturen).
  useEffect(() => {
    const onVisible = () => {
      if (document.visibilityState === 'visible' && Date.now() - loadedAt > 60_000) refresh().catch(() => {});
    };
    const onOnline = () => {
      setOnline(true);
      refresh().catch(() => {});
    };
    const onOffline = () => setOnline(false);
    document.addEventListener('visibilitychange', onVisible);
    window.addEventListener('online', onOnline);
    window.addEventListener('offline', onOffline);
    return () => {
      document.removeEventListener('visibilitychange', onVisible);
      window.removeEventListener('online', onOnline);
      window.removeEventListener('offline', onOffline);
    };
  }, [refresh, loadedAt]);

  const runOrQueue = useCallback(
    async (op: QueuedOp): Promise<'sent' | 'queued'> => {
      if (navigator.onLine !== false && !queueRef.current.length) {
        try {
          if (op.kind === 'eat') await db.markEaten(op.input);
          else await db.updateShoppingItem(op.itemId, op.patch);
          return 'sent';
        } catch (e) {
          if (!offline.isNetworkError(e)) throw e;
          setOnline(false);
        }
      }
      await saveQueue([...queueRef.current, op]);
      return 'queued';
    },
    [saveQueue],
  );

  const enqueue = useCallback(async (op: QueuedOp) => saveQueue([...queueRef.current, op]), [saveQueue]);

  const dropQueued = useCallback(async (opId: string) => saveQueue(queueRef.current.filter((o) => o.id !== opId)), [saveQueue]);

  const data = useMemo(() => (base ? offline.applyQueue(base, queue) : null), [base, queue]);

  const value = useMemo<Store | null>(() => {
    if (!data) return null;
    const today = todayISO();
    const ingredientById = new Map(data.ingredients.map((i) => [i.id, i]));
    const values = new Map(data.ingredients.map((i) => [i.id, toValues(i)]));
    const ing: IngredientLookup = (id) => values.get(id);
    const linesBy = groupBy(data.lines, (l) => l.meal_id);
    const stepsBy = groupBy(data.steps, (s) => s.meal_id);
    const batchesBy = groupBy(data.batches, (b) => b.meal_id);
    const lastEaten = new Map<string, string>();
    for (const e of data.eaten) if (!lastEaten.has(e.meal_id) || lastEaten.get(e.meal_id)! < e.eaten_on) lastEaten.set(e.meal_id, e.eaten_on);

    const meals: MealView[] = data.meals.map((meal) => {
      const lines = (linesBy.get(meal.id) ?? []).sort((a, b) => a.position - b.position);
      const recipe: RecipeLine[] = lines.map((l) => ({ ingredientId: l.ingredient_id, amountG: Number(l.amount_g), basis: l.basis, measure: l.measure }));
      const batches = batchesBy.get(meal.id) ?? [];
      let inFreezer = 0;
      let worst: FreezerStatus | null = null;
      for (const b of batches) {
        const left = portionsLeft(b);
        if (left <= 0) continue;
        inFreezer += left;
        const st = freezerStatus(bestBefore(b.frozen_on, meal.shelf_life_months), today, left);
        if (worst == null || STATUS_ORDER[st] < STATUS_ORDER[worst]) worst = st;
      }
      return {
        meal,
        lines,
        recipe,
        steps: (stepsBy.get(meal.id) ?? []).sort((a, b) => a.position - b.position),
        perPortion: macrosPerPortion(recipe, ing, Number(meal.portions_per_batch)),
        inFreezer,
        freezerStatus: worst,
        lastEaten: lastEaten.get(meal.id) ?? null,
        ingredientNames: lines.map((l) => ingredientById.get(l.ingredient_id)?.name ?? '').join(' ').toLowerCase(),
      };
    });

    return {
      data,
      ing,
      ingredientById,
      meals,
      mealById: new Map(meals.map((m) => [m.meal.id, m])),
      today,
      refresh,
      patch: (fn) =>
        setBase((d) => {
          const next = d ? fn(d) : d;
          if (next) void offline.setItem(k.base, next);
          return next;
        }),
      loadedAt,
      online,
      fromCache,
      pending: queue.length,
      runOrQueue,
      enqueue,
      dropQueued,
    };
  }, [data, refresh, loadedAt, online, fromCache, queue.length, runOrQueue, enqueue, dropQueued, k]);

  if (state.status !== 'ready' || !value) {
    return (
      <>
        {fallback(state, () => {
          setState({ status: 'loading' });
          refresh().catch(() => {});
        })}
      </>
    );
  }
  return <Ctx.Provider value={value}>{children}</Ctx.Provider>;
}

function groupBy<T>(rows: T[], key: (r: T) => string): Map<string, T[]> {
  const m = new Map<string, T[]>();
  for (const r of rows) {
    const k = key(r);
    const list = m.get(k);
    if (list) list.push(r);
    else m.set(k, [r]);
  }
  return m;
}
