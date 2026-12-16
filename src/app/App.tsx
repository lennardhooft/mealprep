import { createBrowserRouter, Navigate, Outlet, RouterProvider, useLocation } from 'react-router-dom';
import { BasicsProvider, SessionProvider, useBasics, useSession } from './AppData';
import { StoreProvider } from './Store';
import { TabBar, useNavMemory } from './nav';
import { ToastProvider } from '../components/toast';
import { ErrorState, Loading } from '../components/ui';
import { Login } from '../features/auth/Login';
import { Onboarding } from '../features/start/Onboarding';
import { Instellingen } from '../features/instellingen/Instellingen';
import { VandaagScreen } from '../features/vandaag/VandaagScreen';
import { WeekScreen } from '../features/week/WeekScreen';
import { BoodschappenScreen, useShoppingBadge } from '../features/boodschappen/BoodschappenScreen';
import { VriezerScreen } from '../features/vriezer/VriezerScreen';
import { useStore } from './Store';
import { MealsScreen } from '../features/meals/MealsScreen';
import { MealCard } from '../features/meals/MealCard';
import { MealEditor } from '../features/meals/MealEditor';
import { CookMode } from '../features/meals/CookMode';
import { Compare } from '../features/meals/Compare';
import { IngredientsScreen } from '../features/ingredienten/IngredientsScreen';
import { configError } from '../lib/supabase';

// Elk scherm en elke meal heeft een eigen adres.
const router = createBrowserRouter(
  [
    {
      element: <Root />,
      children: [
        { path: '/', element: <Navigate to="/vandaag" replace /> },
        { path: '/vandaag', element: <VandaagScreen /> },
        { path: '/meals', element: <MealsScreen /> },
        { path: '/meals/nieuw', element: <MealEditor key="nieuw" /> },
        { path: '/meals/vergelijk', element: <Compare /> },
        { path: '/meals/:id', element: <MealCard /> },
        { path: '/meals/:id/bewerken', element: <MealEditor /> },
        { path: '/meals/:id/koken', element: <CookMode /> },
        { path: '/ingredienten', element: <IngredientsScreen /> },
        { path: '/week', element: <WeekScreen /> },
        { path: '/boodschappen', element: <BoodschappenScreen /> },
        { path: '/vriezer', element: <VriezerScreen /> },
        { path: '/instellingen', element: <Instellingen /> },
        { path: '*', element: <Navigate to="/vandaag" replace /> },
      ],
    },
  ],
  { basename: import.meta.env.BASE_URL.replace(/\/$/, '') },
);

export function App() {
  if (configError) {
    return (
      <main className="auth">
        <ErrorState message={configError} />
      </main>
    );
  }
  return <RouterProvider router={router} />;
}

function Root() {
  return (
    <ToastProvider>
      <SessionProvider>
        <Gate />
      </SessionProvider>
    </ToastProvider>
  );
}

function Gate() {
  const { session, ready } = useSession();
  if (!ready) return <Loading />;
  if (!session) return <Login />;
  const fallback = (s: { status: string; error?: string }, retry: () => void) =>
    s.status === 'error' ? (
      <main className="auth">
        <ErrorState message={s.error ?? 'Er ging iets mis.'} onRetry={retry} />
      </main>
    ) : (
      <Loading label="Je gegevens laden…" />
    );
  return (
    <BasicsProvider key={session.user.id} fallback={fallback}>
      <Onboarded>
        <StoreProvider fallback={fallback}>
          <Shell />
        </StoreProvider>
      </Onboarded>
    </BasicsProvider>
  );
}

function Onboarded({ children }: { children: React.ReactNode }) {
  const { settings } = useBasics();
  if (!settings.onboarded) return <Onboarding />;
  return <>{children}</>;
}

function Shell() {
  const loc = useLocation();
  useNavMemory();
  const cooking = /\/koken$/.test(loc.pathname);
  return (
    <div className={`shell${cooking ? ' is-cooking' : ''}`}>
      <Outlet />
      {!cooking && <Tabs />}
    </div>
  );
}

/** Bolletjes op de tabs: wat eerst op moet uit de vriezer, en wat nog gekocht moet worden. */
function Tabs() {
  const { meals } = useStore();
  const shop = useShoppingBadge();
  const urgent = meals.filter((m) => m.inFreezer > 0 && (m.freezerStatus === 'eerst_opeten' || m.freezerStatus === 'over_datum')).length;
  return <TabBar badges={{ '/vriezer': urgent, '/boodschappen': shop }} />;
}
