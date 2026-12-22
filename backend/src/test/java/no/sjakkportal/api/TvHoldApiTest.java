package no.sjakkportal.api;

import static org.assertj.core.api.Assertions.assertThat;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.get;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.post;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.status;

import com.fasterxml.jackson.databind.JsonNode;
import java.util.Map;
import no.sjakkportal.support.ApiIntegrationTest;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;

/** The TV leaves a result on the screen for ten seconds before it moves on to another live game. */
class TvHoldApiTest extends ApiIntegrationTest {

    private long kari;
    private long ola;
    private long per;
    private long lise;
    private String admin;

    @BeforeEach
    void users() throws Exception {
        createAdmin("admin");
        kari = createPlayer("kari");
        ola = createPlayer("ola");
        per = createPlayer("per");
        lise = createPlayer("lise");
        admin = login("admin");
    }

    private long live(long white, long black) throws Exception {
        return body(mvc.perform(as(jsonPost("/api/games/live", Map.of("whiteId", white, "blackId", black, "timeControl", "5+3")), admin))
                .andExpect(status().isCreated()).andReturn()).get("id").asLong();
    }

    private void finish(long game) throws Exception {
        mvc.perform(as(jsonPost("/api/games/" + game + "/finish", Map.of("result", "WHITE_WIN", "termination", "RESIGNATION")), admin))
                .andExpect(status().isOk());
    }

    private void move(long game, String move, int ply) throws Exception {
        mvc.perform(as(jsonPost("/api/games/" + game + "/moves", Map.of("move", move, "expectedPly", ply)), admin)).andExpect(status().isOk());
    }

    private JsonNode tv() throws Exception {
        return body(mvc.perform(as(get("/api/tv"), admin)).andReturn());
    }

    private void secondsPass(long game, int seconds) {
        jdbc.update("UPDATE game SET finished_at = finished_at - make_interval(secs => ?) WHERE id = ?", (double) seconds, game);
    }

    @Test
    void aResultStaysForTenSecondsWhileAnotherGameIsPlayed() throws Exception {
        long other = live(per, lise);
        long ended = live(kari, ola);
        finish(ended);
        move(other, "e4", 0);   // play in the other game does not cut the result short

        JsonNode held = tv();
        assertThat(held.at("/game/id").asLong()).isEqualTo(ended);
        assertThat(held.get("reason").asText()).isEqualTo("JUST_FINISHED");
        assertThat(held.get("holdMs").asLong()).isBetween(1L, 10_000L);

        secondsPass(ended, 10);
        JsonNode after = tv();
        assertThat(after.at("/game/id").asLong()).isEqualTo(other);
        assertThat(after.get("reason").asText()).isEqualTo("LIVE");
        assertThat(after.get("holdMs").isNull()).isTrue();
    }

    @Test
    void aGameTheAdminPutOnTvIsNotInterrupted() throws Exception {
        long featured = live(per, lise);
        mvc.perform(as(jsonPost("/api/admin/games/" + featured + "/feature", Map.of("featured", true)), admin)).andExpect(status().isOk());
        finish(live(kari, ola));
        assertThat(tv().at("/game/id").asLong()).isEqualTo(featured);
        assertThat(tv().get("reason").asText()).isEqualTo("FEATURED");
    }

    @Test
    void theFeaturedGamesOwnResultIsHeldToo() throws Exception {
        long other = live(per, lise);
        long featured = live(kari, ola);
        mvc.perform(as(jsonPost("/api/admin/games/" + featured + "/feature", Map.of("featured", true)), admin)).andExpect(status().isOk());
        finish(featured);
        assertThat(tv().at("/game/id").asLong()).isEqualTo(featured);
        secondsPass(featured, 11);
        assertThat(tv().at("/game/id").asLong()).isEqualTo(other);
    }

    /** Typing in the result of a game nobody watched must not push a live game off the screen. */
    @Test
    void aResultRegisteredAfterwardsDoesNotInterrupt() throws Exception {
        long watched = live(per, lise);
        mvc.perform(as(jsonPost("/api/games", Map.of("whiteId", kari, "blackId", ola, "result", "DRAW", "playedAt", "2026-11-01T18:00:00Z")), admin))
                .andExpect(status().isCreated());
        assertThat(tv().at("/game/id").asLong()).isEqualTo(watched);
    }

    @Test
    void tournamentGamesAreHeldWhenTheyWerePlayedLiveButNotWhenOnlyReported() throws Exception {
        long id = body(mvc.perform(as(jsonPost("/api/tournaments", Map.of("name", "Julecup", "format", "DOUBLE_ROUND_ROBIN", "timeControl", "5+3")),
                admin)).andReturn()).get("id").asLong();
        for (long player : new long[] {kari, ola}) {
            mvc.perform(as(jsonPost("/api/tournaments/" + id + "/participants", Map.of("userId", player)), admin));
        }
        long watched = live(per, lise);
        mvc.perform(as(post("/api/tournaments/" + id + "/start"), admin)).andExpect(status().isOk());
        Long first = jdbc.queryForObject("SELECT id FROM game WHERE status = 'SCHEDULED'", Long.class);
        mvc.perform(as(jsonPost("/api/games/" + first + "/report", Map.of("result", "DRAW")), admin)).andExpect(status().isOk());
        assertThat(tv().at("/game/id").asLong()).isEqualTo(watched);

        Long second = jdbc.queryForObject("SELECT id FROM game WHERE status = 'SCHEDULED'", Long.class);
        mvc.perform(as(post("/api/games/" + second + "/start"), admin)).andExpect(status().isOk());
        jdbc.update("UPDATE game SET played_at = played_at - interval '20 minutes' WHERE id = ?", second);
        finish(second);
        assertThat(tv().at("/game/id").asLong()).isEqualTo(second);
        assertThat(tv().get("reason").asText()).isEqualTo("JUST_FINISHED");
    }
}
