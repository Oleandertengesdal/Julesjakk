import type { EngineUpdate } from '../analysis/engine';
import type { Score } from '../analysis/uci';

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
export const LINE_ARROW_COLOURS = ['rgba(43, 115, 168, 0.9)', 'rgba(43, 115, 168, 0.42)', 'rgba(43, 115, 168, 0.24)'];
export const BETTER_ARROW_COLOUR = 'rgba(47, 149, 98, 0.9)';

export function arrow(uci: string, color: string) {
  return { startSquare: uci.slice(0, 2), endSquare: uci.slice(2, 4), color };
}

/** One arrow for the first move of each line. Lines that start with the same squares share one. */
export function lineArrows(update: EngineUpdate | null) {
  return (update?.lines ?? [])
    .filter((l) => l.pv[0])
    .map((l, i) => arrow(l.pv[0], LINE_ARROW_COLOURS[i] ?? LINE_ARROW_COLOURS[2]))
    .filter((a, i, all) => all.findIndex((b) => b.startSquare === a.startSquare && b.endSquare === a.endSquare) === i);
}
