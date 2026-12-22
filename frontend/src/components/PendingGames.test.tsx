import { render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { MemoryRouter } from 'react-router';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { makeGame } from '../test/fixtures';
import { answerDialog, mockApi } from '../test/harness';
import { DialogHost } from './Dialogs';
import { PendingGames } from './PendingGames';

afterEach(() => vi.restoreAllMocks());

describe('PendingGames', () => {
  it('rejects nothing when the reason prompt is cancelled', async () => {
    const api = mockApi({ post: [['/api/games/17/reject', {}]] });
    const onChange = vi.fn();
    render(<MemoryRouter><PendingGames games={[makeGame({ status: 'PENDING' })]} onChange={onChange} /><DialogHost /></MemoryRouter>);
    await userEvent.click(screen.getByRole('button', { name: 'Avvis' }));
    await answerDialog(userEvent, 'Avbryt');
    expect(api.post).not.toHaveBeenCalled();
    expect(onChange).not.toHaveBeenCalled();
  });

  it('sends an empty reason as no reason', async () => {
    const api = mockApi({ post: [['/api/games/17/reject', {}]] });
    render(<MemoryRouter><PendingGames games={[makeGame({ status: 'PENDING' })]} onChange={vi.fn()} /><DialogHost /></MemoryRouter>);
    await userEvent.click(screen.getByRole('button', { name: 'Avvis' }));
    await answerDialog(userEvent, 'Avvis');
    expect(api.post).toHaveBeenCalledWith('/api/games/17/reject', { reason: undefined });
  });
});
