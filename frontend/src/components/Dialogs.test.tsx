import { act, render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { confirmDialog, promptDialog, toast } from '../lib/dialogs';
import { answerDialog } from '../test/harness';
import { DialogHost, ToastHost } from './Dialogs';

afterEach(() => vi.useRealTimers());

function ask<T>(question: () => Promise<T>) {
  const answer = vi.fn();
  act(() => { void question().then(answer); });
  return answer;
}

describe('questions', () => {
  it('answers yes with the action button, and no with the other, Escape or the background', async () => {
    const { container } = render(<><button type="button">Før</button><DialogHost /></>);
    screen.getByText('Før').focus();
    const question = () => confirmDialog({ title: 'Avbryte partiet?', body: 'Det blir borte.', action: 'Avbryt partiet', cancel: 'Spill videre', danger: true });
    let answer = ask(question);
    expect(screen.getByRole('alertdialog', { name: 'Avbryte partiet?' })).toHaveAccessibleDescription('Det blir borte.');
    expect(screen.getByRole('button', { name: 'Avbryt partiet' })).toHaveFocus();
    await answerDialog(userEvent, 'Avbryt partiet');
    expect(answer).toHaveBeenCalledWith(true);
    expect(screen.getByText('Før')).toHaveFocus(); // back where they were

    answer = ask(question);
    await answerDialog(userEvent, 'Spill videre');
    expect(answer).toHaveBeenCalledWith(false);
    answer = ask(question);
    await userEvent.keyboard('{Escape}');
    expect(answer).toHaveBeenCalledWith(false);
    answer = ask(question);
    const veil = container.querySelector('.veil')!;
    await userEvent.click(veil);
    expect(answer).not.toHaveBeenCalled();   // the second tap of a double tap on the button that asked
    vi.spyOn(Date, 'now').mockReturnValue(Date.now() + 1000);
    await userEvent.click(veil);
    expect(answer).toHaveBeenCalledWith(false);
    vi.restoreAllMocks();
  });

  it('keeps Tab inside', async () => {
    render(<><button type="button">Utenfor</button><DialogHost /></>);
    ask(() => confirmDialog({ title: 'Sikker?', action: 'Ja da' }));
    for (let i = 0; i < 5; i++) {
      await userEvent.tab();
      expect(screen.getByText('Utenfor')).not.toHaveFocus();
    }
    await userEvent.tab({ shift: true });
    expect(screen.getByText('Utenfor')).not.toHaveFocus();
  });

  it('asks for a line of text, and takes Enter for an answer', async () => {
    render(<DialogHost />);
    const answer = ask(() => promptDialog({ title: 'Avvise?', input: { label: 'Hva er feil?' }, action: 'Avvis' }));
    expect(screen.getByLabelText('Hva er feil?')).toHaveFocus();
    await userEvent.keyboard('  Jeg vant {Enter}');
    expect(answer).toHaveBeenCalledWith('Jeg vant');
  });

  it('lets a new question take the place of one left open', async () => {
    render(<DialogHost />);
    const first = ask(() => confirmDialog({ title: 'Første?', action: 'Ja' }));
    ask(() => confirmDialog({ title: 'Andre?', action: 'Ja' }));
    await act(async () => {});
    expect(first).toHaveBeenCalledWith(false);
    expect(screen.getByRole('alertdialog', { name: 'Andre?' })).toBeInTheDocument();
  });
});

it('shows a short message and takes it away again', () => {
  vi.useFakeTimers();
  render(<ToastHost />);
  act(() => toast('Resultatet er bekreftet'));
  expect(screen.getByText('Resultatet er bekreftet')).toBeInTheDocument();
  act(() => { vi.advanceTimersByTime(4000); });
  expect(screen.queryByText('Resultatet er bekreftet')).toBeNull();
});
