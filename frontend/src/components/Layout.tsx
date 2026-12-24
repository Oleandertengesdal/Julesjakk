import { House, ListOrdered, LogOut, Menu, Plus, Settings, Trophy, Tv, Users, BookOpen, ShieldCheck, X, type LucideIcon } from 'lucide-react';
import { useEffect, useState } from 'react';
import { NavLink, Outlet, useLocation, useNavigate } from 'react-router';
import { useAuth } from '../lib/auth';
import { ANY_GAME, useResync, useTopic } from '../lib/live';
import { onPendingGamesChanged } from '../lib/pending';
import type { Game } from '../lib/types';
import { useApi } from '../lib/useApi';
import { Piece } from './Pieces';
import { LinkButton, PlayerBadge } from './ui';

function Waiting({ count, className = '' }: { count?: number; className?: string }) {
  if (!count) return null;
  return (
    <span className={`inline-grid h-6 min-w-6 place-items-center rounded-full bg-berry px-1.5 text-sm font-bold leading-none text-white tabular ${className}`} aria-label={`${count} venter`}>
      {count}
    </span>
  );
}

function TopLink({ to, children, count }: { to: string; children: string; count?: number }) {
  return (
    <NavLink viewTransition to={to} end={to === '/'}
      className={({ isActive }) => `relative inline-flex min-h-11 items-center gap-1.5 whitespace-nowrap rounded-lg px-3 font-bold transition-colors ${isActive ? 'text-ivory' : 'text-sage hover:bg-panel hover:text-ivory'}`}>
      {({ isActive }) => (
        <>
          {children}
          <Waiting count={count} />
          {/* Named, so the browser slides it from one page's link to the next. */}
          {isActive && <span aria-hidden="true" className="absolute inset-x-3 -bottom-0.5 h-1 rounded-full bg-brass" style={{ viewTransitionName: 'nav-mark' }} />}
        </>
      )}
    </NavLink>
  );
}

function BarLink({ to, icon: Icon, children, count }: { to: string; icon: LucideIcon; children: string; count?: number }) {
  return (
    <NavLink viewTransition to={to} end={to === '/'}
      className={({ isActive }) => `press relative flex flex-1 flex-col items-center gap-0.5 pb-2 pt-2.5 text-xs font-bold ${isActive ? 'text-brass' : 'text-sage'}`}>
      <Icon size={25} strokeWidth={2.1} aria-hidden="true" />
      {children}
      <Waiting count={count} className="absolute left-1/2 top-1 ml-1" />
    </NavLink>
  );
}

/** Everything that does not fit in the phone's bar. */
function MenuSheet({ onClose, isAdmin, onLogout }: { onClose: () => void; isAdmin: boolean; onLogout: () => void }) {
  const links: [string, string, LucideIcon][] = [
    ['/players', 'Spillere', Users], ['/apninger', 'Åpninger', BookOpen], ['/tv', 'TV-visning', Tv], ['/settings', 'Min profil og innstillinger', Settings],
  ];
  if (isAdmin) links.push(['/admin', 'Admin', ShieldCheck]);
  useEffect(() => {
    const onKey = (event: KeyboardEvent) => event.key === 'Escape' && onClose();
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [onClose]);
  return (
    <div className="fixed inset-0 z-40 sm:hidden" role="dialog" aria-modal="true" aria-label="Meny">
      <button type="button" className="veil absolute inset-0 bg-table-deep/75" aria-label="Lukk menyen" onClick={onClose} />
      <div className="sheet-up absolute inset-x-0 bottom-0 rounded-t-3xl bg-raise px-5 pb-8 pt-3 shadow-[0_-20px_50px_rgb(0_0_0/0.5)]">
        <div className="mb-1 flex items-center justify-between">
          <p className="font-display text-2xl font-extrabold">Meny</p>
          <button type="button" onClick={onClose} aria-label="Lukk" className="press grid h-12 w-12 place-items-center rounded-full hover:bg-raise-2"><X aria-hidden="true" /></button>
        </div>
        <nav aria-label="Flere sider" className="ruled flex flex-col">
          {links.map(([to, label, Icon]) => (
            <NavLink viewTransition key={to} to={to} onClick={onClose} className="press flex min-h-15 items-center gap-4 text-xl font-bold"><Icon className="text-brass" aria-hidden="true" />{label}</NavLink>
          ))}
          <button type="button" onClick={onLogout} className="press flex min-h-15 items-center gap-4 text-xl font-bold text-coral"><LogOut aria-hidden="true" />Logg ut</button>
        </nav>
      </div>
    </div>
  );
}

function MainLinks({ waiting, isAdmin }: { waiting?: number; isAdmin: boolean }) {
  return (
    <>
      <TopLink to="/" count={waiting}>Hjem</TopLink>
      <TopLink to="/tournaments">Turneringer</TopLink>
      <TopLink to="/toppliste">Toppliste</TopLink>
      <TopLink to="/players">Spillere</TopLink>
      <TopLink to="/apninger">Åpninger</TopLink>
      <TopLink to="/tv">TV</TopLink>
      {isAdmin && <TopLink to="/admin">Admin</TopLink>}
    </>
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
  useTopic(user ? ANY_GAME : null, () => void recount());

  async function signOut() {
    setMenuOpen(false);
    await logout();
    navigate('/login');
  }

  return (
    <div className="flex min-h-dvh flex-col">
      <a href="#innhold" className="sr-only focus:not-sr-only focus:absolute focus:left-2 focus:top-2 focus:z-50 focus:rounded-lg focus:bg-ivory focus:px-3 focus:py-2 focus:text-ink">
        Hopp til innholdet
      </a>
      <header className="site-header bg-table-deep/90 shadow-[0_1px_0_var(--color-line)]">
        <div className="mx-auto flex max-w-6xl items-center gap-5 px-4 py-2.5 sm:px-6">
          <NavLink viewTransition to="/" className="flex items-center gap-2 font-display text-2xl font-extrabold">
            <Piece code="wN" className="h-10 w-10" />
            Sjakkportal
          </NavLink>
          <nav aria-label="Hovedmeny" className="hidden flex-1 xl:flex"><MainLinks waiting={waiting} isAdmin={isAdmin} /></nav>
          {user && (
            <div className="ml-auto flex items-center gap-3">
              <LinkButton to="/games/new" variant="primary" className="hidden! min-h-11! sm:inline-flex!"><Plus size={20} strokeWidth={3} aria-hidden="true" />Nytt parti</LinkButton>
              <NavLink viewTransition to="/settings" className="press flex shrink-0 items-center gap-2 rounded-full p-1 font-bold text-sage hover:bg-panel hover:text-ivory" aria-label={`Min profil: ${user.displayName}`}>
                <PlayerBadge player={user} size="sm" />
              </NavLink>
              <button type="button" aria-label="Logg ut" title="Logg ut" className="press hidden h-11 w-11 place-items-center rounded-full text-sage hover:bg-panel hover:text-ivory sm:grid" onClick={signOut}>
                <LogOut size={20} aria-hidden="true" />
              </button>
            </div>
          )}
        </div>
        {/* Tablets and small laptops: the same menu, on its own row. */}
        <nav aria-label="Hovedmeny for nettbrett" className="mx-auto hidden max-w-6xl flex-wrap px-3 pb-2 sm:flex xl:hidden"><MainLinks waiting={waiting} isAdmin={isAdmin} /></nav>
      </header>

      <main id="innhold" className="mx-auto w-full max-w-6xl flex-1 px-4 pb-32 pt-6 sm:px-6 sm:pb-16 sm:pt-10">
        <Outlet />
      </main>

      {user && (
        <nav aria-label="Snarveier" className="phone-bar fixed inset-x-0 bottom-0 z-30 flex items-stretch bg-table-deep pb-[env(safe-area-inset-bottom)] shadow-[0_-1px_0_var(--color-line),0_-12px_24px_-8px_rgb(0_0_0/0.5)] sm:hidden">
          <BarLink to="/" icon={House} count={waiting}>Hjem</BarLink>
          <BarLink to="/tournaments" icon={Trophy}>Turneringer</BarLink>
          <NavLink viewTransition to="/games/new" className="press relative flex flex-1 flex-col items-center justify-end pb-2 text-xs font-bold text-brass">
            <span className="key absolute -top-5 grid h-14 w-14 place-items-center rounded-full bg-brass text-ink [--key-edge:var(--color-brass-deep)]"><Plus size={30} strokeWidth={3} aria-hidden="true" /></span>
            Nytt parti
          </NavLink>
          <BarLink to="/toppliste" icon={ListOrdered}>Toppliste</BarLink>
          <button type="button" onClick={() => setMenuOpen(true)} className="press flex flex-1 flex-col items-center gap-0.5 pb-2 pt-2.5 text-xs font-bold text-sage" aria-haspopup="dialog">
            <Menu size={25} strokeWidth={2.1} aria-hidden="true" />
            Meny
          </button>
        </nav>
      )}
      {menuOpen && <MenuSheet onClose={() => setMenuOpen(false)} isAdmin={isAdmin} onLogout={signOut} />}
    </div>
  );
}
