package no.sjakkportal.game;

import com.fasterxml.jackson.core.type.TypeReference;
import com.fasterxml.jackson.databind.ObjectMapper;
import java.util.List;
import org.slf4j.Logger;
import org.slf4j.LoggerFactory;
import org.springframework.boot.context.event.ApplicationReadyEvent;
import org.springframework.context.event.EventListener;
import org.springframework.jdbc.core.simple.JdbcClient;
import org.springframework.stereotype.Component;
import org.springframework.transaction.support.TransactionTemplate;

/**
 * Brings analyses saved with an older scoring method up to date, from their stored per-move evaluations.
 * Runs once at start-up; each row is re-scored in its own short transaction and only if it is still outdated,
 * so several instances starting at once, or a browser saving the same game meanwhile, do no harm.
 */
@Component
public class AnalysisRescorer {

    private static final Logger log = LoggerFactory.getLogger(AnalysisRescorer.class);

    private final JdbcClient jdbc;
    private final ObjectMapper objectMapper;
    private final TransactionTemplate transactions;
    private final AnalysisService analyses;

    public AnalysisRescorer(JdbcClient jdbc, ObjectMapper objectMapper, TransactionTemplate transactions, AnalysisService analyses) {
        this.jdbc = jdbc;
        this.objectMapper = objectMapper;
        this.transactions = transactions;
        this.analyses = analyses;
    }

    @EventListener(ApplicationReadyEvent.class)
    public void onStartup() {
        int count = rescoreOutdated();
        if (count > 0) {
            log.info("Re-scored {} saved analyses with the current accuracy method", count);
        }
    }

    /** @return how many analyses were brought up to date */
    public int rescoreOutdated() {
        List<Long> ids = jdbc.sql("SELECT game_id FROM game_analysis WHERE scoring_version < ? ORDER BY game_id")
                .param(AnalysisService.SCORING_VERSION).query(Long.class).list();
        int done = 0;
        for (long id : ids) {
            Boolean updated = transactions.execute(status -> rescore(id));
            if (Boolean.TRUE.equals(updated)) {
                done++;
            }
        }
        return done;
    }

    private boolean rescore(long gameId) {
        record Row(String moves, Integer startCp, String initialFen) {
        }
        Row row = jdbc.sql("""
                        SELECT a.moves::text AS moves, a.start_cp, g.initial_fen
                        FROM game_analysis a JOIN game g ON g.id = a.game_id
                        WHERE a.game_id = ? AND a.scoring_version < ?
                        FOR UPDATE OF a""")
                .params(gameId, AnalysisService.SCORING_VERSION)
                .query((rs, n) -> new Row(rs.getString("moves"), (Integer) rs.getObject("start_cp"), rs.getString("initial_fen")))
                .optional().orElse(null);
        if (row == null) {
            return false;
        }
        List<AnalysisService.MoveAnalysis> moves;
        try {
            moves = objectMapper.readValue(row.moves(), new TypeReference<>() { });
        } catch (Exception e) {
            log.warn("Analysis of game {} has unreadable moves; leaving its numbers as they are", gameId);
            moves = List.of();
        }
        if (moves.isEmpty()) {
            // Nothing to compute from: keep the old numbers, but do not look at this row again.
            jdbc.sql("UPDATE game_analysis SET scoring_version = ? WHERE game_id = ?").params(AnalysisService.SCORING_VERSION, gameId).update();
            return true;
        }
        boolean whiteMovesFirst = row.initialFen() == null || row.initialFen().contains(" w ");
        AnalysisService.Scored scored = AnalysisService.score(moves, row.startCp(), whiteMovesFirst,
                analyses.bookPlies(gameId, row.initialFen()));
        int[][] c = scored.counts();
        String movesJson;
        try {
            movesJson = objectMapper.writeValueAsString(scored.moves());
        } catch (Exception e) {
            throw new IllegalStateException("Could not write re-scored moves", e);
        }
        jdbc.sql("""
                        UPDATE game_analysis SET white_accuracy = ?, black_accuracy = ?, white_acpl = ?, black_acpl = ?,
                            white_brilliancies = ?, black_brilliancies = ?, white_inaccuracies = ?, black_inaccuracies = ?,
                            white_mistakes = ?, black_mistakes = ?, white_blunders = ?, black_blunders = ?,
                            moves = ?::jsonb, scoring_version = ?
                        WHERE game_id = ?""")
                .params(scored.whiteAccuracy(), scored.blackAccuracy(), scored.whiteAcpl(), scored.blackAcpl(),
                        c[0][0], c[1][0], c[0][1], c[1][1], c[0][2], c[1][2], c[0][3], c[1][3],
                        movesJson, AnalysisService.SCORING_VERSION, gameId)
                .update();
        return true;
    }
}
