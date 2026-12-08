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
 * from 08:00 to 22:00, so the server pings itself while that window is open.
 */
class KeepAwakeTest {

    private static final ZoneId OSLO = ZoneId.of("Europe/Oslo");

    static KeepAwake christmas(String url) {
        return new KeepAwake(url, LocalDate.of(2026, 12, 20), LocalDate.of(2027, 1, 12),
                LocalTime.of(7, 30), LocalTime.of(22, 0), OSLO, Duration.ofMinutes(10));
    }

    static Clock at(String osloDateTime) {
        return Clock.fixed(ZonedDateTime.of(java.time.LocalDateTime.parse(osloDateTime), OSLO).toInstant(), OSLO);
    }

    @Nested
    class TheWindow {

        @ParameterizedTest(name = "{0} → {1}")
        @CsvSource({
                "2026-12-19T12:00, false",   // the day before the holiday
                "2026-12-20T07:29, false",   // first morning, before the server should be up
                "2026-12-20T07:30, true",    // awake ahead of 08:00, so nobody waits at eight
                "2026-12-24T15:00, true",
                "2026-12-31T21:59, true",
                "2026-12-31T22:00, false",   // stops at ten; Render puts it to sleep 15 minutes later
                "2027-01-01T03:00, false",   // the night is left alone
                "2027-01-12T21:30, true",    // the last day counts
                "2027-01-13T08:00, false",   // the day after
        })
        void isOpenFromHalfPastSevenToTenEveryDayOfTheHoliday(String osloTime, boolean open) {
            assertThat(christmas("https://x.onrender.com").isOpenAt(Instant.now(at(osloTime)))).isEqualTo(open);
        }

        @Test
        void followsOsloTimeWhateverTheServersOwnClockSays() {
            // 06:30 UTC is 07:30 in Oslo in winter.
            assertThat(christmas("https://x.onrender.com").isOpenAt(Instant.parse("2026-12-20T06:30:00Z"))).isTrue();
            assertThat(christmas("https://x.onrender.com").isOpenAt(Instant.parse("2026-12-20T06:29:00Z"))).isFalse();
        }

        @Test
        void isClosedWithoutDatesOrWithoutAnAddressToPing() {
            KeepAwake noDates = new KeepAwake("https://x.onrender.com", null, null, LocalTime.of(7, 30), LocalTime.of(22, 0), OSLO,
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
            KeepAwake every50ms = new KeepAwake(url, LocalDate.of(2026, 12, 20), LocalDate.of(2027, 1, 12),
                    LocalTime.of(7, 30), LocalTime.of(22, 0), OSLO, Duration.ofMillis(50));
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
