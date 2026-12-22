import { useState } from 'react';
import { Link } from 'react-router';
import { Podium } from '../components/Podium';
import { Delta, Empty, ErrorNotice, Form, Loading, PageTitle, PlayerBadge, SectionTitle, Tabs } from '../components/ui';
import { useAuth } from '../lib/auth';
import { CATEGORY_LABEL } from '../lib/format';
import type { Category, FamilyRecords, LeaderboardRow, RecordEntry } from '../lib/types';
import { useApi } from '../lib/useApi';

function Ranking({ rows, category, me }: { rows: LeaderboardRow[]; category: Category; me?: number }) {
  const head = 'px-2 py-3 text-right text-sm font-bold text-sage';
  return (
    <div className="panel overflow-hidden">
      <table className="w-full" aria-label={`Toppliste i ${CATEGORY_LABEL[category].toLowerCase()}`}>
        <thead>
          <tr className="border-b-2 border-line">
            <th scope="col" className="w-10 py-3 pl-3 sm:w-14 sm:pl-5"><span className="sr-only">Plass</span></th>
            <th scope="col" className="px-2 py-3 text-left text-sm font-bold text-sage">Spiller</th>
            <th scope="col" className={`${head} hidden md:table-cell`}>Form</th>
            <th scope="col" className={`${head} hidden md:table-cell`}>S–R–T</th>
            <th scope="col" className={`${head} whitespace-nowrap`}><span className="sm:hidden">30 d.</span><span className="hidden sm:inline">30 dager</span></th>
            <th scope="col" className={`${head} pr-4 sm:pr-5`}>Rating</th>
          </tr>
        </thead>
        <tbody>
          {rows.map((row) => (
            <tr key={row.user.id} className={`border-b border-line/60 last:border-0 ${row.user.id === me ? 'bg-raise/60' : ''}`}>
              <td className={`py-3 pl-3 font-display text-xl sm:pl-5 sm:text-2xl font-extrabold ${row.rank === 1 ? 'text-brass' : 'text-sage'}`}>{row.rank}</td>
              <td className="px-2 py-3">
                <Link viewTransition to={`/players/${row.user.id}`} className="inline-flex items-center gap-3 text-lg font-bold hover:underline">
                  <PlayerBadge player={row.user} className="max-sm:h-8 max-sm:w-8 max-sm:text-base" />
                  <span className="leading-tight">
                    {row.user.displayName}
                    <span className="block text-sm font-normal text-sage md:hidden">{row.wins}–{row.draws}–{row.losses}</span>
                  </span>
                </Link>
              </td>
              <td className="hidden px-2 py-3 text-right md:table-cell"><Form results={row.form} /></td>
              <td className="hidden px-2 py-3 text-right tabular md:table-cell">{row.wins}–{row.draws}–{row.losses}</td>
              <td className="px-2 py-3 text-right">{row.change30d === 0 ? <span className="text-sage">0</span> : <Delta value={row.change30d} />}</td>
              <td className="py-3 pl-1 pr-4 text-right font-display text-xl sm:pr-5 font-extrabold sm:text-3xl">{row.rating}</td>
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}

const RECORDS: { key: keyof FamilyRecords; title: string; unit: (v: number) => string; empty: string }[] = [
  { key: 'mostWins', title: 'Flest seire', unit: (v) => `${v} seire`, empty: 'Ingen seire ennå.' },
  { key: 'longestWinStreak', title: 'Lengste seiersrekke', unit: (v) => `${v} på rad`, empty: 'Ingen seire ennå.' },
  { key: 'climbers', title: 'Månedens klatrer', unit: (v) => `+${v} rating`, empty: 'Ingen har gått opp de siste 30 dagene.' },
  { key: 'bestAccuracy', title: 'Mest nøyaktig', unit: (v) => `${v.toFixed(1)} % i snitt`, empty: 'Trenger minst tre analyserte partier per spiller.' },
  { key: 'tournamentWins', title: 'Turneringsseire', unit: (v) => (v === 1 ? '1 turnering' : `${v} turneringer`), empty: 'Ingen turnering er avsluttet ennå.' },
  { key: 'mostGames', title: 'Flest partier', unit: (v) => `${v} partier`, empty: 'Ingen partier ennå.' },
];

function RecordCard({ title, entries, unit, empty }: { title: string; entries: RecordEntry[]; unit: (v: number) => string; empty: string }) {
  const [first, ...rest] = entries;
  return (
    <section aria-label={title} className="panel flex flex-col p-5">
      <h3 className="text-lg text-sage">{title}</h3>
      {first ? (
        <>
          <Link viewTransition to={`/players/${first.user.id}`} className="press group mt-3 flex items-center gap-4">
            <PlayerBadge player={first.user} size="lg" />
            <span>
              <span className="block font-display text-3xl font-extrabold">{unit(first.value)}</span>
              <span className="text-lg font-bold group-hover:underline">{first.user.displayName}</span>
            </span>
          </Link>
          {rest.length > 0 && (
            <ol className="mt-4 border-t border-line pt-3 text-sage" start={2}>
              {rest.map((entry, i) => (
                <li key={entry.user.id}>{i + 2}. {entry.user.displayName}, {unit(entry.value)}</li>
              ))}
            </ol>
          )}
        </>
      ) : (
        <p className="mt-3">{empty}</p>
      )}
    </section>
  );
}

export default function LeaderboardPage() {
  const { user } = useAuth();
  const [category, setCategory] = useState<Category>('RAPID');
  const board = useApi<LeaderboardRow[]>(`/api/leaderboard?category=${category}`);
  const records = useApi<FamilyRecords>('/api/leaderboard/records');
  const rows = board.data ?? [];

  return (
    <div className="flex flex-col gap-14">
      <PageTitle intro="Hvem leder i familien? Hver tidskontroll har sin egen liste.">
        Toppliste
      </PageTitle>
      <section aria-labelledby="liste" className="-mt-10 flex flex-col gap-8">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <h2 id="liste" className="sr-only">Rating i {CATEGORY_LABEL[category].toLowerCase()}</h2>
          <Tabs label="Tidskontroll" value={category} onChange={setCategory}
            options={(['BLITZ', 'RAPID', 'CLASSICAL'] as Category[]).map((c) => ({ value: c, label: CATEGORY_LABEL[c] }))} />
        </div>
        <ErrorNotice error={board.error} />
        {board.loading && !board.data && <Loading />}
        {board.data && rows.length === 0 && <Empty>Ingen har spilt ratede partier i {CATEGORY_LABEL[category].toLowerCase()} ennå.</Empty>}
        {rows.length >= 3 && <Podium key={category} places={rows.slice(0, 3).map((row) => ({ user: row.user, value: row.rating, note: <Delta value={row.change30d} /> }))} />}
        {rows.length > 0 && <Ranking rows={rows} category={category} me={user?.id} />}
      </section>

      <section aria-labelledby="rekorder">
        <SectionTitle id="rekorder">Familierekorder</SectionTitle>
        <p className="-mt-2 mb-4 text-sage">Alle tidskontroller sammen.</p>
        <ErrorNotice error={records.error} />
        {records.data && (
          <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
            {RECORDS.map((r) => <RecordCard key={r.key} title={r.title} entries={records.data![r.key]} unit={r.unit} empty={r.empty} />)}
          </div>
        )}
      </section>
    </div>
  );
}
