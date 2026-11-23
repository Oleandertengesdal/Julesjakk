package no.sjakkportal.config;

import org.apache.commons.logging.Log;
import org.springframework.boot.SpringApplication;
import org.springframework.boot.env.EnvironmentPostProcessor;
import org.springframework.boot.logging.DeferredLogFactory;
import org.springframework.core.Ordered;
import org.springframework.core.env.ConfigurableEnvironment;

/**
 * Runs {@link DatabaseUrls#apply} once application.yml and the profiles are loaded, before the datasource and
 * Flyway are created. Registered in META-INF/spring.factories.
 */
public class NeonDatabaseEnvironment implements EnvironmentPostProcessor, Ordered {

    private final Log log;

    public NeonDatabaseEnvironment(DeferredLogFactory logs) {
        this.log = logs.getLog(NeonDatabaseEnvironment.class);
    }

    @Override
    public void postProcessEnvironment(ConfigurableEnvironment environment, SpringApplication application) {
        DatabaseUrls.apply(environment);
        if (environment.getPropertySources().contains(DatabaseUrls.SOURCE)) {
            String app = environment.getProperty("spring.datasource.url");
            String migrations = environment.getProperty("spring.flyway.url");
            log.info("Database from DATABASE_URL: queries via " + DatabaseUrls.describe(app)
                    + (migrations != null ? ", migrations via " + DatabaseUrls.describe(migrations) : ""));
        }
    }

    @Override
    public int getOrder() {
        return Ordered.LOWEST_PRECEDENCE;
    }
}
