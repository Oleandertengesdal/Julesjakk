import { useState, type FormEvent } from 'react';
import { Link } from 'react-router';
import { Button, ErrorNotice, PageTitle, PlayerBadge, SectionTitle, TextField } from '../components/ui';
import { api, ApiError } from '../lib/api';
import { useAuth } from '../lib/auth';
import type { User } from '../lib/types';

const SECTION = 'flex flex-col gap-4 rounded-xl border-2 border-mist bg-card px-5 py-5';

/** Your name (and, for an admin, your username). Players change the name others see; usernames only an admin. */
function Profile() {
  const { user, reload } = useAuth();
  const isAdmin = user?.role === 'ADMIN';
  const [displayName, setDisplayName] = useState(user?.displayName ?? '');
  const [username, setUsername] = useState(user?.username ?? '');
  const [error, setError] = useState<ApiError | null>(null);
  const [saved, setSaved] = useState(false);
  if (!user) return null;

  async function save(event: FormEvent) {
    event.preventDefault();
    setError(null);
    setSaved(false);
    try {
      if (isAdmin) {
        await api.put<User>(`/api/admin/users/${user!.id}/profile`, {
          displayName: displayName.trim(),
          ...(username.trim().toLowerCase() !== user!.username ? { username: username.trim() } : {}),
        });
      } else {
        await api.put<User>('/api/users/me/profile', { displayName: displayName.trim() });
      }
      await reload();
      setSaved(true);
    } catch (e) {
      setError(e as ApiError);
    }
  }

  return (
    <form onSubmit={save} className={SECTION} noValidate aria-labelledby="profil">
      <div className="flex items-center gap-4">
        <PlayerBadge player={{ ...user, displayName: displayName || user.displayName }} size="lg" />
        <SectionTitle id="profil">Navnet ditt</SectionTitle>
      </div>
      <TextField label="Navn som vises" hint="Det familien ser på topplister og i partier." value={displayName}
        onChange={(e) => setDisplayName(e.target.value)} maxLength={64} error={error?.fieldErrors.displayName} />
      {isAdmin ? (
        <TextField label="Brukernavn" hint="Det du logger inn med. 3–32 tegn: bokstaver a–z, tall, punktum, bindestrek eller understrek."
          value={username} onChange={(e) => setUsername(e.target.value)} autoComplete="username" error={error?.fieldErrors.username} />
      ) : (
        <p className="text-slate">Brukernavnet ditt er <strong className="text-ink">{user.username}</strong>. Vil du bytte det, kan en administrator gjøre det.</p>
      )}
      <ErrorNotice error={error} />
      {saved && <p role="status" className="font-bold text-moss">Lagret.</p>}
      <div><Button type="submit" variant="primary">Lagre navnet</Button></div>
    </form>
  );
}

export default function SettingsPage() {
  const { user, reload, logout } = useAuth();
  const [lichess, setLichess] = useState(user?.lichessUsername ?? '');
  const [chessCom, setChessCom] = useState(user?.chessComUsername ?? '');
  const [error, setError] = useState<ApiError | null>(null);
  const [saved, setSaved] = useState(false);

  async function save(event: FormEvent) {
    event.preventDefault();
    setError(null);
    setSaved(false);
    try {
      await api.put<User>('/api/users/me/accounts', { lichessUsername: lichess.trim(), chessComUsername: chessCom.trim() });
      await reload();
      setSaved(true);
    } catch (e) {
      setError(e as ApiError);
    }
  }

  return (
    <div className="flex max-w-2xl flex-col gap-8">
      <PageTitle>Min profil</PageTitle>
      <Profile />
      <form onSubmit={save} className={SECTION} noValidate aria-labelledby="kontoer">
        <SectionTitle id="kontoer">Kontoer på nett</SectionTitle>
        <p className="text-slate">Brukes til å kjenne deg igjen når partier importeres fra Lichess eller Chess.com.</p>
        <TextField label="Brukernavn på Lichess" value={lichess} onChange={(e) => setLichess(e.target.value)} error={error?.fieldErrors.lichessUsername} />
        <TextField label="Brukernavn på Chess.com" value={chessCom} onChange={(e) => setChessCom(e.target.value)} error={error?.fieldErrors.chessComUsername} />
        <ErrorNotice error={error} />
        {saved && <p role="status" className="font-bold text-moss">Lagret.</p>}
        <div><Button type="submit" variant="primary">Lagre</Button></div>
      </form>
      <section className={SECTION} aria-labelledby="innlogging">
        <SectionTitle id="innlogging">Passord og innlogging</SectionTitle>
        <div className="flex flex-wrap gap-3">
          <Link to="/change-password" className="inline-flex min-h-12 items-center rounded-lg border-2 border-felt bg-card px-5 font-bold text-felt hover:bg-felt hover:text-snow">Bytt passord</Link>
          <Button variant="quiet" onClick={() => void logout()}>Logg ut</Button>
        </div>
      </section>
    </div>
  );
}
