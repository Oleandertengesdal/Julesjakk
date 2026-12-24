package no.sjakkportal.game;

import com.fasterxml.jackson.annotation.JsonInclude;
import java.time.Instant;
import java.util.List;

/**
 * Absent values are omitted, so an unfinished game simply has no {@code result}. {@code initialFen} is
 * there only when the game did not start from the usual position.
 */
@JsonInclude(JsonInclude.Include.NON_NULL)
public record GameView(long id, String status, String result, String termination, String category, String timeControl,
                       boolean rated, String stage, Long tournamentPairingId, boolean featured, String source, Player white, Player black, Player registeredBy, Player confirmedBy,
                       String rejectionReason, int plyCount, String initialFen, String currentFen, String comment, Instant playedAt,
                       Integer whiteRatingBefore, Integer whiteRatingDelta, Integer blackRatingBefore, Integer blackRatingDelta,
                       String pgn, List<Move> moves, Correction correction, Clock clock, Opening opening,
                       Tournament tournament) {

    /** The tournament the game belongs to, so its page can lead back there. */
    public record Tournament(long id, String name) {
    }

    /** The named opening (Lichess's list); {@code family} is the part before the colon, e.g. "Sicilian Defense". */
    public record Opening(String eco, String name, String family) {
        public static Opening of(String eco, String name) {
            return eco == null ? null : new Opening(eco, name, no.sjakkportal.opening.OpeningBook.familyOf(name));
        }
    }

    /**
     * The chess clock as last reported by the phone at the board. A viewer shows
     * {@code running}'s time as {@code xMs - (serverNow - updatedAt) - (time since the view arrived)}.
     */
    @JsonInclude(JsonInclude.Include.ALWAYS)
    public record Clock(long initialMs, long blackInitialMs, long incrementMs, long whiteMs, long blackMs, String running, String paused, int sequence,
                        Instant updatedAt, Instant serverNow) {
    }

    /** Set when an admin corrected or annulled the game after it was confirmed. */
    public record Correction(String reason, Player by, Instant at) {
    }

    public record Player(long id, String username, String displayName) {
    }

    public record Move(int ply, String san, String uci, String fen) {
    }
}
