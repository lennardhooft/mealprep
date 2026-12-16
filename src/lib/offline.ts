// Offline: een kopie van je gegevens op dit toestel (IndexedDB) en een wachtrij voor wat je offline afvinkt.
// Alleen "Opgegeten" en vinkjes op de boodschappenlijst kunnen offline; die zijn veilig om later te versturen
// (Opgegeten draagt een eigen id, zodat de database hem nooit dubbel telt).
import { pickBatchToEat } from './calc';
import type { Dataset, EatInput, EatenLite } from './db';
import type { ShoppingItemRow } from './database.types';

export type QueuedOp =
  | { kind: 'eat'; id: string; at: number; input: EatInput }
  | { kind: 'shop'; id: string; at: number; itemId: string; patch: Partial<Pick<ShoppingItemRow, 'checked' | 'in_house'>> };

const DB_NAME = 'mealprep';
const STORE = 'kv';

function open(): Promise<IDBDatabase> {
  return new Promise((resolve, reject) => {
    const req = indexedDB.open(DB_NAME, 1);
    req.onupgradeneeded = () => req.result.createObjectStore(STORE);
    req.onsuccess = () => resolve(req.result);
    req.onerror = () => reject(req.error);
  });
}

async function tx<T>(mode: IDBTransactionMode, fn: (s: IDBObjectStore) => IDBRequest<T> | void): Promise<T | undefined> {
  try {
    const db = await open();
    return await new Promise<T | undefined>((resolve, reject) => {
      const t = db.transaction(STORE, mode);
      const req = fn(t.objectStore(STORE));
      t.oncomplete = () => resolve(req ? (req.result as T) : undefined);
      t.onerror = () => reject(t.error);
    });
  } catch {
    // Privémodus of geen opslag: dan werkt de app gewoon zonder offline kopie.
    return undefined;
  }
}

export const getItem = <T>(key: string) => tx<T>('readonly', (s) => s.get(key) as IDBRequest<T>);
export const setItem = (key: string, value: unknown) => tx('readwrite', (s) => void s.put(value, key));
export const clearAll = () => tx('readwrite', (s) => void s.clear());

export const keys = (uid: string) => ({ base: `base:${uid}`, at: `at:${uid}`, queue: `queue:${uid}`, basics: `basics:${uid}` });

/** Is dit een netwerkfout (offline of Supabase onbereikbaar)? Dan zetten we het in de wachtrij. */
export function isNetworkError(e: unknown): boolean {
  const kind = (e as { kind?: string })?.kind;
  return kind === 'offline' || kind === 'unreachable' || (typeof navigator !== 'undefined' && navigator.onLine === false);
}

/** Wat je in de wachtrij zette, meteen tonen bovenop de laatste kopie uit de database. */
export function applyQueue(base: Dataset, queue: QueuedOp[]): Dataset {
  if (!queue.length) return base;
  let d: Dataset = { ...base, eaten: [...base.eaten], batches: [...base.batches], plan: [...base.plan], items: [...base.items] };
  for (const op of queue) {
    if (op.kind === 'shop') {
      d.items = d.items.map((i) => (i.id === op.itemId ? { ...i, ...op.patch } : i));
      continue;
    }
    const i = op.input;
    let batchId: string | null = null;
    if (i.fromFreezer) {
      const meal = d.meals.find((m) => m.id === i.mealId);
      const pick = pickBatchToEat(
        d.batches
          .filter((b) => b.meal_id === i.mealId)
          .map((b) => ({ id: b.id, mealId: b.meal_id, frozenOn: b.frozen_on, count: b.count, eaten: b.eaten, discarded: b.discarded })),
        meal?.shelf_life_months,
        i.on,
        i.portions,
      );
      if (pick) {
        batchId = pick.id;
        const need = Math.ceil(i.portions);
        d.batches = d.batches.map((b) => (b.id === pick.id ? { ...b, eaten: b.eaten + need } : b));
      }
    }
    const log: EatenLite = {
      id: localLogId(op.id),
      meal_id: i.mealId,
      eaten_on: i.on,
      portions: i.portions,
      kcal: i.kcal,
      protein: i.protein,
      freezer_batch_id: batchId,
      plan_entry_id: i.planEntryId ?? null,
    };
    d.eaten = [log, ...d.eaten];
    if (i.planEntryId) d.plan = d.plan.map((p) => (p.id === i.planEntryId ? { ...p, eaten: true } : p));
  }
  return d;
}

export const localLogId = (opId: string) => `local-${opId}`;
export const isLocalLog = (id: string) => id.startsWith('local-');
export const opIdOfLocalLog = (id: string) => id.slice('local-'.length);
