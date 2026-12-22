package no.sjakkportal.api;

import static org.assertj.core.api.Assertions.assertThat;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.get;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.put;

import com.fasterxml.jackson.databind.JsonNode;
import java.util.ArrayList;
import java.util.HashMap;
import java.util.List;
import java.util.Map;
import no.sjakkportal.game.AnalysisRescorer;
import no.sjakkportal.game.AnalysisService;
import no.sjakkportal.support.ApiIntegrationTest;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.http.MediaType;

/**
 * Accuracy is computed on the server from the per-move evaluations, the way Lichess does it. A browser
 * cannot send its own percentage, and analyses saved with the old plain-average method are re-scored.
 */
class AnalysisScoringApiTest extends ApiIntegrationTest {

    private static final String SCHOLARS_MATE = "1. e4 e5 2. Qh5 Nc6 3. Bc4 Nf6 4. Qxf7# 1-0";
    /** White-POV centipawns after each of the seven plies; Black's 3...Nf6 allows mate. */
    private static final Integer[] CP = {30, 25, 0, 10, -10, null, null};
    private static final Integer[] MATE = {null, null, null, null, null, 1, 0};

    @Autowired
    AnalysisRescorer rescorer;

    private long kari;
    private long ola;
    private String kariToken;
    private String adminToken;

    @BeforeEach
    void setUp() throws Exception {
        long admin = createUser("admin", "ADMIN");
        kari = createUser("kari", "PLAYER");
        ola = createUser("ola", "PLAYER");
        kariToken = login("kari");
        adminToken = login("admin");
        assertThat(admin).isPositive();
    }

    private long scholarsMate() throws Exception {
        Map<String, Object> body = new HashMap<>();
        body.put("whiteId", kari);
        body.put("blackId", ola);
        body.put("result", "WHITE_WIN");
        body.put("pgn", SCHOLARS_MATE);
        return body(mvc.perform(as(jsonPost("/api/games", body), adminToken)).andReturn()).get("id").asLong();
    }

    private Map<String, Object> analysis(double claimedAccuracy, String blunderLabel) {
        List<Map<String, Object>> moves = new ArrayList<>();
        String[] best = {"e2e4", "e7e5", "d1h5", "b8c6", "f1c4", "g7g6", "h5f7"};
        String[] played = {"e2e4", "e7e5", "d1h5", "b8c6", "f1c4", "g8f6", "h5f7"};
        for (int i = 0; i < 7; i++) {
            Map<String, Object> move = new HashMap<>();
            move.put("ply", i + 1);
            move.put("cp", CP[i]);
            move.put("mate", MATE[i]);
            move.put("best", best[i]);
            move.put("classification", best[i].equals(played[i]) ? "BEST" : blunderLabel);
            moves.add(move);
        }
        Map<String, Object> body = new HashMap<>();
        body.put("engine", "Stockfish 19 (lite)");
        body.put("depth", 14);
        body.put("whiteAccuracy", claimedAccuracy);
        body.put("blackAccuracy", claimedAccuracy);
        body.put("whiteAcpl", 0);
        body.put("blackAcpl", 0);
        body.put("moves", moves);
        return body;
    }

    private JsonNode getJson(String url) throws Exception {
        return body(mvc.perform(as(get(url), kariToken)).andReturn());
    }

    private JsonNode save(long gameId, Map<String, Object> body) throws Exception {
        return body(mvc.perform(as(put("/api/games/" + gameId + "/analysis").contentType(MediaType.APPLICATION_JSON)
                .content(json.writeValueAsString(body)), kariToken)).andReturn());
    }

    @Test
    void theServerComputesAccuracyAndAverageLossItselfInsteadOfTrustingTheBrowser() throws Exception {
        long id = scholarsMate();
        JsonNode saved = save(id, analysis(99.5, "GOOD"));
        // Black walked into mate: Lichess-style accuracy is far below the 99.5 % the browser claimed.
        assertThat(saved.get("blackAccuracy").asDouble()).isLessThan(60);
        assertThat(saved.get("whiteAccuracy").asDouble()).isGreaterThan(95);
        assertThat(saved.get("blackAcpl").asInt()).isGreaterThan(100);
        assertThat(jdbc.queryForObject("SELECT black_accuracy FROM game_analysis WHERE game_id = ?", Double.class, id))
                .isEqualTo(saved.get("blackAccuracy").asDouble());
    }

    @Test
    void movesThatWereNotTheEnginesChoiceAreGradedByTheServer() throws Exception {
        long id = scholarsMate();
        JsonNode saved = save(id, analysis(80, "GOOD"));
        // 3...Nf6 allowed mate in one: the browser called it "good", the evaluations say blunder.
        assertThat(saved.get("moves").get(5).get("classification").asText()).isEqualTo("BLUNDER");
        assertThat(saved.get("blackBlunders").asInt()).isEqualTo(1);
        // The engine's own choices stay "best" once the game has left the opening book.
        assertThat(saved.get("moves").get(6).get("classification").asText()).isEqualTo("BEST");
    }

    @Test
    void openingMovesFromTheBookAreMarkedAsTheory() throws Exception {
        JsonNode moves = save(scholarsMate(), analysis(80, "GOOD")).get("moves");
        assertThat(moves.get(0).get("classification").asText()).isEqualTo("BOOK");
        assertThat(moves.get(1).get("classification").asText()).isEqualTo("BOOK");
        // A mistake is a mistake even if the opening has a name.
        assertThat(moves.get(5).get("classification").asText()).isEqualTo("BLUNDER");
    }

    @Test
    void aBrowserCannotCallAnyMoveTheory() throws Exception {
        Map<String, Object> body = analysis(80, "BOOK");
        assertThat(save(scholarsMate(), body).get("moves").get(5).get("classification").asText()).isEqualTo("BLUNDER");
    }

    @Test
    void aStartingEvaluationIsUsedWhenTheBrowserSendsOne() throws Exception {
        long id = scholarsMate();
        Map<String, Object> standard = analysis(80, "GOOD");
        double usual = save(id, standard).get("whiteAccuracy").asDouble();
        Map<String, Object> withStart = analysis(80, "GOOD");
        withStart.put("startCp", 600);   // White "starts" winning, so 1.e4 at +0.30 throws a lot away
        assertThat(save(id, withStart).get("whiteAccuracy").asDouble()).isLessThan(usual);
    }

    @Test
    void analysesSavedWithTheOldMethodAreReScoredOnceAndStatisticsFollow() throws Exception {
        long id = scholarsMate();
        save(id, analysis(80, "GOOD"));
        JsonNode fresh = getJson("/api/games/" + id + "/analysis");
        // Turn it back into an old-method row: inflated plain-average numbers, the old grade, version 1.
        jdbc.update("""
                UPDATE game_analysis SET white_accuracy = 99.1, black_accuracy = 84.7, white_acpl = 1, black_acpl = 3,
                    black_blunders = 0, black_mistakes = 1, scoring_version = 1,
                    moves = jsonb_set(moves, '{5,classification}', '"MISTAKE"')
                WHERE game_id = ?""", id);
        assertThat(getJson("/api/users/" + ola + "/stats").get("averageAccuracy").asDouble()).isEqualTo(84.7);

        assertThat(rescorer.rescoreOutdated()).isEqualTo(1);

        assertThat(jdbc.queryForObject("SELECT black_accuracy FROM game_analysis WHERE game_id = ?", Double.class, id))
                .isEqualTo(fresh.get("blackAccuracy").asDouble());
        assertThat(jdbc.queryForObject("SELECT black_blunders FROM game_analysis WHERE game_id = ?", Integer.class, id)).isEqualTo(1);
        assertThat(jdbc.queryForObject("SELECT black_mistakes FROM game_analysis WHERE game_id = ?", Integer.class, id)).isZero();
        assertThat(jdbc.queryForObject("SELECT scoring_version FROM game_analysis WHERE game_id = ?", Integer.class, id)).isEqualTo(AnalysisService.SCORING_VERSION);
        assertThat(getJson("/api/users/" + ola + "/stats").get("averageAccuracy").asDouble())
                .isEqualTo(Math.round(fresh.get("blackAccuracy").asDouble() * 10) / 10.0);
        // Nothing left to do the second time.
        assertThat(rescorer.rescoreOutdated()).isZero();
    }

    @Test
    void anOldRowWithoutStoredMovesIsLeftAsItIs() throws Exception {
        long id = scholarsMate();
        jdbc.update("""
                INSERT INTO game_analysis (game_id, engine, depth, white_accuracy, black_accuracy, white_acpl, black_acpl,
                    moves, submitted_by, scoring_version)
                VALUES (?, 'Stockfish', 14, 90, 80, 10, 20, '[]'::jsonb, ?, 1)""", id, kari);
        assertThat(rescorer.rescoreOutdated()).isEqualTo(1);
        assertThat(jdbc.queryForObject("SELECT white_accuracy FROM game_analysis WHERE game_id = ?", Double.class, id)).isEqualTo(90.0);
        assertThat(jdbc.queryForObject("SELECT scoring_version FROM game_analysis WHERE game_id = ?", Integer.class, id)).isEqualTo(AnalysisService.SCORING_VERSION);
    }
}
