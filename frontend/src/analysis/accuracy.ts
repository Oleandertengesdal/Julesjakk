/**
 * Accuracy, average centipawn loss and an estimated playing strength.
 *
 * Accuracy follows Lichess exactly (lila AccuracyPercent.gameAccuracy and scalachess WinPercent):
 * - evaluations are capped at ±10 pawns, and a mate counts as the cap, so a winning chance never reaches 0 or 100;
 * - each move's accuracy comes from the winning chance it gave away, plus a one-point uncertainty bonus;
 * - a side's game accuracy is the mean of (a) its move accuracies weighted by how volatile the position was
 *   around each move and (b) their harmonic mean. The harmonic mean is what makes one blunder cost a lot:
 *   a plain average lets twenty easy moves hide it.
 * The server re-computes the same numbers from the same per-move evaluations (AccuracyCalculator.java);
 * accuracy-vectors.json, produced from a port of Lichess's code, keeps the two in step.
 */

/** Lichess's evaluation of the starting position. */
export const INITIAL_CP = 15;
const CEILING = 1000;

/** White's winning chance, 0–100, from White-POV centipawns. */
export function winChance(cp: number): number {
  const capped = Math.max(-CEILING, Math.min(CEILING, cp));
  const chances = 2 / (1 + Math.exp(-0.00368208 * capped)) - 1;
  return 50 + 50 * Math.max(-1, Math.min(1, chances));
}

/** Accuracy of one move, from the mover's winning chance before and after it. */
export function moveAccuracy(before: number, after: number): number {
  if (after >= before) return 100;
  const raw = 103.1668100711649 * Math.exp(-0.04354415386753951 * (before - after)) - 3.166924740191411;
  return Math.max(0, Math.min(100, raw + 1));
}

/**
 * White-POV centipawns of the position after a ply, from the stored form {cp, mate}.
 * "mate 0" means the side to move is checkmated; its sign is lost in JSON, so it is read from who moved.
 */
export function plyCentipawns(move: { cp: number | null; mate: number | null }, ply: number, whiteFirst: boolean): number {
  if (move.mate !== null && move.mate !== undefined) {
    if (move.mate === 0) return (ply % 2 === 1) === whiteFirst ? CEILING : -CEILING;
    return move.mate > 0 ? CEILING : -CEILING;
  }
  return Math.max(-CEILING, Math.min(CEILING, move.cp ?? 0));
}

export interface SideValues<T> {
  white: T;
  black: T;
}

/**
 * @param cps White-POV centipawns of every position: the start, then after each move
 * @param whiteFirst whether White made the first move
 */
export function gameAccuracy(cps: number[], whiteFirst: boolean): SideValues<number | null> {
  const wins = cps.map(winChance);
  const size = Math.max(2, Math.min(8, Math.floor((cps.length - 1) / 10)));
  const first = wins.slice(0, size);
  const windows: number[][] = [];
  for (let i = 0; i < Math.min(size, wins.length) - 2; i++) windows.push(first);
  for (let i = 0; i <= Math.max(0, wins.length - size); i++) windows.push(wins.slice(i, i + size));
  const weights = windows.map((w) => Math.max(0.5, Math.min(12, standardDeviation(w))));

  const perSide: SideValues<{ accuracy: number; weight: number }[]> = { white: [], black: [] };
  for (let i = 0; i < wins.length - 1; i++) {
    const white = (i % 2 === 0) === whiteFirst;
    const [before, after] = white ? [wins[i], wins[i + 1]] : [wins[i + 1], wins[i]];
    perSide[white ? 'white' : 'black'].push({ accuracy: moveAccuracy(before, after), weight: weights[i] });
  }
  return { white: sideAccuracy(perSide.white), black: sideAccuracy(perSide.black) };
}

function sideAccuracy(moves: { accuracy: number; weight: number }[]): number | null {
  if (moves.length === 0) return null;
  const weighted = moves.reduce((sum, m) => sum + m.accuracy * m.weight, 0) / moves.reduce((sum, m) => sum + m.weight, 0);
  // A move with 0 % would make the harmonic mean 0 outright; one point keeps it a heavy penalty instead.
  const harmonic = moves.length / moves.reduce((sum, m) => sum + 1 / Math.max(1, m.accuracy), 0);
  return (weighted + harmonic) / 2;
}

function standardDeviation(values: number[]): number {
  const mean = values.reduce((a, b) => a + b, 0) / values.length;
  return Math.sqrt(values.reduce((sum, v) => sum + (v - mean) ** 2, 0) / values.length);
}

/** Average centipawn loss per side; each move's loss is capped at 10 pawns. */
export function averageLoss(cps: number[], whiteFirst: boolean): SideValues<number> {
  const loss: SideValues<number[]> = { white: [], black: [] };
  for (let i = 0; i < cps.length - 1; i++) {
    const white = (i % 2 === 0) === whiteFirst;
    const before = Math.max(-CEILING, Math.min(CEILING, cps[i]));
    const after = Math.max(-CEILING, Math.min(CEILING, cps[i + 1]));
    loss[white ? 'white' : 'black'].push(Math.min(CEILING, Math.max(0, (white ? 1 : -1) * (before - after))));
  }
  const mean = (xs: number[]) => (xs.length === 0 ? 0 : Math.round(xs.reduce((a, b) => a + b, 0) / xs.length));
  return { white: mean(loss.white), black: mean(loss.black) };
}

/**
 * Lichess game accuracy → rating, for a single game. A rough guide drawn from published comparisons
 * (Lichess/Chess.com accuracy studies at similar engine depth): about 80 % for a 1500 player, 90 % near 2000.
 * The accuracy-to-rating step is steep at the top, so one clean game would otherwise read as master play.
 */
const ANCHORS: [number, number][] = [[0, 400], [50, 600], [60, 850], [70, 1150], [80, 1500], [85, 1700], [90, 1950], [95, 2250], [100, 2550]];
/** Moves of evidence that count as much as the player's rating. */
const PRIOR_MOVES = 25;
export const MIN_MOVES_FOR_ESTIMATE = 10;

/**
 * Estimated playing strength in one game. One game is weak evidence, so the accuracy-based figure is
 * blended with the player's rating before the game (1200 when unrated), and the blend leans on the
 * game more the longer it is: 25 moves count half, 75 moves three quarters.
 * Returns null below ten moves of the player, or without an accuracy.
 */
export function estimateRating({ accuracy, moves, ratingBefore }: { accuracy: number | null; moves: number; ratingBefore: number | undefined | null }): number | null {
  if (accuracy === null || moves < MIN_MOVES_FOR_ESTIMATE) return null;
  const raw = interpolate(Math.max(0, Math.min(100, accuracy)));
  const prior = ratingBefore ?? 1200;
  const weight = moves / (moves + PRIOR_MOVES);
  const estimate = prior + weight * (raw - prior);
  return Math.round(Math.max(100, Math.min(2700, estimate)) / 25) * 25;
}

function interpolate(accuracy: number): number {
  for (let i = 1; i < ANCHORS.length; i++) {
    const [a1, r1] = ANCHORS[i];
    if (accuracy <= a1) {
      const [a0, r0] = ANCHORS[i - 1];
      return r0 + ((accuracy - a0) / (a1 - a0)) * (r1 - r0);
    }
  }
  return ANCHORS[ANCHORS.length - 1][1];
}
