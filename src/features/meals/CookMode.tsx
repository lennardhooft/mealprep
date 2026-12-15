import { useCallback, useEffect, useRef, useState } from 'react';
import { useNavigate, useParams, useSearchParams } from 'react-router-dom';
import { ArrowLeft, ArrowRight, Check, ListChecks, Pause, Play, RotateCcw, Snowflake, Timer, X } from 'lucide-react';
import { useStore } from '../../app/Store';
import { Sheet } from '../../components/kit';
import { EmptyState, Notice, NumberField } from '../../components/ui';
import { useToast } from '../../components/toast';
import { cookFor, todayISO } from '../../lib/calc';
import { date, num, weight } from '../../lib/format';
import * as db from '../../lib/db';

type TimerState = { endAt: number | null; pausedLeft: number | null; total: number };

const key = (mealId: string) => `mealprep:cook:${mealId}`;

function loadProgress(mealId: string) {
  try {
    return JSON.parse(sessionStorage.getItem(key(mealId)) || 'null') as { step: number; checked: number[]; timers: Record<number, TimerState> } | null;
  } catch {
    return null;
  }
}

/** Het scherm aan houden met de Wake Lock API, zonder fout als het toestel dat niet kan. */
function useWakeLock() {
  useEffect(() => {
    let lock: WakeLockSentinel | null = null;
    let stopped = false;
    const get = async () => {
      try {
        if ('wakeLock' in navigator && document.visibilityState === 'visible') lock = await navigator.wakeLock.request('screen');
      } catch {
        /* niet ondersteund of geweigerd: geen probleem */
      }
    };
    get();
    const on = () => {
      if (!stopped && document.visibilityState === 'visible') get();
    };
    document.addEventListener('visibilitychange', on);
    return () => {
      stopped = true;
      document.removeEventListener('visibilitychange', on);
      lock?.release().catch(() => {});
    };
  }, []);
}

export function CookMode() {
  const { id = '' } = useParams();
  const [params] = useSearchParams();
  const navigate = useNavigate();
  const toast = useToast();
  const { mealById, ing, ingredientById, refresh } = useStore();
  const view = mealById.get(id);
  const portions = Math.max(1, Number(params.get('porties')) || Number(view?.meal.portions_per_batch) || 1);
  const saved = loadProgress(id);
  const [step, setStep] = useState(saved?.step ?? 0);
  const [checked, setChecked] = useState<number[]>(saved?.checked ?? []);
  const [timers, setTimers] = useState<Record<number, TimerState>>(saved?.timers ?? {});
  const [showIngr, setShowIngr] = useState(false);
  const [now, setNow] = useState(Date.now());
  const [freezeCount, setFreezeCount] = useState<number | null>(Math.round(portions));
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const headingRef = useRef<HTMLHeadingElement>(null);
  useWakeLock();

  useEffect(() => {
    try {
      sessionStorage.setItem(key(id), JSON.stringify({ step, checked, timers }));
    } catch {
      /* ok */
    }
  }, [id, step, checked, timers]);

  // Timers rekenen met de eindtijd: ze kloppen ook als het scherm even uit was.
  const anyRunning = Object.values(timers).some((t) => t.endAt);
  useEffect(() => {
    if (!anyRunning) return;
    const t = window.setInterval(() => setNow(Date.now()), 500);
    return () => window.clearInterval(t);
  }, [anyRunning]);

  useEffect(() => {
    headingRef.current?.focus();
  }, [step]);

  const stop = useCallback(() => {
    sessionStorage.removeItem(key(id));
    navigate(`/meals/${id}`, { replace: true });
  }, [id, navigate]);

  const steps = view?.steps ?? [];
  const total = steps.length + 1; // laatste "stap" = invriezen
  const isEnd = step >= steps.length;
  const cook = cookFor(view?.recipe ?? [], ing, Number(view?.meal.portions_per_batch ?? 1), portions);
  const cur = steps[step];
  const timer = timers[step];
  const left = timer ? (timer.endAt ? Math.max(0, timer.endAt - now) : (timer.pausedLeft ?? timer.total)) : cur?.timer_minutes ? cur.timer_minutes * 60000 : 0;
  const done = timer?.endAt != null && left <= 0;

  useEffect(() => {
    if (done && 'vibrate' in navigator) navigator.vibrate?.([300, 150, 300]);
  }, [done]);

  if (!view) {
    return (
      <main className="cook">
        <EmptyState icon={<X size={26} />} title="Deze meal bestaat niet meer" text="Ga terug naar je meals." />
        <button type="button" className="btn" onClick={() => navigate('/meals', { replace: true })}>
          Naar Meals
        </button>
      </main>
    );
  }


  function startTimer() {
    const ms = timer?.pausedLeft ?? (cur!.timer_minutes ?? 0) * 60000;
    setTimers((t) => ({ ...t, [step]: { endAt: Date.now() + ms, pausedLeft: null, total: (cur!.timer_minutes ?? 0) * 60000 } }));
    setNow(Date.now());
  }
  function pauseTimer() {
    setTimers((t) => ({ ...t, [step]: { ...t[step], endAt: null, pausedLeft: Math.max(0, (t[step].endAt ?? 0) - Date.now()) } }));
  }
  function resetTimer() {
    setTimers((t) => {
      const n = { ...t };
      delete n[step];
      return n;
    });
  }

  async function freeze() {
    if (!freezeCount || freezeCount < 1 || !Number.isInteger(freezeCount)) {
      setError('Vul een aantal porties in (een geheel getal, minstens 1).');
      return;
    }
    setBusy(true);
    setError(null);
    try {
      await db.addFreezerBatch(id, todayISO(), freezeCount);
      await refresh();
      sessionStorage.removeItem(key(id));
      toast(`${freezeCount} ${freezeCount === 1 ? 'portie' : 'porties'} ingevroren op ${date(todayISO())}`);
      navigate(`/meals/${id}`, { replace: true });
    } catch (e) {
      setError((e as Error).message);
      setBusy(false);
    }
  }

  const mmss = (ms: number) => {
    const s = Math.ceil(ms / 1000);
    return `${Math.floor(s / 60)}:${String(s % 60).padStart(2, '0')}`;
  };

  return (
    <main className="cook">
      <header className="cook__top">
        <button type="button" className="btn" onClick={stop}>
          <X size={18} aria-hidden="true" />
          Stoppen met koken
        </button>
        <button type="button" className="btn" onClick={() => setShowIngr(true)}>
          <ListChecks size={18} aria-hidden="true" />
          Ingrediënten
        </button>
      </header>

      <p className="cook__progress num" aria-live="polite">
        {isEnd ? 'Klaar' : `Stap ${step + 1} van ${steps.length}`} · {view.meal.name} · {num(portions, 1)} porties
      </p>
      <div className="cook__bar" aria-hidden="true">
        <span style={{ width: `${((Math.min(step, total - 1) + 1) / total) * 100}%` }} />
      </div>

      <section className="cook__body">
        {!isEnd && cur ? (
          <>
            <h1 ref={headingRef} tabIndex={-1} className="cook__step">
              {cur.text}
            </h1>
            {cur.timer_minutes ? (
              <div className={`cook__timer${done ? ' is-done' : ''}`} role="timer" aria-live="polite">
                <Timer size={24} aria-hidden="true" />
                <strong className="num">{done ? 'Klaar!' : mmss(left)}</strong>
                <div className="row">
                  {timer?.endAt && !done ? (
                    <button type="button" className="btn" onClick={pauseTimer}>
                      <Pause size={18} aria-hidden="true" /> Pauze
                    </button>
                  ) : !done ? (
                    <button type="button" className="btn btn--primary" onClick={startTimer}>
                      <Play size={18} aria-hidden="true" /> {timer?.pausedLeft != null ? 'Verder' : `Start timer (${num(cur.timer_minutes, 1)} min)`}
                    </button>
                  ) : null}
                  {timer && (
                    <button type="button" className="btn btn--ghost" onClick={resetTimer}>
                      <RotateCcw size={18} aria-hidden="true" /> Opnieuw
                    </button>
                  )}
                </div>
              </div>
            ) : null}
          </>
        ) : (
          <div className="stack-lg">
            <h1 ref={headingRef} tabIndex={-1} className="cook__step">
              Hoeveel porties vries je in?
            </h1>
            <p className="muted">Ze krijgen vandaag ({date(todayISO())}) als invriesdatum.</p>
            <NumberField label="Porties om in te vriezen" value={freezeCount} onChange={setFreezeCount} integer min={1} />
            {error && <Notice tone="error">{error}</Notice>}
            <button type="button" className="btn btn--primary btn--block" style={{ minHeight: 56 }} onClick={freeze} disabled={busy}>
              <Snowflake size={20} aria-hidden="true" />
              {busy ? 'Bezig met bewaren…' : 'Porties invriezen'}
            </button>
            <button type="button" className="btn btn--block" onClick={stop}>
              <Check size={18} aria-hidden="true" />
              Klaar, niets invriezen
            </button>
          </div>
        )}
      </section>

      <nav className="cook__nav" aria-label="Stappen">
        <button type="button" className="btn cook__navbtn" onClick={() => setStep((s) => Math.max(0, s - 1))} disabled={step === 0}>
          <ArrowLeft size={24} aria-hidden="true" />
          Vorige
        </button>
        {!isEnd && (
          <button type="button" className="btn btn--primary cook__navbtn" onClick={() => setStep((s) => s + 1)}>
            {step === steps.length - 1 || steps.length === 0 ? 'Klaar' : 'Volgende'}
            <ArrowRight size={24} aria-hidden="true" />
          </button>
        )}
      </nav>

      <Sheet open={showIngr} onClose={() => setShowIngr(false)} title={`Ingrediënten voor ${num(portions, 1)} porties`}>
        {cook.lines.length === 0 ? (
          <p className="muted">Deze meal heeft geen ingrediënten.</p>
        ) : (
          <ul className="list" style={{ listStyle: 'none', margin: 0, padding: 0 }}>
            {cook.lines.map((l, i) => (
              <li key={i}>
                <label className="check-row list-row">
                  <input
                    type="checkbox"
                    checked={checked.includes(i)}
                    onChange={() => setChecked((c) => (c.includes(i) ? c.filter((x) => x !== i) : [...c, i]))}
                  />
                  <span className="list-row__main">
                    <span className="list-row__title" style={checked.includes(i) ? { textDecoration: 'line-through', color: 'var(--muted)' } : undefined}>
                      {ingredientById.get(l.line.ingredientId)?.name ?? 'Onbekend ingrediënt'}
                    </span>
                    {l.measure && <span className="list-row__sub">{l.measure}{l.line.basis === 'portion' ? ' per portie' : ''}</span>}
                  </span>
                  <span className="list-row__end">
                    <strong>{weight(l.totalG)}</strong>
                  </span>
                </label>
              </li>
            ))}
          </ul>
        )}
      </Sheet>
    </main>
  );
}
