/**
 * The chess clock run by a phone at the board. Pure functions over an immutable state; `now` is a
 * millisecond reading supplied by the caller, which keeps the logic testable.
 *
 * The phone passes Date.now(), the wall clock. performance.now() would be immune to someone changing
 * the phone's time mid-game, but on many phones it stops counting while the phone sleeps, which would
 * hand the running player free time; and a wall-clock state can be saved and picked up again after
 * the page is reloaded.
 *
 * Rules: the first press, whoever makes it, starts White's clock, since White always moves first. Pressing
 * then ends your own turn: the time you used is taken off, the increment is added (Fischer), and the
 * opponent's clock starts. During a pause a press from either side carries on where the clock stopped.
 * A clock that reaches zero flags that player and stops.
 */
export type Side = 'WHITE' | 'BLACK';

export interface ClockState {
  initialMs: number;
  incrementMs: number;
  /** Time left at `since` for the running side; exact for a side that is not running. */
  whiteMs: number;
  blackMs: number;
  running: Side | null;
  since: number;
  /** Whose clock was running when the clock was paused. */
  paused: Side | null;
  flagged: Side | null;
  started: boolean;
  /** Increases with every change, so the server can keep the newest state. */
  sequence: number;
}

/** The clock as the server stores and broadcasts it (GameView.clock). */
export interface ServerClock {
  initialMs: number;
  /** Black's starting time; differs from initialMs in armageddon. Absent on older servers. */
  blackInitialMs?: number;
  incrementMs: number;
  whiteMs: number;
  blackMs: number;
  running: Side | null;
  /** Whose clock was running when it was paused; absent on clocks saved before this was stored. */
  paused?: Side | null;
  sequence: number;
  updatedAt: string;
  serverNow: string;
}

export interface Snapshot { whiteMs: number; blackMs: number; running: Side | null; paused: Side | null; sequence: number }

const other = (side: Side): Side => (side === 'WHITE' ? 'BLACK' : 'WHITE');
const key = (side: Side): 'whiteMs' | 'blackMs' => (side === 'WHITE' ? 'whiteMs' : 'blackMs');

/** @param blackInitialMs Black's starting time when it differs from White's (armageddon) */
export function newClock(initialMs: number, incrementMs: number, blackInitialMs: number = initialMs): ClockState {
  return { initialMs, incrementMs, whiteMs: initialMs, blackMs: blackInitialMs, running: null, since: 0, paused: null, flagged: null,
    started: false, sequence: 0 };
}

export function timeLeft(state: ClockState, side: Side, now: number): number {
  const stored = state[key(side)];
  return state.running === side ? Math.max(0, stored - (now - state.since)) : stored;
}

/** Commits the running side's used time, so the state is exact at `now`. */
function settle(state: ClockState, now: number): ClockState {
  if (!state.running) return state;
  return { ...state, [key(state.running)]: timeLeft(state, state.running, now), since: now };
}

export function start(state: ClockState, now: number): ClockState {
  if (state.started || state.flagged) return state;
  return { ...state, running: 'WHITE', since: now, started: true, sequence: state.sequence + 1 };
}

/** The player on `side` presses their half. Returns the same state when the press means nothing: it is not their turn. */
export function press(state: ClockState, side: Side, now: number): ClockState {
  if (state.flagged) return state;
  if (!state.started) return start(state, now);
  if (state.paused) return resume(state, now);
  if (needsSide(state)) {
    // Nobody knows whose turn it is: the player who presses has just moved, so the other clock starts.
    return { ...state, running: other(side), since: now, sequence: state.sequence + 1 };
  }
  if (state.running !== side) return state;
  const settled = settle(state, now);
  if (settled[key(side)] <= 0) return flag(settled, side);
  return { ...settled, [key(side)]: settled[key(side)] + state.incrementMs, running: other(side), since: now,
    sequence: state.sequence + 1 };
}

export function pause(state: ClockState, now: number): ClockState {
  if (!state.running) return state;
  return { ...settle(state, now), running: null, paused: state.running, sequence: state.sequence + 1 };
}

export function resume(state: ClockState, now: number): ClockState {
  if (state.running || !state.paused || state.flagged) return state;
  return { ...state, running: state.paused, paused: null, since: now, sequence: state.sequence + 1 };
}

/**
 * Undoes the last press, made by mistake: the clock is as if it had never happened, so the time since
 * then has run for the player who pressed. `before` is the state just before that press.
 */
export function takeBack(before: ClockState, current: ClockState): ClockState {
  return { ...before, sequence: current.sequence + 1 };
}

/**
 * A stopped clock that does not know whose turn it is: picked up from a server that stored only
 * "stopped" (a pause saved by an older version). The next press decides it.
 */
export function needsSide(state: ClockState): boolean {
  return state.started && !state.running && !state.paused && !state.flagged;
}

/** Marks a new send of the same clock, so a slow, earlier copy that arrives later is refused as older. */
export function resync(state: ClockState): ClockState {
  return { ...state, sequence: state.sequence + 1 };
}

/** Flags the running player if their time is up; returns the same state otherwise. */
export function checkFlag(state: ClockState, now: number): ClockState {
  if (!state.running || timeLeft(state, state.running, now) > 0) return state;
  return flag(settle(state, now), state.running);
}

function flag(state: ClockState, side: Side): ClockState {
  return { ...state, [key(side)]: 0, running: null, paused: null, flagged: side, sequence: state.sequence + 1 };
}

export function snapshot(state: ClockState, now: number): Snapshot {
  return { whiteMs: Math.round(timeLeft(state, 'WHITE', now)), blackMs: Math.round(timeLeft(state, 'BLACK', now)),
    running: state.running, paused: state.running ? null : state.paused, sequence: state.sequence };
}

/** Picks up a clock the server has (the phone was reloaded), counting the time since the last press. */
export function fromServer(clock: ServerClock, now: number): ClockState {
  const elapsed = Math.max(0, Date.parse(clock.serverNow) - Date.parse(clock.updatedAt));
  const state: ClockState = { ...newClock(clock.initialMs, clock.incrementMs, clock.blackInitialMs ?? clock.initialMs), whiteMs: clock.whiteMs, blackMs: clock.blackMs,
    running: clock.running, since: now, started: true, sequence: clock.sequence, paused: clock.running ? null : clock.paused ?? null };
  if (clock.running) state[key(clock.running)] = Math.max(0, clock[key(clock.running)] - elapsed);
  if (clock.whiteMs === 0) state.flagged = 'WHITE';
  if (clock.blackMs === 0) state.flagged = 'BLACK';
  if (state.flagged) state.paused = null;
  return state;
}

function looksLikeClock(value: unknown): value is ClockState {
  const c = value as Partial<ClockState> | null;
  return !!c && typeof c === 'object' && [c.initialMs, c.incrementMs, c.whiteMs, c.blackMs, c.since, c.sequence].every(Number.isFinite)
    && typeof c.started === 'boolean';
}

/**
 * The clock to carry on with after a reload: the phone's own saved copy if it has changes the server
 * never got (a higher sequence), otherwise the server's. Both use the wall clock, so the time since
 * the last press counts either way.
 */
export function restore(local: ClockState | null, server: ServerClock | undefined, now: number,
  control: [number, number, number?] = [0, 0]): ClockState {
  const saved = looksLikeClock(local) ? local : null;
  if (server && (!saved || server.sequence >= saved.sequence)) return fromServer(server, now);
  return saved ?? newClock(control[0], control[1], control[2] ?? control[0]);
}

/**
 * What a viewer (TV, game page) shows. Uses only server times plus how long ago the view arrived,
 * so a TV whose own clock is wrong still shows the right time.
 */
export function remainingFromView(clock: ServerClock, receivedAt: number, now: number): { white: number; black: number } {
  const elapsed = clock.running ? Date.parse(clock.serverNow) - Date.parse(clock.updatedAt) + (now - receivedAt) : 0;
  return {
    white: Math.max(0, clock.whiteMs - (clock.running === 'WHITE' ? elapsed : 0)),
    black: Math.max(0, clock.blackMs - (clock.running === 'BLACK' ? elapsed : 0)),
  };
}

/** 1:02:05, 5:00, 0:20, and tenths of a second below twenty seconds: 19.9 */
export function formatClock(ms: number): string {
  const safe = Math.max(0, ms);
  if (safe < 20_000) return (Math.floor(safe / 100) / 10).toFixed(1);
  const total = Math.floor(safe / 1000);
  const hours = Math.floor(total / 3600);
  const minutes = Math.floor((total % 3600) / 60);
  const seconds = String(total % 60).padStart(2, '0');
  return hours > 0 ? `${hours}:${String(minutes).padStart(2, '0')}:${seconds}` : `${minutes}:${seconds}`;
}
