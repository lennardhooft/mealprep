import { useRef, useState } from 'react';
import { FileJson, FileSpreadsheet, Upload } from 'lucide-react';
import { useBasics } from '../../app/AppData';
import { useStore } from '../../app/Store';
import { Sheet } from '../../components/kit';
import { Notice } from '../../components/ui';
import { useToast } from '../../components/toast';
import { date, time } from '../../lib/format';
import { BACKUP_TABLES, download, fetchAll, fileName, readBackup, restore, TABLE_LABEL, type Backup } from './backup';
import type { MealKind } from '../../lib/database.types';

/** De tabellen die je in het voorbeeld te zien krijgt (de rest is techniek). */
const SHOWN = ['meals', 'ingredients', 'freezer_batches', 'plan_entries', 'eaten_log', 'shopping_lists'] as const;

export function BackupSection() {
  const { goalFor, reload } = useBasics();
  const { refresh, online } = useStore();
  const toast = useToast();
  const input = useRef<HTMLInputElement>(null);
  const [busy, setBusy] = useState<null | 'json' | 'excel' | 'restore'>(null);
  const [preview, setPreview] = useState<{ backup: Backup; current: Backup; file: string } | null>(null);
  const [error, setError] = useState<string | null>(null);

  async function exportJson() {
    setBusy('json');
    setError(null);
    try {
      const b = await fetchAll();
      download(fileName('json'), new Blob([JSON.stringify(b, null, 1)], { type: 'application/json' }));
      toast('Back-up gedownload');
    } catch (e) {
      setError((e as Error).message);
    } finally {
      setBusy(null);
    }
  }

  async function exportExcel() {
    setBusy('excel');
    setError(null);
    try {
      const b = await fetchAll();
      const { backupToXlsx } = await import('./excel');
      download(fileName('xlsx'), backupToXlsx(b, (k) => goalFor(k as MealKind)));
      toast('Excel-bestand gedownload');
    } catch (e) {
      setError((e as Error).message);
    } finally {
      setBusy(null);
    }
  }

  async function pick(file: File | undefined) {
    if (!file) return;
    setError(null);
    setBusy('restore');
    try {
      const [backup, current] = await Promise.all([readBackup(file), fetchAll()]);
      setPreview({ backup, current, file: file.name });
    } catch (e) {
      setError((e as Error).message);
    } finally {
      setBusy(null);
      if (input.current) input.current.value = '';
    }
  }

  async function confirmRestore() {
    if (!preview) return;
    setBusy('restore');
    setError(null);
    try {
      // Eerst je huidige gegevens veiligstellen: zo kun je altijd terug.
      download(fileName('voor-terugzetten.json'), new Blob([JSON.stringify(preview.current, null, 1)], { type: 'application/json' }));
      await restore(preview.backup);
      await reload();
      await refresh();
      setPreview(null);
      toast('Back-up teruggezet');
    } catch (e) {
      setError((e as Error).message);
    } finally {
      setBusy(null);
    }
  }

  const exported = preview?.backup.exported_at ? new Date(preview.backup.exported_at) : null;

  return (
    <section className="stack" aria-labelledby="backup">
      <h2 id="backup" className="section-title">
        Back-up
      </h2>
      <p className="small muted">
        Bewaar af en toe een back-up op je toestel of in je cloud. Een JSON-bestand kun je hier terugzetten; het Excel-bestand is om te bekijken.
      </p>
      {!online && <Notice tone="warn">Je bent offline. Een back-up maken of terugzetten kan alleen met verbinding.</Notice>}
      <p className="field__label">Exporteren</p>
      <div className="grid-2" style={{ marginTop: 'calc(var(--s2) * -1)' }}>
        <button type="button" className="btn" onClick={exportJson} disabled={!!busy || !online} aria-label="Exporteren naar JSON">
          <FileJson size={18} aria-hidden="true" />
          {busy === 'json' ? 'Bezig…' : 'JSON'}
        </button>
        <button type="button" className="btn" onClick={exportExcel} disabled={!!busy || !online} aria-label="Exporteren naar Excel">
          <FileSpreadsheet size={18} aria-hidden="true" />
          {busy === 'excel' ? 'Bezig…' : 'Excel'}
        </button>
      </div>
      <button type="button" className="btn btn--ghost" onClick={() => input.current?.click()} disabled={!!busy || !online}>
        <Upload size={18} aria-hidden="true" />
        {busy === 'restore' && !preview ? 'Bestand lezen…' : 'Back-up terugzetten'}
      </button>
      <input ref={input} type="file" accept="application/json,.json" hidden onChange={(e) => pick(e.target.files?.[0])} />
      {error && <Notice tone="error">{error}</Notice>}

      <Sheet
        open={!!preview}
        onClose={() => busy !== 'restore' && setPreview(null)}
        title="Back-up terugzetten?"
        footer={
          <div className="stack" style={{ gap: 'var(--s2)' }}>
            <button type="button" className="btn btn--danger btn--block" onClick={confirmRestore} disabled={busy === 'restore'}>
              {busy === 'restore' ? 'Bezig met terugzetten…' : 'Ja, vervang mijn gegevens'}
            </button>
            <button type="button" className="btn btn--ghost btn--block" onClick={() => setPreview(null)} disabled={busy === 'restore'}>
              Annuleren
            </button>
          </div>
        }
      >
        {preview && (
          <>
            <p>
              <strong>{preview.file}</strong>
              {exported && !Number.isNaN(exported.getTime()) && (
                <span className="muted">
                  {' '}
                  · gemaakt op {date(exported.toISOString().slice(0, 10))} om {time(exported)}
                </span>
              )}
            </p>
            <table className="datatable">
              <thead>
                <tr>
                  <th scope="col" />
                  <th scope="col">Nu</th>
                  <th scope="col">In de back-up</th>
                </tr>
              </thead>
              <tbody>
                {SHOWN.map((t) => (
                  <tr key={t}>
                    <th scope="row">{TABLE_LABEL[t]}</th>
                    <td className="num">{preview.current.data[t].length}</td>
                    <td className="num">{preview.backup.data[t].length}</td>
                  </tr>
                ))}
              </tbody>
            </table>
            {preview.backup.data.meals.length > 0 && (
              <p className="small muted">
                Meals in de back-up:{' '}
                {preview.backup.data.meals
                  .slice(0, 6)
                  .map((m) => String(m.name ?? ''))
                  .join(', ')}
                {preview.backup.data.meals.length > 6 && ` en ${preview.backup.data.meals.length - 6} meer`}.
              </p>
            )}
            <Notice tone="warn">
              <p className="small">
                Al je huidige gegevens worden vervangen door die van de back-up. Voor het terugzetten downloadt de app eerst automatisch een back-up van wat je nu hebt,
                zodat je altijd terug kunt. Lukt het terugzetten niet, dan verandert er niets.
              </p>
            </Notice>
            <p className="small muted">
              Samen {BACKUP_TABLES.reduce((a, t) => a + preview.backup.data[t].length, 0)} rijen.
            </p>
          </>
        )}
      </Sheet>
    </section>
  );
}
