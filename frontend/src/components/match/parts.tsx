import { Volume2, VolumeX } from 'lucide-react';
import { useEffect, useRef, useSyncExternalStore, type ReactNode } from 'react';
import type { useEngineLines } from '../../analysis/useEngineLines';
import { capturedPieces, uciLineToSan } from '../../lib/chess';
import { CLASSIFICATION_LABEL } from '../../lib/format';
import { GRADES, isGrade, NOTABLE } from '../../lib/grades';
import { onSoundChanged, setSound, soundOn } from '../../lib/sound';
import type { Game, PlayerRef } from '../../lib/types';
import { formatScore } from '../EnginePanel';
import { GradeBadge } from '../GradeBadge';
import { Piece, type PieceCode } from '../Pieces';
import { PlayerBadge } from '../ui';
import { PlayerClock } from '../ViewerClock';

const TAKEN: Record<string, PieceCode> = {
  '♛': 'bQ', '♜': 'bR', '♝': 'bB', '♞': 'bN', '♟': 'bP', '♕': 'wQ', '♖': 'wR', '♗': 'wB', '♘': 'wN', '♙': 'wP',
};

/** The board and its evaluation bar. Everything around the board keeps its place, so the board never moves or changes size. */
export function BoardFrame({ bar, children }: { bar?: ReactNode; children: ReactNode }) {
  return (
    <div className="flex gap-3">
      {bar !== undefined && <div className="flex w-5 shrink-0 sm:w-6">{bar}</div>}
      <div className="min-w-0 flex-1">{children}</div>
    </div>
  );
}

/** One player beside the board: who, what they have taken, and their clock. Always the same height. */
export function PlayerStrip({ player, side, fen, rating, clock, aside }: {
  player: PlayerRef; side: 'WHITE' | 'BLACK'; fen: string; rating?: number; clock?: Game['clock']; aside?: ReactNode;
}) {
  const captured = capturedPieces(fen);
  const taken = side === 'WHITE' ? captured.byWhite : captured.byBlack;
  const ahead = side === 'WHITE' ? captured.balance : -captured.balance;
  return (
    <div className="flex h-12 items-center gap-2.5">
      <PlayerBadge player={player} size="sm" />
      <span className="truncate font-bold">{player.displayName}</span>
      {rating !== undefined && <span className="hidden text-sage tabular sm:inline">{rating}</span>}
      <span className="flex min-w-0 flex-1 items-center overflow-hidden" aria-hidden="true">
        {taken.length > 0 && <span className="flex h-7 shrink-0 items-center rounded-md bg-birch/90 pl-1.5 pr-0.5">
        {taken.map((glyph, i) => (
          <Piece key={i} code={TAKEN[glyph]} className={`h-5 w-5 shrink-0 ${i > 0 && taken[i - 1] === glyph ? '-ml-3' : '-ml-1'}`} />
        ))}
        </span>}
        {ahead > 0 && <span className="ml-1.5 text-sm font-bold text-sage">+{ahead}</span>}
      </span>
      {aside}
      <PlayerClock clock={clock} side={side} />
    </div>
  );
}

interface GradedMove { classification: string }

/** The moves two by two, as on a scoresheet. The current one is kept in view without moving the page. */
export function MoveList({ game, moves, current, onSelect, className = 'max-h-80' }: {
  game: Pick<Game, 'moves'>; moves?: GradedMove[] | null; current?: number; onSelect?: (ply: number) => void; className?: string;
}) {
  const list = useRef<HTMLOListElement>(null);
  const at = current ?? game.moves.length;
  useEffect(() => {
    const box = list.current;
    const cell = box?.querySelector<HTMLElement>(`[data-ply="${at}"]`);
    if (!box) return;
    if (!cell) {
      box.scrollTop = 0;
    } else if (cell.offsetTop < box.scrollTop + 8 || cell.offsetTop + cell.offsetHeight > box.scrollTop + box.clientHeight - 8) {
      box.scrollTop = cell.offsetTop - box.clientHeight / 2;
    }
  }, [at, game.moves.length]);

  if (game.moves.length === 0) return <p className={`text-sage ${className}`}>Ingen trekk ennå.</p>;
  const rows: { number: number; white: number; black?: number }[] = [];
  game.moves.forEach((_, index) => {
    if (index % 2 === 0) rows.push({ number: index / 2 + 1, white: index });
    else rows[rows.length - 1].black = index;
  });

  const cell = (index: number | undefined) => {
    if (index === undefined) return <span />;
    const move = game.moves[index];
    const grade = moves?.[index]?.classification;
    const shown = isGrade(grade) ? grade : null;
    const notable = shown && NOTABLE.includes(shown);
    const active = at === index + 1;
    return (
      <button type="button" data-ply={index + 1} onClick={() => onSelect?.(index + 1)} disabled={!onSelect} aria-current={active ? 'step' : undefined}
        className={`flex min-h-9 items-center justify-between gap-1 rounded-md px-2.5 text-left font-bold disabled:cursor-default ${active ? 'bg-brass text-ink' : onSelect ? 'hover:bg-raise' : ''}`}
        style={notable && !active ? { color: GRADES[shown].text } : undefined}
        aria-label={`${move.san}${grade ? `, ${CLASSIFICATION_LABEL[grade]}` : ''}`}>
        {move.san}{notable && <GradeBadge grade={shown} className="h-5 w-5" />}
      </button>
    );
  };

  return (
    <ol ref={list} className={`relative grid auto-rows-min grid-cols-[2.4rem_1fr_1fr] gap-x-1 gap-y-0.5 overflow-y-auto overscroll-contain pr-1 tabular ${className}`} aria-label="Trekk">
      {rows.map((row) => (
        <li key={row.number} className="contents">
          <span className="flex items-center justify-end pr-1.5 text-sage">{row.number}.</span>
          {cell(row.white)}
          {cell(row.black)}
        </li>
      ))}
    </ol>
  );
}

const LINES = 3;

/**
 * Stockfish as a switch with its best lines under it. The lines have their room from the start, so nothing
 * below moves while it thinks. With {@code onPlay} a line can be tapped to try its first move.
 */
export function EngineBox({ fen, on, onToggle, update, onPlay, locked = false }: {
  fen: string; on: boolean; onToggle?: (on: boolean) => void; update: ReturnType<typeof useEngineLines>; onPlay?: (uci: string) => void; locked?: boolean;
}) {
  const top = update?.lines[0];
  return (
    <section aria-label="Stockfish" className="well p-3">
      <button type="button" role="switch" aria-checked={on} disabled={locked} onClick={() => onToggle?.(!on)} className="flex min-h-10 w-full items-center gap-3 text-left disabled:cursor-default">
        <span aria-hidden="true" className={`relative h-7 w-12 shrink-0 rounded-full transition-colors duration-200 ${on ? 'bg-ice-deep' : 'bg-raise-2'}`}>
          <span className={`absolute left-1 top-1 h-5 w-5 rounded-full bg-ivory shadow transition-transform duration-200 ease-out-back ${on ? 'translate-x-5' : ''}`} />
        </span>
        <span className="font-bold">Stockfish</span>
        {on && <span className="text-sm text-sage">{update ? `dybde ${update.depth}` : 'regner …'}</span>}
        {on && <span className="ml-auto font-display text-2xl font-extrabold text-ice [font-variant-numeric:normal]" aria-live="polite">{top ? formatScore(top.score) : ''}</span>}
      </button>
      {on && (
        <ol aria-label="Beste fortsettelser" className="mt-1.5 flex h-[7.1rem] flex-col gap-0.5">
          {update && update.lines.length === 0 && <li className="px-2 py-1 text-sage">Partiet er slutt i denne stillingen.</li>}
          {Array.from({ length: LINES }, (_, i) => {
            const line = update?.lines[i];
            const moves = line ? uciLineToSan(fen, line.pv, 10) : [];
            if (!line || moves.length === 0) return update ? null : <li key={i} aria-hidden="true" className="h-9 animate-pulse rounded-md bg-raise/40" />;
            const text = moves.map((m) => `${m.number}${m.number ? ' ' : ''}${m.san}`).join(' ');
            const content = (
              <>
                <span className={`w-14 shrink-0 font-bold tabular ${i === 0 ? 'text-ice' : 'text-sage'}`}>{formatScore(line.score)}</span>
                <span className="min-w-0 truncate">{text}</span>
              </>
            );
            return (
              <li key={i}>
                {onPlay ? (
                  <button type="button" onClick={() => onPlay(line.pv[0])} aria-label={`Spill ${moves[0].san}: ${formatScore(line.score)}, ${text}`}
                    className="flex h-9 w-full items-center gap-2 rounded-md px-2 text-left hover:bg-raise">{content}</button>
                ) : <p className="flex h-9 items-center gap-2 px-2">{content}</p>}
              </li>
            );
          })}
        </ol>
      )}
    </section>
  );
}

export function SoundToggle() {
  const on = useSyncExternalStore(onSoundChanged, soundOn);
  return (
    <button type="button" aria-pressed={on} aria-label="Lyd på trekkene" title={on ? 'Slå av lyden' : 'Slå på lyden'} onClick={() => setSound(!on)}
      className="press grid h-12 w-12 shrink-0 place-items-center rounded-xl text-sage hover:bg-raise hover:text-ivory">
      {on ? <Volume2 size={22} aria-hidden="true" /> : <VolumeX size={22} aria-hidden="true" />}
    </button>
  );
}

export function Progress({ value }: { value: number }) {
  return (
    <div className="min-w-56" role="progressbar" aria-valuenow={Math.round(value * 100)} aria-valuemin={0} aria-valuemax={100} aria-label="Analyse">
      <div className="well h-3 overflow-hidden rounded-full"><div className="h-full origin-left bg-brass transition-transform duration-300" style={{ transform: `scaleX(${value})` }} /></div>
      <p className="mt-1.5 text-center font-bold tabular">{Math.round(value * 100)} %</p>
    </div>
  );
}
