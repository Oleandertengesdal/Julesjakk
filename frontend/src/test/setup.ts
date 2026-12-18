import '@testing-library/jest-dom/vitest';
import { afterEach, vi } from 'vitest';
import { cleanup, configure } from '@testing-library/react';

afterEach(() => cleanup());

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

// The real board needs layout to size its squares; see test/boardMock.tsx.
vi.mock('react-chessboard', () => import('./boardMock'));
