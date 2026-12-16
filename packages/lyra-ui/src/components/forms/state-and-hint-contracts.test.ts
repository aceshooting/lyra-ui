import { expect, fixture, html, waitUntil } from '@open-wc/testing';
import { focusByKeyboard } from '../../../test/wtr-focus.js';
import { enterForcedColors, setForcedColors } from '../../../test/wtr-media.js';
import { hoverUntilMatched, resetMouse, sendMouse, settlePointer } from '../../../test/wtr-mouse.js';
import type { LyraButton } from './button/button.class.js';
import type { LyraColorPicker } from './color-picker/color-picker.class.js';
import type { LyraCombobox } from './combobox/combobox.class.js';
import type { LyraDatePicker } from './date-picker/date-picker.class.js';
import type { LyraEmojiPicker } from './emoji-picker/emoji-picker.class.js';
import type { LyraRecurrenceInput } from './input/recurrence-input.class.js';
import type { LyraLocalePicker } from './locale-picker/locale-picker.class.js';
import type { LyraPeriodPicker } from './period-picker/period-picker.class.js';
import type { LyraSelect } from './select/select.class.js';
import '../lr-button.js';
import '../lr-color-picker.js';
import '../lr-combobox.js';
import '../lr-date-picker.js';
import '../lr-emoji-picker.js';
import '../lr-locale-picker.js';
import '../lr-option.js';
import '../lr-period-picker.js';
import '../lr-recurrence-input.js';
import '../lr-select.js';
import '../lr-markdown-editor.js';
import { expectDevWarning } from '../../../test/expected-dev-warnings.js';

const GROUPS = [{ key: 'faces', label: 'Faces', emojis: [{ emoji: '😀', name: 'grin' }, { emoji: '😎', name: 'cool' }] }];

function part<T extends HTMLElement>(host: Element, name: string): T {
  return host.shadowRoot!.querySelector<T>(`[part~="${name}"]`)!;
}

/** Runs `check` under forced colours where the engine can emulate them. */
async function inForcedColors(check: () => Promise<void>): Promise<void> {
  if (!(await enterForcedColors())) return;
  try {
    await check();
  } finally {
    await setForcedColors('none');
  }
}

describe('reduced motion scope', () => {
  it('drops the button press scale', async () => {
    const wrap = await fixture(html`<div style="--_lr-motion-transform: none"><lr-button>Save</lr-button></div>`);
    const button = wrap.querySelector<LyraButton>('lr-button')!;
    await button.updateComplete;
    const base = part(button, 'base');
    try {
      await hoverUntilMatched(base, 'the button never matched :hover');
      await sendMouse({ type: 'down' });
      await waitUntil(() => base.matches(':active'), 'the button never matched :active');
      // The pressed transform must stay off: give the press two frames to apply one first.
      await settlePointer();
      expect(getComputedStyle(base).transform).to.equal('none');
    } finally {
      await sendMouse({ type: 'up' });
      await resetMouse();
    }
  });
});

describe('forced colours keep the focus ring', () => {
  it('on a hovered period-picker trigger', async () => {
    const picker = await fixture<LyraPeriodPicker>(html`<lr-period-picker></lr-period-picker>`);
    const trigger = part(picker, 'trigger');
    await inForcedColors(async () => {
      try {
        await focusByKeyboard(trigger);
        const ring = getComputedStyle(trigger).outlineWidth;
        await hoverUntilMatched(trigger, 'the trigger never matched :hover');
        expect(getComputedStyle(trigger).outlineStyle).to.equal('solid');
        expect(getComputedStyle(trigger).outlineWidth).to.equal(ring);
      } finally {
        await resetMouse();
      }
    });
  });

  it('on a selected and active emoji', async () => {
    const picker = await fixture<LyraEmojiPicker>(html`<lr-emoji-picker .groups=${GROUPS} value="😀"></lr-emoji-picker>`);
    await waitUntil(() => part(picker, 'emoji'));
    const [selected, other] = [...picker.shadowRoot!.querySelectorAll<HTMLElement>('[part~="emoji"]')];
    await inForcedColors(async () => {
      other!.tabIndex = 0;
      await focusByKeyboard(other!);
      const ring = getComputedStyle(other!).outlineWidth;
      selected!.tabIndex = 0;
      selected!.setAttribute('data-active', '');
      await focusByKeyboard(selected!);
      const style = getComputedStyle(selected!);
      expect(style.outlineStyle).to.equal('solid');
      expect(style.outlineWidth).to.equal(ring);
      expect(style.backgroundColor, 'selection keeps its fill').to.not.equal(getComputedStyle(other!).backgroundColor);
    });
  });
});

describe('pointer paint transitions', () => {
  const eased = (element: Element, property: string, pseudo?: string) => {
    const style = getComputedStyle(element, pseudo);
    return style.transitionProperty.split(', ').includes(property) && style.transitionDuration.split(', ').every((value) => value !== '0s');
  };

  it('ease the option rows of select and combobox, and the combobox clear button', async () => {
    const select = await fixture<LyraSelect>(html`<lr-select open><lr-option value="a">A</lr-option></lr-select>`);
    await waitUntil(() => part(select, 'option'));
    expect(eased(part(select, 'option'), 'background-color'), 'select option').to.equal(true);
    const combobox = await fixture<LyraCombobox>(html`<lr-combobox open clearable value="a"><lr-option value="a">A</lr-option></lr-combobox>`);
    await waitUntil(() => part(combobox, 'option') && part(combobox, 'clear-button'));
    expect(eased(part(combobox, 'option'), 'background-color'), 'combobox option').to.equal(true);
    expect(eased(part(combobox, 'clear-button'), 'background-color'), 'clear button').to.equal(true);
  });

  it('ease the colour slider edge', async () => {
    const picker = await fixture<LyraColorPicker>(html`<lr-color-picker inline></lr-color-picker>`);
    const slider = part(picker, 'slider');
    expect(eased(slider, 'outline-color')).to.equal(true);
    expect(eased(slider, 'box-shadow', '::before')).to.equal(true);
  });
});

describe('native select options', () => {
  it('take the themed surface and text colours', async () => {
    const wrap = await fixture(html`<div data-lr-theme-scope style="--lr-color-surface: rgb(1, 2, 3); --lr-color-text: rgb(250, 251, 252)">
      <lr-date-picker caption-layout="dropdown"></lr-date-picker>
      <lr-recurrence-input label="Schedule" with-presets></lr-recurrence-input>
    </div>`);
    const date = wrap.querySelector<LyraDatePicker>('lr-date-picker')!;
    const recurrence = wrap.querySelector<LyraRecurrenceInput>('lr-recurrence-input')!;
    await Promise.all([date.updateComplete, recurrence.updateComplete]);
    for (const option of [
      ...['month-select', 'year-select'].map((name) => part(date, name).querySelector('option')!),
      part(recurrence, 'presets').querySelector('option')!,
    ]) {
      const style = getComputedStyle(option);
      expect(style.backgroundColor).to.equal('rgb(1, 2, 3)');
      expect(style.color).to.equal('rgb(250, 251, 252)');
    }
  });
});

describe('barred emoji picker', () => {
  it('keeps a custom error to itself while disabled or in a disabled fieldset', async () => {
    const fieldset = await fixture<HTMLFieldSetElement>(html`<fieldset><lr-emoji-picker .groups=${GROUPS}></lr-emoji-picker></fieldset>`);
    const picker = fieldset.querySelector<LyraEmojiPicker>('lr-emoji-picker')!;
    await picker.updateComplete;
    const invalid = () => picker.shadowRoot!.querySelector('[aria-invalid="true"]') !== null;
    picker.setCustomValidity('bad');
    picker.reportValidity();
    picker.requestUpdate();
    await picker.updateComplete;
    expect(invalid(), 'reported').to.equal(true);
    picker.disabled = true;
    await picker.updateComplete;
    expect(invalid(), 'disabled').to.equal(false);
    picker.disabled = false;
    await picker.updateComplete;
    expect(invalid(), 'enabled again').to.equal(true);
    fieldset.disabled = true;
    await waitUntil(() => !invalid(), 'a disabled fieldset left aria-invalid on');
  });
});

describe('editing hints', () => {
  it('turn autocorrect and spelling off on code and emoji search fields', async () => {
    const color = await fixture<LyraColorPicker>(html`<lr-color-picker inline></lr-color-picker>`);
    expect(part(color, 'input').getAttribute('autocorrect')).to.equal('off');
    const emoji = await fixture<LyraEmojiPicker>(html`<lr-emoji-picker .groups=${GROUPS}></lr-emoji-picker>`);
    const search = emoji.shadowRoot!.querySelector('input[type="search"]')!;
    expect(search.getAttribute('autocorrect')).to.equal('off');
    expect(search.getAttribute('spellcheck')).to.equal('false');
  });

  it('read the autocorrect vocabulary in the locale picker and stay absent until set', async () => {
    const picker = await fixture<LyraLocalePicker>(html`<lr-locale-picker searchable open without-flags .locales=${['en', 'fr']}></lr-locale-picker>`);
    const hint = () => picker.input!.getAttribute('autocorrect');
    expect(hint()).to.equal(null);
    (picker as { autocorrect: boolean | string }).autocorrect = 'off';
    await picker.updateComplete;
    expect(picker.autocorrect).to.equal(false);
    expect(hint()).to.equal('off');
    picker.setAttribute('autocorrect', 'on');
    await picker.updateComplete;
    expect(hint()).to.equal('on');
    picker.removeAttribute('autocorrect');
    await picker.updateComplete;
    expect(hint()).to.equal(null);
  });
});

/** Mounts server markup and records `read()` after every DOM change, from before the first update. */
async function hydrationSequence(markup: string, read: (host: Element) => string | null): Promise<{ host: Element; seen: string[] }> {
  // Server markup without the hydration support is re-rendered; that is what these fixtures model.
  expectDevWarning('lyra-hydration:unpatched');
  const wrap = await fixture<HTMLDivElement>(html`<div></div>`);
  wrap.setHTMLUnsafe(markup);
  const host = wrap.firstElementChild!;
  const seen: string[] = [];
  const record = () => {
    const value = read(host);
    if (value !== null && seen.at(-1) !== value) seen.push(value);
  };
  const observer = new MutationObserver(record);
  observer.observe(host.shadowRoot!, { subtree: true, childList: true, characterData: true, attributes: true });
  (host as unknown as { __stop: () => void }).__stop = () => observer.disconnect();
  return { host, seen };
}

describe('hydrating clock reads', () => {
  it('lr-date-picker renders the server day first, then its own', async () => {
    const { host, seen } = await hydrationSequence(
      '<lr-date-picker><template shadowrootmode="open"><div part="base date-picker" data-server-today="2001-02-15"></div></template></lr-date-picker>',
      (el) => el.shadowRoot!.querySelector('[part~="day-today"]')?.getAttribute('data-date') ?? null);
    try {
      await waitUntil(() => seen.length >= 2, `today showed only ${JSON.stringify(seen)}`);
    } finally {
      (host as unknown as { __stop: () => void }).__stop();
    }
    expect(seen[0]).to.equal('2001-02-15');
    expect(seen[1]).to.not.equal('2001-02-15');
  });

  it('lr-recurrence-input repeats the server preview first, then its own', async () => {
    const { host, seen } = await hydrationSequence(
      '<lr-recurrence-input label="Schedule" value="0 9 * * MON" preview-count="1" time-zone="UTC"><template shadowrootmode="open"><ol part="preview"><li><time datetime="2001-01-01T09:00:00.000Z">x</time></li></ol></template></lr-recurrence-input>',
      (el) => el.shadowRoot!.querySelector('[part="preview"] time')?.getAttribute('datetime') ?? null);
    try {
      await waitUntil(() => seen.length >= 2, `the preview showed only ${JSON.stringify(seen)}`);
    } finally {
      (host as unknown as { __stop: () => void }).__stop();
    }
    expect(seen[0]).to.equal('2001-01-01T09:00:00.000Z');
  });
});

describe('hydrating platform reads', () => {
  it('lr-markdown-editor names Control shortcuts first and switches to the platform after hydration', async () => {
    const view = navigator as Navigator & { userAgentData?: unknown };
    const saved = ['platform', 'userAgentData'].map((name) => [name, Object.getOwnPropertyDescriptor(view, name)] as const);
    Object.defineProperty(view, 'platform', { configurable: true, value: 'MacIntel' });
    Object.defineProperty(view, 'userAgentData', { configurable: true, value: { platform: 'macOS' } });
    try {
      const { host, seen } = await hydrationSequence(
        '<lr-markdown-editor label="Notes"><template shadowrootmode="open"></template></lr-markdown-editor>',
        (el) => el.shadowRoot!.querySelector('[data-action="bold"]')?.getAttribute('aria-keyshortcuts') ?? null);
      try {
        await waitUntil(() => seen.some((keys) => keys.startsWith('Meta')), `the shortcut showed only ${JSON.stringify(seen)}`);
      } finally {
        (host as unknown as { __stop: () => void }).__stop();
      }
      expect(seen[0]).to.match(/^Control/);
    } finally {
      for (const [name, descriptor] of saved) {
        if (descriptor) Object.defineProperty(view, name, descriptor);
        else Reflect.deleteProperty(view, name);
      }
    }
  });
});

describe('format toolbar under RTL', () => {
  it('lr-markdown-editor mirrors the glyph part of directional actions only', async () => {
    const el = await fixture<HTMLElement & { updateComplete: Promise<boolean> }>(
      html`<lr-markdown-editor dir="rtl" label="Notes" actions="bold quote bulleted-list"></lr-markdown-editor>`);
    await el.updateComplete;
    const glyph = (action: string) => el.shadowRoot!.querySelector(`[data-action="${action}"] [part~="toolbar-icon"]`);
    for (const action of ['bold', 'quote', 'bulleted-list']) expect(glyph(action) !== null, action).to.equal(true);
    expect(getComputedStyle(glyph('quote')!).transform).to.equal('matrix(-1, 0, 0, 1, 0, 0)');
    expect(getComputedStyle(glyph('bulleted-list')!).transform).to.equal('matrix(-1, 0, 0, 1, 0, 0)');
    expect(getComputedStyle(glyph('bold')!).transform).to.equal('none');
  });
});
