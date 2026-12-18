import { focusByKeyboard } from '../../../../test/wtr-focus.js';
import { fixture, expect, html } from '@open-wc/testing';
import '../../lr-code-editor.js';
import type { LyraCodeEditor } from '../../lr-code-editor.js';

it('leaves composing Tab with the input method without replacing selected code', async () => {
  const el = await fixture<LyraCodeEditor>(html`<lr-code-editor value="example"></lr-code-editor>`);
  const textarea = el.shadowRoot!.querySelector('textarea')!;
  await focusByKeyboard(textarea);
  textarea.setSelectionRange(1, 4);
  let inputs = 0;
  el.addEventListener('lr-input', () => { inputs++; });

  for (const composing of [{ isComposing: true }, { keyCode: 229 }]) {
    const tab = new KeyboardEvent('keydown', {
      key: 'Tab', bubbles: true, cancelable: true, ...composing,
    });
    textarea.dispatchEvent(tab);
    expect(tab.defaultPrevented).to.equal(false);
    expect(textarea.value).to.equal('example');
    expect(el.value).to.equal('example');
    expect([textarea.selectionStart, textarea.selectionEnd]).to.deep.equal([1, 4]);
  }
  expect(inputs).to.equal(0);
});

it('renders line numbers and inserts spaces for Tab', async () => {
  const el = (await fixture(
    html`<lr-code-editor
      value="one
two"
      tab-size="2"
    ></lr-code-editor>`,
  )) as LyraCodeEditor;
  expect(
    el.shadowRoot!.querySelectorAll('[part="gutter"] .gutter-line'),
  ).to.have.length(2);
  const textarea = el.shadowRoot!.querySelector('textarea')!;
  textarea.focus();
  textarea.setSelectionRange(0, 0);
  textarea.dispatchEvent(
    new KeyboardEvent('keydown', {
      key: 'Tab',
      bubbles: true,
      cancelable: true,
    }),
  );
  expect(el.value).to.contain('  one');
});

// A non-finite tab width must fall back before String.repeat() can throw on Infinity
// or silently insert nothing for NaN. Finite widths clamp to the nearest bound.
it('never throws RangeError from an Infinity/NaN/negative tabSize, and clamps it into a safe [1, 16] range', async () => {
  const el = (await fixture(
    html`<lr-code-editor value="one"></lr-code-editor>`,
  )) as LyraCodeEditor;
  const textarea = el.shadowRoot!.querySelector('textarea')!;
  const pressTab = () => {
    textarea.focus();
    textarea.setSelectionRange(0, 0);
    textarea.dispatchEvent(
      new KeyboardEvent('keydown', {
        key: 'Tab',
        bubbles: true,
        cancelable: true,
      }),
    );
  };

  el.tabSize = Infinity;
  await el.updateComplete;
  expect(pressTab).to.not.throw(RangeError);
  expect(el.tabSize).to.equal(2); // non-finite input falls back to the default, not left as Infinity

  el.value = 'one';
  el.tabSize = NaN;
  expect(el.tabSize).to.equal(2); // falls back to the documented default, not NaN
  await el.updateComplete;
  expect(pressTab).to.not.throw();
  expect(el.value).to.contain('  one'); // still indents (unlike raw NaN, silently a no-op insert)

  el.value = 'one';
  el.tabSize = -5;
  expect(el.tabSize).to.be.at.least(1); // out-of-range but finite -- clamped to the lower bound

  await el.updateComplete;
  expect(pressTab).to.not.throw();

  el.value = 'one';
  el.tabSize = 999;
  expect(el.tabSize).to.equal(16); // out-of-range but finite -- clamped to the upper bound
  await el.updateComplete;
  expect(pressTab).to.not.throw();
  expect(el.value.startsWith(' '.repeat(16))).to.be.true;
});

// `--lr-code-editor-tab-size` used to be inert: the stylesheet read it on the `textarea` part, but
// `render()` also wrote an inline `tab-size:${this.tabSize}` on that very element, and an inline
// declaration always beats a rule. The documented precedence is now: an explicitly assigned
// `tabSize` wins over everything, otherwise a host-level token override wins, otherwise the `:host`
// default of `2`.
describe('tab width precedence', () => {
  const computedTabSize = (el: LyraCodeEditor): string =>
    getComputedStyle(el.shadowRoot!.querySelector('textarea')!).tabSize;
  const pressTab = (el: LyraCodeEditor): void => {
    const textarea = el.shadowRoot!.querySelector('textarea')!;
    textarea.focus();
    textarea.setSelectionRange(0, 0);
    textarea.dispatchEvent(
      new KeyboardEvent('keydown', {
        key: 'Tab',
        bubbles: true,
        cancelable: true,
      }),
    );
  };

  it('falls back to the token default when neither tabSize nor the token is set', async () => {
    const el = (await fixture(
      html`<lr-code-editor value="one"></lr-code-editor>`,
    )) as LyraCodeEditor;
    expect(computedTabSize(el)).to.equal('2');
    pressTab(el);
    expect(el.value).to.equal('  one');
  });

  it('honours a host-level --lr-code-editor-tab-size override while tabSize is untouched', async () => {
    const el = (await fixture(
      html`<lr-code-editor
        value="one"
        style="--lr-code-editor-tab-size: 8"
      ></lr-code-editor>`,
    )) as LyraCodeEditor;
    expect(computedTabSize(el)).to.equal('8');
    pressTab(el);
    expect(el.value).to.equal(`${' '.repeat(8)}one`);
  });

  it('keeps an explicitly set tabSize winning over a host-level token override', async () => {
    const el = (await fixture(
      html`<lr-code-editor
        value="one"
        tab-size="4"
        style="--lr-code-editor-tab-size: 8"
      ></lr-code-editor>`,
    )) as LyraCodeEditor;
    expect(computedTabSize(el)).to.equal('4');
    pressTab(el);
    expect(el.value).to.equal('    one');

    const assigned = (await fixture(
      html`<lr-code-editor
        value="one"
        style="--lr-code-editor-tab-size: 8"
      ></lr-code-editor>`,
    )) as LyraCodeEditor;
    assigned.tabSize = 3;
    await assigned.updateComplete;
    expect(computedTabSize(assigned)).to.equal('3');
    pressTab(assigned);
    expect(assigned.value).to.equal('   one');
  });

  // A length-valued token is a purely visual metric for rendering literal tab characters; it must
  // not be reinterpreted as a count of spaces for the Tab key.
  it('ignores a length-valued token for the indent unit but still renders it', async () => {
    const el = (await fixture(
      html`<lr-code-editor
        value="one"
        style="--lr-code-editor-tab-size: 40px"
      ></lr-code-editor>`,
    )) as LyraCodeEditor;
    expect(computedTabSize(el)).to.equal('40px');
    pressTab(el);
    expect(el.value).to.equal('  one');
  });

  it('hands control back to the token when the tab-size attribute is removed', async () => {
    const el = (await fixture(
      html`<lr-code-editor
        value="one"
        tab-size="4"
        style="--lr-code-editor-tab-size: 8"
      ></lr-code-editor>`,
    )) as LyraCodeEditor;
    expect(computedTabSize(el)).to.equal('4');
    el.removeAttribute('tab-size');
    await el.updateComplete;
    expect(computedTabSize(el)).to.equal('8');
    pressTab(el);
    expect(el.value).to.equal(`${' '.repeat(8)}one`);
  });

  // Out-of-range token values go through the same [1, 16] sanitisation as the property.
  it('clamps an out-of-range token before using it as the indent unit', async () => {
    const el = (await fixture(
      html`<lr-code-editor
        value="one"
        style="--lr-code-editor-tab-size: 999"
      ></lr-code-editor>`,
    )) as LyraCodeEditor;
    pressTab(el);
    expect(el.value).to.equal(`${' '.repeat(16)}one`);
  });
});

// Keyboard-trap coverage (WCAG 2.1.2): a synthetic KeyboardEvent is untrusted, so the browser
// never performs real focus traversal for it — the observable contract is that the component
// leaves the event un-defaultPrevented (letting a real browser traverse) and inserts nothing.
it('lets Shift+Tab perform native reverse focus traversal instead of inserting spaces', async () => {
  const el = (await fixture(
    html`<lr-code-editor value="one"></lr-code-editor>`,
  )) as LyraCodeEditor;
  const textarea = el.shadowRoot!.querySelector('textarea')!;
  textarea.focus();
  textarea.setSelectionRange(0, 0);
  const shiftTab = new KeyboardEvent('keydown', {
    key: 'Tab',
    shiftKey: true,
    bubbles: true,
    cancelable: true,
  });
  textarea.dispatchEvent(shiftTab);
  expect(shiftTab.defaultPrevented).to.be.false;
  expect(el.value).to.equal('one');
});

it('releases the next Tab for native forward focus traversal after Escape', async () => {
  const el = (await fixture(
    html`<lr-code-editor value="one"></lr-code-editor>`,
  )) as LyraCodeEditor;
  const textarea = el.shadowRoot!.querySelector('textarea')!;
  textarea.focus();
  textarea.setSelectionRange(0, 0);
  textarea.dispatchEvent(
    new KeyboardEvent('keydown', {
      key: 'Escape',
      bubbles: true,
      cancelable: true,
    }),
  );
  const tab = new KeyboardEvent('keydown', {
    key: 'Tab',
    bubbles: true,
    cancelable: true,
  });
  textarea.dispatchEvent(tab);
  expect(tab.defaultPrevented).to.be.false;
  expect(el.value).to.equal('one');
});

it('ignores a Tab keydown while disabled or readonly instead of inserting spaces', async () => {
  const disabledEl = (await fixture(
    html`<lr-code-editor value="one" disabled></lr-code-editor>`,
  )) as LyraCodeEditor;
  const disabledTextarea = disabledEl.shadowRoot!.querySelector('textarea')!;
  disabledTextarea.setSelectionRange(0, 0);
  disabledTextarea.dispatchEvent(
    new KeyboardEvent('keydown', {
      key: 'Tab',
      bubbles: true,
      cancelable: true,
    }),
  );
  expect(disabledEl.value).to.equal('one');

  const readonlyEl = (await fixture(
    html`<lr-code-editor value="one" readonly></lr-code-editor>`,
  )) as LyraCodeEditor;
  const readonlyTextarea = readonlyEl.shadowRoot!.querySelector('textarea')!;
  readonlyTextarea.focus();
  readonlyTextarea.setSelectionRange(0, 0);
  readonlyTextarea.dispatchEvent(
    new KeyboardEvent('keydown', {
      key: 'Tab',
      bubbles: true,
      cancelable: true,
    }),
  );
  expect(readonlyEl.value).to.equal('one');
});

it('re-arms Tab indentation after the Escape bypass is cancelled by typing or by leaving the editor', async () => {
  const el = (await fixture(
    html`<lr-code-editor value="one" tab-size="2"></lr-code-editor>`,
  )) as LyraCodeEditor;
  const textarea = el.shadowRoot!.querySelector('textarea')!;
  const pressTab = () => {
    textarea.setSelectionRange(0, 0);
    textarea.dispatchEvent(
      new KeyboardEvent('keydown', {
        key: 'Tab',
        bubbles: true,
        cancelable: true,
      }),
    );
  };
  textarea.focus();

  // Any non-Tab keypress after Escape means the user resumed editing: Tab indents again.
  textarea.dispatchEvent(
    new KeyboardEvent('keydown', {
      key: 'Escape',
      bubbles: true,
      cancelable: true,
    }),
  );
  textarea.dispatchEvent(
    new KeyboardEvent('keydown', { key: 'a', bubbles: true, cancelable: true }),
  );
  pressTab();
  expect(el.value).to.equal('  one');

  // Leaving the editor (blur) also clears the bypass, so a refocused editor indents on Tab.
  el.value = 'one';
  await el.updateComplete;
  textarea.dispatchEvent(
    new KeyboardEvent('keydown', {
      key: 'Escape',
      bubbles: true,
      cancelable: true,
    }),
  );
  textarea.dispatchEvent(new FocusEvent('blur', { bubbles: true }));
  textarea.focus();
  pressTab();
  expect(el.value).to.equal('  one');
});

it('keeps the declared default for a blank numeric attribute instead of coercing it to 0', async () => {
  const el = await fixture(html`<lr-code-editor tab-size=""></lr-code-editor>`);
  const props = el as unknown as Record<string, unknown>;
  expect(['tabSize'].map((key) => props[key])).to.deep.equal([2]);
});
