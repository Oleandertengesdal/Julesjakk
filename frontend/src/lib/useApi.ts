import { useCallback, useEffect, useRef, useState } from 'react';
import { api, ApiError } from './api';

/**
 * Loads a resource and keeps loading/error state. {@code path} null means "not yet". When a reload fails,
 * the data stays beside the error, so a page can go on showing what it has. Answers to anything but the
 * newest request are dropped: on a slow network they can arrive in the wrong order.
 */
export function useApi<T>(path: string | null) {
  const [data, setData] = useState<T | null>(null);
  const [error, setError] = useState<ApiError | null>(null);
  const [loading, setLoading] = useState(path !== null);
  const newest = useRef(0);
  const loadedPath = useRef<string | null>(null);

  const load = useCallback(async () => {
    if (!path) return;
    const request = ++newest.current;
    setLoading(true);
    try {
      const answer = await api.get<T>(path);
      if (request !== newest.current) return;
      loadedPath.current = path;
      setData(answer);
      setError(null);
    } catch (e) {
      if (request !== newest.current) return;
      if (loadedPath.current !== path) setData(null); // never something else's data beside this error
      setError(e instanceof ApiError ? e : new ApiError(0, 'CHESS-CLIENT-002', String(e), null));
    } finally {
      if (request === newest.current) setLoading(false);
    }
  }, [path]);

  useEffect(() => {
    void load();
  }, [load]);

  return { data, setData, error, loading, reload: load };
}
