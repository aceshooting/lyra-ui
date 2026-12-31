import { expect, fixture, html, waitUntil } from '@open-wc/testing';
import type { TemplateResult } from 'lit';
import { focusByKeyboard } from '../../../test/wtr-focus.js';
import { enterForcedColors, setForcedColors } from '../../../test/wtr-media.js';
import { hoverUntilMatched, resetMouse, sendMouse } from '../../../test/wtr-mouse.js';
import { resolvedColorIn } from '../../../test/shadow-style.js';
import type { LyraElement } from '../../internal/lyra-element.js';
import type { LyraRichTextEditor } from '../lr-rich-text-editor.js';
import type { LyraTimeInput } from '../lr-time-input.js';
import '../lr-emoji-picker.js';
import '../lr-key-value-input.js';
import '../lr-locale-picker.js';
import '../lr-markdown-editor.js';
import '../lr-otp-input.js';
import '../lr-period-picker.js';
import '../lr-phone-input.js';
import '../lr-radio-group.js';
import '../lr-radio.js';
import '../lr-rich-text-editor.js';
import '../lr-rubric-form.js';
import '../lr-time-input.js';

type Control = LyraElement & { reportValidity?(): boolean };
const STILL = '--lr-transition-interactive: none; --lr-transition-fast: 0ms';
const EMOJI = [{ key: 'g', label: 'Group', emojis: [{ emoji: '🧪', name: 'tube', shortcodes: ['tube'] }, { emoji: '🍕', name: 'pizza', shortcodes: ['pizza'] }] }];

async function mount<T extends Control>(template: TemplateResult): Promise<T> {
  const el = await fixture<T>(template);
  await el.updateComplete;
  return el;
}
async function find(el: Control, selector: string): Promise<HTMLElement> {
  await waitUntil(() => el.shadowRoot!.querySelector(selector) !== null, `${el.localName} never rendered ${selector}`);
  return el.shadowRoot!.querySelector<HTMLElement>(selector)!;
}
/** Without the native message: in Firefox it lies over the page and takes the pointer from later tests. */
function reportSilently(el: Control): void {
  el.addEventListener('invalid', (event) => event.preventDefault());
  el.reportValidity!();
}
const css = (element: Element): CSSStyleDeclaration => getComputedStyle(element);
const taskEditor = async (attributes: TemplateResult): Promise<LyraRichTextEditor> => {
  const el = await mount<LyraRichTextEditor>(attributes);
  await el.editorReady;
  await el.updateComplete;
  return el;
};

afterEach(async () => {
  await resetMouse();
});

describe('pointer states', () => {
  it('mixes the hovered and pressed fill of the shown granularity of lr-period-picker from its own fill', async () => {
    const el = await mount(html`<lr-period-picker value="month:2026-11" today="2026-12-01" locale="en-GB"
      style="${STILL}; --lr-period-picker-pressed-bg: rgb(250, 10, 10)"></lr-period-picker>`);
    (await find(el, '[part="trigger"]')).click();
    const button = await find(el, '[part~="granularity-pressed"]');
    const own = [css(button).backgroundColor];
    await hoverUntilMatched(button, 'the granularity was never hovered');
    const hovered = css(button).backgroundColor;
    expect(own).to.not.include(hovered);
    el.style.setProperty('--lr-color-brand-quiet', 'rgb(1, 2, 3)');
    expect(css(button).backgroundColor, 'independent of the resting button fill').to.equal(hovered);
  });

  for (const checked of [false, true]) {
    it(`keeps the invalid edge of a ${checked ? 'checked' : 'unchecked'} lr-radio under the pointer`, async () => {
      const el = await mount<Control & { setCustomValidity(message: string): void }>(html`<lr-radio ?checked=${checked} value="a"
        style="${STILL}; --lr-radio-invalid-border-color: rgb(1, 2, 3); --lr-radio-hover-border-color: rgb(4, 5, 6)">A</lr-radio>`);
      const circle = await find(el, '[part~="circle"]');
      await hoverUntilMatched(await find(el, '[part~="base"]'), 'the radio was never hovered');
      expect(css(circle).borderTopColor, 'valid').to.equal('rgb(4, 5, 6)');
      el.setCustomValidity('Wrong');
      reportSilently(el);
      await el.updateComplete;
      expect(css(circle).borderTopColor, 'invalid').to.equal('rgb(1, 2, 3)');
    });
  }

  it('mixes the pressed fill of a plain lr-locale-picker from the shared hover token', async () => {
    const el = await mount(html`<lr-locale-picker without-flags appearance="plain" .locales=${['en', 'fr']} value="en" style=${STILL}></lr-locale-picker>`);
    const trigger = await find(el, '[part="trigger"]');
    await hoverUntilMatched(trigger, 'the trigger was never hovered');
    await sendMouse({ type: 'down' });
    try {
      await waitUntil(() => trigger.matches(':active'), 'the trigger was never pressed');
      const plain = css(trigger).backgroundColor;
      el.style.setProperty('--lr-icon-button-hover-bg', 'rgb(250, 10, 10)');
      expect(css(trigger).backgroundColor).to.not.equal(plain);
    } finally {
      await sendMouse({ type: 'up' });
    }
  });
});

describe('tokens on a part', () => {
  it('lr-locale-picker paints a plain trigger from its own part', async () => {
    const el = await mount(html`<lr-locale-picker without-flags appearance="plain" .locales=${['en', 'fr']} value="en" style=${STILL}></lr-locale-picker>`);
    const trigger = await find(el, '[part="trigger"]');
    trigger.style.setProperty('--lr-locale-picker-trigger-fill', 'rgb(1, 2, 3)');
    expect(css(trigger).backgroundColor).to.equal('rgb(1, 2, 3)');
  });

  it('lr-radio indents by the size of the circle set on its base', async () => {
    const el = await mount(html`<lr-radio value="a">A</lr-radio>`);
    const base = await find(el, '[part~="base"]');
    const indent = (): string => css(base).getPropertyValue('--_lr-radio-label-indent');
    const before = indent();
    base.style.setProperty('--lr-radio-circle-size', '60px');
    base.style.setProperty('--lr-space-s', '40px');
    expect(indent()).to.not.equal(before);
  });

  it('lr-emoji-picker measures its virtual rows with the item size set on the grid', async () => {
    const el = await mount(html`<lr-emoji-picker .groups=${EMOJI}></lr-emoji-picker>`);
    const row = await find(el, '[data-probe="row"]');
    const before = row.getBoundingClientRect().width;
    (await find(el, '[part="grid"]')).style.setProperty('--lr-emoji-picker-item-size', '90px');
    expect(row.getBoundingClientRect().width).to.be.greaterThan(Math.max(before, 90));
  });
});

describe('layout', () => {
  const rubric = (): TemplateResult => html`<lr-rubric-form skippable label="Review" hint="Help"
    .keys=${[{ key: 'a', label: 'A', type: 'comment' }, { key: 'b', label: 'B', type: 'comment' }]}></lr-rubric-form>`;

  it('lr-rubric-form separates its fields and its label by the documented tokens', async () => {
    const el = await mount(rubric());
    el.style.setProperty('--lr-form-control-label-gap', '17px');
    const fields = await find(el, '[part~="fields"]');
    const label = await find(el, '[part~="aggregate-label"]');
    expect(css(fields).display).to.equal('flex');
    expect(parseFloat(css(fields).rowGap)).to.be.greaterThan(0);
    expect(fields.getBoundingClientRect().top - label.getBoundingClientRect().bottom).to.be.closeTo(17, 0.5);
  });

  it('draws the tick of a task the same way in both directions', async () => {
    const value = '<ul data-type="task-list"><li data-checked="true"><p>Task</p></li></ul>';
    const tick = async (dir: string): Promise<string[]> => {
      const el = await taskEditor(html`<lr-rich-text-editor label="Tasks" task-list dir=${dir} value=${value}></lr-rich-text-editor>`);
      const style = getComputedStyle(await find(el, '.lr-task-checkbox'), '::after');
      return [style.left, style.borderRightWidth, style.borderLeftWidth, style.borderBottomWidth];
    };
    expect(await tick('rtl')).to.deep.equal(await tick('ltr'));
  });
});

describe('dimming of a disabled control', () => {
  const rows: [string, TemplateResult, string][] = [
    ['lr-time-input', html`<lr-time-input disabled with-clear value="10:00"></lr-time-input>`, '[part="expand-button"]'],
    ['lr-key-value-input', html`<lr-key-value-input disabled value='{"A":"1"}'></lr-key-value-input>`, '[part="key-input"]'],
  ];
  for (const [name, template, selector] of rows) {
    it(`${name} is dimmed once`, async () => {
      expect(css(await find(await mount(template), selector)).opacity).to.equal('1');
    });
  }
});

describe('forced colors', () => {
  let active = false;
  before(async () => { active = await enterForcedColors(); });
  after(() => setForcedColors('none'));
  const forced = (title: string, run: () => Promise<void>): void => {
    it(title, async function () {
      if (active) await run();
      else this.skip();
    });
  };

  const disabled: [string, TemplateResult, string, string][] = [
    ['lr-key-value-input', html`<lr-key-value-input disabled value='{"A":"1"}'></lr-key-value-input>`, '[part="base"]', '[part="key-input"]'],
    ['lr-phone-input', html`<lr-phone-input disabled label="Phone"></lr-phone-input>`, '[part="input-wrapper"]', '[part="input"]'],
    ['lr-radio-group', html`<lr-radio-group disabled label="Choice"><lr-radio value="a">A</lr-radio></lr-radio-group>`, '[part~="label"]', '[part~="label"]'],
    ['lr-markdown-editor', html`<lr-markdown-editor disabled label="Text"></lr-markdown-editor>`, '[part~="mode-button-current"]', '[part~="mode-button-current"]'],
    ['lr-radio (button)', html`<lr-radio disabled checked appearance="button" value="a">A</lr-radio>`, '[part~="button"]', '[part~="button"]'],
  ];
  for (const [name, template, frame, text] of disabled) {
    forced(`${name} is GrayText and not dimmed while disabled`, async () => {
      const el = await mount(template);
      const target = await find(el, text);
      const gray = resolvedColorIn(el.shadowRoot!, 'GrayText');
      expect(css(await find(el, frame)).opacity, 'opacity').to.equal('1');
      expect(css(target).color, 'text').to.equal(gray);
      expect(css(target).backgroundColor, 'fill').to.not.equal(gray);
    });
  }

  forced('lr-rich-text-editor greys disabled text and the empty box of a task', async () => {
    const el = await taskEditor(html`<lr-rich-text-editor label="Tasks" disabled task-list
      value='<ul data-type="task-list"><li data-checked="false"><p>Task</p></li></ul>'></lr-rich-text-editor>`);
    const gray = resolvedColorIn(el.shadowRoot!, 'GrayText');
    const content = await find(el, '[part="content"]');
    expect([css(content).opacity, css(content).color]).to.deep.equal(['1', gray]);
    expect(css(await find(el, '.lr-task-checkbox')).borderTopColor).to.equal(gray);
  });

  const pointer: [string, () => Promise<Control>, string][] = [
    ['a task box of lr-rich-text-editor', () => taskEditor(html`<lr-rich-text-editor label="Tasks" task-list
      value='<ul data-type="task-list"><li data-checked="false"><p>Task</p></li></ul>'></lr-rich-text-editor>`), '.lr-task-checkbox'],
    ['the selected emoji of lr-emoji-picker', () => mount(html`<lr-emoji-picker .groups=${EMOJI} value="🧪"></lr-emoji-picker>`), '[part="emoji"][aria-selected="true"]'],
    ['the Skip button of lr-rubric-form', () => mount(html`<lr-rubric-form skippable label="Review" .keys=${[{ key: 'a', label: 'A', type: 'comment' }]}></lr-rubric-form>`), 'button[part="skip"]'],
    ['the current mode of lr-markdown-editor', () => mount(html`<lr-markdown-editor label="Text"></lr-markdown-editor>`), '[part~="mode-button-current"]'],
    ['another mode of lr-markdown-editor', () => mount(html`<lr-markdown-editor label="Text"></lr-markdown-editor>`), '[part~="mode-button"]:not([part~="mode-button-current"])'],
  ];
  for (const [name, make, selector] of pointer) {
    forced(`outlines ${name} on hover and press`, async () => {
      const target = await find(await make(), selector);
      await hoverUntilMatched(target, 'never hovered');
      await waitUntil(() => css(target).outlineStyle === 'solid', 'hover outline');
      await sendMouse({ type: 'down' });
      try {
        await waitUntil(() => css(target).outlineStyle === 'double', 'press outline');
      } finally {
        await resetMouse();
      }
    });
  }

  forced('keeps the focus ring visible on a selected fill', async () => {
    const emoji = await mount(html`<lr-emoji-picker .groups=${EMOJI} value="🧪"></lr-emoji-picker>`);
    const time = await mount<LyraTimeInput>(html`<lr-time-input value="10:00"></lr-time-input>`);
    // The popup takes no focus until it is placed and visible.
    await time.show();
    for (const [el, selector] of [[emoji, '[part="emoji"][aria-selected="true"]'], [time, '[part~="column-item-selected"]']] as const) {
      const target = await find(el, selector);
      await focusByKeyboard(target);
      await waitUntil(() => target.matches(':focus-visible'), `${el.localName} focus`);
      expect(css(target).outlineColor, el.localName).to.equal(resolvedColorIn(el.shadowRoot!, 'HighlightText'));
      expect(css(target).outlineStyle, el.localName).to.not.equal('none');
    }
  });

  forced('lr-otp-input keeps the ring of its active cell inside and apart from the invalid edge', async () => {
    const el = await mount<Control>(html`<lr-otp-input data-lr-theme-scope required label="Code" style="--lr-transition-fast: 0ms"></lr-otp-input>`);
    reportSilently(el);
    el.focus();
    await el.updateComplete;
    const active = await find(el, '[part~="active"]');
    expect(css(active).borderTopColor).to.equal(resolvedColorIn(el.shadowRoot!, 'Highlight'));
    expect(parseFloat(css(active).outlineOffset)).to.be.below(0);
    expect(css(await find(el, '[part~="invalid"]:not([part~="active"])')).borderTopStyle).to.equal('dashed');
  });
});
