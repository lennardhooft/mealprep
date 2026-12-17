// Back-up: alles exporteren naar JSON (terug te zetten) en naar Excel (om te bekijken).
import { supabase } from '../../lib/supabase';
import { friendlyError } from '../../lib/errors';
import { todayISO } from '../../lib/calc';

/** Alle tabellen, in de volgorde waarin ze teruggezet worden. */
export const BACKUP_TABLES = [
  'settings',
  'portion_goals',
  'options',
  'ingredients',
  'meals',
  'meal_ingredients',
  'meal_steps',
  'freezer_batches',
  'plan_entries',
  'plan_extras',
  'eaten_log',
  'shopping_lists',
  'shopping_list_meals',
  'shopping_items',
] as const;
export type BackupTable = (typeof BACKUP_TABLES)[number];

export const TABLE_LABEL: Record<BackupTable, string> = {
  settings: 'Instellingen',
  portion_goals: 'Doelen per soort',
  options: 'Keuzelijsten',
  ingredients: 'Ingrediënten',
  meals: 'Meals',
  meal_ingredients: 'Receptregels',
  meal_steps: 'Bereidingsstappen',
  freezer_batches: 'Vriezerbatches',
  plan_entries: 'Geplande meals',
  plan_extras: "Extra's",
  eaten_log: 'Gegeten',
  shopping_lists: 'Boodschappenlijsten',
  shopping_list_meals: 'Meals op lijsten',
  shopping_items: 'Boodschappen',
};

export type Row = Record<string, unknown>;

export interface Backup {
  app: 'mealprep';
  version: 1;
  exported_at: string;
  data: Record<BackupTable, Row[]>;
}

/** Alles van jezelf ophalen (RLS zorgt dat het alleen jouw rijen zijn), per 1000 rijen. */
export async function fetchAll(): Promise<Backup> {
  const data = {} as Record<BackupTable, Row[]>;
  for (const t of BACKUP_TABLES) {
    const rows: Row[] = [];
    for (let from = 0; ; from += 1000) {
      const { data: page, error } = await supabase.from(t).select('*').range(from, from + 999);
      if (error) throw friendlyError(error, 'Back-up maken');
      rows.push(...((page ?? []) as unknown as Row[]));
      if (!page || page.length < 1000) break;
    }
    // user_id hoort niet in de back-up: bij terugzetten krijgt alles automatisch jouw account.
    data[t] = rows.map(({ user_id: _u, ...r }) => r);
  }
  return { app: 'mealprep', version: 1, exported_at: new Date().toISOString(), data };
}

export function download(name: string, blob: Blob) {
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = name;
  document.body.appendChild(a);
  a.click();
  a.remove();
  window.setTimeout(() => URL.revokeObjectURL(url), 2000);
}

export const fileName = (ext: string) => `mealprep-back-up-${todayISO()}.${ext}`;

/** Een gekozen bestand lezen en nakijken. Gooit een duidelijke fout als het geen back-up is. */
export async function readBackup(file: File): Promise<Backup> {
  if (file.size > 50 * 1024 * 1024) throw new Error('Dit bestand is te groot voor een back-up van Mealprep.');
  let parsed: unknown;
  try {
    parsed = JSON.parse(await file.text());
  } catch {
    throw new Error('Dit bestand is geen geldig JSON-bestand. Kies een back-up die je met "Exporteren naar JSON" maakte.');
  }
  const b = parsed as Partial<Backup>;
  if (!b || b.app !== 'mealprep' || typeof b.data !== 'object' || b.data == null) {
    throw new Error('Dit is geen back-up van Mealprep.');
  }
  if (b.version !== 1) throw new Error('Deze back-up komt van een andere versie van de app en kan niet teruggezet worden.');
  const data = {} as Record<BackupTable, Row[]>;
  for (const t of BACKUP_TABLES) {
    const v = (b.data as Record<string, unknown>)[t];
    if (v != null && !Array.isArray(v)) throw new Error(`De back-up is beschadigd (${TABLE_LABEL[t]}).`);
    data[t] = ((v as Row[]) ?? []).filter((r) => r && typeof r === 'object');
  }
  return { app: 'mealprep', version: 1, exported_at: String(b.exported_at ?? ''), data: upgradeKinds(data) };
}

/**
 * Oudere back-ups kennen nog de soort "hoofdmaaltijd". Die heet nu "avondeten",
 * en het doel voor een hoofdmaaltijd geldt voortaan voor lunch én avondeten.
 */
export function upgradeKinds(data: Record<BackupTable, Row[]>): Record<BackupTable, Row[]> {
  const meals = data.meals.map((m) => (m.kind === 'hoofdmaaltijd' ? { ...m, kind: 'avondeten' } : m));
  const goals: Row[] = [];
  for (const g of data.portion_goals) {
    if (g.kind !== 'hoofdmaaltijd') goals.push(g);
    else for (const kind of ['lunch', 'avondeten']) if (!data.portion_goals.some((x) => x.kind === kind)) goals.push({ ...g, kind });
  }
  return { ...data, meals, portion_goals: goals };
}

/** Terugzetten in één transactie (databasefunctie restore_backup). */
export async function restore(b: Backup): Promise<void> {
  const { error } = await supabase.rpc('restore_backup', { p: b as unknown as Record<string, unknown> });
  if (error) {
    if (/restore_backup|PGRST202/i.test(error.message ?? '') || error.code === 'PGRST202') {
      throw new Error('Terugzetten kan nog niet: voer eerst de nieuwste supabase/schema.sql uit in Supabase (zie README).');
    }
    throw friendlyError(error, 'Terugzetten');
  }
}
