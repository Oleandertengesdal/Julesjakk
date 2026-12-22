import { Chess, type Square } from 'chess.js';
import { formatScore } from '../components/EnginePanel';
import { uciToSan } from '../lib/chess';
import type { Score } from './uci';

const PIECE: Record<string, string> = { p: 'en bonde', n: 'en springer', b: 'en løper', r: 'et tårn', q: 'dronningen' };

const HEADLINE: Record<string, (san: string) => string> = {
  BRILLIANT: (san) => `${san} er briljant!`,
  GREAT: (san) => `${san} er et sterkt trekk.`,
  BEST: (san) => `${san} er det beste trekket.`,
  EXCELLENT: (san) => `${san} er utmerket.`,
  GOOD: (san) => `${san} er et godt trekk.`,
  BOOK: (san) => `${san} er kjent teori.`,
  INACCURACY: (san) => `${san} er en unøyaktighet.`,
  MISTAKE: (san) => `${san} er en feil.`,
  BLUNDER: (san) => `${san} er en bukk.`,
};

export interface MoveExplanation {
  headline: string;
  detail: string[];
}

/**
 * A short, plain explanation of a graded move, from what the saved analysis knows: the evaluation
 * before and after, the engine's preferred move, and the opponent's best reply.
 *
 * @param before evaluation before the move, White's side
 * @param after evaluation after the move, White's side
 * @param best the engine's move in the position before (UCI)
 * @param reply the engine's move in the position after: the opponent's best answer (UCI)
 */
export function explainMove({ fenBefore, san, classification, best, reply, before, after }: {
  fenBefore: string; san: string; classification: string; best: string | null; reply: string | null; before: Score; after: Score;
}): MoveExplanation {
  const headline = san.endsWith('#') ? `${san} er sjakkmatt.` : (HEADLINE[classification] ?? ((s: string) => `${s}.`))(san);
  const moverWhite = fenBefore.split(' ')[1] !== 'b';
  const mover = moverWhite ? 'hvit' : 'svart';
  const opponent = moverWhite ? 'svart' : 'hvit';
  const bestSan = best ? uciToSan(fenBefore, best) : null;
  const legalBest = bestSan !== null && bestSan !== best;

  if (classification === 'GOOD' || classification === 'EXCELLENT') {
    return { headline, detail: legalBest && bestSan !== san ? [`${bestSan} var enda litt bedre.`] : [] };
  }
  if (classification === 'BRILLIANT' && !san.endsWith('#')) return { headline, detail: ['Et offer som holder: Stockfish ville gjort det samme.'] };
  if (classification === 'GREAT' && !san.endsWith('#')) return { headline, detail: ['Det eneste gode trekket i stillingen.'] };
  if (!['INACCURACY', 'MISTAKE', 'BLUNDER'].includes(classification)) return { headline, detail: [] };

  const detail = [`Stillingen gikk fra ${formatScore(before)} til ${formatScore(after)}.`];
  let fenAfter: string | null = null;
  try {
    const chess = new Chess(fenBefore);
    chess.move(san);
    fenAfter = chess.fen();
  } catch {
    fenAfter = null;
  }
  const replySan = reply && fenAfter ? uciToSan(fenAfter, reply) : null;
  const legalReply = replySan !== null && replySan !== reply;
  const matedIn = 'mate' in after && after.mate !== 0 && (after.mate < 0) === moverWhite ? Math.abs(after.mate) : null;
  const hadMateIn = 'mate' in before && before.mate !== 0 && (before.mate > 0) === moverWhite ? Math.abs(before.mate) : null;
  let bestMentioned = false;

  if (matedIn !== null) {
    detail.push(`Nå kan ${opponent} sette matt i ${matedIn}${legalReply ? `: ${replySan}` : ''}.`);
  } else if (legalReply && fenAfter && captured(fenAfter, reply!)) {
    detail.push(`Etter dette kan ${opponent} slå ${PIECE[captured(fenAfter, reply!)!]} med ${replySan}.`);
  }
  if (hadMateIn !== null && legalBest) {
    detail.push(`${capitalise(mover)} hadde matt i ${hadMateIn}: ${bestSan}.`);
    bestMentioned = true;
  } else if (legalBest && captured(fenBefore, best!)) {
    detail.push(`${bestSan} ville slått ${PIECE[captured(fenBefore, best!)!]}.`);
    bestMentioned = true;
  }
  if (legalBest && !bestMentioned) detail.push(`Bedre var ${bestSan}.`);
  return { headline, detail };
}

/** The type of the piece a move captures (en passant counts as a pawn), or null. */
function captured(fen: string, uci: string): string | null {
  try {
    const chess = new Chess(fen);
    const move = chess.move({ from: uci.slice(0, 2) as Square, to: uci.slice(2, 4) as Square, promotion: uci.length > 4 ? uci[4] : undefined });
    return move.captured ?? null;
  } catch {
    return null;
  }
}

function capitalise(text: string): string {
  return text.charAt(0).toUpperCase() + text.slice(1);
}
