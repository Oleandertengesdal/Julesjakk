package no.sjakkportal.api;

import static org.assertj.core.api.Assertions.assertThat;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.put;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.jsonPath;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.status;

import java.util.HashMap;
import java.util.Map;
import no.sjakkportal.common.error.ErrorCode;
import no.sjakkportal.support.ApiIntegrationTest;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;
import org.springframework.http.MediaType;
import org.springframework.test.web.servlet.request.MockHttpServletRequestBuilder;

/** Everyone can change the name others see; only an admin can change usernames (the login name). */
class ProfileApiTest extends ApiIntegrationTest {

    private long admin;
    private long kari;
    private String adminToken;
    private String kariToken;

    @BeforeEach
    void setUp() throws Exception {
        admin = createAdmin("admin");
        kari = createPlayer("kari");
        createPlayer("ola");
        adminToken = login("admin");
        kariToken = login("kari");
    }

    private MockHttpServletRequestBuilder putJson(String url, Object body) throws Exception {
        return put(url).contentType(MediaType.APPLICATION_JSON).content(json.writeValueAsString(body));
    }

    private static Map<String, Object> body(Object... pairs) {
        Map<String, Object> map = new HashMap<>();
        for (int i = 0; i < pairs.length; i += 2) {
            map.put((String) pairs[i], pairs[i + 1]);
        }
        return map;
    }

    @Test
    void aPlayerChangesTheirOwnDisplayName() throws Exception {
        mvc.perform(as(putJson("/api/users/me/profile", body("displayName", "  Kari Nordmann ")), kariToken))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.displayName").value("Kari Nordmann"))
                .andExpect(jsonPath("$.username").value("kari"));
        assertThat(jdbc.queryForObject("SELECT display_name FROM app_user WHERE id = ?", String.class, kari)).isEqualTo("Kari Nordmann");
    }

    @Test
    void aDisplayNameMustBeSomethingAndNotTooLongAndMarkupIsRemoved() throws Exception {
        mvc.perform(as(putJson("/api/users/me/profile", body("displayName", "   ")), kariToken)).andExpect(problem(ErrorCode.VALIDATION_FAILED));
        mvc.perform(as(putJson("/api/users/me/profile", body("displayName", "x".repeat(65))), kariToken)).andExpect(problem(ErrorCode.VALIDATION_FAILED));
        mvc.perform(as(putJson("/api/users/me/profile", body("displayName", "<b>Kari</b>")), kariToken))
                .andExpect(jsonPath("$.displayName").value("Kari"));
    }

    @Test
    void aPlayerCannotChangeTheirUsername() throws Exception {
        mvc.perform(as(putJson("/api/users/me/profile", body("displayName", "Kari", "username", "kari2")), kariToken))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.username").value("kari"));
        mvc.perform(as(putJson("/api/admin/users/" + kari + "/profile", body("username", "kari2")), kariToken))
                .andExpect(status().isForbidden());
    }

    @Test
    void anAdminChangesTheirOwnNameAndUsernameAndLogsInWithTheNewOne() throws Exception {
        mvc.perform(as(putJson("/api/admin/users/" + admin + "/profile", body("displayName", "Oleander", "username", "Oleander")), adminToken))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.displayName").value("Oleander"))
                .andExpect(jsonPath("$.username").value("oleander"));
        // The access token still works: it names the account by id, not by username.
        mvc.perform(as(org.springframework.test.web.servlet.request.MockMvcRequestBuilders.get("/api/users/me"), adminToken))
                .andExpect(jsonPath("$.username").value("oleander"));
        assertThat(login("oleander")).isNotBlank();
        assertThat(loginResult("admin", PASSWORD).getResponse().getStatus()).isEqualTo(401);
        assertThat(jdbc.queryForObject("SELECT detail FROM audit_log WHERE action = 'USER_RENAMED'", String.class))
                .contains("admin -> oleander");
    }

    @Test
    void anAdminRenamesAnotherPlayer() throws Exception {
        mvc.perform(as(putJson("/api/admin/users/" + kari + "/profile", body("displayName", "Tante Kari")), adminToken))
                .andExpect(jsonPath("$.displayName").value("Tante Kari"))
                .andExpect(jsonPath("$.username").value("kari"));
    }

    @Test
    void usernamesFollowTheRegistrationRulesAndMustBeFree() throws Exception {
        mvc.perform(as(putJson("/api/admin/users/" + kari + "/profile", body("username", "ola")), adminToken))
                .andExpect(problem(ErrorCode.AUTH_USERNAME_TAKEN));
        mvc.perform(as(putJson("/api/admin/users/" + kari + "/profile", body("username", "ka ri")), adminToken))
                .andExpect(problem(ErrorCode.VALIDATION_FAILED));
        mvc.perform(as(putJson("/api/admin/users/" + kari + "/profile", body("username", "k")), adminToken))
                .andExpect(problem(ErrorCode.VALIDATION_FAILED));
        // Changing to the same name (in another case) is fine.
        mvc.perform(as(putJson("/api/admin/users/" + kari + "/profile", body("username", "KARI")), adminToken))
                .andExpect(status().isOk());
    }

    @Test
    void anUnknownUserIsNotFound() throws Exception {
        mvc.perform(as(putJson("/api/admin/users/999999/profile", body("displayName", "X")), adminToken))
                .andExpect(problem(ErrorCode.USER_NOT_FOUND));
    }

    @Test
    void nothingToChangeIsRefused() throws Exception {
        mvc.perform(as(putJson("/api/admin/users/" + kari + "/profile", body()), adminToken))
                .andExpect(problem(ErrorCode.VALIDATION_FAILED));
    }
}
