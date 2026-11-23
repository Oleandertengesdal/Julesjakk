package no.sjakkportal.api;

import static org.assertj.core.api.Assertions.assertThat;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.get;

import com.fasterxml.jackson.databind.JsonNode;
import java.util.HashMap;
import java.util.Map;
import no.sjakkportal.common.error.ErrorCode;
import no.sjakkportal.opening.OpeningBackfill;
import no.sjakkportal.support.ApiIntegrationTest;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;
import org.springframework.beans.factory.annotation.Autowired;

/** Every game with moves gets the name of its opening; the family's openings can be browsed and compared. */
class OpeningsApiTest extends ApiIntegrationTest {

    private static final String NAJDORF = "1. e4 c5 2. Nf3 d6 3. d4 cxd4 4. Nxd4 Nf6 5. Nc3 a6 6. Bg5 e6";
    private static final String DRAGON = "1. e4 c5 2. Nf3 d6 3. d4 cxd4 4. Nxd4 Nf6 5. Nc3 g6";
    private static final String ITALIAN = "1. e4 e5 2. Nf3 Nc6 3. Bc4 Bc5";

    @Autowired
    OpeningBackfill backfill;

    private long kari;
    private long ola;
    private String adminToken;
    private String kariToken;

    @BeforeEach
    void setUp() throws Exception {
        createAdmin("admin");
        kari = createPlayer("kari");
        ola = createPlayer("ola");
        adminToken = login("admin");
        kariToken = login("kari");
    }

    private long game(long white, long black, String result, String moves) throws Exception {
        Map<String, Object> body = new HashMap<>();
        body.put("whiteId", white);
        body.put("blackId", black);
        body.put("result", result);
        if (moves != null) {
            body.put("pgn", moves + " " + switch (result) { case "WHITE_WIN" -> "1-0"; case "BLACK_WIN" -> "0-1"; default -> "1/2-1/2"; });
        }
        return body(mvc.perform(as(jsonPost("/api/games", body), adminToken)).andReturn()).get("id").asLong();
    }

    private JsonNode getJson(String url) throws Exception {
        return body(mvc.perform(as(get(url), kariToken)).andReturn());
    }

    @Test
    void aGameShowsItsOpeningOnItsPageAndInLists() throws Exception {
        long id = game(kari, ola, "WHITE_WIN", NAJDORF);
        JsonNode game = getJson("/api/games/" + id);
        assertThat(game.at("/opening/eco").asText()).isEqualTo("B95");
        assertThat(game.at("/opening/name").asText()).startsWith("Sicilian Defense: Najdorf Variation");
        assertThat(game.at("/opening/family").asText()).isEqualTo("Sicilian Defense");
        assertThat(getJson("/api/games").get(0).at("/opening/family").asText()).isEqualTo("Sicilian Defense");
    }

    @Test
    void aGameWithoutMovesHasNoOpening() throws Exception {
        long id = game(kari, ola, "DRAW", null);
        assertThat(getJson("/api/games/" + id).has("opening")).isFalse();
    }

    @Test
    void aLiveGameGetsItsOpeningAsTheMovesArrive() throws Exception {
        long id = body(mvc.perform(as(jsonPost("/api/games/live", Map.of("whiteId", kari, "blackId", ola)), kariToken)).andReturn())
                .get("id").asLong();
        String[] moves = {"e2e4", "c7c5"};
        for (int i = 0; i < moves.length; i++) {
            mvc.perform(as(jsonPost("/api/games/" + id + "/moves", Map.of("move", moves[i], "expectedPly", i)), kariToken));
        }
        assertThat(getJson("/api/games/" + id).at("/opening/name").asText()).isEqualTo("Sicilian Defense");
    }

    @Test
    void gamesFromBeforeOpeningsExistedAreNamedAtStartUp() throws Exception {
        long id = game(kari, ola, "WHITE_WIN", ITALIAN);
        jdbc.update("UPDATE game SET opening_eco = NULL, opening_name = NULL, opening_checked_ply = NULL WHERE id = ?", id);
        assertThat(getJson("/api/games/" + id).has("opening")).isFalse();
        assertThat(backfill.run()).isEqualTo(1);
        assertThat(getJson("/api/games/" + id).at("/opening/name").asText()).isEqualTo("Italian Game: Giuoco Piano");
        assertThat(backfill.run()).isZero();
    }

    @Test
    void theOverviewCountsEachFamilyWithResultsAndItsMainLine() throws Exception {
        game(kari, ola, "WHITE_WIN", NAJDORF);
        game(ola, kari, "BLACK_WIN", DRAGON);
        game(kari, ola, "DRAW", ITALIAN);
        game(kari, ola, "DRAW", null);
        JsonNode overview = getJson("/api/openings");
        assertThat(overview.get("finishedGames").asInt()).isEqualTo(4);
        assertThat(overview.get("gamesWithMoves").asInt()).isEqualTo(3);
        JsonNode sicilian = overview.get("families").get(0);
        assertThat(sicilian.get("family").asText()).isEqualTo("Sicilian Defense");
        assertThat(sicilian.get("games").asInt()).isEqualTo(2);
        assertThat(sicilian.get("whiteWins").asInt()).isEqualTo(1);
        assertThat(sicilian.get("blackWins").asInt()).isEqualTo(1);
        assertThat(sicilian.get("line").asText()).isEqualTo("1. e4 c5");
        assertThat(sicilian.get("fen").asText()).startsWith("rnbqkbnr/pp1ppppp/");
        assertThat(sicilian.get("variations")).hasSize(2);
        assertThat(overview.get("families").get(1).get("family").asText()).isEqualTo("Italian Game");
    }

    @Test
    void theOverviewCanBeLimitedToOneTimeControl() throws Exception {
        game(kari, ola, "WHITE_WIN", NAJDORF);
        assertThat(getJson("/api/openings?category=BLITZ").get("families")).isEmpty();
        assertThat(getJson("/api/openings?category=CLASSICAL").get("families")).hasSize(1);
    }

    @Test
    void oneFamilyShowsVariationsWhoPlaysItAndTheGames() throws Exception {
        game(kari, ola, "WHITE_WIN", NAJDORF);
        game(ola, kari, "BLACK_WIN", DRAGON);
        JsonNode family = body(mvc.perform(as(get("/api/openings/family").param("name", "Sicilian Defense"), kariToken)).andReturn());
        assertThat(family.get("games").asInt()).isEqualTo(2);
        assertThat(family.get("variations")).hasSize(2);
        assertThat(family.get("recentGames")).hasSize(2);
        JsonNode kariRow = null;
        for (JsonNode player : family.get("players")) {
            if (player.at("/user/id").asLong() == kari) {
                kariRow = player;
            }
        }
        // Kari played it twice: once as White (won) and once as Black (won).
        assertThat(kariRow.at("/asWhite/wins").asInt()).isEqualTo(1);
        assertThat(kariRow.at("/asBlack/wins").asInt()).isEqualTo(1);
        mvc.perform(as(get("/api/openings/family").param("name", "Nonsense Defense"), kariToken)).andExpect(problem(ErrorCode.OPENING_NOT_FOUND));
    }

    @Test
    void aPlayersStatisticsShowTheirOpeningsWithEachColour() throws Exception {
        game(kari, ola, "WHITE_WIN", NAJDORF);
        game(kari, ola, "DRAW", ITALIAN);
        game(ola, kari, "BLACK_WIN", DRAGON);
        JsonNode stats = getJson("/api/users/" + kari + "/stats");
        assertThat(stats.at("/openingsAsWhite/0/family").asText()).isIn("Sicilian Defense", "Italian Game");
        assertThat(stats.get("openingsAsWhite")).hasSize(2);
        assertThat(stats.at("/openingsAsBlack/0/family").asText()).isEqualTo("Sicilian Defense");
        assertThat(stats.at("/openingsAsBlack/0/wins").asInt()).isEqualTo(1);
    }
}
