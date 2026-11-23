import { useEffect, useRef, useState } from 'react';
import { createBrowserEngine, type EngineDriver, type EngineUpdate } from './engine';

export const LIVE_DEPTH = 18;
export const LIVE_LINES = 3;

/**
 * The engine's top lines for whatever position is on the board, updated as the search deepens.
 * A new position stops the old search at once. The engine only runs while {@code enabled}.
 */
export function useEngineLines(fen: string | null, enabled: boolean, { depth = LIVE_DEPTH, lines = LIVE_LINES } = {}): (EngineUpdate & { fen: string }) | null {
  const [update, setUpdate] = useState<(EngineUpdate & { fen: string }) | null>(null);
  const engine = useRef<{ driver: EngineDriver; terminate: () => void } | null>(null);
  const [ready, setReady] = useState(false);

  useEffect(() => {
    if (!enabled) return;
    engine.current = createBrowserEngine();
    setReady(true);
    return () => {
      engine.current?.terminate();
      engine.current = null;
      setReady(false);
      setUpdate(null);
    };
  }, [enabled]);

  useEffect(() => {
    if (!enabled || !ready || !fen || !engine.current) return;
    setUpdate(null);
    const search = engine.current.driver.analyse(fen, { depth, lines }, (u) => setUpdate({ ...u, fen }));
    search.result.catch(() => {});
    return () => search.cancel();
  }, [fen, enabled, ready, depth, lines]);

  return enabled && update?.fen === fen ? update : null;
}
