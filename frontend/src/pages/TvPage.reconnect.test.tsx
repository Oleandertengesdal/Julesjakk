import { act, screen } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { makeGame, makeTv } from '../test/fixtures';
import { mockApi, renderPage } from '../test/harness';

/** The real lib/live with a fake STOMP client, driving a reconnect under the TV page. */
const stomp = vi.hoisted(() => {
  const instances: FakeClient[] = [];
  class FakeClient {
    connected = false;
    connectHeaders: Record<string, string> = {};
    constructor(public config: { beforeConnect: () => Promise<void>; onConnect: () => void }) {
      instances.push(this);
    }
    activate = vi.fn();
    subscribe() {
      return { unsubscribe: () => {} };
    }
    async connect() {
      await this.config.beforeConnect();
      this.connected = true;
      this.config.onConnect();
    }
    drop() {
      this.connected = false;
    }
  }
  return { instances, FakeClient };
});
vi.mock('@stomp/stompjs', () => ({ Client: stomp.FakeClient }));
vi.mock('../analysis/engine', () => import('../test/engineMock'));

const { api } = await import('../lib/api');
const { default: TvPage } = await import('./TvPage');

afterEach(() => {
  vi.restoreAllMocks();
  Reflect.deleteProperty(document, 'visibilityState');
});

describe('the TV page after the socket reconnects (server restart, Wi-Fi blip, Render deploy)', () => {
  it('fetches the screen again, so a game that ended while the socket was down does not stay "live"', async () => {
    vi.spyOn(api, 'getAccessToken').mockReturnValue('token');
    let state = makeTv();
    const { get } = mockApi({ get: [['/api/tv', () => state]] });
    renderPage(<TvPage />, { url: '/tv' });
    await screen.findByText('Trekk 2');
    const client = stomp.instances[0];
    await act(() => client.connect());
    expect(get.mock.calls.filter(([path]) => path === '/api/tv')).toHaveLength(1);

    client.drop();
    // While the socket is down the game ends; the broadcast is lost.
    state = makeTv({ game: makeGame({ status: 'FINISHED', result: 'BLACK_WIN', termination: 'RESIGNATION' }), reason: 'RECENT' });
    await act(() => client.connect()); // stompjs reconnects and re-subscribes

    expect(get.mock.calls.filter(([path]) => path === '/api/tv')).toHaveLength(2);
    expect(await screen.findByText('0–1')).toBeInTheDocument();
    expect(screen.queryByText('Trekk 2')).toBeNull();
  });

  it('fetches the screen again when the page comes back into view', async () => {
    const { get } = mockApi({ get: [['/api/tv', makeTv()]] });
    renderPage(<TvPage />, { url: '/tv' });
    await screen.findByText('Trekk 2');
    Object.defineProperty(document, 'visibilityState', { value: 'visible', configurable: true });
    await act(async () => { document.dispatchEvent(new Event('visibilitychange')); });
    expect(get.mock.calls.filter(([path]) => path === '/api/tv')).toHaveLength(2);
  });
});
