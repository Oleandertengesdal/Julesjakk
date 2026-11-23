package no.sjakkportal.user;

import java.util.EnumMap;
import java.util.HashMap;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Map;
import no.sjakkportal.common.AuditLog;
import no.sjakkportal.common.error.ChessException;
import no.sjakkportal.common.error.ErrorCode;
import no.sjakkportal.common.text.Sanitizer;
import no.sjakkportal.rating.EloCalculator;
import no.sjakkportal.rating.TimeCategory;
import no.sjakkportal.user.UserView.RatingView;
import org.springframework.data.domain.Sort;
import org.springframework.jdbc.core.simple.JdbcClient;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;

@Service
public class UserService {

    private static final java.util.regex.Pattern USERNAME = java.util.regex.Pattern.compile("[a-z0-9_.-]{3,32}");

    private final UserRepository users;
    private final JdbcClient jdbc;
    private final AuditLog auditLog;

    public UserService(UserRepository users, JdbcClient jdbc, AuditLog auditLog) {
        this.users = users;
        this.jdbc = jdbc;
        this.auditLog = auditLog;
    }

    /**
     * Changes the name others see and, when an admin asks, the username used to log in.
     * {@code null} leaves a field as it is. Players reach this only for themselves and only with a display name.
     */
    @Transactional
    public UserView updateProfile(long actorId, long targetId, String newUsername, String newDisplayName) {
        if (newUsername == null && newDisplayName == null) {
            throw new ChessException(ErrorCode.VALIDATION_FAILED, "Ingenting å endre.");
        }
        AppUser user = users.findById(targetId).orElseThrow(() -> new ChessException(ErrorCode.USER_NOT_FOUND));
        String displayName = null;
        if (newDisplayName != null) {
            if (newDisplayName.strip().length() > 64) {
                throw new ChessException(ErrorCode.VALIDATION_FAILED, "Navnet kan ha høyst 64 tegn.");
            }
            displayName = Sanitizer.plainText(newDisplayName, 64).strip();
            if (displayName.isBlank()) {
                throw new ChessException(ErrorCode.VALIDATION_FAILED, "Skriv et navn.");
            }
        }
        String username = null;
        if (newUsername != null) {
            username = newUsername.strip().toLowerCase(java.util.Locale.ROOT);
            if (!USERNAME.matcher(username).matches()) {
                throw new ChessException(ErrorCode.VALIDATION_FAILED,
                        "Brukernavnet må ha 3–32 tegn: bokstaver a–z, tall, punktum, bindestrek eller understrek.");
            }
            if (username.equals(user.getUsername())) {
                username = null;
            } else if (users.existsByUsername(username)) {
                throw new ChessException(ErrorCode.AUTH_USERNAME_TAKEN);
            }
        }
        String oldUsername = user.getUsername();
        String oldDisplayName = user.getDisplayName();
        user.rename(username, displayName);
        try {
            users.saveAndFlush(user);
        } catch (org.springframework.dao.DataIntegrityViolationException e) {
            throw new ChessException(ErrorCode.AUTH_USERNAME_TAKEN);
        }
        if (username != null || actorId != targetId) {
            StringBuilder detail = new StringBuilder();
            if (username != null) {
                detail.append(oldUsername).append(" -> ").append(username);
            }
            if (displayName != null && !displayName.equals(oldDisplayName)) {
                detail.append(detail.isEmpty() ? "" : "; ").append("name: ").append(oldDisplayName).append(" -> ").append(displayName);
            }
            auditLog.record(actorId, "USER_RENAMED", "user:" + targetId, detail.toString());
        }
        return view(targetId);
    }

    @Transactional(readOnly = true)
    public UserView view(long id) {
        AppUser user = users.findById(id).orElseThrow(() -> new ChessException(ErrorCode.USER_NOT_FOUND));
        return toView(user, ratings(List.of(id)).getOrDefault(id, Map.of()));
    }

    @Transactional(readOnly = true)
    /** Everyone, by name. Disabled accounts are left out unless asked for (the admin's access list). */
    public List<UserView> list(boolean includeDisabled) {
        List<AppUser> all = users.findAll(Sort.by("displayName"));
        Map<Long, Map<TimeCategory, RatingView>> ratings = ratings(all.stream().map(AppUser::getId).toList());
        return all.stream().filter(u -> includeDisabled || u.isEnabled()).map(user -> toView(user, ratings.getOrDefault(user.getId(), Map.of()))).toList();
    }

    @Transactional
    public UserView linkAccounts(long userId, String lichess, String chessCom) {
        try {
            if (lichess != null) {
                jdbc.sql("UPDATE app_user SET lichess_username = ?, version = version + 1, updated_at = now() WHERE id = ?")
                        .params(lichess.isBlank() ? null : lichess, userId).update();
            }
            if (chessCom != null) {
                jdbc.sql("UPDATE app_user SET chess_com_username = ?, version = version + 1, updated_at = now() WHERE id = ?")
                        .params(chessCom.isBlank() ? null : chessCom, userId).update();
            }
        } catch (org.springframework.dao.DuplicateKeyException e) {
            throw new ChessException(ErrorCode.AUTH_USERNAME_TAKEN, "Denne kontoen er allerede koblet til et annet familiemedlem.");
        }
        return view(userId);
    }

    public UserView toView(AppUser user) {
        return toView(user, ratings(List.of(user.getId())).getOrDefault(user.getId(), Map.of()));
    }

    private Map<Long, Map<TimeCategory, RatingView>> ratings(List<Long> userIds) {
        Map<Long, Map<TimeCategory, RatingView>> result = new HashMap<>();
        if (userIds.isEmpty()) {
            return result;
        }
        jdbc.sql("SELECT user_id, category, rating, rated_games FROM player_rating WHERE user_id IN (:ids)")
                .param("ids", userIds)
                .query((rs, row) -> {
                    result.computeIfAbsent(rs.getLong("user_id"), k -> new EnumMap<>(TimeCategory.class))
                            .put(TimeCategory.valueOf(rs.getString("category")),
                                    new RatingView(rs.getInt("rating"), rs.getInt("rated_games")));
                    return null;
                }).list();
        return result;
    }

    private static UserView toView(AppUser user, Map<TimeCategory, RatingView> stored) {
        // Every category is always present, so clients never have to special-case "no games yet".
        Map<String, RatingView> ratings = new LinkedHashMap<>();
        for (TimeCategory category : TimeCategory.values()) {
            ratings.put(category.name(), stored.getOrDefault(category, new RatingView(EloCalculator.INITIAL_RATING, 0)));
        }
        return new UserView(user.getId(), user.getUsername(), user.getDisplayName(), user.getRole().name(), user.isManaged(), user.isEnabled(),
                user.isMustChangePassword(), user.getChessComUsername(), user.getLichessUsername(), ratings);
    }
}
