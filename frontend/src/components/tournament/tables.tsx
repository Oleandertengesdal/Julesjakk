import { Flame } from 'lucide-react';
import { Fragment, type ReactNode } from 'react';
import { Link } from 'react-router';
import { scoreText } from '../../lib/format';
import { pairingLabel } from '../../lib/pairing';
import type { BracketMatch, Pairing, PlayerRef, Round, Standing, Tournament } from '../../lib/types';
import { LiveDot, PlayerBadge, PlayerLink, SectionTitle } from '../ui';

const BRACKET_LABEL: Record<string, string> = { MAIN: 'Runde', WINNERS: 'Vinnersiden, runde', LOSERS: 'Tapersiden, runde' };

export function roundTitle(round: Round): string {
  if (round.bracket === 'GRAND_FINAL') return round.number > 1 ? 'Finale, omkamp' : 'Finale';
  return `${BRACKET_LABEL[round.bracket]} ${round.number}`;
}

const MEDAL = ['bg-[#ecbb52] text-ink', 'bg-[#c3cfc9] text-ink', 'bg-[#c98655] text-ink'];

function Rank({ rank }: { rank: number }) {
  return <span className={`grid h-9 w-9 place-items-center rounded-full font-display text-lg font-extrabold ${MEDAL[rank - 1] ?? 'text-sage'}`}>{rank}</span>;
}

function Gone() {
  return <span className="ml-2 whitespace-nowrap rounded-md bg-table-deep px-2 py-0.5 text-xs font-bold text-sage">Dro tidlig</span>;
}

const HEAD = 'px-2 py-3 text-right font-bold text-sage';
const CELL = 'tabular px-2 py-2.5 text-right';

/** Standings by points, for everyone-plays-everyone and Swiss. The bar behind each row is their share of the leader's points. */
export function PointsTable({ standings, me }: { standings: Standing[]; me: number }) {
  const most = Math.max(0.5, ...standings.map((s) => s.score));
  return (
    <section aria-labelledby="tabell">
      <SectionTitle id="tabell">Tabell</SectionTitle>
      <div className="panel relative overflow-x-auto">
        <table className="w-full">
          <thead>
            <tr className="border-b-2 border-line text-sm">
              <th scope="col" className="w-14 py-3 pl-4 text-left font-bold text-sage"><span className="sr-only">Plass</span></th>
              <th scope="col" className="px-2 py-3 text-left font-bold text-sage">Spiller</th>
              <th scope="col" className={HEAD}>Poeng</th>
              <th scope="col" className={`${HEAD} hidden sm:table-cell`}><abbr title="Seier, remis, tap" className="no-underline">S–R–T</abbr></th>
              <th scope="col" className={`${HEAD} hidden md:table-cell`}><abbr title="Poeng mot spillere med samme poengsum" className="no-underline">Innbyrdes</abbr></th>
              <th scope="col" className={`${HEAD} hidden md:table-cell`}><abbr title="Summen av motstandernes poeng" className="no-underline">Buchholz</abbr></th>
              <th scope="col" className={`${HEAD} hidden pr-5 md:table-cell`}><abbr title="Sonneborn-Berger: poeng vektet etter hvor sterke de du slo, er" className="no-underline">S-B</abbr></th>
            </tr>
          </thead>
          <tbody>
            {standings.map((row) => (
              <tr key={row.user.id} className={`border-b border-line/60 last:border-0 ${row.user.id === me ? 'bg-raise/60' : ''} ${row.withdrawn ? 'text-sage' : ''}`}>
                <td className="py-2.5 pl-4"><Rank rank={row.rank} /></td>
                <td className="px-2 py-2.5">
                  <PlayerLink player={row.user} badge className="text-lg" />{row.withdrawn && <Gone />}
                  <span aria-hidden="true" className="mt-1.5 block h-1.5 overflow-hidden rounded-full bg-table-deep/70"><span className="grow-x block h-full rounded-full bg-brass" style={{ width: `${(row.score / most) * 100}%` }} /></span>
                </td>
                <td className={`${CELL} pr-4 font-display text-2xl font-extrabold sm:pr-2`}>{scoreText(row.score)}</td>
                <td className={`${CELL} hidden sm:table-cell`}>{row.wins}–{row.draws}–{row.losses}</td>
                <td className={`${CELL} hidden md:table-cell`}>{scoreText(row.headToHead)}</td>
                <td className={`${CELL} hidden md:table-cell`}>{scoreText(row.buchholz)}</td>
                <td className={`${CELL} hidden pr-5 md:table-cell`}>{row.sonnebornBerger.toLocaleString('nb-NO', { maximumFractionDigits: 2 })}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
      <p className="mt-2 text-sm text-sage">Ved likt: innbyrdes oppgjør, så Buchholz, så Sonneborn-Berger.</p>
    </section>
  );
}

/** Arena standings: points, and who is on fire. */
export function ArenaTable({ standings, me }: { standings: Standing[]; me: number }) {
  return (
    <section aria-labelledby="tabell">
      <SectionTitle id="tabell">Tabell</SectionTitle>
      <ol className="panel ruled">
        {standings.map((row) => (
          <li key={row.user.id} className={`flex items-center gap-3 px-4 py-3 ${row.user.id === me ? 'bg-raise/60' : ''} ${row.withdrawn ? 'text-sage' : ''}`}>
            <Rank rank={row.rank} />
            <span className="min-w-0 flex-1"><PlayerLink player={row.user} badge className="text-lg" />{row.withdrawn && <Gone />}
              <span className="block text-sm text-sage tabular">{row.wins}–{row.draws}–{row.losses}</span>
            </span>
            {row.onFire && !row.withdrawn && (
              <span className="inline-flex items-center gap-1 rounded-full bg-berry px-3 py-1 font-bold text-white" title="Dobbelt poeng"><Flame size={18} aria-hidden="true" />{row.streak} på rad</span>
            )}
            <span className="w-12 text-right font-display text-3xl font-extrabold">{row.score}</span>
          </li>
        ))}
      </ol>
      <p className="mt-2 text-sm text-sage">To poeng for seier, ett for remis. Fra tredje seier på rad gir hvert parti dobbelt.</p>
    </section>
  );
}

const SQUARE: Record<string, string> = { '1': 'bg-win text-white', '½': 'bg-raise-2 text-ivory', '0': 'bg-berry/85 text-white' };

/** Everyone against everyone in one look: read along the row to see how that player did against each of the others. */
export function Crosstable({ tournament }: { tournament: Tournament }) {
  const order = tournament.standings.map((s) => s.user);
  const cells = new Map<string, { mark: string; game: number | null }[]>();
  const add = (row: PlayerRef, column: PlayerRef, mark: string, game: number | null) => {
    const key = `${row.id}-${column.id}`;
    cells.set(key, [...(cells.get(key) ?? []), { mark, game }]);
  };
  for (const round of tournament.rounds) {
    for (const p of round.pairings) {
      if (!p.white || !p.black || !p.result || p.result === 'BYE' || p.result === 'UNPLAYED') continue;
      const white = p.result === 'WHITE_WIN' ? '1' : p.result === 'DRAW' ? '½' : '0';
      const black = p.result === 'WHITE_WIN' ? '0' : p.result === 'DRAW' ? '½' : '1';
      const game = p.walkover ? null : p.currentGame?.id ?? null;
      add(p.white, p.black, white, game);
      add(p.black, p.white, black, game);
    }
  }
  return (
    <section aria-labelledby="krysstabell">
      <SectionTitle id="krysstabell">Alle mot alle</SectionTitle>
      <div className="panel relative overflow-x-auto p-3 sm:p-4">
        <table className="border-separate border-spacing-1.5">
          <thead>
            <tr>
              <td />
              {order.map((p) => <th key={p.id} scope="col" className="pb-1 text-center"><PlayerBadge player={p} size="sm" /><span className="sr-only">{p.displayName}</span></th>)}
            </tr>
          </thead>
          <tbody>
            {order.map((row) => (
              <tr key={row.id}>
                <th scope="row" className="pr-3 text-left"><span className="hidden max-w-60 whitespace-nowrap sm:block"><PlayerLink player={row} badge /></span><span className="sm:hidden"><PlayerBadge player={row} size="sm" /><span className="sr-only">{row.displayName}</span></span></th>
                {order.map((column) => {
                  if (row.id === column.id) return <td key={column.id} className="h-12 w-12 rounded-lg bg-[repeating-linear-gradient(45deg,transparent_0_4px,rgb(0_0_0/0.25)_4px_8px)]" />;
                  const results = cells.get(`${row.id}-${column.id}`) ?? [];
                  return (
                    <td key={column.id} className={`h-12 min-w-12 rounded-lg text-center ${results.length === 0 ? 'bg-table-deep/45' : ''}`}>
                      <span className="flex h-full justify-center gap-1">
                        {results.map((r, i) => {
                          const look = `grid h-12 min-w-12 flex-1 place-items-center rounded-lg font-display text-xl font-extrabold ${SQUARE[r.mark]}`;
                          const label = `${row.displayName} mot ${column.displayName}: ${r.mark}${r.game === null ? ', walkover' : ''}`;
                          return r.game === null
                            ? <span key={i} className={`${look} opacity-55`} aria-label={label} role="img">{r.mark}</span>
                            : <Link viewTransition key={i} to={`/matches/${r.game}`} aria-label={label} className={`press ${look} hover:brightness-115`}>{r.mark}</Link>;
                        })}
                      </span>
                    </td>
                  );
                })}
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </section>
  );
}

/** Two players at a board, with how it stands between them. */
export function PairingCard({ pairing: p, action }: { pairing: Pairing; /** Under the two players, for whoever runs the tournament. */ action?: ReactNode }) {
  if (p.bye || !p.white || !p.black) {
    return (
      <div className="well flex min-h-21 items-center gap-3 px-5 text-sage">
        {p.white && <PlayerBadge player={p.white} size="sm" />}
        <span><b className="text-ivory">{p.white?.displayName}</b> står over denne runden</span>
      </div>
    );
  }
  const game = p.currentGame;
  const live = game?.status === 'LIVE';
  const winner = p.advancing?.id ?? (p.result === 'WHITE_WIN' ? p.white.id : p.result === 'BLACK_WIN' ? p.black.id : null);
  const label = pairingLabel(p);
  const side = (player: PlayerRef, right: boolean) => (
    <span className={`flex min-w-0 items-center gap-2.5 ${right ? 'row-start-2 sm:col-start-3 sm:row-start-1 sm:flex-row-reverse sm:text-right' : 'row-start-1'} ${winner !== null && winner !== player.id ? 'opacity-60' : ''}`}>
      <PlayerBadge player={player} className="max-sm:h-8 max-sm:w-8 max-sm:text-base" />
      <span className="min-w-0">
        <span className="block truncate text-lg font-bold leading-tight">{player.displayName}</span>
        <span className="hidden text-sm text-sage sm:inline">{right ? 'svart' : 'hvit'}</span>
      </span>
    </span>
  );
  const content = (
    <>
      {side(p.white, false)}
      {live ? <span className="col-start-2 row-span-2 row-start-1 sm:row-span-1"><LiveDot label={label} /></span> : (
        <span className={`col-start-2 row-span-2 row-start-1 text-center sm:row-span-1 ${/^[01½]/.test(label) ? 'font-display text-2xl font-extrabold text-brass' : 'max-w-28 text-sm font-bold text-sage'}`}>{label}</span>
      )}
      {side(p.black, true)}
    </>
  );
  const box = 'grid min-h-21 grid-cols-[minmax(0,1fr)_auto] items-center gap-x-3 gap-y-1.5 px-4 py-3 sm:grid-cols-[minmax(0,1fr)_auto_minmax(0,1fr)]';
  if (!game || p.walkover) return <div className={`panel ${box}`}>{content}</div>;
  return (
    <div className={`panel overflow-hidden ${live ? 'shadow-[inset_0_0_0_2.5px_var(--color-berry)]' : ''}`}>
      <Link viewTransition to={`/matches/${game.id}`} className={`press ${box} hover:bg-raise`}>{content}</Link>
      {action}
    </div>
  );
}

/** Everything played before the round that is on now. */
export function Rounds({ rounds, arena }: { rounds: Round[]; arena: boolean }) {
  const past = rounds.filter((r) => arena || r.status !== 'ACTIVE').filter((r) => r.pairings.length > 0).reverse();
  if (past.length === 0) return null;
  return (
    <section aria-labelledby="spilt">
      <SectionTitle id="spilt">{arena ? 'Partier' : 'Spilte runder'}</SectionTitle>
      <div className="flex flex-col gap-7">
        {past.map((round) => (
          <Fragment key={round.id}>
            <div>
              {!arena && <h3 className="mb-3 text-xl text-sage">{roundTitle(round)}</h3>}
              <ul className="grid gap-3 md:grid-cols-2">
                {[...round.pairings].sort((a, b) => (arena ? b.board - a.board : a.board - b.board)).map((p) => <li key={p.id}><PairingCard pairing={p} /></li>)}
              </ul>
            </div>
          </Fragment>
        ))}
      </div>
    </section>
  );
}

const SIDE_TITLE: Record<string, string> = { WINNERS: 'Vinnersiden', LOSERS: 'Tapersiden', GRAND_FINAL: 'Finale' };

function stageName(matches: number, last: boolean, single: boolean, round: number): string {
  if (!single) return `Runde ${round}`;
  if (last) return 'Finale';
  return matches === 2 ? 'Semifinaler' : matches === 4 ? 'Kvartfinaler' : `Runde ${round}`;
}

/** The knockout tree, with the lines that show who meets whom. Scrolls sideways when there are many rounds. */
export function Bracket({ matches }: { matches: BracketMatch[] }) {
  const sides = ['WINNERS', 'LOSERS', 'GRAND_FINAL'].map((side) => ({ side, list: matches.filter((m) => m.side === side) })).filter((s) => s.list.length > 0);
  const single = sides.length === 1;
  return (
    <section aria-labelledby="sluttspill">
      <SectionTitle id="sluttspill">Sluttspill</SectionTitle>
      <div className="flex flex-col gap-6">
        {sides.map(({ side, list }) => {
          const numbers = [...new Set(list.map((m) => m.round))].sort((a, b) => a - b);
          // A second final is only played if the winner of the losers' side takes the first.
          const rounds = numbers.map((r) => list.filter((m) => m.round === r)).filter((round, i) => side !== 'GRAND_FINAL' || i === 0 || round.some((m) => m.playerA));
          return (
            <div key={side} className="panel relative overflow-x-auto p-5">
              {!single && <h3 className="mb-4 text-xl text-brass">{SIDE_TITLE[side]}</h3>}
              <div className="flex min-w-max">
                {rounds.map((round, i) => {
                  const next = rounds[i + 1];
                  const joins = next !== undefined && next.length * 2 === round.length;
                  return (
                    <div key={round[0].round} className="flex flex-col">
                      {side !== 'GRAND_FINAL' && <h4 className="mb-2 pr-10 text-sm font-bold text-sage">{stageName(round.length, !next, single, round[0].round)}</h4>}
                      <ol className="flex flex-1 flex-col">
                        {round.map((m, index) => (
                          <li key={m.id} className="relative flex flex-1 items-center py-2 pr-10">
                            {i > 0 && <span aria-hidden="true" className="absolute left-0 top-1/2 h-0.5 w-5 -translate-x-5 bg-raise-2" />}
                            <Match match={m} />
                            {next && <span aria-hidden="true" className="absolute right-5 top-1/2 h-0.5 w-5 bg-raise-2" />}
                            {joins && <span aria-hidden="true" className={`absolute right-5 w-0.5 bg-raise-2 ${index % 2 === 0 ? 'bottom-0 top-1/2' : 'bottom-1/2 top-0'}`} />}
                          </li>
                        ))}
                      </ol>
                    </div>
                  );
                })}
              </div>
            </div>
          );
        })}
      </div>
    </section>
  );
}

function Match({ match: m }: { match: BracketMatch }) {
  return (
    <div className="w-52 overflow-hidden rounded-xl bg-raise shadow-[0_4px_10px_-4px_rgb(0_0_0/0.5)]">
      {[m.playerA, m.playerB].map((p, i) => {
        const won = !!m.winner && !!p && m.winner.id === p.id;
        return (
          <p key={i} className={`flex h-11 items-center gap-2 px-2.5 ${i === 0 ? 'border-b border-table/60' : ''} ${won ? 'bg-raise-2 font-bold' : m.winner ? 'text-sage' : ''}`}>
            {p ? <PlayerBadge player={p} size="xs" /> : <span aria-hidden="true" className="h-6 w-6 rounded-full border-2 border-dashed border-raise-2" />}
            <span className="truncate">{p?.displayName ?? (m.winner ? 'Fri' : 'Ikke klart')}</span>
            {won && <span className="ml-auto font-extrabold text-brass" role="img" aria-label="videre">✓</span>}
          </p>
        );
      })}
    </div>
  );
}
