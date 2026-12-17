// Alle berekeningen van de app op één plek: pure functies, zonder interface of database.
// Er wordt met volle precisie gerekend; afronden gebeurt pas bij het tonen (zie format.ts).
// Doelen worden vergeleken met het op een geheel getal afgeronde cijfer, zoals in de Excel:
// 800,3 kcal haalt dus een maximum van 800.

export type Basis = 'batch' | 'portion';
export type MealKind = 'ontbijt' | 'lunch' | 'avondeten' | 'snack';

export interface Macros {
  kcal: number;
  protein: number;
  fat: number;
  carbs: number;
}

/** Voedingswaarden per 100 g. */
export interface IngredientValues extends Macros {
  id: string;
  gramsPerPiece?: number | null;
}

export interface RecipeLine {
  ingredientId: string;
  amountG: number;
  basis: Basis;
  measure?: string | null;
}

export interface Goal {
  maxKcal?: number | null;
  minProtein?: number | null;
}

export const ZERO: Macros = Object.freeze({ kcal: 0, protein: 0, fat: 0, carbs: 0 });

export const addMacros = (a: Macros, b: Macros): Macros => ({
  kcal: a.kcal + b.kcal,
  protein: a.protein + b.protein,
  fat: a.fat + b.fat,
  carbs: a.carbs + b.carbs,
});

export const scaleMacros = (m: Macros, f: number): Macros => ({
  kcal: m.kcal * f,
  protein: m.protein * f,
  fat: m.fat * f,
  carbs: m.carbs * f,
});

/** Afronden zoals Excel's ROUND: .5 gaat van nul weg. */
export function roundHalfAway(x: number, digits = 0): number {
  const f = 10 ** digits;
  const v = Math.abs(x) * f;
  // kleine correctie tegen zwevendekommafouten zoals 1.005 * 100 = 100.49999…
  const r = Math.round(v + Number.EPSILON * v * 10);
  return (Math.sign(x) * r) / f;
}

/** Komma of punt aanvaarden. Leeg of ongeldig geeft null. */
export function parseDecimal(input: string | number | null | undefined): number | null {
  if (input == null) return null;
  if (typeof input === 'number') return Number.isFinite(input) ? input : null;
  const s = input.trim().replace(/\s/g, '');
  if (!s) return null;
  // "1.234,5" of "1,234.5": het laatste scheidingsteken is het decimaalteken
  const lastComma = s.lastIndexOf(',');
  const lastDot = s.lastIndexOf('.');
  let norm = s;
  if (lastComma > -1 && lastDot > -1) {
    norm = lastComma > lastDot ? s.replace(/\./g, '').replace(',', '.') : s.replace(/,/g, '');
  } else if (lastComma > -1) {
    norm = s.replace(',', '.');
  }
  if (!/^-?\d*\.?\d+$|^-?\d+\.$/.test(norm)) return null;
  const n = Number(norm);
  return Number.isFinite(n) ? n : null;
}

// ---------------------------------------------------------------------------
// Recept
// ---------------------------------------------------------------------------

/** Gewicht per portie: bij basis "portion" de hoeveelheid zelf, bij "batch" gedeeld door de porties per batch. */
export function gramsPerPortion(line: RecipeLine, portionsPerBatch: number): number {
  if (line.basis === 'portion') return line.amountG;
  return portionsPerBatch > 0 ? line.amountG / portionsPerBatch : 0;
}

/** Macro's van een hoeveelheid gram van een ingrediënt. */
export function macrosOfGrams(grams: number, ing: Macros | undefined): Macros {
  if (!ing) return { ...ZERO };
  const f = grams / 100;
  return { kcal: f * ing.kcal, protein: f * ing.protein, fat: f * ing.fat, carbs: f * ing.carbs };
}

export type IngredientLookup = (id: string) => IngredientValues | undefined;

export function lookupFrom(list: IngredientValues[]): IngredientLookup {
  const map = new Map(list.map((i) => [i.id, i]));
  return (id) => map.get(id);
}

/** Macro's per portie = som van (gewicht per portie ÷ 100 × waarde per 100 g). */
export function macrosPerPortion(lines: RecipeLine[], ing: IngredientLookup, portionsPerBatch: number): Macros {
  return lines.reduce((acc, l) => addMacros(acc, macrosOfGrams(gramsPerPortion(l, portionsPerBatch), ing(l.ingredientId))), { ...ZERO });
}

export interface CookLine {
  line: RecipeLine;
  perPortionG: number;
  totalG: number;
  /** De maat ("±5 el") als die nog klopt bij het gekozen aantal porties, anders null. */
  measure: string | null;
}

/**
 * Meer of minder koken: dezelfde portie, alle totalen × het gekozen aantal porties.
 * De maat blijft alleen staan als ze nog klopt: bij "per portie" altijd (ze geldt per portie),
 * bij "batch" alleen als je precies de oorspronkelijke batch kookt.
 */
export function cookFor(lines: RecipeLine[], ing: IngredientLookup, portionsPerBatch: number, chosenPortions: number) {
  const out: CookLine[] = lines.map((line) => {
    const perPortionG = gramsPerPortion(line, portionsPerBatch);
    const measure =
      line.measure && (line.basis === 'portion' || nearlyEqual(chosenPortions, portionsPerBatch)) ? line.measure : null;
    return { line, perPortionG, totalG: perPortionG * chosenPortions, measure };
  });
  const perPortion = macrosPerPortion(lines, ing, portionsPerBatch);
  return { lines: out, perPortion, total: scaleMacros(perPortion, chosenPortions) };
}

/**
 * Dezelfde batch anders verdelen: de batch-ingrediënten worden gedeeld door het nieuwe aantal
 * porties, de per-portie-ingrediënten (zoals de wrap) blijven per portie gelijk.
 * Dit is iets anders dan cookFor: daar blijft de portie gelijk en verandert de hoeveelheid die je kookt.
 */
export function redistributeBatch(lines: RecipeLine[], ing: IngredientLookup, newPortions: number): Macros {
  if (!(newPortions > 0)) return { ...ZERO };
  let batch = { ...ZERO };
  let portion = { ...ZERO };
  for (const l of lines) {
    const m = macrosOfGrams(l.amountG, ing(l.ingredientId));
    if (l.basis === 'batch') batch = addMacros(batch, m);
    else portion = addMacros(portion, m);
  }
  return addMacros(scaleMacros(batch, 1 / newPortions), portion);
}

export type GoalResult = 'ok' | 'te_veel_kcal' | 'te_weinig_eiwit';

/** Doel gehaald: afgeronde kcal ≤ maximum én afgerond eiwit ≥ minimum. Geen doel = geen oordeel (null). */
export function checkGoal(m: Pick<Macros, 'kcal' | 'protein'>, goal: Goal | null | undefined): GoalResult | null {
  if (!goal) return null;
  const hasMax = goal.maxKcal != null;
  const hasMin = goal.minProtein != null;
  if (!hasMax && !hasMin) return null;
  if (hasMax && roundHalfAway(m.kcal) > (goal.maxKcal as number)) return 'te_veel_kcal';
  if (hasMin && roundHalfAway(m.protein) < (goal.minProtein as number)) return 'te_weinig_eiwit';
  return 'ok';
}

export const GOAL_LABEL: Record<GoalResult, string> = {
  ok: 'Doel gehaald',
  te_veel_kcal: 'Te veel kcal',
  te_weinig_eiwit: 'Te weinig eiwit',
};

/** Vulling per portie = gewogen afgewerkte vulling ÷ aantal porties. Macro's veranderen niet door vochtverlies. */
export function fillingPerPortion(totalWeightG: number, portions: number): number | null {
  if (!(totalWeightG > 0) || !(portions > 0)) return null;
  return totalWeightG / portions;
}

/**
 * Vul aan tot doel: hoeveel gram van een ingrediënt moet erbij om per portie op targetKcal te komen.
 * Bij basis "batch" is dat voor de hele batch (per portie × porties per batch).
 */
export type FillResult =
  | { ok: true; addPerPortionG: number; addTotalG: number; before: Macros; after: Macros }
  | { ok: false; reason: 'al_genoeg' | 'geen_kcal' | 'geen_porties'; before: Macros };

export function fillToTarget(
  lines: RecipeLine[],
  ing: IngredientLookup,
  portionsPerBatch: number,
  ingredient: IngredientValues,
  basis: Basis,
  targetKcal: number,
): FillResult {
  const before = macrosPerPortion(lines, ing, portionsPerBatch);
  if (!(portionsPerBatch > 0)) return { ok: false, reason: 'geen_porties', before };
  if (!(ingredient.kcal > 0)) return { ok: false, reason: 'geen_kcal', before };
  const gap = targetKcal - before.kcal;
  if (gap <= 0) return { ok: false, reason: 'al_genoeg', before };
  const addPerPortionG = (gap / ingredient.kcal) * 100;
  const addTotalG = basis === 'batch' ? addPerPortionG * portionsPerBatch : addPerPortionG;
  const after = addMacros(before, macrosOfGrams(addPerPortionG, ingredient));
  return { ok: true, addPerPortionG, addTotalG, before, after };
}

/** Zachte controle van een etiket: kcal tegenover 4 × eiwit + 4 × koolhydraten + 9 × vet. */
export function labelCheck(m: Macros): { expected: number; off: boolean } {
  const expected = 4 * m.protein + 4 * m.carbs + 9 * m.fat;
  const diff = Math.abs(m.kcal - expected);
  // Vezels, alcohol en afronding geven verschil: pas waarschuwen bij een duidelijke afwijking.
  const off = diff > Math.max(25, 0.15 * Math.max(m.kcal, expected));
  return { expected, off };
}

// ---------------------------------------------------------------------------
// Datums (ISO-strings "2026-12-16", zonder tijdzone)
// ---------------------------------------------------------------------------

const pad = (n: number) => String(n).padStart(2, '0');

export function parseISODate(iso: string): { y: number; m: number; d: number } {
  const [y, m, d] = iso.split('-').map(Number);
  return { y, m, d };
}

export function toISODate(y: number, m: number, d: number): string {
  return `${y}-${pad(m)}-${pad(d)}`;
}

/** Vandaag in Europe/Brussels, als "2026-12-16". */
export function todayISO(now: Date = new Date()): string {
  const parts = new Intl.DateTimeFormat('en-CA', { timeZone: 'Europe/Brussels', year: 'numeric', month: '2-digit', day: '2-digit' }).format(now);
  return parts; // en-CA geeft YYYY-MM-DD
}

const daysInMonth = (y: number, m: number) => new Date(Date.UTC(y, m, 0)).getUTCDate();

/** Maanden optellen met correcte maandeinden (zoals EDATE): 31/01 + 1 maand = 28/02 of 29/02. */
export function addMonths(iso: string, months: number): string {
  const { y, m, d } = parseISODate(iso);
  const total = y * 12 + (m - 1) + months;
  const ny = Math.floor(total / 12);
  const nm = (total % 12) + 1;
  return toISODate(ny, nm, Math.min(d, daysInMonth(ny, nm)));
}

export function addDays(iso: string, days: number): string {
  const { y, m, d } = parseISODate(iso);
  const t = new Date(Date.UTC(y, m - 1, d + days));
  return toISODate(t.getUTCFullYear(), t.getUTCMonth() + 1, t.getUTCDate());
}

export function daysBetween(fromISO: string, toISODateStr: string): number {
  const a = parseISODate(fromISO);
  const b = parseISODate(toISODateStr);
  return Math.round((Date.UTC(b.y, b.m - 1, b.d) - Date.UTC(a.y, a.m - 1, a.d)) / 86400000);
}

/** Maandag van de week van een datum (de week begint op maandag). */
export function mondayOf(iso: string): string {
  const { y, m, d } = parseISODate(iso);
  const dow = new Date(Date.UTC(y, m - 1, d)).getUTCDay(); // 0 = zondag
  return addDays(iso, -((dow + 6) % 7));
}

// ---------------------------------------------------------------------------
// Vriezer
// ---------------------------------------------------------------------------

export type FreezerStatus = 'op' | 'over_datum' | 'eerst_opeten' | 'goed' | 'geen_datum';

export const FREEZER_STATUS_LABEL: Record<FreezerStatus, string> = {
  op: 'Op',
  over_datum: 'Over datum',
  eerst_opeten: 'Eerst opeten',
  goed: 'Goed',
  geen_datum: 'Geen houdbaarheid',
};

/** Best vóór = invriesdatum + houdbaarheid in maanden. Zonder houdbaarheid: null. */
export function bestBefore(frozenOn: string, shelfLifeMonths: number | null | undefined): string | null {
  if (shelfLifeMonths == null) return null;
  return addMonths(frozenOn, shelfLifeMonths);
}

export interface BatchCounts {
  count: number;
  eaten: number;
  discarded?: number;
}

export const portionsLeft = (b: BatchCounts) => Math.max(0, b.count - b.eaten - (b.discarded ?? 0));

/** Op (niets meer over), Over datum (datum voorbij), Eerst opeten (21 dagen of minder), Goed. */
export function freezerStatus(bestBeforeISO: string | null, today: string, left: number): FreezerStatus {
  if (left <= 0) return 'op';
  if (!bestBeforeISO) return 'geen_datum';
  const days = daysBetween(today, bestBeforeISO);
  if (days < 0) return 'over_datum';
  if (days <= 21) return 'eerst_opeten';
  return 'goed';
}

/** Volgorde in de vriezer: eerst wat eerst op moet. */
export const STATUS_ORDER: Record<FreezerStatus, number> = { over_datum: 0, eerst_opeten: 1, goed: 2, geen_datum: 3, op: 4 };

export interface FreezerBatch extends BatchCounts {
  id: string;
  mealId: string;
  frozenOn: string;
}

/** De batch die "Opgegeten" neemt: de oudste die nog niet over datum is en nog porties heeft. */
export function pickBatchToEat(batches: FreezerBatch[], shelfLifeMonths: number | null | undefined, today: string, portions = 1): FreezerBatch | null {
  const usable = batches
    .filter((b) => portionsLeft(b) >= portions)
    .filter((b) => {
      const bb = bestBefore(b.frozenOn, shelfLifeMonths);
      return bb == null || daysBetween(today, bb) >= 0;
    })
    .sort((a, b) => (a.frozenOn < b.frozenOn ? -1 : a.frozenOn > b.frozenOn ? 1 : 0));
  return usable[0] ?? null;
}

// ---------------------------------------------------------------------------
// Dagen en week
// ---------------------------------------------------------------------------

export type DayStatus = 'te_veel_kcal' | 'nog_eiwit_nodig' | 'op_schema';

export const DAY_STATUS_LABEL: Record<DayStatus, string> = {
  te_veel_kcal: 'Te veel kcal',
  nog_eiwit_nodig: 'Nog eiwit nodig',
  op_schema: 'Op schema',
};

export interface DayGoal {
  maxKcal?: number | null;
  minProtein?: number | null;
}

/** Wat er van het dagdoel over is: kcal over (mag negatief), eiwit te gaan (nooit negatief). */
export function dayRemaining(total: Pick<Macros, 'kcal' | 'protein'>, goal: DayGoal | null | undefined) {
  return {
    kcalLeft: goal?.maxKcal != null ? goal.maxKcal - total.kcal : null,
    proteinToGo: goal?.minProtein != null ? Math.max(0, goal.minProtein - total.protein) : null,
  };
}

/** Status van een dag: alleen als er iets ingevuld is én er een doel is. */
export function dayStatus(total: Pick<Macros, 'kcal' | 'protein'>, goal: DayGoal | null | undefined): DayStatus | null {
  if (!(total.kcal > 0)) return null;
  if (!goal || (goal.maxKcal == null && goal.minProtein == null)) return null;
  if (goal.maxKcal != null && roundHalfAway(total.kcal) > goal.maxKcal) return 'te_veel_kcal';
  if (goal.minProtein != null && roundHalfAway(total.protein) < goal.minProtein) return 'nog_eiwit_nodig';
  return 'op_schema';
}

/** Weekgemiddelde over de dagen die ingevuld zijn (kcal > 0). */
export function weekAverage(days: Pick<Macros, 'kcal' | 'protein'>[]): { kcal: number; protein: number; days: number } | null {
  const filled = days.filter((d) => d.kcal > 0);
  if (!filled.length) return null;
  const n = filled.length;
  return {
    kcal: filled.reduce((a, d) => a + d.kcal, 0) / n,
    protein: filled.reduce((a, d) => a + d.protein, 0) / n,
    days: n,
  };
}

// ---------------------------------------------------------------------------
// Boodschappen
// ---------------------------------------------------------------------------

export interface MealForShopping {
  id: string;
  portionsPerBatch: number;
  lines: RecipeLine[];
}

export interface ShoppingNeed {
  mealId: string;
  portions: number;
}

export interface ShoppingIngredient {
  id: string;
  name: string;
  department?: string | null;
  gramsPerPiece?: number | null;
}

export interface ShoppingRow {
  ingredientId: string;
  name: string;
  department: string;
  grams: number;
  pieces: number | null;
}

/**
 * Bij een lijst vanuit de week: alleen porties die niet uit de vriezer komen.
 * Een geplande vriezerportie wordt zo nooit gekocht én nog eens afgetrokken.
 */
export function needsFromPlan(entries: { mealId: string; portions: number; fromFreezer: boolean }[]): ShoppingNeed[] {
  const map = new Map<string, number>();
  for (const e of entries) {
    if (e.fromFreezer) continue;
    map.set(e.mealId, (map.get(e.mealId) ?? 0) + e.portions);
  }
  return [...map].map(([mealId, portions]) => ({ mealId, portions }));
}

/** Ongeveer hoeveel stuks: naar boven afgerond, zoals ROUNDUP(ROUND(g / gram per stuk, 2), 0). */
export function piecesFor(grams: number, gramsPerPiece: number | null | undefined): number | null {
  if (!gramsPerPiece || !(gramsPerPiece > 0)) return null;
  return Math.ceil(roundHalfAway(grams / gramsPerPiece, 2));
}

/**
 * Gelijke ingrediënten optellen en groeperen per afdeling, in de volgorde van de winkel.
 * Afdelingen die niet in de volgorde staan, komen achteraan (alfabetisch).
 */
export function buildShopping(
  needs: ShoppingNeed[],
  meals: MealForShopping[],
  ingredients: ShoppingIngredient[],
  departmentOrder: string[],
): ShoppingRow[] {
  const mealMap = new Map(meals.map((m) => [m.id, m]));
  const ingMap = new Map(ingredients.map((i) => [i.id, i]));
  const grams = new Map<string, number>();
  for (const n of needs) {
    const meal = mealMap.get(n.mealId);
    if (!meal || !(n.portions > 0)) continue;
    for (const l of meal.lines) {
      const g = gramsPerPortion(l, meal.portionsPerBatch) * n.portions;
      grams.set(l.ingredientId, (grams.get(l.ingredientId) ?? 0) + g);
    }
  }
  const order = new Map(departmentOrder.map((d, i) => [d.toLowerCase(), i]));
  const rows: ShoppingRow[] = [];
  for (const [id, g] of grams) {
    const ing = ingMap.get(id);
    if (!ing || !(g > 0)) continue;
    rows.push({ ingredientId: id, name: ing.name, department: ing.department || 'Andere', grams: g, pieces: piecesFor(g, ing.gramsPerPiece) });
  }
  const rank = (d: string) => order.get(d.toLowerCase()) ?? Number.MAX_SAFE_INTEGER;
  rows.sort((a, b) => rank(a.department) - rank(b.department) || a.department.localeCompare(b.department, 'nl') || a.name.localeCompare(b.name, 'nl'));
  return rows;
}

// ---------------------------------------------------------------------------
// Voorstel "Wat eet ik vandaag?"
// ---------------------------------------------------------------------------

export interface FreezerChoice {
  mealId: string;
  status: FreezerStatus;
  bestBefore: string | null;
  lastEaten: string | null; // ISO-datum, null = nog nooit
}

/** Eerst wat bijna op moet, daarna wat ik het langst niet at. Nooit iets dat over datum of op is. */
export function rankSuggestions(choices: FreezerChoice[]): FreezerChoice[] {
  return choices
    .filter((c) => c.status === 'eerst_opeten' || c.status === 'goed' || c.status === 'geen_datum')
    .sort((a, b) => {
      const ua = a.status === 'eerst_opeten' ? 0 : 1;
      const ub = b.status === 'eerst_opeten' ? 0 : 1;
      if (ua !== ub) return ua - ub;
      if (ua === 0 && a.bestBefore && b.bestBefore && a.bestBefore !== b.bestBefore) return a.bestBefore < b.bestBefore ? -1 : 1;
      const la = a.lastEaten ?? '0000-00-00';
      const lb = b.lastEaten ?? '0000-00-00';
      return la < lb ? -1 : la > lb ? 1 : 0;
    });
}

function nearlyEqual(a: number, b: number) {
  return Math.abs(a - b) < 1e-9;
}
