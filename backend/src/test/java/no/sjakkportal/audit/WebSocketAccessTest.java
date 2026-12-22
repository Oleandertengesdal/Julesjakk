package no.sjakkportal.audit;

import static org.assertj.core.api.Assertions.assertThat;

import java.util.Map;
import java.util.concurrent.BlockingQueue;
import java.util.concurrent.CountDownLatch;
import java.util.concurrent.LinkedBlockingQueue;
import java.util.concurrent.TimeUnit;
import no.sjakkportal.support.ApiIntegrationTest;
import org.junit.jupiter.api.AfterEach;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;
import org.springframework.boot.test.context.SpringBootTest;
import org.springframework.boot.test.web.server.LocalServerPort;
import org.springframework.web.socket.CloseStatus;
import org.springframework.web.socket.TextMessage;
import org.springframework.web.socket.WebSocketHttpHeaders;
import org.springframework.web.socket.WebSocketSession;
import org.springframework.web.socket.client.standard.StandardWebSocketClient;
import org.springframework.web.socket.handler.TextWebSocketHandler;

import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.post;

/** Who may listen on the live-update socket, tested with raw STOMP frames so the order of frames is ours to choose. */
@SpringBootTest(webEnvironment = SpringBootTest.WebEnvironment.RANDOM_PORT)
class WebSocketAccessTest extends ApiIntegrationTest {

    @LocalServerPort
    private int port;

    private final BlockingQueue<String> frames = new LinkedBlockingQueue<>();
    private final CountDownLatch closed = new CountDownLatch(1);
    private WebSocketSession socket;
    private long admin;
    private long kari;
    private long ola;

    @BeforeEach
    void setUp() throws Exception {
        admin = createAdmin("admin");
        kari = createPlayer("kari");
        ola = createPlayer("ola");
        WebSocketHttpHeaders headers = new WebSocketHttpHeaders();
        headers.setOrigin("http://localhost:5173");
        socket = new StandardWebSocketClient().execute(new TextWebSocketHandler() {
            @Override
            protected void handleTextMessage(WebSocketSession session, TextMessage message) {
                if (!message.getPayload().isBlank()) {
                    frames.add(message.getPayload());
                }
            }

            @Override
            public void afterConnectionClosed(WebSocketSession session, CloseStatus status) {
                closed.countDown();
            }
        }, headers, java.net.URI.create("ws://localhost:" + port + "/ws")).get(5, TimeUnit.SECONDS);
    }

    @AfterEach
    void tearDown() throws Exception {
        if (socket.isOpen()) {
            socket.close();
        }
    }

    private void send(String command, String... headers) throws Exception {
        socket.sendMessage(new TextMessage(command + "\n" + String.join("\n", headers) + "\n\n\0"));
    }

    private void connectAs(String username) throws Exception {
        send("CONNECT", "accept-version:1.2", "heart-beat:0,0", "Authorization:Bearer " + login(username));
        assertThat(frames.poll(5, TimeUnit.SECONDS)).startsWith("CONNECTED");
        send("SUBSCRIBE", "id:1", "destination:/topic/tv");
        Thread.sleep(300);
    }

    private void startAGame() throws Exception {
        mvc.perform(as(jsonPost("/api/games", Map.of("whiteId", kari, "blackId", ola, "result", "DRAW", "timeControl", "5+3")),
                login("admin")));
    }

    private boolean receivesAnUpdate() throws Exception {
        String frame;
        while ((frame = frames.poll(1500, TimeUnit.MILLISECONDS)) != null) {
            if (frame.startsWith("MESSAGE")) {
                return true;
            }
        }
        return false;
    }

    @Test
    void aSignedInListenerGetsUpdates() throws Exception {
        connectAs("ola");
        startAGame();
        assertThat(receivesAnUpdate()).isTrue();
    }

    @Test
    void subscribingWithoutSigningInGetsNothing() throws Exception {
        send("SUBSCRIBE", "id:1", "destination:/topic/tv");
        Thread.sleep(300);
        startAGame();
        assertThat(receivesAnUpdate()).isFalse();
        assertThat(closed.await(2, TimeUnit.SECONDS)).as("the connection is closed").isTrue();
    }

    @Test
    void disablingAnAccountClosesItsLiveConnection() throws Exception {
        connectAs("ola");
        mvc.perform(as(post("/api/admin/users/" + ola + "/disable"), login("admin")));
        assertThat(closed.await(3, TimeUnit.SECONDS)).as("the connection is closed").isTrue();
    }

    @Test
    void aNewPasswordClosesConnectionsOpenedWithTheOldOne() throws Exception {
        connectAs("ola");
        mvc.perform(as(jsonPost("/api/admin/users/" + ola + "/password-reset", Map.of("mode", "TEMPORARY_PASSWORD")), login("admin")));
        assertThat(closed.await(3, TimeUnit.SECONDS)).as("the connection is closed").isTrue();
    }

    @Test
    void otherPeoplesConnectionsStayOpen() throws Exception {
        connectAs("kari");
        mvc.perform(as(post("/api/admin/users/" + ola + "/disable"), login("admin")));
        assertThat(closed.await(1, TimeUnit.SECONDS)).isFalse();
        startAGame();
        // ola is disabled, so register between kari and the admin instead
        mvc.perform(as(jsonPost("/api/games", Map.of("whiteId", kari, "blackId", admin, "result", "DRAW", "timeControl", "5+3")),
                login("admin")));
        assertThat(receivesAnUpdate()).isTrue();
    }
}
