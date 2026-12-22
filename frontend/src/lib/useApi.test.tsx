import { act, renderHook, waitFor } from '@testing-library/react';
import { afterEach, expect, it, vi } from 'vitest';
import { api } from './api';
import { forgetAnswers, rememberAnswer, useApi } from './useApi';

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

it('shows what it knew from last time at once, and then the fresh answer', async () => {
  let answer = 'old';
  vi.spyOn(api, 'get').mockImplementation(async () => answer as never);
  const first = renderHook(() => useApi<string>('/list'));
  await waitFor(() => expect(first.result.current.data).toBe('old'));
  first.unmount();
  answer = 'new';
  const second = renderHook(() => useApi<string>('/list'));
  expect(second.result.current.data).toBe('old');
  expect(second.result.current.loading).toBe(true);
  await waitFor(() => expect(second.result.current.data).toBe('new'));
});

it('forgets everything when someone else signs in', () => {
  vi.spyOn(api, 'get').mockImplementation(() => new Promise(() => {}) as Promise<never>);
  rememberAnswer('/mine', 'secret');
  forgetAnswers();
  expect(renderHook(() => useApi<string>('/mine')).result.current.data).toBeNull();
});

it('remembers a limited number of answers', () => {
  vi.spyOn(api, 'get').mockImplementation(() => new Promise(() => {}) as Promise<never>);
  for (let i = 0; i < 100; i++) rememberAnswer(`/page/${i}`, i);
  expect(renderHook(() => useApi<number>('/page/0')).result.current.data).toBeNull();
  expect(renderHook(() => useApi<number>('/page/99')).result.current.data).toBe(99);
});
