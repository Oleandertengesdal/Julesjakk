import type { ButtonHTMLAttributes, InputHTMLAttributes, ReactNode, SelectHTMLAttributes, TextareaHTMLAttributes } from 'react';
import { useId, useLayoutEffect, useRef, useState } from 'react';
import { Link, type LinkProps } from 'react-router';
import { ApiError } from '../lib/api';
import { signed } from '../lib/format';
import { initial, playerColour } from '../lib/players';
import type { PlayerRef } from '../lib/types';

export type Variant = 'primary' | 'secondary' | 'quiet' | 'danger';

const VARIANT: Record<Variant, string> = {
  primary: 'key bg-brass text-ink hover:bg-[#f6cb6c] [--key-edge:var(--color-brass-deep)]',
  secondary: 'key bg-raise-2 text-ivory hover:bg-[#32806a] [--key-edge:#143f30]',
  quiet: 'bg-transparent text-ivory shadow-[inset_0_0_0_1.5px_var(--color-line)] hover:bg-raise hover:shadow-[inset_0_0_0_1.5px_var(--color-raise-2)]',
  danger: 'key bg-berry text-white hover:bg-[#d4465a] [--key-edge:var(--color-berry-deep)]',
};

/** The look of a button, for links that act like one. */
export function buttonClass(variant: Variant = 'secondary', size: 'md' | 'lg' = 'md'): string {
  const box = size === 'lg' ? 'min-h-14 rounded-xl px-7 text-xl' : 'min-h-12 rounded-xl px-5';
  return `press inline-flex items-center justify-center gap-2 py-2 text-center font-bold disabled:opacity-45 ${box} ${VARIANT[variant]}`;
}

export function Button({ variant = 'secondary', size, className = '', ...props }: ButtonHTMLAttributes<HTMLButtonElement> & { variant?: Variant; size?: 'md' | 'lg' }) {
  return <button type="button" {...props} className={`${buttonClass(variant, size)} ${className}`} />;
}

export function LinkButton({ variant = 'secondary', size, className = '', ...props }: LinkProps & { variant?: Variant; size?: 'md' | 'lg' }) {
  return <Link viewTransition {...props} className={`${buttonClass(variant, size)} ${className as string}`} />;
}

/** A quiet link at the end of a heading: "Alle åpninger". */
export function MoreLink({ className = '', ...props }: LinkProps) {
  return <Link viewTransition {...props} className={`inline-flex min-h-10 items-center font-bold text-brass underline decoration-brass/40 decoration-2 underline-offset-4 hover:decoration-brass ${className as string}`} />;
}

interface FieldShell {
  label: string;
  hint?: string;
  error?: string;
  children: (id: string, describedBy: string | undefined) => ReactNode;
}

function Field({ label, hint, error, children }: FieldShell) {
  const id = useId();
  const describedBy = error ? `${id}-error` : hint ? `${id}-hint` : undefined;
  return (
    <div className="flex min-w-0 flex-col gap-1.5">
      <label htmlFor={id} className="font-bold">{label}</label>
      {children(id, describedBy)}
      {hint && !error && <p id={`${id}-hint`} className="text-sm text-sage">{hint}</p>}
      {error && <p id={`${id}-error`} className="font-bold text-coral">{error}</p>}
    </div>
  );
}

const CONTROL = 'min-h-12 w-full rounded-xl border-2 border-line bg-table-deep/55 px-3.5 py-2 text-ivory transition-colors placeholder:text-sage/60 hover:border-raise-2 focus:border-brass focus:outline-none disabled:opacity-50';

export function TextField({ label, hint, error, ...props }: InputHTMLAttributes<HTMLInputElement> & { label: string; hint?: string; error?: string }) {
  return (
    <Field label={label} hint={hint} error={error}>
      {(id, describedBy) => <input id={id} aria-describedby={describedBy} aria-invalid={!!error} className={CONTROL} {...props} />}
    </Field>
  );
}

export function TextArea({ label, hint, error, ...props }: TextareaHTMLAttributes<HTMLTextAreaElement> & { label: string; hint?: string; error?: string }) {
  return (
    <Field label={label} hint={hint} error={error}>
      {(id, describedBy) => <textarea id={id} aria-describedby={describedBy} aria-invalid={!!error} className={CONTROL} {...props} />}
    </Field>
  );
}

export function SelectField({ label, hint, error, children, ...props }: SelectHTMLAttributes<HTMLSelectElement> & { label: string; hint?: string; error?: string }) {
  return (
    <Field label={label} hint={hint} error={error}>
      {(id, describedBy) => (
        <select id={id} aria-describedby={describedBy} aria-invalid={!!error} className={CONTROL} {...props}>{children}</select>
      )}
    </Field>
  );
}

export function CheckField({ label, ...props }: InputHTMLAttributes<HTMLInputElement> & { label: string }) {
  return (
    <label data-press className="flex min-h-10 items-center gap-3">
      <input type="checkbox" className="h-6 w-6 shrink-0 cursor-pointer accent-brass" {...props} />
      {label}
    </label>
  );
}

/** A tap this soon after a sheet opened was meant for the button that opened it: a double tap, or a finger still on its way up. */
const OPENING_MS = 400;

/** The dark table behind a dialog. A tap on it closes the dialog. */
export function Veil({ onClose }: { onClose: () => void }) {
  const [opened] = useState(() => Date.now());
  return <div className="veil absolute inset-0 bg-table-deep/80" aria-hidden="true" data-testid="veil" onClick={() => { if (Date.now() - opened > OPENING_MS) onClose(); }} />;
}

/** A server error inline, with its code small so it can be reported. */
export function ErrorNotice({ error }: { error: ApiError | null }) {
  if (!error) return null;
  return (
    <div role="alert" className="rise rounded-xl bg-berry-deep/45 px-4 py-3 shadow-[inset_0_0_0_1.5px_var(--color-berry)]">
      <p className="font-bold">{error.detail}</p>
      {error.retryAfterSeconds !== null && <p className="text-sm">Prøv igjen om {error.retryAfterSeconds} sekunder.</p>}
      <p className="mt-1 text-xs text-ivory/70 tabular">{error.code}{error.traceId ? ` / ${error.traceId}` : ''}</p>
    </div>
  );
}

/** Squares of a board lighting up one after the other. */
export function Loading({ label = 'Laster' }: { label?: string }) {
  return (
    <div role="status" className="flex flex-col items-center gap-3 py-16 text-sage">
      <span className="flex gap-1" aria-hidden="true">
        {[0, 1, 2, 3].map((i) => <span key={i} className="square-step h-5 w-5 rounded-[3px] bg-raise" style={{ animationDelay: `${i * 0.15}s` }} />)}
      </span>
      {label}…
    </div>
  );
}

export function Empty({ children }: { children: ReactNode }) {
  return <div className="well px-5 py-6 text-sage">{children}</div>;
}

export function PlayerLink({ player, className = '', badge = false }: { player: PlayerRef | null | undefined; className?: string; badge?: boolean }) {
  if (!player) return <span className="text-sage">Fri</span>;
  return (
    <Link viewTransition to={`/players/${player.id}`} className={`inline-flex min-w-0 items-center gap-2 font-bold hover:underline ${className}`}>
      {badge && <PlayerBadge player={player} size="sm" />}
      {player.displayName}
    </Link>
  );
}

const BADGE_SIZE = {
  xs: 'h-6 w-6 text-xs', sm: 'h-8 w-8 text-base', md: 'h-11 w-11 text-xl', lg: 'h-16 w-16 text-3xl', xl: 'h-24 w-24 text-5xl', '2xl': 'h-32 w-32 text-7xl',
};

/** A family member's own medallion, turned like a draughts piece: their initial in their own colour. */
export function PlayerBadge({ player, size = 'md', className = '' }: { player: PlayerRef; size?: keyof typeof BADGE_SIZE; className?: string }) {
  return (
    <span
      aria-hidden="true"
      className={`relative inline-grid shrink-0 select-none place-items-center rounded-full font-display font-extrabold leading-none text-white shadow-[inset_0_0.09em_0_rgb(255_255_255/0.35),inset_0_-0.12em_0_rgb(0_0_0/0.3),0_0.1em_0.25em_rgb(0_0_0/0.45)] before:absolute before:inset-[11%] before:rounded-full before:border-[max(1px,0.045em)] before:border-white/35 ${BADGE_SIZE[size]} ${className}`}
      style={{ backgroundColor: playerColour(player.id) }}
    >
      {initial(player.displayName)}
    </span>
  );
}

/** Several medallions overlapping, for "who is in it". */
export function PlayerStack({ players = [], max = 7 }: { players?: PlayerRef[]; max?: number }) {
  const shown = players.slice(0, max);
  return (
    <span className="flex items-center" role="img" aria-label={players.map((p) => p.displayName).join(', ')}>
      {shown.map((p, i) => <PlayerBadge key={p.id} player={p} size="sm" className={i > 0 ? '-ml-2' : ''} />)}
      {players.length > max && <span className="ml-2 font-bold">+{players.length - max}</span>}
    </span>
  );
}

export function Delta({ value, className = '' }: { value: number | null | undefined; className?: string }) {
  if (value === null || value === undefined) return null;
  const tone = value > 0 ? 'text-mint' : value < 0 ? 'text-coral' : 'text-sage';
  return <span className={`tabular font-bold ${tone} ${className}`}>{signed(value)}</span>;
}

export function LiveDot({ label = 'Direkte' }: { label?: string }) {
  return (
    <span className="inline-flex items-center gap-2 rounded-full bg-berry px-2.5 py-0.5 text-sm font-bold text-white">
      <span className="live-dot inline-block h-2 w-2 rounded-full bg-white" aria-hidden="true" />
      {label || <span className="sr-only">Pågår</span>}
    </span>
  );
}

export function PageTitle({ children, aside, intro }: { children: ReactNode; aside?: ReactNode; intro?: ReactNode }) {
  return (
    <div className="mb-8">
      <div className="flex flex-wrap items-end justify-between gap-4">
        <h1 className="text-[2.6rem] sm:text-6xl">{children}</h1>
        {aside}
      </div>
      {intro && <p className="mt-3 max-w-2xl text-lg text-sage">{intro}</p>}
    </div>
  );
}

/** A section heading with an optional link or control on the right. */
export function SectionTitle({ children, aside, id }: { children: ReactNode; aside?: ReactNode; id?: string }) {
  return (
    <div className="mb-4 flex flex-wrap items-center justify-between gap-3">
      <h2 id={id} className="text-2xl sm:text-3xl">{children}</h2>
      {aside}
    </div>
  );
}

/** A row of choices with the chosen one on a brass key that slides to the next. */
export function Tabs<T extends string>({ value, options, onChange, label }: {
  value: T; options: { value: T; label: string }[]; onChange: (value: T) => void; label: string;
}) {
  const row = useRef<HTMLDivElement>(null);
  const [spot, setSpot] = useState<{ left: number; top: number; width: number; height: number } | null>(null);

  useLayoutEffect(() => {
    const place = () => {
      const chosen = row.current?.querySelector<HTMLElement>('[aria-selected=true]');
      if (chosen) setSpot({ left: chosen.offsetLeft, top: chosen.offsetTop, width: chosen.offsetWidth, height: chosen.offsetHeight });
    };
    place();
    const watcher = new ResizeObserver(place);
    if (row.current) watcher.observe(row.current);
    return () => watcher.disconnect();
  }, [value, options.length]);

  return (
    <div ref={row} role="tablist" aria-label={label} className="well relative inline-flex max-w-full flex-wrap p-1">
      {spot && <span aria-hidden="true" className="absolute rounded-lg bg-brass transition-[left,top,width,height] duration-250 ease-settle" style={spot} />}
      {options.map((option) => (
        <button
          key={option.value}
          type="button"
          role="tab"
          aria-selected={value === option.value}
          onClick={() => onChange(option.value)}
          className={`relative min-h-10 rounded-lg px-4 py-1.5 font-bold transition-colors duration-200 ${value === option.value ? 'text-ink' : 'text-sage hover:text-ivory'}`}
        >
          {option.label}
        </button>
      ))}
    </div>
  );
}

/** "W D L" form as small squares. */
export function Form({ results }: { results: string[] }) {
  if (results.length === 0) return <span className="text-sm text-sage">Ingen partier</span>;
  const tone: Record<string, string> = { W: 'bg-win text-white', D: 'bg-raise-2 text-ivory', L: 'bg-berry text-white' };
  const label: Record<string, string> = { W: 'S', D: 'R', L: 'T' };
  const word: Record<string, string> = { W: 'seier', D: 'remis', L: 'tap' };
  return (
    <span className="inline-flex flex-wrap gap-1" role="img" aria-label={`Siste partier: ${results.map((r) => word[r]).join(', ')}`}>
      {results.map((r, i) => (
        <span key={i} className={`grid h-7 w-7 place-items-center rounded-md text-sm font-bold ${tone[r]}`} aria-hidden="true">{label[r]}</span>
      ))}
    </span>
  );
}

/** Wins, draws and losses as one bar that grows to its length. */
export function RecordBar({ wins, draws, losses, label, className = 'h-3' }: { wins: number; draws: number; losses: number; label?: string; className?: string }) {
  const total = wins + draws + losses;
  if (total === 0) return null;
  const share = (n: number) => `${(n / total) * 100}%`;
  return (
    <span className={`block overflow-hidden rounded-full bg-table-deep ${className}`} role="img" aria-label={label ?? `${wins} seire, ${draws} remis og ${losses} tap`}>
      <span className="grow-x flex h-full gap-px">
        <span className="bg-win" style={{ width: share(wins) }} />
        <span className="bg-sage/60" style={{ width: share(draws) }} />
        <span className="bg-berry" style={{ width: share(losses) }} />
      </span>
    </span>
  );
}
