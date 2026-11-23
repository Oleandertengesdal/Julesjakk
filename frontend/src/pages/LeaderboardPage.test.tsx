import { screen, within } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { kari, leaderboard, makeRecords, ola, per } from '../test/fixtures';
import { mockApi, renderPage } from '../test/harness';
import LeaderboardPage from './LeaderboardPage';

afterEach(() => vi.restoreAllMocks());

const three = [...leaderboard, { rank: 3, user: per, rating: 1180, peak: 1200, ratedGames: 6, wins: 1, draws: 1, losses: 4, form: ['L'], change30d: 0 }];

describe('LeaderboardPage', () => {
  it('puts the top three on a podium and lists everyone with results, form and the last month', async () => {
    const api = mockApi({ get: [[/^\/api\/leaderboard\?/, three], ['/api/leaderboard/records', makeRecords()]] });
    const { user } = renderPage(<LeaderboardPage />, { url: '/toppliste' });
    const podium = await screen.findByRole('list', { name: 'De tre beste' });
    expect(within(podium).getAllByRole('listitem').map((li) => li.textContent)).toEqual([
      expect.stringContaining('Ola'), expect.stringContaining('Kari'), expect.stringContaining('Per')]);
    const table = screen.getByRole('table', { name: 'Toppliste i hurtig' });
    const kariRow = within(table).getByRole('link', { name: /Kari/ }).closest('tr')!;
    expect(within(kariRow).getByText('1320')).toBeInTheDocument();
    expect(within(kariRow).getByText('+24')).toBeInTheDocument();
    expect(within(kariRow).getByLabelText('Siste partier: seier, seier, remis')).toBeInTheDocument();
    await user.click(screen.getByRole('tab', { name: 'Lyn' }));
    expect(api.get).toHaveBeenCalledWith('/api/leaderboard?category=BLITZ');
  });

  it('shows the family records, and says what is missing', async () => {
    mockApi({ get: [[/^\/api\/leaderboard\?/, leaderboard], ['/api/leaderboard/records', makeRecords()]] });
    renderPage(<LeaderboardPage />, { url: '/toppliste' });
    const wins = await screen.findByRole('region', { name: 'Flest seire' });
    expect(within(wins).getByText('Kari')).toBeInTheDocument();
    expect(within(wins).getByText('18 seire')).toBeInTheDocument();
    expect(within(screen.getByRole('region', { name: 'Mest nøyaktig' })).getByText('81.4 % i snitt')).toBeInTheDocument();
    expect(within(screen.getByRole('region', { name: 'Månedens klatrer' })).getByText('+42 rating')).toBeInTheDocument();
    expect(within(screen.getByRole('region', { name: 'Flest partier' })).getByText('2. Ola, 27 partier')).toBeInTheDocument();
    expect(within(screen.getByRole('region', { name: 'Turneringsseire' })).getByText('Ingen turnering er avsluttet ennå.')).toBeInTheDocument();
    // Two players only: no podium.
    expect(screen.queryByRole('list', { name: 'De tre beste' })).toBeNull();
  });

  it('says when nobody has played the category', async () => {
    mockApi({ get: [[/^\/api\/leaderboard\?/, []], ['/api/leaderboard/records', makeRecords()]] });
    renderPage(<LeaderboardPage />, { url: '/toppliste' });
    expect(await screen.findByText('Ingen har spilt ratede partier i hurtig ennå.')).toBeInTheDocument();
    expect(kari.id + ola.id).toBe(5);
  });
});
