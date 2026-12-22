import { Chess } from 'chess.js';
import { describe, expect, it } from 'vitest';
import {
  classifyMove,
  summarize,
  toWhitePov,
  winPercent,
  type PositionEval,
} from './evaluation';

const START = 'rnbqkbnr/pppppppp/8/8/8/8/PPPPPPPP/RNBQKBNR w KQkq - 0 1';

describe('winPercent', () => {
  it('is 50 for an equal position and symmetric around it', () => {
    expect(winPercent({ cp: 0 })).toBe(50);
    expect(winPercent({ cp: 300 }) + winPercent({ cp: -300 })).toBeCloseTo(100, 10);
  });

  it('grows with the advantage but never reaches 0 or 100 for centipawns', () => {
    expect(winPercent({ cp: 100 })).toBeGreaterThan(55);
    expect(winPercent({ cp: 5000 })).toBeLessThan(100);
    expect(winPercent({ cp: -5000 })).toBeGreaterThan(0);
  });

  it('treats a forced mate as decided', () => {
    expect(winPercent({ mate: 4 })).toBe(100);
    expect(winPercent({ mate: -1 })).toBe(0);
  });
});

describe('toWhitePov', () => {
  it('flips scores reported from Black to move', () => {
    expect(toWhitePov({ cp: 40 }, 'b')).toEqual({ cp: -40 });
    expect(toWhitePov({ mate: 2 }, 'b')).toEqual({ mate: -2 });
    expect(toWhitePov({ cp: 40 }, 'w')).toEqual({ cp: 40 });
  });
});

describe('classifyMove', () => {
  const equal = { cp: 0 };

  it('marks the engine move as best', () => {
    expect(classifyMove({ fenBefore: START, uci: 'e2e4', bestUci: 'e2e4', before: equal, after: { cp: 30 } })).toBe('BEST');
  });

  it('grades by how much winning chance the mover gave away', () => {
    const grade = (afterCp: number) => classifyMove({ fenBefore: START, uci: 'a2a3', bestUci: 'e2e4', before: equal, after: { cp: afterCp } });
    expect(grade(-10)).toBe('EXCELLENT');
    expect(grade(-40)).toBe('GOOD');
    expect(grade(-80)).toBe('INACCURACY');
    expect(grade(-120)).toBe('MISTAKE');
    expect(grade(-170)).toBe('BLUNDER');
    expect(grade(-500)).toBe('BLUNDER');
  });

  it('judges Black moves from Black’s side of the board', () => {
    const blackToMove = 'rnbqkbnr/pppppppp/8/8/4P3/8/PPPP1PPP/RNBQKBNR b KQkq - 0 1';
    // White-POV eval rising from 0 to +500 after a Black move is a Black blunder.
    expect(classifyMove({ fenBefore: blackToMove, uci: 'f7f6', bestUci: 'e7e5', before: equal, after: { cp: 500 } })).toBe('BLUNDER');
  });

  it('does not call a move a blunder when the game was already lost either way', () => {
    expect(classifyMove({ fenBefore: START, uci: 'a2a3', bestUci: 'e2e4', before: { mate: -3 }, after: { mate: -2 } })).not.toBe('BLUNDER');
  });

  it('calls the only good move great, but not when it just takes back or everything wins', () => {
    const best = { fenBefore: START, uci: 'e2e4', bestUci: 'e2e4', before: { cp: 20 }, after: { cp: 20 } };
    expect(classifyMove({ ...best, second: { cp: -150 } })).toBe('GREAT');
    expect(classifyMove({ ...best, second: { cp: 0 } })).toBe('BEST');
    expect(classifyMove({ ...best, second: null })).toBe('BEST'); // the only legal move is no find
    expect(classifyMove({ ...best, second: { cp: -150 }, previousUci: 'd5e4' })).toBe('BEST');
    // Finding the way to a position that is lost anyway is not great either.
    expect(classifyMove({ ...best, before: { cp: -600 }, after: { cp: -600 }, second: { mate: -2 } })).toBe('BEST');
    expect(classifyMove({ ...best, before: { cp: 900 }, after: { cp: 900 }, second: { cp: 700 } })).toBe('BEST');
  });

  it('calls Morphy’s queen sacrifice brilliant and the mate after it the best move', () => {
    const before = '1n1rkb1r/p2n1ppp/4q3/4p1B1/4P3/1Q6/PPP2PPP/2KR4 w k - 0 16'.replace('1n1rkb1r', '4kb1r');
    expect(classifyMove({ fenBefore: before, uci: 'b3b8', bestUci: 'b3b8', before: { mate: 2 }, after: { mate: 1 }, second: { cp: 100 } })).toBe('BRILLIANT');
    const mate = '1n2kb1r/p4ppp/4q3/4p1B1/4P3/8/PPP2PPP/2KR4 w k - 0 17';
    expect(classifyMove({ fenBefore: mate, uci: 'd1d8', bestUci: 'd1d8', before: { mate: 1 }, after: { mate: 0 }, second: { cp: 100 } })).toBe('BEST');
  });

  it('does not call an even trade or a defended piece a sacrifice', () => {
    // Bishop takes a defended knight: three for three.
    const trade = 'r1bqkbnr/pppp1ppp/2n5/1B2p3/4P3/5N2/PPPP1PPP/RNBQK2R w KQkq - 2 3';
    expect(classifyMove({ fenBefore: trade, uci: 'b5c6', bestUci: 'b5c6', before: { cp: 30 }, after: { cp: 30 }, second: { cp: 25 } })).toBe('BEST');
    // A knight that a queen could take, but a pawn takes back.
    const defended = '4k3/8/8/3q4/8/3P4/8/2N1K3 w - - 0 1';
    expect(classifyMove({ fenBefore: defended, uci: 'c1b3', bestUci: 'c1b3', before: { cp: 60 }, after: { cp: 60 }, second: { cp: 50 } })).not.toBe('GREAT');
  });

  it('calls a best-move sacrifice that keeps the position sound brilliant', () => {
    // Rook to h7 into an attack by the king: a sacrifice, and the engine's choice, keeping a winning position.
    const fen = '6k1/5ppp/8/8/8/8/8/R5K1 w - - 0 1';
    expect(classifyMove({ fenBefore: fen, uci: 'a1a8', bestUci: 'a1a8', before: { cp: 600 }, after: { mate: 1 } })).toBe('BEST');
    const sac = 'r5k1/5ppp/8/8/8/8/5PPP/3Q2K1 w - - 0 1';
    expect(classifyMove({ fenBefore: sac, uci: 'd1d8', bestUci: 'd1d8', before: { cp: 150 }, after: { cp: 160 } })).toBe('BRILLIANT');
  });
});

describe('summarize', () => {
  const evals: PositionEval[] = [
    { score: { cp: 20 }, best: 'e2e4' },
    { score: { cp: 25 }, best: 'e7e5' },
    { score: { cp: 30 }, best: 'g1f3' },
    { score: { cp: 600 }, best: 'd1h5' },
  ];
  const moves = [
    { uci: 'e2e4', fenBefore: START },
    { uci: 'e7e5', fenBefore: 'rnbqkbnr/pppppppp/8/8/4P3/8/PPPP1PPP/RNBQKBNR b KQkq - 0 1' },
    { uci: 'f7f6', fenBefore: 'rnbqkbnr/pppp1ppp/8/4p3/4P3/8/PPPP1PPP/RNBQKBNR w KQkq - 0 2'.replace(' w ', ' b ') },
  ];

  it('produces one entry per move with classification and the engine move', () => {
    const summary = summarize(evals, moves, 16);
    expect(summary.moves).toHaveLength(3);
    expect(summary.moves[0]).toMatchObject({ ply: 1, best: 'e2e4', classification: 'BEST' });
    expect(summary.moves[2].classification).toBe('BLUNDER');
  });

  it('computes accuracy and average centipawn loss per side', () => {
    const summary = summarize(evals, moves, 16);
    expect(summary.whiteAccuracy).toBeGreaterThan(95);
    expect(summary.blackAccuracy).toBeLessThan(summary.whiteAccuracy);
    expect(summary.blackAcpl).toBeGreaterThan(summary.whiteAcpl);
    expect(summary.whiteAccuracy).toBeLessThanOrEqual(100);
    expect(summary.blackAccuracy).toBeGreaterThanOrEqual(0);
    expect(summary.depth).toBe(16);
  });

  it('scores a one-blunder game the Lichess way, not as a plain average', () => {
    const chess = new Chess();
    const game = ['e4', 'e5', 'Nf3', 'f6'].map((san) => {
      const fenBefore = chess.fen();
      const m = chess.move(san);
      return { uci: m.from + m.to, fenBefore };
    });
    const scores = [15, 25, 20, 30, 350].map((cp): PositionEval => ({ score: { cp }, best: null }));
    const summary = summarize(scores, game, 16);
    // Black's other move was perfect, yet the one bad move pulls the game below 50 % instead of shaving off a few points.
    expect(summary.blackAccuracy).toBeLessThan(50);
    expect(summary.whiteAccuracy).toBeGreaterThan(95);
    expect(summary.moves[3].classification).toBe('BLUNDER');
    expect(summary.startCp).toBeUndefined();
  });

  it('reports the starting evaluation when the game began from a set-up position', () => {
    const fen = '4k3/8/8/8/8/8/4P3/4K3 w - - 0 1';
    const summary = summarize([{ score: { cp: 350 }, best: 'e2e4' }, { score: { cp: 340 }, best: 'e8d7' }], [{ uci: 'e2e4', fenBefore: fen }], 12);
    expect(summary.startCp).toBe(350);
  });

  it('refuses mismatched input instead of producing a wrong report', () => {
    expect(() => summarize(evals.slice(0, 2), moves, 16)).toThrow();
  });

  it('caps the loss counted for a single move so one disaster does not swamp the average', () => {
    const blunderEvals: PositionEval[] = [{ score: { cp: 0 }, best: 'e2e4' }, { score: { mate: 1 }, best: 'd8h4' }];
    const summary = summarize(blunderEvals, [{ uci: 'f2f3', fenBefore: START }], 12);
    expect(summary.whiteAcpl).toBeLessThanOrEqual(1000);
  });
});
