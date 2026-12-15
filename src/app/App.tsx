import { BrowserRouter, Navigate, Route, Routes } from 'react-router-dom';
import { BasicsProvider, SessionProvider, useBasics, useSession } from './AppData';
import { TabBar, useNavMemory } from './nav';
import { ToastProvider } from '../components/toast';
import { ErrorState, Loading } from '../components/ui';
import { Login } from '../features/auth/Login';
import { Onboarding } from '../features/start/Onboarding';
import { Instellingen } from '../features/instellingen/Instellingen';
import { BoodschappenScreen, VandaagScreen, VriezerScreen, WeekScreen } from '../features/screens';
import { MealsScreen } from '../features/meals/MealsScreen';
import { configError } from '../lib/supabase';

export function App() {
  if (configError) {
    return (
      <main className="auth">
        <ErrorState message={configError} />
      </main>
    );
  }
  return (
    <BrowserRouter basename={import.meta.env.BASE_URL.replace(/\/$/, '')}>
      <ToastProvider>
        <SessionProvider>
          <Gate />
        </SessionProvider>
      </ToastProvider>
    </BrowserRouter>
  );
}

function Gate() {
  const { session, ready } = useSession();
  if (!ready) return <Loading />;
  if (!session) return <Login />;
  return (
    <BasicsProvider
      key={session.user.id}
      fallback={(s, retry) =>
        s.status === 'error' ? (
          <main className="auth">
            <ErrorState message={s.error} onRetry={retry} />
          </main>
        ) : (
          <Loading label="Je gegevens laden…" />
        )
      }
    >
      <Shell />
    </BasicsProvider>
  );
}

function Shell() {
  const { settings } = useBasics();
  useNavMemory();
  if (!settings.onboarded) return <Onboarding />;
  return (
    <div className="shell">
      <Routes>
        <Route path="/" element={<Navigate to="/vandaag" replace />} />
        <Route path="/vandaag" element={<VandaagScreen />} />
        <Route path="/meals/*" element={<MealsScreen />} />
        <Route path="/week" element={<WeekScreen />} />
        <Route path="/boodschappen" element={<BoodschappenScreen />} />
        <Route path="/vriezer" element={<VriezerScreen />} />
        <Route path="/instellingen" element={<Instellingen />} />
        <Route path="*" element={<Navigate to="/vandaag" replace />} />
      </Routes>
      <TabBar badges={{}} />
    </div>
  );
}
