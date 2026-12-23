import { expect, fixture, html, waitUntil } from '@open-wc/testing';
import '../../lr-token-input.js';
import { stringArrayConverter } from './token-input-model.js';
import type { LyraTokenInput } from '../../lr-token-input.js';
import { resetMouse, sendMouse } from '../../../../test/wtr-mouse.js';
import { dispatchEnterKeyAndSettle } from '../../../../test/contracts/enter-submit.js';
import { roundedCenterOf as center } from '../../../../test/geometry.js';

const draftInput = (el: LyraTokenInput): HTMLInputElement =>
  el.shadowRoot!.querySelector<HTMLInputElement>('input[part="input"]')!;
const editor = (el: LyraTokenInput): HTMLInputElement | null =>
  el.shadowRoot!.querySelector<HTMLInputElement>('[part="token-editor"]');
const labels = (el: LyraTokenInput): HTMLElement[] =>
  [...el.shadowRoot!.querySelectorAll<HTMLElement>('[part~="token-label"]')];
const removeButtons = (el: LyraTokenInput): HTMLButtonElement[] =>
  [...el.shadowRoot!.querySelectorAll<HTMLButtonElement>('[part~="remove"]')];
const keydown = (target: Element, key: string): void => {
  target.dispatchEvent(new KeyboardEvent('keydown', { key, bubbles: true, composed: true, cancelable: true }));
};

async function openEditor(el: LyraTokenInput, index: number): Promise<HTMLInputElement> {
  labels(el)[index]!.click();
  await el.updateComplete;
  const field = editor(el);
  if (!field) throw new Error('editor did not open');
  return field;
}

describe('lr-token-input native value binding', () => {
  it('clears committed draft text even when the draft returns to its last rendered value', async () => {
    const el = await fixture<LyraTokenInput>(html`<lr-token-input label="Tags"></lr-token-input>`);
    el.setRangeText('alpha', 0, 0);
    keydown(draftInput(el), 'Enter');
    await el.updateComplete;
    expect(el.value).to.deep.equal(['alpha']);
    expect(draftInput(el).value).to.equal('');
  });
});

describe('lr-token-input inline edit and removal', () => {
  afterEach(async () => {
    await resetMouse();
  });

  it('removes the token being edited when its own remove button is clicked with a real mouse', async () => {
    const el = await fixture<LyraTokenInput>(html`<lr-token-input label="Tags" editable .value=${['alpha', 'beta']}></lr-token-input>`);
    const field = await openEditor(el, 0);
    await waitUntil(() => el.shadowRoot!.activeElement === field, 'editor focused');
    field.value = 'alphaX';
    field.dispatchEvent(new Event('input', { bubbles: true }));
    await el.updateComplete;
    await sendMouse({ type: 'click', position: center(removeButtons(el)[0]!) });
    await waitUntil(() => el.value.length === 1, 'token removed');
    expect(el.value).to.deep.equal(['beta']);
  });

  it('removes a sibling token clicked with a real mouse during an edit, discarding the edit', async () => {
    const el = await fixture<LyraTokenInput>(html`<lr-token-input label="Tags" editable .value=${['alpha', 'beta']}></lr-token-input>`);
    const field = await openEditor(el, 0);
    await waitUntil(() => el.shadowRoot!.activeElement === field, 'editor focused');
    field.value = 'alphaX';
    field.dispatchEvent(new Event('input', { bubbles: true }));
    await el.updateComplete;
    await sendMouse({ type: 'click', position: center(removeButtons(el)[1]!) });
    await waitUntil(() => el.value.length === 1, 'sibling removed');
    expect(el.value).to.deep.equal(['alpha']);
    expect(editor(el) === null).to.equal(true);
  });

  it('does not let a stale editor blur close a newer editor', async () => {
    const el = await fixture<LyraTokenInput>(html`<lr-token-input label="Tags" editable .value=${['alpha', 'beta']}></lr-token-input>`);
    const field = await openEditor(el, 0);
    await waitUntil(() => el.shadowRoot!.activeElement === field, 'editor focused');
    field.value = 'alphaX';
    field.dispatchEvent(new Event('input', { bubbles: true }));
    field.blur();
    // While the first token is being edited, the only rendered label is the second token's.
    labels(el)[0]!.click();
    await el.updateComplete;
    await el.updateComplete;
    expect(el.value).to.deep.equal(['alphaX', 'beta']);
    expect(editor(el)?.value).to.equal('beta');
  });
});

describe('lr-token-input barred validation and editing hints', () => {
  it('does not report a retained custom error through aria-invalid while disabled', async () => {
    const el = await fixture<LyraTokenInput>(html`<lr-token-input label="Tags"></lr-token-input>`);
    el.setCustomValidity('Reserved');
    el.reportValidity();
    await el.updateComplete;
    expect(draftInput(el).getAttribute('aria-invalid')).to.equal('true');
    el.disabled = true;
    await el.updateComplete;
    expect(draftInput(el).getAttribute('aria-invalid')).to.equal('false');
  });

  it('does not treat reportValidity() on a barred control as interaction', async () => {
    const el = await fixture<LyraTokenInput>(html`<lr-token-input label="Tags" required disabled></lr-token-input>`);
    el.reportValidity();
    el.disabled = false;
    await el.updateComplete;
    expect(el.hasAttribute('data-invalid')).to.equal(false);
    expect(el.matches(':state(user-invalid)')).to.equal(false);
  });

  it('does not implicitly submit its form on Enter while readonly', async () => {
    const form = await fixture<HTMLFormElement>(html`<form><lr-token-input label="Tags" readonly></lr-token-input></form>`);
    const el = form.querySelector('lr-token-input')!;
    await el.updateComplete;
    let submits = 0;
    form.addEventListener('submit', (event) => { event.preventDefault(); submits += 1; });
    await dispatchEnterKeyAndSettle(draftInput(el));
    expect(submits).to.equal(0);
  });

  it('forwards an authored autocorrect attribute to an open token editor', async () => {
    const el = await fixture<LyraTokenInput>(html`<lr-token-input label="Tags" editable .value=${['alpha']}></lr-token-input>`);
    const field = await openEditor(el, 0);
    expect(field.hasAttribute('autocorrect')).to.equal(false);
    el.setAttribute('autocorrect', 'on');
    await el.updateComplete;
    expect(editor(el)!.getAttribute('autocorrect')).to.equal('on');
  });
});

describe('lr-token-input native text after a commit', () => {
  it('splices a range edit into the emptied draft in the task that committed it', async () => {
    const el = await fixture<LyraTokenInput>(html`<lr-token-input label="Tags"></lr-token-input>`);
    for (const text of ['alpha', 'alpha']) {
      el.setRangeText(text, 0, 0);
      // Rendered, so the native field holds the text a commit has to clear.
      await el.updateComplete;
      keydown(draftInput(el), 'Enter');
      expect(draftInput(el).value, 'native text').to.equal('');
      el.setRangeText('beta', 0, 0);
      expect(el.inputValue).to.equal('beta');
      el.inputValue = '';
    }
    expect(el.value, 'the second commit was a duplicate').to.deep.equal(['alpha']);
  });

  it('restores the inline editor to its draft when the native text drifted', async () => {
    const el = await fixture<LyraTokenInput>(html`<lr-token-input label="Tags" editable .value=${['alpha']}></lr-token-input>`);
    const field = await openEditor(el, 0);
    field.value = 'drift';
    el.inputMode = 'numeric';
    await el.updateComplete;
    expect([field.getAttribute('inputmode'), field.value]).to.deep.equal(['numeric', 'alpha']);
  });
});

it('reflects no attribute for a missing list and JSON for a present one', () => {
  expect([stringArrayConverter.toAttribute(null), stringArrayConverter.toAttribute(['a'])]).to.deep.equal([null, '["a"]']);
});
