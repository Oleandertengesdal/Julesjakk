package no.sjakkportal.audit;

import static org.assertj.core.api.Assertions.assertThat;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.get;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.post;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.put;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.status;

import jakarta.servlet.http.Cookie;
import java.util.Map;
import no.sjakkportal.common.error.ErrorCode;
import no.sjakkportal.game.GameChangedEvent;
import no.sjakkportal.support.ApiIntegrationTest;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.http.HttpHeaders;
import org.springframework.http.MediaType;
import org.springframework.test.context.event.ApplicationEvents;
import org.springframework.test.context.event.RecordApplicationEvents;
import org.springframework.test.web.servlet.MvcResult;

/** Gaps found in the review of 22 December 2026. */
@RecordApplicationEvents
class ChristmasReviewTest extends ApiIntegrationTest {

    @Autowired
    private ApplicationEvents events;

    private long kari;
    private long ola;

    @BeforeEach
    void users() {
        createAdmin("admin");
        kari = createPlayer("kari");
        ola = createPlayer("ola");
    }

    private MvcResult refresh(Cookie cookie) throws Exception {
        return mvc.perform(post("/api/auth/refresh").with(fromIp(clientIp)).cookie(cookie)
                .header(HttpHeaders.ORIGIN, "http://localhost:5173")).andReturn();
    }

    /** The browser may hold the token before the newest one, when the answer to its last refresh was lost. */
    @Test
    void loggingOutWithATokenThatWasJustReplacedEndsTheWholeSession() throws Exception {
        Cookie kept = refreshCookie(loginResult("kari", PASSWORD));
        Cookie lost = refreshCookie(refresh(kept));

        mvc.perform(post("/api/auth/logout").with(fromIp(clientIp)).cookie(kept)
                .header(HttpHeaders.ORIGIN, "http://localhost:5173")).andExpect(status().isNoContent());

        assertThat(refresh(kept).getResponse().getStatus()).isEqualTo(401);
        assertThat(refresh(lost).getResponse().getStatus()).isEqualTo(401);
    }

    @Test
    void loggingOutOnOneDeviceLeavesTheOthersSignedIn() throws Exception {
        Cookie phone = refreshCookie(loginResult("kari", PASSWORD));
        Cookie laptop = refreshCookie(loginResult("kari", PASSWORD));
        mvc.perform(post("/api/auth/logout").with(fromIp(clientIp)).cookie(phone)
                .header(HttpHeaders.ORIGIN, "http://localhost:5173")).andExpect(status().isNoContent());
        assertThat(refresh(laptop).getResponse().getStatus()).isEqualTo(200);
    }

    /** A borrowed phone or a stolen access token must not allow unlimited guesses at the password. */
    @Test
    void guessingTheCurrentPasswordIsCutOff() throws Exception {
        String token = login("kari");
        Map<String, String> guess = Map.of("currentPassword", "feil-passord", "newPassword", "Et-nytt-passord-1");
        for (int i = 0; i < 5; i++) {
            mvc.perform(as(jsonPost("/api/auth/change-password", guess), token)).andExpect(problem(ErrorCode.AUTH_INVALID_CREDENTIALS));
        }
        mvc.perform(as(jsonPost("/api/auth/change-password", guess), token)).andExpect(problem(ErrorCode.RATE_LIMITED));
        // Someone else at the same address is not affected.
        mvc.perform(as(jsonPost("/api/auth/change-password", guess), login("ola"))).andExpect(problem(ErrorCode.AUTH_INVALID_CREDENTIALS));
    }

    @Test
    void withoutAValidInviteNobodyLearnsWhichUsernamesExist() throws Exception {
        for (String username : new String[] {"kari", "finnes-ikke"}) {
            mvc.perform(jsonPost("/api/auth/register", Map.of("inviteCode", "GJETTET-KODE", "username", username,
                    "displayName", "Noen", "password", PASSWORD))).andExpect(problem(ErrorCode.INVITE_NOT_FOUND));
        }
    }

    @Test
    void aRequestBodyOverTheLimitIsRefusedBeforeItIsRead() throws Exception {
        String big = "{\"username\":\"" + "a".repeat(1_100_000) + "\",\"password\":\"x\"}";
        mvc.perform(jsonPost("/api/auth/login", big)).andExpect(problem(ErrorCode.REQUEST_TOO_LARGE));
    }

    @Test
    void theLongestPgnTheApiAcceptsStillFits() throws Exception {
        String pgn = "{" + "å".repeat(99_000) + "} 1. e4 e5 1/2-1/2";
        mvc.perform(as(jsonPost("/api/games", Map.of("whiteId", kari, "blackId", ola, "result", "DRAW", "pgn", pgn)), login("kari")))
                .andExpect(status().isCreated());
    }

    /** The TV and the home page switch to a new game at once, not at its first move. */
    @Test
    void startingALiveGameIsBroadcast() throws Exception {
        MvcResult started = mvc.perform(as(jsonPost("/api/games/live", Map.of("whiteId", kari, "blackId", ola, "timeControl", "5+3")),
                login("kari"))).andExpect(status().isCreated()).andReturn();
        long id = body(started).get("id").asLong();
        assertThat(events.stream(GameChangedEvent.class).map(GameChangedEvent::gameId)).contains(id);
    }

    @Test
    void cancellingATournamentStopsAndBroadcastsItsLiveGames() throws Exception {
        String admin = login("admin");
        long id = body(mvc.perform(as(jsonPost("/api/tournaments", Map.of("name", "Julecup", "format", "ROUND_ROBIN", "timeControl", "5+3")),
                admin)).andExpect(status().isCreated()).andReturn()).get("id").asLong();
        for (long player : new long[] {kari, ola}) {
            mvc.perform(as(jsonPost("/api/tournaments/" + id + "/participants", Map.of("userId", player)), admin)).andExpect(status().isCreated());
        }
        mvc.perform(as(post("/api/tournaments/" + id + "/start"), admin)).andExpect(status().isOk());
        Long game = jdbc.queryForObject("SELECT id FROM game", Long.class);
        mvc.perform(as(post("/api/games/" + game + "/start"), admin)).andExpect(status().isOk());
        mvc.perform(as(put("/api/games/" + game + "/clock").contentType(MediaType.APPLICATION_JSON)
                .content("{\"whiteMs\":300000,\"blackMs\":300000,\"running\":\"WHITE\",\"sequence\":1}"), admin)).andExpect(status().isOk());
        events.clear();

        mvc.perform(as(post("/api/tournaments/" + id + "/cancel"), admin)).andExpect(status().isOk());

        assertThat(events.stream(GameChangedEvent.class).map(GameChangedEvent::gameId)).contains(game);
        MvcResult after = mvc.perform(as(get("/api/games/" + game), admin)).andReturn();
        assertThat(body(after).get("status").asText()).isEqualTo("ABORTED");
        assertThat(body(after).get("clock").get("running").isNull()).as("the clock has stopped").isTrue();
    }

    /** A game that began from a set-up position is shown and analysed from that position. */
    @Test
    void aGameFromASetUpPositionTellsWhereItStarted() throws Exception {
        String fen = "4k3/8/8/8/8/8/4P3/4K3 w - - 0 1";
        String pgn = "[SetUp \"1\"]\n[FEN \"" + fen + "\"]\n\n1. e4 Ke7 1/2-1/2";
        MvcResult created = mvc.perform(as(jsonPost("/api/games", Map.of("whiteId", kari, "blackId", ola, "result", "DRAW", "pgn", pgn)),
                login("kari"))).andExpect(status().isCreated()).andReturn();
        assertThat(body(created).get("initialFen").asText()).isEqualTo(fen);
    }
}
