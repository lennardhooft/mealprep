import { useState } from 'react';
import { Link } from 'react-router-dom';
import { BarChart3, ChevronRight, Carrot, LogOut, Monitor, Moon, Sun } from 'lucide-react';
import { Screen } from '../../app/nav';
import { useBasics } from '../../app/AppData';
import { Notice } from '../../components/ui';
import { useToast } from '../../components/toast';
import { GoalsForm, goalsFrom } from './GoalsForm';
import { BackupSection } from '../backup/BackupSection';
import * as db from '../../lib/db';
import type { Theme } from '../../lib/database.types';

const THEMES: { value: Theme; label: string; icon: React.ReactNode }[] = [
  { value: 'system', label: 'Zoals het toestel', icon: <Monitor size={18} aria-hidden="true" /> },
  { value: 'light', label: 'Licht', icon: <Sun size={18} aria-hidden="true" /> },
  { value: 'dark', label: 'Donker', icon: <Moon size={18} aria-hidden="true" /> },
];

export function Instellingen() {
  const { settings, goals, reload, patchSettings } = useBasics();
  const toast = useToast();
  const [value, setValue] = useState(() => goalsFrom(settings, goals));
  const [dirty, setDirty] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  async function saveGoals() {
    setBusy(true);
    setError(null);
    try {
      await db.saveGoals(value);
      await reload();
      setDirty(false);
      toast('Doelen opgeslagen');
    } catch (e) {
      setError((e as Error).message);
    } finally {
      setBusy(false);
    }
  }

  async function changeTheme(t: Theme) {
    const before = settings.theme;
    patchSettings({ theme: t });
    try {
      await db.setTheme(t);
    } catch (e) {
      patchSettings({ theme: before });
      toast((e as Error).message);
    }
  }

  return (
    <Screen title="Instellingen" back={{ label: 'Terug', to: '/vandaag' }}>
      <nav className="card" aria-label="Beheer" style={{ padding: 0 }}>
        <Link to="/ingredienten" state={{ backLabel: 'Instellingen' }} className="list-row" style={{ textDecoration: 'none', color: 'inherit' }}>
          <Carrot size={20} aria-hidden="true" />
          <span className="list-row__main">
            <span className="list-row__title">Ingrediënten</span>
            <span className="small muted">Voedingswaarden en afdelingen beheren</span>
          </span>
          <ChevronRight size={20} aria-hidden="true" />
        </Link>
        <Link to="/inzichten" className="list-row" style={{ textDecoration: 'none', color: 'inherit' }}>
          <BarChart3 size={20} aria-hidden="true" />
          <span className="list-row__main">
            <span className="list-row__title">Inzichten</span>
            <span className="small muted">Kcal en eiwit per dag, vaakst gegeten meals</span>
          </span>
          <ChevronRight size={20} aria-hidden="true" />
        </Link>
      </nav>

      <section className="stack" aria-labelledby="doelen">
        <h2 id="doelen" className="section-title">
          Doelen
        </h2>
        <p className="small muted">Leeg laten mag: dan toont de app geen oordeel. Doelen worden vergeleken met afgeronde cijfers (800,3 kcal haalt 800).</p>
        <GoalsForm
          value={value}
          onChange={(v) => {
            setValue(v);
            setDirty(true);
          }}
        />
        {error && <Notice tone="error">{error}</Notice>}
        <button type="button" className="btn btn--primary" disabled={!dirty || busy} onClick={saveGoals}>
          {busy ? 'Bezig met bewaren…' : dirty ? 'Doelen bewaren' : 'Doelen zijn bewaard'}
        </button>
      </section>

      <section className="stack" aria-labelledby="thema">
        <h2 id="thema" className="section-title">
          Thema
        </h2>
        <div className="segmented" role="radiogroup" aria-labelledby="thema">
          {THEMES.map((t) => (
            <button
              key={t.value}
              type="button"
              role="radio"
              aria-checked={settings.theme === t.value}
              className="segmented__item"
              onClick={() => changeTheme(t.value)}
            >
              {t.icon}
              {t.label}
            </button>
          ))}
        </div>
      </section>

      <BackupSection />

      <section className="stack" aria-labelledby="uitleg">
        <h2 id="uitleg" className="section-title">
          Zo werkt de app
        </h2>
        <div className="card stack small">
          <p>
            <strong>Meals</strong>: elk recept met zijn ingrediënten en stappen. Kcal en eiwit worden altijd berekend uit de waarden per 100 g van je
            ingrediënten, dus een aangepast etiket werkt overal meteen door.
          </p>
          <p>
            <strong>Batch of per portie</strong>: een ingrediënt "voor de hele batch" wordt verdeeld over de porties; "per portie" (zoals een wrap) telt
            voor elke portie apart.
          </p>
          <p>
            <strong>Week</strong> plant je meals, <strong>Boodschappen</strong> telt op wat je nodig hebt, en de <strong>Vriezer</strong> houdt bij wat er
            ligt en wat eerst op moet.
          </p>
          <p>
            <strong>Offline</strong>: zonder verbinding zie je de laatst bekende gegevens. Afvinken op je boodschappenlijst en "Opgegeten" werken ook
            offline; die worden verstuurd zodra je weer verbinding hebt. Recepten bewerken en back-ups kunnen alleen online.
          </p>
        </div>
      </section>

      <section className="stack">
        <button
          type="button"
          className="btn btn--danger"
          onClick={async () => {
            await db.signOut();
          }}
        >
          <LogOut size={18} aria-hidden="true" />
          Uitloggen
        </button>
      </section>
    </Screen>
  );
}
