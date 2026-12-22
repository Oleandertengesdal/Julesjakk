package no.sjakkportal.stats;

import java.time.Instant;
import java.util.List;
import java.util.Map;
import no.sjakkportal.game.GameService.GameListItem;
import no.sjakkportal.rating.RatingStakes;

public final class StatsViews {

    private StatsViews() {
    }

    public record UserRef(long id, String username, String displayName) {
    }

    public record Record(int games, int wins, int draws, int losses) {
    }

    public record Streak(String type, int length) {
    }

    public record CategoryRating(int rating, int peak, int ratedGames) {
    }

    public record OpponentStat(UserRef user, int games, double score) {
    }

    public record Badge(String code, String title, String description) {
    }

    /** An honour not yet won, and how far along the player is: {@code have} of {@code goal}. */
    public record BadgeGoal(String code, String title, String description, int have, int goal) {
    }

    /** Where the player finished in a tournament that is over. */
    public record Placing(long tournamentId, String name, String format, int rank, int players, Instant endedAt) {
    }

    /** The record against one opponent. */
    public record OpponentRecord(UserRef user, int games, int wins, int draws, int losses) {
    }

    /** The highest-rated opponent beaten in a rated game, by their rating before that game. */
    public record BestWin(UserRef opponent, int opponentRating, long gameId, Instant playedAt) {
    }

    /** One opening family from one player's side. */
    public record OpeningRecord(String family, int games, int wins, int draws, int losses) {
    }

    /**
     * {@code averageAccuracy}, {@code nemesis} and {@code favouriteOpponent} are null when there is nothing to base them on;
     * {@code bestWin} is left out then. {@code moveGrades} counts the player's own moves in analysed games by grade.
     */
    public record PlayerStats(UserRef user, String category, int games, int wins, int draws, int losses, Record asWhite,
                              Record asBlack, Streak currentStreak, int longestWinStreak, List<String> recentForm,
                              Map<String, CategoryRating> ratings, Double averageAccuracy, int analysedGames, double blundersPerGame,
                              OpponentStat nemesis, OpponentStat favouriteOpponent, List<Badge> badges,
                              List<OpponentRecord> opponents,
                              @com.fasterxml.jackson.annotation.JsonInclude(com.fasterxml.jackson.annotation.JsonInclude.Include.NON_NULL)
                              BestWin bestWin,
                              List<OpeningRecord> openingsAsWhite, List<OpeningRecord> openingsAsBlack,
                              List<BadgeGoal> badgeGoals, List<Placing> placings, Map<String, Integer> moveGrades,
                              int checkmates) {
    }

    /** @param gameId null for the starting point */
    public record RatingPoint(Long gameId, Instant at, int rating) {
    }

    /** Results and form are for finished games in the category; {@code change30d} is the rating change over 30 days. */
    public record LeaderboardRow(int rank, UserRef user, int rating, int peak, int ratedGames, int wins, int draws, int losses,
                                 List<String> form, int change30d) {
    }

    /** One line of a family record: who, and the number (a count, a streak, a percentage or rating points). */
    public record RecordEntry(UserRef user, Number value) {
    }

    /** The family's records, top three each. Accuracy needs at least three analysed games. */
    public record FamilyRecords(List<RecordEntry> mostGames, List<RecordEntry> mostWins, List<RecordEntry> longestWinStreak,
                                List<RecordEntry> bestAccuracy, List<RecordEntry> tournamentWins, List<RecordEntry> climbers) {
    }

    public record HeadToHead(int games, int aWins, int draws, int bWins) {
    }

    public record Probabilities(double aWin, double draw, double bWin) {
    }

    /** The pre-match card. Probabilities and stakes treat player A as White. */
    public record Matchup(UserRef playerA, UserRef playerB, String category, int ratingA, int ratingB, HeadToHead headToHead,
                          List<GameListItem> recentGames, List<String> formA, List<String> formB, Probabilities probabilities,
                          RatingStakes stakesA, RatingStakes stakesB) {
    }
}
