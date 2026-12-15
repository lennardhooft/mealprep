import { useState } from 'react';
import { NumberField } from '../../components/ui';
import { KIND_LABEL } from '../../lib/format';
import type { GoalsInput } from '../../lib/db';
import type { MealKind, PortionGoalRow, SettingsRow } from '../../lib/database.types';

const KINDS: MealKind[] = ['hoofdmaaltijd', 'ontbijt', 'snack'];

export function goalsFrom(settings: SettingsRow, goals: PortionGoalRow[]): GoalsInput {
  const k = (kind: MealKind) => {
    const g = goals.find((x) => x.kind === kind);
    return { maxKcal: g?.max_kcal ?? null, minProtein: g?.min_protein ?? null };
  };
  return {
    day: { maxKcal: settings.day_max_kcal, minProtein: settings.day_min_protein },
    kinds: { hoofdmaaltijd: k('hoofdmaaltijd'), ontbijt: k('ontbijt'), snack: k('snack') },
  };
}

/** Dagdoel en doel per soort maaltijd. Leeg laten mag: dan toont de app geen oordeel. */
export function GoalsForm({ value, onChange }: { value: GoalsInput; onChange: (v: GoalsInput) => void }) {
  const [v, setV] = useState(value);
  const set = (next: GoalsInput) => {
    setV(next);
    onChange(next);
  };
  return (
    <div className="stack-lg">
      <fieldset className="goal-group" style={{ margin: 0 }}>
        <legend className="sr-only">Dagdoel</legend>
        <p className="goal-group__title" aria-hidden="true">
          Per dag
        </p>
        <div className="grid-2">
          <NumberField label="Max. kcal" unit="kcal" value={v.day.maxKcal} onChange={(n) => set({ ...v, day: { ...v.day, maxKcal: n } })} />
          <NumberField label="Min. eiwit" unit="g" value={v.day.minProtein} onChange={(n) => set({ ...v, day: { ...v.day, minProtein: n } })} />
        </div>
      </fieldset>
      {KINDS.map((kind) => (
        <fieldset className="goal-group" style={{ margin: 0 }} key={kind}>
          <legend className="sr-only">Per portie: {KIND_LABEL[kind]}</legend>
          <p className="goal-group__title" aria-hidden="true">
            Per portie: {KIND_LABEL[kind].toLowerCase()}
          </p>
          <div className="grid-2">
            <NumberField
              label="Max. kcal"
              unit="kcal"
              value={v.kinds[kind].maxKcal}
              onChange={(n) => set({ ...v, kinds: { ...v.kinds, [kind]: { ...v.kinds[kind], maxKcal: n } } })}
            />
            <NumberField
              label="Min. eiwit"
              unit="g"
              value={v.kinds[kind].minProtein}
              onChange={(n) => set({ ...v, kinds: { ...v.kinds, [kind]: { ...v.kinds[kind], minProtein: n } } })}
            />
          </div>
        </fieldset>
      ))}
    </div>
  );
}
