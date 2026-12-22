import { useState } from 'react';
import { Link, useParams } from 'react-router';
import { CartesianGrid, Line, LineChart, ResponsiveContainer, Tooltip, XAxis, YAxis } from 'recharts';
import { Table } from '../components/Board';
import { ProblemScreen } from '../components/ErrorScreens';
import { GameList } from '../components/GameList';
import { MatchupCard } from '../components/MatchupCard';
import { PlayerPicker } from '../components/PlayerPicker';
import { Empty, Form, Loading, PlayerBadge, PlayerLink, SectionTitle, Tabs } from '../components/ui';
import { useAuth } from '../lib/auth';
import { CATEGORY_LABEL, decimal, formatDate } from '../lib/format';
import { openingPath, openingTitle } from '../lib/openings';
import { playerColour } from '../lib/players';
import type { Category, GameListItem, Matchup, OpeningRecord, PlayerStats, RatingPoint, User } from '../lib/types';
import { useApi } from '../lib/useApi';

const CATEGORIES: Category[] = ['BLITZ', 'RAPID', 'CLASSICAL'];
const pct = (part: number, whole: number) => (whole === 0 ? 0 : Math.round((part / whole) * 100));

export default function PlayerPage() {
  const { id } = useParams();
  const { user: me } = useAuth();
  const [category, setCategory] = useState<Category>('RAPID');
  const stats = useApi<PlayerStats>(`/api/users/${id}/stats`);
  const history = useApi<RatingPoint[]>(`/api/users/${id}/rating-history?category=${category}`);
  const games = useApi<GameListItem[]>(`/api/users/${id}/games?limit=15`);

  if (stats.error) return <ProblemScreen error={stats.error} />;
  if (!stats.data) return <Loading label="Henter spilleren" />;
  const s = stats.data;

  return (
    <div className="flex flex-col gap-12">
      <Table className="text-snow">
        <div className="flex flex-wrap items-center gap-5">
          <PlayerBadge player={s.user} size="xl" />
          <div>
            <h1 className="text-5xl sm:text-6xl">{s.user.displayName}</h1>
            <p className="text-lg text-birch">@{s.user.username}</p>
          </div>
        </div>
        <dl className="mt-8 grid grid-cols-3 gap-2 sm:max-w-2xl sm:gap-6">
          {CATEGORIES.map((c) => (
            <div key={c} className={`min-w-0 rounded-lg px-2 py-3 sm:px-4 ${c === category ? 'bg-snow text-ink' : 'bg-felt-deep/60'}`}>
              <dt className={`text-sm font-bold sm:text-base ${c === category ? 'text-walnut' : 'text-birch'}`}>{CATEGORY_LABEL[c]}</dt>
              <dd className="font-display text-2xl font-bold sm:text-5xl">{s.ratings[c].rating}</dd>
              <dd className={`text-sm ${c === category ? 'text-slate' : 'text-birch'}`}>Topp {s.ratings[c].peak}, {s.ratings[c].ratedGames} partier</dd>
            </div>
          ))}
        </dl>
      </Table>

      <Summary s={s} />

      <section aria-labelledby="ratingutvikling">
        <SectionTitle id="ratingutvikling" aside={<Tabs label="Kategori" value={category} onChange={setCategory} options={CATEGORIES.map((c) => ({ value: c, label: CATEGORY_LABEL[c] }))} />}>
          Ratingutvikling
        </SectionTitle>
        {history.data && history.data.length > 1 ? (
          <div className="h-72 rounded-xl border-2 border-mist bg-card p-3" aria-label={`Graf over rating i ${CATEGORY_LABEL[category].toLowerCase()}`}>
            <ResponsiveContainer width="100%" height="100%">
              <LineChart data={history.data.map((p, i) => ({ ...p, index: i }))} margin={{ top: 8, right: 12, bottom: 0, left: -8 }}>
                <CartesianGrid stroke="#e2d7c2" vertical={false} />
                <XAxis dataKey="index" tick={false} axisLine={{ stroke: '#e2d7c2' }} />
                <YAxis domain={['dataMin - 20', 'dataMax + 20']} tick={{ fontSize: 14, fill: '#6b5e50' }} allowDecimals={false} />
                <Tooltip formatter={(value) => [value, 'Rating']} labelFormatter={(index) => formatDate(history.data![Number(index)]?.at)} />
                <Line type="monotone" dataKey="rating" stroke={playerColour(s.user.id)} strokeWidth={3} dot={{ r: 3.5, fill: '#b8893b', stroke: 'none' }} isAnimationActive={false} />
              </LineChart>
            </ResponsiveContainer>
          </div>
        ) : (
          <Empty>Ingen ratede partier i {CATEGORY_LABEL[category].toLowerCase()} ennå.</Empty>
        )}
      </section>

      <section aria-labelledby="statistikk" className="grid gap-10 md:grid-cols-2">
        <div>
          <SectionTitle id="statistikk">Resultater</SectionTitle>
          {s.games === 0 ? <Empty>Ingen ferdige partier ennå.</Empty> : (
            <>
              <div className="flex h-5 overflow-hidden rounded-full border-2 border-walnut" aria-hidden="true">
                <div className="bg-moss" style={{ width: `${pct(s.wins, s.games)}%` }} />
                <div className="bg-mist" style={{ width: `${pct(s.draws, s.games)}%` }} />
                <div className="bg-berry" style={{ width: `${pct(s.losses, s.games)}%` }} />
              </div>
              <p className="mt-2 text-lg">{s.games} partier: {s.wins} seire, {s.draws} remis, {s.losses} tap</p>
              <table className="mt-4 w-full tabular">
                <thead><tr className="border-b-2 border-brass text-left text-slate"><th className="py-1.5 font-bold">Farge</th><th className="font-bold">Partier</th><th className="font-bold">S–R–T</th><th className="font-bold">Seier %</th></tr></thead>
                <tbody>
                  {([['Hvit', s.asWhite], ['Svart', s.asBlack]] as const).map(([label, r]) => (
                    <tr key={label} className="border-b border-mist"><th scope="row" className="py-2 text-left font-bold">{label}</th><td>{r.games}</td><td>{r.wins}–{r.draws}–{r.losses}</td><td>{pct(r.wins, r.games)} %</td></tr>
                  ))}
                </tbody>
              </table>
              <div className="mt-4 flex items-center gap-3"><span className="font-bold text-slate">Form</span><Form results={s.recentForm} /></div>
            </>
          )}
        </div>
        <dl className="grid grid-cols-2 content-start gap-x-6 gap-y-6">
          <Stat label="Lengste seiersrekke" value={String(s.longestWinStreak)} />
          <Stat label="Nåværende rekke" value={s.currentStreak ? `${s.currentStreak.length} ${s.currentStreak.type === 'WIN' ? 'seire' : s.currentStreak.type === 'DRAW' ? 'remis' : 'tap'}` : '–'} />
          <Stat label="Snittnøyaktighet" value={s.averageAccuracy !== null ? `${s.averageAccuracy} %` : '–'} note={s.analysedGames ? `${s.analysedGames} analyserte partier` : 'Ingen analyserte partier'} />
          <Stat label="Bukker per parti" value={s.analysedGames ? String(s.blundersPerGame) : '–'} />
          <div><dt className="text-slate">Erkefiende</dt><dd className="mt-1">{s.nemesis ? <><PlayerLink player={s.nemesis.user} badge /> <span className="block text-sm text-slate">{decimal(s.nemesis.score)} poeng av {s.nemesis.games}</span></> : '–'}</dd></div>
          <div><dt className="text-slate">Oftest motstander</dt><dd className="mt-1">{s.favouriteOpponent ? <><PlayerLink player={s.favouriteOpponent.user} badge /> <span className="block text-sm text-slate tabular">{s.favouriteOpponent.games} partier</span></> : '–'}</dd></div>
        </dl>
      </section>

      {s.opponents.length > 0 && (
        <section aria-labelledby="motfamilien">
          <SectionTitle id="motfamilien">Mot familien</SectionTitle>
          <ul className="ruled rounded-xl border-2 border-mist bg-card">
            {s.opponents.map((o) => (
              <li key={o.user.id} className="grid grid-cols-[1fr_auto] items-center gap-x-4 gap-y-2 px-4 py-3 sm:grid-cols-[14rem_8rem_1fr]">
                <PlayerLink player={o.user} badge className="text-lg" />
                <span className="text-right tabular sm:text-left">{o.wins}–{o.draws}–{o.losses}<span className="block text-sm text-slate">{o.games} partier</span></span>
                <span className="col-span-2 flex h-3 overflow-hidden rounded-full border border-walnut sm:col-span-1" role="img"
                  aria-label={`${o.wins} seire, ${o.draws} remis og ${o.losses} tap mot ${o.user.displayName}`}>
                  <span className="bg-moss" style={{ width: `${pct(o.wins, o.games)}%` }} />
                  <span className="bg-mist" style={{ width: `${pct(o.draws, o.games)}%` }} />
                  <span className="bg-berry" style={{ width: `${pct(o.losses, o.games)}%` }} />
                </span>
              </li>
            ))}
          </ul>
        </section>
      )}

      <section aria-labelledby="apninger">
        <SectionTitle id="apninger" aside={<Link to="/apninger" className="font-bold text-felt underline underline-offset-4">Alle åpninger</Link>}>
          Favorittåpninger
        </SectionTitle>
        {s.openingsAsWhite.length === 0 && s.openingsAsBlack.length === 0 ? (
          <Empty>Ingen åpninger ennå. De finnes når trekkene i partiene er registrert.</Empty>
        ) : (
          <div className="grid gap-6 md:grid-cols-2">
            <Openings title="Med hvite brikker" records={s.openingsAsWhite} />
            <Openings title="Med svarte brikker" records={s.openingsAsBlack} />
          </div>
        )}
      </section>

      {s.badges.length > 0 && (
        <section aria-labelledby="merker">
          <SectionTitle id="merker">Merker</SectionTitle>
          <ul className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
            {s.badges.map((b) => (
              <li key={b.code} className="flex items-center gap-4">
                <span className="grid h-14 w-14 shrink-0 place-items-center rounded-full bg-brass font-display text-2xl text-ink ring-4 ring-birch" aria-hidden="true">
                  {BADGE_GLYPH[b.code] ?? '★'}
                </span>
                <span>
                  <span className="block text-lg font-bold">{b.title}</span>
                  <span className="text-slate">{b.description}</span>
                </span>
              </li>
            ))}
          </ul>
        </section>
      )}

      {me && String(me.id) !== id && <HeadToHead a={me.id} b={Number(id)} category={category} />}
      {me && String(me.id) === id && <Compare me={me.id} category={category} />}

      <section aria-labelledby="partier">
        <SectionTitle id="partier">Siste partier</SectionTitle>
        {games.data?.length === 0 && <Empty>Ingen partier ennå.</Empty>}
        {games.data && games.data.length > 0 && <GameList games={games.data} highlightUser={Number(id)} />}
      </section>
    </div>
  );
}

const BADGE_GLYPH: Record<string, string> = {
  FIRST_WIN: '♙', TEN_GAMES: '10', FIFTY_GAMES: '50', WIN_STREAK_5: '♞', GIANT_KILLER: '♜', ALL_ROUNDER: '♝',
  SHARPSHOOTER: '◎', BRILLIANT: '!!', TOURNAMENT_WINNER: '♚',
};

/** A few plain sentences: the page at a glance, for anyone who does not read tables. */
function Summary({ s }: { s: PlayerStats }) {
  if (s.games === 0) return null;
  const name = s.user.displayName;
  const sentences = [
    `${name} har spilt ${s.games} partier og vunnet ${s.wins} av dem (${pct(s.wins, s.games)} %).`,
  ];
  if (s.bestWin) sentences.push(`Beste seier var mot ${s.bestWin.opponent.displayName}, som da hadde ${s.bestWin.opponentRating} i rating.`);
  if (s.currentStreak && s.currentStreak.type === 'WIN' && s.currentStreak.length >= 2) sentences.push(`Akkurat nå: ${s.currentStreak.length} seire på rad.`);
  const favourite = s.openingsAsWhite[0];
  if (favourite) sentences.push(`Favoritten med hvit er ${openingTitle(favourite.family)}.`);
  return (
    <section aria-labelledby="kortfortalt" className="rounded-xl border-l-8 border-brass bg-card px-5 py-4">
      <h2 id="kortfortalt" className="text-2xl text-felt">Kort fortalt</h2>
      <p className="mt-2 max-w-3xl text-lg">{sentences.join(' ')}</p>
      {s.bestWin && <Link to={`/matches/${s.bestWin.gameId}`} className="mt-2 inline-flex min-h-10 items-center font-bold text-felt underline underline-offset-4">Se den beste seieren</Link>}
    </section>
  );
}

function Openings({ title, records }: { title: string; records: OpeningRecord[] }) {
  return (
    <div>
      <h3 className="mb-2 text-xl text-walnut">{title}</h3>
      {records.length === 0 ? <p className="text-slate">Ingen ennå.</p> : (
        <ul className="ruled rounded-xl border-2 border-mist bg-card">
          {records.map((r) => (
            <li key={r.family}>
              <Link to={openingPath(r.family)} className="flex items-center justify-between gap-3 px-4 py-3 hover:bg-snow">
                <span className="font-bold">{openingTitle(r.family)}</span>
                <span className="text-right tabular">{r.wins}–{r.draws}–{r.losses}<span className="block text-sm text-slate">{r.games === 1 ? '1 parti' : `${r.games} partier`}</span></span>
              </Link>
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}

function Stat({ label, value, note }: { label: string; value: string; note?: string }) {
  return (
    <div>
      <dt className="text-slate">{label}</dt>
      <dd className="font-display text-3xl font-bold">{value}</dd>
      {note && <dd className="text-sm text-slate">{note}</dd>}
    </div>
  );
}

function HeadToHead({ a, b, category }: { a: number; b: number; category: Category }) {
  const matchup = useApi<Matchup>(`/api/matchups?a=${a}&b=${b}&category=${category}`);
  return matchup.data ? (
    <section aria-labelledby="innbyrdes">
      <SectionTitle id="innbyrdes">Du mot {matchup.data.playerB.displayName}</SectionTitle>
      <MatchupCard matchup={matchup.data} />
    </section>
  ) : null;
}

function Compare({ me, category }: { me: number; category: Category }) {
  const users = useApi<User[]>('/api/users');
  const [other, setOther] = useState<number | ''>('');
  return (
    <section aria-labelledby="sammenlign">
      <SectionTitle id="sammenlign">Sammenlign med</SectionTitle>
      <div className="max-w-xs"><PlayerPicker label="Motstander" users={users.data ?? []} value={other} onChange={setOther} exclude={me} /></div>
      {other !== '' && <div className="mt-4"><HeadToHead a={me} b={other} category={category} /></div>}
    </section>
  );
}
