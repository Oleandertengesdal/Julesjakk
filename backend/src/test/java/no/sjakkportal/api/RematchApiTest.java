package no.sjakkportal.api;

import static org.assertj.core.api.Assertions.assertThat;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.get;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.post;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.status;

import com.fasterxml.jackson.databind.JsonNode;
import java.util.HashMap;
import java.util.List;
import java.util.Map;
import java.util.concurrent.Callable;
import no.sjakkportal.common.error.ErrorCode;
import no.sjakkportal.support.ApiIntegrationTest;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;
import org.springframework.test.web.servlet.MvcResult;

/** "Omkamp": the same two players and the same time, with the colours swapped. */
class RematchApiTest extends ApiIntegrationTest {

    private long kari;
    private long ola;
    private String admin;
    private String kariToken;
    private String olaToken;

    @BeforeEach
    void users() throws Exception {
        createAdmin("admin");
        kari = createPlayer("kari");
        ola = createPlayer("ola");
        admin = login("admin");
        kariToken = login("kari");
        olaToken = login("ola");
    }

    private long live(Map<String, Object> extra) throws Exception {
        Map<String, Object> body = new HashMap<>(Map.of("whiteId", kari, "blackId", ola));
        body.putAll(extra);
        return body(mvc.perform(as(jsonPost("/api/games/live", body), kariToken)).andExpect(status().isCreated()).andReturn()).get("id").asLong();
    }

    private void resign(long game, String token) throws Exception {
        mvc.perform(as(jsonPost("/api/games/" + game + "/finish", Map.of("result", "WHITE_WIN", "termination", "RESIGNATION")), token))
                .andExpect(status().isOk());
    }

    private MvcResult rematch(long game, String token) throws Exception {
        return mvc.perform(as(post("/api/games/" + game + "/rematch"), token)).andReturn();
    }

    @Test
    void startsALiveGameWithTheColoursSwappedAndTheSameSettings() throws Exception {
        long first = live(Map.of("timeControl", "5/4+2", "rated", false));
        resign(first, kariToken);   // waits for Ola's confirmation: they can play on meanwhile

        MvcResult result = rematch(first, kariToken);

        assertThat(result.getResponse().getStatus()).isEqualTo(201);
        JsonNode game = body(result);
        assertThat(game.get("id").asLong()).isNotEqualTo(first);
        assertThat(game.get("status").asText()).isEqualTo("LIVE");
        assertThat(game.at("/white/id").asLong()).isEqualTo(ola);
        assertThat(game.at("/black/id").asLong()).isEqualTo(kari);
        assertThat(game.get("timeControl").asText()).isEqualTo("5/4+2");
        assertThat(game.get("rated").asBoolean()).isFalse();
        assertThat(game.get("plyCount").asInt()).isZero();
        assertThat(game.has("clock")).isFalse();
    }

    @Test
    void aGameWithoutAClockKeepsItsCategory() throws Exception {
        long first = live(Map.of("category", "RAPID"));
        resign(first, admin);
        assertThat(body(rematch(first, olaToken)).get("category").asText()).isEqualTo("RAPID");
    }

    /** Both players press the button on their own phone: they must end up in the same game. */
    @Test
    void bothPlayersPressingGivesOneGame() throws Exception {
        long first = live(Map.of("timeControl", "5+3"));
        resign(first, admin);
        List<Callable<MvcResult>> presses = List.of(() -> rematch(first, kariToken), () -> rematch(first, olaToken),
                () -> rematch(first, kariToken), () -> rematch(first, olaToken));

        List<MvcResult> results = runConcurrently(presses);

        assertThat(results).extracting(r -> r.getResponse().getStatus()).containsExactlyInAnyOrder(201, 200, 200, 200);
        assertThat(jdbc.queryForObject("SELECT count(*) FROM game", Integer.class)).isEqualTo(2);
    }

    @Test
    void aSeriesOfRematchesKeepsSwappingColours() throws Exception {
        long first = live(Map.of("timeControl", "5+3"));
        resign(first, admin);
        long second = body(rematch(first, kariToken)).get("id").asLong();
        resign(second, admin);
        JsonNode third = body(rematch(second, kariToken));
        assertThat(third.at("/white/id").asLong()).isEqualTo(kari);
        assertThat(third.get("id").asLong()).isNotIn(first, second);
        // An older game's button opens the game they are playing now rather than starting another beside it.
        MvcResult again = rematch(first, olaToken);
        assertThat(again.getResponse().getStatus()).isEqualTo(200);
        assertThat(body(again).get("id").asLong()).isEqualTo(third.get("id").asLong());
    }

    @Test
    void onlyThePlayersOrAnAdminMayAskAndOnlyWhenTheGameIsOver() throws Exception {
        createPlayer("per");
        long game = live(Map.of("timeControl", "5+3"));
        mvc.perform(as(post("/api/games/" + game + "/rematch"), kariToken)).andExpect(problem(ErrorCode.GAME_INVALID_STATE));
        resign(game, admin);
        mvc.perform(as(post("/api/games/" + game + "/rematch"), login("per"))).andExpect(problem(ErrorCode.GAME_NOT_PARTICIPANT));
        mvc.perform(as(post("/api/games/999/rematch"), kariToken)).andExpect(problem(ErrorCode.GAME_NOT_FOUND));
        assertThat(rematch(game, admin).getResponse().getStatus()).isEqualTo(201);
    }

    @Test
    void tournamentGamesHaveNoRematch() throws Exception {
        long id = body(mvc.perform(as(jsonPost("/api/tournaments", Map.of("name", "Julecup", "format", "ROUND_ROBIN", "timeControl", "5+3")),
                admin)).andReturn()).get("id").asLong();
        for (long player : new long[] {kari, ola}) {
            mvc.perform(as(jsonPost("/api/tournaments/" + id + "/participants", Map.of("userId", player)), admin));
        }
        mvc.perform(as(post("/api/tournaments/" + id + "/start"), admin)).andExpect(status().isOk());
        Long game = jdbc.queryForObject("SELECT id FROM game", Long.class);
        mvc.perform(as(jsonPost("/api/games/" + game + "/report", Map.of("result", "DRAW")), admin)).andExpect(status().isOk());
        mvc.perform(as(post("/api/games/" + game + "/rematch"), kariToken)).andExpect(problem(ErrorCode.GAME_INVALID_STATE));
        mvc.perform(as(get("/api/games/" + game), kariToken)).andExpect(status().isOk());
    }

    @Test
    void aDisabledOpponentCannotBePlayed() throws Exception {
        long game = live(Map.of("timeControl", "5+3"));
        resign(game, admin);
        jdbc.update("UPDATE app_user SET enabled = FALSE WHERE id = ?", ola);
        mvc.perform(as(post("/api/games/" + game + "/rematch"), kariToken)).andExpect(problem(ErrorCode.USER_NOT_FOUND));
    }
}
