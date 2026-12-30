import { expect, fixture, html, waitUntil } from '@open-wc/testing';
import { focusByKeyboard } from '../../../../test/wtr-focus.js';
import { __setAnchoredOverlayRuntimeLoaderForTesting } from '../../../internal/anchored-overlay-runtime.js';
import '../../lr-mention-popover.js';
import type { LyraMentionPopover } from '../../lr-mention-popover.js';

for (const failure of ['import', 'setup'] as const) {
  it(`declines a focus transfer after positioning ${failure} failure and permits a fresh opening`, async () => {
    const runtime = await import('../../../internal/positioner.js');
    const host = await fixture<HTMLDivElement>(html`<div><textarea aria-label="Message">Draft</textarea><lr-mention-popover></lr-mention-popover></div>`);
    const anchor = host.querySelector('textarea')!;
    const el = host.querySelector<LyraMentionPopover>('lr-mention-popover')!;
    el.anchor = anchor;
    el.items = [{ suggestionId: 'alice', label: 'Alice' }];
    await el.updateComplete;
    await focusByKeyboard(anchor);
    const events: string[] = [];
    for (const type of ['lr-mention-select', 'lr-mention-close']) el.addEventListener(type, () => events.push(type));
    let fail!: () => void;
    const blocked = new Promise<void>(resolve => { fail = resolve; });
    let failed = false, requested = false;
    __setAnchoredOverlayRuntimeLoaderForTesting(async () => {
      if (!failed) {
        requested = true;
        await blocked;
        if (failure === 'import') {
          failed = true;
          throw new Error('Positioning import unavailable');
        }
      }
      return {
        place: (...args) => {
          if (failure === 'setup' && !failed) {
            failed = true;
            throw new Error('Positioning setup unavailable');
          }
          return runtime.placeAnchoredSurface(...args);
        },
        trackRect: runtime.trackRect,
      };
    });
    try {
      el.open = true;
      await el.updateComplete;
      await waitUntil(() => requested);
      const transfer = el.focusActiveOption();
      fail();
      expect(await transfer).to.equal(false);
      await waitUntil(() => !el.open && el.shadowRoot!.querySelector<HTMLElement>('[part="listbox"]')!.hidden);
      // An unplaceable popup is a dismissal without a selection, reported once.
      expect(events).to.deep.equal(['lr-mention-close']);
      expect(document.activeElement === anchor).to.equal(true);
      expect(anchor.value).to.equal('Draft');
      el.open = true;
      await el.updateComplete;
      expect(await el.focusActiveOption()).to.equal(true);
      expect(el.shadowRoot!.activeElement?.getAttribute('data-id')).to.equal('alice');
      expect(events).to.deep.equal(['lr-mention-close']);
    } finally {
      fail();
      el.remove();
      __setAnchoredOverlayRuntimeLoaderForTesting(undefined);
    }
  });
}

it('updates active placement session on query change, falls back to reposition when inactive, and aborts restoreFocus when closed during placement', async () => {
  const runtime = await import('../../../internal/positioner.js');

  // 1. Active session updates on query change (L610); inactive session falls back to reposition() (L611).
  let caretX = 120;
  let sessions = 0;
  let session1Active = true;
  __setAnchoredOverlayRuntimeLoaderForTesting(async () => ({
    place: runtime.placeAnchoredSurface,
    placeSession: (...args) => {
      sessions += 1;
      const index = sessions;
      const session = runtime.placeAnchoredSurfaceSession(...args);
      return Object.assign(() => session(), {
        invalidate: () => session.invalidate(),
        update: () => session.update(),
        isActive: () => (index === 1 ? session1Active && session.isActive() : session.isActive()),
      });
    },
    trackRect: runtime.trackRect,
    releaseTopLayer: runtime.releaseTopLayer,
  }));
  const host = await fixture<HTMLDivElement>(html`<div>
    <div id="surface" tabindex="0">Surface</div>
    <lr-mention-popover data-lr-theme-scope style="--lr-transition-fast:0s"></lr-mention-popover>
  </div>`);
  const surface = host.querySelector<HTMLElement>('#surface')! as HTMLElement & { caretRect?: () => DOMRect };
  surface.caretRect = () => new DOMRect(caretX, 40, 0, 16);
  const el = host.querySelector<LyraMentionPopover>('lr-mention-popover')!;
  const listbox = el.shadowRoot!.querySelector<HTMLElement>('[part="listbox"]')!;
  try {
    el.anchor = surface;
    el.items = [
      { suggestionId: 'ada', label: 'Ada' },
      { suggestionId: 'alan', label: 'Alan' },
    ];
    el.open = true;
    await el.updateComplete;
    await waitUntil(() => Math.abs(listbox.getBoundingClientRect().left - 120) <= 2, 'initial caret placement');
    expect(sessions).to.equal(1);

    caretX = 260;
    el.query = 'a';
    await el.updateComplete;
    await waitUntil(() => Math.abs(listbox.getBoundingClientRect().left - 260) <= 2, 'active session updated');
    expect(sessions).to.equal(1);

    session1Active = false;
    caretX = 300;
    el.query = 'al';
    await el.updateComplete;
    await waitUntil(() => sessions === 2 && Math.abs(listbox.getBoundingClientRect().left - 300) <= 2, 'inactive session fell back to reposition');
  } finally {
    el.open = false;
    await el.updateComplete;
    __setAnchoredOverlayRuntimeLoaderForTesting(undefined);
  }

  // 2. Dropping anchor focus ownership while restoreFocus(true) awaits a pending placement prevents stale focus reclaim (L1099).
  let releasePlacement: (() => void) | undefined;
  let holdNextPlacement = false;
  __setAnchoredOverlayRuntimeLoaderForTesting(async () => ({
    place: (anchor, popup, opts) => {
      if (holdNextPlacement) {
        holdNextPlacement = false;
        const inner = runtime.placeAnchoredSurface(anchor, popup, { ...opts, onPlaced: undefined });
        releasePlacement = () => { opts?.onPlaced?.({ placement: 'bottom-start' }); };
        return inner;
      }
      return runtime.placeAnchoredSurface(anchor, popup, opts);
    },
    trackRect: runtime.trackRect,
    releaseTopLayer: runtime.releaseTopLayer,
  }));
  const closingHost = await fixture<HTMLDivElement>(html`<div>
    <input aria-label="Message" value="Draft">
    <lr-mention-popover data-lr-theme-scope style="--lr-transition-fast:0s"></lr-mention-popover>
  </div>`);
  const input = closingHost.querySelector<HTMLInputElement>('input')!;
  const closing = closingHost.querySelector<LyraMentionPopover>('lr-mention-popover')!;
  try {
    closing.anchor = input;
    closing.items = [
      { suggestionId: 'ada', label: 'Ada' },
      { suggestionId: 'grace', label: 'Grace' },
    ];
    await focusByKeyboard(input);
    closing.open = true;
    await closing.updateComplete;
    expect(await closing.focusActiveOption()).to.equal(true);

    holdNextPlacement = true;
    closing.topLayer = true;
    closing.query = 'g';
    await closing.updateComplete;
    await waitUntil(() => typeof releasePlacement === 'function', 'reposition held');

    // Keep the popover open (listbox visible) while dropping focus ownership and cancelling placement.
    input.remove();
    (closing.shadowRoot!.activeElement as HTMLElement | null)?.blur();
    closing.anchor = undefined;
    await closing.updateComplete;
    await Promise.resolve();
    await Promise.resolve();
    expect(closing.shadowRoot!.activeElement === null).to.equal(true);
  } finally {
    releasePlacement?.();
    closing.open = false;
    closing.remove();
    __setAnchoredOverlayRuntimeLoaderForTesting(undefined);
  }
});
