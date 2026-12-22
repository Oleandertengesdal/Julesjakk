import { act, fireEvent, render, screen } from '@testing-library/react';
import { MemoryRouter, Route, Routes } from 'react-router';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { api, ApiError } from '../lib/api';
import type { Game } from '../lib/types';
import { makeGame } from '../test/fixtures';
import ClockPage from './ClockPage';

function liveGame(extra: Partial<Game> = {}): Game {
  return makeGame({ status: 'LIVE', result: undefined, termination: undefined, timeControl: '5+3', whiteRatingDelta: undefined,
    blackRatingDelta: undefined, ...extra });
}

async function renderClock(game: Game) {
  vi.spyOn(api, 'get').mockResolvedValue(game);
  const view = render(
    <MemoryRouter initialEntries={[`/matches/${game.id}/klokke`]}>
      <Routes>
        <Route path="/matches/:id/klokke" element={<ClockPage />} />
        <Route path="/matches/:id" element={<p>Partisiden</p>} />
      </Routes>
    </MemoryRouter>,
  );
  await act(async () => { await Promise.resolve(); });
  return view;
}

/** Moves the wall clock and the timers on together, as real time would. */
function advance(ms: number) {
  act(() => { vi.advanceTimersByTime(ms); });
}

const flush = () => act(async () => { for (let i = 0; i < 5; i++) await Promise.resolve(); });
const NO_WAIT = { wait: false, timeoutMs: expect.any(Number) };
const SAVED = 'sjakkportal.clock.17';

beforeEach(() => {
  vi.useFakeTimers({ toFake: ['setTimeout', 'setInterval', 'clearTimeout', 'clearInterval', 'Date'] });
  vi.setSystemTime(new Date('2026-12-24T18:00:00.000Z'));
  localStorage.clear();
});

afterEach(() => {
  vi.useRealTimers();
  vi.restoreAllMocks();
  localStorage.clear();
  Reflect.deleteProperty(navigator, 'wakeLock');
  Reflect.deleteProperty(document, 'visibilityState');
});

describe('ClockPage', () => {
  it('shows both players with the full time from the time control', async () => {
    await renderClock(liveGame());
    expect(screen.getByRole('button', { name: /Kari.*5:00/ })).toBeInTheDocument();
    expect(screen.getByRole('button', { name: /Ola.*5:00/ })).toBeInTheDocument();
    expect(screen.getByText(/Svart trykker for å starte/)).toBeInTheDocument();
  });

  it('starts when Black presses, hands over on every press and reports each change to the server', async () => {
    const put = vi.spyOn(api, 'put').mockResolvedValue({});
    await renderClock(liveGame());
    fireEvent.click(screen.getByRole('button', { name: /Ola/ }));          // Black starts White's clock
    await act(async () => { await Promise.resolve(); });
    expect(put).toHaveBeenLastCalledWith('/api/games/17/clock', { whiteMs: 300_000, blackMs: 300_000, running: 'WHITE', paused: null, sequence: 1 },
      NO_WAIT);
    advance(12_000);
    expect(screen.getByRole('button', { name: /Kari.*4:48/ })).toBeInTheDocument();
    fireEvent.click(screen.getByRole('button', { name: /Kari/ }));          // White moves: -12 s, +3 s
    await act(async () => { await Promise.resolve(); });
    expect(put).toHaveBeenLastCalledWith('/api/games/17/clock', { whiteMs: 291_000, blackMs: 300_000, running: 'BLACK', paused: null, sequence: 2 },
      NO_WAIT);
  });

  it('remembers that this phone is the chess clock once it is used, for a rematch', async () => {
    vi.spyOn(api, 'put').mockResolvedValue({});
    await renderClock(liveGame());
    expect(localStorage.getItem('sjakkportal.clock.phone')).toBeNull();
    fireEvent.click(screen.getByRole('button', { name: /Ola/ }));
    expect(localStorage.getItem('sjakkportal.clock.phone')).toBe('17');
  });

  it('pauses and resumes', async () => {
    const put = vi.spyOn(api, 'put').mockResolvedValue({});
    await renderClock(liveGame());
    fireEvent.click(screen.getByRole('button', { name: 'Start klokken' }));
    advance(5000);
    fireEvent.click(screen.getByRole('button', { name: 'Pause' }));
    await act(async () => { await Promise.resolve(); });
    expect(put).toHaveBeenLastCalledWith('/api/games/17/clock', expect.objectContaining({ running: null, paused: 'WHITE', whiteMs: 295_000 }), NO_WAIT);
    advance(60_000);
    expect(screen.getByRole('button', { name: /Kari.*4:55/ })).toBeInTheDocument();
    fireEvent.click(screen.getByRole('button', { name: 'Fortsett' }));
    advance(1000);
    expect(screen.getByRole('button', { name: /Kari.*4:54/ })).toBeInTheDocument();
  });

  it('keeps the newest state and sends it again when the network was down', async () => {
    const put = vi.spyOn(api, 'put')
      .mockRejectedValueOnce(new ApiError(0, 'CHESS-CLIENT-001', 'Får ikke kontakt', null))
      .mockResolvedValue({});
    await renderClock(liveGame());
    fireEvent.click(screen.getByRole('button', { name: /Ola/ }));
    await act(async () => { await Promise.resolve(); await Promise.resolve(); });
    expect(screen.getByText(/Ikke lagret ennå/)).toBeInTheDocument();
    advance(3000);
    await act(async () => { await Promise.resolve(); await Promise.resolve(); });
    expect(put).toHaveBeenCalledTimes(2);
    // The resend counts as a newer state, so a slow copy of the first send cannot overwrite it.
    expect(put).toHaveBeenLastCalledWith('/api/games/17/clock', expect.objectContaining({ sequence: 2 }), NO_WAIT);
    expect(screen.queryByText(/Ikke lagret ennå/)).toBeNull();
  });

  it('sends the time as it is when the resend goes out, not as it was at the press', async () => {
    const put = vi.spyOn(api, 'put')
      .mockRejectedValueOnce(new ApiError(0, 'CHESS-CLIENT-001', 'Får ikke kontakt', null))
      .mockResolvedValue({});
    await renderClock(liveGame());
    fireEvent.click(screen.getByRole('button', { name: /Ola/ }));       // Black starts White's clock at 5:00
    await flush();
    advance(2500);                                                     // the resend goes out after 2 s
    await flush();
    expect(put).toHaveBeenCalledTimes(2);
    expect((put.mock.calls[1][1] as { whiteMs: number }).whiteMs).toBe(298_000);
  });

  it('clears the warning when the server already had the resent state', async () => {
    vi.spyOn(api, 'put')
      .mockRejectedValueOnce(new ApiError(0, 'CHESS-CLIENT-001', 'Får ikke kontakt', null))   // the answer was lost
      .mockRejectedValueOnce(new ApiError(409, 'CHESS-GAME-005', 'Klokken har allerede en nyere stilling.', null));
    await renderClock(liveGame());
    fireEvent.click(screen.getByRole('button', { name: /Ola/ }));
    await flush();
    expect(screen.getByText(/Ikke lagret ennå/)).toBeInTheDocument();
    advance(2500);
    await flush();
    expect(screen.queryByText(/Ikke lagret ennå/)).toBeNull();
  });

  it('warns while a send is taking long, and calms down when it arrives', async () => {
    let arrive: (value: unknown) => void = () => {};
    vi.spyOn(api, 'put').mockImplementation(() => new Promise<unknown>((resolve) => { arrive = resolve; }) as Promise<never>);
    await renderClock(liveGame());
    fireEvent.click(screen.getByRole('button', { name: /Ola/ }));
    await flush();
    expect(screen.queryByText(/Ikke lagret ennå/)).toBeNull();
    advance(1500);
    expect(screen.getByText(/Ikke lagret ennå/)).toBeInTheDocument();
    await act(async () => { arrive({}); });
    await flush();
    expect(screen.queryByText(/Ikke lagret ennå/)).toBeNull();
  });

  it('flags the player who runs out of time and offers to register the result', async () => {
    vi.spyOn(api, 'put').mockResolvedValue({});
    const post = vi.spyOn(api, 'post').mockResolvedValue(liveGame({ status: 'PENDING', result: 'BLACK_WIN' }));
    await renderClock(liveGame({ timeControl: '1+0' }));
    fireEvent.click(screen.getByRole('button', { name: 'Start klokken' }));
    advance(61_000);
    expect(screen.getByText(/Tiden er ute for Kari/)).toBeInTheDocument();
    fireEvent.click(screen.getByRole('button', { name: 'Registrer: Ola vant på tid' }));
    await act(async () => { await Promise.resolve(); await Promise.resolve(); });
    expect(post).toHaveBeenCalledWith('/api/games/17/finish', { result: 'BLACK_WIN', termination: 'TIMEOUT' });
    await act(async () => { await Promise.resolve(); });
    expect(screen.getByText('Partisiden')).toBeInTheDocument();
    expect(localStorage.getItem(SAVED)).toBeNull();
  });

  it('gives White more time in armageddon (5/4): 5:00 against 4:00', async () => {
    const put = vi.spyOn(api, 'put').mockResolvedValue({});
    await renderClock(liveGame({ timeControl: '5/4' }));
    expect(screen.getByText('5:00')).toBeInTheDocument();
    expect(screen.getByText('4:00')).toBeInTheDocument();
    fireEvent.click(screen.getByRole('button', { name: 'Start klokken' }));
    advance(10_000);
    await act(async () => { await Promise.resolve(); });
    expect(put).toHaveBeenCalledWith('/api/games/17/clock', expect.objectContaining({ whiteMs: 300_000, blackMs: 240_000 }),
      expect.anything());
  });

  it('picks up a clock that was already running, for example after a reload', async () => {
    await renderClock(liveGame({ clock: { initialMs: 300_000, incrementMs: 3000, whiteMs: 200_000, blackMs: 250_000, running: 'BLACK',
      sequence: 9, updatedAt: '2026-12-24T18:00:00.000Z', serverNow: '2026-12-24T18:00:10.000Z' } }));
    expect(screen.getByRole('button', { name: /Ola.*4:00/ })).toBeInTheDocument();
    expect(screen.getByRole('button', { name: /Kari.*3:20/ })).toBeInTheDocument();
  });

  it('can carry on after a reload during a pause', async () => {
    const put = vi.spyOn(api, 'put').mockResolvedValue({});
    await renderClock(liveGame({ clock: { initialMs: 300_000, incrementMs: 3000, whiteMs: 200_000, blackMs: 250_000, running: null,
      paused: 'BLACK', sequence: 9, updatedAt: '2026-12-24T17:00:00.000Z', serverNow: '2026-12-24T17:05:00.000Z' } }));
    fireEvent.click(screen.getByRole('button', { name: 'Fortsett' }));
    await flush();
    expect(put).toHaveBeenLastCalledWith('/api/games/17/clock', expect.objectContaining({ running: 'BLACK', sequence: 10 }), NO_WAIT);
    advance(10_000);
    expect(screen.getByRole('button', { name: /Ola.*4:00/ })).toBeInTheDocument();
  });

  it('lets the player who just moved restart a stopped clock that does not say whose turn it is', async () => {
    const put = vi.spyOn(api, 'put').mockResolvedValue({});
    await renderClock(liveGame({ clock: { initialMs: 300_000, incrementMs: 3000, whiteMs: 200_000, blackMs: 250_000, running: null,
      sequence: 9, updatedAt: '2026-12-24T17:00:00.000Z', serverNow: '2026-12-24T17:05:00.000Z' } }));
    expect(screen.queryByRole('button', { name: 'Fortsett' })).toBeNull();
    expect(screen.getByText(/trykker på sin side/)).toBeInTheDocument();
    fireEvent.click(screen.getByRole('button', { name: /Kari/ }));     // White has just moved
    await flush();
    expect(put).toHaveBeenLastCalledWith('/api/games/17/clock', expect.objectContaining({ running: 'BLACK', sequence: 10 }), NO_WAIT);
  });

  it('keeps presses the server never got through a reload, and sends them', async () => {
    const put = vi.spyOn(api, 'put').mockRejectedValue(new ApiError(0, 'CHESS-CLIENT-001', 'Får ikke kontakt', null));
    const first = await renderClock(liveGame());
    fireEvent.click(screen.getByRole('button', { name: /Ola/ }));
    advance(10_000);
    fireEvent.click(screen.getByRole('button', { name: /Kari/ }));      // White: 4:50 + 3 s
    await flush();
    first.unmount();
    put.mockReset().mockResolvedValue({});
    advance(4000);                                                     // Black has been thinking all along
    await renderClock(liveGame());                                    // the server never heard of the clock
    expect(screen.getByRole('button', { name: /Kari.*4:53/ })).toBeInTheDocument();
    expect(screen.getByRole('button', { name: /Ola.*4:56/ })).toBeInTheDocument();
    await flush();
    expect(put).toHaveBeenCalledWith('/api/games/17/clock', expect.objectContaining({ running: 'BLACK', whiteMs: 293_000 }), NO_WAIT);
  });

  it('prefers the server when another phone has run the clock since', async () => {
    localStorage.setItem(SAVED, JSON.stringify({ playedAt: liveGame().playedAt, state: { initialMs: 300_000, incrementMs: 3000, whiteMs: 280_000,
      blackMs: 300_000, running: 'WHITE', since: Date.now(), paused: null, flagged: null, started: true, sequence: 3 } }));
    await renderClock(liveGame({ clock: { initialMs: 300_000, incrementMs: 3000, whiteMs: 200_000, blackMs: 250_000, running: null, paused: 'WHITE',
      sequence: 9, updatedAt: '2026-12-24T18:00:00.000Z', serverNow: '2026-12-24T18:00:00.000Z' } }));
    expect(screen.getByRole('button', { name: /Kari.*3:20/ })).toBeInTheDocument();
  });

  it('ignores a copy saved before the game was started over (a tournament game played again)', async () => {
    localStorage.setItem(SAVED, JSON.stringify({ playedAt: '2026-12-20T10:00:00Z', state: { initialMs: 300_000, incrementMs: 3000, whiteMs: 10_000,
      blackMs: 20_000, running: 'WHITE', since: Date.now(), paused: null, flagged: null, started: true, sequence: 40 } }));
    await renderClock(liveGame({ playedAt: '2026-12-24T17:55:00Z' }));
    expect(screen.getByRole('button', { name: /Kari.*5:00/ })).toBeInTheDocument();
    expect(screen.getByText(/Svart trykker for å starte/)).toBeInTheDocument();
  });

  it('forgets its saved copy once the game is over', async () => {
    localStorage.setItem(SAVED, '{}');
    await renderClock(makeGame());
    expect(localStorage.getItem(SAVED)).toBeNull();
  });

  it('asks again to keep the screen on when the player comes back to the clock', async () => {
    const request = vi.fn(async () => ({ release: async () => {} }));
    Object.defineProperty(navigator, 'wakeLock', { value: { request }, configurable: true });
    await renderClock(liveGame());
    await flush();
    expect(request).toHaveBeenCalledTimes(1);
    // The player glances at a message; the browser drops the lock. Back on the clock page:
    Object.defineProperty(document, 'visibilityState', { value: 'hidden', configurable: true });
    act(() => { document.dispatchEvent(new Event('visibilitychange')); });
    Object.defineProperty(document, 'visibilityState', { value: 'visible', configurable: true });
    act(() => { document.dispatchEvent(new Event('visibilitychange')); });
    await flush();
    expect(request).toHaveBeenCalledTimes(2);
  });

  it('explains when the game has no clock', async () => {
    await renderClock(liveGame({ timeControl: undefined }));
    expect(screen.getByText(/har ingen tidskontroll/)).toBeInTheDocument();
    await renderClock(makeGame());
    expect(screen.getAllByText(/ikke i gang/).length).toBeGreaterThan(0);
  });

  it('can turn the board around so each player has their own half', async () => {
    await renderClock(liveGame());
    const before = screen.getAllByRole('button', { name: /Kari|Ola/ }).map((b) => b.getAttribute('aria-label'));
    fireEvent.click(screen.getByRole('button', { name: 'Bytt side' }));
    const after = screen.getAllByRole('button', { name: /Kari|Ola/ }).map((b) => b.getAttribute('aria-label'));
    expect(after).toEqual([...before].reverse());
  });
});
