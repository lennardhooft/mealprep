import { useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { ArrowRight, Plus } from 'lucide-react';
import { Logo } from '../../components/Logo';
import { Notice } from '../../components/ui';
import { GoalsForm, goalsFrom } from '../instellingen/GoalsForm';
import { useBasics } from '../../app/AppData';
import * as db from '../../lib/db';

/**
 * Eerste start: eerst mijn doelen (lege velden, overslaan mag), daarna een knop naar mijn eerste meal.
 * Zonder doel toont de app nergens een oordeel over een meal of dag.
 */
export function Onboarding() {
  const { settings, goals, reload } = useBasics();
  const navigate = useNavigate();
  const [step, setStep] = useState<'goals' | 'done'>('goals');
  const [value, setValue] = useState(() => goalsFrom(settings, goals));
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  async function save(skip: boolean) {
    setBusy(true);
    setError(null);
    try {
      if (skip) await db.setOnboarded(true);
      else await db.saveGoals(value, { onboarded: true });
      setStep('done');
    } catch (e) {
      setError((e as Error).message);
    } finally {
      setBusy(false);
    }
  }

  async function finish(to: string) {
    await reload();
    navigate(to, { replace: true });
  }

  if (step === 'done') {
    return (
      <main className="auth">
        <div className="auth__box">
          <Logo size={48} />
          <div className="stack">
            <h1 style={{ fontSize: 'var(--fs-2xl)' }}>Klaar om te beginnen</h1>
            <p className="muted">Je app is nog leeg. Voeg je eerste meal toe met zijn ingrediënten, daarna kun je hem plannen, op je boodschappenlijst zetten en invriezen.</p>
          </div>
          <button type="button" className="btn btn--primary btn--block" onClick={() => finish('/meals/nieuw')}>
            <Plus size={18} aria-hidden="true" />
            Je eerste meal toevoegen
          </button>
          <button type="button" className="btn btn--ghost btn--block" onClick={() => finish('/vandaag')}>
            Eerst rondkijken
          </button>
        </div>
      </main>
    );
  }

  return (
    <main className="auth">
      <div className="auth__box">
        <div className="brand">
          <Logo size={40} />
          <span className="brand__name">Welkom</span>
        </div>
        <div className="stack">
          <h1 style={{ fontSize: 'var(--fs-xl)' }}>Wat zijn je doelen?</h1>
          <p className="muted">
            Vul in wat je per dag en per portie wilt halen. Je kunt dit overslaan en later aanpassen in Instellingen. Zonder doel toont de app geen oordeel.
          </p>
        </div>
        <GoalsForm value={value} onChange={setValue} />
        {error && <Notice tone="error">{error}</Notice>}
        <div className="stack">
          <button type="button" className="btn btn--primary btn--block" disabled={busy} onClick={() => save(false)}>
            {busy ? 'Bezig met bewaren…' : 'Doelen bewaren'}
            <ArrowRight size={18} aria-hidden="true" />
          </button>
          <button type="button" className="btn btn--ghost btn--block" disabled={busy} onClick={() => save(true)}>
            Overslaan
          </button>
        </div>
      </div>
    </main>
  );
}
