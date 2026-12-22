import { CATEGORY_LABEL, percentages, signed } from '../lib/format';
import { playerTint } from '../lib/players';
import type { Matchup, PlayerRef, Stakes as StakesView } from '../lib/types';
import { Form, PlayerBadge, PlayerLink } from './ui';

/** Two players against each other: head-to-head, recent form, odds and what is at stake. */
export function MatchupCard({ matchup }: { matchup: Matchup }) {
  const { playerA, playerB, headToHead: h2h, probabilities: p } = matchup;
  const [a, draw, b] = percentages([p.aWin, p.draw, p.bWin]);
  return (
    <section aria-labelledby="matchup-title" className="panel p-5 sm:p-7">
      <h2 id="matchup-title" className="sr-only">{playerA.displayName} mot {playerB.displayName}</h2>
      <div className="grid grid-cols-[minmax(0,1fr)_auto_minmax(0,1fr)] items-center gap-3 sm:gap-5">
        <Player player={playerA} rating={matchup.ratingA} form={matchup.formA} />
        <div className="text-center">
          <p className="whitespace-nowrap font-display text-3xl font-extrabold sm:text-5xl">{h2h.aWins}–{h2h.draws}–{h2h.bWins}</p>
          <p className="mt-1 text-sm text-sage">{h2h.games === 0 ? 'Første møte' : `${h2h.games} innbyrdes partier`}</p>
        </div>
        <Player player={playerB} rating={matchup.ratingB} form={matchup.formB} right />
      </div>

      <div className="mt-6">
        <div className="grow-x flex h-4 gap-0.5 overflow-hidden rounded-full" aria-hidden="true">
          <div style={{ width: `${a}%`, backgroundColor: playerTint(playerA.id) }} />
          <div className="bg-raise-2" style={{ width: `${draw}%` }} />
          <div style={{ width: `${b}%`, backgroundColor: playerTint(playerB.id) }} />
        </div>
        <p className="mt-2 flex justify-between gap-2">
          <span><b>{a}&nbsp;%</b> {playerA.displayName}</span>
          <span className="text-sage">{draw}&nbsp;% remis</span>
          <span className="text-right">{playerB.displayName} <b>{b}&nbsp;%</b></span>
        </p>
      </div>

      <div className="mt-5 grid grid-cols-2 gap-4 border-t border-line pt-4">
        <p className="col-span-2 -mb-2 text-sm text-sage">Rating på spill i {CATEGORY_LABEL[matchup.category].toLowerCase()}</p>
        <Stakes name={playerA.displayName} stakes={matchup.stakesA} />
        <Stakes name={playerB.displayName} stakes={matchup.stakesB} right />
      </div>
    </section>
  );
}

function Player({ player, rating, form, right = false }: { player: PlayerRef; rating: number; form: string[]; right?: boolean }) {
  return (
    <div className={`flex min-w-0 flex-col gap-1.5 ${right ? 'items-end text-right' : 'items-start'}`}>
      <PlayerBadge player={player} size="lg" />
      <PlayerLink player={player} className="max-w-full leading-tight sm:text-xl" />
      <p className="font-display text-2xl font-extrabold text-brass sm:text-3xl">{rating}</p>
      <Form results={form} />
    </div>
  );
}

/** Rating points won or lost for each outcome, as three labelled numbers. */
function Stakes({ name, stakes, right = false }: { name: string; stakes: StakesView; right?: boolean }) {
  const cells: [string, number, string][] = [['Seier', stakes.onWin, 'text-mint'], ['Remis', stakes.onDraw, ''], ['Tap', stakes.onLoss, 'text-coral']];
  return (
    <dl aria-label={`På spill for ${name}`} className={`flex gap-4 ${right ? 'justify-end text-right' : ''}`}>
      {cells.map(([label, value, tone]) => (
        <div key={label}>
          <dt className="text-sm text-sage">{label}</dt>
          <dd className={`text-lg font-bold tabular ${tone}`}>{signed(value)}</dd>
        </div>
      ))}
    </dl>
  );
}
