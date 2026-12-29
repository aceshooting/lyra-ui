import { expect, fixture, html, oneEvent, waitUntil } from '@open-wc/testing';
import { sendKeys } from '@web/test-runner-commands';
import { nextFrame } from '../../../../test/frames.js';
import { focusByKeyboard } from '../../../../test/wtr-focus.js';
import { attachMentionTrigger, type LyraMentionPopover, type LyraMentionTriggerOptions } from '../../lr-mention-popover.js';

const INPUT = { suggestionId: 'input', label: 'input' };
const VARIABLES = { trigger: '{{', closing: '}}', items: [INPUT] };

async function setup(options: LyraMentionTriggerOptions | readonly LyraMentionTriggerOptions[], single = false) {
  const host = await fixture<HTMLDivElement>(html`<div>
    ${single ? html`<input aria-label="Text">` : html`<textarea aria-label="Text"></textarea>`}
    <button>Elsewhere</button><lr-mention-popover></lr-mention-popover></div>`);
  const field = host.querySelector<HTMLInputElement | HTMLTextAreaElement>('input, textarea')!;
  const popover = host.querySelector<LyraMentionPopover>('lr-mention-popover')!;
  const dispose = attachMentionTrigger(field, popover, options);
  await focusByKeyboard(field);
  /** Puts `text` in the field with the caret at `|`, or at its end, and reports whether the list opened. */
  const type = (text: string): boolean => {
    const at = text.indexOf('|');
    field.value = text.replace('|', '');
    const caret = at < 0 ? text.length : at;
    field.setSelectionRange(caret, caret);
    field.dispatchEvent(new InputEvent('input', { bubbles: true, composed: true }));
    return popover.open;
  };
  const press = async (key: string): Promise<boolean> => {
    await popover.updateComplete;
    return !field.dispatchEvent(new KeyboardEvent('keydown', { key, bubbles: true, composed: true, cancelable: true }));
  };
  /** The field's text with its caret as `|`. */
  const state = (): string => `${field.value.slice(0, field.selectionStart!)}|${field.value.slice(field.selectionStart!)}`;
  const complete = async (text: string): Promise<string> => {
    type(text);
    await press('Enter');
    return state();
  };
  return { host, field, popover, dispose, type, press, state, complete };
}

describe('attachMentionTrigger completion', () => {
  for (const single of [false, true]) {
    it(`reuses closing text after the caret of ${single ? 'an input' : 'a textarea'}, in one undo step`, async () => {
      const { field, dispose, state, complete } = await setup(VARIABLES, single);
      try {
        expect(await complete('a {{inp|}} b')).to.equal('a {{input}}| b');
        expect(field.ownerDocument.execCommand('undo')).to.equal(true);
        expect(state().replace('|', '')).to.equal('a {{inp}} b');
        expect(await complete('{{|}}')).to.equal('{{input}}|');
        expect(await complete('{{inp|}}}}')).to.equal('{{input}}|}}');
        // Part of a closing token may belong to the text around it, so it is never consumed.
        expect(await complete('{"a": {{inp|}')).to.equal('{"a": {{input}}|}');
        expect(await complete('{{inp| }}')).to.equal('{{input}}| }}');
        expect(await complete('{{inp|')).to.equal('{{input}}|');
        field.maxLength = 9;
        expect(await complete('{{inp|}}')).to.equal('{{input}}|');
      } finally { dispose(); }
    });
  }

  it('inserts an item\'s own text, and replaces the trigger only where the item asks for it', async () => {
    const { field, popover, dispose, complete } = await setup([
      { ...VARIABLES, items: [
        { suggestionId: 'a', label: 'Workflow input', insertText: 'input' },
        { suggestionId: 'b', label: 'Literal', insertText: 'plain', replaceTrigger: true },
        { suggestionId: 'c', label: 'Label', replaceTrigger: true },
        { suggestionId: 'd', label: 'Bad', insertText: 7 as unknown as string },
      ] },
      { trigger: '/', items: [
        { suggestionId: 'run', label: 'run', insertText: '', replaceTrigger: true },
        { suggestionId: 'noop', label: 'noop', insertText: '' },
      ] },
    ]);
    try {
      expect(await complete('{{work|}}')).to.equal('{{input}}|');
      expect(await complete('x {{lit|}} y')).to.equal('x plain| y');
      expect(await complete('x {{lab| y')).to.equal('x Label| y');
      expect(await complete('{{bad')).to.equal('{{Bad}}|');
      expect(await complete('a /ru| b')).to.equal('a | b');
      expect(field.ownerDocument.execCommand('undo')).to.equal(true);
      expect(field.value).to.equal('a /ru b');
      popover.items = [{ suggestionId: 'noop', label: 'noop', insertText: '' }];
      expect(await complete('a /|')).to.equal('a /|');
    } finally { dispose(); }
  });

  it('keeps the select event cancelable and its detail unchanged', async () => {
    const item = { suggestionId: 'a', label: 'Workflow input', insertText: 'input', replaceTrigger: true };
    const { popover, dispose, type, press, state } = await setup({ ...VARIABLES, requireMatches: true, items: [item] });
    try {
      type('{{w|}}');
      popover.addEventListener('lr-mention-select', event => event.preventDefault(), { once: true });
      const selected = oneEvent(popover, 'lr-mention-select');
      await press('Enter');
      const event = await selected;
      expect(event.cancelable).to.equal(true);
      expect(event.detail).to.deep.equal({ suggestionId: 'a', index: 0, label: 'Workflow input' });
      expect(state()).to.equal('{{w|}}');
      await popover.updateComplete;
      expect(popover.open).to.equal(false);
    } finally { dispose(); }
  });
});

describe('attachMentionTrigger requireMatches', () => {
  it('shows the empty message without it, and stays closed with it', async () => {
    const plain = await setup(VARIABLES);
    try { expect(plain.type('{{zzz')).to.equal(true); } finally { plain.dispose(); }

    const { popover, dispose, type, press } = await setup({ ...VARIABLES, requireMatches: true });
    try {
      expect([type('{{zzz'), type('{{in'), type('{{inx')]).to.deep.equal([false, true, false]);
      expect(await press('Enter')).to.equal(false);
      expect(await press('Escape')).to.equal(false);
      expect(type('{{in')).to.equal(true);
      await popover.updateComplete;
      popover.items = [];
      await popover.updateComplete;
      expect(popover.open).to.equal(false);
    } finally { dispose(); }
  });

  it('opens when matching items arrive later, unless the session ended or was dismissed', async () => {
    let asked = 0;
    const { host, field, popover, dispose, type, press, state } = await setup({
      ...VARIABLES, requireMatches: true, items: () => { asked++; return []; },
    });
    const arrive = async (): Promise<boolean> => {
      popover.items = [INPUT];
      await popover.updateComplete;
      return popover.open;
    };
    try {
      expect([type('{{'), type('{{i'), type('{{in')]).to.deep.equal([false, false, false]);
      expect(asked).to.equal(1);
      popover.items = [{ suggestionId: 'x', label: 'other' }];
      await popover.updateComplete;
      expect(popover.open).to.equal(false);
      expect(await arrive()).to.equal(true);
      await expect(popover).to.be.accessible();
      await press('Escape');
      expect(await arrive()).to.equal(false);
      popover.requestUpdate();
      await popover.updateComplete;
      expect(popover.open).to.equal(false);

      type('');
      type('{{in');
      expect(asked).to.equal(2);
      field.dispatchEvent(new CompositionEvent('compositionstart', { bubbles: true }));
      expect(await arrive()).to.equal(false);
      field.dispatchEvent(new CompositionEvent('compositionend', { bubbles: true }));
      expect(asked).to.equal(3);
      expect(popover.open).to.equal(false);
      field.setSelectionRange(0, 0);
      expect(await arrive()).to.equal(false);

      type('');
      type('{{in');
      await focusByKeyboard(host.querySelector('button')!);
      expect(await arrive()).to.equal(false);
      await focusByKeyboard(field);
      type('');
      type('{{in');
      expect(await arrive()).to.equal(true);
      await press('Enter');
      expect(state()).to.equal('{{input}}|');
    } finally { dispose(); }
  });

  for (const away of ['window', 'field']) {
    it(`asks for fresh candidates after leaving the ${away} with a pending match`, async () => {
      let asked = 0;
      const { host, field, popover, dispose, type, press, state } = await setup({
        ...VARIABLES, requireMatches: true, items: () => ++asked === 1 ? [] : [INPUT],
      });
      const view = field.ownerDocument.defaultView!;
      try {
        expect(type('{{in')).to.equal(false);
        if (away === 'window') view.dispatchEvent(new Event('blur'));
        else await focusByKeyboard(host.querySelector('button')!);
        popover.items = [INPUT];
        await popover.updateComplete;
        expect(popover.open, 'late results while away').to.equal(false);
        if (away === 'window') view.dispatchEvent(new Event('focus'));
        else await focusByKeyboard(field);
        expect(field.ownerDocument.activeElement === field, 'field has focus').to.equal(true);
        expect(state(), 'caret still in the trigger').to.equal('{{in|');
        expect(asked, 'fresh candidates on return').to.equal(2);
        expect(type('{{inp')).to.equal(true);
        expect(asked, 'same session').to.equal(2);
        await press('Escape');
        view.dispatchEvent(new Event('blur'));
        view.dispatchEvent(new Event('focus'));
        expect(asked, 'dismissed').to.equal(2);
        expect(popover.open).to.equal(false);
      } finally { dispose(); }
    });
  }

  it('starts a new session even when focus leaves and returns in the same task', async () => {
    let asked = 0;
    const { host, field, dispose, type } = await setup({
      ...VARIABLES, requireMatches: true, items: () => { asked++; return []; },
    });
    const dialog = host.appendChild(document.createElement('dialog'));
    const other = dialog.appendChild(document.createElement('input'));
    other.setAttribute('aria-label', 'Other field');
    try {
      type('{{in');
      dialog.showModal();
      expect(field.ownerDocument.activeElement === other).to.equal(true);
      dialog.close();
      expect(field.ownerDocument.activeElement === field).to.equal(true);
      type('{{inp');
      expect(asked).to.equal(2);
    } finally { dispose(); }
  });

  it('returns focus to the field when the last match goes while the list has focus', async () => {
    const { field, popover, dispose, type, press } = await setup({ ...VARIABLES, requireMatches: true });
    try {
      type('{{in');
      await press('ArrowDown');
      await waitUntil(() => !!popover.shadowRoot!.activeElement, 'an option has focus');
      popover.items = [];
      await popover.updateComplete;
      expect(popover.open).to.equal(false);
      expect(field.ownerDocument.activeElement === field).to.equal(true);
    } finally { dispose(); }
  });

  it('handles the first arrow on a single-line input before the new query renders', async () => {
    const { field, popover, dispose, type } = await setup({
      ...VARIABLES, requireMatches: true, items: [INPUT, { suggestionId: 'index', label: 'index' }],
    }, true);
    try {
      expect(type('{{in')).to.equal(true);
      field.dispatchEvent(new KeyboardEvent('keydown', { key: 'ArrowDown', bubbles: true, composed: true, cancelable: true }));
      await popover.updateComplete;
      expect(popover.activeDescendantId).to.equal(popover.listboxId + '-opt-1');
    } finally { dispose(); }
  });

  it('moves focus from a textarea into the list with the arrow keys and completes from there', async () => {
    const ITEMS = [INPUT, { suggestionId: 'invoice', label: 'invoice' }, { suggestionId: 'index', label: 'index' }];
    const { field, popover, dispose, type, state } = await setup({ ...VARIABLES, requireMatches: true, items: ITEMS });
    const focused = () => popover.shadowRoot!.activeElement?.textContent?.trim() ?? '';
    try {
      type('{{in');
      // Both the key and an equivalent refresh arrive before the first list render.
      const down = new KeyboardEvent('keydown', { key: 'ArrowDown', bubbles: true, composed: true, cancelable: true });
      field.dispatchEvent(down);
      expect(down.defaultPrevented).to.equal(true);
      popover.items = ITEMS.map(item => ({ ...item }));
      await popover.updateComplete;
      expect(popover.activeDescendantId).to.equal(popover.listboxId + '-opt-1');
      await waitUntil(() => focused() === 'invoice', 'the second option has focus');
      await sendKeys({ press: 'ArrowDown' });
      await waitUntil(() => focused() === 'index', 'the third option has focus');
      await sendKeys({ press: 'Enter' });
      expect(state()).to.equal('{{index}}|');
      expect(field.ownerDocument.activeElement === field).to.equal(true);

      type('{{in');
      await popover.updateComplete;
      field.dispatchEvent(new KeyboardEvent('keydown', { key: 'ArrowDown', bubbles: true, composed: true, cancelable: true }));
      // Closed and opened again in the same task: the pending move belongs to the old session.
      popover.open = false;
      popover.open = true;
      await popover.updateComplete;
      await nextFrame();
      expect(focused()).to.equal('');
      expect(field.ownerDocument.activeElement === field).to.equal(true);
    } finally { dispose(); }
  });

  it('opens a text surface late and leaves one without textAfterCaret() on the two-sided default', async () => {
    const host = await fixture<HTMLDivElement>(html`<div><div tabindex="0"></div><lr-mention-popover></lr-mention-popover></div>`);
    const popover = host.querySelector<LyraMentionPopover>('lr-mention-popover')!;
    const edits: unknown[] = [];
    const surface = Object.assign(host.querySelector<HTMLDivElement>('div')!, {
      value: '',
      textBeforeCaret: (max: number) => '{{in'.slice(-max),
      caretRect: () => DOMRect.fromRect({ x: 10, y: 10, width: 0, height: 16 }),
      replaceBeforeCaret: (...edit: unknown[]) => edits.push(edit) > 0,
    });
    let asked = 0;
    const dispose = attachMentionTrigger(surface, popover, {
      ...VARIABLES, requireMatches: true, items: () => ++asked === 1 ? [] : [INPUT],
    });
    try {
      await focusByKeyboard(surface);
      surface.dispatchEvent(new InputEvent('input', { bubbles: true, composed: true }));
      expect(popover.open).to.equal(false);
      popover.items = [INPUT];
      await popover.updateComplete;
      expect(popover.open).to.equal(true);
      window.dispatchEvent(new Event('blur'));
      expect(popover.open).to.equal(false);
      surface.dispatchEvent(new Event('lr-selection-change'));
      window.dispatchEvent(new Event('focus'));
      expect(asked).to.equal(2);
      expect(popover.open).to.equal(true);
      surface.dispatchEvent(new KeyboardEvent('keydown', { key: 'Enter', bubbles: true, composed: true, cancelable: true }));
      expect(edits).to.deep.equal([[2, 'input}}', 0]]);
      dispose();
      window.dispatchEvent(new Event('blur'));
      window.dispatchEvent(new Event('focus'));
      expect(asked).to.equal(2);
    } finally { dispose(); }
  });
});

describe('attachMentionTrigger escape', () => {
  it('leaves an escaped trigger closed and a doubled escape working', async () => {
    const { dispose, type } = await setup({ ...VARIABLES, escape: '\\' });
    try {
      const open = ['{{', 'a\\ {{', '\\\\{{', '\\\\\\\\{{in', '\\{{{{', '\\{{x}} {{'];
      const closed = ['\\{{', 'a \\{{in', '\\\\\\{{', '\\{{{'];
      for (const text of open) expect(type(text), text).to.equal(true);
      for (const text of closed) expect(type(text), text).to.equal(false);
    } finally { dispose(); }

    const plain = await setup({ ...VARIABLES, escape: 5 as unknown as string });
    try { expect(plain.type('\\{{')).to.equal(true); } finally { plain.dispose(); }
  });

  it('treats any escape before the trigger as one when doubling has no meaning', async () => {
    const { dispose, type } = await setup({ ...VARIABLES, escape: '\\', escapeDoubling: false });
    try {
      for (const text of ['\\{{', '\\\\{{', 'a \\\\\\{{in', '\\{{{']) expect(type(text), text).to.equal(false);
      for (const text of ['{{', '\\ {{', 'a{{in']) expect(type(text), text).to.equal(true);
    } finally { dispose(); }
  });

  it('covers a shorter trigger inside an escaped one and accepts the trigger as its own escape', async () => {
    const { dispose, type } = await setup([
      { trigger: '[[', escape: '\\', items: [INPUT] }, { trigger: '[', items: [INPUT] }, { trigger: '@', escape: '@', items: [INPUT] },
    ]);
    try {
      expect(['\\[[', '[', '[[', '@', '@@', '@@@'].map(type)).to.deep.equal([false, true, true, true, false, true]);
    } finally { dispose(); }
  });
});
