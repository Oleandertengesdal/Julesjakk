import { useState, type FormEvent, type ReactNode } from 'react';
import { Link, useNavigate, useSearchParams } from 'react-router';
import { Piece } from '../components/Pieces';
import { Button, ErrorNotice, TextField } from '../components/ui';
import { api, ApiError } from '../lib/api';
import { useAuth } from '../lib/auth';

/** Shared frame for the signed-out pages: the table with a few pieces in the lamplight, and the form. */
function AuthFrame({ title, intro, children }: { title: string; intro?: string; children: ReactNode }) {
  return (
    <div className="grid min-h-dvh lg:grid-cols-[minmax(0,6fr)_minmax(0,5fr)]">
      <aside className="relative isolate hidden overflow-hidden bg-table-deep p-14 lg:flex lg:flex-col">
        <div aria-hidden="true" className="absolute inset-x-[-30%] bottom-0 -z-20 h-[62%] [perspective:34rem]">
          <div className="h-[230%] w-full origin-bottom -translate-y-[57%] [transform:rotateX(58deg)] bg-[conic-gradient(#8a6244_25%,#ecdcb8_0_50%,#8a6244_0_75%,#ecdcb8_0)] bg-[length:15rem_15rem] [mask-image:linear-gradient(to_top,black_30%,transparent_88%)]" />
        </div>
        <div aria-hidden="true" className="absolute inset-0 -z-10 bg-[radial-gradient(60%_50%_at_50%_70%,transparent,rgb(6_26_19/0.82))]" />
        <Piece code="bK" className="absolute bottom-[31%] right-[7%] -z-10 h-40 w-40 rotate-[74deg] drop-shadow-[0_20px_14px_rgb(0_0_0/0.55)]" />
        <Piece code="wN" className="absolute bottom-[9%] left-[16%] -z-10 h-[24rem] w-[24rem] drop-shadow-[0_34px_24px_rgb(0_0_0/0.6)]" />
        <p className="font-display text-6xl font-extrabold leading-none xl:text-7xl">Sjakkportal</p>
        <p className="mt-5 max-w-sm text-xl text-sage">Partiene, ratingen og turneringene til familien.</p>
      </aside>
      <main className="flex items-center px-6 py-12 sm:px-12">
        <div className="mx-auto w-full max-w-sm">
          <p className="mb-8 flex items-center gap-2 font-display text-2xl font-extrabold lg:hidden"><Piece code="wN" className="h-11 w-11" />Sjakkportal</p>
          <h1 className="text-5xl">{title}</h1>
          {intro && <p className="mt-3 text-sage">{intro}</p>}
          <div className="mt-8">{children}</div>
        </div>
      </main>
    </div>
  );
}

function useSubmit<T>(action: () => Promise<T>, onDone: (result: T) => void) {
  const [error, setError] = useState<ApiError | null>(null);
  const [busy, setBusy] = useState(false);
  async function submit(event: FormEvent) {
    event.preventDefault();
    setBusy(true);
    setError(null);
    try {
      onDone(await action());
    } catch (e) {
      setError(e as ApiError);
    } finally {
      setBusy(false);
    }
  }
  return { error, busy, submit };
}

/**
 * Only same-site paths are accepted as a redirect target after login. The browser decides what is
 * same-site, because it reads more as "//other.site" than meets the eye: "/\\other.site", for one.
 */
function safeNext(next: string | null): string {
  if (!next?.startsWith('/')) return '/';
  try {
    const url = new URL(next, window.location.origin);
    return url.origin === window.location.origin ? url.pathname + url.search + url.hash : '/';
  } catch {
    return '/';
  }
}

export function LoginPage() {
  const { login } = useAuth();
  const navigate = useNavigate();
  const [params] = useSearchParams();
  const [username, setUsername] = useState('');
  const [password, setPassword] = useState('');
  const { error, busy, submit } = useSubmit(() => login(username, password), (user) =>
    navigate(user.mustChangePassword ? '/change-password' : safeNext(params.get('next')), { replace: true }));

  return (
    <AuthFrame title="Logg inn">
      {params.get('endret') === 'passord' && (
        <p role="status" className="mb-4 well px-4 py-3 font-bold text-mint">
          Passordet er endret. Logg inn med det nye passordet.
        </p>
      )}
      <form onSubmit={submit} className="flex flex-col gap-4" noValidate>
        <TextField label="Brukernavn" autoComplete="username" value={username} onChange={(e) => setUsername(e.target.value)} required autoFocus />
        <TextField label="Passord" type="password" autoComplete="current-password" value={password} onChange={(e) => setPassword(e.target.value)} required />
        <ErrorNotice error={error} />
        <Button type="submit" variant="primary" size="lg" disabled={busy || !username || !password}>{busy ? 'Logger inn…' : 'Logg inn'}</Button>
      </form>
      <p className="mt-6 text-sm text-sage">
        Har du fått en invitasjonskode? <Link to="/register" className="font-semibold text-brass underline">Opprett konto</Link>
      </p>
      <p className="mt-2 text-sm text-sage">Glemt passordet? Be en administrator om en lenke for å lage nytt.</p>
    </AuthFrame>
  );
}

export function RegisterPage() {
  const navigate = useNavigate();
  const { login } = useAuth();
  const [params] = useSearchParams();
  const [form, setForm] = useState({ inviteCode: params.get('kode') ?? '', username: '', displayName: '', password: '' });
  const set = (field: keyof typeof form) => (e: React.ChangeEvent<HTMLInputElement>) => setForm({ ...form, [field]: e.target.value });
  const { error, busy, submit } = useSubmit(async () => {
    await api.post('/api/auth/register', form);
    return login(form.username, form.password);
  }, () => navigate('/', { replace: true }));

  return (
    <AuthFrame title="Opprett konto" intro="Du trenger en invitasjonskode fra en administrator i familien.">
      <form onSubmit={submit} className="flex flex-col gap-4" noValidate>
        <TextField label="Invitasjonskode" value={form.inviteCode} onChange={set('inviteCode')} autoCapitalize="characters" required error={error?.fieldErrors.inviteCode} />
        <TextField label="Navn som vises" value={form.displayName} onChange={set('displayName')} placeholder="For eksempel Bestefar" required error={error?.fieldErrors.displayName} />
        <TextField label="Brukernavn" value={form.username} onChange={set('username')} autoComplete="username" hint="3–32 tegn: bokstaver, tall, punktum eller bindestrek." required error={error?.fieldErrors.username} />
        <TextField label="Passord" type="password" value={form.password} onChange={set('password')} autoComplete="new-password" hint="Minst 8 tegn." required error={error?.fieldErrors.password} />
        <ErrorNotice error={error} />
        <Button type="submit" variant="primary" disabled={busy}>{busy ? 'Oppretter…' : 'Opprett konto'}</Button>
      </form>
      <p className="mt-6 text-sm text-sage">Har du allerede konto? <Link to="/login" className="font-semibold text-brass underline">Logg inn</Link></p>
    </AuthFrame>
  );
}

export function ResetPasswordPage() {
  const [params] = useSearchParams();
  const [password, setPassword] = useState('');
  const [done, setDone] = useState(false);
  const token = params.get('token') ?? '';
  const { error, busy, submit } = useSubmit(() => api.post('/api/auth/reset-password', { token, newPassword: password }), () => setDone(true));

  return (
    <AuthFrame title="Lag nytt passord">
      {done ? (
        <div className="flex flex-col gap-4">
          <p>Passordet er endret. Du kan logge inn med det nye passordet nå.</p>
          <Link to="/login" className="font-semibold text-brass underline">Logg inn</Link>
        </div>
      ) : (
        <form onSubmit={submit} className="flex flex-col gap-4" noValidate>
          {!token && <p className="text-coral">Lenken mangler en kode. Be administratoren om en ny lenke.</p>}
          <TextField label="Nytt passord" type="password" autoComplete="new-password" hint="Minst 8 tegn." value={password} onChange={(e) => setPassword(e.target.value)} />
          <ErrorNotice error={error} />
          <Button type="submit" variant="primary" disabled={busy || !token}>Lagre nytt passord</Button>
        </form>
      )}
    </AuthFrame>
  );
}

export function ChangePasswordPage() {
  const { user, logout } = useAuth();
  const navigate = useNavigate();
  const [current, setCurrent] = useState('');
  const [next, setNext] = useState('');
  const { error, busy, submit } = useSubmit(() => api.post('/api/auth/change-password', { currentPassword: current, newPassword: next }), async () => {
    // Changing the password ends every session, including this one. Leave this page first, so its
    // sign-in guard doesn't send the user back here after they log in again.
    navigate('/login?endret=passord', { replace: true });
    await logout();
  });

  return (
    <AuthFrame title="Velg nytt passord" intro={user?.mustChangePassword ? 'Du logget inn med et midlertidig passord. Velg ditt eget før du fortsetter.' : undefined}>
      <form onSubmit={submit} className="flex flex-col gap-4" noValidate>
        <TextField label="Nåværende passord" type="password" autoComplete="current-password" value={current} onChange={(e) => setCurrent(e.target.value)} />
        <TextField label="Nytt passord" type="password" autoComplete="new-password" hint="Minst 8 tegn, ikke likt brukernavnet." value={next} onChange={(e) => setNext(e.target.value)} />
        <ErrorNotice error={error} />
        <Button type="submit" variant="primary" disabled={busy || !current || !next}>Lagre og logg inn på nytt</Button>
      </form>
    </AuthFrame>
  );
}
