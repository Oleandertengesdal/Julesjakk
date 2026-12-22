import { act, screen, waitFor, within } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { ApiError } from '../lib/api';
import type { Tournament } from '../lib/types';
import { adminUser, kari, kariUser, makeStanding, makeTournament, makeTournamentSummary, ola, olaUser, per } from '../test/fixtures';
import { answerDialog, mockApi, renderPage } from '../test/harness';
import { emit, resync } from '../test/liveMock';
import { forgetAnswers } from '../lib/useApi';
import TournamentPage from './TournamentPage';
import TournamentsPage from './TournamentsPage';

vi.mock('../lib/live', () => import('../test/liveMock'));
afterEach(() => { vi.restoreAllMocks(); localStorage.clear(); });

describe('TournamentsPage', () => {
  it('lists tournaments with format, players and status', async () => {
    mockApi({ get: [['/api/tournaments', [makeTournamentSummary(), makeTournamentSummary({ id: 6, name: 'Arena', format: 'ARENA',
      status: 'DRAFT', startsAt: '2026-12-27T15:00:00Z' })]]] });
    renderPage(<TournamentsPage />, { url: '/tournaments' });
    expect(await screen.findByText('Julecupen')).toBeInTheDocument();
    expect(screen.getByText('Runde 2 av 3')).toBeInTheDocument();
    expect(screen.queryByRole('button', { name: 'Ny turnering' })).toBeNull();
  });

  it('says so when there are none', async () => {
    mockApi({ get: [['/api/tournaments', []]] });
    renderPage(<TournamentsPage />, { url: '/tournaments' });
    expect(await screen.findByText(/En administrator kan opprette en/)).toBeInTheDocument();
  });

  it('lets an admin create a knockout with a draw rule', async () => {
    const api = mockApi({ get: [['/api/tournaments', []]], post: [['/api/tournaments', makeTournament({ id: 9 })]] });
    const { user } = renderPage(<TournamentsPage />, { url: '/tournaments', user: adminUser });
    await user.click(await screen.findByRole('button', { name: 'Ny turnering' }));
    await user.type(screen.getByLabelText('Navn'), 'Nyttårsutslaget');
    await user.click(screen.getByRole('radio', { name: 'Utslag' }));
    await user.clear(screen.getByLabelText('Tidskontroll'));
    await user.type(screen.getByLabelText('Tidskontroll'), '5+3');
    await user.selectOptions(screen.getByLabelText('Hvis et parti ender remis'), 'Armageddon');
    await user.click(screen.getByRole('button', { name: 'Opprett turnering' }));
    expect(api.post).toHaveBeenCalledWith('/api/tournaments', expect.objectContaining({ name: 'Nyttårsutslaget',
      format: 'SINGLE_ELIMINATION', category: 'BLITZ', drawResolution: 'ARMAGEDDON' }));
    expect(await screen.findByText('Side: /tournaments/9')).toBeInTheDocument();
  });

  it('sends Swiss rounds and arena times, and shows refusals', async () => {
    const api = mockApi({ get: [['/api/tournaments', []]], post: [['/api/tournaments', new ApiError(422, 'CHESS-TOURN-008', 'Feil oppsett.', null)]] });
    const { user } = renderPage(<TournamentsPage />, { url: '/tournaments', user: adminUser });
    await user.click(await screen.findByRole('button', { name: 'Ny turnering' }));
    await user.type(screen.getByLabelText('Navn'), 'Sveitsisk');
    await user.click(screen.getByRole('radio', { name: 'Monrad (sveitsisk)' }));
    await user.type(screen.getByLabelText('Antall runder'), '5');
    await user.click(screen.getByRole('button', { name: 'Opprett turnering' }));
    expect(api.post).toHaveBeenLastCalledWith('/api/tournaments', expect.objectContaining({ format: 'SWISS', rounds: 5 }));
    expect(await screen.findByText(/Feil oppsett/)).toBeInTheDocument();
    await user.click(screen.getByRole('radio', { name: 'Arena' }));
    await user.click(screen.getByRole('button', { name: 'Opprett turnering' }));
    expect(api.post).toHaveBeenLastCalledWith('/api/tournaments', expect.objectContaining({ format: 'ARENA',
      startsAt: expect.stringMatching(/Z$/), endsAt: expect.stringMatching(/Z$/) }));
  });
});

async function openTournament(t: Tournament, user = kariUser, post: [string, unknown][] = [], extraGet: [string, unknown][] = []) {
  const api = mockApi({ get: [['/api/tournaments/5', t], ['/api/users', [adminUser, kariUser, olaUser]], ...extraGet], post,
    del: [[/participants/, makeTournament({ status: 'DRAFT', participants: [] })]] });
  const view = renderPage(<TournamentPage />, { url: '/tournaments/5', route: '/tournaments/:id', user });
  await screen.findByRole('heading', { level: 1, name: t.name });
  return { ...view, api };
}

describe('TournamentPage', () => {
  it('shows a round robin: standings with tie-breaks and the pairings', async () => {
    await openTournament(makeTournament({ standings: [makeStanding(1, kari, 1.5), makeStanding(2, ola, 0.5)] }));
    const table = screen.getByRole('table');
    expect(within(table).getAllByText('1½').length).toBeGreaterThan(0);
    expect(within(table).getByText('Buchholz')).toBeInTheDocument();
    const round = screen.getByRole('region', { name: 'Runde 1, pågår' });
    expect(within(round).getByText('Ikke spilt')).toBeInTheDocument();
    expect(screen.getByText('Runde 1 av 1')).toBeInTheDocument();
  });

  it('follows live updates', async () => {
    await openTournament(makeTournament());
    act(() => emit('/topic/tournaments/5', { type: 'tournament', tournament: makeTournament({ status: 'FINISHED', champion: kari }) }));
    expect(screen.getByRole('heading', { name: 'Kari vant Julecupen!' })).toBeInTheDocument();
  });

  it('catches up after the connection was lost, and keeps showing the tournament if that fails', async () => {
    let answer: unknown = makeTournament();
    mockApi({ get: [['/api/tournaments/5', () => answer]] });
    renderPage(<TournamentPage />, { url: '/tournaments/5', route: '/tournaments/:id' });
    await screen.findByRole('heading', { level: 1, name: 'Julecupen' });
    answer = makeTournament({ status: 'FINISHED', champion: kari });
    act(() => resync());
    expect(await screen.findByRole('heading', { name: 'Kari vant Julecupen!' })).toBeInTheDocument();
    answer = new ApiError(0, 'CHESS-CLIENT-001', 'Ingen kontakt.', null);
    await act(async () => resync());
    expect(screen.getByRole('heading', { level: 1, name: 'Julecupen' })).toBeInTheDocument();
  });

  it('lets players sign up and withdraw while it is open', async () => {
    const draft = makeTournament({ status: 'DRAFT', participants: [{ id: 2, user: ola, seed: 1, seedRating: 1250, withdrawn: false }] });
    const { user, api } = await openTournament(draft, kariUser, [['/api/tournaments/5/join', makeTournament({ status: 'DRAFT' })],
      ['/api/tournaments/5/leave', draft]]);
    await user.click(screen.getByRole('button', { name: 'Meld meg på' }));
    expect(api.post).toHaveBeenCalledWith('/api/tournaments/5/join', {});
    await user.click(await screen.findByRole('button', { name: 'Meld meg av' }));
    expect(api.post).toHaveBeenCalledWith('/api/tournaments/5/leave', {});
    expect(screen.queryByRole('button', { name: 'Start turneringen' })).toBeNull();
  });

  it('lets an admin add and remove players, start and cancel', async () => {
    const draft = makeTournament({ status: 'DRAFT', participants: [{ id: 2, user: ola, seed: 1, seedRating: 1250, withdrawn: false }] });
    const { user, api } = await openTournament(draft, adminUser, [
      ['/api/tournaments/5/participants', makeTournament({ status: 'DRAFT' })],
      ['/api/tournaments/5/start', makeTournament()],
      ['/api/tournaments/5/cancel', makeTournament({ status: 'CANCELLED' })],
    ]);
    expect(screen.getByRole('button', { name: 'Start turneringen' })).toBeDisabled();
    await user.selectOptions(await screen.findByLabelText('Legg til spiller'), 'Kari');
    await user.click(screen.getByRole('button', { name: 'Legg til' }));
    expect(api.post).toHaveBeenCalledWith('/api/tournaments/5/participants', { userId: 2 });
    await user.click(await screen.findByRole('button', { name: 'Start turneringen' }));
    expect(api.post).toHaveBeenCalledWith('/api/tournaments/5/start', {});
    await user.click(await screen.findByRole('button', { name: 'Avlys' }));
    await answerDialog(user, 'Avlys turneringen');
    expect(api.post).toHaveBeenCalledWith('/api/tournaments/5/cancel', {});
    expect(await screen.findByText('Avlyst')).toBeInTheDocument();
  });

  it('shows a knockout: draw rule, bracket and who went through', async () => {
    const ko = makeTournament({ format: 'SINGLE_ELIMINATION', drawResolution: 'BLITZ_PLAYOFF', totalRounds: null,
      bracket: [{ id: 1, side: 'WINNERS', round: 1, playerA: kari, playerB: ola, winner: kari },
        { id: 3, side: 'WINNERS', round: 1, playerA: per, playerB: null, winner: per },
        { id: 2, side: 'WINNERS', round: 2, playerA: kari, playerB: per, winner: null }],
      standings: [makeStanding(1, kari, 1), makeStanding(2, ola, 0, { eliminated: true })] });
    await openTournament(ko);
    expect(screen.getByText('Ved remis: to lynpartier, deretter armageddon')).toBeInTheDocument();
    expect(screen.getByRole('heading', { name: 'Sluttspill' })).toBeInTheDocument();
    expect(screen.getAllByLabelText('videre').length).toBe(2);
    expect(screen.getByText('Semifinaler')).toBeInTheDocument();
    expect(screen.getByText('Finale')).toBeInTheDocument();
  });

  it('runs an arena: register games while it is open, and an admin can close it', async () => {
    const arena = makeTournament({ format: 'ARENA', totalRounds: null, startsAt: '2026-12-27T15:00:00Z', endsAt: '2026-12-27T17:00:00Z',
      rounds: [], standings: [makeStanding(1, kari, 4, { streak: 3, onFire: true })] });
    const { user, api } = await openTournament(arena, adminUser, [['/api/tournaments/5/arena-games', {}], ['/api/tournaments/5/finish', { ...arena, status: 'FINISHED' }]]);
    expect(screen.getByRole('heading', { name: 'Registrer arenaparti' })).toBeInTheDocument();
    expect(screen.getByText('3 på rad')).toBeInTheDocument();
    const form = screen.getByRole('region', { name: 'Registrer arenaparti' });
    await user.selectOptions(within(form).getByLabelText('Svart'), 'Ola');
    await user.click(within(form).getByLabelText('Hvit vant'));
    await user.click(within(form).getByRole('button', { name: 'Registrer' }));
    expect(api.post).toHaveBeenCalledWith('/api/tournaments/5/arena-games', { whiteId: 1, blackId: 3, result: 'WHITE_WIN' });
    await user.click(screen.getByRole('button', { name: 'Avslutt arenaen' }));
    expect(api.post).toHaveBeenCalledWith('/api/tournaments/5/finish', {});
  });

  it('shows why an action was refused, and a missing tournament', async () => {
    const { user } = await openTournament(makeTournament({ status: 'DRAFT', participants: [] }), kariUser,
      [['/api/tournaments/5/join', new ApiError(409, 'CHESS-TOURN-002', 'Påmeldingen er stengt.', null)]]);
    await user.click(screen.getByRole('button', { name: 'Meld meg på' }));
    expect(await screen.findByText(/Påmeldingen er stengt/)).toBeInTheDocument();
  });

  it('shows a problem screen for a tournament that does not exist', async () => {
    mockApi({ get: [['/api/tournaments/5', new ApiError(404, 'CHESS-TOURN-001', 'Fant ikke turneringen.', null)]] });
    renderPage(<TournamentPage />, { url: '/tournaments/5', route: '/tournaments/:id' });
    expect(await screen.findByText('Finner det ikke')).toBeInTheDocument();
  });

  it('points to my own game first', async () => {
    await openTournament(makeTournament());
    const mine = screen.getByRole('region', { name: 'Partiet ditt' });
    expect(mine).toHaveTextContent('Mot Ola');
    expect(mine).toHaveTextContent('hvite brikker');
    expect(within(mine).getByRole('link', { name: 'Start eller registrer' })).toHaveAttribute('href', '/matches/40');
  });

  it('shows everyone against everyone as a table that opens the games', async () => {
    const played = (id: number, white = kari, black = ola, result = 'WHITE_WIN', extra = {}) => ({ id, board: id, white, black, bye: false, result, advancing: null,
      walkover: false, currentGame: { id: 40 + id, status: 'FINISHED' as const, stage: 'MAIN', category: 'RAPID' as const, rated: true, white, black, result: result as never, playedAt: '2026-11-20T18:00:00Z' }, games: [], ...extra });
    await openTournament(makeTournament({ status: 'FINISHED', champion: kari,
      participants: [kari, ola, per].map((user, i) => ({ id: i + 1, user, seed: i + 1, seedRating: 1200, withdrawn: user === per })),
      standings: [makeStanding(1, kari, 1.5), makeStanding(2, ola, 1), makeStanding(3, per, 0.5, { withdrawn: true })],
      rounds: [{ id: 1, bracket: 'MAIN', number: 1, status: 'FINISHED', pairings: [played(1), played(2, per, kari, 'DRAW'), played(3, ola, per, 'WHITE_WIN', { walkover: true, currentGame: null })] }] }));
    const cross = screen.getByRole('region', { name: 'Alle mot alle' });
    expect(within(cross).getByRole('link', { name: 'Kari mot Ola: 1' })).toHaveAttribute('href', '/matches/41');
    expect(within(cross).getByRole('link', { name: 'Ola mot Kari: 0' })).toBeInTheDocument();
    expect(within(cross).getByRole('link', { name: 'Kari mot Per: ½' })).toBeInTheDocument();
    // A walkover counts, but there is no game to open.
    expect(within(cross).getByRole('img', { name: 'Ola mot Per: 1, walkover' })).toBeInTheDocument();
    expect(screen.getByText('Walkover')).toBeInTheDocument();
    expect(within(screen.getByRole('region', { name: 'Tabell' })).getByText('Dro tidlig')).toBeInTheDocument();
    expect(within(screen.getByRole('list', { name: 'Pallen' })).getAllByRole('listitem')).toHaveLength(3);
  });

  it('celebrates the winner once on each device', async () => {
    const over = makeTournament({ status: 'FINISHED', champion: kari });
    const { container, unmount } = await openTournament(over);
    await waitFor(() => expect(container.querySelectorAll('.confetti').length).toBeGreaterThan(0));
    unmount();
    const again = await openTournament(over);
    expect(again.container.querySelectorAll('.confetti')).toHaveLength(0);
  });
});

describe('going home early', () => {
  it('asks first, saying what happens to the remaining games, then leaves', async () => {
    const left = makeTournament({ participants: [{ id: 1, user: kari, seed: 1, seedRating: 1320, withdrawn: true }, { id: 2, user: ola, seed: 2, seedRating: 1250, withdrawn: false }] });
    const { user, api } = await openTournament(makeTournament(), kariUser, [['/api/tournaments/5/leave', left]]);
    await user.click(screen.getByRole('button', { name: 'Dra hjem tidlig' }));
    expect(screen.getByRole('alertdialog')).toHaveTextContent(/på walkover. Ratingen din endres ikke/);
    await answerDialog(user, 'Bli med videre');
    expect(api.post).not.toHaveBeenCalled();
    await user.click(screen.getByRole('button', { name: 'Dra hjem tidlig' }));
    await answerDialog(user, 'Forlat turneringen');
    expect(api.post).toHaveBeenCalledWith('/api/tournaments/5/leave', {});
    expect(await screen.findByText(/Du forlot turneringen underveis/)).toBeInTheDocument();
    expect(screen.queryByRole('button', { name: 'Dra hjem tidlig' })).toBeNull();
  });

  it('explains it differently for a knockout, a Swiss and an arena', async () => {
    for (const [format, text] of [['SINGLE_ELIMINATION', /går videre uten kamp/], ['SWISS', /settes du ikke opp/], ['ARENA', /ikke registrere flere partier/]] as const) {
      const { user, unmount } = await openTournament(makeTournament({ format, name: format }));
      await user.click(screen.getByRole('button', { name: 'Dra hjem tidlig' }));
      expect(screen.getByRole('alertdialog')).toHaveTextContent(text);
      await answerDialog(user, 'Bli med videre');
      unmount();
      vi.restoreAllMocks();
      forgetAnswers();
    }
  });

  it('is not offered to those who are not playing', async () => {
    await openTournament(makeTournament(), adminUser);
    expect(screen.queryByRole('button', { name: 'Dra hjem tidlig' })).toBeNull();
  });

  it('says why it did not work, for example with a game in progress', async () => {
    const { user } = await openTournament(makeTournament(), kariUser, [['/api/tournaments/5/leave', new ApiError(409, 'CHESS-TOURN-010', 'Partiet som pågår, må avsluttes først.', null)]]);
    await user.click(screen.getByRole('button', { name: 'Dra hjem tidlig' }));
    await answerDialog(user, 'Forlat turneringen');
    expect(await screen.findByText(/må avsluttes først/)).toBeInTheDocument();
  });

  it('lets an admin take out someone who has already gone', async () => {
    const { user, api } = await openTournament(makeTournament(), adminUser);
    await user.click(screen.getByText('Har noen dratt hjem?'));
    await user.click(screen.getByRole('button', { name: 'Ta ut Ola' }));
    await answerDialog(user, 'Ta ut Ola');
    expect(api.delete).toHaveBeenCalledWith('/api/tournaments/5/participants/3');
    expect(await screen.findByText('Ola er tatt ut')).toBeInTheDocument();
  });
});
