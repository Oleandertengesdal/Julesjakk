import { useCallback, useEffect, useRef, useState } from 'react';
import { Link, useNavigate, useParams } from 'react-router';
import { ErrorNotice, Loading } from '../components/ui';
import { api, ApiError } from '../lib/api';
import { clockOfTimeControl } from '../lib/format';
import {
  checkFlag, formatClock, needsSide, pause, press, restore, resume, resync, snapshot, start, timeLeft, type ClockState, type Side,
} from '../lib/clock';
import { rememberClockPhone } from '../lib/clockPhone';
import type { Game, PlayerRef } from '../lib/types';
import { useApi } from '../lib/useApi';
import { useWakeLock } from '../lib/useWakeLock';

const RETRY_MS = 2000;
/** After this long without an answer the phone says the clock is not saved yet. */
const SLOW_MS = 1000;
/** A send that gets no answer is given up and sent again, fresh. */
const SEND_TIMEOUT_MS = 8000;

const savedKey = (gameId: number) => `sjakkportal.clock.${gameId}`;

/**
 * The phone's own copy of the clock, so presses the server never got survive a reload. It belongs to
 * one start of the game: a tournament game played again keeps its id but gets a new start time.
 */
function loadSaved(game: Game): ClockState | null {
  try {
    const raw = localStorage.getItem(savedKey(game.id));
    const saved = raw ? (JSON.parse(raw) as { playedAt?: string; state?: ClockState }) : null;
    return saved?.playedAt === game.playedAt ? saved.state ?? null : null;
  } catch {
    return null;
  }
}

function save(game: Game, state: ClockState) {
  try {
    localStorage.setItem(savedKey(game.id), JSON.stringify({ playedAt: game.playedAt, state }));
  } catch {
    // Private mode or full storage: the server copy still works.
  }
}

function forget(gameId: number) {
  try {
    localStorage.removeItem(savedKey(gameId));
  } catch {
    // nothing to do
  }
}

/** [White's starting time, increment, Black's starting time] in ms; Black's differs in armageddon (5/4). */
function controlOf(timeControl: string | undefined): [number, number, number] | null {
  const clock = clockOfTimeControl(timeControl);
  return clock && [clock.whiteMs, clock.incrementMs, clock.blackMs];
}

/**
 * A full-screen chess clock for the phone beside the board. The phone keeps time itself; every
 * press, pause and flag is sent to the server so the TV and the game page show the clocks too.
 */
export default function ClockPage() {
  const { id } = useParams();
  const { data: game, error, loading } = useApi<Game>(`/api/games/${id}`);

  const over = !!game && game.status !== 'LIVE';
  useEffect(() => {
    if (over && game) forget(game.id);
  }, [over, game]);

  if (error) return <Centered><ErrorNotice error={error} /></Centered>;
  if (loading || !game) return <Centered><Loading label="Henter partiet" /></Centered>;
  if (game.status !== 'LIVE') {
    return <Centered><p>Partiet er ikke i gang, så klokken kan ikke brukes.</p><BackLink id={game.id} /></Centered>;
  }
  const control = controlOf(game.timeControl);
  if (!control) {
    return <Centered><p>Partiet har ingen tidskontroll. Start et nytt parti med for eksempel 5+3 for å bruke sjakkur.</p><BackLink id={game.id} /></Centered>;
  }
  return <Clock game={game} control={control} />;
}

function Clock({ game, control }: { game: Game; control: [number, number, number] }) {
  const navigate = useNavigate();
  const [state, setState] = useState<ClockState>(() => restore(loadSaved(game), game.clock, Date.now(), control));
  // The newest state, for taps that land before React has re-rendered and for the sender.
  const latest = useRef(state);
  const [flipped, setFlipped] = useState(false);
  const [, setTick] = useState(0);
  const [finishing, setFinishing] = useState(false);
  const [finishError, setFinishError] = useState<ApiError | null>(null);
  const now = Date.now();

  const commit = useCallback((next: ClockState) => {
    latest.current = next;
    setState(next);
    save(game, next);
  }, [game]);

  const sync = useClockSync(game.id, latest, game.clock?.sequence ?? 0, () => commit(resync(latest.current)));

  const change = useCallback((next: (s: ClockState, t: number) => ClockState) => {
    const current = latest.current;
    const updated = next(current, Date.now());
    if (updated === current) return;
    commit(updated);
    rememberClockPhone(game.id);
    sync.send();
    if (updated.flagged && !current.flagged) navigator.vibrate?.([200, 100, 200]);
  }, [commit, sync, game.id]);

  // A saved copy newer than the server's (presses made while offline, then a reload) goes out now.
  const { send } = sync;
  useEffect(() => {
    save(game, latest.current);
    send();
  }, [game, send]);

  // Repaint ten times a second and flag a player whose time runs out.
  useEffect(() => {
    const timer = setInterval(() => {
      setTick((n) => n + 1);
      change(checkFlag);
    }, 100);
    return () => clearInterval(timer);
  }, [change]);

  useWakeLock();

  function tap(side: Side) {
    navigator.vibrate?.(25);
    change((s, t) => press(s, side, t));
  }

  async function registerTimeout(loser: Side) {
    setFinishing(true);
    setFinishError(null);
    try {
      await api.post(`/api/games/${game.id}/finish`, { result: loser === 'WHITE' ? 'BLACK_WIN' : 'WHITE_WIN', termination: 'TIMEOUT' });
      forget(game.id);
      navigate(`/matches/${game.id}`);
    } catch (e) {
      setFinishError(e as ApiError);
      setFinishing(false);
    }
  }

  const halves: Side[] = flipped ? ['WHITE', 'BLACK'] : ['BLACK', 'WHITE'];
  const playerOf = (side: Side): PlayerRef => (side === 'WHITE' ? game.white : game.black);

  return (
    <main className="grid h-dvh select-none grid-rows-[1fr_auto_1fr] bg-table-deep text-ivory">
      {halves.map((side, index) => {
        const left = timeLeft(state, side, now);
        const running = state.running === side;
        const flagged = state.flagged === side;
        const name = playerOf(side).displayName;
        const half = (
          <button key={side} type="button" onClick={() => tap(side)} disabled={!!state.flagged}
            aria-label={`${name}, ${formatClock(left)}${running ? ', klokken går' : ''}`}
            className={`flex flex-col items-center justify-center gap-2 transition-colors ${index === 0 ? 'rotate-180' : ''} ${
              flagged ? 'bg-berry text-white' : running ? 'bg-birch text-ink' : 'bg-panel text-ivory/75'}`}>
            <span className="max-w-full truncate px-4 text-xl font-bold">{name} <span className="font-normal">({side === 'WHITE' ? 'hvit' : 'svart'})</span></span>
            <span className={`tabular font-extrabold leading-none ${left < 20_000 && running ? 'text-berry' : ''}`}
              style={{ fontSize: 'clamp(4rem, 22vw, 11rem)' }}>{formatClock(left)}</span>
            {flagged && <span className="text-xl font-extrabold">Tiden er ute</span>}
          </button>
        );
        return index === 0
          ? [half, <Controls key="controls" state={state} onStart={() => change(start)} onPause={() => change(pause)}
              onResume={() => change(resume)} onFlip={() => setFlipped((f) => !f)} gameId={game.id} unsynced={sync.unsynced} />]
          : half;
      })}
      {state.flagged && (
        <div role="alertdialog" aria-labelledby="flag-title" className="fixed inset-x-4 top-1/2 -translate-y-1/2 rounded-lg rise bg-ivory p-6 text-ink shadow-[0_30px_60px_rgb(0_0_0/0.6)]">
          <h2 id="flag-title" className="text-xl font-extrabold">Tiden er ute for {playerOf(state.flagged).displayName}</h2>
          <p className="mt-1 text-ink/75">Registrer resultatet, eller lukk klokken hvis dere avtaler noe annet.</p>
          <div className="mt-4 flex flex-wrap gap-3">
            <button type="button" disabled={finishing} onClick={() => state.flagged && void registerTimeout(state.flagged)}
              className="press rounded-xl bg-berry px-5 py-3 font-bold text-white">
              Registrer: {playerOf(state.flagged === 'WHITE' ? 'BLACK' : 'WHITE').displayName} vant på tid
            </button>
            <Link to={`/matches/${game.id}`} className="press rounded-xl border-2 border-ink/25 px-5 py-3 font-bold">Lukk klokken</Link>
          </div>
          <div className="mt-3"><ErrorNotice error={finishError} /></div>
        </div>
      )}
    </main>
  );
}

function Controls({ state, onStart, onPause, onResume, onFlip, gameId, unsynced }: {
  state: ClockState; onStart: () => void; onPause: () => void; onResume: () => void; onFlip: () => void; gameId: number; unsynced: boolean;
}) {
  const button = 'press min-h-12 rounded-xl bg-raise px-5 py-2 font-bold inline-flex items-center';
  return (
    <div className="flex flex-wrap items-center justify-center gap-3 bg-table-deep px-3 py-3">
      {!state.started && <button type="button" className={`${button} bg-brass! text-ink`} onClick={onStart}>Start klokken</button>}
      {state.running && <button type="button" className={button} onClick={onPause}>Pause</button>}
      {state.paused && !state.running && !state.flagged && <button type="button" className={`${button} bg-brass! text-ink`} onClick={onResume}>Fortsett</button>}
      <button type="button" className={button} onClick={onFlip}>Bytt side</button>
      <Link to={`/matches/${gameId}`} className={button}>Lukk</Link>
      <p className="w-full text-center text-xs text-sage" role="status">
        {!state.started ? 'Svart trykker for å starte hvits klokke.'
          : needsSide(state) ? 'Klokken står. Den som nettopp trakk, trykker på sin side for å starte motstanderens klokke.'
            : unsynced ? 'Ikke lagret ennå – prøver igjen.' : 'Vises på TV-en.'}
      </p>
    </div>
  );
}

/**
 * Sends the clock to the server whenever it has changes the server has not confirmed. Each send
 * reads the clock as it is at that moment, so time spent waiting for the network is not handed to
 * the running player. A send that fails is repeated every two seconds as a new, numbered state, so a
 * slow copy of an earlier attempt that turns up later is refused as older. Sends never wait for a
 * sleeping server: they fail fast and are repeated, and the phone keeps time meanwhile.
 */
function useClockSync(gameId: number, latest: React.RefObject<ClockState>, serverSequence: number, onResend: () => void) {
  const confirmed = useRef(serverSequence);
  const inFlight = useRef(false);
  const retry = useRef<ReturnType<typeof setTimeout> | null>(null);
  const slow = useRef<ReturnType<typeof setTimeout> | null>(null);
  const resend = useRef(onResend);
  resend.current = onResend;
  const [unsynced, setUnsynced] = useState(false);

  const flush = useCallback(async () => {
    if (inFlight.current || latest.current.sequence <= confirmed.current) return;
    const sending = snapshot(latest.current, Date.now());
    inFlight.current = true;
    slow.current = setTimeout(() => setUnsynced(true), SLOW_MS);
    let failed = false;
    try {
      await api.put(`/api/games/${gameId}/clock`, sending, { wait: false, timeoutMs: SEND_TIMEOUT_MS });
      confirmed.current = Math.max(confirmed.current, sending.sequence);
    } catch (e) {
      // Stale: the server already has this or something newer. Over: the game has ended. Neither is worth repeating.
      const settled = e instanceof ApiError && ['CHESS-GAME-005', 'CHESS-GAME-003', 'CHESS-GAME-007'].includes(e.code);
      if (settled) confirmed.current = Math.max(confirmed.current, sending.sequence);
      else failed = true;
    } finally {
      inFlight.current = false;
      if (slow.current) clearTimeout(slow.current);
      slow.current = null;
    }
    if (failed) {
      setUnsynced(true);
      retry.current ??= setTimeout(() => {
        retry.current = null;
        resend.current();
        void flush();
      }, RETRY_MS);
    } else if (latest.current.sequence > confirmed.current) {
      void flush();
    } else {
      setUnsynced(false);
    }
  }, [gameId, latest]);

  const send = useCallback(() => {
    if (retry.current) {
      clearTimeout(retry.current);
      retry.current = null;
    }
    void flush();
  }, [flush]);

  useEffect(() => () => {
    if (retry.current) clearTimeout(retry.current);
    if (slow.current) clearTimeout(slow.current);
  }, []);
  return { send, unsynced };
}

function Centered({ children }: { children: React.ReactNode }) {
  return <main className="mx-auto flex min-h-dvh max-w-md flex-col items-center justify-center gap-4 p-6 text-center">{children}</main>;
}

function BackLink({ id }: { id: number }) {
  return <Link to={`/matches/${id}`} className="font-bold text-brass underline">Til partiet</Link>;
}
