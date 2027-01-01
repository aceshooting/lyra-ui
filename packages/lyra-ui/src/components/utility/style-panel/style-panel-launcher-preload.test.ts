import { aTimeout, expect, fixture, html, oneEvent, waitUntil } from '@open-wc/testing';
import { oncePerPage } from '../../../../test/once-per-page.js';
import { setReducedMotion } from '../../../../test/wtr-media.js';
import { sharedBrowserRegistry } from '../../../internal/browser-registry.js';
import { getLyraStyle, setLyraStyle } from '../../../theme/theme.js';
import '../../lr-style-panel.js';
import type { LyraSlider } from '../../forms/slider/slider.class.js';
import type { LyraPopover } from '../../overlays/overlay/popover.class.js';
import type { LyraStylePanel } from './style-panel.class.js';

interface LazyOwnerState {
  remaining: Map<string, () => Promise<unknown>>;
}

const lazyRegistry = sharedBrowserRegistry<{ owners: Map<string, LazyOwnerState> }>(
  Symbol.for('@aceshooting/lyra-ui.lazy-children.v1'),
  () => ({ owners: new Map() }),
);

function installGatedLoaders(names: readonly string[]): {
  readonly requested: string[];
  release(name?: string): void;
  restore(): void;
} {
  const state = lazyRegistry.owners.get('style-panel')!;
  const originals = new Map<string, () => Promise<unknown>>();
  const gates = new Map<string, { promise: Promise<void>; open(): void }>();
  const requested: string[] = [];

  for (const name of names) {
    const original = state.remaining.get(name);
    if (!original) continue;
    originals.set(name, original);
    let open!: () => void;
    const promise = new Promise<void>((resolve) => { open = resolve; });
    gates.set(name, { promise, open });
    state.remaining.set(name, async () => {
      requested.push(name);
      await promise;
      return original();
    });
  }

  return {
    requested,
    release(name?: string): void {
      if (name !== undefined) {
        gates.get(name)?.open();
        return;
      }
      for (const gate of gates.values()) gate.open();
    },
    restore(): void {
      for (const [name, original] of originals) {
        if (state.remaining.has(name)) state.remaining.set(name, original);
      }
    },
  };
}

describe('<lr-style-panel> launcher preload before reveal', () => {
  it('preloads design-popover controls before reveal, reacts honestly on trigger, and opens one complete popover', async function () {
    oncePerPage(this);

    const beforeStyle = getLyraStyle();
    const gated = installGatedLoaders(['button', 'segmented', 'select', 'option', 'slider', 'swatch-picker']);
    try {
      setLyraStyle({ surface: 'glass', surfaceOpacity: 0.6 });
      const panel = await fixture<LyraStylePanel>(html`
        <lr-style-panel layout="launcher" without-language></lr-style-panel>
      `);
      await panel.updateComplete;

      // Untouched launcher must trigger zero deferred control requests.
      // wait-reason: negative assertion confirming no background eager load starts while idle.
      await aTimeout(30);
      expect(gated.requested, 'no loader runs while launcher is untouched').to.deep.equal([]);

      const designPopover = panel.shadowRoot!.querySelector<LyraPopover>('.design-popover')!;
      const trigger = panel.shadowRoot!.querySelector<HTMLElement>('#design-trigger')!;
      const popup = designPopover.shadowRoot!.querySelector<HTMLElement>('[part~="popup"]')!;
      const triggerButton = trigger.shadowRoot!.querySelector<HTMLButtonElement>('button')!;

      let showCount = 0;
      let afterShowCount = 0;
      let undefinedAtAfterShow = -1;
      let sliderValueAtAfterShow: unknown;
      let heightAtAfterShow = 0;
      designPopover.addEventListener('lr-show', () => { showCount += 1; });
      designPopover.addEventListener('lr-after-show', () => {
        afterShowCount += 1;
        undefinedAtAfterShow = designPopover.querySelectorAll(':not(:defined)').length;
        const slider = designPopover.querySelector<LyraSlider>('[part="surface-opacity"]');
        sliderValueAtAfterShow = slider?.valueAsNumber;
        heightAtAfterShow = popup.getBoundingClientRect().height;
      });

      trigger.focus();
      expect(panel.shadowRoot!.activeElement === trigger).to.equal(true);
      trigger.click();

      await waitUntil(() => gated.requested.length >= 5, 'design-popover lazy controls requested');
      expect(gated.requested.includes('swatch-picker'), 'accent swatch-picker stays deferred').to.equal(false);
      await panel.updateComplete;

      // While loading: popover stays closed and hidden, focus remains on trigger, aria-expanded stays honest,
      // and the trigger indicates loading state.
      expect(designPopover.open, 'popover stays closed while controls load').to.equal(false);
      expect(popup.hidden || popup.hasAttribute('data-hidden'), 'popup remains concealed while loading').to.equal(true);
      expect(showCount, 'lr-show does not fire prematurely').to.equal(0);
      expect(panel.shadowRoot!.activeElement === trigger, 'focus stays on trigger while loading').to.equal(true);
      expect(triggerButton.getAttribute('aria-expanded'), 'trigger aria-expanded stays false').to.equal('false');
      expect(trigger.getAttribute('aria-busy'), 'trigger exposes aria-busy while loading').to.equal('true');
      expect(trigger.hasAttribute('data-loading'), 'trigger marks data-loading').to.equal(true);

      const glyph = trigger.querySelector<SVGElement>('svg')!;
      expect(getComputedStyle(glyph).animationName, 'loading animation runs under normal motion').to.not.equal('none');
      panel.style.setProperty('--_lr-motion-animation', 'none');
      expect(getComputedStyle(glyph).animationName, 'loading animation stops under data-lr-motion="reduce"').to.equal('none');
      panel.style.removeProperty('--_lr-motion-animation');
      try {
        await setReducedMotion('reduce');
        if (matchMedia('(prefers-reduced-motion: reduce)').matches) {
          expect(getComputedStyle(glyph).animationName, 'loading animation stops under reduced motion').to.equal('none');
        }
      } finally {
        await setReducedMotion('no-preference');
      }

      const afterShow = oneEvent(designPopover, 'lr-after-show');
      gated.release('button');
      gated.release('segmented');
      gated.release('select');
      gated.release('option');
      gated.release('slider');
      await afterShow;

      expect(showCount, 'exactly one lr-show fires').to.equal(1);
      expect(afterShowCount, 'exactly one lr-after-show fires').to.equal(1);
      expect(undefinedAtAfterShow, 'zero :not(:defined) controls at lr-after-show').to.equal(0);
      expect(sliderValueAtAfterShow, 'surface-opacity slider has numeric valueAsNumber immediately').to.equal(0.6);
      expect(heightAtAfterShow, 'popup has complete height on first reveal').to.be.greaterThan(150);
      expect(trigger.getAttribute('aria-busy'), 'aria-busy clears once open').to.equal('false');
      expect(trigger.hasAttribute('data-loading'), 'data-loading clears once open').to.equal(false);
      expect(triggerButton.getAttribute('aria-expanded'), 'aria-expanded becomes true once open').to.equal('true');
      expect(customElements.get('lr-swatch-picker'), 'swatch-picker still unregistered').to.equal(undefined);

      // Verify no subsequent height jump after reveal settles.
      // wait-reason: confirm popup dimensions remain stable after lr-after-show.
      await aTimeout(80);
      const settledHeight = popup.getBoundingClientRect().height;
      expect(Math.abs(settledHeight - heightAtAfterShow), 'no height jump after lr-after-show').to.be.lessThan(4);
      expect(designPopover.querySelectorAll('lr-option:not(:defined)').length).to.equal(0);
      const look = designPopover.querySelector<HTMLElement>('[part="look"]')!;
      expect(look.shadowRoot !== null, 'lr-select shadow DOM rendered').to.equal(true);

      // Preload on hover/focus warms ONLY accent-popover controls, without opening or marking busy.
      const accentPopover = panel.shadowRoot!.querySelector<LyraPopover>('.accent-popover')!;
      const accentTrigger = panel.shadowRoot!.querySelector<HTMLElement>('#accent-trigger')!;
      const requestsBeforeHover = gated.requested.length;
      accentTrigger.dispatchEvent(new PointerEvent('pointerenter', { bubbles: false }));
      await waitUntil(() => gated.requested.includes('swatch-picker'), 'hover preloads accent swatch-picker');
      expect(gated.requested.slice(requestsBeforeHover)).to.deep.equal(['swatch-picker']);
      expect(accentPopover.open, 'hover preload does not open popover').to.equal(false);
      expect(accentTrigger.getAttribute('aria-busy'), 'hover preload does not mark trigger busy').to.equal('false');

      gated.release('swatch-picker');
      await customElements.whenDefined('lr-swatch-picker');

      const accentAfterShow = oneEvent(accentPopover, 'lr-after-show');
      accentTrigger.click();
      await accentAfterShow;
      expect(accentPopover.querySelectorAll(':not(:defined)').length).to.equal(0);
      expect(accentPopover.getPopupRect()!.width).to.be.greaterThan(100);
    } finally {
      gated.release();
      gated.restore();
      setLyraStyle(beforeStyle);
    }
  });

  it('builds mode-launcher="menu" before revealing even when lr-segmented is already defined (no 26x26 blank box)', async () => {
    const panel = await fixture<LyraStylePanel>(html`
      <lr-style-panel layout="launcher" mode-launcher="menu" axes="mode" without-language without-reset></lr-style-panel>
    `);
    await panel.updateComplete;
    const modePopover = panel.shadowRoot!.querySelector<LyraPopover>('.mode-popover')!;
    const trigger = panel.shadowRoot!.querySelector<HTMLElement>('#mode-trigger')!;
    const popup = modePopover.shadowRoot!.querySelector<HTMLElement>('[part~="popup"]')!;

    let rectAtAfterShow: DOMRect | null = null;
    modePopover.addEventListener('lr-after-show', () => {
      rectAtAfterShow = popup.getBoundingClientRect();
    });

    const afterShow = oneEvent(modePopover, 'lr-after-show');
    trigger.click();
    await afterShow;

    expect(rectAtAfterShow !== null).to.equal(true);
    expect(rectAtAfterShow!.width, 'mode-popover has full width on first reveal').to.be.greaterThan(100);
    expect(rectAtAfterShow!.height, 'mode-popover has full height on first reveal (not 26x26)').to.be.greaterThan(40);
    expect(modePopover.querySelectorAll(':not(:defined)').length).to.equal(0);
    // wait-reason: confirm mode-popover does not jump in height after reveal.
    await aTimeout(60);
    expect(Math.abs(popup.getBoundingClientRect().height - rectAtAfterShow!.height)).to.be.lessThan(4);
  });
});
