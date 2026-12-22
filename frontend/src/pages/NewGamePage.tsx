import { ArrowLeftRight, ClipboardPaste, Flag, Radio, type LucideIcon } from 'lucide-react';
import { useEffect, useMemo, useRef, useState, type FormEvent } from 'react';
import { useNavigate } from 'react-router';
import { Piece } from '../components/Pieces';
import { ResultPicker } from '../components/ResultPicker';
import { Button, CheckField, ErrorNotice, MoreLink, PageTitle, PlayerBadge, SelectField, TextArea, TextField } from '../components/ui';
import { api, ApiError } from '../lib/api';
import { useAuth } from '../lib/auth';
import { toast } from '../lib/dialogs';
import { CATEGORY_LABEL, categoryForTimeControl, TERMINATION_LABEL } from '../lib/format';
import { rememberAnswer, useApi } from '../lib/useApi';
import type { Category, Game, GameResult, Termination, User } from '../lib/types';

type Mode = 'result' | 'pgn' | 'live';

const MODES: { value: Mode; title: string; text: string; icon: LucideIcon }[] = [
  { value: 'result', title: 'Bare resultatet', text: 'Partiet er ferdig. Hvem vant?', icon: Flag },
  { value: 'live', title: 'Spill nå', text: 'Med sjakkur og trekk, så alle kan følge med.', icon: Radio },
  { value: 'pgn', title: 'Lim inn trekkene', text: 'Som PGN. Kan analyseres etterpå.', icon: ClipboardPaste },
];

/** The times the family plays most. Anything else goes in the field under them. */
const TIMES: readonly (readonly [string, string])[] = [['3+2', '3+2'], ['5+3', '5+3'], ['10+5', '10+5'], ['15+10', '15+10'], ['30+0', '30+0'], ['', 'Uten klokke']];

const TERMINATIONS: Termination[] = ['CHECKMATE', 'RESIGNATION', 'TIMEOUT', 'AGREEMENT', 'STALEMATE', 'THREEFOLD_REPETITION', 'INSUFFICIENT_MATERIAL', 'FORFEIT', 'UNKNOWN'];

export default function NewGamePage() {
  const { user } = useAuth();
  const navigate = useNavigate();
  const users = useApi<User[]>('/api/users');
  const [mode, setMode] = useState<Mode>('result');
  const [white, setWhite] = useState<number | ''>(user?.id ?? '');
  const [black, setBlack] = useState<number | ''>('');
  const [result, setResult] = useState<GameResult | ''>('');
  const [termination, setTermination] = useState<Termination | ''>('');
  const [timeControl, setTimeControl] = useState('');
  const [category, setCategory] = useState<Category>('CLASSICAL');
  const [pgn, setPgn] = useState('');
  const [comment, setComment] = useState('');
  const [rated, setRated] = useState(true);
  const [withClock, setWithClock] = useState(true);
  const [error, setError] = useState<ApiError | null>(null);
  const [busy, setBusy] = useState(false);
  // One key per form: a double-tap on "Registrer" creates one game, not two.
  const idempotencyKey = useMemo(() => crypto.randomUUID(), []);

  const derived = timeControl.trim() ? categoryForTimeControl(timeControl) : null;
  const sending = useRef(false);
  // The game page is the next stop: have it ready.
  useEffect(() => void import('./MatchPage').catch(() => {}), []);
  const effectiveCategory = derived ?? category;
  const timeControlError = timeControl.trim() && !derived ? 'Skriv minutter og eventuelt tillegg i sekunder, for eksempel 5+3.' : undefined;
  const isAdmin = user?.role === 'ADMIN';
  const involvesMe = white === user?.id || black === user?.id;

  async function submit(event: FormEvent) {
    event.preventDefault();
    if (sending.current) return;
    sending.current = true;
    setBusy(true);
    setError(null);
    try {
      const common = { whiteId: white, blackId: black, rated, category: effectiveCategory, timeControl: timeControl.trim() || undefined };
      if (mode === 'live') {
        const game = await api.post<Game>('/api/games/live', common);
        rememberAnswer(`/api/games/${game.id}`, game);
        navigate(withClock && derived ? `/matches/${game.id}/klokke` : `/matches/${game.id}`);
        return;
      }
      const game = await api.post<Game>('/api/games', {
        ...common,
        result,
        termination: termination || undefined,
        pgn: mode === 'pgn' ? pgn : undefined,
        comment: comment || undefined,
      }, { 'Idempotency-Key': idempotencyKey });
      rememberAnswer(`/api/games/${game.id}`, game);
      toast(game.status === 'PENDING' ? 'Registrert. Venter på motstanderen' : 'Partiet er registrert');
      navigate(`/matches/${game.id}`);
    } catch (e) {
      setError(e as ApiError);
    } finally {
      sending.current = false;
      setBusy(false);
    }
  }

  const ready = white !== '' && black !== '' && !timeControlError && (mode === 'live' || result !== '') && (mode !== 'pgn' || pgn.trim() !== '');
  const everyone = (users.data ?? []).filter((u) => u.enabled !== false);
  const name = (id: number | '') => everyone.find((u) => u.id === id)?.displayName;

  return (
    <div className="mx-auto max-w-3xl">
      <PageTitle aside={<MoreLink to="/games/import">Hent fra Lichess eller Chess.com</MoreLink>}>Nytt parti</PageTitle>
      <form onSubmit={submit} className="flex flex-col gap-8" noValidate>
        <fieldset>
          <legend className="sr-only">Hvordan vil du registrere?</legend>
          <div className="grid gap-3 sm:grid-cols-3">
            {MODES.map(({ value, title, text, icon: Icon }) => (
              <label key={value} data-press className={`press flex items-center gap-4 rounded-2xl p-4 has-focus-visible:outline-3 has-focus-visible:outline-offset-3 has-focus-visible:outline-brass sm:flex-col sm:items-start sm:gap-2.5 sm:p-5 ${
                mode === value ? 'key bg-brass text-ink [--key-edge:var(--color-brass-deep)]' : 'bg-panel hover:bg-raise'}`}>
                <input type="radio" name="mode" value={value} checked={mode === value} onChange={() => setMode(value)} aria-label={title} className="sr-only" />
                <Icon size={30} aria-hidden="true" className={`shrink-0 ${mode === value ? '' : 'text-brass'}`} />
                <span><span className="block text-xl font-bold leading-tight">{title}</span><span className={`text-sm leading-snug ${mode === value ? 'opacity-80' : 'text-sage'}`}>{text}</span></span>
              </label>
            ))}
          </div>
        </fieldset>

        <div>
          <div className="relative grid grid-cols-2 gap-3 sm:gap-4">
            <Seat label="Hvit" users={everyone} value={white} onChange={setWhite} exclude={black} />
            <Seat label="Svart" users={everyone} value={black} onChange={setBlack} exclude={white} />
            <button type="button" aria-label="Bytt farger" title="Bytt farger" onClick={() => { setWhite(black); setBlack(white); }}
              className="press key absolute left-1/2 top-1/2 z-10 -ml-6 -mt-6 grid h-12 w-12 place-items-center rounded-full bg-raise-2 hover:bg-[#32806a] [--key-edge:#143f30]">
              <ArrowLeftRight size={22} aria-hidden="true" />
            </button>
          </div>
          {!isAdmin && white !== '' && black !== '' && !involvesMe && (
            <p className="mt-3 font-bold text-coral">Du kan bare registrere partier du har spilt selv.</p>
          )}
        </div>

        {mode !== 'live' && <ResultPicker name="result" value={result} onChange={setResult} whiteName={name(white)} blackName={name(black)} />}

        <div className="flex flex-col gap-4">
          <fieldset>
            <legend className="mb-2 font-bold">Tid</legend>
            <div className="flex flex-wrap gap-2">
              {TIMES.map(([value, label]) => {
                const chosen = timeControl.replace(/\s/g, '') === value;
                return (
                  <label key={value} data-press className={`press grid min-h-12 min-w-17 place-items-center rounded-xl px-3.5 font-bold has-focus-visible:outline-3 has-focus-visible:outline-offset-3 has-focus-visible:outline-brass ${chosen ? 'key bg-brass text-ink [--key-edge:var(--color-brass-deep)]' : 'bg-panel hover:bg-raise'}`}>
                    <input type="radio" name="time" value={value} checked={chosen} onChange={() => setTimeControl(value)} className="sr-only" />
                    {label}
                  </label>
                );
              })}
            </div>
          </fieldset>
          <div className="grid gap-4 sm:grid-cols-2">
            <TextField label="Tidskontroll" placeholder="Uten klokke" value={timeControl} onChange={(e) => setTimeControl(e.target.value)}
              hint={derived ? `Teller som ${CATEGORY_LABEL[derived].toLowerCase()}.` : 'Minutter + tillegg i sekunder. Armageddon: 5/4 (hvit 5 min, svart 4).'} error={timeControlError} />
            {!derived && (
              <SelectField label="Kategori" value={category} onChange={(e) => setCategory(e.target.value as Category)}>
                {(['BLITZ', 'RAPID', 'CLASSICAL'] as Category[]).map((c) => <option key={c} value={c}>{CATEGORY_LABEL[c]}</option>)}
              </SelectField>
            )}
          </div>
        </div>

        {mode === 'pgn' && (
          <TextArea label="PGN" rows={8} value={pgn} onChange={(e) => setPgn(e.target.value)} placeholder={'1. e4 e5 2. Nf3 Nc6 ...'} error={error?.code.startsWith('CHESS-PGN') ? error.detail : undefined} />
        )}

        {mode !== 'live' && (
          <div className="grid gap-4 sm:grid-cols-2">
            <SelectField label="Hvordan endte partiet?" value={termination} onChange={(e) => setTermination(e.target.value as Termination)}>
              <option value="">Ikke oppgitt</option>
              {TERMINATIONS.map((t) => <option key={t} value={t}>{TERMINATION_LABEL[t]}</option>)}
            </SelectField>
            <TextField label="Kommentar" value={comment} maxLength={1000} onChange={(e) => setComment(e.target.value)} />
          </div>
        )}

        <div className="flex flex-col gap-2">
          <CheckField label="Ratet parti" checked={rated} onChange={(e) => setRated(e.target.checked)} />
          {mode === 'live' && derived && <CheckField label="Bruk denne telefonen som sjakkur" checked={withClock} onChange={(e) => setWithClock(e.target.checked)} />}
        </div>

        <ErrorNotice error={error} />
        <div>
          <Button type="submit" variant="primary" size="lg" className="w-full sm:w-auto sm:min-w-72" disabled={!ready || busy}>
            {mode === 'live' ? (busy ? 'Starter …' : 'Start partiet') : busy ? 'Registrerer …' : 'Registrer parti'}
          </Button>
          {!isAdmin && mode !== 'live' && <p className="mt-3 text-sage">Motstanderen må bekrefte resultatet før det teller.</p>}
        </div>
      </form>
    </div>
  );
}

/** One side of the board: the player's medallion on the colour they play, and the whole card opens the list. */
function Seat({ label, users, value, onChange, exclude }: { label: 'Hvit' | 'Svart'; users: User[]; value: number | ''; onChange: (id: number | '') => void; exclude: number | '' }) {
  const player = users.find((u) => u.id === value);
  const white = label === 'Hvit';
  return (
    <div className={`relative rounded-2xl shadow-[inset_0_1px_0_rgb(255_255_255/0.25),0_12px_24px_-14px_rgb(0_0_0/0.8)] has-focus-visible:outline-3 has-focus-visible:outline-offset-3 has-focus-visible:outline-brass ${white ? 'bg-birch text-ink' : 'bg-[#2b1d12] text-ivory'}`}>
      <span aria-hidden="true" className="flex min-h-52 flex-col items-center justify-center gap-3 px-3 py-5 text-center">
        {player ? <PlayerBadge key={player.id} player={player} size="xl" className="rise" /> : <Piece code={white ? 'wK' : 'bK'} className="h-24 w-24 opacity-70" />}
        <span>
          <span className="block font-display text-2xl font-extrabold leading-tight">{player?.displayName ?? 'Velg spiller'}</span>
          <span className="text-sm opacity-70">{label}</span>
        </span>
      </span>
      <select aria-label={label} value={value} onChange={(e) => onChange(e.target.value ? Number(e.target.value) : '')} className="absolute inset-0 h-full w-full opacity-0">
        <option value="">Velg spiller</option>
        {users.filter((u) => u.id !== exclude).map((u) => <option key={u.id} value={u.id}>{u.displayName}</option>)}
      </select>
    </div>
  );
}
