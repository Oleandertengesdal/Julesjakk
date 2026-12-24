import { useState } from 'react';
import { CATEGORY_LABEL, categoryForTimeControl } from '../lib/format';
import { TextField } from './ui';

/** The times the family plays most. */
const TIMES: readonly (readonly [string, string])[] = [['3+2', '3+2'], ['5+3', '5+3'], ['10+5', '10+5'], ['15+10', '15+10'], ['30+0', '30+0'], ['', 'Uten klokke']];

/** Time per player: the usual ones as keys, and a field for anything else. */
export function TimePicker({ value, onChange, name = 'time', legend = 'Tid' }: { value: string; onChange: (value: string) => void; name?: string; legend?: string }) {
  const compact = value.replace(/\s/g, '');
  const usual = TIMES.some(([time]) => time === compact);
  const [other, setOther] = useState(!usual);
  const category = compact ? categoryForTimeControl(value) : null;
  const chip = (chosen: boolean) => `press grid min-h-12 min-w-17 place-items-center rounded-xl px-3.5 font-bold has-focus-visible:outline-3 has-focus-visible:outline-offset-3 has-focus-visible:outline-brass ${chosen ? 'key bg-brass text-ink [--key-edge:var(--color-brass-deep)]' : 'bg-raise hover:bg-raise-2'}`;
  return (
    <div className="flex flex-col gap-3">
      <fieldset>
        <legend className="mb-2 font-bold">{legend}</legend>
        <div className="flex flex-wrap gap-2">
          {TIMES.map(([time, label]) => (
            <label key={time} data-press className={chip(!other && compact === time)}>
              <input type="radio" name={name} value={time} checked={!other && compact === time} onChange={() => { setOther(false); onChange(time); }} className="sr-only" />
              {label}
            </label>
          ))}
          <label data-press className={chip(other)}>
            <input type="radio" name={name} value="other" checked={other} onChange={() => setOther(true)} className="sr-only" />
            Annen tid
          </label>
        </div>
      </fieldset>
      {other && (
        <TextField label="Tidskontroll" placeholder="20+10" value={value} onChange={(e) => onChange(e.target.value)} hint="Minutter + tillegg i sekunder per trekk. Armageddon: 5/4 (hvit 5 min, svart 4)."
          error={compact && !category ? 'Skriv minutter og eventuelt tillegg i sekunder, for eksempel 5+3.' : undefined} />
      )}
      {category && <p className="text-sm text-sage">{compact.includes('+') && !compact.endsWith('+0') ? 'Minutter per spiller + sekunder per trekk. ' : ''}Teller som {CATEGORY_LABEL[category].toLowerCase()}.</p>}
    </div>
  );
}
