import { useRef, useState, type FormEvent } from 'react';
import { Link, useNavigate } from 'react-router';
import { Faces } from '../components/Faces';
import { FORMAT_PIECE, Poster } from '../components/Poster';
import { Piece } from '../components/Pieces';
import { TimePicker } from '../components/TimePicker';
import { Button, Empty, ErrorNotice, LiveDot, Loading, PageTitle, PlayerBadge, PlayerStack, SectionTitle, SelectField, TextField } from '../components/ui';
import { api, ApiError } from '../lib/api';
import { useAuth } from '../lib/auth';
import { toast } from '../lib/dialogs';
import { CATEGORY_LABEL, categoryForTimeControl, DRAW_RESOLUTION_LABEL, formatDate, FORMAT_LABEL, TOURNAMENT_STATUS_LABEL } from '../lib/format';
import { planText, suggestedFormat } from '../lib/tournamentPlan';
import { useApi } from '../lib/useApi';
import type { Category, Tournament, TournamentFormat, TournamentSummary, User } from '../lib/types';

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

/** "Turnering 24. desember": a name nobody has to think of, until somebody wants to. */
function defaultName(date: Date): string {
  // A space that does not break keeps "24. desember" on one line.
  return `Turnering ${new Intl.DateTimeFormat('nb-NO', { day: 'numeric', month: 'long' }).format(date).replace(/\s/g, '\u00a0')}`;
}

/** Who is here first, since that decides what suits; then the time, and the format with how long it takes. */
function CreateTournament({ onCancel }: { onCancel: () => void }) {
  const navigate = useNavigate();
  const users = useApi<User[]>('/api/users');
  const [name, setName] = useState(() => defaultName(new Date()));
  const [players, setPlayers] = useState<number[]>([]);
  // Follows the number of players until somebody picks one.
  const [chosenFormat, setFormat] = useState<TournamentFormat | null>(null);
  const [timeControl, setTimeControl] = useState('10+5');
  const [category, setCategory] = useState<Category>('RAPID');
  const [drawResolution, setDrawResolution] = useState('BLITZ_PLAYOFF');
  const [rounds, setRounds] = useState('');
  const [startsAt, setStartsAt] = useState(toLocalInput(new Date()));
  const [endsAt, setEndsAt] = useState(toLocalInput(new Date(Date.now() + 2 * 3600_000)));
  const [error, setError] = useState<ApiError | null>(null);
  const [busy, setBusy] = useState(false);
  const sending = useRef(false);
  const everyone = (users.data ?? []).filter((u) => u.enabled !== false);
  const suggested = suggestedFormat(players.length || 4);
  const format = chosenFormat ?? suggested;
  const derived = timeControl.trim() ? categoryForTimeControl(timeControl) : null;
  const knockout = format === 'SINGLE_ELIMINATION' || format === 'DOUBLE_ELIMINATION';
  const swissRounds = format === 'SWISS' && rounds ? Number(rounds) : undefined;

  async function submit(event: FormEvent) {
    event.preventDefault();
    if (sending.current) return; // a double tap is one tournament
    sending.current = true;
    setBusy(true);
    setError(null);
    try {
      const created = await api.post<Tournament>('/api/tournaments', {
        name,
        format,
        category: derived ?? category,
        timeControl: timeControl.trim() || undefined,
        drawResolution: knockout ? drawResolution : undefined,
        rounds: swissRounds,
        startsAt: format === 'ARENA' ? new Date(startsAt).toISOString() : undefined,
        endsAt: format === 'ARENA' ? new Date(endsAt).toISOString() : undefined,
      });
      // The tournament exists now, so whatever happens to the sign-ups, its page is the place to be.
      let left = 0;
      for (const userId of players) {
        await api.post(`/api/tournaments/${created.id}/participants`, { userId }).catch(() => { left++; });
      }
      if (left > 0) toast(left === 1 ? 'Én spiller ble ikke lagt til. Prøv igjen her' : `${left} spillere ble ikke lagt til. Prøv igjen her`, 'plain');
      navigate(`/tournaments/${created.id}`);
    } catch (e) {
      setError(e as ApiError);
      sending.current = false;
      setBusy(false);
    }
  }

  return (
    <form onSubmit={submit} className="rise panel flex flex-col gap-7 p-5 sm:p-7" noValidate>
      <h2 className="text-3xl">Ny turnering</h2>
      <TextField label="Navn" value={name} onChange={(e) => setName(e.target.value)} placeholder="Julecupen 2026" required error={error?.fieldErrors.name} />
      <div>
        <div className="mb-2.5 flex flex-wrap items-center justify-between gap-2">
          <h3 className="text-lg">Hvem er med?</h3>
          {everyone.length > 1 && (
            <Button variant="quiet" onClick={() => setPlayers(players.length === everyone.length ? [] : everyone.map((u) => u.id))}>{players.length === everyone.length ? 'Velg ingen' : 'Velg alle'}</Button>
          )}
        </div>
        <Faces label="Hvem er med?" players={everyone} chosen={(id) => players.includes(id)} onPick={(id) => setPlayers(players.includes(id) ? players.filter((p) => p !== id) : [...players, id])} />
        <p className="mt-2.5 text-sm text-sage">Flere kan melde seg på helt til turneringen starter.</p>
      </div>
      <TimePicker value={timeControl} onChange={setTimeControl} name="tournament-time" legend="Tid per spiller" />
      {!derived && (
        <SelectField label="Kategori" value={category} onChange={(e) => setCategory(e.target.value as Category)}>
          {(['BLITZ', 'RAPID', 'CLASSICAL'] as Category[]).map((c) => <option key={c} value={c}>{CATEGORY_LABEL[c]}</option>)}
        </SelectField>
      )}
      <fieldset>
        <legend className="mb-2 font-bold">Hvordan skal dere spille?</legend>
        <div className="grid gap-2.5 sm:grid-cols-2">
          {(Object.keys(FORMAT_LABEL) as TournamentFormat[]).map((f) => (
            <label key={f} data-press className={`press flex gap-3 rounded-xl p-3 has-focus-visible:outline-3 has-focus-visible:outline-offset-3 has-focus-visible:outline-brass ${format === f ? 'bg-raise-2 shadow-[inset_0_0_0_2.5px_var(--color-brass)]' : 'bg-raise/60 hover:bg-raise'}`}>
              <input type="radio" name="format" value={f} checked={format === f} onChange={() => setFormat(f)} aria-label={FORMAT_LABEL[f]} className="sr-only" />
              <Piece code={FORMAT_PIECE[f]} className="h-11 w-11 shrink-0" />
              <span>
                <span className="block font-bold">{FORMAT_LABEL[f]}</span>
                {players.length > 1 && f === suggested && <span className="my-0.5 inline-block rounded-full bg-brass px-2.5 text-sm font-bold text-ink">Passer for {players.length}</span>}
                <span className="block text-sm leading-snug text-sage">{FORMAT_HELP[f]}</span>
              </span>
            </label>
          ))}
        </div>
      </fieldset>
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
      <div>
        {players.length > 1 && <p className="mb-3 text-lg font-bold">{planText(format, players.length, timeControl, swissRounds)}</p>}
        <div className="flex flex-wrap gap-3">
          <Button type="submit" variant="primary" size="lg" className="max-sm:w-full" disabled={!name.trim() || busy || (!!timeControl.trim() && !derived)}>{busy ? 'Oppretter …' : 'Opprett turnering'}</Button>
          <Button variant="quiet" className="max-sm:w-full sm:min-h-14" onClick={onCancel}>Avbryt</Button>
        </div>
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
