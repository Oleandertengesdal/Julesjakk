import { describe, expect, it } from 'vitest';
import { START_FEN } from '../lib/chess';
import { playMoves } from '../test/fixtures';
import { explainMove } from './explain';

// 1.e4 e5 2.Bc4 Nc6 3.Qh5 Nf6?? 4.Qxf7#
const game = playMoves('e4', 'e5', 'Bc4', 'Nc6', 'Qh5', 'Nf6', 'Qxf7#');
const fenBefore = (ply: number) => (ply === 1 ? START_FEN : game[ply - 2].fen);

describe('explainMove', () => {
  it('says a mistake let the opponent mate, with the mating move and the better choice', () => {
    const text = explainMove({
      fenBefore: fenBefore(6), san: 'Nf6', classification: 'BLUNDER', best: 'g7g6', reply: 'h5f7',
      before: { cp: 40 }, after: { mate: 1 },
    });
    expect(text.headline).toBe('Nf6 er en bukk.');
    expect(text.detail).toContain('Stillingen gikk fra +0.4 til M1.');
    expect(text.detail).toContain('Nå kan hvit sette matt i 1: Qxf7#.');
    expect(text.detail).toContain('Bedre var g6.');
  });

  it('names the piece the opponent can take next', () => {
    // 1.e4 e5 2.Nf3 Qg5?? lets the knight take the queen.
    const line = playMoves('e4', 'e5', 'Nf3', 'Qg5');
    const text = explainMove({
      fenBefore: line[2].fen, san: 'Qg5', classification: 'BLUNDER', best: 'b8c6', reply: 'f3g5',
      before: { cp: 30 }, after: { cp: 900 },
    });
    expect(text.detail).toContain('Etter dette kan hvit slå dronningen med Nxg5.');
  });

  it('points out a mate that was missed', () => {
    const text = explainMove({
      fenBefore: fenBefore(7), san: 'Qxe5+', classification: 'MISTAKE', best: 'h5f7', reply: null,
      before: { mate: 1 }, after: { cp: 300 },
    });
    expect(text.detail).toContain('Hvit hadde matt i 1: Qxf7#.');
  });

  it('points out material the better move would have won', () => {
    const line = playMoves('e4', 'e5', 'Nf3', 'Qg5');
    const text = explainMove({
      fenBefore: line[3].fen, san: 'Nc3', classification: 'MISTAKE', best: 'f3g5', reply: null,
      before: { cp: 900 }, after: { cp: 100 },
    });
    expect(text.detail).toContain('Nxg5 ville slått dronningen.');
  });

  it('praises good moves briefly and says nothing more', () => {
    expect(explainMove({ fenBefore: fenBefore(7), san: 'Qxf7#', classification: 'BEST', best: 'h5f7', reply: null, before: { mate: 1 }, after: { mate: 0 } }))
      .toEqual({ headline: 'Qxf7# er sjakkmatt.', detail: [] });
    expect(explainMove({ fenBefore: fenBefore(1), san: 'e4', classification: 'BEST', best: 'e2e4', reply: null, before: { cp: 15 }, after: { cp: 30 } }).headline)
      .toBe('e4 er det beste trekket.');
    expect(explainMove({ fenBefore: fenBefore(1), san: 'e4', classification: 'BRILLIANT', best: 'e2e4', reply: null, before: { cp: 15 }, after: { cp: 30 } }).headline)
      .toBe('e4 er briljant!');
    expect(explainMove({ fenBefore: fenBefore(3), san: 'Bc4', classification: 'GOOD', best: 'g1f3', reply: null, before: { cp: 30 }, after: { cp: 20 } }))
      .toEqual({ headline: 'Bc4 er et godt trekk.', detail: ['Nf3 var enda litt bedre.'] });
  });

  it('copes with an engine move that is not legal in the position', () => {
    const text = explainMove({ fenBefore: fenBefore(6), san: 'Nf6', classification: 'INACCURACY', best: 'a1a8', reply: 'a1a8', before: { cp: 40 }, after: { cp: -60 } });
    expect(text.headline).toBe('Nf6 er en unøyaktighet.');
    expect(text.detail.join(' ')).not.toContain('undefined');
  });
});
