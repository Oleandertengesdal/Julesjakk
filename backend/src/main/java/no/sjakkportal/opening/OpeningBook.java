package no.sjakkportal.opening;

import java.io.BufferedReader;
import java.io.IOException;
import java.io.InputStream;
import java.io.InputStreamReader;
import java.io.UncheckedIOException;
import java.nio.charset.StandardCharsets;
import java.util.HashMap;
import java.util.List;
import java.util.Map;
import java.util.Optional;
import no.sjakkportal.chess.ChessRules;
import no.sjakkportal.chess.ParsedGame;
import org.springframework.stereotype.Component;

/**
 * Named chess openings, from Lichess's public-domain list (github.com/lichess-org/chess-openings, CC0),
 * kept in {@code src/main/resources/openings/openings.tsv}.
 *
 * <p>Openings are recognised by <em>position</em>, not by move order, so transpositions get the right name.
 * A game is named after the deepest position of it that the list knows. Positions are compared on piece
 * placement, side to move and castling rights; the en-passant square is ignored, because writers differ on
 * when to record it.
 */
@Component
public class OpeningBook {

    /** The longest line in the book is well under this; deeper moves can't change the name. */
    public static final int PLIES_TO_READ = 60;

    /** A named position. {@code ply} is how deep in the game it was found. */
    public record Match(String eco, String name, int ply) {
    }

    /**
     * An opening family ("Sicilian Defense") with its main line and position, for a diagram.
     *
     * @param line the family's own shortest line, e.g. {@code 1. e4 c5}
     * @param fen  the position after that line
     */
    public record Family(String name, String eco, String line, String fen) {
    }

    private record Entry(String eco, String name, String line) {
    }

    private final Map<String, Entry> byPosition = new HashMap<>();
    private final Map<String, Family> families = new HashMap<>();
    private final Map<String, Representative> representatives = new HashMap<>();

    public OpeningBook() {
        try (InputStream in = OpeningBook.class.getResourceAsStream("/openings/openings.tsv")) {
            if (in == null) {
                throw new IllegalStateException("openings/openings.tsv is missing from the classpath");
            }
            BufferedReader reader = new BufferedReader(new InputStreamReader(in, StandardCharsets.UTF_8));
            reader.readLine();   // header: eco, name, pgn
            for (String row = reader.readLine(); row != null; row = reader.readLine()) {
                String[] cells = row.split("\t");
                if (cells.length != 3) {
                    continue;
                }
                Entry entry = new Entry(cells[0], cells[1], cells[2]);
                ParsedGame parsed = ChessRules.parsePgn(entry.line() + " *");
                String fen = parsed.fens().get(parsed.fens().size() - 1);
                byPosition.putIfAbsent(key(fen), entry);
                String family = familyOf(entry.name());
                Representative current = representatives.get(family);
                Representative candidate = new Representative(entry, fen, entry.name().equals(family), plies(entry.line()));
                if (current == null || candidate.betterThan(current)) {
                    representatives.put(family, candidate);
                }
            }
        } catch (IOException e) {
            throw new UncheckedIOException(e);
        }
        representatives.forEach((family, r) -> families.put(family, new Family(family, r.entry().eco(), r.entry().line(), r.fen())));
    }

    /**
     * The entry that stands for a family: one named exactly like the family if there is one
     * ("Sicilian Defense", not "Sicilian Defense: Najdorf Variation"), and among those the shortest line.
     */
    private record Representative(Entry entry, String fen, boolean ownName, int plies) {
        boolean betterThan(Representative other) {
            return ownName != other.ownName ? ownName : plies < other.plies;
        }
    }

    public int size() {
        return byPosition.size();
    }

    /** The deepest named position among the positions after each ply. */
    public Optional<Match> classify(List<String> fensAfterEachPly) {
        for (int i = fensAfterEachPly.size() - 1; i >= 0; i--) {
            Entry entry = byPosition.get(key(fensAfterEachPly.get(i)));
            if (entry != null) {
                return Optional.of(new Match(entry.eco(), entry.name(), i + 1));
            }
        }
        return Optional.empty();
    }

    public Optional<Family> family(String name) {
        return Optional.ofNullable(families.get(name));
    }

    /** "Sicilian Defense: Najdorf Variation, English Attack" belongs to "Sicilian Defense". */
    public static String familyOf(String name) {
        int colon = name.indexOf(':');
        return colon < 0 ? name : name.substring(0, colon);
    }

    private static String key(String fen) {
        String[] fields = fen.split(" ");
        return fields[0] + " " + fields[1] + " " + fields[2];
    }

    private static int plies(String line) {
        return (int) java.util.Arrays.stream(line.split(" ")).filter(token -> !token.endsWith(".")).count();
    }
}
