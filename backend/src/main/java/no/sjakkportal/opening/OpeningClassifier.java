package no.sjakkportal.opening;

import java.util.List;
import java.util.Map;
import java.util.Optional;
import no.sjakkportal.chess.ChessRules;
import no.sjakkportal.game.GameChangedEvent;
import org.springframework.context.event.EventListener;
import org.springframework.jdbc.core.simple.JdbcClient;
import org.springframework.stereotype.Component;

/**
 * Names the opening of a game whenever its moves change. Runs inside the transaction that changed the game,
 * so the response to that request already shows the opening. A clock press or a result change costs one
 * small lookup, because the game is only classified again when its number of moves changed.
 */
@Component
public class OpeningClassifier {

    /** The longest line in the book is well under this; deeper moves can't change the name. */
    private static final int PLIES_TO_READ = 60;

    private final OpeningBook book;
    private final JdbcClient jdbc;

    public OpeningClassifier(OpeningBook book, JdbcClient jdbc) {
        this.book = book;
        this.jdbc = jdbc;
    }

    @EventListener
    public void onGameChanged(GameChangedEvent event) {
        classify(event.gameId());
    }

    /** @return whether the game was (re)classified */
    public boolean classify(long gameId) {
        Optional<Map<String, Object>> game = jdbc.sql("""
                        SELECT ply_count, initial_fen FROM game
                        WHERE id = ? AND opening_checked_ply IS DISTINCT FROM ply_count""")
                .param(gameId).query().listOfRows().stream().findFirst();
        if (game.isEmpty()) {
            return false;
        }
        int plies = ((Number) game.get().get("ply_count")).intValue();
        String initialFen = (String) game.get().get("initial_fen");
        Optional<OpeningBook.Match> match = Optional.empty();
        // Named openings start from the usual position; a game set up from another position has none.
        if (plies > 0 && (initialFen == null || initialFen.equals(ChessRules.START_FEN))) {
            List<String> fens = jdbc.sql("SELECT fen_after FROM game_move WHERE game_id = ? ORDER BY ply LIMIT ?")
                    .params(gameId, PLIES_TO_READ).query(String.class).list();
            match = book.classify(fens);
        }
        jdbc.sql("UPDATE game SET opening_eco = ?, opening_name = ?, opening_checked_ply = ? WHERE id = ?")
                .params(match.map(OpeningBook.Match::eco).orElse(null), match.map(OpeningBook.Match::name).orElse(null), plies, gameId)
                .update();
        return true;
    }
}
