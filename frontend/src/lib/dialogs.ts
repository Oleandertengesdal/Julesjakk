/**
 * Questions and short messages from anywhere in the code, shown by <DialogHost/> and <ToastHost/>.
 * They replace window.confirm/prompt, which look like the browser and not the site, and which some
 * phones let people switch off.
 */
export interface Question {
  title: string;
  body?: string;
  /** The word on the button that says yes: the action itself, "Avbryt partiet", never just "OK". */
  action: string;
  cancel?: string;
  danger?: boolean;
  /** Ask for a line of text too; the answer is what was written ("" when left empty). */
  input?: { label: string; maxLength?: number };
}

export interface OpenQuestion extends Question { answer: (value: string | null) => void }
export interface Toast { id: number; text: string; tone: 'good' | 'plain' }

type Listener = () => void;
const listeners = new Set<Listener>();
let question: OpenQuestion | null = null;
let toasts: readonly Toast[] = [];
let nextId = 1;
const TOAST_MS = 3600;

function changed() {
  listeners.forEach((listener) => listener());
}

export function onDialogsChanged(listener: Listener): () => void {
  listeners.add(listener);
  return () => listeners.delete(listener);
}

export const openQuestion = () => question;
export const openToasts = () => toasts;

function ask(q: Question): Promise<string | null> {
  question?.answer(null); // a new question replaces one left open
  return new Promise((resolve) => {
    question = { ...q, answer: (value) => { question = null; changed(); resolve(value); } };
    changed();
  });
}

/** True when the person pressed the action button. */
export async function confirmDialog(q: Omit<Question, 'input'>): Promise<boolean> {
  return (await ask(q)) !== null;
}

/** The text written, or null when the person backed out. */
export function promptDialog(q: Question & { input: NonNullable<Question['input']> }): Promise<string | null> {
  return ask(q);
}

/** A short confirmation that something was done. Says it once and goes away. */
export function toast(text: string, tone: Toast['tone'] = 'good'): void {
  const id = nextId++;
  toasts = [...toasts.slice(-2), { id, text, tone }];
  changed();
  setTimeout(() => {
    toasts = toasts.filter((t) => t.id !== id);
    changed();
  }, TOAST_MS);
}

/** For tests: nothing left over from the one before. */
export function clearDialogs(): void {
  question = null;
  toasts = [];
  changed();
}
