import { useState } from 'react';
import { Link, useParams } from 'react-router';
import { Area, AreaChart, CartesianGrid, ReferenceDot, ResponsiveContainer, Tooltip, XAxis, YAxis } from 'recharts';
import { ProblemScreen } from '../components/ErrorScreens';
import { GameList } from '../components/GameList';
import { GradeBadge } from '../components/GradeBadge';
import { Honours } from '../components/Honours';
import { MatchupCard } from '../components/MatchupCard';
import { PlayerPicker } from '../components/PlayerPicker';
import { clothOf } from '../components/Poster';
import { Empty, Form, Loading, MoreLink, PlayerBadge, PlayerLink, RecordBar, SectionTitle } from '../components/ui';
import { useAuth } from '../lib/auth';
import { CATEGORY_LABEL, CLASSIFICATION_LABEL, decimal, formatDate, FORMAT_LABEL } from '../lib/format';
import { GRADE_ORDER } from '../lib/grades';
import { openingPath, openingTitle } from '../lib/openings';
import { playerColour, playerTint } from '../lib/players';
import type { Category, GameListItem, Matchup, OpeningRecord, Placing, PlayerRef, PlayerStats, RatingPoint, User } from '../lib/types';
import { useApi } from '../lib/useApi';

const CATEGORIES: Category[] = ['BLITZ', 'RAPID', 'CLASSICAL'];
const pct = (part: number, whole: number) => (whole === 0 ? 0 : Math.round((part / whole) * 100));

/** The time control the player has played most, so the page opens on something. */
function mostPlayed(s: PlayerStats | null): Category {
  if (!s) return 'RAPID';
  return CATEGORIES.reduce((best, c) => (s.ratings[c].ratedGames > s.ratings[best].ratedGames ? c : best), 'RAPID' as Category);
}

export default function PlayerPage() {
  const { id } = useParams();
  const { user: me } = useAuth();
  const stats = useApi<PlayerStats>(`/api/users/${id}/stats`);
  const games = useApi<GameListItem[]>(`/api/users/${id}/games?limit=15`);
  const [chosen, setChosen] = useState<Category | null>(null);
  const category = chosen ?? mostPlayed(stats.data);
  const history = useApi<RatingPoint[]>(stats.data ? `/api/users/${id}/rating-history?category=${category}` : null);

  if (stats.error && !stats.data) return <ProblemScreen error={stats.error} />;
  if (!stats.data) return <Loading label="Henter spilleren" />;
  // The page is published a few minutes before the server is: a server from before these existed must not break it.
  const s: PlayerStats = { ...{ badgeGoals: [], placings: [], moveGrades: {}, checkmates: 0 }, ...stats.data };

  return (
    <div className="flex flex-col gap-14">
      <div>
        <PlayerCard s={s} category={category} onCategory={setChosen} />
        <RatingChart history={history.data} loading={history.loading} category={category} player={s.user} />
      </div>
      <Summary s={s} />
      <Results s={s} />
      {s.analysedGames > 0 && Object.keys(s.moveGrades).length > 0 && <MoveQuality grades={s.moveGrades} games={s.analysedGames} />}

      <section aria-labelledby="merker">
        <SectionTitle id="merker" aside={<span className="font-bold text-sage tabular">{s.badges.length} av {s.badges.length + s.badgeGoals.length}</span>}>Merker</SectionTitle>
        <Honours won={s.badges} goals={s.badgeGoals} />
      </section>

      {s.placings.length > 0 && <Placings list={s.placings} />}

      {s.opponents.length > 0 && (
        <section aria-labelledby="motfamilien">
          <SectionTitle id="motfamilien">Mot familien</SectionTitle>
          <ul className="panel ruled">
            {s.opponents.map((o) => (
              <li key={o.user.id} className="grid grid-cols-[1fr_auto] items-center gap-x-5 gap-y-2 px-5 py-3.5 sm:grid-cols-[13rem_1fr_7rem]">
                <PlayerLink player={o.user} badge className="text-lg" />
                <span className="order-last col-span-2 sm:order-none sm:col-span-1"><RecordBar wins={o.wins} draws={o.draws} losses={o.losses} label={`${o.wins} seire, ${o.draws} remis og ${o.losses} tap mot ${o.user.displayName}`} /></span>
                <span className="text-right font-bold tabular">{o.wins}–{o.draws}–{o.losses}</span>
              </li>
            ))}
          </ul>
        </section>
      )}

      {me && String(me.id) !== id && <HeadToHead a={me.id} b={Number(id)} category={category} />}
      {me && String(me.id) === id && <Compare me={me.id} category={category} />}

      <section aria-labelledby="apninger">
        <SectionTitle id="apninger" aside={<MoreLink to="/apninger">Alle åpninger</MoreLink>}>Favorittåpninger</SectionTitle>
        {s.openingsAsWhite.length === 0 && s.openingsAsBlack.length === 0 ? (
          <Empty>Ingen åpninger ennå. De finnes når trekkene i partiene er registrert.</Empty>
        ) : (
          <div className="grid gap-6 md:grid-cols-2">
            <Openings title="Med hvite brikker" records={s.openingsAsWhite} />
            <Openings title="Med svarte brikker" records={s.openingsAsBlack} />
          </div>
        )}
      </section>

      <section aria-labelledby="partier">
        <SectionTitle id="partier">Siste partier</SectionTitle>
        {games.data?.length === 0 && <Empty>Ingen partier ennå.</Empty>}
        {games.data && games.data.length > 0 && <GameList games={games.data} highlightUser={Number(id)} />}
      </section>
    </div>
  );
}

/** The player's own card, in their colour. The three ratings are also the switch for the graph under it. */
function PlayerCard({ s, category, onCategory }: { s: PlayerStats; category: Category; onCategory: (c: Category) => void }) {
  const titles = s.placings.filter((p) => p.rank === 1).length;
  return (
    <header className="relative overflow-hidden rounded-t-2xl p-6 shadow-[inset_0_1px_0_rgb(255_255_255/0.18)] sm:p-9"
      style={{ background: `radial-gradient(110% 150% at 12% 0%, ${playerColour(s.user.id)}, color-mix(in oklab, ${playerColour(s.user.id)} 38%, var(--color-table-deep)) 75%)` }}>
      <div className="flex flex-wrap items-center gap-x-7 gap-y-4">
        <PlayerBadge player={s.user} size="2xl" className="ring-4 ring-white/25 max-sm:h-20 max-sm:w-20 max-sm:text-5xl" />
        <div className="min-w-0">
          <h1 className={s.user.displayName.length > 14 ? 'text-4xl sm:text-6xl' : 'text-5xl sm:text-7xl'}>{s.user.displayName}</h1>
          <p className="mt-2 flex flex-wrap items-center gap-x-4 gap-y-2 text-lg">
            <span>{s.games === 1 ? '1 parti' : `${s.games} partier`}</span>
            {titles > 0 && <span className="font-bold text-brass">{titles === 1 ? 'Én turneringsseier' : `${titles} turneringsseire`}</span>}
            {s.recentForm.length > 0 && <Form results={s.recentForm} />}
          </p>
        </div>
      </div>
      <div role="tablist" aria-label="Tidskontroll" className="relative mt-8 grid grid-cols-3 gap-2 sm:gap-4">
        {CATEGORIES.map((c) => {
          const active = c === category;
          return (
            <button key={c} type="button" role="tab" aria-selected={active} aria-label={CATEGORY_LABEL[c]} onClick={() => onCategory(c)}
              className={`press min-w-0 rounded-xl px-2.5 py-3 text-left sm:px-5 ${active ? 'bg-ivory text-ink shadow-[0_10px_20px_-10px_rgb(0_0_0/0.7)]' : 'bg-black/25 hover:bg-black/40'}`}>
              <span className="block text-sm font-bold sm:text-base">{CATEGORY_LABEL[c]}</span>
              <span className="block font-display text-2xl font-extrabold leading-tight sm:text-6xl">{s.ratings[c].rating}</span>
              <span className="block text-xs opacity-80 sm:text-sm">Topp {s.ratings[c].peak}<span className="hidden sm:inline">, {s.ratings[c].ratedGames} partier</span></span>
            </button>
          );
        })}
      </div>
    </header>
  );
}

function RatingChart({ history, loading, category, player }: { history: RatingPoint[] | null; loading: boolean; category: Category; player: PlayerRef }) {
  const name = CATEGORY_LABEL[category].toLowerCase();
  const tint = playerTint(player.id);
  if (!history || history.length < 2) {
    return <div className="grid h-72 place-items-center rounded-b-2xl bg-panel text-sage">{history || !loading ? `Ingen ratede partier i ${name} ennå.` : ''}</div>;
  }
  const data = history.map((p, i) => ({ ...p, index: i }));
  const peak = data.reduce((best, p) => (p.rating > best.rating ? p : best));
  return (
    <div className="h-72 rounded-b-2xl bg-panel px-3 pb-2 pt-5" role="img" aria-label={`Graf over rating i ${name}`}>
      <ResponsiveContainer width="100%" height="100%">
        <AreaChart data={data} margin={{ top: 18, right: 22, bottom: 0, left: -6 }}>
          <defs>
            <linearGradient id="rating-fill" x1="0" y1="0" x2="0" y2="1">
              <stop offset="0%" stopColor={tint} stopOpacity={0.32} /><stop offset="100%" stopColor={tint} stopOpacity={0} />
            </linearGradient>
          </defs>
          <CartesianGrid stroke="#2c6751" vertical={false} />
          <XAxis dataKey="index" tick={false} axisLine={{ stroke: '#2c6751' }} tickLine={false} height={8} />
          <YAxis domain={['dataMin - 15', 'dataMax + 15']} tick={{ fontSize: 14, fill: '#b7d2c4' }} allowDecimals={false} axisLine={false} tickLine={false} />
          <Tooltip cursor={{ stroke: '#b7d2c4', strokeDasharray: '4 4' }} contentStyle={{ background: '#faf3e2', border: 0, borderRadius: 10, color: '#1c150c', fontWeight: 700 }} itemStyle={{ color: '#1c150c' }}
            formatter={(value) => [value, 'Rating']} labelFormatter={(index) => (Number(index) === 0 ? 'Start' : formatDate(data[Number(index)]?.at))} />
          <Area type="monotone" dataKey="rating" stroke={tint} strokeWidth={3} fill="url(#rating-fill)" dot={false} activeDot={{ r: 6, fill: tint, stroke: '#164636', strokeWidth: 2 }} isAnimationActive={false} />
          <ReferenceDot x={peak.index} y={peak.rating} r={6} fill="#ecbb52" stroke="#164636" strokeWidth={2} label={{ value: `Topp ${peak.rating}`, position: peak.index > data.length * 0.85 ? 'left' : peak.index < data.length * 0.15 ? 'right' : 'top', offset: 10, fill: '#ecbb52', fontSize: 14, fontWeight: 700 }} />
        </AreaChart>
      </ResponsiveContainer>
    </div>
  );
}

/** A few plain sentences: the page at a glance, for anyone who does not read tables. */
function Summary({ s }: { s: PlayerStats }) {
  if (s.games === 0) return null;
  const name = s.user.displayName;
  const sentences = [
    `${name} har spilt ${s.games === 1 ? '1 parti' : `${s.games} partier`} og vunnet ${s.wins} av dem (${pct(s.wins, s.games)} %).`,
  ];
  if (s.bestWin) sentences.push(`Beste seier var mot ${s.bestWin.opponent.displayName}, som da hadde ${s.bestWin.opponentRating} i rating.`);
  if (s.currentStreak && s.currentStreak.type === 'WIN' && s.currentStreak.length >= 2) sentences.push(`Akkurat nå: ${s.currentStreak.length} seire på rad.`);
  const favourite = s.openingsAsWhite[0];
  if (favourite) sentences.push(`Favoritten med hvit er ${openingTitle(favourite.family)}.`);
  return (
    <section aria-labelledby="kortfortalt" className="-mt-4">
      <h2 id="kortfortalt" className="sr-only">Kort fortalt</h2>
      <p className="max-w-3xl text-xl leading-relaxed sm:text-2xl sm:leading-relaxed">{sentences.join(' ')}</p>
      {s.bestWin && <MoreLink to={`/matches/${s.bestWin.gameId}`} className="mt-2">Se den beste seieren</MoreLink>}
    </section>
  );
}

function Results({ s }: { s: PlayerStats }) {
  const streak = s.currentStreak;
  return (
    <section aria-labelledby="statistikk">
      <SectionTitle id="statistikk">Resultater</SectionTitle>
      {s.games === 0 ? <Empty>Ingen ferdige partier ennå.</Empty> : (
        <div className="panel p-5 sm:p-7">
          <RecordBar wins={s.wins} draws={s.draws} losses={s.losses} className="h-6" />
          <p className="mt-3 text-lg">{s.games} partier: {s.wins} seire, {s.draws} remis, {s.losses} tap</p>
          <div className="mt-6 grid gap-6 sm:grid-cols-2">
            {([['Med hvitt', s.asWhite], ['Med svart', s.asBlack]] as const).map(([label, r]) => (
              <div key={label}>
                <p className="mb-2 flex justify-between"><span className="font-bold">{label}</span><span className="tabular">{r.wins}–{r.draws}–{r.losses}, {pct(r.wins, r.games)} % seier</span></p>
                <RecordBar wins={r.wins} draws={r.draws} losses={r.losses} />
              </div>
            ))}
          </div>
        </div>
      )}
      <dl className="mt-8 grid grid-cols-2 gap-x-6 gap-y-8 lg:grid-cols-4">
        <Stat label="Lengste seiersrekke" value={String(s.longestWinStreak)} />
        <Stat label="Rekken akkurat nå" value={streak ? `${streak.length} ${streak.type === 'WIN' ? (streak.length === 1 ? 'seier' : 'seire') : streak.type === 'DRAW' ? 'remis' : 'tap'}` : '–'} />
        <Stat label="Sjakkmatter" value={String(s.checkmates)} />
        <Stat label="Nøyaktighet i snitt" value={s.averageAccuracy !== null ? `${s.averageAccuracy} %` : '–'}
          note={s.analysedGames ? `${s.analysedGames === 1 ? '1 analysert parti' : `${s.analysedGames} analyserte partier`}, ${decimal(s.blundersPerGame)} bukker per parti` : 'Ingen analyserte partier'} />
      </dl>
      {(s.nemesis || s.favouriteOpponent) && (
        <div className="mt-8 grid gap-4 sm:grid-cols-2">
          {s.nemesis && <Rival title="Erkefienden" player={s.nemesis.user} text={`Har bare tatt ${decimal(s.nemesis.score)} poeng på ${s.nemesis.games} partier`} />}
          {s.favouriteOpponent && <Rival title="Oftest ved brettet" player={s.favouriteOpponent.user} text={`${s.favouriteOpponent.games} partier mot hverandre`} />}
        </div>
      )}
    </section>
  );
}

function Stat({ label, value, note }: { label: string; value: string; note?: string }) {
  return (
    <div className="flex flex-col-reverse justify-end">
      {note && <dd className="text-sm text-sage">{note}</dd>}
      <dt className="text-sage">{label}</dt>
      <dd className="font-display text-4xl font-extrabold sm:text-5xl">{value}</dd>
    </div>
  );
}

function Rival({ title, player, text }: { title: string; player: PlayerRef; text: string }) {
  return (
    <Link viewTransition to={`/players/${player.id}`} className="press group flex items-center gap-4 rounded-2xl bg-panel p-5 hover:bg-raise">
      <PlayerBadge player={player} size="lg" />
      <span><span className="text-sage">{title}</span><span className="block font-display text-2xl font-extrabold group-hover:underline">{player.displayName}</span><span className="text-sm text-sage">{text}</span></span>
    </Link>
  );
}

/** How the player's own moves have been graded, over every analysed game. */
function MoveQuality({ grades, games }: { grades: Record<string, number>; games: number }) {
  const shown = GRADE_ORDER.filter((g) => grades[g]);
  const most = Math.max(...shown.map((g) => grades[g]));
  return (
    <section aria-labelledby="trekk">
      <SectionTitle id="trekk">Trekkene</SectionTitle>
      <p className="-mt-2 mb-4 text-sage">{games === 1 ? 'Fra ett analysert parti.' : `Fra ${games} analyserte partier.`}</p>
      <ul className="panel grid gap-x-10 gap-y-3 p-5 sm:grid-cols-2 sm:p-7">
        {shown.map((g) => (
          <li key={g} className="grid grid-cols-[1.75rem_8rem_1fr_3rem] items-center gap-3">
            <GradeBadge grade={g} className="h-7 w-7" />
            <span className="font-bold">{CLASSIFICATION_LABEL[g]}</span>
            <span aria-hidden="true" className="h-2.5 overflow-hidden rounded-full bg-table-deep"><span className="grow-x block h-full rounded-full bg-sage" style={{ width: `${(grades[g] / most) * 100}%` }} /></span>
            <span className="text-right font-display text-xl font-extrabold">{grades[g]}</span>
          </li>
        ))}
      </ul>
    </section>
  );
}

/** Finished tournaments as a row of small pennants. */
function Placings({ list }: { list: Placing[] }) {
  return (
    <section aria-labelledby="turneringer">
      <SectionTitle id="turneringer">Turneringer</SectionTitle>
      <ul className="flex snap-x gap-4 overflow-x-auto pb-3">
        {list.map((p) => {
          const cloth = clothOf(p.tournamentId);
          return (
            <li key={p.tournamentId} className="w-44 shrink-0 snap-start">
              <Link viewTransition to={`/tournaments/${p.tournamentId}`} className="press group flex h-52 flex-col items-center px-4 pt-5 text-center [clip-path:polygon(0_0,100%_0,100%_86%,50%_100%,0_86%)]"
                style={{ background: `linear-gradient(${cloth.from}, ${cloth.to})` }}>
                <span className={`font-display text-6xl font-extrabold leading-none ${p.rank === 1 ? 'text-brass' : ''}`}>{p.rank}.</span>
                <span className="text-sm opacity-85">av {p.players}</span>
                <span className="mt-2 line-clamp-2 font-bold leading-tight group-hover:underline">{p.name}</span>
                <span className="mt-1 text-xs opacity-85">{FORMAT_LABEL[p.format]}</span>
              </Link>
            </li>
          );
        })}
      </ul>
    </section>
  );
}

function Openings({ title, records }: { title: string; records: OpeningRecord[] }) {
  return (
    <div>
      <h3 className="mb-3 text-xl text-sage">{title}</h3>
      {records.length === 0 ? <p className="text-sage">Ingen ennå.</p> : (
        <ul className="panel ruled overflow-hidden">
          {records.map((r) => (
            <li key={r.family}>
              <Link viewTransition to={openingPath(r.family)} className="press block px-5 py-3.5 hover:bg-raise">
                <span className="mb-2 flex items-baseline justify-between gap-3">
                  <span className="font-bold">{openingTitle(r.family)}</span>
                  <span className="shrink-0 text-sm text-sage tabular">{r.games === 1 ? '1 parti' : `${r.games} partier`}</span>
                </span>
                <RecordBar wins={r.wins} draws={r.draws} losses={r.losses} className="h-2" />
              </Link>
            </li>
          ))}
        </ul>
      )}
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
      {other !== '' && <div className="mt-5"><HeadToHead a={me} b={other} category={category} /></div>}
    </section>
  );
}
