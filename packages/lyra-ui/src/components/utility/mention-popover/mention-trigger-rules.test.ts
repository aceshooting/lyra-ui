import { expect, fixture, html } from '@open-wc/testing';
import { focusByKeyboard } from '../../../../test/wtr-focus.js';
import { attachMentionTrigger, type LyraMentionPopover, type LyraMentionTriggerOptions } from '../../lr-mention-popover.js';

const item = (label: string) => ({ suggestionId: label.toLowerCase(), label });
const VARIABLES = { trigger: '{{', closing: '}}', items: [item('region')] };
const COMMANDS = { trigger: '/', wordStart: true, items: [item('run')] };
const PEOPLE = { trigger: '@', wordStart: true, items: [item('Ada')] };

async function setup(options: LyraMentionTriggerOptions | readonly LyraMentionTriggerOptions[]) {
  const host = await fixture<HTMLDivElement>(html`<div><textarea aria-label="Text"></textarea>
    <lr-mention-popover></lr-mention-popover></div>`);
  const field = host.querySelector('textarea')!;
  const popover = host.querySelector<LyraMentionPopover>('lr-mention-popover')!;
  const dispose = attachMentionTrigger(field, popover, options);
  await focusByKeyboard(field);
  /** The list after typing `value`: the query it filters by, or null while it is closed. */
  const type = (value: string) => {
    field.value = value;
    field.setSelectionRange(value.length, value.length);
    field.dispatchEvent(new InputEvent('input', { bubbles: true, composed: true }));
    return popover.open ? popover.query : null;
  };
  const press = async (key: string) => {
    await popover.updateComplete;
    field.dispatchEvent(new KeyboardEvent('keydown', { key, bubbles: true, composed: true, cancelable: true }));
  };
  return { field, popover, dispose, type, press, labels: () => popover.items.map(entry => entry.label) };
}

describe('attachMentionTrigger with several triggers', () => {
  it('opens the nearest trigger with its own candidates and closing text', async () => {
    const { field, dispose, type, press, labels } = await setup([VARIABLES, COMMANDS, PEOPLE]);
    try {
      expect([type('Ask @A'), labels()]).to.deep.equal(['A', ['Ada']]);
      await press('Enter');
      expect(field.value).to.equal('Ask @Ada');
      expect([type('Ask @Ada in {{re'), labels()]).to.deep.equal(['re', ['region']]);
      await press('Enter');
      expect(field.value).to.equal('Ask @Ada in {{region}}');
      expect([type('Ask @Ada in {{region}} /'), labels()]).to.deep.equal(['', ['run']]);
    } finally { dispose(); }
  });

  it('prefers the longer of two triggers that end at the same place', async () => {
    const { field, dispose, type, press } = await setup([{ trigger: '[', closing: ']', items: [item('Alba')] }, { trigger: '[[', closing: ']]', items: [item('Alba')] }]);
    try {
      expect(type('See [[Al')).to.equal('Al');
      await press('Enter');
      expect(field.value).to.equal('See [[Alba]]');
      expect(type('See [Al')).to.equal('Al');
      await press('Enter');
      expect(field.value).to.equal('See [Alba]');
    } finally { dispose(); }
  });

  it('keeps a word-start trigger closed inside links, paths and addresses', async () => {
    const { dispose, type } = await setup([COMMANDS, PEOPLE]);
    try {
      for (const text of ['https://', 'src/app', '/usr/bin', 'ada@example', 'v1.2/', '\u{1F600}x@']) expect(type(text), text).to.equal(null);
      for (const text of ['/', 'a\n/', '(@', '\u201C@', '"/', '\u4F60\u597D@', '\u3001@', '\u0E2A\u0E27\u0E31\u0E2A\u0E14\u0E35@']) expect(type(text), text).to.equal('');
    } finally { dispose(); }
  });

  it('asks a candidate function each time its trigger opens the list', async () => {
    let asked = 0;
    const { popover, dispose, type, press, labels } = await setup([{ trigger: '@', items: () => { asked++; return [item('Loading')]; } }, COMMANDS]);
    try {
      expect(asked).to.equal(0);
      type('@');
      popover.items = [item('Ada')];
      type('@A');
      expect([asked, labels()]).to.deep.equal([1, ['Ada']]);
      type('@A /');
      expect(labels()).to.deep.equal(['run']);
      type('@A');
      expect([asked, labels()]).to.deep.equal([2, ['Loading']]);
      await press('Escape');
      expect(popover.open).to.equal(false);
      type('@Ad');
      expect(asked).to.equal(3);
    } finally { dispose(); }
  });

  it('keeps a single trigger open inside a word and leaves candidates the host replaced', async () => {
    const { popover, dispose, type, labels } = await setup({ trigger: '@', items: [item('Ada')] });
    try {
      expect(labels()).to.deep.equal(['Ada']);
      popover.items = [item('Grace')];
      expect([type('ada@g'), labels()]).to.deep.equal(['g', ['Grace']]);
      type('');
      expect([type('@'), labels()]).to.deep.equal(['', ['Grace']]);
      expect(() => attachMentionTrigger(document.createElement('textarea'), popover, [PEOPLE, { trigger: '' }])).to.throw(TypeError);
    } finally { dispose(); }
  });

  it('rejects non-string triggers, ignores non-string closing/terminators, and fails closed when items() throws', async () => {
    const field = document.createElement('textarea');
    const host = await fixture<HTMLDivElement>(html`<div><lr-mention-popover></lr-mention-popover></div>`);
    const popover = host.querySelector<LyraMentionPopover>('lr-mention-popover')!;
    expect(() =>
      attachMentionTrigger(field, popover, [{ trigger: 1 as unknown as string }]),
    ).to.throw(TypeError);
    expect(() =>
      attachMentionTrigger(field, popover, [{ trigger: null as unknown as string }]),
    ).to.throw(TypeError);

    let observedQuery: string | undefined;
    let shouldThrow = false;
    let activePopover: LyraMentionPopover | undefined;
    const { popover: setupPopover, dispose, type } = await setup([
      {
        trigger: '@',
        closing: null as unknown as string,
        terminators: 'not-an-array' as unknown as string[],
        items: () => {
          observedQuery = activePopover?.query;
          if (shouldThrow) throw new Error('provider failed');
          return [item('Ada')];
        },
      },
      COMMANDS,
    ]);
    activePopover = setupPopover;
    try {
      expect(type('@ad')).to.equal('ad');
      expect(observedQuery).to.equal('ad');
      expect(type('@ad /ru')).to.equal('ru');
      shouldThrow = true;
      expect(type('@x')).to.equal(null);
    } finally {
      dispose();
    }
  });

  it('does not reopen a word-start trigger on a text surface at the lookbehind boundary', async () => {
    const host = await fixture<HTMLDivElement>(html`<div>
      <div id="surface" tabindex="0"></div>
      <lr-mention-popover></lr-mention-popover>
    </div>`);
    // 'user@' + 511 'a's puts '@' inside a word right at the 512-character lookbehind edge.
    const text = 'user@' + 'a'.repeat(511);
    const surface = Object.assign(host.querySelector<HTMLDivElement>('#surface')!, {
      value: text,
      textBeforeCaret(max: number) {
        return text.slice(-max);
      },
      caretRect() {
        return DOMRect.fromRect({ x: 10, y: 10, width: 0, height: 16 });
      },
      replaceBeforeCaret() {
        return true;
      },
    });
    const popover = host.querySelector<LyraMentionPopover>('lr-mention-popover')!;
    const dispose = attachMentionTrigger(surface, popover, [PEOPLE]);
    try {
      surface.focus();
      surface.dispatchEvent(new InputEvent('input', { bubbles: true, composed: true }));
      expect(popover.open).to.equal(false);
    } finally {
      dispose();
    }
  });
});
