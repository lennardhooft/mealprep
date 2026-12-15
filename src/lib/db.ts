// Alle Supabase-aanroepen op één plek. Elke functie gooit een AppError met een uitleg in gewone taal.
import { supabase } from './supabase';
import { friendlyError } from './errors';
import type { MealKind, OptionList, OptionRow, PortionGoalRow, SettingsRow, Theme } from './database.types';
import type {
  EatenLogRow,
  FreezerBatchRow,
  IngredientRow,
  MealIngredientRow,
  MealRow,
  MealStepRow,
} from './database.types';

async function run<T>(p: PromiseLike<{ data: T; error: unknown }>, context: string): Promise<T> {
  let res: { data: T; error: unknown };
  try {
    res = await p;
  } catch (e) {
    throw friendlyError(e, context);
  }
  if (res.error) throw friendlyError(res.error, context);
  return res.data;
}

/** Zoals run, voor een aanroep die precies één rij teruggeeft. */
async function one<T>(p: PromiseLike<{ data: T | null; error: unknown }>, context: string): Promise<T> {
  const r = await run(p, context);
  if (r == null) throw friendlyError(new Error('not found'), context);
  return r;
}

// ---------------------------------------------------------------- Login

export async function signIn(email: string, password: string) {
  const { error } = await supabase.auth.signInWithPassword({ email: email.trim(), password });
  if (error) throw friendlyError(error, 'Inloggen');
}

export async function signOut() {
  await supabase.auth.signOut({ scope: 'local' });
}

// ---------------------------------------------------------------- Instellingen en doelen

/** Maakt de instellingen, lege doelen en de keuzelijsten aan als die er nog niet zijn. */
export async function ensureDefaults() {
  await run(supabase.rpc('ensure_defaults'), 'Opstarten');
}

export async function getSettings(): Promise<SettingsRow> {
  const rows = (await run(supabase.from('settings').select('user_id, day_max_kcal, day_min_protein, theme, onboarded'), 'Instellingen laden')) ?? [];
  if (!rows.length) throw friendlyError(new Error('Niet ingelogd'));
  return rows[0];
}

export async function getPortionGoals(): Promise<PortionGoalRow[]> {
  return (await run(supabase.from('portion_goals').select('user_id, kind, max_kcal, min_protein'), 'Doelen laden')) ?? [];
}

export interface GoalsInput {
  day: { maxKcal: number | null; minProtein: number | null };
  kinds: Record<MealKind, { maxKcal: number | null; minProtein: number | null }>;
}

export async function saveGoals(g: GoalsInput, opts: { onboarded?: boolean } = {}) {
  const { data: u } = await supabase.auth.getUser();
  const uid = u.user?.id;
  if (!uid) throw friendlyError(new Error('Niet ingelogd'));
  await run(
    supabase
      .from('settings')
      .update({ day_max_kcal: g.day.maxKcal, day_min_protein: g.day.minProtein, ...(opts.onboarded != null ? { onboarded: opts.onboarded } : {}) })
      .eq('user_id', uid),
    'Doelen bewaren',
  );
  await run(
    supabase.from('portion_goals').upsert(
      (Object.keys(g.kinds) as MealKind[]).map((kind) => ({ user_id: uid, kind, max_kcal: g.kinds[kind].maxKcal, min_protein: g.kinds[kind].minProtein })),
      { onConflict: 'user_id,kind' },
    ),
    'Doelen bewaren',
  );
}

export async function setOnboarded(value: boolean) {
  const { data: u } = await supabase.auth.getUser();
  if (!u.user) throw friendlyError(new Error('Niet ingelogd'));
  await run(supabase.from('settings').update({ onboarded: value }).eq('user_id', u.user.id), 'Bewaren');
}

export async function setTheme(theme: Theme) {
  const { data: u } = await supabase.auth.getUser();
  if (!u.user) throw friendlyError(new Error('Niet ingelogd'));
  await run(supabase.from('settings').update({ theme }).eq('user_id', u.user.id), 'Thema bewaren');
}

// ---------------------------------------------------------------- Keuzelijsten

export async function getOptions(): Promise<OptionRow[]> {
  return (await run(supabase.from('options').select('id, user_id, list, value, position').order('position'), 'Keuzelijsten laden')) ?? [];
}

export async function addOption(list: OptionList, value: string, position: number) {
  return run(supabase.from('options').insert({ list, value: value.trim(), position }).select('id, user_id, list, value, position').single(), 'Keuze toevoegen');
}

// ---------------------------------------------------------------- Alle gegevens in één keer
// Voor één gebruiker is dit klein genoeg om in één keer te laden. Zo rekent elk scherm met dezelfde
// cijfers, en kan de app later (fase 4) een kopie offline bewaren.


export interface Dataset {
  ingredients: IngredientRow[];
  meals: MealRow[];
  lines: MealIngredientRow[];
  steps: MealStepRow[];
  batches: FreezerBatchRow[];
  eaten: Pick<EatenLogRow, 'id' | 'meal_id' | 'eaten_on' | 'portions' | 'kcal' | 'protein' | 'freezer_batch_id' | 'plan_entry_id'>[];
}

export async function loadDataset(): Promise<Dataset> {
  const [ingredients, meals, lines, steps, batches, eaten] = await Promise.all([
    run(supabase.from('ingredients').select('id, user_id, name, department, kcal, protein, fat, carbs, grams_per_piece, note').order('name'), 'Ingrediënten laden'),
    run(
      supabase
        .from('meals')
        .select('id, user_id, name, type, protein_source, flavor, kind, portions_per_batch, shelf_life_months, score, favorite, notes, archived')
        .order('name'),
      'Meals laden',
    ),
    run(supabase.from('meal_ingredients').select('id, user_id, meal_id, ingredient_id, amount_g, basis, measure, position').order('position'), 'Recepten laden'),
    run(supabase.from('meal_steps').select('id, user_id, meal_id, position, text, timer_minutes').order('position'), 'Stappen laden'),
    run(supabase.from('freezer_batches').select('id, user_id, meal_id, frozen_on, count, eaten, discarded, note').order('frozen_on'), 'Vriezer laden'),
    run(
      supabase.from('eaten_log').select('id, meal_id, eaten_on, portions, kcal, protein, freezer_batch_id, plan_entry_id').order('eaten_on', { ascending: false }).limit(2000),
      'Geschiedenis laden',
    ),
  ]);
  return {
    ingredients: ingredients ?? [],
    meals: meals ?? [],
    lines: lines ?? [],
    steps: steps ?? [],
    batches: batches ?? [],
    eaten: eaten ?? [],
  };
}

// ---------------------------------------------------------------- Ingrediënten

export type IngredientInput = Omit<IngredientRow, 'id' | 'user_id'>;

export async function createIngredient(v: IngredientInput): Promise<IngredientRow> {
  return one(
    supabase.from('ingredients').insert({ ...v, name: v.name.trim() }).select('id, user_id, name, department, kcal, protein, fat, carbs, grams_per_piece, note').single(),
    'Ingrediënt bewaren',
  );
}

export async function updateIngredient(id: string, v: IngredientInput): Promise<IngredientRow> {
  return one(
    supabase
      .from('ingredients')
      .update({ ...v, name: v.name.trim() })
      .eq('id', id)
      .select('id, user_id, name, department, kcal, protein, fat, carbs, grams_per_piece, note')
      .single(),
    'Ingrediënt bewaren',
  );
}

export async function deleteIngredient(id: string) {
  await run(supabase.from('ingredients').delete().eq('id', id), 'Ingrediënt verwijderen');
}

// ---------------------------------------------------------------- Meals

export interface MealInput {
  id?: string | null;
  name: string;
  type: string | null;
  protein_source: string | null;
  flavor: string | null;
  kind: MealKind;
  portions_per_batch: number;
  shelf_life_months: number | null;
  score: number | null;
  favorite: boolean;
  notes: string | null;
  archived: boolean;
}

export interface LineInput {
  ingredient_id: string;
  amount_g: number;
  basis: 'batch' | 'portion';
  measure: string | null;
}

export interface StepInput {
  text: string;
  timer_minutes: number | null;
}

/** Meal, ingrediënten en stappen in één transactie (databasefunctie save_meal). */
export async function saveMeal(meal: MealInput, lines: LineInput[], steps: StepInput[]): Promise<string> {
  const id = await run(
    supabase.rpc('save_meal', {
      p_meal: { ...meal, id: meal.id ?? '' } as unknown as Record<string, unknown>,
      p_ingredients: lines as unknown as Record<string, unknown>[],
      p_steps: steps as unknown as Record<string, unknown>[],
    }),
    'Meal bewaren',
  );
  return id as string;
}

export async function setMealFlags(id: string, flags: Partial<Pick<MealRow, 'archived' | 'favorite' | 'score'>>) {
  await run(supabase.from('meals').update(flags).eq('id', id), 'Bewaren');
}

/** Wat hangt er aan een meal? Alleen als dit leeg is, kan hij echt weg. */
export async function mealUsage(id: string) {
  const count = async (table: 'freezer_batches' | 'plan_entries' | 'eaten_log' | 'shopping_list_meals') => {
    const { count: n, error } = await supabase.from(table).select('id', { count: 'exact', head: true }).eq('meal_id', id);
    if (error) throw friendlyError(error, 'Controleren');
    return n ?? 0;
  };
  const [freezer, plan, eaten, shopping] = await Promise.all([count('freezer_batches'), count('plan_entries'), count('eaten_log'), count('shopping_list_meals')]);
  return { freezer, plan, eaten, shopping, any: freezer + plan + eaten + shopping > 0 };
}

export async function deleteMeal(id: string) {
  await run(supabase.from('meals').delete().eq('id', id), 'Meal verwijderen');
}

// ---------------------------------------------------------------- Vriezer (invriezen na het koken)

export async function addFreezerBatch(mealId: string, frozenOn: string, count: number, note: string | null = null) {
  return one(
    supabase.from('freezer_batches').insert({ meal_id: mealId, frozen_on: frozenOn, count, note }).select('id, user_id, meal_id, frozen_on, count, eaten, discarded, note').single(),
    'Invriezen',
  );
}
