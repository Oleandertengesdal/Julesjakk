import type { EngineUpdate } from '../analysis/engine';
import type { Score } from '../analysis/uci';
import { uciLineToSan } from '../lib/chess';

/** "+0.4", "−1.3", "M3" (White mates), "−M2" (Black mates), "#" (mate on the board). From White's side. */
export function formatScore(score: Score): string {
  if ('mate' in score) {
    if (score.mate === 0) return '#';
    return `${score.mate > 0 ? '' : '−'}M${Math.abs(score.mate)}`;
  }
  // Whole tenths of a pawn, rounded on integers: 0.35.toFixed(1) would say 0.3.
  const tenths = Math.round(Math.abs(score.cp) / 10);
  if (tenths === 0) return '0.0';
  return `${score.cp > 0 ? '+' : '−'}${(tenths / 10).toFixed(1)}`;
}

/** Arrow colours: the best line strongest, the alternatives fainter. */
export const LINE_ARROW_COLOURS = ['rgba(31, 94, 140, 0.85)', 'rgba(31, 94, 140, 0.45)', 'rgba(31, 94, 140, 0.28)'];

export function lineArrows(update: EngineUpdate | null) {
  return (update?.lines ?? [])
    .filter((l) => l.pv[0])
    .map((l, i) => ({ startSquare: l.pv[0].slice(0, 2), endSquare: l.pv[0].slice(2, 4), color: LINE_ARROW_COLOURS[i] ?? LINE_ARROW_COLOURS[2] }));
}

/**
 * Stockfish's view of the position on the board: the evaluation, the depth reached and the top lines in
 * normal notation. With {@code onPlay}, tapping a line plays its first move on the board.
 */
export function EnginePanel({ fen, update, onPlay }: { fen: string; update: EngineUpdate | null; onPlay?: (uci: string) => void }) {
  const top = update?.lines[0];
  return (
    <section aria-label="Stockfish" className="flex flex-col gap-3">
      <div className="flex items-baseline justify-between gap-3">
        <p className="text-3xl font-extrabold tabular text-spruce" aria-live="polite">
          {top ? formatScore(top.score) : '…'}
        </p>
        <p className="text-sm text-slate">{update ? `Stockfish, dybde ${update.depth}` : 'Stockfish regner …'}</p>
      </div>
      {update && update.lines.length === 0 && <p className="text-slate">Partiet er slutt i denne stillingen.</p>}
      <ol className="flex flex-col gap-1.5" aria-label="Beste fortsettelser">
        {update?.lines.map((line, i) => {
          const moves = uciLineToSan(fen, line.pv, 10);
          if (moves.length === 0) return null;
          const text = moves.map((m) => `${m.number}${m.number ? ' ' : ''}${m.san}`).join(' ');
          const content = (
            <>
              <span className={`w-14 shrink-0 font-bold tabular ${i === 0 ? 'text-spruce' : 'text-slate'}`}>{formatScore(line.score)}</span>
              <span className="min-w-0 truncate">{text}</span>
            </>
          );
          return (
            <li key={i}>
              {onPlay ? (
                <button type="button" onClick={() => onPlay(line.pv[0])} aria-label={`Spill ${moves[0].san}: ${formatScore(line.score)}, ${text}`}
                  className="flex w-full items-baseline gap-2 rounded px-2 py-1 text-left hover:bg-mist">
                  {content}
                </button>
              ) : (
                <p className="flex items-baseline gap-2 px-2 py-1">{content}</p>
              )}
            </li>
          );
        })}
      </ol>
    </section>
  );
}
