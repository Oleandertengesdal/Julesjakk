import { Link } from 'react-router';
import { CATEGORY_LABEL, formatDate, resultMark, STATUS_LABEL } from '../lib/format';
import { openingTitle } from '../lib/openings';
import type { GameListItem, PlayerRef } from '../lib/types';
import { MiniBoard } from './Pieces';
import { Delta, LiveDot, PlayerBadge } from './ui';

/**
 * Games with a small picture of how they ended, both players and the result. With {@code highlightUser} the
 * edge tells at a glance whether that player won. Each line opens the game.
 */
export function GameList({ games, highlightUser }: { games: GameListItem[]; highlightUser?: number }) {
  return (
    <ul className="panel ruled overflow-hidden">
      {games.map((game) => {
        const mine = highlightUser === game.white.id ? 'WHITE_WIN' : highlightUser === game.black.id ? 'BLACK_WIN' : null;
        const edge = !mine || !game.result ? 'bg-transparent' : game.result === 'DRAW' ? 'bg-sage/60' : game.result === mine ? 'bg-win' : 'bg-berry';
        return (
          <li key={game.id}>
            <Link viewTransition to={`/matches/${game.id}`} className="press relative flex items-center gap-4 py-3 pl-5 pr-4 hover:bg-raise sm:pr-5">
              <span aria-hidden="true" className={`absolute inset-y-2 left-0 w-1.5 rounded-r-full ${edge}`} />
              {game.fen
                ? <MiniBoard fen={game.fen} className="w-20 shrink-0 sm:w-24" />
                : <span aria-hidden="true" className="well grid aspect-square w-20 shrink-0 place-items-center font-display text-2xl font-extrabold text-sage sm:w-24">{game.status === 'LIVE' ? '…' : resultMark(game.result)}</span>}
              <span className="min-w-0 flex-1">
                <Line player={game.white} delta={game.whiteRatingDelta} won={game.result === 'WHITE_WIN'} lost={game.result === 'BLACK_WIN'} score={game.result === 'WHITE_WIN' ? '1' : game.result === 'DRAW' ? '½' : game.result ? '0' : ''} />
                <Line player={game.black} delta={game.blackRatingDelta} won={game.result === 'BLACK_WIN'} lost={game.result === 'WHITE_WIN'} score={game.result === 'BLACK_WIN' ? '1' : game.result === 'DRAW' ? '½' : game.result ? '0' : ''} />
                <span className="mt-1 block truncate text-sm text-sage">
                  {game.status === 'LIVE' ? <LiveDot label="Pågår" /> : game.status === 'FINISHED' ? `${CATEGORY_LABEL[game.category]}, ${formatDate(game.playedAt)}` : STATUS_LABEL[game.status]}
                  {game.opening && <span className="hidden sm:inline">{`, ${openingTitle(game.opening.family)}`}</span>}
                </span>
              </span>
            </Link>
          </li>
        );
      })}
    </ul>
  );
}

function Line({ player, delta, won, lost, score }: { player: PlayerRef; delta?: number; won: boolean; lost: boolean; score: string }) {
  return (
    <span className={`flex items-center gap-2 py-0.5 ${lost ? 'text-sage' : ''}`}>
      <PlayerBadge player={player} size="xs" />
      <span className={`truncate ${won ? 'font-bold' : ''}`}>{player.displayName}</span>
      <Delta value={delta} className="text-sm" />
      <span className={`ml-auto font-display text-xl font-extrabold ${won ? 'text-brass' : ''}`}>{score}</span>
    </span>
  );
}
