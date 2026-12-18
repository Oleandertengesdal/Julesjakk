import { useEffect, useRef, useState } from 'react';
import { createBrowserEngine, type EngineDriver, type EngineResult } from './engine';

/**
 * Evaluates one position at a time in the background, for the live eval bar and best-move arrow.
 * A new position stops the search for the old one, so a screen following fast moves never queues
 * up searches for positions it has already left.
 */
export function useLiveEval(fen: string | null, enabled: boolean, depth = 12): EngineResult | null {
  const [result, setResult] = useState<EngineResult | null>(null);
  const engine = useRef<{ driver: EngineDriver; terminate: () => void } | null>(null);

  useEffect(() => {
    if (!enabled) return;
    engine.current = createBrowserEngine();
    return () => {
      engine.current?.terminate();
      engine.current = null;
    };
  }, [enabled]);

  useEffect(() => {
    if (!enabled || !fen || !engine.current) return;
    let current = true;
    const search = engine.current.driver.analyse(fen, { depth, lines: 1 }, () => {});
    search.result.then((r) => current && r && setResult(r)).catch(() => {});
    return () => {
      current = false;
      search.cancel();
    };
  }, [fen, enabled, depth]);

  return enabled ? result : null;
}
