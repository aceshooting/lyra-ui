import { aTimeout, expect, fixture, html, waitUntil } from '@open-wc/testing';
import {
  __setAnchoredOverlayRuntimeLoaderForTesting,
  type AnchoredOverlayRuntime,
} from '../../../internal/anchored-overlay-runtime.js';
import '../../lr-popover.js';
import { LyraPopover } from './popover.class.js';

class ProbePopover extends LyraPopover {
  get probeOpenedByInteraction(): boolean {
    return this.openedByInteraction;
  }

  set probeOpenedByInteraction(value: boolean) {
    this.openedByInteraction = value;
  }

  invokePositionPopup(): void {
    this.positionPopup();
  }
}

if (!customElements.get('lr-probe-popover-boundary')) {
  customElements.define('lr-probe-popover-boundary', ProbePopover);
}

class PendingUpdateChildProbe extends HTMLElement {
  isUpdatePending = false;
  updateComplete: Promise<boolean> = Promise.resolve(true);
  private releasePending?: () => void;

  holdPending(): void {
    this.isUpdatePending = true;
    this.updateComplete = new Promise<boolean>((resolve) => {
      this.releasePending = () => {
        this.isUpdatePending = false;
        resolve(true);
      };
    });
  }

  release(): void {
    this.releasePending?.();
    this.releasePending = undefined;
  }
}

if (!customElements.get('lr-pending-popover-child-probe')) {
  customElements.define('lr-pending-popover-child-probe', PendingUpdateChildProbe);
}

describe('lr-popover boundary guards and lifecycle edges', () => {
  afterEach(() => {
    __setAnchoredOverlayRuntimeLoaderForTesting(undefined);
  });

  it('normalizes non-string group assignments and guards pre-render positioning and missing popup elements', async () => {
    const unmounted = document.createElement('lr-probe-popover-boundary') as ProbePopover;
    // Before connection, renderRoot is absent; positionPopup exits cleanly.
    unmounted.invokePositionPopup();
    unmounted.group = null as unknown as string;
    expect(unmounted.group).to.equal('');

    unmounted.probeOpenedByInteraction = true;
    expect(unmounted.probeOpenedByInteraction).to.equal(true);
    unmounted.probeOpenedByInteraction = false;
    expect(unmounted.probeOpenedByInteraction).to.equal(false);

    const el = await fixture<ProbePopover>(html`
      <lr-probe-popover-boundary>
        <button slot="trigger" type="button">Toggle</button>
        <div>Body</div>
      </lr-probe-popover-boundary>
    `);
    await el.show();
    await waitUntil(() => el.resolvedPlacement !== null, 'popover positioned');
    expect(el.getPopupRect() !== null).to.equal(true);

    // Removing the popup node from shadow DOM exercises null popup fallback in getPopupRect and interaction checks.
    const popup = el.shadowRoot!.querySelector<HTMLElement>('[part~="popup"]')!;
    popup.remove();
    expect(el.getPopupRect()).to.equal(null);
    el.disabled = true;
    await el.updateComplete;
    expect(el.open).to.equal(false);
  });

  it('activates overlay handling when reconnecting an anchor-only popover that opened while detached', async () => {
    const wrapper = await fixture<HTMLDivElement>(html`
      <div>
        <button id="reconn-anchor" type="button">Anchor</button>
        <lr-popover>
          <div>Reconnected body</div>
        </lr-popover>
      </div>
    `);
    const anchor = wrapper.querySelector<HTMLButtonElement>('#reconn-anchor')!;
    const popover = wrapper.querySelector<LyraPopover>('lr-popover')!;
    popover.anchor = anchor;
    await popover.updateComplete;

    popover.remove();
    popover.open = true;
    await popover.updateComplete;
    expect(popover.open).to.equal(true);

    wrapper.append(popover);
    await waitUntil(() => popover.resolvedPlacement !== null, 'reconnected popover positioned');
    document.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', bubbles: true, composed: true }));
    await waitUntil(() => !popover.open, 'Escape closed reconnected popover');
  });

  it('returns focus to a direct HTMLElement returnFocusTo target when Escape fires on an external anchor', async () => {
    const wrapper = await fixture<HTMLDivElement>(html`
      <div>
        <button id="ext-anchor" type="button">Anchor</button>
        <button id="return-target" type="button">Return</button>
        <lr-popover><div>Popover body</div></lr-popover>
      </div>
    `);
    const anchor = wrapper.querySelector<HTMLButtonElement>('#ext-anchor')!;
    const returnTarget = wrapper.querySelector<HTMLButtonElement>('#return-target')!;
    const popover = wrapper.querySelector<LyraPopover>('lr-popover')!;
    popover.anchor = anchor;
    popover.returnFocusTo = returnTarget;
    await popover.updateComplete;

    await popover.show();
    await waitUntil(() => popover.resolvedPlacement !== null, 'external anchor popover positioned');
    anchor.focus();
    expect(document.activeElement === anchor).to.equal(true);

    anchor.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', bubbles: true, composed: true }));
    await waitUntil(() => !popover.open, 'Escape dismissed popover');
    expect(document.activeElement === returnTarget).to.equal(true);
  });

  it('reveals an initially anchorless open popover once an anchor is attached during updated()', async () => {
    const wrapper = await fixture<HTMLDivElement>(html`
      <div>
        <button id="late-anchor" type="button">Late anchor</button>
        <lr-popover open><div>Late anchored</div></lr-popover>
      </div>
    `);
    const anchor = wrapper.querySelector<HTMLButtonElement>('#late-anchor')!;
    const popover = wrapper.querySelector<LyraPopover>('lr-popover')!;
    const popup = popover.shadowRoot!.querySelector<HTMLElement>('[part~="popup"]')!;
    expect(popup.hidden).to.equal(true);

    popover.anchor = anchor;
    await popover.updateComplete;
    await waitUntil(() => popover.resolvedPlacement !== null, 'late anchor positioned');
    expect(popup.hidden).to.equal(false);

    // Also cover stale/disconnected microtask sync in syncPopupHidden.
    const second = document.createElement('lr-popover') as LyraPopover;
    second.open = true;
    wrapper.append(second);
    await second.updateComplete;
    second.anchor = anchor;
    await second.updateComplete;
    second.remove();
    await aTimeout(0);
    expect(second.isConnected).to.equal(false);
  });

  it('cancels pending child content readiness when a transient hover open is aborted mid-frame', async () => {
    const wrapper = await fixture<HTMLDivElement>(html`
      <div>
        <lr-popover trigger="hover" show-delay="0">
          <button slot="trigger" type="button">Hover me</button>
          <lr-pending-popover-child-probe></lr-pending-popover-child-probe>
        </lr-popover>
      </div>
    `);
    const popover = wrapper.querySelector<LyraPopover>('lr-popover')!;
    const trigger = wrapper.querySelector<HTMLButtonElement>('button')!;
    const content = wrapper.querySelector<PendingUpdateChildProbe>('lr-pending-popover-child-probe')!;
    content.holdPending();

    try {
      trigger.dispatchEvent(new MouseEvent('mouseenter', { bubbles: false }));
      await popover.updateComplete;
      expect(popover.open).to.equal(true);
      await popover.hide({ focusTrigger: false });
      expect(popover.open).to.equal(false);
    } finally {
      content.release();
    }
  });

  it('aborts post-placement focus handling when closed before updateComplete finishes', async () => {
    let fireOnPlaced: (() => void) | undefined;
    const runtime: AnchoredOverlayRuntime = {
      place(_anchor, _popup, opts) {
        fireOnPlaced = () => opts?.onPlaced?.({ placement: 'bottom', arrow: undefined });
        return () => {};
      },
      trackRect() {
        return () => {};
      },
    };
    __setAnchoredOverlayRuntimeLoaderForTesting(() => Promise.resolve(runtime));

    const el = await fixture<LyraPopover>(html`
      <lr-popover placement="bottom">
        <button slot="trigger" type="button">Open</button>
        <button autofocus type="button">Inside</button>
      </lr-popover>
    `);
    const showing = el.show();
    await waitUntil(() => fireOnPlaced !== undefined, 'runtime place invoked');
    // Changing resolvedSide from default 'top' to 'bottom' schedules an update; closing immediately
    // ensures the onPlaced updateComplete callback observes !this.open and returns early.
    fireOnPlaced!();
    await el.hide({ focusTrigger: false });
    await showing;
    expect(el.open).to.equal(false);
  });

  it('tolerates pre-render lr-show listeners that commit open before disclosure commits it', async () => {
    const el = document.createElement('lr-popover') as LyraPopover;
    const anchor = document.createElement('button');
    anchor.type = 'button';
    document.body.append(anchor, el);
    try {
      el.anchor = anchor;
      el.addEventListener('lr-show', () => {
        el.open = true;
      }, { once: true });
      await el.show();
      expect(el.open).to.equal(true);
    } finally {
      el.remove();
      anchor.remove();
    }
  });
});
