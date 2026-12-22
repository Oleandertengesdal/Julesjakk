import { Chess, type Square } from 'chess.js';
import { START_FEN } from '../lib/chess';
import { averageLoss, gameAccuracy, INITIAL_CP, plyCentipawns, winChance } from './accuracy';
import type { Score } from './uci';

/**
 * Game-analysis maths. All scores here are from White's point of view.
 * The formulas follow Lichess's published ones (win% from centipawns, accuracy from win% lost),
 * so the numbers feel familiar to anyone who uses Lichess.
 */

export type Classification = 'BRILLIANT' | 'GREAT' | 'BEST' | 'EXCELLENT' | 'GOOD' | 'INACCURACY' | 'MISTAKE' | 'BLUNDER';

export interface PositionEval {
  score: Score;
  /** Engine's best move in this position, or null when the game is over. */
  best: string | null;
  /** How the engine's second choice scores; null when there is only one move, undefined when it was not asked. */
  second?: Score | null;
}

export interface MoveInput {
  uci: string;
  fenBefore: string;
}

export interface MoveAnalysis {
  ply: number;
  cp: number | null;
  mate: number | null;
  best: string | null;
  classification: Classification;
}

export interface AnalysisSummary {
  depth: number;
  /** White-POV evaluation of the first position, sent only when the game did not start from the usual setup. */
  startCp?: number;
  whiteAccuracy: number;
  blackAccuracy: number;
  whiteAcpl: number;
  blackAcpl: number;
  moves: MoveAnalysis[];
}

const MAX_CP_LOSS = 1000;
const PIECE_VALUE: Record<string, number> = { p: 1, n: 3, b: 3, r: 5, q: 9, k: 0 };

/** Chance of winning for White, 0–100. A forced mate counts as decided. */
export function winPercent(score: Score): number {
  if ('mate' in score) {
    return score.mate > 0 || Object.is(score.mate, 0) ? 100 : 0;
  }
  return 50 + 50 * (2 / (1 + Math.exp(-0.00368208 * score.cp)) - 1);
}

/** Engines report from the side to move; we always store White's view. */
export function toWhitePov(score: Score, sideToMove: 'w' | 'b'): Score {
  if (sideToMove === 'w') return score;
  return 'mate' in score ? { mate: -score.mate } : { cp: -score.cp };
}

/** Centipawns for averaging; mates become a large finite value. */
export function centipawns(score: Score): number {
  if ('mate' in score) return score.mate > 0 || Object.is(score.mate, 0) ? MAX_CP_LOSS : -MAX_CP_LOSS;
  return Math.max(-MAX_CP_LOSS, Math.min(MAX_CP_LOSS, score.cp));
}

interface ClassifyInput {
  fenBefore: string;
  uci: string;
  bestUci: string | null;
  before: Score;
  after: Score;
  /** What the engine's second choice would have led to. */
  second?: Score | null;
  /** The move just before this one, to tell a recapture from a find. */
  previousUci?: string;
}

/** A second choice this much worse (in points of winning chance) makes the best move the only good one. */
const ONLY_MOVE_GAP = 10;
/** Winning this clearly whatever you play: nothing left to be brilliant about. */
const ALREADY_WON = 92;

/**
 * Grades a move by the winning chance the mover gave away, on the same capped scale as accuracy
 * (and with Lichess's thresholds: 5, 10 and 15 points). The engine's own choice is "best", and two kinds of
 * best move get more: "brilliant" really gives material away and still stands well, in a game that was not
 * already won; "great" is the only good move there was, and not just taking back.
 */
export function classifyMove({ fenBefore, uci, bestUci, before, after, second, previousUci }: ClassifyInput): Classification {
  const mover = fenBefore.split(' ')[1] === 'b' ? 'b' : 'w';
  const forMover = (score: Score) => (mover === 'w' ? winChance(centipawns(score)) : 100 - winChance(centipawns(score)));
  const winBefore = forMover(before);
  const winAfter = forMover(after);
  if (bestUci === null || uci !== bestUci) return gradeByDrop(winBefore - winAfter);
  if (second === null) return 'BEST'; // the only legal move
  if ('mate' in after && after.mate === 0) return 'BEST'; // checkmate says it all by itself
  const winOtherwise = second === undefined ? undefined : forMover(second);
  if (winOtherwise !== undefined && winOtherwise >= ALREADY_WON) return 'BEST';
  if (winAfter >= 50 && isSacrifice(fenBefore, uci)) return 'BRILLIANT';
  const takesBack = previousUci !== undefined && previousUci.slice(2, 4) === uci.slice(2, 4);
  if (winOtherwise !== undefined && !takesBack && winAfter >= 40 && winBefore - winOtherwise >= ONLY_MOVE_GAP) return 'GREAT';
  return 'BEST';
}

/** The grade of a move that was not the engine's choice, from the winning chance it gave away. */
export function gradeByDrop(drop: number): Classification {
  if (drop >= 15) return 'BLUNDER';
  if (drop >= 10) return 'MISTAKE';
  if (drop >= 5) return 'INACCURACY';
  if (drop >= 2) return 'GOOD';
  return 'EXCELLENT';
}

/** What the side to move wins by taking on a square, when both sides keep taking with their cheapest piece as long as it pays. */
function exchange(chess: Chess, square: Square): number {
  const target = chess.get(square);
  if (!target) return 0;
  const cheapest = chess.moves({ verbose: true }).filter((m) => m.to === square && m.captured)
    .sort((a, b) => PIECE_VALUE[a.piece] - PIECE_VALUE[b.piece])[0];
  if (!cheapest) return 0;
  chess.move(cheapest.san);
  const gain = PIECE_VALUE[target.type] - exchange(chess, square);
  chess.undo();
  return Math.max(0, gain);
}

/**
 * Whether the move puts a piece (not a pawn) where the opponent can win it for clearly less than it is
 * worth. A defended knight attacked by a queen is no sacrifice, and neither is an even trade.
 */
function isSacrifice(fenBefore: string, uci: string): boolean {
  try {
    const chess = new Chess(fenBefore);
    const move = chess.move({ from: uci.slice(0, 2), to: uci.slice(2, 4), promotion: uci.length > 4 ? uci[4] : undefined });
    if (move.piece === 'p' || move.piece === 'k') return false;
    return exchange(chess, move.to) - (move.captured ? PIECE_VALUE[move.captured] : 0) >= 2;
  } catch {
    return false;
  }
}

/**
 * Turns per-position engine evaluations into the stored summary.
 *
 * @param evals one evaluation per position: the start, then after every move (moves.length + 1 entries)
 */
export function summarize(evals: PositionEval[], moves: MoveInput[], depth: number): AnalysisSummary {
  if (evals.length !== moves.length + 1) {
    throw new Error(`Expected ${moves.length + 1} evaluations, got ${evals.length}`);
  }
  const analysed: MoveAnalysis[] = moves.map((move, index) => {
    const before = evals[index];
    const after = evals[index + 1];
    return {
      ply: index + 1,
      cp: 'cp' in after.score ? after.score.cp : null,
      mate: 'mate' in after.score ? after.score.mate : null,
      best: before.best,
      classification: classifyMove({ fenBefore: move.fenBefore, uci: move.uci, bestUci: before.best, before: before.score, after: after.score,
        second: before.second, previousUci: moves[index - 1]?.uci }),
    };
  });
  const standardStart = moves.length === 0 || moves[0].fenBefore === START_FEN;
  const startCp = standardStart ? INITIAL_CP : centipawns(evals[0].score);
  const scores = scoreGame(analysed, startCp, moves.length === 0 || moves[0].fenBefore.split(' ')[1] !== 'b');
  return { depth, ...(standardStart ? {} : { startCp }), ...scores, moves: analysed };
}

/**
 * Accuracy and average loss from the stored per-move evaluations. Saved analyses are re-scored with
 * this too, so a score never depends on anything that is not stored.
 */
export function scoreGame(moves: { ply: number; cp: number | null; mate: number | null }[], startCp: number, whiteFirst: boolean) {
  const cps = [startCp, ...moves.map((m) => plyCentipawns(m, m.ply, whiteFirst))];
  const accuracy = gameAccuracy(cps, whiteFirst);
  const loss = averageLoss(cps, whiteFirst);
  return {
    whiteAccuracy: round(accuracy.white ?? 100),
    blackAccuracy: round(accuracy.black ?? 100),
    whiteAcpl: loss.white,
    blackAcpl: loss.black,
  };
}

function round(value: number): number {
  return Math.round(value * 100) / 100;
}
