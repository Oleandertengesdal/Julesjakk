/** How each kind of move is shown: its mark, its colour, and the order in a report. */
export type Grade = 'BRILLIANT' | 'GREAT' | 'BEST' | 'EXCELLENT' | 'GOOD' | 'BOOK' | 'INACCURACY' | 'MISTAKE' | 'BLUNDER';

export interface GradeStyle {
  /** What is drawn in the badge: text, or one of the drawn signs. */
  mark: string;
  colour: string;
  /** The colour as text on green. */
  text: string;
  /** The colour laid over the squares of the move. */
  wash: string;
}

export const GRADES: Record<Grade, GradeStyle> = {
  BRILLIANT: { mark: '!!', colour: '#129c94', text: '#5fe3d6', wash: 'rgb(27 190 178 / 0.55)' },
  GREAT: { mark: '!', colour: '#2f78b7', text: '#8cc8f5', wash: 'rgb(70 145 214 / 0.55)' },
  BEST: { mark: '★', colour: '#3f8f45', text: '#93dc93', wash: 'rgb(96 180 88 / 0.5)' },
  EXCELLENT: { mark: '✓', colour: '#5b8f3c', text: '#b2dd8c', wash: 'rgb(128 180 80 / 0.42)' },
  GOOD: { mark: '•', colour: '#6d8a63', text: '#bcd3b0', wash: 'rgb(140 170 120 / 0.4)' },
  BOOK: { mark: '≡', colour: '#8f6a45', text: '#e0bd94', wash: 'rgb(176 132 84 / 0.5)' },
  INACCURACY: { mark: '?!', colour: '#a97a08', text: '#f6cf58', wash: 'rgb(236 184 44 / 0.5)' },
  MISTAKE: { mark: '?', colour: '#c0611b', text: '#ffb27a', wash: 'rgb(232 128 52 / 0.55)' },
  BLUNDER: { mark: '??', colour: '#c02f43', text: '#ff9a9e', wash: 'rgb(214 58 76 / 0.55)' },
};

export const GRADE_ORDER = Object.keys(GRADES) as Grade[];

export function isGrade(value: string | undefined): value is Grade {
  return value !== undefined && value in GRADES;
}

/** Moves worth pointing out in a list; the quiet good ones get no mark there. */
export const NOTABLE: readonly Grade[] = ['BRILLIANT', 'GREAT', 'INACCURACY', 'MISTAKE', 'BLUNDER'];
