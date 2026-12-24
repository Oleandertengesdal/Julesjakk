import { ChevronRight, Flag, Timer } from 'lucide-react';
import { useRef, useState, type ReactNode } from 'react';
import { Link, useNavigate } from 'react-router';
import { api, ApiError } from '../lib/api';
import { promptDialog, toast } from '../lib/dialogs';
import { resultMark } from '../lib/format';
import { pendingGamesChanged } from '../lib/pending';
import type { Game, GameResult, GameStatus, PlayerRef } from '../lib/types';
import { rememberAnswer } from '../lib/useApi';
import { ResultSheet } from './ResultSheet';
import { Button, ErrorNotice, LinkButton, PlayerBadge } from './ui';

/** What the buttons need to know about a game; both Game and a tournament's games have it. */
export interface PlayableGame {
  id: number; status: GameStatus; white: PlayerRef; black: PlayerRef; result?: GameResult; timeControl?: string; registeredBy?: PlayerRef; plyCount?: number;
}

/**
 * The ways to get a game played, one tap each: with this phone as the clock, with the moves on the board, or
 * just the result. A scheduled tournament game is started on the way.
 */
export function PlayButtons({ game, onChange }: { game: PlayableGame; onChange?: (game: Game) => void }) {
  const navigate = useNavigate();
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<ApiError | null>(null);
  const [asking, setAsking] = useState(false);
  const starting = useRef(false);

  async function play(where: 'clock' | 'board') {
    if (starting.current) return;
    starting.current = true;
    setBusy(true);
    setError(null);
    try {
      let current: Pick<Game, 'timeControl'> = game;
      if (game.status === 'SCHEDULED') {
        const started = await api.post<Game>(`/api/games/${game.id}/start`, {}).catch(async (e: ApiError) => {
          // The other player pressed start a moment ago: go to the same game.
          if (e.code !== 'CHESS-GAME-003') throw e;
          const now = await api.get<Game>(`/api/games/${game.id}`);
          if (now.status !== 'LIVE') throw e;
          return now;
        });
        rememberAnswer(`/api/games/${game.id}`, started);
        onChange?.(started);
        current = started;
      }
      navigate(where === 'clock' && current.timeControl ? `/matches/${game.id}/klokke` : `/matches/${game.id}`);
    } catch (e) {
      setError(e as ApiError);
    } finally {
      starting.current = false;
      setBusy(false);
    }
  }

  const live = game.status === 'LIVE';
  return (
    <div className="flex w-full flex-col gap-3">
      <div className="grid grid-cols-2 gap-3 sm:flex sm:flex-wrap">
        {game.timeControl && <Button variant="primary" size="lg" className="col-span-2" disabled={busy} onClick={() => void play('clock')}><Timer size={24} aria-hidden="true" />{live ? 'Til sjakkuret' : 'Start med sjakkur'}</Button>}
        <Button variant={game.timeControl ? 'secondary' : 'primary'} className="min-h-14" disabled={busy} onClick={() => void play('board')}>{live || game.timeControl ? 'Til brettet' : 'Start partiet'}</Button>
        <Button className="min-h-14" disabled={busy} onClick={() => setAsking(true)}><Flag size={20} aria-hidden="true" />{live ? 'Ferdig' : 'Ferdig spilt'}</Button>
      </div>
      <ErrorNotice error={error} />
      {asking && (
        <ResultSheet game={game} path={live ? 'finish' : 'report'} hasMoves={(game.plyCount ?? 0) > 0} onClose={() => setAsking(false)}
          onDone={(done) => { setAsking(false); onChange?.(done); }} />
      )}
    </div>
  );
}

/** My game, with everything I can do about it. The first thing on the front page and in a tournament. */
export function NextGame({ game, me, context, onChange }: { game: PlayableGame; me: number; context?: ReactNode; onChange?: (game: Game) => void }) {
  const white = game.white.id === me;
  const opponent = white ? game.black : game.white;
  const pending = game.status === 'PENDING';
  const mine = game.registeredBy?.id === me;
  const text = game.status === 'LIVE' ? 'Partiet ditt pågår' : pending ? (mine ? `Venter på at ${opponent.displayName} bekrefter` : 'Stemmer resultatet?') : 'Din tur til å spille';
  return (
    <section aria-label="Partiet ditt" className="panel flex flex-col gap-5 p-5 shadow-[inset_0_0_0_2.5px_var(--color-brass),0_18px_30px_-18px_rgb(0_0_0/0.8)] sm:p-6">
      <div className="flex items-center gap-4">
        <PlayerBadge player={opponent} size="lg" />
        <div className="min-w-0 flex-1">
          <p className="font-bold text-brass">{text}</p>
          <p className="font-display text-2xl font-extrabold leading-tight sm:text-3xl">Mot {opponent.displayName}</p>
          <p className="text-sage">{context}{context ? '. ' : ''}{pending ? `${game.white.displayName} ${resultMark(game.result)} ${game.black.displayName}` : `Du har ${white ? 'hvite' : 'svarte'} brikker`}</p>
        </div>
      </div>
      {pending ? <Answer game={game} mine={mine} onChange={onChange} /> : <PlayButtons game={game} onChange={onChange} />}
    </section>
  );
}

function Answer({ game, mine, onChange }: { game: PlayableGame; mine: boolean; onChange?: (game: Game) => void }) {
  const [error, setError] = useState<ApiError | null>(null);
  const [busy, setBusy] = useState(false);

  async function act(action: 'confirm' | 'reject') {
    let body: object = {};
    if (action === 'reject') {
      const reason = await promptDialog({ title: 'Avvise resultatet?', input: { label: 'Hva er feil? (valgfritt)' }, action: 'Avvis', danger: true });
      if (reason === null) return;
      body = { reason: reason || undefined };
    }
    setBusy(true);
    setError(null);
    try {
      const done = await api.post<Game>(`/api/games/${game.id}/${action}`, body);
      pendingGamesChanged();
      toast(action === 'confirm' ? 'Resultatet er bekreftet' : 'Resultatet er avvist');
      onChange?.(done);
    } catch (e) {
      setError(e as ApiError);
    } finally {
      setBusy(false);
    }
  }

  if (mine) return <div><LinkButton to={`/matches/${game.id}`}>Åpne partiet</LinkButton></div>;
  return (
    <div className="flex flex-col gap-3">
      <div className="flex flex-wrap gap-3">
        <Button variant="primary" size="lg" disabled={busy} onClick={() => void act('confirm')}>Bekreft resultatet</Button>
        <Button variant="quiet" className="min-h-14" disabled={busy} onClick={() => void act('reject')}>Avvis</Button>
      </div>
      <ErrorNotice error={error} />
    </div>
  );
}

/** One line for a game that is not the first one. */
export function NextGameRow({ game, me, context }: { game: PlayableGame; me: number; context?: string }) {
  const opponent = game.white.id === me ? game.black : game.white;
  return (
    <Link viewTransition to={`/matches/${game.id}`} className="press panel flex min-h-16 items-center gap-3.5 px-5 py-3 hover:bg-raise">
      <PlayerBadge player={opponent} />
      <span className="min-w-0 flex-1">
        <span className="block truncate text-lg font-bold leading-tight">Mot {opponent.displayName}</span>
        <span className="block truncate text-sm text-sage">{game.status === 'LIVE' ? 'Pågår' : 'Ikke spilt'}{context ? `, ${context}` : ''}</span>
      </span>
      <ChevronRight aria-hidden="true" className="shrink-0 text-brass" />
    </Link>
  );
}
