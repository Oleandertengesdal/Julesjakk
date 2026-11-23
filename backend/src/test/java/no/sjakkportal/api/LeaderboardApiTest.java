package no.sjakkportal.api;

import static org.assertj.core.api.Assertions.assertThat;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.get;

import com.fasterxml.jackson.databind.JsonNode;
import java.util.HashMap;
import java.util.Map;
import no.sjakkportal.support.ApiIntegrationTest;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;

/** The Toppliste page: ratings with results and form, plus the family's records. */
class LeaderboardApiTest extends ApiIntegrationTest {

    private long kari;
    private long ola;
    private long per;
    private String adminToken;
    private String kariToken;

    @BeforeEach
    void setUp() throws Exception {
        createAdmin("admin");
        kari = createPlayer("kari");
        ola = createPlayer("ola");
        per = createPlayer("per");
        adminToken = login("admin");
        kariToken = login("kari");
    }

    private void game(long white, long black, String result) throws Exception {
        Map<String, Object> body = new HashMap<>();
        body.put("whiteId", white);
        body.put("blackId", black);
        body.put("result", result);
        body.put("timeControl", "5+3");
        mvc.perform(as(jsonPost("/api/games", body), adminToken));
    }

    private JsonNode getJson(String url) throws Exception {
        return body(mvc.perform(as(get(url), kariToken)).andReturn());
    }

    @Test
    void eachRowHasResultsFormAndTheChangeOverTheLastThirtyDays() throws Exception {
        game(kari, ola, "WHITE_WIN");
        game(ola, kari, "DRAW");
        game(kari, per, "WHITE_WIN");
        JsonNode first = getJson("/api/leaderboard?category=BLITZ").get(0);
        assertThat(first.at("/user/id").asLong()).isEqualTo(kari);
        assertThat(first.get("wins").asInt()).isEqualTo(2);
        assertThat(first.get("draws").asInt()).isEqualTo(1);
        assertThat(first.get("losses").asInt()).isZero();
        assertThat(first.get("form").toString()).isEqualTo("[\"W\",\"D\",\"W\"]");
        assertThat(first.get("change30d").asInt()).isEqualTo(first.get("rating").asInt() - 1200);
    }

    @Test
    void theFamilyRecordsNameTheTopPlayers() throws Exception {
        game(kari, ola, "WHITE_WIN");
        game(kari, per, "WHITE_WIN");
        game(kari, ola, "WHITE_WIN");
        game(per, ola, "DRAW");
        JsonNode records = getJson("/api/leaderboard/records");
        assertThat(records.at("/mostWins/0/user/id").asLong()).isEqualTo(kari);
        assertThat(records.at("/mostWins/0/value").asInt()).isEqualTo(3);
        assertThat(records.at("/mostGames/0/user/id").asLong()).isIn(kari, ola);
        assertThat(records.at("/longestWinStreak/0/user/id").asLong()).isEqualTo(kari);
        assertThat(records.at("/longestWinStreak/0/value").asInt()).isEqualTo(3);
        assertThat(records.at("/climbers/0/user/id").asLong()).isEqualTo(kari);
        assertThat(records.get("bestAccuracy")).isEmpty();      // needs analysed games
        assertThat(records.get("tournamentWins")).isEmpty();
        assertThat(records.get("mostWins").size()).isLessThanOrEqualTo(3);
    }

    @Test
    void aPlayersStatisticsShowTheRecordAgainstEveryoneAndTheBestWin() throws Exception {
        game(kari, ola, "WHITE_WIN");
        game(ola, kari, "WHITE_WIN");
        game(kari, per, "DRAW");
        game(per, kari, "BLACK_WIN");   // per has the higher rating by now? no: the best win is the highest-rated opponent beaten
        JsonNode stats = getJson("/api/users/" + kari + "/stats");
        JsonNode opponents = stats.get("opponents");
        assertThat(opponents).hasSize(2);
        for (JsonNode o : opponents) {
            if (o.at("/user/id").asLong() == ola) {
                assertThat(o.get("wins").asInt()).isEqualTo(1);
                assertThat(o.get("losses").asInt()).isEqualTo(1);
            } else {
                assertThat(o.get("draws").asInt()).isEqualTo(1);
                assertThat(o.get("wins").asInt()).isEqualTo(1);
            }
        }
        assertThat(stats.at("/bestWin/opponent/id").asLong()).isIn(ola, per);
        assertThat(stats.at("/bestWin/opponentRating").asInt()).isGreaterThanOrEqualTo(1200);
        assertThat(stats.at("/bestWin/gameId").asLong()).isPositive();
    }

    @Test
    void noBestWinWithoutAWin() throws Exception {
        game(kari, ola, "BLACK_WIN");
        assertThat(getJson("/api/users/" + kari + "/stats").has("bestWin")).isFalse();
    }
}
