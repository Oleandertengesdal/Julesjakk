package no.sjakkportal.opening;

import static org.assertj.core.api.Assertions.assertThat;

import java.util.List;
import java.util.Optional;
import no.sjakkportal.chess.ChessRules;
import org.junit.jupiter.api.Test;

/** The book is Lichess's public-domain list of named openings (src/main/resources/openings). */
class OpeningBookTest {

    private static final OpeningBook BOOK = new OpeningBook();

    private static Optional<OpeningBook.Match> classify(String pgn) {
        return BOOK.classify(ChessRules.parsePgn(pgn + " *").fens());
    }

    @Test
    void loadsTheWholeListOnce() {
        assertThat(BOOK.size()).isGreaterThan(3000);
    }

    @Test
    void namesTheDeepestKnownPosition() {
        assertThat(classify("1. e4 c5 2. Nf3 d6 3. d4 cxd4 4. Nxd4 Nf6 5. Nc3 a6"))
                .hasValueSatisfying(m -> {
                    assertThat(m.eco()).isEqualTo("B90");
                    assertThat(m.name()).isEqualTo("Sicilian Defense: Najdorf Variation");
                    assertThat(m.ply()).isEqualTo(10);
                });
        // A known continuation gives the deeper name; moves after the book don't matter.
        assertThat(classify("1. e4 c5 2. Nf3 d6 3. d4 cxd4 4. Nxd4 Nf6 5. Nc3 a6 6. Be3 e5 7. Nb3 Be6 8. f3 Be7 9. Qd2 O-O 10. O-O-O Nbd7 11. g4"))
                .hasValueSatisfying(m -> assertThat(m.name()).startsWith("Sicilian Defense: Najdorf Variation, English Attack"));
    }

    @Test
    void recognisesTranspositions() {
        Optional<OpeningBook.Match> viaQueen = classify("1. d4 Nf6 2. c4 e6 3. Nc3 Bb4");
        Optional<OpeningBook.Match> viaEnglish = classify("1. c4 Nf6 2. Nc3 e6 3. d4 Bb4");
        assertThat(viaQueen).isPresent();
        assertThat(viaEnglish).map(OpeningBook.Match::name).isEqualTo(viaQueen.map(OpeningBook.Match::name));
        assertThat(viaQueen.get().name()).startsWith("Nimzo-Indian Defense");
    }

    @Test
    void nothingForAGameWithoutMoves() {
        assertThat(BOOK.classify(List.of())).isEmpty();
    }

    @Test
    void groupsVariationsIntoFamiliesWithTheirMainLineAndPosition() {
        assertThat(OpeningBook.familyOf("Sicilian Defense: Najdorf Variation, English Attack")).isEqualTo("Sicilian Defense");
        assertThat(OpeningBook.familyOf("Italian Game")).isEqualTo("Italian Game");
        OpeningBook.Family sicilian = BOOK.family("Sicilian Defense").orElseThrow();
        assertThat(sicilian.eco()).isEqualTo("B20");
        assertThat(sicilian.line()).isEqualTo("1. e4 c5");
        assertThat(sicilian.fen()).startsWith("rnbqkbnr/pp1ppppp/8/2p5/4P3/8/PPPP1PPP/RNBQKBNR w");
        assertThat(BOOK.family("Nonsense Defense")).isEmpty();
    }
}
