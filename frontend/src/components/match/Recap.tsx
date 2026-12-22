import { ChevronFirst, ChevronLast, ChevronLeft, ChevronRight, Pause, Play } from 'lucide-react';
import { useCallback, useEffect, useState } from 'react';
import { explainMove } from '../../analysis/explain';
import { useEngineLines } from '../../analysis/useEngineLines';
import { useGameAnalysis } from '../../analysis/useGameAnalysis';
import { START_FEN, uciLineToSan, uciToSan, type SanMove } from '../../lib/chess';
import { GRADES, isGrade, type Grade } from '../../lib/grades';
import { playSound, soundOf } from '../../lib/sound';
import type { Game } from '../../lib/types';
import { Board } from '../Board';
import { arrow, BETTER_ARROW_COLOUR, lineArrows } from '../EnginePanel';
import { EvalBar } from '../EvalBar';
import { GradeBadge } from '../GradeBadge';
import { Button, ErrorNotice } from '../ui';
import { BoardFrame, EngineBox, MoveList, PlayerStrip, Progress, SoundToggle } from './parts';
import { Report, toScore } from './Report';

interface Variation {
  /** The main-line ply the variation branches from. */
  base: number;
  moves: SanMove[];
}

const COULD_BE_BETTER: readonly Grade[] = ['GOOD', 'INACCURACY', 'MISTAKE', 'BLUNDER'];
const PLAY_EVERY_MS = 1100;

/**
 * Going through a finished game. The board, the bar and the buttons under it keep their size and place
 * whatever is switched on: everything that comes and goes has its own room beside or below.
 */
export function Recap({ game, canSave }: { game: Game; canSave: boolean }) {
  const { analysis, progress, error, run } = useGameAnalysis(game, canSave && game.status === 'FINISHED');
  const [ply, setPly] = useState(game.plyCount);
  const [variation, setVariation] = useState<Variation | null>(null);
  const [step, setStep] = useState(0);
  const [engine, setEngine] = useState(false);
  const [playing, setPlaying] = useState(false);
  const mainFen = (p: number) => (p === 0 ? game.initialFen ?? START_FEN : game.moves[p - 1].fen);
  const fen = variation ? (step > 0 ? variation.moves[step - 1].fen : mainFen(variation.base)) : mainFen(ply);
  // In a line of your own there is no saved analysis to show, so the engine is on.
  const engineOn = engine || variation !== null;
  const lines = useEngineLines(fen, engineOn);

  useEffect(() => { setPly(game.plyCount); setVariation(null); }, [game.plyCount]);

  const goTo = useCallback((p: number) => {
    const to = Math.max(0, Math.min(game.plyCount, p));
    setVariation(null);
    setPly(to);
    if (to > 0) playSound(soundOf(game.moves[to - 1].san));
  }, [game]);
  const back = useCallback(() => {
    setPlaying(false);
    if (variation) setStep((s) => Math.max(0, s - 1));
    else goTo(ply - 1);
  }, [variation, goTo, ply]);
  const forward = useCallback(() => {
    if (variation) setStep((s) => Math.min(variation.moves.length, s + 1));
    else if (ply < game.plyCount) goTo(ply + 1);
  }, [variation, game.plyCount, goTo, ply]);
  const jump = useCallback((p: number) => { setPlaying(false); goTo(p); }, [goTo]);

  useEffect(() => {
    if (!playing) return;
    if (variation || ply >= game.plyCount) {
      setPlaying(false);
      return;
    }
    const timer = setTimeout(forward, PLAY_EVERY_MS);
    return () => clearTimeout(timer);
  }, [playing, ply, variation, forward, game.plyCount]);

  useEffect(() => {
    function onKey(event: KeyboardEvent) {
      const tag = (event.target as HTMLElement)?.tagName;
      if (tag === 'INPUT' || tag === 'TEXTAREA' || tag === 'SELECT') return;
      if (event.key === 'ArrowLeft') back();
      if (event.key === 'ArrowRight') { setPlaying(false); forward(); }
      if (event.key === 'Home') jump(0);
      if (event.key === 'End') jump(game.plyCount);
      if (event.key === 'Escape') setVariation(null);
      if (event.key === 'Home' || event.key === 'End') event.preventDefault(); // the page stays where it is
    }
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [back, forward, jump, game.plyCount]);

  /** Plays a move on the review board: the game's own next move follows the game, anything else starts or extends a line of your own. */
  function play(uci: string): boolean {
    const [move] = uciLineToSan(fen, [uci], 1);
    if (!move) return false;
    setPlaying(false);
    if (!variation && game.moves[ply]?.uci === move.uci) {
      goTo(ply + 1);
      return true;
    }
    playSound(soundOf(move.san));
    if (variation) {
      setVariation({ base: variation.base, moves: [...variation.moves.slice(0, step), move] });
      setStep(step + 1);
    } else {
      setVariation({ base: ply, moves: [move] });
      setStep(1);
    }
    return true;
  }

  /** Steps back to where the better move could have been played, and plays it. */
  function tryInstead(uci: string) {
    const [move] = uciLineToSan(mainFen(ply - 1), [uci], 1);
    if (!move) return;
    setPlaying(false);
    playSound(soundOf(move.san));
    setVariation({ base: ply - 1, moves: [move] });
    setStep(1);
  }

  function onDrop(from: string, to: string, piece: string): boolean {
    const promotes = piece.toLowerCase().endsWith('p') && (to[1] === '8' || to[1] === '1');
    return play(from + to + (promotes ? 'q' : ''));
  }

  const graded = !variation && analysis && ply > 0 ? analysis.moves[ply - 1] : null;
  const grade = graded && isGrade(graded.classification) ? graded.classification : null;
  const saved = analysis && !variation ? (ply === 0 ? (game.initialFen ? null : { cp: 15 }) : graded ? toScore(graded) : null) : null;
  const better = graded?.best && grade && COULD_BE_BETTER.includes(grade) && graded.best !== game.moves[ply - 1].uci ? graded.best : null;
  const arrows = [
    ...(better ? [arrow(better, BETTER_ARROW_COLOUR)] : []),
    ...(engineOn ? lineArrows(lines) : []),
  ];
  const lastMove = variation ? (step > 0 ? variation.moves[step - 1].uci : variation.base > 0 ? game.moves[variation.base - 1].uci : undefined)
    : ply > 0 ? game.moves[ply - 1].uci : undefined;
  const explanation = graded && analysis ? explainMove({
    fenBefore: mainFen(ply - 1), san: game.moves[ply - 1].san, classification: graded.classification,
    best: graded.best, reply: analysis.moves[ply]?.best ?? null,
    before: ply === 1 ? { cp: 15 } : toScore(analysis.moves[ply - 2]), after: toScore(graded),
  }) : null;

  const where = ply === 0 ? 'Startstillingen' : `Trekk ${Math.ceil(ply / 2)} av ${Math.ceil(game.plyCount / 2)}`;

  return (
    <section aria-labelledby="gjennomgang" className="flex flex-col gap-10">
      <h2 id="gjennomgang" className="sr-only">Gjennomgang</h2>
      <div className="grid grid-cols-[minmax(0,1fr)] gap-6 lg:grid-cols-[minmax(0,1fr)_25rem] lg:gap-8">
        <div className="mx-auto w-full lg:max-w-[calc(100dvh-9rem)]">
          <PlayerStrip player={game.black} side="BLACK" fen={fen} rating={game.blackRatingBefore}
            aside={analysis && <Accuracy value={analysis.blackAccuracy} />} />
          <BoardFrame bar={<EvalBar score={engineOn ? lines?.lines[0]?.score ?? saved : saved} />}>
            <Board fen={fen} lastMoveUci={lastMove} grade={grade} arrows={arrows} onMove={onDrop} id={`recap-${game.id}`} />
          </BoardFrame>
          <PlayerStrip player={game.white} side="WHITE" fen={fen} rating={game.whiteRatingBefore}
            aside={analysis && <Accuracy value={analysis.whiteAccuracy} />} />
          <p className="sr-only" aria-live="polite">{variation ? 'Egen variant' : where}</p>
          <div className="mt-1 flex items-center gap-1.5">
            <div className="grid flex-1 grid-cols-5 gap-1.5">
              <Step label="Til start" onClick={() => jump(0)} disabled={!variation && ply === 0}><ChevronFirst aria-hidden="true" /></Step>
              <Step label="Forrige trekk" onClick={back} disabled={variation ? step === 0 : ply === 0}><ChevronLeft aria-hidden="true" /></Step>
              <Step label={playing ? 'Stopp' : 'Spill av'} onClick={() => { if (!playing && ply >= game.plyCount) goTo(0); setPlaying(!playing); }} disabled={variation !== null}>
                {playing ? <Pause aria-hidden="true" /> : <Play aria-hidden="true" />}
              </Step>
              <Step label="Neste trekk" onClick={() => { setPlaying(false); forward(); }} disabled={variation ? step === variation.moves.length : ply === game.plyCount}><ChevronRight aria-hidden="true" /></Step>
              <Step label="Til slutt" onClick={() => jump(game.plyCount)} disabled={!variation && ply === game.plyCount}><ChevronLast aria-hidden="true" /></Step>
            </div>
            <SoundToggle />
          </div>
        </div>

        {/* On a wide screen this column is exactly as tall as the board's, and the move list takes what is left. */}
        <div className="relative">
          <div className="panel flex flex-col gap-3 p-4 lg:absolute lg:inset-0">
            <div className="h-38 shrink-0 overflow-y-auto" aria-live="polite">
              {variation ? (
                <OwnLine variation={variation} step={step} onStep={setStep} onLeave={() => goTo(variation.base)} />
              ) : explanation && grade ? (
                <div className="flex gap-3">
                  <GradeBadge key={ply} grade={grade} className="mt-0.5 h-9 w-9" />
                  <div className="min-w-0">
                    <p className="text-lg font-bold leading-snug" style={{ color: GRADES[grade].text }}>{explanation.headline}</p>
                    {explanation.detail.length > 0 && <p className="mt-0.5 leading-snug">{explanation.detail.join(' ')}</p>}
                    {better && (
                      <button type="button" onClick={() => tryInstead(better)} className="press mt-2 inline-flex min-h-9 items-center gap-2 rounded-lg bg-raise px-3 font-bold hover:bg-raise-2">
                        <GradeBadge grade="BEST" className="h-5 w-5" />Prøv {uciToSan(mainFen(ply - 1), better)}
                      </button>
                    )}
                  </div>
                </div>
              ) : analysis || game.status !== 'FINISHED' ? (
                <div className="text-sage">
                  <p className="font-bold text-ivory tabular">{where}</p>
                  <p className="mt-1">Flytt brikkene på brettet for å prøve egne trekk. Stockfish vurderer dem med en gang.</p>
                </div>
              ) : (
                <div className="flex h-full flex-col gap-1.5">
                  <h3 className="text-xl">Hvor godt spilte dere?</h3>
                  <p className="text-sm leading-snug text-sage">Se de briljante trekkene, bukkene og hva du burde ha spilt. Stockfish regner på denne enheten.</p>
                  <div className="mt-auto pb-1.5">{progress === null ? <Button variant="primary" className="w-full" onClick={run}>Analyser partiet</Button> : <Progress value={progress} />}</div>
                </div>
              )}
            </div>
            <EngineBox fen={fen} on={engineOn} locked={variation !== null} onToggle={setEngine} update={lines} onPlay={(uci) => { play(uci); }} />
            <MoveList game={game} moves={analysis?.moves} current={variation ? variation.base : ply} onSelect={jump} className="h-64 lg:h-auto lg:min-h-0 lg:flex-1" />
          </div>
        </div>
      </div>

      {error && <ErrorNotice error={error} />}
      {analysis && <Report game={game} analysis={analysis} ply={variation ? null : ply} onSelect={jump} onAgain={canSave && progress === null ? run : undefined} progress={progress} />}
    </section>
  );
}

function Accuracy({ value }: { value: number }) {
  return <span className="shrink-0 rounded-md bg-table-deep px-2 py-0.5 font-bold tabular" title="Nøyaktighet">{value.toFixed(1)}</span>;
}

function Step({ label, ...props }: { label: string; onClick: () => void; disabled: boolean; children: React.ReactNode }) {
  return <button type="button" aria-label={label} title={label} {...props} className="press grid min-h-12 place-items-center rounded-xl bg-raise hover:bg-raise-2 disabled:opacity-35 disabled:hover:bg-raise" />;
}

/** The moves of a line you are trying out, with a way back to the game. */
function OwnLine({ variation, step, onStep, onLeave }: { variation: Variation; step: number; onStep: (s: number) => void; onLeave: () => void }) {
  return (
    <div aria-label="Egen variant" role="group" className="flex h-full flex-col gap-2">
      <p className="text-sage">Din egen variant fra {variation.base === 0 ? 'startstillingen' : `trekk ${Math.ceil(variation.base / 2)}`}. Partiet er ikke endret.</p>
      <p className="flex flex-1 flex-wrap content-start gap-1 overflow-y-auto">
        {variation.moves.map((m, i) => (
          <button key={i} type="button" onClick={() => onStep(i + 1)}
            className={`min-h-8 rounded-md px-2 font-bold ${step === i + 1 ? 'bg-ice-deep text-white' : 'hover:bg-raise'}`}>
            {m.number && <span className="font-normal opacity-75">{m.number} </span>}{m.san}
          </button>
        ))}
      </p>
      <button type="button" onClick={onLeave} className="press min-h-10 self-start rounded-lg bg-raise px-4 font-bold hover:bg-raise-2">Tilbake til partiet</button>
    </div>
  );
}
