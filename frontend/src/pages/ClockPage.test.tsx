import { act, fireEvent, render, screen } from '@testing-library/react';
import { MemoryRouter, Route, Routes } from 'react-router';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { api, ApiError } from '../lib/api';
import type { Game } from '../lib/types';
import { DialogHost, ToastHost } from '../components/Dialogs';
import { makeGame } from '../test/fixtures';
import { emit, resync } from '../test/liveMock';
import ClockPage from './ClockPage';

vi.mock('../lib/live', () => import('../test/liveMock'));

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
      <DialogHost />
      <ToastHost />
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
    expect(screen.getByText(/Trykk hvor som helst for å starte/)).toBeInTheDocument();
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
    expect(screen.getAllByText('Trykk her hvis du nettopp trakk')).toHaveLength(2);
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
    expect(screen.getByText(/Trykk hvor som helst for å starte/)).toBeInTheDocument();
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
    await renderClock(makeGame({ status: 'SCHEDULED' }));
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

const half = (name: string) => screen.getByRole('button', { name: new RegExp(`^${name},`) });
const running = () => ['Kari', 'Ola'].find((name) => half(name).getAttribute('aria-label')!.includes('klokken går'));

describe('a finger on the clock', () => {
  beforeEach(() => { vi.spyOn(api, 'put').mockResolvedValue({}); });

  it('counts the moment it lands, also when it slides or another finger is down so the browser never makes a click of it', async () => {
    await renderClock(liveGame());
    fireEvent.pointerDown(half('Ola'), { pointerType: 'touch', pointerId: 1 });
    expect(running()).toBe('Kari');
    advance(1000);
    fireEvent.pointerDown(half('Kari'), { pointerType: 'touch', pointerId: 2 });   // no pointerup, no click
    expect(running()).toBe('Ola');
    advance(1000);
    fireEvent.pointerDown(half('Ola'), { pointerType: 'touch', pointerId: 3 });
    expect(running()).toBe('Kari');
  });

  it('is one press, not two, when the browser does send a click afterwards', async () => {
    await renderClock(liveGame());
    fireEvent.click(screen.getByRole('button', { name: 'Start klokken' }));
    fireEvent.click(screen.getByRole('button', { name: 'Pause' }));
    advance(1000);
    // A press on Kari's half carries on from the pause; its click must not also end her turn.
    fireEvent.pointerDown(half('Kari'), { pointerType: 'touch' });
    advance(600);
    fireEvent.click(half('Kari'), { detail: 1 });
    expect(running()).toBe('Kari');
  });

  it('does not count the edge of a hand as a second press', async () => {
    await renderClock(liveGame());
    fireEvent.pointerDown(half('Kari'), { pointerType: 'touch', pointerId: 1 });   // starts White's clock
    advance(100);
    fireEvent.pointerDown(half('Kari'), { pointerType: 'touch', pointerId: 2 });
    expect(running()).toBe('Kari');
    advance(400);
    fireEvent.pointerDown(half('Kari'), { pointerType: 'touch', pointerId: 3 });
    expect(running()).toBe('Ola');
  });

  it('ignores the right mouse button, and opens no menu on a long press', async () => {
    await renderClock(liveGame());
    fireEvent.pointerDown(half('Kari'), { pointerType: 'mouse', button: 2 });
    expect(running()).toBeUndefined();
    expect(fireEvent.contextMenu(half('Kari'))).toBe(false);
  });

  it('starts from either half, and says so on both', async () => {
    await renderClock(liveGame());
    expect(screen.getAllByText('Trykk for å starte')).toHaveLength(2);
    fireEvent.pointerDown(half('Kari'));
    expect(running()).toBe('Kari');
    expect(screen.getByText('Trykk når du har trukket')).toBeInTheDocument();
  });

  it('says whose turn it is when the wrong half is pressed, and buzzes only for a press that counts', async () => {
    const vibrate = vi.fn();
    Object.defineProperty(navigator, 'vibrate', { value: vibrate, configurable: true });
    await renderClock(liveGame());
    fireEvent.pointerDown(half('Ola'));
    expect(vibrate).toHaveBeenCalledTimes(1);
    advance(1000);
    fireEvent.pointerDown(half('Ola'));
    expect(vibrate).toHaveBeenCalledTimes(1);
    expect(running()).toBe('Kari');
    expect(screen.getByRole('status')).toHaveTextContent('Det er Kari sin tur');
    advance(3000);
    expect(screen.getByRole('status')).not.toHaveTextContent('sin tur');
    Reflect.deleteProperty(navigator, 'vibrate');
  });

  it('carries on from a pause with a press anywhere', async () => {
    await renderClock(liveGame());
    fireEvent.pointerDown(half('Ola'));
    advance(5000);
    fireEvent.click(screen.getByRole('button', { name: 'Pause' }));
    advance(60_000);
    expect(screen.getAllByText('Pause. Trykk for å fortsette')).toHaveLength(2);
    fireEvent.pointerDown(half('Ola'));
    expect(running()).toBe('Kari');
    expect(half('Kari')).toHaveAccessibleName(/4:55/);
  });

  it('can take back a press made by mistake', async () => {
    await renderClock(liveGame());
    fireEvent.pointerDown(half('Ola'));
    expect(screen.getByRole('button', { name: 'Angre trykket' })).toBeDisabled();
    advance(10_000);
    fireEvent.pointerDown(half('Kari'));
    advance(4000);
    fireEvent.click(screen.getByRole('button', { name: 'Angre trykket' }));
    expect(running()).toBe('Kari');
    expect(half('Kari')).toHaveAccessibleName(/4:46/);
    expect(half('Ola')).toHaveAccessibleName(/5:00/);
    expect(screen.getByRole('button', { name: 'Angre trykket' })).toBeDisabled();
  });
});

describe('ending the game from the clock', () => {
  it('stops the clock, asks who won and goes to the game', async () => {
    const put = vi.spyOn(api, 'put').mockResolvedValue({});
    const post = vi.spyOn(api, 'post').mockResolvedValue(liveGame({ status: 'PENDING', result: 'WHITE_WIN' }));
    await renderClock(liveGame());
    fireEvent.pointerDown(half('Ola'));
    advance(5000);
    fireEvent.click(screen.getByRole('button', { name: 'Ferdig' }));
    await flush();
    expect(put).toHaveBeenLastCalledWith('/api/games/17/clock', expect.objectContaining({ running: null, paused: 'WHITE' }), NO_WAIT);
    expect(screen.getByRole('dialog', { name: 'Hvem vant?' })).toBeInTheDocument();
    fireEvent.click(screen.getByLabelText('Hvit vant'));
    fireEvent.click(screen.getByLabelText('Sjakkmatt'));
    fireEvent.click(screen.getByRole('button', { name: 'Registrer resultatet' }));
    await flush();
    expect(post).toHaveBeenCalledWith('/api/games/17/finish', { result: 'WHITE_WIN', termination: 'CHECKMATE' });
    expect(screen.getByText('Partisiden')).toBeInTheDocument();
    expect(localStorage.getItem(SAVED)).toBeNull();
  });

  it('carries on where it was when they play on after all', async () => {
    vi.spyOn(api, 'put').mockResolvedValue({});
    await renderClock(liveGame());
    fireEvent.pointerDown(half('Ola'));
    advance(5000);
    fireEvent.click(screen.getByRole('button', { name: 'Ferdig' }));
    advance(20_000);
    fireEvent.click(screen.getByRole('button', { name: 'Spill videre' }));
    expect(running()).toBe('Kari');
    expect(half('Kari')).toHaveAccessibleName(/4:55/);
  });

  it('does not close again when "Ferdig" is tapped twice, but does on a later tap beside it', async () => {
    vi.spyOn(api, 'put').mockResolvedValue({});
    await renderClock(liveGame());
    fireEvent.pointerDown(half('Ola'));
    fireEvent.click(screen.getByRole('button', { name: 'Ferdig' }));
    advance(150);
    fireEvent.click(screen.getByTestId('veil'));
    expect(screen.getByRole('dialog')).toBeInTheDocument();
    advance(1000);
    fireEvent.click(screen.getByTestId('veil'));
    expect(screen.queryByRole('dialog')).toBeNull();
    expect(running()).toBe('Kari');
  });

  it('can register something else than the flag when the time is up', async () => {
    vi.spyOn(api, 'put').mockResolvedValue({});
    await renderClock(liveGame({ timeControl: '1+0' }));
    fireEvent.pointerDown(half('Ola'));
    advance(61_000);
    fireEvent.click(screen.getByRole('button', { name: 'Et annet resultat' }));
    expect(screen.getByRole('dialog', { name: 'Hvem vant?' })).toBeInTheDocument();
  });
});

describe('a clock that is not alone', () => {
  const clock = (extra: object) => ({ initialMs: 300_000, incrementMs: 3000, whiteMs: 200_000, blackMs: 250_000, running: 'BLACK' as const,
    sequence: 9, updatedAt: '2026-12-24T18:00:00.000Z', serverNow: '2026-12-24T18:00:00.000Z', ...extra });

  it('follows a second phone on the same game', async () => {
    await renderClock(liveGame({ clock: clock({}) }));
    act(() => emit('/topic/games/17', { type: 'game', game: liveGame({ clock: clock({ running: 'WHITE', blackMs: 240_000, sequence: 10 }) }) }));
    expect(running()).toBe('Kari');
    expect(half('Ola')).toHaveAccessibleName(/4:00/);
  });

  it('does not let its own echo from the server undo a newer press', async () => {
    vi.spyOn(api, 'put').mockResolvedValue({});
    await renderClock(liveGame({ clock: clock({}) }));
    fireEvent.pointerDown(half('Ola'));
    act(() => emit('/topic/games/17', { type: 'game', game: liveGame({ clock: clock({}) }) }));
    expect(running()).toBe('Kari');
  });

  it('stops when the game is registered as over somewhere else', async () => {
    await renderClock(liveGame({ clock: clock({}) }));
    act(() => emit('/topic/games/17', { type: 'game', game: liveGame({ status: 'PENDING', result: 'DRAW' }) }));
    expect(screen.getByText(/Partiet er ferdig/)).toBeInTheDocument();
    expect(screen.getByRole('link', { name: 'Til partiet' })).toHaveAttribute('href', '/matches/17');
  });

  it('keeps going when the connection drops while it is running', async () => {
    await renderClock(liveGame({ clock: clock({}) }));
    vi.spyOn(api, 'get').mockRejectedValue(new ApiError(0, 'CHESS-CLIENT-001', 'Får ikke kontakt', null));
    act(() => resync());
    expect(running()).toBe('Ola');
    await flush();
    expect(running()).toBe('Ola');
    expect(screen.queryByText('Får ikke kontakt')).toBeNull();
  });
});
