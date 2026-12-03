import { expect, fixture, html, waitUntil } from '@open-wc/testing';
import { focusByKeyboard } from '../../../../test/wtr-focus.js';
import { attachMentionTrigger, type LyraMentionPopover } from '../../lr-mention-popover.js';
import '../../lr-textarea.js';

const options = { trigger: '[[', closing: ']]', items: [{ suggestionId: 'alba', label: 'Alba' }] };

function input(control: HTMLInputElement | HTMLTextAreaElement, value: string, caret = value.length): void {
  control.value = value;
  control.setSelectionRange(caret, caret);
  control.dispatchEvent(new InputEvent('input', { bubbles: true, composed: true }));
}

function key(target: EventTarget, name: string): void {
  target.dispatchEvent(new KeyboardEvent('keydown', { key: name, bubbles: true, composed: true, cancelable: true }));
}

it('replaces only the query, synchronizes a Lyra field and keeps the edit in native undo history', async () => {
  const form = await fixture<HTMLFormElement>(html`<form><lr-textarea label="Notes" name="notes"></lr-textarea>
    <lr-mention-popover></lr-mention-popover></form>`);
  const field = form.querySelector('lr-textarea')!;
  const popover = form.querySelector('lr-mention-popover')!;
  const dispose = attachMentionTrigger(field, popover, options);
  try {
    await focusByKeyboard(field);
    const control = field.input!;
    input(control, 'See [[Al tomorrow', 8);
    await popover.updateComplete;
    expect(popover.anchor === control).to.equal(true);
    expect(popover.query).to.equal('Al');
    let edits = 0;
    field.addEventListener('input', () => edits++);
    key(control, 'ArrowDown');
    await waitUntil(() => !!popover.shadowRoot!.activeElement);
    key(popover.shadowRoot!.activeElement!, 'Enter');
    await popover.updateComplete;
    expect(field.value).to.equal('See [[Alba]] tomorrow');
    expect(new FormData(form).get('notes')).to.equal(field.value);
    expect(control.selectionStart).to.equal(12);
    expect(field.shadowRoot!.activeElement === control).to.equal(true);
    expect(edits).to.equal(1);
    expect(form.ownerDocument.execCommand('undo')).to.equal(true);
    expect(field.value).to.equal('See [[Al tomorrow');
  } finally { dispose(); }
});

it('supports veto, composition, terminators, external focus and disposal on a native field', async () => {
  const host = await fixture<HTMLDivElement>(html`<div><input aria-label="Text"><button>Elsewhere</button>
    <lr-mention-popover></lr-mention-popover></div>`);
  const field = host.querySelector('input')!;
  const popover = host.querySelector<LyraMentionPopover>('lr-mention-popover')!;
  const dispose = attachMentionTrigger(field, popover, options);
  try {
    await focusByKeyboard(field);
    field.dispatchEvent(new CompositionEvent('compositionstart'));
    input(field, '[[Al');
    expect(popover.open).to.equal(false);
    field.dispatchEvent(new CompositionEvent('compositionend'));
    await popover.updateComplete;
    let cancelable = false;
    host.addEventListener('lr-mention-select', event => {
      cancelable = event.cancelable;
      event.preventDefault();
    }, { once: true });
    key(field, 'Enter');
    expect(cancelable).to.equal(true);
    expect(field.value).to.equal('[[Al');
    input(field, '[[Al]]');
    expect(popover.open).to.equal(false);
    input(field, '[[Al');
    await focusByKeyboard(host.querySelector('button')!);
    await waitUntil(() => !popover.open);
    dispose();
    await focusByKeyboard(field);
    input(field, '[[A');
    expect(popover.open).to.equal(false);
  } finally { dispose(); }
});

it('lets a replacement field own the popover and recomputes its query when the caret moves', async () => {
  const host = await fixture<HTMLDivElement>(html`<div>
    <input aria-label="Original"><input aria-label="Replacement"><lr-mention-popover></lr-mention-popover>
  </div>`);
  const [original, replacement] = [...host.querySelectorAll('input')] as [HTMLInputElement, HTMLInputElement];
  const popover = host.querySelector('lr-mention-popover')!;
  expect(() => attachMentionTrigger(original, popover, { trigger: '' })).to.throw(TypeError);
  const disposeOriginal = attachMentionTrigger(original, popover, options);
  const disposeReplacement = attachMentionTrigger(replacement, popover, { ...options, terminators: [';'] });
  try {
    await focusByKeyboard(original);
    input(original, '[[Al');
    expect(popover.open).to.equal(false);

    await focusByKeyboard(replacement);
    input(replacement, '[[Al; end');
    expect(popover.open).to.equal(false);
    replacement.setSelectionRange(4, 4);
    replacement.dispatchEvent(new KeyboardEvent('keyup', { key: 'Home', bubbles: true }));
    expect(popover.open).to.equal(true);
    expect(popover.query).to.equal('Al');
    expect(popover.anchor === replacement).to.equal(true);
  } finally {
    disposeOriginal();
    disposeReplacement();
  }
});

it('honors native maximum lengths and provides a native input event when undo insertion is unavailable', async () => {
  const host = await fixture<HTMLDivElement>(html`<div>
    <input aria-label="Text" maxlength="5"><lr-mention-popover></lr-mention-popover>
  </div>`);
  const field = host.querySelector('input')!;
  const popover = host.querySelector('lr-mention-popover')!;
  const dispose = attachMentionTrigger(field, popover, options);
  const doc = field.ownerDocument;
  const original = Object.getOwnPropertyDescriptor(doc, 'execCommand');
  try {
    await focusByKeyboard(field);
    input(field, '[[Al');
    await popover.updateComplete;
    key(field, 'Enter');
    expect(field.value).to.equal('[[Al');

    field.maxLength = 10;
    Object.defineProperty(doc, 'execCommand', { configurable: true, value: () => false });
    const edits: Array<{ type: string; data: string | null }> = [];
    field.addEventListener('input', event => {
      const { inputType, data } = event as InputEvent;
      if (inputType === 'insertReplacementText') edits.push({ type: inputType, data });
    });
    input(field, '[[Al');
    await popover.updateComplete;
    key(field, 'Enter');
    expect(field.value).to.equal('[[Alba]]');
    expect(edits).to.deep.equal([{ type: 'insertReplacementText', data: 'Alba]]' }]);
  } finally {
    if (original) Object.defineProperty(doc, 'execCommand', original);
    else Reflect.deleteProperty(doc, 'execCommand');
    dispose();
  }
});
