package no.sjakkportal.hosting;

import static org.assertj.core.api.Assertions.assertThat;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.get;

import com.zaxxer.hikari.HikariDataSource;
import java.time.Duration;
import java.time.LocalDate;
import java.time.LocalTime;
import java.time.ZoneId;
import javax.sql.DataSource;
import no.sjakkportal.config.SjakkportalProperties;
import no.sjakkportal.support.ApiIntegrationTest;
import org.junit.jupiter.api.Test;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.boot.actuate.health.HealthEndpointGroups;

/**
 * How the app behaves on free hosting: awake for the Christmas holiday, and never the reason the
 * database can't sleep. Neon's free database sleeps after 5 minutes without queries.
 */
class HostingSettingsTest extends ApiIntegrationTest {

    @Autowired
    private SjakkportalProperties properties;
    @Autowired
    private DataSource dataSource;
    @Autowired
    private HealthEndpointGroups healthGroups;

    @Test
    void keepsAwakeFromTwentiethOfDecemberToNewYearsDayFromTenOsloTime() {
        SjakkportalProperties.KeepAwake keepAwake = properties.keepAwake();
        assertThat(keepAwake.from()).isEqualTo(LocalDate.of(2026, 12, 20));
        assertThat(keepAwake.until()).isEqualTo(LocalDate.of(2027, 1, 1));
        assertThat(keepAwake.dailyFrom()).isEqualTo(LocalTime.of(10, 0));
        assertThat(keepAwake.dailyUntil()).isEqualTo(LocalTime.of(19, 45));
        assertThat(keepAwake.zone()).isEqualTo(ZoneId.of("Europe/Oslo"));
        assertThat(keepAwake.interval()).isEqualTo(Duration.ofMinutes(10));
    }

    @Test
    void neverKeepsTheServerAwakeMoreThanTenHoursADay() {
        // Render's free hours are shared with other projects. The server is awake from the first ping until
        // 15 minutes after the last one, when Render puts it to sleep.
        SjakkportalProperties.KeepAwake keepAwake = properties.keepAwake();
        Duration renderIdleTimeout = Duration.ofMinutes(15);
        assertThat(Duration.between(keepAwake.dailyFrom(), keepAwake.dailyUntil()).plus(renderIdleTimeout))
                .isLessThanOrEqualTo(Duration.ofHours(10));
    }

    @Test
    void pingsNothingInTestsBecauseThereIsNoPublicAddress() {
        assertThat(properties.keepAwake().enabled()).isFalse();
    }

    @Test
    void letsIdleDatabaseConnectionsCloseSoTheDatabaseCanSleep() {
        HikariDataSource pool = (HikariDataSource) dataSource;
        assertThat(pool.getMinimumIdle()).isZero();
        assertThat(pool.getIdleTimeout()).isEqualTo(Duration.ofMinutes(1).toMillis());
        // HikariCP's default keep-alive query every 2 minutes would keep the database awake all day.
        assertThat(pool.getKeepaliveTime()).isZero();
    }

    @Test
    void givesRenderAHealthCheckThatNeverQueriesTheDatabase() throws Exception {
        // Render calls its health check every 5 seconds while the server is up.
        assertThat(healthGroups.get("liveness").isMember("db")).isFalse();
        assertThat(healthGroups.get("liveness").isMember("livenessState")).isTrue();
        assertThat(mvc.perform(get("/actuator/health/liveness")).andReturn().getResponse().getContentAsString())
                .isEqualTo("{\"status\":\"UP\"}");
    }

    @Test
    void keepsTheFullHealthCheckWithTheDatabaseForPeople() {
        assertThat(healthGroups.getPrimary().isMember("db")).isTrue();
    }
}
