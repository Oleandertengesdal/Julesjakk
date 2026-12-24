import { describe, expect, it } from 'vitest';
import { planOf, planText, suggestedFormat } from './tournamentPlan';

describe('what a tournament will take', () => {
  it('counts the rounds of each format', () => {
    expect(planOf('ROUND_ROBIN', 6, '10+5').rounds).toBe(5);
    expect(planOf('ROUND_ROBIN', 5, '10+5').rounds).toBe(5);         // one stands over each round
    expect(planOf('DOUBLE_ROUND_ROBIN', 4, '10+5').rounds).toBe(6);
    expect(planOf('SWISS', 8, '10+5').rounds).toBe(3);
    expect(planOf('SWISS', 8, '10+5', 5).rounds).toBe(5);
    expect(planOf('SINGLE_ELIMINATION', 6, '10+5').rounds).toBe(3);
    expect(planOf('ARENA', 6, '10+5').rounds).toBeNull();
  });

  it('says how long it can take when every clock runs out, or only the rounds without a clock', () => {
    // 10+5: both players 10 min and 40 increments of 5 s = 26.7 min a round.
    expect(planText('ROUND_ROBIN', 4, '10+5')).toBe('4 spillere, 3 runder, opptil ca. 1 t 20 min');
    expect(planText('ROUND_ROBIN', 2, '3+2')).toBe('2 spillere, 1 runde, opptil ca. 10 min');
    expect(planText('ROUND_ROBIN', 4, '')).toBe('4 spillere, 3 runder');
    expect(planText('DOUBLE_ELIMINATION', 4, '5+0')).toBe('4 spillere, 4–5 runder, opptil ca. 50 min');
    expect(planText('ARENA', 5, '5+0')).toBe('5 spillere');
    expect(planText('ROUND_ROBIN', 1, '5+0')).toBe('1 spiller. Det må være minst to.');
  });

  it('suggests a format that fits the number of players', () => {
    expect(suggestedFormat(2)).toBe('DOUBLE_ROUND_ROBIN');
    expect(suggestedFormat(5)).toBe('ROUND_ROBIN');
    expect(suggestedFormat(9)).toBe('SWISS');
  });
});
