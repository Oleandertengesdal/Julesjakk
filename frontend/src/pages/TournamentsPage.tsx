import { useState, type FormEvent } from 'react';
import { Link, useNavigate } from 'react-router';
import { FORMAT_PIECE, Poster } from '../components/Poster';
import { Piece } from '../components/Pieces';
import { Button, Empty, ErrorNotice, LiveDot, Loading, PageTitle, PlayerBadge, PlayerStack, SectionTitle, SelectField, TextField } from '../components/ui';
import { api, ApiError } from '../lib/api';
import { useAuth } from '../lib/auth';
import { CATEGORY_LABEL, categoryForTimeControl, DRAW_RESOLUTION_LABEL, formatDate, FORMAT_LABEL, TOURNAMENT_STATUS_LABEL } from '../lib/format';
import { useApi } from '../lib/useApi';
import type { Category, Tournament, TournamentFormat, TournamentSummary } from '../lib/types';

const FORMAT_HELP: Record<TournamentFormat, string> = {
  ROUND_ROBIN: 'Alle møter alle én gang. Best for få spillere.',
  DOUBLE_ROUND_ROBIN: 'Alle møter alle to ganger, én gang med hver farge.',
  SWISS: 'Spillere med lik poengsum møtes. Passer når dere er mange og har dårlig tid.',
  SINGLE_ELIMINATION: 'Taperen er ute. Remis avgjøres etter regelen du velger.',
  DOUBLE_ELIMINATION: 'Du er ute etter to tap. Taperne spiller videre i en egen gruppe.',
  ARENA: 'Spill så mange partier dere vil innenfor tidsrommet. Tre seire på rad gir dobbelt poeng.',
};

function toLocalInput(date: Date): string {
  const pad = (n: number) => String(n).padStart(2, '0');
  return `${date.getFullYear()}-${pad(date.getMonth() + 1)}-${pad(date.getDate())}T${pad(date.getHours())}:${pad(date.getMinutes())}`;
}

function CreateTournament({ onCancel }: { onCancel: () => void }) {
  const navigate = useNavigate();
  const [name, setName] = useState('');
  const [format, setFormat] = useState<TournamentFormat>('ROUND_ROBIN');
  const [timeControl, setTimeControl] = useState('10+5');
  const [category, setCategory] = useState<Category>('RAPID');
  const [drawResolution, setDrawResolution] = useState('BLITZ_PLAYOFF');
  const [rounds, setRounds] = useState('');
  const [startsAt, setStartsAt] = useState(toLocalInput(new Date()));
  const [endsAt, setEndsAt] = useState(toLocalInput(new Date(Date.now() + 2 * 3600_000)));
  const [error, setError] = useState<ApiError | null>(null);
  const derived = timeControl.trim() ? categoryForTimeControl(timeControl) : null;
  const knockout = format === 'SINGLE_ELIMINATION' || format === 'DOUBLE_ELIMINATION';

  async function submit(event: FormEvent) {
    event.preventDefault();
    setError(null);
    try {
      const created = await api.post<Tournament>('/api/tournaments', {
        name,
        format,
        category: derived ?? category,
        timeControl: timeControl.trim() || undefined,
        drawResolution: knockout ? drawResolution : undefined,
        rounds: format === 'SWISS' && rounds ? Number(rounds) : undefined,
        startsAt: format === 'ARENA' ? new Date(startsAt).toISOString() : undefined,
        endsAt: format === 'ARENA' ? new Date(endsAt).toISOString() : undefined,
      });
      navigate(`/tournaments/${created.id}`);
    } catch (e) {
      setError(e as ApiError);
    }
  }

  return (
    <form onSubmit={submit} className="rise panel flex flex-col gap-5 p-6" noValidate>
      <h2 className="text-2xl">Ny turnering</h2>
      <TextField label="Navn" value={name} onChange={(e) => setName(e.target.value)} placeholder="Julecupen 2026" required error={error?.fieldErrors.name} />
      <fieldset>
        <legend className="mb-2 font-bold">Format</legend>
        <div className="grid gap-2.5 sm:grid-cols-2">
          {(Object.keys(FORMAT_LABEL) as TournamentFormat[]).map((f) => (
            <label key={f} data-press className={`press flex gap-3 rounded-xl p-3 has-focus-visible:outline-3 has-focus-visible:outline-offset-3 has-focus-visible:outline-brass ${format === f ? 'bg-raise-2 shadow-[inset_0_0_0_2.5px_var(--color-brass)]' : 'bg-raise/60 hover:bg-raise'}`}>
              <input type="radio" name="format" value={f} checked={format === f} onChange={() => setFormat(f)} aria-label={FORMAT_LABEL[f]} className="sr-only" />
              <Piece code={FORMAT_PIECE[f]} className="h-11 w-11 shrink-0" />
              <span><span className="block font-bold">{FORMAT_LABEL[f]}</span><span className="text-sm leading-snug text-sage">{FORMAT_HELP[f]}</span></span>
            </label>
          ))}
        </div>
      </fieldset>
      <div className="grid gap-4 sm:grid-cols-2">
        <TextField label="Tidskontroll" value={timeControl} onChange={(e) => setTimeControl(e.target.value)} hint={derived ? `Teller som ${CATEGORY_LABEL[derived].toLowerCase()}.` : 'Tomt betyr uten klokke.'} />
        {!derived && (
          <SelectField label="Kategori" value={category} onChange={(e) => setCategory(e.target.value as Category)}>
            {(['BLITZ', 'RAPID', 'CLASSICAL'] as Category[]).map((c) => <option key={c} value={c}>{CATEGORY_LABEL[c]}</option>)}
          </SelectField>
        )}
      </div>
      {knockout && (
        <SelectField label="Hvis et parti ender remis" value={drawResolution} onChange={(e) => setDrawResolution(e.target.value)}>
          {Object.entries(DRAW_RESOLUTION_LABEL).map(([value, label]) => <option key={value} value={value}>{label}</option>)}
        </SelectField>
      )}
      {format === 'SWISS' && <TextField label="Antall runder" type="number" min={1} max={30} value={rounds} onChange={(e) => setRounds(e.target.value)} hint="Tomt gir anbefalt antall for antall spillere." />}
      {format === 'ARENA' && (
        <div className="grid gap-4 sm:grid-cols-2">
          <TextField label="Starter" type="datetime-local" value={startsAt} onChange={(e) => setStartsAt(e.target.value)} />
          <TextField label="Slutter" type="datetime-local" value={endsAt} onChange={(e) => setEndsAt(e.target.value)} />
        </div>
      )}
      <ErrorNotice error={error} />
      <div className="flex flex-wrap gap-3">
        <Button type="submit" variant="primary" disabled={!name.trim()}>Opprett turnering</Button>
        <Button variant="quiet" onClick={onCancel}>Avbryt</Button>
      </div>
    </form>
  );
}

/** "Runde 2 av 3", "6 påmeldt": where it stands, in a few words. */
function standing(t: TournamentSummary): string {
  const players = t.participantCount === 1 ? '1 spiller' : `${t.participantCount} spillere`;
  if (t.status === 'DRAFT') return `${t.participantCount} påmeldt`;
  if (t.status === 'ACTIVE' && t.totalRounds) return `Runde ${Math.min(t.currentRound, t.totalRounds)} av ${t.totalRounds}`;
  return players;
}

function BigPoster({ t }: { t: TournamentSummary }) {
  return (
    <Link viewTransition to={`/tournaments/${t.id}`} className="press group block">
      <Poster id={t.id} format={t.format} className="flex min-h-72 flex-col justify-between p-6">
        <div>
          {t.status === 'ACTIVE' ? <LiveDot label="Pågår" /> : <span className="rounded-full bg-ivory px-3 py-0.5 text-sm font-bold text-ink">{TOURNAMENT_STATUS_LABEL[t.status]}</span>}
          <h3 className="mt-3 max-w-[85%] text-4xl group-hover:underline group-hover:decoration-4 group-hover:underline-offset-6 sm:text-5xl">{t.name}</h3>
          <p className="mt-2 max-w-[70%] font-bold opacity-85">{FORMAT_LABEL[t.format]}, {CATEGORY_LABEL[t.category].toLowerCase()}{t.timeControl ? ` ${t.timeControl}` : ''}</p>
        </div>
        <div className="max-w-[72%]">
          <PlayerStack players={t.players} />
          <p className="mt-2 font-bold">{standing(t)}</p>
        </div>
      </Poster>
    </Link>
  );
}

/** Finished tournaments: who won is the headline. */
function HallOfFame({ list }: { list: TournamentSummary[] }) {
  return (
    <section aria-labelledby="vinnere">
      <SectionTitle id="vinnere">Tidligere vinnere</SectionTitle>
      <ul className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
        {list.map((t) => (
          <li key={t.id}>
            <Link viewTransition to={`/tournaments/${t.id}`} className="press group block h-full">
              <Poster id={t.id} format={t.format} muted={t.status === 'CANCELLED'} className="flex h-full min-h-44 flex-col justify-between gap-4 p-5">
                <div>
                  <h3 className="max-w-[80%] text-2xl group-hover:underline">{t.name}</h3>
                  <p className="text-sm font-bold opacity-80">{FORMAT_LABEL[t.format]}, {formatDate(t.endsAt ?? t.createdAt)}</p>
                </div>
                {t.champion ? (
                  <p className="flex max-w-[78%] items-center gap-3 text-xl font-bold"><PlayerBadge player={t.champion} />{t.champion.displayName} vant</p>
                ) : <p className="font-bold opacity-80">{TOURNAMENT_STATUS_LABEL[t.status]}</p>}
              </Poster>
            </Link>
          </li>
        ))}
      </ul>
    </section>
  );
}

export default function TournamentsPage() {
  const { user } = useAuth();
  const list = useApi<TournamentSummary[]>('/api/tournaments');
  const [creating, setCreating] = useState(false);
  const open = list.data?.filter((t) => t.status === 'ACTIVE' || t.status === 'DRAFT') ?? [];
  const over = list.data?.filter((t) => t.status === 'FINISHED' || t.status === 'CANCELLED') ?? [];

  return (
    <div className="flex flex-col gap-12">
      <div className="-mb-12">
        <PageTitle aside={user?.role === 'ADMIN' && !creating && <Button variant="primary" onClick={() => setCreating(true)}>Ny turnering</Button>}>
          Turneringer
        </PageTitle>
      </div>
      {creating && <div className="max-w-2xl"><CreateTournament onCancel={() => setCreating(false)} /></div>}
      <ErrorNotice error={list.error} />
      {list.loading && !list.data && <Loading />}
      {list.data?.length === 0 && <Empty>Ingen turneringer ennå.{user?.role === 'ADMIN' ? ' Lag den første!' : ' En administrator kan opprette en.'}</Empty>}
      {open.length > 0 && (
        <section aria-label="Pågår og åpne for påmelding" className={`grid gap-5 ${open.length > 1 ? 'md:grid-cols-2' : ''}`}>
          {open.map((t) => <BigPoster key={t.id} t={t} />)}
        </section>
      )}
      {over.length > 0 && <HallOfFame list={over} />}
    </div>
  );
}
