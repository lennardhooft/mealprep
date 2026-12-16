import { useMemo, useState } from 'react';
import { Link, useSearchParams } from 'react-router-dom';
import { BarChart3 } from 'lucide-react';
import { Screen } from '../../app/nav';
import { useBasics } from '../../app/AppData';
import { useStore } from '../../app/Store';
import { addDays } from '../../lib/calc';
import { date, kcal, num, weekday } from '../../lib/format';
import { EmptyState } from '../../components/ui';

/** Minstens zoveel dagen met iets gegeten, anders is een grafiek misleidend. */
const MIN_DAYS = 3;

interface DayPoint {
  day: string;
  kcal: number;
  protein: number;
  filled: boolean;
}

export function InzichtenScreen() {
  const { data, mealById, today } = useStore();
  const { dayGoal } = useBasics();
  const [params, setParams] = useSearchParams();
  const range = params.get('periode') === '30' ? 30 : 7;
  const [asTable, setAsTable] = useState(false);

  // Alleen wat echt gegeten is: het eetlogboek en de extra's. Geplande maar niet gegeten meals tellen niet.
  const points = useMemo<DayPoint[]>(() => {
    const by = new Map<string, { kcal: number; protein: number }>();
    const add = (day: string, k: number, p: number) => {
      const cur = by.get(day) ?? { kcal: 0, protein: 0 };
      by.set(day, { kcal: cur.kcal + k, protein: cur.protein + p });
    };
    for (const l of data.eaten) add(l.eaten_on, Number(l.kcal), Number(l.protein));
    for (const x of data.extras) add(x.day, Number(x.kcal), Number(x.protein));
    return Array.from({ length: range }, (_, i) => {
      const day = addDays(today, i - range + 1);
      const v = by.get(day);
      return { day, kcal: v?.kcal ?? 0, protein: v?.protein ?? 0, filled: !!v };
    });
  }, [data.eaten, data.extras, range, today]);

  const filled = points.filter((p) => p.filled);
  const avg = filled.length
    ? { kcal: filled.reduce((a, p) => a + p.kcal, 0) / filled.length, protein: filled.reduce((a, p) => a + p.protein, 0) / filled.length }
    : null;
  const withinKcal = dayGoal?.maxKcal != null ? filled.filter((p) => Math.round(p.kcal) <= dayGoal.maxKcal!).length : null;
  const enoughProtein = dayGoal?.minProtein != null ? filled.filter((p) => Math.round(p.protein) >= dayGoal.minProtein!).length : null;

  const top = useMemo(() => {
    const since = addDays(today, -range + 1);
    const count = new Map<string, number>();
    for (const l of data.eaten) if (l.eaten_on >= since) count.set(l.meal_id, (count.get(l.meal_id) ?? 0) + Number(l.portions));
    return [...count]
      .map(([id, n]) => ({ id, n, name: mealById.get(id)?.meal.name ?? 'Verwijderde meal' }))
      .sort((a, b) => b.n - a.n || a.name.localeCompare(b.name, 'nl'))
      .slice(0, 5);
  }, [data.eaten, mealById, range, today]);

  const setRange = (r: 7 | 30) => {
    const p = new URLSearchParams(params);
    if (r === 30) p.set('periode', '30');
    else p.delete('periode');
    setParams(p, { replace: true });
  };

  const back = { label: 'Instellingen', to: '/instellingen' };

  if (!data.eaten.length && !data.extras.length) {
    return (
      <Screen title="Inzichten" back={back}>
        <EmptyState
          icon={<BarChart3 size={26} />}
          title="Nog niets om te tonen"
          text={`Hier zie je je kcal en eiwit per dag en je vaakst gegeten meals. Tik op "Opgegeten" bij een meal; na ${MIN_DAYS} dagen verschijnt je eerste grafiek.`}
        >
          <Link to="/vandaag" className="btn btn--primary">
            Naar Vandaag
          </Link>
        </EmptyState>
      </Screen>
    );
  }

  return (
    <Screen title="Inzichten" back={back}>
      <div className="segmented" role="group" aria-label="Periode">
        <button type="button" className="segmented__item" aria-pressed={range === 7} onClick={() => setRange(7)}>
          Laatste 7 dagen
        </button>
        <button type="button" className="segmented__item" aria-pressed={range === 30} onClick={() => setRange(30)}>
          Laatste 30 dagen
        </button>
      </div>

      {avg && (
        <section className="card stack" aria-labelledby="gemiddeld">
          <h2 id="gemiddeld" className="section-title">
            Gemiddeld per dag
          </h2>
          <div className="today-total__nums">
            <p>
              <strong className="num">{kcal(avg.kcal)}</strong>
              <span className="muted"> kcal</span>
            </p>
            <p>
              <strong className="num">{num(avg.protein, 0)}</strong>
              <span className="muted"> g eiwit</span>
            </p>
          </div>
          <p className="small muted">
            Over {filled.length} {filled.length === 1 ? 'dag' : 'dagen'} waarop je iets at, van de laatste {range}.
            {withinKcal != null && ` ${withinKcal} van ${filled.length} binnen je kcal-doel.`}
            {enoughProtein != null && ` ${enoughProtein} van ${filled.length} genoeg eiwit.`}
          </p>
          {!dayGoal && (
            <p className="small">
              <Link to="/instellingen">Stel een dagdoel in</Link> om je dagen ermee te vergelijken.
            </p>
          )}
        </section>
      )}

      {filled.length < MIN_DAYS ? (
        <section className="card stack">
          <h2 className="section-title">Kcal en eiwit per dag</h2>
          <p className="muted">
            Voor een grafiek heb je minstens {MIN_DAYS} dagen nodig waarop je iets als gegeten aanduidde. Nu {filled.length === 1 ? 'is dat 1 dag' : `zijn dat ${filled.length} dagen`}
            {range === 7 ? ' in de laatste 7 dagen' : ' in de laatste 30 dagen'}. Tik op "Opgegeten" bij je meals of voeg extra's toe, dan verschijnt hij vanzelf.
          </p>
        </section>
      ) : (
        <>
          <div className="row" style={{ justifyContent: 'flex-end' }}>
            <button type="button" className="btn btn--ghost" onClick={() => setAsTable((v) => !v)} aria-pressed={asTable}>
              {asTable ? 'Toon als grafiek' : 'Toon als tabel'}
            </button>
          </div>
          {asTable ? (
            <section className="card" aria-label="Kcal en eiwit per dag">
              <table className="datatable">
                <thead>
                  <tr>
                    <th scope="col">Dag</th>
                    <th scope="col">Kcal</th>
                    <th scope="col">Eiwit</th>
                  </tr>
                </thead>
                <tbody>
                  {[...points].reverse().map((p) => (
                    <tr key={p.day}>
                      <th scope="row">
                        {weekday(p.day).slice(0, 2)} {date(p.day).slice(0, 5)}
                      </th>
                      <td className="num">{p.filled ? kcal(p.kcal) : '–'}</td>
                      <td className="num">{p.filled ? `${num(p.protein, 0)} g` : '–'}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </section>
          ) : (
            <>
              <DayChart title="Kcal per dag" points={points} value={(p) => p.kcal} goal={dayGoal?.maxKcal ?? null} goalLabel="max." format={(v) => `${kcal(v)} kcal`} />
              <DayChart title="Eiwit per dag" points={points} value={(p) => p.protein} goal={dayGoal?.minProtein ?? null} goalLabel="min." format={(v) => `${num(v, 0)} g`} />
            </>
          )}
        </>
      )}

      <section className="stack" aria-labelledby="vaakst">
        <h2 id="vaakst" className="section-title">
          Vaakst gegeten
        </h2>
        {top.length === 0 ? (
          <p className="muted small">In deze periode heb je nog geen meals als gegeten aangeduid.</p>
        ) : (
          <ol className="list" style={{ margin: 0, padding: 0, listStyle: 'none' }}>
            {top.map((t, i) => (
              <li key={t.id} className="list-row">
                <span className="num muted" style={{ width: '2ch' }}>
                  {i + 1}
                </span>
                <span className="list-row__main">
                  {mealById.has(t.id) ? (
                    <Link to={`/meals/${t.id}`} className="list-row__title">
                      {t.name}
                    </Link>
                  ) : (
                    <span className="list-row__title">{t.name}</span>
                  )}
                </span>
                <span className="num">
                  {num(t.n, 2)} {t.n === 1 ? 'portie' : 'porties'}
                </span>
              </li>
            ))}
          </ol>
        )}
      </section>
    </Screen>
  );
}

/**
 * Staafgrafiek per dag met het doel als stippellijn. Eén reeks, dus geen legende: de titel zegt wat het is.
 * Dagen zonder gegevens krijgen geen staaf (niet "0"). Tik of hover op een staaf voor de waarde.
 */
function DayChart({
  title,
  points,
  value,
  goal,
  goalLabel,
  format,
}: {
  title: string;
  points: DayPoint[];
  value: (p: DayPoint) => number;
  goal: number | null;
  goalLabel: string;
  format: (v: number) => string;
}) {
  const [active, setActive] = useState<number | null>(null);
  const W = 340;
  const H = 160;
  const padL = 4;
  const padR = 4;
  const padT = 18;
  const padB = 20;
  const max = Math.max(goal ?? 0, ...points.map(value)) * 1.1 || 1;
  const n = points.length;
  const slot = (W - padL - padR) / n;
  const barW = Math.max(3, Math.min(22, slot - (n > 10 ? 2 : 6)));
  const y = (v: number) => padT + (H - padT - padB) * (1 - v / max);
  const shown = active != null ? points[active] : null;

  return (
    <section className="card stack chart" aria-labelledby={`chart-${title}`}>
      <div className="row" style={{ justifyContent: 'space-between', alignItems: 'baseline' }}>
        <h2 id={`chart-${title}`} className="section-title">
          {title}
        </h2>
        <p className="small muted num" aria-live="polite">
          {shown ? `${weekday(shown.day).slice(0, 2)} ${date(shown.day).slice(0, 5)}: ${shown.filled ? format(value(shown)) : 'niets gegeten'}` : goal != null ? `doel ${goalLabel} ${format(goal)}` : ''}
        </p>
      </div>
      <svg viewBox={`0 0 ${W} ${H}`} className="chart__svg" role="img" aria-label={`${title}. Bekijk de tabel voor alle waarden.`}>
        <line x1={padL} x2={W - padR} y1={H - padB} y2={H - padB} className="chart__axis" />
        {points.map((p, i) => {
          const x = padL + slot * i + (slot - barW) / 2;
          const v = value(p);
          const top = y(v);
          const h = H - padB - top;
          const showLabel = n <= 7 || i === 0 || i === n - 1 || new Date(p.day + 'T12:00:00').getDay() === 1;
          return (
            <g key={p.day}>
              {/* Raakvlak groter dan de staaf */}
              <rect
                x={padL + slot * i}
                y={padT}
                width={slot}
                height={H - padT - padB}
                fill="transparent"
                onMouseEnter={() => setActive(i)}
                onMouseLeave={() => setActive(null)}
                onClick={() => setActive(active === i ? null : i)}
              />
              {p.filled && h > 0 && (
                <path
                  d={`M${x},${H - padB} V${top + Math.min(4, h)} Q${x},${top} ${x + Math.min(4, barW / 2)},${top} H${x + barW - Math.min(4, barW / 2)} Q${x + barW},${top} ${x + barW},${top + Math.min(4, h)} V${H - padB} Z`}
                  className={`chart__bar${active === i ? ' is-active' : ''}`}
                  pointerEvents="none"
                />
              )}
              {showLabel && (
                <text x={padL + slot * i + slot / 2} y={H - 5} textAnchor="middle" className="chart__label">
                  {n <= 7 ? weekday(p.day).slice(0, 2) : Number(p.day.slice(8))}
                </text>
              )}
            </g>
          );
        })}
        {goal != null && (
          <>
            <line x1={padL} x2={W - padR} y1={y(goal)} y2={y(goal)} className="chart__goal" />
            <text x={W - padR} y={y(goal) - 4} textAnchor="end" className="chart__label">
              doel
            </text>
          </>
        )}
      </svg>
    </section>
  );
}
