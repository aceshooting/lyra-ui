import { expect, fixture, html, oneEvent, waitUntil } from '@open-wc/testing';
import { sendKeys, setViewport } from '@web/test-runner-commands';
import { collectionTruncationWarningKey } from '../../../internal/collection-snapshot.js';
import { expectDevWarning } from '../../../../test/expected-dev-warnings.js';
import { twoFrames as nextFrame } from '../../../../test/frames.js';
import { focusByKeyboard } from '../../../../test/wtr-focus.js';
import { enterForcedColors, setForcedColors } from '../../../../test/wtr-media.js';
import type { LyraTooltip } from '../../overlays/overlay/tooltip.class.js';
import type { LyraVirtualList } from '../../layout/virtual-list/virtual-list.class.js';
import type { LyraChatViewport } from '../chat-viewport/chat-viewport.class.js';
import type { LyraTranscriptMinimap, TranscriptMinimapItem } from './transcript-minimap.class.js';
import '../../lr-chat-viewport.js';
import '../../lr-virtual-list.js';
import '../../lr-transcript-minimap.js';

const itemsOf = (count: number): TranscriptMinimapItem[] => Array.from({ length: count }, (_, index) => ({
  id: `t${index}`, title: `Turn ${index}`, snippet: `Text of turn ${index}`, role: index % 2 ? 'assistant' : 'user',
}));

interface Setup { minimap: LyraTranscriptMinimap; viewport: LyraChatViewport; scroll: HTMLElement }

const setUp = async (count = 20, items = itemsOf(count), height = 200): Promise<Setup> => {
  const root = await fixture<HTMLElement>(html`
    <div style=${`display:flex;block-size:${height}px;inline-size:300px`}>
      <lr-chat-viewport id="chat" style="flex:1;min-inline-size:0;--lr-chat-viewport-padding:0" follow="false">
        ${Array.from({ length: count }, (_, index) => html`<div style="block-size:50px;flex:none">${index}</div>`)}
      </lr-chat-viewport>
      <lr-transcript-minimap for="chat" show-on-touch .items=${items}></lr-transcript-minimap>
    </div>`);
  const viewport = root.querySelector('lr-chat-viewport') as LyraChatViewport;
  const minimap = root.querySelector('lr-transcript-minimap') as LyraTranscriptMinimap;
  await waitUntil(() => items.length === 0 || (minimap.shadowRoot!.querySelector('[part~="mark-in-view"]') && ticks(minimap).length > 0));
  return { minimap, viewport, scroll: viewport.shadowRoot!.querySelector<HTMLElement>('[part="scroll"]')! };
};

const ticks = (el: LyraTranscriptMinimap): HTMLButtonElement[] => [...el.shadowRoot!.querySelectorAll<HTMLButtonElement>('[part="tick"]')];
const inView = (el: LyraTranscriptMinimap): number[] =>
  ticks(el).flatMap((tick, index) => tick.querySelector('[part~="mark-in-view"]') ? [index] : []);
const current = (el: LyraTranscriptMinimap): number[] =>
  ticks(el).flatMap((tick, index) => tick.getAttribute('aria-current') === 'true' ? [index] : []);
const stops = (el: LyraTranscriptMinimap): number[] => ticks(el).flatMap((tick, index) => tick.tabIndex === 0 ? [index] : []);
const tooltip = (el: LyraTranscriptMinimap): LyraTooltip => el.shadowRoot!.querySelector('lr-tooltip') as LyraTooltip;
const preview = (el: LyraTranscriptMinimap): string => el.shadowRoot!.querySelector('[part="preview"]')?.textContent ?? '';

describe('<lr-transcript-minimap>', () => {
  it('has one mark for each turn and follows what the viewport shows', async () => {
    const { minimap, scroll } = await setUp();
    expect(ticks(minimap).length).to.equal(20);
    expect(minimap.shadowRoot!.querySelectorAll('[part~="mark-user"]').length).to.equal(10);
    expect([inView(minimap), current(minimap), stops(minimap)]).to.deep.equal([[0, 1, 2, 3], [0], [0]]);
    scroll.scrollTop = 500;
    await waitUntil(() => current(minimap)[0] === 10);
    expect([inView(minimap), stops(minimap)]).to.deep.equal([[10, 11, 12, 13], [10]]);
    expect(minimap.shadowRoot!.querySelector('[part="base"]')!.getAttribute('aria-label')).to.equal('Navigation');
    minimap.strings = { navigation: 'Navigieren' };
    await minimap.updateComplete;
    expect(minimap.shadowRoot!.querySelector('[part="base"]')!.getAttribute('aria-label')).to.equal('Navigieren');
    minimap.label = 'Turns';
    await minimap.updateComplete;
    expect(minimap.shadowRoot!.querySelector('[part="base"]')!.getAttribute('aria-label')).to.equal('Turns');
    await expect(minimap).to.be.accessible();
  });

  it('counts the rows of the viewport where a turn has several', async () => {
    const { minimap, viewport, scroll } = await setUp(20, itemsOf(4).map((item, index) => ({ ...item, index: index * 5 })));
    expect(inView(minimap)).to.deep.equal([0]);
    scroll.scrollTop = 200;
    await waitUntil(() => inView(minimap).length === 2);
    expect(inView(minimap)).to.deep.equal([0, 1]);
    ticks(minimap)[3]!.click();
    await waitUntil(() => scroll.scrollTop === 750);
    expect(viewport.follow).to.equal(false);
  });

  for (const action of ['redirect', 'clear', 'remove'] as const) {
    it(`abandons a scroll after a select listener changes the target (${action})`, async () => {
      const { minimap, viewport } = await setUp();
      const rows: unknown[] = [];
      viewport.scrollToMessage = target => { rows.push(target); return true; };
      minimap.addEventListener('lr-turn-select', () => {
        if (action === 'redirect') minimap.for = 'other';
        else if (action === 'clear') minimap.items = [];
        else viewport.remove();
      }, { once: true });
      ticks(minimap)[8]!.click();
      expect(rows).to.deep.equal([]);
    });
  }

  for (const action of ['cancel', 'clear'] as const) {
    it(`ignores a mark after a capture listener intervenes (${action})`, async () => {
      const { minimap } = await setUp();
      const seen: string[] = [];
      minimap.addEventListener('lr-turn-select', event => seen.push(event.detail.id));
      minimap.addEventListener('click', event => {
        if (action === 'cancel') event.preventDefault();
        else minimap.items = [];
      }, { capture: true, once: true });
      ticks(minimap)[8]!.click();
      expect(seen).to.deep.equal([]);
    });
  }

  it('scrolls only to the newer turn activated inside a select listener', async () => {
    const { minimap, viewport } = await setUp();
    const rows: unknown[] = [];
    viewport.scrollToMessage = target => { rows.push(target); return true; };
    minimap.addEventListener('lr-turn-select', () => ticks(minimap)[4]!.click(), { once: true });
    ticks(minimap)[8]!.click();
    expect(rows).to.deep.equal([4]);
  });

  it('scrolls the viewport when a mark is activated, unless the event is canceled', async () => {
    const { minimap, scroll } = await setUp();
    minimap.addEventListener('lr-turn-select', event => event.preventDefault(), { once: true });
    setTimeout(() => ticks(minimap)[8]!.click());
    const event = await oneEvent(minimap, 'lr-turn-select');
    expect(event.detail).to.deep.equal({ id: 't8', index: 8 });
    await nextFrame();
    expect(scroll.scrollTop).to.equal(0);
    ticks(minimap)[8]!.click();
    await waitUntil(() => scroll.scrollTop === 400);
  });

  it('is one tab stop with arrow keys and a preview that Escape closes', async () => {
    const { minimap, scroll } = await setUp();
    const events: string[] = [];
    for (const type of ['lr-show', 'lr-after-show', 'lr-hide', 'lr-after-hide']) minimap.addEventListener(type, () => events.push(type));
    await focusByKeyboard(ticks(minimap)[0]!);
    await waitUntil(() => tooltip(minimap).open);
    expect(preview(minimap)).to.equal('Turn 0Text of turn 0');
    const focused = (): number => ticks(minimap).indexOf(minimap.shadowRoot!.activeElement as HTMLButtonElement);
    for (const [key, index] of [['ArrowUp', 0], ['ArrowDown', 1], ['ArrowDown', 2], ['ArrowUp', 1], ['End', 19], ['ArrowDown', 19], ['Home', 0]] as const) {
      await sendKeys({ press: key });
      await minimap.updateComplete;
      expect([focused(), ...stops(minimap)], key).to.deep.equal([index, index]);
      expect(preview(minimap), key).to.contain(`Turn ${index}T`);
    }
    await sendKeys({ press: 'End' });
    await sendKeys({ press: 'Escape' });
    await waitUntil(() => !tooltip(minimap).open);
    expect(focused(), 'Escape keeps the focus').to.equal(19);
    await sendKeys({ press: 'Enter' });
    await waitUntil(() => scroll.scrollTop === 800);
    expect(events).to.deep.equal([]);

    // Fewer turns than the focused mark: the focus goes to the last one.
    minimap.items = itemsOf(5);
    await minimap.updateComplete;
    await minimap.updateComplete;
    expect([focused(), ...stops(minimap)]).to.deep.equal([4, 4]);
  });

  it('keeps the focus when no mark is left, and takes none that is elsewhere', async () => {
    for (const change of ['items', 'height'] as const) {
      const { minimap } = await setUp();
      await focusByKeyboard(ticks(minimap)[15]!);
      await waitUntil(() => tooltip(minimap).open);
      if (change === 'items') minimap.items = [];
      else minimap.style.cssText = 'min-block-size:0;block-size:4px;align-self:start';
      await waitUntil(() => ticks(minimap).length === 0);
      await minimap.updateComplete;
      expect(minimap.shadowRoot!.activeElement?.getAttribute('part'), change).to.equal('base');
      expect([tooltip(minimap).open, tooltip(minimap).anchor === null], change).to.deep.equal([false, true]);
      minimap.items = itemsOf(5);
      minimap.style.cssText = '';
      await waitUntil(() => ticks(minimap).length === 5);
      await sendKeys({ press: 'Tab' });
      expect(ticks(minimap).indexOf(minimap.shadowRoot!.activeElement as HTMLButtonElement), change).to.equal(0);
    }

    const { minimap } = await setUp();
    const other = document.createElement('button');
    minimap.parentElement!.append(other);
    await focusByKeyboard(ticks(minimap)[15]!);
    await waitUntil(() => tooltip(minimap).open);
    // The focus can leave without an event reaching the marks.
    const swallow = (event: Event): void => event.stopImmediatePropagation();
    window.addEventListener('focusout', swallow, { capture: true });
    try { other.focus(); } finally { window.removeEventListener('focusout', swallow, { capture: true }); }
    minimap.items = itemsOf(5);
    await minimap.updateComplete;
    await minimap.updateComplete;
    expect([document.activeElement === other, stops(minimap), tooltip(minimap).anchor === null]).to.deep.equal([true, [0], true]);
  });

  it('previews the turn under the pointer until the pointer has left mark and preview', async () => {
    const { minimap } = await setUp(20, itemsOf(20).map((item, index) => index === 4 ? { id: 'x', title: '<b>x</b>' } : item));
    const over = (target: Element, type: string, pointerType = 'mouse'): boolean =>
      target.dispatchEvent(new PointerEvent(type, { bubbles: type === 'pointerover', composed: true, pointerType }));
    over(ticks(minimap)[3]!, 'pointerover', 'touch');
    await minimap.updateComplete;
    expect(tooltip(minimap).open).to.equal(false);
    over(ticks(minimap)[3]!, 'pointerover');
    await waitUntil(() => tooltip(minimap).open);
    expect(preview(minimap)).to.contain('Turn 3');
    over(ticks(minimap)[4]!, 'pointerover');
    await minimap.updateComplete;
    expect(preview(minimap), 'plain text').to.equal('<b>x</b>');
    await expect(minimap).to.be.accessible();
    const base = minimap.shadowRoot!.querySelector('[part="base"]')!;
    over(base, 'pointerleave');
    over(tooltip(minimap), 'pointerenter');
    // wait-reason: longer than the time in which the pointer may cross from the mark to the preview.
    await new Promise(resolve => setTimeout(resolve, 400));
    expect(tooltip(minimap).open).to.equal(true);
    over(tooltip(minimap), 'pointerleave');
    await waitUntil(() => !tooltip(minimap).open);
  });

  it('shares marks between turns when there are more than fit, and stays small with 10,000', async () => {
    const root = await fixture<HTMLElement>(html`
      <div style="display:flex;block-size:400px;inline-size:300px">
        <lr-chat-viewport id="long" style="flex:1">
          <lr-virtual-list row-height="40" .items=${Array.from({ length: 10_000 }, (_, index) => index)}
            .renderItem=${(item: unknown) => html`${item}`}></lr-virtual-list>
        </lr-chat-viewport>
        <lr-transcript-minimap for="long" show-on-touch .items=${itemsOf(10_000)}></lr-transcript-minimap>
      </div>`);
    const minimap = root.querySelector('lr-transcript-minimap') as LyraTranscriptMinimap;
    const list = root.querySelector('lr-virtual-list') as LyraVirtualList;
    await waitUntil(() => current(minimap)[0] === 49, 'opens at the end');
    expect(ticks(minimap).length).to.equal(50);
    expect(ticks(minimap)[1]!.textContent!.trim()).to.match(/^Turn 200 201\D+400$/);

    const original = Element.prototype.getBoundingClientRect;
    let reads = 0;
    Element.prototype.getBoundingClientRect = function (this: Element) { reads += 1; return original.call(this); };
    try {
      ticks(minimap)[25]!.click();
      await waitUntil(() => Math.abs(list.scrollContainer!.scrollTop - 5000 * 40) <= 40, 'scrolls there', { timeout: 5000 });
      await waitUntil(() => current(minimap)[0] === 25);
    } finally {
      Element.prototype.getBoundingClientRect = original;
    }
    expect(reads, 'no read for each turn').to.be.lessThan(3000);
  });

  it('marks the newest turns of a longer transcript, each with its own row and number', async () => {
    expectDevWarning(collectionTruncationWarningKey('lr-transcript-minimap', 'items'));
    const { minimap, viewport } = await setUp();
    minimap.items = Array.from({ length: 10_005 }, (_, index) => ({ id: `t${index}`, title: '' }));
    await minimap.updateComplete;
    const events: unknown[] = [];
    const rows: unknown[] = [];
    minimap.addEventListener('lr-turn-select', event => events.push(event.detail));
    viewport.scrollToMessage = target => { rows.push(target); return true; };
    const first = ticks(minimap)[0]!;
    first.click();
    expect([events, rows]).to.deep.equal([[{ id: 't5', index: 5 }], [5]]);
    expect(first.textContent!.trim()).to.match(/^6 6\D/);
    const notice = 'Only the newest 10,000 of 10,005 entries are retained.';
    expect(minimap.shadowRoot!.querySelector('[part="base"]')!.getAttribute('aria-description')).to.equal(notice);
    await focusByKeyboard(first);
    await waitUntil(() => tooltip(minimap).open);
    expect(preview(minimap)).to.contain(notice);

    minimap.items = itemsOf(5);
    await minimap.updateComplete;
    expect(minimap.shadowRoot!.querySelector('[part="base"]')!.hasAttribute('aria-description')).to.equal(false);
  });

  it('leaves out entries that are no turns, without moving the others', async () => {
    const { minimap } = await setUp();
    const items: unknown[] = itemsOf(4);
    items[1] = null;
    items[2] = 5;
    delete items[0];
    minimap.items = items as TranscriptMinimapItem[];
    await minimap.updateComplete;
    const events: unknown[] = [];
    minimap.addEventListener('lr-turn-select', event => events.push(event.detail.index));
    for (const tick of ticks(minimap)) tick.click();
    expect(events).to.deep.equal([3]);
    minimap.items = null as unknown as TranscriptMinimapItem[];
    await minimap.updateComplete;
    expect(ticks(minimap).length).to.equal(0);
  });

  it('finds a viewport that is added later or given as a property, and lets go of the old one', async () => {
    const { minimap, viewport, scroll } = await setUp();
    const parent = viewport.parentElement!;
    viewport.remove();
    await waitUntil(() => inView(minimap).length === 0);
    parent.prepend(viewport);
    await waitUntil(() => inView(minimap).length === 4);
    minimap.for = '';
    await minimap.updateComplete;
    expect(inView(minimap)).to.deep.equal([]);
    minimap.viewport = viewport;
    await waitUntil(() => inView(minimap).length === 4);
    minimap.remove();
    scroll.scrollTop = 500;
    await nextFrame();
    parent.append(minimap);
    await waitUntil(() => current(minimap)[0] === 10);
  });

  it('opens the preview away from its edge, also right to left and at 320 pixels', async () => {
    await setViewport({ width: 320, height: 600 });
    try {
      for (const [dir, placement, side] of [['ltr', 'end', -1], ['ltr', 'start', 1], ['rtl', 'end', 1], ['rtl', 'start', -1]] as const) {
        const { minimap, viewport } = await setUp();
        const row = minimap.parentElement!;
        row.dir = dir;
        row.style.inlineSize = '100%';
        minimap.placement = placement;
        if (placement === 'start') row.prepend(minimap);
        await nextFrame();
        await focusByKeyboard(ticks(minimap)[2]!);
        await waitUntil(() => tooltip(minimap).open);
        await nextFrame();
        await nextFrame();
        const card = minimap.shadowRoot!.querySelector('[part="preview"]')!.getBoundingClientRect();
        const box = minimap.getBoundingClientRect();
        const name = `${dir} ${placement}`;
        expect(Math.sign(card.left + card.width / 2 - box.left - box.width / 2), name).to.equal(side);
        expect(card.left, name).to.be.at.least(0);
        expect(card.right, name).to.be.at.most(320);
        expect(viewport.getBoundingClientRect().width, name).to.be.greaterThan(200);
      }
    } finally { await setViewport({ width: 800, height: 600 }); }
  });

  it('is empty without turns and hidden for a finger unless asked for', async () => {
    const { minimap } = await setUp(3, []);
    expect(ticks(minimap).length).to.equal(0);
    await expect(minimap).to.be.accessible();
    minimap.showOnTouch = false;
    await minimap.updateComplete;
    const coarse = matchMedia('(pointer: coarse)').matches;
    expect(getComputedStyle(minimap).display).to.equal(coarse ? 'none' : 'block');
  });

  it('tells marks in view apart in forced colors', async function () {
    const { minimap } = await setUp();
    if (!await enterForcedColors()) this.skip();
    try {
      const color = (tick: number): string => getComputedStyle(ticks(minimap)[tick]!.querySelector('[part~="mark"]')!).backgroundColor;
      expect(color(0)).to.not.equal(color(10));
    } finally { await setForcedColors('none'); }
  });
});
