import { act, render, screen, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { MemoryRouter, Route, Routes } from 'react-router';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { AuthContext } from '../lib/auth';
import { adminUser, kariUser, makeGame } from '../test/fixtures';
import { authAs, mockApi } from '../test/harness';
import { pendingGamesChanged } from '../lib/pending';
import { Layout } from './Layout';

afterEach(() => vi.restoreAllMocks());

function renderLayout(auth = authAs(kariUser)) {
  render(
    <AuthContext.Provider value={auth}>
      <MemoryRouter initialEntries={['/']}>
        <Routes>
          <Route element={<Layout />}><Route path="/" element={<p>Forsiden</p>} /></Route>
          <Route path="/login" element={<p>Innlogging</p>} />
        </Routes>
      </MemoryRouter>
    </AuthContext.Provider>,
  );
}

describe('Layout', () => {
  it('counts again when a result is confirmed or rejected somewhere on the page, and when the page comes back into view', async () => {
    let waiting = [makeGame({ status: 'PENDING' }), makeGame({ id: 18, status: 'PENDING' })];
    mockApi({ get: [['/api/games/pending', () => waiting]] });
    renderLayout();
    expect((await screen.findAllByLabelText('2 venter')).length).toBeGreaterThan(0);
    waiting = waiting.slice(1);
    await act(async () => { pendingGamesChanged(); });
    expect((await screen.findAllByLabelText('1 venter')).length).toBeGreaterThan(0);
    waiting = [];
    Object.defineProperty(document, 'visibilityState', { value: 'visible', configurable: true });
    await act(async () => { document.dispatchEvent(new Event('visibilitychange')); });
    expect(screen.queryAllByLabelText(/venter/)).toHaveLength(0);
    Reflect.deleteProperty(document, 'visibilityState');
  });

  it('has the main menu, the page, and how many results wait for me', async () => {
    mockApi({ get: [['/api/games/pending', [makeGame({ status: 'PENDING' }), makeGame({ id: 18, status: 'PENDING' })]]] });
    renderLayout();
    const menu = screen.getByRole('navigation', { name: 'Hovedmeny' });
    for (const name of ['Toppliste', 'Åpninger', 'Turneringer', 'Spillere', 'TV']) {
      expect(within(menu).getByRole('link', { name })).toBeInTheDocument();
    }
    expect(screen.getAllByRole('link', { name: 'Nytt parti' })[0]).toHaveAttribute('href', '/games/new');
    expect(within(menu).getByRole('link', { name: 'Toppliste' })).toHaveAttribute('href', '/toppliste');
    expect(within(menu).queryByRole('link', { name: 'Admin' })).toBeNull();
    expect((await screen.findAllByLabelText('2 venter')).length).toBeGreaterThan(0);
    expect(screen.getByRole('link', { name: 'Min profil: Kari' })).toHaveAttribute('href', '/settings');
    expect(screen.getByText('Forsiden')).toBeInTheDocument();
  });

  it('gives phones a bar with the main pages and a menu for the rest', async () => {
    mockApi({ get: [['/api/games/pending', []]] });
    const auth = authAs(kariUser);
    renderLayout(auth);
    const bar = screen.getByRole('navigation', { name: 'Snarveier' });
    expect(within(bar).getByRole('link', { name: /Turneringer/ })).toHaveAttribute('href', '/tournaments');
    await userEvent.click(within(bar).getByRole('button', { name: /Meny/ }));
    const sheet = screen.getByRole('dialog', { name: 'Meny' });
    expect(within(sheet).getByRole('link', { name: 'Åpninger' })).toBeInTheDocument();
    expect(within(sheet).queryByRole('link', { name: 'Admin' })).toBeNull();
    await userEvent.click(within(sheet).getByRole('button', { name: 'Lukk' }));
    expect(screen.queryByRole('dialog')).toBeNull();
    await userEvent.click(within(bar).getByRole('button', { name: /Meny/ }));
    await userEvent.keyboard('{Escape}');
    expect(screen.queryByRole('dialog')).toBeNull();
    await userEvent.click(within(bar).getByRole('button', { name: /Meny/ }));
    await userEvent.click(within(screen.getByRole('dialog')).getByRole('button', { name: 'Logg ut' }));
    expect(auth.logout).toHaveBeenCalled();
  });

  it('shows the admin page to admins', () => {
    mockApi({ get: [['/api/games/pending', []]] });
    renderLayout(authAs(adminUser));
    expect(within(screen.getByRole('navigation', { name: 'Hovedmeny' })).getByRole('link', { name: 'Admin' })).toBeInTheDocument();
  });

  it('logs out and goes to the login page', async () => {
    mockApi({ get: [['/api/games/pending', []]] });
    const auth = authAs(kariUser);
    renderLayout(auth);
    await userEvent.click(screen.getAllByRole('button', { name: 'Logg ut' })[0]);
    expect(auth.logout).toHaveBeenCalled();
    expect(await screen.findByText('Innlogging')).toBeInTheDocument();
  });
});
