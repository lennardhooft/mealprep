import { useEffect, useState } from 'react';
import { Snowflake } from 'lucide-react';
import { useStore } from '../../app/Store';
import { MOMENTS } from '../../app/derive';
import { Chip, SelectField, Sheet } from '../../components/kit';
import { Notice, NumberField } from '../../components/ui';
import { useToast } from '../../components/toast';
import { addDays, mondayOf } from '../../lib/calc';
import { MOMENT_LABEL, weekday } from '../../lib/format';
import * as db from '../../lib/db';
import type { Moment } from '../../lib/database.types';

const SHORT = ['ma', 'di', 'wo', 'do', 'vr', 'za', 'zo'];

/** Een meal op één of meer dagen zetten. Ook gebruikt vanaf de receptkaart ("Zet in week"). */
export function PlanSheet({
  open,
  onClose,
  day,
  moment: initialMoment,
  mealId: initialMeal,
}: {
  open: boolean;
  onClose: () => void;
  day: string;
  moment?: Moment;
  mealId?: string;
}) {
  const { meals, mealById, refresh } = useStore();
  const toast = useToast();
  const [mealId, setMealId] = useState<string | null>(initialMeal ?? null);
  const [moment, setMoment] = useState<Moment>(initialMoment ?? 'avondeten');
  const [portions, setPortions] = useState<number | null>(1);
  const [fromFreezer, setFromFreezer] = useState(false);
  const [week, setWeek] = useState(mondayOf(day));
  const [days, setDays] = useState<string[]>([day]);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    if (!open) return;
    setMealId(initialMeal ?? null);
    setMoment(initialMoment ?? (initialMeal && mealById.get(initialMeal)?.meal.kind === 'ontbijt' ? 'ontbijt' : initialMeal && mealById.get(initialMeal)?.meal.kind === 'snack' ? 'snack' : 'avondeten'));
    setPortions(1);
    setWeek(mondayOf(day));
    setDays([day]);
    setError(null);
    setFromFreezer(!!initialMeal && (mealById.get(initialMeal)?.inFreezer ?? 0) > 0);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [open, day, initialMeal, initialMoment]);

  const view = mealId ? mealById.get(mealId) : undefined;
  const weekDays = Array.from({ length: 7 }, (_, i) => addDays(week, i));

  async function save() {
    if (!mealId) {
      setError('Kies een meal.');
      return;
    }
    if (!portions || portions <= 0) {
      setError('Vul het aantal porties in (meer dan 0).');
      return;
    }
    if (!days.length) {
      setError('Kies minstens één dag.');
      return;
    }
    setBusy(true);
    setError(null);
    try {
      await db.addPlanEntries(days.map((d) => ({ day: d, moment, meal_id: mealId, portions, from_freezer: fromFreezer })));
      await refresh();
      toast(days.length === 1 ? `${view?.meal.name} gepland` : `${view?.meal.name} gepland op ${days.length} dagen`);
      onClose();
    } catch (e) {
      setError((e as Error).message);
    } finally {
      setBusy(false);
    }
  }

  const options = meals.filter((m) => !m.meal.archived).sort((a, b) => a.meal.name.localeCompare(b.meal.name, 'nl'));

  return (
    <Sheet
      open={open}
      onClose={onClose}
      title="Zet in week"
      footer={
        <button type="button" className="btn btn--primary btn--block" onClick={save} disabled={busy}>
          {busy ? 'Bezig…' : days.length > 1 ? `Op ${days.length} dagen zetten` : 'In planning zetten'}
        </button>
      }
    >
      <SelectField
        label="Meal"
        value={mealId}
        onChange={(v) => {
          setMealId(v);
          if (v) setFromFreezer((mealById.get(v)?.inFreezer ?? 0) > 0);
        }}
        empty="Kies een meal…"
        options={options.map((m) => ({ value: m.meal.id, label: `${m.meal.name}${m.inFreezer ? ` (${m.inFreezer} in vriezer)` : ''}` }))}
      />
      <fieldset className="field" style={{ border: 0, padding: 0, margin: 0 }}>
        <legend className="field__label">Moment</legend>
        <div className="segmented">
          {MOMENTS.map((m) => (
            <button key={m} type="button" className="segmented__item" aria-pressed={moment === m} onClick={() => setMoment(m)}>
              {MOMENT_LABEL[m]}
            </button>
          ))}
        </div>
      </fieldset>
      <NumberField label="Porties" value={portions} onChange={setPortions} min={0.25} />
      <label className="check-row">
        <input type="checkbox" checked={fromFreezer} onChange={(e) => setFromFreezer(e.target.checked)} />
        <Snowflake size={18} aria-hidden="true" />
        Uit de vriezer {view ? <span className="muted small">({view.inFreezer} liggen er)</span> : null}
      </label>
      <fieldset className="field" style={{ border: 0, padding: 0, margin: 0 }}>
        <legend className="field__label">Op welke dagen?</legend>
        <div className="row" style={{ justifyContent: 'space-between' }}>
          <button type="button" className="btn btn--ghost" onClick={() => setWeek(addDays(week, -7))} aria-label="Vorige week">
            ‹
          </button>
          <span className="small muted">week van {weekday(week)} {week.slice(8)}/{week.slice(5, 7)}</span>
          <button type="button" className="btn btn--ghost" onClick={() => setWeek(addDays(week, 7))} aria-label="Volgende week">
            ›
          </button>
        </div>
        <div className="chips" style={{ flexWrap: 'wrap' }}>
          {weekDays.map((d, i) => (
            <Chip key={d} pressed={days.includes(d)} onClick={() => setDays((x) => (x.includes(d) ? x.filter((y) => y !== d) : [...x, d]))}>
              {SHORT[i]} {Number(d.slice(8))}
            </Chip>
          ))}
        </div>
        {days.some((d) => !weekDays.includes(d)) && <p className="field__hint">Ook {days.filter((d) => !weekDays.includes(d)).length} dag(en) in een andere week gekozen.</p>}
      </fieldset>
      {error && <Notice tone="error">{error}</Notice>}
    </Sheet>
  );
}
