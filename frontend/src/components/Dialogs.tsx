import { Check } from 'lucide-react';
import { useEffect, useId, useRef, useState, useSyncExternalStore, type FormEvent, type KeyboardEvent } from 'react';
import { onDialogsChanged, openQuestion, openToasts, type OpenQuestion } from '../lib/dialogs';
import { Button, TextField } from './ui';

/** Shows the question that is open, if any. One of these sits at the top of the app. */
export function DialogHost() {
  const question = useSyncExternalStore(onDialogsChanged, openQuestion);
  return question ? <QuestionDialog key={question.title} question={question} /> : null;
}

function QuestionDialog({ question }: { question: OpenQuestion }) {
  const id = useId();
  const box = useRef<HTMLFormElement>(null);
  const [text, setText] = useState('');

  useEffect(() => {
    const before = document.activeElement as HTMLElement | null;
    const first = box.current?.querySelector<HTMLElement>('input') ?? box.current?.querySelector<HTMLElement>('button[type=submit]');
    first?.focus();
    return () => before?.focus?.();
  }, []);

  function onKeyDown(event: KeyboardEvent) {
    if (event.key === 'Escape') {
      event.stopPropagation();
      question.answer(null);
    }
    if (event.key !== 'Tab') return;
    // Tab goes round inside the dialog.
    const stops = [...(box.current?.querySelectorAll<HTMLElement>('input, button') ?? [])];
    const edge = event.shiftKey ? stops[0] : stops.at(-1);
    if (document.activeElement === edge) {
      event.preventDefault();
      (event.shiftKey ? stops.at(-1) : stops[0])?.focus();
    }
  }

  function submit(event: FormEvent) {
    event.preventDefault();
    question.answer(text.trim());
  }

  return (
    <div className="fixed inset-0 z-50 grid items-end sm:place-items-center" onKeyDown={onKeyDown}>
      <div className="veil absolute inset-0 bg-table-deep/75" aria-hidden="true" onClick={() => question.answer(null)} />
      <form ref={box} onSubmit={submit} role="alertdialog" aria-modal="true" aria-labelledby={`${id}-t`} aria-describedby={question.body ? `${id}-b` : undefined}
        className="rise panel relative m-3 flex max-w-md flex-col gap-4 bg-raise! p-6 sm:min-w-96">
        <h2 id={`${id}-t`} className="text-2xl">{question.title}</h2>
        {question.body && <p id={`${id}-b`} className="text-sage">{question.body}</p>}
        {question.input && <TextField label={question.input.label} maxLength={question.input.maxLength ?? 300} value={text} onChange={(e) => setText(e.target.value)} />}
        <div className="mt-1 flex flex-wrap-reverse justify-end gap-3">
          <Button variant="quiet" onClick={() => question.answer(null)}>{question.cancel ?? 'Avbryt'}</Button>
          <Button type="submit" variant={question.danger ? 'danger' : 'primary'}>{question.action}</Button>
        </div>
      </form>
    </div>
  );
}

/** Short messages at the bottom of the screen, above the phone's menu. */
export function ToastHost() {
  const toasts = useSyncExternalStore(onDialogsChanged, openToasts);
  return (
    <div aria-live="polite" className="pointer-events-none fixed inset-x-0 bottom-24 z-50 flex flex-col items-center gap-2 px-4 sm:bottom-8">
      {toasts.map((t) => (
        <p key={t.id} className="rise flex items-center gap-2.5 rounded-full bg-ivory py-2.5 pl-3 pr-5 font-bold text-ink shadow-[0_10px_30px_-8px_rgb(0_0_0/0.7)]">
          {t.tone === 'good' && <span className="grid h-6 w-6 place-items-center rounded-full bg-win text-white"><Check size={16} strokeWidth={3.5} aria-hidden="true" /></span>}
          {t.text}
        </p>
      ))}
    </div>
  );
}
