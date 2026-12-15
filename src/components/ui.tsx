import { useEffect, useId, useState, type ReactNode } from 'react';
import { AlertTriangle, ChevronLeft, RotateCw } from 'lucide-react';
import { parseDecimal } from '../lib/calc';
import { toInput } from '../lib/format';

// ---------------------------------------------------------------- Toestanden

export function Loading({ label = 'Even laden…' }: { label?: string }) {
  return (
    <div className="state" role="status" aria-live="polite">
      <div className="spinner" aria-hidden="true" />
      <p className="muted">{label}</p>
    </div>
  );
}

export function EmptyState({ icon, title, text, children }: { icon: ReactNode; title: string; text: string; children?: ReactNode }) {
  return (
    <div className="state">
      <div className="state__icon" aria-hidden="true">
        {icon}
      </div>
      <h2 className="state__title">{title}</h2>
      <p className="state__text">{text}</p>
      {children}
    </div>
  );
}

export function ErrorState({ message, onRetry }: { message: string; onRetry?: () => void }) {
  return (
    <div className="state state--error" role="alert">
      <div className="state__icon" aria-hidden="true">
        <AlertTriangle size={26} />
      </div>
      <h2 className="state__title">Dat lukte niet</h2>
      <p className="state__text">{message}</p>
      {onRetry && (
        <button type="button" className="btn btn--primary" onClick={onRetry}>
          <RotateCw size={18} aria-hidden="true" />
          Probeer opnieuw
        </button>
      )}
    </div>
  );
}

export function Notice({ tone = 'info', children }: { tone?: 'info' | 'warn' | 'error'; children: ReactNode }) {
  return (
    <div className={`notice${tone === 'warn' ? ' notice--warn' : tone === 'error' ? ' notice--error' : ''}`} role={tone === 'error' ? 'alert' : 'status'}>
      {children}
    </div>
  );
}

// ---------------------------------------------------------------- Bovenbalk

export function TopBar({
  title,
  back,
  actions,
}: {
  title: string;
  back?: { label: string; onClick: () => void };
  actions?: ReactNode;
}) {
  const [scrolled, setScrolled] = useState(false);
  useEffect(() => {
    const on = () => setScrolled(window.scrollY > 4);
    on();
    window.addEventListener('scroll', on, { passive: true });
    return () => window.removeEventListener('scroll', on);
  }, []);
  return (
    <header className={`topbar${scrolled ? ' is-scrolled' : ''}`}>
      {back ? (
        <button type="button" className="topbar__back" onClick={back.onClick} aria-label={`Terug naar ${back.label}`}>
          <ChevronLeft size={26} aria-hidden="true" />
          <span>{back.label}</span>
        </button>
      ) : (
        <h1 className="topbar__title">{title}</h1>
      )}
      {back && <h1 className="sr-only">{title}</h1>}
      {actions && <div className="topbar__actions">{actions}</div>}
    </header>
  );
}

// ---------------------------------------------------------------- Velden

/**
 * Getalveld: aanvaardt komma en punt, toont een komma, en geeft null terug als het leeg is.
 * Gebruikt inputmode="decimal" zodat de gsm het juiste toetsenbord toont.
 */
export function NumberField({
  label,
  value,
  onChange,
  unit,
  hint,
  min = 0,
  allowEmpty = true,
  integer = false,
  required = false,
  error,
  autoFocus,
}: {
  label: string;
  value: number | null;
  onChange: (v: number | null) => void;
  unit?: string;
  hint?: string;
  min?: number;
  allowEmpty?: boolean;
  integer?: boolean;
  required?: boolean;
  error?: string | null;
  autoFocus?: boolean;
}) {
  const id = useId();
  const [text, setText] = useState(toInput(value));
  const [touched, setTouched] = useState(false);
  // Waarde van buitenaf gewijzigd (bv. "vul aan tot doel"): het veld volgt, behalve tijdens het typen.
  useEffect(() => {
    if (parseDecimal(text) !== value) setText(toInput(value));
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [value]);
  const parsed = parseDecimal(text);
  let ownError: string | null = null;
  if (text.trim() && parsed == null) ownError = 'Vul een getal in, bv. 12,5';
  else if (parsed != null && parsed < min) ownError = min === 0 ? 'Getallen zijn nooit negatief' : `Minstens ${toInput(min)}`;
  else if (parsed != null && integer && !Number.isInteger(parsed)) ownError = 'Vul een geheel getal in';
  else if (!text.trim() && (required || !allowEmpty)) ownError = 'Vul dit in';
  const shown = error ?? (touched ? ownError : null);
  return (
    <div className="field">
      <label className="field__label" htmlFor={id}>
        {label}
      </label>
      <div className={unit ? 'input-unit' : undefined}>
        <input
          id={id}
          className="input num"
          inputMode="decimal"
          autoComplete="off"
          enterKeyHint="next"
          value={text}
          autoFocus={autoFocus}
          aria-invalid={shown ? 'true' : undefined}
          aria-describedby={shown ? `${id}-err` : hint ? `${id}-hint` : undefined}
          onChange={(e) => {
            setText(e.target.value);
            const p = parseDecimal(e.target.value);
            if (!e.target.value.trim()) onChange(null);
            else if (p != null && p >= min && (!integer || Number.isInteger(p))) onChange(p);
          }}
          onBlur={() => setTouched(true)}
        />
        {unit && (
          <span className="input-unit__unit" aria-hidden="true">
            {unit}
          </span>
        )}
      </div>
      {shown ? (
        <p className="field__error" id={`${id}-err`}>
          {shown}
        </p>
      ) : (
        hint && (
          <p className="field__hint" id={`${id}-hint`}>
            {hint}
          </p>
        )
      )}
    </div>
  );
}

export function TextField({
  label,
  value,
  onChange,
  type = 'text',
  autoComplete,
  hint,
  error,
  required,
  autoFocus,
  placeholder,
}: {
  label: string;
  value: string;
  onChange: (v: string) => void;
  type?: string;
  autoComplete?: string;
  hint?: string;
  error?: string | null;
  required?: boolean;
  autoFocus?: boolean;
  placeholder?: string;
}) {
  const id = useId();
  return (
    <div className="field">
      <label className="field__label" htmlFor={id}>
        {label}
      </label>
      <input
        id={id}
        className="input"
        type={type}
        value={value}
        autoComplete={autoComplete}
        required={required}
        autoFocus={autoFocus}
        placeholder={placeholder}
        aria-invalid={error ? 'true' : undefined}
        aria-describedby={error ? `${id}-err` : hint ? `${id}-hint` : undefined}
        onChange={(e) => onChange(e.target.value)}
      />
      {error ? (
        <p className="field__error" id={`${id}-err`}>
          {error}
        </p>
      ) : (
        hint && (
          <p className="field__hint" id={`${id}-hint`}>
            {hint}
          </p>
        )
      )}
    </div>
  );
}
