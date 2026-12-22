import '@testing-library/jest-dom/vitest';
import { afterEach, vi } from 'vitest';
import { cleanup, configure } from '@testing-library/react';
import { clearDialogs } from '../lib/dialogs';
import { forgetAnswers } from '../lib/useApi';

afterEach(() => {
  cleanup();
  forgetAnswers();
  clearDialogs();
});

// findBy*/waitFor give up after 1 s by default, which a busy CI machine can exceed. 3 s keeps a
// slow run from failing while a real failure still fails.
configure({ asyncUtilTimeout: 3000 });

// jsdom has no layout: give components that measure themselves (the board, charts) something to call.
class ResizeObserverStub {
  observe() {}
  unobserve() {}
  disconnect() {}
}
globalThis.ResizeObserver ??= ResizeObserverStub as unknown as typeof ResizeObserver;

// jsdom has no scrolling either. (The engine tests run in plain Node, without a window.)
if (typeof window !== 'undefined') window.scrollTo = () => {};

// The real board needs layout to size its squares; see test/boardMock.tsx.
vi.mock('react-chessboard', () => import('./boardMock'));
