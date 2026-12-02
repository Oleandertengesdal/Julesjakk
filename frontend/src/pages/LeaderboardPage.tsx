import { useState } from 'react';
import { Link } from 'react-router';
import { Delta, Empty, ErrorNotice, Form, Loading, PageTitle, PlayerBadge, SectionTitle, Tabs } from '../components/ui';
import { CATEGORY_LABEL } from '../lib/format';
import type { Category, FamilyRecords, LeaderboardRow, RecordEntry } from '../lib/types';
import { useApi } from '../lib/useApi';

const PODIUM_HEIGHT = ['h-28', 'h-20', 'h-14'];

/** The top three on a podium: second, first, third, as on a real one. */
function Podium({ rows }: { rows: LeaderboardRow[] }) {
  const order = [rows[1], rows[0], rows[2]].filter(Boolean);
  return (
    <ol className="mx-auto grid max-w-2xl grid-cols-3 items-end gap-3 sm:gap-5" aria-label="De tre beste">
      {order.map((row) => {
        const place = rows.indexOf(row);
        return (
          <li key={row.user.id} className="flex flex-col items-center text-center">
            <Link to={`/players/${row.user.id}`} className="flex flex-col items-center gap-2 hover:underline">
              <PlayerBadge player={row.user} size={place === 0 ? 'xl' : 'lg'} />
              <span className="text-lg font-bold leading-tight">{row.user.displayName}</span>
            </Link>
            <span className="font-display text-3xl font-bold">{row.rating}</span>
            <Delta value={row.change30d} />
            <span className={`mt-2 grid w-full place-items-center rounded-t-lg font-display text-3xl font-bold ${PODIUM_HEIGHT[place]} ${place === 0 ? 'bg-brass text-ink' : 'bg-walnut text-birch'}`}>
              {place + 1}
            </span>
          </li>
        );
      })}
    </ol>
  );
}

function Ranking({ rows, category }: { rows: LeaderboardRow[]; category: Category }) {
  return (
    <table className="w-full border-collapse" aria-label={`Toppliste i ${CATEGORY_LABEL[category].toLowerCase()}`}>
      <thead>
        <tr className="border-b-2 border-brass text-left text-slate">
          <th scope="col" className="py-2 pr-2 font-bold">Plass</th>
          <th scope="col" className="py-2 pr-2 font-bold">Spiller</th>
          <th scope="col" className="py-2 pr-2 text-right font-bold">Rating</th>
          <th scope="col" className="py-2 pr-2 text-right font-bold"><span className="hidden sm:inline">Siste 30 dager</span><span className="sm:hidden">30 d.</span></th>
          <th scope="col" className="hidden py-2 pr-2 text-right font-bold md:table-cell">Seier–remis–tap</th>
          <th scope="col" className="hidden py-2 font-bold md:table-cell">Form</th>
        </tr>
      </thead>
      <tbody>
        {rows.map((row) => (
          <tr key={row.user.id} className="border-b border-mist">
            <td className={`py-3 pr-2 font-display text-2xl font-bold ${row.rank === 1 ? 'text-brass-dark' : 'text-walnut'}`}>{row.rank}</td>
            <td className="py-3 pr-2">
              <Link to={`/players/${row.user.id}`} className="inline-flex items-center gap-3 font-bold hover:underline">
                <PlayerBadge player={row.user} />
                <span>
                  {row.user.displayName}
                  <span className="block text-sm font-normal text-slate md:hidden">{row.wins}–{row.draws}–{row.losses}, {row.ratedGames} ratede</span>
                </span>
              </Link>
            </td>
            <td className="py-3 pr-2 text-right font-display text-2xl font-bold">{row.rating}</td>
            <td className="py-3 pr-2 text-right">{row.change30d === 0 ? <span className="text-slate">0</span> : <Delta value={row.change30d} />}</td>
            <td className="hidden py-3 pr-2 text-right tabular md:table-cell">{row.wins}–{row.draws}–{row.losses}</td>
            <td className="hidden py-3 md:table-cell"><Form results={row.form} /></td>
          </tr>
        ))}
      </tbody>
    </table>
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
    <section aria-label={title} className="rounded-xl border-2 border-mist bg-card px-5 py-4">
      <h3 className="text-xl text-walnut">{title}</h3>
      {first ? (
        <>
          <Link to={`/players/${first.user.id}`} className="mt-3 flex items-center gap-3 hover:underline">
            <PlayerBadge player={first.user} size="lg" />
            <span>
              <span className="block text-xl font-bold">{first.user.displayName}</span>
              <span className="font-display text-2xl font-bold text-felt">{unit(first.value)}</span>
            </span>
          </Link>
          {rest.length > 0 && (
            <ol className="mt-3 text-slate" start={2}>
              {rest.map((entry, i) => (
                <li key={entry.user.id}>{i + 2}. {entry.user.displayName}, {unit(entry.value)}</li>
              ))}
            </ol>
          )}
        </>
      ) : (
        <p className="mt-2 text-slate">{empty}</p>
      )}
    </section>
  );
}

export default function LeaderboardPage() {
  const [category, setCategory] = useState<Category>('RAPID');
  const board = useApi<LeaderboardRow[]>(`/api/leaderboard?category=${category}`);
  const records = useApi<FamilyRecords>('/api/leaderboard/records');
  const rows = board.data ?? [];

  return (
    <div className="flex flex-col gap-10">
      <PageTitle intro="Hvem leder i familien? Ratingen endres etter hvert bekreftede parti, og hver tidskontroll har sin egen liste.">
        Toppliste
      </PageTitle>
      <section aria-labelledby="liste" className="-mt-4 flex flex-col gap-8">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <SectionTitle id="liste">Rating i {CATEGORY_LABEL[category].toLowerCase()}</SectionTitle>
          <Tabs label="Tidskontroll" value={category} onChange={setCategory}
            options={(['BLITZ', 'RAPID', 'CLASSICAL'] as Category[]).map((c) => ({ value: c, label: CATEGORY_LABEL[c] }))} />
        </div>
        <ErrorNotice error={board.error} />
        {board.loading && !board.data && <Loading />}
        {board.data && rows.length === 0 && <Empty>Ingen har spilt ratede partier i {CATEGORY_LABEL[category].toLowerCase()} ennå.</Empty>}
        {rows.length >= 3 && <Podium rows={rows} />}
        {rows.length > 0 && <Ranking rows={rows} category={category} />}
      </section>

      <section aria-labelledby="rekorder">
        <SectionTitle id="rekorder">Familierekorder</SectionTitle>
        <p className="mb-4 text-slate">Alle tidskontroller sammen.</p>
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
