import { useState } from 'react';
import { Link, useParams } from 'react-router';
import { Board, Table } from '../components/Board';
import { MiniBoard } from '../components/Pieces';
import { GameList } from '../components/GameList';
import { ResultBar } from '../components/ResultBar';
import { Empty, ErrorNotice, Loading, MoreLink, PageTitle, PlayerBadge, SectionTitle, Tabs } from '../components/ui';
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
      <PageTitle intro="De første trekkene i et parti har egne navn. Dette er åpningene familien spiller, og hvordan det går med dem.">
        Åpninger
      </PageTitle>
      <div className="flex flex-wrap items-center justify-between gap-3">
        <Tabs label="Tidskontroll" value={filter} onChange={setFilter} options={FILTERS} />
        {data && (
          <p className="text-sage">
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
      <ul className="grid gap-5 sm:grid-cols-2">
        {data?.families.map((family) => (
          <li key={family.family}>
            <Link viewTransition to={openingPath(family.family)} className="press panel group grid h-full grid-cols-[7.5rem_1fr] gap-x-5 gap-y-4 p-5 hover:bg-raise sm:grid-cols-[9rem_1fr]">
              <span className="block">{family.fen && <MiniBoard fen={family.fen} label={`Stillingen i ${openingTitle(family.family)}`} />}</span>
              <span className="min-w-0">
                <span className="block font-display text-2xl font-extrabold leading-tight hyphens-auto [overflow-wrap:anywhere] group-hover:underline">{openingTitle(family.family)}</span>
                {openingSubtitle(family.family) && <span className="block text-sm text-sage">{openingSubtitle(family.family)}</span>}
                {family.line && <span className="mt-1.5 block font-bold text-brass">{family.line}</span>}
                <span className="mt-1 block text-sm text-sage">
                  {family.games === 1 ? '1 parti' : `${family.games} partier`}
                  {family.variations.length > 1 && `, ${family.variations.length} varianter`}
                </span>
              </span>
              <span className="col-span-2 self-end">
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
  if (r.games === 0) return <span className="text-sage">–</span>;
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
      <MoreLink to="/apninger" className="-mb-6 self-start">Alle åpninger</MoreLink>
      <ErrorNotice error={detail.error} />
      {detail.loading && !data && <Loading />}
      {data && (
        <>
          <PageTitle aside={<span className="font-display text-2xl text-brass">{data.eco}</span>}
            intro={openingSubtitle(data.family) ?? undefined}>
            {openingTitle(data.family)}
          </PageTitle>
          <Table className="grid items-center gap-8 md:grid-cols-[minmax(0,20rem)_1fr]">
            <Board fen={data.fen} id="opening-board" label={`Stillingen etter ${data.line}`} />
            <div>
              <p className="text-sage">Slik starter den:</p>
              <p className="mt-1 font-display text-4xl font-bold">{data.line}</p>
              <p className="mt-4 text-lg text-sage">
                Spilt {data.games === 1 ? 'én gang' : `${data.games} ganger`} i familien{filter !== 'ALL' && ` i ${CATEGORY_LABEL[filter].toLowerCase()}`}.
              </p>
              <div className="mt-5 max-w-md">
                <ResultBar whiteWins={data.whiteWins} draws={data.draws} blackWins={data.blackWins} />
              </div>
            </div>
          </Table>
          <div><Tabs label="Tidskontroll" value={filter} onChange={setFilter} options={FILTERS} /></div>
          {data.games === 0 && <Empty>Ingen partier med denne åpningen i {filter === 'ALL' ? 'familien' : CATEGORY_LABEL[filter as Category].toLowerCase()} ennå.</Empty>}

          {data.variations.length > 0 && (
            <section aria-labelledby="varianter">
              <SectionTitle id="varianter">Varianter dere har spilt</SectionTitle>
              <ul className="ruled panel">
                {data.variations.map((v) => (
                  <li key={v.name} className="grid gap-2 px-4 py-3 sm:grid-cols-[1fr_8rem_14rem] sm:items-center">
                    <span>
                      <span className="block font-bold">{variationName(v.name)}</span>
                      <span className="text-sm text-sage">{v.eco}</span>
                    </span>
                    <span className="text-sage">{v.games === 1 ? '1 parti' : `${v.games} partier`}</span>
                    <ResultBar whiteWins={v.whiteWins} draws={v.draws} blackWins={v.blackWins} compact />
                  </li>
                ))}
              </ul>
            </section>
          )}

          {data.players.length > 0 && (
            <section aria-labelledby="hvem">
              <SectionTitle id="hvem">Hvem spiller den</SectionTitle>
              <table className="panel w-full">
                <thead>
                  <tr className="border-b-2 border-line text-left text-sage">
                    <th scope="col" className="py-3 pl-5 font-bold">Spiller</th>
                    <th scope="col" className="py-2 text-right font-bold">Som hvit<span className="block text-sm font-normal">seier–remis–tap</span></th>
                    <th scope="col" className="py-3 pr-5 text-right font-bold">Som svart<span className="block text-sm font-normal">seier–remis–tap</span></th>
                  </tr>
                </thead>
                <tbody>
                  {data.players.map((p) => (
                    <tr key={p.user.id} className="border-b border-line">
                      <td className="py-3 pl-5">
                        <Link to={`/players/${p.user.id}`} className="inline-flex items-center gap-3 font-bold hover:underline">
                          <PlayerBadge player={p.user} size="sm" />{p.user.displayName}
                        </Link>
                      </td>
                      <td className="py-3 text-right text-lg"><Record r={p.asWhite} /></td>
                      <td className="py-3 pr-5 text-right text-lg"><Record r={p.asBlack} /></td>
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
