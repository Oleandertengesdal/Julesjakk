import { Chess, type Square } from 'chess.js';
import { START_FEN } from '../lib/chess';
import { averageLoss, gameAccuracy, INITIAL_CP, plyCentipawns, winChance } from './accuracy';
import type { Score } from './uci';

/**
 * Game-analysis maths. All scores here are from White's point of view.
 * The formulas follow Lichess's published ones (win% from centipawns, accuracy from win% lost),
 * so the numbers feel familiar to anyone who uses Lichess.
 */

export type Classification = 'BRILLIANT' | 'BEST' | 'EXCELLENT' | 'GOOD' | 'INACCURACY' | 'MISTAKE' | 'BLUNDER';

export interface PositionEval {
  score: Score;
  /** Engine's best move in this position, or null when the game is over. */
  best: string | null;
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
}

/**
 * Grades a move by the winning chance the mover gave away, on the same capped scale as accuracy
 * (and with Lichess's thresholds: 5, 10 and 15 points). "Brilliant" is a heuristic: the engine's own
 * choice, putting a non-pawn piece where the opponent can take it for less, without spoiling the position.
 */
export function classifyMove({ fenBefore, uci, bestUci, before, after }: ClassifyInput): Classification {
  const mover = fenBefore.split(' ')[1] === 'b' ? 'b' : 'w';
  const winBefore = mover === 'w' ? winChance(centipawns(before)) : 100 - winChance(centipawns(before));
  const winAfter = mover === 'w' ? winChance(centipawns(after)) : 100 - winChance(centipawns(after));
  if (bestUci !== null && uci === bestUci) {
    return isSacrifice(fenBefore, uci) && winAfter >= 50 ? 'BRILLIANT' : 'BEST';
  }
  return gradeByDrop(winBefore - winAfter);
}

/** The grade of a move that was not the engine's choice, from the winning chance it gave away. */
export function gradeByDrop(drop: number): Classification {
  if (drop >= 15) return 'BLUNDER';
  if (drop >= 10) return 'MISTAKE';
  if (drop >= 5) return 'INACCURACY';
  if (drop >= 2) return 'GOOD';
  return 'EXCELLENT';
}

function isSacrifice(fenBefore: string, uci: string): boolean {
  try {
    const chess = new Chess(fenBefore);
    const from = uci.slice(0, 2) as Square;
    const to = uci.slice(2, 4) as Square;
    const piece = chess.get(from);
    if (!piece || piece.type === 'p' || piece.type === 'k') return false;
    const captured = chess.get(to);
    const move = chess.move({ from, to, promotion: uci.length > 4 ? uci[4] : undefined });
    if (!move) return false;
    const opponent = piece.color === 'w' ? 'b' : 'w';
    const capturedValue = captured ? PIECE_VALUE[captured.type] : 0;
    return chess.isAttacked(to, opponent) && PIECE_VALUE[piece.type] > capturedValue + 1;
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
      classification: classifyMove({ fenBefore: move.fenBefore, uci: move.uci, bestUci: before.best, before: before.score, after: after.score }),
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
