import { screen, within } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { ApiError } from '../lib/api';
import { adminUser, kariUser, olaUser } from '../test/fixtures';
import { authAs, mockApi, renderPage } from '../test/harness';
import AdminPage from './AdminPage';
import SettingsPage from './SettingsPage';

afterEach(() => vi.restoreAllMocks());

describe('changing names', () => {
  it('lets a player change the name others see, and says the username is for an admin to change', async () => {
    const api = mockApi({ put: [['/api/users/me/profile', { ...kariUser, displayName: 'Tante Kari' }]] });
    const auth = authAs(kariUser);
    const { user } = renderPage(<SettingsPage />, { url: '/settings', auth });
    expect(screen.queryByLabelText('Brukernavn')).toBeNull();
    expect(screen.getByText(/kan en administrator gjøre det/)).toBeInTheDocument();
    const name = screen.getByLabelText('Navn som vises');
    await user.clear(name);
    await user.type(name, ' Tante Kari ');
    await user.click(screen.getByRole('button', { name: 'Lagre navnet' }));
    expect(api.put).toHaveBeenCalledWith('/api/users/me/profile', { displayName: 'Tante Kari' });
    expect(auth.reload).toHaveBeenCalled();
    expect(await screen.findAllByText('Lagret.')).toHaveLength(1);
  });

  it('lets an admin change their own username too, and sends it only when it changed', async () => {
    const api = mockApi({ put: [[/\/profile$/, { ...adminUser, username: 'oleander' }]] });
    const { user } = renderPage(<SettingsPage />, { url: '/settings', auth: authAs(adminUser) });
    await user.click(screen.getByRole('button', { name: 'Lagre navnet' }));
    expect(api.put).toHaveBeenLastCalledWith('/api/admin/users/1/profile', { displayName: 'Admin' });
    const username = screen.getByLabelText('Brukernavn');
    await user.clear(username);
    await user.type(username, 'Oleander');
    await user.click(screen.getByRole('button', { name: 'Lagre navnet' }));
    expect(api.put).toHaveBeenLastCalledWith('/api/admin/users/1/profile', { displayName: 'Admin', username: 'Oleander' });
  });

  it('shows why a username was refused', async () => {
    mockApi({ put: [[/\/profile$/, new ApiError(409, 'CHESS-AUTH-009', 'Brukernavnet er tatt.', null)]] });
    const { user } = renderPage(<SettingsPage />, { url: '/settings', auth: authAs(adminUser) });
    await user.click(screen.getByRole('button', { name: 'Lagre navnet' }));
    expect(await screen.findByText('Brukernavnet er tatt.')).toBeInTheDocument();
  });

  it('lets an admin rename any player from the admin page', async () => {
    const api = mockApi({
      get: [['/api/users', [adminUser, kariUser, olaUser]], ['/api/admin/games/pending', []], ['/api/admin/invites', []]],
      put: [['/api/admin/users/3/profile', { ...olaUser, displayName: 'Onkel Ola', username: 'onkelola' }]],
    });
    const { user } = renderPage(<AdminPage />, { url: '/admin', user: adminUser });
    await user.click(screen.getByRole('tab', { name: 'Spillere og passord' }));
    const form = await screen.findByRole('form', { name: 'Endre navn' });
    await user.selectOptions(within(form).getByLabelText('Hvem'), 'Ola');
    expect(within(form).getByLabelText('Nytt brukernavn')).toHaveValue('ola');
    await user.clear(within(form).getByLabelText('Nytt navn som vises'));
    await user.type(within(form).getByLabelText('Nytt navn som vises'), 'Onkel Ola');
    await user.clear(within(form).getByLabelText('Nytt brukernavn'));
    await user.type(within(form).getByLabelText('Nytt brukernavn'), 'onkelola');
    await user.click(within(form).getByRole('button', { name: 'Lagre navn' }));
    expect(api.put).toHaveBeenCalledWith('/api/admin/users/3/profile', { displayName: 'Onkel Ola', username: 'onkelola' });
    expect(await within(form).findByText('Lagret: Onkel Ola (onkelola).')).toBeInTheDocument();
  });
});
