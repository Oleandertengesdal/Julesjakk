package no.sjakkportal.game;

/**
 * Published with {@link GameChangedEvent} for a game that belongs to a tournament pairing, so the
 * tournament's live page can show that the game was started, reported, rejected or restarted.
 */
public record TournamentGameChangedEvent(long pairingId) {
}
