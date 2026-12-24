import { screen } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { ApiError } from '../lib/api';
import { adminUser, kari, kariUser, makeGame, ola, olaUser } from '../test/fixtures';
import { mockApi, renderPage } from '../test/harness';
import NewGamePage from './NewGamePage';

afterEach(() => { vi.restoreAllMocks(); localStorage.clear(); });

const users = [['/api/users', [adminUser, kariUser, olaUser]]] as [string, unknown][];

async function open(user = kariUser, mode: 'Spill nå' | 'Ferdig spilt' = 'Ferdig spilt') {
  const view = renderPage(<NewGamePage />, { url: '/games/new', user });
  await screen.findAllByRole('option', { name: 'Ola' });
  await view.user.click(screen.getByRole('radio', { name: mode }));
  return view;
}

/** A time that is not among the usual ones is written in the field. */
async function writeTime(user: { click(e: Element): Promise<void>; clear(e: Element): Promise<void>; type(e: Element, t: string): Promise<void> }, time: string) {
  await user.click(screen.getByRole('radio', { name: 'Annen tid' }));
  await user.clear(screen.getByLabelText('Tidskontroll'));
  await user.type(screen.getByLabelText('Tidskontroll'), time);
}

describe('NewGamePage', () => {
  it('registers a result with me as White, an idempotency key, and goes to the game', async () => {
    const api = mockApi({ get: users, post: [['/api/games', makeGame({ id: 77, status: 'PENDING' })]] });
    const { user } = await open();
    expect(screen.getByLabelText('Hvit', { selector: 'select' })).toHaveValue('2');
    await user.click(screen.getByRole('button', { name: 'Velg Ola' }));
    expect(screen.getByLabelText('Svart', { selector: 'select' })).toHaveValue('3');
    await user.click(screen.getByLabelText('Hvit vant'));
    await writeTime(user, '4+3');
    expect(screen.getByText(/Teller som lyn\./)).toBeInTheDocument();
    await user.type(screen.getByLabelText('Kommentar'), 'Fin kamp');
    await user.click(screen.getByRole('button', { name: 'Registrer parti' }));
    expect(api.post).toHaveBeenCalledWith('/api/games', expect.objectContaining({ whiteId: 2, blackId: 3, result: 'WHITE_WIN',
      timeControl: '4+3', category: 'BLITZ', comment: 'Fin kamp', rated: true }), { 'Idempotency-Key': expect.stringMatching(/[0-9a-f-]{36}/) });
    expect(await screen.findByText('Side: /matches/77')).toBeInTheDocument();
    expect(screen.queryByText(/Motstanderen må bekrefte/)).toBeNull();
  });

  it('is two taps from an opponent to the clock', async () => {
    const api = mockApi({ get: users, post: [['/api/games/live', makeGame({ id: 88, status: 'LIVE' })]] });
    const { user } = renderPage(<NewGamePage />, { url: '/games/new' });
    await user.click(await screen.findByRole('button', { name: 'Velg Ola' }));
    await user.click(screen.getByRole('button', { name: 'Start med sjakkur' }));
    expect(api.post).toHaveBeenCalledWith('/api/games/live', { whiteId: 2, blackId: 3, rated: true, category: 'RAPID', timeControl: '10+5' });
    expect(await screen.findByText('Side: /matches/88/klokke')).toBeInTheDocument();
  });

  it('says on the button what is still missing', async () => {
    mockApi({ get: users });
    const { user } = await open();
    expect(screen.getByRole('button', { name: 'Velg motstander' })).toBeDisabled();
    await user.click(screen.getByRole('button', { name: 'Velg Ola' }));
    expect(screen.getByRole('button', { name: 'Velg hvem som vant' })).toBeDisabled();
    await user.click(screen.getByLabelText('Remis'));
    expect(screen.getByRole('button', { name: 'Registrer parti' })).toBeEnabled();
  });

  it('keeps my chair when I pick someone else, and shows a player only opponents', async () => {
    mockApi({ get: users });
    const { user } = await open();
    expect(screen.queryByRole('button', { name: 'Velg Kari' })).toBeNull();
    await user.click(screen.getByRole('button', { name: 'Velg Ola' }));
    await user.click(screen.getByRole('button', { name: 'Bytt farger' }));
    await user.click(screen.getByRole('button', { name: 'Velg Admin' }));
    expect(screen.getByLabelText('Hvit', { selector: 'select' })).toHaveValue('1');
    expect(screen.getByLabelText('Svart', { selector: 'select' })).toHaveValue('2');
    await user.click(screen.getByRole('button', { name: 'Velg Admin' }));   // tapped again: out of the chair
    expect(screen.getByLabelText('Hvit', { selector: 'select' })).toHaveValue('');
  });

  it('lets an admin seat any two', async () => {
    mockApi({ get: users });
    const { user } = await open(adminUser);
    await user.click(screen.getByRole('button', { name: 'Velg Admin' }));   // I am not playing
    await user.click(screen.getByRole('button', { name: 'Velg Kari' }));
    expect(screen.getByRole('button', { name: 'Velg to spillere' })).toBeDisabled();
    await user.click(screen.getByRole('button', { name: 'Velg Ola' }));
    expect(screen.getByLabelText('Hvit', { selector: 'select' })).toHaveValue('2');
    expect(screen.getByLabelText('Svart', { selector: 'select' })).toHaveValue('3');
  });

  it('points to the tournament when these two are set up against each other there', async () => {
    const scheduled = makeGame({ id: 40, status: 'SCHEDULED', result: undefined, white: ola, black: kari, tournamentPairingId: 11, tournament: { id: 5, name: 'Julecupen' } });
    mockApi({ get: [['/api/games/next', [scheduled]], ...users] });
    const { user } = await open();
    expect(screen.queryByRole('note')).toBeNull();
    await user.click(screen.getByRole('button', { name: 'Velg Ola' }));
    expect(screen.getByRole('note')).toHaveTextContent('Dere er satt opp mot hverandre i Julecupen');
    expect(screen.getByRole('link', { name: 'Gå til turneringspartiet' })).toHaveAttribute('href', '/matches/40');
  });

  it('remembers the way of playing and the time from last time', async () => {
    mockApi({ get: users, post: [['/api/games', makeGame({ id: 77 })]] });
    const { user, unmount } = await open();
    await user.click(screen.getByRole('button', { name: 'Velg Ola' }));
    await user.click(screen.getByLabelText('Remis'));
    await writeTime(user, '7+2');
    await user.click(screen.getByRole('button', { name: 'Registrer parti' }));
    await screen.findByText('Side: /matches/77');
    unmount();
    renderPage(<NewGamePage />, { url: '/games/new' });
    expect(screen.getByRole('radio', { name: 'Ferdig spilt' })).toBeChecked();
    expect(screen.getByLabelText('Tidskontroll')).toHaveValue('7+2');
  });

  it('tells players the opponent must confirm, but not admins', async () => {
    mockApi({ get: users });
    const { unmount } = await open();
    expect(screen.getByText(/Motstanderen må bekrefte resultatet/)).toBeInTheDocument();
    unmount();
    await open(adminUser);
    expect(screen.queryByText(/Motstanderen må bekrefte resultatet/)).toBeNull();
  });

  it('refuses a time control it cannot read before sending anything', async () => {
    const api = mockApi({ get: users });
    const { user } = await open();
    await user.click(screen.getByRole('button', { name: 'Velg Ola' }));
    await user.click(screen.getByLabelText('Remis'));
    await writeTime(user, 'fem minutter');
    expect(screen.getByText(/for eksempel 5\+3/)).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Registrer parti' })).toBeDisabled();
    expect(api.post).not.toHaveBeenCalled();
  });

  it('sends a pasted PGN and shows what is wrong with it', async () => {
    const api = mockApi({ get: users, post: [['/api/games', new ApiError(422, 'CHESS-PGN-002', 'Ulovlig trekk 3...Qxf2.', 'web-1')]] });
    const { user } = await open();
    await user.selectOptions(screen.getByLabelText('Svart', { selector: 'select' }), 'Ola');
    await user.click(screen.getByLabelText('Remis'));
    await user.type(screen.getByLabelText('Trekkene (PGN)'), '1. e4 e5');
    await user.click(screen.getByRole('button', { name: 'Registrer parti' }));
    expect(api.post).toHaveBeenCalledWith('/api/games', expect.objectContaining({ pgn: '1. e4 e5', result: 'DRAW' }), expect.anything());
    expect((await screen.findAllByText(/Ulovlig trekk 3...Qxf2/)).length).toBeGreaterThan(0);
  });

  it('starts a live game and opens the chess clock on this phone', async () => {
    const api = mockApi({ get: users, post: [['/api/games/live', makeGame({ id: 88, status: 'LIVE' })]] });
    const { user } = await open(kariUser, 'Spill nå');
    await user.selectOptions(screen.getByLabelText('Svart', { selector: 'select' }), 'Ola');
    await user.click(screen.getByRole('radio', { name: '15+10' }));
    expect(screen.getByLabelText('Bruk denne telefonen som sjakkur')).toBeChecked();
    await user.click(screen.getByRole('button', { name: 'Start med sjakkur' }));
    expect(api.post).toHaveBeenCalledWith('/api/games/live', expect.objectContaining({ timeControl: '15+10', category: 'RAPID' }));
    expect(await screen.findByText('Side: /matches/88/klokke')).toBeInTheDocument();
  });

  it('starts a live game without the clock when asked', async () => {
    mockApi({ get: users, post: [['/api/games/live', makeGame({ id: 88, status: 'LIVE' })]] });
    const { user } = await open(kariUser, 'Spill nå');
    await user.selectOptions(screen.getByLabelText('Svart', { selector: 'select' }), 'Ola');
    await user.click(screen.getByRole('radio', { name: '15+10' }));
    await user.click(screen.getByLabelText('Bruk denne telefonen som sjakkur'));
    await user.click(screen.getByRole('button', { name: 'Start partiet' }));
    expect(await screen.findByText('Side: /matches/88')).toBeInTheDocument();
  });

  it('can register an unrated game with a termination', async () => {
    const api = mockApi({ get: users, post: [['/api/games', makeGame({ id: 79 })]] });
    const { user } = await open();
    await user.selectOptions(screen.getByLabelText('Svart', { selector: 'select' }), 'Ola');
    await user.click(screen.getByLabelText('Svart vant'));
    await user.selectOptions(screen.getByLabelText('Hvordan endte partiet?'), 'sjakkmatt');
    await user.click(screen.getByLabelText('Ratet parti'));
    await user.click(screen.getByRole('button', { name: 'Registrer parti' }));
    expect(api.post).toHaveBeenCalledWith('/api/games', expect.objectContaining({ rated: false, termination: 'CHECKMATE', result: 'BLACK_WIN' }),
      expect.anything());
  });

  it('fills in a usual time with one tap, and swaps the colours', async () => {
    const api = mockApi({ get: users, post: [['/api/games', makeGame({ id: 80, status: 'PENDING' })]] });
    const { user } = await open();
    await user.selectOptions(screen.getByLabelText('Svart', { selector: 'select' }), 'Ola');
    await user.click(screen.getByRole('button', { name: 'Bytt farger' }));
    await user.click(screen.getByRole('radio', { name: '15+10' }));
    expect(screen.queryByLabelText('Tidskontroll')).toBeNull();
    // The keys say who won, not just which colour.
    expect(screen.getByText('Ola vant')).toBeInTheDocument();
    await user.click(screen.getByLabelText('Hvit vant'));
    await user.click(screen.getByRole('button', { name: 'Registrer parti' }));
    expect(api.post).toHaveBeenCalledWith('/api/games', expect.objectContaining({ whiteId: 3, blackId: 2, timeControl: '15+10', category: 'RAPID' }), expect.anything());
    expect(await screen.findByText('Registrert. Venter på motstanderen')).toBeInTheDocument();
  });

  it('registers one game when the button is tapped twice', async () => {
    const api = mockApi({ get: users });
    api.post.mockImplementation(() => new Promise(() => {}) as Promise<never>);
    const { user } = await open();
    await user.selectOptions(screen.getByLabelText('Svart', { selector: 'select' }), 'Ola');
    await user.click(screen.getByLabelText('Remis'));
    await user.dblClick(screen.getByRole('button', { name: 'Registrer parti' }));
    expect(api.post).toHaveBeenCalledTimes(1);
    expect(screen.getByRole('button', { name: 'Registrerer …' })).toBeDisabled();
  });
});
