import { expectLocaleFallback } from '../../../../test/expected-locale-fallbacks.js';
import { fixture, expect, oneEvent, html } from '@open-wc/testing';
import '../../lr-mention-popover.js';
import type { LyraMentionItem, LyraMentionPopover, LyraMentionSelectDetail } from '../../lr-mention-popover.js';
import { ignoreResizeObserverLoopErrors } from '../../../../test/resize-observer-noise.js';
import { ITEMS, type ReflectedTextarea, MentionPopoverShadowHarness, listbox, rows, openWithItems } from '../../../../test/mention-popover-fixtures.js';
import { waitFor } from '../../../../test/frames.js';

// Several tests here mount an <iframe> (to exercise cross-document anchors) and then remove it in
// a `finally`, tearing the frame down while Floating UI's `autoUpdate` ResizeObservers are still
// attached to nodes inside it. That is exactly the shape that leaves observations undelivered at
// the end of a frame. It reproduces on Chromium under load and not at all on WebKit, and the
// assertions themselves pass -- only the uncaught page error fails the run, taking the rest of the
// file with it.
ignoreResizeObserverLoopErrors('iframe teardown races Floating UI autoUpdate observers');

customElements.define('mention-popover-shadow-harness', MentionPopoverShadowHarness);

expectLocaleFallback('tr', ['mentionResultCount', 'mentionResultPosition', 'mentionSuggestions']);

it('renders items as listbox rows, with icon/description parts only when set', async () => {
  const el = await openWithItems();
  const optionEls = rows(el);
  expect(optionEls.length).to.equal(3);
  expect(el.shadowRoot!.querySelectorAll('[part="option-icon"]').length).to.equal(1);
  expect(el.shadowRoot!.querySelectorAll('[part="option-description"]').length).to.equal(2);
});

it('mirrors option icon/label ordering under dir="rtl" through logical flex flow, not DOM reordering', async () => {
  const wrapper = await fixture<HTMLDivElement>(html`<div dir="rtl"></div>`);
  const anchor = document.createElement('div');
  wrapper.appendChild(anchor);
  const el = document.createElement('lr-mention-popover') as LyraMentionPopover;
  wrapper.appendChild(el);
  el.anchor = anchor;
  el.items = [{ suggestionId: 'bob', label: 'Bob Nakamura', icon: '🤖' }];
  el.open = true;
  await el.updateComplete;
  await waitFor(
    () => getComputedStyle(listbox(el)).visibility,
    (visibility) => visibility === 'visible',
  );
  const icon = el.shadowRoot!.querySelector('[part="option-icon"]') as HTMLElement;
  const label = el.shadowRoot!.querySelector('[part="option-label"]') as HTMLElement;
  // DOM order stays icon-then-label (no reordering needed); logical flex flow under dir="rtl"
  // places the first inline item ([part="option-icon"]) at the visual trailing (right) edge.
  const iconRect = icon.getBoundingClientRect();
  const labelRect = label.getBoundingClientRect();
  expect(iconRect.left, 'the icon renders visually after (to the right of) the label under RTL').to.be.at.least(labelRect.right - 1);
});

it('shows the empty-text row when items is empty', async () => {
  const el = await openWithItems([]);
  const empty = el.shadowRoot!.querySelector('[part="empty"]') as HTMLElement;
  expect(empty != null).to.equal(true);
  expect(empty.textContent).to.equal('No matches');
  expect(empty.getAttribute('role')).to.equal('option');
  expect(empty.getAttribute('aria-disabled')).to.equal('true');
});

it('filters items against query using the built-in case-insensitive label/description match', async () => {
  const el = await openWithItems();
  el.query = 'engineering';
  await el.updateComplete;
  expect(el.filteredItems.map((i) => i.suggestionId)).to.deep.equal(['carol']);
});

it('owns a frozen item snapshot so later caller mutation cannot silently alter suggestions', async () => {
  const source = ITEMS.map((item) => ({ ...item }));
  const el = await openWithItems(source);
  expect(el.items).to.not.equal(source);
  expect(Object.isFrozen(el.items)).to.equal(true);
  expect(Object.isFrozen(el.items[0])).to.equal(true);
  source.push({ suggestionId: 'late', label: 'Late mutation' });
  source[0]!.label = 'Mutated caller label';
  expect(el.filteredItems.length).to.equal(3);
  expect(el.filteredItems[0]!.label).to.equal('Alice Johansson');
});

it('fails closed to a frozen empty snapshot for non-array items', async () => {
  const el = (await fixture(html`<lr-mention-popover></lr-mention-popover>`)) as LyraMentionPopover;
  (el as unknown as { items: unknown }).items = { suggestionId: 'not-a-list', label: 'Ignored' };
  await el.updateComplete;

  expect(el.items).to.deep.equal([]);
  expect(Object.isFrozen(el.items)).to.equal(true);
  expect(el.filteredItems).to.deep.equal([]);
});

it('omits malformed labels while a valid neighboring suggestion remains filterable and selectable', async () => {
  const el = await openWithItems([
    null,
    { suggestionId: 'missing' },
    { suggestionId: 'numeric', label: 42 },
    { suggestionId: 'kept', label: 'Kept suggestion' },
  ] as unknown as LyraMentionItem[]);

  el.query = 'kept';
  await el.updateComplete;

  expect(el.filteredItems.map((item) => item.suggestionId)).to.deep.equal(['kept']);
  expect(rows(el)).to.have.length(1);
  const selected = oneEvent(el, 'lr-mention-select');
  (rows(el)[0] as HTMLElement).click();
  expect((await selected).detail).to.deep.equal({
    suggestionId: 'kept',
    index: 3,
    label: 'Kept suggestion',
  });
});

it('omits a blank-string label, not just a non-string one', async () => {
  const el = await openWithItems([
    { suggestionId: 'blank', label: '' },
    { suggestionId: 'whitespace', label: '   ' },
    { suggestionId: 'kept', label: 'Kept suggestion' },
  ] as unknown as LyraMentionItem[]);

  expect(el.filteredItems.map((item) => item.suggestionId)).to.deep.equal(['kept']);
  expect(rows(el)).to.have.length(1);
  for (const row of Array.from(rows(el))) {
    expect((row.textContent ?? '').trim().length).to.be.greaterThan(0);
  }
});

it('uses the effective locale for built-in case-insensitive filtering', async () => {
  const el = await openWithItems([{ suggestionId: 'istanbul', label: 'İstanbul' }]);
  el.lang = 'tr';
  el.query = 'istanbul';
  await el.updateComplete;
  expect(el.filteredItems.map((i) => i.suggestionId)).to.deep.equal(['istanbul']);
});

it('overrides the built-in filter via the filter property', async () => {
  const el = await openWithItems();
  el.filter = (item, query) => item.suggestionId === query;
  el.query = 'bob';
  await el.updateComplete;
  expect(el.filteredItems.map((i) => i.suggestionId)).to.deep.equal(['bob']);
});

it('pre-highlights the first match (index 0) as soon as it opens', async () => {
  const el = await openWithItems();
  expect(el.activeDescendantId).to.equal(el.listboxId + '-opt-0');
});

it('resets the active row to the top match whenever query changes', async () => {
  const el = await openWithItems();
  el.handleKeyDown(new KeyboardEvent('keydown', { key: 'ArrowDown', cancelable: true }));
  await el.updateComplete;
  expect(el.activeDescendantId).to.equal(el.listboxId + '-opt-1');

  el.query = 'carol';
  await el.updateComplete;
  expect(el.filteredItems.map((i) => i.suggestionId)).to.deep.equal(['carol']);
  expect(el.activeDescendantId).to.equal(el.listboxId + '-opt-0');
});

it('keeps the active row across equivalent snapshots and resets it for every changed field', async () => {
  const el = await openWithItems();
  el.query = 'team';
  el.filter = item => 'team' in item && item.team === 'authors';
  const items = ITEMS.map(item => ({ ...item, team: 'authors' }));
  const changes = {
    suggestionId: 'other', label: 'New name', description: 'Support', icon: '☆',
    insertText: 'new', replaceTrigger: true, disabled: true, team: 'reviewers',
  };
  for (const [field, value] of Object.entries(changes)) {
    el.items = items;
    await el.updateComplete;
    el.handleKeyDown(new KeyboardEvent('keydown', { key: 'ArrowDown', cancelable: true }));
    el.items = items.map(({ team, ...item }) => ({ team, ...item }));
    await el.updateComplete;
    expect(el.activeDescendantId, 'same data in fresh objects').to.equal(el.listboxId + '-opt-1');
    // Change a different row so clamping alone cannot account for the reset.
    el.items = items.map((item, index) => index === 2 ? { ...item, [field]: value } : item);
    await el.updateComplete;
    expect(el.activeDescendantId, field).to.equal(el.listboxId + '-opt-0');
  }
});

it('leaves modified and composing keys to the browser', async () => {
  const el = await openWithItems();
  for (const init of [{ altKey: true }, { ctrlKey: true }, { metaKey: true }, { isComposing: true }]) {
    const event = new KeyboardEvent('keydown', { key: 'ArrowDown', cancelable: true, ...init });
    expect(el.handleKeyDown(event)).to.equal(false);
    expect(event.defaultPrevented).to.equal(false);
  }
  expect(el.activeDescendantId).to.equal(el.listboxId + '-opt-0');
});

it('treats a throwing filter as no match instead of breaking the render', async () => {
  const el = await openWithItems();
  el.filter = (item) => {
    if (item.suggestionId === 'bob') throw new Error('filter failed');
    return true;
  };
  el.query = 'x';
  await el.updateComplete;
  expect(el.filteredItems.map((i) => i.suggestionId)).to.not.include('bob');
  expect(el.filteredItems.length).to.be.greaterThan(0);
});

it('falls back to the localized listbox name for a whitespace-only label', async () => {
  const el = await openWithItems();
  el.label = '   ';
  await el.updateComplete;
  expect(listbox(el).getAttribute('aria-label')).to.equal('Suggestions');
});

it('keeps only option children inside the listbox when results overflow the limit', async () => {
  const many = Array.from({ length: 80 }, (_, i) => ({ suggestionId: `s${i}`, label: `Person ${i}` }));
  const el = await openWithItems(many);
  const more = el.shadowRoot!.querySelector('[part="more-results"]') as HTMLElement;
  expect(more).to.exist;
  expect(more.getAttribute('role')).to.equal('option');
  expect(more.getAttribute('aria-disabled')).to.equal('true');
});

it('does not close when a select listener already closed it', async () => {
  const el = await openWithItems();
  el.addEventListener('lr-mention-select', () => {
    el.open = false;
  });
  el.handleKeyDown(new KeyboardEvent('keydown', { key: 'Enter', cancelable: true }));
  await el.updateComplete;
  el.open = true;
  await el.updateComplete;
  expect(el.open).to.equal(true);
});

it('returns false from handleKeyDown while closed', async () => {
  const el = (await fixture(html`<lr-mention-popover></lr-mention-popover>`)) as LyraMentionPopover;
  const consumed = el.handleKeyDown(new KeyboardEvent('keydown', { key: 'ArrowDown', cancelable: true }));
  expect(consumed).to.be.false;
});

it('moves the active row with ArrowDown/ArrowUp, clamped at the ends', async () => {
  const el = await openWithItems();
  el.handleKeyDown(new KeyboardEvent('keydown', { key: 'ArrowDown', cancelable: true }));
  el.handleKeyDown(new KeyboardEvent('keydown', { key: 'ArrowDown', cancelable: true }));
  el.handleKeyDown(new KeyboardEvent('keydown', { key: 'ArrowDown', cancelable: true }));
  await el.updateComplete;
  // 3 items -> clamps at index 2, doesn't wrap back to 0.
  expect(el.activeDescendantId).to.equal(el.listboxId + '-opt-2');

  el.handleKeyDown(new KeyboardEvent('keydown', { key: 'ArrowUp', cancelable: true }));
  el.handleKeyDown(new KeyboardEvent('keydown', { key: 'ArrowUp', cancelable: true }));
  el.handleKeyDown(new KeyboardEvent('keydown', { key: 'ArrowUp', cancelable: true }));
  el.handleKeyDown(new KeyboardEvent('keydown', { key: 'ArrowUp', cancelable: true }));
  await el.updateComplete;
  expect(el.activeDescendantId).to.equal(el.listboxId + '-opt-0');
});

describe('disabled items', () => {
  const WITH_DISABLED: LyraMentionItem[] = [
    { suggestionId: 'alice', label: 'Alice Johansson' },
    { suggestionId: 'bob', label: 'Bob Nakamura', disabled: true },
    { suggestionId: 'carol', label: 'Carol Ibarra' },
  ];

  it('renders aria-disabled on a disabled row and leaves an ordinary row unset (unset-regression)', async () => {
    const el = await openWithItems(WITH_DISABLED);
    const all = rows(el);
    expect(all[0]!.getAttribute('aria-disabled')).to.equal(null);
    expect(all[1]!.getAttribute('aria-disabled')).to.equal('true');
    expect(all[2]!.getAttribute('aria-disabled')).to.equal(null);
  });

  it('pre-highlights the first ENABLED match when the top match is disabled', async () => {
    const el = await openWithItems([
      { suggestionId: 'bob', label: 'Bob Nakamura', disabled: true },
      { suggestionId: 'alice', label: 'Alice Johansson' },
    ]);
    expect(el.activeDescendantId, 'a disabled row is never the resting highlight').to.equal(el.listboxId + '-opt-1');
  });

  it('a click on a disabled row emits no lr-mention-select', async () => {
    const el = await openWithItems(WITH_DISABLED);
    let fired = false;
    el.addEventListener('lr-mention-select', () => (fired = true));
    rows(el)[1]!.dispatchEvent(new MouseEvent('click', { bubbles: true, cancelable: true }));
    await el.updateComplete;
    expect(fired).to.equal(false);
  });

  it('ArrowDown/ArrowUp step over a disabled row instead of landing on it', async () => {
    const el = await openWithItems(WITH_DISABLED);
    expect(el.activeDescendantId).to.equal(el.listboxId + '-opt-0');
    el.handleKeyDown(new KeyboardEvent('keydown', { key: 'ArrowDown', cancelable: true }));
    await el.updateComplete;
    expect(el.activeDescendantId, 'skips disabled bob straight to carol').to.equal(el.listboxId + '-opt-2');

    el.handleKeyDown(new KeyboardEvent('keydown', { key: 'ArrowUp', cancelable: true }));
    await el.updateComplete;
    expect(el.activeDescendantId, 'skips disabled bob straight back to alice').to.equal(el.listboxId + '-opt-0');
  });

  it('Enter commits the row actually highlighted, never the skipped-over disabled row', async () => {
    const el = await openWithItems(WITH_DISABLED);
    el.handleKeyDown(new KeyboardEvent('keydown', { key: 'ArrowDown', cancelable: true }));
    await el.updateComplete;
    const listener = oneEvent(el, 'lr-mention-select');
    el.handleKeyDown(new KeyboardEvent('keydown', { key: 'Enter', cancelable: true }));
    const { detail } = (await listener) as CustomEvent<LyraMentionSelectDetail>;
    expect(detail.suggestionId).to.equal('carol');
  });

  it('is accessible with a mix of enabled and disabled rows', async () => {
    const el = await openWithItems(WITH_DISABLED);
    await expect(el).to.be.accessible();
  });
});

it("scrolls the active row into view as ArrowDown moves it past the popup's visible, height-capped area", async () => {
  const manyItems: LyraMentionItem[] = Array.from({ length: 20 }, (_, i) => ({
    suggestionId: `item-${i}`,
    label: `Item ${i}`,
  }));
  const el = await openWithItems(manyItems);
  const box = listbox(el);

  // The popup is height-capped (max-block-size: 16rem) and scrollable -- 20
  // rows overflow it, so arrowing this far down would otherwise leave the
  // active row scrolled out of view.
  for (let i = 0; i < 15; i++) {
    el.handleKeyDown(new KeyboardEvent('keydown', { key: 'ArrowDown', cancelable: true }));
    await el.updateComplete;
  }

  const activeRow = el.shadowRoot!.querySelector('[part="option"][data-active]') as HTMLElement;
  expect(activeRow != null).to.equal(true);
  const rowRect = activeRow.getBoundingClientRect();
  const boxRect = box.getBoundingClientRect();
  expect(rowRect.top >= boxRect.top - 1, 'active row top must be within the scrolled listbox viewport').to.be.true;
  expect(rowRect.bottom <= boxRect.bottom + 1, 'active row bottom must be within the scrolled listbox viewport').to.be
    .true;
});

it('reveals the active row without scrolling the page', async () => {
  const manyItems: LyraMentionItem[] = Array.from({ length: 20 }, (_, i) => ({
    suggestionId: `item-${i}`,
    label: `Item ${i}`,
  }));
  const spacer = document.createElement('div');
  spacer.style.blockSize = '4000px';
  document.body.append(spacer);
  try {
    const el = await openWithItems(manyItems);
    window.scrollTo(0, 120);
    const before = window.scrollY;
    expect(before).to.be.greaterThan(0);
    for (let i = 0; i < 15; i++) {
      el.handleKeyDown(new KeyboardEvent('keydown', { key: 'ArrowDown', cancelable: true }));
      await el.updateComplete;
    }
    expect(listbox(el).scrollTop).to.be.greaterThan(0);
    expect(window.scrollY).to.equal(before);
  } finally {
    spacer.remove();
    window.scrollTo(0, 0);
  }
});

it('ArrowDown/ArrowUp preventDefault and report the key as consumed', async () => {
  const el = await openWithItems();
  const evt = new KeyboardEvent('keydown', {
    key: 'ArrowDown',
    cancelable: true,
  });
  const consumed = el.handleKeyDown(evt);
  expect(consumed).to.be.true;
  expect(evt.defaultPrevented).to.be.true;
});

it('leaves ArrowDown/ArrowUp unconsumed when there is nothing to navigate (no matches)', async () => {
  const el = await openWithItems();
  el.query = 'zzz-no-match';
  await el.updateComplete;
  expect(el.filteredItems.length).to.equal(0);

  const downEvt = new KeyboardEvent('keydown', {
    key: 'ArrowDown',
    cancelable: true,
  });
  expect(el.handleKeyDown(downEvt), 'ArrowDown must fall through, e.g. so the host textarea still moves its caret').to
    .be.false;
  expect(downEvt.defaultPrevented).to.be.false;

  const upEvt = new KeyboardEvent('keydown', {
    key: 'ArrowUp',
    cancelable: true,
  });
  expect(el.handleKeyDown(upEvt)).to.be.false;
  expect(upEvt.defaultPrevented).to.be.false;
});

it('commits the active item on Enter: fires lr-mention-select, closes, and does not fire lr-mention-close', async () => {
  const el = await openWithItems();
  let closeFired = false;
  el.addEventListener('lr-mention-close', () => (closeFired = true));

  const listener = oneEvent(el, 'lr-mention-select');
  const evt = new KeyboardEvent('keydown', { key: 'Enter', cancelable: true });
  const consumed = el.handleKeyDown(evt);
  const { detail } = (await listener) as CustomEvent<LyraMentionSelectDetail>;

  expect(consumed).to.be.true;
  expect(evt.defaultPrevented).to.be.true;
  expect(Object.isFrozen(detail)).to.equal(true);
  expect(detail).to.deep.equal({ suggestionId: 'alice', index: 0, label: 'Alice Johansson' });
  expect(el.open).to.be.false;
  await el.updateComplete;
  expect(closeFired).to.be.false;
});

it('commits the active item on Tab, same as Enter', async () => {
  const el = await openWithItems();
  el.handleKeyDown(new KeyboardEvent('keydown', { key: 'ArrowDown', cancelable: true }));
  await el.updateComplete;

  const listener = oneEvent(el, 'lr-mention-select');
  const consumed = el.handleKeyDown(new KeyboardEvent('keydown', { key: 'Tab', cancelable: true }));
  const { detail } = (await listener) as CustomEvent<LyraMentionSelectDetail>;
  expect(consumed).to.be.true;
  expect(detail).to.deep.equal({ suggestionId: 'bob', index: 1, label: 'Bob Nakamura' });
});

it('leaves Enter/Tab unconsumed when there is no active row to commit (no matches)', async () => {
  const el = await openWithItems();
  el.query = 'zzz-no-match';
  await el.updateComplete;
  expect(el.filteredItems.length).to.equal(0);

  const enterEvt = new KeyboardEvent('keydown', {
    key: 'Enter',
    cancelable: true,
  });
  expect(el.handleKeyDown(enterEvt)).to.be.false;
  expect(enterEvt.defaultPrevented).to.be.false;
  expect(el.open).to.be.true;

  const tabEvt = new KeyboardEvent('keydown', { key: 'Tab', cancelable: true });
  expect(el.handleKeyDown(tabEvt)).to.be.false;
  expect(el.open).to.be.true;
});

it('lets an unhandled key fall through untouched', async () => {
  const el = await openWithItems();
  const evt = new KeyboardEvent('keydown', { key: 'a', cancelable: true });
  expect(el.handleKeyDown(evt)).to.be.false;
  expect(evt.defaultPrevented).to.be.false;
});

it('closes and fires lr-mention-close on Escape, without a select event', async () => {
  const el = await openWithItems();
  let selectFired = false;
  el.addEventListener('lr-mention-select', () => (selectFired = true));

  const listener = oneEvent(el, 'lr-mention-close');
  const evt = new KeyboardEvent('keydown', { key: 'Escape', cancelable: true });
  const consumed = el.handleKeyDown(evt);
  await listener;

  expect(consumed).to.be.true;
  expect(evt.defaultPrevented).to.be.true;
  expect(el.open).to.be.false;
  expect(selectFired).to.be.false;
});

it('fires lr-mention-close when a host directly sets open = false (no Escape involved)', async () => {
  const el = await openWithItems();
  const listener = oneEvent(el, 'lr-mention-close');
  el.open = false;
  await listener;
  expect(el.open).to.be.false;
});

it('resets `open` to false on disconnect so a reconnect never resumes half-open with stale positioning', async () => {
  // The actual fix behavior: `disconnectedCallback()` sets `open = false`
  // rather than leaving it `true` across the disconnect -- without this a
  // reconnect while still "open" never re-triggers updated()'s open-driven
  // reposition() branch (nothing else changes `open`/`anchor`/`query` on
  // reconnect), leaving the popup positioned incorrectly with no live
  // scroll/resize tracking. Mirrors lr-combobox's identical regression test.
  const el = await openWithItems();
  expect(el.open).to.be.true;

  const parent = el.parentElement!;
  el.remove();
  parent.appendChild(el);
  await el.updateComplete;
  expect(el.open).to.be.false;
});

it('does not fire lr-mention-close for markup that mounts already open="false"', async () => {
  const el = (await fixture(html`<lr-mention-popover></lr-mention-popover>`)) as LyraMentionPopover;
  let closeFired = false;
  el.addEventListener('lr-mention-close', () => (closeFired = true));
  await el.updateComplete;
  // wait-reason: negative assertion, markup mounting open="false" must not fire lr-mention-close
  await new Promise((r) => setTimeout(r, 20));
  expect(closeFired).to.be.false;
});

it('commits a row on click, and preventDefaults its own mousedown so focus never leaves the host input', async () => {
  const el = await openWithItems();

  const listener = oneEvent(el, 'lr-mention-select');
  const row = rows(el)[2]!;
  const down = new MouseEvent('mousedown', { bubbles: true, cancelable: true });
  row.dispatchEvent(down);
  expect(down.defaultPrevented, 'mousedown on a row must be prevented so focus never leaves the host input').to.be.true;
  row.dispatchEvent(new MouseEvent('click', { bubbles: true, cancelable: true }));
  const selection = (await listener) as CustomEvent<LyraMentionSelectDetail>;
  expect(selection.cancelable).to.equal(false);
  expect(el.open).to.equal(false);
  expect(selection.detail).to.deep.equal({ suggestionId: 'carol', index: 2, label: 'Carol Ibarra' });
});

it('reports the assigned collection occurrence so filtering and duplicate ids remain unambiguous', async () => {
  const el = await openWithItems([
    { suggestionId: 'duplicate', label: 'First occurrence' },
    { suggestionId: 'other', label: 'Filtered away' },
    { suggestionId: 'duplicate', label: 'Second occurrence' },
  ]);
  el.query = 'second';
  await el.updateComplete;
  const listener = oneEvent(el, 'lr-mention-select');
  rows(el)[0]!.dispatchEvent(new MouseEvent('click', { bubbles: true, cancelable: true }));
  const { detail } = (await listener) as CustomEvent<LyraMentionSelectDetail>;
  expect(detail).to.deep.equal({ suggestionId: 'duplicate', index: 2, label: 'Second occurrence' });
});

it('exposes activeDescendantId as null while closed', async () => {
  const el = (await fixture(html`<lr-mention-popover></lr-mention-popover>`)) as LyraMentionPopover;
  el.items = ITEMS;
  await el.updateComplete;
  expect(el.activeDescendantId).to.be.null;
});

it('temporarily clears forbidden textarea semantics and restores authored ARIA/AOM after dismissal', async () => {
  const el = await openWithItems();
  const textarea = document.createElement('textarea');
  const reflected = textarea as ReflectedTextarea;
  const authoredActiveDescendant = document.createElement('span');
  const authoredControls = document.createElement('div');
  authoredActiveDescendant.id = 'mention-authored-active';
  authoredControls.id = 'mention-authored-controls';
  document.body.append(textarea, authoredActiveDescendant, authoredControls);

  let nativeEmptyAttributeAom = false;
  if ('ariaActiveDescendantElement' in textarea && 'ariaControlsElements' in textarea) {
    try {
      reflected.ariaActiveDescendantElement = authoredActiveDescendant;
      reflected.ariaControlsElements = [authoredControls];
      nativeEmptyAttributeAom =
        reflected.ariaActiveDescendantElement === authoredActiveDescendant &&
        reflected.ariaControlsElements?.[0] === authoredControls &&
        textarea.getAttribute('aria-activedescendant') === '' &&
        textarea.getAttribute('aria-controls') === '';
    } catch {
      // Engines without usable native element reflection exercise the controlled fallback below.
    }
  }

  let activeDescendantElement: Element | null = authoredActiveDescendant;
  let controlsElements: readonly Element[] | null = [authoredControls];
  if (!nativeEmptyAttributeAom) {
    Object.defineProperties(textarea, {
      ariaActiveDescendantElement: {
        configurable: true,
        get: () => activeDescendantElement,
        set: (value: Element | null) => {
          activeDescendantElement = value;
        },
      },
      ariaControlsElements: {
        configurable: true,
        get: () => controlsElements,
        set: (value: readonly Element[] | null) => {
          controlsElements = value;
        },
      },
    });
    // Element-reference reflection uses empty attributes as its native serialization. This
    // fallback deliberately models that provenance instead of conflating it with an author IDREF.
    textarea.setAttribute('aria-controls', '');
    textarea.setAttribute('aria-activedescendant', '');
  }

  textarea.setAttribute('role', 'searchbox');
  textarea.setAttribute('aria-expanded', 'false');
  textarea.setAttribute('aria-haspopup', 'grid');
  textarea.setAttribute('aria-autocomplete', 'both');
  const authoredControlsAttribute = textarea.getAttribute('aria-controls');
  const authoredActiveDescendantAttribute = textarea.getAttribute('aria-activedescendant');
  try {
    el.anchor = textarea;
    await el.updateComplete;
    textarea.focus();

    const active = el.activeDescendantElement;
    expect(active?.getAttribute('data-id')).to.equal('alice');
    expect(textarea.hasAttribute('role')).to.equal(false);
    expect(textarea.hasAttribute('aria-expanded')).to.equal(false);
    expect(textarea.hasAttribute('aria-controls')).to.equal(false);
    expect(textarea.hasAttribute('aria-activedescendant')).to.equal(false);
    expect(textarea.getAttribute('aria-haspopup')).to.equal('listbox');
    expect(textarea.getAttribute('aria-autocomplete')).to.equal('list');
    expect(el.syncActiveDescendant(textarea)).to.be.false;
    expect(reflected.ariaActiveDescendantElement === null).to.equal(true);
    expect(reflected.ariaControlsElements === null).to.equal(true);

    expect(await el.focusActiveOption()).to.be.true;
    expect(el.shadowRoot!.activeElement === active).to.be.true;

    active!.dispatchEvent(
      new KeyboardEvent('keydown', {
        key: 'ArrowDown',
        bubbles: true,
        cancelable: true,
      }),
    );
    await el.updateComplete;
    expect((el.shadowRoot!.activeElement as HTMLElement | null)?.getAttribute('data-id')).to.equal('bob');

    el.shadowRoot!.activeElement!.dispatchEvent(
      new KeyboardEvent('keydown', {
        key: 'Escape',
        bubbles: true,
        cancelable: true,
      }),
    );
    await el.updateComplete;
    expect(document.activeElement === textarea).to.be.true;
    expect(textarea.getAttribute('role')).to.equal('searchbox');
    expect(textarea.getAttribute('aria-expanded')).to.equal('false');
    expect(textarea.getAttribute('aria-haspopup')).to.equal('grid');
    expect(textarea.getAttribute('aria-autocomplete')).to.equal('both');
    expect(textarea.getAttribute('aria-controls')).to.equal(authoredControlsAttribute);
    expect(textarea.getAttribute('aria-activedescendant')).to.equal(authoredActiveDescendantAttribute);
    expect(reflected.ariaActiveDescendantElement === authoredActiveDescendant).to.equal(true);
    expect(reflected.ariaControlsElements?.[0] === authoredControls).to.equal(true);
  } finally {
    textarea.remove();
    authoredActiveDescendant.remove();
    authoredControls.remove();
  }
});

it('restores temporary textarea ARIA plus focus and caret across replacement and adoption', async () => {
  const el = (await fixture(html`<lr-mention-popover></lr-mention-popover>`)) as LyraMentionPopover;
  el.items = ITEMS;
  const first = document.createElement('textarea');
  const reflectedFirst = first as ReflectedTextarea;
  const authoredActiveDescendant = document.createElement('span');
  const authoredControls = document.createElement('div');
  authoredActiveDescendant.id = 'mention-string-active';
  authoredControls.id = 'mention-string-controls';
  first.value = 'Hello @ad';
  first.setSelectionRange(6, 9);
  first.setAttribute('role', 'searchbox');
  first.setAttribute('aria-expanded', 'false');
  first.setAttribute('aria-haspopup', 'grid');
  first.setAttribute('aria-autocomplete', 'both');
  first.setAttribute('aria-controls', authoredControls.id);
  first.setAttribute('aria-activedescendant', authoredActiveDescendant.id);
  const second = document.createElement('textarea');
  second.setAttribute('aria-haspopup', 'menu');
  second.setAttribute('aria-autocomplete', 'inline');
  document.body.append(first, second, authoredActiveDescendant, authoredControls);
  try {
    el.anchor = first;
    el.open = true;
    await el.updateComplete;
    expect(first.hasAttribute('role')).to.be.false;
    expect(first.hasAttribute('aria-expanded')).to.be.false;
    expect(first.getAttribute('aria-haspopup')).to.equal('listbox');
    expect(first.getAttribute('aria-autocomplete')).to.equal('list');
    expect(first.hasAttribute('aria-controls')).to.be.false;
    expect(first.hasAttribute('aria-activedescendant')).to.be.false;
    first.focus();
    expect(await el.focusActiveOption()).to.be.true;

    el.anchor = second;
    await el.updateComplete;
    expect(document.activeElement === first).to.be.true;
    expect(first.selectionStart).to.equal(6);
    expect(first.selectionEnd).to.equal(9);
    expect(first.getAttribute('role')).to.equal('searchbox');
    expect(first.getAttribute('aria-expanded')).to.equal('false');
    expect(first.getAttribute('aria-haspopup')).to.equal('grid');
    expect(first.getAttribute('aria-autocomplete')).to.equal('both');
    expect(first.getAttribute('aria-controls')).to.equal(authoredControls.id);
    expect(first.getAttribute('aria-activedescendant')).to.equal(authoredActiveDescendant.id);
    if ('ariaActiveDescendantElement' in first) {
      expect(reflectedFirst.ariaActiveDescendantElement === authoredActiveDescendant).to.equal(true);
    }
    if ('ariaControlsElements' in first) {
      expect(reflectedFirst.ariaControlsElements?.[0] === authoredControls).to.equal(true);
    }
    expect(second.hasAttribute('role')).to.be.false;
    expect(second.hasAttribute('aria-expanded')).to.be.false;
    expect(second.getAttribute('aria-haspopup')).to.equal('listbox');
    expect(second.getAttribute('aria-autocomplete')).to.equal('list');
    expect(second.hasAttribute('aria-controls')).to.be.false;
    expect(second.hasAttribute('aria-activedescendant')).to.be.false;

    el.anchor = first;
    await el.updateComplete;
    expect(second.getAttribute('aria-haspopup')).to.equal('menu');
    expect(second.getAttribute('aria-autocomplete')).to.equal('inline');
    first.focus();
    expect(await el.focusActiveOption()).to.be.true;
    const frame = document.createElement('iframe');
    document.body.append(frame);
    try {
      frame.contentDocument!.adoptNode(el);
      expect(document.activeElement === first).to.be.true;
      expect(first.selectionStart).to.equal(6);
      expect(first.selectionEnd).to.equal(9);
      expect(first.getAttribute('role')).to.equal('searchbox');
      expect(first.getAttribute('aria-expanded')).to.equal('false');
      expect(first.getAttribute('aria-haspopup')).to.equal('grid');
      expect(first.getAttribute('aria-autocomplete')).to.equal('both');
      expect(first.getAttribute('aria-controls')).to.equal(authoredControls.id);
      expect(first.getAttribute('aria-activedescendant')).to.equal(authoredActiveDescendant.id);
      if ('ariaActiveDescendantElement' in first) {
        expect(reflectedFirst.ariaActiveDescendantElement === authoredActiveDescendant).to.equal(true);
      }
      if ('ariaControlsElements' in first) {
        expect(reflectedFirst.ariaControlsElements?.[0] === authoredControls).to.equal(true);
      }
    } finally {
      frame.remove();
    }
  } finally {
    first.remove();
    second.remove();
    authoredActiveDescendant.remove();
    authoredControls.remove();
  }
});

it('commits a clicked row only while the list is open and still offers it', async () => {
  const el = await openWithItems();
  const selected: string[] = [];
  el.addEventListener('lr-mention-select', (event) => { selected.push(event.detail.suggestionId); event.stopPropagation(); });
  const [alice, bob] = rows(el);
  el.items = [ITEMS[1]!];
  alice!.click();
  expect(selected, 'a row that is gone').to.deep.equal([]);
  expect(el.open).to.equal(true);
  el.open = false;
  bob!.click();
  await el.updateComplete;
  bob!.click();
  expect(selected, 'a closed list').to.deep.equal([]);
  el.items = ITEMS;
  el.open = true;
  await el.updateComplete;
  el.items = [ITEMS[2]!, { ...ITEMS[1]! }];
  rows(el)[1]!.click();
  expect(selected, 'a row that moved or was loaded again').to.deep.equal(['bob']);
});

for (const difference of [{ insertText: 'ada' }, { description: 'Design' }, { icon: 'A' }, { replaceTrigger: true }]) {
  it(`ignores a removed suggestion when the remaining namesake differs only by ${Object.keys(difference)[0]}`, async () => {
    const remaining = { suggestionId: 'ada', label: 'Ada' };
    const removed = { ...remaining, ...difference };
    const el = await openWithItems([removed, remaining]);
    const selected: number[] = [];
    el.addEventListener('lr-mention-select', event => { selected.push(event.detail.index); });
    el.addEventListener('click', () => { el.items = [remaining]; }, { capture: true, once: true });

    rows(el)[0]!.click();
    expect(selected).to.deep.equal([]);
    expect(el.open).to.equal(true);
    await el.updateComplete;
    el.items = [removed, { ...remaining }];
    rows(el)[0]!.click();
    expect(selected).to.deep.equal([1]);
  });
}

it('follows a reloaded namesake to its new source index, preserving identical occurrences in order', async () => {
  const first = { suggestionId: 'ada', label: 'Ada', insertText: 'one' };
  const second = { ...first, insertText: 'two' };
  const el = await openWithItems([first, second, second]);
  const selected: number[] = [];
  el.addEventListener('lr-mention-select', event => { selected.push(event.detail.index); });
  el.addEventListener('click', () => {
    el.items = [{ ...second }, { ...second }, { ...first }];
  }, { capture: true, once: true });
  rows(el)[2]!.click();
  expect(selected).to.deep.equal([1]);
});

it('keeps an identical occurrence distinct when filtering, and skips an ambiguous reload', async () => {
  const item = { suggestionId: 'ada', label: 'Ada' };
  const el = await openWithItems([item, item]);
  const selected: number[] = [];
  el.addEventListener('lr-mention-select', event => { selected.push(event.detail.index); });
  el.items = [{ ...item }];
  rows(el)[0]!.click();
  expect(selected).to.deep.equal([]);

  el.items = [item, item];
  await el.updateComplete;
  el.filter = candidate => candidate === el.items[1];
  el.query = 'a';
  rows(el)[0]!.click();
  expect(selected).to.deep.equal([]);
  rows(el)[1]!.click();
  expect(selected).to.deep.equal([1]);
});

for (const reopen of [false, true]) {
  it(`reports no dismissal when a select listener closes the list${reopen ? ', and one for the next session' : ''}`, async () => {
    const el = await openWithItems();
    let closes = 0;
    el.addEventListener('lr-mention-close', () => { closes += 1; });
    el.addEventListener('lr-mention-select', () => { el.open = false; });
    rows(el)[0]!.click();
    await el.updateComplete;
    await new Promise((resolve) => setTimeout(resolve, 0));
    expect(closes).to.equal(0);
    if (!reopen) return;
    el.open = true;
    await el.updateComplete;
    el.open = false;
    await el.updateComplete;
    await new Promise((resolve) => setTimeout(resolve, 0));
    expect(closes).to.equal(1);
  });
}
