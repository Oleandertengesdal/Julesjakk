// @vitest-environment node
import { createRequire } from 'node:module';
import { afterAll, describe, expect, it } from 'vitest';
import { EngineDriver, type EngineTransport, type EngineUpdate } from './engine';

/** The real Stockfish build, run in Node through the same text protocol a browser worker uses. */
function nodeTransport(): EngineTransport & { kill(): void } {
  const require = createRequire(import.meta.url);
  let listener: (line: string) => void = () => {};
  // eslint-disable-next-line @typescript-eslint/no-require-imports
  const engine = require('stockfish')('lite-single', (line: string) => listener(line));
  return {
    send: (command: string) => engine.processCommand(command),
    onLine: (handler) => { listener = handler; },
    kill: () => engine.terminate?.(),
  };
}

describe('EngineDriver against real Stockfish', () => {
  const transport = nodeTransport();
  const driver = new EngineDriver(transport);
  afterAll(() => transport.kill());

  it('finds mate in one and reports it as a mate score from White’s side', async () => {
    // Scholar's mate pattern: Qxf7#.
    const fen = 'r1bqkbnr/pppp1ppp/2n5/4p2Q/2B1P3/8/PPPP1PPP/RNB1K1NR w KQkq - 4 4';
    const result = await driver.evaluate(fen, 8);
    expect(result.best).toBe('h5f7');
    expect(result.score).toEqual({ mate: 1 });
  });

  it('reports scores from White’s side when Black is to move', async () => {
    // Black has just lost the queen for nothing: White is clearly better.
    const fen = 'rnb1kbnr/pppp1ppp/8/4p3/4P3/8/PPPP1PPP/RNBQKBNR b KQkq - 0 3'.replace('rnb1kbnr', 'rnb1kbnr');
    const result = await driver.evaluate(fen, 8);
    expect('cp' in result.score ? result.score.cp : 0).toBeGreaterThan(300);
  });

  it('handles checkmated and stalemated positions without waiting forever', async () => {
    const mated = await driver.evaluate('rnb1kbnr/pppp1ppp/8/4p3/6Pq/5P2/PPPPP2P/RNBQKBNR w KQkq - 1 3', 6);
    expect(mated.best).toBeNull();
    expect(mated.score).toEqual({ mate: -0 });
    const stalemate = await driver.evaluate('7k/5Q2/6K1/8/8/8/8/8 b - - 0 1', 6);
    expect(stalemate.best).toBeNull();
    expect(stalemate.score).toEqual({ cp: 0 });
  });

  it('refuses malformed positions instead of sending them to the engine', async () => {
    for (const fen of ['', 'not a fen', '8/8/8/8/8/8/8/8 w - - 0 1', 'rnbqkbnr/pppppppp/8/8/8/8/PPPPPPPP/RNBQKBNR w KQkq - 0 1 x;quit']) {
      await expect(driver.evaluate(fen, 4)).rejects.toThrow();
    }
    // The engine is still alive afterwards.
    const after = await driver.evaluate('rnbqkbnr/pppppppp/8/8/8/8/PPPPPPPP/RNBQKBNR w KQkq - 0 1', 4);
    expect(after.best).toMatch(/^[a-h][1-8][a-h][1-8]/);
  });

  it('serialises concurrent requests so answers never get mixed up', async () => {
    const mateIn1 = 'r1bqkbnr/pppp1ppp/2n5/4p2Q/2B1P3/8/PPPP1PPP/RNB1K1NR w KQkq - 4 4';
    const start = 'rnbqkbnr/pppppppp/8/8/8/8/PPPPPPPP/RNBQKBNR w KQkq - 0 1';
    const [a, b, c] = await Promise.all([driver.evaluate(start, 5), driver.evaluate(mateIn1, 5), driver.evaluate(start, 5)]);
    expect(b.best).toBe('h5f7');
    expect(a.best).not.toBe('h5f7');
    expect(c.best).not.toBe('h5f7');
  });

  it('streams the top lines as the search deepens, best first, from White’s side', async () => {
    const start = 'rnbqkbnr/pppppppp/8/8/8/8/PPPPPPPP/RNBQKBNR w KQkq - 0 1';
    const updates: EngineUpdate[] = [];
    const result = await driver.analyse(start, { depth: 8, lines: 3 }, (u) => updates.push(u)).result;
    expect(updates.length).toBeGreaterThan(2);
    expect(updates.map((u) => u.depth)).toEqual([...updates.map((u) => u.depth)].sort((a, b) => a - b));
    const last = updates.at(-1)!;
    expect(last.depth).toBe(8);
    expect(last.lines).toHaveLength(3);
    expect(new Set(last.lines.map((l) => l.pv[0])).size).toBe(3);
    const cps = last.lines.map((l) => ('cp' in l.score ? l.score.cp : 0));
    expect(cps).toEqual([...cps].sort((a, b) => b - a));
    expect(result?.lines).toEqual(last.lines);
    expect(result?.best).toBe(last.lines[0].pv[0]);
  });

  it('gives as many lines as there are legal moves, and Black’s best line first when Black is to move', async () => {
    // Black's king on h8 has exactly one legal move, Kg8: h7 and g7 are covered by White's king.
    const oneMove = '7k/8/6K1/8/8/8/8/R7 b - - 0 1';
    const forced = await driver.analyse(oneMove, { depth: 6, lines: 3 }, () => {}).result;
    expect(forced?.lines).toHaveLength(1);
    expect(forced?.best).toBe('h8g8');
    const blackToMove = 'rnbqkbnr/pppppppp/8/8/4P3/8/PPPP1PPP/RNBQKBNR b KQkq - 0 1';
    const black = await driver.analyse(blackToMove, { depth: 6, lines: 3 }, () => {}).result;
    const cps = black!.lines.map((l) => ('cp' in l.score ? l.score.cp : 0));
    // From White's side, Black's best line has the lowest score.
    expect(cps).toEqual([...cps].sort((a, b) => a - b));
  });

  it('drops a search that is no longer wanted and answers the next one at once', async () => {
    const middlegame = 'r1bq1rk1/pp2bppp/2n1pn2/3p4/2PP4/2N1PN2/PP3PPP/R2QKB1R w KQ - 0 9';
    const seen: number[] = [];
    const old = driver.analyse(middlegame, { depth: 30, lines: 3 }, (u) => seen.push(u.depth));
    await new Promise((r) => setTimeout(r, 300));
    old.cancel();
    const queued = driver.analyse(middlegame, { depth: 30, lines: 3 }, () => { throw new Error('a cancelled search must stay silent'); });
    queued.cancel();
    const started = Date.now();
    const next = await driver.evaluate('r1bqkbnr/pppp1ppp/2n5/4p2Q/2B1P3/8/PPPP1PPP/RNB1K1NR w KQkq - 4 4', 6);
    expect(next.best).toBe('h5f7');
    expect(Date.now() - started).toBeLessThan(5000);
    expect(await old.result).toBeNull();
    expect(await queued.result).toBeNull();
    const depthsAfterCancel = seen.length;
    await new Promise((r) => setTimeout(r, 200));
    expect(seen.length).toBe(depthsAfterCancel);
  });

  it('answers finished positions without the engine, also with several lines', async () => {
    const mated = await driver.analyse('rnb1kbnr/pppp1ppp/8/4p3/6Pq/5P2/PPPPP2P/RNBQKBNR w KQkq - 1 3', { depth: 10, lines: 3 }, () => {}).result;
    expect(mated).toMatchObject({ best: null, lines: [] });
  });
});
