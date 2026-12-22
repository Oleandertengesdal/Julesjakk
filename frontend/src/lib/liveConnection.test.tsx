import { act, render } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

/** A stand-in STOMP client: records subscriptions and lets the test deliver frames. */
const stomp = vi.hoisted(() => {
  const state = {
    instances: [] as FakeClient[],
  };
  class FakeClient {
    connected = false;
    connectHeaders: Record<string, string> = {};
    subscriptions = new Map<string, { callback: (m: { body: string }) => void; unsubscribe: () => void; active: boolean }>();
    constructor(public config: { brokerURL: string; beforeConnect: () => Promise<void>; onConnect: () => void; onStompError: () => void }) {
      state.instances.push(this);
    }
    activate = vi.fn();
    deactivate = vi.fn(async () => { this.connected = false; });
    subscribe(topic: string, callback: (m: { body: string }) => void) {
      const sub = { callback, active: true, unsubscribe: () => { sub.active = false; } };
      this.subscriptions.set(topic, sub);
      return sub;
    }
    async connect() {
      await this.config.beforeConnect();
      this.connected = true;
      this.config.onConnect();
    }
    deliver(topic: string, body: string) {
      const sub = this.subscriptions.get(topic);
      if (sub?.active) sub.callback({ body });
    }
  }
  return { state, FakeClient };
});
vi.mock('@stomp/stompjs', () => ({ Client: stomp.FakeClient }));

const { api } = await import('./api');
const { disconnectLive, useResync, useTopic, POLL_MS } = await import('./live');

function Listener({ topic, onMessage }: { topic: string | null; onMessage: (body: unknown) => void }) {
  useTopic(topic, onMessage);
  return null;
}

beforeEach(() => {
  vi.spyOn(api, 'getAccessToken').mockReturnValue('token-1');
  vi.spyOn(api, 'refresh').mockResolvedValue(true);
});
afterEach(() => vi.restoreAllMocks());

describe('the shared live connection', () => {
  it('opens one connection with the access token and delivers parsed messages to every listener', async () => {
    const a = vi.fn();
    const b = vi.fn();
    const view = render(<><Listener topic="/topic/tv" onMessage={a} /><Listener topic="/topic/tv" onMessage={b} /></>);
    expect(stomp.state.instances).toHaveLength(1);
    const client = stomp.state.instances[0];
    expect(client.activate).toHaveBeenCalledTimes(1);
    expect(client.config.brokerURL).toMatch(/\/ws$/);
    await act(() => client.connect());
    expect(client.connectHeaders).toEqual({ Authorization: 'Bearer token-1' });
    act(() => client.deliver('/topic/tv', '{"type":"tv"}'));
    expect(a).toHaveBeenCalledWith({ type: 'tv' });
    expect(b).toHaveBeenCalledWith({ type: 'tv' });
    act(() => client.deliver('/topic/tv', 'not json'));
    expect(a).toHaveBeenCalledTimes(1);
    view.unmount();
  });

  it('subscribes at once when already connected, and unsubscribes when the last listener leaves', async () => {
    const client = stomp.state.instances[0];
    const first = vi.fn();
    const view = render(<Listener topic="/topic/games/17" onMessage={first} />);
    expect(client.subscriptions.get('/topic/games/17')?.active).toBe(true);
    view.rerender(<Listener topic={null} onMessage={first} />);
    expect(client.subscriptions.get('/topic/games/17')?.active).toBe(false);
    act(() => client.deliver('/topic/games/17', '{}'));
    expect(first).not.toHaveBeenCalled();
  });

  it('refreshes an expired token before reconnecting, and after the broker refuses it', async () => {
    const client = stomp.state.instances[0];
    vi.mocked(api.getAccessToken).mockReturnValueOnce(null).mockReturnValue('token-2');
    const onMessage = vi.fn();
    const view = render(<Listener topic="/topic/tournaments/5" onMessage={onMessage} />);
    await act(() => client.connect());
    expect(api.refresh).toHaveBeenCalledTimes(1);
    expect(client.connectHeaders.Authorization).toBe('Bearer token-2');
    act(() => client.deliver('/topic/tournaments/5', '{"n":1}'));
    expect(onMessage).toHaveBeenCalledWith({ n: 1 });
    client.config.onStompError();
    expect(api.refresh).toHaveBeenCalledTimes(2);
    view.unmount();
  });
});

describe('while the socket cannot connect', () => {
  function Page({ onResync }: { onResync: () => void }) {
    useTopic('/topic/tv', () => {});
    useResync(onResync);
    return null;
  }
  afterEach(() => {
    vi.useRealTimers();
    Reflect.deleteProperty(document, 'visibilityState');
  });

  it('fetches the page now and then instead, and stops once the socket is back', async () => {
    vi.useFakeTimers();
    const client = stomp.state.instances[0];
    client.connected = false;
    const onResync = vi.fn();
    const view = render(<Page onResync={onResync} />);
    act(() => { vi.advanceTimersByTime(POLL_MS * 2); });
    expect(onResync).toHaveBeenCalledTimes(2);

    client.connected = true;
    act(() => { vi.advanceTimersByTime(POLL_MS * 3); });
    expect(onResync).toHaveBeenCalledTimes(2);

    client.connected = false;
    view.unmount();
    act(() => { vi.advanceTimersByTime(POLL_MS * 3); });
    expect(onResync).toHaveBeenCalledTimes(2);
  });

  it('leaves the server alone while the page is hidden', () => {
    vi.useFakeTimers();
    stomp.state.instances[0].connected = false;
    Object.defineProperty(document, 'visibilityState', { configurable: true, value: 'hidden' });
    const onResync = vi.fn();
    const view = render(<Page onResync={onResync} />);
    act(() => { vi.advanceTimersByTime(POLL_MS * 3); });
    expect(onResync).not.toHaveBeenCalled();
    view.unmount();
  });
});

describe('when nobody is signed in any more', () => {
  it('stops trying to connect once the session is over, and starts again after the next login', async () => {
    const client = stomp.state.instances.at(-1)!;
    vi.mocked(api.getAccessToken).mockReturnValue(null);
    vi.mocked(api.refresh).mockResolvedValue(false);
    vi.spyOn(api, 'refreshMayStillWork').mockReturnValue(false);
    await act(() => client.config.beforeConnect());
    expect(client.deactivate).toHaveBeenCalled();

    vi.mocked(api.getAccessToken).mockReturnValue('token-3');
    const before = stomp.state.instances.length;
    const view = render(<Listener topic="/topic/tv" onMessage={vi.fn()} />);
    expect(stomp.state.instances).toHaveLength(before + 1);
    view.unmount();
  });

  it('keeps trying while the server is only having trouble', async () => {
    const client = stomp.state.instances.at(-1)!;
    vi.mocked(api.getAccessToken).mockReturnValue(null);
    vi.mocked(api.refresh).mockResolvedValue(false);
    vi.spyOn(api, 'refreshMayStillWork').mockReturnValue(true);
    await act(() => client.config.beforeConnect());
    expect(client.deactivate).not.toHaveBeenCalled();
  });

  it('closes the connection on logout', () => {
    const client = stomp.state.instances.at(-1)!;
    disconnectLive();
    expect(client.deactivate).toHaveBeenCalled();
  });
});
