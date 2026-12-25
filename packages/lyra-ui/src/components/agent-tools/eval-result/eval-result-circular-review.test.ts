import { expect, fixture, html } from '@open-wc/testing';
import '../../lr-eval-result.js';
import type { EvalRunResult, LyraEvalResult } from '../../lr-eval-result.js';
import type { LyraRubricForm } from '../../forms/rubric-form/rubric-form.class.js';

it('keeps one draft per stored review that cannot be written as JSON', async () => {
  const review = { notes: 'first' } as Record<string, unknown>;
  review['self'] = review;
  const runs = (value: object) => [
    { id: 'a', label: 'A', output: 'x', review: value }, { id: 'b', label: 'B', output: 'y' },
  ] as unknown as EvalRunResult[];
  const el = await fixture<LyraEvalResult>(html`<lr-eval-result .runs=${runs(review)} selected-run-id="a"
    .rubricKeys=${[{ key: 'notes', type: 'comment', label: 'Notes' }]}></lr-eval-result>`);
  const form = () => el.shadowRoot!.querySelector<LyraRubricForm>('lr-rubric-form')!;
  expect(form().value['notes']).to.equal('first');
  form().shadowRoot!.querySelector('[data-key="notes"] lr-textarea')!.dispatchEvent(
    new CustomEvent('lr-input', { detail: { value: 'draft' }, bubbles: true, composed: true }),
  );
  el.requestUpdate();
  await el.updateComplete;
  expect(form().value['notes']).to.equal('draft');
  const next = { notes: 'second' } as Record<string, unknown>;
  next['self'] = next;
  el.runs = runs(next);
  await el.updateComplete;
  await form().updateComplete;
  expect(form().value['notes']).to.equal('second');
});
