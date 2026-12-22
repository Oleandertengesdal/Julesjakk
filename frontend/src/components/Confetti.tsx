import { useEffect, useState, type CSSProperties } from 'react';

const COLOURS = ['#ecbb52', '#ecdcb8', '#c43549', '#8ce0b0', '#93cdf5'];
const PIECES = 70;
const DONE_MS = 5200;

/** For a winner, once. Falls over the page without getting in the way of it, and is not shown to anyone who has asked for less motion. */
export function Confetti() {
  const [show, setShow] = useState(() => !globalThis.matchMedia?.('(prefers-reduced-motion: reduce)').matches);
  const [pieces] = useState(() => Array.from({ length: PIECES }, (_, i) => ({
    left: `${Math.random() * 100}%`,
    width: `${6 + Math.random() * 7}px`,
    height: `${9 + Math.random() * 10}px`,
    backgroundColor: COLOURS[i % COLOURS.length],
    borderRadius: i % 4 === 0 ? '50%' : '2px',
    '--drift': `${(Math.random() - 0.5) * 24}vw`,
    '--spin': `${(Math.random() - 0.5) * 1600}deg`,
    '--fall': `${2.4 + Math.random() * 2}s`,
    '--wait': `${Math.random() * 0.7}s`,
  }) as CSSProperties));

  useEffect(() => {
    const timer = setTimeout(() => setShow(false), DONE_MS);
    return () => clearTimeout(timer);
  }, []);

  if (!show) return null;
  return (
    <div aria-hidden="true" className="pointer-events-none fixed inset-0 z-40 overflow-hidden">
      {pieces.map((style, i) => <span key={i} className="confetti absolute top-0" style={style} />)}
    </div>
  );
}
