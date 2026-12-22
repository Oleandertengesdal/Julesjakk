package no.sjakkportal.auth;

import java.sql.Timestamp;
import java.time.Instant;
import java.util.Optional;
import java.util.UUID;
import no.sjakkportal.config.SjakkportalProperties;
import org.springframework.context.ApplicationEventPublisher;
import org.springframework.jdbc.core.simple.JdbcClient;
import org.springframework.stereotype.Component;
import org.springframework.transaction.annotation.Transactional;

/**
 * Refresh tokens with rotation and reuse detection. Every refresh replaces the token; all tokens
 * descending from one login share a family. If a token that was already rotated shows up again after
 * its successor has been used, someone holds a copy, so the whole family is revoked and the user has
 * to log in again.
 *
 * <p>While the successor is unused, the likely reason is that its answer never reached the browser: a
 * phone locked, a page reloaded or the proxy gave up mid-refresh. Then the unused successor is revoked
 * and replaced. At most one token per family is live, so if it was a thief after all, the owner's next
 * refresh presents a revoked token and ends the session for both.
 */
@Component
public class RefreshTokens {

    /** @param userId empty when the token was rejected */
    public record Rotation(Optional<Long> userId, String newToken) {

        static Rotation rejected() {
            return new Rotation(Optional.empty(), null);
        }
    }

    private record Row(long id, long userId, UUID familyId, Timestamp expiresAt, Timestamp revokedAt, Long successorId) {
    }

    private final JdbcClient jdbc;
    private final SjakkportalProperties properties;
    private final ApplicationEventPublisher events;

    public RefreshTokens(JdbcClient jdbc, SjakkportalProperties properties, ApplicationEventPublisher events) {
        this.jdbc = jdbc;
        this.properties = properties;
        this.events = events;
    }

    public long ttlSeconds() {
        return properties.jwt().refreshTtl().toSeconds();
    }

    @Transactional
    public String issue(long userId) {
        return insert(userId, UUID.randomUUID());
    }

    /**
     * Exchanges a token for its successor. Rejections commit their side effects (the family
     * revocation), which is why this reports the outcome instead of throwing.
     */
    @Transactional
    public Rotation rotate(String rawToken) {
        if (rawToken == null || rawToken.isBlank() || rawToken.length() > 200) {
            return Rotation.rejected();
        }
        // The row lock serialises concurrent refreshes of the same token: exactly one sees it un-revoked.
        Optional<Row> found = jdbc.sql("""
                        SELECT id, user_id, family_id, expires_at, revoked_at, successor_id
                        FROM refresh_token WHERE token_hash = ? FOR UPDATE""")
                .param(Tokens.sha256(rawToken)).query(Row.class).optional();
        if (found.isEmpty()) {
            return Rotation.rejected();
        }
        Row row = found.get();
        if (row.revokedAt() != null && !revokeUnused(row.successorId())) {
            jdbc.sql("UPDATE refresh_token SET revoked_at = now() WHERE family_id = ? AND revoked_at IS NULL")
                    .param(row.familyId()).update();
            return Rotation.rejected();
        }
        if (!row.expiresAt().toInstant().isAfter(Instant.now())) {
            return Rotation.rejected();
        }
        String successor = insert(row.userId(), row.familyId());
        jdbc.sql("""
                        UPDATE refresh_token SET revoked_at = coalesce(revoked_at, now()),
                               successor_id = (SELECT id FROM refresh_token WHERE token_hash = ?)
                        WHERE id = ?""")
                .params(Tokens.sha256(successor), row.id()).update();
        return new Rotation(Optional.of(row.userId()), successor);
    }

    /**
     * Revokes a successor nobody has used. False when there is none, or it is already revoked: used,
     * logged out, or ended by a password change. One statement, so a simultaneous use of it cannot slip by.
     */
    private boolean revokeUnused(Long successorId) {
        return successorId != null
                && jdbc.sql("UPDATE refresh_token SET revoked_at = now() WHERE id = ? AND revoked_at IS NULL").param(successorId).update() == 1;
    }

    /**
     * Logs one device out. The whole family goes, not only this token: the browser may hold the token before
     * the newest one, and the newest would otherwise stay valid for whoever has the older.
     */
    @Transactional
    public void revoke(String rawToken) {
        if (rawToken != null && !rawToken.isBlank() && rawToken.length() <= 200) {
            jdbc.sql("""
                            UPDATE refresh_token SET revoked_at = now() WHERE revoked_at IS NULL
                              AND family_id = (SELECT family_id FROM refresh_token WHERE token_hash = ?)""")
                    .param(Tokens.sha256(rawToken)).update();
        }
    }

    /** Ends every login of a user (new password, disabled account), open live connections included. */
    @Transactional
    public void revokeAllFor(long userId) {
        jdbc.sql("UPDATE refresh_token SET revoked_at = now() WHERE user_id = ? AND revoked_at IS NULL").param(userId).update();
        events.publishEvent(new SessionsRevokedEvent(userId));
    }

    private String insert(long userId, UUID family) {
        String raw = Tokens.random();
        jdbc.sql("INSERT INTO refresh_token (user_id, token_hash, family_id, expires_at) VALUES (?, ?, ?, ?)")
                .params(userId, Tokens.sha256(raw), family, Timestamp.from(Instant.now().plus(properties.jwt().refreshTtl())))
                .update();
        return raw;
    }
}
