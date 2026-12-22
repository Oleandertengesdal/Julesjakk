import { act, render, screen } from '@testing-library/react';
import { describe, expect, it, vi } from 'vitest';
import { START_FEN } from '../lib/chess';
import { drop, tap } from '../test/boardMock';
import { Board } from './Board';
import { EvalBar } from './EvalBar';

describe('Board', () => {
  it('renders the position with a label for screen readers', () => {
    render(<Board fen={START_FEN} id="test-board" label="Startstillingen" lastMoveUci="e2e4" />);
    expect(screen.getByLabelText('Startstillingen')).toBeInTheDocument();
    expect(screen.getByTestId('chessboard-test-board')).toHaveAttribute('data-fen', START_FEN);
    expect(screen.getByTestId('chessboard-test-board')).toHaveAttribute('data-draggable', 'no');
  });

  it('passes moves to the page and only allows them where the page accepts moves', async () => {
    const { drop } = await import('../test/boardMock');
    const onMove = vi.fn(() => true);
    render(<Board fen={START_FEN} id="play" onMove={onMove} />);
    expect(drop('play', 'e2', 'e4', 'wP')).toBe(true);
    expect(onMove).toHaveBeenCalledWith('e2', 'e4', 'wP');
  });
});

describe('Board and the keyboard', () => {
  it('keeps a display-only board out of the Tab order, so keyboard users skip past it', () => {
    render(<Board fen={START_FEN} id="look" label="Stillingen" />);
    // The pieces are inert; the board itself keeps its description for screen readers.
    expect(screen.getByTestId('chessboard-look').closest('[inert]')).not.toBeNull();
    expect(screen.getByRole('img', { name: 'Stillingen' })).not.toHaveAttribute('inert');
  });

  it('leaves a board that takes moves reachable by keyboard', () => {
    render(<Board fen={START_FEN} id="play" label="Brettet" onMove={() => true} />);
    expect(screen.getByTestId('chessboard-play').closest('[inert]')).toBeNull();
  });
});

describe('moving by tapping', () => {
  const marked = () => screen.getByTestId('chessboard-tap').getAttribute('data-marked');

  it('marks where the tapped piece can go, and moves it to the next square tapped', () => {
    const onMove = vi.fn(() => true);
    render(<Board fen={START_FEN} id="tap" onMove={onMove} />);
    act(() => tap('tap', 'g1', 'wN'));
    expect(marked()).toBe('f3 g1 h3');
    act(() => tap('tap', 'f3'));
    expect(onMove).toHaveBeenCalledWith('g1', 'f3', 'wN');
    expect(marked()).toBe('');
  });

  it('changes its mind when another piece is tapped, and lets go when the same one is', () => {
    const onMove = vi.fn(() => true);
    render(<Board fen={START_FEN} id="tap" onMove={onMove} />);
    act(() => tap('tap', 'g1', 'wN'));
    act(() => tap('tap', 'e2', 'wP'));
    expect(marked()).toBe('e2 e3 e4');
    act(() => tap('tap', 'e2', 'wP'));
    expect(marked()).toBe('');
    // The opponent's pieces and empty squares cannot be picked up.
    act(() => tap('tap', 'e7', 'bP'));
    act(() => tap('tap', 'e5'));
    expect(marked()).toBe('');
    expect(onMove).not.toHaveBeenCalled();
  });

  it('keeps a piece picked when it is dropped where it stood', () => {
    const onMove = vi.fn(() => true);
    render(<Board fen={START_FEN} id="tap" onMove={onMove} />);
    act(() => tap('tap', 'e2', 'wP'));
    act(() => { expect(drop('tap', 'e2', 'e2')).toBe(false); });
    expect(marked()).toBe('e2 e3 e4');
    expect(onMove).not.toHaveBeenCalled();
  });

  it('forgets the picked piece when the position changes', () => {
    const { rerender } = render(<Board fen={START_FEN} id="tap" onMove={() => true} />);
    act(() => tap('tap', 'e2', 'wP'));
    rerender(<Board fen="rnbqkbnr/pppppppp/8/8/4P3/8/PPPP1PPP/RNBQKBNR b KQkq - 0 1" id="tap" onMove={() => true} />);
    expect(marked()).toBe('');
  });
});

describe('the grade of the last move', () => {
  it('sits on the corner of the square the piece went to, whichever way the board is turned', () => {
    const { container, rerender } = render(<Board fen={START_FEN} id="g" lastMoveUci="g1f3" grade="BRILLIANT" />);
    const sign = () => container.querySelector<HTMLElement>('.badge-pop')!;
    expect(sign().style.right).toBe('25%');
    expect(sign().style.top).toBe('62.5%');
    rerender(<Board fen={START_FEN} id="g" lastMoveUci="g1f3" grade="BRILLIANT" orientation="black" />);
    expect(sign().style.right).toBe('62.5%');
    expect(sign().style.top).toBe('25%');
    rerender(<Board fen={START_FEN} id="g" lastMoveUci="g1f3" />);
    expect(sign()).toBeNull();
  });
});

describe('EvalBar', () => {
  it('keeps the last evaluation while the next one is worked out, instead of jumping to the middle', () => {
    const { rerender } = render(<EvalBar score={{ cp: 300 }} />);
    const before = screen.getByRole('meter').getAttribute('aria-valuenow');
    rerender(<EvalBar score={null} />);
    expect(screen.getByRole('meter')).toHaveAttribute('aria-valuenow', before);
    expect(screen.getByText('3.0')).toBeInTheDocument();
  });

  it('shows the evaluation from White\'s side, and mate as M', () => {
    const { rerender } = render(<EvalBar score={{ cp: 150 }} />);
    expect(screen.getByText('1.5')).toBeInTheDocument();
    rerender(<EvalBar score={{ mate: -3 }} />);
    expect(screen.getByText('M3')).toBeInTheDocument();
    rerender(<EvalBar score={null} />);
  });
});
