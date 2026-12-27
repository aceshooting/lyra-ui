import { expect, waitUntil } from '@open-wc/testing';
import { sendKeys } from '@web/test-runner-commands';
import '../../lr-emoji-picker.js';
import type { LyraEmojiPicker, EmojiPickerGroup } from '../../lr-emoji-picker.js';
import { loadEmojiDataOutcome } from './emoji-data-loader.js';
import { hoverUntilMatched, resetMouse, sendMouse } from '../../../../test/wtr-mouse.js';
import { focusByKeyboard } from '../../../../test/wtr-focus.js';
import { enterForcedColors, setForcedColors } from '../../../../test/wtr-media.js';

type Loader = () => Promise<EmojiPickerGroup[] | null>;

const groups: EmojiPickerGroup[] = [
  { key: 'smileys', label: 'Smileys', emojis: [
    { emoji: '😀', name: 'grinning face' },
    { emoji: '😂', name: 'face with tears of joy' },
  ] },
];

const created: Element[] = [];
afterEach(async () => {
  await resetMouse();
  for (const node of created.splice(0)) node.remove();
});

function deepActive(): Element | null {
  let active = document.activeElement;
  while (active?.shadowRoot?.activeElement) active = active.shadowRoot.activeElement;
  return active;
}

async function mount(
  loader: Loader | (() => never) = () => Promise.resolve(null),
  configure?: (el: LyraEmojiPicker) => void,
  parent: Element = document.body,
): Promise<LyraEmojiPicker> {
  const el = document.createElement('lr-emoji-picker') as LyraEmojiPicker;
  (el as unknown as { loadGroups: unknown }).loadGroups = loader;
  configure?.(el);
  created.push(el);
  parent.append(el);
  await el.updateComplete;
  return el;
}

const part = (el: LyraEmojiPicker, name: string): HTMLElement | null =>
  el.shadowRoot!.querySelector<HTMLElement>(`[part~="${name}"]`);

describe('<lr-emoji-picker> group labels', () => {
  it('labels blank-labelled consumer groups by key, never through a built-in or inherited lookup', async () => {
    const el = await mount(undefined, (picker) => {
      picker.groups = ['toString', 'constructor', '0'].map((key, index) => ({
        key,
        label: '   ',
        emojis: [{ emoji: ['😀', '😂', '🐶'][index]!, name: `emoji ${index}` }],
      }));
    });
    const labels = [...el.shadowRoot!.querySelectorAll('[part="group-label"]')].map((label) => label.textContent?.trim());
    expect(labels).to.deep.equal(['Group toString', 'Group constructor', 'Group 0']);
  });
});

describe('<lr-emoji-picker> hostile group input', () => {
  it('admits a proxied group list whose length getter throws without throwing from the setter', async () => {
    const el = await mount();
    const hostile = new Proxy([...groups], {
      get(target, property, receiver) {
        if (property === 'length') throw new Error('hostile length');
        return Reflect.get(target, property, receiver);
      },
    });
    expect(() => { el.groups = hostile; }).not.to.throw();
    expect(el.groups).to.deep.equal([]);
  });

  it('copies shortcodes without invoking an array subclass species constructor', async () => {
    let speciesCalls = 0;
    class HostileArray<T> extends Array<T> {
      static override get [Symbol.species](): ArrayConstructor {
        speciesCalls += 1;
        return Array;
      }
    }
    const shortcodes = HostileArray.from(['grin', 'smile']) as unknown as string[];
    speciesCalls = 0;
    const el = await mount(undefined, (picker) => {
      picker.groups = [{ key: 'a', label: 'A', emojis: [{ emoji: '😀', name: 'grinning', shortcodes }] }];
    });
    expect(speciesCalls).to.equal(0);
    const copied = el.groups[0]!.emojis[0]!.shortcodes!;
    expect(Array.isArray(copied) && Object.getPrototypeOf(copied) === Array.prototype).to.equal(true);
    expect([...copied]).to.deep.equal(['grin', 'smile']);
  });
});

describe('emoji data loader hostile and oversized modules', () => {
  it('adapts a bare array even when reading its default member throws', async () => {
    const entries = [{ emoji: '😀', annotation: 'grinning face', group: 0 }];
    const raw = new Proxy(entries, {
      get(target, property, receiver) {
        if (property === 'default') throw new Error('hostile default');
        return Reflect.get(target, property, receiver);
      },
    });
    const outcome = await loadEmojiDataOutcome('en', () => Promise.resolve(raw));
    expect(Array.isArray(outcome)).to.equal(true);
    expect((outcome as EmojiPickerGroup[])[0]!.emojis.map((item) => item.emoji)).to.deep.equal(['😀']);
  });

  it('bounds groups, emojis and shortcodes while leaving the overflow detectable', async () => {
    const shortcodes = Array.from({ length: 500 }, (_, index) => `code${index}`);
    const entries = Array.from({ length: 30_000 }, (_, index) => ({
      emoji: `e${index}`,
      annotation: `emoji ${index}`,
      group: index % 70,
      shortcodes,
    }));
    const outcome = await loadEmojiDataOutcome('en', () => Promise.resolve(entries)) as EmojiPickerGroup[];
    const total = outcome.reduce((sum, group) => sum + group.emojis.length, 0);
    expect(outcome.length).to.be.at.most(65);
    expect(outcome.length).to.be.above(64);
    expect(total).to.be.at.most(20_001);
    expect(total).to.be.above(20_000);
    expect(Math.max(...outcome.flatMap((group) => group.emojis.map((item) => item.shortcodes?.length ?? 0)))).to.equal(65);
  });
});

describe('<lr-emoji-picker> built-in load failures', () => {
  it('shows the failure surface when the loader rejects or throws synchronously', async () => {
    const rejected = await mount(() => Promise.reject(new Error('network')));
    await waitUntil(() => part(rejected, 'load-error') !== null, 'a rejected load never reached the failure surface');
    expect(part(rejected, 'load-retry')).to.not.equal(null);
    const thrown = await mount(() => { throw new Error('sync'); });
    await waitUntil(() => part(thrown, 'load-error') !== null, 'a throwing loader never reached the failure surface');
  });

  it('keeps keyboard focus in the picker when Retry unmounts itself', async () => {
    const el = await mount(() => Promise.resolve(null));
    await waitUntil(() => part(el, 'load-retry') !== null, 'no retry control after a failed load');
    (el as unknown as { loadGroups: Loader }).loadGroups = () => new Promise(() => {});
    const retry = part(el, 'load-retry')!;
    await focusByKeyboard(retry);
    expect(deepActive() === retry).to.equal(true);
    await sendKeys({ press: 'Enter' });
    await el.updateComplete;
    expect(part(el, 'load-retry') === null).to.equal(true);
    expect(deepActive() === part(el, 'search')).to.equal(true);
  });
});

describe('<lr-emoji-picker> interaction state', () => {
  it('keeps aria-invalid in step with :state(user-invalid) when focus moves within the picker', async () => {
    const el = await mount(undefined, (picker) => {
      picker.groups = groups;
      picker.required = true;
    });
    await focusByKeyboard(part(el, 'search')!);
    const emoji = el.shadowRoot!.querySelector<HTMLButtonElement>('[part~="emoji"]')!;
    emoji.focus();
    await el.updateComplete;
    expect(el.shadowRoot!.activeElement === emoji).to.equal(true);
    expect(el.matches(':state(user-invalid)')).to.equal(false);
    expect(part(el, 'grid')!.getAttribute('aria-invalid')).to.equal('false');
  });

  it('reports aria-invalid once a user pick leaves a custom error in place', async () => {
    const el = await mount(undefined, (picker) => {
      picker.groups = groups;
    });
    el.setCustomValidity('Not allowed');
    el.shadowRoot!.querySelector<HTMLButtonElement>('[part~="emoji"]')!.click();
    await el.updateComplete;
    expect(el.matches(':state(user-invalid)')).to.equal(true);
    expect(part(el, 'grid')!.getAttribute('aria-invalid')).to.equal('true');
  });
});

describe('<lr-emoji-picker> label spacing', () => {
  const gapBetween = (el: LyraEmojiPicker): number =>
    Math.round(part(el, 'base')!.getBoundingClientRect().top - part(el, 'form-control-label')!.getBoundingClientRect().bottom);

  it('spaces a top label by --lr-form-control-label-gap, defaulting to the control gap', async () => {
    const el = await mount(undefined, (picker) => {
      picker.groups = groups;
      picker.label = 'Reaction';
      picker.style.setProperty('--lr-emoji-picker-control-gap', '3px');
    });
    expect(gapBetween(el)).to.equal(3);
    el.style.setProperty('--lr-form-control-label-gap', '17px');
    expect(gapBetween(el)).to.equal(17);
  });

  it('does not stack the control gap on the label gap in a collapsed start row', async () => {
    const wrapper = document.createElement('div');
    wrapper.style.inlineSize = '180px';
    created.push(wrapper);
    document.body.append(wrapper);
    const el = await mount(undefined, (picker) => {
      picker.groups = groups;
      picker.label = 'Reaction';
      picker.labelPlacement = 'start';
      picker.style.setProperty('--lr-emoji-picker-control-gap', '5px');
      picker.style.setProperty('--lr-form-control-label-gap', '11px');
    }, wrapper);
    expect(gapBetween(el)).to.equal(11);
  });
});

describe('<lr-emoji-picker> pressed and forced-colors states', () => {
  it('draws the pressed emoji outline inside its own cell', async () => {
    const el = await mount(undefined, (picker) => { picker.groups = groups; });
    const emoji = el.shadowRoot!.querySelectorAll<HTMLButtonElement>('[part~="emoji"]')[1]!;
    await hoverUntilMatched(emoji, 'the emoji never matched :hover');
    try {
      await sendMouse({ type: 'down', button: 'left' });
      await waitUntil(() => getComputedStyle(emoji).outlineStyle === 'double', 'the emoji never showed its pressed outline');
      const style = getComputedStyle(emoji);
      expect(parseFloat(style.outlineWidth)).to.be.above(0);
      expect(parseFloat(style.outlineOffset)).to.be.at.most(-parseFloat(style.outlineWidth));
    } finally {
      await sendMouse({ type: 'up', button: 'left' });
    }
  });

  it('keeps the emoji press outline visible in forced colors', async function () {
    if (!(await enterForcedColors())) this.skip();
    try {
      const el = await mount(undefined, (picker) => { picker.groups = groups; });
      const button = el.shadowRoot!.querySelectorAll<HTMLButtonElement>('[part~="emoji"]')[1]!;
      button.style.transition = 'none';
      await hoverUntilMatched(button, 'button not hovered');
      await sendMouse({ type: 'down' });
      await waitUntil(() => getComputedStyle(button).outlineStyle === 'double');
      const style = getComputedStyle(button);
      expect(style.outlineColor).to.not.equal(style.backgroundColor);
      await sendMouse({ type: 'up' });
    } finally {
      await resetMouse();
      await setForcedColors('none');
    }
  });

  it('outlines a hovered retry button under forced colors', async function () {
    try { await setForcedColors('active'); } catch { this.skip(); }
    try {
      if (!matchMedia('(forced-colors: active)').matches) this.skip();
      const el = await mount(() => Promise.resolve(null));
      await waitUntil(() => part(el, 'load-retry') !== null, 'no retry control after a failed load');
      const retry = part(el, 'load-retry')!;
      expect(getComputedStyle(retry).outlineStyle, 'resting').to.equal('none');
      await hoverUntilMatched(retry, 'the retry button never matched :hover');
      expect(getComputedStyle(retry).outlineStyle, 'hovered').to.not.equal('none');
    } finally {
      await setForcedColors('none');
    }
  });
});

describe('emoji data loader scan limit', () => {
  const entry = { emoji: '😀', annotation: 'grinning face', group: 0 };
  it('stops scanning a huge sparse module', async () => {
    let reads = 0;
    const raw = new Proxy([entry], {
      get(target, property, receiver) {
        if (property === 'length') return 1_000_000;
        if (typeof property === 'string' && /^\d+$/.test(property)) reads++;
        return Reflect.get(target, property, receiver);
      },
    });
    const outcome = await loadEmojiDataOutcome('en', () => Promise.resolve(raw)) as EmojiPickerGroup[];
    expect(outcome.flatMap((group) => group.emojis.map((item) => item.emoji))).to.deep.equal(['😀']);
    expect(reads).to.be.below(200_000);
  });
});
