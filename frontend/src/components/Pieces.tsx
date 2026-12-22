import { defaultPieces } from 'react-chessboard';
import type { CSSProperties } from 'react';

export type PieceCode = 'wK' | 'wQ' | 'wR' | 'wB' | 'wN' | 'wP' | 'bK' | 'bQ' | 'bR' | 'bB' | 'bN' | 'bP';

/** One of the board's own pieces, drawn at any size. */
export function Piece({ code, className = '', style }: { code: PieceCode; className?: string; style?: CSSProperties }) {
  const Drawing = defaultPieces[code];
  return <span aria-hidden="true" className={`inline-block [&_svg]:block [&_svg]:h-full [&_svg]:w-full ${className}`} style={style}>{Drawing && <Drawing />}</span>;
}

const FEN_PIECE: Record<string, PieceCode> = {
  K: 'wK', Q: 'wQ', R: 'wR', B: 'wB', N: 'wN', P: 'wP', k: 'bK', q: 'bQ', r: 'bR', b: 'bB', n: 'bN', p: 'bP',
};

/** The pieces of a position with their column and row from the top left, White at the bottom. */
export function piecesOf(fen: string): { code: PieceCode; column: number; row: number }[] {
  const pieces: { code: PieceCode; column: number; row: number }[] = [];
  (fen.split(' ')[0] ?? '').split('/').forEach((line, row) => {
    let column = 0;
    for (const char of line) {
      if (/\d/.test(char)) column += Number(char);
      else if (FEN_PIECE[char]) pieces.push({ code: FEN_PIECE[char], column: column++, row });
    }
  });
  return pieces;
}

/** A small picture of a position, for lists. Much lighter than the board you can play on. */
export function MiniBoard({ fen, label, className = '' }: { fen: string; label?: string; className?: string }) {
  return (
    <span role={label ? 'img' : undefined} aria-label={label} aria-hidden={label ? undefined : true}
      className={`relative block aspect-square overflow-hidden rounded-md bg-[conic-gradient(#8a6244_25%,#ecdcb8_0_50%,#8a6244_0_75%,#ecdcb8_0)] bg-[length:25%_25%] shadow-[0_0_0_3px_#4a2f1d,0_6px_14px_-4px_rgb(0_0_0/0.6)] ${className}`}>
      {piecesOf(fen).map((p) => (
        <Piece key={`${p.column}${p.row}`} code={p.code} className="absolute h-[12.5%] w-[12.5%]" style={{ left: `${p.column * 12.5}%`, top: `${p.row * 12.5}%` }} />
      ))}
    </span>
  );
}
