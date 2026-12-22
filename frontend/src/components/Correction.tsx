import { useState } from 'react';
import { api, ApiError } from '../lib/api';
import { confirmDialog } from '../lib/dialogs';
import { formatDateTime } from '../lib/format';
import type { Game, GameResult } from '../lib/types';
import { ResultPicker } from './ResultPicker';
import { Button, ErrorNotice, TextArea } from './ui';

/** Tells everyone that an admin changed or annulled the game after it was confirmed, and why. */
export function CorrectionNote({ game }: { game: Game }) {
  if (!game.correction) return null;
  const { by, at, reason } = game.correction;
  const annulled = game.status === 'ANNULLED';
  return (
    <p className={`mx-auto mt-3 max-w-prose well px-4 py-2 text-sm ${annulled ? 'text-coral' : ''}`}>
      <span className="font-semibold">
        {annulled ? `Annullert av ${by.displayName}` : `Resultatet ble rettet av ${by.displayName}`}
      </span>
      {' '}{formatDateTime(at)}: {reason}
      {annulled && <span className="block text-sage">Partiet teller ikke i rating, turneringer eller statistikk.</span>}
    </p>
  );
}

/**
 * Admin tool on a confirmed game: change the result or annul the game. The server replays every
 * rating in the category, so later games and other players are put right as well.
 */
export function CorrectionPanel({ game, onChange }: { game: Game; onChange: (game: Game) => void }) {
  const [result, setResult] = useState<GameResult | null>(null);
  const [reason, setReason] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<ApiError | null>(null);
  const hasReason = reason.trim().length > 0;

  async function send(path: string, body: Record<string, unknown>) {
    setBusy(true);
    setError(null);
    try {
      onChange(await api.post<Game>(`/api/admin/games/${game.id}/${path}`, body));
      setReason('');
      setResult(null);
    } catch (e) {
      setError(e as ApiError);
    } finally {
      setBusy(false);
    }
  }

  async function annul() {
    const yes = await confirmDialog({ title: 'Annullere partiet?', action: 'Annuller partiet', danger: true,
      body: 'Det tas ut av rating, turneringer og statistikk, og ratingen regnes ut på nytt.' });
    if (yes) await send('annul', { reason: reason.trim() });
  }

  return (
    <section aria-labelledby="rett-resultat" className="panel p-6">
      <h2 id="rett-resultat" className="text-2xl">Rett resultat</h2>
      <p className="mt-1 text-sm text-sage">
        For administratorer. Ratingen i {game.category === 'BLITZ' ? 'lynsjakk' : game.category === 'RAPID' ? 'hurtigsjakk' : 'langsjakk'} regnes
        ut på nytt fra første parti, så senere partier og andre spillere blir også riktige.
      </p>
      <div className="mt-4 max-w-lg">
        <ResultPicker name="corrected-result" legend="Riktig resultat" value={result ?? ''} onChange={setResult} disabledResult={game.result} />
      </div>
      <div className="mt-4">
        <TextArea label="Begrunnelse" rows={2} maxLength={300} value={reason} onChange={(e) => setReason(e.target.value)}
          hint="Vises på partisiden for alle." />
      </div>
      <div className="mt-4 flex flex-wrap gap-3">
        <Button variant="primary" disabled={busy || !result || !hasReason} onClick={() => result && void send('correct', { result, reason: reason.trim() })}>
          Lagre rettelse
        </Button>
        <Button disabled={busy || !hasReason} onClick={() => void annul()}>Annuller partiet</Button>
      </div>
      <div className="mt-3"><ErrorNotice error={error} /></div>
    </section>
  );
}
