import { act, cleanup, fireEvent, screen, waitFor, within } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { ApiError } from '../lib/api';
import { START_FEN } from '../lib/chess';
import type { Game } from '../lib/types';
import { drop } from '../test/boardMock';
import { analyse, evaluate } from '../test/engineMock';
import { adminRef, adminUser, kari, kariUser, makeAnalysis, makeGame, makeMatchup, makeUser, ola, olaUser, per, playMoves, SCHOLARS_MATE } from '../test/fixtures';
import { answerDialog, mockApi, renderPage, type Routes } from '../test/harness';
import { forgetAnswers } from '../lib/useApi';
import { emit, resync } from '../test/liveMock';
import MatchPage from './MatchPage';

vi.mock('../lib/live', () => import('../test/liveMock'));
vi.mock('../analysis/engine', () => import('../test/engineMock'));

beforeEach(() => evaluate.mockClear());
afterEach(() => vi.restoreAllMocks());

const finished = (extra: Partial<Game> = {}) => makeGame({ moves: SCHOLARS_MATE, plyCount: 7, termination: 'CHECKMATE',
  currentFen: SCHOLARS_MATE[6].fen, comment: 'Lærepenger', ...extra });

function routes(game: Game, more: Routes = []): Routes {
  return [...more, ['/api/games/17', game], ['/api/games/17/preview', makeMatchup()], ['/api/games/17/analysis', new ApiError(404, 'CHESS-GEN-002', 'Ingen', null)]];
}

async function open(game: Game, { user = kariUser, get = [] as Routes, post = [] as Routes, put = [] as Routes } = {}) {
  const api = mockApi({ get: routes(game, get), post, put });
  const view = renderPage(<MatchPage />, { url: '/matches/17', route: '/matches/:id', user });
  await screen.findByRole('heading', { level: 1 });
  await act(async () => {}); // the page has settled, effects and all, before anybody touches it
  return { ...view, api };
}

const board = (id: string) => screen.getByTestId(`chessboard-${id}`);

describe('a finished game', () => {
  it('shows players, result, rating changes, how it ended and the comment', async () => {
    await open(finished());
    const heading = screen.getByRole('heading', { level: 1 });
    expect(heading).toHaveTextContent('Kari');
    expect(heading).toHaveTextContent('1–0');
    expect(screen.getByText('+20')).toBeInTheDocument();
    expect(screen.getByText('Avgjort ved sjakkmatt')).toBeInTheDocument();
    expect(screen.getByText('«Lærepenger»')).toBeInTheDocument();
    expect(await screen.findByText('4–1–1')).toBeInTheDocument();
  });

  it('can be stepped through with buttons, the move list and the keyboard', async () => {
    const { user } = await open(finished());
    expect(screen.getByText('Trekk 4 av 4')).toBeInTheDocument();
    expect(board('recap-17')).toHaveAttribute('data-fen', SCHOLARS_MATE[6].fen);
    await user.click(screen.getByRole('button', { name: 'Til start' }));
    expect(board('recap-17')).toHaveAttribute('data-fen', START_FEN);
    await user.click(screen.getByRole('button', { name: 'Neste trekk' }));
    expect(screen.getByText('Trekk 1 av 4')).toBeInTheDocument();
    await user.click(screen.getByRole('button', { name: 'Nf6' }));
    expect(board('recap-17')).toHaveAttribute('data-fen', SCHOLARS_MATE[5].fen);
    fireEvent.keyDown(window, { key: 'ArrowLeft' });
    expect(board('recap-17')).toHaveAttribute('data-fen', SCHOLARS_MATE[4].fen);
    fireEvent.keyDown(window, { key: 'End' });
    fireEvent.keyDown(window, { key: 'Home' });
    fireEvent.keyDown(window, { key: 'ArrowRight' });
    expect(board('recap-17')).toHaveAttribute('data-fen', SCHOLARS_MATE[0].fen);
    await user.click(screen.getByRole('button', { name: 'Forrige trekk' }));
    await user.click(screen.getByRole('button', { name: 'Til slutt' }));
    expect(screen.getByText('Trekk 4 av 4')).toBeInTheDocument();
  });

  it('shows a saved analysis: accuracy, graded moves, turning points and the eval bar', async () => {
    const { user } = await open(finished(), { get: [['/api/games/17/analysis', makeAnalysis()]] });
    expect(await screen.findByRole('group', { name: 'Kari, hvit' })).toHaveTextContent('96.4 % nøyaktighet');
    expect(screen.getByRole('group', { name: 'Ola, svart' })).toHaveTextContent('61.2 % nøyaktighet');
    expect(screen.getByRole('button', { name: 'Nf6, Bukk' })).toBeInTheDocument();
    // The blunder is marked on the graph, and the mark leads to it.
    await user.click(screen.getByRole('button', { name: '3… Nf6, Bukk' }));
    expect(screen.getByText('Nf6 er en bukk.')).toBeInTheDocument();
    expect(screen.getByText('Stillingen gikk fra +0.6 til M1. Nå kan hvit sette matt i 1. Bedre var g6.')).toBeInTheDocument();
    // The green arrow shows the better move from where the knight stood, and the sign of the blunder is on the board.
    expect(board('recap-17')).toHaveAttribute('data-arrows', JSON.stringify(['g7g6']));
    // One tap plays the better move on the board instead.
    await user.click(screen.getByRole('button', { name: 'Prøv g6' }));
    expect(screen.getByLabelText('Egen variant')).toHaveTextContent('3… g6');
    expect(board('recap-17')).toHaveAttribute('data-fen', playMoves('e4', 'e5', 'Bc4', 'Nc6', 'Qh5', 'g6')[5].fen);
    expect(screen.getByRole('meter', { name: 'Stilling' })).toBeInTheDocument();
  });

  it('estimates how strongly each side played, only when the game was long enough', async () => {
    const long = playMoves(...'e4 e5 Nf3 Nc6 Bb5 a6 Ba4 Nf6 O-O Be7 Re1 b5 Bb3 d6 c3 O-O h3 Nb8 d4 Nbd7 c4 c6 cxb5 axb5 Nc3 Bb7'.split(' '));
    const analysis = makeAnalysis({ whiteAccuracy: 90, blackAccuracy: 60,
      moves: long.map((m) => ({ ply: m.ply, cp: 20, mate: null, best: null, classification: 'EXCELLENT' })) });
    await open(finished({ moves: long, plyCount: long.length, currentFen: long.at(-1)!.fen, whiteRatingBefore: 1300, blackRatingBefore: 1250 }),
      { get: [['/api/games/17/analysis', analysis]] });
    const estimate = async (name: string) => Number(/ca\. (\d+)/.exec((await screen.findByRole('group', { name })).textContent!)![1]);
    expect(await estimate('Kari, hvit')).toBeGreaterThan(1300);
    expect(await estimate('Ola, svart')).toBeLessThan(1250);
  });

  it('withholds the estimate for a short game', async () => {
    await open(finished(), { get: [['/api/games/17/analysis', makeAnalysis()]] });
    expect(await screen.findAllByText('for kort')).toHaveLength(2);
  });

  it('lets you play your own moves from any position and see what Stockfish says, then go back', async () => {
    const { user } = await open(finished());
    await user.click(screen.getByRole('button', { name: 'Til start' }));
    // The game's own move just follows the game.
    act(() => { expect(drop('recap-17', 'e2', 'e4')).toBe(true); });
    expect(screen.getByText('Trekk 1 av 4')).toBeInTheDocument();
    // Another move starts a variation; the game itself is untouched.
    act(() => { expect(drop('recap-17', 'c7', 'c5', 'bP')).toBe(true); });
    const box = screen.getByLabelText('Egen variant');
    expect(within(box).getByRole('button', { name: /c5/ })).toBeInTheDocument();
    expect(await screen.findByRole('meter', { name: 'Stilling' })).toBeInTheDocument();
    expect(analyse).toHaveBeenLastCalledWith(playMoves('e4', 'c5')[1].fen, expect.anything(), expect.any(Function));
    // Illegal moves are refused.
    act(() => { expect(drop('recap-17', 'e4', 'e6')).toBe(false); });
    // Stockfish's lines can be played straight from the engine tab.
    const lines = await screen.findAllByRole('button', { name: /^Spill \S+: / });
    await user.click(lines[0]);
    expect(within(screen.getByLabelText('Egen variant')).getAllByRole('button')).toHaveLength(3);
    // Stepping back inside the variation, then leaving it.
    await user.click(screen.getByRole('button', { name: 'Forrige trekk' }));
    expect(board('recap-17')).toHaveAttribute('data-fen', playMoves('e4', 'c5')[1].fen);
    await user.click(screen.getByRole('button', { name: 'Tilbake til partiet' }));
    expect(screen.queryByLabelText('Egen variant')).toBeNull();
    expect(board('recap-17')).toHaveAttribute('data-fen', SCHOLARS_MATE[0].fen);
  });

  it('leaves a variation with Escape or by picking a move of the game', async () => {
    const { user } = await open(finished());
    act(() => { drop('recap-17', 'a7', 'a6', 'bP'); });
    expect(screen.queryByLabelText('Egen variant')).toBeNull(); // the game is over: no Black move here
    await user.click(screen.getByRole('button', { name: 'Forrige trekk' }));
    act(() => { expect(drop('recap-17', 'g2', 'g3')).toBe(true); });
    expect(screen.getByLabelText('Egen variant')).toBeInTheDocument();
    fireEvent.keyDown(window, { key: 'Escape' });
    expect(screen.queryByLabelText('Egen variant')).toBeNull();
    act(() => { drop('recap-17', 'g2', 'g3'); });
    await user.click(screen.getByRole('button', { name: 'e5' }));
    expect(screen.queryByLabelText('Egen variant')).toBeNull();
    expect(board('recap-17')).toHaveAttribute('data-fen', SCHOLARS_MATE[1].fen);
  });

  it('runs Stockfish on request and saves the analysis for everyone', async () => {
    const { user, api } = await open(finished(), { put: [['/api/games/17/analysis', {}]] });
    await user.click(await screen.findByRole('button', { name: 'Analyser partiet' }));
    expect(evaluate).toHaveBeenCalledTimes(8);
    expect(api.put).toHaveBeenCalledWith('/api/games/17/analysis', expect.objectContaining({ engine: 'Stockfish 19 (lite)', depth: 14 }));
    expect(await screen.findByRole('table', { name: 'Trekkene etter kvalitet' })).toBeInTheDocument();
  });

  it('reports an analysis that could not be saved', async () => {
    const { user } = await open(finished(), { put: [['/api/games/17/analysis', new ApiError(422, 'CHESS-ANALYSIS-001', 'Analysen passet ikke.', null)]] });
    await user.click(await screen.findByRole('button', { name: 'Analyser partiet' }));
    expect(await screen.findByText(/Analysen passet ikke/)).toBeInTheDocument();
  });

  it('shows an admin the correction tools, and everyone the correction note', async () => {
    await open(finished({ correction: { reason: 'Feil vinner', by: adminRef, at: '2026-11-15T10:00:00Z' } }), { user: adminUser });
    expect(screen.getByRole('heading', { name: 'Rett resultat' })).toBeInTheDocument();
    expect(screen.getByText(/Resultatet ble rettet av Admin/)).toBeInTheDocument();
  });

  it('refreshes the matchup card after a correction, so it shows the recomputed ratings', async () => {
    const corrected = finished({ result: 'BLACK_WIN', correction: { reason: 'Feil vinner', by: adminRef, at: '2026-11-15T10:00:00Z' } });
    const { user, api } = await open(finished(), { user: adminUser, post: [['/api/admin/games/17/correct', corrected]] });
    await screen.findByText('4–1–1');
    const previews = () => api.get.mock.calls.filter(([p]) => p === '/api/games/17/preview').length;
    expect(previews()).toBe(1);
    await user.click(screen.getByLabelText('Svart vant'));
    await user.type(screen.getByLabelText('Begrunnelse'), 'Feil vinner');
    await user.click(screen.getByRole('button', { name: 'Lagre rettelse' }));
    await screen.findByText(/Resultatet ble rettet av Admin/);
    expect(previews()).toBe(2);
  });

  it('names the opening and links to it', async () => {
    await open(finished({ opening: { eco: 'C50', name: 'Italian Game: Giuoco Piano', family: 'Italian Game' } }));
    expect(screen.getByRole('link', { name: 'Italiensk parti: Giuoco Piano' })).toHaveAttribute('href', '/apninger/Italian%20Game');
    expect(screen.getByText('(C50)')).toBeInTheDocument();
  });

  it('keeps the correction tools from players', async () => {
    await open(finished());
    expect(screen.queryByRole('heading', { name: 'Rett resultat' })).toBeNull();
  });

  it('shows an annulled game as annulled', async () => {
    await open(finished({ status: 'ANNULLED', whiteRatingDelta: undefined, blackRatingDelta: undefined,
      correction: { reason: 'Dobbeltregistrert', by: adminRef, at: '2026-11-15T10:00:00Z' } }));
    expect(screen.getByText('Annullert')).toBeInTheDocument();
    expect(screen.getByText(/teller ikke/)).toBeInTheDocument();
  });
});

describe('a result waiting for confirmation', () => {
  const pending = () => makeGame({ status: 'PENDING', registeredBy: kari, confirmedBy: undefined, whiteRatingDelta: undefined,
    blackRatingDelta: undefined, rejectionReason: undefined });

  it('lets the opponent confirm it', async () => {
    const { user, api } = await open(pending(), { user: olaUser, post: [['/api/games/17/confirm', makeGame()]] });
    expect(screen.getByText(/Kari registrerte resultatet/)).toBeInTheDocument();
    await user.click(screen.getByRole('button', { name: 'Bekreft resultatet' }));
    expect(api.post).toHaveBeenCalledWith('/api/games/17/confirm', {});
    expect(await screen.findByText('Ferdig')).toBeInTheDocument();
  });

  it('lets the reporter withdraw it but not confirm it', async () => {
    const { user, api } = await open(pending(), { post: [['/api/games/17/reject', makeGame({ status: 'REJECTED', rejectionReason: 'Feil resultat' })]] });
    expect(screen.queryByRole('button', { name: 'Bekreft resultatet' })).toBeNull();
    await user.click(screen.getByRole('button', { name: 'Trekk tilbake' }));
    await answerDialog(user, 'Trekk tilbake', 'Feil resultat');
    expect(api.post).toHaveBeenCalledWith('/api/games/17/reject', { reason: 'Feil resultat' });
    expect(await screen.findByText('Avvist: Feil resultat')).toBeInTheDocument();
  });

  it('shows outsiders the state without buttons', async () => {
    await open(pending(), { user: makeUser(per) });
    expect(screen.queryByRole('button', { name: 'Avvis' })).toBeNull();
  });

  it('shows a refusal', async () => {
    const { user } = await open(pending(), { user: olaUser, post: [['/api/games/17/confirm', new ApiError(409, 'CHESS-GAME-003', 'Allerede bekreftet.', null)]] });
    await user.click(screen.getByRole('button', { name: 'Bekreft resultatet' }));
    expect(await screen.findByText(/Allerede bekreftet/)).toBeInTheDocument();
  });
});

describe('a live game', () => {
  const live = (extra: Partial<Game> = {}) => makeGame({ status: 'LIVE', result: undefined, termination: undefined, timeControl: '15+10',
    whiteRatingDelta: undefined, blackRatingDelta: undefined, moves: [], plyCount: 0, currentFen: START_FEN, ...extra });

  it('takes moves on the board and sends them with the expected ply', async () => {
    const after = live({ moves: playMoves('e4'), plyCount: 1, currentFen: playMoves('e4')[0].fen });
    const { api } = await open(live(), { post: [['/api/games/17/moves', {}]], get: [] });
    api.get.mockImplementation(async (path: string) => (path === '/api/games/17' ? after : makeMatchup()) as never);
    let accepted = false;
    act(() => { accepted = drop('live-17', 'e2', 'e4'); });
    expect(accepted).toBe(true);
    // On the board and in the list before the server has said anything.
    expect(screen.getByRole('button', { name: 'e4' })).toBeInTheDocument();
    await act(async () => {});
    expect(api.post).toHaveBeenCalledWith('/api/games/17/moves', { move: 'e2e4', expectedPly: 0 });
    expect(await screen.findByRole('button', { name: 'e4' })).toBeInTheDocument();
  });

  it('refuses illegal moves and moves of the wrong colour on the board itself', async () => {
    const { api } = await open(live(), { post: [['/api/games/17/moves', {}]] });
    await screen.findByTestId('chessboard-live-17');
    act(() => { expect(drop('live-17', 'e2', 'e5')).toBe(false); });
    act(() => { expect(drop('live-17', 'e7', 'e5')).toBe(false); });
    act(() => { expect(drop('live-17', 'e3', 'e4')).toBe(false); });
    expect(api.post).not.toHaveBeenCalled();
  });

  it('asks which piece a pawn becomes', async () => {
    const fen = '8/4P3/8/8/8/8/k7/4K3 w - - 0 1';
    const { user, api } = await open(live({ currentFen: fen }), { post: [['/api/games/17/moves', {}]] });
    act(() => { drop('live-17', 'e7', 'e8'); });
    const dialog = screen.getByRole('dialog', { name: 'Velg brikke' });
    await user.click(within(dialog).getByRole('button', { name: /Springer/ }));
    expect(api.post).toHaveBeenCalledWith('/api/games/17/moves', { move: 'e7e8n', expectedPly: 0 });
  });

  it('reloads after someone else moved first', async () => {
    const { api } = await open(live(), { post: [['/api/games/17/moves', new ApiError(409, 'CHESS-GAME-005', 'Noen andre var først.', null)]] });
    const before = api.get.mock.calls.filter(([p]) => p === '/api/games/17').length;
    act(() => { drop('live-17', 'e2', 'e4'); });
    expect(await screen.findByText(/Noen andre var først/)).toBeInTheDocument();
    expect(api.get.mock.calls.filter(([p]) => p === '/api/games/17').length).toBeGreaterThan(before);
  });

  it('fetches the game again after missing updates (socket reconnected, phone unlocked)', async () => {
    const { api } = await open(live());
    const after = live({ moves: playMoves('d4'), plyCount: 1, currentFen: playMoves('d4')[0].fen });
    api.get.mockImplementation(async (path: string) => (path === '/api/games/17' ? after : makeMatchup()) as never);
    await act(async () => { resync(); });
    expect(await screen.findByRole('button', { name: 'd4' })).toBeInTheDocument();
  });

  it('follows moves made on another phone', async () => {
    await open(live());
    act(() => emit('/topic/games/17', { type: 'game', game: live({ moves: playMoves('d4'), plyCount: 1, currentFen: playMoves('d4')[0].fen }) }));
    expect(screen.getByRole('button', { name: 'd4' })).toBeInTheDocument();
  });

  it('finishes and aborts', async () => {
    const { user, api } = await open(live(), { post: [
      ['/api/games/17/finish', makeGame({ status: 'PENDING', result: 'DRAW', termination: 'AGREEMENT' })],
      ['/api/games/17/abort', live({ status: 'ABORTED' })],
    ] });
    await user.click(screen.getByRole('button', { name: 'Ferdig: registrer resultatet' }));
    await user.click(screen.getByLabelText('Remis'));
    await user.click(screen.getByLabelText('Enighet'));
    await user.click(screen.getByRole('button', { name: 'Registrer resultatet' }));
    expect(api.post).toHaveBeenCalledWith('/api/games/17/finish', { result: 'DRAW', termination: 'AGREEMENT' });
    expect(await screen.findByText('Venter på bekreftelse')).toBeInTheDocument();
  });

  it('aborts after asking', async () => {
    const { user, api } = await open(live(), { post: [['/api/games/17/abort', live({ status: 'ABORTED' })]] });
    await user.click(screen.getByRole('button', { name: 'Avbryt partiet' }));
    await answerDialog(user, 'Spill videre');
    expect(api.post).not.toHaveBeenCalled();
    await user.click(screen.getByRole('button', { name: 'Avbryt partiet' }));
    await answerDialog(user, 'Avbryt partiet');
    expect(api.post).toHaveBeenCalledWith('/api/games/17/abort', {});
  });

  it('shows the clocks and a way to open the chess clock', async () => {
    await open(live({ clock: { initialMs: 900_000, incrementMs: 10_000, whiteMs: 600_000, blackMs: 700_000, running: null, sequence: 3,
      updatedAt: '2026-12-24T18:00:00Z', serverNow: '2026-12-24T18:00:00Z' } }));
    expect(screen.getByRole('timer', { name: 'Hvits klokke' })).toHaveTextContent('10:00');
    expect(screen.getByRole('link', { name: 'Åpne sjakkur' })).toHaveAttribute('href', '/matches/17/klokke');
  });

  it('turns the board, shows Stockfish, and lets an admin put the game on TV', async () => {
    const { user, api } = await open(live(), { user: adminUser, post: [['/api/admin/games/17/feature', live({ featured: true })]] });
    await user.click(screen.getByRole('button', { name: 'Snu brettet' }));
    expect(board('live-17')).toHaveAttribute('data-orientation', 'black');
    await user.click(screen.getByRole('switch', { name: /Stockfish/ }));
    expect(await screen.findByRole('meter', { name: 'Stilling' })).toBeInTheDocument();
    // The top three lines, in notation, with an arrow for each first move.
    await waitFor(() => expect(screen.getByRole('list', { name: 'Beste fortsettelser' })).toHaveTextContent('1. a3'));
    expect(JSON.parse(board('live-17').getAttribute('data-arrows')!)).toHaveLength(3);
    // During a live game the lines are for watching: they cannot be played on the real board.
    expect(screen.queryByRole('button', { name: /^Spill \S+: / })).toBeNull();
    await user.click(screen.getByRole('switch', { name: /Stockfish/ }));
    expect(screen.queryByRole('meter')).toBeNull();
    await user.click(screen.getByRole('button', { name: 'Vis på TV' }));
    expect(api.post).toHaveBeenCalledWith('/api/admin/games/17/feature', { featured: true });
    expect(await screen.findByRole('button', { name: 'Fjern fra TV' })).toBeInTheDocument();
  });

  it('hides Stockfish from both players while they play, so nobody gets help mid-game', async () => {
    const started = live({ moves: playMoves('e4'), plyCount: 1, currentFen: playMoves('e4')[0].fen });
    for (const player of [kariUser, olaUser]) {
      const { unmount } = await open(started, { user: player });
      await screen.findByTestId('chessboard-live-17');
      expect(screen.queryByRole('switch', { name: /Stockfish/ })).toBeNull();
      expect(screen.queryByRole('meter', { name: 'Stilling' })).toBeNull();
      expect(screen.getByText(/Motoren er skjult for spillerne/)).toBeInTheDocument();
      // They still see the moves.
      expect(screen.getByRole('list', { name: 'Trekk' })).toBeInTheDocument();
      unmount();
    }
  });

  it('hides Stockfish from an admin who is one of the players', async () => {
    await open(live(), { user: makeUser(kari, { role: 'ADMIN' }) });
    await screen.findByTestId('chessboard-live-17');
    expect(screen.queryByRole('switch', { name: /Stockfish/ })).toBeNull();
  });

  it('shows Stockfish to family members who are watching', async () => {
    const { user } = await open(live(), { user: makeUser(per) });
    await user.click(screen.getByRole('switch', { name: /Stockfish/ }));
    expect(await screen.findByRole('list', { name: 'Beste fortsettelser' })).toBeInTheDocument();
  });

  it('gives the players Stockfish back once the game is over', async () => {
    await open(finished());
    expect(screen.getByRole('switch', { name: /Stockfish/ })).toBeInTheDocument();
  });

  it('is read-only for outsiders', async () => {
    await open(live(), { user: makeUser(per) });
    expect(board('live-17')).toHaveAttribute('data-draggable', 'no');
    expect(screen.queryByRole('button', { name: /^Ferdig/ })).toBeNull();
    expect(screen.queryByRole('link', { name: 'Åpne sjakkur' })).toBeNull();
  });
});

describe('a tournament game not yet played', () => {
  const scheduled = () => makeGame({ status: 'SCHEDULED', result: undefined, termination: undefined, whiteRatingDelta: undefined,
    blackRatingDelta: undefined, tournamentPairingId: 11, stage: 'PLAYOFF' });

  it('can be started or have its result reported by the players', async () => {
    const { user, api } = await open({ ...scheduled(), timeControl: undefined }, { post: [['/api/games/17/report', makeGame({ status: 'PENDING' })]] });
    expect(screen.getByText('Omspill (lyn)')).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Start partiet' })).toBeInTheDocument();
    await user.click(screen.getByRole('button', { name: 'Ferdig spilt' }));
    await user.click(screen.getByLabelText('Remis'));
    await user.click(screen.getByRole('button', { name: 'Registrer resultatet' }));
    expect(api.post).toHaveBeenCalledWith('/api/games/17/report', { result: 'DRAW' });
    expect(await screen.findByText('Venter på bekreftelse')).toBeInTheDocument();
  });

  it('goes straight to the clock when it has a time, also when the opponent pressed start first', async () => {
    const timed = { ...scheduled(), timeControl: '15+10' };
    const { user, api, unmount } = await open(timed, { post: [['/api/games/17/start', { ...timed, status: 'LIVE' }]] });
    await user.click(screen.getByRole('button', { name: 'Start med sjakkur' }));
    expect(api.post).toHaveBeenCalledWith('/api/games/17/start', {});
    expect(await screen.findByText('Side: /matches/17/klokke')).toBeInTheDocument();
    unmount();
    forgetAnswers();

    let started = false;
    mockApi({ get: [['/api/games/17', () => (started ? { ...timed, status: 'LIVE' } : timed)], ['/api/games/17/preview', makeMatchup()]],
      post: [['/api/games/17/start', () => { started = true; return new ApiError(409, 'CHESS-GAME-003', 'Partiet er i gang.', null); }]] });
    const again = renderPage(<MatchPage />, { url: '/matches/17', route: '/matches/:id' });
    await again.user.click(await screen.findByRole('button', { name: 'Start med sjakkur' }));
    expect(await screen.findByText('Side: /matches/17/klokke')).toBeInTheDocument();
  });

  it('says why it could not start, and keeps Tab inside the result sheet', async () => {
    const { user } = await open(scheduled(), { post: [['/api/games/17/start', new ApiError(403, 'CHESS-GAME-002', 'Bare spillerne kan starte.', null)]] });
    await user.click(screen.getByRole('button', { name: 'Til brettet' }));
    expect(await screen.findByText('Bare spillerne kan starte.')).toBeInTheDocument();
    await user.click(screen.getByRole('button', { name: 'Ferdig spilt' }));
    const sheet = screen.getByRole('dialog', { name: 'Hvem vant?' });
    expect(sheet).toHaveFocus();
    await user.tab({ shift: true });
    expect(screen.getByRole('button', { name: 'Avbryt' })).toHaveFocus();
    await user.tab();
    expect(sheet).toContainElement(document.activeElement as HTMLElement);
    await user.click(screen.getByRole('button', { name: 'Avbryt' }));
    expect(screen.queryByRole('dialog')).toBeNull();
  });

  it('leads back to the tournament, before and after', async () => {
    const tournament = { id: 5, name: 'Julecupen' };
    const { unmount } = await open({ ...scheduled(), tournament });
    expect(screen.getByRole('link', { name: 'Julecupen' })).toHaveAttribute('href', '/tournaments/5');
    unmount();
    forgetAnswers();
    await open(finished({ tournamentPairingId: 11, tournament }));
    expect(screen.getByRole('link', { name: 'Tilbake til Julecupen' })).toHaveAttribute('href', '/tournaments/5');
  });

  it('is only shown to others', async () => {
    await open(scheduled(), { user: makeUser(per) });
    expect(screen.getByText('Partiet er ikke spilt ennå.')).toBeInTheDocument();
  });
});

it('shows a problem screen for a game that does not exist', async () => {
  mockApi({ get: [['/api/games/17', new ApiError(404, 'CHESS-GAME-001', 'Fant ikke partiet.', 'web-x')]] });
  renderPage(<MatchPage />, { url: '/matches/17', route: '/matches/:id', user: kariUser });
  expect(await screen.findByText('Finner det ikke')).toBeInTheDocument();
  expect(ola.id).toBe(3);
});

describe('live entry at the board', () => {
  const live = (extra: Partial<Game> = {}) => makeGame({ status: 'LIVE', result: undefined, termination: undefined, timeControl: '15+10',
    whiteRatingDelta: undefined, blackRatingDelta: undefined, moves: [], plyCount: 0, currentFen: START_FEN, ...extra });
  const afterE4 = (extra: Partial<Game> = {}) => live({ moves: playMoves('e4'), plyCount: 1, currentFen: playMoves('e4')[0].fen, ...extra });

  it('takes back the last move after a mis-drag', async () => {
    const { user, api } = await open(afterE4(), { post: [['/api/games/17/moves/undo', live()]] });
    expect(screen.getByRole('button', { name: 'e4' })).toBeInTheDocument();
    await user.click(screen.getByRole('button', { name: 'Angre siste trekk' }));
    expect(api.post).toHaveBeenCalledWith('/api/games/17/moves/undo', { expectedPly: 1 });
    expect(await screen.findByTestId('chessboard-live-17')).toHaveAttribute('data-fen', START_FEN);
    expect(screen.queryByRole('button', { name: 'e4' })).toBeNull();
  });

  it('offers no take-back before the first move, nor to outsiders', async () => {
    await open(live());
    expect(screen.getByRole('button', { name: 'Angre siste trekk' })).toBeDisabled();
    cleanup();
    vi.restoreAllMocks();
    forgetAnswers();
    await open(afterE4(), { user: makeUser(per) });
    expect(screen.queryAllByRole('button', { name: 'Angre siste trekk' })).toHaveLength(0);
  });

  it('reloads when the take-back raced another phone', async () => {
    const { user, api } = await open(afterE4(), { post: [['/api/games/17/moves/undo', new ApiError(409, 'CHESS-GAME-005', 'Partiet ble endret.', null)]] });
    const before = api.get.mock.calls.filter(([p]) => p === '/api/games/17').length;
    await user.click(screen.getByRole('button', { name: 'Angre siste trekk' }));
    expect(await screen.findByText(/Partiet ble endret/)).toBeInTheDocument();
    expect(api.get.mock.calls.filter(([p]) => p === '/api/games/17').length).toBeGreaterThan(before);
  });

  it('takes the next move while the first is still on its way', async () => {
    let release: (value: unknown) => void = () => {};
    const { api } = await open(live());
    api.post.mockImplementation(() => new Promise<unknown>((resolve) => { release = resolve; }) as Promise<never>);
    act(() => { expect(drop('live-17', 'e2', 'e4')).toBe(true); });
    act(() => { expect(drop('live-17', 'e2', 'e4')).toBe(false); }); // already played
    act(() => { expect(drop('live-17', 'e7', 'e5', 'bP')).toBe(true); });
    expect(board('live-17')).toHaveAttribute('data-fen', playMoves('e4', 'e5')[1].fen);
    await act(async () => {});
    expect(api.post).toHaveBeenCalledTimes(1);
    await act(async () => { release({}); });
    expect(api.post).toHaveBeenLastCalledWith('/api/games/17/moves', { move: 'e7e5', expectedPly: 1 });
    // No fetching of the whole game for every move.
    expect(api.get.mock.calls.filter(([path]) => path === '/api/games/17')).toHaveLength(1);
  });

  it('shows the board from Black\'s side to the Black player', async () => {
    await open(live(), { user: olaUser });
    expect(board('live-17')).toHaveAttribute('data-orientation', 'black');
    vi.restoreAllMocks();
  });

  it('shows the board from White\'s side to White and to onlookers', async () => {
    await open(live());
    expect(board('live-17')).toHaveAttribute('data-orientation', 'white');
  });

  it('only offers endings that fit the result, and leaves checkmate to the board when there are moves', async () => {
    const { user } = await open(afterE4());
    await user.click(screen.getByRole('button', { name: /^Ferdig/ }));
    const offered = () => within(screen.getByRole('group', { name: /Hvordan/ })).getAllByRole('checkbox').map((o) => o.parentElement!.textContent);
    await user.click(screen.getByLabelText('Remis'));
    expect(offered()).toEqual(['Enighet', 'Trekkgjentakelse', '50 trekk', 'Tid']);
    await user.click(screen.getByLabelText('Hvit vant'));
    expect(offered()).toEqual(['Ga opp', 'På tid']);
  });

  it('can be backed out of with Escape or the button, and says why a result was refused', async () => {
    const { user, api } = await open(live(), { post: [['/api/games/17/finish', new ApiError(409, 'CHESS-GAME-003', 'Partiet er allerede ferdig.', null)]] });
    const ferdig = () => screen.getByRole('button', { name: /^Ferdig/ });
    await user.click(ferdig());
    expect(screen.getByRole('button', { name: 'Registrer resultatet' })).toBeDisabled();
    await user.keyboard('{Escape}');
    expect(screen.queryByRole('dialog')).toBeNull();
    expect(ferdig()).toHaveFocus();
    await user.click(ferdig());
    await user.click(screen.getByLabelText('Svart vant'));
    await user.click(screen.getByLabelText('Ga opp'));
    await user.click(screen.getByLabelText('Ga opp'));   // tapped again: not said how
    await user.click(screen.getByRole('button', { name: 'Registrer resultatet' }));
    expect(api.post).toHaveBeenCalledWith('/api/games/17/finish', { result: 'BLACK_WIN' });
    expect(await screen.findByText('Partiet er allerede ferdig.')).toBeInTheDocument();
    await user.click(screen.getByRole('button', { name: 'Spill videre' }));
    expect(screen.queryByRole('dialog')).toBeNull();
  });

  it('starts a tournament game over instead of aborting it', async () => {
    const { user, api } = await open(afterE4({ tournamentPairingId: 5 }),
      { post: [['/api/games/17/abort', live({ status: 'SCHEDULED', tournamentPairingId: 5 })]] });
    expect(screen.queryByRole('button', { name: 'Avbryt partiet' })).toBeNull();
    await user.click(screen.getByRole('button', { name: 'Start på nytt' }));
    expect(screen.getByRole('alertdialog')).toHaveTextContent('Starte partiet på nytt?');
    await answerDialog(user, 'Start på nytt');
    expect(api.post).toHaveBeenCalledWith('/api/games/17/abort', {});
  });
});

describe('cancelling a rejection', () => {
  it('rejects nothing when the reason prompt is cancelled', async () => {
    const { user, api } = await open(makeGame({ status: 'PENDING', registeredBy: kari, whiteRatingDelta: undefined, blackRatingDelta: undefined }),
      { user: olaUser, post: [['/api/games/17/reject', makeGame({ status: 'REJECTED' })]] });
    await user.click(screen.getByRole('button', { name: 'Avvis' }));
    await answerDialog(user, 'Avbryt');
    expect(api.post).not.toHaveBeenCalled();
  });
});

describe('when something goes wrong around a game', () => {
  it('keeps the board when a reload in the background fails', async () => {
    let answer: unknown = makeGame({ status: 'LIVE', result: undefined, termination: undefined, plyCount: 0, currentFen: START_FEN });
    mockApi({ get: [['/api/games/17', () => answer], ['/api/games/17/preview', makeMatchup()]] });
    renderPage(<MatchPage />, { url: '/matches/17', route: '/matches/:id' });
    await screen.findByRole('heading', { level: 1 });
    answer = new ApiError(0, 'CHESS-CLIENT-001', 'Ingen kontakt.', null);
    await act(async () => resync());
    expect(board('live-17')).toBeInTheDocument();
  });

  it('says why a game could not be put on TV', async () => {
    const { user } = await open(makeGame({ status: 'LIVE', result: undefined, plyCount: 0 }), { user: adminUser,
      post: [['/api/admin/games/17/feature', new ApiError(409, 'CHESS-GAME-003', 'Partiet er avsluttet.', null)]] });
    await user.click(screen.getByRole('button', { name: 'Vis på TV' }));
    expect(await screen.findByText(/Partiet er avsluttet/)).toBeInTheDocument();
  });

  it('starts the review of a set-up position from that position', async () => {
    const initialFen = '4k3/8/8/8/8/8/4P3/4K3 w - - 0 1';
    const { user } = await open(makeGame({ initialFen, plyCount: 1,
      moves: [{ ply: 1, san: 'e4', uci: 'e2e4', fen: '4k3/8/8/8/4P3/8/8/4K3 b - - 0 1' }] }));
    await user.click(screen.getByRole('button', { name: 'Til start' }));
    expect(board('recap-17')).toHaveAttribute('data-fen', initialFen);
    evaluate.mockClear();
    await user.click(screen.getByRole('button', { name: /analys/i }));
    expect(evaluate).toHaveBeenNthCalledWith(1, initialFen, expect.anything(), 2);
  });
});

describe('Omkamp', () => {
  const next = makeGame({ id: 18, status: 'LIVE', result: undefined, white: ola, black: kari });
  afterEach(() => localStorage.clear());

  it('starts the same game again with the colours swapped', async () => {
    const { user, api } = await open(finished(), { post: [['/api/games/17/rematch', next]] });
    expect(screen.getByText(/Ola får hvit/)).toBeInTheDocument();
    await user.click(screen.getByRole('button', { name: 'Omkamp' }));
    expect(api.post).toHaveBeenCalledWith('/api/games/17/rematch', {});
    await waitFor(() => expect(api.get).toHaveBeenCalledWith('/api/games/18'));
  });

  it('takes the phone that was the chess clock straight to the new clock', async () => {
    localStorage.setItem('sjakkportal.clock.phone', '17');
    const { user } = await open(finished(), { post: [['/api/games/17/rematch', next]] });
    await user.click(screen.getByRole('button', { name: 'Omkamp' }));
    expect(await screen.findByText('Side: /matches/18/klokke')).toBeInTheDocument();
  });

  it('can be used while the result waits for confirmation', async () => {
    await open(finished({ status: 'PENDING', confirmedBy: undefined }));
    expect(screen.getByRole('button', { name: 'Omkamp' })).toBeInTheDocument();
  });

  it('is only for the players and admins, and not for tournament, imported or unfinished games', async () => {
    for (const [game, user] of [[finished(), makeUser(per)], [finished({ tournamentPairingId: 4 }), kariUser], [finished({ source: 'LICHESS' }), kariUser],
      [finished({ status: 'ANNULLED' }), kariUser], [makeGame({ status: 'LIVE', result: undefined }), kariUser]] as const) {
      const { unmount } = await open(game, { user });
      expect(screen.queryByRole('button', { name: 'Omkamp' })).toBeNull();
      unmount();
      forgetAnswers();
    }
  });

  it('says why it did not work', async () => {
    const { user } = await open(finished(), { post: [['/api/games/17/rematch', new ApiError(404, 'CHESS-USER-001', 'Brukeren finnes ikke.', null)]] });
    await user.click(screen.getByRole('button', { name: 'Omkamp' }));
    expect(await screen.findByText('Brukeren finnes ikke.')).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Omkamp' })).toBeEnabled();
  });
});

describe('when the game on the page ends', () => {
  it('goes to the top, where the result and what to do next are', async () => {
    const scroll = vi.spyOn(window, 'scrollTo').mockImplementation(() => {});
    await open(makeGame({ status: 'LIVE', result: undefined, plyCount: 0 }));
    act(() => emit('/topic/games/17', { type: 'game', game: makeGame({ status: 'LIVE', result: undefined, plyCount: 0, featured: true }) }));
    expect(scroll).not.toHaveBeenCalled();
    act(() => emit('/topic/games/17', { type: 'game', game: finished({ status: 'PENDING' }) }));
    expect(scroll).toHaveBeenCalledWith(0, 0);
    expect(screen.getAllByRole('button', { name: 'Omkamp' })).toHaveLength(1);
    expect(screen.queryByTestId('chessboard-live-17')).toBeNull();
    scroll.mockClear();
    act(() => emit('/topic/games/17', { type: 'game', game: finished() }));
    expect(scroll).not.toHaveBeenCalled();
  });
});

describe('the review keeps still', () => {
  it('has the evaluation bar beside the board whether or not there is anything to show', async () => {
    const { user } = await open(finished());
    const bar = screen.getByRole('meter', { name: 'Stilling' });
    await user.click(screen.getByRole('switch', { name: /Stockfish/ }));
    expect(screen.getByRole('meter', { name: 'Stilling' })).toBe(bar); // the same bar, not a new one pushing the board aside
    await user.click(screen.getByRole('button', { name: 'Forrige trekk' }));
    expect(screen.getByRole('meter', { name: 'Stilling' })).toBe(bar);
  });

  it('plays the game through by itself, and stops at the end', async () => {
    await open(finished());
    vi.useFakeTimers();
    try {
      fireEvent.click(screen.getByRole('button', { name: 'Spill av' })); // at the end: starts from the beginning
      expect(board('recap-17')).toHaveAttribute('data-fen', START_FEN);
      act(() => { vi.advanceTimersByTime(1200); });
      expect(board('recap-17')).toHaveAttribute('data-fen', SCHOLARS_MATE[0].fen);
      expect(screen.getByRole('button', { name: 'Stopp' })).toBeInTheDocument();
      for (let i = 0; i < 8; i++) act(() => { vi.advanceTimersByTime(1200); });
      expect(board('recap-17')).toHaveAttribute('data-fen', SCHOLARS_MATE[6].fen);
      expect(screen.getByRole('button', { name: 'Spill av' })).toBeInTheDocument();
    } finally {
      vi.useRealTimers();
    }
  });

  it('counts every kind of move, and each number leads to the moves', async () => {
    const { user } = await open(finished(), { get: [['/api/games/17/analysis', makeAnalysis()]] });
    await user.click(await screen.findByRole('button', { name: 'Kari, Beste trekk: 2. Vis på brettet' }));
    expect(board('recap-17')).toHaveAttribute('data-fen', SCHOLARS_MATE[0].fen);
    await user.click(screen.getByRole('button', { name: 'Kari, Beste trekk: 2. Vis på brettet' }));
    expect(board('recap-17')).toHaveAttribute('data-fen', SCHOLARS_MATE[6].fen);
    expect(screen.getByText('Qxf7# er sjakkmatt.')).toBeInTheDocument();
  });

  it('can be analysed again by the players, not by others', async () => {
    const get = [['/api/games/17/analysis', makeAnalysis()]] as Routes;
    const { user, api, unmount } = await open(finished(), { get, put: [['/api/games/17/analysis', {}]] });
    await user.click(await screen.findByRole('button', { name: 'Analyser på nytt' }));
    await waitFor(() => expect(api.put).toHaveBeenCalled());
    unmount();
    vi.restoreAllMocks();
    await open(finished(), { user: makeUser(per), get });
    await screen.findByRole('table', { name: 'Trekkene etter kvalitet' });
    expect(screen.queryByRole('button', { name: 'Analyser på nytt' })).toBeNull();
  });
});
