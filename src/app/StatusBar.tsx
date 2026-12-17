import { useEffect, useState } from 'react';
import { CloudOff, RefreshCw } from 'lucide-react';
import { useStore } from './Store';
import { time } from '../lib/format';

/** Offline-label: zichtbaar zolang er geen verbinding is of er nog iets verstuurd moet worden. */
export function OfflineBar() {
  const { online, pending, loadedAt } = useStore();
  if (online && !pending) return null;
  const at = loadedAt ? `, bijgewerkt om ${time(loadedAt)}` : '';
  return (
    <div className="statusbar" role="status">
      <CloudOff size={16} aria-hidden="true" />
      <span>
        {online ? 'Bezig met versturen' : `Offline${at}`}
        {pending > 0 && ` · ${pending} ${pending === 1 ? 'wijziging wacht' : 'wijzigingen wachten'}`}
      </span>
    </div>
  );
}

/** "Nieuwe versie klaar": de app vernieuwt pas als jij dat kiest, nooit midden in iets. */
export function UpdatePrompt() {
  const [update, setUpdate] = useState<null | ((reload?: boolean) => Promise<void>)>(null);

  useEffect(() => {
    if (import.meta.env.DEV) return;
    let cancelled = false;
    import('virtual:pwa-register').then(({ registerSW }) => {
      if (cancelled) return;
      const fn = registerSW({
        immediate: true,
        onNeedRefresh: () => setUpdate(() => fn),
        onRegisteredSW: (_url, reg) => {
          // Af en toe kijken of er een nieuwe versie is (bv. als de app lang openstaat).
          if (reg) window.setInterval(() => reg.update().catch(() => {}), 60 * 60 * 1000);
        },
      });
    });
    return () => {
      cancelled = true;
    };
  }, []);

  if (!update) return null;
  return (
    <div className="statusbar statusbar--update" role="status">
      <span>Nieuwe versie klaar</span>
      <button type="button" className="btn btn--primary" onClick={() => update(true)}>
        <RefreshCw size={16} aria-hidden="true" />
        Vernieuwen
      </button>
      <button type="button" className="btn btn--ghost" onClick={() => setUpdate(null)}>
        Later
      </button>
    </div>
  );
}
