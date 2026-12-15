import { createContext, useCallback, useContext, useEffect, useMemo, useRef, useState, type ReactNode } from 'react';
import * as db from '../lib/db';
import type { Dataset } from '../lib/db';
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
  const [state, setState] = useState<StoreState>({ status: 'loading' });
  const [data, setData] = useState<Dataset | null>(null);
  const [loadedAt, setLoadedAt] = useState(0);
  const loading = useRef<Promise<void> | null>(null);

  const refresh = useCallback(async () => {
    if (loading.current) return loading.current;
    loading.current = (async () => {
      try {
        const d = await db.loadDataset();
        setData(d);
        setLoadedAt(Date.now());
        setState({ status: 'ready' });
      } catch (e) {
        setState((s) => (s.status === 'ready' ? s : { status: 'error', error: (e as Error).message }));
        throw e;
      } finally {
        loading.current = null;
      }
    })();
    return loading.current;
  }, []);

  useEffect(() => {
    refresh().catch(() => {});
  }, [refresh]);

  // Terug in de app na een tijdje: gegevens bijwerken.
  useEffect(() => {
    const on = () => {
      if (document.visibilityState === 'visible' && Date.now() - loadedAt > 60_000) refresh().catch(() => {});
    };
    document.addEventListener('visibilitychange', on);
    return () => document.removeEventListener('visibilitychange', on);
  }, [refresh, loadedAt]);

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
      patch: (fn) => setData((d) => (d ? fn(d) : d)),
      loadedAt,
    };
  }, [data, refresh, loadedAt]);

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
