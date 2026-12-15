import { useCallback, useEffect, useLayoutEffect, type ReactNode } from 'react';
import { Link, useLocation, useNavigate, useNavigationType } from 'react-router-dom';
import { CalendarDays, Settings, ShoppingBasket, Snowflake, Sun, Utensils } from 'lucide-react';
import { Logo } from '../components/Logo';
import { TopBar } from '../components/ui';

export interface TabDef {
  path: string;
  label: string;
  icon: ReactNode;
}

// Elk icoon heeft in de hele app maar één betekenis.
export const TABS: TabDef[] = [
  { path: '/vandaag', label: 'Vandaag', icon: <Sun size={24} aria-hidden="true" /> },
  { path: '/meals', label: 'Meals', icon: <Utensils size={24} aria-hidden="true" /> },
  { path: '/week', label: 'Week', icon: <CalendarDays size={24} aria-hidden="true" /> },
  { path: '/boodschappen', label: 'Boodschappen', icon: <ShoppingBasket size={24} aria-hidden="true" /> },
  { path: '/vriezer', label: 'Vriezer', icon: <Snowflake size={24} aria-hidden="true" /> },
];

const LAST_KEY = 'mealprep:last-path';
const SCROLL_KEY = 'mealprep:scroll';

function readJSON<T>(key: string, fallback: T): T {
  try {
    return JSON.parse(sessionStorage.getItem(key) || '') as T;
  } catch {
    return fallback;
  }
}
function writeJSON(key: string, v: unknown) {
  try {
    sessionStorage.setItem(key, JSON.stringify(v));
  } catch {
    /* privémodus: dan onthoudt de app het gewoon niet */
  }
}

/** Bij welke tab hoort een adres? Instellingen en wat eronder valt horen bij geen tab. */
export function tabOf(pathname: string): string | null {
  return TABS.find((t) => pathname === t.path || pathname.startsWith(t.path + '/'))?.path ?? null;
}

/** Elke tab onthoudt waar je was; elke lijst onthoudt waar je stond. */
export function useNavMemory() {
  const loc = useLocation();
  const navType = useNavigationType();
  const full = loc.pathname + loc.search;

  useEffect(() => {
    const tab = tabOf(loc.pathname);
    if (!tab) return;
    const last = readJSON<Record<string, string>>(LAST_KEY, {});
    last[tab] = full;
    writeJSON(LAST_KEY, last);
  }, [full, loc.pathname]);

  // Scrollpositie bewaren per adres, en terugzetten bij terug (POP).
  useLayoutEffect(() => {
    const scrolls = readJSON<Record<string, number>>(SCROLL_KEY, {});
    if (navType === 'POP' && scrolls[full] != null) {
      const y = scrolls[full];
      requestAnimationFrame(() => window.scrollTo(0, y));
    } else {
      window.scrollTo(0, 0);
    }
    return () => {
      const s = readJSON<Record<string, number>>(SCROLL_KEY, {});
      s[full] = window.scrollY;
      writeJSON(SCROLL_KEY, s);
    };
  }, [full, navType]);
}

export function TabBar({ badges }: { badges: Partial<Record<string, number>> }) {
  const loc = useLocation();
  const navigate = useNavigate();
  const active = tabOf(loc.pathname);
  return (
    <nav className="tabbar" aria-label="Hoofdmenu">
      <div className="tabbar__brand" aria-hidden="true">
        <Logo size={32} />
        Mealprep
      </div>
      {TABS.map((t) => {
        const isActive = active === t.path;
        const badge = badges[t.path];
        return (
          <Link
            key={t.path}
            to={t.path}
            className="tab"
            aria-current={isActive ? 'page' : undefined}
            onClick={(e) => {
              e.preventDefault();
              // Nog eens tikken op de actieve tab brengt je naar het begin; anders terug naar waar je was.
              if (isActive) {
                if (loc.pathname + loc.search !== t.path) navigate(t.path);
                else window.scrollTo({ top: 0, behavior: 'smooth' });
              } else {
                const last = readJSON<Record<string, string>>(LAST_KEY, {});
                navigate(last[t.path] ?? t.path);
              }
            }}
          >
            <span className="tab__icon">{t.icon}</span>
            <span>{t.label}</span>
            {badge ? (
              <span className="tab__badge num" aria-label={`${badge} ${t.path === '/vriezer' ? 'eerst opeten' : 'nog open'}`}>
                {badge}
              </span>
            ) : null}
          </Link>
        );
      })}
    </nav>
  );
}

/** Terug: naar het vorige scherm als dat in de app was, anders naar een vaste plek. */
export function useBack(fallback: string) {
  const navigate = useNavigate();
  return useCallback(() => {
    const idx = (window.history.state as { idx?: number } | null)?.idx ?? 0;
    if (idx > 0) navigate(-1);
    else navigate(fallback, { replace: true });
  }, [navigate, fallback]);
}

/** Bovenbalk + inhoud. Op de vijf hoofdschermen staat rechts het tandwiel voor Instellingen. */
export function Screen({
  title,
  back,
  actions,
  main = false,
  wide = false,
  children,
}: {
  title: string;
  back?: { label: string; to: string };
  actions?: ReactNode;
  main?: boolean;
  wide?: boolean;
  children: ReactNode;
}) {
  const goBack = useBack(back?.to ?? '/vandaag');
  useEffect(() => {
    document.title = `${title} · Mealprep`;
  }, [title]);
  return (
    <>
      <TopBar
        title={title}
        back={back ? { label: back.label, onClick: goBack } : undefined}
        actions={
          <>
            {actions}
            {main && (
              <Link to="/instellingen" className="icon-btn" aria-label="Instellingen">
                <Settings size={24} aria-hidden="true" />
              </Link>
            )}
          </>
        }
      />
      <main className={`main${wide ? ' main--wide' : ''}`} id="inhoud">
        <div className="page">{children}</div>
      </main>
    </>
  );
}
