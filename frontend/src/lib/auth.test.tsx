import { act, render, screen, waitFor } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { api, ApiError, type SessionResponse } from './api';
import { AuthProvider, useAuth, type AuthState } from './auth';
import { kariUser } from '../test/fixtures';
import type { User } from './types';

afterEach(() => vi.restoreAllMocks());

/** Renders the real provider and hands the test its current state. */
function mount() {
  const state: { current: AuthState | null } = { current: null };
  function Probe() {
    state.current = useAuth();
    return <p>{state.current.loading ? 'laster' : state.current.user?.displayName ?? 'ute'}</p>;
  }
  render(<AuthProvider><Probe /></AuthProvider>);
  return state;
}

function session(user: User = kariUser): SessionResponse<User> {
  return { accessToken: 'token-1', expiresIn: 900, user };
}

describe('AuthProvider', () => {
  it('restores the session from the refresh cookie when the page loads', async () => {
    let listener: ((s: SessionResponse<unknown> | null) => void) | undefined;
    vi.spyOn(api, 'onSessionChange').mockImplementation((l) => { listener = l; });
    vi.spyOn(api, 'refresh').mockImplementation(async () => { listener?.(session()); return true; });
    mount();
    expect(screen.getByText('laster')).toBeInTheDocument();
    expect(await screen.findByText('Kari')).toBeInTheDocument();
  });

  it('shows the visitor as signed out when there is no session to restore', async () => {
    vi.spyOn(api, 'refresh').mockResolvedValue(false);
    mount();
    expect(await screen.findByText('ute')).toBeInTheDocument();
  });

  it('logs in, keeps the access token and shows the user', async () => {
    vi.spyOn(api, 'refresh').mockResolvedValue(false);
    const post = vi.spyOn(api, 'post').mockResolvedValue(session());
    const setToken = vi.spyOn(api, 'setAccessToken');
    const state = mount();
    await screen.findByText('ute');
    await act(async () => { await state.current!.login('kari', 'hemmelig-passord'); });
    expect(post).toHaveBeenCalledWith('/api/auth/login', { username: 'kari', password: 'hemmelig-passord' });
    expect(setToken).toHaveBeenCalledWith('token-1');
    expect(screen.getByText('Kari')).toBeInTheDocument();
  });

  it('signs out locally even when the server has already ended the session', async () => {
    // After a password change the server has revoked every session, so the logout call itself is refused.
    let listener: ((s: SessionResponse<unknown> | null) => void) | undefined;
    vi.spyOn(api, 'onSessionChange').mockImplementation((l) => { listener = l; });
    vi.spyOn(api, 'refresh').mockImplementation(async () => { listener?.(session()); return true; });
    vi.spyOn(api, 'post').mockRejectedValue(new ApiError(401, 'CHESS-AUTH-002', 'Innloggingen din er utløpt. Logg inn på nytt.', null));
    const setToken = vi.spyOn(api, 'setAccessToken');
    const state = mount();
    await screen.findByText('Kari');
    await act(async () => { await expect(state.current!.logout()).resolves.toBeUndefined(); });
    expect(setToken).toHaveBeenLastCalledWith(null);
    expect(screen.getByText('ute')).toBeInTheDocument();
  });

  it('follows the session when a background refresh fails', async () => {
    let listener: ((s: SessionResponse<unknown> | null) => void) | undefined;
    vi.spyOn(api, 'onSessionChange').mockImplementation((l) => { listener = l; });
    vi.spyOn(api, 'refresh').mockImplementation(async () => { listener?.(session()); return true; });
    mount();
    await screen.findByText('Kari');
    act(() => listener?.(null));
    expect(screen.getByText('ute')).toBeInTheDocument();
  });

  it('reloads the user after a profile change', async () => {
    let listener: ((s: SessionResponse<unknown> | null) => void) | undefined;
    vi.spyOn(api, 'onSessionChange').mockImplementation((l) => { listener = l; });
    vi.spyOn(api, 'refresh').mockImplementation(async () => { listener?.(session()); return true; });
    vi.spyOn(api, 'get').mockResolvedValue({ ...kariUser, displayName: 'Kari Nordmann' });
    const state = mount();
    await screen.findByText('Kari');
    await act(async () => { await state.current!.reload(); });
    expect(api.get).toHaveBeenCalledWith('/api/users/me');
    await waitFor(() => expect(screen.getByText('Kari Nordmann')).toBeInTheDocument());
  });

  it('refuses to be used outside the provider', () => {
    vi.spyOn(console, 'error').mockImplementation(() => {});
    function Lonely() { useAuth(); return null; }
    expect(() => render(<Lonely />)).toThrow('useAuth must be used inside AuthProvider');
  });
});
