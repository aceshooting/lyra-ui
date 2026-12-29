import { expect, fixture, html, waitUntil } from '@open-wc/testing';
import { focusByKeyboard } from '../../../../test/wtr-focus.js';
import { attachMentionTrigger } from '../../lr-mention-popover.js';
import '../../lr-input.js';

const items = [{ suggestionId: 'alba', label: 'Alba' }];
const options = { trigger: '@', items };

function notifyInput(field: HTMLInputElement | HTMLTextAreaElement, value: string, caret = value.length, isComposing = false): void {
  field.value = value;
  field.setSelectionRange(caret, caret);
  field.dispatchEvent(new InputEvent('input', { bubbles: true, composed: true, isComposing }));
}

function key(field: EventTarget, name: string, type = 'keydown', isComposing = false): boolean {
  return field.dispatchEvent(new KeyboardEvent(type, { key: name, bubbles: true, composed: true, cancelable: true, isComposing }));
}

it('rebinds the popup to a native textarea and leaves the old field independent', async () => {
  const box = await fixture<HTMLElement>(html`<section><input><textarea></textarea><lr-mention-popover></lr-mention-popover></section>`);
  const previous = box.querySelector('input')!;
  const field = box.querySelector('textarea')!;
  const popover = box.querySelector('lr-mention-popover')!;
  await focusByKeyboard(previous);
  notifyInput(previous, '@A');
  const first = attachMentionTrigger(previous, popover, options);
  expect(popover.open).to.equal(true);
  expect(() => attachMentionTrigger(field, popover, { trigger: '' })).to.throw(TypeError);
  const second = attachMentionTrigger(field, popover, { trigger: '[[', closing: ']]', terminators: [';', '\n'] });
  try {
    expect(popover.open).to.equal(false);
    first();
    notifyInput(previous, '@Al');
    expect(popover.open).to.equal(false);
    await focusByKeyboard(field);
    notifyInput(field, 'before [[Al; after', 12);
    expect(popover.open).to.equal(false);
    field.setSelectionRange(11, 11);
    key(field, 'ArrowLeft', 'keyup');
    expect(popover.query).to.equal('Al');
    expect(popover.anchor === field).to.equal(true);
    field.setSelectionRange(9, 11);
    key(field, 'Home', 'keyup');
    expect(popover.open).to.equal(false);
    key(field, 'Enter');
    expect(field.value).to.equal('before [[Al; after');
    field.setSelectionRange(11, 11);
    key(field, 'ArrowRight', 'keyup');
    await popover.updateComplete;
    key(field, 'ArrowDown');
    await waitUntil(() => !!popover.shadowRoot!.activeElement);
    key(popover.shadowRoot!.activeElement!, 'Enter');
    expect(field.value).to.equal('before [[Alba]]; after');
    expect(field.selectionStart).to.equal(15);
  } finally { second(); }
});

it('ignores composing input and stale caret selection, then commits once through the native replacement fallback', async () => {
  const box = await fixture<HTMLFormElement>(html`<form @submit=${(event: SubmitEvent) => event.preventDefault()}><lr-input name="person"></lr-input><lr-mention-popover></lr-mention-popover></form>`);
  const wrapper = box.querySelector('lr-input')!;
  const field = wrapper.input!;
  const popover = box.querySelector('lr-mention-popover')!;
  await focusByKeyboard(field);
  const dispose = attachMentionTrigger(wrapper, popover, options);
  let submissions = 0;
  box.addEventListener('submit', () => submissions++);
  const previous = Object.getOwnPropertyDescriptor(document, 'execCommand');
  Object.defineProperty(document, 'execCommand', { configurable: true, value: () => false });
  try {
    field.dispatchEvent(new CompositionEvent('compositionstart', { bubbles: true, composed: true }));
    notifyInput(field, '@Al', 3, true);
    expect(key(field, 'Enter', 'keydown', true)).to.equal(true);
    expect(popover.open).to.equal(false);
    field.dispatchEvent(new CompositionEvent('compositionend', { bubbles: true, composed: true }));
    await popover.updateComplete;
    field.setSelectionRange(1, 1);
    expect(key(field, 'ArrowDown')).to.equal(true);
    expect(popover.open).to.equal(false);
    notifyInput(field, 'To @Al later', 6);
    await popover.updateComplete;
    const edits: string[] = [];
    field.addEventListener('input', event => { edits.push((event as InputEvent).inputType); });
    key(field, 'Enter');
    await wrapper.updateComplete;
    expect(edits).to.deep.equal(['insertReplacementText']);
    expect(wrapper.value).to.equal('To @Alba later');
    expect(field.selectionStart).to.equal(8);
    expect(new FormData(box).get('person')).to.equal(wrapper.value);
    expect(submissions).to.equal(0);
  } finally {
    if (previous) Object.defineProperty(document, 'execCommand', previous);
    else Reflect.deleteProperty(document, 'execCommand');
    dispose();
  }
});

it('honors native maximum length and readonly state changed during selection', async () => {
  const box = await fixture<HTMLElement>(html`<section><input maxlength="3"><lr-mention-popover></lr-mention-popover></section>`);
  const field = box.querySelector('input')!;
  const popover = box.querySelector('lr-mention-popover')!;
  const dispose = attachMentionTrigger(field, popover, options);
  try {
    await focusByKeyboard(field);
    let insertions = 0;
    field.addEventListener('input', event => { if ((event as InputEvent).inputType) insertions++; });
    notifyInput(field, '@A');
    await popover.updateComplete;
    key(field, 'Enter');
    expect(field.value).to.equal('@A');
    field.removeAttribute('maxlength');
    notifyInput(field, '@A');
    await popover.updateComplete;
    popover.addEventListener('lr-mention-select', () => { field.readOnly = true; }, { once: true });
    key(field, 'Enter');
    expect(field.value).to.equal('@A');
    expect(insertions).to.equal(0);
    field.readOnly = false;
    notifyInput(field, '@A');
    await popover.updateComplete;
    key(field, 'ArrowDown');
    await waitUntil(() => !!popover.shadowRoot!.activeElement || field.hasAttribute('aria-activedescendant') || Boolean(Reflect.get(field, 'ariaActiveDescendantElement')));
    field.disabled = true;
    const option = popover.shadowRoot!.querySelector<HTMLElement>('[role="option"]')!;
    option.click();
    expect(field.value).to.equal('@A');
    expect(insertions).to.equal(0);
  } finally { dispose(); }
});

it('opens and completes in a native text field embedded in a closed application shadow root', async () => {
  const box = await fixture<HTMLElement>(html`<section></section>`);
  const root = box.attachShadow({ mode: 'closed' });
  const field = document.createElement('input');
  const popover = document.createElement('lr-mention-popover');
  root.append(field, popover);
  const dispose = attachMentionTrigger(field, popover, options);
  try {
    await focusByKeyboard(field);
    notifyInput(field, '@A');
    await popover.updateComplete;
    expect(popover.open).to.equal(true);
    key(field, 'Enter');
    expect(field.value).to.equal('@Alba');
    expect(root.activeElement === field).to.equal(true);
  } finally { dispose(); }
});

it('keeps one session when the field and the options are in different shadow roots', async () => {
  const box = await fixture<HTMLElement>(html`<section><div></div><div></div></section>`);
  const field = document.createElement('textarea');
  const popover = document.createElement('lr-mention-popover');
  box.firstElementChild!.attachShadow({ mode: 'open' }).append(field);
  box.lastElementChild!.attachShadow({ mode: 'open' }).append(popover);
  let asked = 0;
  const dispose = attachMentionTrigger(field, popover, {
    trigger: '@', requireMatches: true, items: () => { asked++; return items; },
  });
  try {
    await focusByKeyboard(field);
    notifyInput(field, '@A');
    key(field, 'ArrowDown');
    await waitUntil(() => !!popover.shadowRoot!.activeElement, 'an option takes focus');
    key(popover.shadowRoot!.activeElement!, 'Enter');
    expect(field.value).to.equal('@Alba');
    expect(asked).to.equal(1);
  } finally { dispose(); }
});

it('commits the mention even when refocusing a single-line input selects all text', async () => {
  const box = await fixture<HTMLElement>(html`<section><input><lr-mention-popover></lr-mention-popover></section>`);
  const field = box.querySelector('input')!;
  const popover = box.querySelector('lr-mention-popover')!;
  const dispose = attachMentionTrigger(field, popover, options);
  try {
    await focusByKeyboard(field);
    notifyInput(field, 'Hi @Al there', 6);
    await popover.updateComplete;
    field.addEventListener('focus', () => {
      field.setSelectionRange(0, field.value.length);
    });
    expect(await popover.focusActiveOption()).to.equal(true);
    key(popover.shadowRoot!.activeElement!, 'Enter');
    expect(field.value).to.equal('Hi @Alba there');
    expect(field.selectionStart).to.equal(8);
  } finally {
    dispose();
  }
});

it('does not emit lr-mention-close when an open popover is moved in the same task', async () => {
  const box = await fixture<HTMLElement>(html`<div><button>Anchor</button><lr-mention-popover></lr-mention-popover></div>`);
  const anchor = box.querySelector('button')!;
  const popover = box.querySelector('lr-mention-popover')!;
  popover.anchor = anchor;
  popover.items = items;
  popover.open = true;
  await popover.updateComplete;
  let closes = 0;
  popover.addEventListener('lr-mention-close', () => { closes += 1; });
  popover.remove();
  box.append(popover);
  await popover.updateComplete;
  await Promise.resolve();
  expect(popover.open).to.equal(false);
  expect(closes).to.equal(0);
});
