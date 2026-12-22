package no.sjakkportal.live;

import java.io.IOException;
import java.util.Map;
import java.util.concurrent.ConcurrentHashMap;
import no.sjakkportal.auth.SessionsRevokedEvent;
import org.slf4j.Logger;
import org.slf4j.LoggerFactory;
import org.springframework.stereotype.Component;
import org.springframework.transaction.event.TransactionPhase;
import org.springframework.transaction.event.TransactionalEventListener;
import org.springframework.web.socket.CloseStatus;
import org.springframework.web.socket.WebSocketHandler;
import org.springframework.web.socket.WebSocketSession;
import org.springframework.web.socket.handler.WebSocketHandlerDecorator;

/**
 * The open live-update sockets and who they belong to. A socket checks its access token only when it
 * connects, so when a user's logins are ended their sockets have to be closed here. The app then tries to
 * reconnect, which works only for someone who can still sign in.
 */
@Component
public class LiveConnections {

    private static final Logger log = LoggerFactory.getLogger(LiveConnections.class);

    private final Map<String, WebSocketSession> sockets = new ConcurrentHashMap<>();
    private final Map<String, Long> users = new ConcurrentHashMap<>();

    WebSocketHandler track(WebSocketHandler handler) {
        return new WebSocketHandlerDecorator(handler) {
            @Override
            public void afterConnectionEstablished(WebSocketSession session) throws Exception {
                sockets.put(session.getId(), session);
                super.afterConnectionEstablished(session);
            }

            @Override
            public void afterConnectionClosed(WebSocketSession session, CloseStatus status) throws Exception {
                sockets.remove(session.getId());
                users.remove(session.getId());
                super.afterConnectionClosed(session, status);
            }
        };
    }

    void belongsTo(String sessionId, long userId) {
        if (sockets.containsKey(sessionId)) {
            users.put(sessionId, userId);
        }
    }

    @TransactionalEventListener(phase = TransactionPhase.AFTER_COMMIT, fallbackExecution = true)
    public void sessionsRevoked(SessionsRevokedEvent event) {
        users.forEach((sessionId, userId) -> {
            WebSocketSession socket = userId == event.userId() ? sockets.get(sessionId) : null;
            if (socket == null) {
                return;
            }
            try {
                socket.close(CloseStatus.POLICY_VIOLATION);
            } catch (IOException e) {
                log.debug("Live connection {} was already closing", sessionId, e);
            }
        });
    }
}
