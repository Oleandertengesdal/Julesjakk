package no.sjakkportal.config;

import static org.assertj.core.api.Assertions.assertThat;
import static org.assertj.core.api.Assertions.assertThatThrownBy;

import java.util.HashMap;
import java.util.Map;
import org.junit.jupiter.api.Test;
import org.springframework.mock.env.MockEnvironment;

/** Neon hands out libpq-style URLs; the backend runs on JDBC. */
class DatabaseUrlsTest {

    private static final String POOLED =
            "postgresql://neondb_owner:s3cr%2Ft@ep-weathered-shadow-123-pooler.c-10.eu-central-1.aws.neon.tech/neondb?channel_binding=require&sslmode=require";
    private static final String DIRECT =
            "postgresql://neondb_owner:s3cr%2Ft@ep-weathered-shadow-123.c-10.eu-central-1.aws.neon.tech/neondb?channel_binding=require&sslmode=require";

    @Test
    void convertsANeonUrlToJdbcWithCredentialsApartAndTheSecuritySettingsKept() {
        DatabaseUrls.Jdbc jdbc = DatabaseUrls.toJdbc(POOLED);
        assertThat(jdbc.url()).isEqualTo(
                "jdbc:postgresql://ep-weathered-shadow-123-pooler.c-10.eu-central-1.aws.neon.tech/neondb?channelBinding=require&sslmode=require");
        assertThat(jdbc.username()).isEqualTo("neondb_owner");
        assertThat(jdbc.password()).isEqualTo("s3cr/t");
        // The password never ends up in the JDBC URL (which may be logged).
        assertThat(jdbc.url()).doesNotContain("s3cr");
    }

    @Test
    void keepsPortsOptionsAndThePostgresScheme() {
        DatabaseUrls.Jdbc jdbc = DatabaseUrls.toJdbc("postgres://u:p@localhost:6432/app?sslmode=verify-full&options=-c%20search_path%3Dx");
        assertThat(jdbc.url()).isEqualTo("jdbc:postgresql://localhost:6432/app?sslmode=verify-full&options=-c%20search_path%3Dx");
    }

    @Test
    void leavesAJdbcUrlAsItIs() {
        DatabaseUrls.Jdbc jdbc = DatabaseUrls.toJdbc("jdbc:postgresql://localhost:5432/sjakkportal");
        assertThat(jdbc.url()).isEqualTo("jdbc:postgresql://localhost:5432/sjakkportal");
        assertThat(jdbc.username()).isNull();
        assertThat(jdbc.password()).isNull();
    }

    @Test
    void refusesSomethingThatIsNotAPostgresUrlWithoutEchoingIt() {
        assertThatThrownBy(() -> DatabaseUrls.toJdbc("mysql://root:hunter2@db/app"))
                .isInstanceOf(IllegalArgumentException.class)
                .hasMessageNotContaining("hunter2");
    }

    @Test
    void derivesNeonsDirectHostFromThePooledOne() {
        assertThat(DatabaseUrls.directOf(POOLED)).isEqualTo(DIRECT);
        assertThat(DatabaseUrls.directOf(DIRECT)).isEqualTo(DIRECT);
        assertThat(DatabaseUrls.directOf("jdbc:postgresql://localhost/x")).isEqualTo("jdbc:postgresql://localhost/x");
    }

    private static MockEnvironment environment(Map<String, String> env) {
        MockEnvironment environment = new MockEnvironment();
        env.forEach(environment::setProperty);
        return environment;
    }

    @Test
    void wiresThePooledUrlForTheAppAndTheDirectUrlForMigrations() {
        MockEnvironment environment = environment(Map.of("DATABASE_URL", POOLED, "DATABASE_URL_UNPOOLED", DIRECT,
                "spring.datasource.url", "${DATABASE_URL}"));
        DatabaseUrls.apply(environment);
        assertThat(environment.getProperty("spring.datasource.url")).contains("-pooler.").startsWith("jdbc:postgresql://");
        assertThat(environment.getProperty("DATABASE_USERNAME")).isEqualTo("neondb_owner");
        assertThat(environment.getProperty("DATABASE_PASSWORD")).isEqualTo("s3cr/t");
        assertThat(environment.getProperty("spring.flyway.url"))
                .isEqualTo("jdbc:postgresql://ep-weathered-shadow-123.c-10.eu-central-1.aws.neon.tech/neondb?channelBinding=require&sslmode=require");
        assertThat(environment.getProperty("spring.flyway.user")).isEqualTo("neondb_owner");
        assertThat(environment.getProperty("spring.flyway.password")).isEqualTo("s3cr/t");
    }

    @Test
    void derivesTheMigrationUrlWhenOnlyThePooledOneIsGiven() {
        MockEnvironment environment = environment(Map.of("DATABASE_URL", POOLED, "spring.datasource.url", "${DATABASE_URL}"));
        DatabaseUrls.apply(environment);
        assertThat(environment.getProperty("spring.flyway.url")).doesNotContain("-pooler");
    }

    @Test
    void explicitCredentialsWinOverTheOnesInTheUrl() {
        Map<String, String> env = new HashMap<>(Map.of("DATABASE_URL", POOLED, "DATABASE_USERNAME", "app_user",
                "DATABASE_PASSWORD", "other", "spring.datasource.url", "${DATABASE_URL}"));
        MockEnvironment environment = environment(env);
        DatabaseUrls.apply(environment);
        assertThat(environment.getProperty("DATABASE_USERNAME")).isEqualTo("app_user");
        assertThat(environment.getProperty("DATABASE_PASSWORD")).isEqualTo("other");
    }

    @Test
    void changesNothingForTheOldJdbcSettings() {
        MockEnvironment environment = environment(Map.of("DATABASE_URL", "jdbc:postgresql://localhost:5432/sjakkportal",
                "spring.datasource.url", "${DATABASE_URL}"));
        DatabaseUrls.apply(environment);
        assertThat(environment.getProperty("spring.datasource.url")).isEqualTo("jdbc:postgresql://localhost:5432/sjakkportal");
        assertThat(environment.getProperty("spring.flyway.url")).isNull();
    }

    @Test
    void neverPointsMigrationsAtNeonWhenTheDatasourceIsConfiguredElsewhere() {
        // e.g. the test profile: spring.datasource.url comes from TEST_DATABASE_URL, while a developer's
        // shell still has the Neon variables loaded.
        MockEnvironment environment = environment(Map.of("DATABASE_URL", POOLED, "DATABASE_URL_UNPOOLED", DIRECT,
                "spring.datasource.url", "jdbc:postgresql://localhost:5432/sjakkportal_test"));
        DatabaseUrls.apply(environment);
        assertThat(environment.getProperty("spring.datasource.url")).isEqualTo("jdbc:postgresql://localhost:5432/sjakkportal_test");
        assertThat(environment.getProperty("spring.flyway.url")).isNull();
    }
}
