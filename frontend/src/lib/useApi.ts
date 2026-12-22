import { useCallback, useEffect, useRef, useState } from 'react';
import { api, ApiError } from './api';

/**
 * What the server last answered for each address, so a page you have been to shows at once while the
 * fresh answer is on its way. Belongs to the signed-in user: forgetAnswers() on every login and logout.
 */
const memory = new Map<string, unknown>();
const REMEMBERED = 80;

export function rememberAnswer(path: string, data: unknown): void {
  memory.delete(path);
  memory.set(path, data);
  if (memory.size > REMEMBERED) memory.delete(memory.keys().next().value as string);
}

export function forgetAnswers(): void {
  memory.clear();
}

const recall = <T,>(path: string | null): T | null => (path === null ? null : (memory.get(path) as T | undefined) ?? null);

/**
 * Loads a resource and keeps loading/error state. {@code path} null means "not yet". When a reload fails,
 * the data stays beside the error, so a page can go on showing what it has. Answers to anything but the
 * newest request are dropped: on a slow network they can arrive in the wrong order. While {@code loading}
 * is true, data may be from an earlier visit.
 */
export function useApi<T>(path: string | null) {
  const [data, show] = useState<T | null>(() => recall<T>(path));
  const [error, setError] = useState<ApiError | null>(null);
  const [loading, setLoading] = useState(path !== null);
  const newest = useRef(0);
  const loadedPath = useRef<string | null>(data === null ? null : path);

  const setData = useCallback((next: T) => {
    if (path !== null) rememberAnswer(path, next);
    show(next);
  }, [path]);

  const load = useCallback(async () => {
    if (!path) return;
    const request = ++newest.current;
    setLoading(true);
    const known = recall<T>(path);
    if (known !== null && loadedPath.current !== path) {
      loadedPath.current = path;
      show(known);
    }
    try {
      const answer = await api.get<T>(path);
      if (request !== newest.current) return;
      loadedPath.current = path;
      rememberAnswer(path, answer);
      show(answer);
      setError(null);
    } catch (e) {
      if (request !== newest.current) return;
      if (loadedPath.current !== path) show(null); // never something else's data beside this error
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
