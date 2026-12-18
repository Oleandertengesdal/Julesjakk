import { useEffect } from 'react';

type Sentinel = { release: () => Promise<void> };
type WakeLockNavigator = Navigator & { wakeLock?: { request: (type: 'screen') => Promise<Sentinel> } };

/**
 * Keeps the screen on while the page is open, where the browser allows it. Browsers drop the lock
 * whenever the page is hidden (another app, the power button), so it is asked for again each time
 * the page comes back into view.
 */
export function useWakeLock(): void {
  useEffect(() => {
    let lock: Sentinel | null = null;
    let active = true;
    const nav = navigator as WakeLockNavigator;
    const acquire = () => {
      nav.wakeLock?.request('screen').then((l) => {
        if (active) lock = l;
        else void l.release();
      }).catch(() => { /* not allowed right now: fine */ });
    };
    const onVisible = () => {
      if (document.visibilityState === 'visible') acquire();
    };
    acquire();
    document.addEventListener('visibilitychange', onVisible);
    return () => {
      active = false;
      document.removeEventListener('visibilitychange', onVisible);
      void lock?.release().catch(() => {});
    };
  }, []);
}
