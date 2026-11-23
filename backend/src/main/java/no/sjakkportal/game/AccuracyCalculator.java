package no.sjakkportal.game;

import java.util.ArrayList;
import java.util.List;
import java.util.Set;

/**
 * Accuracy and average centipawn loss, exactly as Lichess computes them (lila AccuracyPercent.gameAccuracy,
 * scalachess WinPercent). The browser has the same code (frontend/src/analysis/accuracy.ts); both are checked
 * against shared vectors produced from a port of Lichess's source (docs/accuracy-reference.py).
 *
 * <ul>
 *   <li>Evaluations are capped at ±10 pawns; a mate counts as the cap.</li>
 *   <li>A move's accuracy follows from the winning chance it gave away, plus a one-point uncertainty bonus.</li>
 *   <li>A side's game accuracy is the mean of the volatility-weighted mean and the harmonic mean of its move
 *       accuracies. The harmonic mean is what makes one blunder count.</li>
 * </ul>
 */
public final class AccuracyCalculator {

    /** Lichess's evaluation of the usual starting position. */
    public static final int INITIAL_CP = 15;
    private static final int CEILING = 1000;
    /** Grades given only by the browser, because they need the move itself and the engine's choice. */
    static final Set<String> ENGINE_CHOICE_GRADES = Set.of("BEST", "BRILLIANT", "GREAT", "BOOK");

    public record Score(Double white, Double black, int whiteAcpl, int blackAcpl) {
    }

    private AccuracyCalculator() {
    }

    static double winChance(int cp) {
        int capped = Math.max(-CEILING, Math.min(CEILING, cp));
        double chances = 2 / (1 + Math.exp(-0.00368208 * capped)) - 1;
        return 50 + 50 * Math.max(-1, Math.min(1, chances));
    }

    static double moveAccuracy(double before, double after) {
        if (after >= before) {
            return 100;
        }
        double raw = 103.1668100711649 * Math.exp(-0.04354415386753951 * (before - after)) - 3.166924740191411;
        return Math.max(0, Math.min(100, raw + 1));
    }

    /**
     * White-POV centipawns after a ply, from the stored {cp, mate}. "Mate 0" means the side to move is
     * checkmated; JSON loses the sign of zero, so the winner is read from who made the ply.
     */
    public static int plyCentipawns(Integer cp, Integer mate, int ply, boolean whiteFirst) {
        if (mate != null) {
            if (mate == 0) {
                return ((ply % 2 == 1) == whiteFirst) ? CEILING : -CEILING;
            }
            return mate > 0 ? CEILING : -CEILING;
        }
        return cp == null ? 0 : Math.max(-CEILING, Math.min(CEILING, cp));
    }

    /**
     * @param cps White-POV centipawns of every position: the start, then after each move
     */
    public static Score score(int[] cps, boolean whiteFirst) {
        double[] wins = new double[cps.length];
        for (int i = 0; i < cps.length; i++) {
            wins[i] = winChance(cps[i]);
        }
        int size = Math.max(2, Math.min(8, (cps.length - 1) / 10));
        List<double[]> windows = new ArrayList<>();
        double[] first = java.util.Arrays.copyOf(wins, Math.min(size, wins.length));
        for (int i = 0; i < Math.min(size, wins.length) - 2; i++) {
            windows.add(first);
        }
        for (int i = 0; i <= Math.max(0, wins.length - size); i++) {
            windows.add(java.util.Arrays.copyOfRange(wins, i, Math.min(wins.length, i + size)));
        }
        List<double[]> white = new ArrayList<>();
        List<double[]> black = new ArrayList<>();
        long[] loss = new long[2];
        int[] lossCount = new int[2];
        for (int i = 0; i < wins.length - 1; i++) {
            boolean whiteMoved = (i % 2 == 0) == whiteFirst;
            double weight = Math.max(0.5, Math.min(12, standardDeviation(windows.get(i))));
            double accuracy = whiteMoved ? moveAccuracy(wins[i], wins[i + 1]) : moveAccuracy(wins[i + 1], wins[i]);
            (whiteMoved ? white : black).add(new double[] {accuracy, weight});
            int before = Math.max(-CEILING, Math.min(CEILING, cps[i]));
            int after = Math.max(-CEILING, Math.min(CEILING, cps[i + 1]));
            int side = whiteMoved ? 0 : 1;
            loss[side] += Math.min(CEILING, Math.max(0, (whiteMoved ? 1 : -1) * (before - after)));
            lossCount[side]++;
        }
        return new Score(side(white), side(black), average(loss[0], lossCount[0]), average(loss[1], lossCount[1]));
    }

    /** The grade of a move that was not the engine's choice, by the winning chance the mover gave away. */
    static String grade(int cpBefore, int cpAfter, boolean whiteMoved) {
        double before = winChance(cpBefore);
        double after = winChance(cpAfter);
        double drop = whiteMoved ? before - after : after - before;
        if (drop >= 15) {
            return "BLUNDER";
        }
        if (drop >= 10) {
            return "MISTAKE";
        }
        if (drop >= 5) {
            return "INACCURACY";
        }
        return drop >= 2 ? "GOOD" : "EXCELLENT";
    }

    private static Double side(List<double[]> moves) {
        if (moves.isEmpty()) {
            return null;
        }
        double weighted = 0;
        double weights = 0;
        double reciprocals = 0;
        for (double[] move : moves) {
            weighted += move[0] * move[1];
            weights += move[1];
            // A 0 % move would make the harmonic mean 0 outright; one point keeps it a heavy penalty instead.
            reciprocals += 1 / Math.max(1, move[0]);
        }
        return (weighted / weights + moves.size() / reciprocals) / 2;
    }

    private static double standardDeviation(double[] values) {
        double mean = 0;
        for (double v : values) {
            mean += v;
        }
        mean /= values.length;
        double sum = 0;
        for (double v : values) {
            sum += (v - mean) * (v - mean);
        }
        return Math.sqrt(sum / values.length);
    }

    private static int average(long total, int count) {
        return count == 0 ? 0 : (int) Math.round((double) total / count);
    }
}
