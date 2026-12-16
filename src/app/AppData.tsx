import { createContext, useCallback, useContext, useEffect, useMemo, useState, type ReactNode } from 'react';
import type { Session } from '@supabase/supabase-js';
import { supabase } from '../lib/supabase';
import * as db from '../lib/db';
import * as offline from '../lib/offline';
import type { MealKind, OptionRow, PortionGoalRow, SettingsRow, Theme } from '../lib/database.types';
import type { Goal } from '../lib/calc';

// ---------------------------------------------------------------- Login-sessie

const SessionCtx = createContext<{ session: Session | null; ready: boolean }>({ session: null, ready: false });

export function SessionProvider({ children }: { children: ReactNode }) {
  const [session, setSession] = useState<Session | null>(null);
  const [ready, setReady] = useState(false);
  useEffect(() => {
    supabase.auth.getSession().then(({ data }) => {
      setSession(data.session);
      setReady(true);
    });
    const { data } = supabase.auth.onAuthStateChange((_e, s) => setSession(s));
    return () => data.subscription.unsubscribe();
  }, []);
  return <SessionCtx.Provider value={{ session, ready }}>{children}</SessionCtx.Provider>;
}

export const useSession = () => useContext(SessionCtx);

// ---------------------------------------------------------------- Instellingen, doelen, keuzelijsten

interface Basics {
  settings: SettingsRow;
  goals: PortionGoalRow[];
  options: OptionRow[];
  goalFor: (kind: MealKind) => Goal | null;
  dayGoal: Goal | null;
  optionsOf: (list: OptionRow['list']) => string[];
  reload: () => Promise<void>;
  patchSettings: (p: Partial<SettingsRow>) => void;
}

const BasicsCtx = createContext<Basics | null>(null);

export function useBasics() {
  const v = useContext(BasicsCtx);
  if (!v) throw new Error('useBasics buiten BasicsProvider');
  return v;
}

export type BasicsState = { status: 'loading' } | { status: 'error'; error: string } | { status: 'ready' };

export function BasicsProvider({ children, fallback }: { children: ReactNode; fallback: (s: BasicsState, retry: () => void) => ReactNode }) {
  const [state, setState] = useState<BasicsState>({ status: 'loading' });
  const [data, setData] = useState<{ settings: SettingsRow; goals: PortionGoalRow[]; options: OptionRow[] } | null>(null);

  const { session } = useSession();
  const key = offline.keys(session?.user.id ?? 'anon').basics;

  const load = useCallback(async () => {
    try {
      await db.ensureDefaults();
      const [settings, goals, options] = await Promise.all([db.getSettings(), db.getPortionGoals(), db.getOptions()]);
      setData({ settings, goals, options });
      setState({ status: 'ready' });
      void offline.setItem(key, { settings, goals, options });
    } catch (e) {
      // Offline: verder met de kopie van dit toestel, als die er is.
      const cached = offline.isNetworkError(e) ? await offline.getItem<{ settings: SettingsRow; goals: PortionGoalRow[]; options: OptionRow[] }>(key) : undefined;
      if (cached) {
        setData(cached);
        setState({ status: 'ready' });
      } else {
        setState({ status: 'error', error: (e as Error).message });
      }
    }
  }, [key]);

  useEffect(() => {
    load();
  }, [load]);

  // Thema toepassen
  const theme: Theme = data?.settings.theme ?? 'system';
  useEffect(() => {
    const el = document.documentElement;
    if (theme === 'system') el.removeAttribute('data-theme');
    else el.setAttribute('data-theme', theme);
  }, [theme]);

  const value = useMemo<Basics | null>(() => {
    if (!data) return null;
    const goalFor = (kind: MealKind): Goal | null => {
      const g = data.goals.find((x) => x.kind === kind);
      if (!g || (g.max_kcal == null && g.min_protein == null)) return null;
      return { maxKcal: g.max_kcal, minProtein: g.min_protein };
    };
    const s = data.settings;
    return {
      ...data,
      goalFor,
      dayGoal: s.day_max_kcal == null && s.day_min_protein == null ? null : { maxKcal: s.day_max_kcal, minProtein: s.day_min_protein },
      optionsOf: (list) => data.options.filter((o) => o.list === list).sort((a, b) => a.position - b.position).map((o) => o.value),
      reload: load,
      patchSettings: (p) => setData((d) => (d ? { ...d, settings: { ...d.settings, ...p } } : d)),
    };
  }, [data, load]);

  if (state.status !== 'ready' || !value) {
    return <>{fallback(state, () => {
      setState({ status: 'loading' });
      load();
    })}</>;
  }
  return <BasicsCtx.Provider value={value}>{children}</BasicsCtx.Provider>;
}
