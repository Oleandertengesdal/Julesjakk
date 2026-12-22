import { Chess, type Square } from 'chess.js';
import { useEffect, useMemo, useState, type CSSProperties, type ReactNode } from 'react';
import { Chessboard, type Arrow, type PieceDropHandlerArgs } from 'react-chessboard';
import { lastMoveSquares } from '../lib/chess';
import { GRADES, type Grade } from '../lib/grades';
import { GradeBadge } from './GradeBadge';

interface BoardProps {
  fen: string;
  orientation?: 'white' | 'black';
  lastMoveUci?: string;
  arrows?: Arrow[];
  /** Return true when the move was accepted. Omit for a read-only board. */
  onMove?: (from: string, to: string, piece: string) => boolean;
  id?: string;
  label?: string;
  /** How good the last move was: its squares take the colour, and the sign lands on the piece. */
  grade?: Grade | null;
}

const LAST_MOVE = 'rgb(226 172 66 / 0.55)';
const LIGHT: CSSProperties = { backgroundColor: '#ecdcb8' };
const DARK: CSSProperties = { backgroundColor: '#8a6244' };
const LIGHT_LETTER: CSSProperties = { color: '#8a6244', fontWeight: 700, fontSize: '0.72rem' };
const DARK_LETTER: CSSProperties = { color: '#ecdcb8', fontWeight: 700, fontSize: '0.72rem' };
const DOT = 'radial-gradient(circle, rgb(16 60 42 / 0.55) 22%, transparent 24%)';
const RING = 'radial-gradient(circle, transparent 56%, rgb(16 60 42 / 0.6) 58%, rgb(16 60 42 / 0.6) 68%, transparent 70%)';

/** Where the piece on a square can go, and whether something is taken there. */
function targetsFrom(fen: string, square: string): Map<string, boolean> {
  try {
    return new Map(new Chess(fen).moves({ square: square as Square, verbose: true }).map((m) => [m.to, !!m.captured]));
  } catch {
    return new Map();
  }
}

/** The middle of the upper right corner of a square, in percent of the board. */
function cornerOf(square: string, orientation: 'white' | 'black'): { right: string; top: string } {
  const file = square.charCodeAt(0) - 97;
  const rank = Number(square[1]) - 1;
  const column = orientation === 'white' ? file : 7 - file;
  const row = orientation === 'white' ? 7 - rank : rank;
  return { right: `${(7 - column) * 12.5}%`, top: `${row * 12.5}%` };
}

/**
 * The wooden board: birch and walnut in a walnut frame. On a board that takes moves a piece can be dragged,
 * or tapped and then the square it should go to, with the squares it can reach marked.
 */
export function Board({ fen, orientation = 'white', lastMoveUci, arrows, onMove, id = 'board', label = 'Sjakkbrett', grade }: BoardProps) {
  const [picked, setPicked] = useState<string | null>(null);
  useEffect(() => setPicked(null), [fen]);
  const targets = useMemo(() => (picked && onMove ? targetsFrom(fen, picked) : new Map<string, boolean>()), [picked, fen, onMove]);
  const last = lastMoveSquares(lastMoveUci);

  // Same arrows, same array: a new one on every render makes the library draw them again.
  const arrowKey = JSON.stringify(arrows ?? []);
  const stableArrows = useMemo(() => JSON.parse(arrowKey) as Arrow[], [arrowKey]);

  const squareStyles = useMemo(() => {
    const styles: Record<string, CSSProperties> = {};
    const colour = grade ? GRADES[grade].wash : LAST_MOVE;
    lastMoveSquares(lastMoveUci)?.forEach((square) => { styles[square] = { backgroundColor: colour }; });
    if (picked) styles[picked] = { backgroundColor: 'rgb(60 140 100 / 0.65)' };
    targets.forEach((takes, square) => { styles[square] = { ...styles[square], backgroundImage: takes ? RING : DOT }; });
    return styles;
  }, [lastMoveUci, grade, picked, targets]);

  function tap(square: string) {
    if (!onMove) return;
    if (picked && targets.has(square)) {
      const piece = new Chess(fen).get(picked as Square);
      setPicked(null);
      onMove(picked, square, piece ? piece.color + piece.type.toUpperCase() : '');
      return;
    }
    setPicked(square !== picked && targetsFrom(fen, square).size > 0 ? square : null);
  }

  return (
    <div className="relative">
      <div role="img" aria-label={label} className="aspect-square w-full overflow-hidden rounded-[3px] shadow-[0_0_0_6px_#5b3a24,0_0_0_8px_#2f1c10,0_18px_36px_-6px_rgb(0_0_0/0.65)]">
        {/* The board library makes every piece a Tab stop; a board that only shows a position should not be one. */}
        <div inert={!onMove} className="h-full w-full touch-manipulation">
          <Chessboard
            options={{
              id,
              position: fen,
              boardOrientation: orientation,
              lightSquareStyle: LIGHT,
              darkSquareStyle: DARK,
              lightSquareNotationStyle: LIGHT_LETTER,
              darkSquareNotationStyle: DARK_LETTER,
              squareStyles,
              arrows: stableArrows,
              allowDragging: !!onMove,
              allowDrawingArrows: false,
              animationDurationInMs: 160,
              onSquareClick: onMove ? ({ square }) => tap(square) : undefined,
              onPieceDrag: onMove ? ({ square }) => setPicked(square) : undefined,
              onPieceDrop: onMove
                ? ({ sourceSquare, targetSquare, piece }: PieceDropHandlerArgs) => {
                    // Let go where it was picked up: that is a tap, and the piece stays picked.
                    if (sourceSquare === targetSquare) return false;
                    setPicked(null);
                    return targetSquare ? onMove(sourceSquare, targetSquare, piece.pieceType) : false;
                  }
                : undefined,
            }}
          />
        </div>
      </div>
      {grade && last && (
        <span key={`${fen}${grade}`} className="badge-pop pointer-events-none absolute z-10 h-[6.4%] w-[6.4%] min-h-6 min-w-6" style={cornerOf(last[1], orientation)}>
          {grade === 'BRILLIANT' && <span className="brilliant-ring absolute inset-0 rounded-full border-4 border-[#5fe3d6]" />}
          <GradeBadge grade={grade} className="relative h-full w-full drop-shadow-[0_2px_3px_rgb(0_0_0/0.5)]" />
        </span>
      )}
    </div>
  );
}

/** A big panel with a board on it. */
export function Table({ children, className = '' }: { children: ReactNode; className?: string }) {
  return <div className={`panel p-5 sm:p-8 ${className}`}>{children}</div>;
}
