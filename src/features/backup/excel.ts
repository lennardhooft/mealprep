// Excel-export: leesbare bladen, met de berekende macro's per portie (die staan niet in de database).
import {
  bestBefore,
  checkGoal,
  FREEZER_STATUS_LABEL,
  freezerStatus,
  GOAL_LABEL,
  lookupFrom,
  macrosPerPortion,
  portionsLeft,
  roundHalfAway,
  todayISO,
  type Goal,
  type RecipeLine,
} from '../../lib/calc';
import { date, KIND_LABEL, MOMENT_LABEL } from '../../lib/format';
import type { Backup, Row } from './backup';
import { buildXlsx, type Cell, type Sheet } from './xlsx';

const str = (v: unknown): string => (v == null ? '' : String(v));
const n = (v: unknown): number | null => (v == null || v === '' ? null : Number(v));
const r1 = (v: number) => roundHalfAway(v, 1);
const d = (v: unknown) => (v ? date(String(v)) : '');

export function backupToXlsx(b: Backup, goalFor: (kind: string) => Goal | null): Blob {
  const D = b.data;
  const ingredients = D.ingredients;
  const ingById = new Map(ingredients.map((i) => [str(i.id), i]));
  const meals = D.meals;
  const mealById = new Map(meals.map((m) => [str(m.id), m]));
  const lookup = lookupFrom(
    ingredients.map((i) => ({ id: str(i.id), kcal: Number(i.kcal), protein: Number(i.protein), fat: Number(i.fat), carbs: Number(i.carbs), gramsPerPiece: n(i.grams_per_piece) })),
  );
  const linesBy = new Map<string, Row[]>();
  for (const l of D.meal_ingredients) linesBy.set(str(l.meal_id), [...(linesBy.get(str(l.meal_id)) ?? []), l]);
  const mealName = (id: unknown) => str(mealById.get(str(id))?.name) || 'Verwijderde meal';
  const today = todayISO();

  const mealRows: Cell[][] = meals
    .slice()
    .sort((a, z) => str(a.name).localeCompare(str(z.name), 'nl'))
    .map((m) => {
      const recipe: RecipeLine[] = (linesBy.get(str(m.id)) ?? []).map((l) => ({
        ingredientId: str(l.ingredient_id),
        amountG: Number(l.amount_g),
        basis: l.basis === 'portion' ? 'portion' : 'batch',
        measure: (l.measure as string | null) ?? null,
      }));
      const per = macrosPerPortion(recipe, lookup, Number(m.portions_per_batch));
      const goal = checkGoal(per, goalFor(str(m.kind)));
      return [
        str(m.name),
        KIND_LABEL[m.kind as keyof typeof KIND_LABEL] ?? str(m.kind),
        str(m.type),
        str(m.protein_source),
        str(m.flavor),
        n(m.portions_per_batch),
        n(m.shelf_life_months),
        r1(per.kcal),
        r1(per.protein),
        r1(per.fat),
        r1(per.carbs),
        goal ? GOAL_LABEL[goal] : '',
        n(m.score),
        Boolean(m.favorite),
        Boolean(m.archived),
        str(m.notes),
      ];
    });

  const sheets: Sheet[] = [
    {
      name: 'Meals',
      header: ['Naam', 'Soort', 'Type', 'Eiwitbron', 'Smaak', 'Porties per batch', 'Houdbaar (maanden)', 'Kcal per portie', 'Eiwit (g)', 'Vet (g)', 'Koolh. (g)', 'Doel', 'Score', 'Favoriet', 'Gearchiveerd', 'Notities'],
      rows: mealRows,
      widths: [28, 14, 14, 14, 14, 10, 10, 10, 10, 10, 10, 16, 8, 10, 12, 40],
    },
    {
      name: 'Ingrediënten',
      header: ['Naam', 'Afdeling', 'Kcal per 100 g', 'Eiwit', 'Vet', 'Koolh.', 'Gram per stuk', 'Notitie'],
      rows: ingredients
        .slice()
        .sort((a, z) => str(a.name).localeCompare(str(z.name), 'nl'))
        .map((i) => [str(i.name), str(i.department), n(i.kcal), n(i.protein), n(i.fat), n(i.carbs), n(i.grams_per_piece), str(i.note)]),
      widths: [28, 18, 12, 10, 10, 10, 12, 40],
    },
    {
      name: 'Recepten',
      header: ['Meal', 'Ingrediënt', 'Gram', 'Basis', 'Maat'],
      rows: D.meal_ingredients
        .slice()
        .sort((a, z) => mealName(a.meal_id).localeCompare(mealName(z.meal_id), 'nl') || Number(a.position) - Number(z.position))
        .map((l) => [mealName(l.meal_id), str(ingById.get(str(l.ingredient_id))?.name), n(l.amount_g), l.basis === 'portion' ? 'Per portie' : 'Hele batch', str(l.measure)]),
      widths: [28, 28, 10, 12, 16],
    },
    {
      name: 'Stappen',
      header: ['Meal', 'Stap', 'Tekst', 'Timer (min)'],
      rows: D.meal_steps
        .slice()
        .sort((a, z) => mealName(a.meal_id).localeCompare(mealName(z.meal_id), 'nl') || Number(a.position) - Number(z.position))
        .map((s) => [mealName(s.meal_id), Number(s.position) + 1, str(s.text), n(s.timer_minutes)]),
      widths: [28, 6, 60, 10],
    },
    {
      name: 'Vriezer',
      header: ['Meal', 'Ingevroren op', 'Aantal', 'Opgegeten', 'Weggegooid', 'Over', 'Best vóór', 'Status', 'Notitie'],
      rows: D.freezer_batches
        .slice()
        .sort((a, z) => str(a.frozen_on).localeCompare(str(z.frozen_on)))
        .map((f) => {
          const left = portionsLeft({ count: Number(f.count), eaten: Number(f.eaten), discarded: Number(f.discarded) });
          const bb = bestBefore(str(f.frozen_on), n(mealById.get(str(f.meal_id))?.shelf_life_months));
          return [mealName(f.meal_id), d(f.frozen_on), n(f.count), n(f.eaten), n(f.discarded), left, d(bb), FREEZER_STATUS_LABEL[freezerStatus(bb, today, left)], str(f.note)];
        }),
      widths: [28, 14, 8, 10, 10, 8, 14, 14, 30],
    },
    {
      name: 'Planning',
      header: ['Datum', 'Moment', 'Meal', 'Porties', 'Uit vriezer', 'Gegeten'],
      rows: D.plan_entries
        .slice()
        .sort((a, z) => str(a.day).localeCompare(str(z.day)))
        .map((p) => [d(p.day), MOMENT_LABEL[p.moment as keyof typeof MOMENT_LABEL] ?? str(p.moment), mealName(p.meal_id), n(p.portions), Boolean(p.from_freezer), Boolean(p.eaten)]),
      widths: [12, 12, 28, 8, 12, 10],
    },
    {
      name: "Extra's",
      header: ['Datum', 'Naam', 'Kcal', 'Eiwit (g)'],
      rows: D.plan_extras.slice().sort((a, z) => str(a.day).localeCompare(str(z.day))).map((x) => [d(x.day), str(x.name), n(x.kcal), n(x.protein)]),
      widths: [12, 28, 10, 10],
    },
    {
      name: 'Gegeten',
      header: ['Datum', 'Meal', 'Porties', 'Kcal', 'Eiwit (g)', 'Uit vriezer'],
      rows: D.eaten_log
        .slice()
        .sort((a, z) => str(a.eaten_on).localeCompare(str(z.eaten_on)))
        .map((l) => [d(l.eaten_on), mealName(l.meal_id), n(l.portions), r1(Number(l.kcal)), r1(Number(l.protein)), Boolean(l.freezer_batch_id)]),
      widths: [12, 28, 8, 10, 10, 12],
    },
  ];
  return buildXlsx(sheets);
}
