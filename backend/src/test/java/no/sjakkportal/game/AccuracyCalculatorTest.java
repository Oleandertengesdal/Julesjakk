package no.sjakkportal.game;

import static org.assertj.core.api.Assertions.assertThat;
import static org.assertj.core.api.Assertions.within;

import com.fasterxml.jackson.databind.JsonNode;
import com.fasterxml.jackson.databind.ObjectMapper;
import java.io.InputStream;
import java.util.Map;
import java.util.stream.StreamSupport;
import org.junit.jupiter.api.DynamicTest;
import org.junit.jupiter.api.Test;
import org.junit.jupiter.api.TestFactory;

/**
 * The vectors come from a line-by-line port of Lichess's code (docs/accuracy-reference.py) and are
 * shared with the browser's tests, so the two implementations cannot drift apart.
 */
class AccuracyCalculatorTest {

    @TestFactory
    Iterable<DynamicTest> matchesTheLichessReference() throws Exception {
        JsonNode vectors;
        try (InputStream in = getClass().getResourceAsStream("/accuracy-vectors.json")) {
            vectors = new ObjectMapper().readTree(in);
        }
        return () -> StreamSupport.stream(((Iterable<Map.Entry<String, JsonNode>>) vectors::fields).spliterator(), false)
                .map(entry -> DynamicTest.dynamicTest(entry.getKey(), () -> {
                    JsonNode v = entry.getValue();
                    int[] cps = StreamSupport.stream(v.get("cps").spliterator(), false).mapToInt(JsonNode::asInt).toArray();
                    AccuracyCalculator.Score score = AccuracyCalculator.score(cps, v.get("whiteFirst").asBoolean());
                    assertThat(score.white()).isCloseTo(v.get("white").asDouble(), within(1e-6));
                    assertThat(score.black()).isCloseTo(v.get("black").asDouble(), within(1e-6));
                    assertThat(score.whiteAcpl()).isEqualTo(v.get("acpl").get("w").asInt());
                    assertThat(score.blackAcpl()).isEqualTo(v.get("acpl").get("b").asInt());
                }))
                .iterator();
    }

    @Test
    void sideWithoutMovesHasNoAccuracy() {
        assertThat(AccuracyCalculator.score(new int[] {15, 40}, true).black()).isNull();
    }

    @Test
    void storedMatesBecomeTheTenPawnCeilingAndMateZeroCountsForTheSideThatMoved() {
        assertThat(AccuracyCalculator.plyCentipawns(null, 3, 5, true)).isEqualTo(1000);
        assertThat(AccuracyCalculator.plyCentipawns(null, -2, 6, true)).isEqualTo(-1000);
        assertThat(AccuracyCalculator.plyCentipawns(1500, null, 1, true)).isEqualTo(1000);
        assertThat(AccuracyCalculator.plyCentipawns(-42, null, 1, true)).isEqualTo(-42);
        assertThat(AccuracyCalculator.plyCentipawns(null, 0, 7, true)).isEqualTo(1000);
        assertThat(AccuracyCalculator.plyCentipawns(null, 0, 8, true)).isEqualTo(-1000);
        assertThat(AccuracyCalculator.plyCentipawns(null, 0, 1, false)).isEqualTo(-1000);
        assertThat(AccuracyCalculator.plyCentipawns(null, null, 1, true)).isZero();
    }

    @Test
    void gradesUseLichessThresholdsOnTheMoversWinningChance() {
        assertThat(AccuracyCalculator.grade(0, -10, true)).isEqualTo("EXCELLENT");
        assertThat(AccuracyCalculator.grade(0, -40, true)).isEqualTo("GOOD");
        assertThat(AccuracyCalculator.grade(0, -80, true)).isEqualTo("INACCURACY");
        assertThat(AccuracyCalculator.grade(0, -120, true)).isEqualTo("MISTAKE");
        assertThat(AccuracyCalculator.grade(0, -170, true)).isEqualTo("BLUNDER");
        // A White-POV rise after Black's move is Black's loss.
        assertThat(AccuracyCalculator.grade(0, 500, false)).isEqualTo("BLUNDER");
        // Lost either way: no blunder.
        assertThat(AccuracyCalculator.grade(-1000, -1000, true)).isEqualTo("EXCELLENT");
    }
}
