import { useState } from 'react';
import { Link } from 'react-router';
import { Board, Table } from '../components/Board';
import { GameList } from '../components/GameList';
import { PendingGames } from '../components/PendingGames';
import { Empty, ErrorNotice, LiveDot, Loading, PlayerBadge, SectionTitle, Tabs } from '../components/ui';
import { useAuth } from '../lib/auth';
import { START_FEN } from '../lib/chess';
import { CATEGORY_LABEL, FORMAT_LABEL, resultMark, TOURNAMENT_STATUS_LABEL } from '../lib/format';
import { useResync } from '../lib/live';
import { openingTitle } from '../lib/openings';
import { greeting } from '../lib/players';
import type { Category, Game, GameListItem, LeaderboardRow, TournamentSummary } from '../lib/types';
import { useApi } from '../lib/useApi';
import { useTv } from '../lib/useTv';

const ACTION = 'inline-flex min-h-12 items-center justify-center rounded-lg px-5 py-2 font-bold';

function Welcome({ waiting }: { waiting: number }) {
  const { user } = useAuth();
  return (
    <section className="flex flex-wrap items-end justify-between gap-6">
      <div>
        <h1 className="text-4xl text-felt sm:text-5xl">{greeting(new Date().getHours())}, {user?.displayName}</h1>
        <p className="mt-2 text-lg text-slate">
          {waiting > 0
            ? `${waiting === 1 ? 'Ett resultat' : `${waiting} resultater`} venter på at du bekrefter.`
            : 'Velkommen inn i sjakkhytta. Klar for et parti?'}
        </p>
      </div>
      <div className="flex flex-wrap gap-3">
        <Link to="/games/new" className={`${ACTION} bg-felt text-snow shadow-[inset_0_-3px_0_rgb(0_0_0/0.25)] hover:bg-spruce-2`}>Nytt parti</Link>
        <Link to="/toppliste" className={`${ACTION} border-2 border-felt bg-card text-felt hover:bg-felt hover:text-snow`}>Toppliste</Link>
      </div>
    </section>
  );
}

/** The game on the table: the live one if there is one, otherwise the last one played. */
function OnTheTable() {
  const tv = useTv();
  const game = tv.data?.game;
  const last = game?.moves.at(-1);

  return (
    <Table className="grid items-center gap-8 md:grid-cols-[minmax(0,24rem)_1fr]">
      <Link to={game ? `/matches/${game.id}` : '/games/new'} className="block" aria-label={game ? 'Åpne partiet' : 'Registrer et parti'}>
        <Board fen={game?.currentFen ?? START_FEN} lastMoveUci={last?.uci} id="hero-board" />
      </Link>
      <div className="text-snow">
        {game ? (
          <>
            {game.status === 'LIVE'
              ? <span className="inline-flex items-center gap-2 rounded-full bg-snow px-3 py-1"><LiveDot label="Spilles nå" /></span>
              : <p className="font-bold text-birch">Siste parti</p>}
            <h2 className="mt-4 text-4xl leading-tight sm:text-5xl">
              <span className="flex items-center gap-3"><PlayerBadge player={game.white} />{game.white.displayName}</span>
              <span className="mt-2 flex items-center gap-3 text-birch"><PlayerBadge player={game.black} /><span>mot {game.black.displayName}</span></span>
            </h2>
            <p className="mt-4 text-lg text-birch">
              {CATEGORY_LABEL[game.category]}
              {game.status === 'LIVE' ? `, trekk ${Math.ceil(game.plyCount / 2) || 1}` : `, endte ${resultMark(game.result)}`}
              {game.opening && `. ${openingTitle(game.opening.family)}`}
            </p>
            <Link to={`/matches/${game.id}`} className={`${ACTION} mt-6 bg-brass text-ink hover:bg-birch`}>
              {game.status === 'LIVE' ? 'Følg partiet' : 'Se gjennom partiet'}
            </Link>
          </>
        ) : (
          <>
            <h2 className="text-4xl sm:text-5xl">Brettet står klart</h2>
            <p className="mt-4 text-lg text-birch">Ingen partier er registrert ennå. Spill det første, og før det inn her.</p>
            <Link to="/games/new" className={`${ACTION} mt-6 bg-brass text-ink hover:bg-birch`}>Registrer et parti</Link>
          </>
        )}
      </div>
    </Table>
  );
}

function TopFive() {
  const [category, setCategory] = useState<Category>('RAPID');
  const board = useApi<LeaderboardRow[]>(`/api/leaderboard?category=${category}`);
  return (
    <section aria-labelledby="rangering">
      <SectionTitle id="rangering">Rangering</SectionTitle>
      <Tabs label="Kategori" value={category} onChange={setCategory}
        options={(['BLITZ', 'RAPID', 'CLASSICAL'] as Category[]).map((c) => ({ value: c, label: CATEGORY_LABEL[c] }))} />
      {board.data && board.data.length === 0 && <div className="mt-3"><Empty>Ingen ratede partier i {CATEGORY_LABEL[category].toLowerCase()} ennå.</Empty></div>}
      <ol className="ruled mt-3">
        {board.data?.slice(0, 5).map((row) => (
          <li key={row.user.id} className="flex items-center gap-3 py-2.5">
            <span className={`w-7 text-right font-display text-xl font-bold ${row.rank === 1 ? 'text-brass-dark' : 'text-walnut'}`}>{row.rank}</span>
            <PlayerBadge player={row.user} size="sm" />
            <Link to={`/players/${row.user.id}`} className="flex-1 font-bold hover:underline">{row.user.displayName}</Link>
            <span className="font-display text-xl font-bold">{row.rating}</span>
          </li>
        ))}
      </ol>
      <Link to="/toppliste" className="mt-3 inline-flex min-h-10 items-center font-bold text-felt underline underline-offset-4">Hele topplisten</Link>
    </section>
  );
}

export function HomePage() {
  const { user } = useAuth();
  const pending = useApi<Game[]>('/api/games/pending');
  const recent = useApi<GameListItem[]>('/api/games?limit=8');
  const tournaments = useApi<TournamentSummary[]>('/api/tournaments');
  const open = tournaments.data?.filter((t) => t.status === 'ACTIVE' || t.status === 'DRAFT') ?? [];
  const waiting = pending.data?.length ?? 0;
  useResync(() => { void pending.reload(); void recent.reload(); });

  return (
    <div className="flex flex-col gap-12">
      <Welcome waiting={waiting} />
      <OnTheTable />

      {pending.data && pending.data.length > 0 && (
        <section aria-labelledby="venter" className="rounded-xl border-l-8 border-berry bg-card px-5 py-5">
          <SectionTitle id="venter">Venter på deg</SectionTitle>
          <p className="mb-3 text-slate">Motstanderen har registrert disse resultatene. De teller først når du har bekreftet.</p>
          <PendingGames games={pending.data} onChange={() => { void pending.reload(); void recent.reload(); }} />
        </section>
      )}

      <div className="grid gap-12 lg:grid-cols-[minmax(0,3fr)_minmax(0,2fr)]">
        <section aria-labelledby="siste">
          <SectionTitle id="siste" aside={<Link to="/games/new" className="font-bold text-felt underline underline-offset-4">Registrer parti</Link>}>
            Siste partier
          </SectionTitle>
          <ErrorNotice error={recent.error} />
          {recent.loading && !recent.data && <Loading />}
          {recent.data?.length === 0 && <Empty>Ingen partier ennå. <Link to="/games/new" className="font-bold underline">Registrer det første.</Link></Empty>}
          {recent.data && recent.data.length > 0 && <GameList games={recent.data} highlightUser={user?.id} />}
        </section>
        <div className="flex flex-col gap-10">
          <TopFive />
          {open.length > 0 && (
            <section aria-labelledby="turneringer">
              <SectionTitle id="turneringer">Turneringer</SectionTitle>
              <ul className="ruled">
                {open.map((t) => (
                  <li key={t.id} className="py-3">
                    <Link to={`/tournaments/${t.id}`} className="text-lg font-bold hover:underline">{t.name}</Link>
                    <p className="text-slate">{FORMAT_LABEL[t.format]}, {TOURNAMENT_STATUS_LABEL[t.status].toLowerCase()}, {t.participantCount} spillere</p>
                  </li>
                ))}
              </ul>
            </section>
          )}
        </div>
      </div>
    </div>
  );
}
