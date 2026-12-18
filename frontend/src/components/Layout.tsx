import { useEffect, useState, type ReactNode } from 'react';
import { NavLink, Outlet, useLocation, useNavigate } from 'react-router';
import { useAuth } from '../lib/auth';
import type { Game } from '../lib/types';
import { useResync } from '../lib/live';
import { onPendingGamesChanged } from '../lib/pending';
import { useApi } from '../lib/useApi';
import { PlayerBadge } from './ui';

/** Simple line icons for the phone bar; each sits above its word, never alone. */
const ICONS: Record<string, ReactNode> = {
  home: <path d="M4 11.5 12 5l8 6.5V20a1 1 0 0 1-1 1h-4.5v-6h-5v6H5a1 1 0 0 1-1-1z" />,
  new: <><rect x="4" y="4" width="16" height="16" rx="2" /><path d="M12 8.5v7M8.5 12h7" /></>,
  top: <path d="M7 4h10v4a5 5 0 0 1-10 0zM7 6H4.5a2.5 2.5 0 0 0 2.6 3.4M17 6h2.5a2.5 2.5 0 0 1-2.6 3.4M12 13v4M8.5 20h7l-1-3h-5z" />,
  book: <path d="M5 5.5A2.5 2.5 0 0 1 7.5 3H19v15H7.5A2.5 2.5 0 0 0 5 20.5zM5 20.5A2.5 2.5 0 0 0 7.5 23H19v-5" />,
  menu: <path d="M4 7h16M4 12h16M4 17h16" />,
};

function Icon({ name }: { name: keyof typeof ICONS }) {
  return (
    <svg viewBox="0 0 24 24" width="26" height="26" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
      {ICONS[name]}
    </svg>
  );
}

function Waiting({ count }: { count?: number }) {
  if (!count) return null;
  return (
    <span className="ml-1.5 inline-grid min-w-6 place-items-center rounded-full bg-berry px-1.5 text-sm font-bold text-white tabular" aria-label={`${count} venter`}>
      {count}
    </span>
  );
}

function TopLink({ to, children, count }: { to: string; children: string; count?: number }) {
  return (
    <NavLink
      to={to}
      end={to === '/'}
      className={({ isActive }) =>
        `relative inline-flex items-center whitespace-nowrap rounded-md px-2.5 py-2 font-bold 2xl:px-3 ${isActive ? 'bg-snow text-felt' : 'text-birch hover:bg-felt hover:text-snow'}`}
    >
      {children}
      <Waiting count={count} />
    </NavLink>
  );
}

function BarLink({ to, icon, children, count }: { to: string; icon: keyof typeof ICONS; children: string; count?: number }) {
  return (
    <NavLink
      to={to}
      end={to === '/'}
      className={({ isActive }) =>
        `relative flex flex-1 flex-col items-center gap-0.5 py-2 text-sm font-bold ${isActive ? 'text-felt' : 'text-slate'}`}
    >
      {({ isActive }) => (
        <>
          <span className={`grid h-9 w-14 place-items-center rounded-full ${isActive ? 'bg-birch' : ''}`}><Icon name={icon} /></span>
          {children}
          {!!count && <span className="absolute right-[18%] top-1 grid min-w-6 place-items-center rounded-full bg-berry px-1 text-xs font-bold text-white" aria-label={`${count} venter`}>{count}</span>}
        </>
      )}
    </NavLink>
  );
}

/** Everything that does not fit in the phone bar. */
function MenuSheet({ onClose, isAdmin, onLogout }: { onClose: () => void; isAdmin: boolean; onLogout: () => void }) {
  const links: [string, string][] = [['/tournaments', 'Turneringer'], ['/players', 'Spillere'], ['/tv', 'TV-visning'], ['/settings', 'Min profil og innstillinger']];
  if (isAdmin) links.push(['/admin', 'Admin']);
  return (
    <div className="fixed inset-0 z-40 sm:hidden" role="dialog" aria-modal="true" aria-label="Meny">
      <button type="button" className="absolute inset-0 bg-ink/40" aria-label="Lukk menyen" onClick={onClose} />
      <div className="absolute inset-x-0 bottom-0 rounded-t-2xl border-t-4 border-brass bg-snow px-4 pb-8 pt-4">
        <div className="mb-2 flex items-center justify-between">
          <p className="font-display text-2xl font-bold text-felt">Meny</p>
          <button type="button" onClick={onClose} className="min-h-12 rounded-lg px-4 font-bold text-felt">Lukk</button>
        </div>
        <nav aria-label="Flere sider" className="ruled flex flex-col">
          {links.map(([to, label]) => (
            <NavLink key={to} to={to} onClick={onClose} className="flex min-h-14 items-center text-xl font-bold text-ink">{label}</NavLink>
          ))}
          <button type="button" onClick={onLogout} className="flex min-h-14 items-center text-xl font-bold text-berry">Logg ut</button>
        </nav>
      </div>
    </div>
  );
}

export function Layout() {
  const { user, logout } = useAuth();
  const navigate = useNavigate();
  const location = useLocation();
  const pending = useApi<Game[]>(user ? '/api/games/pending' : null);
  const [menuOpen, setMenuOpen] = useState(false);
  const waiting = pending.data?.length;
  const isAdmin = user?.role === 'ADMIN';
  const { reload: recount } = pending;

  useEffect(() => setMenuOpen(false), [location.pathname]);
  // The count follows confirmations made on any page, and catches up after the phone was away.
  useEffect(() => onPendingGamesChanged(() => void recount()), [recount]);
  useResync(() => void recount());

  async function signOut() {
    setMenuOpen(false);
    await logout();
    navigate('/login');
  }

  return (
    <div className="flex min-h-dvh flex-col">
      <a href="#innhold" className="sr-only focus:not-sr-only focus:absolute focus:left-2 focus:top-2 focus:z-50 focus:bg-card focus:px-3 focus:py-2">
        Hopp til innholdet
      </a>
      <header className="border-b-4 border-brass bg-felt-deep text-snow">
        <div className="mx-auto flex max-w-6xl items-center gap-4 px-4 py-3 sm:px-6">
          <NavLink to="/" className="flex items-center gap-2 font-display text-2xl font-bold text-snow">
            <span className="text-3xl text-brass" aria-hidden="true">♞</span>
            Sjakkportal
          </NavLink>
          <nav aria-label="Hovedmeny" className="hidden flex-1 gap-0.5 xl:flex 2xl:gap-1">
            <TopLink to="/" count={waiting}>Hjem</TopLink>
            <TopLink to="/games/new">Nytt parti</TopLink>
            <TopLink to="/toppliste">Toppliste</TopLink>
            <TopLink to="/apninger">Åpninger</TopLink>
            <TopLink to="/tournaments">Turneringer</TopLink>
            <TopLink to="/players">Spillere</TopLink>
            <TopLink to="/tv">TV</TopLink>
            {isAdmin && <TopLink to="/admin">Admin</TopLink>}
          </nav>
          {user && (
            <div className="ml-auto flex items-center gap-3">
              <NavLink to="/settings" className="flex shrink-0 items-center gap-2 rounded-full p-1 font-bold sm:pr-3 xl:pr-1 2xl:pr-3 text-birch hover:bg-felt hover:text-snow" aria-label={`Min profil: ${user.displayName}`}>
                <PlayerBadge player={user} size="sm" />
                <span className="hidden sm:inline xl:hidden 2xl:inline">{user.displayName}</span>
              </NavLink>
              <button type="button" className="hidden min-h-10 shrink-0 whitespace-nowrap rounded-lg border-2 border-felt px-3 font-bold text-birch hover:bg-felt hover:text-snow sm:block" onClick={signOut}>
                Logg ut
              </button>
            </div>
          )}
        </div>
        {/* Tablets and small laptops: the same menu, on its own row. */}
        <nav aria-label="Hovedmeny for nettbrett" className="mx-auto hidden max-w-6xl flex-wrap gap-1 px-4 pb-3 sm:flex sm:px-6 xl:hidden">
          <TopLink to="/" count={waiting}>Hjem</TopLink>
          <TopLink to="/games/new">Nytt parti</TopLink>
          <TopLink to="/toppliste">Toppliste</TopLink>
          <TopLink to="/apninger">Åpninger</TopLink>
          <TopLink to="/tournaments">Turneringer</TopLink>
          <TopLink to="/players">Spillere</TopLink>
          <TopLink to="/tv">TV</TopLink>
          {isAdmin && <TopLink to="/admin">Admin</TopLink>}
        </nav>
      </header>

      <main id="innhold" className="mx-auto w-full max-w-6xl flex-1 px-4 pb-28 pt-8 sm:px-6 sm:pb-12">
        <Outlet />
      </main>

      <footer className="hidden border-t-2 border-mist sm:block">
        <div className="mx-auto flex max-w-6xl justify-between px-6 py-5 text-slate">
          <span className="font-display text-lg">♞ Sjakkportal</span>
          <span>Familiens egen sjakkhytte</span>
        </div>
      </footer>

      {user && (
        <nav aria-label="Snarveier" className="fixed inset-x-0 bottom-0 z-30 flex border-t-2 border-brass bg-card pb-[env(safe-area-inset-bottom)] sm:hidden">
          <BarLink to="/" icon="home" count={waiting}>Hjem</BarLink>
          <BarLink to="/games/new" icon="new">Nytt parti</BarLink>
          <BarLink to="/toppliste" icon="top">Toppliste</BarLink>
          <BarLink to="/apninger" icon="book">Åpninger</BarLink>
          <button type="button" onClick={() => setMenuOpen(true)} className="flex flex-1 flex-col items-center gap-0.5 py-2 text-sm font-bold text-slate" aria-haspopup="dialog">
            <span className="grid h-9 w-14 place-items-center"><Icon name="menu" /></span>
            Meny
          </button>
        </nav>
      )}
      {menuOpen && <MenuSheet onClose={() => setMenuOpen(false)} isAdmin={isAdmin} onLogout={signOut} />}
    </div>
  );
}
