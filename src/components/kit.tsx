import { useEffect, useId, useRef, type ReactNode } from 'react';
import { Check, Minus, Plus, TriangleAlert, X } from 'lucide-react';
import { GOAL_LABEL, type GoalResult, type Macros } from '../lib/calc';
import { kcal, num } from '../lib/format';

// ---------------------------------------------------------------- Venster dat onderaan openschuift

export function Sheet({
  open,
  onClose,
  title,
  children,
  footer,
}: {
  open: boolean;
  onClose: () => void;
  title: string;
  children: ReactNode;
  footer?: ReactNode;
}) {
  const ref = useRef<HTMLDialogElement>(null);
  const titleId = useId();
  useEffect(() => {
    const d = ref.current;
    if (!d) return;
    if (open && !d.open) d.showModal();
    if (!open && d.open) d.close();
  }, [open]);
  return (
    <dialog
      ref={ref}
      className="sheet"
      aria-labelledby={titleId}
      onClose={onClose}
      onCancel={(e) => {
        e.preventDefault();
        onClose();
      }}
      onClick={(e) => {
        if (e.target === ref.current) onClose();
      }}
    >
      {open && (
        <div className="sheet__inner">
          <header className="sheet__head">
            <h2 id={titleId} className="sheet__title">
              {title}
            </h2>
            <button type="button" className="icon-btn" onClick={onClose} aria-label="Sluiten">
              <X size={22} aria-hidden="true" />
            </button>
          </header>
          <div className="sheet__body">{children}</div>
          {footer && <footer className="sheet__foot">{footer}</footer>}
        </div>
      )}
    </dialog>
  );
}

// ---------------------------------------------------------------- Grote plus- en minknop

export function Stepper({
  value,
  onChange,
  min = 1,
  max = 99,
  label,
  unit,
}: {
  value: number;
  onChange: (n: number) => void;
  min?: number;
  max?: number;
  label: string;
  unit?: (n: number) => string;
}) {
  return (
    <div className="stepper" role="group" aria-label={label}>
      <button type="button" className="stepper__btn" onClick={() => onChange(Math.max(min, value - 1))} disabled={value <= min} aria-label={`${label}: één minder`}>
        <Minus size={22} aria-hidden="true" />
      </button>
      <output className="stepper__value num" aria-live="polite">
        <strong>{num(value, 1)}</strong>
        {unit && <span>{unit(value)}</span>}
      </output>
      <button type="button" className="stepper__btn" onClick={() => onChange(Math.min(max, value + 1))} disabled={value >= max} aria-label={`${label}: één meer`}>
        <Plus size={22} aria-hidden="true" />
      </button>
    </div>
  );
}

// ---------------------------------------------------------------- Keuzeveld

export function SelectField({
  label,
  value,
  onChange,
  options,
  empty = 'Geen',
  hint,
}: {
  label: string;
  value: string | null;
  onChange: (v: string | null) => void;
  options: { value: string; label: string }[];
  empty?: string | null;
  hint?: string;
}) {
  const id = useId();
  return (
    <div className="field">
      <label className="field__label" htmlFor={id}>
        {label}
      </label>
      <select id={id} className="select" value={value ?? ''} onChange={(e) => onChange(e.target.value || null)}>
        {empty != null && <option value="">{empty}</option>}
        {options.map((o) => (
          <option key={o.value} value={o.value}>
            {o.label}
          </option>
        ))}
      </select>
      {hint && <p className="field__hint">{hint}</p>}
    </div>
  );
}

// ---------------------------------------------------------------- Doel gehaald (nooit alleen kleur)

export function GoalBadge({ result, compact = false }: { result: GoalResult | null; compact?: boolean }) {
  if (!result) return null;
  const ok = result === 'ok';
  return (
    <span className={`badge ${ok ? 'badge--ok' : 'badge--warn'}`}>
      {ok ? <Check size={14} aria-hidden="true" /> : <TriangleAlert size={14} aria-hidden="true" />}
      {compact && ok ? 'Doel' : GOAL_LABEL[result]}
    </span>
  );
}

// ---------------------------------------------------------------- Kcal en eiwit groot, vet en koolhydraten klein

export function MacroStrip({ m, big = false }: { m: Macros; big?: boolean }) {
  return (
    <dl className={`macros${big ? ' macros--big' : ''}`}>
      <div>
        <dt>Kcal</dt>
        <dd className="num">{kcal(m.kcal)}</dd>
      </div>
      <div>
        <dt>Eiwit</dt>
        <dd className="num">
          {num(m.protein, 1)}
          <small> g</small>
        </dd>
      </div>
      <div>
        <dt>Vet</dt>
        <dd className="num">
          {num(m.fat, 1)}
          <small> g</small>
        </dd>
      </div>
      <div>
        <dt>Koolh.</dt>
        <dd className="num">
          {num(m.carbs, 1)}
          <small> g</small>
        </dd>
      </div>
    </dl>
  );
}

// ---------------------------------------------------------------- Chips (filters)

export function Chip({ pressed, onClick, children }: { pressed: boolean; onClick: () => void; children: ReactNode }) {
  return (
    <button type="button" className="chip" aria-pressed={pressed} onClick={onClick}>
      {pressed && <Check size={14} aria-hidden="true" />}
      {children}
    </button>
  );
}

// ---------------------------------------------------------------- Score 1-5

export function ScoreInput({ value, onChange }: { value: number | null; onChange: (v: number | null) => void }) {
  return (
    <fieldset className="field" style={{ border: 0, padding: 0, margin: 0 }}>
      <legend className="field__label">Score</legend>
      <div className="segmented">
        {[1, 2, 3, 4, 5].map((n) => (
          <button key={n} type="button" className="segmented__item num" aria-pressed={value === n} onClick={() => onChange(value === n ? null : n)}>
            {n}
          </button>
        ))}
      </div>
      <p className="field__hint">Tik nog eens om de score weg te halen.</p>
    </fieldset>
  );
}
