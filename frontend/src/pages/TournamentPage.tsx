import { useEffect, useRef, useState } from 'react';
import { Link, useParams } from 'react-router';
import { Confetti } from '../components/Confetti';
import { ProblemScreen } from '../components/ErrorScreens';
import { PlayerPicker } from '../components/PlayerPicker';
import { Podium } from '../components/Podium';
import { Poster } from '../components/Poster';
import { ResultPicker } from '../components/ResultPicker';
import { ArenaTable, Bracket, Crosstable, PairingCard, PointsTable, Rounds, roundTitle } from '../components/tournament/tables';
import { Button, ErrorNotice, LinkButton, LiveDot, Loading, PlayerBadge, PlayerStack, SectionTitle } from '../components/ui';
import { api, ApiError } from '../lib/api';
import { useAuth } from '../lib/auth';
import { confirmDialog, toast } from '../lib/dialogs';
import { CATEGORY_LABEL, DRAW_RESOLUTION_LABEL, formatDateTime, FORMAT_LABEL, scoreText, TOURNAMENT_STATUS_LABEL } from '../lib/format';
import { useResync, useTopic } from '../lib/live';
import { useApi } from '../lib/useApi';
import type { GameResult, Pairing, PlayerRef, Tournament, User } from '../lib/types';

type Act = (path: string, body?: object, done?: string) => Promise<void>;

export default function TournamentPage() {
  const { id } = useParams();
  const { user } = useAuth();
  const { data: t, setData, error, loading, reload } = useApi<Tournament>(`/api/tournaments/${id}`);
  const [actionError, setActionError] = useState<ApiError | null>(null);
  useTopic<{ type: string; tournament: Tournament }>(`/topic/tournaments/${id}`, (m) => m.type === 'tournament' && setData(m.tournament));
  useResync(() => void reload());

  if (error && !t) return <ProblemScreen error={error} />;
  if (loading && !t) return <Loading label="Henter turneringen" />;
  if (!t || !user) return null;

  const isAdmin = user.role === 'ADMIN';
  const knockout = t.format === 'SINGLE_ELIMINATION' || t.format === 'DOUBLE_ELIMINATION';
  const arena = t.format === 'ARENA';

  const act: Act = async (path, body = {}, done) => {
    setActionError(null);
    try {
      setData(await api.post<Tournament>(`/api/tournaments/${t.id}/${path}`, body));
      if (done) toast(done);
    } catch (e) {
      setActionError(e as ApiError);
    }
  };

  return (
    <div className="flex flex-col gap-10">
      <Celebration key={t.id} tournament={t} />
      <Hero tournament={t} user={user} isAdmin={isAdmin} act={act} />
      <div className="-mt-4 empty:hidden"><ErrorNotice error={actionError} /></div>
      {t.status === 'DRAFT' ? (
        <SignUp tournament={t} isAdmin={isAdmin} onChange={setData} />
      ) : (
        <>
          {t.status === 'ACTIVE' && <YourGame tournament={t} user={user} />}
          {t.status === 'FINISHED' && t.champion && <Winners tournament={t} champion={t.champion} />}
          {arena && t.status === 'ACTIVE' && !withdrew(t, user.id) && <ArenaGame tournament={t} />}
          {t.status === 'ACTIVE' && !arena && <CurrentRound tournament={t} />}
          {knockout && t.bracket && <Bracket matches={t.bracket} />}
          {arena ? <ArenaTable standings={t.standings} me={user.id} /> : !knockout && <PointsTable standings={t.standings} me={user.id} />}
          {(t.format === 'ROUND_ROBIN' || t.format === 'DOUBLE_ROUND_ROBIN') && t.participants.length > 2 && <Crosstable tournament={t} />}
          <Rounds rounds={t.rounds} arena={arena} />
          {isAdmin && t.status === 'ACTIVE' && <TakeOut tournament={t} onChange={setData} />}
        </>
      )}
    </div>
  );
}

const withdrew = (t: Tournament, userId: number) => t.participants.some((p) => p.user.id === userId && p.withdrawn);

/** Confetti when the tournament ends while you watch, or the first time this device opens it afterwards. */
function Celebration({ tournament: t }: { tournament: Tournament }) {
  const [show, setShow] = useState(false);
  useEffect(() => {
    if (t.status !== 'FINISHED' || !t.champion) return;
    const key = `sjakkportal.feiret.${t.id}`;
    try {
      if (localStorage.getItem(key)) return;
      localStorage.setItem(key, '1');
    } catch {
      return; // Cannot remember it: better no confetti than confetti on every visit.
    }
    setShow(true);
  }, [t.id, t.status, t.champion]);
  return show ? <Confetti /> : null;
}

function Hero({ tournament: t, user, isAdmin, act }: { tournament: Tournament; user: User; isAdmin: boolean; act: Act }) {
  const joined = t.participants.some((p) => p.user.id === user.id);
  const playing = t.status === 'ACTIVE' && joined && !withdrew(t, user.id);
  return (
    <Poster id={t.id} format={t.format} big className="p-6 sm:p-10">
      <header className="sm:max-w-[68%]">
        <p className="flex flex-wrap items-center gap-x-4 gap-y-1.5 font-bold">
          {t.status === 'ACTIVE' ? <LiveDot label={TOURNAMENT_STATUS_LABEL.ACTIVE} /> : <span className="rounded-full bg-ivory px-3 py-0.5 text-sm text-ink">{TOURNAMENT_STATUS_LABEL[t.status]}</span>}
          <span>{FORMAT_LABEL[t.format]}</span>
          <span>{CATEGORY_LABEL[t.category]}{t.timeControl ? ` ${t.timeControl}` : ''}</span>
          {!t.rated && <span>Uratet</span>}
        </p>
        <h1 className="mt-4 text-5xl sm:text-7xl">{t.name}</h1>
        {t.description && <p className="mt-3 max-w-xl text-lg opacity-90">{t.description}</p>}
        {t.participants.length > 0 && <div className="mt-5"><PlayerStack players={t.participants.map((p) => p.user)} max={12} /></div>}
        {t.totalRounds !== null && t.status !== 'DRAFT' && <RoundTrack current={t.status === 'FINISHED' ? t.totalRounds + 1 : t.currentRound} total={t.totalRounds} />}
        {t.drawResolution && t.status !== 'FINISHED' && <p className="mt-4 opacity-90">Ved remis: {DRAW_RESOLUTION_LABEL[t.drawResolution]?.toLowerCase()}</p>}
        {t.format === 'ARENA' && t.startsAt && <p className="mt-4 opacity-90">Åpen {formatDateTime(t.startsAt)} til {formatDateTime(t.endsAt)}</p>}
      </header>
      <div className="mt-6 flex flex-wrap gap-3 empty:hidden">
        {t.status === 'DRAFT' && !joined && <Button variant="primary" size="lg" onClick={() => act('join', {}, 'Du er med!')}>Meld meg på</Button>}
        {isAdmin && t.status === 'DRAFT' && <Button variant={joined ? 'primary' : 'secondary'} size="lg" disabled={t.participants.length < 2} onClick={() => act('start')}>Start turneringen</Button>}
        {t.status === 'DRAFT' && joined && <OnPoster onClick={() => act('leave')}>Meld meg av</OnPoster>}
        {isAdmin && t.status === 'ACTIVE' && t.format === 'ARENA' && <Button variant="primary" onClick={() => act('finish')}>Avslutt arenaen</Button>}
        {playing && (
          <OnPoster onClick={async () => {
            if (await confirmDialog({ title: 'Dra hjem tidlig?', body: leaveText(t), action: 'Forlat turneringen', cancel: 'Bli med videre', danger: true })) {
              await act('leave', {}, 'Du har forlatt turneringen');
            }
          }}>Dra hjem tidlig</OnPoster>
        )}
        {isAdmin && (t.status === 'DRAFT' || t.status === 'ACTIVE') && (
          <OnPoster onClick={async () => {
            if (await confirmDialog({ title: 'Avlyse turneringen?', body: 'Partier som ikke er spilt, blir avbrutt.', action: 'Avlys turneringen', cancel: 'Behold den', danger: true })) await act('cancel');
          }}>Avlys</OnPoster>
        )}
      </div>
      {withdrew(t, user.id) && <p className="mt-5 font-bold">Du forlot turneringen underveis. Partiene du rakk å spille, teller.</p>}
    </Poster>
  );
}

/** A button that sits on the coloured cloth without shouting over the name. */
function OnPoster({ onClick, children }: { onClick: () => void; children: string }) {
  return <button type="button" onClick={onClick} className="press min-h-12 rounded-xl bg-black/25 px-5 font-bold text-ivory hover:bg-black/40">{children}</button>;
}

/** What happens to the rest of your games, said before you decide. */
function leaveText(t: Tournament): string {
  const rest = t.format === 'SINGLE_ELIMINATION' || t.format === 'DOUBLE_ELIMINATION' ? 'Motstanderen din går videre uten kamp.'
    : t.format === 'ARENA' ? 'Du kan ikke registrere flere partier i arenaen.'
      : t.format === 'SWISS' ? 'Er du satt opp i denne runden, vinner motstanderen på walkover. I de neste rundene settes du ikke opp.'
        : 'Motstanderne vinner de partiene du ikke har spilt, på walkover.';
  return `${rest} Ratingen din endres ikke, og det du allerede har spilt, teller. Du kan ikke bli med igjen etterpå.`;
}

/** One bar per round: played, on now, still to come. */
function RoundTrack({ current, total }: { current: number; total: number }) {
  const over = current > total;
  return (
    <div className="mt-6 max-w-md">
      <p className="font-bold">{over ? (total === 1 ? 'Én runde spilt' : `Alle ${total} rundene er spilt`) : `Runde ${current} av ${total}`}</p>
      <div className="mt-2 flex gap-1.5" aria-hidden="true">
        {Array.from({ length: total }, (_, i) => (
          <span key={i} className={`h-2.5 flex-1 rounded-full ${i + 1 < current ? 'bg-ivory' : i + 1 === current ? 'live-dot bg-brass' : 'bg-black/30'}`} />
        ))}
      </div>
    </div>
  );
}

const involves = (p: Pairing, userId: number) => p.white?.id === userId || p.black?.id === userId;

/** The game you should be sitting down to, before anything else. */
function YourGame({ tournament: t, user }: { tournament: Tournament; user: User }) {
  const mine = t.rounds.flatMap((r) => r.pairings).filter((p) => involves(p, user.id) && p.currentGame && !p.walkover)
    .find((p) => ['SCHEDULED', 'LIVE', 'PENDING'].includes(p.currentGame!.status));
  const game = mine?.currentGame;
  if (!game) return null;
  const white = game.white.id === user.id;
  const opponent = white ? game.black : game.white;
  const text = game.status === 'LIVE' ? 'Partiet ditt pågår' : game.status === 'PENDING' ? 'Resultatet venter på bekreftelse' : 'Det er din tur til å spille';
  return (
    <section aria-label="Partiet ditt" className="panel -mt-4 flex flex-wrap items-center gap-x-6 gap-y-4 p-5 shadow-[inset_0_0_0_2.5px_var(--color-brass),0_18px_30px_-18px_rgb(0_0_0/0.8)] sm:p-6">
      <PlayerBadge player={opponent} size="lg" />
      <div className="min-w-0 flex-1 basis-52">
        <p className="font-bold text-brass">{text}</p>
        <p className="font-display text-2xl font-extrabold sm:text-3xl">Mot {opponent.displayName}</p>
        <p className="text-sage">Du har {white ? 'hvite' : 'svarte'} brikker</p>
      </div>
      <LinkButton to={`/matches/${game.id}`} variant="primary" size="lg">{game.status === 'SCHEDULED' ? 'Start eller registrer' : 'Åpne partiet'}</LinkButton>
    </section>
  );
}

function CurrentRound({ tournament: t }: { tournament: Tournament }) {
  const active = t.rounds.filter((r) => r.status === 'ACTIVE' && r.pairings.length > 0);
  if (active.length === 0) return null;
  return (
    <>
      {active.map((round) => (
        <section key={round.id} aria-label={`${roundTitle(round)}, pågår`}>
          <SectionTitle>{roundTitle(round)}</SectionTitle>
          <ul className="grid gap-4 md:grid-cols-2">
            {[...round.pairings].sort((a, b) => a.board - b.board).map((p) => <li key={p.id}><PairingCard pairing={p} /></li>)}
          </ul>
        </section>
      ))}
    </>
  );
}

function Winners({ tournament: t, champion }: { tournament: Tournament; champion: PlayerRef }) {
  const knockout = t.format === 'SINGLE_ELIMINATION' || t.format === 'DOUBLE_ELIMINATION';
  // The champion first, also when the points are shared.
  const best = [...t.standings].sort((a, b) => Number(b.user.id === champion.id) - Number(a.user.id === champion.id) || a.rank - b.rank).slice(0, 3);
  return (
    <section aria-labelledby="vinner">
      <h2 id="vinner" className="mb-8 text-center text-4xl sm:text-5xl">{champion.displayName} vant {t.name}!</h2>
      {best.length > 0 && <Podium places={best.map((row) => ({ user: row.user, value: knockout ? (row.wins === 1 ? '1 seier' : `${row.wins} seire`) : `${scoreText(row.score)} poeng` }))} label="Pallen" />}
    </section>
  );
}

function SignUp({ tournament, isAdmin, onChange }: { tournament: Tournament; isAdmin: boolean; onChange: (t: Tournament) => void }) {
  const users = useApi<User[]>(isAdmin ? '/api/users' : null);
  const [pick, setPick] = useState<number | ''>('');
  const [error, setError] = useState<ApiError | null>(null);
  const available = (users.data ?? []).filter((u) => !tournament.participants.some((p) => p.user.id === u.id));

  async function change(work: () => Promise<Tournament>) {
    setError(null);
    try {
      onChange(await work());
    } catch (e) {
      setError(e as ApiError);
    }
  }

  return (
    <section aria-labelledby="pameldte">
      <SectionTitle id="pameldte">Påmeldte ({tournament.participants.length})</SectionTitle>
      <p className="-mt-2 mb-4 text-sage">Seedingen settes etter rating i {CATEGORY_LABEL[tournament.category].toLowerCase()} når turneringen starter.</p>
      <ul className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
        {tournament.participants.map((p) => (
          <li key={p.id} className="panel flex items-center gap-3 p-3.5">
            <PlayerBadge player={p.user} />
            <span className="min-w-0 flex-1">
              <Link viewTransition to={`/players/${p.user.id}`} className="block truncate text-lg font-bold leading-tight hover:underline">{p.user.displayName}</Link>
              <span className="text-sm text-sage tabular">{p.seedRating}</span>
            </span>
            {isAdmin && (
              <button type="button" aria-label={`Fjern ${p.user.displayName}`} className="press min-h-10 rounded-lg px-3 text-sm font-bold text-coral hover:bg-raise"
                onClick={() => void change(() => api.delete<Tournament>(`/api/tournaments/${tournament.id}/participants/${p.user.id}`))}>Fjern</button>
            )}
          </li>
        ))}
        {tournament.participants.length < 2 && <li className="well grid min-h-18 place-items-center text-sage">Ledig stol</li>}
      </ul>
      {isAdmin && (
        <div className="mt-5 flex max-w-md items-end gap-3">
          <div className="min-w-0 flex-1"><PlayerPicker label="Legg til spiller" users={available} value={pick} onChange={setPick} /></div>
          <Button className="shrink-0 whitespace-nowrap" disabled={pick === ''} onClick={() => void change(async () => {
            const next = await api.post<Tournament>(`/api/tournaments/${tournament.id}/participants`, { userId: pick });
            setPick('');
            return next;
          })}>Legg til</Button>
        </div>
      )}
      <div className="mt-3"><ErrorNotice error={error} /></div>
    </section>
  );
}

function ArenaGame({ tournament }: { tournament: Tournament }) {
  const { user } = useAuth();
  const players = tournament.participants.filter((p) => !p.withdrawn)
    .map((p) => ({ ...p.user, role: 'PLAYER' as const, managed: false, enabled: true, mustChangePassword: false, chessComUsername: null, lichessUsername: null, ratings: {} as User['ratings'] }));
  const [white, setWhite] = useState<number | ''>(user?.id ?? '');
  const [black, setBlack] = useState<number | ''>('');
  const [result, setResult] = useState<GameResult | ''>('');
  const [error, setError] = useState<ApiError | null>(null);
  const [busy, setBusy] = useState(false);
  const sending = useRef(false);
  const name = (id: number | '') => players.find((p) => p.id === id)?.displayName;

  async function register() {
    if (sending.current) return; // a double tap is one game
    sending.current = true;
    setBusy(true);
    setError(null);
    try {
      await api.post(`/api/tournaments/${tournament.id}/arena-games`, { whiteId: white, blackId: black, result });
      toast(user?.role === 'ADMIN' ? 'Partiet er registrert' : 'Registrert. Teller når motstanderen har bekreftet');
      setResult('');
    } catch (e) {
      setError(e as ApiError);
    } finally {
      sending.current = false;
      setBusy(false);
    }
  }

  return (
    <section aria-labelledby="arena-parti" className="panel flex max-w-2xl flex-col gap-4 p-6">
      <h2 id="arena-parti" className="text-2xl">Registrer arenaparti</h2>
      <div className="grid gap-4 sm:grid-cols-2">
        <PlayerPicker label="Hvit" users={players} value={white} onChange={setWhite} exclude={black} />
        <PlayerPicker label="Svart" users={players} value={black} onChange={setBlack} exclude={white} />
      </div>
      <ResultPicker name="arena" value={result} onChange={setResult} whiteName={name(white)} blackName={name(black)} />
      <div><Button variant="primary" disabled={busy || white === '' || black === '' || !result} onClick={() => void register()}>Registrer</Button></div>
      <ErrorNotice error={error} />
    </section>
  );
}

/** For an admin: someone has gone home without telling the tournament. */
function TakeOut({ tournament: t, onChange }: { tournament: Tournament; onChange: (t: Tournament) => void }) {
  const [error, setError] = useState<ApiError | null>(null);
  const here = t.participants.filter((p) => !p.withdrawn);

  async function takeOut(player: PlayerRef) {
    const yes = await confirmDialog({ title: `Har ${player.displayName} dratt hjem?`, action: `Ta ut ${player.displayName}`, danger: true,
      body: 'Partiene som gjenstår, blir walkover til motstanderne, og ingen rating endres. Dette kan ikke angres.' });
    if (!yes) return;
    setError(null);
    try {
      onChange(await api.delete<Tournament>(`/api/tournaments/${t.id}/participants/${player.id}`));
      toast(`${player.displayName} er tatt ut`);
    } catch (e) {
      setError(e as ApiError);
    }
  }

  return (
    <details className="group">
      <summary className="press inline-flex min-h-12 list-none items-center rounded-xl px-4 font-bold text-sage hover:bg-panel hover:text-ivory">Har noen dratt hjem?</summary>
      <div className="mt-3 flex flex-wrap gap-2.5">
        {here.map((p) => (
          <button key={p.id} type="button" onClick={() => void takeOut(p.user)} aria-label={`Ta ut ${p.user.displayName}`} className="press inline-flex min-h-12 items-center gap-2.5 rounded-full bg-raise py-1.5 pl-2 pr-5 font-bold hover:bg-raise-2">
            <PlayerBadge player={p.user} size="sm" />{p.user.displayName}
          </button>
        ))}
      </div>
      <div className="mt-3"><ErrorNotice error={error} /></div>
    </details>
  );
}
