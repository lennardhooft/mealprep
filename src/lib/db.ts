// Alle Supabase-aanroepen op één plek. Elke functie gooit een AppError met een uitleg in gewone taal.
import { supabase } from './supabase';
import { friendlyError } from './errors';
import type { MealKind, OptionList, OptionRow, PortionGoalRow, SettingsRow, Theme } from './database.types';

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
