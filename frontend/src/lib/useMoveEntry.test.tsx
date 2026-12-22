import { act, renderHook } from '@testing-library/react';
import { useState } from 'react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { makeGame, playMoves } from '../test/fixtures';
import { api, ApiError } from './api';
import { START_FEN } from './chess';
import type { Game } from './types';
import { useMoveEntry } from './useMoveEntry';

const live = (...sans: string[]): Game => {
  const moves = playMoves(...sans);
  return makeGame({ status: 'LIVE', result: undefined, termination: undefined, moves, plyCount: moves.length, currentFen: moves.at(-1)?.fen ?? START_FEN });
};

/** A server whose answers the test decides, one request at a time. */
function slowServer() {
  const waiting: { path: string; body: unknown; answer: (value: unknown) => void; refuse: (error: ApiError) => void }[] = [];
  vi.spyOn(api, 'post').mockImplementation((path, body) => new Promise<unknown>((answer, refuse) => waiting.push({ path, body, answer, refuse })) as Promise<never>);
  return waiting;
}

function entry(start: Game) {
  const reload = vi.fn();
  const view = renderHook(() => {
    const [server, setServer] = useState(start);
    return { ...useMoveEntry(server, setServer, reload), setServer };
  });
  const sans = () => view.result.current.game.moves.map((m) => m.san).join(' ');
  return { ...view, reload, sans, now: () => view.result.current };
}

beforeEach(() => vi.useFakeTimers());
afterEach(() => { vi.useRealTimers(); vi.restoreAllMocks(); });

describe('entering moves', () => {
  it('shows the move at once, before the server has answered', async () => {
    const server = slowServer();
    const { now, sans } = entry(live());
    act(() => { expect(now().play('e2e4')).toBe(true); });
    expect(sans()).toBe('e4');
    expect(now().game.currentFen).toBe(playMoves('e4')[0].fen);
    expect(now().game.plyCount).toBe(1);
    expect(now().saving).toBe(true);
    await act(async () => {});
    expect(server[0]).toMatchObject({ path: '/api/games/17/moves', body: { move: 'e2e4', expectedPly: 0 } });
  });

  it('takes several moves while the first is on its way, and sends them one by one in order', async () => {
    const server = slowServer();
    const { now, sans } = entry(live());
    act(() => { now().play('e2e4'); });
    act(() => { now().play('e7e5'); now().play('g1f3'); });
    expect(sans()).toBe('e4 e5 Nf3');
    await act(async () => {});
    expect(server).toHaveLength(1);
    await act(async () => server[0].answer({}));
    expect(server).toHaveLength(2);
    expect(server[1].body).toEqual({ move: 'e7e5', expectedPly: 1 });
    await act(async () => server[1].answer({}));
    await act(async () => server[2].answer({}));
    expect(now().saving).toBe(false);
    expect(sans()).toBe('e4 e5 Nf3');
  });

  it('is not thrown back by an update from before its own moves', async () => {
    const server = slowServer();
    const { now, sans } = entry(live());
    act(() => { now().play('e2e4'); now().play('e7e5'); });
    await act(async () => {});
    await act(async () => server[0].answer({}));
    await act(async () => server[1].answer({}));
    act(() => now().setServer(live('e4')));   // the first move's update, arriving late
    expect(sans()).toBe('e4 e5');
    act(() => now().setServer(live('e4', 'e5')));
    expect(sans()).toBe('e4 e5');
    act(() => now().setServer(live('e4', 'e5', 'd4')));   // someone else goes on
    expect(sans()).toBe('e4 e5 d4');
  });

  it('refuses an illegal move, and any move when the game is over', () => {
    const server = slowServer();
    const { now } = entry(live());
    act(() => { expect(now().play('e2e5')).toBe(false); });
    act(() => now().setServer({ ...live('e4'), status: 'FINISHED' }));
    act(() => { expect(now().play('e7e5')).toBe(false); });
    expect(server).toHaveLength(0);
  });

  it('drops the refused move and everything after it, says why, and asks for the game again', async () => {
    const server = slowServer();
    const { now, sans, reload } = entry(live());
    act(() => { now().play('e2e4'); now().play('e7e5'); });
    await act(async () => {});
    await act(async () => server[0].refuse(new ApiError(409, 'CHESS-GAME-005', 'Noen andre var først.', null)));
    expect(server).toHaveLength(1);   // the second is never sent
    expect(sans()).toBe('');
    expect(now().error?.code).toBe('CHESS-GAME-005');
    expect(reload).toHaveBeenCalledTimes(1);
    // And it goes on working afterwards.
    act(() => { now().play('d2d4'); });
    await act(async () => {});
    expect(now().error).toBeNull();
    expect(server[1].body).toEqual({ move: 'd2d4', expectedPly: 0 });
  });

  it('fetches the game when no live update comes to confirm the moves', async () => {
    const server = slowServer();
    const { now, reload } = entry(live());
    act(() => { now().play('e2e4'); });
    await act(async () => {});
    await act(async () => server[0].answer({}));
    expect(reload).not.toHaveBeenCalled();
    await act(async () => { vi.advanceTimersByTime(3000); });
    expect(reload).toHaveBeenCalledTimes(1);
  });

  it('fetches the finished game when a move ends it', async () => {
    const server = slowServer();
    const over = { ...live('f3', 'e5', 'g4', 'Qh4#'), status: 'PENDING' as const, result: 'BLACK_WIN' as const };
    const get = vi.spyOn(api, 'get').mockResolvedValue(over as never);
    const { now } = entry(live('f3', 'e5', 'g4'));
    act(() => { now().play('d8h4'); });
    await act(async () => {});
    await act(async () => server[0].answer({ gameOver: true }));
    expect(get).toHaveBeenCalledWith('/api/games/17');
    expect(now().game.status).toBe('PENDING');
  });
});

describe('taking back', () => {
  it('takes the move off the board at once and shows the server’s game afterwards', async () => {
    const server = slowServer();
    const { now, sans } = entry(live('e4', 'e5'));
    act(() => now().undo());
    expect(sans()).toBe('e4');
    await act(async () => {});
    expect(server[0]).toMatchObject({ path: '/api/games/17/moves/undo', body: { expectedPly: 2 } });
    await act(async () => server[0].answer(live('e4')));
    expect(sans()).toBe('e4');
    act(() => { now().play('c7c5'); });
    expect(sans()).toBe('e4 c5');
  });

  it('waits its turn behind a move that is still being sent', async () => {
    const server = slowServer();
    const { now, sans } = entry(live());
    act(() => { now().play('e2e4'); });
    act(() => now().undo());
    expect(sans()).toBe('');
    expect(now().game.currentFen).toBe(START_FEN);
    await act(async () => {});
    expect(server).toHaveLength(1);
    await act(async () => server[0].answer({}));
    expect(server[1]).toMatchObject({ path: '/api/games/17/moves/undo', body: { expectedPly: 1 } });
  });

  it('does nothing before the first move', () => {
    const server = slowServer();
    const { now } = entry(live());
    act(() => now().undo());
    expect(server).toHaveLength(0);
  });
});
