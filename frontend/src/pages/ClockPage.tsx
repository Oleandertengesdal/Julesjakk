import { ArrowUpDown, Flag, Pause, Play, Undo2, X, type LucideIcon } from 'lucide-react';
import { useCallback, useEffect, useRef, useState } from 'react';
import { Link, useNavigate, useParams } from 'react-router';
import { ResultSheet } from '../components/ResultSheet';
import { ErrorNotice, Loading } from '../components/ui';
import { api, ApiError } from '../lib/api';
import {
  checkFlag, formatClock, fromServer, needsSide, pause, press, restore, resume, resync, snapshot, start, takeBack, timeLeft, type ClockState, type Side,
} from '../lib/clock';
import { rememberClockPhone } from '../lib/clockPhone';
import { clockOfTimeControl } from '../lib/format';
import { useResync, useTopic } from '../lib/live';
import { playSound } from '../lib/sound';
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

function save(gameId: number, playedAt: string, state: ClockState) {
  try {
    localStorage.setItem(savedKey(gameId), JSON.stringify({ playedAt, state }));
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
  const { data: game, setData, error, loading, reload } = useApi<Game>(`/api/games/${id}`);
  useTopic<{ type: string; game: Game }>(`/topic/games/${id}`, (message) => message.type === 'game' && setData(message.game));
  useResync(() => void reload());
  // Opens on a fresh answer, since a remembered one may hold an old clock, and then stays open: a clock that
  // is running must not give way to a "loading" or "no connection" page.
  const open = useRef(false);
  if (game && !loading) open.current = true;

  const over = !!game && game.status !== 'LIVE';
  useEffect(() => {
    if (over && game) forget(game.id);
  }, [over, game]);

  if (!game || !open.current) return <Centered>{error ? <ErrorNotice error={error} /> : <Loading label="Henter partiet" />}</Centered>;
  if (over) {
    const ended = game.status === 'FINISHED' || game.status === 'PENDING';
    return <Centered><p className="text-xl font-bold">{ended ? 'Partiet er ferdig.' : 'Partiet er ikke i gang, så klokken kan ikke brukes.'}</p><BackLink id={game.id} /></Centered>;
  }
  const control = controlOf(game.timeControl);
  if (!control) {
    return <Centered><p>Partiet har ingen tidskontroll. Start et nytt parti med for eksempel 5+3 for å bruke sjakkur.</p><BackLink id={game.id} /></Centered>;
  }
  // A tournament game that is started over keeps its id but gets a new start, and a new clock.
  return <Clock key={game.playedAt} game={game} control={control} onStale={() => void reload()} />;
}

/** The same half twice within this is one hand: a second finger, or the edge of the palm. */
const ONE_HAND_MS = 300;
const HINT_MS = 2500;

function Clock({ game, control, onStale }: { game: Game; control: [number, number, number]; onStale: () => void }) {
  const navigate = useNavigate();
  const { id: gameId, playedAt } = game;
  const [state, setState] = useState<ClockState>(() => restore(loadSaved(game), game.clock, Date.now(), control));
  // The newest state, for taps that land before React has re-rendered and for the sender.
  const latest = useRef(state);
  // The clock just before the last press, while that press can still be taken back.
  const [undo, setUndo] = useState<ClockState | null>(null);
  const [flipped, setFlipped] = useState(false);
  const [, setTick] = useState(0);
  const [hint, setHint] = useState(false);
  const [asking, setAsking] = useState<'paused' | 'running' | null>(null);
  const [finishing, setFinishing] = useState(false);
  const [finishError, setFinishError] = useState<ApiError | null>(null);
  const lastPress = useRef<{ side: Side; at: number } | null>(null);
  const hintTimer = useRef<ReturnType<typeof setTimeout> | null>(null);
  const now = Date.now();

  const commit = useCallback((next: ClockState) => {
    latest.current = next;
    setState(next);
    save(gameId, playedAt, next);
  }, [gameId, playedAt]);

  const stale = useRef(false);
  const sync = useClockSync(gameId, latest, game.clock?.sequence ?? 0, () => commit(resync(latest.current)), () => {
    stale.current = true;
    onStale();
  });
  const { send, confirm } = sync;

  /** Returns whether anything changed. */
  const change = useCallback((next: (s: ClockState, t: number) => ClockState): boolean => {
    const current = latest.current;
    const updated = next(current, Date.now());
    if (updated === current) return false;
    commit(updated);
    setUndo(null);
    rememberClockPhone(gameId);
    send();
    if (updated.flagged && !current.flagged) {
      navigator.vibrate?.([200, 100, 200]);
      playSound('end');
    }
    return true;
  }, [commit, send, gameId]);

  // A saved copy newer than the server's (presses made while offline, then a reload) goes out now.
  useEffect(() => {
    save(gameId, playedAt, latest.current);
    send();
  }, [gameId, playedAt, send]);

  // Another phone has pressed since, or got there first: show the same clock as the server. An answer to
  // our own press comes back here too, and is never newer than what this phone shows.
  const { clock: served } = game;
  useEffect(() => {
    if (!served) return;
    const mine = latest.current.sequence;
    if (served.sequence > mine || (stale.current && served.sequence === mine)) {
      commit(fromServer(served, Date.now()));
      setUndo(null);
      confirm(served.sequence);
    }
    stale.current = false;
  }, [served, commit, confirm]);

  // Repaint ten times a second and flag a player whose time runs out.
  useEffect(() => {
    const timer = setInterval(() => {
      setTick((n) => n + 1);
      change(checkFlag);
    }, 100);
    return () => clearInterval(timer);
  }, [change]);
  useEffect(() => () => { if (hintTimer.current) clearTimeout(hintTimer.current); }, []);

  useWakeLock();

  function tap(side: Side) {
    const at = Date.now();
    if (lastPress.current?.side === side && at - lastPress.current.at < ONE_HAND_MS) return;
    const before = latest.current;
    if (change((s, t) => press(s, side, t))) {
      lastPress.current = { side, at };
      navigator.vibrate?.(25);
      if (!latest.current.flagged) playSound('move');
      if (before.running) setUndo(before);
      setHint(false);
    } else if (before.running && before.running !== side) {
      // Never let a press just disappear: say why nothing happened.
      setHint(true);
      if (hintTimer.current) clearTimeout(hintTimer.current);
      hintTimer.current = setTimeout(() => setHint(false), HINT_MS);
    }
  }

  function finish() {
    setAsking(latest.current.running ? 'running' : 'paused');
    change(pause);
  }

  function playOn() {
    if (asking === 'running') change(resume);
    setAsking(null);
  }

  function leave() {
    forget(gameId);
    navigate(`/matches/${gameId}`);
  }

  async function registerTimeout(loser: Side) {
    setFinishing(true);
    setFinishError(null);
    try {
      await api.post(`/api/games/${gameId}/finish`, { result: loser === 'WHITE' ? 'BLACK_WIN' : 'WHITE_WIN', termination: 'TIMEOUT' });
      leave();
    } catch (e) {
      setFinishError(e as ApiError);
      setFinishing(false);
    }
  }

  const halves: Side[] = flipped ? ['WHITE', 'BLACK'] : ['BLACK', 'WHITE'];
  const playerOf = (side: Side): PlayerRef => (side === 'WHITE' ? game.white : game.black);
  const hintFor = (side: Side): string => {
    if (state.flagged) return state.flagged === side ? 'Tiden er ute' : '';
    if (!state.started) return 'Trykk for å starte';
    if (state.paused) return 'Pause. Trykk for å fortsette';
    if (needsSide(state)) return 'Trykk her hvis du nettopp trakk';
    return state.running === side ? 'Trykk når du har trukket' : '';
  };
  const status = hint && state.running ? `Det er ${playerOf(state.running).displayName} sin tur`
    : sync.unsynced ? 'Ikke lagret ennå – prøver igjen'
      : !state.started ? 'Trykk hvor som helst for å starte. Hvit begynner.'
        : 'Vises på TV-en';

  return (
    <main onContextMenu={(event) => event.preventDefault()}
      className="clock-face fixed inset-0 grid grid-rows-[minmax(0,1fr)_auto_minmax(0,1fr)] bg-table-deep text-ivory landscape:grid-cols-[minmax(0,1fr)_auto_minmax(0,1fr)] landscape:grid-rows-1">
      {halves.map((side, index) => {
        const half = (
          <Half key={side} name={playerOf(side).displayName} side={side} left={timeLeft(state, side, now)} running={state.running === side}
            flagged={state.flagged === side} disabled={!!state.flagged} far={index === 0} nudge={hint && state.running === side} hint={hintFor(side)} onPress={() => tap(side)} />
        );
        return index === 0
          ? [half, (
            <div key="controls" className="flex flex-col justify-center gap-1.5 px-2 py-2 landscape:w-28">
              <div className="grid grid-cols-4 gap-1.5 landscape:grid-cols-1">
                <Control icon={X} label="Lukk" name="Lukk klokken" onClick={() => navigate(`/matches/${gameId}`)} />
                {state.running
                  ? <Control icon={Undo2} label="Angre" name="Angre trykket" disabled={!undo} onClick={() => { if (undo) change((s) => takeBack(undo, s)); }} />
                  : <Control icon={ArrowUpDown} label="Bytt side" name="Bytt side" onClick={() => setFlipped((f) => !f)} />}
                {!state.started ? <Control main icon={Play} label="Start" name="Start klokken" onClick={() => change(start)} />
                  : state.running ? <Control icon={Pause} label="Pause" name="Pause" onClick={() => change(pause)} />
                    : state.paused ? <Control main icon={Play} label="Fortsett" name="Fortsett" onClick={() => change(resume)} /> : <span />}
                <Control icon={Flag} label="Ferdig" name="Ferdig" onClick={finish} />
              </div>
              <p className="h-5 truncate text-center text-xs leading-5 text-sage landscape:h-15 landscape:whitespace-normal" role="status">{status}</p>
            </div>
          )]
          : half;
      })}
      {state.flagged && !asking && (
        <div role="alertdialog" aria-labelledby="flag-title" className="fixed inset-x-4 top-1/2 mx-auto max-w-md -translate-y-1/2 rounded-2xl bg-ivory p-6 text-ink shadow-[0_30px_60px_rgb(0_0_0/0.6)]">
          <h2 id="flag-title" className="text-2xl font-extrabold">Tiden er ute for {playerOf(state.flagged).displayName}</h2>
          <div className="mt-5 flex flex-col gap-3">
            <button type="button" disabled={finishing} onClick={() => state.flagged && void registerTimeout(state.flagged)}
              className="press min-h-14 rounded-xl bg-berry px-5 py-3 text-lg font-bold text-white">
              Registrer: {playerOf(state.flagged === 'WHITE' ? 'BLACK' : 'WHITE').displayName} vant på tid
            </button>
            <div className="grid grid-cols-2 gap-3">
              <button type="button" onClick={() => setAsking('paused')} className="press min-h-12 rounded-xl border-2 border-ink/25 px-3 py-2 font-bold">Et annet resultat</button>
              <Link to={`/matches/${gameId}`} className="press grid min-h-12 place-items-center rounded-xl border-2 border-ink/25 px-3 py-2 font-bold">Lukk</Link>
            </div>
          </div>
          <div className="mt-3 empty:hidden"><ErrorNotice error={finishError} /></div>
        </div>
      )}
      {asking && <ResultSheet game={game} path="finish" hasMoves={game.plyCount > 0} onDone={leave} onClose={playOn} closeLabel={state.flagged ? 'Tilbake' : 'Spill videre'} />}
    </main>
  );
}

/**
 * One player's half. It reacts the moment a finger lands. Waiting for a click loses presses: the browser makes
 * none when the finger slides a little or another finger is on the screen, which is how people hit a clock.
 */
function Half({ name, side, left, running, flagged, disabled, far, nudge, hint, onPress }: {
  name: string; side: Side; left: number; running: boolean; flagged: boolean; disabled: boolean; far: boolean; nudge: boolean; hint: string; onPress: () => void;
}) {
  const handled = useRef(false);
  const tone = flagged ? 'bg-berry text-white' : running ? 'bg-birch text-ink' : 'bg-panel text-ivory/80';
  return (
    <button type="button" disabled={disabled} aria-label={`${name}, ${formatClock(left)}${running ? ', klokken går' : ''}`}
      onPointerDown={(event) => {
        if (event.button > 0) return;
        handled.current = true;
        onPress();
      }}
      // Clicks are for the keyboard and for screen readers; the click that ends a touch has been dealt with.
      onClick={() => {
        if (!handled.current) onPress();
        handled.current = false;
      }}
      onKeyDown={() => { handled.current = false; }}
      className={`flex min-h-0 flex-col items-center justify-center gap-1 overflow-hidden px-3 outline-none focus-visible:shadow-[inset_0_0_0_5px_var(--color-brass)] ${far ? 'portrait:rotate-180' : ''} ${nudge ? 'nudge' : ''} ${tone}`}>
      <span className="flex max-w-full items-center gap-2.5 text-2xl font-bold">
        <span className={`h-5 w-5 shrink-0 rounded-full border-2 ${running ? 'border-ink/60' : 'border-ivory/60'} ${side === 'WHITE' ? 'bg-white' : 'bg-black'}`} aria-hidden="true" />
        <span className="truncate">{name}</span>
      </span>
      <span className={`tabular font-extrabold leading-none ${left < 20_000 && running ? 'text-berry' : ''}`}
        style={{ fontSize: left >= 3_600_000 ? 'min(21vw, 24dvh)' : 'min(31vw, 26dvh)' }}>{formatClock(left)}</span>
      <span className="h-7 text-lg font-bold opacity-75">{hint}</span>
    </button>
  );
}

function Control({ icon: Icon, label, name, onClick, disabled = false, main = false }: {
  icon: LucideIcon; label: string; name: string; onClick: () => void; disabled?: boolean; main?: boolean;
}) {
  return (
    <button type="button" aria-label={name} onClick={onClick} disabled={disabled}
      className={`press flex min-h-14 flex-col items-center justify-center gap-0.5 rounded-xl text-sm font-bold disabled:opacity-35 ${main ? 'bg-brass text-ink' : 'bg-raise'}`}>
      <Icon size={22} aria-hidden="true" />{label}
    </button>
  );
}

/**
 * Sends the clock to the server whenever it has changes the server has not confirmed. Each send
 * reads the clock as it is at that moment, so time spent waiting for the network is not handed to
 * the running player. A send that fails is repeated every two seconds as a new, numbered state, so a
 * slow copy of an earlier attempt that turns up later is refused as older. Sends never wait for a
 * sleeping server: they fail fast and are repeated, and the phone keeps time meanwhile.
 */
function useClockSync(gameId: number, latest: React.RefObject<ClockState>, serverSequence: number, onResend: () => void,
  onStale: () => void) {
  const confirmed = useRef(serverSequence);
  const inFlight = useRef(false);
  const retry = useRef<ReturnType<typeof setTimeout> | null>(null);
  const slow = useRef<ReturnType<typeof setTimeout> | null>(null);
  const resend = useRef(onResend);
  resend.current = onResend;
  const refused = useRef(onStale);
  refused.current = onStale;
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
      if (settled) {
        confirmed.current = Math.max(confirmed.current, sending.sequence);
        refused.current(); // see what the server has instead
      } else {
        failed = true;
      }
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
  const confirm = useCallback((sequence: number) => { confirmed.current = Math.max(confirmed.current, sequence); }, []);
  return { send, confirm, unsynced };
}

function Centered({ children }: { children: React.ReactNode }) {
  return <main className="mx-auto flex min-h-dvh max-w-md flex-col items-center justify-center gap-4 p-6 text-center">{children}</main>;
}

function BackLink({ id }: { id: number }) {
  return <Link to={`/matches/${id}`} className="font-bold text-brass underline">Til partiet</Link>;
}
