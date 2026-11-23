"""Line-by-line port of lila AccuracyPercent.gameAccuracy + scalachess WinPercent (for test vectors only)."""
import math, json, statistics

CEIL = 1000
def win_pct(cp):
    cp = max(-CEIL, min(CEIL, cp))
    wc = 2 / (1 + math.exp(-0.00368208 * cp)) - 1
    return 50 + 50 * max(-1, min(1, wc))

def move_acc(before, after):
    if after >= before: return 100.0
    raw = 103.1668100711649 * math.exp(-0.04354415386753951 * (before - after)) - 3.166924740191411
    return max(0.0, min(100.0, raw + 1))

def pstdev(xs):
    m = sum(xs) / len(xs)
    return math.sqrt(sum((x - m) ** 2 for x in xs) / len(xs))

def game_accuracy(cps, white_first=True):
    """cps: White-POV centipawns of every position, start included (mates already as +-1000)."""
    wps = [win_pct(c) for c in cps]
    ws = max(2, min(8, (len(cps) - 1) // 10))
    first = wps[:ws]
    windows = [first] * (min(ws, len(wps)) - 2) + [wps[i:i + ws] for i in range(0, max(1, len(wps) - ws + 1))]
    weights = [max(0.5, min(12, pstdev(w))) for w in windows]
    per = {'w': [], 'b': []}
    for i in range(len(wps) - 1):
        color = 'w' if (i % 2 == 0) == white_first else 'b'
        p, n = wps[i], wps[i + 1]
        a = move_acc(p, n) if color == 'w' else move_acc(n, p)
        per[color].append((a, weights[i]))
    out = {}
    for c in 'wb':
        xs = per[c]
        if not xs: out[c] = None; continue
        weighted = sum(a * w for a, w in xs) / sum(w for _, w in xs)
        harmonic = len(xs) / sum(1 / max(a, 1) for a, _ in xs)
        out[c] = (weighted + harmonic) / 2
    return out

def acpl(cps, white_first=True):
    loss = {'w': [], 'b': []}
    for i in range(len(cps) - 1):
        color = 'w' if (i % 2 == 0) == white_first else 'b'
        s = 1 if color == 'w' else -1
        b, a = max(-CEIL, min(CEIL, cps[i])), max(-CEIL, min(CEIL, cps[i + 1]))
        loss[color].append(min(CEIL, max(0, s * (b - a))))
    return {c: round(sum(v) / len(v)) if v else 0 for c, v in loss.items()}

vectors = {
  'steady': [15, 20, 25, 18, 22, 30, 25, 20, 28, 24, 26],
  'one_blunder_by_black': [15, 30, 20, 35, 25, 40, 30, 35, 480, 470, 475, 465, 470],
  'seesaw': [15, -100, 150, -200, 300, -400, 500, -600, 700, -1000, 1000],
  'quiet_then_mate': [15, 20, 10, 25, 15, 30, 20, 35, 300, 600, 1000, 1000, 1000],
  'long_balanced': [15 + ((i * 37) % 60) - 30 for i in range(61)],
  'black_starts': [-20, -10, -40, 150, 120, 130, 90],
}
out = {}
for name, cps in vectors.items():
    wf = name != 'black_starts'
    acc = game_accuracy(cps, wf)
    out[name] = {'cps': cps, 'whiteFirst': wf, 'white': acc['w'], 'black': acc['b'], 'acpl': acpl(cps, wf)}
    print(name, {k: (round(v, 4) if isinstance(v, float) else v) for k, v in out[name].items() if k != 'cps'})
json.dump(out, open('accuracy-vectors.json', 'w'), indent=1)
# Old method (plain mean, mate=100) for comparison on the blunder vector:
