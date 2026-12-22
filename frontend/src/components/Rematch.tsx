import { useState } from 'react';
import { useNavigate } from 'react-router';
import { api, ApiError } from '../lib/api';
import { wasClockPhone } from '../lib/clockPhone';
import type { Game } from '../lib/types';
import { Button, ErrorNotice } from './ui';

/** Whether these two can simply play again: a game over the board, over, and not part of a tournament. */
export function canRematch(game: Game): boolean {
  return (game.status === 'FINISHED' || game.status === 'PENDING') && game.tournamentPairingId == null
    && (game.source === 'OTB' || game.source === 'LIVE_ENTRY');
}

/**
 * "Omkamp": the same players and time with the colours swapped. Both may press it; the server gives them
 * the same game. The phone that was the chess clock goes straight to the new clock, any other to the board.
 */
export function Rematch({ game }: { game: Game }) {
  const navigate = useNavigate();
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<ApiError | null>(null);

  async function start() {
    setBusy(true);
    setError(null);
    try {
      const next = await api.post<Game>(`/api/games/${game.id}/rematch`, {});
      navigate(next.timeControl && wasClockPhone(game.id) ? `/matches/${next.id}/klokke` : `/matches/${next.id}`);
    } catch (e) {
      setError(e as ApiError);
    } finally {
      setBusy(false);
    }
  }

  return (
    <section aria-label="Omkamp" className="flex flex-col items-center gap-2 text-center">
      <Button variant="primary" disabled={busy} onClick={() => void start()}>Omkamp</Button>
      <p className="text-slate">{game.timeControl ? 'Samme tid' : 'Samme spillere'}, byttede farger: {game.black.displayName} får hvit.</p>
      <ErrorNotice error={error} />
    </section>
  );
}
