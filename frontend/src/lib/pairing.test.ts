import { describe, expect, it } from 'vitest';
import { pairingLabel } from './pairing';
import type { Pairing, TournamentGame } from './types';

const player = (id: number, name: string) => ({ id, username: name.toLowerCase(), displayName: name });
function game(id: number, status: TournamentGame['status'], stage: string, result?: TournamentGame['result']): TournamentGame {
  return { id, status, stage, result, category: 'BLITZ', rated: true, white: player(1, 'Mormor'), black: player(2, 'Jonas'), playedAt: '' };
}
function pairing(games: TournamentGame[], decided?: { result: string; advancing: ReturnType<typeof player> }): Pairing {
  return { id: 1, board: 1, white: player(1, 'Mormor'), black: player(2, 'Jonas'), bye: false, result: decided?.result ?? null,
    advancing: decided?.advancing ?? null, walkover: false, currentGame: games[games.length - 1], games };
}
/** A tie-break game: colours are reversed relative to the pairing (Jonas has White). */
function reversed(id: number, status: TournamentGame['status'], stage: string, result?: TournamentGame['result']): TournamentGame {
  return { ...game(id, status, stage, result), white: player(2, 'Jonas'), black: player(1, 'Mormor') };
}

describe('pairingLabel', () => {
  it('shows the result of a single decided game', () => {
    expect(pairingLabel(pairing([game(1, 'FINISHED', 'MAIN', 'WHITE_WIN')]))).toBe('1–0');
  });

  it('says a game has not been played yet', () => {
    expect(pairingLabel(pairing([game(1, 'SCHEDULED', 'MAIN')]))).toBe('Ikke spilt');
  });

  it('names the tie-break that is waiting after a draw', () => {
    expect(pairingLabel(pairing([game(1, 'FINISHED', 'MAIN', 'DRAW'), game(2, 'SCHEDULED', 'PLAYOFF')]))).toBe('Lynomspill');
    expect(pairingLabel(pairing([game(1, 'FINISHED', 'MAIN', 'DRAW'), game(2, 'SCHEDULED', 'ARMAGEDDON')]))).toBe('Armageddon');
    expect(pairingLabel(pairing([game(1, 'FINISHED', 'MAIN', 'DRAW'), game(2, 'SCHEDULED', 'MAIN')]))).toBe('Omspill');
    expect(pairingLabel(pairing([game(1, 'FINISHED', 'MAIN', 'DRAW'), game(2, 'LIVE', 'PLAYOFF')]))).toBe('Lynomspill pågår');
  });

  it('counts the games once a tie-break has decided the match, from the pairing\'s point of view', () => {
    // Jonas wins the replay as White: the row reads "Mormor 0–1 Jonas".
    expect(pairingLabel(pairing([game(1, 'FINISHED', 'MAIN', 'DRAW'), reversed(2, 'FINISHED', 'MAIN', 'WHITE_WIN')],
      { result: 'BLACK_WIN', advancing: player(2, 'Jonas') }))).toBe('0–1 (2 partier)');
    expect(pairingLabel(pairing([game(1, 'FINISHED', 'MAIN', 'DRAW'), reversed(2, 'FINISHED', 'PLAYOFF', 'DRAW'),
      game(3, 'FINISHED', 'PLAYOFF', 'WHITE_WIN')], { result: 'WHITE_WIN', advancing: player(1, 'Mormor') }))).toBe('1–0 (3 partier)');
  });

  it('does not look decided while a tie-break is still running or waiting for confirmation', () => {
    // First of two blitz playoff games finished: the match is not decided yet.
    expect(pairingLabel(pairing([game(1, 'FINISHED', 'MAIN', 'DRAW'), reversed(2, 'FINISHED', 'PLAYOFF', 'WHITE_WIN')])))
      .toBe('Lynomspill');
    expect(pairingLabel(pairing([game(1, 'FINISHED', 'MAIN', 'DRAW'), reversed(2, 'PENDING', 'MAIN', 'WHITE_WIN')])))
      .toBe('Omspill venter på bekreftelse');
  });

  it('says walkover when a player had gone home, and nothing won when both had', () => {
    const gone = { ...pairing([game(1, 'ABORTED', 'MAIN')]), walkover: true };
    expect(pairingLabel({ ...gone, result: 'WHITE_WIN' })).toBe('Walkover');
    expect(pairingLabel({ ...gone, result: 'UNPLAYED' })).toBe('Ikke spilt');
    expect(pairingLabel({ ...gone, currentGame: null, games: [], result: 'BLACK_WIN' })).toBe('Walkover');
  });
});
