import { createContext, useCallback, useContext, useEffect, useRef, useState, type ReactNode } from 'react';

type Toast = { id: number; text: string; action?: { label: string; onClick: () => void }; ms: number };

const Ctx = createContext<(text: string, opts?: { action?: Toast['action']; ms?: number }) => void>(() => {});

/** Korte melding onderaan, eventueel met een knop zoals "Maak ongedaan". */
export function ToastProvider({ children }: { children: ReactNode }) {
  const [toast, setToast] = useState<Toast | null>(null);
  const timer = useRef<number | undefined>(undefined);
  const show = useCallback((text: string, opts: { action?: Toast['action']; ms?: number } = {}) => {
    setToast({ id: Date.now(), text, action: opts.action, ms: opts.ms ?? (opts.action ? 6000 : 2600) });
  }, []);
  useEffect(() => {
    if (!toast) return;
    window.clearTimeout(timer.current);
    timer.current = window.setTimeout(() => setToast(null), toast.ms);
    return () => window.clearTimeout(timer.current);
  }, [toast]);
  return (
    <Ctx.Provider value={show}>
      {children}
      <div aria-live="polite" role="status">
        {toast && (
          <div className="toast" key={toast.id}>
            <span>{toast.text}</span>
            {toast.action && (
              <button
                type="button"
                className="btn btn--ghost"
                onClick={() => {
                  toast.action!.onClick();
                  setToast(null);
                }}
              >
                {toast.action.label}
              </button>
            )}
          </div>
        )}
      </div>
    </Ctx.Provider>
  );
}

export const useToast = () => useContext(Ctx);
