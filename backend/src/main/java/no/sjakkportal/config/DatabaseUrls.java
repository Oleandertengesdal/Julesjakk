package no.sjakkportal.config;

import java.net.URI;
import java.net.URISyntaxException;
import java.net.URLDecoder;
import java.nio.charset.StandardCharsets;
import java.util.ArrayList;
import java.util.HashMap;
import java.util.List;
import java.util.Map;
import org.springframework.core.env.ConfigurableEnvironment;
import org.springframework.core.env.MapPropertySource;

/**
 * Lets the backend take Neon's connection strings as they are.
 *
 * <p>{@code neon deploy} writes libpq-style URLs ({@code postgresql://user:password@host/db?sslmode=require&channel_binding=require}):
 * {@code DATABASE_URL} for the pooled endpoint (PgBouncer in transaction mode, host ending in {@code -pooler}) and
 * {@code DATABASE_URL_UNPOOLED} for the direct one. The app's queries go through the pool; Flyway's migrations go
 * direct, as Neon recommends, because migration tools rely on session-level features the pooler does not keep.
 * The JDBC driver's protocol-level prepared statements work through Neon's pooler.
 *
 * <p>The older form (a {@code jdbc:} URL plus {@code DATABASE_USERNAME} and {@code DATABASE_PASSWORD}) still works
 * unchanged. Explicit {@code DATABASE_USERNAME} / {@code DATABASE_PASSWORD} win over credentials in the URL.
 * Migrations are only pointed at the direct URL when the app's datasource really is {@code DATABASE_URL}, so a test
 * profile with its own datasource never migrates Neon by accident.
 */
public final class DatabaseUrls {

    /** A JDBC URL with the credentials kept apart, so the URL itself can be logged. */
    public record Jdbc(String url, String username, String password) {
    }

    static final String SOURCE = "neonDatabaseUrls";
    /** Set in application.yml from DATABASE_URL_UNPOOLED. */
    static final String UNPOOLED_PROPERTY = "sjakkportal.database.unpooled-url";

    private DatabaseUrls() {
    }

    /** Converts a {@code postgres://} or {@code postgresql://} URL to JDBC; a {@code jdbc:} URL is returned as it is. */
    public static Jdbc toJdbc(String url) {
        if (url.startsWith("jdbc:")) {
            return new Jdbc(url, null, null);
        }
        if (!url.startsWith("postgres://") && !url.startsWith("postgresql://")) {
            throw new IllegalArgumentException("The database URL must start with postgresql://, postgres:// or jdbc:postgresql://");
        }
        URI uri;
        try {
            uri = new URI(url);
        } catch (URISyntaxException e) {
            // Never echo the URL: it holds the password.
            throw new IllegalArgumentException("The database URL is not a valid PostgreSQL URL");
        }
        if (uri.getHost() == null) {
            throw new IllegalArgumentException("The database URL has no host");
        }
        String username = null;
        String password = null;
        if (uri.getRawUserInfo() != null) {
            String[] parts = uri.getRawUserInfo().split(":", 2);
            username = decode(parts[0]);
            password = parts.length > 1 ? decode(parts[1]) : null;
        }
        StringBuilder jdbc = new StringBuilder("jdbc:postgresql://").append(uri.getHost());
        if (uri.getPort() != -1) {
            jdbc.append(':').append(uri.getPort());
        }
        jdbc.append(uri.getRawPath() == null || uri.getRawPath().isEmpty() ? "/" : uri.getRawPath());
        if (uri.getRawQuery() != null && !uri.getRawQuery().isEmpty()) {
            List<String> params = new ArrayList<>();
            for (String param : uri.getRawQuery().split("&")) {
                // libpq spells it channel_binding; pgjdbc calls the same setting channelBinding.
                params.add(param.startsWith("channel_binding=") ? "channelBinding=" + param.substring("channel_binding=".length()) : param);
            }
            jdbc.append('?').append(String.join("&", params));
        }
        return new Jdbc(jdbc.toString(), username, password);
    }

    /** Neon's direct endpoint is the pooled host without {@code -pooler}. Other URLs are returned as they are. */
    public static String directOf(String url) {
        if (url.startsWith("jdbc:")) {
            return url;
        }
        try {
            String host = new URI(url).getHost();
            if (host == null || !host.contains("-pooler.")) {
                return url;
            }
            int at = url.indexOf("@") >= 0 ? url.indexOf('@') : url.indexOf("://") + 2;
            return url.substring(0, at) + url.substring(at).replaceFirst(java.util.regex.Pattern.quote(host), host.replace("-pooler.", "."));
        } catch (URISyntaxException e) {
            return url;
        }
    }

    /** Applies Neon-style variables to the environment; does nothing for the older JDBC form. */
    public static void apply(ConfigurableEnvironment environment) {
        String raw = environment.getProperty("DATABASE_URL");
        if (raw == null || raw.isBlank() || raw.startsWith("jdbc:")) {
            return;
        }
        Jdbc pooled = toJdbc(raw.trim());
        Map<String, Object> properties = new HashMap<>();
        properties.put("DATABASE_URL", pooled.url());
        String username = environment.getProperty("DATABASE_USERNAME", pooled.username());
        String password = environment.getProperty("DATABASE_PASSWORD", pooled.password());
        if (username != null) {
            properties.put("DATABASE_USERNAME", username);
        }
        if (password != null) {
            properties.put("DATABASE_PASSWORD", password);
        }
        environment.getPropertySources().addFirst(new MapPropertySource(SOURCE, properties));

        if (!pooled.url().equals(environment.getProperty("spring.datasource.url"))) {
            return;   // the datasource is configured some other way (e.g. the test profile): leave migrations alone
        }
        String unpooled = environment.getProperty(UNPOOLED_PROPERTY, environment.getProperty("DATABASE_URL_UNPOOLED", ""));
        Jdbc direct = toJdbc(unpooled == null || unpooled.isBlank() ? directOf(raw.trim()) : unpooled.trim());
        if (direct.url().equals(pooled.url())) {
            return;   // not a pooled URL: Flyway can use the datasource itself
        }
        properties.put("spring.flyway.url", direct.url());
        properties.put("spring.flyway.user", direct.username() != null ? direct.username() : username);
        properties.put("spring.flyway.password", direct.password() != null ? direct.password() : password);
    }

    /** Host and database only, for logging. */
    static String describe(String jdbcUrl) {
        int query = jdbcUrl.indexOf('?');
        return query < 0 ? jdbcUrl : jdbcUrl.substring(0, query);
    }

    private static String decode(String value) {
        return URLDecoder.decode(value.replace("+", "%2B"), StandardCharsets.UTF_8);
    }
}
