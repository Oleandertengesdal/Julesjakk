import { clockOfTimeControl } from './format';
import type { TournamentFormat } from './types';

export interface TournamentPlan {
  /** Null when there are no rounds (an arena). */
  rounds: number | null;
  /** One more round than `rounds` may be needed: the second grand final after double elimination. */
  mayNeedOneMore: boolean;
  /** How long it takes at most, in minutes, with every game in a round played at the same time. Null without a clock. */
  minutes: number | null;
}

/** Same counts as the server's engines (see SwissPairer.recommendedRounds and the bracket). */
export function planOf(format: TournamentFormat, players: number, timeControl: string, swissRounds?: number): TournamentPlan {
  const doublings = Math.ceil(Math.log2(Math.max(2, players)));
  const everyone = players % 2 === 0 ? players - 1 : players;
  const rounds = format === 'ARENA' ? null
    : format === 'ROUND_ROBIN' ? everyone
      : format === 'DOUBLE_ROUND_ROBIN' ? 2 * everyone
        : format === 'SWISS' ? swissRounds ?? doublings
          : format === 'SINGLE_ELIMINATION' ? doublings : 2 * doublings;
  const mayNeedOneMore = format === 'DOUBLE_ELIMINATION';
  const clock = clockOfTimeControl(timeControl);
  const perRound = clock && (clock.whiteMs + clock.blackMs + 2 * 40 * clock.incrementMs) / 60_000;
  return { rounds, mayNeedOneMore, minutes: rounds && perRound ? Math.round((rounds + (mayNeedOneMore ? 1 : 0)) * perRound) : null };
}

function duration(minutes: number): string {
  const rounded = Math.ceil(minutes / 10) * 10;
  const hours = Math.floor(rounded / 60);
  const rest = rounded % 60;
  return [hours > 0 ? `${hours} t` : '', rest > 0 ? `${rest} min` : ''].filter(Boolean).join(' ');
}

/** "6 spillere, 5 runder, opptil ca. 2 t 20 min". */
export function planText(format: TournamentFormat, players: number, timeControl: string, swissRounds?: number): string {
  const who = `${players} ${players === 1 ? 'spiller' : 'spillere'}`;
  if (players < 2) return `${who}. Det må være minst to.`;
  const { rounds, mayNeedOneMore, minutes } = planOf(format, players, timeControl, swissRounds);
  if (rounds === null) return who;
  const count = mayNeedOneMore ? `${rounds}–${rounds + 1} runder` : `${rounds} ${rounds === 1 ? 'runde' : 'runder'}`;
  return [who, count, ...(minutes ? [`opptil ca. ${duration(minutes)}`] : [])].join(', ');
}

/** Everyone meets everyone while that is quick; two players play both colours; many need a Swiss. */
export function suggestedFormat(players: number): TournamentFormat {
  return players <= 2 ? 'DOUBLE_ROUND_ROBIN' : players <= 6 ? 'ROUND_ROBIN' : 'SWISS';
}
