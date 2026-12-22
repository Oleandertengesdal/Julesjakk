package no.sjakkportal.game;

import com.fasterxml.jackson.core.JsonProcessingException;
import com.fasterxml.jackson.databind.JsonNode;
import com.fasterxml.jackson.databind.ObjectMapper;
import java.math.BigDecimal;
import java.util.List;
import java.util.Set;
import java.util.regex.Pattern;
import no.sjakkportal.chess.ChessRules;
import no.sjakkportal.common.error.ChessException;
import no.sjakkportal.common.error.ErrorCode;
import no.sjakkportal.common.text.Sanitizer;
import no.sjakkportal.opening.OpeningBook;
import no.sjakkportal.security.CurrentUser;
import org.springframework.jdbc.core.simple.JdbcClient;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;

/**
 * Stores a Stockfish analysis computed in a player's browser. The server cannot re-run the engine, so it
 * accepts evaluations only from the game's players or an admin, checks that they are well-formed and cover
 * exactly the moves of the game, and then computes accuracy, average loss and the move grades itself
 * ({@link AccuracyCalculator}). Percentages sent by the browser are ignored.
 */
@Service
public class AnalysisService {

    private static final Set<String> CLASSIFICATIONS =
            Set.of("BRILLIANT", "GREAT", "BEST", "EXCELLENT", "GOOD", "BOOK", "INACCURACY", "MISTAKE", "BLUNDER");
    private static final Pattern UCI_MOVE = Pattern.compile("[a-h][1-8][a-h][1-8][qrbn]?");

    public record MoveAnalysis(Integer ply, Integer cp, Integer mate, String best, String classification) {
    }

    /** The accuracy and loss fields are accepted for older browsers but not used: the server computes them. */
    public record AnalysisPayload(String engine, Integer depth, BigDecimal whiteAccuracy, BigDecimal blackAccuracy,
                                  Integer whiteAcpl, Integer blackAcpl, List<MoveAnalysis> moves, Integer startCp) {
    }

    /** Version of the scoring method written to {@code game_analysis.scoring_version}. */
    public static final int SCORING_VERSION = 3;

    /** An analysis scored by the server: graded moves, accuracy, loss and counts per side. */
    record Scored(List<MoveAnalysis> moves, BigDecimal whiteAccuracy, BigDecimal blackAccuracy, int whiteAcpl, int blackAcpl,
                  int[][] counts) {
    }

    public record AnalysisView(long gameId, String engine, int depth, BigDecimal whiteAccuracy, BigDecimal blackAccuracy,
                               int whiteAcpl, int blackAcpl, int whiteBrilliancies, int blackBrilliancies,
                               int whiteInaccuracies, int blackInaccuracies, int whiteMistakes, int blackMistakes,
                               int whiteBlunders, int blackBlunders, JsonNode moves) {
    }

    private final GameService gameService;
    private final GameRepository games;
    private final JdbcClient jdbc;
    private final ObjectMapper objectMapper;
    private final OpeningBook book;

    public AnalysisService(GameService gameService, GameRepository games, JdbcClient jdbc, ObjectMapper objectMapper, OpeningBook book) {
        this.gameService = gameService;
        this.games = games;
        this.jdbc = jdbc;
        this.objectMapper = objectMapper;
        this.book = book;
    }

    @Transactional
    public AnalysisView save(CurrentUser actor, long gameId, AnalysisPayload payload) {
        Game game = gameService.lockForChange(actor, gameId);
        if (game.status != GameStatus.FINISHED || game.plyCount == 0) {
            throw new ChessException(ErrorCode.ANALYSIS_GAME_NOT_FINISHED);
        }
        validate(payload, game.plyCount);

        boolean whiteMovesFirst = game.initialFen == null || game.initialFen.contains(" w ");
        Scored scored = score(payload.moves(), payload.startCp(), whiteMovesFirst, bookPlies(gameId, game.initialFen));
        int[][] counts = scored.counts();
        String movesJson;
        try {
            movesJson = objectMapper.writeValueAsString(scored.moves());
        } catch (JsonProcessingException e) {
            throw new ChessException(ErrorCode.ANALYSIS_INVALID);
        }
        // One statement, so several browsers saving at once still leave exactly one row.
        jdbc.sql("""
                        INSERT INTO game_analysis (game_id, engine, depth, white_accuracy, black_accuracy, white_acpl, black_acpl,
                            white_brilliancies, black_brilliancies, white_inaccuracies, black_inaccuracies,
                            white_mistakes, black_mistakes, white_blunders, black_blunders, moves, submitted_by,
                            scoring_version, start_cp)
                        VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?::jsonb, ?, ?, ?)
                        ON CONFLICT (game_id) DO UPDATE SET engine = EXCLUDED.engine, depth = EXCLUDED.depth,
                            white_accuracy = EXCLUDED.white_accuracy, black_accuracy = EXCLUDED.black_accuracy,
                            white_acpl = EXCLUDED.white_acpl, black_acpl = EXCLUDED.black_acpl,
                            white_brilliancies = EXCLUDED.white_brilliancies, black_brilliancies = EXCLUDED.black_brilliancies,
                            white_inaccuracies = EXCLUDED.white_inaccuracies, black_inaccuracies = EXCLUDED.black_inaccuracies,
                            white_mistakes = EXCLUDED.white_mistakes, black_mistakes = EXCLUDED.black_mistakes,
                            white_blunders = EXCLUDED.white_blunders, black_blunders = EXCLUDED.black_blunders,
                            moves = EXCLUDED.moves, submitted_by = EXCLUDED.submitted_by,
                            scoring_version = EXCLUDED.scoring_version, start_cp = EXCLUDED.start_cp,
                            version = game_analysis.version + 1, created_at = now()""")
                .params(gameId, Sanitizer.plainText(payload.engine(), 40), payload.depth(), scored.whiteAccuracy(),
                        scored.blackAccuracy(), scored.whiteAcpl(), scored.blackAcpl(),
                        counts[0][0], counts[1][0], counts[0][1], counts[1][1], counts[0][2], counts[1][2], counts[0][3], counts[1][3],
                        movesJson, actor.id(), SCORING_VERSION, payload.startCp())
                .update();
        return get(gameId);
    }

    /**
     * Grades the moves that were not the engine's choice and computes accuracy, loss and counts.
     * Used when saving and when re-scoring stored analyses, so both give the same answer.
     *
     * @param bookPlies how many of the first moves are known theory; those are graded BOOK unless they lose something
     */
    static Scored score(List<MoveAnalysis> moves, Integer startCp, boolean whiteMovesFirst, int bookPlies) {
        int[] cps = new int[moves.size() + 1];
        cps[0] = startCp == null ? AccuracyCalculator.INITIAL_CP : startCp;
        for (int i = 0; i < moves.size(); i++) {
            MoveAnalysis move = moves.get(i);
            cps[i + 1] = AccuracyCalculator.plyCentipawns(move.cp(), move.mate(), move.ply(), whiteMovesFirst);
        }
        List<MoveAnalysis> graded = new java.util.ArrayList<>();
        int[][] counts = new int[2][4];   // [white, black] x [brilliant, inaccuracy, mistake, blunder]
        for (int i = 0; i < moves.size(); i++) {
            MoveAnalysis move = moves.get(i);
            boolean whiteMoved = (move.ply() % 2 == 1) == whiteMovesFirst;
            String byDrop = AccuracyCalculator.grade(cps[i], cps[i + 1], whiteMoved);
            String grade = AccuracyCalculator.ENGINE_CHOICE_GRADES.contains(move.classification()) ? move.classification() : byDrop;
            if (i < bookPlies && (byDrop.equals("EXCELLENT") || byDrop.equals("GOOD"))) {
                grade = "BOOK";
            }
            graded.add(new MoveAnalysis(move.ply(), move.cp(), move.mate(), move.best(), grade));
            int column = switch (grade) {
                case "BRILLIANT" -> 0;
                case "INACCURACY" -> 1;
                case "MISTAKE" -> 2;
                case "BLUNDER" -> 3;
                default -> -1;
            };
            if (column >= 0) {
                counts[whiteMoved ? 0 : 1][column]++;
            }
        }
        AccuracyCalculator.Score score = AccuracyCalculator.score(cps, whiteMovesFirst);
        return new Scored(graded, percent(score.white()), percent(score.black()), score.whiteAcpl(), score.blackAcpl(), counts);
    }

    /** How many moves from the start the game followed a named opening line. */
    int bookPlies(long gameId, String initialFen) {
        if (initialFen != null && !initialFen.equals(ChessRules.START_FEN)) {
            return 0;
        }
        List<String> fens = jdbc.sql("SELECT fen_after FROM game_move WHERE game_id = ? ORDER BY ply LIMIT ?")
                .params(gameId, OpeningBook.PLIES_TO_READ).query(String.class).list();
        return book.classify(fens).map(OpeningBook.Match::ply).orElse(0);
    }

    private static BigDecimal percent(Double value) {
        return BigDecimal.valueOf(value == null ? 100 : value).setScale(2, java.math.RoundingMode.HALF_UP);
    }

    @Transactional(readOnly = true)
    public AnalysisView get(long gameId) {
        if (!games.existsById(gameId)) {
            throw new ChessException(ErrorCode.GAME_NOT_FOUND);
        }
        return jdbc.sql("SELECT * FROM game_analysis WHERE game_id = ?").param(gameId)
                .query((rs, row) -> new AnalysisView(gameId, rs.getString("engine"), rs.getInt("depth"),
                        rs.getBigDecimal("white_accuracy"), rs.getBigDecimal("black_accuracy"), rs.getInt("white_acpl"),
                        rs.getInt("black_acpl"), rs.getInt("white_brilliancies"), rs.getInt("black_brilliancies"),
                        rs.getInt("white_inaccuracies"), rs.getInt("black_inaccuracies"), rs.getInt("white_mistakes"),
                        rs.getInt("black_mistakes"), rs.getInt("white_blunders"), rs.getInt("black_blunders"),
                        readJson(rs.getString("moves"))))
                .optional().orElseThrow(() -> new ChessException(ErrorCode.NOT_FOUND, "Partiet er ikke analysert ennå."));
    }

    private JsonNode readJson(String json) {
        try {
            return objectMapper.readTree(json);
        } catch (JsonProcessingException e) {
            throw new IllegalStateException("Stored analysis is not valid JSON", e);
        }
    }

    private static void validate(AnalysisPayload payload, int plyCount) {
        boolean ok = payload.engine() != null && !Sanitizer.plainText(payload.engine(), 40).isBlank()
                && payload.depth() != null && payload.depth() >= 1 && payload.depth() <= 60
                && optionalPercentage(payload.whiteAccuracy()) && optionalPercentage(payload.blackAccuracy())
                && (payload.whiteAcpl() == null || payload.whiteAcpl() >= 0 && payload.whiteAcpl() <= 100_000)
                && (payload.blackAcpl() == null || payload.blackAcpl() >= 0 && payload.blackAcpl() <= 100_000)
                && (payload.startCp() == null || Math.abs(payload.startCp()) <= 100_000)
                && payload.moves() != null && payload.moves().size() == plyCount;
        if (ok) {
            for (int i = 0; i < payload.moves().size() && ok; i++) {
                MoveAnalysis move = payload.moves().get(i);
                ok = move != null && move.ply() != null && move.ply() == i + 1
                        && move.classification() != null && CLASSIFICATIONS.contains(move.classification())
                        && (move.cp() == null || Math.abs(move.cp()) <= 100_000)
                        && (move.mate() == null || Math.abs(move.mate()) <= 500)
                        && (move.best() == null || UCI_MOVE.matcher(move.best()).matches());
            }
        }
        if (!ok) {
            throw new ChessException(ErrorCode.ANALYSIS_INVALID);
        }
    }

    private static boolean optionalPercentage(BigDecimal value) {
        return value == null || value.signum() >= 0 && value.compareTo(BigDecimal.valueOf(100)) <= 0;
    }
}
