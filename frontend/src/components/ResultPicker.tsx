import type { GameResult } from '../lib/types';

const CHOICES: readonly (readonly [GameResult, string, string])[] = [['WHITE_WIN', '1–0', 'Hvit vant'], ['DRAW', '½–½', 'Remis'], ['BLACK_WIN', '0–1', 'Svart vant']];

/** The three results as three big keys. With names, it says who won rather than which colour. */
export function ResultPicker({ name, value, onChange, whiteName, blackName, disabledResult, legend = 'Resultat', legendHidden = false, tone = 'dark' }: {
  name: string; value: GameResult | ''; onChange: (result: GameResult) => void; whiteName?: string; blackName?: string; disabledResult?: GameResult; legend?: string;
  legendHidden?: boolean; /** "light" on a raised surface, where the usual keys would disappear. */ tone?: 'dark' | 'light';
}) {
  return (
    <fieldset>
      <legend className={legendHidden ? 'sr-only' : 'mb-2 font-bold'}>{legend}</legend>
      <div className="grid grid-cols-3 gap-2.5">
        {CHOICES.map(([result, mark, label]) => {
          const who = result === 'WHITE_WIN' ? whiteName : result === 'BLACK_WIN' ? blackName : undefined;
          const current = result === disabledResult;
          const chosen = value === result;
          return (
            <label key={result} data-press className={`press grid min-h-18 content-center justify-items-center rounded-xl px-2 py-2.5 text-center has-focus-visible:outline-3 has-focus-visible:outline-offset-3 has-focus-visible:outline-brass ${
              current ? 'cursor-not-allowed opacity-45' : ''} ${chosen ? 'key bg-brass text-ink [--key-edge:var(--color-brass-deep)]' : tone === 'light' ? 'bg-raise-2 hover:bg-[#32806a]' : 'bg-raise hover:bg-raise-2'}`}>
              <input type="radio" name={name} value={result} aria-label={label} checked={chosen} disabled={current} onChange={() => onChange(result)} className="sr-only" />
              <span className="font-display text-2xl font-extrabold">{mark}</span>
              <span className="max-w-full truncate text-sm font-bold opacity-80">{current ? 'Nå' : who ? `${who} vant` : label}</span>
            </label>
          );
        })}
      </div>
    </fieldset>
  );
}
