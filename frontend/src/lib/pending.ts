/**
 * Tells the menu's "waiting for you" count that a result was confirmed, rejected or withdrawn, so it
 * does not keep showing a game that no longer waits.
 */
const EVENT = 'sjakkportal:pending-games-changed';

export function pendingGamesChanged(): void {
  window.dispatchEvent(new Event(EVENT));
}

export function onPendingGamesChanged(listener: () => void): () => void {
  window.addEventListener(EVENT, listener);
  return () => window.removeEventListener(EVENT, listener);
}
