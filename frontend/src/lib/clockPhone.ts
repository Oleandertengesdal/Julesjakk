const KEY = 'sjakkportal.clock.phone';

/** Remembers that this phone ran the chess clock of a game, so a rematch can carry on with it. */
export function rememberClockPhone(gameId: number): void {
  try {
    localStorage.setItem(KEY, String(gameId));
  } catch {
    // Private mode: the rematch opens the board instead, with a button to the clock.
  }
}

export function wasClockPhone(gameId: number): boolean {
  try {
    return localStorage.getItem(KEY) === String(gameId);
  } catch {
    return false;
  }
}
