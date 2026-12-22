/**
 * Each family member keeps one colour everywhere: medallions, charts and the leaderboard.
 * `colour` is the medallion (white text on it is 4.5:1 or better); `tint` is the same colour light
 * enough to draw a line or write a name with on the green table.
 */
const PLAYER_PALETTE = [
  { colour: '#b5472b', tint: '#ff9d7f' }, // rust
  { colour: '#2b6ea3', tint: '#8cc8f5' }, // fjord
  { colour: '#8a5f12', tint: '#f0c465' }, // brass
  { colour: '#a83265', tint: '#ff9fc4' }, // raspberry
  { colour: '#6a4fb0', tint: '#c3b1ff' }, // plum
  { colour: '#0d7672', tint: '#6fdcd4' }, // teal
  { colour: '#5a6d1c', tint: '#c9de7c' }, // moss
  { colour: '#7a4a2a', tint: '#e0b18d' }, // walnut
];

export const PLAYER_COLOURS = PLAYER_PALETTE.map((p) => p.colour);
export const PLAYER_TINTS = PLAYER_PALETTE.map((p) => p.tint);

const slot = (id: number) => ((id % PLAYER_PALETTE.length) + PLAYER_PALETTE.length) % PLAYER_PALETTE.length;

export function playerColour(id: number): string {
  return PLAYER_COLOURS[slot(id)];
}

export function playerTint(id: number): string {
  return PLAYER_TINTS[slot(id)];
}

/** The first letter of the name, for the badge ("Mormor" → "M", "Ørjan" → "Ø"). */
export function initial(name: string): string {
  const first = [...name.trim()][0];
  return first ? first.toLocaleUpperCase('nb-NO') : '?';
}

/** "God morgen", "God dag", "God kveld" by the hour. */
export function greeting(hour: number): string {
  if (hour < 5) return 'God natt';
  if (hour < 10) return 'God morgen';
  if (hour < 17) return 'God dag';
  return 'God kveld';
}
