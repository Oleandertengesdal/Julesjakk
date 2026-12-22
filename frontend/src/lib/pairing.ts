import { resultMark, STATUS_LABEL } from './format';
import type { GameResult, Pairing } from './types';

const TIE_BREAK_LABEL: Record<string, string> = { PLAYOFF: 'Lynomspill', ARMAGEDDON: 'Armageddon', MAIN: 'Omspill' };

/**
 * The middle column of a pairing row: a result, a status, or which tie-break game is due after a draw.
 *
 * Tie-break games are played with the colours reversed, so once a match needed more than one game
 * the result shown is the pairing's own (stored from the pairing's White player's point of view),
 * and only once the match is decided.
 */
export function pairingLabel(pairing: Pairing): string {
  if (pairing.walkover) return pairing.result === 'UNPLAYED' ? 'Ikke spilt' : 'Walkover';
  const game = pairing.currentGame;
  if (!game) return '';
  if (pairing.games.length > 1) {
    if (pairing.advancing) return `${resultMark(pairing.result as GameResult | null)} (${pairing.games.length} partier)`;
    const name = TIE_BREAK_LABEL[game.stage] ?? 'Omspill';
    if (game.status === 'LIVE') return `${name} pågår`;
    if (game.status === 'PENDING') return `${name} venter på bekreftelse`;
    return name;
  }
  const decided = game.status === 'FINISHED' || game.status === 'PENDING';
  return decided ? resultMark(game.result) : STATUS_LABEL[game.status];
}
