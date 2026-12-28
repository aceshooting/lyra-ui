import { resolvedInShadow } from '../../../../test/shadow-style.js';
import { expectLocaleFallback } from '../../../../test/expected-locale-fallbacks.js';
import { expect, oneEvent, waitUntil } from '@open-wc/testing';
import '../../lr-emoji-picker.js';
import type { LyraEmojiPicker, EmojiPickerGroup } from '../../lr-emoji-picker.js';
import { ANNOUNCEMENT_SINK_ATTRIBUTE } from '../../../internal/announcer.js';
import { hoverUntilMatched, resetMouse, sendMouse } from '../../../../test/wtr-mouse.js';
import { setForcedColors } from '../../../../test/wtr-media.js';
import {
  groups,
  requiredItem,
  adjacentRowOffsetDifference,
  expectDisabledStatusOption,
  created,
  manyEmojis,
  rowOffsets,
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

describe('emoji interaction-state cssprops', () => {

  /** Builds an emoji picker inside a styled ancestor `<div>`, so the theming prop is set on an
   *  ancestor of the host (proving a `:host` declaration would not have shadowed it). Mirrors
   *  `connectEmojiPicker`'s pre-connect `loadGroups` override so the default auto-loader never runs. */
  async function themedPicker(style: string): Promise<LyraEmojiPicker> {
    const wrapper = document.createElement('div');
    // Interaction-state backgrounds now ease over --lr-transition-fast instead of snapping;
    // zero it so these token/override assertions read the settled colour, not a mid-interpolation
    // sample. (Callers still poll with waitUntil for the exact value where the resting colour is
    // transparent -- a zero-duration transition still renders one interpolated frame in the same
    // tick, so the very next synchronous read can land on a partial alpha.)
    wrapper.setAttribute('style', `--lr-transition-fast: 0s; ${style}`);
    const el = document.createElement('lr-emoji-picker') as LyraEmojiPicker;
    (el as unknown as { loadGroups: () => Promise<EmojiPickerGroup[] | null> }).loadGroups = () =>
      Promise.resolve(null);
    wrapper.append(el);
    created.push(wrapper);
    document.body.append(wrapper);
    await el.updateComplete;
    el.groups = groups;
    await el.updateComplete;
    return el;
  }

  it('inherits public geometry hooks from an ancestor across a size tier', async () => {
    const el = await themedPicker(`
      --lr-emoji-picker-item-size: 46px;
      --lr-emoji-picker-glyph-size: 23px;
      --lr-emoji-picker-gap: 11px;
      --lr-emoji-picker-control-gap: 13px;
      --lr-emoji-picker-radius: 17px;
      --lr-emoji-picker-item-radius: 19px;
    `);
    el.size = '2xs';
    await el.updateComplete;
    const base = el.shadowRoot!.querySelector('[part="base"]') as HTMLElement;
    const formControl = el.shadowRoot!.querySelector('[part="form-control"]') as HTMLElement;
    const grid = el.shadowRoot!.querySelector('[part="grid"]') as HTMLElement;
    const emoji = el.shadowRoot!.querySelector('[part="emoji"]') as HTMLElement;

    expect(getComputedStyle(base).borderTopLeftRadius).to.equal('17px');
    expect(getComputedStyle(formControl).gap).to.equal('13px');
    expect(getComputedStyle(grid).gap).to.equal('11px');
    expect(emoji.getBoundingClientRect().width).to.equal(46);
    expect(getComputedStyle(emoji).fontSize).to.equal('23px');
    expect(getComputedStyle(emoji).borderTopLeftRadius).to.equal('19px');
  });

  /** Drives the roving grid focus one step so exactly one emoji carries `data-active` (it is set
   *  imperatively by keyboard navigation, never on the initial render). */
  async function activateAnEmoji(el: LyraEmojiPicker): Promise<HTMLElement> {
    const grid = el.shadowRoot!.querySelector('[part="grid"]') as HTMLElement;
    grid.dispatchEvent(new KeyboardEvent('keydown', { key: 'ArrowRight', bubbles: true }));
    await el.updateComplete;
    return el.shadowRoot!.querySelector('[part="emoji"][data-active]') as HTMLElement;
  }

  it('recolors keyboard-active independently from an ancestor', async () => {
    const el = await themedPicker('--lr-emoji-picker-keyboard-active-bg: rgb(0, 51, 102);');
    const active = await activateAnEmoji(el);
    expect((active) != null).to.equal(true);
    await waitUntil(
      () => getComputedStyle(active).backgroundColor === 'rgb(0, 51, 102)',
      'keyboard-active background never eased to the themed colour',
    );
  });

  it('recolors committed selection independently from keyboard-active', async () => {
    const el = await themedPicker(`
      --lr-emoji-picker-selected-bg: rgb(102, 0, 51);
      --lr-emoji-picker-keyboard-active-bg: rgb(0, 51, 102);
    `);
    const buttons = [...el.shadowRoot!.querySelectorAll<HTMLButtonElement>('[part="emoji"]')];
    const first = requiredItem(buttons, 0, 'first themed emoji button');
    first.click();
    await el.updateComplete;
    const active = await activateAnEmoji(el);
    await waitUntil(
      () => getComputedStyle(first).backgroundColor === 'rgb(102, 0, 51)',
      'committed-selection background never eased to the themed colour',
    );
    await waitUntil(
      () => getComputedStyle(active).backgroundColor === 'rgb(0, 51, 102)',
      'keyboard-active background never eased to the themed colour',
    );
    expect(first.getAttribute('aria-selected')).to.equal('true');
    expect(active.getAttribute('aria-selected')).to.equal('false');
  });

  it('retains the legacy active background as the hover/keyboard fallback', async () => {
    const el = await themedPicker('--lr-emoji-picker-active-bg: rgb(0, 51, 102);');
    const active = await activateAnEmoji(el);
    await waitUntil(
      () => getComputedStyle(active).backgroundColor === 'rgb(0, 51, 102)',
      'legacy active background never eased to the themed colour',
    );
  });

  it('renders byte-identically to the pre-cssprop output when the prop is unset', async () => {
    const el = await themedPicker('');
    const active = await activateAnEmoji(el);
    const expected = resolvedInShadow(el, 'background: var(--lr-color-brand-quiet)', 'background-color');
    await waitUntil(
      () => getComputedStyle(active).backgroundColor === expected,
      'active background never eased to the pre-cssprop default',
    );
    // A non-active, non-hovered emoji keeps its transparent resting background.
    const inactive = el.shadowRoot!.querySelector('[part="emoji"]:not([data-active])') as HTMLElement;
    await waitUntil(
      () => getComputedStyle(inactive).backgroundColor === 'rgba(0, 0, 0, 0)',
      'inactive emoji background never settled to transparent',
    );
  });

  it('is accessible with the active prop themed', async () => {
    const el = await themedPicker('--lr-emoji-picker-active-bg: rgb(0, 51, 102);');
    await el.updateComplete;
    await expect(el).to.be.accessible();
  });

  it('gives forced-color hover, active, selected, and pressed states distinct non-color outlines', async () => {
    const el = await themedPicker('');
    const buttons = el.shadowRoot!.querySelectorAll<HTMLButtonElement>('[part="emoji"]');
    const selected = buttons[0]!;
    selected.click();
    const grid = el.shadowRoot!.querySelector('[part="grid"]')!;
    grid.dispatchEvent(new KeyboardEvent('keydown', { key: 'ArrowRight', bubbles: true }));
    await el.updateComplete;
    const hovered = buttons[2]!;
    try {
      await setForcedColors('active');
      await hoverUntilMatched(hovered, 'third emoji receives the pointer');
      expect(getComputedStyle(hovered).outlineStyle).to.equal('dashed');
      // The active cell shows the dotted marker, or the solid focus ring when it holds keyboard focus.
      expect(getComputedStyle(buttons[1]!).outlineStyle).to.equal(buttons[1]!.matches(':focus-visible') ? 'solid' : 'dotted');
      expect(getComputedStyle(selected).outlineStyle).to.equal('solid');
      await sendMouse({ type: 'down', button: 'left' });
      await waitUntil(() => getComputedStyle(hovered).outlineStyle === 'double');
    } finally {
      await resetMouse();
      await setForcedColors('none');
    }
  });
});

describe('windowed geometry fallbacks', () => {
  it('falls back to the token-mirrored default geometry when the measurement probe is unavailable, ignoring any token override', async () => {
    const el = document.createElement('lr-emoji-picker') as LyraEmojiPicker;
    (el as unknown as { loadGroups: () => Promise<EmojiPickerGroup[] | null> }).loadGroups = () => Promise.resolve(null);
    // Neutralizes the probe-creation step so `this.geometryProbe` never gets set, forcing
    // geometry()'s coarse `!probe` branch, which returns the token-mirrored constants outright
    // without ever reading this override -- unlike the per-probe fallback in `probePixels()`
    // (covered by the next test), which still measures whatever probes *do* exist.
    (el as unknown as { syncGeometryProbe: () => void }).syncGeometryProbe = () => {};
    el.style.inlineSize = '320px';
    el.style.setProperty('--lr-emoji-picker-row-height', '8rem'); // would render 128px if actually measured
    el.groups = manyEmojis();
    created.push(el);
    document.body.append(el);
    await el.updateComplete;

    const offsets = rowOffsets(el);
    expect(offsets.length).to.be.greaterThan(1);
    expect(adjacentRowOffsetDifference(offsets)).to.equal(56); // VIRTUAL_ROW_HEIGHT_FALLBACK, not the overridden 128px
  });

  it('falls back to the default row height when its token resolves to an invalid length while unlaid-out, without disturbing a sibling token that is still valid', async () => {
    const el = document.createElement('lr-emoji-picker') as LyraEmojiPicker;
    (el as unknown as { loadGroups: () => Promise<EmojiPickerGroup[] | null> }).loadGroups = () => Promise.resolve(null);
    // display: none removes the probes' layout box entirely, so getComputedStyle can only report
    // each one's *computed* value rather than a *used* pixel size -- a syntactically invalid
    // override resolves to `auto` there (NaN once parsed), while a valid one still resolves
    // normally (unit conversion doesn't need layout).
    el.style.display = 'none';
    el.style.setProperty('--lr-emoji-picker-item-size', '6rem');
    el.style.setProperty('--lr-emoji-picker-row-height', 'not-a-length');
    el.groups = manyEmojis();
    created.push(el);
    document.body.append(el);
    await el.updateComplete;

    const offsets = rowOffsets(el);
    expect(adjacentRowOffsetDifference(offsets)).to.equal(56); // VIRTUAL_ROW_HEIGHT_FALLBACK, from the NaN guard

    el.style.display = '';
    await el.updateComplete;
    const item = el.shadowRoot!.querySelector<HTMLElement>('[part="emoji"]')!;
    expect(getComputedStyle(item).blockSize).to.equal('96px'); // the sibling item-size token still resolved
  });

  it('accepts a genuinely zero gap token rather than treating it as an unmeasured probe', async () => {
    const el = await connectEmojiPicker();
    el.style.inlineSize = '320px';
    el.style.setProperty('--lr-emoji-picker-gap', '0');
    el.groups = manyEmojis();
    await el.updateComplete;

    const itemsRow = el.shadowRoot!.querySelector<HTMLElement>('[part="virtual-items"]')!;
    expect(getComputedStyle(itemsRow).columnGap).to.equal('0px');
  });

  it('falls back to the token-mirrored default per probe when its computed style cannot be resolved', async () => {
    const realGetComputedStyle = window.getComputedStyle.bind(window);
    (window as unknown as { getComputedStyle: typeof window.getComputedStyle }).getComputedStyle = ((
      element: Element,
      pseudo?: string | null,
    ) => {
      if ((element as HTMLElement).dataset?.['probe']) return undefined as unknown as CSSStyleDeclaration;
      return realGetComputedStyle(element, pseudo);
    }) as typeof window.getComputedStyle;
    try {
      const el = document.createElement('lr-emoji-picker') as LyraEmojiPicker;
      (el as unknown as { loadGroups: () => Promise<EmojiPickerGroup[] | null> }).loadGroups = () => Promise.resolve(null);
      el.style.inlineSize = '320px';
      el.style.setProperty('--lr-emoji-picker-row-height', '8rem'); // would render 128px if actually measured
      el.groups = manyEmojis();
      created.push(el);
      document.body.append(el);
      await el.updateComplete;

      const offsets = rowOffsets(el);
      expect(offsets.length).to.be.greaterThan(1);
      expect(adjacentRowOffsetDifference(offsets)).to.equal(56); // VIRTUAL_ROW_HEIGHT_FALLBACK, from the per-probe unresolved-style guard
    } finally {
      window.getComputedStyle = realGetComputedStyle;
    }
  });

  it('falls back to the row-height default (not the literal zero) when the resolved token is genuinely zero while laid out', async () => {
    // Unlike the item probe (floored at `--lr-icon-button-size` via its own `min-inline-size`, so
    // it can never measure a literal zero), the row probe has no such floor -- a zero row height
    // would divide the scroll offset by zero, so it must fall back rather than being taken as-is.
    const el = await connectEmojiPicker();
    el.style.inlineSize = '320px';
    el.style.setProperty('--lr-emoji-picker-row-height', '0');
    el.groups = manyEmojis();
    await el.updateComplete;

    const offsets = rowOffsets(el);
    expect(adjacentRowOffsetDifference(offsets)).to.equal(56); // VIRTUAL_ROW_HEIGHT_FALLBACK, not the literal zero
  });

  it('renders and functions without ResizeObserver, skipping only the auto-re-measurement it would provide', async () => {
    const originalResizeObserver = window.ResizeObserver;
    (window as unknown as { ResizeObserver?: unknown }).ResizeObserver = undefined;
    try {
      const el = document.createElement('lr-emoji-picker') as LyraEmojiPicker;
      (el as unknown as { loadGroups: () => Promise<EmojiPickerGroup[] | null> }).loadGroups = () => Promise.resolve(null);
      el.style.inlineSize = '320px';
      el.groups = manyEmojis();
      created.push(el);
      document.body.append(el);
      await el.updateComplete;

      expect(el.shadowRoot!.querySelector('[part="virtual-spacer"]')).to.exist;
      expect(el.shadowRoot!.querySelectorAll('[part="emoji"]').length).to.be.greaterThan(0);
    } finally {
      window.ResizeObserver = originalResizeObserver;
    }
  });

  it('no-ops a geometry-probe resize notification that arrives with nothing yet cached to compare against', async () => {
    const originalResizeObserver = window.ResizeObserver;
    let geometryCallback: ResizeObserverCallback | undefined;
    class CapturingResizeObserver implements ResizeObserver {
      private readonly callback: ResizeObserverCallback;
      constructor(callback: ResizeObserverCallback) {
        this.callback = callback;
      }
      observe(target: Element): void {
        if ((target as HTMLElement).dataset?.['probe']) geometryCallback = this.callback;
      }
      unobserve(): void {}
      disconnect(): void {}
    }
    (window as unknown as { ResizeObserver: unknown }).ResizeObserver = CapturingResizeObserver;
    try {
      const el = await connectEmojiPicker();
      el.style.inlineSize = '320px';
      el.groups = manyEmojis();
      await el.updateComplete;
      expect(geometryCallback, 'sanity: the geometry probe was observed').to.be.a('function');

      const internals = el as unknown as { geometryCache?: unknown; requestUpdate(): void };
      internals.geometryCache = undefined; // simulates a notification landing before anything was measured
      let requestedUpdates = 0;
      const requestUpdate = el.requestUpdate.bind(el);
      (el as unknown as { requestUpdate(): void }).requestUpdate = () => {
        requestedUpdates += 1;
        requestUpdate();
      };

      expect(() => geometryCallback!([], {} as ResizeObserver)).to.not.throw();
      expect(requestedUpdates, 'nothing to compare against yet, so no re-render is requested').to.equal(0);
    } finally {
      window.ResizeObserver = originalResizeObserver;
    }
  });
});

describe('setActiveIndex beyond the rendered window', () => {
  it('materializes and focuses an off-window option reached from the roving grid', async () => {
    const el = await connectEmojiPicker();
    el.style.inlineSize = '320px';
    el.groups = manyEmojis();
    await el.updateComplete;

    const first = el.shadowRoot!.querySelector<HTMLButtonElement>('[part="emoji"][data-index="0"]')!;
    first.focus();
    first.dispatchEvent(new KeyboardEvent('keydown', { key: 'End', bubbles: true }));
    await el.updateComplete;

    const active = el.shadowRoot!.activeElement;
    if (!(active instanceof HTMLElement)) {
      throw new Error('Expected the active windowed emoji to be an HTMLElement.');
    }
    expect(active.dataset['index']).to.equal('499');
  });

  it('scrolls the windowed grid to the active row when End jumps past the currently rendered rows', async () => {
    const el = await connectEmojiPicker();
    el.style.inlineSize = '320px';
    el.groups = manyEmojis();
    await el.updateComplete;
    const grid = el.shadowRoot!.querySelector('[part="grid"]') as HTMLElement;
    const input = el.shadowRoot!.querySelector('[part="search"]') as HTMLInputElement;

    grid.dispatchEvent(new KeyboardEvent('keydown', { key: 'End', bubbles: true }));
    await el.updateComplete;

    expect(grid.scrollTop).to.be.greaterThan(0);
    // The 500th (last) option's row isn't in the rendered window, so its button doesn't exist --
    // aria-activedescendant still points at the synthetic id instead of a real element's.
    expect(input.getAttribute('aria-activedescendant')).to.match(/-item-499$/);
  });
});

describe('slotted label/hint/error content', () => {
  it('detects slotted label/hint/error content via slotchange and reveals the matching chrome', async () => {
    const el = await connectEmojiPicker();
    el.groups = groups;
    await el.updateComplete;

    const labelSlot = el.shadowRoot!.querySelector('slot[name="label"]') as HTMLSlotElement;
    const hintSlot = el.shadowRoot!.querySelector('slot[name="hint"]') as HTMLSlotElement;
    const errorSlot = el.shadowRoot!.querySelector('slot[name="error"]') as HTMLSlotElement;
    const slotchanges = Promise.all([
      oneEvent(labelSlot, 'slotchange'),
      oneEvent(hintSlot, 'slotchange'),
      oneEvent(errorSlot, 'slotchange'),
    ]);

    const labelEl = document.createElement('span');
    labelEl.slot = 'label';
    labelEl.textContent = 'Custom label';
    const hintEl = document.createElement('span');
    hintEl.slot = 'hint';
    hintEl.textContent = 'Custom hint';
    const errorEl = document.createElement('span');
    errorEl.slot = 'error';
    errorEl.textContent = 'Custom error';
    el.append(labelEl, hintEl, errorEl);

    await slotchanges;
    await el.updateComplete;

    expect((el.shadowRoot!.querySelector('[part="form-control-label"]') as HTMLElement).hidden).to.be.false;
    expect((el.shadowRoot!.querySelector('[part="hint"]') as HTMLElement).hidden).to.be.false;
    expect((el.shadowRoot!.querySelector('[part="error"]') as HTMLElement).hidden).to.be.false;
  });
});

describe('unrelated keydown', () => {
  it('ignores a key with no navigation/pick meaning, leaving the active option unchanged', async () => {
    const el = await connectEmojiPicker();
    el.groups = groups;
    await el.updateComplete;
    const grid = el.shadowRoot!.querySelector('[part="grid"]') as HTMLElement;
    const buttons = [...el.shadowRoot!.querySelectorAll<HTMLButtonElement>('[part="emoji"]')];

    grid.dispatchEvent(new KeyboardEvent('keydown', { key: 'a', bubbles: true }));

    expect(buttons.map((b) => b.tabIndex)).to.deep.equal([0, -1, -1]);
  });
});

describe('virtualized scroll handling', () => {
  it('reuses the filtered/flat/row projection across scroll-only renders', async () => {
    const el = await connectEmojiPicker();
    el.style.inlineSize = '320px';
    el.groups = manyEmojis(5_000);
    await el.updateComplete;
    const internals = el as unknown as {
      projection(): unknown;
      virtualRows(): unknown;
    };
    const projection = internals.projection();
    const rows = internals.virtualRows();
    const grid = el.shadowRoot!.querySelector('[part="grid"]') as HTMLElement;

    grid.scrollTop = 3000;
    grid.dispatchEvent(new Event('scroll'));
    await new Promise<void>((resolve) => requestAnimationFrame(() => requestAnimationFrame(() => resolve())));
    await el.updateComplete;

    expect(internals.projection(), 'scroll must not refilter or re-flatten all items').to.equal(projection);
    expect(internals.virtualRows(), 'scroll must slice a cached row projection').to.equal(rows);
  });

  it('reflows the visible window when the grid scrolls (throttled via one rAF)', async () => {
    const el = await connectEmojiPicker();
    el.style.inlineSize = '320px';
    el.groups = manyEmojis();
    await el.updateComplete;
    const grid = el.shadowRoot!.querySelector('[part="grid"]') as HTMLElement;
    const before = rowOffsets(el).at(-1)!;

    grid.scrollTop = 3000;
    grid.dispatchEvent(new Event('scroll'));
    await new Promise<void>((resolve) => requestAnimationFrame(() => requestAnimationFrame(() => resolve())));
    await el.updateComplete;

    // The active first row remains mounted; the trailing row follows the new viewport.
    expect(rowOffsets(el).at(-1)!).to.be.greaterThan(before);
  });

  it('cancels a pending virtual-scroll animation frame on disconnect instead of leaking it onto a detached element', async () => {
    const el = await connectEmojiPicker();
    el.style.inlineSize = '320px';
    el.groups = manyEmojis();
    await el.updateComplete;
    const grid = el.shadowRoot!.querySelector('[part="grid"]') as HTMLElement;

    grid.scrollTop = 3000;
    grid.dispatchEvent(new Event('scroll')); // schedules a throttling rAF
    el.remove(); // disconnect before that rAF fires -- must cancel it, not run it on a detached element

    // If the rAF weren't canceled, its callback would call requestUpdate() on a disconnected
    // element; letting a macrotask pass here without error is the assertion.
    await new Promise<void>((resolve) => requestAnimationFrame(() => requestAnimationFrame(() => resolve())));
  });

  it('rebinds both resize observers and virtual-scroll frames to the adopted owner realm', async () => {
    const el = await connectEmojiPicker();
    el.style.inlineSize = '320px';
    el.groups = manyEmojis();
    await el.updateComplete;
    el.remove();
    const frame = document.createElement('iframe');
    document.body.append(frame);
    const frameDocument = frame.contentDocument;
    const frameWindow = frame.contentWindow;
    if (!frameDocument || !frameWindow) {
      frame.remove();
      throw new Error('The iframe realm was unavailable.');
    }
    const originalResizeObserver = frameWindow.ResizeObserver;
    const originalRequestAnimationFrame = frameWindow.requestAnimationFrame;
    const originalCancelAnimationFrame = frameWindow.cancelAnimationFrame;
    let geometryCallback: ResizeObserverCallback | undefined;
    let gridCallback: ResizeObserverCallback | undefined;
    let relevantDisconnects = 0;
    class OwnerResizeObserver implements ResizeObserver {
      private readonly callback: ResizeObserverCallback;
      private relevant = false;
      constructor(callback: ResizeObserverCallback) { this.callback = callback; }
      observe(target: Element): void {
        const element = target as HTMLElement;
        if (element.dataset['probe']) {
          this.relevant = true;
          geometryCallback = this.callback;
        }
        if (element.getAttribute('part') === 'grid') {
          this.relevant = true;
          gridCallback = this.callback;
        }
      }
      unobserve(): void {}
      disconnect(): void { if (this.relevant) relevantDisconnects += 1; }
    }
    let nextFrame = 1;
    const frameCallbacks = new Map<number, FrameRequestCallback>();
    const cancelledFrames: number[] = [];
    frameWindow.ResizeObserver = OwnerResizeObserver;
    frameWindow.requestAnimationFrame = (callback: FrameRequestCallback): number => {
      const handle = nextFrame++;
      frameCallbacks.set(handle, callback);
      return handle;
    };
    frameWindow.cancelAnimationFrame = (handle: number): void => {
      cancelledFrames.push(handle);
      frameCallbacks.delete(handle);
    };

    try {
      frameDocument.adoptNode(el);
      expect(geometryCallback, 'detached adoption must not arm the geometry observer').to.equal(undefined);
      expect(gridCallback, 'detached adoption must not arm the grid observer').to.equal(undefined);
      frameDocument.body.append(el);
      await el.updateComplete;
      expect(geometryCallback, 'the destination window observes geometry probes').to.be.a('function');
      expect(gridCallback, 'the destination window observes the virtualized grid').to.be.a('function');

      const grid = el.shadowRoot!.querySelector('[part="grid"]') as HTMLElement;
      grid.scrollTop = 3000;
      grid.dispatchEvent(new frameWindow.Event('scroll'));
      expect(frameCallbacks.size, 'scroll scheduling uses the destination window').to.equal(1);
      const [staleFrameHandle, staleFrameCallback] = [...frameCallbacks.entries()][0]!;
      const staleGeometryCallback = geometryCallback!;
      const staleGridCallback = gridCallback!;

      document.adoptNode(el);
      document.body.append(el);
      await el.updateComplete;
      await new Promise<void>((resolve) => requestAnimationFrame(() => requestAnimationFrame(() => resolve())));
      expect(relevantDisconnects, 'adoption disconnects both destination observers').to.be.at.least(2);
      expect(cancelledFrames).to.include(staleFrameHandle);

      const internals = el as unknown as {
        geometryCache?: { itemSize: number; gap: number; rowHeight: number };
      };
      const sentinel = { itemSize: 7, gap: 11, rowHeight: 13 };
      internals.geometryCache = sentinel;
      let requestedUpdates = 0;
      const requestUpdate = el.requestUpdate.bind(el);
      (el as unknown as { requestUpdate(): void }).requestUpdate = () => {
        requestedUpdates += 1;
        requestUpdate();
      };
      staleGeometryCallback([], {} as ResizeObserver);
      staleGridCallback([], {} as ResizeObserver);
      staleFrameCallback(0);
      expect(internals.geometryCache, 'the old geometry callback cannot invalidate the new realm cache').to.equal(sentinel);
      expect(requestedUpdates, 'old observer/frame callbacks are inert after reconnect').to.equal(0);
    } finally {
      frameWindow.ResizeObserver = originalResizeObserver;
      frameWindow.requestAnimationFrame = originalRequestAnimationFrame;
      frameWindow.cancelAnimationFrame = originalCancelAnimationFrame;
      if (el.ownerDocument !== document) document.adoptNode(el);
      el.remove();
      frame.remove();
    }
  });

  it('tears down the scroll listener and resize observer when filtering shrinks the set below the virtualization threshold', async () => {
    const el = await connectEmojiPicker();
    el.style.inlineSize = '320px';
    el.groups = manyEmojis();
    await el.updateComplete;
    expect(el.shadowRoot!.querySelector('[part="virtual-spacer"]')).to.exist;

    const input = el.shadowRoot!.querySelector('[part="search"]') as HTMLInputElement;
    input.value = 'no-match-at-all-xyz';
    input.dispatchEvent(new Event('input', { bubbles: true }));
    await el.updateComplete;

    expect((el.shadowRoot!.querySelector('[part="virtual-spacer"]')) == null).to.be.true;
    expect(el.shadowRoot!.querySelector('[part="empty"]')).to.exist;
  });

  it('ignores a scroll notification once the grid is not (or no longer) virtualized', async () => {
    const el = await connectEmojiPicker();
    el.groups = groups; // small set, never virtualized
    await el.updateComplete;
    const grid = el.shadowRoot!.querySelector('[part="grid"]') as HTMLElement;
    const internals = el as unknown as { onGridScroll(event: Event): void; virtualScrollTop: number };
    const before = internals.virtualScrollTop;

    internals.onGridScroll({ currentTarget: grid } as unknown as Event);

    expect(internals.virtualScrollTop).to.equal(before);
  });

  it('ignores a scroll notification whose owning document has no window (an orphaned realm)', async () => {
    const frame = document.createElement('iframe');
    document.body.append(frame);
    try {
      const frameDocument = frame.contentDocument;
      const frameWindow = frame.contentWindow;
      if (!frameDocument || !frameWindow) throw new Error('The iframe realm was unavailable.');
      // Built and connected in the main document first, then adopted -- creating the element
      // directly via `frameDocument.createElement()` would never upgrade it, since custom element
      // registries are per-realm and only the main window's registry has `lr-emoji-picker` defined.
      const el = await connectEmojiPicker();
      el.style.inlineSize = '320px';
      el.groups = manyEmojis();
      await el.updateComplete;
      frameDocument.body.append(frameDocument.adoptNode(el));
      await el.updateComplete;
      const grid = el.shadowRoot!.querySelector('[part="grid"]') as HTMLElement;
      const internals = el as unknown as { onGridScroll(event: Event): void };

      frame.remove(); // discards the iframe's browsing context: frameDocument.defaultView -> null
      expect(frameDocument.defaultView, 'sanity: the owning realm is really gone').to.equal(null);

      // Without the guard, reading a null defaultView's requestAnimationFrame throws immediately.
      expect(() => internals.onGridScroll({ currentTarget: grid } as unknown as Event)).to.not.throw();
    } finally {
      frame.remove();
    }
  });
});

describe('optional-peer load failure', () => {
  const emptyText = (el: LyraEmojiPicker) =>
    (el.shadowRoot!.querySelector('[part="empty"]') as HTMLElement | null)?.textContent?.trim() ??
    null;
  const errorEl = (el: LyraEmojiPicker) =>
    el.shadowRoot!.querySelector('[part="load-error"]') as HTMLElement | null;

  it('renders a distinct failure surface when the optional peer never loads', async () => {
    const el = await connectEmojiPicker(() => Promise.resolve(null));
    await waitUntil(() => errorEl(el) !== null, 'load-error surface never rendered');
    expect((errorEl(el)!.textContent ?? '').trim().length > 0).to.equal(true);
    // The plain "no matches" state must not be what a failed install looks like.
    expect(emptyText(el) === null).to.equal(true);
    expectDisabledStatusOption(el, 'load-error');
    await expect(el).to.be.accessible();
    expect(
      el.shadowRoot!.querySelectorAll('[role="listbox"] > *:not([role], [aria-hidden="true"])').length,
    ).to.equal(0);
  });

  it('announces the failure through the shared light-DOM assertive sink', async () => {
    const el = await connectEmojiPicker(() => Promise.resolve(null));
    await waitUntil(() => errorEl(el) !== null, 'load-error surface never rendered');
    const sink = document.querySelector(
      `[${ANNOUNCEMENT_SINK_ATTRIBUTE}="assertive"]`,
    ) as HTMLElement | null;
    expect(sink === null, 'assertive sink must exist in the light DOM').to.equal(false);
    const announced = Array.from(sink!.children, (child) => (child.textContent ?? '').trim());
    expect(announced.includes(errorEl(el)!.textContent!.trim())).to.equal(true);
  });

  it('keeps a deliberate groups = [] opt-out on the ordinary empty state, not the error one', async () => {
    const el = await connectEmojiPicker(() => Promise.resolve(null));
    el.groups = [];
    await el.updateComplete;
    expect(errorEl(el) === null).to.equal(true);
    expect((emptyText(el) ?? '').length > 0).to.equal(true);
    expectDisabledStatusOption(el, 'empty');
    await expect(el).to.be.accessible();
    expect(
      el.shadowRoot!.querySelectorAll('[role="listbox"] > *:not([role], [aria-hidden="true"])').length,
    ).to.equal(0);
  });

  it('keeps a peer that legitimately resolved zero groups on the ordinary empty state', async () => {
    // The loader's `[]`-vs-`null` contract has to survive into the render: `[]` is a well-formed
    // peer that simply has no data (ordinary empty state), while `null` is a broken or spoofed one
    // (error state). Treating an empty-but-valid result as a failure here would resurrect exactly
    // the conflation `emoji-data-loader.ts` fails closed to avoid, only one layer up.
    const loaded = Promise.resolve<EmojiPickerGroup[]>([]);
    const el = await connectEmojiPicker(() => loaded);
    // The component's own `.then()` was registered on this promise first, so awaiting it here
    // resolves after the load has been consumed -- no timer, no polling for an absence.
    await loaded;
    await el.updateComplete;
    expect(errorEl(el) === null, 'an empty-but-valid peer must not render the failure surface').to
      .equal(true);
    expect((emptyText(el) ?? '').length > 0).to.equal(true);
    expect(el.groups.length).to.equal(0);
  });

  it('keeps a genuine zero-match search on the ordinary empty state', async () => {
    const el = await connectEmojiPicker(() => Promise.resolve(groups));
    await waitUntil(() => el.groups.length > 0, 'groups never loaded');
    const search = el.shadowRoot!.querySelector('[part="search"]') as HTMLInputElement;
    search.value = 'zzzznothing';
    search.dispatchEvent(new Event('input', { bubbles: true, composed: true }));
    await el.updateComplete;
    expect(errorEl(el) === null).to.equal(true);
    expect((emptyText(el) ?? '').length > 0).to.equal(true);
  });

  it('clears the error state as soon as a consumer supplies groups afterwards', async () => {
    const el = await connectEmojiPicker(() => Promise.resolve(null));
    await waitUntil(() => errorEl(el) !== null, 'load-error surface never rendered');
    el.groups = groups;
    await el.updateComplete;
    expect(errorEl(el) === null).to.equal(true);
    expect(el.shadowRoot!.querySelectorAll('[part~="emoji"]').length > 0).to.equal(true);
  });

  it('localizes the failure message through registerLyraLocale', async () => {
    const el = await connectEmojiPicker(() => Promise.resolve(null));
    el.strings = { emojiPickerLoadError: 'MARKER-LOAD-ERROR' };
    await waitUntil(() => errorEl(el) !== null, 'load-error surface never rendered');
    await el.updateComplete;
    expect(errorEl(el)!.textContent!.trim()).to.equal('MARKER-LOAD-ERROR');
  });

  it('unset-regression: a picker whose peer loads normally shows no error surface', async () => {
    const el = await connectEmojiPicker(() => Promise.resolve(groups));
    await waitUntil(() => el.groups.length > 0, 'groups never loaded');
    expect(errorEl(el) === null).to.equal(true);
  });

  it('reuses the existing announcement sink for a repeated peer-load failure while connected, and no-ops once disconnected', async () => {
    const el = await connectEmojiPicker(() => Promise.resolve(null));
    await waitUntil(() => errorEl(el) !== null, 'load-error surface never rendered');
    const sink = document.querySelector(
      `[${ANNOUNCEMENT_SINK_ATTRIBUTE}="assertive"]`,
    ) as HTMLElement;
    expect(sink.children.length).to.equal(1);
    const internals = el as unknown as { announcePeerLoadFailure(): void };

    // Second call while still connected: must reuse the existing sink, not recreate it.
    internals.announcePeerLoadFailure();
    expect(document.querySelector(`[${ANNOUNCEMENT_SINK_ATTRIBUTE}="assertive"]`) === sink).to.be
      .true;
    expect(sink.children.length).to.equal(2);

    el.remove();
    // Disconnected: must no-op rather than throw or reach the (now-released) sink.
    expect(() => internals.announcePeerLoadFailure()).to.not.throw();
  });
});
