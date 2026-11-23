package no.sjakkportal.opening;

import java.time.Instant;
import java.util.ArrayList;
import java.util.Comparator;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Map;
import no.sjakkportal.common.error.ChessException;
import no.sjakkportal.common.error.ErrorCode;
import no.sjakkportal.game.GameService;
import no.sjakkportal.game.GameService.GameListItem;
import no.sjakkportal.rating.TimeCategory;
import no.sjakkportal.stats.StatsViews.Record;
import no.sjakkportal.stats.StatsViews.UserRef;
import org.springframework.jdbc.core.simple.JdbcClient;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;

/** What the family plays: opening families with results, and one family in detail. Finished games only. */
@Service
@Transactional(readOnly = true)
public class OpeningService {

    public record Variation(String eco, String name, int games, int whiteWins, int draws, int blackWins) {
    }

    public record FamilySummary(String family, String eco, String line, String fen, int games, int whiteWins, int draws,
                                int blackWins, Instant lastPlayed, List<Variation> variations) {
    }

    /** @param gamesWithMoves finished games whose moves are known; only those can have an opening */
    public record Overview(int finishedGames, int gamesWithMoves, List<FamilySummary> families) {
    }

    public record PlayerRecord(UserRef user, Record asWhite, Record asBlack) {
    }

    public record FamilyDetail(String family, String eco, String line, String fen, int games, int whiteWins, int draws,
                               int blackWins, List<Variation> variations, List<PlayerRecord> players, List<GameListItem> recentGames) {
    }

    private record Row(String eco, String name, String result, Instant playedAt, long whiteId, String whiteUsername,
                       String whiteName, long blackId, String blackUsername, String blackName) {
        String family() {
            return OpeningBook.familyOf(name);
        }
    }

    private final OpeningBook book;
    private final JdbcClient jdbc;
    private final GameService games;

    public OpeningService(OpeningBook book, JdbcClient jdbc, GameService games) {
        this.book = book;
        this.jdbc = jdbc;
        this.games = games;
    }

    public Overview overview(TimeCategory category) {
        Map<String, Object> counts = jdbc.sql("""
                        SELECT count(*) AS finished, count(*) FILTER (WHERE ply_count > 0) AS with_moves FROM game
                        WHERE status = 'FINISHED' AND (CAST(:category AS VARCHAR) IS NULL OR category = :category)""")
                .param("category", name(category)).query().singleRow();
        Map<String, List<Row>> byFamily = new LinkedHashMap<>();
        for (Row row : rows(category, null)) {
            byFamily.computeIfAbsent(row.family(), k -> new ArrayList<>()).add(row);
        }
        List<FamilySummary> families = new ArrayList<>();
        byFamily.forEach((family, rows) -> {
            OpeningBook.Family info = book.family(family).orElse(new OpeningBook.Family(family, rows.get(0).eco(), null, null));
            int[] results = results(rows);
            Instant last = rows.stream().map(Row::playedAt).max(Comparator.naturalOrder()).orElse(null);
            families.add(new FamilySummary(family, info.eco(), info.line(), info.fen(), rows.size(), results[0], results[1], results[2],
                    last, variations(rows).stream().limit(3).toList()));
        });
        families.sort(Comparator.comparingInt(FamilySummary::games).reversed()
                .thenComparing(FamilySummary::lastPlayed, Comparator.nullsLast(Comparator.reverseOrder())));
        return new Overview(((Number) counts.get("finished")).intValue(), ((Number) counts.get("with_moves")).intValue(), families);
    }

    public FamilyDetail family(String family, TimeCategory category) {
        OpeningBook.Family info = book.family(family).orElseThrow(() -> new ChessException(ErrorCode.OPENING_NOT_FOUND));
        List<Row> rows = rows(category, family);
        int[] results = results(rows);
        Map<Long, int[][]> byPlayer = new LinkedHashMap<>();   // [asWhite, asBlack] x [wins, draws, losses]
        Map<Long, UserRef> users = new LinkedHashMap<>();
        for (Row row : rows) {
            users.putIfAbsent(row.whiteId(), new UserRef(row.whiteId(), row.whiteUsername(), row.whiteName()));
            users.putIfAbsent(row.blackId(), new UserRef(row.blackId(), row.blackUsername(), row.blackName()));
            int whiteOutcome = row.result().equals("WHITE_WIN") ? 0 : row.result().equals("DRAW") ? 1 : 2;
            byPlayer.computeIfAbsent(row.whiteId(), k -> new int[2][3])[0][whiteOutcome]++;
            byPlayer.computeIfAbsent(row.blackId(), k -> new int[2][3])[1][2 - whiteOutcome]++;
        }
        List<PlayerRecord> players = new ArrayList<>();
        byPlayer.forEach((id, r) -> players.add(new PlayerRecord(users.get(id), record(r[0]), record(r[1]))));
        players.sort(Comparator.comparingInt((PlayerRecord p) -> p.asWhite().games() + p.asBlack().games()).reversed()
                .thenComparing(p -> p.user().displayName()));
        return new FamilyDetail(info.name(), info.eco(), info.line(), info.fen(), rows.size(), results[0], results[1], results[2],
                variations(rows), players, games.listByOpeningFamily(family, category, 20));
    }

    private List<Row> rows(TimeCategory category, String family) {
        return jdbc.sql("""
                        SELECT g.opening_eco, g.opening_name, g.result, g.played_at, w.id AS w_id, w.username AS w_username,
                               w.display_name AS w_name, b.id AS b_id, b.username AS b_username, b.display_name AS b_name
                        FROM game g JOIN app_user w ON w.id = g.white_id JOIN app_user b ON b.id = g.black_id
                        WHERE g.status = 'FINISHED' AND g.opening_name IS NOT NULL
                          AND (CAST(:category AS VARCHAR) IS NULL OR g.category = :category)
                          AND (CAST(:family AS VARCHAR) IS NULL OR split_part(g.opening_name, ':', 1) = :family)
                        ORDER BY g.played_at DESC, g.id DESC""")
                .param("category", name(category)).param("family", family)
                .query((rs, n) -> new Row(rs.getString("opening_eco"), rs.getString("opening_name"), rs.getString("result"),
                        rs.getTimestamp("played_at").toInstant(), rs.getLong("w_id"), rs.getString("w_username"), rs.getString("w_name"),
                        rs.getLong("b_id"), rs.getString("b_username"), rs.getString("b_name")))
                .list();
    }

    private static List<Variation> variations(List<Row> rows) {
        Map<String, List<Row>> byName = new LinkedHashMap<>();
        rows.forEach(row -> byName.computeIfAbsent(row.name(), k -> new ArrayList<>()).add(row));
        List<Variation> variations = new ArrayList<>();
        byName.forEach((name, list) -> {
            int[] r = results(list);
            variations.add(new Variation(list.get(0).eco(), name, list.size(), r[0], r[1], r[2]));
        });
        variations.sort(Comparator.comparingInt(Variation::games).reversed().thenComparing(Variation::name));
        return variations;
    }

    /** [white wins, draws, black wins] */
    private static int[] results(List<Row> rows) {
        int[] r = new int[3];
        rows.forEach(row -> r[row.result().equals("WHITE_WIN") ? 0 : row.result().equals("DRAW") ? 1 : 2]++);
        return r;
    }

    private static Record record(int[] wdl) {
        return new Record(wdl[0] + wdl[1] + wdl[2], wdl[0], wdl[1], wdl[2]);
    }

    private static String name(TimeCategory category) {
        return category == null ? null : category.name();
    }
}
