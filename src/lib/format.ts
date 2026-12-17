// Tonen in het Nederlands (België): komma als decimaalteken, datums als 16/12/2026.
import { parseISODate } from './calc';

const nf = new Map<string, Intl.NumberFormat>();
function fmt(min: number, max: number) {
  const k = `${min}-${max}`;
  if (!nf.has(k)) nf.set(k, new Intl.NumberFormat('nl-BE', { minimumFractionDigits: min, maximumFractionDigits: max }));
  return nf.get(k)!;
}

/** Een getal tonen; afronden gebeurt alleen hier. */
export function num(n: number | null | undefined, decimals = 0, keepZeros = false): string {
  if (n == null || !Number.isFinite(n)) return '–';
  return fmt(keepZeros ? decimals : 0, decimals).format(n);
}

export const kcal = (n: number | null | undefined) => num(n, 0);
export const grams = (n: number | null | undefined) => num(n, 1);

/** Gram of kilogram, leesbaar: 850 g, 1,52 kg. */
export function weight(g: number | null | undefined): string {
  if (g == null || !Number.isFinite(g)) return '–';
  if (Math.abs(g) >= 1000) return `${num(g / 1000, 2)} kg`;
  return `${num(g, g < 10 ? 1 : 0)} g`;
}

/** Een getal in een invoerveld zetten (komma, geen duizendtallen). */
export function toInput(n: number | null | undefined): string {
  if (n == null || !Number.isFinite(n)) return '';
  return String(Math.round(n * 1000) / 1000).replace('.', ',');
}

const pad = (n: number) => String(n).padStart(2, '0');

/** 16/12/2026 */
export function date(iso: string | null | undefined): string {
  if (!iso) return '–';
  const { y, m, d } = parseISODate(iso.slice(0, 10));
  return `${pad(d)}/${pad(m)}/${y}`;
}

const WEEKDAYS = ['zondag', 'maandag', 'dinsdag', 'woensdag', 'donderdag', 'vrijdag', 'zaterdag'];
const MONTHS = ['januari', 'februari', 'maart', 'april', 'mei', 'juni', 'juli', 'augustus', 'september', 'oktober', 'november', 'december'];

export function weekday(iso: string): string {
  const { y, m, d } = parseISODate(iso);
  return WEEKDAYS[new Date(Date.UTC(y, m - 1, d)).getUTCDay()];
}

/** "woensdag 16 december" */
export function longDate(iso: string): string {
  const { m, d } = parseISODate(iso);
  return `${weekday(iso)} ${d} ${MONTHS[m - 1]}`;
}

/** 14:32 in Europe/Brussels */
export function time(d: Date | number): string {
  return new Intl.DateTimeFormat('nl-BE', { timeZone: 'Europe/Brussels', hour: '2-digit', minute: '2-digit' }).format(d);
}

export const KIND_LABEL = { ontbijt: 'Ontbijt', lunch: 'Lunch', avondeten: 'Avondeten', snack: 'Snack' } as const;

/** Soorten maaltijd, in de volgorde van een dag. Gelijk aan de momenten in je week. */
export const KINDS = ['ontbijt', 'lunch', 'avondeten', 'snack'] as const;
export const MOMENT_LABEL = { ontbijt: 'Ontbijt', lunch: 'Lunch', avondeten: 'Avondeten', snack: 'Snack' } as const;
