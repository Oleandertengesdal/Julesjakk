package no.sjakkportal.rating;

import java.util.regex.Matcher;
import java.util.regex.Pattern;
import no.sjakkportal.common.error.ChessException;
import no.sjakkportal.common.error.ErrorCode;

/**
 * Rating categories. Each player has an independent Elo rating in every category.
 *
 * <p>A time control is written {@code minutes+incrementSeconds} (e.g. {@code 5+3}, {@code 15+10}, or just {@code 10}).
 * Unequal times, as in armageddon, are written {@code whiteMinutes/blackMinutes+incrementSeconds} (e.g. {@code 5/4}).
 *
 * <p>The category follows Lichess (Chess.com estimates the same way): the estimated game length is
 * {@code seconds + 40 × increment}. Under 480 s is blitz (bullet counts as blitz: there is no bullet
 * rating), under 1500 s is rapid, 1500 s or more is classical. With unequal times the longer one counts.
 * Games played without a clock are classical.
 */
public enum TimeCategory {
    BLITZ, RAPID, CLASSICAL;

    public static final int MAX_MINUTES = 600;
    public static final int MAX_INCREMENT_SECONDS = 180;

    // [0-9], not \d: only ASCII digits are accepted.
    private static final Pattern FORMAT = Pattern.compile("([0-9]{1,3})(?:/([0-9]{1,3}))?(?:\\+([0-9]{1,3}))?");

    /** Estimated game length (Lichess) below which a game is blitz, and rapid. */
    static final int BLITZ_BELOW_SECONDS = 480;
    static final int RAPID_BELOW_SECONDS = 1500;

    /**
     * The clock a time control gives: {@code [whiteMs, blackMs, incrementMs]}.
     *
     * @return null when there is no clock
     * @throws ChessException CHESS-GAME-009 when the text is not a valid time control
     */
    public static int[] clock(String timeControl) {
        String normalized = normalize(timeControl);
        if (normalized == null) {
            return null;
        }
        Matcher matcher = FORMAT.matcher(normalized);
        if (!matcher.matches()) {
            throw new ChessException(ErrorCode.GAME_INVALID_TIME_CONTROL);
        }
        int white = Integer.parseInt(matcher.group(1));
        int black = matcher.group(2) == null ? white : Integer.parseInt(matcher.group(2));
        int increment = matcher.group(3) == null ? 0 : Integer.parseInt(matcher.group(3));
        if (white < 1 || white > MAX_MINUTES || black < 1 || black > MAX_MINUTES || increment > MAX_INCREMENT_SECONDS) {
            throw new ChessException(ErrorCode.GAME_INVALID_TIME_CONTROL);
        }
        return new int[] {white * 60_000, black * 60_000, increment * 1000};
    }

    /**
     * @param timeControl e.g. {@code "3+2"}; {@code null} or blank means no clock
     * @throws ChessException CHESS-GAME-009 when the text is not a valid time control
     */
    public static TimeCategory fromTimeControl(String timeControl) {
        String normalized = normalize(timeControl);
        if (normalized == null) {
            return CLASSICAL;
        }
        int[] clock = clock(normalized);
        int estimatedSeconds = Math.max(clock[0], clock[1]) / 1000 + 40 * clock[2] / 1000;
        if (estimatedSeconds < BLITZ_BELOW_SECONDS) {
            return BLITZ;
        }
        return estimatedSeconds < RAPID_BELOW_SECONDS ? RAPID : CLASSICAL;
    }

    /**
     * Resolves the category for a game from what the client sent.
     *
     * @throws ChessException CHESS-GAME-009 when both are given and disagree
     */
    public static TimeCategory resolve(TimeCategory requested, String timeControl) {
        if (normalize(timeControl) == null) {
            return requested == null ? CLASSICAL : requested;
        }
        TimeCategory derived = fromTimeControl(timeControl);
        if (requested != null && requested != derived) {
            throw new ChessException(ErrorCode.GAME_INVALID_TIME_CONTROL);
        }
        return derived;
    }

    /** Canonical form ({@code "5+3"}) or {@code null} when there is no clock. */
    public static String normalize(String timeControl) {
        if (timeControl == null) {
            return null;
        }
        String compact = timeControl.replaceAll("[ \\t]", "");
        return compact.isEmpty() ? null : compact;
    }
}
