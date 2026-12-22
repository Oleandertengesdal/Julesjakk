import type { ReactNode } from 'react';
import type { TournamentFormat } from '../lib/types';
import { Piece, type PieceCode } from './Pieces';

/** Cloths for the tables: every tournament gets its own, and keeps it. */
const CLOTH = [
  { from: '#a52a42', to: '#4d0f20' }, // lingonberry
  { from: '#22679b', to: '#0c2f4d' }, // fjord
  { from: '#7f4aa3', to: '#371a4e' }, // plum
  { from: '#0f8078', to: '#063b39' }, // teal
  { from: '#b05a22', to: '#4f220a' }, // rust
  { from: '#58702a', to: '#26330d' }, // moss
];

/** The piece on the poster says what kind of tournament it is. */
export const FORMAT_PIECE: Record<TournamentFormat, PieceCode> = {
  ROUND_ROBIN: 'wK', DOUBLE_ROUND_ROBIN: 'wR', SWISS: 'wB', SINGLE_ELIMINATION: 'wQ', DOUBLE_ELIMINATION: 'wQ', ARENA: 'wN',
};

export function clothOf(id: number) {
  return CLOTH[((id % CLOTH.length) + CLOTH.length) % CLOTH.length];
}

/** A tournament poster: a coloured cloth, a chessboard running off into the distance, and one big piece cut by the edge. */
export function Poster({ id, format, big = false, muted = false, className = '', children }: {
  id: number; format: TournamentFormat; big?: boolean; muted?: boolean; className?: string; children: ReactNode;
}) {
  const cloth = clothOf(id);
  return (
    <div className={`relative isolate overflow-hidden rounded-2xl text-ivory shadow-[inset_0_1px_0_rgb(255_255_255/0.18),0_18px_36px_-18px_rgb(0_0_0/0.8)] ${muted ? 'saturate-50' : ''} ${className}`}
      style={{ background: `radial-gradient(120% 130% at 78% 8%, ${cloth.from}, ${cloth.to} 78%)` }}>
      <div aria-hidden="true" className="absolute inset-x-[-40%] bottom-0 -z-10 h-[46%] origin-bottom [perspective:18rem]">
        <div className="h-[260%] w-full origin-bottom -translate-y-[62%] [transform:rotateX(62deg)] bg-[conic-gradient(rgb(255_255_255/0.13)_25%,transparent_0_50%,rgb(255_255_255/0.13)_0_75%,transparent_0)] bg-[length:9rem_9rem] [mask-image:linear-gradient(to_top,black,transparent_85%)]" />
      </div>
      <Piece code={FORMAT_PIECE[format]} className={`absolute -z-10 drop-shadow-[0_18px_18px_rgb(0_0_0/0.45)] ${big ? '-bottom-14 -right-10 h-72 w-72 rotate-6 opacity-35 sm:-bottom-24 sm:right-0 sm:h-[27rem] sm:w-[27rem] sm:opacity-100' : '-bottom-9 -right-7 h-44 w-44 rotate-6'}`} />
      {children}
    </div>
  );
}
