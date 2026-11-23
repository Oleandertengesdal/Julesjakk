import { Chess } from 'chess.js';
import { vi } from 'vitest';
import type { EngineResult, EngineUpdate } from '../analysis/engine';

/**
 * Stands in for analysis/engine in page tests: a fake Stockfish that answers instantly.
 * Use with vi.mock('../analysis/engine', () => import('../test/engineMock')).
 * Its lines are the first legal moves of the position, so they can be played and shown as notation.
 */
export const evaluate = vi.fn(async (): Promise<EngineResult> => ({ score: { cp: 35 }, best: 'e2e4', pv: ['e2e4'], depth: 14, lines: [] }));
export const terminate = vi.fn();

export function fakeLines(fen: string): EngineUpdate {
  const moves = new Chess(fen).moves({ verbose: true }).slice(0, 3);
  return { depth: 18, lines: moves.map((m, i) => ({ score: { cp: 40 - i * 25 }, pv: [m.lan] })) };
}

export const cancel = vi.fn();
export const analyse = vi.fn((fen: string, _options: { depth: number; lines: number }, onUpdate: (u: EngineUpdate) => void) => {
  const update = fakeLines(fen);
  queueMicrotask(() => onUpdate(update));
  const top = update.lines[0];
  return { result: Promise.resolve(top ? { score: top.score, best: top.pv[0], pv: top.pv, depth: 18, lines: update.lines } : null), cancel };
});

export function createBrowserEngine() {
  return { driver: { evaluate, analyse }, terminate };
}

export class EngineDriver {}
