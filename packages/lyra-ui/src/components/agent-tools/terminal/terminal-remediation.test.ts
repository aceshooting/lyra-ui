import { setForcedColors } from '../../../../test/wtr-media.js';
import { expect, fixture, html, oneEvent, waitUntil } from '@open-wc/testing';
import { render } from 'lit';
import { ANNOUNCEMENT_SINK_ATTRIBUTE } from '../../../internal/announcer.js';
import '../../lr-terminal.js';
import type { LyraTerminal } from '../../lr-terminal.js';
import type { LyraAnchor, LyraHighlight } from '../../../internal/document-anchors.js';
import type { LyraTerminalOverflowDetail } from './terminal.class.js';
import { focusByKeyboard } from '../../../../test/wtr-focus.js';
import { hoverUntilMatched, resetMouse, settlePointer } from '../../../../test/wtr-mouse.js';

it('clears rendered match markers when a later query has no matches', async () => {
  const el = await fixture<LyraTerminal>(html`<lr-terminal content="error: first&#10;info: next"></lr-terminal>`);
  const list = el.shadowRoot!.querySelector('lr-virtual-list')!;
  expect(await el.search('error')).to.equal(1);
  await waitUntil(() => list.shadowRoot!.querySelectorAll('[data-match="active"]').length === 1);
  expect(await el.search('missing')).to.equal(0);
  await waitUntil(() => list.shadowRoot!.querySelectorAll('[data-match]').length === 0, 'old search markers should be removed');
  expect(list.shadowRoot!.querySelectorAll('[part~="line-active-match"]').length).to.equal(0);
  expect(await el.searchNext()).to.equal(false);
  expect(await el.search('info')).to.equal(1);
  await waitUntil(() => list.shadowRoot!.querySelector('[data-line-number="2"]')?.getAttribute('data-match') === 'active');
  el.clearSearch();
  await el.updateComplete;
  await waitUntil(() => list.shadowRoot!.querySelectorAll('[data-match]').length === 0);
});

it('clears removed content and restores the empty default', async () => {
  const el = await fixture<LyraTerminal>(html`<lr-terminal content="Before"></lr-terminal>`);
  el.removeAttribute('content');
  await el.updateComplete;
  expect(el.content).to.equal('');
  expect(el.getPlainText()).to.equal('');
  el.setAttribute('content', '');
  await el.updateComplete;
  expect(el.content).to.equal('');
  el.setAttribute('content', 'After');
  await el.updateComplete;
  expect(el.getPlainText()).to.equal('After');
});

async function settleAnnouncement(el: LyraTerminal): Promise<void> {
  await el.updateComplete;
  // wait-reason: callers also assert exact post-throttle region text (incl. unchanged text); the announcer throttle is a real timer
  await new Promise((resolve) => setTimeout(resolve, 30));
}

it('announces only the rewritten line on a carriage-return progress update, not the whole scrollback', async () => {
  const el = await fixture<LyraTerminal>(html`<lr-terminal announce-output></lr-terminal>`);
  const region = el.shadowRoot!.querySelector('[part="announcer"]')!;
  el.write(`${Array.from({ length: 100 }, (_, index) => `line ${index + 1}`).join('\n')}\n`);
  await settleAnnouncement(el);
  el.write('Downloading 44%');
  await settleAnnouncement(el);
  expect(region.textContent).to.equal('Downloading 44%');
  el.write('\rDownloading 45%');
  await settleAnnouncement(el);
  expect(region.textContent).to.equal('Downloading 45%');
  el.write('\rDownloading 46%\nDone');
  await settleAnnouncement(el);
  expect(region.textContent).to.equal('Downloading 46%\nDone');
});

it('announces only appended output once the scrollback ceiling trims old lines', async () => {
  const el = await fixture<LyraTerminal>(html`<lr-terminal announce-output max-scrollback="3"></lr-terminal>`);
  const region = el.shadowRoot!.querySelector('[part="announcer"]')!;
  el.write('alpha\nbeta\ngamma');
  await settleAnnouncement(el);
  el.write('\ndelta');
  await settleAnnouncement(el);
  expect(el.getPlainText()).to.equal('beta\ngamma\ndelta');
  expect(region.textContent).to.equal('delta');
  el.write(' and more\nepsilon');
  await settleAnnouncement(el);
  expect(region.textContent).to.equal(' and more\nepsilon');
});

it('keeps search matches exact as writes append, rewrite and trim lines', async () => {
  const el = await fixture<LyraTerminal>(html`<lr-terminal max-scrollback="4"></lr-terminal>`);
  el.write('error one\ninfo\nerror two');
  expect(await el.search('error')).to.equal(2);
  let changed = oneEvent(el, 'lr-search-change');
  el.write('\nerror three');
  expect((await changed).detail.matchCount).to.equal(3);
  changed = oneEvent(el, 'lr-search-change');
  el.write('\rwarning three');
  expect((await changed).detail.matchCount).to.equal(2);
  changed = oneEvent(el, 'lr-search-change');
  el.write('\nerror four\nerror five');
  expect((await changed).detail.matchCount).to.equal(3);
  expect(el.getPlainText()).to.equal('error two\nwarning three\nerror four\nerror five');
});

it('keeps its highlight snapshot when a parent re-render re-commits the same array', async () => {
  const highlights = [{ id: 'h1', anchor: { kind: 'line-range' as const, start: 1 }, label: 'First' }];
  const host = document.createElement('div');
  document.body.append(host);
  try {
    const renderParent = (status: string): void => {
      render(html`<p>${status}</p><lr-terminal content="one" .highlights=${highlights}></lr-terminal>`, host);
    };
    renderParent('first');
    const el = host.querySelector('lr-terminal') as LyraTerminal;
    await el.updateComplete;
    const snapshot = el.highlights;
    renderParent('second');
    await el.updateComplete;
    expect(el.highlights === snapshot).to.equal(true);
  } finally {
    render(html``, host);
    host.remove();
  }
});

const insetFocusRing = (el: HTMLElement): boolean => {
  const style = getComputedStyle(el);
  return parseFloat(style.outlineOffset) <= -parseFloat(style.outlineWidth);
};

it('draws a focused highlighted line ring inside the scroller', async () => {
  const el = await fixture<LyraTerminal>(html`<lr-terminal></lr-terminal>`);
  el.write('a\nb\nc');
  el.highlights = [{ id: 'h1', anchor: { kind: 'line-range', start: 2, end: 2 }, tone: 'warning' }];
  await el.updateComplete;
  const list = el.shadowRoot!.querySelector('lr-virtual-list')!;
  await waitUntil(() => list.shadowRoot!.querySelector('[data-line-number="2"]') !== null);
  const line = list.shadowRoot!.querySelector('[data-line-number="2"]') as HTMLElement;
  await focusByKeyboard(line);
  expect(insetFocusRing(line)).to.equal(true);
});

it('does not leak the internal lr-virtual-scroll event', async () => {
  const el = await fixture<LyraTerminal>(html`<lr-terminal content="a&#10;b"></lr-terminal>`);
  let count = 0;
  el.addEventListener('lr-virtual-scroll', () => count++);
  el.shadowRoot!.querySelector('lr-virtual-list')!.dispatchEvent(
    new CustomEvent('lr-virtual-scroll', { bubbles: true, composed: true, detail: { start: 0, end: 1 } }),
  );
  expect(count).to.equal(0);
});

it('emits lr-text-select once for an unchanged viewport selection across key and pointer releases', async () => {
  const el = await fixture<LyraTerminal>(html`<lr-terminal content="first&#10;second"></lr-terminal>`);
  const list = el.shadowRoot!.querySelector('lr-virtual-list')!;
  await waitUntil(() => list.shadowRoot!.querySelector('[data-line-number="1"]') !== null);
  const line = list.shadowRoot!.querySelector('[data-line-number="1"]') as HTMLElement;
  const range = document.createRange();
  range.selectNodeContents(line);
  const selection = { isCollapsed: false, anchorNode: line, focusNode: line, getRangeAt: () => range } as unknown as Selection;
  (list.shadowRoot as unknown as { getSelection: () => Selection }).getSelection = () => selection;
  let count = 0;
  el.addEventListener('lr-text-select', () => count++);
  const viewport = el.shadowRoot!.querySelector('[part="viewport"]')!;
  viewport.dispatchEvent(new KeyboardEvent('keyup', { key: 'Shift', bubbles: true }));
  expect(count).to.equal(1);
  viewport.dispatchEvent(new PointerEvent('pointerup', { bubbles: true }));
  expect(count).to.equal(1);
  (selection as { isCollapsed: boolean }).isCollapsed = true;
  viewport.dispatchEvent(new PointerEvent('pointerup', { bubbles: true }));
  (selection as { isCollapsed: boolean }).isCollapsed = false;
  viewport.dispatchEvent(new PointerEvent('pointerup', { bubbles: true }));
  expect(count).to.equal(2);
});

it('reports a viewport selection that settles without a pointer or key release over the viewport', async () => {
  const el = await fixture<LyraTerminal>(html`<lr-terminal content="first&#10;second"></lr-terminal>`);
  const list = el.shadowRoot!.querySelector('lr-virtual-list')!;
  await waitUntil(() => list.shadowRoot!.querySelector('[data-line-number="2"]') !== null);
  const line = list.shadowRoot!.querySelector('[data-line-number="2"]') as HTMLElement;
  const range = document.createRange();
  range.selectNodeContents(line);
  const selection = { isCollapsed: false, anchorNode: line, focusNode: line, getRangeAt: () => range } as unknown as Selection;
  (list.shadowRoot as unknown as { getSelection: () => Selection }).getSelection = () => selection;
  // The page-level selection stream routes by the selected node; a plain range-shaped selection
  // keeps the routing deterministic in engines that refuse a page range inside a shadow tree.
  const originalGetSelection = window.getSelection;
  window.getSelection = () => ({ rangeCount: 1, isCollapsed: false, getRangeAt: () => range }) as unknown as Selection;
  try {
    const listener = oneEvent(el, 'lr-text-select');
    document.dispatchEvent(new Event('selectionchange'));
    const event = (await listener) as CustomEvent<{ text: string; anchor: unknown }>;
    expect(event.detail.text).to.equal('second');
    expect(event.detail.anchor).to.deep.equal({ kind: 'line-range', start: 2, end: 2 });
  } finally {
    window.getSelection = originalGetSelection;
  }
});

it('announces and shows a note once over-long input is omitted, and clears it with the buffer', async () => {
  const el = await fixture<LyraTerminal>(html`<lr-terminal></lr-terminal>`);
  expect(el.shadowRoot!.querySelector('[part="limit"]') === null).to.equal(true);
  el.strings = { terminalOutputTruncated: 'Output exceeded the limit' };
  el.write('x'.repeat(1_000_001));
  await el.updateComplete;
  const note = el.shadowRoot!.querySelector('[part="limit"]');
  expect(note?.getAttribute('role')).to.equal('note');
  expect(note?.textContent).to.equal('Output exceeded the limit');
  const sink = () => document.querySelector(`[${ANNOUNCEMENT_SINK_ATTRIBUTE}="polite"]`)?.textContent;
  await waitUntil(() => sink()?.includes('Output exceeded the limit') === true);
  el.write('x'.repeat(20_001));
  await el.updateComplete;
  expect(el.shadowRoot!.querySelectorAll('[part="limit"]').length).to.equal(1);
  el.clear();
  await el.updateComplete;
  expect(el.shadowRoot!.querySelector('[part="limit"]') === null).to.equal(true);
});

it('announces copy success through the shared sink', async () => {
  const original = Object.getOwnPropertyDescriptor(navigator, 'clipboard');
  Object.defineProperty(navigator, 'clipboard', { configurable: true, value: { writeText: () => Promise.resolve() } });
  try {
    const el = await fixture<LyraTerminal>(html`<lr-terminal content="hello"></lr-terminal>`);
    el.shadowRoot!.querySelector<HTMLElement>('[part="copy-button"]')!.click();
    await waitUntil(() => (document.querySelector(`[${ANNOUNCEMENT_SINK_ATTRIBUTE}="polite"]`)?.textContent ?? '').includes('Copied'));
  } finally {
    if (original) Object.defineProperty(navigator, 'clipboard', original);
    else Reflect.deleteProperty(navigator, 'clipboard');
  }
});

it('leaves modified highlight activation and modified End to the reader', async () => {
  const el = await fixture<LyraTerminal>(html`<lr-terminal content="a" .highlights=${[{ id: 'h', anchor: { kind: 'line-range', start: 1 } }]}></lr-terminal>`);
  const list = el.shadowRoot!.querySelector('lr-virtual-list')!;
  await waitUntil(() => Boolean(list.shadowRoot!.querySelector('[data-line-number="1"]')));
  const line = list.shadowRoot!.querySelector('[data-line-number="1"]')!;
  let calls = 0;
  el.addEventListener('lr-highlight-activate', () => calls++);
  const key = new KeyboardEvent('keydown', { key: 'Enter', ctrlKey: true, bubbles: true, composed: true, cancelable: true });
  line.dispatchEvent(key);
  expect(key.defaultPrevented).to.equal(false);
  expect(calls).to.equal(0);
  line.dispatchEvent(new KeyboardEvent('keydown', { key: 'Enter', bubbles: true, composed: true }));
  expect(calls).to.equal(1);
  el.follow = false;
  el.shadowRoot!.querySelector('[part="viewport"]')!.dispatchEvent(new KeyboardEvent('keydown', { key: 'End', isComposing: true }));
  expect(el.follow).to.equal(false);
  el.shadowRoot!.querySelector('[part="viewport"]')!.dispatchEvent(new KeyboardEvent('keydown', { key: 'End' }));
  expect(el.follow).to.equal(true);
});

it('ignores an unrelated page selection released over the terminal viewport', async () => {
  const root = await fixture<HTMLDivElement>(html`<div><p>Page text</p><lr-terminal content="log"></lr-terminal></div>`);
  const el = root.querySelector('lr-terminal')!;
  await el.updateComplete;
  const range = document.createRange();
  range.selectNodeContents(root.querySelector('p')!);
  const list = el.shadowRoot!.querySelector('lr-virtual-list')!;
  const shadow = list.shadowRoot as ShadowRoot & { getSelection?: () => Selection | null };
  Object.defineProperty(shadow, 'getSelection', { configurable: true, value: () => ({ isCollapsed: false, getRangeAt: () => range }) });
  let selections = 0;
  el.addEventListener('lr-text-select', () => selections++);
  el.shadowRoot!.querySelector('[part="viewport"]')!.dispatchEvent(new PointerEvent('pointerup'));
  expect(selections).to.equal(0);
});

it('keeps the focus ring on a focused match line and tints only interactive lines under the pointer', async () => {
  const el = await fixture<LyraTerminal>(html`<lr-terminal content="error: first&#10;plain line"></lr-terminal>`);
  el.highlights = [{ id: 'h', anchor: { kind: 'line-range', start: 1, end: 1 } }];
  await el.updateComplete;
  const list = el.shadowRoot!.querySelector('lr-virtual-list')!;
  expect(await el.search('error')).to.equal(1);
  await waitUntil(() => list.shadowRoot!.querySelectorAll('[data-match="active"]').length === 1);
  const line = list.shadowRoot!.querySelector<HTMLElement>('[data-line-number="1"]')!;
  expect(getComputedStyle(line).boxShadow).to.contain('inset');
  await focusByKeyboard(line);
  const style = getComputedStyle(line);
  expect(style.outlineWidth).to.equal('3px');
  expect(style.boxShadow).to.contain('inset');
  const plain = list.shadowRoot!.querySelector<HTMLElement>('[data-line-number="2"]')!;
  const resting = getComputedStyle(plain).backgroundColor;
  await hoverUntilMatched(plain, 'plain line hover');
  await settlePointer();
  expect(getComputedStyle(plain).backgroundColor).to.equal(resting);
  await resetMouse();
});

it('keeps a search marker and a separate focus outline in forced colors', async () => {
  try {
    await setForcedColors('active');
    const el = await fixture<LyraTerminal>(html`<lr-terminal content="error"></lr-terminal>`);
    el.highlights = [{ id: 'h', anchor: { kind: 'line-range', start: 1, end: 1 } }];
    await el.updateComplete;
    await el.search('error');
    const list = el.shadowRoot!.querySelector('lr-virtual-list')!;
    await waitUntil(() => list.shadowRoot!.querySelector('[data-match="active"]') !== null);
    const line = list.shadowRoot!.querySelector<HTMLElement>('[data-match="active"]')!;
    await focusByKeyboard(line);
    expect(getComputedStyle(line).borderInlineStartStyle).to.equal('solid');
    expect(getComputedStyle(line).outlineStyle).to.equal('solid');
  } finally { await setForcedColors('none'); }
});

it('validates lineSource.indexOfKey bounds and omits keyFunction so virtual-list uses source indexing', async () => {
  const el = await fixture<LyraTerminal>(html`<lr-terminal></lr-terminal>`);
  const list = el.shadowRoot!.querySelector('lr-virtual-list') as HTMLElement & {
    keyFunction?: unknown;
    source?: { indexOfKey?: (key: string | number) => number };
  };
  expect(list.keyFunction).to.equal(undefined);
  expect(list.source!.indexOfKey!(1)).to.equal(-1);

  el.write('alpha\nbeta\ngamma');
  await el.updateComplete;
  expect(list.source!.indexOfKey!(1)).to.equal(0);
  expect(list.source!.indexOfKey!(3)).to.equal(2);
  expect(list.source!.indexOfKey!(0)).to.equal(-1);
  expect(list.source!.indexOfKey!(4)).to.equal(-1);
  expect(list.source!.indexOfKey!(1.5)).to.equal(-1);
  expect(list.source!.indexOfKey!(Number.NaN)).to.equal(-1);
  expect(list.source!.indexOfKey!('1')).to.equal(-1);
  expect(getComputedStyle(el.shadowRoot!.querySelector('[part="toolbar"]')!).flexWrap).to.equal('wrap');
});

it('ignores an empty selection with rangeCount === 0 and suppresses disconnected/initial-mount announcements', async () => {
  const el = await fixture<LyraTerminal>(html`<lr-terminal .content=${'x'.repeat(1_000_001)}></lr-terminal>`);
  expect(el.shadowRoot!.querySelector('[part="limit"]')).to.exist;
  const polite = () => document.querySelector(`[${ANNOUNCEMENT_SINK_ATTRIBUTE}="polite"]`)?.textContent ?? '';
  expect(polite()).not.to.include('truncated');

  const list = el.shadowRoot!.querySelector('lr-virtual-list')!;
  const shadow = list.shadowRoot as ShadowRoot & { getSelection?: () => Selection | null };
  Object.defineProperty(shadow, 'getSelection', {
    configurable: true,
    value: () => ({ isCollapsed: false, rangeCount: 0, getRangeAt: () => { throw new Error('rangeCount is 0'); } }),
  });
  let selections = 0;
  el.addEventListener('lr-text-select', () => selections++);
  expect(() => {
    el.shadowRoot!.querySelector('[part="viewport"]')!.dispatchEvent(new PointerEvent('pointerup'));
  }).not.to.throw();
  expect(selections).to.equal(0);

  el.remove();
  el.write('disconnected-only-output');
  await new Promise((resolve) => setTimeout(resolve, 30));
  expect(polite()).not.to.include('disconnected-only-output');
});

it('preserves auto-height measurements and active scroll corrections across highlight and search updates', async () => {
  const longLine = 'wrapped-token '.repeat(200);
  const el = await fixture<LyraTerminal>(html`<lr-terminal .content=${`${longLine}\ntarget line`}></lr-terminal>`);
  const list = el.shadowRoot!.querySelector('lr-virtual-list') as HTMLElement & {
    updateComplete: Promise<boolean>;
    offsetForIndex(index: number): number;
    scrollToIndex(index: number, options?: { align?: 'start' | 'center' | 'end'; behavior?: 'auto' | 'smooth' }): void;
  };
  await waitUntil(() => list.offsetForIndex(1) > 80, 'wrapped first line should measure above the default estimate');
  const measuredOffset = list.offsetForIndex(1);

  el.highlights = [{ id: 'h1', anchor: { kind: 'line-range', start: 2, end: 2 } }];
  await el.updateComplete;
  await list.updateComplete;
  expect(list.offsetForIndex(1)).to.equal(measuredOffset);

  el.activeHighlightId = 'h1';
  await el.updateComplete;
  await list.updateComplete;
  expect(list.offsetForIndex(1)).to.equal(measuredOffset);

  expect(await el.search('target')).to.equal(1);
  expect(list.offsetForIndex(1)).to.equal(measuredOffset);
  expect(list.shadowRoot!.querySelector('[data-line-number="2"]')?.getAttribute('data-match')).to.equal('active');

  const tallLines = Array.from({ length: 39 }, (_, index) => `row-${index + 1} ${'wrapped '.repeat(60)}`);
  tallLines.push('bottom-sentinel');
  const scrollEl = await fixture<LyraTerminal>(html`<lr-terminal .follow=${false} .content=${tallLines.join('\n')}></lr-terminal>`);
  const scrollList = scrollEl.shadowRoot!.querySelector('lr-virtual-list') as typeof list;
  await waitUntil(() => scrollList.shadowRoot!.querySelector('[data-line-number="1"]') !== null);

  // Do not accept the estimated window before the wrapped line above the target is measured.
  const estimatedHeight = scrollList.offsetForIndex(39) - scrollList.offsetForIndex(38);
  scrollList.scrollToIndex(39, { align: 'end', behavior: 'auto' });
  scrollEl.highlights = [{ id: 'last', anchor: { kind: 'line-range', start: 40, end: 40 } }];
  scrollEl.activeHighlightId = 'last';
  await waitUntil(() => {
    const row = scrollList.shadowRoot!.querySelector<HTMLElement>('[data-line-number="40"]');
    const scroller = scrollList.shadowRoot!.querySelector<HTMLElement>('[part="base"]');
    if (!row || !scroller) return false;
    if (scrollList.offsetForIndex(39) - scrollList.offsetForIndex(38) <= estimatedHeight) return false;
    const rowRect = row.getBoundingClientRect();
    const scrollerRect = scroller.getBoundingClientRect();
    return rowRect.top >= scrollerRect.top - 2 && rowRect.bottom <= scrollerRect.bottom + 2;
  }, 'scroll correction should still converge on the target line after highlight updates');
  expect(scrollEl.follow).to.be.true;
});

it('refreshes active search markers on searchNext and searchPrevious even when scrollTargetLineNumber is unchanged', async () => {
  const el = await fixture<LyraTerminal>(html`<lr-terminal content="alpha&#10;hit one&#10;hit two"></lr-terminal>`);
  const list = el.shadowRoot!.querySelector('lr-virtual-list')!;
  expect(await el.search('hit')).to.equal(2);
  // A non-active match carries an empty data-match; only the active one reads 'active'.
  expect(list.shadowRoot!.querySelector('[data-line-number="2"]')?.getAttribute('data-match')).to.equal('active');
  expect(list.shadowRoot!.querySelector('[data-line-number="3"]')?.getAttribute('data-match')).to.equal('');

  const events: Array<{ activeIndex: number }> = [];
  el.addEventListener('lr-search-change', (event) => {
    events.push((event as CustomEvent<{ activeIndex: number }>).detail);
  });

  // Pre-position scrollTargetLineNumber on line 3 so searchNext() leaves it unchanged.
  expect(await el.scrollToAnchor({ kind: 'line-range', start: 3 })).to.equal(true);
  const nextPromise = el.searchNext();
  expect(events.length).to.equal(1);
  expect(events[0]!.activeIndex).to.equal(1);
  expect(await nextPromise).to.equal(true);
  expect(list.shadowRoot!.querySelector('[data-line-number="3"]')?.getAttribute('data-match')).to.equal('active');
  expect(list.shadowRoot!.querySelector('[data-line-number="2"]')?.getAttribute('data-match')).to.equal('');

  // Pre-position scrollTargetLineNumber on line 2 so searchPrevious() leaves it unchanged.
  expect(await el.scrollToAnchor({ kind: 'line-range', start: 2 })).to.equal(true);
  const prevPromise = el.searchPrevious();
  expect(events.length).to.equal(2);
  expect(events[1]!.activeIndex).to.equal(0);
  expect(await prevPromise).to.equal(true);
  expect(list.shadowRoot!.querySelector('[data-line-number="2"]')?.getAttribute('data-match')).to.equal('active');
  expect(list.shadowRoot!.querySelector('[data-line-number="3"]')?.getAttribute('data-match')).to.equal('');
});

it('ignores throwing getters, null, non-finite, fractional, and inverted line-range anchors', async () => {
  const el = await fixture<LyraTerminal>(html`<lr-terminal content="one&#10;two&#10;three"></lr-terminal>`);
  const list = el.shadowRoot!.querySelector('lr-virtual-list') as HTMLElement & { updateComplete: Promise<boolean> };
  let getterCalls = 0;

  const throwingKind = {};
  Object.defineProperty(throwingKind, 'kind', {
    enumerable: true,
    get() { getterCalls += 1; throw new Error('kind getter should not run'); },
  });
  const throwingStart = { kind: 'line-range' };
  Object.defineProperty(throwingStart, 'start', {
    enumerable: true,
    get() { getterCalls += 1; throw new Error('start getter should not run'); },
  });
  const throwingEnd = { kind: 'line-range', start: 1 };
  Object.defineProperty(throwingEnd, 'end', {
    enumerable: true,
    get() { getterCalls += 1; throw new Error('end getter should not run'); },
  });

  const malformedAnchors: unknown[] = [
    null,
    throwingKind,
    throwingStart,
    throwingEnd,
    { kind: 'line-range', start: Number.NaN },
    { kind: 'line-range', start: Number.POSITIVE_INFINITY },
    { kind: 'line-range', start: Number.NEGATIVE_INFINITY },
    { kind: 'line-range', start: 1.5 },
    { kind: 'line-range', start: 1, end: Number.NaN },
    { kind: 'line-range', start: 1, end: Number.POSITIVE_INFINITY },
    { kind: 'line-range', start: 1, end: 2.5 },
    { kind: 'line-range', start: 3, end: 1 },
  ];

  for (const anchor of malformedAnchors) {
    expect(await el.scrollToAnchor(anchor as LyraAnchor)).to.equal(false);
  }

  el.highlights = [
    ...malformedAnchors.map((anchor, index) => ({ id: `bad-${index}`, anchor }) as unknown as LyraHighlight),
    { id: 'valid', anchor: { kind: 'line-range', start: 2, end: 2 } },
  ];
  await el.updateComplete;
  await list.updateComplete;

  expect(getterCalls).to.equal(0);
  // Only the valid highlight resolves to a line: its owner row is the one interactive row.
  const interactive = (line: number): boolean =>
    list.shadowRoot!.querySelector(`[data-line-number="${line}"]`)?.getAttribute('part')?.split(' ').includes('line-interactive') ?? false;
  expect(interactive(1)).to.equal(false);
  expect(interactive(2)).to.equal(true);
  expect(interactive(3)).to.equal(false);

  for (let index = 0; index < malformedAnchors.length; index++) {
    expect(await el.scrollToAnchor(`bad-${index}`)).to.equal(false);
  }
  expect(await el.scrollToAnchor('valid')).to.equal(true);
  expect(getterCalls).to.equal(0);
});

it('reads composed-range selections across both the terminal and virtual-list shadow roots', async () => {
  const el = await fixture<LyraTerminal>(html`<lr-terminal content="first line&#10;second line"></lr-terminal>`);
  const list = el.shadowRoot!.querySelector('lr-virtual-list')!;
  await waitUntil(() => list.shadowRoot!.querySelector('[data-line-number="2"]') !== null);
  const line1 = list.shadowRoot!.querySelector('[data-line-number="1"]')!;
  const line2 = list.shadowRoot!.querySelector('[data-line-number="2"]')!;

  const listShadow = list.shadowRoot as ShadowRoot & { getSelection?: () => Selection | null };
  const hostShadow = el.shadowRoot as ShadowRoot & { getSelection?: () => Selection | null };
  const originalListGetSelection = Object.getOwnPropertyDescriptor(listShadow, 'getSelection');
  const originalHostGetSelection = Object.getOwnPropertyDescriptor(hostShadow, 'getSelection');
  const originalWindowGetSelection = window.getSelection;
  let capturedShadowRoots: ShadowRoot[] = [];

  Object.defineProperty(listShadow, 'getSelection', { configurable: true, value: () => null });
  Object.defineProperty(hostShadow, 'getSelection', { configurable: true, value: () => null });
  window.getSelection = (() => ({
    isCollapsed: false,
    rangeCount: 0,
    getComposedRanges: ({ shadowRoots }: { shadowRoots: ShadowRoot[] }) => {
      capturedShadowRoots = shadowRoots;
      return [{
        startContainer: line1,
        startOffset: 0,
        endContainer: line2,
        endOffset: line2.childNodes.length,
        collapsed: false,
      } as StaticRange];
    },
  })) as unknown as typeof window.getSelection;

  try {
    let detail: { text: string; anchor: unknown } | undefined;
    el.addEventListener('lr-text-select', (event) => {
      detail = (event as CustomEvent<{ text: string; anchor: unknown }>).detail;
    }, { once: true });
    el.shadowRoot!.querySelector('[part="viewport"]')!.dispatchEvent(new PointerEvent('pointerup', { bubbles: true }));

    expect(capturedShadowRoots.includes(el.shadowRoot!)).to.equal(true);
    expect(capturedShadowRoots.includes(list.shadowRoot!)).to.equal(true);
    expect(detail?.anchor).to.deep.equal({ kind: 'line-range', start: 1, end: 2 });
    expect(detail?.text).to.include('first line');
    expect(detail?.text).to.include('second line');
  } finally {
    window.getSelection = originalWindowGetSelection;
    if (originalListGetSelection) Object.defineProperty(listShadow, 'getSelection', originalListGetSelection);
    else Reflect.deleteProperty(listShadow, 'getSelection');
    if (originalHostGetSelection) Object.defineProperty(hostShadow, 'getSelection', originalHostGetSelection);
    else Reflect.deleteProperty(hostShadow, 'getSelection');
  }
});

it('keeps follow enabled when a stale visible-range event arrives before pending writes commit', async () => {
  const el = await fixture<LyraTerminal>(html`<lr-terminal content="one&#10;two&#10;three"></lr-terminal>`);
  const list = el.shadowRoot!.querySelector('lr-virtual-list')!;
  await el.updateComplete;
  expect(el.follow).to.equal(true);

  let followChanges = 0;
  el.addEventListener('lr-follow-change', () => followChanges++);

  el.write('\nfour\nfive');
  // Prior bottom index (2) still matches committed count (3), and non-bottom index (1) arrives
  // before the pending write commits; neither should disengage follow.
  list.dispatchEvent(new CustomEvent('lr-visible-range-change', { bubbles: true, composed: true, detail: { start: 0, end: 2 } }));
  list.dispatchEvent(new CustomEvent('lr-visible-range-change', { bubbles: true, composed: true, detail: { start: 0, end: 1 } }));
  expect(el.follow).to.equal(true);
  expect(followChanges).to.equal(0);

  await el.updateComplete;
  list.dispatchEvent(new CustomEvent('lr-visible-range-change', { bubbles: true, composed: true, detail: { start: 0, end: 1 } }));
  expect(el.follow).to.equal(false);
  expect(followChanges).to.equal(1);
});

it('preserves a non-zero block height for blank lines in default wrapped mode', async () => {
  const el = await fixture<LyraTerminal>(html`<lr-terminal content="a&#10;&#10;b"></lr-terminal>`);
  const list = el.shadowRoot!.querySelector('lr-virtual-list')!;
  await waitUntil(() => list.shadowRoot!.querySelector('[data-line-number="2"]') !== null);
  const blankLine = list.shadowRoot!.querySelector<HTMLElement>('[data-line-number="2"]')!;
  expect(blankLine.getBoundingClientRect().height).to.be.greaterThan(0);
});

it('releases the previous window timer host when disconnected or adopted into a viewless document', async () => {
  const el = await fixture<LyraTerminal>(html`<lr-terminal announce-output></lr-terminal>`);
  const iframe = await fixture<HTMLIFrameElement>(html`<iframe></iframe>`);
  const frameDoc = iframe.contentDocument!;
  const frameWin = iframe.contentWindow!;

  const originalSetTimeout = frameWin.setTimeout;
  const originalClearTimeout = frameWin.clearTimeout;
  const scheduled: number[] = [];
  const cleared: number[] = [];
  let nextHandle = 500;

  frameWin.setTimeout = (() => {
    const handle = ++nextHandle;
    scheduled.push(handle);
    return handle;
  }) as unknown as typeof frameWin.setTimeout;
  frameWin.clearTimeout = ((handle?: number) => {
    if (handle !== undefined) cleared.push(handle);
  }) as typeof frameWin.clearTimeout;

  try {
    frameDoc.body.append(el);
    await el.updateComplete;
    el.write('from iframe');
    expect(scheduled.length).to.equal(1);
    const frameHandle = scheduled[0]!;

    const viewless = document.implementation.createHTMLDocument('viewless');
    viewless.body.append(el);
    expect(cleared).to.include(frameHandle);

    el.write('\nafter adopt into viewless document');
    expect(scheduled.length).to.equal(1);
  } finally {
    el.remove();
    frameWin.setTimeout = originalSetTimeout;
    frameWin.clearTimeout = originalClearTimeout;
    iframe.remove();
  }
});

it('evicts the exact oldest lines under the retained-cell ceiling and preserves surviving line numbers', async () => {
  const el = await fixture<LyraTerminal>(html`<lr-terminal></lr-terminal>`);
  const list = el.shadowRoot!.querySelector('lr-virtual-list') as HTMLElement & {
    source?: { count: number; keyAt(index: number): number };
  };
  const overflows: LyraTerminalOverflowDetail[] = [];
  el.addEventListener('lr-overflow', (event) => {
    overflows.push((event as CustomEvent<LyraTerminalOverflowDetail>).detail);
  });

  const makeLine = (number: number): string => `${String(number).padStart(4, '0')}:${'a'.repeat(9995)}`;
  const batch = (start: number, count: number): string =>
    Array.from({ length: count }, (_, index) => makeLine(start + index)).join('\n');

  el.write(batch(1, 90));
  el.write(`\n${batch(91, 90)}`);
  expect(overflows.length).to.equal(0);

  el.write(`\n${batch(181, 90)}`);
  await el.updateComplete;

  expect(overflows).to.deep.equal([{
    truncated: true,
    inputCharactersDropped: 0,
    lineCharactersDropped: 0,
    linesDropped: 70,
  }]);
  const lines = el.getPlainText().split('\n');
  expect(lines.length).to.equal(200);
  expect(lines[0]!.startsWith('0071:')).to.equal(true);
  expect(lines[199]!.startsWith('0270:')).to.equal(true);
  expect(list.source?.count).to.equal(200);
  expect(list.source?.keyAt(0)).to.equal(71);
  expect(list.source?.keyAt(199)).to.equal(270);
});

it('suppresses repeated Enter and Space highlight activation while still preventing default scroll', async () => {
  const el = await fixture<LyraTerminal>(html`<lr-terminal content="a" .highlights=${[{ id: 'h', anchor: { kind: 'line-range', start: 1 } }]}></lr-terminal>`);
  const list = el.shadowRoot!.querySelector('lr-virtual-list')!;
  await waitUntil(() => list.shadowRoot!.querySelector('[data-line-number="1"]') !== null);
  const line = list.shadowRoot!.querySelector('[data-line-number="1"]')!;
  let activations = 0;
  el.addEventListener('lr-highlight-activate', () => activations++);

  const repeatedEnter = new KeyboardEvent('keydown', { key: 'Enter', repeat: true, bubbles: true, composed: true, cancelable: true });
  line.dispatchEvent(repeatedEnter);
  expect(repeatedEnter.defaultPrevented).to.equal(true);
  expect(activations).to.equal(0);

  const repeatedSpace = new KeyboardEvent('keydown', { key: ' ', repeat: true, bubbles: true, composed: true, cancelable: true });
  line.dispatchEvent(repeatedSpace);
  expect(repeatedSpace.defaultPrevented).to.equal(true);
  expect(activations).to.equal(0);

  const normalEnter = new KeyboardEvent('keydown', { key: 'Enter', repeat: false, bubbles: true, composed: true, cancelable: true });
  line.dispatchEvent(normalEnter);
  expect(normalEnter.defaultPrevented).to.equal(true);
  expect(activations).to.equal(1);
});

it('replaces the buffer also when the source is the one it was given last', async () => {
  const el = await fixture<LyraTerminal>(html`<lr-terminal></lr-terminal>`);
  el.write('first');
  el.replace('');
  expect(el.getPlainText()).to.equal('');
  el.replace('a');
  el.write('b');
  el.replace('a');
  expect(el.getPlainText()).to.equal('a');
});

it('overwrites text in the middle of a line that holds astral characters', async () => {
  const el = await fixture<LyraTerminal>(html`<lr-terminal></lr-terminal>`);
  el.write('\u{1f600}\u{1f600}cd\b\b\bx\u{1f601}');
  expect(el.getPlainText()).to.equal('\u{1f600}x\u{1f601}d');
});

it('gives each line to the first highlight that covers it, around lines already taken', async () => {
  const el = await fixture<LyraTerminal>(html`<lr-terminal .content=${'1\n2\n3\n4\n5'}></lr-terminal>`);
  const highlight = (id: string, start: number, end: number): LyraHighlight => ({ id, anchor: { kind: 'line-range', start, end } });
  el.highlights = [highlight('middle', 3, 3), highlight('low', 1, 2), highlight('all', 1, 5), highlight('late', 4, 5)];
  await el.updateComplete;
  const active: string[] = [];
  el.addEventListener('lr-highlight-activate', (event) => active.push((event as CustomEvent<{ highlightId: string }>).detail.highlightId));
  const list = el.shadowRoot!.querySelector('lr-virtual-list')!;
  await waitUntil(() => list.shadowRoot!.querySelector('[data-line-number="5"]') !== null);
  for (const line of [1, 2, 3, 4, 5]) list.shadowRoot!.querySelector<HTMLElement>(`[data-line-number="${line}"]`)!.click();
  // The first line a highlight wins is its one button.
  expect(active).to.deep.equal(['low', 'middle', 'all']);
});

it('resolves a superseded search to zero while the next query is rendering', async () => {
  const el = await fixture<LyraTerminal>(html`<lr-terminal content="one&#10;two&#10;two"></lr-terminal>`);
  const first = el.search('one');
  const next = el.search('two');
  expect(await Promise.all([first, next])).to.deep.equal([0, 2]);
  const list = el.shadowRoot!.querySelector('lr-virtual-list')!;
  await waitUntil(() => list.shadowRoot!.querySelector('[data-match="active"]') !== null);
  expect(list.shadowRoot!.querySelector('[data-match="active"]')!.getAttribute('data-line-number')).to.equal('2');
  expect(list.shadowRoot!.querySelectorAll('[data-match]').length).to.equal(2);
});

it('lets a search win that an lr-search-change listener starts while an older one takes in new text', async () => {
  for (const first of ['search', 'searchNext'] as const) {
    const el = await fixture<LyraTerminal>(html`<lr-terminal content="one&#10;two"></lr-terminal>`);
    await el.search('one');
    let inner: Promise<number> | undefined;
    el.addEventListener('lr-search-change', () => { inner = el.search('two'); }, { once: true });
    el.content = 'one\none\ntwo\ntwo\ntwo';
    const outer = first === 'search' ? el.search('one') : el.searchNext();
    let last: { query: string; matchCount: number; activeIndex: number } | undefined;
    el.addEventListener('lr-search-change', (event) => { last = event.detail; });
    expect(await outer, first).to.equal(first === 'search' ? 0 : false);
    expect(await inner, first).to.equal(3);
    expect(last, first).to.equal(undefined);
    const list = el.shadowRoot!.querySelector('lr-virtual-list')!;
    expect(list.shadowRoot!.querySelector('[data-line-number][data-match="active"]')!.textContent, first).to.include('two');
  }
});

describe('calls that an lr-search-change listener makes during a search or a step', () => {
  const texts = { before: 'one\none', after: 'one\none\none\ntwo' };
  type Call = (el: LyraTerminal) => Promise<number | boolean>;
  const calls: Record<string, Call> = { search: el => el.search('two'), searchNext: el => el.searchNext(), searchPrevious: el => el.searchPrevious() };
  /** The state after `call`, during whose first event a listener runs `act`; with `grow`, new text causes that event. */
  const run = async (call: Call, act: (el: LyraTerminal) => void, grow: boolean) => {
    const el = await fixture<LyraTerminal>(html`<lr-terminal content=${grow ? texts.before : texts.after}></lr-terminal>`);
    await el.search('one');
    el.addEventListener('lr-search-change', () => act(el), { once: true });
    if (grow) el.content = texts.after;
    const result = await call(el);
    await el.updateComplete;
    const state = el as unknown as { searchState(): { query: string; matchCount: number; activeIndex: number }; scrollTargetLineNumber: number | null };
    return { el, result, last: state.searchState(), line: state.scrollTargetLineNumber };
  };

  for (const [name, call] of Object.entries(calls)) {
    it(`${name}() yields to a step or a clear on new text`, async () => {
      const stepped = await run(call, el => { void el.searchNext(); }, true);
      expect([stepped.result, stepped.last.query, stepped.last.activeIndex, stepped.line]).to.deep.equal([name === 'search' ? 0 : false, 'one', 1, 2]);
      for (const act of [(el: LyraTerminal) => el.clear(), (el: LyraTerminal) => el.replace('three')]) {
        const cleared = await run(call, act, true);
        expect([cleared.result, cleared.last.query, cleared.last.matchCount]).to.deep.equal([name === 'search' ? 0 : false, '', 0]);
      }
    });

    it(`${name}() leaves the view to a newer step or scroll`, async () => {
      const stepped = await run(call, el => { void el.searchPrevious(); }, false);
      expect(stepped.line).to.equal({ search: 4, searchNext: 1, searchPrevious: 2 }[name]);
      for (const grow of [true, false]) {
        const scrolled = await run(call, el => el.scrollToBottom(), grow);
        expect([scrolled.el.follow, scrolled.line], `new text: ${grow}`).to.deep.equal([true, 4]);
        // The older call still finds and counts.
        expect([scrolled.result, scrolled.last.query], `new text: ${grow}`).to.deep.equal(name === 'search' ? [1, 'two'] : [true, 'one']);
      }
    });
  }

  it('counts for a search that is stepped at once, and moves for each of two quick steps', async () => {
    const el = await fixture<LyraTerminal>(html`<lr-terminal content=${texts.after}></lr-terminal>`);
    const search = el.search('one');
    const step = el.searchNext();
    expect([await search, await step]).to.deep.equal([3, true]);
    expect(await Promise.all([el.searchNext(), el.searchNext()])).to.deep.equal([true, true]);
  });
});
