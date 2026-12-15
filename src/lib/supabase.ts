import { createClient } from '@supabase/supabase-js';
import type { Database } from './database.types';

const url = import.meta.env.VITE_SUPABASE_URL as string | undefined;
const key = import.meta.env.VITE_SUPABASE_PUBLISHABLE_KEY as string | undefined;

/** Ontbreken de instellingen (bv. geen .env), dan toont de app een duidelijke melding in plaats van te crashen. */
export const configError =
  !url || !key
    ? 'De app weet niet met welke Supabase hij moet verbinden. Vul VITE_SUPABASE_URL en VITE_SUPABASE_PUBLISHABLE_KEY in (zie README).'
    : key.startsWith('sb_secret') || key.includes('service_role')
      ? 'Er staat een geheime sleutel in de instellingen. Gebruik alleen de publishable key (sb_publishable_...).'
      : null;

export const supabase = createClient<Database, 'mealprep'>(url ?? 'https://invalid.supabase.co', key ?? 'missing', {
  db: { schema: 'mealprep' },
  auth: {
    persistSession: true, // ik blijf ingelogd
    autoRefreshToken: true,
    detectSessionInUrl: false,
    storageKey: 'mealprep-auth',
  },
});
