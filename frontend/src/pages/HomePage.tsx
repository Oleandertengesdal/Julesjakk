import { useState } from 'react';
import { Link } from 'react-router';
import { Board, Table } from '../components/Board';
import { GameList } from '../components/GameList';
import { NextGame, NextGameRow } from '../components/NextGame';
import { PendingGames } from '../components/PendingGames';
import { Poster } from '../components/Poster';
import { Delta, Empty, ErrorNotice, LinkButton, LiveDot, Loading, MoreLink, PlayerBadge, PlayerStack, SectionTitle, Tabs } from '../components/ui';
import { useAuth } from '../lib/auth';
import { START_FEN } from '../lib/chess';
import { CATEGORY_LABEL, FORMAT_LABEL, resultMark } from '../lib/format';
import { ANY_GAME, useResync, useTopic } from '../lib/live';
import { openingTitle } from '../lib/openings';
import { greeting } from '../lib/players';
import type { Category, Game, GameListItem, LeaderboardRow, PlayerRef, TournamentSummary } from '../lib/types';
import { useApi } from '../lib/useApi';
import { useTv } from '../lib/useTv';

function Welcome({ waiting, next }: { waiting: number; next: number }) {
  const { user } = useAuth();
  return (
    <section>
      <h1 className="text-5xl sm:text-6xl">{greeting(new Date().getHours())}, {user?.displayName}</h1>
      <p className="mt-3 text-lg text-sage">
        {waiting > 0
          ? `${waiting === 1 ? 'Ett resultat' : `${waiting} resultater`} venter på at du bekrefter.`
          : next > 0 ? 'Du har et parti å spille.' : 'Brettet står klart. Hvem tar du i dag?'}
      </p>
    </section>
  );
}

/** The game on the table: the live one if there is one, otherwise the last one played. */
function OnTheTable() {
  const tv = useTv();
  const game = tv.data?.game;
  const live = game?.status === 'LIVE';
  const side = (player: PlayerRef, won: boolean) => (
    <span className="flex min-w-0 items-center gap-3.5">
      <PlayerBadge player={player} size="lg" />
      <span className={`min-w-0 leading-none ${player.displayName.length > 13 ? 'text-3xl sm:text-4xl' : ''} ${!live && game?.result && !won ? 'text-sage' : ''}`}>{player.displayName}</span>
    </span>
  );

  return (
    <Table className="grid items-center gap-7 md:grid-cols-[minmax(0,1.1fr)_minmax(0,1fr)] md:gap-10">
      <Link viewTransition to={game ? `/matches/${game.id}` : '/games/new'} className="press block p-2" aria-label={game ? 'Åpne partiet' : 'Registrer et parti'}>
        <Board fen={game?.currentFen ?? START_FEN} lastMoveUci={game?.moves.at(-1)?.uci} id="hero-board" />
      </Link>
      {game ? (
        <div>
          {live ? <LiveDot label="Spilles nå" /> : <p className="font-bold text-brass">Siste parti</p>}
          <h2 className="mt-4 flex flex-col gap-3 text-4xl sm:text-5xl">
            {side(game.white, game.result === 'WHITE_WIN')}
            <span className={`pl-1 font-display ${live ? 'text-2xl text-sage' : 'text-5xl text-brass'}`}>{live ? 'mot' : resultMark(game.result)}</span>
            {side(game.black, game.result === 'BLACK_WIN')}
          </h2>
          <p className="mt-5 text-lg text-sage">
            {CATEGORY_LABEL[game.category]}
            {live && `, trekk ${Math.ceil(game.plyCount / 2) || 1}`}
            {game.opening && `. ${openingTitle(game.opening.family)}`}
          </p>
          <LinkButton to={`/matches/${game.id}`} variant="primary" size="lg" className="mt-6">{live ? 'Følg partiet' : 'Se gjennom partiet'}</LinkButton>
        </div>
      ) : (
        <div>
          <h2 className="text-4xl sm:text-5xl">Brettet står klart</h2>
          <p className="mt-4 text-lg text-sage">Ingen partier er registrert ennå. Spill det første, og før det inn her.</p>
          <LinkButton to="/games/new" variant="primary" size="lg" className="mt-6">Registrer et parti</LinkButton>
        </div>
      )}
    </Table>
  );
}

function OpenTournaments({ list }: { list: TournamentSummary[] }) {
  if (list.length === 0) return null;
  return (
    <section aria-labelledby="turneringer">
      <SectionTitle id="turneringer" aside={<MoreLink to="/tournaments">Alle turneringer</MoreLink>}>Turneringer</SectionTitle>
      <ul className={`grid gap-4 ${list.length > 1 ? 'md:grid-cols-2' : ''}`}>
        {list.slice(0, 4).map((t) => (
          <li key={t.id}>
            <Link viewTransition to={`/tournaments/${t.id}`} className="press group block">
              <Poster id={t.id} format={t.format} className="flex min-h-48 flex-col justify-between gap-5 p-6">
                <div className="max-w-[78%]">
                  {t.status === 'ACTIVE' ? <LiveDot label="Pågår" /> : <span className="rounded-full bg-ivory px-3 py-0.5 text-sm font-bold text-ink">Påmelding åpen</span>}
                  <h3 className="mt-2.5 text-3xl group-hover:underline sm:text-4xl">{t.name}</h3>
                  <p className="mt-1 font-bold opacity-85">{FORMAT_LABEL[t.format]}{t.status === 'ACTIVE' && t.totalRounds ? `, runde ${Math.min(t.currentRound, t.totalRounds)} av ${t.totalRounds}` : ''}</p>
                </div>
                <PlayerStack players={t.players} />
              </Poster>
            </Link>
          </li>
        ))}
      </ul>
    </section>
  );
}

function TopFive({ me }: { me?: number }) {
  const [category, setCategory] = useState<Category>('RAPID');
  const board = useApi<LeaderboardRow[]>(`/api/leaderboard?category=${category}`);
  return (
    <section aria-labelledby="rangering">
      <SectionTitle id="rangering" aside={<MoreLink to="/toppliste">Hele topplisten</MoreLink>}>Rangering</SectionTitle>
      <Tabs label="Kategori" value={category} onChange={setCategory}
        options={(['BLITZ', 'RAPID', 'CLASSICAL'] as Category[]).map((c) => ({ value: c, label: CATEGORY_LABEL[c] }))} />
      {board.data && board.data.length === 0 && <div className="mt-4"><Empty>Ingen ratede partier i {CATEGORY_LABEL[category].toLowerCase()} ennå.</Empty></div>}
      {board.data && board.data.length > 0 && (
        <ol className="panel ruled mt-4 overflow-hidden">
          {board.data.slice(0, 5).map((row) => (
            <li key={row.user.id}>
              <Link viewTransition to={`/players/${row.user.id}`} className={`press flex items-center gap-3 px-4 py-2.5 hover:bg-raise ${row.user.id === me ? 'bg-raise/60' : ''}`}>
                <span className={`w-6 text-center font-display text-xl font-extrabold ${row.rank === 1 ? 'text-brass' : 'text-sage'}`}>{row.rank}</span>
                <PlayerBadge player={row.user} size="sm" />
                <span className="min-w-0 flex-1 truncate text-lg font-bold">{row.user.displayName}</span>
                {row.change30d !== 0 && <Delta value={row.change30d} className="text-sm" />}
                <span className="font-display text-2xl font-extrabold">{row.rating}</span>
              </Link>
            </li>
          ))}
        </ol>
      )}
    </section>
  );
}

export function HomePage() {
  const { user } = useAuth();
  const pending = useApi<Game[]>('/api/games/pending');
  const next = useApi<Game[]>('/api/games/next');
  const recent = useApi<GameListItem[]>('/api/games?limit=6');
  const tournaments = useApi<TournamentSummary[]>('/api/tournaments');
  const open = tournaments.data?.filter((t) => t.status === 'ACTIVE' || t.status === 'DRAFT') ?? [];
  const waiting = pending.data?.length ?? 0;
  const mine = next.data ?? [];
  const reload = () => { void pending.reload(); void next.reload(); void recent.reload(); };
  useResync(reload);
  // Somebody registered, confirmed or started a game: what waits for me may have changed.
  useTopic(ANY_GAME, reload);

  return (
    <div className="flex flex-col gap-12">
      <Welcome waiting={waiting} next={mine.length} />

      {pending.data && pending.data.length > 0 && (
        <section aria-labelledby="venter" className="panel -mt-4 p-5 shadow-[inset_0_0_0_2.5px_var(--color-brass)] sm:p-6">
          <h2 id="venter" className="text-2xl">Venter på deg</h2>
          <p className="mb-4 mt-1 text-sage">Motstanderen har registrert dette. Det teller først når du har bekreftet.</p>
          <PendingGames games={pending.data} onChange={reload} />
        </section>
      )}

      {user && mine.length > 0 && (
        <section aria-labelledby="din-tur" className="-mt-4 flex flex-col gap-4">
          <h2 id="din-tur" className="sr-only">Dine partier nå</h2>
          <NextGame key={mine[0].id} game={mine[0]} me={user.id} context={mine[0].tournament?.name} onChange={reload} />
          {mine.length > 1 && (
            <ul className="grid gap-3 sm:grid-cols-2">
              {mine.slice(1).map((game) => <li key={game.id}><NextGameRow game={game} me={user.id} context={game.tournament?.name} /></li>)}
            </ul>
          )}
        </section>
      )}

      <OnTheTable />
      <OpenTournaments list={open} />

      <div className="grid gap-12 lg:grid-cols-[minmax(0,3fr)_minmax(0,2fr)]">
        <section aria-labelledby="siste">
          <SectionTitle id="siste">Siste partier</SectionTitle>
          <ErrorNotice error={recent.error} />
          {recent.loading && !recent.data && <Loading />}
          {recent.data?.length === 0 && <Empty>Ingen partier ennå. <Link to="/games/new" className="font-bold text-brass underline">Registrer det første.</Link></Empty>}
          {recent.data && recent.data.length > 0 && <GameList games={recent.data} highlightUser={user?.id} />}
        </section>
        <TopFive me={user?.id} />
      </div>
    </div>
  );
}
