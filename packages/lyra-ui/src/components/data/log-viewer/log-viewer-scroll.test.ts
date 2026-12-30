import { aTimeout, elementUpdated, expect, fixture, html, nextFrame, waitUntil } from '@open-wc/testing';
import { twoFrames } from '../../../../test/frames.js';
import { focusByKeyboard } from '../../../../test/wtr-focus.js';
import type { LyraLogEntry, LyraLogViewer } from './log-viewer.class.js';
import { LogScrollController } from './log-viewer-scroll.js';
import '../../lr-log-viewer.js';

/** Every third message wraps over several lines in the 400px wide fixtures below. */
const entries = (count: number, from = 0): LyraLogEntry[] =>
  Array.from({ length: count }, (_, i) => ({
    message: `Entry ${from + i} ${'word '.repeat((from + i) % 3 === 0 ? 60 : 1)}`,
    fields: { text: 'value '.repeat(80), a: 1, b: 2, c: 3 },
  }));

async function mount(list: LyraLogEntry[], follow = false, maxEntries = 10_000): Promise<LyraLogViewer> {
  const wrapper = await fixture<HTMLElement>(html`
    <div style="inline-size: 400px">
      <lr-log-viewer wrap ?follow=${follow} .maxEntries=${maxEntries} .entries=${list}></lr-log-viewer>
    </div>
  `);
  const el = wrapper.querySelector<LyraLogViewer>('lr-log-viewer')!;
  await settled(el);
  return el;
}

async function settled(el: LyraLogViewer): Promise<void> {
  await elementUpdated(el);
  await twoFrames();
  await twoFrames();
}

const viewportOf = (el: LyraLogViewer): HTMLElement => el.shadowRoot!.querySelector<HTMLElement>('[part="viewport"]')!;
const rowOf = (el: LyraLogViewer, text: string): HTMLElement | undefined =>
  [...el.shadowRoot!.querySelectorAll<HTMLElement>('[part~="entry"]')].find((row) =>
    row.querySelector('[part="message"]')!.textContent!.startsWith(`${text} `));
/** Distance of an entry's top edge from the top edge of the viewport. */
const topOf = (el: LyraLogViewer, text: string): number =>
  rowOf(el, text)!.getBoundingClientRect().top - viewportOf(el).getBoundingClientRect().top;
const tailDistance = (el: LyraLogViewer): number => {
  const viewport = viewportOf(el);
  return viewport.scrollHeight - viewport.scrollTop - viewport.clientHeight;
};
const isShown = (el: LyraLogViewer, text: string): boolean => {
  const row = rowOf(el, text);
  if (!row) return false;
  const box = row.getBoundingClientRect();
  const view = viewportOf(el).getBoundingClientRect();
  return box.top >= view.top - 1 && box.bottom <= view.bottom + 1;
};
const firstShown = (el: LyraLogViewer): string => {
  const view = viewportOf(el).getBoundingClientRect();
  const row = [...el.shadowRoot!.querySelectorAll<HTMLElement>('[part~="entry"]')].find((entry) =>
    entry.getBoundingClientRect().bottom > view.top + 1)!;
  return /^Entry \d+/.exec(row.querySelector('[part="message"]')!.textContent!)![0];
};

describe('<lr-log-viewer> measured rows', () => {
  let loopErrors = 0;
  const countLoops = (event: ErrorEvent): void => {
    if (event.message.includes('ResizeObserver loop')) loopErrors += 1;
  };
  before(() => window.addEventListener('error', countLoops));
  after(() => window.removeEventListener('error', countLoops));
  afterEach(() => {
    expect(loopErrors, 'ResizeObserver loop errors').to.equal(0);
  });

  it('fills the viewport with rows at every scroll position of a wrapped log', async () => {
    const el = await mount(entries(600));
    const viewport = viewportOf(el);
    for (const share of [0.3, 0.9, 0.5, 0.1]) {
      viewport.scrollTop = viewport.scrollHeight * share;
      await settled(el);
      const view = viewport.getBoundingClientRect();
      const boxes = [...el.shadowRoot!.querySelectorAll('[part~="entry"]')].map((row) => row.getBoundingClientRect());
      expect(boxes.some((box) => box.top <= view.top + 1 && box.bottom > view.top), `top at ${share}`).to.equal(true);
      expect(boxes.some((box) => box.bottom >= view.bottom - 1 && box.top < view.bottom), `bottom at ${share}`).to.equal(true);
    }
  });

  it('keeps the first visible entry in place while entries are appended, evicted and reassigned', async () => {
    const el = await mount(entries(300), false, 300);
    viewportOf(el).scrollTop = 6_000;
    await settled(el);
    const name = firstShown(el);
    const before = topOf(el, name);
    for (let step = 0; step < 5; step += 1) el.append(entries(4, 300 + step * 4));
    await settled(el);
    expect(topOf(el, name)).to.be.closeTo(before, 2);
    el.entries = [...el.entries.slice(10), ...entries(10, 320)];
    await settled(el);
    expect(topOf(el, name)).to.be.closeTo(before, 2);
    el.maxEntries = 280;
    await settled(el);
    expect(topOf(el, name)).to.be.closeTo(before, 2);
  });

  it('keeps focus, selection and tab stop on their entry while older entries are evicted', async () => {
    const el = await mount(entries(20), false, 20);
    const button = rowOf(el, 'Entry 4')!.querySelector<HTMLElement>('[part~="row"]')!;
    await focusByKeyboard(button);
    button.click();
    await settled(el);
    el.append(entries(3, 20));
    await settled(el);
    const row = rowOf(el, 'Entry 4')!.querySelector<HTMLElement>('[part~="row"]')!;
    expect([row.tabIndex, row.part.contains('row-selected'), el.shadowRoot!.activeElement === row]).to.deep.equal([0, true, true]);
    el.append(entries(4, 23));
    await settled(el);
    expect(el.shadowRoot!.querySelector('[part~="row-selected"]') === null).to.equal(true);
  });

  it('stays at the newest entry while following wrapped entries, a resize and a wrap change', async () => {
    const el = await mount(entries(200), true);
    expect(tailDistance(el)).to.be.lessThan(2);
    el.append(entries(7, 200));
    await settled(el);
    expect(isShown(el, 'Entry 206')).to.equal(true);
    expect(tailDistance(el)).to.be.lessThan(2);
    el.parentElement!.style.inlineSize = '260px';
    await settled(el);
    expect(tailDistance(el)).to.be.lessThan(2);
    el.style.setProperty('--lr-log-viewer-height', '200px');
    await settled(el);
    expect(tailDistance(el)).to.be.lessThan(2);
    el.wrap = false;
    await settled(el);
    expect(tailDistance(el)).to.be.lessThan(2);
    expect(el.follow).to.equal(true);
  });

  it('opens details where the reader clicked while following, and follows again with the next entry', async () => {
    const el = await mount(entries(100), true);
    const name = 'Entry 98';
    const before = topOf(el, name);
    rowOf(el, name)!.querySelector<HTMLElement>('[part~="row"]')!.click();
    await settled(el);
    expect(topOf(el, name)).to.be.closeTo(before, 2);
    expect(el.follow).to.equal(true);
    el.append(entries(1, 100));
    await settled(el);
    expect(tailDistance(el)).to.be.lessThan(2);
  });

  it('shows the whole target of a keyboard jump and of search stepping among unmeasured rows', async () => {
    const el = await mount(entries(500));
    const press = (text: string, key: string): void => {
      rowOf(el, text)!.querySelector('[part~="row"]')!.dispatchEvent(new KeyboardEvent('keydown', { key, bubbles: true }));
    };
    press('Entry 0', 'End');
    await settled(el);
    expect(isShown(el, 'Entry 499')).to.equal(true);
    press('Entry 499', 'PageUp');
    await settled(el);
    const paged = el.shadowRoot!.activeElement!.querySelector('[part="message"]')!.textContent!.split(' ', 2).join(' ');
    expect(isShown(el, paged)).to.equal(true);
    press(paged, 'Home');
    await settled(el);
    expect([isShown(el, 'Entry 0'), viewportOf(el).scrollTop]).to.deep.equal([true, 0]);

    el.query = '9 ';
    await settled(el);
    for (let step = 0; step < 12; step += 1) el.shadowRoot!.querySelector<HTMLElement>('[part="next-match"]')!.click();
    await settled(el);
    expect(isShown(el, 'Entry 129')).to.equal(true);
  });

  it('keeps the entry being read in place when details above it close', async () => {
    const el = await mount(entries(200));
    for (const name of ['Entry 1', 'Entry 2']) {
      rowOf(el, name)!.querySelector<HTMLElement>('[part~="row"]')!.click();
      await settled(el);
    }
    viewportOf(el).scrollTop = 5_000;
    await settled(el);
    const name = firstShown(el);
    const before = topOf(el, name);
    el.shadowRoot!.querySelector('[part="base"]')!.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', bubbles: true }));
    // Escape first closes the focused entry, then every other one.
    el.shadowRoot!.querySelector('[part="base"]')!.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', bubbles: true }));
    await settled(el);
    expect(el.shadowRoot!.querySelector('[part="detail"]') === null).to.equal(true);
    expect(topOf(el, name)).to.be.closeTo(before, 2);
  });

  it('reaches the end with a smooth jump, although rows on the way change their height', async () => {
    const el = await mount(entries(400), true);
    const viewport = viewportOf(el);
    viewport.scrollTop = 0;
    await waitUntil(() => !el.follow, 'following pauses');
    await settled(el);
    el.shadowRoot!.querySelector<HTMLElement>('[part="jump-to-latest"]')!.click();
    await waitUntil(() => tailDistance(el) < 2 && isShown(el, 'Entry 399'), 'the newest entry is shown', { timeout: 5_000 });
    expect(el.follow).to.equal(true);
  });

  it('takes in 100,000 streamed entries, mounting few rows and holding the newest', async () => {
    const el = await mount([], true);
    for (let from = 0; from < 100_000; from += 5_000) {
      el.append(Array.from({ length: 5_000 }, (_, i) => ({ message: `Entry ${from + i} streamed` })));
      await elementUpdated(el);
    }
    await settled(el);
    expect(el.entries.length).to.equal(10_000);
    expect(el.shadowRoot!.querySelectorAll('[part~="entry"]').length).to.be.lessThan(60);
    expect(isShown(el, 'Entry 99999')).to.equal(true);
    // wait-reason: a layout that never settles would keep scheduling renders after the last append
    await aTimeout(100);
    expect(el.isUpdatePending).to.equal(false);
  });

  it('binds wheel and touchstart viewport listeners with { passive: true }', async () => {
    const recorded: Array<{ readonly type: string; readonly passive: boolean }> = [];
    const originalAdd = HTMLElement.prototype.addEventListener;
    HTMLElement.prototype.addEventListener = function (
      this: HTMLElement,
      type: string,
      listener: EventListenerOrEventListenerObject,
      options?: boolean | AddEventListenerOptions,
    ): void {
      if (this.getAttribute('part') === 'viewport' && (type === 'wheel' || type === 'touchstart')) {
        recorded.push({
          type,
          passive: typeof options === 'object' && options !== null && options.passive === true,
        });
      }
      originalAdd.call(this, type, listener, options);
    };
    try {
      const el = await mount(entries(20), false);
      const wheelEntry = recorded.find((item) => item.type === 'wheel');
      const touchEntry = recorded.find((item) => item.type === 'touchstart');
      expect(wheelEntry?.passive).to.equal(true);
      expect(touchEntry?.passive).to.equal(true);

      // Dispatching wheel still interrupts without error.
      viewportOf(el).dispatchEvent(new WheelEvent('wheel', { deltaY: -40 }));
      await elementUpdated(el);
    } finally {
      HTMLElement.prototype.addEventListener = originalAdd;
    }
  });

  it('passes previous value to requestUpdate when entries is assigned', async () => {
    const el = await mount([], false);
    const calls: unknown[][] = [];
    const orig = el.requestUpdate.bind(el);
    el.requestUpdate = ((...args: Parameters<typeof el.requestUpdate>) => {
      calls.push(args);
      return orig(...args);
    }) as typeof el.requestUpdate;
    try {
      const initial = el.entries;
      el.entries = [{ message: 'One' }];
      const entriesCall = calls.find((args) => args[0] === 'entries');
      expect(entriesCall !== undefined).to.equal(true);
      expect(entriesCall!.length).to.be.at.least(2);
      expect(entriesCall![1]).to.equal(initial);
    } finally {
      el.requestUpdate = orig;
    }
  });

  it('skips re-render, DOM height reads, and scrollTop sync when filters drop all appended lines', async () => {
    const el = await fixture<LyraLogViewer>(html`
      <lr-log-viewer
        without-toolbar
        follow
        .levels=${['error']}
        .entries=${[
          { level: 'error', message: 'Error 1' },
          { level: 'error', message: 'Error 2' },
        ]}
      ></lr-log-viewer>
    `);
    await settled(el);

    const viewport = viewportOf(el);
    const scrollProto = Object.getOwnPropertyDescriptor(Element.prototype, 'scrollTop')!;
    let scrollReads = 0;
    let scrollWrites = 0;
    let rectReads = 0;
    let updateRequests = 0;
    const origRequestUpdate = el.requestUpdate.bind(el);
    const origViewportRect = viewport.getBoundingClientRect.bind(viewport);

    Object.defineProperty(viewport, 'scrollTop', {
      configurable: true,
      get() {
        scrollReads += 1;
        return scrollProto.get!.call(this) as number;
      },
      set(val: number) {
        scrollWrites += 1;
        scrollProto.set!.call(this, val);
      },
    });
    viewport.getBoundingClientRect = () => {
      rectReads += 1;
      return origViewportRect();
    };
    el.requestUpdate = ((...args: Parameters<typeof el.requestUpdate>) => {
      updateRequests += 1;
      return origRequestUpdate(...args);
    }) as typeof el.requestUpdate;

    try {
      const batch = Array.from({ length: 1_000 }, (_, i) => ({
        level: 'info' as const,
        message: `Filtered noise ${i}`,
      }));
      el.append(batch);
      await el.updateComplete;
      await Promise.resolve();
      expect(updateRequests, 'withoutToolbar skips re-render entirely').to.equal(0);
      expect(scrollReads, 'no scrollTop reads').to.equal(0);
      expect(scrollWrites, 'no scrollTop writes').to.equal(0);
      expect(rectReads, 'no getBoundingClientRect reads').to.equal(0);
      expect(el.entries.length).to.equal(1_002);
    } finally {
      Reflect.deleteProperty(viewport, 'scrollTop');
      Reflect.deleteProperty(viewport, 'getBoundingClientRect');
      el.requestUpdate = origRequestUpdate;
    }

    // With toolbar visible, level counts still update while skipping row measurement and scrollTop writes.
    el.withoutToolbar = false;
    await settled(el);
    let toolbarScrollWrites = 0;
    let toolbarRectReads = 0;
    Object.defineProperty(viewport, 'scrollTop', {
      configurable: true,
      get() {
        return scrollProto.get!.call(this) as number;
      },
      set(val: number) {
        toolbarScrollWrites += 1;
        scrollProto.set!.call(this, val);
      },
    });
    viewport.getBoundingClientRect = () => {
      toolbarRectReads += 1;
      return origViewportRect();
    };
    try {
      el.append([{ level: 'info', message: 'Noise for toolbar count' }]);
      await el.updateComplete;
      await Promise.resolve();
      expect(toolbarScrollWrites).to.equal(0);
      expect(toolbarRectReads).to.equal(0);
      const infoCount = el.shadowRoot!.querySelector('[part~="level-filter-info"] [part="level-count"]')?.textContent?.trim();
      expect(infoCount).to.equal('1,001');
    } finally {
      Reflect.deleteProperty(viewport, 'scrollTop');
      Reflect.deleteProperty(viewport, 'getBoundingClientRect');
    }

    // Transitioning from 0 retained entries to non-matching entries still switches empty-state copy.
    const emptyFiltered = await fixture<LyraLogViewer>(html`
      <lr-log-viewer without-toolbar .levels=${['error']}></lr-log-viewer>
    `);
    await settled(emptyFiltered);
    expect(emptyFiltered.shadowRoot!.querySelector('[part="empty"]')?.textContent?.trim()).to.equal('No log entries');
    emptyFiltered.append([{ level: 'info', message: 'Filtered out' }]);
    await emptyFiltered.updateComplete;
    expect(emptyFiltered.shadowRoot!.querySelector('[part="empty"]')?.textContent?.trim()).to.equal('No matching log entries');

    // First eviction of non-matching entries mounts the limit banner and marks layout dirty;
    // subsequent non-matching evictions update the banner text without viewport height reads.
    const capped = await fixture<LyraLogViewer>(html`
      <lr-log-viewer
        without-toolbar
        max-entries="3"
        .levels=${['error']}
        .entries=${[
          { level: 'info', message: 'Old info 1' },
          { level: 'info', message: 'Old info 2' },
          { level: 'error', message: 'Kept error' },
        ]}
      ></lr-log-viewer>
    `);
    await settled(capped);
    expect(capped.shadowRoot!.querySelector('[part="limit"]') === null).to.equal(true);
    capped.append([{ level: 'info', message: 'Drop 1' }]);
    await settled(capped);
    expect(capped.shadowRoot!.querySelector('[part="limit"]')?.textContent).to.include('4');

    const cappedViewport = viewportOf(capped);
    let cappedRectReads = 0;
    const origCappedRect = cappedViewport.getBoundingClientRect.bind(cappedViewport);
    cappedViewport.getBoundingClientRect = () => {
      cappedRectReads += 1;
      return origCappedRect();
    };
    try {
      capped.append([{ level: 'info', message: 'Drop 2' }]);
      await capped.updateComplete;
      await Promise.resolve();
      expect(cappedRectReads).to.equal(0);
      expect(capped.shadowRoot!.querySelector('[part="limit"]')?.textContent).to.include('5');
    } finally {
      Reflect.deleteProperty(cappedViewport, 'getBoundingClientRect');
    }
  });
});

describe('<lr-log-viewer> focus outside the rendered rows', () => {
  const focusedEntry = (el: LyraLogViewer): string | undefined =>
    /^Entry \d+/.exec(el.shadowRoot!.activeElement?.closest('[part~="entry"]')?.querySelector('[part="message"]')?.textContent ?? '')?.[0];

  for (const part of ['row', 'copy-button']) {
    it(`stays on the ${part} of its entry while it is scrolled away and earlier entries are filtered out`, async () => {
      const el = await mount(entries(600));
      const viewport = viewportOf(el);
      viewport.scrollTop = viewport.scrollHeight * 0.85;
      await settled(el);
      const name = firstShown(el);
      expect(Number(name.slice(6))).to.be.greaterThan(400);
      await focusByKeyboard(rowOf(el, name)!.querySelector<HTMLElement>(`[part~="${part}"]`)!);
      viewport.scrollTop = 0;
      await settled(el);
      expect(focusedEntry(el), 'scrolled away').to.equal(name);
      el.regex = true;
      el.query = 'Entry [3-5]\\d\\d ';
      await settled(el);
      expect(focusedEntry(el), 'filtered').to.equal(name);
    });
  }

  it('caps measurement passes per frame, keeps smooth scroll intact on wrap toggle, cancels pending tail on reveal or follow loss, and chases growing tail rows', async () => {
    // 1. MAX_PASSES_PER_FRAME caps synchronous measurement passes at 8 before deferring to onLayout (L129-131).
    const capVp = await fixture<HTMLDivElement>(html`
      <div style="height:100px;width:200px;overflow:auto">
        <div part="list">
          ${Array.from({ length: 12 }, (_, i) => html`<div part="entry" style="height:20px">Row ${i}</div>`)}
        </div>
      </div>
    `);
    const capEntryEls = Array.from(capVp.querySelectorAll<HTMLElement>('[part="entry"]'));
    const capRecords = capEntryEls.map((_, i) => ({
      key: `cap-${i}`,
      sequence: i,
      entry: { message: `Row ${i}` },
      level: 'info' as const,
      timestampMs: undefined,
      rawTimestamp: undefined,
      source: undefined,
      message: `Row ${i}`,
      note: undefined,
      fields: undefined,
      hasFields: false,
    }));
    let capTotalUpdates = 0;
    let capPendingUpdate = false;
    let capCtrl!: LogScrollController;
    const capHost = Object.assign(capVp, {
      addController() {},
      removeController() {},
      requestUpdate() {
        capTotalUpdates += 1;
        if (capTotalUpdates < capEntryEls.length) {
          capEntryEls[capTotalUpdates]!.style.height = '44px';
        }
        if (!capPendingUpdate) {
          capPendingUpdate = true;
          queueMicrotask(() => {
            capPendingUpdate = false;
            capCtrl.hostUpdated();
          });
        }
      },
      updateComplete: Promise.resolve(true),
    }) as unknown as HTMLElement & {
      addController(c: unknown): void;
      removeController(c: unknown): void;
      requestUpdate(): void;
      updateComplete: Promise<boolean>;
    };
    capCtrl = new LogScrollController(capHost, {
      viewport: () => capVp,
      following: () => false,
      prefersReducedMotion: () => true,
      isExpanded: () => false,
      onLeaveTail() {},
    });
    capCtrl.geometry.sync(capRecords, 0);
    capCtrl.setRendered(capRecords);
    capEntryEls[0]!.style.height = '44px';
    capCtrl.hostUpdated();
    for (let i = 0; i < 30; i += 1) await Promise.resolve();
    expect(capTotalUpdates).to.equal(8);
    await waitUntil(() => capTotalUpdates >= 12, 'onLayout resumed remaining passes on next frame');
    capCtrl.hostDisconnected();

    // 2. restore() returns early while smooth scroll is active instead of snapping immediately to bottom (L167).
    const smoothViewer = await fixture<LyraLogViewer>(html`
      <lr-log-viewer style="display:block;height:200px;width:260px" data-lr-motion="normal" .follow=${false} .entries=${entries(200)}></lr-log-viewer>
    `);
    await settled(smoothViewer);
    const smoothVp = viewportOf(smoothViewer);
    expect(smoothVp.scrollTop).to.equal(0);
    smoothViewer.shadowRoot!.querySelector<HTMLButtonElement>('[part="jump-to-latest"]')!.click();
    smoothViewer.wrap = !smoothViewer.wrap;
    await smoothViewer.updateComplete;
    expect(smoothVp.scrollTop).to.be.lessThan((smoothVp.scrollHeight - smoothVp.clientHeight) / 2);

    // 3. reveal() clears pending 'tail' so an in-view prev-match click does not jump to newly appended rows (L270).
    const revealViewer = await fixture<LyraLogViewer>(html`
      <lr-log-viewer style="display:block;height:200px;width:320px" follow query="match"
        .entries=${Array.from({ length: 200 }, (_, i) => ({ level: 'info' as const, message: `Row ${i} match` }))}></lr-log-viewer>
    `);
    await settled(revealViewer);
    const revealVp = viewportOf(revealViewer);
    revealViewer.shadowRoot!.querySelector<HTMLButtonElement>('[part="prev-match"]')!.click();
    await settled(revealViewer);
    const beforeAppendTop = revealVp.scrollTop;
    revealViewer.append(Array.from({ length: 30 }, (_, i) => ({ level: 'info' as const, message: `Added ${i} match` })));
    revealViewer.shadowRoot!.querySelector<HTMLButtonElement>('[part="prev-match"]')!.click();
    await revealViewer.updateComplete;
    await nextFrame();
    expect(Math.abs(revealVp.scrollTop - beforeAppendTop)).to.be.lessThan(50);

    // 4. watchSmooth() finishes after idle frames and calls pinToTail() when the tail grew during smooth scroll (L428).
    const chaseVp = await fixture<HTMLDivElement>(html`
      <div style="height:100px;overflow:auto"><div id="spacer" style="height:600px"></div></div>
    `);
    const spacer = chaseVp.querySelector<HTMLElement>('#spacer')!;
    let chaseCtrl!: LogScrollController;
    const chaseHost = Object.assign(chaseVp, {
      addController() {},
      removeController() {},
      requestUpdate() {
        queueMicrotask(() => { chaseCtrl.hostUpdated(); });
      },
      updateComplete: Promise.resolve(true),
    }) as unknown as HTMLElement & {
      addController(c: unknown): void;
      removeController(c: unknown): void;
      requestUpdate(): void;
      updateComplete: Promise<boolean>;
    };
    chaseCtrl = new LogScrollController(chaseHost, {
      viewport: () => chaseVp,
      following: () => true,
      prefersReducedMotion: () => false,
      isExpanded: () => false,
      onLeaveTail() {},
    });
    // Calibrate initial viewport height (100px) so a fallback measure() does not see a spurious resize.
    chaseCtrl.hostUpdated();
    await Promise.resolve();
    await Promise.resolve();
    chaseVp.scrollTo = (() => {
      // Simulate smooth scroll settling near the initial goal (500) while new rows grow the tail to 1100.
      chaseVp.scrollTop = 480;
      spacer.style.height = '1200px';
    }) as typeof chaseVp.scrollTo;
    chaseCtrl.scrollToTail();
    await waitUntil(() => !chaseCtrl.smooth, 'watchSmooth finished after idle frames', { timeout: 2000 });
    await Promise.resolve();
    await Promise.resolve();
    expect(chaseVp.scrollTop).to.be.at.least(1050);
    chaseCtrl.hostDisconnected();

    // 5. LogScrollController.applyPending() aborts pending 'tail' when following() becomes false (L448-452).
    const vp = await fixture<HTMLDivElement>(html`<div style="height:100px;overflow:auto"><div style="height:800px"></div></div>`);
    let following = true;
    const fakeHost = Object.assign(vp, {
      addController() {},
      removeController() {},
      requestUpdate() {},
      updateComplete: Promise.resolve(true),
    }) as unknown as HTMLElement & {
      addController(c: unknown): void;
      removeController(c: unknown): void;
      requestUpdate(): void;
      updateComplete: Promise<boolean>;
    };
    const ctrl = new LogScrollController(fakeHost, {
      viewport: () => vp,
      following: () => following,
      prefersReducedMotion: () => true,
      isExpanded: () => false,
      onLeaveTail() {},
    });
    ctrl.pinToTail();
    following = false;
    ctrl.hostUpdated();
    expect(vp.scrollTop).to.equal(0);
    ctrl.hostDisconnected();
  });
});
