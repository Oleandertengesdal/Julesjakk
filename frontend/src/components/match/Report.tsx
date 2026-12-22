import { useMemo } from 'react';
import { estimateRating } from '../../analysis/accuracy';
import { winPercent } from '../../analysis/evaluation';
import type { GameAnalysis } from '../../analysis/useGameAnalysis';
import { CLASSIFICATION_LABEL } from '../../lib/format';
import { GRADE_ORDER, GRADES, isGrade, NOTABLE, type Grade } from '../../lib/grades';
import type { Game, PlayerRef } from '../../lib/types';
import { GradeBadge } from '../GradeBadge';
import { PlayerBadge } from '../ui';
import { Progress } from './parts';

export function toScore(move: { cp: number | null; mate: number | null }) {
  return move.mate !== null ? { mate: move.mate } : { cp: move.cp ?? 0 };
}

const estimateLabel = (value: number | null) => (value === null ? 'for kort' : `ca. ${value}`);

/** How the game went: the graph, how well each side played, and every kind of move with the way to it. */
export function Report({ game, analysis, ply, onSelect, onAgain, progress }: {
  game: Game; analysis: GameAnalysis; ply: number | null; onSelect: (ply: number) => void; onAgain?: () => void; progress: number | null;
}) {
  const whiteFirst = !game.initialFen || game.initialFen.includes(' w ');
  const whiteAt = (index: number) => (index % 2 === 0) === whiteFirst;
  const whiteMoves = analysis.moves.filter((_, i) => whiteAt(i)).length;
  const estimates = {
    white: estimateRating({ accuracy: analysis.whiteAccuracy, moves: whiteMoves, ratingBefore: game.whiteRatingBefore }),
    black: estimateRating({ accuracy: analysis.blackAccuracy, moves: game.plyCount - whiteMoves, ratingBefore: game.blackRatingBefore }),
  };
  const plies = (white: boolean, grade: Grade) => analysis.moves.filter((m, i) => whiteAt(i) === white && m.classification === grade).map((m) => m.ply);
  /** The next move of this kind after the one on the board, and round to the first again. */
  const next = (list: number[]) => list.find((p) => p > (ply ?? 0)) ?? list[0];

  const count = (list: number[], grade: Grade, player: PlayerRef) => (list.length === 0
    ? <span className="text-sage/60">0</span>
    : (
      <button type="button" onClick={() => onSelect(next(list))} aria-label={`${player.displayName}, ${CLASSIFICATION_LABEL[grade]}: ${list.length}. Vis på brettet`}
        className="press min-h-9 min-w-12 rounded-lg px-3 font-display text-xl font-extrabold hover:bg-raise" style={{ color: GRADES[grade].text }}>{list.length}</button>
    ));

  return (
    <section aria-labelledby="rapport" className="flex flex-col gap-6">
      <h3 id="rapport" className="text-3xl">Slik gikk partiet</h3>
      <EvalGraph game={game} analysis={analysis} ply={ply} onSelect={onSelect} />
      <div className="grid gap-6 lg:grid-cols-[minmax(0,1fr)_minmax(0,1.15fr)]">
        <div className="grid content-start gap-4">
          {([[game.white, analysis.whiteAccuracy, estimates.white, analysis.whiteAcpl, 'Hvit'], [game.black, analysis.blackAccuracy, estimates.black, analysis.blackAcpl, 'Svart']] as const)
            .map(([player, accuracy, estimate, acpl, side]) => (
              <div key={side} className="panel flex items-center gap-5 p-5" role="group" aria-label={`${player.displayName}, ${side.toLowerCase()}`}>
                <Dial value={accuracy} />
                <div className="min-w-0">
                  <p className="flex items-center gap-2 text-xl font-bold"><PlayerBadge player={player} size="xs" /><span className="truncate">{player.displayName}</span></p>
                  <dl className="mt-1.5 grid grid-cols-[auto_auto] justify-start gap-x-3 text-sage">
                    <dt>Spilte som</dt><dd className="font-bold text-ivory">{estimateLabel(estimate)}</dd>
                    <dt>Tapt per trekk</dt><dd className="font-bold text-ivory tabular">{(acpl / 100).toFixed(2).replace('.', ',')} bonde</dd>
                  </dl>
                </div>
              </div>
            ))}
          <p className="text-sm text-sage">
            Nøyaktigheten regnes ut som på Lichess: én bukk trekker mye ned. «Spilte som» er et grovt anslag fra dette ene partiet,
            veid mot ratingen før partiet. Det krever minst ti trekk.
          </p>
          {progress !== null ? <Progress value={progress} /> : (
            <p className="text-sm text-sage">
              Stockfish, dybde {analysis.depth}.{' '}
              {onAgain && <button type="button" onClick={onAgain} className="font-bold text-brass underline underline-offset-4">Analyser på nytt</button>}
            </p>
          )}
        </div>
        <table className="panel h-fit w-full overflow-hidden tabular" aria-label="Trekkene etter kvalitet">
          <thead>
            <tr className="border-b-2 border-line">
              <th scope="col" className="w-1/4 py-3 font-bold"><span className="inline-flex items-center gap-2"><PlayerBadge player={game.white} size="xs" /><span className="sr-only sm:not-sr-only">Hvit</span></span></th>
              <th scope="col" className="py-3 font-bold"><span className="sr-only">Kvalitet</span></th>
              <th scope="col" className="w-1/4 py-3 font-bold"><span className="inline-flex items-center gap-2"><PlayerBadge player={game.black} size="xs" /><span className="sr-only sm:not-sr-only">Svart</span></span></th>
            </tr>
          </thead>
          <tbody>
            {GRADE_ORDER.map((grade) => (
              <tr key={grade} className="border-b border-line/60 last:border-0">
                <td className="h-12 text-center">{count(plies(true, grade), grade, game.white)}</td>
                <th scope="row" className="py-1 text-left font-bold">
                  <span className="mx-auto flex w-42 items-center gap-2.5"><GradeBadge grade={grade} />{CLASSIFICATION_LABEL[grade]}</span>
                </th>
                <td className="py-1 text-center">{count(plies(false, grade), grade, game.black)}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </section>
  );
}

/** Accuracy as a ring that fills once. */
function Dial({ value }: { value: number }) {
  const round = 2 * Math.PI * 42;
  const colour = value >= 85 ? 'var(--color-mint)' : value >= 65 ? 'var(--color-brass)' : 'var(--color-coral)';
  return (
    <span className="relative grid h-26 w-26 shrink-0 place-items-center">
      <svg viewBox="0 0 100 100" className="absolute inset-0 -rotate-90" aria-hidden="true">
        <circle cx="50" cy="50" r="42" fill="none" stroke="var(--color-table-deep)" strokeWidth="9" />
        <circle cx="50" cy="50" r="42" fill="none" stroke={colour} strokeWidth="9" strokeLinecap="round" strokeDasharray={`${(value / 100) * round} ${round}`} />
      </svg>
      <span className="font-display text-2xl font-extrabold leading-none [font-variant-numeric:normal]">{value.toFixed(1)}<span className="text-sm"> %</span><span className="sr-only"> nøyaktighet</span></span>
    </span>
  );
}

const WIDTH = 1000;
const HEIGHT = 200;

/** White's winning chances move by move, light from below and dark from above, as on the board's bar. Tap to go there. */
function EvalGraph({ game, analysis, ply, onSelect }: { game: Game; analysis: GameAnalysis; ply: number | null; onSelect: (ply: number) => void }) {
  const chances = useMemo(() => [50, ...analysis.moves.map((m) => winPercent(toScore(m)))], [analysis]);
  const last = Math.max(1, chances.length - 1);
  const x = (p: number) => (p / last) * WIDTH;
  const y = (chance: number) => HEIGHT - (chance / 100) * HEIGHT;
  const line = chances.map((c, p) => `${p === 0 ? 'M' : 'L'}${x(p).toFixed(1)} ${y(c).toFixed(1)}`).join('');
  const marks = analysis.moves.filter((m) => isGrade(m.classification) && NOTABLE.includes(m.classification) && m.classification !== 'INACCURACY');

  function pick(event: React.MouseEvent<HTMLDivElement>) {
    const box = event.currentTarget.getBoundingClientRect();
    if (box.width > 0) onSelect(Math.round(((event.clientX - box.left) / box.width) * last));
  }

  return (
    <div className="panel relative overflow-hidden p-3">
      {/* The keyboard has the arrow keys and the move list; the graph is a shortcut for the pointer. */}
      <div className="relative h-40 cursor-pointer overflow-hidden rounded-lg bg-[#22170e] sm:h-48" role="img" aria-label="Graf over vinnersjansene til hvit gjennom partiet" onClick={pick}>
        <svg viewBox={`0 0 ${WIDTH} ${HEIGHT}`} preserveAspectRatio="none" className="absolute inset-0 h-full w-full" aria-hidden="true">
          <path d={`${line}L${WIDTH} ${HEIGHT}L0 ${HEIGHT}Z`} fill="var(--color-birch)" />
          <line x1="0" x2={WIDTH} y1={HEIGHT / 2} y2={HEIGHT / 2} stroke="var(--color-berry)" strokeOpacity="0.65" strokeDasharray="6 6" vectorEffect="non-scaling-stroke" />
          {ply !== null && <line x1={x(ply)} x2={x(ply)} y1="0" y2={HEIGHT} stroke="var(--color-brass)" strokeWidth="3" vectorEffect="non-scaling-stroke" />}
        </svg>
        {marks.map((m) => (
          <button key={m.ply} type="button" onClick={(e) => { e.stopPropagation(); onSelect(m.ply); }}
            aria-label={`${Math.ceil(m.ply / 2)}${m.ply % 2 === 0 ? '…' : '.'} ${game.moves[m.ply - 1]?.san}, ${CLASSIFICATION_LABEL[m.classification]}`}
            className={`absolute grid h-7 w-7 -translate-x-1/2 -translate-y-1/2 place-items-center rounded-full transition-transform hover:z-10 hover:scale-150 ${ply === m.ply ? 'z-10 scale-150' : ''}`}
            style={{ left: `clamp(0.7rem, ${(m.ply / last) * 100}%, calc(100% - 0.7rem))`, top: `clamp(0.7rem, ${100 - chances[m.ply]}%, calc(100% - 0.7rem))` }}>
            <GradeBadge grade={m.classification as Grade} className="h-4.5 w-4.5" />
          </button>
        ))}
      </div>
      <p className="mt-2 flex justify-between text-sm text-sage" aria-hidden="true"><span>Lyst nederst: hvit står best</span><span>Trykk for å gå dit</span></p>
    </div>
  );
}
