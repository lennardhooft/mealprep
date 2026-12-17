import { buildShopping, needsFromPlan, type ShoppingNeed } from '../../lib/calc';
import type { Dataset, ItemInput } from '../../lib/db';
import type { ShoppingItemRow, ShoppingListRow } from '../../lib/database.types';
import type { MealView } from '../../app/Store';

/** Geplande porties in de periode die niet uit de vriezer komen. */
export function planInPeriod(data: Dataset, start: string, end: string) {
  return data.plan.filter((e) => e.day >= start && e.day <= end);
}

/** Vingerafdruk van de planning: verandert die, dan klopt de lijst niet meer. */
export function planHash(data: Dataset, start: string, end: string): string {
  return planInPeriod(data, start, end)
    .filter((e) => !e.from_freezer)
    .map((e) => `${e.day}:${e.meal_id}:${Number(e.portions)}`)
    .sort()
    .join('|');
}

export function needsFor(list: Pick<ShoppingListRow, 'source' | 'period_start' | 'period_end'>, data: Dataset, extraMeals: { meal_id: string; portions: number }[]): ShoppingNeed[] {
  const needs: ShoppingNeed[] = [];
  if (list.source === 'week' && list.period_start && list.period_end) {
    needs.push(
      ...needsFromPlan(
        planInPeriod(data, list.period_start, list.period_end).map((e) => ({ mealId: e.meal_id, portions: Number(e.portions), fromFreezer: e.from_freezer })),
      ),
    );
  }
  for (const m of extraMeals) needs.push({ mealId: m.meal_id, portions: Number(m.portions) });
  return needs;
}

/**
 * Berekende regels voor een lijst. Vinkjes en "heb ik al" van de vorige versie blijven staan
 * (zelfde ingrediënt), zodat bijwerken je werk niet weggooit. Is er nu meer nodig, dan gaat het vinkje eraf.
 */
export function computeItems(
  needs: ShoppingNeed[],
  mealById: Map<string, MealView>,
  data: Dataset,
  departmentOrder: string[],
  previous: ShoppingItemRow[] = [],
): ItemInput[] {
  // Wat altijd in huis is (kruiden, zout, olie), komt nooit op de lijst.
  const inHouse = new Set(data.ingredients.filter((i) => i.always_in_house).map((i) => i.id));
  const meals = needs
    .map((n) => mealById.get(n.mealId))
    .filter((v): v is MealView => !!v)
    .map((v) => ({ id: v.meal.id, portionsPerBatch: Number(v.meal.portions_per_batch), lines: v.recipe.filter((l) => !inHouse.has(l.ingredientId)) }));
  const rows = buildShopping(
    needs,
    meals,
    data.ingredients.map((i) => ({ id: i.id, name: i.name, department: i.department, gramsPerPiece: i.grams_per_piece == null ? null : Number(i.grams_per_piece) })),
    departmentOrder,
  );
  const prev = new Map(previous.filter((p) => p.ingredient_id && !p.manual).map((p) => [p.ingredient_id!, p]));
  return rows.map((r, i) => {
    const amount = Math.round(r.grams * 10) / 10;
    const before = prev.get(r.ingredientId);
    // Afgevinkt blijft afgevinkt, tenzij je nu meer nodig hebt dan je al kocht.
    const enough = before?.amount_g != null && amount <= Number(before.amount_g) + 0.05;
    return {
      ingredient_id: r.ingredientId,
      name: r.name,
      amount_g: amount,
      department: r.department,
      position: i,
      checked: (before?.checked ?? false) && enough,
      in_house: before?.in_house ?? false,
    };
  });
}
