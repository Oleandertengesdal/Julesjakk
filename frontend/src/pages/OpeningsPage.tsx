import { useState } from 'react';
import { Link, useParams } from 'react-router';
import { Board, Table } from '../components/Board';
import { GameList } from '../components/GameList';
import { ResultBar } from '../components/ResultBar';
import { Empty, ErrorNotice, Loading, PageTitle, PlayerBadge, SectionTitle, Tabs } from '../components/ui';
import { ProblemScreen } from '../components/ErrorScreens';
import { CATEGORY_LABEL } from '../lib/format';
import { openingPath, openingSubtitle, openingTitle, variationName } from '../lib/openings';
import type { Category, OpeningFamilyDetail, OpeningsOverview } from '../lib/types';
import { useApi } from '../lib/useApi';

type Filter = 'ALL' | Category;
const FILTERS: { value: Filter; label: string }[] = [
  { value: 'ALL', label: 'Alle' }, { value: 'BLITZ', label: CATEGORY_LABEL.BLITZ }, { value: 'RAPID', label: CATEGORY_LABEL.RAPID },
  { value: 'CLASSICAL', label: CATEGORY_LABEL.CLASSICAL },
];

function query(filter: Filter) {
  return filter === 'ALL' ? '' : `category=${filter}`;
}

export default function OpeningsPage() {
  const [filter, setFilter] = useState<Filter>('ALL');
  const overview = useApi<OpeningsOverview>(`/api/openings${filter === 'ALL' ? '' : `?${query(filter)}`}`);
  const data = overview.data;

  return (
    <div className="flex flex-col gap-8">
      <PageTitle intro="Åpningen er de første trekkene i et parti, og de vanligste har egne navn. Her ser du hvilke åpninger familien spiller, og hvordan det går med dem.">
        Åpninger
      </PageTitle>
      <div className="flex flex-wrap items-center justify-between gap-3">
        <Tabs label="Tidskontroll" value={filter} onChange={setFilter} options={FILTERS} />
        {data && (
          <p className="text-slate">
            {data.gamesWithMoves} av {data.finishedGames} partier har trekkene registrert.
          </p>
        )}
      </div>
      <ErrorNotice error={overview.error} />
      {overview.loading && !data && <Loading />}
      {data && data.families.length === 0 && (
        <Empty>
          Ingen åpninger å vise ennå. Åpningen finnes når trekkene er med: spill partiet inn trekk for trekk,
          eller lim inn trekkene når du <Link to="/games/new" className="font-bold underline">registrerer et parti</Link>.
        </Empty>
      )}
      <ul className="ruled rounded-xl border-2 border-mist bg-card">
        {data?.families.map((family) => (
          <li key={family.family}>
            <Link to={openingPath(family.family)} className="grid grid-cols-[5.5rem_1fr] items-center gap-4 px-4 py-4 hover:bg-snow sm:grid-cols-[7rem_1fr_14rem] sm:gap-6">
              <span className="block">
                {family.fen && <Board fen={family.fen} plain id={`opening-${family.eco}-${family.family}`} label={`Stillingen i ${openingTitle(family.family)}`} />}
              </span>
              <span className="min-w-0">
                <span className="block font-display text-2xl font-bold text-felt hyphens-auto [overflow-wrap:anywhere]">{openingTitle(family.family)}</span>
                {openingSubtitle(family.family) && <span className="block text-slate">{openingSubtitle(family.family)}</span>}
                {family.line && <span className="mt-1 block font-bold">{family.line}</span>}
                <span className="mt-1 block text-slate">
                  {family.games === 1 ? '1 parti' : `${family.games} partier`}
                  {family.variations.length > 1 && `, ${family.variations.length} varianter`}
                </span>
              </span>
              <span className="col-span-2 sm:col-span-1">
                <ResultBar whiteWins={family.whiteWins} draws={family.draws} blackWins={family.blackWins} />
              </span>
            </Link>
          </li>
        ))}
      </ul>
    </div>
  );
}

function Record({ r }: { r: { games: number; wins: number; draws: number; losses: number } }) {
  if (r.games === 0) return <span className="text-slate">–</span>;
  return <span className="tabular">{r.wins}–{r.draws}–{r.losses}</span>;
}

export function OpeningPage() {
  const { family = '' } = useParams();
  const [filter, setFilter] = useState<Filter>('ALL');
  const detail = useApi<OpeningFamilyDetail>(
    `/api/openings/family?name=${encodeURIComponent(family)}${filter === 'ALL' ? '' : `&${query(filter)}`}`);

  if (detail.error?.status === 404) return <ProblemScreen error={detail.error} />;
  const data = detail.data;

  return (
    <div className="flex flex-col gap-10">
      <Link to="/apninger" className="inline-flex min-h-10 items-center font-bold text-felt underline underline-offset-4">← Alle åpninger</Link>
      <ErrorNotice error={detail.error} />
      {detail.loading && !data && <Loading />}
      {data && (
        <>
          <PageTitle aside={<span className="font-display text-2xl text-walnut">{data.eco}</span>}
            intro={openingSubtitle(data.family) ?? undefined}>
            {openingTitle(data.family)}
          </PageTitle>
          <Table className="grid items-center gap-8 md:grid-cols-[minmax(0,20rem)_1fr]">
            <Board fen={data.fen} id="opening-board" label={`Stillingen etter ${data.line}`} />
            <div className="text-snow">
              <p className="text-birch">Slik starter den:</p>
              <p className="mt-1 font-display text-4xl font-bold">{data.line}</p>
              <p className="mt-4 text-lg text-birch">
                Spilt {data.games === 1 ? 'én gang' : `${data.games} ganger`} i familien{filter !== 'ALL' && ` i ${CATEGORY_LABEL[filter].toLowerCase()}`}.
              </p>
              <div className="mt-4 max-w-md rounded-lg bg-snow px-4 py-3 text-ink">
                <ResultBar whiteWins={data.whiteWins} draws={data.draws} blackWins={data.blackWins} />
              </div>
            </div>
          </Table>
          <Tabs label="Tidskontroll" value={filter} onChange={setFilter} options={FILTERS} />
          {data.games === 0 && <Empty>Ingen partier med denne åpningen i {filter === 'ALL' ? 'familien' : CATEGORY_LABEL[filter as Category].toLowerCase()} ennå.</Empty>}

          {data.variations.length > 0 && (
            <section aria-labelledby="varianter">
              <SectionTitle id="varianter">Varianter dere har spilt</SectionTitle>
              <ul className="ruled rounded-xl border-2 border-mist bg-card">
                {data.variations.map((v) => (
                  <li key={v.name} className="grid gap-2 px-4 py-3 sm:grid-cols-[1fr_8rem_14rem] sm:items-center">
                    <span>
                      <span className="block font-bold">{variationName(v.name)}</span>
                      <span className="text-sm text-slate">{v.eco}</span>
                    </span>
                    <span className="text-slate">{v.games === 1 ? '1 parti' : `${v.games} partier`}</span>
                    <ResultBar whiteWins={v.whiteWins} draws={v.draws} blackWins={v.blackWins} compact />
                  </li>
                ))}
              </ul>
            </section>
          )}

          {data.players.length > 0 && (
            <section aria-labelledby="hvem">
              <SectionTitle id="hvem">Hvem spiller den</SectionTitle>
              <table className="w-full border-collapse">
                <thead>
                  <tr className="border-b-2 border-brass text-left text-slate">
                    <th scope="col" className="py-2 font-bold">Spiller</th>
                    <th scope="col" className="py-2 text-right font-bold">Som hvit<span className="block text-sm font-normal">seier–remis–tap</span></th>
                    <th scope="col" className="py-2 text-right font-bold">Som svart<span className="block text-sm font-normal">seier–remis–tap</span></th>
                  </tr>
                </thead>
                <tbody>
                  {data.players.map((p) => (
                    <tr key={p.user.id} className="border-b border-mist">
                      <td className="py-3">
                        <Link to={`/players/${p.user.id}`} className="inline-flex items-center gap-3 font-bold hover:underline">
                          <PlayerBadge player={p.user} size="sm" />{p.user.displayName}
                        </Link>
                      </td>
                      <td className="py-3 text-right text-lg"><Record r={p.asWhite} /></td>
                      <td className="py-3 text-right text-lg"><Record r={p.asBlack} /></td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </section>
          )}

          {data.recentGames.length > 0 && (
            <section aria-labelledby="partier">
              <SectionTitle id="partier">Partier</SectionTitle>
              <GameList games={data.recentGames} />
            </section>
          )}
        </>
      )}
    </div>
  );
}
