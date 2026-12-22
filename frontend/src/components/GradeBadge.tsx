import { GRADES, type Grade } from '../lib/grades';

const STAR = 'M12 3.6l2.5 5.2 5.7.8-4.1 4 1 5.7-5.1-2.7-5.1 2.7 1-5.7-4.1-4 5.7-.8z';
const DRAWN: Partial<Record<Grade, { path: string; line?: boolean }>> = {
  BEST: { path: STAR },
  EXCELLENT: { path: 'M6.5 12.5l3.8 3.8 7.4-8.4', line: true },
  GOOD: { path: 'M12 7.8a4.2 4.2 0 1 0 0 8.4 4.2 4.2 0 0 0 0-8.4z' },
  BOOK: { path: 'M5.5 7.2c2.6-.9 4.7-.6 6.5.9 1.8-1.5 3.9-1.8 6.5-.9v9.6c-2.6-.9-4.7-.6-6.5.9-1.8-1.5-3.9-1.8-6.5-.9zM12 8.4v9', line: true },
};

/** The round sign of a grade. Scales with the text around it unless given a size. */
export function GradeBadge({ grade, className = 'h-6 w-6' }: { grade: Grade; className?: string }) {
  const { mark, colour } = GRADES[grade];
  const drawn = DRAWN[grade];
  return (
    <svg viewBox="0 0 24 24" className={`shrink-0 ${className}`} aria-hidden="true">
      <circle cx="12" cy="12" r="12" fill={colour} />
      <circle cx="12" cy="12" r="11.2" fill="none" stroke="#fff" strokeOpacity="0.28" strokeWidth="1.2" />
      {drawn
        ? <path d={drawn.path} fill={drawn.line ? 'none' : '#fff'} stroke={drawn.line ? '#fff' : 'none'} strokeWidth="2.4" strokeLinecap="round" strokeLinejoin="round" />
        : <text x="12" y="17.2" textAnchor="middle" fill="#fff" fontSize="14.5" fontWeight="800" fontFamily="Schibsted Grotesk, sans-serif" letterSpacing="-0.6">{mark}</text>}
    </svg>
  );
}
