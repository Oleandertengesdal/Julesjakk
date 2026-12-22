import { useEffect, useRef, useState } from 'react';
import { Link, useParams } from 'react-router';
import { Confetti } from '../components/Confetti';
import { CorrectionNote, CorrectionPanel } from '../components/Correction';
import { ProblemScreen } from '../components/ErrorScreens';
import { Live } from '../components/match/Live';
import { Recap } from '../components/match/Recap';
import { MatchupCard } from '../components/MatchupCard';
import { canRematch, Rematch } from '../components/Rematch';
import { ResultPicker } from '../components/ResultPicker';
import { Button, Delta, ErrorNotice, LiveDot, Loading, PlayerBadge } from '../components/ui';
import { api, ApiError } from '../lib/api';
import { useAuth } from '../lib/auth';
import { promptDialog, toast } from '../lib/dialogs';
import { CATEGORY_LABEL, formatDateTime, formatTimeControl, resultMark, STATUS_LABEL, TERMINATION_LABEL } from '../lib/format';
import { useResync, useTopic } from '../lib/live';
import { openingPath, openingTitle, variationName } from '../lib/openings';
import { pendingGamesChanged } from '../lib/pending';
import type { Game, GameResult, Matchup } from '../lib/types';
import { useApi } from '../lib/useApi';

const REVIEWABLE: Game['status'][] = ['FINISHED', 'PENDING', 'REJECTED', 'ABORTED', 'ANNULLED'];

export default function MatchPage() {
  const { id } = useParams();
  const { user } = useAuth();
  const { data: game, setData: setGame, error, loading, reload } = useApi<Game>(`/api/games/${id}`);
  useTopic<{ type: string; game: Game }>(`/topic/games/${id}`, (message) => message.type === 'game' && setGame(message.game));
  useResync(() => void reload());
  // The result, "Bekreft" and "Omkamp" are at the top, but the form that ends a game is far down on a phone.
  const live = game?.status === 'LIVE';
  const wasLive = useRef(live);
  const [justEnded, setJustEnded] = useState(false);
  useEffect(() => {
    if (wasLive.current && !live) {
      window.scrollTo(0, 0);
      setJustEnded(true);
    }
    wasLive.current = live;
  }, [live]);

  if (error && !game) return <ProblemScreen error={error} />;
  if (loading && !game) return <Loading label="Henter partiet" />;
  if (!game || !user) return null;

  const isPlayer = game.white.id === user.id || game.black.id === user.id;
  const isAdmin = user.role === 'ADMIN';
  const canAct = isPlayer || isAdmin;

  return (
    <div className="flex flex-col gap-8">
      {justEnded && (game.result === 'WHITE_WIN' || game.result === 'BLACK_WIN') && <Confetti />}
      {live ? <LiveHeader game={game} /> : <Scoreboard game={game} />}
      {game.status === 'SCHEDULED' && <Scheduled game={game} canAct={canAct} onChange={setGame} />}
      {live && <Live key={`live-${game.id}`} game={game} canAct={canAct} engineAllowed={!isPlayer} viewerIsBlack={game.black.id === user.id}
        onChange={setGame} onConflict={() => void reload()} />}
      {game.status === 'PENDING' && <Pending game={game} userId={user.id} isAdmin={isAdmin} canAct={canAct} onChange={setGame} />}
      {canAct && canRematch(game) && <Rematch key={`omkamp-${game.id}`} game={game} />}
      {REVIEWABLE.includes(game.status) && game.plyCount > 0 && <Recap key={`recap-${game.id}`} game={game} canSave={canAct} />}
      {isAdmin && (live || game.status === 'SCHEDULED') && <FeatureToggle game={game} onChange={setGame} />}
      {game.status !== 'SCHEDULED' && <Preview gameId={game.id} version={`${game.status}|${game.result ?? ''}|${game.correction?.at ?? ''}`} />}
      {isAdmin && game.status === 'FINISHED' && <CorrectionPanel game={game} onChange={setGame} />}
    </div>
  );
}

const stageOf = (game: Game) => (game.stage === 'PLAYOFF' ? 'Omspill (lyn)' : game.stage === 'ARMAGEDDON' ? 'Armageddon' : null);

function Facts({ game }: { game: Game }) {
  const stage = stageOf(game);
  return (
    <>
      <span>{CATEGORY_LABEL[game.category]}{game.timeControl ? ` ${formatTimeControl(game.timeControl)}` : ''}</span>
      {!game.rated && <span>Uratet</span>}
      {stage && <span className="font-bold text-brass">{stage}</span>}
    </>
  );
}

/** While the game is on, the board is what matters: one line above it. */
function LiveHeader({ game }: { game: Game }) {
  return (
    <header className="-mb-4 flex flex-wrap items-center gap-x-4 gap-y-1">
      <LiveDot />
      <h1 className="text-xl sm:text-3xl">{game.white.displayName} <span className="text-sage">mot</span> {game.black.displayName}</h1>
      <p className="flex gap-4 text-sage"><Facts game={game} /></p>
    </header>
  );
}

function Side({ game, side }: { game: Game; side: 'white' | 'black' }) {
  const player = game[side];
  const won = game.result === (side === 'white' ? 'WHITE_WIN' : 'BLACK_WIN');
  const before = side === 'white' ? game.whiteRatingBefore : game.blackRatingBefore;
  const delta = side === 'white' ? game.whiteRatingDelta : game.blackRatingDelta;
  return (
    <span className="flex min-w-0 flex-col items-center gap-2 text-center">
      <span className={`rounded-full p-1.5 ${won ? 'bg-brass' : 'bg-transparent'}`}>
        <PlayerBadge player={player} size="lg" className="sm:h-28 sm:w-28 sm:text-6xl" />
      </span>
      <Link viewTransition to={`/players/${player.id}`} className="max-w-full text-xl leading-tight hyphens-auto [overflow-wrap:break-word] hover:underline sm:text-4xl">{player.displayName}</Link>
      <span className="text-base font-normal text-sage tabular sm:text-lg">
        {side === 'white' ? 'Hvit' : 'Svart'}{before !== undefined && <>{' '}{before} <Delta value={delta} /></>}
      </span>
    </span>
  );
}

/** Who won, big enough to read across the room. */
function Scoreboard({ game }: { game: Game }) {
  return (
    <header className="panel px-4 pb-6 pt-5 sm:px-8 sm:pb-8">
      <p className="flex flex-wrap items-center justify-center gap-x-4 gap-y-1 text-sage">
        <span className={`font-bold ${game.status === 'PENDING' ? 'text-brass' : 'text-ivory'}`}>{STATUS_LABEL[game.status]}</span>
        <Facts game={game} />
        <span>{formatDateTime(game.playedAt)}</span>
      </p>
      <h1 className="mt-4 grid grid-cols-[minmax(0,1fr)_auto_minmax(0,1fr)] items-center gap-3 hyphens-manual sm:gap-8">
        <Side game={game} side="white" />
        <span className={`font-display leading-none ${game.result ? 'text-4xl sm:text-8xl' : 'text-2xl text-sage'}`}>{game.result ? resultMark(game.result) : 'mot'}</span>
        <Side game={game} side="black" />
      </h1>
      <div className="mt-4 text-center text-sage">
        {game.termination && game.result && <p>Avgjort ved {TERMINATION_LABEL[game.termination]}</p>}
        {game.opening && (
          <p>
            <Link viewTransition to={openingPath(game.opening.family)} className="font-bold text-brass underline decoration-brass/40 decoration-2 underline-offset-4 hover:decoration-brass">
              {openingTitle(game.opening.family)}{game.opening.name.includes(':') ? `: ${variationName(game.opening.name)}` : ''}
            </Link>
            <span> ({game.opening.eco})</span>
          </p>
        )}
      </div>
      {game.comment && <p className="mx-auto mt-3 max-w-prose text-center text-lg italic">«{game.comment}»</p>}
      {game.rejectionReason && <p className="mt-3 text-center font-bold text-coral">Avvist: {game.rejectionReason}</p>}
      <CorrectionNote game={game} />
    </header>
  );
}

/** The matchup card. Reloads when the game's outcome changes, since a confirmation or a correction moves the ratings it shows. */
function Preview({ gameId, version }: { gameId: number; version: string }) {
  const preview = useApi<Matchup>(`/api/games/${gameId}/preview`);
  const shown = useRef(version);
  const { reload } = preview;
  useEffect(() => {
    if (shown.current === version) return;
    shown.current = version;
    void reload();
  }, [version, reload]);
  return preview.data ? <MatchupCard matchup={preview.data} /> : null;
}

function Scheduled({ game, canAct, onChange }: { game: Game; canAct: boolean; onChange: (g: Game) => void }) {
  const preview = useApi<Matchup>(`/api/games/${game.id}/preview`);
  const [error, setError] = useState<ApiError | null>(null);
  const [busy, setBusy] = useState(false);
  const [result, setResult] = useState<GameResult | ''>('');

  async function act(path: string, body: object = {}) {
    setBusy(true);
    setError(null);
    try {
      onChange(await api.post<Game>(`/api/games/${game.id}/${path}`, body));
    } catch (e) {
      setError(e as ApiError);
    } finally {
      setBusy(false);
    }
  }

  return (
    <div className="grid grid-cols-[minmax(0,1fr)] items-start gap-6 lg:grid-cols-2">
      {canAct ? (
        <section className="flex flex-col gap-6">
          <div className="panel p-6">
            <h2 className="text-2xl">Spill partiet her</h2>
            <p className="mt-1 text-sage">Før inn trekkene mens dere spiller, eller bruk telefonen som sjakkur. Resten av familien følger med på TV-en.</p>
            <Button variant="primary" size="lg" className="mt-4" disabled={busy} onClick={() => void act('start')}>Start partiet</Button>
          </div>
          <div className="panel flex flex-col gap-4 p-6">
            <h2 className="text-2xl">Allerede spilt?</h2>
            <ResultPicker name="report" value={result} onChange={setResult} whiteName={game.white.displayName} blackName={game.black.displayName} />
            <div><Button disabled={busy || !result} onClick={() => void act('report', { result })}>Registrer resultatet</Button></div>
          </div>
          <ErrorNotice error={error} />
        </section>
      ) : (
        <p className="text-sage">Partiet er ikke spilt ennå.</p>
      )}
      {preview.data && <MatchupCard matchup={preview.data} />}
    </div>
  );
}

function FeatureToggle({ game, onChange }: { game: Game; onChange: (g: Game) => void }) {
  const [error, setError] = useState<ApiError | null>(null);
  async function toggle() {
    setError(null);
    try {
      onChange(await api.post<Game>(`/api/admin/games/${game.id}/feature`, { featured: !game.featured }));
    } catch (e) {
      setError(e as ApiError);
    }
  }
  return (
    <div className="flex flex-col items-start gap-3">
      <Button variant="quiet" onClick={() => void toggle()}>{game.featured ? 'Fjern fra TV' : 'Vis på TV'}</Button>
      <ErrorNotice error={error} />
    </div>
  );
}

function Pending({ game, userId, isAdmin, canAct, onChange }: { game: Game; userId: number; isAdmin: boolean; canAct: boolean; onChange: (g: Game) => void }) {
  const [error, setError] = useState<ApiError | null>(null);
  const reportedByMe = game.registeredBy?.id === userId;
  const canConfirm = canAct && (isAdmin || !reportedByMe);

  async function act(action: 'confirm' | 'reject') {
    setError(null);
    let body = {};
    if (action === 'reject') {
      const reason = await promptDialog(reportedByMe
        ? { title: 'Trekke tilbake resultatet?', input: { label: 'Hvorfor? (valgfritt)' }, action: 'Trekk tilbake', danger: true }
        : { title: 'Avvise resultatet?', input: { label: 'Hva er feil? (valgfritt)' }, action: 'Avvis', danger: true });
      if (reason === null) return; // Cancel: keep the result as it is.
      body = { reason: reason || undefined };
    }
    try {
      onChange(await api.post<Game>(`/api/games/${game.id}/${action}`, body));
      pendingGamesChanged();
      toast(action === 'confirm' ? 'Resultatet er bekreftet' : reportedByMe ? 'Resultatet er trukket tilbake' : 'Resultatet er avvist');
    } catch (e) {
      setError(e as ApiError);
    }
  }

  return (
    <section className="panel p-6 shadow-[inset_0_0_0_2px_var(--color-brass)]">
      <p className="text-lg font-bold">
        {game.registeredBy ? `${game.registeredBy.displayName} registrerte resultatet.` : 'Resultatet er registrert.'}{' '}
        {reportedByMe ? 'Det teller når motstanderen eller en administrator har bekreftet det.' : 'Det teller når det er bekreftet.'}
      </p>
      {canAct && (
        <div className="mt-3 flex flex-wrap gap-2">
          {canConfirm && <Button variant="primary" onClick={() => act('confirm')}>Bekreft resultatet</Button>}
          <Button variant="quiet" onClick={() => act('reject')}>{reportedByMe ? 'Trekk tilbake' : 'Avvis'}</Button>
        </div>
      )}
      <div className="mt-3 empty:hidden"><ErrorNotice error={error} /></div>
    </section>
  );
}
