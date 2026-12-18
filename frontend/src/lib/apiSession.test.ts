import { afterEach, describe, expect, it, vi } from 'vitest';
import { ApiClient, ApiError } from './api';

/** Keeping a session alive through the blips of a long day at the board. */

function problem(status: number, code: string): Response {
  return new Response(JSON.stringify({ code, detail: code }), { status, headers: { 'Content-Type': 'application/problem+json' } });
}
function ok(body: unknown): Response {
  return new Response(JSON.stringify(body), { status: 200, headers: { 'Content-Type': 'application/json' } });
}

afterEach(() => {
  vi.restoreAllMocks();
  Reflect.deleteProperty(navigator, 'locks');
});

describe('access token expiry plus a network blip during the refresh', () => {
  it('keeps the session and refreshes again once the network is back', async () => {
    let networkUp = true;
    let refreshCalls = 0;
    const fetchImpl = vi.fn(async (url: string | URL | Request, init?: RequestInit) => {
      const path = String(url);
      if (path.endsWith('/api/ping')) return new Response('ok', { status: 200 });
      if (path.endsWith('/api/auth/refresh')) {
        refreshCalls++;
        if (!networkUp) throw new TypeError('Failed to fetch');
        return ok({ accessToken: 'fresh', expiresIn: 900, user: { id: 1 } });
      }
      const auth = new Headers(init?.headers).get('Authorization');
      if (auth === 'Bearer fresh') return new Response(null, { status: 204 });
      if (auth) return problem(401, 'CHESS-AUTH-002'); // expired after 15 minutes
      return problem(401, 'CHESS-AUTH-008'); // no header at all
    }) as unknown as typeof fetch;
    const sessions: unknown[] = [];
    const expired = vi.fn();
    const client = new ApiClient('', fetchImpl, expired, { wakeTimeoutMs: 10, pollIntervalMs: 10, sleep: async () => {} });
    client.onSessionChange((s) => sessions.push(s));
    client.setAccessToken('expired');

    // The clock phone sends a press just as the token has expired and the Wi-Fi hiccups during the refresh.
    networkUp = false;
    const failure = await client.put('/api/games/1/clock', {}).catch((e: ApiError) => e);
    expect(failure).toBeInstanceOf(ApiError);
    expect((failure as ApiError).code).toBe('CHESS-CLIENT-001');
    expect(sessions).not.toContain(null);
    expect(expired).not.toHaveBeenCalled();

    // The network is back: the next request refreshes and goes through.
    networkUp = true;
    const before = refreshCalls;
    await expect(client.put('/api/games/1/clock', {})).resolves.toBeUndefined();
    expect(refreshCalls).toBe(before + 1);
    expect(client.getAccessToken()).toBe('fresh');
  });
});

describe('a refresh that fails for a reason unrelated to the session', () => {
  it('does not sign anyone out when the server has trouble (e.g. the database waking up)', async () => {
    const fetchImpl = vi.fn(async () => problem(500, 'CHESS-GEN-001')) as unknown as typeof fetch;
    const sessions: unknown[] = [];
    const client = new ApiClient('', fetchImpl, () => {}, { wakeTimeoutMs: 0 });
    client.onSessionChange((s) => sessions.push(s));
    client.setAccessToken('expired');
    expect(await client.refresh()).toBe(false);
    expect(sessions).toEqual([]);
  });

  it('does not sign anyone out over a refused origin either', async () => {
    const fetchImpl = vi.fn(async () => problem(403, 'CHESS-AUTH-003')) as unknown as typeof fetch;
    const sessions: unknown[] = [];
    const client = new ApiClient('', fetchImpl, () => {}, { wakeTimeoutMs: 0 });
    client.onSessionChange((s) => sessions.push(s));
    expect(await client.refresh()).toBe(false);
    expect(sessions).toEqual([]);
  });

  it('signs out when the server says the session is over, or the account is disabled', async () => {
    for (const [status, code] of [[401, 'CHESS-AUTH-005'], [403, 'CHESS-AUTH-006']] as const) {
      const sessions: unknown[] = [];
      const client = new ApiClient('', (async () => problem(status, code)) as unknown as typeof fetch, () => {}, { wakeTimeoutMs: 0 });
      client.onSessionChange((s) => sessions.push(s));
      client.setAccessToken('old');
      expect(await client.refresh()).toBe(false);
      expect(sessions).toEqual([null]);
      expect(client.getAccessToken()).toBeNull();
    }
  });
});

describe('two tabs refreshing at once', () => {
  it('takes the browser-wide lock so only one tab uses the refresh cookie at a time', async () => {
    const order: string[] = [];
    const request = vi.fn(async (_name: string, work: () => Promise<unknown>) => {
      order.push('lock');
      return work();
    });
    Object.defineProperty(navigator, 'locks', { value: { request }, configurable: true });
    const fetchImpl = vi.fn(async () => {
      order.push('refresh');
      return ok({ accessToken: 'fresh', expiresIn: 900, user: { id: 1 } });
    }) as unknown as typeof fetch;
    const client = new ApiClient('', fetchImpl, () => {}, { wakeTimeoutMs: 0 });
    expect(await client.refresh()).toBe(true);
    expect(request).toHaveBeenCalledWith('sjakkportal-refresh', expect.any(Function));
    expect(order).toEqual(['lock', 'refresh']);
  });
});

describe('requests that must not wait for a sleeping server', () => {
  it('fails at once instead of waiting for the server to wake up', async () => {
    const fetchImpl = vi.fn(async (url: string | URL | Request) => {
      if (String(url).endsWith('/api/ping')) return new Response('ok', { status: 200 });
      throw new TypeError('Failed to fetch');
    }) as unknown as typeof fetch;
    const client = new ApiClient('', fetchImpl, () => {}, { wakeTimeoutMs: 1000, pollIntervalMs: 10, sleep: async () => {} });
    const error = await client.put('/api/games/1/clock', {}, { wait: false }).catch((e: ApiError) => e);
    expect((error as ApiError).code).toBe('CHESS-CLIENT-001');
    expect(fetchImpl).toHaveBeenCalledTimes(1);
  });

  it('gives up on a request that hangs past its time limit', async () => {
    vi.useFakeTimers();
    try {
      const fetchImpl = vi.fn((_url: string | URL | Request, init?: RequestInit) => new Promise<Response>((_, reject) => {
        init?.signal?.addEventListener('abort', () => reject(new DOMException('Aborted', 'AbortError')));
      })) as unknown as typeof fetch;
      const client = new ApiClient('', fetchImpl, () => {}, { wakeTimeoutMs: 0 });
      const pending = client.put('/api/games/1/clock', {}, { wait: false, timeoutMs: 5000 }).catch((e: ApiError) => e);
      await vi.advanceTimersByTimeAsync(5000);
      expect(((await pending) as ApiError).code).toBe('CHESS-CLIENT-001');
    } finally {
      vi.useRealTimers();
    }
  });
});
