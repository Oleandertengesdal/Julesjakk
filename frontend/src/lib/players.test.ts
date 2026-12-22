import { describe, expect, it } from 'vitest';
import { greeting, initial, PLAYER_COLOURS, PLAYER_TINTS, playerColour, playerTint } from './players';

describe('player identity', () => {
  it('gives each id the same colour every time', () => {
    expect(playerColour(3)).toBe(playerColour(3));
    expect(playerColour(3)).toBe(PLAYER_COLOURS[3]);
    expect(playerColour(11)).toBe(PLAYER_COLOURS[3]);
    expect(playerColour(-1)).toBe(PLAYER_COLOURS[7]);
    expect(playerTint(11)).toBe(PLAYER_TINTS[3]);
  });

  it('takes the first letter, Norwegian letters included', () => {
    expect(initial('mormor')).toBe('M');
    expect(initial(' ørjan')).toBe('Ø');
    expect(initial('')).toBe('?');
  });

  it('greets by the time of day', () => {
    expect(greeting(3)).toBe('God natt');
    expect(greeting(7)).toBe('God morgen');
    expect(greeting(13)).toBe('God dag');
    expect(greeting(21)).toBe('God kveld');
  });
});

function contrast(hex: string) {
  const [r, g, b] = [1, 3, 5].map((i) => parseInt(hex.slice(i, i + 2), 16) / 255)
    .map((c) => (c <= 0.03928 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4));
  const l = 0.2126 * r + 0.7152 * g + 0.0722 * b;
  return 1.05 / (l + 0.05);
}

it('every player colour is readable with white text', () => {
  for (const colour of PLAYER_COLOURS) expect(contrast(colour)).toBeGreaterThanOrEqual(4.5);
});
