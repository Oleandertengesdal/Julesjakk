import type { ButtonHTMLAttributes, InputHTMLAttributes, ReactNode, SelectHTMLAttributes, TextareaHTMLAttributes } from 'react';
import { useId } from 'react';
import { Link } from 'react-router';
import { ApiError } from '../lib/api';
import { signed } from '../lib/format';
import { initial, playerColour } from '../lib/players';
import type { PlayerRef } from '../lib/types';

type Variant = 'primary' | 'secondary' | 'quiet' | 'danger';

const VARIANT: Record<Variant, string> = {
  primary: 'bg-felt text-snow shadow-[inset_0_-3px_0_rgb(0_0_0/0.25)] hover:bg-spruce-2',
  secondary: 'border-2 border-felt bg-card text-felt hover:bg-felt hover:text-snow',
  quiet: 'border border-mist bg-card text-ink hover:border-walnut',
  danger: 'border-2 border-berry bg-card text-berry hover:bg-berry hover:text-white',
};

export function Button({ variant = 'secondary', className = '', ...props }: ButtonHTMLAttributes<HTMLButtonElement> & { variant?: Variant }) {
  return (
    <button
      type="button"
      {...props}
      className={`inline-flex min-h-12 items-center justify-center gap-2 rounded-lg px-5 py-2 font-bold transition-colors disabled:cursor-not-allowed disabled:opacity-50 ${VARIANT[variant]} ${className}`}
    />
  );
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
    <div className="flex flex-col gap-1">
      <label htmlFor={id} className="font-bold">{label}</label>
      {children(id, describedBy)}
      {hint && !error && <p id={`${id}-hint`} className="text-slate">{hint}</p>}
      {error && <p id={`${id}-error`} className="font-bold text-berry">{error}</p>}
    </div>
  );
}

const CONTROL = 'min-h-12 rounded-lg border-2 border-mist bg-card px-3 py-2 text-ink placeholder:text-slate/70 focus:border-felt';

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
      {(id, describedBy) => <textarea id={id} aria-describedby={describedBy} aria-invalid={!!error} className={`${CONTROL} font-mono text-sm`} {...props} />}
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

/** A server error inline, with its code small so it can be reported. */
export function ErrorNotice({ error }: { error: ApiError | null }) {
  if (!error) return null;
  return (
    <div role="alert" className="rounded-lg border-l-4 border-berry bg-card px-4 py-3">
      <p className="font-semibold text-berry">{error.detail}</p>
      {error.retryAfterSeconds !== null && <p className="text-sm text-slate">Prøv igjen om {error.retryAfterSeconds} sekunder.</p>}
      <p className="mt-1 text-xs text-slate tabular">{error.code}{error.traceId ? ` / ${error.traceId}` : ''}</p>
    </div>
  );
}

export function Loading({ label = 'Laster' }: { label?: string }) {
  return <p role="status" className="py-8 text-slate">{label}…</p>;
}

export function Empty({ children }: { children: ReactNode }) {
  return <div className="rounded-lg border-2 border-dashed border-mist px-5 py-6 text-slate">{children}</div>;
}

export function PlayerLink({ player, className = '', badge = false }: { player: PlayerRef | null | undefined; className?: string; badge?: boolean }) {
  if (!player) return <span className="text-slate">Fri</span>;
  return (
    <Link to={`/players/${player.id}`} className={`inline-flex items-center gap-2 font-bold hover:underline ${className}`}>
      {badge && <PlayerBadge player={player} size="sm" />}
      {player.displayName}
    </Link>
  );
}

const BADGE_SIZE = { sm: 'h-7 w-7 text-sm', md: 'h-10 w-10 text-lg', lg: 'h-16 w-16 text-3xl', xl: 'h-24 w-24 text-5xl' };

/** A family member's own round badge: their initial in their own colour. */
export function PlayerBadge({ player, size = 'md' }: { player: PlayerRef; size?: keyof typeof BADGE_SIZE }) {
  return (
    <span
      aria-hidden="true"
      className={`inline-grid shrink-0 place-items-center rounded-full font-display font-bold text-snow ring-2 ring-snow ${BADGE_SIZE[size]}`}
      style={{ backgroundColor: playerColour(player.id) }}
    >
      {initial(player.displayName)}
    </span>
  );
}

export function Delta({ value, className = '' }: { value: number | null | undefined; className?: string }) {
  if (value === null || value === undefined) return null;
  const tone = value > 0 ? 'text-moss' : value < 0 ? 'text-berry' : 'text-slate';
  return <span className={`tabular font-semibold ${tone} ${className}`}>{signed(value)}</span>;
}

export function LiveDot({ label = 'Direkte' }: { label?: string }) {
  return (
    <span className="inline-flex items-center gap-1.5 text-sm font-semibold text-berry">
      <span className="live-dot inline-block h-2.5 w-2.5 rounded-full bg-berry" aria-hidden="true" />
      {label}
    </span>
  );
}

export function PageTitle({ children, aside, intro }: { children: ReactNode; aside?: ReactNode; intro?: ReactNode }) {
  return (
    <div className="mb-8 border-b-2 border-brass pb-4">
      <div className="flex flex-wrap items-end justify-between gap-4">
        <h1 className="text-4xl text-felt sm:text-5xl">{children}</h1>
        {aside}
      </div>
      {intro && <p className="mt-2 max-w-2xl text-lg text-slate">{intro}</p>}
    </div>
  );
}

/** A section heading with an optional link or control on the right. */
export function SectionTitle({ children, aside, id }: { children: ReactNode; aside?: ReactNode; id?: string }) {
  return (
    <div className="mb-3 flex flex-wrap items-baseline justify-between gap-3">
      <h2 id={id} className="text-2xl text-felt">{children}</h2>
      {aside}
    </div>
  );
}

export function Tabs<T extends string>({ value, options, onChange, label }: {
  value: T; options: { value: T; label: string }[]; onChange: (value: T) => void; label: string;
}) {
  return (
    <div role="tablist" aria-label={label} className="inline-flex flex-wrap rounded-lg border-2 border-mist bg-card p-1">
      {options.map((option) => (
        <button
          key={option.value}
          type="button"
          role="tab"
          aria-selected={value === option.value}
          onClick={() => onChange(option.value)}
          className={`min-h-10 rounded-md px-4 py-1.5 font-bold ${value === option.value ? 'bg-felt text-snow' : 'text-slate hover:text-ink'}`}
        >
          {option.label}
        </button>
      ))}
    </div>
  );
}

/** "W D L" form as small squares. */
export function Form({ results }: { results: string[] }) {
  if (results.length === 0) return <span className="text-sm text-slate">Ingen partier</span>;
  const tone: Record<string, string> = { W: 'bg-moss text-white', D: 'bg-mist text-ink', L: 'bg-berry text-white' };
  const label: Record<string, string> = { W: 'S', D: 'R', L: 'T' };
  const word: Record<string, string> = { W: 'seier', D: 'remis', L: 'tap' };
  return (
    <span className="inline-flex flex-wrap gap-1" aria-label={`Siste partier: ${results.map((r) => word[r]).join(', ')}`}>
      {results.map((r, i) => (
        <span key={i} className={`grid h-7 w-7 place-items-center rounded-md text-sm font-bold ${tone[r]}`} aria-hidden="true">{label[r]}</span>
      ))}
    </span>
  );
}
