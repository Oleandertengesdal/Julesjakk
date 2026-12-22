import { Link } from 'react-router';
import { CATEGORY_LABEL, formatDate, resultMark, STATUS_LABEL } from '../lib/format';
import { openingTitle } from '../lib/openings';
import type { GameListItem } from '../lib/types';
import { Delta, LiveDot, PlayerBadge } from './ui';

/**
 * Games as lines on a scoresheet: White, the result, Black, and underneath when and how it was played.
 * Each line opens the game.
 */
export function GameList({ games, highlightUser }: { games: GameListItem[]; highlightUser?: number }) {
  return (
    <ul className="ruled rounded-xl border-2 border-mist bg-card">
      {games.map((game) => (
        <li key={game.id}>
          <Link to={`/matches/${game.id}`} className="block px-3 py-3 hover:bg-snow sm:px-4">
            <span className="grid grid-cols-[minmax(0,1fr)_auto_minmax(0,1fr)] items-center gap-2 sm:gap-3">
              <span className={`flex min-w-0 items-center justify-end gap-2 text-right ${game.white.id === highlightUser ? 'font-bold' : ''}`}>
                <span className="flex min-w-0 flex-col items-end sm:flex-row sm:items-center sm:gap-2">
                  <span className="hyphens-auto break-words text-[0.9rem] leading-snug sm:text-base">{game.white.displayName}</span>
                  <Delta value={game.whiteRatingDelta} className="text-sm" />
                </span>
                <PlayerBadge player={game.white} size="sm" />
              </span>
              <span className="min-w-14 rounded-md bg-snow px-2 py-0.5 text-center font-display text-xl font-bold">
                {game.status === 'LIVE' ? <LiveDot label="" /> : resultMark(game.result)}
              </span>
              <span className={`flex min-w-0 items-center gap-2 ${game.black.id === highlightUser ? 'font-bold' : ''}`}>
                <PlayerBadge player={game.black} size="sm" />
                <span className="flex min-w-0 flex-col items-start sm:flex-row sm:items-center sm:gap-2">
                  <span className="hyphens-auto break-words text-[0.9rem] leading-snug sm:text-base">{game.black.displayName}</span>
                  <Delta value={game.blackRatingDelta} className="text-sm" />
                </span>
              </span>
            </span>
            <span className="mt-1 block text-center text-sm text-slate">
              {game.status === 'FINISHED' ? `${CATEGORY_LABEL[game.category]}, ${formatDate(game.playedAt)}` : STATUS_LABEL[game.status]}
              {game.opening && `, ${openingTitle(game.opening.family)}`}
            </span>
          </Link>
        </li>
      ))}
    </ul>
  );
}
