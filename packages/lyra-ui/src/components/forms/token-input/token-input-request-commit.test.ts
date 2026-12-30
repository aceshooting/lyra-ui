import { expect, fixture, html } from '@open-wc/testing';
import '../../lr-token-input.js';
import type { LyraTokenInput } from '../../lr-token-input.js';

const draftOf = (el: LyraTokenInput): HTMLInputElement =>
  el.shadowRoot!.querySelector<HTMLInputElement>('[part="input"]')!;

function press(target: Element, key: string, init: KeyboardEventInit = {}): KeyboardEvent {
  const event = new KeyboardEvent('keydown', { key, bubbles: true, composed: true, cancelable: true, ...init });
  target.dispatchEvent(event);
  return event;
}

describe('lr-token-input request listeners', () => {
  it('leaves the reset value and submission intact when an add listener resets the form', async () => {
    const form = await fixture<HTMLFormElement>(html`
      <form><lr-token-input name="tags" value="default"></lr-token-input></form>
    `);
    const el = form.querySelector<LyraTokenInput>('lr-token-input')!;
    el.value = ['edited'];
    el.inputValue = 'pending';
    let changes = 0;
    el.addEventListener('lr-change', () => { changes++; });
    el.addEventListener('lr-token-add-request', () => form.reset());
    press(draftOf(el), 'Enter');
    await el.updateComplete;
    expect(el.value).to.deep.equal(['default']);
    expect(new FormData(form).getAll('tags')).to.deep.equal(['default']);
    expect(el.inputValue).to.equal('');
    expect(changes).to.equal(0);
  });

  it('stops creating candidates when a listener replaces the draft', async () => {
    const el = await fixture<LyraTokenInput>(html`<lr-token-input></lr-token-input>`);
    const seen: string[] = [];
    el.addEventListener('lr-create', event => {
      seen.push(event.detail.inputValue);
      el.inputValue = 'replacement';
    });
    el.inputValue = 'first,second';
    press(draftOf(el), 'Enter');
    await el.updateComplete;
    expect(seen).to.deep.equal(['first']);
    expect(el.value).to.deep.equal([]);
    expect(draftOf(el).value).to.equal('replacement');
  });

  it('keeps a controlled write made by an add-request listener', async () => {
    const el = await fixture<LyraTokenInput>(html`<lr-token-input .value=${['a']}></lr-token-input>`);
    el.addEventListener('lr-token-add-request', () => {
      el.value = ['a', 'controlled'];
    });
    const input = draftOf(el);
    input.value = 'b';
    input.dispatchEvent(new InputEvent('input', { bubbles: true, composed: true }));
    press(input, 'Enter');
    await el.updateComplete;
    expect(el.value).to.deep.equal(['a', 'controlled', 'b']);
  });

  it('applies the live limit when an add listener lowers it without rewriting value', async () => {
    const form = await fixture<HTMLFormElement>(html`<form><lr-token-input name="tags"
      .value=${['a']} max-tags="4"></lr-token-input></form>`);
    const el = form.querySelector<LyraTokenInput>('lr-token-input')!;
    const changes: string[][] = [];
    el.addEventListener('lr-change', event => changes.push([...event.detail.value]));
    el.addEventListener('lr-token-add-request', () => { el.maxTags = 2; });
    el.inputValue = 'b,c';
    press(draftOf(el), 'Enter');
    await el.updateComplete;
    expect(new FormData(form).getAll('tags')).to.deep.equal(['a', 'b']);
    expect(el.inputValue).to.equal('c');
    expect(changes).to.deep.equal([['a', 'b']]);
    press(draftOf(el), 'Enter');
    expect(el.inputValue).to.equal('c');
    expect(changes).to.have.lengthOf(1);
  });

  it('skips a token a create listener already committed and adds the other proposal', async () => {
    const el = await fixture<LyraTokenInput>(html`<lr-token-input .value=${['a']}></lr-token-input>`);
    el.addEventListener('lr-create', event => {
      if (event.detail.inputValue === 'b') el.value = ['a', 'b'];
    });
    el.inputValue = 'b,c';
    press(draftOf(el), 'Enter');
    await el.updateComplete;
    expect(el.value).to.deep.equal(['a', 'b', 'c']);
    expect(el.inputValue).to.equal('');
  });

  it('respects a clear-request listener that supplies a replacement list', async () => {
    const el = await fixture<LyraTokenInput>(html`<lr-token-input clearable .value=${['a', 'b']}></lr-token-input>`);
    el.addEventListener('lr-token-remove-request', () => { el.value = ['replacement']; }, { once: true });
    const changes: string[] = [];
    el.addEventListener('lr-change', () => changes.push('change'));
    el.addEventListener('lr-clear', () => changes.push('clear'));
    el.shadowRoot!.querySelector<HTMLButtonElement>('[part~="clear-button"]')!.click();
    await el.updateComplete;
    expect(el.value).to.deep.equal(['replacement']);
    expect(changes).to.deep.equal([]);
  });

  it('stays silent when a remove listener already removed the requested token', async () => {
    const el = await fixture<LyraTokenInput>(html`<lr-token-input .value=${['a', 'b']}></lr-token-input>`);
    el.addEventListener('lr-token-remove-request', () => { el.value = ['b']; });
    let changes = 0;
    el.addEventListener('lr-change', () => { changes++; });
    el.shadowRoot!.querySelector<HTMLButtonElement>('[part~="remove"]')!.click();
    await el.updateComplete;
    expect(el.value).to.deep.equal(['b']);
    expect(changes).to.equal(0);
  });

  it('removes the right token when a remove-request listener rewrote the list', async () => {
    const el = await fixture<LyraTokenInput>(html`<lr-token-input .value=${['a', 'b', 'c']}></lr-token-input>`);
    el.addEventListener('lr-token-remove-request', () => {
      el.value = ['x', 'a', 'b', 'c'];
    });
    el.shadowRoot!.querySelectorAll<HTMLButtonElement>('[part~="remove"]')[1]!.click();
    await el.updateComplete;
    expect(el.value).to.deep.equal(['x', 'a', 'c']);
  });

  it('does not commit an add after the listener disabled the field', async () => {
    const el = await fixture<LyraTokenInput>(html`<lr-token-input .value=${['a']}></lr-token-input>`);
    el.addEventListener('lr-token-add-request', () => {
      el.disabled = true;
    });
    const input = draftOf(el);
    input.value = 'b';
    input.dispatchEvent(new InputEvent('input', { bubbles: true, composed: true }));
    press(input, 'Enter');
    await el.updateComplete;
    expect(el.value).to.deep.equal(['a']);
  });

  it('does not delete a second token for a held Backspace on an empty draft', async () => {
    const el = await fixture<LyraTokenInput>(html`<lr-token-input .value=${['a', 'b', 'c']}></lr-token-input>`);
    const input = draftOf(el);
    press(input, 'Backspace');
    press(input, 'Backspace', { repeat: true });
    press(input, 'Backspace', { repeat: true });
    await el.updateComplete;
    expect(el.value).to.deep.equal(['a', 'b']);
  });

  it('applies an edit to the token a request listener moved, and drops it when the token is gone', async () => {
    const el = await fixture<LyraTokenInput>(html`<lr-token-input editable .value=${['a', 'b']}></lr-token-input>`);
    el.addEventListener('lr-token-edit-request', () => {
      el.value = ['x', 'a', 'b'];
    }, { once: true });
    (el as unknown as { startEdit(index: number): void }).startEdit(1);
    await el.updateComplete;
    (el as unknown as { editDraft: string }).editDraft = 'B2';
    (el as unknown as { commitEdit(restore: boolean): void }).commitEdit(false);
    await el.updateComplete;
    expect(el.value).to.deep.equal(['x', 'a', 'B2']);

    const gone = await fixture<LyraTokenInput>(html`<lr-token-input editable .value=${['a', 'b']}></lr-token-input>`);
    gone.addEventListener('lr-token-edit-request', () => {
      gone.value = ['a'];
    }, { once: true });
    (gone as unknown as { startEdit(index: number): void }).startEdit(1);
    await gone.updateComplete;
    (gone as unknown as { editDraft: string }).editDraft = 'B2';
    (gone as unknown as { commitEdit(restore: boolean): void }).commitEdit(false);
    await gone.updateComplete;
    expect(gone.value).to.deep.equal(['a']);
  });
});
