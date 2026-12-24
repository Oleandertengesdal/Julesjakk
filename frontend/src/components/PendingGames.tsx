import { useState } from 'react';
import { Link } from 'react-router';
import { api, ApiError } from '../lib/api';
import { promptDialog, toast } from '../lib/dialogs';
import { pendingGamesChanged } from '../lib/pending';
import { CATEGORY_LABEL, formatDateTime, resultMark } from '../lib/format';
import type { Game } from '../lib/types';
import { Button, ErrorNotice, PlayerBadge } from './ui';

/** Results waiting for confirmation, with confirm and reject in place. */
export function PendingGames({ games, onChange, showReporter = false }: { games: Game[]; onChange: () => void; showReporter?: boolean }) {
  const [error, setError] = useState<ApiError | null>(null);
  const [busy, setBusy] = useState<number | null>(null);

  async function act(game: Game, action: 'confirm' | 'reject') {
    let body: object = {};
    if (action === 'reject') {
      const reason = await promptDialog({ title: 'Avvise resultatet?', input: { label: 'Hva er feil? (valgfritt)' }, action: 'Avvis', danger: true });
      if (reason === null) return; // Cancel: keep the result as it is.
      body = { reason: reason || undefined };
    }
    setBusy(game.id);
    setError(null);
    try {
      await api.post(`/api/games/${game.id}/${action}`, body);
      pendingGamesChanged();
      onChange();
      toast(action === 'confirm' ? 'Resultatet er bekreftet' : 'Resultatet er avvist');
    } catch (e) {
      setError(e as ApiError);
    } finally {
      setBusy(null);
    }
  }

  return (
    <div className="flex flex-col gap-3">
      <ErrorNotice error={error} />
      <ul className="flex flex-col gap-3">
        {games.map((game) => (
          <li key={game.id} className="well flex flex-wrap items-center gap-x-5 gap-y-3 p-4">
            <Link viewTransition to={`/matches/${game.id}`} className="min-w-0 flex-1 basis-64 hover:underline">
              <span className="flex items-center gap-2.5 text-lg font-bold">
                <PlayerBadge player={game.white} size="sm" />{game.white.displayName}
                <span className="whitespace-nowrap font-display text-2xl">{resultMark(game.result)}</span>
                <PlayerBadge player={game.black} size="sm" />{game.black.displayName}
              </span>
              <span className="block text-sm text-sage">
                {CATEGORY_LABEL[game.category]}, {formatDateTime(game.playedAt)}
                {showReporter && game.registeredBy ? `, registrert av ${game.registeredBy.displayName}` : ''}
              </span>
            </Link>
            <div className="flex gap-2.5">
              <Button variant="primary" disabled={busy === game.id} onClick={() => act(game, 'confirm')}>Bekreft</Button>
              <Button variant="quiet" disabled={busy === game.id} onClick={() => act(game, 'reject')}>Avvis</Button>
            </div>
          </li>
        ))}
      </ul>
    </div>
  );
}
