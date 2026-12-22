import { useCallback, useEffect, useRef, useState } from 'react';
import { api, ApiError } from './api';
import { START_FEN, uciLineToSan } from './chess';
import { playSound, soundOf } from './sound';
import type { Game, Move, MoveResponse } from './types';

/**
 * How long moves the server has accepted stay on the board without being seen in the game it sends out.
 * If the live update never comes (no socket), the game is fetched instead.
 */
const SETTLE_MS = 2500;

const isStartOf = (moves: Move[], longer: Move[]) =>
  moves.length <= longer.length && moves.every((move, i) => longer[i].uci === move.uci);

/**
 * Entering moves without waiting for the server. The move is on the board at once; it is sent in the
 * background, one at a time and in order, so several can be entered faster than the network carries them.
 *
 * {@code game} is what to show: the server's game with this phone's own moves on top. If the server refuses
 * one, everything after it is dropped too and the page is told to load the game again.
 */
export function useMoveEntry(server: Game, onChange: (game: Game) => void, reload: () => void) {
  /** The moves as this phone sees them, while they are ahead of (or behind) what the server has sent out. */
  const [mine, setMine] = useState<Move[] | null>(null);
  const [sending, setSending] = useState(0);
  const [error, setError] = useState<ApiError | null>(null);
  const queue = useRef<Promise<void>>(Promise.resolve());
  const inFlight = useRef(0);
  /** Raised when a change is refused, so what was queued behind it is not sent. */
  const generation = useRef(0);
  const latest = useRef({ server, onChange, reload });
  latest.current = { server, onChange, reload };

  // The server has caught up, or the game is over: its version counts from here.
  const caughtUp = mine !== null && (server.status !== 'LIVE' || (sending === 0 && isStartOf(mine, server.moves)));
  const moves = mine === null || caughtUp ? server.moves : mine;
  const shown = useRef(moves);
  shown.current = moves;
  useEffect(() => {
    if (caughtUp) setMine(null);
  }, [caughtUp]);

  // Accepted but never heard back: ask.
  useEffect(() => {
    if (mine === null || sending > 0) return;
    const timer = setTimeout(() => {
      latest.current.reload();
      setMine(null);
    }, SETTLE_MS);
    return () => clearTimeout(timer);
  }, [mine, sending]);

  const enqueue = useCallback((next: Move[], work: () => Promise<void>) => {
    const turn = generation.current;
    shown.current = next;
    setMine(next);
    setError(null);
    setSending(++inFlight.current);
    queue.current = queue.current.then(async () => {
      try {
        if (turn === generation.current) await work();
      } catch (e) {
        generation.current++;
        setError(e as ApiError);
        setMine(null);
        latest.current.reload();
      } finally {
        setSending(--inFlight.current);
      }
    });
  }, []);

  const fen = moves.at(-1)?.fen ?? server.initialFen ?? (server.moves.length === 0 ? server.currentFen : undefined) ?? START_FEN;

  /** Puts a legal move on the board and sends it. False when the move is not legal here. */
  const play = useCallback((uci: string): boolean => {
    const before = shown.current;
    const { server: now } = latest.current;
    const from = before.at(-1)?.fen ?? now.initialFen ?? (now.moves.length === 0 ? now.currentFen : undefined) ?? START_FEN;
    const [played] = uciLineToSan(from, [uci], 1);
    if (!played || now.status !== 'LIVE') return false;
    playSound(soundOf(played.san));
    const move: Move = { ply: before.length + 1, san: played.san, uci: played.uci, fen: played.fen };
    enqueue([...before, move], async () => {
      const answer = await api.post<MoveResponse>(`/api/games/${now.id}/moves`, { move: uci, expectedPly: before.length });
      // Checkmate and stalemate end the game: that changes far more than the board.
      if (answer?.gameOver) latest.current.onChange(await api.get<Game>(`/api/games/${now.id}`));
    });
    return true;
  }, [enqueue]);

  const undo = useCallback(() => {
    const before = shown.current;
    const { server: now } = latest.current;
    if (before.length === 0 || now.status !== 'LIVE') return;
    playSound('move');
    enqueue(before.slice(0, -1), async () => {
      const game = await api.post<Game>(`/api/games/${now.id}/moves/undo`, { expectedPly: before.length });
      latest.current.onChange(game);
      if (inFlight.current === 1) setMine(null);
    });
  }, [enqueue]);

  const game: Game = moves === server.moves ? server : { ...server, moves, plyCount: moves.length, currentFen: fen };
  return { game, play, undo, error, saving: sending > 0 };
}
