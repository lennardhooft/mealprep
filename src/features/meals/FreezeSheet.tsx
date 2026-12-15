import { useEffect, useId, useState } from 'react';
import { Snowflake } from 'lucide-react';
import { Sheet } from '../../components/kit';
import { Notice, NumberField } from '../../components/ui';
import { useToast } from '../../components/toast';
import { useStore } from '../../app/Store';
import { bestBefore, todayISO } from '../../lib/calc';
import { date } from '../../lib/format';
import * as db from '../../lib/db';

/** "Hoeveel porties vries je in?", met vandaag als datum. */
export function FreezeSheet({
  open,
  onClose,
  mealId,
  mealName,
  defaultCount,
  onDone,
}: {
  open: boolean;
  onClose: () => void;
  mealId: string;
  mealName: string;
  defaultCount: number;
  onDone?: () => void;
}) {
  const { mealById, refresh } = useStore();
  const toast = useToast();
  const dateId = useId();
  const [count, setCount] = useState<number | null>(Math.round(defaultCount));
  const [day, setDay] = useState(todayISO());
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    if (open) {
      setCount(Math.round(defaultCount));
      setDay(todayISO());
      setError(null);
    }
  }, [open, defaultCount]);

  const shelf = mealById.get(mealId)?.meal.shelf_life_months ?? null;
  const bb = day ? bestBefore(day, shelf) : null;

  async function save() {
    if (!count || count < 1 || !Number.isInteger(count)) {
      setError('Vul een aantal porties in (een geheel getal, minstens 1).');
      return;
    }
    if (!day) {
      setError('Kies de datum waarop je invriest.');
      return;
    }
    setBusy(true);
    setError(null);
    try {
      await db.addFreezerBatch(mealId, day, count);
      await refresh();
      toast(`${count} ${count === 1 ? 'portie' : 'porties'} ${mealName} ingevroren`);
      onClose();
      onDone?.();
    } catch (e) {
      setError((e as Error).message);
    } finally {
      setBusy(false);
    }
  }

  return (
    <Sheet
      open={open}
      onClose={onClose}
      title="Porties invriezen"
      footer={
        <button type="button" className="btn btn--primary btn--block" onClick={save} disabled={busy}>
          <Snowflake size={18} aria-hidden="true" />
          {busy ? 'Bezig met bewaren…' : 'Porties invriezen'}
        </button>
      }
    >
      <p className="muted">{mealName}</p>
      <NumberField label="Hoeveel porties vries je in?" value={count} onChange={setCount} integer min={1} autoFocus />
      <div className="field">
        <label className="field__label" htmlFor={dateId}>
          Ingevroren op
        </label>
        <input id={dateId} className="input" type="date" value={day} onChange={(e) => setDay(e.target.value)} />
        <p className="field__hint">{bb ? `Best vóór ${date(bb)}` : 'Geen houdbaarheid ingesteld bij deze meal, dus geen best-vóór-datum.'}</p>
      </div>
      {error && <Notice tone="error">{error}</Notice>}
    </Sheet>
  );
}
