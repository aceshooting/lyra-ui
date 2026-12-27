import { expect, fixture, html, waitUntil } from '@open-wc/testing';
import { focusByKeyboard } from '../../../../test/wtr-focus.js';
import { hoverUntilMatched, resetMouse, settlePointer } from '../../../../test/wtr-mouse.js';
import { setForcedColors, setReducedMotion } from '../../../../test/wtr-media.js';
import { forceCoarsePointer } from '../../../../test/coarse-pointer-media.js';
import '../../lr-token-input.js';
import '../../lr-input.js';
import type { LyraTokenInput } from '../../lr-token-input.js';

function draft(field: LyraTokenInput): HTMLInputElement {
  return field.shadowRoot!.querySelector<HTMLInputElement>('[part="input"]')!;
}

function editInput(field: LyraTokenInput): HTMLInputElement | null {
  return field.shadowRoot!.querySelector<HTMLInputElement>('[part="token-editor"]');
}

function type(input: HTMLInputElement, value: string): void {
  input.value = value;
  input.dispatchEvent(new InputEvent('input', { bubbles: true, composed: true, isComposing: true }));
}

function press(target: HTMLElement, key: string, init: KeyboardEventInit = {}): KeyboardEvent {
  const event = new KeyboardEvent('keydown', { key, bubbles: true, composed: true, cancelable: true, ...init });
  target.dispatchEvent(event);
  return event;
}

function descriptions(field: LyraTokenInput): readonly Element[] {
  return draft(field).ariaDescribedByElements ?? [];
}

describe('token input attribute removal', () => {
  for (const [attribute, property, selector] of [
    ['label', 'label', '[part="form-control-label"]'],
    ['hint', 'hint', '[part="hint"]'],
    ['error-text', 'errorText', '[part="error"]'],
  ] as const) {
    it(`renders after removing ${attribute} while restoring the empty default and later values`, async () => {
      const field = await fixture<LyraTokenInput>(html`<lr-token-input></lr-token-input>`);
      field.setAttribute(attribute, 'Guidance');
      await field.updateComplete;
      expect(field.shadowRoot!.querySelector<HTMLElement>(selector)!.hidden).to.equal(false);
      field.removeAttribute(attribute);
      const error = await field.updateComplete.then(() => '', (reason: Error) => reason.message);
      expect(error).to.equal('');
      expect(field[property]).to.equal('');
      expect(field.shadowRoot!.querySelector<HTMLElement>(selector)!.hidden).to.equal(true);
      field.setAttribute(attribute, '');
      await field.updateComplete;
      expect(field[property]).to.equal('');
      field.setAttribute(attribute, 'Restored');
      await field.updateComplete;
      expect(field.shadowRoot!.querySelector(selector)!.textContent).to.include('Restored');
    });
  }
});

describe('token input composing keyboard ownership', () => {
  for (const [mode, init] of [
    ['isComposing', { isComposing: true }],
    ['legacy 229', { keyCode: 229 }],
  ] as const) {
    for (const key of ['Enter', ',', 'Tab', 'Backspace']) {
      it(`leaves draft ${key} with ${mode} unconsumed`, async () => {
        const field = await fixture<LyraTokenInput>(html`<lr-token-input .value=${['Existing']}></lr-token-input>`);
        const input = draft(field);
        const changes: string[] = [];
        for (const name of ['lr-token-add-request', 'lr-token-remove-request', 'lr-input', 'lr-change', 'input', 'change']) {
          field.addEventListener(name, () => changes.push(name));
        }
        input.focus();
        const text = key === 'Backspace' ? '' : 'にほん';
        type(input, text);
        const event = press(input, key, init);
        await field.updateComplete;
        expect(field.value).to.deep.equal(['Existing']);
        expect(input.value).to.equal(text);
        expect(event.defaultPrevented).to.equal(false);
        expect(changes).to.deep.equal([]);
        press(input, key);
        await field.updateComplete;
        expect(field.value).to.deep.equal(key === 'Backspace' ? [] : ['Existing', 'にほん']);
      });
    }

    for (const key of ['Enter', 'Escape']) {
      it(`leaves inline editor ${key} with ${mode} open and unconsumed`, async () => {
        const field = await fixture<LyraTokenInput>(html`<lr-token-input editable .value=${['Original']}></lr-token-input>`);
        const label = field.shadowRoot!.querySelector<HTMLElement>('[part~="token-label"]')!;
        label.click();
        await field.updateComplete;
        const input = editInput(field)!;
        expect(field.shadowRoot!.activeElement === input).to.equal(true);
        type(input, 'にほん');
        let changes = 0;
        let bubbled = 0;
        field.addEventListener('lr-token-edit-request', () => changes++);
        field.addEventListener('keydown', () => bubbled++);
        const event = press(input, key, init);
        await field.updateComplete;
        expect(field.value).to.deep.equal(['Original']);
        expect(editInput(field) === input).to.equal(true);
        expect(input.value).to.equal('にほん');
        expect(event.defaultPrevented).to.equal(false);
        expect(bubbled).to.equal(1);
        expect(changes).to.equal(0);
        press(input, key);
        await field.updateComplete;
        expect(editInput(field) === null).to.equal(true);
        expect(field.value).to.deep.equal(key === 'Enter' ? ['にほん'] : ['Original']);
        expect(changes).to.equal(key === 'Enter' ? 1 : 0);
      });
    }
  }
});

describe('token draft external descriptions', () => {
  it('preserves external-first identities and local hints/errors through source changes and reconnect', async () => {
    const wrapper = await fixture<HTMLDivElement>(html`
      <div><span id="token-external">External</span>
        <lr-token-input aria-describedby="token-external missing token-external" hint="Hint" error-text="Error"></lr-token-input>
      </div>
    `);
    const field = wrapper.querySelector('lr-token-input')!;
    const source = wrapper.querySelector('span')!;
    const hint = field.shadowRoot!.querySelector<HTMLElement>('[part="hint"]')!;
    const error = field.shadowRoot!.querySelector<HTMLElement>('[part="error"]')!;
    await waitUntil(() => descriptions(field)[0] === source);
    expect(descriptions(field).map((el) => el.id)).to.deep.equal([source.id, error.id, hint.id]);
    source.textContent = 'Changed';
    expect(descriptions(field)[0]?.textContent).to.equal('Changed');
    const replacement = document.createElement('span');
    replacement.id = source.id;
    replacement.textContent = 'Replacement';
    source.replaceWith(replacement);
    await waitUntil(() => descriptions(field)[0] === replacement);
    replacement.remove();
    await waitUntil(() => descriptions(field).length === 2);
    wrapper.prepend(replacement);
    await waitUntil(() => descriptions(field)[0] === replacement);
    replacement.id = 'renamed-token-description';
    await waitUntil(() => descriptions(field).length === 2);
    field.setAttribute('aria-describedby', replacement.id);
    await waitUntil(() => descriptions(field)[0] === replacement);
    field.hint = '';
    await field.updateComplete;
    await waitUntil(() => descriptions(field).length === 2);
    expect(descriptions(field).map((el) => el.id)).to.deep.equal([replacement.id, error.id]);
    field.removeAttribute('aria-describedby');
    await waitUntil(() => descriptions(field).length === 1);
    field.remove();
    field.setAttribute('aria-describedby', replacement.id);
    wrapper.append(field);
    await waitUntil(() => descriptions(field)[0] === replacement);
  });

  it('follows host shadow-root scope and a newly adopted document', async () => {
    const wrapper = await fixture<HTMLDivElement>(html`<div><iframe></iframe></div>`);
    const scope = document.createElement('div');
    wrapper.append(scope);
    const root = scope.attachShadow({ mode: 'open' });
    root.innerHTML = '<span id="scoped-token-description">Scoped</span><lr-token-input aria-describedby="scoped-token-description"></lr-token-input>';
    const field = root.querySelector('lr-token-input')!;
    await field.updateComplete;
    await waitUntil(() => descriptions(field)[0] === root.querySelector('span'));
    const targetDocument = wrapper.querySelector('iframe')!.contentDocument!;
    const targetDescription = targetDocument.createElement('span');
    targetDescription.id = 'scoped-token-description';
    targetDescription.textContent = 'Adopted';
    targetDocument.body.append(targetDescription, field);
    await waitUntil(() => descriptions(field)[0] === targetDescription);
    expect(descriptions(field).length).to.equal(1);
  });
});

describe('editable token alignment', () => {
  for (const direction of ['ltr', 'rtl']) {
    for (const size of ['s', 'm', 'l']) {
      it(`centers short token text at size ${size} in ${direction}`, async () => {
        const field = await fixture<LyraTokenInput>(html`<lr-token-input editable dir=${direction} size=${size} .value=${['Label']} style="inline-size: 320px"></lr-token-input>`);
        const label = field.shadowRoot!.querySelector<HTMLElement>('[part~="token-label"]')!;
        const remove = field.shadowRoot!.querySelector<HTMLElement>('[part~="remove"]')!;
        const range = document.createRange();
        range.selectNodeContents(label);
        const textRect = range.getBoundingClientRect();
        const labelRect = label.getBoundingClientRect();
        const removeRect = remove.getBoundingClientRect();
        const textCenter = (textRect.top + textRect.bottom) / 2;
        const labelCenter = (labelRect.top + labelRect.bottom) / 2;
        expect(Math.abs(textCenter - labelCenter)).to.be.lessThan(2);
        expect(labelRect.height).to.be.at.least(parseFloat(getComputedStyle(remove).minBlockSize));
        expect(Math.abs((removeRect.top + removeRect.bottom) / 2 - labelCenter)).to.be.lessThan(1);
      });
    }
  }

  it('retains narrow ellipsis, wrapping, and the noneditable default', async () => {
    const wrapper = await fixture<HTMLDivElement>(html`<div style="inline-size: 320px"><lr-token-input editable .value=${['LongUnbrokenToken'.repeat(12), 'Second', 'Third']}></lr-token-input><lr-token-input .value=${['Plain']}></lr-token-input></div>`);
    const field = wrapper.querySelector('lr-token-input')!;
    const label = field.shadowRoot!.querySelector<HTMLElement>('[part~="token-label"]')!;
    expect(getComputedStyle(label).textOverflow).to.equal('ellipsis');
    expect(label.scrollWidth).to.be.greaterThan(label.clientWidth);
    expect(wrapper.scrollWidth).to.be.at.most(wrapper.clientWidth);
    const plain = wrapper.querySelectorAll('lr-token-input')[1]!;
    expect(plain.editable).to.equal(false);
    expect(plain.shadowRoot!.querySelectorAll('[part~="token-label"]').length).to.equal(0);
  });
});

for (const editable of [false, true]) {
  it(`token input marks ${editable ? 'editable ' : ''}remove buttons aria-disabled while readonly but keeps them focusable`, async () => {
    const field = await fixture<LyraTokenInput>(html`<lr-token-input readonly ?editable=${editable} .value=${['alpha']}></lr-token-input>`);
    const remove = () => field.shadowRoot!.querySelector<HTMLButtonElement>('[part~="remove"]')!;
    expect(remove().getAttribute('aria-disabled')).to.equal('true');
    expect(remove().disabled).to.equal(false);
    remove().click();
    expect(field.value).to.deep.equal(['alpha']);
    field.readonly = false;
    await field.updateComplete;
    expect(remove().hasAttribute('aria-disabled')).to.equal(false);
  });
}

it('token input hides forwarded hint, error, start and end slots that carry nothing', async () => {
  const host = document.createElement('div');
  const root = host.attachShadow({ mode: 'open' });
  root.innerHTML = '<lr-token-input><slot name="hint" slot="hint"><i>chrome</i></slot><slot name="error" slot="error"><i>chrome</i></slot><slot name="start" slot="start"><i>chrome</i></slot></lr-token-input>';
  document.body.append(host);
  try {
    const field = root.querySelector('lr-token-input') as LyraTokenInput;
    await field.updateComplete;
    const part = (name: string) => field.shadowRoot!.querySelector<HTMLElement>(`[part="${name}"]`)!;
    await waitUntil(() => part('hint').hidden && part('error').hidden && part('start').hidden);
  } finally {
    host.remove();
  }
});

it('token input reports the previous token list in its change details', async () => {
  const field = await fixture<LyraTokenInput>(html`<lr-token-input .value=${['alpha']}></lr-token-input>`);
  const details: Array<{ value: readonly string[]; previousValue: readonly string[] }> = [];
  field.addEventListener('lr-input', (event) => details.push(event.detail));
  field.addEventListener('lr-change', (event) => details.push(event.detail));
  draft(field).value = 'beta';
  draft(field).dispatchEvent(new InputEvent('input', { bubbles: true, composed: true }));
  press(draft(field), 'Enter');
  expect(details).to.deep.equal([
    { value: ['alpha', 'beta'], previousValue: ['alpha'] },
    { value: ['alpha', 'beta'], previousValue: ['alpha'] },
  ]);
});

describe('token input limits, windowing and inert surfaces', () => {
  it('selects the plural form of the token-count messages from the numeric limit', async () => {
    const over = await fixture<LyraTokenInput>(html`<lr-token-input max-tags="1" .value=${['a', 'b']}></lr-token-input>`);
    expect(over.validationMessage).to.equal('Enter no more than 1 value.');
    const under = await fixture<LyraTokenInput>(html`<lr-token-input min-tags="3" .value=${['a']}></lr-token-input>`);
    expect(under.validationMessage).to.equal('Enter at least 3 values.');
  });

  it('keeps the last token window while a token inside its overlap takes focus', async () => {
    const field = await fixture<LyraTokenInput>(html`<lr-token-input editable max-tokens-visible="3"
      .value=${['t0', 't1', 't2', 't3', 't4']}></lr-token-input>`);
    const labels = () => Array.from(field.shadowRoot!.querySelectorAll<HTMLElement>('[part~="token-label"]'));
    const visible = () => labels().map(node => node.textContent).join();
    const page = (name: string) => field.shadowRoot!.querySelector<HTMLButtonElement>(`[part="${name}-page"]`)!;
    page('next').click();
    await field.updateComplete;
    expect(visible()).to.equal('t2,t3,t4');
    await focusByKeyboard(labels()[0]!);
    await field.updateComplete;
    expect(visible()).to.equal('t2,t3,t4');
    expect(field.shadowRoot!.activeElement?.textContent).to.equal('t2');
    page('previous').click();
    await field.updateComplete;
    expect(visible()).to.equal('t0,t1,t2');
  });

  it('normalizes a negative or fractional visible-token limit', async () => {
    const tokens = Array.from({ length: 250 }, (_, index) => `t${index}`);
    const field = await fixture<LyraTokenInput>(html`<lr-token-input .value=${tokens}></lr-token-input>`);
    const mounted = () => field.shadowRoot!.querySelectorAll('[part~="token"]').length;
    field.maxTokensVisible = -5;
    await field.updateComplete;
    expect([field.maxTokensVisible, mounted()]).to.deep.equal([200, 200]);
    field.maxTokensVisible = 2.7;
    await field.updateComplete;
    expect([field.maxTokensVisible, mounted()]).to.deep.equal([2, 2]);
    field.setAttribute('max-tokens-visible', '-1');
    await field.updateComplete;
    expect([field.maxTokensVisible, mounted()]).to.deep.equal([200, 200]);
  });

  it('keeps focus out of a field disabled in the same task as a clear click', async () => {
    const field = await fixture<LyraTokenInput>(html`<lr-token-input with-clear .value=${['a']}></lr-token-input>`);
    const clear = field.shadowRoot!.querySelector<HTMLButtonElement>('[part="clear-button"]')!;
    field.disabled = true;
    clear.click();
    expect(field.shadowRoot!.activeElement === null).to.equal(true);
    expect(field.value).to.deep.equal(['a']);
  });

  it('leaves an open token editor in place when every clear removal is vetoed', async () => {
    const field = await fixture<LyraTokenInput>(html`<lr-token-input editable with-clear
      .value=${['alpha', 'beta']}></lr-token-input>`);
    field.shadowRoot!.querySelector<HTMLElement>('[part~="token-label"]')!.click();
    await field.updateComplete;
    const editor = editInput(field)!;
    expect(field.shadowRoot!.activeElement === editor).to.equal(true);
    editor.value = 'changed';
    editor.dispatchEvent(new InputEvent('input', { bubbles: true, composed: true }));
    field.addEventListener('lr-token-remove-request', event => event.preventDefault());
    field.shadowRoot!.querySelector<HTMLButtonElement>('[part="clear-button"]')!.click();
    await field.updateComplete;
    await new Promise(resolve => setTimeout(resolve));
    expect(field.shadowRoot!.activeElement === editor).to.equal(true);
    expect(field.value).to.deep.equal(['alpha', 'beta']);
  });

  it('presents readonly token labels and disabled remove actions as inert', async () => {
    const field = await fixture<LyraTokenInput>(html`<lr-token-input readonly editable
      style="--lr-transition-interactive: none" .value=${['alpha']}></lr-token-input>`);
    const label = field.shadowRoot!.querySelector<HTMLElement>('[part~="token-label"]')!;
    expect(label.getAttribute('aria-disabled')).to.equal('true');
    expect(getComputedStyle(label).cursor).to.equal('default');
    try {
      await hoverUntilMatched(label, 'pointer reached the readonly token label');
      await settlePointer();
      expect(getComputedStyle(label).backgroundColor).to.equal('rgba(0, 0, 0, 0)');
    } finally {
      await resetMouse();
    }
    field.readonly = false;
    await field.updateComplete;
    expect(label.getAttribute('aria-disabled')).to.equal('false');
    field.disabled = true;
    await field.updateComplete;
    const remove = field.shadowRoot!.querySelector<HTMLButtonElement>('[part~="remove"]')!;
    expect(remove.disabled).to.equal(true);
    expect(getComputedStyle(remove).cursor).to.equal('default');
  });

  it('floors the inline token editor at the touch font size under a coarse pointer', async () => {
    const field = await fixture<LyraTokenInput>(html`<lr-token-input editable size="s"
      style="font-size: 12px" .value=${['alpha']}></lr-token-input>`);
    field.shadowRoot!.querySelector<HTMLElement>('[part~="token-label"]')!.click();
    await field.updateComplete;
    const editor = editInput(field)!;
    expect(parseFloat(getComputedStyle(editor).fontSize)).to.be.below(16);
    const restore = forceCoarsePointer(field);
    try {
      await new Promise(resolve => requestAnimationFrame(resolve));
      expect(parseFloat(getComputedStyle(editor).fontSize)).to.equal(16);
    } finally {
      restore();
    }
  });

  it('draws token chip edges under forced colors', async () => {
    let active = false;
    try {
      await setForcedColors('active');
      active = matchMedia('(forced-colors: active)').matches;
    } catch {
      active = false;
    }
    try {
      if (!active) return;
      const field = await fixture<LyraTokenInput>(html`<lr-token-input .value=${['alpha']}></lr-token-input>`);
      const token = field.shadowRoot!.querySelector<HTMLElement>('[part~="token"]')!;
      expect(getComputedStyle(token).outlineStyle).to.equal('solid');
    } finally {
      await setForcedColors('none');
    }
  });

  it('ignores blur and stops draft commits once disconnected', async () => {
    const field = await fixture<LyraTokenInput>(html`<lr-token-input></lr-token-input>`);
    const input = draft(field);
    const events: string[] = [];
    for (const name of ['lr-create', 'lr-token-add-request', 'lr-input', 'lr-change', 'blur']) {
      field.addEventListener(name, () => events.push(name));
    }
    field.remove();
    field.inputValue = 'unsaved';
    input.dispatchEvent(new FocusEvent('blur'));
    press(input, 'Enter');
    expect(field.value).to.deep.equal([]);
    expect(events).to.deep.equal([]);

    const multi = await fixture<LyraTokenInput>(html`<lr-token-input></lr-token-input>`);
    const multiEvents: string[] = [];
    multi.addEventListener('lr-create', () => {
      multiEvents.push('lr-create');
      multi.remove();
    });
    multi.addEventListener('lr-token-add-request', () => multiEvents.push('lr-token-add-request'));
    const multiInput = draft(multi);
    multiInput.value = 'one, two';
    multiInput.dispatchEvent(new InputEvent('input', { bubbles: true, composed: true }));
    press(multiInput, 'Enter');
    expect(multiEvents).to.deep.equal(['lr-create']);
    expect(multi.value).to.deep.equal([]);
  });

  it('keeps the default 200-token cap for fractional maxTokensVisible values strictly between 0 and 1', async () => {
    const tokens = Array.from({ length: 250 }, (_, index) => `t${index}`);
    const field = await fixture<LyraTokenInput>(html`<lr-token-input .value=${tokens}></lr-token-input>`);
    const mounted = () => field.shadowRoot!.querySelectorAll('[part~="token"]').length;
    field.maxTokensVisible = 0.5;
    await field.updateComplete;
    expect([field.maxTokensVisible, mounted()]).to.deep.equal([200, 200]);
    field.setAttribute('max-tokens-visible', '0.9');
    await field.updateComplete;
    expect([field.maxTokensVisible, mounted()]).to.deep.equal([200, 200]);
    field.maxTokensVisible = 0;
    await field.updateComplete;
    expect([field.maxTokensVisible, mounted()]).to.deep.equal([0, 250]);
  });

  it('keeps token elements stable during draft typing and updates indices on reused nodes after removal', async () => {
    const field = await fixture<LyraTokenInput>(html`<lr-token-input .value=${['Alpha', 'Bravo', 'Charlie']}></lr-token-input>`);
    const initialNodes = [...field.shadowRoot!.querySelectorAll('[part~="token"]')];
    const input = draft(field);
    input.value = 'typing';
    input.dispatchEvent(new InputEvent('input', { bubbles: true, composed: true }));
    await field.updateComplete;
    const afterTyping = [...field.shadowRoot!.querySelectorAll('[part~="token"]')];
    expect(afterTyping.every((node, index) => node === initialNodes[index])).to.equal(true);

    field.shadowRoot!.querySelector<HTMLButtonElement>('[part~="remove"]')!.click();
    await field.updateComplete;
    expect(field.value).to.deep.equal(['Bravo', 'Charlie']);
    const reusedFirst = field.shadowRoot!.querySelector<HTMLElement>('[part~="token"]')!;
    expect(reusedFirst === initialNodes[1]).to.equal(true);
    reusedFirst.querySelector<HTMLButtonElement>('[part~="remove"]')!.click();
    await field.updateComplete;
    expect(field.value).to.deep.equal(['Charlie']);
  });
});

describe('lr-token-input: shared form-control transition and focus outline', () => {
  const row = (el: Element): HTMLElement =>
    el.shadowRoot!.querySelector<HTMLElement>('[part~="input-wrapper"]')!;

  it('keeps no row transition while the shared token is unset', async () => {
    const el = await fixture<LyraTokenInput>(html`<lr-token-input label="T"></lr-token-input>`);
    expect(getComputedStyle(row(el)).transitionDuration).to.equal('0s');
  });

  it('applies --lr-form-control-transition to the row exactly as lr-input does', async () => {
    const parent = await fixture<HTMLElement>(html`<div style="--lr-form-control-transition: border-color 333ms, box-shadow 333ms">
      <lr-token-input label="T"></lr-token-input><lr-input label="I"></lr-input></div>`);
    const token = getComputedStyle(row(parent.querySelector('lr-token-input')!));
    const input = getComputedStyle(row(parent.querySelector('lr-input')!));
    expect(token.transitionProperty).to.equal('border-color, box-shadow');
    expect(token.transitionDuration).to.equal('0.333s, 0.333s');
    expect([token.transitionProperty, token.transitionDuration]).to.deep.equal([input.transitionProperty, input.transitionDuration]);
  });

  it('stops the transition under reduced motion', async () => {
    const parent = await fixture<HTMLElement>(html`<div style="--lr-form-control-transition: border-color 333ms, box-shadow 333ms">
      <lr-token-input label="T"></lr-token-input></div>`);
    await setReducedMotion('reduce');
    try {
      expect(getComputedStyle(row(parent.querySelector('lr-token-input')!)).transitionDuration).to.equal('0s');
    } finally {
      await setReducedMotion('no-preference');
    }
    expect(getComputedStyle(row(parent.querySelector('lr-token-input')!)).transitionDuration).to.equal('0.333s, 0.333s');
  });

  it('keeps the default focus outline while --lr-form-control-focus-outline is unset', async () => {
    const el = await fixture<LyraTokenInput>(html`<lr-token-input label="T"></lr-token-input>`);
    await focusByKeyboard(draft(el));
    expect(getComputedStyle(row(el)).outlineStyle).to.equal('solid');
    expect(parseFloat(getComputedStyle(row(el)).outlineWidth)).to.be.greaterThan(0);
  });

  it('replaces the focus outline with --lr-form-control-focus-outline, keeping the halo', async () => {
    const el = await fixture<LyraTokenInput>(html`<lr-token-input label="T"
      style="--lr-form-control-focus-outline: 0 solid transparent; --lr-form-control-focus-shadow: 0 0 0 3px rgb(20, 22, 24)"></lr-token-input>`);
    await focusByKeyboard(draft(el));
    expect(getComputedStyle(row(el)).outlineWidth).to.equal('0px');
    expect(getComputedStyle(row(el)).boxShadow).to.contain('rgb(20, 22, 24)');
  });

  it('restores the standard ring under forced colors whatever the outline token says', async () => {
    const el = await fixture<LyraTokenInput>(html`<lr-token-input label="T"
      style="--lr-form-control-focus-outline: none"></lr-token-input>`);
    await setForcedColors('active');
    try {
      await focusByKeyboard(draft(el));
      expect(getComputedStyle(row(el)).outlineStyle).to.equal('solid');
    } finally {
      await setForcedColors('none');
    }
  });

  it('recomputes validity and localized messages synchronously on checkValidity() before render and on same-task changes', async () => {
    const preRender = document.createElement('lr-token-input') as LyraTokenInput;
    preRender.required = true;
    document.body.append(preRender);
    try {
      expect(preRender.checkValidity(), 'pre-render checkValidity sees required').to.equal(false);
      preRender.strings = { tokenInputRequired: 'Add at least one tag.' };
      expect(preRender.checkValidity()).to.equal(false);
      expect(preRender.validationMessage).to.equal('Add at least one tag.');
      preRender.value = ['ok'];
      expect(preRender.checkValidity()).to.equal(true);
    } finally {
      preRender.remove();
    }
  });
});
