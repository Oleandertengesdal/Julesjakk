import type { Badge, BadgeGoal } from '../lib/types';
import { Piece, type PieceCode } from './Pieces';

/** What is struck on each medal: a piece, or a sign where a piece says nothing. */
const STRUCK: Record<string, PieceCode | string> = {
  FIRST_WIN: 'wP', TEN_GAMES: '10', FIFTY_GAMES: '50', HUNDRED_GAMES: '100', WIN_STREAK_5: '5×', GIANT_KILLER: 'wR', ALL_ROUNDER: 'wB',
  FAMILY_CHAMPION: 'wQ', BLACK_KNIGHT: 'bN', MATE_5: '#', QUICK_MATE: '#15', MARATHON: '60', EXPLORER: 'wN', SHARPSHOOTER: '90 %',
  BRILLIANT: '!!', CHRISTMAS: '24.', TOURNAMENT_WINNER: 'wK',
};

function Medal({ code, won }: { code: string; won: boolean }) {
  const struck = STRUCK[code] ?? '★';
  const piece = /^[wb][KQRBNP]$/.test(struck);
  return (
    <span aria-hidden="true" className={`relative grid h-18 w-18 shrink-0 place-items-center rounded-full font-display text-xl font-extrabold ${won
      ? 'bg-[conic-gradient(from_210deg,#f8dc92,#c9942f,#f3cb6c,#a8761f,#f8dc92)] text-ink shadow-[inset_0_2px_0_rgb(255_255_255/0.6),inset_0_-3px_0_rgb(90_55_0/0.45),0_6px_12px_-4px_rgb(0_0_0/0.6)]'
      : 'bg-table-deep/60 text-sage/70 shadow-[inset_0_2px_5px_rgb(0_0_0/0.45)]'}`}>
      {won && <span className="absolute inset-1.5 rounded-full border-2 border-[#8a5f12]/45" />}
      {piece ? <Piece code={struck as PieceCode} className={`h-12 w-12 ${won ? '' : 'opacity-30 grayscale'}`} /> : struck}
    </span>
  );
}

/** Medals won, then the ones still to win with how far there is to go. */
export function Honours({ won, goals }: { won: Badge[]; goals: BadgeGoal[] }) {
  // The nearest goals first: they are the ones worth playing for tonight.
  const next = [...goals].sort((a, b) => b.have / b.goal - a.have / a.goal);
  return (
    <div className="flex flex-col gap-8">
      {won.length > 0 && (
        <ul aria-label="Vunnet" className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
          {won.map((b) => (
            <li key={b.code} className="flex items-center gap-4">
              <Medal code={b.code} won />
              <span><span className="block text-lg font-bold leading-tight">{b.title}</span><span className="text-sm leading-snug text-sage">{b.description}</span></span>
            </li>
          ))}
        </ul>
      )}
      {next.length > 0 && (
        <div>
          <h3 className="mb-4 text-xl text-sage">{won.length > 0 ? 'Igjen å vinne' : 'Alt er igjen å vinne'}</h3>
          <ul aria-label="Igjen å vinne" className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
            {next.map((b) => (
              <li key={b.code} className="flex items-center gap-4">
                <Medal code={b.code} won={false} />
                <span className="min-w-0 flex-1">
                  <span className="block font-bold leading-tight">{b.title}</span>
                  <span className="text-sm leading-snug text-sage">{b.description}</span>
                  {b.goal > 1 && (
                    <span className="mt-1.5 flex items-center gap-2.5" role="meter" aria-valuemin={0} aria-valuemax={b.goal} aria-valuenow={b.have} aria-label={`${b.title}: ${b.have} av ${b.goal}`}>
                      <span className="h-2 flex-1 overflow-hidden rounded-full bg-table-deep"><span className="grow-x block h-full rounded-full bg-brass" style={{ width: `${(b.have / b.goal) * 100}%` }} /></span>
                      <span className="text-sm font-bold tabular" aria-hidden="true">{b.have}/{b.goal}</span>
                    </span>
                  )}
                </span>
              </li>
            ))}
          </ul>
        </div>
      )}
    </div>
  );
}
