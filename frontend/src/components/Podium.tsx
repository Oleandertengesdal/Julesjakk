import type { ReactNode } from 'react';
import { Link } from 'react-router';
import type { PlayerRef } from '../lib/types';
import { Piece } from './Pieces';
import { PlayerBadge } from './ui';

export interface PodiumPlace { user: PlayerRef; value: ReactNode; note?: ReactNode }

const STEP = [
  { height: 'h-36 sm:h-44', look: 'bg-linear-to-b from-[#f6d27c] to-[#b98a2b] text-ink', delay: '240ms' },
  { height: 'h-24 sm:h-30', look: 'bg-linear-to-b from-[#dfe5e2] to-[#8c9a94] text-ink', delay: '120ms' },
  { height: 'h-16 sm:h-20', look: 'bg-linear-to-b from-[#d79a6b] to-[#87502a] text-ink', delay: '0ms' },
];

/** The best three on a podium: second, first, third, as on a real one. */
export function Podium({ places, label = 'De tre beste' }: { places: PodiumPlace[]; label?: string }) {
  const order = [places[1], places[0], places[2]].filter(Boolean);
  return (
    <ol className="mx-auto grid w-full max-w-3xl grid-cols-3 items-end gap-2 sm:gap-4" aria-label={label}>
      {order.map((entry) => {
        const place = places.indexOf(entry);
        return (
          <li key={entry.user.id} className="flex min-w-0 flex-col items-center text-center">
            <Link viewTransition to={`/players/${entry.user.id}`} className="group flex max-w-full flex-col items-center gap-1.5">
              {place === 0 && <Piece code="wK" className="-mb-1 h-12 w-12 sm:h-16 sm:w-16" />}
              <PlayerBadge player={entry.user} size={place === 0 ? 'xl' : 'lg'} className="transition-transform duration-200 ease-out-back group-hover:-translate-y-1" />
              <span className="max-w-full text-lg font-bold leading-tight group-hover:underline sm:text-xl">{entry.user.displayName}</span>
            </Link>
            <span className="font-display text-2xl font-extrabold text-brass sm:text-4xl">{entry.value}</span>
            {entry.note && <span className="text-sm text-sage">{entry.note}</span>}
            <span className={`grow-y mt-3 grid w-full place-items-start justify-items-center rounded-t-xl pt-2 font-display text-4xl font-extrabold shadow-[inset_0_2px_0_rgb(255_255_255/0.45)] sm:text-6xl ${STEP[place].height} ${STEP[place].look}`}
              style={{ animationDelay: STEP[place].delay }}>
              {place + 1}
            </span>
          </li>
        );
      })}
    </ol>
  );
}
