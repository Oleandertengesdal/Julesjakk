import { act, screen, within } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { kari, leaderboard, makeGame, makeListItem, makeTournamentSummary, makeTv, ola } from '../test/fixtures';
import { mockApi, renderPage } from '../test/harness';
import { emit, resync } from '../test/liveMock';
import { HomePage } from './HomePage';

vi.mock('../lib/live', () => import('../test/liveMock'));
afterEach(() => vi.restoreAllMocks());

const base = [
  ['/api/tv', makeTv()],
  ['/api/games/pending', []],
  ['/api/games?limit=6', [makeListItem({ id: 31, result: 'WHITE_WIN', whiteRatingDelta: 12, blackRatingDelta: -12 })]],
  ['/api/tournaments', [makeTournamentSummary(), makeTournamentSummary({ id: 6, name: 'Gammel cup', status: 'FINISHED' })]],
  [/^\/api\/leaderboard/, leaderboard],
] as [string | RegExp, unknown][];

describe('HomePage', () => {
  it('shows the live game, recent games, the leaderboard and open tournaments', async () => {
    mockApi({ get: base });
    renderPage(<HomePage />, { url: '/' });
    expect(await screen.findByText('Spilles nå')).toBeInTheDocument();
    expect(screen.getByRole('heading', { level: 1 })).toHaveTextContent('Kari');
    expect(screen.getByText(/Lyn, trekk 2/)).toBeInTheDocument();
    expect(screen.getByRole('link', { name: 'Følg partiet' })).toHaveAttribute('href', '/matches/17');
    const rangering = screen.getByRole('region', { name: 'Rangering' });
    expect(within(rangering).getByText('1320')).toBeInTheDocument();
    expect(screen.getByRole('link', { name: /Julecupen/ })).toBeInTheDocument();
    expect(screen.queryByText('Gammel cup')).toBeNull();
    expect(screen.getByText('+12')).toBeInTheDocument();
  });

  it('follows the TV game as it changes', async () => {
    mockApi({ get: base });
    renderPage(<HomePage />, { url: '/' });
    await screen.findByText('Spilles nå');
    act(() => emit('/topic/tv', makeTv({ game: makeGame({ status: 'FINISHED', result: 'BLACK_WIN' }), reason: 'RECENT' })));
    expect(screen.getByText('Siste parti')).toBeInTheDocument();
    expect(screen.getAllByText('0–1').length).toBeGreaterThan(0);
    expect(screen.getByRole('link', { name: 'Se gjennom partiet' })).toBeInTheDocument();
  });

  it('catches up with everything it shows after the connection was lost', async () => {
    const api = mockApi({ get: base });
    renderPage(<HomePage />, { url: '/' });
    await screen.findByText('Spilles nå');
    api.get.mockClear();
    await act(async () => resync());
    const asked = api.get.mock.calls.map(([path]) => path);
    expect(asked).toEqual(expect.arrayContaining(['/api/tv', '/api/games/pending', '/api/games?limit=6']));
  });

  it('calls a game that just ended the last game', async () => {
    mockApi({ get: [['/api/tv', makeTv({ game: makeGame({ status: 'PENDING', result: 'WHITE_WIN' }), reason: 'JUST_FINISHED', holdMs: 8000 })],
      ...base.filter(([p]) => p !== '/api/tv')] });
    renderPage(<HomePage />, { url: '/' });
    expect(await screen.findByText('Siste parti')).toBeInTheDocument();
  });

  it('invites the first game when there is nothing yet', async () => {
    mockApi({ get: [['/api/tv', makeTv({ game: null, reason: null })], ['/api/games/pending', []], ['/api/games?limit=6', []],
      ['/api/tournaments', []], [/^\/api\/leaderboard/, []]] });
    renderPage(<HomePage />, { url: '/' });
    expect(await screen.findByText('Brettet står klart')).toBeInTheDocument();
    expect(await screen.findByText(/Ingen partier ennå/)).toBeInTheDocument();
    expect(await screen.findByText(/Ingen ratede partier i hurtig/)).toBeInTheDocument();
  });

  it('switches the leaderboard between categories', async () => {
    const api = mockApi({ get: base });
    const { user } = renderPage(<HomePage />, { url: '/' });
    await screen.findByText('Spilles nå');
    await user.click(screen.getByRole('tab', { name: 'Lyn' }));
    expect(api.get).toHaveBeenCalledWith('/api/leaderboard?category=BLITZ');
  });

  it('puts results waiting for me first, and confirming reloads the lists', async () => {
    const pending = makeGame({ id: 50, status: 'PENDING', registeredBy: ola, white: ola, black: kari, confirmedBy: undefined });
    const api = mockApi({ get: [['/api/games/pending', [pending]], ...base.filter(([p]) => p !== '/api/games/pending')],
      post: [['/api/games/50/confirm', pending]] });
    const { user } = renderPage(<HomePage />, { url: '/' });
    const section = await screen.findByRole('region', { name: 'Venter på deg' });
    await user.click(within(section).getByRole('button', { name: 'Bekreft' }));
    expect(api.post).toHaveBeenCalledWith('/api/games/50/confirm', {});
    expect(api.get.mock.calls.filter(([p]) => p === '/api/games/pending').length).toBeGreaterThan(1);
    expect(kari.id).toBe(2);
  });

  it('puts my next game first, with the clock one tap away, and the others under it', async () => {
    const mine = [makeGame({ id: 60, status: 'LIVE', result: undefined, timeControl: '5+3' }),
      makeGame({ id: 61, status: 'SCHEDULED', result: undefined, white: ola, black: kari, tournament: { id: 5, name: 'Julecupen' } })];
    mockApi({ get: [['/api/games/next', mine], ...base] });
    const { user } = renderPage(<HomePage />, { url: '/' });
    const first = await screen.findByRole('region', { name: 'Partiet ditt' });
    expect(first).toHaveTextContent('Partiet ditt pågår');
    expect(screen.getByRole('link', { name: /Mot Ola.*Ikke spilt, Julecupen/ })).toHaveAttribute('href', '/matches/61');
    await user.click(within(first).getByRole('button', { name: 'Til sjakkuret' }));
    expect(await screen.findByText('Side: /matches/60/klokke')).toBeInTheDocument();
  });

  it('hears at once when an opponent has registered something', async () => {
    let pending: unknown[] = [];
    mockApi({ get: [['/api/games/pending', () => pending], ...base.filter(([p]) => p !== '/api/games/pending')] });
    renderPage(<HomePage />, { url: '/' });
    await screen.findByText('Spilles nå');
    expect(screen.queryByRole('region', { name: 'Venter på deg' })).toBeNull();
    pending = [makeGame({ id: 50, status: 'PENDING', registeredBy: ola, white: ola, black: kari })];
    act(() => emit('/topic/games/0', { type: 'changed', gameId: 50, status: 'PENDING' }));
    expect(await screen.findByRole('region', { name: 'Venter på deg' })).toBeInTheDocument();
  });

  it('works with a server from before tournaments listed their players', async () => {
    const { players, champion, totalRounds, currentRound, ...old } = makeTournamentSummary();
    expect([players, champion, totalRounds, currentRound]).toHaveLength(4);
    mockApi({ get: [['/api/tournaments', [old]], ...base.filter(([p]) => p !== '/api/tournaments')] });
    renderPage(<HomePage />, { url: '/' });
    expect(await screen.findByRole('link', { name: /Julecupen/ })).toBeInTheDocument();
  });
});
