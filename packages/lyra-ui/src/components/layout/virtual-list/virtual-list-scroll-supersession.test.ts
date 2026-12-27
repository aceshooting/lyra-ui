import { expect, fixture, html, nextFrame, waitUntil } from '@open-wc/testing';
import type { LyraVirtualList } from './virtual-list.class.js';
import '../../lr-virtual-list.js';

for (const rowHeight of ['40', 'auto']) {
  it(`keeps a newer programmatic jump when an earlier native scroll frame runs (${rowHeight} rows)`, async () => {
    const el = await fixture<LyraVirtualList>(html`<lr-virtual-list
      style="--lr-virtual-list-height:200px" row-height=${rowHeight} overscan="0"
      .items=${Array.from({ length: 500 }, (_, index) => index)}
      .keyFunction=${(value: unknown) => Number(value)}
      .renderItem=${(value: unknown) => html`<div style="height:40px">Row ${value}</div>`}
    ></lr-virtual-list>`);
    await nextFrame();
    await el.updateComplete;
    const base = el.scrollContainer!;
    const reports: number[] = [];
    el.addEventListener('lr-virtual-scroll', event => reports.push(event.detail.scrollTop));
    // Schedule the jump before the old scroll event's coalescing callback, in the same frame.
    const jump = requestAnimationFrame(() => el.scrollToIndex(100, { align: 'start', behavior: 'auto' }));
    try {
      base.scrollTop = el.offsetForIndex(300);
      base.dispatchEvent(new Event('scroll'));
      await nextFrame();
      await el.updateComplete;
      const rows = Array.from(el.shadowRoot!.querySelectorAll('[part="row"]'), row => Number(row.getAttribute('data-row-index')));
      expect(rows).to.include(100);
      expect(rows).not.to.include(300);
      expect(base.scrollTop).to.be.closeTo(el.offsetForIndex(100), 1);
      expect(reports.every(top => Math.abs(top - base.scrollTop) <= 1)).to.equal(true);
    } finally {
      cancelAnimationFrame(jump);
    }
  });
}

const mountInTask = (parent: HTMLElement, rowHeight: number | 'auto'): LyraVirtualList => {
  const el = document.createElement('lr-virtual-list');
  el.style.setProperty('--lr-virtual-list-height', '200px');
  el.rowHeight = rowHeight;
  el.items = Array.from({ length: 200 }, (_, index) => index);
  el.renderItem = (value: unknown) => html`<div style="height:40px">Row ${value}</div>`;
  parent.append(el);
  return el;
};

it('respects a newer inner scroll before the first gallery measurement', async () => {
  const parent = await fixture<HTMLElement>(html`<div style="width:640px"></div>`);
  const el = mountInTask(parent, 40);
  el.columns = 'auto';
  el.scrollToIndex(100, { align: 'start', behavior: 'instant' });
  await el.updateComplete;
  el.scrollContainer!.scrollTop = 390;
  for (let index = 0; index < 12; index += 1) await nextFrame();
  expect(el.scrollContainer!.scrollTop).to.equal(390);
});

it('respects a newer inner scroll when a hidden list returns in the same task', async () => {
  const parent = await fixture<HTMLElement>(html`<div></div>`);
  const el = mountInTask(parent, 40);
  await el.updateComplete;
  const box = el.scrollContainer!;
  for (const next of [800, 0, undefined]) {
    box.scrollTop = 500;
    for (let index = 0; index < 5; index += 1) await nextFrame();
    parent.hidden = true;
    el.scrollToIndex(100, { align: 'start', behavior: 'instant' });
    parent.hidden = false;
    if (next !== undefined) box.scrollTop = next;
    for (let index = 0; index < 6; index += 1) await nextFrame();
    expect(box.scrollTop).to.be.closeTo(next ?? el.offsetForIndex(100), 1);
  }
});

for (const rowHeight of [40, 'auto'] as const) {
  for (const columns of [2, 'auto'] as const) {
    it(`uses the first measured gallery width for early jumps (${columns} columns, ${rowHeight} rows)`, async () => {
      // Rounding up to 640 would fit four 160px cells instead of three.
      const parent = await fixture<HTMLElement>(html`<div style="width:639.75px"></div>`);
      const el = mountInTask(parent, rowHeight);
      el.columns = columns;
      el.minCellWidth = 160;
      el.scrollToIndex(100, { align: 'start', behavior: 'instant' });
      for (let index = 0; index < 12; index += 1) await nextFrame();
      expect(el.renderedRows.some((row) => row.dataset['rowIndex'] === '100')).to.equal(true);
      expect(el.scrollContainer!.scrollTop).to.be.closeTo(el.offsetForIndex(100), 1);
    });
  }

  it(`keeps the last jump while a gallery gets its first width (${rowHeight} rows)`, async () => {
    const parent = await fixture<HTMLElement>(html`<div style="width:640px"></div>`);
    const el = mountInTask(parent, rowHeight);
    el.columns = 'auto';
    el.scrollToIndex(40, { align: 'start', behavior: 'instant' });
    await el.updateComplete;
    el.scrollToIndex(100, { align: 'start', behavior: 'instant' });
    for (let index = 0; index < 12; index += 1) await nextFrame();
    expect(el.scrollContainer!.scrollTop).to.be.closeTo(el.offsetForIndex(100), 1);
  });

  it(`uses a gallery's new width after hiding it during a jump (${rowHeight} rows)`, async () => {
    const parent = await fixture<HTMLElement>(html`<div style="width:640px"></div>`);
    const el = mountInTask(parent, rowHeight);
    el.columns = 'auto';
    for (let index = 0; index < 6; index += 1) await nextFrame();
    parent.hidden = true;
    el.scrollToIndex(100, { align: 'start', behavior: 'instant' });
    // clientWidth is still 640, but the observer will report a width below four cells.
    parent.style.width = '639.75px';
    parent.hidden = false;
    for (let index = 0; index < 12; index += 1) await nextFrame();
    expect(el.scrollContainer!.scrollTop).to.be.closeTo(el.offsetForIndex(100), 1);
  });

  for (const hidden of [false, true]) {
    it(`carries out the last jump asked for before the first render (${rowHeight} rows${hidden ? ', hidden' : ''})`, async () => {
      const parent = await fixture<HTMLElement>(html`<div style="display:${hidden ? 'none' : 'block'}"></div>`);
      const el = mountInTask(parent, rowHeight);
      el.scrollToIndex(50, { align: 'start', behavior: 'instant' });
      el.scrollToIndex(100, { align: 'start', behavior: 'instant' });
      expect(el.hasUpdated).to.equal(false);
      for (let index = 0; index < 4; index += 1) await nextFrame();
      parent.style.display = 'block';
      for (let index = 0; index < 12; index += 1) await nextFrame();
      expect(el.renderedRows.some((row) => row.dataset['rowIndex'] === '100')).to.equal(true);
      expect(el.scrollContainer!.scrollTop).to.be.closeTo(el.offsetForIndex(100), 1);
    });
  }

  it(`scrolls an outer viewport on the first render (${rowHeight} rows)`, async () => {
    const outer = await fixture<HTMLElement>(html`<div style="height:200px;overflow:auto"></div>`);
    const el = mountInTask(outer, rowHeight);
    el.scrollElement = outer;
    el.scrollToIndex(100, { align: 'start', behavior: 'instant' });
    await waitUntil(() => outer.scrollTop > 0 && Math.abs(outer.scrollTop - el.offsetForIndex(100)) <= 1, 'outer jump');
    expect(el.scrollContainer!.scrollTop).to.equal(0);
  });

  it(`stays at the top after removal and reinsertion during a smooth jump (${rowHeight} rows)`, async () => {
    const parent = await fixture<HTMLElement>(html`<div></div>`);
    const el = mountInTask(parent, rowHeight);
    for (let index = 0; index < 6; index += 1) await nextFrame();
    const scroller = el.scrollContainer!;
    el.scrollToIndex(199, { align: 'end', behavior: 'smooth' });
    await waitUntil(() => scroller.scrollTop > 50, 'the smooth jump is under way', { interval: 5 });
    el.remove();
    parent.append(el);
    // wait-reason: a smooth scroll that was not stopped would still be moving, and no event reports that none is left.
    await new Promise((resolve) => setTimeout(resolve, 700));
    expect(scroller.scrollTop).to.equal(0);
  });
}

it('keeps the options of a jump asked for before the first render, also when the caller changes them', async () => {
  const el = mountInTask(await fixture<HTMLElement>(html`<div></div>`), 40);
  const options: { align: 'start' | 'end'; behavior: ScrollBehavior } = { align: 'start', behavior: 'instant' };
  el.scrollToIndex(100, options);
  options.align = 'end';
  for (let index = 0; index < 6; index += 1) await nextFrame();
  expect(el.scrollContainer!.scrollTop).to.equal(4000);
});

it('carries out a jump asked for before the first render once the list is back in the document', async () => {
  const parent = await fixture<HTMLElement>(html`<div></div>`);
  const el = mountInTask(parent, 40);
  el.scrollToIndex(100, { align: 'start', behavior: 'instant' });
  el.remove();
  for (let index = 0; index < 4; index += 1) await nextFrame();
  parent.append(el);
  for (let index = 0; index < 6; index += 1) await nextFrame();
  expect(el.scrollContainer!.scrollTop).to.equal(4000);
});

const addContent = (outer: HTMLElement, height: number): void => {
  outer.insertAdjacentHTML('beforeend', `<div style="height:${height}px;overflow-anchor:none"></div>`);
};

/** A list in the middle of a smooth jump that moves an outer scroller. */
const jumpInOuterScroller = async (alone: boolean, view?: Window, after = 9000) => {
  const parent = await fixture<HTMLElement>(html`<div></div>`);
  const outer = document.createElement('div');
  if (!view) outer.style.cssText = 'height:200px;overflow-y:auto';
  parent.append(outer);
  const el = mountInTask(outer, 40);
  el.scrollElement = view ?? outer;
  // The browser would keep this content in place when the list above it comes back.
  if (!alone) addContent(outer, after);
  for (let index = 0; index < 6; index += 1) await nextFrame();
  const top = () => (view ? view.scrollY : outer.scrollTop);
  el.scrollToIndex(199, { align: 'end', behavior: 'smooth' });
  await waitUntil(() => top() > 50, 'the smooth jump is under way', { interval: 5 });
  return { parent, outer, el, top, view };
};

const leave = {
  'its outer scroller is moved': ({ parent, outer }) => { outer.remove(); parent.append(outer); },
  'it is moved in its outer scroller': ({ outer, el }) => { el.remove(); outer.prepend(el); },
  'it is removed': ({ el }) => { el.remove(); },
  'it gets another scroller': ({ el }) => { el.scrollElement = undefined; },
} satisfies Record<string, (parts: Awaited<ReturnType<typeof jumpInOuterScroller>>) => void>;

for (const [what, act] of Object.entries(leave)) {
  for (const place of ['alone', 'with content after it', 'in the window'] as const) {
    it(`ends the smooth jump of an outer scroller when ${what} (${place})`, async () => {
      const parts = await jumpInOuterScroller(place === 'alone', place === 'in the window' ? window : undefined);
      act(parts);
      await nextFrame();
      await nextFrame();
      const stopped = parts.top();
      // wait-reason: a smooth scroll that was not stopped would still be moving, and no event reports that none is left.
      await new Promise((resolve) => setTimeout(resolve, 700));
      expect(Math.abs(parts.top() - stopped)).to.be.below(2);
      expect(stopped).to.be.below(5000);
      window.scrollTo({ top: 0, behavior: 'instant' });
    });
  }
}

it('lets a scroll of the page or the reader go on when the list is removed', async () => {
  const back = await jumpInOuterScroller(false);
  await waitUntil(() => back.top() > 400, 'the jump has some way behind it', { interval: 5 });
  back.outer.scrollTo({ top: 0, behavior: 'smooth' });
  const from = back.top();
  await waitUntil(() => back.top() < from - 20, 'the scroll of the page is under way', { interval: 5 });
  back.el.remove();
  await waitUntil(() => back.top() === 0, 'the scroll of the page has reached its target', { timeout: 3000 });

  const on = await jumpInOuterScroller(false);
  on.outer.dispatchEvent(new WheelEvent('wheel', { deltaY: 10 }));
  on.outer.scrollTo({ top: 3000, behavior: 'smooth' });
  await nextFrame();
  on.el.remove();
  await waitUntil(() => Math.abs(on.top() - 3000) <= 1, 'the scroll of the reader has reached its target', { timeout: 3000 });
});

type Jump = Awaited<ReturnType<typeof jumpInOuterScroller>>;
const pageScroll = ({ view, outer }: Jump, top: number, behavior: ScrollBehavior): void => (view ?? outer).scrollTo({ top, behavior });

for (const place of ['alone', 'with content after it', 'in the window'] as const) {
  for (const moved of [true, false]) {
    for (const row of [100, 0]) {
      it(`ends an upward smooth jump to row ${row} when the list is ${moved ? 'moved' : 'removed'} (${place})`, async () => {
        // Without the list, the content after it is too short for the place where the scroller is.
        const parts = await jumpInOuterScroller(place === 'alone', place === 'in the window' ? window : undefined, 2000);
        const { outer, el, top } = parts;
        pageScroll(parts, 7000, 'instant');
        for (let index = 0; index < 20; index += 1) await nextFrame();
        const start = top();
        el.scrollToIndex(row, { align: 'start', behavior: 'smooth' });
        await waitUntil(() => top() < start - 50, 'the upward jump is under way', { interval: 5 });
        el.remove();
        if (moved) outer.prepend(el);
        await nextFrame();
        await nextFrame();
        const stopped = top();
        // wait-reason: a smooth scroll that was not stopped would still be moving, and no event reports that none is left.
        await new Promise((resolve) => setTimeout(resolve, 700));
        expect(Math.abs(top() - stopped)).to.be.below(2);
        window.scrollTo({ top: 0, behavior: 'instant' });
      });
    }
  }
}

/** What happens during the list's jump, and where the page then scrolls smoothly before the list leaves. */
const pageScrolls: Record<string, { alone?: boolean; target: number; act: (jump: Jump) => Promise<void> | void; leave?: (jump: Jump) => void }> = {
  ...Object.fromEntries(Object.entries({
    'fewer items': (el: LyraVirtualList) => { el.items = Array.from({ length: 50 }, (_, index) => index); },
    'another row height': (el: LyraVirtualList) => { el.rowHeight = 10; },
  }).flatMap(([name, change]) => [false, true].map((detaches) => [`after ${name}${detaches ? ', and the list gets another scroller' : ''}`, {
    alone: true,
    target: 5000,
    act: async (jump: Jump) => {
      change(jump.el);
      // wait-reason: the jump has to be over for longer than the list's quiet interval; no event reports that.
      await new Promise((resolve) => setTimeout(resolve, 1000));
      const settled = jump.top();
      addContent(jump.outer, 9000);
      pageScroll(jump, 5000, 'smooth');
      await waitUntil(() => jump.top() > settled + 50, 'the scroll of the page is under way', { interval: 5 });
    },
    leave: ({ el }: Jump) => { if (detaches) el.scrollElement = undefined; else el.remove(); },
  }]))),
  'after an instant move back in the same task': {
    target: 3000,
    act: (jump) => { pageScroll(jump, 10, 'instant'); pageScroll(jump, 3000, 'smooth'); },
  },
  'after an instant move forward in the same task': {
    target: 6000,
    act: (jump) => { pageScroll(jump, 4000, 'instant'); pageScroll(jump, 6000, 'smooth'); },
  },
};

for (const view of [undefined, window]) {
  for (const [when, { alone = false, target, act, leave: go }] of Object.entries(pageScrolls)) {
    it(`lets a smooth scroll of the page ${when} go on without the list (${view ? 'window' : 'outer scroller'})`, async () => {
      const jump = await jumpInOuterScroller(alone, view);
      await act(jump);
      (go ?? (({ el }: Jump) => { el.remove(); }))(jump);
      await waitUntil(() => Math.abs(jump.top() - target) <= 3, 'the scroll of the page has reached its target', { timeout: 4000 });
      window.scrollTo({ top: 0, behavior: 'instant' });
    });
  }
}

it('lets a smooth scroll of the page go on when the list returns to a scroller that was away with it', async () => {
  const { parent, outer, el, top } = await jumpInOuterScroller(false);
  outer.remove();
  el.remove();
  parent.append(outer);
  for (let index = 0; index < 5; index += 1) await nextFrame();
  outer.scrollTo({ top: 4000, behavior: 'smooth' });
  await waitUntil(() => top() > 100, 'the scroll of the page is under way', { interval: 5 });
  outer.prepend(el);
  await waitUntil(() => Math.abs(top() - 4000) <= 3, 'the scroll of the page has reached its target', { timeout: 4000 });
});

it('replays a jump made while the list is hidden and shown in one task', async () => {
  const parent = await fixture<HTMLElement>(html`<div></div>`);
  const el = mountInTask(parent, 40);
  await el.updateComplete;
  await nextFrame();
  parent.hidden = true;
  el.scrollToIndex(100, { align: 'start', behavior: 'instant' });
  parent.hidden = false;
  await waitUntil(() => el.scrollContainer!.scrollTop === 4000, 'row 100 at the top');
});

async function measuredList() {
  const el = mountInTask(await fixture<HTMLElement>(html`<div></div>`), 'auto');
  el.items = Array.from({ length: 400 }, (_, index) => index);
  el.renderItem = (value) => html`<div style="height:${Number(value) % 2 ? 52 : 44}px">${value}</div>`;
  for (let frame = 0; frame < 6; frame++) await nextFrame();
  return { el, base: el.scrollContainer! };
}

// wait-reason: the scroll is judged after 150ms of quiet and one further 50ms check.
const afterScroll = () => new Promise<void>((resolve) => setTimeout(resolve, 450));

for (const method of ['activeItemId', 'scrollToIndex'] as const) {
  it(`keeps an application scroll towards the destination of a smooth ${method} jump`, async () => {
    const { el, base } = await measuredList();
    if (method === 'activeItemId') el.activeItemId = 199;
    else el.scrollToIndex(199, { align: 'start', behavior: 'smooth' });
    await waitUntil(() => base.scrollTop > 5, 'smooth jump started', { interval: 5 });
    const target = base.scrollTop + 900;
    base.scrollTo({ top: target, behavior: 'instant' });
    await afterScroll();
    expect(base.scrollTop).to.be.closeTo(target, 150);
  });
}

it('keeps a small forward scroll one frame after an instant jump interrupts a smooth one', async () => {
  const { el, base } = await measuredList();
  el.scrollToIndex(300, { align: 'start', behavior: 'smooth' });
  await waitUntil(() => base.scrollTop > 200, 'smooth jump started', { interval: 5 });
  el.scrollToIndex(120, { align: 'start', behavior: 'instant' });
  await nextFrame();
  base.scrollTop += 100;
  await afterScroll();
  expect(base.scrollTop - el.offsetForIndex(120)).to.be.greaterThan(60);
});

for (const behavior of ['auto', 'smooth', 'instant'] as const) {
  it(`keeps the application's position after a jump with behavior ${behavior} and smooth scrolling in CSS`, async () => {
    const { el, base } = await measuredList();
    base.style.scrollBehavior = 'smooth';
    base.scrollTo({ top: 524, behavior: 'instant' });
    for (let frame = 0; frame < 6; frame++) await nextFrame();
    const target = behavior === 'instant' ? 1000 : base.scrollTop;
    el.scrollToIndex(120, { align: 'start', behavior });
    base.scrollTop = target;
    // wait-reason: the CSS scroll can take more than a second, followed by the list's quiet interval.
    await new Promise((resolve) => setTimeout(resolve, 1750));
    expect(base.scrollTop).to.be.closeTo(target, 10);
  });
}

describe('smooth jumps that replace a running smooth jump', () => {
  const stepFrames = async (count: number): Promise<void> => {
    for (let index = 0; index < count; index += 1) await nextFrame();
  };

  interface ReplacedJumpCase {
    name: string;
    mode: 'down' | 'up' | 'short' | 'css' | 'repeat' | 'near' | 'rubber' | 'wheel' | 'page';
    leave: 'remove' | 'switch' | 'keep';
    isWindow: boolean;
    rowHeight: 40 | 'auto';
    dir: 'ltr' | 'rtl';
  }

  const replacedCases: readonly ReplacedJumpCase[] = [
    { name: 'reversal down, remove, outer, fixed, ltr', mode: 'down', leave: 'remove', isWindow: false, rowHeight: 40, dir: 'ltr' },
    { name: 'reversal up, remove, outer, auto, ltr', mode: 'up', leave: 'remove', isWindow: false, rowHeight: 'auto', dir: 'ltr' },
    { name: 'reversal up, switch scroller, outer, fixed, rtl', mode: 'up', leave: 'switch', isWindow: false, rowHeight: 40, dir: 'rtl' },
    { name: 'reversal down, switch scroller, window, fixed, ltr', mode: 'down', leave: 'switch', isWindow: true, rowHeight: 40, dir: 'ltr' },
    { name: 'reversal down, remove, window, auto, rtl', mode: 'down', leave: 'remove', isWindow: true, rowHeight: 'auto', dir: 'rtl' },
    { name: 'shortened jump, remove, outer, fixed, ltr', mode: 'short', leave: 'remove', isWindow: false, rowHeight: 40, dir: 'ltr' },
    { name: 'shortened jump, switch scroller, window, fixed, rtl', mode: 'short', leave: 'switch', isWindow: true, rowHeight: 40, dir: 'rtl' },
    { name: 'CSS smooth reversal, remove, outer, fixed, rtl', mode: 'css', leave: 'remove', isWindow: false, rowHeight: 40, dir: 'rtl' },
    { name: 'repeated replacement, switch scroller, outer, auto, ltr', mode: 'repeat', leave: 'switch', isWindow: false, rowHeight: 'auto', dir: 'ltr' },
    { name: 'near-arrival replacement, remove, outer, fixed, ltr', mode: 'near', leave: 'remove', isWindow: false, rowHeight: 40, dir: 'ltr' },
    { name: 'reversal down stays connected, outer, fixed, ltr', mode: 'down', leave: 'keep', isWindow: false, rowHeight: 40, dir: 'ltr' },
    { name: 'reversal up stays connected, outer, fixed, rtl', mode: 'up', leave: 'keep', isWindow: false, rowHeight: 40, dir: 'rtl' },
    { name: 'shortened upward stays connected, outer, fixed, ltr', mode: 'rubber', leave: 'keep', isWindow: false, rowHeight: 40, dir: 'ltr' },
    { name: 'wheel after replacement continues on remove', mode: 'wheel', leave: 'remove', isWindow: false, rowHeight: 40, dir: 'ltr' },
    { name: 'page scroll after 4 frames continues on switch scroller (rtl)', mode: 'page', leave: 'switch', isWindow: false, rowHeight: 40, dir: 'rtl' },
  ];

  for (const spec of replacedCases) {
    it(`handles replaced smooth jump: ${spec.name}`, async () => {
      const host = await fixture<HTMLElement>(html`<div></div>`);
      const outer = document.createElement('div');
      if (!spec.isWindow) outer.style.cssText = 'height:240px;overflow-y:auto';
      host.append(outer);
      const el = document.createElement('lr-virtual-list');
      el.dir = spec.dir;
      el.style.setProperty('--lr-virtual-list-height', '240px');
      el.rowHeight = spec.rowHeight;
      el.items = Array.from({ length: 400 }, (_, index) => index);
      el.renderItem = (value: unknown) => html`<div style="height:40px">Row ${value}</div>`;
      const scroller: Element | Window = spec.isWindow ? window : outer;
      el.scrollElement = scroller;
      const tail = document.createElement('div');
      tail.style.cssText = 'height:22000px;overflow-anchor:none';
      outer.append(el, tail);
      const readTop = (): number => Math.round(spec.isWindow ? window.scrollY : outer.scrollTop);
      const startTop = spec.mode === 'short' ? 0 : spec.mode === 'near' ? 990 : spec.mode === 'up' ? 1600 : 7000;
      const firstRow = spec.mode === 'up' || spec.mode === 'short' ? 399 : spec.mode === 'near' ? 19 : 9;
      const behavior: ScrollBehavior = spec.mode === 'css' ? 'auto' : 'smooth';
      try {
        await stepFrames(7);
        scroller.scrollTo({ top: startTop, behavior: 'instant' });
        await stepFrames(12);
        const initial = readTop();
        if (spec.mode === 'css') outer.style.scrollBehavior = 'smooth';
        el.scrollToIndex(firstRow, { align: 'start', behavior });
        const minTravel = spec.mode === 'near' ? 170 : spec.mode === 'short' ? 950 : 1050;
        await waitUntil(() => Math.abs(readTop() - initial) > minTravel, 'first smooth jump is moving', { interval: 4, timeout: 2500 });
        const before = readTop();
        const secondRow = spec.mode === 'up'
          ? 2
          : spec.mode === 'short'
            ? Math.floor(before / 40) + 10
            : spec.mode === 'near'
              ? 163
              : spec.mode === 'rubber'
                ? 130
                : 275;
        el.scrollToIndex(secondRow, { align: 'start', behavior });
        const after = readTop();
        expect(Math.abs(after - before), 'no synchronous offset when replacing smooth jump').to.be.at.most(1);
        await stepFrames(4);
        if (spec.mode === 'repeat') {
          el.scrollToIndex(7, { align: 'start', behavior });
          await stepFrames(3);
        }
        if (spec.mode === 'page' || spec.mode === 'wheel') {
          if (spec.mode === 'wheel') outer.dispatchEvent(new WheelEvent('wheel', { deltaY: -200, bubbles: true }));
          scroller.scrollTo({ top: 300, behavior: 'smooth' });
          const prior = readTop();
          await waitUntil(() => readTop() < prior - 80, 'separate smooth scroll has begun', { interval: 4, timeout: 2500 });
        }
        if (spec.leave === 'remove') el.remove();
        else if (spec.leave === 'switch') el.scrollElement = undefined;
        await stepFrames(3);
        const stopped = readTop();
        if (spec.mode === 'page' || spec.mode === 'wheel') {
          await waitUntil(() => Math.abs(readTop() - 300) <= 2, 'separate smooth scroll reached target', { timeout: 3000 });
        } else if (spec.leave === 'keep') {
          const targetTop = Math.round(el.offsetForIndex(secondRow));
          await waitUntil(() => Math.abs(readTop() - targetTop) <= (spec.isWindow ? 10 : 2), 'replacement jump settled at target', { timeout: 4000 });
        } else {
          // wait-reason: a smooth scroll that was not stopped keeps coasting after detachment with no end event.
          await new Promise((resolve) => setTimeout(resolve, 1000));
          expect(Math.abs(readTop() - stopped), 'no drift after leaving scroller').to.be.at.most(2);
        }
      } finally {
        outer.remove();
        window.scrollTo({ top: 0, behavior: 'instant' });
      }
    });
  }

  for (const kind of ['down-to-up', 'up-to-down', 'same-shortened', 'same-extended'] as const) {
    it(`introduces no visible 1px jerk between two smooth jumps (${kind})`, async () => {
      const outer = await fixture<HTMLElement>(html`<div style="height:240px;overflow-y:auto"></div>`);
      const el = document.createElement('lr-virtual-list');
      el.style.setProperty('--lr-virtual-list-height', '240px');
      el.rowHeight = 40;
      el.items = Array.from({ length: 400 }, (_, index) => index);
      el.renderItem = (value: unknown) => html`<div style="height:40px">Row ${value}</div>`;
      el.scrollElement = outer;
      outer.append(el);
      await el.updateComplete;
      await stepFrames(6);

      if (kind === 'up-to-down') {
        outer.scrollTo({ top: 15760, behavior: 'instant' });
        await stepFrames(6);
        el.scrollToIndex(0, { align: 'start', behavior: 'smooth' });
        await waitUntil(() => outer.scrollTop < 14500, 'initial upward jump is moving', { interval: 5, timeout: 3000 });
      } else if (kind === 'same-extended') {
        el.scrollToIndex(100, { align: 'start', behavior: 'smooth' });
        await waitUntil(() => outer.scrollTop > 700, 'initial short jump is moving', { interval: 5, timeout: 3000 });
      } else {
        el.scrollToIndex(399, { align: 'end', behavior: 'smooth' });
        await waitUntil(() => outer.scrollTop > 1000, 'initial downward jump is moving', { interval: 5, timeout: 3000 });
      }

      const before = outer.scrollTop;
      const targetRow = kind === 'down-to-up'
        ? 0
        : kind === 'same-shortened'
          ? Math.floor(before / 40) + 35
          : 399;
      const align = kind === 'up-to-down' || kind === 'same-extended' ? 'end' : 'start';
      const targetTop = align === 'end' ? 15760 : targetRow * 40;

      const observed: number[] = [];
      const onScroll = (): void => { observed.push(outer.scrollTop); };
      outer.addEventListener('scroll', onScroll);
      el.scrollToIndex(targetRow, { align, behavior: 'smooth' });
      const syncAfter = outer.scrollTop;
      observed.push(syncAfter);
      for (let frame = 0; frame <= 10; frame += 1) {
        await nextFrame();
        observed.push(outer.scrollTop);
      }
      outer.removeEventListener('scroll', onScroll);

      expect(Math.abs(syncAfter - before), 'no synchronous 1px offset').to.be.lessThan(0.01);
      if (kind === 'same-shortened' || kind === 'same-extended') {
        expect(Math.min(...observed), 'no 1px backward step in scroll events or frames').to.be.at.least(before - 0.01);
      }
      if (kind === 'same-shortened') {
        expect(Math.max(...observed), 'no overshoot past shortened target').to.be.at.most(targetTop + 2);
      }
      await waitUntil(() => Math.abs(outer.scrollTop - targetTop) <= 2, 'replacement smooth jump reaches target', { timeout: 4000 });
    });
  }
});
