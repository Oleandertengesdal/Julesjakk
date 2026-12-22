import { act, cleanup, render, screen, waitFor } from '@testing-library/react';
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

  it('keeps trying to restore the session while the server has trouble, instead of showing the login page', async () => {
    vi.useFakeTimers();
    try {
      let answer = () => new Response('{"code":"CHESS-GEN-001"}', { status: 500, headers: { 'Content-Type': 'application/problem+json' } });
      vi.stubGlobal('fetch', vi.fn(async () => answer()));
      mount();
      await act(async () => { await vi.advanceTimersByTimeAsync(10_000); });
      expect(screen.getByText('laster')).toBeInTheDocument();
      answer = () => new Response(JSON.stringify(session()), { status: 200, headers: { 'Content-Type': 'application/json' } });
      await act(async () => { await vi.advanceTimersByTimeAsync(5_000); });
      expect(screen.getByText('Kari')).toBeInTheDocument();
    } finally {
      vi.useRealTimers();
      vi.unstubAllGlobals();
      api.setAccessToken(null);
    }
  });

  it('shows the login page at once when the server says there is no session, or refuses the page', async () => {
    try {
      for (const [status, code] of [[401, 'CHESS-AUTH-005'], [403, 'CHESS-AUTH-003']] as const) {
        const fetchMock = vi.fn(async () => new Response(JSON.stringify({ code }), { status, headers: { 'Content-Type': 'application/problem+json' } }));
        vi.stubGlobal('fetch', fetchMock);
        mount();
        expect(await screen.findByText('ute')).toBeInTheDocument();
        expect(fetchMock).toHaveBeenCalledTimes(1);
        cleanup();
      }
    } finally {
      vi.unstubAllGlobals();
    }
  });

  it('stops restoring once somebody has logged in by hand', async () => {
    vi.useFakeTimers();
    try {
      const refresh = vi.spyOn(api, 'refresh').mockResolvedValue(false);
      vi.spyOn(api, 'refreshMayStillWork').mockReturnValue(true);
      vi.spyOn(api, 'post').mockResolvedValue(session());
      const state = mount();
      await act(async () => { await vi.advanceTimersByTimeAsync(0); });
      await act(async () => { await state.current!.login('kari', 'hemmelig-passord'); });
      expect(screen.getByText('Kari')).toBeInTheDocument();
      await act(async () => { await vi.advanceTimersByTimeAsync(20_000); });
      expect(refresh).toHaveBeenCalledTimes(1);
    } finally {
      vi.useRealTimers();
      api.setAccessToken(null);
    }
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
