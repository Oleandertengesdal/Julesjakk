import { describe, expect, it } from 'vitest';
import { averageLoss, estimateRating, gameAccuracy, INITIAL_CP, moveAccuracy, plyCentipawns, winChance } from './accuracy';
import vectors from './accuracy-vectors.json';

/**
 * The vectors come from a line-by-line port of Lichess's own code (docs/accuracy-reference.py).
 * The server checks the same file, so the browser and the server can never disagree.
 */
describe('game accuracy, as Lichess computes it', () => {
  for (const [name, v] of Object.entries(vectors)) {
    it(`matches the reference for "${name}"`, () => {
      const result = gameAccuracy(v.cps, v.whiteFirst);
      expect(result.white).toBeCloseTo(v.white as number, 6);
      expect(result.black).toBeCloseTo(v.black as number, 6);
      expect(averageLoss(v.cps, v.whiteFirst)).toEqual({ white: v.acpl.w, black: v.acpl.b });
    });
  }

  it('punishes one game-losing blunder far harder than a plain average would', () => {
    const v = vectors.one_blunder_by_black;
    expect(gameAccuracy(v.cps, true).black).toBeLessThan(55);
    expect(gameAccuracy(v.cps, true).white).toBeGreaterThan(99);
  });

  it('caps evaluations at ±10 pawns, so a mate is not worth more than a crushing position', () => {
    expect(winChance(5000)).toBe(winChance(1000));
    expect(winChance(1000)).toBeCloseTo(97.54, 2);
  });

  it('gives a move that loses nothing 100 and adds the Lichess uncertainty bonus to the rest', () => {
    expect(moveAccuracy(60, 60)).toBe(100);
    expect(moveAccuracy(60, 70)).toBe(100);
    expect(moveAccuracy(60, 50)).toBeCloseTo(103.1668100711649 * Math.exp(-0.4354415386753951) - 3.166924740191411 + 1, 9);
    expect(moveAccuracy(100, 0)).toBe(0);
  });

  it('returns no accuracy for a side that made no moves', () => {
    expect(gameAccuracy([INITIAL_CP, 40], true)).toEqual({ white: expect.any(Number), black: null });
  });
});

describe('plyCentipawns', () => {
  it('turns a mate into the ±10 pawn ceiling from White’s side', () => {
    expect(plyCentipawns({ cp: null, mate: 3 }, 5, true)).toBe(1000);
    expect(plyCentipawns({ cp: null, mate: -2 }, 6, true)).toBe(-1000);
    expect(plyCentipawns({ cp: 1500, mate: null }, 1, true)).toBe(1000);
    expect(plyCentipawns({ cp: -42, mate: null }, 1, true)).toBe(-42);
  });

  it('reads "mate 0" (the stored form of checkmate on the board) as a win for the side that just moved', () => {
    expect(plyCentipawns({ cp: null, mate: 0 }, 7, true)).toBe(1000);   // White's 4th move mated
    expect(plyCentipawns({ cp: null, mate: 0 }, 8, true)).toBe(-1000);  // Black's 4th move mated
    expect(plyCentipawns({ cp: null, mate: 0 }, 1, false)).toBe(-1000); // Black moved first
  });
});

describe('estimateRating', () => {
  it('needs at least ten moves of the player, because a short game says almost nothing', () => {
    expect(estimateRating({ accuracy: 98, moves: 9, ratingBefore: 1200 })).toBeNull();
    expect(estimateRating({ accuracy: null, moves: 40, ratingBefore: 1200 })).toBeNull();
  });

  it('never claims master strength for a family player after one great game', () => {
    const estimate = estimateRating({ accuracy: 99, moves: 25, ratingBefore: 1200 })!;
    expect(estimate).toBeGreaterThan(1200);
    expect(estimate).toBeLessThan(2000);
  });

  it('moves further from the rating the longer the game, and in the right direction', () => {
    const short = estimateRating({ accuracy: 88, moves: 15, ratingBefore: 1200 })!;
    const long = estimateRating({ accuracy: 88, moves: 60, ratingBefore: 1200 })!;
    expect(long).toBeGreaterThan(short);
    expect(estimateRating({ accuracy: 45, moves: 40, ratingBefore: 1500 })!).toBeLessThan(1500);
  });

  it('rises with accuracy, is rounded to 25 and stays within believable bounds', () => {
    const values = [30, 50, 60, 70, 80, 85, 90, 95, 100].map((accuracy) => estimateRating({ accuracy, moves: 40, ratingBefore: 1200 })!);
    values.forEach((v, i) => {
      expect(v % 25).toBe(0);
      expect(v).toBeGreaterThanOrEqual(100);
      expect(v).toBeLessThanOrEqual(2700);
      if (i > 0) expect(v).toBeGreaterThanOrEqual(values[i - 1]);
    });
  });

  it('anchors to the starting rating for unrated games', () => {
    expect(estimateRating({ accuracy: 80, moves: 40, ratingBefore: undefined })).toBe(estimateRating({ accuracy: 80, moves: 40, ratingBefore: 1200 }));
  });
});
