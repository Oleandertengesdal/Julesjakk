import { useEffect, useId, useRef, useState, type KeyboardEvent } from 'react';
import { api, ApiError } from '../lib/api';
import { toast } from '../lib/dialogs';
import { pendingGamesChanged } from '../lib/pending';
import type { Game, GameResult, PlayerRef, Termination } from '../lib/types';
import { rememberAnswer } from '../lib/useApi';
import { ResultPicker } from './ResultPicker';
import { Button, ErrorNotice, Veil } from './ui';

const WIN: readonly (readonly [Termination, string])[] = [['CHECKMATE', 'Sjakkmatt'], ['RESIGNATION', 'Ga opp'], ['TIMEOUT', 'På tid']];
// A flag against a lone king (or similar) is a draw, hence the time among the draws.
const DRAW: readonly (readonly [Termination, string])[] = [['AGREEMENT', 'Enighet'], ['STALEMATE', 'Patt'], ['THREEFOLD_REPETITION', 'Trekkgjentakelse'], ['FIFTY_MOVE_RULE', '50 trekk'],
  ['TIMEOUT', 'Tid']];
/** What the board itself shows, and ends the game with, when the moves are entered. */
const ON_THE_BOARD: Termination[] = ['CHECKMATE', 'STALEMATE'];

/**
 * "Hvem vant?": one short form for ending a game, the same from the clock, the board and the tournament.
 * `path` is "finish" for a game that is on and "report" for a tournament game played without the site.
 */
export function ResultSheet({ game, path, onDone, onClose, closeLabel = 'Avbryt', hasMoves = false, note }: {
  game: { id: number; white: PlayerRef; black: PlayerRef }; path: 'finish' | 'report'; onDone: (game: Game) => void; onClose: () => void;
  closeLabel?: string; hasMoves?: boolean; note?: string;
}) {
  const id = useId();
  const box = useRef<HTMLDivElement>(null);
  const [result, setResult] = useState<GameResult | ''>('');
  const [how, setHow] = useState<Termination | ''>('');
  const [error, setError] = useState<ApiError | null>(null);
  const [busy, setBusy] = useState(false);
  const sending = useRef(false);

  useEffect(() => {
    const before = document.activeElement as HTMLElement | null;
    box.current?.focus();
    return () => before?.focus?.();
  }, []);

  function onKeyDown(event: KeyboardEvent) {
    if (event.key === 'Escape') {
      event.stopPropagation();
      onClose();
    }
    if (event.key !== 'Tab') return;
    const stops = [...(box.current?.querySelectorAll<HTMLElement>('input, button:not(:disabled)') ?? [])];
    const edge = event.shiftKey ? stops[0] : stops.at(-1);
    if (document.activeElement === edge || (event.shiftKey && document.activeElement === box.current)) {
      event.preventDefault();
      (event.shiftKey ? stops.at(-1) : stops[0])?.focus();
    }
  }

  async function register() {
    if (!result || sending.current) return; // a double tap is one result
    sending.current = true;
    setBusy(true);
    setError(null);
    try {
      const done = await api.post<Game>(`/api/games/${game.id}/${path}`, { result, termination: how || undefined });
      rememberAnswer(`/api/games/${game.id}`, done);
      pendingGamesChanged();
      toast(done.status === 'PENDING' ? 'Registrert. Venter på motstanderen' : 'Partiet er registrert');
      onDone(done);
    } catch (e) {
      setError(e as ApiError);
      sending.current = false;
      setBusy(false);
    }
  }

  const endings = (result === 'DRAW' ? DRAW : WIN).filter(([value]) => !hasMoves || !ON_THE_BOARD.includes(value));

  return (
    <div className="fixed inset-0 z-50 grid items-end sm:place-items-center" onKeyDown={onKeyDown}>
      <Veil onClose={onClose} />
      <div ref={box} tabIndex={-1} role="dialog" aria-modal="true" aria-labelledby={`${id}-t`}
        className="sheet-up relative flex max-h-dvh w-full flex-col gap-5 overflow-y-auto rounded-t-3xl bg-raise px-5 pb-[max(1.5rem,env(safe-area-inset-bottom))] pt-6 text-ivory shadow-[0_-20px_50px_rgb(0_0_0/0.5)] outline-none sm:w-[30rem] sm:rounded-3xl sm:p-7">
        <div>
          <h2 id={`${id}-t`} className="text-3xl">Hvem vant?</h2>
          {note && <p className="mt-1 text-sage">{note}</p>}
        </div>
        <ResultPicker name={`${id}-r`} value={result} onChange={(r) => { setResult(r); setHow(''); }} legendHidden tone="light"
          whiteName={game.white.displayName} blackName={game.black.displayName} />
        {/* The room is kept from the start, so the button below never moves under a finger. */}
        <fieldset disabled={!result} className={`min-h-29 transition-opacity ${result ? '' : 'opacity-0'}`} aria-hidden={!result}>
          <legend className="mb-2 font-bold">Hvordan? <span className="font-normal text-sage">Valgfritt</span></legend>
          <div className="flex flex-wrap gap-2">
            {endings.map(([value, label]) => (
              <label key={value} data-press className={`press grid min-h-12 place-items-center rounded-xl px-4 font-bold has-focus-visible:outline-3 has-focus-visible:outline-offset-3 has-focus-visible:outline-brass ${
                how === value ? 'bg-ivory text-ink' : 'bg-raise-2 hover:bg-[#32806a]'}`}>
                <input type="checkbox" checked={how === value} onChange={() => setHow(how === value ? '' : value)} className="sr-only" />
                {label}
              </label>
            ))}
          </div>
        </fieldset>
        <ErrorNotice error={error} />
        <div className="flex flex-col gap-3 sm:flex-row-reverse">
          <Button variant="primary" size="lg" className="sm:flex-1" disabled={!result || busy} onClick={() => void register()}>Registrer resultatet</Button>
          <Button variant="quiet" className="sm:min-h-14" onClick={onClose}>{closeLabel}</Button>
        </div>
      </div>
    </div>
  );
}
