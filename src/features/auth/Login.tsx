import { useState, type FormEvent } from 'react';
import { LogIn } from 'lucide-react';
import { Logo } from '../../components/Logo';
import { Notice, TextField } from '../../components/ui';
import { signIn } from '../../lib/db';

/** Inloggen met e-mail en wachtwoord. Er is geen registratiescherm: je gebruiker maak je in Supabase (zie README). */
export function Login() {
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  async function submit(e: FormEvent) {
    e.preventDefault();
    setError(null);
    if (!email.trim() || !password) {
      setError('Vul je e-mailadres en wachtwoord in.');
      return;
    }
    setBusy(true);
    try {
      await signIn(email, password);
    } catch (err) {
      setError((err as Error).message);
      setBusy(false);
    }
  }

  return (
    <main className="auth">
      <div className="auth__box">
        <div className="brand">
          <Logo size={48} />
          <span className="brand__name">Mealprep</span>
        </div>
        <div className="stack">
          <h1 style={{ fontSize: 'var(--fs-xl)' }}>Log in</h1>
          <p className="muted">Je blijft ingelogd op dit toestel.</p>
        </div>
        <form className="stack-lg" onSubmit={submit} noValidate>
          <TextField label="E-mailadres" type="email" autoComplete="username" value={email} onChange={setEmail} autoFocus />
          <TextField label="Wachtwoord" type="password" autoComplete="current-password" value={password} onChange={setPassword} />
          {error && <Notice tone="error">{error}</Notice>}
          <button type="submit" className="btn btn--primary btn--block" disabled={busy}>
            <LogIn size={18} aria-hidden="true" />
            {busy ? 'Bezig met inloggen…' : 'Inloggen'}
          </button>
        </form>
      </div>
    </main>
  );
}
