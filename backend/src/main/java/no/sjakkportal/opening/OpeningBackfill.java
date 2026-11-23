package no.sjakkportal.opening;

import java.util.List;
import org.slf4j.Logger;
import org.slf4j.LoggerFactory;
import org.springframework.boot.context.event.ApplicationReadyEvent;
import org.springframework.context.event.EventListener;
import org.springframework.jdbc.core.simple.JdbcClient;
import org.springframework.stereotype.Component;
import org.springframework.transaction.support.TransactionTemplate;

/** Names the openings of games saved before openings existed, once, at start-up. */
@Component
public class OpeningBackfill {

    private static final Logger log = LoggerFactory.getLogger(OpeningBackfill.class);

    private final OpeningClassifier classifier;
    private final JdbcClient jdbc;
    private final TransactionTemplate transactions;

    public OpeningBackfill(OpeningClassifier classifier, JdbcClient jdbc, TransactionTemplate transactions) {
        this.classifier = classifier;
        this.jdbc = jdbc;
        this.transactions = transactions;
    }

    @EventListener(ApplicationReadyEvent.class)
    public void onStartup() {
        int count = run();
        if (count > 0) {
            log.info("Named the openings of {} games", count);
        }
    }

    /** @return how many games were classified */
    public int run() {
        List<Long> ids = jdbc.sql("SELECT id FROM game WHERE ply_count > 0 AND opening_checked_ply IS DISTINCT FROM ply_count ORDER BY id")
                .query(Long.class).list();
        int done = 0;
        for (long id : ids) {
            if (Boolean.TRUE.equals(transactions.execute(status -> classifier.classify(id)))) {
                done++;
            }
        }
        return done;
    }
}
