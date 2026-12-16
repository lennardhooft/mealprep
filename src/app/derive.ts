// Afgeleide cijfers per dag, gedeeld door Vandaag en Week. De rekenregels zelf staan in lib/calc.ts.
import { addMacros, scaleMacros, ZERO, type Macros } from '../lib/calc';
import type { Moment, PlanEntryRow, PlanExtraRow } from '../lib/database.types';
import type { EatenLite } from '../lib/db';
import type { MealView } from './Store';

export const MOMENTS: Moment[] = ['ontbijt', 'lunch', 'avondeten', 'snack'];

export interface DayEntry {
  entry: PlanEntryRow;
  view: MealView | undefined;
  /** Macro's van deze geplande portie(s): bij gegeten de kopie van dat moment, anders het huidige recept. */
  macros: Macros;
  log: EatenLite | undefined;
}

export interface DayData {
  day: string;
  entries: DayEntry[];
  extras: PlanExtraRow[];
  /** Gegeten zonder planning (bv. "Opgegeten" in de vriezer). */
  loose: EatenLite[];
  eaten: Macros;
  planned: Macros;
  total: Macros;
}

const fromLog = (l: EatenLite): Macros => ({ kcal: Number(l.kcal), protein: Number(l.protein), fat: 0, carbs: 0 });

export function buildDay(
  day: string,
  plan: PlanEntryRow[],
  extras: PlanExtraRow[],
  eaten: EatenLite[],
  mealById: Map<string, MealView>,
): DayData {
  const logsByEntry = new Map<string, EatenLite>();
  for (const l of eaten) if (l.plan_entry_id) logsByEntry.set(l.plan_entry_id, l);
  const entries: DayEntry[] = plan
    .filter((e) => e.day === day)
    .sort((a, b) => MOMENTS.indexOf(a.moment) - MOMENTS.indexOf(b.moment) || a.position - b.position)
    .map((entry) => {
      const view = mealById.get(entry.meal_id);
      const log = entry.eaten ? logsByEntry.get(entry.id) : undefined;
      const macros = log ? fromLog(log) : view ? scaleMacros(view.perPortion, Number(entry.portions)) : { ...ZERO };
      return { entry, view, macros, log };
    });
  const dayExtras = extras.filter((x) => x.day === day);
  const loose = eaten.filter((l) => l.eaten_on === day && !l.plan_entry_id);

  let eatenSum = { ...ZERO };
  let plannedSum = { ...ZERO };
  for (const e of entries) {
    if (e.entry.eaten) eatenSum = addMacros(eatenSum, e.macros);
    else plannedSum = addMacros(plannedSum, e.macros);
  }
  for (const l of loose) eatenSum = addMacros(eatenSum, fromLog(l));
  // Een extra (zoals een shake) telt als gegeten.
  for (const x of dayExtras) eatenSum = addMacros(eatenSum, { kcal: Number(x.kcal), protein: Number(x.protein), fat: 0, carbs: 0 });

  return { day, entries, extras: dayExtras, loose, eaten: eatenSum, planned: plannedSum, total: addMacros(eatenSum, plannedSum) };
}

/** Een id per tik: dezelfde id twee keer naar de database sturen telt één keer. */
export function newOpId(): string {
  if (typeof crypto !== 'undefined' && 'randomUUID' in crypto) return crypto.randomUUID();
  return 'xxxxxxxx-xxxx-4xxx-yxxx-xxxxxxxxxxxx'.replace(/[xy]/g, (c) => {
    const r = (Math.random() * 16) | 0;
    return (c === 'x' ? r : (r & 0x3) | 0x8).toString(16);
  });
}
