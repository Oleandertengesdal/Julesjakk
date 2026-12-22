import { useLayoutEffect } from 'react';

/**
 * Stands in for react-chessboard in tests: jsdom has no layout, which the real board needs to size
 * its squares. Shows the position as data attributes and lets tests make moves with drop().
 */
type DropArgs = { sourceSquare: string; targetSquare: string | null; piece: { pieceType: string } };
type SquareArgs = { square: string; piece: { pieceType: string } | null };
type Options = {
  id?: string; position?: string; boardOrientation?: string; onPieceDrop?: (args: DropArgs) => boolean; arrows?: unknown[];
  onSquareClick?: (args: SquareArgs) => void; squareStyles?: Record<string, unknown>;
};

/** The real library's drawings, as empty pictures. */
export const defaultPieces = Object.fromEntries(['w', 'b'].flatMap((c) => ['K', 'Q', 'R', 'B', 'N', 'P'].map((p) => [c + p, () => <svg data-piece={c + p} />])));

const clicks = new Map<string, (args: SquareArgs) => void>();

const handlers = new Map<string, (args: DropArgs) => boolean>();

export function Chessboard({ options }: { options: Options }) {
  const id = options.id ?? 'board';
  // Layout effect: the handler is there as soon as the board is, not a moment after a test has found it.
  useLayoutEffect(() => {
    if (options.onPieceDrop) handlers.set(id, options.onPieceDrop);
    if (options.onSquareClick) clicks.set(id, options.onSquareClick);
    return () => { handlers.delete(id); clicks.delete(id); };
  }, [id, options.onPieceDrop, options.onSquareClick]);
  return <div data-testid={`chessboard-${id}`} data-fen={options.position} data-orientation={options.boardOrientation}
    data-arrows={JSON.stringify((options.arrows ?? []).map((a) => { const x = a as { startSquare: string; endSquare: string }; return x.startSquare + x.endSquare; }))} data-draggable={options.onPieceDrop ? 'yes' : 'no'}
    data-marked={Object.keys(options.squareStyles ?? {}).sort().join(' ')} />;
}

/** Drops a piece on a test board; returns what the page's handler answered. */
export function drop(boardId: string, from: string, to: string, pieceType = 'wP'): boolean {
  const handler = handlers.get(boardId);
  if (!handler) throw new Error(`Board ${boardId} does not accept moves`);
  return handler({ sourceSquare: from, targetSquare: to, piece: { pieceType } });
}

/** Taps a square of a test board. */
export function tap(boardId: string, square: string, pieceType: string | null = null): void {
  const handler = clicks.get(boardId);
  if (!handler) throw new Error(`Board ${boardId} does not take taps`);
  handler({ square, piece: pieceType ? { pieceType } : null });
}
