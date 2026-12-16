import { useEffect, useMemo, useState } from 'react';
import { useStore } from '../../app/Store';
import { Chip, Sheet } from '../../components/kit';
import { Notice, NumberField, TextField } from '../../components/ui';
import { useToast } from '../../components/toast';
import { kcal, num } from '../../lib/format';
import * as db from '../../lib/db';

/** Snel een extra toevoegen, zoals een shake: naam, kcal, eiwit. Recente extra's staan klaar. */
export function ExtraSheet({ day, onClose }: { day: string | null; onClose: () => void }) {
  const { data, refresh } = useStore();
  const toast = useToast();
  const [name, setName] = useState('');
  const [k, setK] = useState<number | null>(null);
  const [p, setP] = useState<number | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    if (day) {
      setName('');
      setK(null);
      setP(null);
      setError(null);
    }
  }, [day]);

  const recent = useMemo(() => {
    const seen = new Map<string, { name: string; kcal: number; protein: number }>();
    for (const x of [...data.extras].sort((a, b) => b.day.localeCompare(a.day))) {
      const key = x.name.trim().toLowerCase();
      if (!seen.has(key)) seen.set(key, { name: x.name, kcal: Number(x.kcal), protein: Number(x.protein) });
      if (seen.size >= 6) break;
    }
    return [...seen.values()];
  }, [data.extras]);

  async function save(v = { name, kcal: k, protein: p }) {
    if (!day) return;
    if (!v.name.trim()) {
      setError('Geef de extra een naam, bv. shake.');
      return;
    }
    if (v.kcal == null) {
      setError('Vul de kcal in (0 mag).');
      return;
    }
    setBusy(true);
    try {
      await db.addExtra(day, v.name, v.kcal, v.protein ?? 0);
      await refresh();
      toast(`${v.name.trim()} toegevoegd`);
      onClose();
    } catch (e) {
      setError((e as Error).message);
    } finally {
      setBusy(false);
    }
  }

  return (
    <Sheet
      open={!!day}
      onClose={onClose}
      title="Extra toevoegen"
      footer={
        <button type="button" className="btn btn--primary btn--block" onClick={() => save()} disabled={busy}>
          {busy ? 'Bezig…' : 'Extra toevoegen'}
        </button>
      }
    >
      {recent.length > 0 && (
        <div className="stack">
          <p className="section-title">Recent</p>
          <div className="chips" style={{ flexWrap: 'wrap' }}>
            {recent.map((r) => (
              <Chip key={r.name} pressed={false} onClick={() => save(r)}>
                {r.name} · {kcal(r.kcal)} kcal · {num(r.protein, 0)} g
              </Chip>
            ))}
          </div>
          <p className="small muted">Eén tik voegt hem meteen toe.</p>
        </div>
      )}
      <TextField label="Naam" value={name} onChange={setName} placeholder="Bv. shake" />
      <div className="grid-2">
        <NumberField label="Kcal" unit="kcal" value={k} onChange={setK} />
        <NumberField label="Eiwit" unit="g" value={p} onChange={setP} />
      </div>
      {error && <Notice tone="error">{error}</Notice>}
    </Sheet>
  );
}
