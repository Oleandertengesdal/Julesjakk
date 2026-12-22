import { act, renderHook, waitFor } from '@testing-library/react';
import { afterEach, expect, it, vi } from 'vitest';
import { api } from './api';
import { useApi } from './useApi';

afterEach(() => vi.restoreAllMocks());

it('ignores a slow answer for something the page no longer asks for', async () => {
  const answers: Record<string, (value: unknown) => void> = {};
  vi.spyOn(api, 'get').mockImplementation((path: string) => new Promise<unknown>((resolve) => { answers[path] = resolve; }) as Promise<never>);
  const { result, rerender } = renderHook(({ path }) => useApi<string>(path), { initialProps: { path: '/blitz' } });
  rerender({ path: '/rapid' });
  await act(async () => answers['/rapid']('rapid'));
  await waitFor(() => expect(result.current.data).toBe('rapid'));
  await act(async () => answers['/blitz']('blitz'));
  expect(result.current.data).toBe('rapid');
  expect(result.current.loading).toBe(false);
});
