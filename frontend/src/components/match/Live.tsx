import { FlipVertical2, Timer, Undo2 } from 'lucide-react';
import { useState } from 'react';
import { Chess, type Square } from 'chess.js';
import { useEngineLines } from '../../analysis/useEngineLines';
import { api, ApiError } from '../../lib/api';
import { confirmDialog } from '../../lib/dialogs';
import { START_FEN } from '../../lib/chess';
import { TERMINATION_LABEL } from '../../lib/format';
import type { Game, GameResult, Termination } from '../../lib/types';
import { useMoveEntry } from '../../lib/useMoveEntry';
import { Board } from '../Board';
import { lineArrows } from '../EnginePanel';
import { EvalBar } from '../EvalBar';
import { Piece, type PieceCode } from '../Pieces';
import { ResultPicker } from '../ResultPicker';
import { Button, ErrorNotice, LinkButton, SelectField } from '../ui';
import { BoardFrame, EngineBox, MoveList, PlayerStrip, SoundToggle } from './parts';

const WIN_ENDINGS: Termination[] = ['RESIGNATION', 'TIMEOUT'];
// A flag against a lone king (or similar) is a draw, hence TIMEOUT among the draws.
const DRAW_ENDINGS: Termination[] = ['AGREEMENT', 'THREEFOLD_REPETITION', 'FIFTY_MOVE_RULE', 'TIMEOUT'];
const PROMOTIONS = [['q', 'Q', 'Dronning'], ['r', 'R', 'Tårn'], ['b', 'B', 'Løper'], ['n', 'N', 'Springer']] as const;

/**
 * A game being played. Moves are on the board the moment they are made; see useMoveEntry. Stockfish is for
 * the people watching: the two players never see it while the game is on, not even an admin who is playing,
 * so nobody can get help mid-game.
 */
export function Live({ game: server, canAct, engineAllowed, viewerIsBlack, onChange, onConflict }: {
  game: Game; canAct: boolean; engineAllowed: boolean; viewerIsBlack: boolean; onChange: (g: Game) => void; onConflict: () => void;
}) {
  const { game, play, undo, error: moveError, saving } = useMoveEntry(server, onChange, onConflict);
  const fen = game.currentFen ?? START_FEN;
  const [orientation, setOrientation] = useState<'white' | 'black'>(viewerIsBlack ? 'black' : 'white');
  const [engine, setEngine] = useState(false);
  const engineOn = engineAllowed && engine;
  const [promotion, setPromotion] = useState<{ from: string; to: string; colour: 'w' | 'b' } | null>(null);
  const [error, setError] = useState<ApiError | null>(null);
  const [finishResult, setFinishResult] = useState<GameResult | ''>('');
  const [termination, setTermination] = useState<Termination>('RESIGNATION');
  const [busy, setBusy] = useState(false);
  const lines = useEngineLines(fen, engineOn);

  function pickResult(result: GameResult) {
    setFinishResult(result);
    setTermination(result === 'DRAW' ? 'AGREEMENT' : 'RESIGNATION');
  }

  function onMove(from: string, to: string): boolean {
    const chess = new Chess(fen);
    const legal = chess.moves({ square: from as Square, verbose: true }).filter((m) => m.to === to);
    if (legal.length === 0) return false;
    if (legal.some((m) => m.promotion)) {
      setPromotion({ from, to, colour: chess.turn() });
      return false;
    }
    return play(from + to);
  }

  async function act(path: string, body: object) {
    setBusy(true);
    setError(null);
    try {
      onChange(await api.post<Game>(`/api/games/${game.id}/${path}`, body));
    } catch (e) {
      setError(e as ApiError);
    } finally {
      setBusy(false);
    }
  }

  // A tournament game cannot be dropped: aborting it puts it back to "not played" with the moves and clock cleared.
  const restartable = game.tournamentPairingId != null;

  async function abort() {
    const yes = await confirmDialog(restartable
      ? { title: 'Starte partiet på nytt?', body: 'Trekkene og klokken slettes, og partiet kan spilles igjen.', action: 'Start på nytt', danger: true }
      : { title: 'Avbryte partiet?', body: 'Det blir ikke registrert noe resultat.', action: 'Avbryt partiet', cancel: 'Spill videre', danger: true });
    if (yes) await act('abort', {});
  }

  const [top, bottom] = orientation === 'white' ? (['BLACK', 'WHITE'] as const) : (['WHITE', 'BLACK'] as const);
  const strip = (side: 'WHITE' | 'BLACK') => (
    <PlayerStrip player={side === 'WHITE' ? game.white : game.black} side={side} fen={fen} clock={game.clock}
      rating={side === 'WHITE' ? game.whiteRatingBefore : game.blackRatingBefore} />
  );

  return (
    <div className="grid grid-cols-[minmax(0,1fr)] gap-8 lg:grid-cols-[minmax(0,1fr)_24rem]">
      <div className="mx-auto w-full lg:max-w-[calc(100dvh-10rem)]">
        {strip(top)}
        <BoardFrame bar={!engineAllowed ? undefined : engineOn ? <EvalBar score={lines?.lines[0]?.score ?? null} orientation={orientation} /> : null}>
          <div className="relative">
            <Board fen={fen} orientation={orientation} lastMoveUci={game.moves.at(-1)?.uci} arrows={engineOn ? lineArrows(lines) : undefined}
              onMove={canAct ? onMove : undefined} id={`live-${game.id}`} />
            {promotion && (
              <div role="dialog" aria-label="Velg brikke" className="veil absolute inset-0 z-20 grid place-items-center rounded-[3px] bg-table-deep/70">
                <div className="rise panel flex flex-col items-center gap-3 p-4">
                  <p className="font-bold">Bonden blir til</p>
                  <div className="flex gap-2">
                    {PROMOTIONS.map(([letter, code, name]) => (
                      <button key={letter} type="button" aria-label={name} title={name} className="press grid h-16 w-16 place-items-center rounded-xl bg-birch hover:bg-brass sm:h-20 sm:w-20"
                        onClick={() => { play(promotion.from + promotion.to + letter); setPromotion(null); }}>
                        <Piece code={`${promotion.colour}${code}` as PieceCode} className="h-14 w-14 sm:h-16 sm:w-16" />
                      </button>
                    ))}
                  </div>
                  <Button variant="quiet" onClick={() => setPromotion(null)}>Avbryt</Button>
                </div>
              </div>
            )}
          </div>
        </BoardFrame>
        {strip(bottom)}
        <div className="mt-1 flex flex-wrap items-center gap-2 max-sm:[&_a]:px-3.5 max-sm:[&_button]:px-3.5">
          {canAct && <Button variant="quiet" aria-label="Angre siste trekk" disabled={game.plyCount === 0} onClick={undo}><Undo2 size={20} aria-hidden="true" />Angre</Button>}
          <Button variant="quiet" aria-label="Snu brettet" onClick={() => setOrientation(orientation === 'white' ? 'black' : 'white')}><FlipVertical2 size={20} aria-hidden="true" />Snu</Button>
          {canAct && game.timeControl && <LinkButton to={`/matches/${game.id}/klokke`} aria-label="Åpne sjakkur"><Timer size={20} aria-hidden="true" />Sjakkur</LinkButton>}
          <span className="ml-auto flex items-center gap-1">
            <span className={`hidden text-sm text-sage transition-opacity sm:inline duration-300 ${saving ? 'opacity-100 delay-700' : 'opacity-0'}`} aria-hidden={!saving}>Lagrer …</span>
            <SoundToggle />
          </span>
        </div>
      </div>

      <div className="flex flex-col gap-5">
        <ErrorNotice error={moveError ?? error} />
        <section className="panel flex flex-col gap-3 p-4" aria-label="Partiet">
          {engineAllowed
            ? <EngineBox fen={fen} on={engineOn} onToggle={setEngine} update={lines} />
            : <p className="text-sm text-sage">Motoren er skjult for spillerne mens partiet pågår. Analysen kommer når partiet er ferdig.</p>}
          <MoveList game={game} className="h-64" />
        </section>
        {canAct && (
          <section className="panel flex flex-col gap-4 p-5">
            <div>
              <h2 className="text-xl">Avslutt partiet</h2>
              <p className="mt-1 text-sm text-sage">Sjakkmatt og patt avslutter partiet av seg selv.</p>
            </div>
            <ResultPicker name="finish" value={finishResult} onChange={pickResult} />
            {finishResult && (
              <SelectField label="Hvordan" value={termination} onChange={(e) => setTermination(e.target.value as Termination)}>
                {(finishResult === 'DRAW' ? DRAW_ENDINGS : WIN_ENDINGS).map((t) => (
                  <option key={t} value={t}>{TERMINATION_LABEL[t]}</option>
                ))}
              </SelectField>
            )}
            <div className="flex flex-wrap gap-3">
              <Button variant="primary" disabled={!finishResult || busy} onClick={() => finishResult && void act('finish', { result: finishResult, termination })}>Registrer resultat</Button>
              <Button variant="quiet" disabled={busy} onClick={() => void abort()}>{restartable ? 'Start på nytt' : 'Avbryt partiet'}</Button>
            </div>
          </section>
        )}
      </div>
    </div>
  );
}
