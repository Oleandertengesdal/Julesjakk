import { Link } from 'react-router';
import { Empty, ErrorNotice, Loading, PageTitle, PlayerBadge } from '../components/ui';
import { CATEGORY_LABEL } from '../lib/format';
import { playerColour } from '../lib/players';
import type { Category, User } from '../lib/types';
import { useApi } from '../lib/useApi';

const CATEGORIES: Category[] = ['BLITZ', 'RAPID', 'CLASSICAL'];

/** Everyone in the family as a card in their own colour, by name. Who is best is the leaderboard's business. */
export default function PlayersPage() {
  const users = useApi<User[]>('/api/users');
  const players = (users.data ?? []).filter((u) => u.enabled).sort((a, b) => a.displayName.localeCompare(b.displayName, 'nb'));

  return (
    <div>
      <PageTitle>Spillere</PageTitle>
      <ErrorNotice error={users.error} />
      {users.loading && !users.data && <Loading />}
      {users.data && players.length === 0 && <Empty>Ingen spillere ennå.</Empty>}
      <ul className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
        {players.map((u) => (
          <li key={u.id}>
            <Link viewTransition to={`/players/${u.id}`} aria-label={u.displayName} className="press group block overflow-hidden rounded-2xl shadow-[0_14px_28px_-16px_rgb(0_0_0/0.8)]">
              <span className="flex items-center gap-4 p-5" style={{ background: `radial-gradient(120% 180% at 0% 0%, ${playerColour(u.id)}, color-mix(in oklab, ${playerColour(u.id)} 40%, var(--color-table-deep)))` }}>
                <PlayerBadge player={u} size="lg" className="ring-3 ring-white/25" />
                <span className="min-w-0 font-display text-2xl font-extrabold leading-tight group-hover:underline">{u.displayName}</span>
              </span>
              <span className="grid grid-cols-3 bg-panel py-3 text-center group-hover:bg-raise">
                {CATEGORIES.map((c) => (
                  <span key={c}>
                    <span className="block text-sm text-sage">{CATEGORY_LABEL[c]}</span>
                    <span className="font-display text-2xl font-extrabold">{u.ratings[c]?.ratedGames ? u.ratings[c].rating : '–'}</span>
                  </span>
                ))}
              </span>
            </Link>
          </li>
        ))}
      </ul>
    </div>
  );
}
