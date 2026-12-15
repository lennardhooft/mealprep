// Fouten in gewone taal: wat er misging en wat je kunt doen. Nooit alleen een technische code.

export class AppError extends Error {
  constructor(message: string, readonly kind: 'offline' | 'unreachable' | 'auth' | 'conflict' | 'not_found' | 'other' = 'other') {
    super(message);
  }
}

const PAUSED =
  'Supabase is niet bereikbaar. Een gratis project wordt na ongeveer een week met weinig gebruik gepauzeerd: ' +
  'open dan het Supabase-dashboard en klik op "Restore project". Probeer het daarna opnieuw.';

type Raw = { message?: string; code?: string; details?: string; hint?: string; status?: number; name?: string } | null | undefined;

export function friendlyError(err: unknown, context = ''): AppError {
  if (err instanceof AppError) return err;
  const e = (err ?? {}) as Raw;
  const msg = String(e?.message ?? err ?? '');
  const code = String(e?.code ?? '');

  if (typeof navigator !== 'undefined' && navigator.onLine === false) {
    return new AppError('Je bent offline. Zodra je weer verbinding hebt, kun je het opnieuw proberen.', 'offline');
  }
  if (/Failed to fetch|NetworkError|Load failed|fetch failed|ECONNREFUSED|503|502|504/i.test(msg) || e?.status === 503) {
    return new AppError(PAUSED, 'unreachable');
  }
  if (/Invalid login credentials/i.test(msg)) return new AppError('Dat e-mailadres of wachtwoord klopt niet.', 'auth');
  if (/Email not confirmed/i.test(msg)) return new AppError('Dit account is nog niet bevestigd. Zie de README bij "Je gebruiker aanmaken".', 'auth');
  if (/JWT|not authenticated|Niet ingelogd|session/i.test(msg) && !/duplicate/i.test(msg)) {
    return new AppError('Je bent niet meer ingelogd. Log opnieuw in.', 'auth');
  }
  if (code === '23505' || /duplicate key/i.test(msg)) {
    if (/ingredients_user_name/.test(msg)) return new AppError('Er bestaat al een ingrediënt met deze naam.', 'conflict');
    if (/meals_user_name/.test(msg)) return new AppError('Er bestaat al een meal met deze naam.', 'conflict');
    if (/options_user_list_value/.test(msg)) return new AppError('Die keuze staat al in de lijst.', 'conflict');
    return new AppError('Dit bestaat al.', 'conflict');
  }
  if (code === '23503' || /foreign key/i.test(msg)) {
    return new AppError('Dit wordt nog ergens gebruikt en kan daarom niet weg.', 'conflict');
  }
  if (code === '23514' || /check constraint/i.test(msg)) {
    return new AppError('Een van de getallen kan niet: getallen zijn nooit negatief en porties zijn meer dan 0.', 'other');
  }
  if (code === 'P0002' || /Geen porties meer/i.test(msg)) {
    return new AppError('Er liggen geen porties meer in de vriezer die nog goed zijn.', 'not_found');
  }
  if (code === 'PGRST106' || /schema must be one of|Invalid schema/i.test(msg)) {
    return new AppError('Supabase geeft de tabellen van de app nog niet vrij. Zie de README bij "Data API: schema mealprep toevoegen".', 'other');
  }
  if (/relation .* does not exist|PGRST205|Could not find the table/i.test(msg)) {
    return new AppError('De database is nog niet ingericht. Voer supabase/schema.sql uit (zie README).', 'other');
  }
  return new AppError(`${context ? context + ': ' : ''}er ging iets mis. Probeer het opnieuw.`, 'other');
}
