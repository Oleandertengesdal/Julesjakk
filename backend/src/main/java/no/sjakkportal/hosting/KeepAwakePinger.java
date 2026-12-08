package no.sjakkportal.hosting;

import java.net.URI;
import java.net.http.HttpClient;
import java.net.http.HttpRequest;
import java.net.http.HttpResponse;
import java.time.Clock;
import java.time.Duration;
import java.util.concurrent.Executors;
import java.util.concurrent.ScheduledExecutorService;
import java.util.concurrent.TimeUnit;
import no.sjakkportal.config.SjakkportalProperties;
import no.sjakkportal.config.SjakkportalProperties.KeepAwake;
import org.slf4j.Logger;
import org.slf4j.LoggerFactory;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.boot.context.event.ApplicationReadyEvent;
import org.springframework.context.event.EventListener;
import org.springframework.stereotype.Component;

/**
 * Keeps a free Render server awake in the hours set in {@code sjakkportal.keep-awake}.
 *
 * <p>Render puts a free server to sleep after 15 minutes without requests, and waking it takes about a
 * minute. While the window is open, this calls the server's own public address every ten minutes. The
 * request goes out through Render's front door and back in, so Render counts it as a visit. The ping
 * endpoint never touches the database, so the database can still sleep between real visits.
 *
 * <p>A sleeping server can't wake itself: the GitHub workflow {@code wake-for-holidays.yml} wakes it each
 * morning, and from then on this keeps it up until the window closes.
 */
@Component
public class KeepAwakePinger {

    private static final Logger log = LoggerFactory.getLogger(KeepAwakePinger.class);
    private static final Duration FIRST_PING_AFTER = Duration.ofMinutes(1);

    private final KeepAwake settings;
    private final Clock clock;
    private final Duration firstPingAfter;
    private final HttpClient http = HttpClient.newBuilder()
            .connectTimeout(Duration.ofSeconds(10))
            .followRedirects(HttpClient.Redirect.NEVER)
            .build();
    private ScheduledExecutorService scheduler;
    private volatile boolean lastPingSucceeded = true;

    @Autowired
    KeepAwakePinger(SjakkportalProperties properties) {
        this(properties.keepAwake(), Clock.systemUTC(), FIRST_PING_AFTER);
    }

    KeepAwakePinger(KeepAwake settings, Clock clock) {
        this(settings, clock, FIRST_PING_AFTER);
    }

    KeepAwakePinger(KeepAwake settings, Clock clock, Duration firstPingAfter) {
        this.settings = settings;
        this.clock = clock;
        this.firstPingAfter = firstPingAfter;
    }

    @EventListener(ApplicationReadyEvent.class)
    public synchronized void start() {
        if (settings == null || !settings.enabled() || scheduler != null) {
            return;
        }
        log.info("Keeping the server awake {} to {}, {}–{} {} time, by calling {} every {}",
                settings.from(), settings.until(), settings.dailyFrom(), settings.dailyUntil(), settings.zone(),
                pingUri(), readable(settings.interval()));
        scheduler = Executors.newSingleThreadScheduledExecutor(task -> {
            Thread thread = new Thread(task, "keep-awake");
            thread.setDaemon(true);
            return thread;
        });
        scheduler.scheduleWithFixedDelay(this::tick, firstPingAfter.toMillis(), settings.interval().toMillis(),
                TimeUnit.MILLISECONDS);
    }

    @jakarta.annotation.PreDestroy
    public synchronized void stop() {
        if (scheduler != null) {
            scheduler.shutdownNow();
            scheduler = null;
        }
    }

    /** One round: ping if the window is open now. Never throws, so the schedule keeps running. */
    void tick() {
        if (settings == null || !settings.enabled() || !settings.isOpenAt(clock.instant())) {
            return;
        }
        try {
            HttpResponse<Void> response = http.send(
                    HttpRequest.newBuilder(pingUri()).timeout(Duration.ofSeconds(30)).GET().build(),
                    HttpResponse.BodyHandlers.discarding());
            boolean ok = response.statusCode() < 400;
            if (ok) {
                log.info("Kept awake: {} answered {}", pingUri(), response.statusCode());
            } else {
                log.warn("Keep-awake ping got {} from {}", response.statusCode(), pingUri());
            }
            lastPingSucceeded = ok;
        } catch (InterruptedException e) {
            Thread.currentThread().interrupt();
        } catch (Exception e) {
            if (lastPingSucceeded) {
                log.warn("Keep-awake ping to {} failed: {}", pingUri(), e.toString());
            }
            lastPingSucceeded = false;
        }
    }

    boolean lastPingSucceeded() {
        return lastPingSucceeded;
    }

    synchronized boolean isRunning() {
        return scheduler != null && !scheduler.isShutdown();
    }

    static String readable(Duration interval) {
        return interval.toSeconds() % 60 == 0 ? interval.toMinutes() + " min" : interval.toSeconds() + " s";
    }

    private URI pingUri() {
        String base = settings.url().strip();
        while (base.endsWith("/")) {
            base = base.substring(0, base.length() - 1);
        }
        return URI.create(base + "/api/ping");
    }
}
