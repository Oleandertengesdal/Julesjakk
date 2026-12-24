import { screen, within } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { ApiError } from '../lib/api';
import { kari, kariUser, makeListItem, makeMatchup, makeStats, makeUser, ola, olaUser, per } from '../test/fixtures';
import { mockApi, renderPage } from '../test/harness';
import PlayerPage from './PlayerPage';
import PlayersPage from './PlayersPage';

afterEach(() => vi.restoreAllMocks());

describe('PlayersPage', () => {
  it('shows everyone by name with their ratings, and leaves out closed accounts', async () => {
    mockApi({ get: [['/api/users', [olaUser, makeUser(kari, { ratings: { BLITZ: { rating: 1210, ratedGames: 3 }, RAPID: { rating: 1340, ratedGames: 9 },
      CLASSICAL: { rating: 1200, ratedGames: 0 } } }), makeUser({ id: 9, username: 'borte', displayName: 'Borte' }, { enabled: false })]]] });
    renderPage(<PlayersPage />, { url: '/players' });
    const card = await screen.findByRole('link', { name: 'Kari' });
    expect(card).toHaveAttribute('href', '/players/2');
    expect(card).toHaveTextContent('1340');
    expect(card).not.toHaveTextContent('1200'); // no rated games: no rating to show
    expect(screen.getAllByRole('link').map((l) => l.getAttribute('aria-label'))).toEqual(['Kari', 'Ola']);
  });

  it('says when there is nobody, and why the list could not be loaded', async () => {
    mockApi({ get: [['/api/users', []]] });
    const { unmount } = renderPage(<PlayersPage />, { url: '/players' });
    expect(await screen.findByText('Ingen spillere ennå.')).toBeInTheDocument();
    unmount();
    vi.restoreAllMocks();
    mockApi({ get: [['/api/users', new ApiError(500, 'CHESS-GEN-999', 'Noe gikk galt.', null)]] });
    renderPage(<PlayersPage />, { url: '/players' });
    expect(await screen.findByText('Noe gikk galt.')).toBeInTheDocument();
  });
});

describe('PlayerPage', () => {
  const get = (extra: [string | RegExp, unknown][] = []) => [...extra,
    ['/api/users/3/stats', makeStats({ user: ola })],
    [/rating-history/, [{ gameId: null, at: '2026-09-01T10:00:00Z', rating: 1200 }, { gameId: 4, at: '2026-09-02T10:00:00Z', rating: 1215 }]],
    [/\/games\?limit=15/, [makeListItem()]],
    [/^\/api\/matchups/, makeMatchup()],
    ['/api/users', [kariUser, olaUser, makeUser(per)]],
  ] as [string | RegExp, unknown][];

  it('shows ratings, results, streaks, rivals, badges and recent games', async () => {
    mockApi({ get: get() });
    renderPage(<PlayerPage />, { url: '/players/3', route: '/players/:id' });
    expect(await screen.findByRole('heading', { level: 1, name: 'Ola' })).toBeInTheDocument();
    expect(screen.getAllByText('1320').length).toBeGreaterThan(0); // the chart, loaded on its own, may show it too
    expect(screen.getByText('12 partier: 7 seire, 2 remis, 3 tap')).toBeInTheDocument();
    expect(screen.getByText('3 seire')).toBeInTheDocument();
    expect(screen.getByText('84.2 %')).toBeInTheDocument();
    expect(screen.getByText('Første seier')).toBeInTheDocument();
    expect(await screen.findByLabelText('Graf over rating i hurtig')).toBeInTheDocument();
    expect(await screen.findByRole('heading', { name: 'Du mot Ola' })).toBeInTheDocument();
  });

  it('sums the player up in plain words, with the record against everyone and favourite openings', async () => {
    mockApi({ get: get() });
    renderPage(<PlayerPage />, { url: '/players/3', route: '/players/:id' });
    const summary = await screen.findByRole('region', { name: 'Kort fortalt' });
    expect(summary).toHaveTextContent('Ola har spilt 12 partier og vunnet 7 av dem (58 %).');
    expect(summary).toHaveTextContent('Beste seier var mot Ola, som da hadde 1290 i rating.');
    expect(summary).toHaveTextContent('Akkurat nå: 3 seire på rad.');
    expect(summary).toHaveTextContent('Favoritten med hvit er Italiensk parti.');
    expect(within(summary).getByRole('link', { name: 'Se den beste seieren' })).toHaveAttribute('href', '/matches/17');
    const family = screen.getByRole('region', { name: 'Mot familien' });
    expect(within(family).getByLabelText('5 seire, 1 remis og 2 tap mot Ola')).toBeInTheDocument();
    const openings = screen.getByRole('region', { name: 'Favorittåpninger' });
    expect(within(openings).getByRole('link', { name: /Italiensk parti/ })).toHaveAttribute('href', '/apninger/Italian%20Game');
    expect(within(openings).getByRole('link', { name: /Grob/ })).toBeInTheDocument();
    expect(within(openings).getByRole('link', { name: /Siciliansk/ })).toBeInTheDocument();
  });

  it('lets me compare myself with someone on my own page', async () => {
    const api = mockApi({ get: get([['/api/users/2/stats', makeStats()]]) });
    const { user } = renderPage(<PlayerPage />, { url: '/players/2', route: '/players/:id' });
    await screen.findByRole('heading', { name: 'Sammenlign med' });
    await screen.findByRole('option', { name: 'Per' });
    await user.selectOptions(screen.getByLabelText('Motstander'), 'Per');
    expect(api.get).toHaveBeenCalledWith('/api/matchups?a=2&b=4&category=RAPID');
  });

  it('handles a player without games or analyses', async () => {
    mockApi({ get: get([['/api/users/3/stats', makeStats({ user: ola, games: 0, wins: 0, draws: 0, losses: 0, currentStreak: null,
      averageAccuracy: null, analysedGames: 0, nemesis: null, favouriteOpponent: null, badges: [] })], [/rating-history/, []], [/\/games\?limit=15/, []]]) });
    const { user } = renderPage(<PlayerPage />, { url: '/players/3', route: '/players/:id' });
    expect(await screen.findByText('Ingen ferdige partier ennå.')).toBeInTheDocument();
    expect(screen.getByText('Ingen analyserte partier')).toBeInTheDocument();
    expect(await screen.findByText(/Ingen ratede partier i hurtig/)).toBeInTheDocument();
    await user.click(screen.getByRole('tab', { name: 'Lyn' }));
    expect(screen.getByText(/Ingen ratede partier i lyn/)).toBeInTheDocument();
  });

  it('shows a problem screen for an unknown player', async () => {
    mockApi({ get: [['/api/users/3/stats', new ApiError(404, 'CHESS-USER-001', 'Fant ikke spilleren.', null)]] });
    renderPage(<PlayerPage />, { url: '/players/3', route: '/players/:id' });
    expect(await screen.findByText('Finner det ikke')).toBeInTheDocument();
  });

  it('shows medals won and still to win, tournament placings and how the moves were graded', async () => {
    mockApi({ get: get() });
    renderPage(<PlayerPage />, { url: '/players/3', route: '/players/:id' });
    const honours = await screen.findByRole('region', { name: 'Merker' });
    expect(within(honours).getByText('1 av 3')).toBeInTheDocument();
    expect(within(within(honours).getByRole('list', { name: 'Vunnet' })).getByText('Første seier')).toBeInTheDocument();
    expect(within(honours).getByRole('meter', { name: 'Femti partier: 12 av 50' })).toBeInTheDocument();
    const cups = screen.getByRole('region', { name: 'Turneringer' });
    expect(within(cups).getByRole('link', { name: /Julecupen/ })).toHaveAttribute('href', '/tournaments/5');
    expect(cups).toHaveTextContent('2.');
    const moves = screen.getByRole('region', { name: 'Trekkene' });
    expect(within(moves).getAllByRole('listitem').map((li) => li.textContent)).toEqual(['!!Briljant2', '!Sterkt5', 'Beste trekk61', '??Bukk4']);
  });

  it('opens on the time control played most, and changes with the rating tapped', async () => {
    const ratings = { BLITZ: { rating: 1210, peak: 1230, ratedGames: 30 }, RAPID: { rating: 1320, peak: 1340, ratedGames: 12 }, CLASSICAL: { rating: 1200, peak: 1200, ratedGames: 0 } };
    const api = mockApi({ get: get([['/api/users/3/stats', makeStats({ user: ola, ratings })]]) });
    const { user } = renderPage(<PlayerPage />, { url: '/players/3', route: '/players/:id' });
    expect(await screen.findByRole('tab', { name: 'Lyn' })).toHaveAttribute('aria-selected', 'true');
    await user.click(screen.getByRole('tab', { name: 'Hurtig' }));
    expect(api.get).toHaveBeenCalledWith('/api/users/3/rating-history?category=RAPID');
  });
});

it('works with a server from before medals to win and placings existed', async () => {
  const { badgeGoals, placings, moveGrades, checkmates, ...old } = makeStats({ user: ola });
  expect([badgeGoals, placings, moveGrades, checkmates]).toHaveLength(4);
  mockApi({ get: [['/api/users/3/stats', old], [/rating-history/, []], [/\/games\?limit=15/, []], [/^\/api\/matchups/, makeMatchup()]] });
  renderPage(<PlayerPage />, { url: '/players/3', route: '/players/:id' });
  expect(await screen.findByText('Første seier')).toBeInTheDocument();
  expect(screen.queryByRole('region', { name: 'Turneringer' })).toBeNull();
});
