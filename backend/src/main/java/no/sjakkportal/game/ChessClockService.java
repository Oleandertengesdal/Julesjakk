package no.sjakkportal.game;

import java.sql.Timestamp;
import java.time.Instant;
import java.util.Optional;
import no.sjakkportal.common.error.ChessException;
import no.sjakkportal.common.error.ErrorCode;
import no.sjakkportal.rating.TimeCategory;
import no.sjakkportal.security.CurrentUser;
import org.springframework.context.ApplicationEventPublisher;
import org.springframework.jdbc.core.simple.JdbcClient;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;

/**
 * The chess clock of a live game. The phone at the board keeps time, so a slow network or a
 * sleeping server never stops the clock; on every press, pause or flag it sends the clock's state
 * here. The server stores the newest state (by the phone's sequence number) and broadcasts it with
 * the game, and viewers count down from {@code updatedAt}. The server never ticks the clock; when
 * the game ends, {@link GameService} stops it where it stands.
 */
@Service
public class ChessClockService {

    public enum Side { WHITE, BLACK }

    /** @param paused whose clock was running when the clock was paused; null unless paused */
    public record Snapshot(long whiteMs, long blackMs, Side running, int sequence, Side paused) {

        public Snapshot(long whiteMs, long blackMs, Side running, int sequence) {
            this(whiteMs, blackMs, running, sequence, null);
        }
    }


    // updatedAt and serverNow both come from the database's clock, so a viewer's countdown never
    // mixes two machines' clocks.
    private record Row(int initialMs, Integer blackInitialMs, int incrementMs, int whiteMs, int blackMs, String running, String paused, int sequence,
                       Timestamp updatedAt, Timestamp serverNow) {
        GameView.Clock view() {
            return new GameView.Clock(initialMs, blackInitialMs == null ? initialMs : blackInitialMs, incrementMs, whiteMs, blackMs, running, paused, sequence, updatedAt.toInstant(),
                    serverNow.toInstant());
        }
    }

    private final GameService games;
    private final JdbcClient jdbc;
    private final ApplicationEventPublisher events;

    public ChessClockService(GameService games, JdbcClient jdbc, ApplicationEventPublisher events) {
        this.games = games;
        this.jdbc = jdbc;
        this.events = events;
    }

    @Transactional
    public GameView.Clock update(CurrentUser actor, long gameId, Snapshot snapshot) {
        if (snapshot.running() != null && snapshot.paused() != null) {
            throw new ChessException(ErrorCode.VALIDATION_FAILED, "Klokken kan ikke både gå og stå på pause.");
        }
        Game game = games.lockForChange(actor, gameId);
        if (game.status != GameStatus.LIVE) {
            throw new ChessException(ErrorCode.GAME_INVALID_STATE, "Klokken går bare mens partiet pågår.");
        }
        int[] control = control(game.timeControl).orElseThrow(() -> new ChessException(ErrorCode.GAME_INVALID_TIME_CONTROL,
                "Partiet har ingen tidskontroll, så det kan ikke ha sjakkur."));
        Optional<Row> stored = jdbc.sql("""
                        INSERT INTO game_clock (game_id, initial_ms, black_initial_ms, increment_ms, white_ms, black_ms, running, paused, sequence, updated_by,
                                                updated_at)
                        VALUES (:game, :initial, :blackInitial, :increment, :white, :black, :running, :paused, :sequence, :by, clock_timestamp())
                        ON CONFLICT (game_id) DO UPDATE SET white_ms = EXCLUDED.white_ms, black_ms = EXCLUDED.black_ms,
                            running = EXCLUDED.running, paused = EXCLUDED.paused, sequence = EXCLUDED.sequence,
                            updated_by = EXCLUDED.updated_by, updated_at = clock_timestamp()
                        WHERE game_clock.sequence < EXCLUDED.sequence
                        RETURNING initial_ms, black_initial_ms, increment_ms, white_ms, black_ms, running, paused, sequence, updated_at,
                            clock_timestamp() AS server_now""")
                .param("game", gameId).param("initial", control[0]).param("blackInitial", control[1]).param("increment", control[2])
                .param("white", snapshot.whiteMs()).param("black", snapshot.blackMs())
                .param("running", snapshot.running() == null ? null : snapshot.running().name())
                .param("paused", snapshot.paused() == null ? null : snapshot.paused().name())
                .param("sequence", snapshot.sequence()).param("by", actor.id())
                .query(Row.class).optional();
        Row row = stored.orElseThrow(() -> new ChessException(ErrorCode.GAME_CONCURRENT_UPDATE,
                "Klokken har allerede en nyere stilling."));
        events.publishEvent(new GameChangedEvent(gameId));
        return row.view();
    }

    /** {@code [whiteInitialMs, blackInitialMs, incrementMs]} from a time control such as {@code 15+10}, {@code 30} or {@code 5/4}. */
    static Optional<int[]> control(String timeControl) {
        try {
            return Optional.ofNullable(TimeCategory.clock(timeControl));
        } catch (ChessException e) {
            return Optional.empty();
        }
    }
}
