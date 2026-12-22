import { render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { describe, expect, it, vi } from 'vitest';
import { START_FEN } from '../lib/chess';
import { formatScore, lineArrows } from './EnginePanel';
import { EngineBox } from './match/parts';

describe('formatScore', () => {
  it('shows pawns from White’s side with a sign, and mates as M', () => {
    expect(formatScore({ cp: 35 })).toBe('+0.4');
    expect(formatScore({ cp: -130 })).toBe('−1.3');
    expect(formatScore({ cp: 2 })).toBe('0.0');
    expect(formatScore({ mate: 3 })).toBe('M3');
    expect(formatScore({ mate: -2 })).toBe('−M2');
    expect(formatScore({ mate: 0 })).toBe('#');
  });
});

describe('EngineBox', () => {
  const update = { fen: START_FEN, depth: 17, lines: [
    { score: { cp: 30 }, pv: ['e2e4', 'e7e5', 'g1f3'] },
    { score: { cp: 22 }, pv: ['d2d4', 'g8f6'] },
    { score: { cp: 5 }, pv: ['h1h5'] }, // not legal here: shown as nothing rather than nonsense
  ] };

  it('shows the evaluation, depth and lines in notation', () => {
    render(<EngineBox fen={START_FEN} on update={update} />);
    expect(screen.getAllByText('+0.3')).toHaveLength(2); // the headline and the first line
    expect(screen.getByText('dybde 17')).toBeInTheDocument();
    expect(screen.getByText('1. e4 e5 2. Nf3')).toBeInTheDocument();
    expect(screen.getByText('1. d4 Nf6')).toBeInTheDocument();
    expect(screen.getAllByRole('listitem')).toHaveLength(2);
  });

  it('plays a line’s first move when tapped, if allowed', async () => {
    const onPlay = vi.fn();
    render(<EngineBox fen={START_FEN} on update={update} onPlay={onPlay} />);
    await userEvent.click(screen.getByRole('button', { name: /^Spill d4/ }));
    expect(onPlay).toHaveBeenCalledWith('d2d4');
  });

  it('says it is thinking, and when the game is over in the position', () => {
    const { rerender } = render(<EngineBox fen={START_FEN} on update={null} />);
    expect(screen.getByText('regner …')).toBeInTheDocument();
    rerender(<EngineBox fen={START_FEN} on update={{ fen: START_FEN, depth: 0, lines: [] }} />);
    expect(screen.getByText('Partiet er slutt i denne stillingen.')).toBeInTheDocument();
  });

  it('is a switch, and shows nothing of the engine while it is off', async () => {
    const onToggle = vi.fn();
    render(<EngineBox fen={START_FEN} on={false} onToggle={onToggle} update={null} />);
    expect(screen.queryByRole('list', { name: 'Beste fortsettelser' })).toBeNull();
    await userEvent.click(screen.getByRole('switch', { name: 'Stockfish' }));
    expect(onToggle).toHaveBeenCalledWith(true);
  });

  it('draws one arrow per line, strongest for the best', () => {
    const arrows = lineArrows(update);
    expect(arrows.map((a) => a.startSquare + a.endSquare)).toEqual(['e2e4', 'd2d4', 'h1h5']);
    expect(arrows[0].color).not.toBe(arrows[1].color);
    expect(lineArrows(null)).toEqual([]);
    // Two lines that start with the same move are one arrow, not two on top of each other.
    expect(lineArrows({ depth: 9, lines: [{ score: { cp: 1 }, pv: ['e2e4'] }, { score: { cp: 0 }, pv: ['e2e4', 'c7c5'] }] })).toHaveLength(1);
  });
});
