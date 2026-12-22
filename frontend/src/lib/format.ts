import type { Category, GameResult, GameStatus, Termination, TournamentFormat, TournamentStatus } from './types';

export const CATEGORY_LABEL: Record<Category, string> = { BLITZ: 'Lyn', RAPID: 'Hurtig', CLASSICAL: 'Langsjakk' };

export const STATUS_LABEL: Record<GameStatus, string> = {
  SCHEDULED: 'Ikke spilt', LIVE: 'Pågår', PENDING: 'Venter på bekreftelse', REJECTED: 'Avvist', FINISHED: 'Ferdig', ABORTED: 'Avbrutt', ANNULLED: 'Annullert',
};

export const TERMINATION_LABEL: Record<Termination, string> = {
  CHECKMATE: 'sjakkmatt', RESIGNATION: 'oppgitt', TIMEOUT: 'tiden gikk ut', STALEMATE: 'patt',
  THREEFOLD_REPETITION: 'trekkgjentakelse', FIFTY_MOVE_RULE: '50-trekksregelen', INSUFFICIENT_MATERIAL: 'for lite materiell',
  AGREEMENT: 'enighet', FORFEIT: 'walkover', UNKNOWN: 'annet',
};

export const FORMAT_LABEL: Record<TournamentFormat, string> = {
  ROUND_ROBIN: 'Alle mot alle', DOUBLE_ROUND_ROBIN: 'Alle mot alle, dobbel', SWISS: 'Monrad (sveitsisk)',
  SINGLE_ELIMINATION: 'Utslag', DOUBLE_ELIMINATION: 'Dobbel utslag', ARENA: 'Arena',
};

export const TOURNAMENT_STATUS_LABEL: Record<TournamentStatus, string> = {
  DRAFT: 'Påmelding åpen', ACTIVE: 'Pågår', FINISHED: 'Ferdig', CANCELLED: 'Avlyst',
};

export const DRAW_RESOLUTION_LABEL: Record<string, string> = {
  REPLAY: 'Nytt parti med byttede farger',
  BLITZ_PLAYOFF: 'To lynpartier, deretter armageddon',
  ARMAGEDDON: 'Armageddon',
};

export const CLASSIFICATION_LABEL: Record<string, string> = {
  BRILLIANT: 'Briljant', GREAT: 'Sterkt', BEST: 'Beste trekk', EXCELLENT: 'Utmerket', GOOD: 'Godt', BOOK: 'Teori',
  INACCURACY: 'Unøyaktighet', MISTAKE: 'Feil', BLUNDER: 'Bukk',
};

/** "1–0", "½–½", "0–1" with proper dashes. */
export function resultMark(result: GameResult | undefined | null): string {
  if (result === 'WHITE_WIN') return '1–0';
  if (result === 'BLACK_WIN') return '0–1';
  if (result === 'DRAW') return '½–½';
  return '–';
}

/** Points with a half as "½": 0, ½, 1, 2½. */
export function scoreText(score: number): string {
  if (Number.isInteger(score)) return String(score);
  return score < 1 ? '½' : `${Math.floor(score)}½`;
}

/** Signed rating change with a real minus sign: "+12", "−8", "±0". */
export function signed(delta: number | null | undefined): string {
  if (delta === null || delta === undefined) return '';
  if (delta === 0) return '±0';
  return delta > 0 ? `+${delta}` : `−${Math.abs(delta)}`;
}

const dateFormat = new Intl.DateTimeFormat('nb-NO', { day: 'numeric', month: 'short', year: 'numeric' });
const shortDateFormat = new Intl.DateTimeFormat('nb-NO', { day: 'numeric', month: 'short' });
const dateTimeFormat = new Intl.DateTimeFormat('nb-NO', { day: 'numeric', month: 'short', hour: '2-digit', minute: '2-digit' });

/** "17. nov." this year, "17. nov. 2025" otherwise. */
export function formatDate(iso: string | null | undefined): string {
  if (!iso) return '';
  const date = new Date(iso);
  return date.getFullYear() === new Date().getFullYear() ? shortDateFormat.format(date) : dateFormat.format(date);
}

/** Norwegian decimal comma, at most two decimals: 0,25 */
export function decimal(value: number): string {
  return value.toLocaleString('nb-NO', { maximumFractionDigits: 2 });
}

export function formatDateTime(iso: string | null | undefined): string {
  return iso ? dateTimeFormat.format(new Date(iso)) : '';
}

export interface TimeControlClock { whiteMs: number; blackMs: number; incrementMs: number }

/**
 * The clock of a time control: "5+3", "10", or unequal times as in armageddon, "5/4" (White 5
 * minutes, Black 4) or "5/4+2". Null when there is no clock or the text is not a time control.
 */
export function clockOfTimeControl(timeControl: string | null | undefined): TimeControlClock | null {
  const compact = (timeControl ?? '').replace(/\s/g, '');
  const match = /^([0-9]{1,3})(?:\/([0-9]{1,3}))?(?:\+([0-9]{1,3}))?$/.exec(compact);
  if (!match) return null;
  const white = Number(match[1]);
  const black = match[2] ? Number(match[2]) : white;
  const increment = match[3] ? Number(match[3]) : 0;
  if (white < 1 || white > 600 || black < 1 || black > 600 || increment > 180) return null;
  return { whiteMs: white * 60_000, blackMs: black * 60_000, incrementMs: increment * 1000 };
}

/**
 * Same rule as the server, which is Lichess's: the estimated length is seconds + 40 × increment; under
 * 480 s is blitz (bullet included), under 1500 s rapid, else classical. With unequal times the longer one
 * counts. Empty means no clock (classical); null for text that is not a time control.
 */
export function categoryForTimeControl(timeControl: string): Category | null {
  if (timeControl.replace(/\s/g, '') === '') return 'CLASSICAL';
  const clock = clockOfTimeControl(timeControl);
  if (!clock) return null;
  const estimate = Math.max(clock.whiteMs, clock.blackMs) / 1000 + 40 * clock.incrementMs / 1000;
  return estimate < 480 ? 'BLITZ' : estimate < 1500 ? 'RAPID' : 'CLASSICAL';
}

/** A time control for display: unequal times are written out ("5 mot 4 min"). */
export function formatTimeControl(timeControl: string): string {
  const match = /^\s*([0-9]{1,3})\s*\/\s*([0-9]{1,3})\s*(?:\+\s*([0-9]{1,3}))?\s*$/.exec(timeControl);
  if (!match) return timeControl;
  return `${match[1]} mot ${match[2]} min${match[3] ? ` +${match[3]}` : ''}`;
}

/** Rounds percentages so that they always add up to exactly 100 (largest remainder method). */
export function percentages(values: number[]): number[] {
  const scaled = values.map((v) => v * 100);
  const floored = scaled.map(Math.floor);
  let missing = 100 - floored.reduce((a, b) => a + b, 0);
  const order = scaled.map((v, i) => [v - Math.floor(v), i] as const).sort((a, b) => b[0] - a[0]);
  for (const [, index] of order) {
    if (missing <= 0) break;
    floored[index]++;
    missing--;
  }
  return floored;
}
