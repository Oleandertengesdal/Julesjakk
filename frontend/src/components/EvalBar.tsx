import { useRef } from 'react';
import { winPercent } from '../analysis/evaluation';
import type { Score } from '../analysis/uci';

/**
 * Vertical bar: birch for White's share of the winning chances, dark for Black's. While a new position is
 * being worked out it stays where it was, a little dimmed, rather than jumping to the middle and back.
 */
export function EvalBar({ score, orientation = 'white', className = '' }: { score: Score | null; orientation?: 'white' | 'black'; className?: string }) {
  const known = useRef<Score | null>(null);
  if (score) known.current = score;
  const shown = score ?? known.current;
  const white = shown ? winPercent(shown) : 50;
  const label = shown ? scoreLabel(shown) : '';
  const whiteBelow = orientation === 'white';
  const labelBelow = (white >= 50) === whiteBelow;
  return (
    <div
      className={`relative w-full overflow-hidden rounded-[3px] bg-[#2b1d12] shadow-[0_0_0_2px_#2f1c10] transition-opacity duration-300 ${score || !shown ? '' : 'opacity-70'} ${className}`}
      role="meter"
      aria-label="Stilling"
      aria-valuemin={0}
      aria-valuemax={100}
      aria-valuenow={Math.round(white)}
      aria-valuetext={label || 'Regner'}
    >
      <div className={`absolute inset-0 bg-birch transition-transform duration-500 ease-settle ${whiteBelow ? 'origin-bottom' : 'origin-top'}`} style={{ transform: `scaleY(${white / 100})` }} />
      <div className="absolute inset-x-0 top-1/2 h-px bg-berry/70" aria-hidden="true" />
      <span className={`absolute inset-x-0 text-center text-[0.62rem] font-bold tabular ${labelBelow ? 'bottom-1' : 'top-1'} ${white >= 50 ? 'text-ink' : 'text-birch'}`}>
        {label}
      </span>
    </div>
  );
}

export function scoreLabel(score: Score): string {
  if ('mate' in score) return Object.is(score.mate, -0) || score.mate === 0 ? '#' : `M${Math.abs(score.mate)}`;
  const pawns = Math.abs(score.cp) / 100;
  return pawns >= 10 ? pawns.toFixed(0) : pawns.toFixed(1);
}
