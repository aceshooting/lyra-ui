import { expect, fixture, html } from '@open-wc/testing';
import '../../lr-prompt-queue.js';
import type { LyraPromptQueue } from './prompt-queue.class.js';

const items = [{ id: 'a', value: 'First' }, { id: 'b', value: 'Second' }, { id: 'c', value: 'Third' }];
const actions = (el: LyraPromptQueue, name: string): HTMLButtonElement[] =>
  [...el.shadowRoot!.querySelectorAll<HTMLButtonElement>(`[data-action="${name}"]`)];

it('proposes nothing for edits or actions that arrive after the queue was locked', async () => {
  for (const lock of ['disabled', 'readonly'] as const) {
    const el = await fixture<LyraPromptQueue>(html`<lr-prompt-queue .items=${items}></lr-prompt-queue>`);
    let proposals = 0;
    el.addEventListener('lr-queue-change', () => { proposals += 1; });
    const editor = el.shadowRoot!.querySelector<HTMLElement & { value: string }>('[part="editor"]')!;
    const remove = actions(el, 'remove')[0]!;
    el[lock] = true;
    editor.value = 'Changed';
    editor.dispatchEvent(new CustomEvent('lr-input', { bubbles: true, composed: true }));
    editor.dispatchEvent(new CustomEvent('lr-change', { bubbles: true, composed: true }));
    if (lock === 'disabled') remove.dispatchEvent(new MouseEvent('click'));
    expect(proposals).to.equal(0);
  }
});

it('moves focus to a neighbouring control when the focused row is removed by the host', async () => {
  const el = await fixture<LyraPromptQueue>(html`<lr-prompt-queue .items=${items}></lr-prompt-queue>`);
  actions(el, 'remove')[2]!.focus();
  el.items = items.slice(0, 2);
  await el.updateComplete;
  expect(el.shadowRoot!.activeElement !== null).to.equal(true);
  el.items = [];
  await el.updateComplete;
  expect(el.shadowRoot!.querySelectorAll('[data-action]').length).to.equal(0);
});
