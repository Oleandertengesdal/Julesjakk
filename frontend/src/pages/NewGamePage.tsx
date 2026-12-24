import { ChevronDown, Flag, Timer, type LucideIcon } from 'lucide-react';
import { useEffect, useMemo, useRef, useState, type FormEvent } from 'react';
import { useNavigate } from 'react-router';
import { ResultPicker } from '../components/ResultPicker';
import { Seats } from '../components/Seats';
import { TimePicker } from '../components/TimePicker';
import { Button, CheckField, ErrorNotice, LinkButton, MoreLink, SelectField, TextArea, TextField } from '../components/ui';
import { api, ApiError } from '../lib/api';
import { useAuth } from '../lib/auth';
import { toast } from '../lib/dialogs';
import { CATEGORY_LABEL, categoryForTimeControl, TERMINATION_LABEL } from '../lib/format';
import { recall, remember } from '../lib/remember';
import { rememberAnswer, useApi } from '../lib/useApi';
import type { Category, Game, GameResult, Termination, User } from '../lib/types';

type Mode = 'live' | 'result';

const MODES: { value: Mode; title: string; text: string; icon: LucideIcon }[] = [
  { value: 'live', title: 'Spill nå', text: 'Med sjakkur', icon: Timer },
  { value: 'result', title: 'Ferdig spilt', text: 'Registrer resultat', icon: Flag },
];

const TERMINATIONS: Termination[] = ['CHECKMATE', 'RESIGNATION', 'TIMEOUT', 'AGREEMENT', 'STALEMATE', 'THREEFOLD_REPETITION', 'INSUFFICIENT_MATERIAL', 'FORFEIT', 'UNKNOWN'];

/** Who, and then either a clock or a result. Everything else has a sensible answer already and waits under "Flere valg". */
export default function NewGamePage() {
  const { user } = useAuth();
  const navigate = useNavigate();
  const users = useApi<User[]>('/api/users');
  const next = useApi<Game[]>('/api/games/next');
  // The same choices as last time on this device: the family plays the same way all evening.
  const [mode, setMode] = useState<Mode>(() => (recall('newgame.mode') === 'result' ? 'result' : 'live'));
  const [timeControl, setTimeControl] = useState(() => recall('newgame.time') ?? '10+5');
  const [white, setWhite] = useState<number | ''>(user?.id ?? '');
  const [black, setBlack] = useState<number | ''>('');
  const [result, setResult] = useState<GameResult | ''>('');
  const [termination, setTermination] = useState<Termination | ''>('');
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
  const unreadableTime = !!timeControl.trim() && !derived;
  const isAdmin = user?.role === 'ADMIN';
  const involvesMe = white === user?.id || black === user?.id;
  const everyone = (users.data ?? []).filter((u) => u.enabled !== false);
  const name = (id: number | '') => everyone.find((u) => u.id === id)?.displayName;

  /** The two are already set up against each other in a tournament. A game registered here would not count there. */
  const tournamentGame = (next.data ?? []).find((g) => g.tournament && g.status === 'SCHEDULED' && white !== '' && black !== ''
    && [g.white.id, g.black.id].includes(white) && [g.white.id, g.black.id].includes(black));

  function changeMode(value: Mode) {
    setMode(value);
    remember('newgame.mode', value);
  }

  async function submit(event: FormEvent) {
    event.preventDefault();
    if (sending.current) return;
    sending.current = true;
    setBusy(true);
    setError(null);
    try {
      remember('newgame.time', timeControl.trim());
      const common = { whiteId: white, blackId: black, rated, category: derived ?? category, timeControl: timeControl.trim() || undefined };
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
        pgn: pgn.trim() || undefined,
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

  // The button says what is missing until there is nothing left to answer.
  const missing = white === '' || black === '' ? (isAdmin ? 'Velg to spillere' : 'Velg motstander')
    : !isAdmin && !involvesMe ? 'Du må være med selv'
      : mode === 'result' && !result ? 'Velg hvem som vant' : null;
  const action = mode === 'result' ? 'Registrer parti' : withClock && derived ? 'Start med sjakkur' : 'Start partiet';
  const pgnError = error?.code.startsWith('CHESS-PGN') ? error.detail : undefined;

  return (
    <div className="mx-auto max-w-3xl">
      <h1 className="mb-5 text-[2.6rem] sm:mb-8 sm:text-6xl">Nytt parti</h1>
      <form onSubmit={submit} className="flex flex-col gap-7 sm:gap-8" noValidate>
        <fieldset>
          <legend className="sr-only">Skal dere spille nå, eller er partiet ferdig?</legend>
          <div className="grid grid-cols-2 gap-3 sm:gap-4">
            {MODES.map(({ value, title, text, icon: Icon }) => (
              <label key={value} data-press className={`press flex items-start gap-2.5 rounded-2xl p-3.5 has-focus-visible:outline-3 has-focus-visible:outline-offset-3 has-focus-visible:outline-brass sm:items-center sm:gap-4 sm:p-5 ${
                mode === value ? 'key bg-brass text-ink [--key-edge:var(--color-brass-deep)]' : 'bg-panel hover:bg-raise'}`}>
                <input type="radio" name="mode" value={value} checked={mode === value} onChange={() => changeMode(value)} aria-label={title} className="sr-only" />
                <Icon size={26} aria-hidden="true" className={`shrink-0 sm:h-8 sm:w-8 ${mode === value ? '' : 'text-brass'}`} />
                <span><span className="block text-xl font-bold leading-tight">{title}</span><span className={`block text-sm leading-snug ${mode === value ? 'opacity-80' : 'text-sage'}`}>{text}</span></span>
              </label>
            ))}
          </div>
        </fieldset>

        <Seats players={everyone} white={white} black={black} me={isAdmin ? undefined : user?.id} onChange={(w, b) => { setWhite(w); setBlack(b); }} />

        {tournamentGame && (
          <div role="note" className="rise -mt-2 flex flex-col gap-3 rounded-2xl bg-raise p-5 shadow-[inset_0_0_0_2.5px_var(--color-brass)]">
            <p className="text-lg"><b>Dere er satt opp mot hverandre i {tournamentGame.tournament!.name}.</b> Et parti herfra teller ikke i turneringen.</p>
            <div><LinkButton to={`/matches/${tournamentGame.id}`} variant="primary">Gå til turneringspartiet</LinkButton></div>
          </div>
        )}

        {mode === 'result' && <ResultPicker name="result" legend="Hvem vant?" value={result} onChange={setResult} whiteName={name(white)} blackName={name(black)} />}

        <TimePicker value={timeControl} onChange={setTimeControl} legend={mode === 'live' ? 'Tid per spiller' : 'Tid dere spilte med'} />

        <details className="group panel" open={!!pgnError || undefined}>
          <summary className="press flex min-h-14 list-none items-center justify-between gap-3 rounded-2xl px-5 font-bold">
            <span>Flere valg <span className="ml-1 font-normal text-sage">{rated ? 'Ratet' : 'Uratet'}{mode === 'live' && derived && !withClock ? ', uten sjakkur' : ''}</span></span>
            <ChevronDown aria-hidden="true" className="text-brass transition-transform group-open:rotate-180" />
          </summary>
          <div className="flex flex-col gap-4 px-5 pb-5 pt-1">
            <CheckField label="Ratet parti" checked={rated} onChange={(e) => setRated(e.target.checked)} />
            {mode === 'live' && derived && <CheckField label="Bruk denne telefonen som sjakkur" checked={withClock} onChange={(e) => setWithClock(e.target.checked)} />}
            {!derived && (
              <SelectField label="Kategori" value={category} onChange={(e) => setCategory(e.target.value as Category)}>
                {(['BLITZ', 'RAPID', 'CLASSICAL'] as Category[]).map((c) => <option key={c} value={c}>{CATEGORY_LABEL[c]}</option>)}
              </SelectField>
            )}
            {mode === 'result' && (
              <>
                <SelectField label="Hvordan endte partiet?" value={termination} onChange={(e) => setTermination(e.target.value as Termination)}>
                  <option value="">Ikke oppgitt</option>
                  {TERMINATIONS.map((t) => <option key={t} value={t}>{TERMINATION_LABEL[t]}</option>)}
                </SelectField>
                <TextField label="Kommentar" value={comment} maxLength={1000} onChange={(e) => setComment(e.target.value)} />
                <TextArea label="Trekkene (PGN)" rows={5} value={pgn} onChange={(e) => setPgn(e.target.value)} placeholder={'1. e4 e5 2. Nf3 Nc6 ...'}
                  hint="Lim dem inn hvis du har dem, så kan partiet analyseres." error={pgnError} />
              </>
            )}
          </div>
        </details>

        <ErrorNotice error={error} />
        {/* Once everything is answered, the button follows along above the phone's menu instead of being a scroll away. */}
        <div className={missing ? '' : 'sticky bottom-[calc(5.75rem+env(safe-area-inset-bottom))] z-10 sm:static'}>
          <Button type="submit" variant="primary" size="lg" className="w-full disabled:bg-raise-2 disabled:text-ivory disabled:opacity-100 sm:w-auto sm:min-w-80" disabled={!!missing || unreadableTime || busy}>
            {busy ? (mode === 'live' ? 'Starter …' : 'Registrerer …') : missing ?? action}
          </Button>
        </div>
        {!isAdmin && mode === 'result' && <p className="-mt-3 text-sage">Motstanderen må bekrefte resultatet før det teller.</p>}
        {mode === 'result' && <p className="-mt-3"><MoreLink to="/games/import">Hent partier fra Lichess eller Chess.com</MoreLink></p>}
      </form>
    </div>
  );
}
