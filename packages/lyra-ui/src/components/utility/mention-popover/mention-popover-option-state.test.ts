import { expectLocaleFallback } from '../../../../test/expected-locale-fallbacks.js';
import { fixture, expect, oneEvent, html, waitUntil } from '@open-wc/testing';
import '../../lr-mention-popover.js';
import type { LyraMentionItem, LyraMentionPopover } from '../../lr-mention-popover.js';
import { ignoreResizeObserverLoopErrors } from '../../../../test/resize-observer-noise.js';
import { hoverUntilMatched, resetMouse, sendMouse } from '../../../../test/wtr-mouse.js';
import { setForcedColors } from '../../../../test/wtr-media.js';
import { ANNOUNCEMENT_SINK_ATTRIBUTE } from '../../../internal/announcer.js';
import { __setAnchoredOverlayRuntimeLoaderForTesting } from '../../../internal/anchored-overlay-runtime.js';
import { registerLyraLocale } from '../../../internal/localization.js';
import { ITEMS, MentionPopoverShadowHarness, listbox, rows } from '../../../../test/mention-popover-fixtures.js';
import { waitFor } from '../../../../test/frames.js';

// Kept in this file: the qualification record reads the accessibility evidence below from its mount.
async function openWithItems(items: LyraMentionItem[] = ITEMS): Promise<LyraMentionPopover> {
  const el = (await fixture(html`<lr-mention-popover></lr-mention-popover>`)) as LyraMentionPopover;
  const anchor = document.createElement('div');
  document.body.appendChild(anchor);
  el.anchor = anchor;
  el.items = items;
  el.open = true;
  await el.updateComplete;
  await waitFor(
    () => getComputedStyle(listbox(el)).visibility,
    (visibility) => visibility === 'visible',
  );
  return el;
}

// Several tests here mount an <iframe> (to exercise cross-document anchors) and then remove it in
// a `finally`, tearing the frame down while Floating UI's `autoUpdate` ResizeObservers are still
// attached to nodes inside it. That is exactly the shape that leaves observations undelivered at
// the end of a frame. It reproduces on Chromium under load and not at all on WebKit, and the
// assertions themselves pass -- only the uncaught page error fails the run, taking the rest of the
// file with it.
ignoreResizeObserverLoopErrors('iframe teardown races Floating UI autoUpdate observers');

customElements.define('mention-popover-shadow-harness', MentionPopoverShadowHarness);

function politeAnnouncements(doc: Document = document): string[] {
  const sink = doc.querySelector<HTMLElement>(
    `[${ANNOUNCEMENT_SINK_ATTRIBUTE}="polite"]`,
  );
  return sink ? Array.from(sink.children, (child) => child.textContent ?? '') : [];
}

expectLocaleFallback('tr', ['mentionResultCount', 'mentionResultPosition', 'mentionSuggestions']);

it('announces localized result state in the document light DOM without repeating an unchanged active row', async () => {
  const el = (await fixture(html`<lr-mention-popover></lr-mention-popover>`)) as LyraMentionPopover;
  const anchor = document.createElement('textarea');
  document.body.append(anchor);
  const before = politeAnnouncements().length;
  try {
    el.strings = {
      mentionResultCount: { one: '{count} result', other: '{count} results' },
      mentionResultPosition: 'Result {current} of {total}',
      noMatches: 'No matching suggestions',
    };
    el.anchor = anchor;
    el.items = ITEMS.slice(0, 2);
    el.open = true;
    await el.updateComplete;

    el.handleKeyDown(new KeyboardEvent('keydown', { key: 'ArrowDown', cancelable: true }));
    await el.updateComplete;
    el.handleKeyDown(new KeyboardEvent('keydown', { key: 'ArrowDown', cancelable: true }));
    await el.updateComplete;

    el.items = [];
    await el.updateComplete;
    el.items = [];
    await el.updateComplete;

    expect(politeAnnouncements().slice(before)).to.deep.equal([
      '2 results',
      'Result 1 of 2',
      'Result 2 of 2',
      'No matching suggestions',
    ]);
  } finally {
    el.remove();
    anchor.remove();
  }
});

it('reconciles open result announcements after an inherited locale update without duplicates', async () => {
  registerLyraLocale('x-mention-announcement', {
    mentionSuggestions: 'Suggestions de test',
    mentionResultCount: { one: '{count} résultat de test', other: '{count} résultats de test' },
    mentionResultPosition: 'Résultat de test {current} sur {total}',
  });
  const wrapper = await fixture<HTMLDivElement>(html`
    <div lang="en"><lr-mention-popover></lr-mention-popover></div>
  `);
  const el = wrapper.querySelector('lr-mention-popover') as LyraMentionPopover;
  const anchor = document.createElement('textarea');
  wrapper.append(anchor);
  const before = politeAnnouncements().length;
  try {
    el.anchor = anchor;
    el.items = ITEMS.slice(0, 2);
    el.open = true;
    await el.updateComplete;
    expect(politeAnnouncements().slice(before)).to.deep.equal([
      '2 suggestions',
      'Suggestion 1 of 2',
    ]);

    wrapper.setAttribute('lang', 'x-mention-announcement');
    await waitUntil(() => listbox(el).getAttribute('aria-label') === 'Suggestions de test');
    await el.updateComplete;

    expect(listbox(el).getAttribute('aria-label')).to.equal('Suggestions de test');
    expect(politeAnnouncements().slice(before)).to.deep.equal([
      '2 suggestions',
      'Suggestion 1 of 2',
      '2 résultats de test',
      'Résultat de test 1 sur 2',
    ]);

    const announcementCount = politeAnnouncements().length;
    el.requestUpdate();
    await el.updateComplete;
    expect(politeAnnouncements().length).to.equal(announcementCount);
  } finally {
    el.remove();
    anchor.remove();
  }
});

it('keeps explicit empty and old-English label strings caller-owned', async () => {
  const el = await openWithItems([]);
  el.strings = {
    mentionSuggestions: 'Suggestions de mention',
    noMatches: 'Aucun résultat',
  };
  el.label = 'Suggestions';
  el.emptyText = 'No matches';
  await el.updateComplete;
  expect(listbox(el).getAttribute('aria-label')).to.equal('Suggestions');
  expect(el.shadowRoot!.querySelector('[part="empty"]')!.textContent).to.equal('No matches');

  el.label = '';
  el.emptyText = '';
  await el.updateComplete;
  expect(listbox(el).getAttribute('aria-label')).to.equal('');
  expect(el.shadowRoot!.querySelector('[part="empty"]')!.textContent).to.equal('');
});

it('is accessible (empty/closed default state)', async () => {
  const el = (await fixture(html`<lr-mention-popover></lr-mention-popover>`)) as LyraMentionPopover;
  await expect(el).to.be.accessible();
});

it('is accessible (populated, open state)', async () => {
  const el = await openWithItems();
  // `[part='listbox']`'s opacity transition (gated by :host([open])) is still running right after
  // openWithItems() settles. Left running, axe's color-contrast check factors in the listbox's
  // current (transitional) opacity, so sampling mid-fade blends its text and background toward
  // each other and reports a false "serious" violation. Finishing it outright matches the idiom
  // overlay.test.ts already uses for this same kind of reveal animation.
  listbox(el)
    .getAnimations()
    .forEach((animation) => animation.finish());
  await expect(el).to.be.accessible();
});

it('paints option hover feedback under a real pointer', async () => {
  const el = await openWithItems();
  el.style.setProperty('--lr-mention-popover-option-active-bg', 'rgb(10, 20, 30)');
  await el.updateComplete;
  const option = rows(el)[1]!;
  option.scrollIntoView({ block: 'center' });
  const rect = option.getBoundingClientRect();
  try {
    await resetMouse();
    await sendMouse({
      type: 'move',
      position: [
        Math.round(rect.left + rect.width / 2),
        Math.round(rect.top + rect.height / 2),
      ],
    });
    await waitUntil(
      () => getComputedStyle(option).backgroundColor === 'rgb(10, 20, 30)',
      'the mention option hover background never painted'
    );
  } finally {
    await resetMouse();
  }
});

describe('active-option row cssprop indirection', () => {
  it('recolors the active suggestion row from --lr-mention-popover-option-active-bg on an ancestor, not a bare shared token', async () => {
    const el = await openWithItems();
    el.style.setProperty('--lr-mention-popover-option-active-bg', 'rgb(10, 20, 30)');
    await el.updateComplete;
    // Row 0 is pre-highlighted on open (see the class doc comment on activeIndex).
    const active = el.shadowRoot!.querySelector('[part="option"][data-active]') as HTMLElement;
    expect(el.shadowRoot!.querySelectorAll('[part="option"][data-active]').length).to.equal(1);
    await waitUntil(() => getComputedStyle(active).backgroundColor === 'rgb(10, 20, 30)');
    expect(getComputedStyle(active).backgroundColor).to.equal('rgb(10, 20, 30)');
  });

  it('renders byte-identically to the pre-cssprop-indirection output when the prop is unset', async () => {
    const el = await openWithItems();
    await el.updateComplete;
    const active = el.shadowRoot!.querySelector('[part="option"][data-active]') as HTMLElement;
    // The fallback arm must resolve to the shared --lr-color-brand-quiet token, exactly as the
    // bare token did before the indirection. Resolve that token live, in the component's own
    // shadow scope, instead of restating a palette literal: the ramp behind --lr-color-brand-*
    // is generated, so a hard-coded hex would be asserting the palette rather than this
    // component and would break on every legitimate regeneration.
    const probe = document.createElement('div');
    el.shadowRoot!.appendChild(probe);
    probe.style.background = 'var(--lr-color-brand-quiet)';
    const expected = getComputedStyle(probe).backgroundColor;
    probe.remove();
    // Guard against the comparison degenerating into a tautology: were the token undefined, both
    // the probe and the row would fall back to the transparent initial background-color and the
    // equality below would pass while proving nothing.
    expect(expected, '--lr-color-brand-quiet must resolve to a real opaque colour').to.match(/^rgb\(\d+, \d+, \d+\)$/);
    expect(getComputedStyle(active).backgroundColor).to.equal(expected);
  });

  it('recolors the active suggestion row TEXT from --lr-mention-popover-option-active-color on an ancestor, independently of --lr-mention-popover-option-active-bg', async () => {
    const el = await openWithItems();
    el.style.setProperty('--lr-mention-popover-option-active-color', 'rgb(10, 20, 30)');
    await el.updateComplete;
    // Row 0 is pre-highlighted on open (see the class doc comment on activeIndex), which sets both
    // aria-selected="true" and data-active from the same boolean.
    const active = el.shadowRoot!.querySelector('[part="option"][aria-selected="true"]') as HTMLElement;
    await waitUntil(() => getComputedStyle(active).color === 'rgb(10, 20, 30)');
    expect(getComputedStyle(active).color).to.equal('rgb(10, 20, 30)');
  });

  it('renders the active row TEXT color byte-identically to the pre-cssprop-indirection output when the prop is unset', async () => {
    const el = await openWithItems();
    await el.updateComplete;
    const active = el.shadowRoot!.querySelector('[part="option"][aria-selected="true"]') as HTMLElement;
    const probe = document.createElement('div');
    el.shadowRoot!.appendChild(probe);
    probe.style.color = 'var(--lr-color-brand)';
    const expected = getComputedStyle(probe).color;
    probe.remove();
    expect(expected, '--lr-color-brand must resolve to a real opaque colour').to.match(/^rgb\(\d+, \d+, \d+\)$/);
    expect(getComputedStyle(active).color).to.equal(expected);
  });
});

// -- Available-space clamping (internal/positioner.js's place()) ------------

it("clamps the rendered listbox to place()'s published available-space custom properties", async () => {
  const el = await openWithItems();
  await waitFor(
    () => listbox(el).style.getPropertyValue('--lr-positioner-available-block-size'),
    (v) => v !== '',
  );
  expect(listbox(el).style.getPropertyValue('--lr-positioner-available-inline-size')).to.not.equal('');
  listbox(el).style.setProperty('--lr-positioner-available-block-size', '90px');
  listbox(el).style.setProperty('--lr-positioner-available-inline-size', '150px');
  const box = getComputedStyle(listbox(el));
  expect(parseFloat(box.maxBlockSize)).to.be.at.most(90);
  expect(parseFloat(box.maxInlineSize)).to.be.at.most(150);
  expect(parseFloat(box.minInlineSize)).to.be.at.most(150);
});

it('clips the non-scrolling inline axis and keeps every option at the shared hit-area floor', async () => {
  const el = await openWithItems();
  el.style.setProperty('--lr-icon-button-size', '44px');
  await el.updateComplete;

  const boxStyle = getComputedStyle(listbox(el));
  expect(['clip', 'hidden']).to.include(boxStyle.overflowX);
  expect(parseFloat(getComputedStyle(rows(el)[0]!).minBlockSize)).to.be.at.least(44);
});

it('centers a single-line option inside an enlarged hit-area allocation', async () => {
  const el = await openWithItems([{ suggestionId: 'alice', label: 'Alice', icon: '👤' }]);
  el.style.setProperty('--lr-icon-button-size', '80px');
  el.style.setProperty('--lr-space-xs', '0px');
  el.style.setProperty('--lr-space-s', '0px');
  await el.updateComplete;

  const option = rows(el)[0]!;
  const label = option.querySelector<HTMLElement>('[part="option-label"]')!;
  const optionBox = option.getBoundingClientRect();
  const labelBox = label.getBoundingClientRect();
  expect(
    Math.abs(labelBox.top + labelBox.height / 2 - (optionBox.top + optionBox.height / 2)),
    'the short label is centered rather than pinned to the option top'
  ).to.be.lessThan(1.5);
});

it('clamps its rendered floating surface width through the shared popover-viewport-clamp token', async () => {
  const el = await openWithItems([
    {
      suggestionId: 'long',
      label: 'AnExceptionallyLongUnbrokenMentionSuggestionLabel',
      description: 'AnExceptionallyLongUnbrokenMentionSuggestionDescription',
    },
  ]);
  el.style.setProperty('--lr-popover-viewport-clamp', '100px');
  await el.updateComplete;
  const box = listbox(el);
  await waitUntil(
    () => box.getBoundingClientRect().width > 0,
    'the mention listbox never acquired rendered geometry'
  );
  expect(box.getBoundingClientRect().width).to.be.at.most(100.5);
});

it('falls back to the nearest earlier enabled suggestion and exposes no active option when every row is disabled', async () => {
  const el = await fixture<LyraMentionPopover>(html`<lr-mention-popover open .activeIndex=${2} .items=${[
    { suggestionId: 'first', label: 'First' },
    { suggestionId: 'second', label: 'Second', disabled: true },
    { suggestionId: 'third', label: 'Third', disabled: true },
  ]}></lr-mention-popover>`);
  expect(el.activeDescendantElement?.dataset['id']).to.equal('first');
  const event = new KeyboardEvent('keydown', { key: 'Enter', cancelable: true });
  const selected = oneEvent(el, 'lr-mention-select');
  expect(el.handleKeyDown(event)).to.equal(true);
  expect((await selected).detail.suggestionId).to.equal('first');
  el.items = [{ suggestionId: 'disabled', label: 'Disabled', disabled: true }];
  el.open = true;
  await el.updateComplete;
  expect(el.activeDescendantId).to.equal(null);
  const enter = new KeyboardEvent('keydown', { key: 'Enter', cancelable: true });
  expect(el.handleKeyDown(enter)).to.equal(false);
  expect(enter.defaultPrevented).to.equal(false);
});

it('restores focus to a connected non-text anchor after closing a focused suggestion', async () => {
  const wrapper = await fixture<HTMLElement>(html`<div><button id="mention-button-anchor">Mention</button><lr-mention-popover .items=${ITEMS}></lr-mention-popover></div>`);
  const el = wrapper.querySelector('lr-mention-popover') as LyraMentionPopover;
  const anchor = wrapper.querySelector<HTMLButtonElement>('button')!;
  el.anchor = anchor;
  el.open = true;
  await el.updateComplete;
  expect(await el.focusActiveOption()).to.equal(true);
  expect(el.shadowRoot!.activeElement?.getAttribute('part')).to.equal('option');
  el.open = false;
  await el.updateComplete;
  await waitUntil(() => document.activeElement === anchor);
  expect(document.activeElement?.id).to.equal('mention-button-anchor');
});

it('reveals the active row by scrolling only its listbox, never through scrollIntoView', async () => {
  const items = Array.from({ length: 30 }, (_, index) => ({ suggestionId: `m${index}`, label: `Member ${index}` }));
  const el = await openWithItems(items);
  const original = Element.prototype.scrollIntoView;
  let calls = 0;
  Element.prototype.scrollIntoView = function (this: Element, ...args: Parameters<Element['scrollIntoView']>) {
    calls += 1;
    original.apply(this, args);
  };
  try {
    for (let index = 0; index < 12; index += 1) {
      el.handleKeyDown(new KeyboardEvent('keydown', { key: 'ArrowDown', cancelable: true }));
      await el.updateComplete;
    }
    expect(calls).to.equal(0);
    const box = listbox(el).getBoundingClientRect();
    const row = el.shadowRoot!.querySelector('[part="option"][data-active]')!.getBoundingClientRect();
    expect(row.top >= box.top - 1 && row.bottom <= box.bottom + 1, 'the active row is visible').to.equal(true);
  } finally {
    Element.prototype.scrollIntoView = original;
  }
});

it('moves a focused option session with Home and End, leaving the anchor caret keys alone otherwise', async () => {
  const items = Array.from({ length: 6 }, (_, index) => ({ suggestionId: `h${index}`, label: `Member ${index}` }));
  const el = await openWithItems(items);
  const end = new KeyboardEvent('keydown', { key: 'End', cancelable: true });
  expect(el.handleKeyDown(end), 'the anchor keeps End while it owns focus').to.equal(false);
  expect(await el.focusActiveOption()).to.equal(true);
  const option = (): string | null | undefined =>
    (el.shadowRoot!.activeElement as HTMLElement | null)?.getAttribute('data-id');
  el.shadowRoot!.activeElement!.dispatchEvent(new KeyboardEvent('keydown', { key: 'End', bubbles: true, cancelable: true }));
  await el.updateComplete;
  await waitUntil(() => option() === 'h5', 'End moves to the last option');
  el.shadowRoot!.activeElement!.dispatchEvent(new KeyboardEvent('keydown', { key: 'Home', bubbles: true, cancelable: true }));
  await el.updateComplete;
  await waitUntil(() => option() === 'h0', 'Home moves to the first option');
});

it('filters the candidate set once per query change', async () => {
  const items = Array.from({ length: 10 }, (_, index) => ({ suggestionId: `f${index}`, label: `Member ${index}` }));
  const el = await openWithItems(items);
  let calls = 0;
  el.filter = (item, query) => {
    calls += 1;
    return item.label.toLowerCase().includes(query);
  };
  el.query = 'member';
  await el.updateComplete;
  el.handleKeyDown(new KeyboardEvent('keydown', { key: 'ArrowDown', cancelable: true }));
  await el.updateComplete;
  expect(calls).to.equal(items.length);
});

it('reports a close caused by a placement failure with lr-mention-close', async () => {
  const el = await openWithItems();
  const hostClose = oneEvent(el, 'lr-mention-close');
  el.open = false;
  await hostClose;
  __setAnchoredOverlayRuntimeLoaderForTesting(() => Promise.reject(new Error('Positioning chunk unavailable')));
  try {
    const closed = oneEvent(el, 'lr-mention-close');
    el.open = true;
    await closed;
    expect(el.open).to.equal(false);
  } finally {
    __setAnchoredOverlayRuntimeLoaderForTesting(undefined);
  }
});

it('uses a valid listbox exit transition shorthand and cancels pending exit settles on reopen, disconnect, and adoption', async () => {
  const el = await openWithItems();
  el.style.setProperty('--lr-transition-fast', '1000ms ease-out');
  el.style.setProperty('--lr-duration-fast', '1000ms');
  await el.updateComplete;
  const box = listbox(el);
  if (!matchMedia('(prefers-reduced-motion: reduce)').matches) {
    expect(getComputedStyle(box).transitionProperty).to.include('visibility');
    expect(getComputedStyle(box).transitionDuration).to.not.equal('0s');
  }

  let activeEndListeners = 0;
  const originalAdd = box.addEventListener.bind(box);
  const originalRemove = box.removeEventListener.bind(box);
  box.addEventListener = ((type: string, listener: EventListenerOrEventListenerObject, options?: boolean | AddEventListenerOptions) => {
    if (type === 'transitionend') activeEndListeners += 1;
    originalAdd(type, listener, options);
  }) as typeof box.addEventListener;
  box.removeEventListener = ((type: string, listener: EventListenerOrEventListenerObject, options?: boolean | EventListenerOptions) => {
    if (type === 'transitionend') activeEndListeners = Math.max(0, activeEndListeners - 1);
    originalRemove(type, listener, options);
  }) as typeof box.removeEventListener;

  const originalSetTimeout = window.setTimeout;
  const originalClearTimeout = window.clearTimeout;
  const settleTimers: number[] = [];
  const clearedTimers = new Set<number>();
  window.setTimeout = ((handler: TimerHandler, timeout?: number, ...args: unknown[]) => {
    const id = Reflect.apply(originalSetTimeout, window, [handler, timeout, ...args]) as number;
    if (typeof timeout === 'number' && timeout >= 1000) settleTimers.push(id);
    return id;
  }) as typeof window.setTimeout;
  window.clearTimeout = ((id?: number) => {
    if (typeof id === 'number') clearedTimers.add(id);
    Reflect.apply(originalClearTimeout, window, [id]);
  }) as typeof window.clearTimeout;

  const parent = el.parentElement!;
  const frame = document.createElement('iframe');
  document.body.append(frame);
  try {
    if (matchMedia('(prefers-reduced-motion: reduce)').matches) return;

    // Reopen cancels an in-flight exit settle.
    el.open = false;
    await waitUntil(() => activeEndListeners === 1 && settleTimers.length >= 1, 'first exit settle started');
    const firstTimer = settleTimers[settleTimers.length - 1]!;
    el.open = true;
    await el.updateComplete;
    expect(activeEndListeners).to.equal(0);
    expect(clearedTimers.has(firstTimer)).to.equal(true);

    // Disconnect cancels an in-flight exit settle.
    const countBeforeDisconnect = settleTimers.length;
    el.open = false;
    await waitUntil(() => activeEndListeners === 1 && settleTimers.length > countBeforeDisconnect, 'second exit settle started');
    const secondTimer = settleTimers[settleTimers.length - 1]!;
    el.remove();
    expect(activeEndListeners).to.equal(0);
    expect(clearedTimers.has(secondTimer)).to.equal(true);

    // Adoption cancels an in-flight exit settle.
    parent.append(el);
    el.open = true;
    await el.updateComplete;
    await waitFor(() => getComputedStyle(box).visibility, (visibility) => visibility === 'visible');
    const countBeforeAdopt = settleTimers.length;
    el.open = false;
    await waitUntil(() => activeEndListeners === 1 && settleTimers.length > countBeforeAdopt, 'third exit settle started');
    const thirdTimer = settleTimers[settleTimers.length - 1]!;
    frame.contentDocument!.adoptNode(el);
    expect(activeEndListeners).to.equal(0);
    expect(clearedTimers.has(thirdTimer)).to.equal(true);
  } finally {
    window.setTimeout = originalSetTimeout;
    window.clearTimeout = originalClearTimeout;
    box.addEventListener = originalAdd;
    box.removeEventListener = originalRemove;
    el.anchor?.remove();
    el.remove();
    frame.remove();
  }
});

it('still emits lr-mention-close after a closed disconnect, closed adoption, or synchronous reopen', async () => {
  const el = (await fixture(html`<lr-mention-popover></lr-mention-popover>`)) as LyraMentionPopover;
  const anchor = document.createElement('div');
  const frame = document.createElement('iframe');
  document.body.append(anchor, frame);
  const parent = el.parentElement!;
  try {
    el.anchor = anchor;
    el.items = ITEMS;
    await el.updateComplete;

    // Closed disconnect must not leak silent-close state.
    el.remove();
    parent.append(el);
    await el.updateComplete;
    el.open = true;
    await el.updateComplete;
    const afterDisconnect = oneEvent(el, 'lr-mention-close');
    el.open = false;
    await afterDisconnect;
    await el.updateComplete;

    // Closed adoption must not leak silent-close state.
    frame.contentDocument!.adoptNode(el);
    document.adoptNode(el);
    parent.append(el);
    await el.updateComplete;
    el.open = true;
    await el.updateComplete;
    const afterAdopt = oneEvent(el, 'lr-mention-close');
    el.open = false;
    await afterAdopt;
    await el.updateComplete;

    // Disconnecting while open and immediately reconnecting + reopening must clear silent-close state.
    el.open = true;
    await el.updateComplete;
    el.remove();
    parent.append(el);
    el.open = true;
    await el.updateComplete;
    const afterReopen = oneEvent(el, 'lr-mention-close');
    el.open = false;
    await afterReopen;
  } finally {
    el.remove();
    anchor.remove();
    frame.remove();
  }
});

it('emits no lr-mention-close when an open popover is moved across documents with adoptNode', async () => {
  const el = await openWithItems();
  const frame = document.createElement('iframe');
  document.body.append(frame);
  const parent = el.parentElement!;
  let closes = 0;
  el.addEventListener('lr-mention-close', () => (closes += 1));
  try {
    // adoptNode() of a connected node disconnects it first (an open close), then adopts it
    // with `open` already false; the adopt step must not undo the disconnect's silent close.
    frame.contentDocument!.adoptNode(el);
    document.adoptNode(el);
    parent.append(el);
    await el.updateComplete;
    await new Promise((resolve) => setTimeout(resolve));
    expect(el.open).to.equal(false);
    expect(closes).to.equal(0);
  } finally {
    el.anchor?.remove();
    el.remove();
    frame.remove();
  }
});

it('emits no lr-mention-close when a select listener moves the popover after it closes itself', async () => {
  const el = await openWithItems();
  const parent = el.parentElement!;
  let closes = 0;
  el.addEventListener('lr-mention-close', () => (closes += 1));
  // The microtask runs after commit() has closed the popover but before its pending update.
  el.addEventListener('lr-mention-select', () => queueMicrotask(() => {
    el.remove();
    parent.append(el);
  }));
  try {
    const selected = oneEvent(el, 'lr-mention-select');
    el.handleKeyDown(new KeyboardEvent('keydown', { key: 'Enter', cancelable: true }));
    await selected;
    await el.updateComplete;
    await new Promise((resolve) => setTimeout(resolve));
    expect(el.open).to.equal(false);
    expect(el.isConnected).to.equal(true);
    expect(closes).to.equal(0);
  } finally {
    el.anchor?.remove();
    el.remove();
  }
});

it('validates string types for suggestionId, icon, and description at render and commit boundaries', async () => {
  const el = await openWithItems([
    { suggestionId: 42, label: 'Untyped row', icon: { invalid: true }, description: 99 } as unknown as LyraMentionItem,
    { suggestionId: '', label: 'Empty optionals', icon: '', description: '' },
  ]);
  try {
    expect((el.items[0] as unknown as Record<string, unknown>)['suggestionId']).to.equal(42);
    const optionEls = rows(el);
    expect(optionEls.length).to.equal(2);
    expect(optionEls[0]!.hasAttribute('data-id')).to.equal(false);
    expect(optionEls[0]!.querySelector('[part="option-icon"]') === null).to.equal(true);
    expect(optionEls[0]!.querySelector('[part="option-description"]') === null).to.equal(true);
    expect(optionEls[1]!.getAttribute('data-id')).to.equal('');
    expect(optionEls[1]!.querySelector('[part="option-icon"]') === null).to.equal(true);
    expect(optionEls[1]!.querySelector('[part="option-description"]') === null).to.equal(true);

    const selected = oneEvent(el, 'lr-mention-select');
    optionEls[0]!.click();
    expect((await selected).detail).to.deep.equal({
      suggestionId: '',
      index: 0,
      label: 'Untyped row',
    });
  } finally {
    el.anchor?.remove();
  }
});

it('prevents mousedown default anywhere in the listbox, allows Escape without focus ownership, and ignores Shift+Enter/Shift+Tab', async () => {
  const el = await openWithItems([]);
  try {
    const empty = el.shadowRoot!.querySelector<HTMLElement>('[part="empty"]')!;
    const boxDown = new MouseEvent('mousedown', { bubbles: true, cancelable: true });
    listbox(el).dispatchEvent(boxDown);
    expect(boxDown.defaultPrevented).to.equal(true);
    const emptyDown = new MouseEvent('mousedown', { bubbles: true, cancelable: true });
    empty.dispatchEvent(emptyDown);
    expect(emptyDown.defaultPrevented).to.equal(true);

    el.items = ITEMS;
    await el.updateComplete;
    let selections = 0;
    el.addEventListener('lr-mention-select', () => {
      selections += 1;
    });
    for (const key of ['Enter', 'Tab'] as const) {
      const shifted = new KeyboardEvent('keydown', { key, shiftKey: true, cancelable: true });
      expect(el.handleKeyDown(shifted)).to.equal(false);
      expect(shifted.defaultPrevented).to.equal(false);
    }
    expect(selections).to.equal(0);
    expect(el.open).to.equal(true);

    const textarea = document.createElement('textarea');
    document.body.append(textarea);
    try {
      el.anchor = textarea;
      await el.updateComplete;
      expect(await el.focusActiveOption()).to.equal(true);
      textarea.remove();
      el.items = [];
      await el.updateComplete;
      expect(el.shadowRoot!.activeElement === listbox(el)).to.equal(true);
      const closed = oneEvent(el, 'lr-mention-close');
      const escape = new KeyboardEvent('keydown', { key: 'Escape', bubbles: true, cancelable: true });
      listbox(el).dispatchEvent(escape);
      await closed;
      expect(escape.defaultPrevented).to.equal(true);
      expect(el.open).to.equal(false);
    } finally {
      textarea.remove();
    }
  } finally {
    el.anchor?.remove();
  }
});

it('gates admission-limit announcements on open state and omits aria-describedby while closed', async () => {
  const el = (await fixture(html`<lr-mention-popover></lr-mention-popover>`)) as LyraMentionPopover;
  const anchor = document.createElement('div');
  document.body.append(anchor);
  const notice = 'Candidate limit reached';
  try {
    el.anchor = anchor;
    el.strings = { mentionInputLimit: notice };
    el.items = ITEMS;
    await el.updateComplete;
    expect(listbox(el).hasAttribute('aria-describedby')).to.equal(false);

    const before = politeAnnouncements().length;
    const oversized: LyraMentionItem[] = [];
    oversized.length = 10_001;
    oversized[0] = { suggestionId: 'first', label: 'First' };
    el.items = oversized;
    await el.updateComplete;
    expect(listbox(el).hasAttribute('aria-describedby')).to.equal(false);
    expect(politeAnnouncements().slice(before)).to.not.include(notice);

    el.open = true;
    await el.updateComplete;
    expect(politeAnnouncements().slice(before)).to.include(notice);

    // Even when query produces zero matches (no active position), reopening still announces the limit.
    el.open = false;
    await el.updateComplete;
    const beforeZeroMatches = politeAnnouncements().length;
    el.query = 'zzz-no-match';
    el.open = true;
    await el.updateComplete;
    expect(politeAnnouncements().slice(beforeZeroMatches)).to.include(notice);
  } finally {
    el.remove();
    anchor.remove();
  }
});

it('paints active, selected, and hovered options with system highlight colors under forced colors', async () => {
  try {
    await setForcedColors('active');
  } catch {
    return;
  }
  let el: LyraMentionPopover | undefined;
  try {
    if (!matchMedia('(forced-colors: active)').matches) return;
    el = await openWithItems();
    el.style.setProperty('--lr-transition-interactive', 'none');
    await el.updateComplete;
    const probe = document.createElement('div');
    probe.style.backgroundColor = 'Highlight';
    probe.style.color = 'HighlightText';
    el.shadowRoot!.append(probe);
    const highlight = getComputedStyle(probe).backgroundColor;
    const highlightText = getComputedStyle(probe).color;
    probe.remove();

    const active = rows(el)[0]!;
    const activeDescription = active.querySelector<HTMLElement>('[part="option-description"]')!;
    const activeStyle = getComputedStyle(active);
    expect(activeStyle.backgroundColor).to.equal(highlight);
    expect(activeStyle.color).to.equal(highlightText);
    expect(activeStyle.outlineStyle).to.equal('solid');
    expect(getComputedStyle(activeDescription).color).to.equal(highlightText);

    const hovered = rows(el)[2]!;
    const hoveredDescription = hovered.querySelector<HTMLElement>('[part="option-description"]')!;
    await hoverUntilMatched(hovered, 'forced-colors mention option never hovered');
    await waitUntil(
      () =>
        getComputedStyle(hovered).backgroundColor === highlight &&
        getComputedStyle(hovered).color === highlightText &&
        getComputedStyle(hoveredDescription).color === highlightText,
      'hovered option did not adopt forced-colors Highlight/HighlightText',
    );
    expect(getComputedStyle(hovered).outlineStyle).to.equal('solid');
  } finally {
    await resetMouse();
    await setForcedColors('none');
    el?.anchor?.remove();
    el?.remove();
  }
});
