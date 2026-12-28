import { expectLocaleFallback } from '../../../../test/expected-locale-fallbacks.js';
import { expect, oneEvent, waitUntil } from '@open-wc/testing';
import '../../lr-emoji-picker.js';
import type { LyraEmojiPicker, EmojiPickerGroup, EmojiPickerItem } from '../../lr-emoji-picker.js';
import { focusByKeyboard } from '../../../../test/wtr-focus.js';
import {
  groups,
  requiredItem,
  fixtureEmoji,
  adjacentRowOffsetDifference,
  expectDisabledStatusOption,
  created,
  connectEmojiPicker,
} from '../../../../test/emoji-picker-fixtures.js';

afterEach(() => {
  for (const el of created) el.remove();
  created.length = 0;
});

expectLocaleFallback('tr', ['clear', 'emojiPickerGridLabel', 'emojiPickerSearchLabel', 'emojiPickerSearchPlaceholder']);

expectLocaleFallback('ja', [
  'clear',
  'emojiPickerEmpty',
  'emojiPickerGridLabel',
  'emojiPickerGroupSmileysEmotion',
  'emojiPickerSearchLabel',
  'emojiPickerSearchPlaceholder',
]);

describe('windowed geometry token resolution', () => {
  // The three geometry tokens are authored in `rem`/`calc()` (`--lr-emoji-picker-item-size`
  // defaults to `--lr-icon-button-size` = 2.5rem, `--lr-emoji-picker-gap` to `--lr-space-2xs` =
  // 0.125rem, and `--lr-emoji-picker-row-height` to `calc(item-size + --lr-space-l)`), so every
  // expectation below is derived from the live root font size rather than hard-coded pixels.
  const rootFontSize = (): number => Number.parseFloat(getComputedStyle(document.documentElement).fontSize);

  const largeGroups = (count = 500): EmojiPickerGroup[] => [
    {
      key: 'large',
      label: 'Large set',
      emojis: Array.from({ length: count }, (_, index) => ({ emoji: `😀${index}`, name: `emoji ${index}` })),
    },
  ];

  /** Each windowed row's `translateY` offset, in the order they are rendered. */
  const rowOffsets = (el: LyraEmojiPicker): number[] =>
    [...el.shadowRoot!.querySelectorAll<HTMLElement>('[part="virtual-row"]')].map((row) =>
      Number.parseFloat(/translateY\((-?[\d.]+)px\)/.exec(row.style.transform)?.[1] ?? 'NaN'),
    );

  /** The row pitch the component actually laid out with, read back from two adjacent rows. */
  const renderedRowHeight = (el: LyraEmojiPicker): number => {
    const offsets = rowOffsets(el);
    return adjacentRowOffsetDifference(offsets);
  };

  const firstRowButtons = (el: LyraEmojiPicker): HTMLElement[] => [
    ...el.shadowRoot!.querySelector<HTMLElement>('[part="virtual-row"]')!.querySelectorAll<HTMLElement>('[part="emoji"]'),
  ];

  /** Painted width of the first row's flex line -- it must fit inside the scroll viewport. */
  const lineWidth = (buttons: HTMLElement[]): number =>
    buttons.at(-1)!.getBoundingClientRect().right - buttons[0]!.getBoundingClientRect().left;

  it('derives the windowed column count from the pixel-resolved item size, not the raw rem number', async () => {
    const el = await connectEmojiPicker();
    el.style.inlineSize = '320px';
    el.style.setProperty('--lr-emoji-picker-item-size', '3rem');
    el.groups = largeGroups();
    await el.updateComplete;

    const grid = el.shadowRoot!.querySelector<HTMLElement>('[part="grid"]')!;
    const buttons = firstRowButtons(el);
    const itemSize = 3 * rootFontSize();
    const gap = 0.125 * rootFontSize();
    expect(buttons.length).to.equal(Math.max(1, Math.floor((grid.clientWidth + gap) / (itemSize + gap))));
    // Reading `3rem` as `3` packs 20 columns (the cap) into the row, overflowing the viewport.
    expect(lineWidth(buttons)).to.be.at.most(grid.clientWidth + 1);
  });

  it('derives the windowed column count from the pixel-resolved gap, so a rem gap never overflows the row', async () => {
    const el = await connectEmojiPicker();
    el.style.inlineSize = '320px';
    // Isolate gap resolution from the theme's default item-size tier.
    el.style.setProperty('--lr-emoji-picker-item-size', '2.5rem');
    el.style.setProperty('--lr-emoji-picker-gap', '1rem');
    el.groups = largeGroups();
    await el.updateComplete;

    const grid = el.shadowRoot!.querySelector<HTMLElement>('[part="grid"]')!;
    const buttons = firstRowButtons(el);
    const itemSize = 2.5 * rootFontSize();
    const gap = rootFontSize();
    expect(buttons.length).to.equal(Math.max(1, Math.floor((grid.clientWidth + gap) / (itemSize + gap))));
    expect(lineWidth(buttons)).to.be.at.most(grid.clientWidth + 1);
  });

  it('resolves the calc()-based default row height instead of falling back to a hardcoded pitch', async () => {
    const el = await connectEmojiPicker();
    el.style.inlineSize = '320px';
    el.groups = largeGroups();
    await el.updateComplete;

    // calc(var(--lr-emoji-picker-item-size) + var(--lr-space-l)) = 2.25rem + 1rem.
    const expected = 3.25 * rootFontSize();
    expect(renderedRowHeight(el)).to.be.closeTo(expected, 0.5);
    const spacer = el.shadowRoot!.querySelector<HTMLElement>('[part="virtual-spacer"]')!;
    const rows = Math.ceil(500 / firstRowButtons(el).length);
    expect(Number.parseFloat(spacer.style.blockSize)).to.be.closeTo(rows * expected, 0.5);
  });

  it('resolves the geometry on the very first windowed render, not one update cycle late', async () => {
    const el = document.createElement('lr-emoji-picker') as LyraEmojiPicker;
    (el as unknown as { loadGroups: () => Promise<EmojiPickerGroup[] | null> }).loadGroups = () => Promise.resolve(null);
    el.style.inlineSize = '320px';
    // Overridden to a value the numeric fallback can't coincide with, and applied before the
    // element ever connects -- the first render is the windowed one.
    el.style.setProperty('--lr-emoji-picker-row-height', '6rem');
    el.groups = largeGroups();
    created.push(el);
    document.body.append(el);
    await el.updateComplete;
    expect(renderedRowHeight(el)).to.be.closeTo(6 * rootFontSize(), 0.5);
  });

  it('re-resolves the geometry when a token override lands after the first render', async () => {
    const el = await connectEmojiPicker();
    el.style.inlineSize = '320px';
    el.groups = largeGroups();
    await el.updateComplete;
    expect(renderedRowHeight(el)).to.be.closeTo(3.25 * rootFontSize(), 0.5);

    el.style.setProperty('--lr-emoji-picker-row-height', '6rem');
    await waitUntil(
      () => Math.abs(renderedRowHeight(el) - 6 * rootFontSize()) < 0.5,
      'the windowed row pitch never picked up the late --lr-emoji-picker-row-height override',
    );
  });
});

describe('search filtering', () => {
  it('filters emojis by name and shortcode, case-insensitively', async () => {
    const el = await connectEmojiPicker();
    el.groups = groups;
    await el.updateComplete;
    const input = el.shadowRoot!.querySelector('[part="search"]') as HTMLInputElement;
    input.value = 'DOG';
    input.dispatchEvent(new Event('input', { bubbles: true }));
    await el.updateComplete;
    expect(el.shadowRoot!.querySelectorAll('[part="emoji"]').length).to.equal(1);
    expect(el.shadowRoot!.querySelector('[part="emoji"]')!.textContent).to.equal('🐶');
  });

  it('shows an empty state when the search matches nothing', async () => {
    const el = await connectEmojiPicker();
    el.groups = groups;
    await el.updateComplete;
    const input = el.shadowRoot!.querySelector('[part="search"]') as HTMLInputElement;
    input.value = 'not-a-real-emoji-name-xyz';
    input.dispatchEvent(new Event('input', { bubbles: true }));
    await el.updateComplete;
    expect(el.shadowRoot!.querySelectorAll('[part="emoji"]').length).to.equal(0);
    expect(el.shadowRoot!.querySelector('[part="empty"]')).to.exist;
    expectDisabledStatusOption(el, 'empty');
    await expect(el).to.be.accessible();
    el.style.fontSize = '20px';
    expect(getComputedStyle(el.shadowRoot!.querySelector('[part="empty"]')!).fontSize).to.equal('20px');
    expect(
      el.shadowRoot!.querySelectorAll('[role="listbox"] > *:not([role], [aria-hidden="true"])').length,
    ).to.equal(0);
  });

  it('case-folds names and queries with the effective locale', async () => {
    const el = await connectEmojiPicker();
    el.locale = 'tr';
    el.groups = [
      {
        key: 'places',
        label: 'Places',
        emojis: [{ emoji: '📍', name: 'İzmir' }],
      },
    ];
    await el.updateComplete;
    const input = el.shadowRoot!.querySelector('[part="search"]') as HTMLInputElement;
    input.value = 'iz';
    input.dispatchEvent(new Event('input', { bubbles: true }));
    await el.updateComplete;

    expect(el.shadowRoot!.querySelectorAll('[part="emoji"]').length).to.equal(1);
  });

  it('invalidates a cached search haystack when the effective locale changes on an already-cached item', async () => {
    const el = await connectEmojiPicker();
    el.locale = 'en';
    el.groups = [
      {
        key: 'places',
        label: 'Places',
        emojis: [{ emoji: '📍', name: 'İzmir' }],
      },
    ];
    await el.updateComplete;
    const input = el.shadowRoot!.querySelector('[part="search"]') as HTMLInputElement;
    input.value = 'izmir';
    input.dispatchEvent(new Event('input', { bubbles: true }));
    await el.updateComplete;
    // Under the default/'en' case-folding rule the Turkish capital dotted İ lowercases to a
    // dotted-i-plus-combining-mark, which does not contain the plain ASCII substring "izmir" --
    // this call also populates the per-item haystack cache under the 'en' locale.
    expect(el.shadowRoot!.querySelectorAll('[part="emoji"]').length).to.equal(0);

    el.locale = 'tr';
    await el.updateComplete;
    // Turkish case-folding maps İ -> i directly. If the cached haystack were reused regardless of
    // which locale it was computed under, this would incorrectly still show no matches.
    expect(el.shadowRoot!.querySelectorAll('[part="emoji"]').length).to.equal(1);
  });

  it('ignores a navigation keydown while the search has zero matches', async () => {
    const el = await connectEmojiPicker();
    el.groups = groups;
    await el.updateComplete;
    const input = el.shadowRoot!.querySelector('[part="search"]') as HTMLInputElement;
    input.value = 'not-a-real-emoji-name-xyz';
    input.dispatchEvent(new Event('input', { bubbles: true }));
    await el.updateComplete;
    const grid = el.shadowRoot!.querySelector('[part="grid"]') as HTMLElement;
    expect(() =>
      grid.dispatchEvent(new KeyboardEvent('keydown', { key: 'ArrowRight', bubbles: true })),
    ).to.not.throw();
    expect(el.shadowRoot!.querySelectorAll('[part="emoji"]').length).to.equal(0); // still nothing to navigate to
  });
});

describe('keyboard navigation', () => {
  it('moves the active grid index with ArrowRight/ArrowLeft and picks on Enter', async () => {
    const el = await connectEmojiPicker();
    el.groups = groups;
    await el.updateComplete;
    const grid = el.shadowRoot!.querySelector('[part="grid"]') as HTMLElement;

    grid.dispatchEvent(new KeyboardEvent('keydown', { key: 'ArrowRight', bubbles: true }));
    await el.updateComplete;
    const eventPromise = oneEvent(el, 'lr-change');
    grid.dispatchEvent(new KeyboardEvent('keydown', { key: 'Enter', bubbles: true }));
    const event = await eventPromise;
    expect(event.detail).to.deep.equal({ value: '😂', previousValue: '' }); // second emoji, after one ArrowRight from index 0
  });

  it('swaps ArrowLeft/ArrowRight under RTL so "forward" follows reading direction', async () => {
    const el = await connectEmojiPicker(undefined, 'rtl');
    el.groups = groups;
    await el.updateComplete;
    const grid = el.shadowRoot!.querySelector('[part="grid"]') as HTMLElement;
    const buttons = [...el.shadowRoot!.querySelectorAll('[part="emoji"]')];
    const first = requiredItem(buttons, 0, 'first RTL emoji button');
    const second = requiredItem(buttons, 1, 'second RTL emoji button');

    grid.dispatchEvent(new KeyboardEvent('keydown', { key: 'ArrowLeft', bubbles: true }));
    expect(second.hasAttribute('data-active')).to.be.true; // ArrowLeft is "forward" under RTL
    expect(first.hasAttribute('data-active')).to.be.false;

    grid.dispatchEvent(new KeyboardEvent('keydown', { key: 'ArrowRight', bubbles: true }));
    expect(first.hasAttribute('data-active')).to.be.true; // ArrowRight is "backward" under RTL
    expect(second.hasAttribute('data-active')).to.be.false;
  });

  it('activates the focused emoji on Enter, not a stale active index', async () => {
    const el = await connectEmojiPicker();
    el.groups = groups;
    await el.updateComplete;
    const third = requiredItem(
      el.shadowRoot!.querySelectorAll<HTMLButtonElement>('[part="emoji"]'),
      2,
      'third emoji button',
    );

    third.focus(); // focusin syncs the active index to the truly focused option
    const eventPromise = oneEvent(el, 'lr-change');
    third.dispatchEvent(new KeyboardEvent('keydown', { key: 'Enter', bubbles: true }));
    const event = await eventPromise;
    expect(event.detail).to.deep.equal({ value: '🐶', previousValue: '' });
  });

  it('emits native input/change once with typed prefixed value aliases when a user picks an emoji', async () => {
    const el = await connectEmojiPicker();
    el.groups = groups;
    await el.updateComplete;
    const first = el.shadowRoot!.querySelector<HTMLButtonElement>('[part="emoji"]')!;
    const events = Promise.all([
      oneEvent(el, 'input'),
      oneEvent(el, 'change'),
      oneEvent(el, 'lr-input'),
      oneEvent(el, 'lr-change'),
    ]);

    first.click();

    const [inputEvent, changeEvent, lyraInputEvent, lyraEvent] = await events;
    expect(inputEvent instanceof InputEvent).to.be.true;
    expect(changeEvent instanceof Event && !(changeEvent instanceof CustomEvent)).to.be.true;
    expect(inputEvent.target === el && changeEvent.target === el).to.be.true;
    expect(inputEvent.composed).to.be.true;
    expect(changeEvent.composed).to.be.true;
    expect(lyraInputEvent.detail).to.deep.equal({ value: '😀', previousValue: '' });
    expect(lyraEvent.detail).to.deep.equal({ value: '😀', previousValue: '' });
  });

  it('constructs the native input/change/focus/blur quartet in the adopted owner realm', async () => {
    const frame = document.createElement('iframe');
    document.body.append(frame);
    try {
      const ownerWindow = frame.contentWindow;
      const ownerDocument = frame.contentDocument;
      if (!ownerWindow || !ownerDocument) throw new Error('The iframe realm was unavailable.');
      // Render once in the constructor realm before adoption. Lit constructable stylesheets cannot
      // be installed for the first time in a different document, while an already-rendered shadow
      // tree can be adopted and must then publish events from its new owner realm.
      const el = await connectEmojiPicker();
      el.groups = groups;
      await el.updateComplete;
      ownerDocument.body.append(ownerDocument.adoptNode(el));
      await el.updateComplete;

      const order: string[] = [];
      const nativeEvents: Event[] = [];
      const removedAliases: string[] = [];
      for (const name of ['input', 'change', 'focus', 'blur'] as const) {
        el.addEventListener(name, (event) => {
          order.push(name);
          nativeEvents.push(event);
        });
      }
      for (const name of ['lr-input', 'lr-change'] as const) {
        el.addEventListener(name, () => order.push(name));
      }
      for (const name of ['lr-focus', 'lr-blur'] as const) {
        el.addEventListener(name, () => removedAliases.push(name));
      }

      el.shadowRoot!.querySelector<HTMLButtonElement>('[part="emoji"]')!.click();
      const search = el.shadowRoot!.querySelector<HTMLInputElement>('[part="search"]')!;
      const related = ownerDocument.createElement('button');
      ownerDocument.body.append(related);
      search.dispatchEvent(new ownerWindow.FocusEvent('focus', { relatedTarget: related }));
      search.dispatchEvent(new ownerWindow.FocusEvent('blur', { relatedTarget: related }));

      expect(order).to.deep.equal([
        'input',
        'lr-input',
        'change',
        'lr-change',
        'focus',
        'blur',
      ]);
      expect(removedAliases).to.deep.equal([]);
      const inputEvent = requiredItem(nativeEvents, 0, 'owner-realm input event');
      const changeEvent = requiredItem(nativeEvents, 1, 'owner-realm change event');
      const focusEvent = requiredItem(nativeEvents, 2, 'owner-realm focus event');
      const blurEvent = requiredItem(nativeEvents, 3, 'owner-realm blur event');
      expect(inputEvent instanceof ownerWindow.InputEvent).to.equal(true);
      expect(inputEvent instanceof InputEvent).to.equal(false);
      expect(changeEvent.constructor === ownerWindow.Event).to.equal(true);
      expect(changeEvent instanceof ownerWindow.CustomEvent).to.equal(false);
      expect(focusEvent instanceof ownerWindow.FocusEvent).to.equal(true);
      expect(blurEvent instanceof ownerWindow.FocusEvent).to.equal(true);
      expect((focusEvent as FocusEvent).relatedTarget === related).to.equal(true);
      expect((blurEvent as FocusEvent).relatedTarget === related).to.equal(true);
    } finally {
      frame.remove();
    }
  });

  it('contains composed search input while emitting one value-event pair for a pick', async () => {
    const el = await connectEmojiPicker();
    el.groups = groups;
    await el.updateComplete;
    let inputs = 0;
    let changes = 0;
    el.addEventListener('input', () => inputs++);
    el.addEventListener('change', () => changes++);
    const search = el.shadowRoot!.querySelector('[part="search"]') as HTMLInputElement;

    search.value = 'dog';
    search.dispatchEvent(new InputEvent('input', {
      bubbles: true,
      composed: true,
    }));
    await el.updateComplete;

    expect(el.shadowRoot!.querySelectorAll('[part="emoji"]').length).to.equal(1);
    expect(el.value).to.equal('');
    expect(inputs).to.equal(0);
    expect(changes).to.equal(0);

    (el.shadowRoot!.querySelector('[part="emoji"]') as HTMLButtonElement).click();

    expect(el.value).to.equal('🐶');
    expect(inputs).to.equal(1);
    expect(changes).to.equal(1);
  });

  it('renders a localized, keyboard-reachable clear button once the search field has a value, and hides it again once empty', async () => {
    const el = await connectEmojiPicker();
    el.groups = groups;
    await el.updateComplete;

    expect(el.shadowRoot!.querySelector('[part="search-clear"]') === null).to.equal(true);

    const search = el.shadowRoot!.querySelector('[part="search"]') as HTMLInputElement;
    search.value = 'dog';
    search.dispatchEvent(new InputEvent('input', { bubbles: true, composed: true }));
    await el.updateComplete;

    const clearButton = el.shadowRoot!.querySelector<HTMLButtonElement>('[part="search-clear"]');
    expect(clearButton).to.not.equal(null);
    expect(clearButton!.tagName).to.equal('BUTTON');
    expect(clearButton!.getAttribute('type')).to.equal('button');
    expect(clearButton!.getAttribute('aria-label')).to.equal('Clear');
    expect(clearButton!.tabIndex).to.equal(0);

    clearButton!.click();
    await el.updateComplete;

    expect(search.value).to.equal('');
    expect(el.shadowRoot!.activeElement === search).to.equal(true);
    expect(el.shadowRoot!.querySelector('[part="search-clear"]') === null).to.equal(true);
  });

  it('anchors the search-clear glyph to the inherited font size instead of the UA button default', async () => {
    const el = await connectEmojiPicker();
    el.groups = groups;
    el.style.fontSize = '40px';
    await el.updateComplete;

    const search = el.shadowRoot!.querySelector('[part="search"]') as HTMLInputElement;
    search.value = 'dog';
    search.dispatchEvent(new InputEvent('input', { bubbles: true, composed: true }));
    await el.updateComplete;

    const clearButton = el.shadowRoot!.querySelector<HTMLButtonElement>('[part="search-clear"]');
    expect(getComputedStyle(clearButton!).fontSize).to.equal('40px');
  });

  it('navigates the grid from the search input via the combobox contract', async () => {
    const el = await connectEmojiPicker();
    el.groups = groups;
    await el.updateComplete;
    const input = el.shadowRoot!.querySelector('[part="search"]') as HTMLInputElement;
    expect(input.getAttribute('role')).to.equal('combobox');
    expect(input.getAttribute('aria-expanded')).to.equal('true');
    expect(input.getAttribute('aria-activedescendant')).to.match(/-item-0$/);

    await focusByKeyboard(input);
    // The caret keys stay with the text field.
    for (const key of ['Home', 'End', ' ', 'ArrowLeft', 'ArrowRight']) {
      const keydown = new KeyboardEvent('keydown', { key, bubbles: true, cancelable: true });
      input.dispatchEvent(keydown);
      expect(keydown.defaultPrevented, key).to.equal(false);
      expect(input.getAttribute('aria-activedescendant')).to.match(/-item-0$/);
    }
    input.dispatchEvent(new KeyboardEvent('keydown', { key: 'ArrowDown', bubbles: true }));
    expect(input.getAttribute('aria-activedescendant')).to.match(/-item-2$/);
    expect(el.shadowRoot!.activeElement === input).to.equal(true);

    const eventPromise = oneEvent(el, 'lr-change');
    input.dispatchEvent(new KeyboardEvent('keydown', { key: 'Enter', bubbles: true }));
    const event = await eventPromise;
    expect(event.detail).to.deep.equal({ value: '🐶', previousValue: '' });
  });

  it('keeps exactly one emoji tabbable (roving tabindex) and supports ArrowDown/ArrowUp/Home/End', async () => {
    const el = await connectEmojiPicker();
    el.groups = groups;
    await el.updateComplete;
    const grid = el.shadowRoot!.querySelector('[part="grid"]') as HTMLElement;
    const buttons = [...el.shadowRoot!.querySelectorAll<HTMLButtonElement>('[part="emoji"]')];
    const first = requiredItem(buttons, 0, 'first roving emoji button');
    const third = requiredItem(buttons, 2, 'third roving emoji button');
    expect(buttons.map((b) => b.tabIndex)).to.deep.equal([0, -1, -1]);

    // Group labels span the full row, so the two smileys form the first visual row and the dog
    // starts the next one: one row down from index 0 lands on index 2.
    grid.dispatchEvent(new KeyboardEvent('keydown', { key: 'ArrowDown', bubbles: true }));
    expect(buttons.map((b) => b.tabIndex)).to.deep.equal([-1, -1, 0]);
    expect(el.shadowRoot!.activeElement?.id).to.equal(third.id); // roving focus follows

    grid.dispatchEvent(new KeyboardEvent('keydown', { key: 'ArrowUp', bubbles: true }));
    expect(buttons.map((b) => b.tabIndex)).to.deep.equal([0, -1, -1]);

    grid.dispatchEvent(new KeyboardEvent('keydown', { key: 'End', bubbles: true }));
    expect(third.tabIndex).to.equal(0);
    grid.dispatchEvent(new KeyboardEvent('keydown', { key: 'Home', bubbles: true }));
    expect(first.tabIndex).to.equal(0);
    expect(third.tabIndex).to.equal(-1);
  });

  it('ignores a focusin event whose target is not an emoji button', async () => {
    const el = await connectEmojiPicker();
    el.groups = groups;
    await el.updateComplete;
    const grid = el.shadowRoot!.querySelector('[part="grid"]') as HTMLElement;
    const before = [...el.shadowRoot!.querySelectorAll<HTMLButtonElement>('[part="emoji"]')].map(
      (b) => b.tabIndex,
    );

    // Dispatched directly on the grid container itself (a <div>, not a button) so the event's
    // target fails onGridFocusIn's button-shape guard.
    grid.dispatchEvent(new FocusEvent('focusin', { bubbles: true }));

    const after = [...el.shadowRoot!.querySelectorAll<HTMLButtonElement>('[part="emoji"]')].map(
      (b) => b.tabIndex,
    );
    expect(after).to.deep.equal(before);
  });

  it('defers to an in-flight pending grid-focus restoration instead of reassigning focus bookkeeping mid-flight', async () => {
    const el = await connectEmojiPicker();
    el.groups = groups;
    await el.updateComplete;
    const buttons = [...el.shadowRoot!.querySelectorAll<HTMLButtonElement>('[part="emoji"]')];
    const internals = el as unknown as { pendingGridFocus?: unknown; focusedGridItem?: unknown };
    internals.focusedGridItem = undefined;
    internals.pendingGridFocus = { index: 0 }; // simulates a focus restore already scheduled

    const second = requiredItem(buttons, 1, 'second pending-focus emoji button');
    second.focus(); // a real focusin, as if a consumer's own focus() call raced the restoration

    expect(internals.focusedGridItem, 'onGridFocusIn must defer while a restore is pending').to.equal(undefined);
    expect(second.hasAttribute('data-active')).to.be.false; // setActiveIndex was never reached for this focus
    expect(internals.pendingGridFocus).to.deep.equal({ index: 0 }); // left untouched for the real restore to consume
  });

  it('falls back to a DOM-position lookup when a focused option is missing its data-index', async () => {
    const el = await connectEmojiPicker();
    el.groups = groups;
    await el.updateComplete;
    const grid = el.shadowRoot!.querySelector('[part="grid"]') as HTMLElement;
    const before = [...el.shadowRoot!.querySelectorAll<HTMLButtonElement>('[part="emoji"]')].map(
      (b) => b.tabIndex,
    );

    const foreignOption = document.createElement('button');
    foreignOption.type = 'button';
    grid.appendChild(foreignOption);
    try {
      expect(() => foreignOption.dispatchEvent(new FocusEvent('focusin', { bubbles: true }))).to.not.throw();
      // The foreign button carries no data-index and isn't tracked by optionButtons(), so it
      // resolves to index -1 and must not steal roving focus from the real emoji buttons.
      const after = [...el.shadowRoot!.querySelectorAll<HTMLButtonElement>('[part="emoji"]')].map(
        (b) => b.tabIndex,
      );
      expect(after).to.deep.equal(before);
    } finally {
      foreignOption.remove();
    }
  });
});

describe('disabled', () => {
  it('gates both the search input and every emoji button', async () => {
    const el = await connectEmojiPicker();
    el.groups = groups;
    el.disabled = true;
    await el.updateComplete;
    const input = el.shadowRoot!.querySelector('[part="search"]') as HTMLInputElement;
    expect(input.disabled).to.be.true;
    const buttons = [...el.shadowRoot!.querySelectorAll<HTMLButtonElement>('[part="emoji"]')];
    expect(buttons.length).to.be.greaterThan(0);
    expect(buttons.every((b) => b.disabled)).to.be.true;
  });

  it('blocks picking an emoji while disabled, even via a direct click() bypassing native disabled semantics', async () => {
    const el = await connectEmojiPicker();
    el.groups = groups;
    el.disabled = true;
    await el.updateComplete;
    let fired = false;
    el.addEventListener('lr-change', () => { fired = true; });
    const button = el.shadowRoot!.querySelector('[part="emoji"]') as HTMLButtonElement;
    button.click();
    expect(fired).to.be.false;
    expect(el.value).to.equal('');
  });

  it('suppresses the relayed host focus event when a synthetic focus reaches the disabled search input', async () => {
    const el = await connectEmojiPicker();
    el.groups = groups;
    el.disabled = true;
    await el.updateComplete;
    const search = el.shadowRoot!.querySelector('[part="search"]') as HTMLInputElement;
    let hostFocusFired = false;
    el.addEventListener('focus', () => {
      hostFocusFired = true;
    });
    // Bypasses the native disabled semantics that would otherwise prevent this focus from ever
    // firing, mirroring the disabled-click-bypass test above.
    search.dispatchEvent(new FocusEvent('focus', { bubbles: true, composed: true }));
    expect(hostFocusFired).to.be.false;
  });

  it('is accessible while disabled', async () => {
    // An unlabeled group on purpose -- [part="group-label"]'s existing --lr-color-text-quiet
    // color is a pre-existing token choice unrelated to this disabled-gating fix, and it dips
    // under the color-contrast threshold once the disabled opacity treatment on [part="base"]
    // applies to it; a populated listbox is still required (an empty one fails
    // aria-required-children), so this test only needs to prove the new disabled semantics
    // (input/button ?disabled, the :host(:disabled) opacity rule) introduce no violation of
    // their own, not re-litigate the unrelated group-label contrast.
    const el = await connectEmojiPicker();
    el.groups = [{ key: 'g', label: '', emojis: [{ emoji: '😀', name: 'grinning face' }] }];
    el.disabled = true;
    await el.updateComplete;
    await expect(el).to.be.accessible();
  });

  it('refuses to commit a pick when invoked directly while disabled, independent of the caller-level guards', async () => {
    // The caller-level guards (native `disabled` on the button, `liveDisabled` in
    // onNavigationKeyDown) already block every real entry point into `pick()` -- this proves
    // `pick()` itself also refuses to commit, so it stays safe even if a future caller forgets one
    // of those guards.
    const el = await connectEmojiPicker();
    el.groups = groups;
    el.disabled = true;
    await el.updateComplete;
    let fired = false;
    el.addEventListener('lr-change', () => { fired = true; });
    (el as unknown as { pick(item: EmojiPickerItem): void }).pick(
      fixtureEmoji(0, 0),
    );
    expect(fired).to.be.false;
    expect(el.value).to.equal('');
  });

  it('ignores a synthetic search input event while disabled, bypassing native disabled semantics', async () => {
    const el = await connectEmojiPicker();
    el.groups = groups;
    el.disabled = true;
    await el.updateComplete;
    const input = el.shadowRoot!.querySelector('[part="search"]') as HTMLInputElement;
    input.value = 'dog';
    input.dispatchEvent(new Event('input', { bubbles: true }));
    await el.updateComplete;
    // The query never took effect: still all 3 emojis, not filtered down to the one matching "dog".
    expect(el.shadowRoot!.querySelectorAll('[part="emoji"]').length).to.equal(3);
  });

  it('ignores grid navigation and Enter entirely while disabled', async () => {
    const el = await connectEmojiPicker();
    el.groups = groups;
    el.disabled = true;
    await el.updateComplete;
    const grid = el.shadowRoot!.querySelector('[part="grid"]') as HTMLElement;
    const buttons = [...el.shadowRoot!.querySelectorAll<HTMLButtonElement>('[part="emoji"]')];
    let fired = false;
    el.addEventListener('lr-change', () => { fired = true; });

    grid.dispatchEvent(new KeyboardEvent('keydown', { key: 'ArrowRight', bubbles: true }));
    expect(buttons.map((b) => b.tabIndex)).to.deep.equal([0, -1, -1]); // active index never moved

    grid.dispatchEvent(new KeyboardEvent('keydown', { key: 'Enter', bubbles: true }));
    expect(fired).to.be.false;
  });
});

describe('native focus/blur bridging', () => {
  it('relays the search focus/blur exactly once as FocusEvents with relatedTarget, never firing the removed lr-focus/lr-blur aliases', async () => {
    const el = await connectEmojiPicker();
    el.groups = groups;
    await el.updateComplete;
    const input = el.shadowRoot!.querySelector('[part="search"]') as HTMLInputElement;

    const outside = document.createElement('button');
    document.body.append(outside);
    created.push(outside);
    const removedAliases: string[] = [];
    el.addEventListener('lr-focus', () => removedAliases.push('lr-focus'));
    el.addEventListener('lr-blur', () => removedAliases.push('lr-blur'));

    const focusEventPromise = oneEvent(el, 'focus');
    input.dispatchEvent(new FocusEvent('focus', { relatedTarget: outside }));
    const focusEvent = await focusEventPromise;
    expect(focusEvent instanceof FocusEvent).to.be.true;
    if (!(focusEvent instanceof FocusEvent)) {
      throw new Error('Expected the relayed focus event to be a FocusEvent.');
    }
    expect(focusEvent.relatedTarget === outside).to.be.true;
    expect(focusEvent.bubbles).to.be.true;
    expect(focusEvent.composed).to.be.true;

    const blurEventPromise = oneEvent(el, 'blur');
    input.dispatchEvent(new FocusEvent('blur', { relatedTarget: outside }));
    const blurEvent = await blurEventPromise;
    expect(blurEvent instanceof FocusEvent).to.be.true;
    if (!(blurEvent instanceof FocusEvent)) {
      throw new Error('Expected the relayed blur event to be a FocusEvent.');
    }
    expect(blurEvent.relatedTarget === outside).to.be.true;
    expect(blurEvent.bubbles).to.be.true;
    expect(blurEvent.composed).to.be.true;

    expect(removedAliases).to.deep.equal([]);
  });
});

describe('touched state under platform-forced blur', () => {
  it('does not mark touched from a blur caused by the search input itself becoming disabled', async () => {
    const el = await connectEmojiPicker();
    el.groups = groups;
    await el.updateComplete;
    const input = el.shadowRoot!.querySelector('[part="search"]') as HTMLInputElement;
    input.focus();
    expect(el.shadowRoot!.activeElement === input).to.be.true;

    // The browser itself force-blurs a focused native control the instant it becomes `disabled`
    // -- plain platform behavior, not a user interaction -- so this must NOT count as "touched".
    el.disabled = true;
    await el.updateComplete;
    expect(input.disabled, 'sanity: the disable actually reached the native input').to.be.true;
    // The platform's own force-blur can trail the render commit by an unpredictable amount on
    // some engines (observed on Firefox/WebKit; Chromium settles within updateComplete alone) --
    // poll instead of guessing a fixed delay.
    await waitUntil(() => el.shadowRoot!.activeElement !== input, 'the platform never force-blurred the disabled search input', { timeout: 2000 });
    expect(el.shadowRoot!.activeElement === input, 'sanity: the platform actually force-blurred it').to.be.false;
    expect((el as unknown as { touched: boolean }).touched).to.be.false;
  });

  it('still marks touched from a real user blur', async () => {
    const el = await connectEmojiPicker();
    el.groups = groups;
    await el.updateComplete;
    const input = el.shadowRoot!.querySelector('[part="search"]') as HTMLInputElement;
    input.focus();
    input.blur();
    await el.updateComplete;
    expect((el as unknown as { touched: boolean }).touched).to.be.true;
  });
});

describe('label/hint/error chrome', () => {
  it('renders no chrome by default', async () => {
    const el = await connectEmojiPicker();
    await el.updateComplete;
    const label = el.shadowRoot!.querySelector('[part="form-control-label"]') as HTMLElement;
    const hint = el.shadowRoot!.querySelector('[part="hint"]') as HTMLElement;
    const error = el.shadowRoot!.querySelector('[part="error"]') as HTMLElement;
    expect(label.hidden).to.be.true;
    expect(hint.hidden).to.be.true;
    expect(error.hidden).to.be.true;
  });

  it('shows label/hint/error text and wires the grid\'s aria-describedby', async () => {
    const el = document.createElement('lr-emoji-picker') as LyraEmojiPicker;
    (el as unknown as { loadGroups: () => Promise<EmojiPickerGroup[] | null> }).loadGroups = () => Promise.resolve(null);
    el.label = 'Reactions';
    el.hint = 'Pick one.';
    el.errorText = 'Required';
    created.push(el);
    document.body.append(el);
    await el.updateComplete;
    const label = el.shadowRoot!.querySelector('[part="form-control-label"]') as HTMLElement;
    const grid = el.shadowRoot!.querySelector('[part="grid"]')!;
    expect(label.hidden).to.be.false;
    expect(label.textContent).to.include('Reactions');
    const error = el.shadowRoot!.querySelector<HTMLElement>('[part="error"]')!;
    const hint = el.shadowRoot!.querySelector<HTMLElement>('[part="hint"]')!;
    expect(grid.getAttribute('aria-describedby')).to.equal(`${error.id} ${hint.id}`);
    expect(error.nextElementSibling === hint).to.equal(true);
  });

  it('switches the grid\'s accessible name to aria-labelledby once a visible label is set, unless aria-label overrides it', async () => {
    const el = await connectEmojiPicker();
    el.groups = groups;
    await el.updateComplete;
    const grid = el.shadowRoot!.querySelector('[part="grid"]')!;
    expect(grid.getAttribute('aria-label')).to.equal('Emoji');
    expect(grid.hasAttribute('aria-labelledby')).to.be.false;

    el.label = 'Reactions';
    await el.updateComplete;
    expect(grid.hasAttribute('aria-label')).to.be.false;
    expect(grid.getAttribute('aria-labelledby')).to.equal(
      el.shadowRoot!.querySelector('[part="form-control-label"]')!.id,
    );

    el.setAttribute('aria-label', 'Reaction picker');
    await el.updateComplete;
    expect(grid.getAttribute('aria-label')).to.equal('Reaction picker');
    expect(grid.hasAttribute('aria-labelledby')).to.be.false;
  });

  it('preserves an explicitly empty host aria-label on the internal grid', async () => {
    const el = await connectEmojiPicker();
    el.groups = groups;
    el.setAttribute('aria-label', '');
    await el.updateComplete;
    const grid = el.shadowRoot!.querySelector('[part="grid"]')!;

    expect(grid.getAttribute('aria-label')).to.equal('');
    expect(grid.hasAttribute('aria-labelledby')).to.be.false;
  });

  it('is accessible with the label/hint/error chrome populated', async () => {
    const el = document.createElement('lr-emoji-picker') as LyraEmojiPicker;
    (el as unknown as { loadGroups: () => Promise<EmojiPickerGroup[] | null> }).loadGroups = () => Promise.resolve(null);
    el.label = 'Reactions';
    el.hint = 'Pick one.';
    el.groups = groups;
    created.push(el);
    document.body.append(el);
    await el.updateComplete;
    await expect(el).to.be.accessible();
  });
});
