/**
 * Each family member keeps one colour everywhere: badges, charts and the leaderboard.
 * Picked from the cabin: felt, walnut, brass, lingonberry, fjord, plum, rust and spruce.
 * Every colour carries white text at 4.5:1 or better.
 */
export const PLAYER_COLOURS = ['#1f4d3a', '#7a4a2a', '#8c6420', '#a8323e', '#2f5d7c', '#6b3f69', '#a3512b', '#3f5f55'];

export function playerColour(id: number): string {
  return PLAYER_COLOURS[((id % PLAYER_COLOURS.length) + PLAYER_COLOURS.length) % PLAYER_COLOURS.length];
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
