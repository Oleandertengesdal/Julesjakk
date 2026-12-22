import { screen, within } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { ApiError } from '../lib/api';
import { makeOpeningFamily, makeOpeningsOverview } from '../test/fixtures';
import { mockApi, renderPage } from '../test/harness';
import OpeningsPage, { OpeningPage } from './OpeningsPage';

afterEach(() => vi.restoreAllMocks());

describe('OpeningsPage', () => {
  it('explains openings and lists the family’s with Norwegian names, the moves and how they went', async () => {
    const api = mockApi({ get: [[/^\/api\/openings/, makeOpeningsOverview()]] });
    const { user } = renderPage(<OpeningsPage />, { url: '/apninger' });
    expect(screen.getByText(/De første trekkene i et parti har egne navn/)).toBeInTheDocument();
    const sicilian = await screen.findByRole('link', { name: /Siciliansk/ });
    expect(sicilian).toHaveAttribute('href', '/apninger/Sicilian%20Defense');
    expect(within(sicilian).getByText('Sicilian Defense')).toBeInTheDocument();
    expect(within(sicilian).getByText('1. e4 c5')).toBeInTheDocument();
    expect(within(sicilian).getByText('4 partier')).toBeInTheDocument();
    expect(within(sicilian).getByRole('img', { name: 'Hvit vant 25 %, remis 25 %, svart vant 50 %' })).toBeInTheDocument();
    expect(screen.getByText('6 av 10 partier har trekkene registrert.')).toBeInTheDocument();
    await user.click(screen.getByRole('tab', { name: 'Lyn' }));
    expect(api.get).toHaveBeenLastCalledWith('/api/openings?category=BLITZ');
  });

  it('tells how to get openings when there are none', async () => {
    mockApi({ get: [[/^\/api\/openings/, makeOpeningsOverview({ families: [], gamesWithMoves: 0 })]] });
    renderPage(<OpeningsPage />, { url: '/apninger' });
    expect(await screen.findByText(/Åpningen finnes når trekkene er med/)).toBeInTheDocument();
  });
});

describe('OpeningPage', () => {
  it('shows the main line on the table, the variations, who plays it and the games', async () => {
    const api = mockApi({ get: [[/^\/api\/openings\/family/, makeOpeningFamily()]] });
    const { user } = renderPage(<OpeningPage />, { url: '/apninger/Sicilian%20Defense', route: '/apninger/:family' });
    expect(await screen.findByRole('heading', { level: 1, name: 'Siciliansk' })).toBeInTheDocument();
    expect(api.get).toHaveBeenCalledWith('/api/openings/family?name=Sicilian%20Defense');
    expect(screen.getByText('1. e4 c5')).toBeInTheDocument();
    expect(screen.getByText('Spilt 4 ganger i familien.')).toBeInTheDocument();
    const variations = screen.getByRole('region', { name: 'Varianter dere har spilt' });
    expect(within(variations).getByText('Najdorf Variation')).toBeInTheDocument();
    expect(within(variations).getByText('Hovedvarianten')).toBeInTheDocument();
    const players = screen.getByRole('region', { name: 'Hvem spiller den' });
    expect(within(players).getByText('1–1–0')).toBeInTheDocument();
    expect(screen.getByRole('region', { name: 'Partier' })).toBeInTheDocument();
    await user.click(screen.getByRole('tab', { name: 'Langsjakk' }));
    expect(api.get).toHaveBeenLastCalledWith('/api/openings/family?name=Sicilian%20Defense&category=CLASSICAL');
  });

  it('shows "not found" for an opening that does not exist', async () => {
    mockApi({ get: [[/^\/api\/openings\/family/, new ApiError(404, 'CHESS-OPENING-001', 'Fant ikke den åpningen.', null)]] });
    renderPage(<OpeningPage />, { url: '/apninger/Tull', route: '/apninger/:family' });
    expect(await screen.findByText('Finner det ikke')).toBeInTheDocument();
  });
});
