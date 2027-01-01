import { aTimeout, expect, fixture, html, oneEvent, waitUntil } from '@open-wc/testing';
import { sendKeys } from '@web/test-runner-commands';
import { captureConsoleWarnings } from '../../../../test/expected-dev-warnings.js';
import { oncePerPage } from '../../../../test/once-per-page.js';
import { sharedBrowserRegistry } from '../../../internal/browser-registry.js';
import '../../lr-dialog.js';
import '../../lr-drawer.js';
import '../../lr-style-panel.js';
import type { LyraDialog } from '../../overlays/dialog/dialog.class.js';
import type { LyraDrawer } from '../../overlays/drawer/drawer.class.js';
import type { LyraPopover } from '../../overlays/overlay/popover.class.js';
import type { LyraStylePanel } from './style-panel.class.js';

interface LazyOwnerState {
  remaining: Map<string, () => Promise<unknown>>;
}

const lazyRegistry = sharedBrowserRegistry<{ owners: Map<string, LazyOwnerState> }>(
  Symbol.for('@aceshooting/lyra-ui.lazy-children.v1'),
  () => ({ owners: new Map() }),
);

function gateTag(name: string): {
  attempts: () => number;
  release(): void;
  restore(): void;
} {
  const state = lazyRegistry.owners.get('style-panel')!;
  const original = state.remaining.get(name)!;
  let count = 0;
  let open!: () => void;
  const promise = new Promise<void>((resolve) => { open = resolve; });
  state.remaining.set(name, async () => {
    count += 1;
    await promise;
    return original();
  });
  return {
    attempts: () => count,
    release: () => { open(); },
    restore: () => {
      if (state.remaining.has(name)) state.remaining.set(name, original);
    },
  };
}

describe('<lr-style-panel> launcher preload cancellation, failure retry, and disconnect', () => {
  it('still opens when an import fails and retries cleanly on the next interaction', async function () {
    oncePerPage(this);

    const state = lazyRegistry.owners.get('style-panel')!;
    const originalSegmented = state.remaining.get('segmented')!;
    let attempts = 0;
    let releaseRetry!: () => void;
    const retryGate = new Promise<void>((resolve) => { releaseRetry = resolve; });
    state.remaining.set('segmented', async () => {
      attempts += 1;
      if (attempts === 1) throw new Error('offline');
      await retryGate;
      return originalSegmented();
    });

    try {
      const panel = await fixture<LyraStylePanel>(html`
        <lr-style-panel layout="launcher" mode-launcher="menu" axes="mode" without-language without-reset></lr-style-panel>
      `);
      await panel.updateComplete;
      const modePopover = panel.shadowRoot!.querySelector<LyraPopover>('.mode-popover')!;
      const trigger = panel.shadowRoot!.querySelector<HTMLElement>('#mode-trigger')!;
      const triggerButton = trigger.shadowRoot!.querySelector<HTMLButtonElement>('button')!;

      await captureConsoleWarnings(async () => {
        const firstShow = oneEvent(modePopover, 'lr-after-show');
        trigger.click();
        await firstShow;
      });

      expect(modePopover.open, 'failed import still opens instead of hanging').to.equal(true);
      expect(attempts, 'failed click makes exactly one attempt').to.equal(1);
      expect(trigger.getAttribute('aria-busy')).to.equal('false');
      expect(customElements.get('lr-segmented')).to.equal(undefined);

      // Close, then interact again: retries the forgotten loader before opening complete popover.
      const firstHide = oneEvent(modePopover, 'lr-after-hide');
      trigger.click();
      await firstHide;

      trigger.focus();
      trigger.click();
      await waitUntil(() => attempts === 2, 'subsequent click retries the failed import');
      await panel.updateComplete;
      expect(modePopover.open, 'stays closed while retry loads').to.equal(false);
      expect(trigger.getAttribute('aria-busy')).to.equal('true');
      expect(triggerButton.getAttribute('aria-expanded')).to.equal('false');

      const secondShow = oneEvent(modePopover, 'lr-after-show');
      releaseRetry();
      await secondShow;
      expect(modePopover.querySelectorAll(':not(:defined)').length).to.equal(0);
      expect(modePopover.getPopupRect()!.height).to.be.greaterThan(40);
      expect(trigger.getAttribute('aria-busy')).to.equal('false');
    } finally {
      releaseRetry();
      if (state.remaining.has('segmented')) state.remaining.set('segmented', originalSegmented);
    }
  });

  it('cancels a pending open on a second trigger click and lets every click bubble to document', async function () {
    oncePerPage(this);

    const selectGate = gateTag('select');
    const optionGate = gateTag('option');
    let documentClicks = 0;
    const onDocumentClick = (): void => { documentClicks += 1; };
    document.addEventListener('click', onDocumentClick);
    try {
      const panel = await fixture<LyraStylePanel>(html`
        <lr-style-panel layout="launcher" axes="look" without-language without-reset></lr-style-panel>
      `);
      await panel.updateComplete;
      const designPopover = panel.shadowRoot!.querySelector<LyraPopover>('.design-popover')!;
      const trigger = panel.shadowRoot!.querySelector<HTMLElement>('#design-trigger')!;
      const triggerButton = trigger.shadowRoot!.querySelector<HTMLButtonElement>('button')!;

      trigger.focus();
      trigger.click();
      await waitUntil(() => selectGate.attempts() === 1, 'select load started');
      await panel.updateComplete;
      expect(documentClicks, 'document observes the first click while loading').to.equal(1);
      expect(trigger.getAttribute('aria-busy')).to.equal('true');
      expect(triggerButton.getAttribute('aria-expanded')).to.equal('false');
      expect(designPopover.open).to.equal(false);

      // Second click cancels the pending open while keeping focus on the trigger and still bubbling.
      trigger.click();
      await panel.updateComplete;
      expect(documentClicks, 'document observes the cancelling second click').to.equal(2);
      expect(trigger.getAttribute('aria-busy')).to.equal('false');
      expect(triggerButton.getAttribute('aria-expanded')).to.equal('false');
      expect(panel.shadowRoot!.activeElement === trigger, 'focus remains on trigger after cancel').to.equal(true);

      selectGate.release();
      optionGate.release();
      await customElements.whenDefined('lr-select');
      // wait-reason: negative assertion ensuring settled import does not later pop open the cancelled popover.
      await aTimeout(80);
      expect(designPopover.open, 'cancelled popover stays closed after import settles').to.equal(false);

      // Opening again after cancellation still bubbles click to document and opens cleanly.
      const reopened = oneEvent(designPopover, 'lr-after-show');
      trigger.click();
      await reopened;
      expect(documentClicks, 'document observes the re-opening click').to.equal(3);
      expect(designPopover.open).to.equal(true);

      const closed = oneEvent(designPopover, 'lr-after-hide');
      trigger.click();
      await closed;
      expect(documentClicks, 'document observes the closing click').to.equal(4);
      expect(designPopover.open).to.equal(false);
    } finally {
      document.removeEventListener('click', onDocumentClick);
      selectGate.release();
      optionGate.release();
      selectGate.restore();
      optionGate.restore();
    }
  });

  it('cancels a pending open on Escape without closing an enclosing dialog, then next Escape closes the dialog', async function () {
    oncePerPage(this);

    const sliderGate = gateTag('slider');
    try {
      // Plain page Escape cancellation.
      const plain = await fixture<LyraStylePanel>(html`
        <lr-style-panel layout="launcher" axes="surface-opacity" without-language without-reset></lr-style-panel>
      `);
      await plain.updateComplete;
      const plainPopover = plain.shadowRoot!.querySelector<LyraPopover>('.design-popover')!;
      const plainTrigger = plain.shadowRoot!.querySelector<HTMLElement>('#design-trigger')!;
      const plainButton = plainTrigger.shadowRoot!.querySelector<HTMLButtonElement>('button')!;

      plainTrigger.focus();
      plainTrigger.click();
      await waitUntil(() => sliderGate.attempts() === 1, 'slider load started');
      await plain.updateComplete;
      expect(plainTrigger.getAttribute('aria-busy')).to.equal('true');
      expect(plainPopover.open).to.equal(false);

      await sendKeys({ press: 'Escape' });
      await plain.updateComplete;
      expect(plainTrigger.getAttribute('aria-busy')).to.equal('false');
      expect(plainButton.getAttribute('aria-expanded')).to.equal('false');
      expect(plain.shadowRoot!.activeElement === plainTrigger, 'focus remains on trigger after Escape').to.equal(true);

      // Inside an open lr-dialog: first Escape cancels the pending open and leaves the dialog open;
      // second Escape closes the dialog.
      const dialog = await fixture<LyraDialog>(html`
        <lr-dialog open label="Settings">
          <lr-style-panel layout="launcher" axes="surface-opacity" without-language without-reset></lr-style-panel>
        </lr-dialog>
      `);
      await dialog.updateComplete;
      const panel = dialog.querySelector<LyraStylePanel>('lr-style-panel')!;
      await panel.updateComplete;
      const designPopover = panel.shadowRoot!.querySelector<LyraPopover>('.design-popover')!;
      const trigger = panel.shadowRoot!.querySelector<HTMLElement>('#design-trigger')!;
      const triggerButton = trigger.shadowRoot!.querySelector<HTMLButtonElement>('button')!;

      trigger.focus();
      trigger.click();
      await panel.updateComplete;
      expect(trigger.getAttribute('aria-busy')).to.equal('true');
      expect(designPopover.open).to.equal(false);
      expect(dialog.open).to.equal(true);

      await sendKeys({ press: 'Escape' });
      await panel.updateComplete;
      await dialog.updateComplete;
      expect(trigger.getAttribute('aria-busy'), 'first Escape cancels pending open').to.equal('false');
      expect(triggerButton.getAttribute('aria-expanded')).to.equal('false');
      expect(dialog.open, 'first Escape leaves enclosing dialog open').to.equal(true);
      expect(panel.shadowRoot!.activeElement === trigger, 'focus stays on trigger inside open dialog').to.equal(true);

      await sendKeys({ press: 'Escape' });
      await waitUntil(() => !dialog.open, 'second Escape closes enclosing dialog');

      sliderGate.release();
      await customElements.whenDefined('lr-slider');
      // wait-reason: negative assertion ensuring settled import does not open either cancelled popover.
      await aTimeout(80);
      expect(plainPopover.open, 'plain Escape-cancelled popover stays closed').to.equal(false);
      expect(designPopover.open, 'dialog Escape-cancelled popover stays closed').to.equal(false);
    } finally {
      sliderGate.release();
      sliderGate.restore();
    }
  });

  it('cancels a pending open on Escape without closing an enclosing drawer, then next Escape closes the drawer', async function () {
    oncePerPage(this);

    const buttonGate = gateTag('button');
    try {
      const drawer = await fixture<LyraDrawer>(html`
        <lr-drawer open label="Appearance">
          <lr-style-panel layout="launcher" axes="look" without-language></lr-style-panel>
        </lr-drawer>
      `);
      await drawer.updateComplete;
      const panel = drawer.querySelector<LyraStylePanel>('lr-style-panel')!;
      await panel.updateComplete;
      const designPopover = panel.shadowRoot!.querySelector<LyraPopover>('.design-popover')!;
      const trigger = panel.shadowRoot!.querySelector<HTMLElement>('#design-trigger')!;

      trigger.focus();
      trigger.click();
      await waitUntil(() => buttonGate.attempts() === 1, 'reset button load started');
      await panel.updateComplete;
      expect(trigger.getAttribute('aria-busy')).to.equal('true');
      expect(drawer.open).to.equal(true);

      await sendKeys({ press: 'Escape' });
      await panel.updateComplete;
      await drawer.updateComplete;
      expect(trigger.getAttribute('aria-busy'), 'first Escape cancels pending open').to.equal('false');
      expect(drawer.open, 'first Escape leaves enclosing drawer open').to.equal(true);
      expect(panel.shadowRoot!.activeElement === trigger, 'focus stays on trigger inside open drawer').to.equal(true);

      await sendKeys({ press: 'Escape' });
      await waitUntil(() => !drawer.open, 'second Escape closes enclosing drawer');

      buttonGate.release();
      await customElements.whenDefined('lr-button');
      // wait-reason: negative assertion ensuring settled import does not pop open after Escape cancellation.
      await aTimeout(80);
      expect(designPopover.open, 'drawer Escape-cancelled popover stays closed').to.equal(false);
    } finally {
      buttonGate.release();
      buttonGate.restore();
    }
  });

  it('cancels cleanly when disconnected while loading without leaking listeners or stale state', async function () {
    oncePerPage(this);

    const swatchGate = gateTag('swatch-picker');
    const unhandled: unknown[] = [];
    const onRejection = (event: PromiseRejectionEvent): void => {
      event.preventDefault();
      unhandled.push(event.reason);
    };
    window.addEventListener('unhandledrejection', onRejection);
    try {
      const holder = await fixture<HTMLDivElement>(html`
        <div><lr-style-panel layout="launcher" axes="accent" without-language without-reset></lr-style-panel></div>
      `);
      const panel = holder.querySelector<LyraStylePanel>('lr-style-panel')!;
      await panel.updateComplete;
      const accentPopover = panel.shadowRoot!.querySelector<LyraPopover>('.accent-popover')!;
      const trigger = panel.shadowRoot!.querySelector<HTMLElement>('#accent-trigger')!;

      trigger.click();
      await waitUntil(() => swatchGate.attempts() === 1, 'accent load started');
      await panel.updateComplete;
      expect(trigger.getAttribute('aria-busy')).to.equal('true');

      panel.remove();
      swatchGate.release();
      await customElements.whenDefined('lr-swatch-picker');
      // wait-reason: confirm settled import after disconnect causes no late open or rejection.
      await aTimeout(60);
      expect(accentPopover.open).to.equal(false);
      expect(unhandled).to.deep.equal([]);

      // Reconnecting restores clean idle state and subsequent click opens normally.
      holder.append(panel);
      await panel.updateComplete;
      expect(trigger.getAttribute('aria-busy')).to.equal('false');
      expect(trigger.hasAttribute('data-loading')).to.equal(false);
      expect(accentPopover.open).to.equal(false);

      const afterShow = oneEvent(accentPopover, 'lr-after-show');
      trigger.click();
      await afterShow;
      expect(accentPopover.open).to.equal(true);
      expect(accentPopover.querySelectorAll(':not(:defined)').length).to.equal(0);
    } finally {
      window.removeEventListener('unhandledrejection', onRejection);
      swatchGate.release();
      swatchGate.restore();
    }
  });
});
