import { PlayerClock } from '../components/ViewerClock';
import { useEffect, useState } from 'react';
import { Link } from 'react-router';
import { useLiveEval } from '../analysis/useLiveEval';
import { Board } from '../components/Board';
import { Confetti } from '../components/Confetti';
import { EvalBar } from '../components/EvalBar';
import { capturedPieces, START_FEN } from '../lib/chess';
import { CATEGORY_LABEL, formatTimeControl, resultMark, TERMINATION_LABEL } from '../lib/format';
import { useWakeLock } from '../lib/useWakeLock';
import { useTv } from '../lib/useTv';

/**
 * The living-room screen: the green table, the board as large as the screen allows,
 * names and ratings readable from the sofa. Updates arrive over the socket; nothing to click.
 * Keys: E toggles Stockfish, F toggles full screen.
 */
export default function TvPage() {
  const tv = useTv();
  const [showEval, setShowEval] = useState(() => localStorageFlag('sjakkportal.tv.eval'));
  const game = tv.data?.game ?? null;
  const fen = game?.currentFen ?? START_FEN;
  const evaluation = useLiveEval(game ? fen : null, showEval, 14);
  const captured = capturedPieces(fen);
  const last = game?.moves.at(-1);

  useEffect(() => {
    function onKey(event: KeyboardEvent) {
      if (event.key === 'e' || event.key === 'E') {
        setShowEval((value) => {
          try { localStorage.setItem('sjakkportal.tv.eval', String(!value)); } catch { /* private mode */ }
          return !value;
        });
      }
      if (event.key === 'f' || event.key === 'F') {
        if (document.fullscreenElement) void document.exitFullscreen();
        else void document.documentElement.requestFullscreen?.();
      }
    }
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, []);

  // Keep the screen awake on tablets and TVs while this page is open.
  useWakeLock();

  const justEnded = tv.data?.reason === 'JUST_FINISHED' && game
    ? (game.result === 'DRAW' ? 'Remis!' : `${(game.result === 'WHITE_WIN' ? game.white : game.black).displayName} vant!`)
    : null;
  const moveNumber = game ? Math.ceil(game.plyCount / 2) : 0;

  return (
    <div className="flex h-dvh flex-col overflow-hidden bg-table text-ivory">
      <div className="flex min-h-0 flex-1 gap-[3vh] p-[3vh] portrait:flex-col portrait:overflow-y-auto">
        <div className="flex h-full min-h-0 items-stretch gap-[1.5vh] portrait:h-auto portrait:shrink-0">
          {showEval && game && <div className="flex w-[2.2vh] min-w-4"><EvalBar score={evaluation?.score ?? null} /></div>}
          <div className="aspect-square h-full p-[0.8vh] portrait:h-auto portrait:min-w-0 portrait:flex-1">
            <Board fen={fen} lastMoveUci={last?.uci} id="tv-board" label="Partiet som vises" />
          </div>
        </div>

        <aside className="flex min-w-0 flex-1 flex-col justify-between">
          {game ? (
            <>
              <div>
                <p className="text-[2.2vh] font-semibold text-sage">
                  {tv.data?.reason === 'RECENT' ? 'Siste parti' : game.status === 'LIVE' ? 'Direkte' : 'Ferdig'}
                  {', '}{CATEGORY_LABEL[game.category]}{game.timeControl ? ` ${formatTimeControl(game.timeControl)}` : ''}
                </p>
                <PlayerBlock name={game.black.displayName} rating={tv.data?.blackRating} pieces={captured.byBlack} advantage={-captured.balance} toMove={game.status === 'LIVE' && fen.split(' ')[1] === 'b'} />
                {game.clock && <div className="mt-[1vh] pl-[2.6vh]"><PlayerClock clock={game.clock} side="BLACK" size="xl" /></div>}
                <p className="my-[2vh] font-display text-[9vh] font-extrabold leading-none text-brass portrait:my-[1vh] portrait:text-[3.6vh]">
                  {game.status === 'LIVE' ? `Trekk ${moveNumber || 1}` : resultMark(game.result)}
                </p>
                <PlayerBlock name={game.white.displayName} rating={tv.data?.whiteRating} pieces={captured.byWhite} advantage={captured.balance} toMove={game.status === 'LIVE' && fen.split(' ')[1] === 'w'} />
                {game.clock && <div className="mt-[1vh] pl-[2.6vh]"><PlayerClock clock={game.clock} side="WHITE" size="xl" /></div>}
                {game.status !== 'LIVE' && game.termination && <p className="mt-[2vh] text-[2.4vh] text-sage">Avgjort ved {TERMINATION_LABEL[game.termination]}</p>}
              </div>
              {justEnded && <p role="status" className="my-[1vh] font-display text-[7vh] font-extrabold leading-tight text-brass portrait:text-[3.6vh]">{justEnded}</p>}
              {last && <p className="text-[3vh] text-sage">Siste trekk <span className="font-extrabold text-ivory">{last.san}</span></p>}
            </>
          ) : (
            <div className="my-auto">
              <p className="text-[6vh] font-extrabold">Ingen partier ennå</p>
              <p className="mt-2 text-[2.5vh] text-sage">Når noen starter et parti, vises det her med en gang.</p>
            </div>
          )}
        </aside>
      </div>

      {tv.data?.tournament && tv.data.tournament.standings.length > 0 && (
        <footer className="flex items-center gap-[3vh] overflow-hidden whitespace-nowrap bg-table-deep px-[3vh] py-[1.4vh] text-[2.3vh]">
          <span className="font-extrabold text-sage">{tv.data.tournament.name}</span>
          {tv.data.tournament.standings.map((row) => (
            <span key={row.user.id} className="tabular">
              <span className="text-sage">{row.rank}.</span> {row.user.displayName} <span className="font-extrabold">{formatScore(row.score)}</span>
            </span>
          ))}
        </footer>
      )}
      {justEnded && game?.result !== 'DRAW' && <Confetti key={game?.id} />}
      <Link to="/" className="sr-only focus:not-sr-only focus:absolute focus:right-4 focus:top-4">Tilbake til Sjakkportal</Link>
    </div>
  );
}

function PlayerBlock({ name, rating, pieces, advantage, toMove }: { name: string; rating?: number | null; pieces: string[]; advantage: number; toMove: boolean }) {
  return (
    <div className={`border-l-[0.6vh] pl-[2vh] ${toMove ? 'border-brass' : 'border-transparent'}`}>
      <p className="truncate font-display text-[6vh] font-extrabold leading-tight portrait:whitespace-normal portrait:text-[3.6vh]">{name}</p>
      <p className="text-[3vh] tabular text-sage">
        {rating ?? ''}
        <span className="ml-[2vh] text-[3.2vh] tracking-tight">{pieces.join('')}</span>
        {advantage > 0 && <span className="ml-[1vh] font-semibold">+{advantage}</span>}
      </p>
    </div>
  );
}

function formatScore(score: number): string {
  return Number.isInteger(score) ? String(score) : `${Math.floor(score)}½`.replace(/^0½$/, '½');
}

function localStorageFlag(key: string): boolean {
  try {
    return localStorage.getItem(key) === 'true';
  } catch {
    return false;
  }
}
