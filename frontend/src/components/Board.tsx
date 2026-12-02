import type { ReactNode } from 'react';
import { Chessboard, type Arrow, type PieceDropHandlerArgs } from 'react-chessboard';
import { lastMoveSquares } from '../lib/chess';

interface BoardProps {
  fen: string;
  orientation?: 'white' | 'black';
  lastMoveUci?: string;
  arrows?: Arrow[];
  /** Return true when the move was accepted. Omit for a read-only board. */
  onMove?: (from: string, to: string, piece: string) => boolean;
  id?: string;
  label?: string;
  /** Leave out the a–h and 1–8 labels, for small diagrams. */
  plain?: boolean;
}

/** The wooden board: birch and walnut squares in a walnut frame, a brass glow on the last move. */
export function Board({ fen, orientation = 'white', lastMoveUci, arrows = [], onMove, id = 'board', label = 'Sjakkbrett', plain = false }: BoardProps) {
  const last = lastMoveSquares(lastMoveUci);
  const highlight = { backgroundColor: 'rgba(214, 160, 60, 0.55)' };
  const squareStyles = last ? { [last[0]]: highlight, [last[1]]: highlight } : {};

  return (
    <div role="img" aria-label={label} className="aspect-square w-full overflow-hidden rounded-sm shadow-[0_0_0_7px_#5b3a24,0_0_0_9px_#3a2414,0_10px_24px_7px_rgb(0_0_0/0.35)]">
      {/* The board library makes every piece a Tab stop; a board that only shows a position should not be one. */}
      <div inert={!onMove} className="h-full w-full">
        <Chessboard
          options={{
            id,
            position: fen,
            boardOrientation: orientation,
            lightSquareStyle: { backgroundColor: '#E9D9B4' },
            darkSquareStyle: { backgroundColor: '#8A6244' },
            lightSquareNotationStyle: { color: '#8A6244', fontWeight: 700, fontSize: '0.8rem' },
            darkSquareNotationStyle: { color: '#E9D9B4', fontWeight: 700, fontSize: '0.8rem' },
            squareStyles,
            arrows,
            allowDragging: !!onMove,
            allowDrawingArrows: false,
            showNotation: !plain,
            animationDurationInMs: 180,
            onPieceDrop: onMove
              ? ({ sourceSquare, targetSquare, piece }: PieceDropHandlerArgs) =>
                  targetSquare ? onMove(sourceSquare, targetSquare, piece.pieceType) : false
              : undefined,
          }}
        />
      </div>
    </div>
  );
}

/** The green felt table a board stands on. */
export function Table({ children, className = '' }: { children: ReactNode; className?: string }) {
  return <div className={`felt rounded-xl p-5 sm:p-7 ${className}`}>{children}</div>;
}
