package no.sjakkportal.hosting;

import static org.assertj.core.api.Assertions.assertThat;

import com.sun.net.httpserver.HttpServer;
import java.net.InetSocketAddress;
import java.time.Clock;
import java.time.Duration;
import java.time.Instant;
import java.time.LocalDate;
import java.time.LocalTime;
import java.time.ZoneId;
import java.time.ZonedDateTime;
import java.util.concurrent.CopyOnWriteArrayList;
import no.sjakkportal.config.SjakkportalProperties.KeepAwake;
import org.junit.jupiter.api.AfterEach;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Nested;
import org.junit.jupiter.api.Test;
import org.junit.jupiter.params.ParameterizedTest;
import org.junit.jupiter.params.provider.CsvSource;

/**
 * Render's free server sleeps after 15 minutes without requests. Over Christmas the family wants it ready
 * from 10:00 to 20:00, and no longer: Render's free hours are shared with other projects. So the server pings
 * itself from 10:00, with the last ping before 19:45, and Render puts it to sleep by 20:00.
 */
class KeepAwakeTest {

    private static final ZoneId OSLO = ZoneId.of("Europe/Oslo");

    static KeepAwake christmas(String url) {
        return new KeepAwake(url, LocalDate.of(2026, 12, 20), LocalDate.of(2027, 1, 1),
                LocalTime.of(10, 0), LocalTime.of(19, 45), OSLO, Duration.ofMinutes(10));
    }

    static Clock at(String osloDateTime) {
        return Clock.fixed(ZonedDateTime.of(java.time.LocalDateTime.parse(osloDateTime), OSLO).toInstant(), OSLO);
    }

    @Nested
    class TheWindow {

        @ParameterizedTest(name = "{0} → {1}")
        @CsvSource({
                "2026-12-19T12:00, false",   // the day before the holiday
                "2026-12-20T09:59, false",   // first morning, before ten
                "2026-12-20T10:00, true",
                "2026-12-24T15:00, true",
                "2026-12-31T19:44, true",    // the last ping of the day
                "2026-12-31T19:45, false",   // no more pings; Render puts it to sleep by 20:00
                "2026-12-31T21:00, false",   // the evening is left alone
                "2027-01-01T03:00, false",   // so is the night
                "2027-01-01T12:00, true",    // New Year's Day is the last day
                "2027-01-02T12:00, false",   // the day after
        })
        void isOpenFromTenToQuarterToEightEveryDayOfTheHoliday(String osloTime, boolean open) {
            assertThat(christmas("https://x.onrender.com").isOpenAt(Instant.now(at(osloTime)))).isEqualTo(open);
        }

        @Test
        void followsOsloTimeWhateverTheServersOwnClockSays() {
            // 09:00 UTC is 10:00 in Oslo in winter.
            assertThat(christmas("https://x.onrender.com").isOpenAt(Instant.parse("2026-12-20T09:00:00Z"))).isTrue();
            assertThat(christmas("https://x.onrender.com").isOpenAt(Instant.parse("2026-12-20T08:59:00Z"))).isFalse();
        }

        @Test
        void isClosedWithoutDatesOrWithoutAnAddressToPing() {
            KeepAwake noDates = new KeepAwake("https://x.onrender.com", null, null, LocalTime.of(10, 0), LocalTime.of(19, 45), OSLO,
                    Duration.ofMinutes(10));
            assertThat(noDates.isOpenAt(Instant.parse("2026-12-24T12:00:00Z"))).isFalse();
            assertThat(christmas("").enabled()).isFalse();
            assertThat(christmas(null).enabled()).isFalse();
            assertThat(christmas("https://x.onrender.com").enabled()).isTrue();
        }
    }

    @Nested
    class ThePing {

        private HttpServer server;
        private final CopyOnWriteArrayList<String> hits = new CopyOnWriteArrayList<>();
        private String url;

        @BeforeEach
        void start() throws Exception {
            server = HttpServer.create(new InetSocketAddress("127.0.0.1", 0), 0);
            server.createContext("/", exchange -> {
                hits.add(exchange.getRequestMethod() + " " + exchange.getRequestURI().getPath());
                exchange.sendResponseHeaders(204, -1);
                exchange.close();
            });
            server.start();
            url = "http://127.0.0.1:" + server.getAddress().getPort();
        }

        @AfterEach
        void stop() {
            server.stop(0);
        }

        @Test
        void callsTheServersOwnPublicAddressInsideTheWindow() {
            new KeepAwakePinger(christmas(url + "/"), at("2026-12-24T10:00")).tick();
            assertThat(hits).containsExactly("GET /api/ping");
        }

        @Test
        void staysQuietOutsideTheWindow() {
            new KeepAwakePinger(christmas(url), at("2026-12-24T23:00")).tick();
            new KeepAwakePinger(christmas(url), at("2027-02-01T10:00")).tick();
            assertThat(hits).isEmpty();
        }

        @Test
        void survivesAnAddressThatDoesNotAnswer() {
            server.stop(0);
            KeepAwakePinger pinger = new KeepAwakePinger(christmas(url), at("2026-12-24T10:00"));
            pinger.tick();
            pinger.tick();
            assertThat(pinger.lastPingSucceeded()).isFalse();
        }

        @Test
        void describesTheIntervalReadablyInTheLog() {
            assertThat(KeepAwakePinger.readable(Duration.ofMinutes(10))).isEqualTo("10 min");
            assertThat(KeepAwakePinger.readable(Duration.ofSeconds(20))).isEqualTo("20 s");
        }

        @Test
        void startsNothingWhenThereIsNoAddress() {
            KeepAwakePinger pinger = new KeepAwakePinger(christmas(""), at("2026-12-24T10:00"));
            pinger.start();
            assertThat(pinger.isRunning()).isFalse();
            pinger.stop();
        }

        @Test
        void runsOnItsOwnScheduleOnceStarted() throws Exception {
            KeepAwake every50ms = new KeepAwake(url, LocalDate.of(2026, 12, 20), LocalDate.of(2027, 1, 1),
                    LocalTime.of(10, 0), LocalTime.of(19, 45), OSLO, Duration.ofMillis(50));
            KeepAwakePinger pinger = new KeepAwakePinger(every50ms, at("2026-12-24T10:00"), Duration.ZERO);
            pinger.start();
            try {
                long deadline = System.currentTimeMillis() + 5_000;
                while (hits.size() < 2 && System.currentTimeMillis() < deadline) {
                    Thread.sleep(20);
                }
                assertThat(pinger.isRunning()).isTrue();
                assertThat(hits.size()).isGreaterThanOrEqualTo(2);
            } finally {
                pinger.stop();
            }
            assertThat(pinger.isRunning()).isFalse();
        }
    }
}
