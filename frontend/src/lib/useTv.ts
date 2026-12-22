import { useEffect } from 'react';
import { useResync, useTopic } from './live';
import type { TvState } from './types';
import { useApi } from './useApi';

/** Asked a little after the hold is over, so the server has moved on too. */
const MARGIN_MS = 300;

/**
 * What the TV should show, kept up to date. A result that just came in stays for a few seconds
 * (holdMs); the server sends nothing when that time is up, so the page asks again by itself.
 */
export function useTv() {
  const tv = useApi<TvState>('/api/tv');
  const { data, setData, reload } = tv;
  useTopic<TvState>('/topic/tv', setData);
  useResync(() => void reload());

  useEffect(() => {
    if (!data?.holdMs) return;
    const timer = setTimeout(() => void reload(), data.holdMs + MARGIN_MS);
    return () => clearTimeout(timer);
  }, [data, reload]);

  return tv;
}
