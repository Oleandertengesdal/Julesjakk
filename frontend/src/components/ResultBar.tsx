/** White wins, draws and Black wins as one bar, with the shares written out underneath. */
export function ResultBar({ whiteWins, draws, blackWins, compact = false }: { whiteWins: number; draws: number; blackWins: number; compact?: boolean }) {
  const total = whiteWins + draws + blackWins;
  if (total === 0) return null;
  const pct = (n: number) => Math.round((n / total) * 100);
  const text = `Hvit vant ${pct(whiteWins)} %, remis ${pct(draws)} %, svart vant ${pct(blackWins)} %`;
  return (
    <div className="w-full">
      <div className="grow-x flex h-4 overflow-hidden rounded-full bg-table-deep" role="img" aria-label={text}>
        <span className="bg-birch" style={{ width: `${pct(whiteWins)}%` }} />
        <span className="bg-walnut" style={{ width: `${pct(draws)}%` }} />
        <span className="bg-[#120c06]" style={{ width: `${pct(blackWins)}%` }} />
      </div>
      {!compact && (
        <p className="mt-1 flex justify-between text-sm text-sage" aria-hidden="true">
          <span>Hvit {pct(whiteWins)} %</span><span>Remis {pct(draws)} %</span><span>Svart {pct(blackWins)} %</span>
        </p>
      )}
    </div>
  );
}
