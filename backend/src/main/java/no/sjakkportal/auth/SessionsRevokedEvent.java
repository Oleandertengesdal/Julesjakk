package no.sjakkportal.auth;

/** Published when every login of a user has been ended: a new password or a disabled account. */
public record SessionsRevokedEvent(long userId) {
}
