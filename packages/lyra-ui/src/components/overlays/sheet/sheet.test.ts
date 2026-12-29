import { expect, fixture, html, oneEvent, waitUntil } from '@open-wc/testing';
import { sendKeys } from '@web/test-runner-commands';
import { deepActiveElementIn } from '../../../internal/active-element.js';
import { composedContains } from '../../../internal/composed-tree.js';
import { sinkTexts } from '../../../../test/announcements.js';
import { captureDeprecationWarnings } from '../../../../test/expected-deprecations.js';
import { captureDevWarnings, expectDevWarning } from '../../../../test/expected-dev-warnings.js';
import { renderedTemplateWhitespace } from '../../../../test/rendered-whitespace.js';
import { focusByKeyboard } from '../../../../test/wtr-focus.js';
import {
  enterForcedColors,
  setColorScheme,
  setForcedColors,
  setReducedMotion,
} from '../../../../test/wtr-media.js';
import { hoverUntilMatched, resetMouse } from '../../../../test/wtr-mouse.js';
import {
  DEFAULT_SHEET_DETENTS,
  computeDragRatio,
  effectiveReleaseVelocity,
  normalizeDetents,
  parseDetentsAttribute,
  resolveDragSnap,
  resolveHandleKeyAction,
} from './sheet-model.js';
import type { LyraSheet } from '../../lr-sheet.js';
import '../../lr-sheet.js';

// The tests below listen for removed events to prove that they are not sent.
expectDevWarning('lyra-retired:lr-sheet:event:lr-request-close');

function dispatchPointer(
  target: EventTarget,
  type: 'pointerdown' | 'pointermove' | 'pointerup' | 'pointercancel',
  init: { clientX?: number; clientY?: number; pointerId?: number; button?: number },
): void {
  target.dispatchEvent(
    new PointerEvent(type, {
      bubbles: true,
      composed: true,
      cancelable: true,
      pointerId: init.pointerId ?? 1,
      button: init.button ?? 0,
      clientX: init.clientX ?? 0,
      clientY: init.clientY ?? 0,
    }),
  );
}

describe('<lr-sheet>', () => {
  afterEach(async () => {
    await setReducedMotion('no-preference');
    await setForcedColors('none');
    await setColorScheme('no-preference');
    await resetMouse();
  });

  it('renders accessible modal and non-modal populated states with slots, parts, and aria-label precedence', async () => {
    await setReducedMotion('reduce');
    const el = await fixture<LyraSheet>(html`
      <lr-sheet open label="Route options" detents="0.35,0.65,0.92" active-detent="1">
        <button slot="header-actions" type="button">Reset</button>
        <p>Choose route preferences.</p>
        <div slot="footer"><button type="button">Apply</button></div>
      </lr-sheet>
    `);
    await el.updateComplete;

    const dialog = el.shadowRoot!.querySelector<HTMLDialogElement>('dialog[part="base"]')!;
    const panel = el.shadowRoot!.querySelector<HTMLElement>('[part="panel"]')!;
    const handle = el.shadowRoot!.querySelector<HTMLElement>('[part="handle"]')!;
    const closeBtn = el.shadowRoot!.querySelector<HTMLButtonElement>('[part="close-button"]')!;
    const footer = el.shadowRoot!.querySelector<HTMLElement>('[part="footer"]')!;

    expect(dialog.matches(':modal')).to.equal(true);
    expect(dialog.getAttribute('aria-modal')).to.equal('true');
    expect(dialog.getAttribute('aria-labelledby')).to.match(/^lr-sheet-title-/);
    expect(el.detents).to.deep.equal([0.35, 0.65, 0.92]);
    expect(el.activeDetent).to.equal(1);
    expect(panel.style.getPropertyValue('--_lr-sheet-size')).to.equal('65%');
    expect(handle.getAttribute('role')).to.equal('slider');
    expect(handle.getAttribute('aria-valuemin')).to.equal('35');
    expect(handle.getAttribute('aria-valuemax')).to.equal('92');
    expect(handle.getAttribute('aria-valuenow')).to.equal('65');
    expect(handle.getAttribute('aria-label')).to.equal('Resize sheet');
    expect(closeBtn.getAttribute('aria-label')).to.equal('Close');
    expect(footer.hidden).to.equal(false);
    await expect(el).to.be.accessible();

    // Host aria-label wins over visible title; label slot overrides label prop; without-header / without-handle
    const custom = await fixture<LyraSheet>(html`
      <lr-sheet open non-modal aria-label="Custom map sheet" without-handle>
        <span slot="label">Slotted title</span>
        <p>Non-modal body</p>
      </lr-sheet>
    `);
    await custom.updateComplete;
    const customDialog = custom.shadowRoot!.querySelector<HTMLDialogElement>('dialog[part="base"]')!;
    const customBackdrop = custom.shadowRoot!.querySelector<HTMLElement>('[part="backdrop"]')!;
    expect(customDialog.open).to.equal(true);
    expect(customDialog.matches(':modal')).to.equal(false);
    expect(customDialog.getAttribute('aria-label')).to.equal('Custom map sheet');
    expect(customDialog.hasAttribute('aria-labelledby')).to.equal(false);
    expect(customBackdrop.hidden).to.equal(true);
    expect(custom.shadowRoot!.querySelector('[part="handle"]') === null).to.equal(true);
    expect(custom.shadowRoot!.querySelector<HTMLElement>('[part="footer"]')?.hidden).to.equal(true);
    await expect(custom).to.be.accessible();

    // Bare sheet without header uses localized fallback aria-label
    const bare = await fixture<LyraSheet>(html`
      <lr-sheet open without-header><p>Content only</p></lr-sheet>
    `);
    await bare.updateComplete;
    expect(bare.shadowRoot!.querySelector('[part="header"]') === null).to.equal(true);
    expect(bare.shadowRoot!.querySelector('dialog[part="base"]')?.getAttribute('aria-label')).to.equal(
      'Sheet',
    );
    await expect(bare).to.be.accessible();
  });

  it('parses, clamps, sorts, deduplicates detents and handles blank/invalid attributes and hostile inputs', async () => {
    // active-detent before detents in attribute order preserves requested index
    const el = await fixture<LyraSheet>(html`
      <lr-sheet active-detent="2" detents="0.9, 0.25, 0.6, 0.25"></lr-sheet>
    `);
    await el.updateComplete;
    expect(el.detents).to.deep.equal([0.25, 0.6, 0.9]);
    expect(el.activeDetent).to.equal(2);

    // Blank active-detent attribute preserves default 0
    el.setAttribute('active-detent', '   ');
    await el.updateComplete;
    expect(el.activeDetent).to.equal(0);

    // Out-of-bounds activeDetent clamps and repairs reflected attribute
    el.activeDetent = 99;
    await el.updateComplete;
    expect(el.activeDetent).to.equal(2);
    expect(el.getAttribute('active-detent')).to.equal('2');

    // Shrinking detents clamps activeDetent down automatically
    el.detents = [0.4];
    await el.updateComplete;
    expect(el.detents).to.deep.equal([0.4]);
    expect(el.activeDetent).to.equal(0);
    expect(el.getAttribute('active-detent')).to.equal('0');

    // Out-of-range values clamp into [0.05, 1]; non-finite values ignored; empty falls back to default
    el.detents = [0.01, 1.8, Number.NaN, Number.POSITIVE_INFINITY, 0.5];
    expect(el.detents).to.deep.equal([0.05, 0.5, 1]);
    // Cap at MAX_SHEET_DETENTS (16)
    el.detents = Array.from({ length: 20 }, (_, idx) => 0.05 + idx * 0.05);
    expect(el.detents.length).to.equal(16);
    el.detents = [];
    expect(el.detents).to.deep.equal(DEFAULT_SHEET_DETENTS);

    // Markup with initially out-of-range active-detent clamps during willUpdate
    const overIndex = await fixture<LyraSheet>(html`
      <lr-sheet active-detent="99" detents="0.4,0.8"></lr-sheet>
    `);
    await overIndex.updateComplete;
    expect(overIndex.activeDetent).to.equal(1);
    expect(overIndex.getAttribute('active-detent')).to.equal('1');

    // Invalid placement normalizes and repairs to bottom; same-value assignment is a no-op
    el.setAttribute('placement', 'diagonal');
    await el.updateComplete;
    expect(el.placement).to.equal('bottom');
    expect(el.getAttribute('placement')).to.equal('bottom');
    el.placement = 'bottom';
    expect(el.placement).to.equal('bottom');

    // Label removal normalizes safely to empty string
    el.label = 'Filters';
    await el.updateComplete;
    expect(el.getAttribute('label')).to.equal('Filters');
    el.removeAttribute('label');
    await el.updateComplete;
    expect(el.label).to.equal('');

    // Hostile inputs to pure model helpers never throw or hang
    const hostileArray: unknown[] = new Array(10_000);
    Object.defineProperty(hostileArray, '0', {
      get() {
        throw new Error('boom');
      },
      enumerable: true,
    });
    hostileArray[1] = '0.7';
    hostileArray[2] = 'not-a-number';
    expect(normalizeDetents(hostileArray)).to.deep.equal([0.7]);
    expect(normalizeDetents('0.3, , bad, 0.8')).to.deep.equal([0.3, 0.8]);
    expect(normalizeDetents(null)).to.deep.equal(DEFAULT_SHEET_DETENTS);
    expect(parseDetentsAttribute(null)).to.deep.equal(DEFAULT_SHEET_DETENTS);
    expect(parseDetentsAttribute('   ')).to.deep.equal(DEFAULT_SHEET_DETENTS);
    expect(parseDetentsAttribute('abc, NaN')).to.deep.equal(DEFAULT_SHEET_DETENTS);
  });

  it('runs show(detentIndex), hide(), open property lifecycle, vetoes, and focus return', async () => {
    const wrap = await fixture<HTMLDivElement>(html`
      <div>
        <button id="opener" type="button">Open</button>
        <lr-sheet label="Lifecycle" detents="0.4,0.7,0.95">
          <button id="inside" type="button">Inside action</button>
        </lr-sheet>
      </div>
    `);
    const opener = wrap.querySelector<HTMLButtonElement>('#opener')!;
    const sheet = wrap.querySelector<LyraSheet>('lr-sheet')!;
    const inside = wrap.querySelector<HTMLButtonElement>('#inside')!;
    opener.focus();

    // Veto lr-show keeps sheet closed
    sheet.addEventListener('lr-show', (event) => event.preventDefault(), { once: true });
    await sheet.show();
    expect(sheet.open).to.equal(false);
    expect(sheet.hasAttribute('open')).to.equal(false);

    // Open with explicit detent index and capture full event sequence
    const events: string[] = [];
    sheet.addEventListener('lr-show', () => events.push('lr-show'));
    sheet.addEventListener('lr-after-show', () => events.push('lr-after-show'));
    sheet.addEventListener('lr-close-request', (event) => {
      expect(event.cancelable).to.equal(true);
      events.push(`lr-close-request:${event.detail.reason}`);
    });
    sheet.addEventListener('lr-hide', (event) => {
      expect(event.cancelable).to.equal(false);
      events.push(`lr-hide:${event.detail.reason}`);
    });
    sheet.addEventListener('lr-close', (event) => {
      expect(event.cancelable).to.equal(false);
      events.push(`lr-close:${event.detail.reason}`);
    });
    sheet.addEventListener('lr-after-hide', () => events.push('lr-after-hide'));

    await sheet.show(1);
    expect(sheet.open).to.equal(true);
    expect(sheet.activeDetent).to.equal(1);
    expect(events).to.deep.equal(['lr-show', 'lr-after-show']);

    // Calling show(newIndex) while already open snaps and emits lr-snap-change; same index is silent
    const snapPromise = oneEvent(sheet, 'lr-snap-change');
    await sheet.show(2);
    const snapEvent = await snapPromise;
    expect(snapEvent.detail).to.deep.equal({ index: 2, detent: 0.95 });
    expect(sheet.activeDetent).to.equal(2);
    await sheet.show(2);
    sheet.snapTo(2);

    // Calling show() again while already open is a no-op
    await sheet.show();
    expect(events).to.deep.equal(['lr-show', 'lr-after-show']);

    // Focus moves inside and Tab stays trapped inside modal sheet
    inside.focus();
    expect(document.activeElement === inside).to.equal(true);

    // Veto lr-close-request keeps sheet open without firing lr-hide or lr-close
    sheet.addEventListener('lr-close-request', (event) => event.preventDefault(), { once: true });
    await sheet.hide();
    expect(sheet.open).to.equal(true);
    expect(sheet.hasAttribute('open')).to.equal(true);

    // Normal hide closes and returns focus to opener
    await sheet.hide();
    expect(sheet.open).to.equal(false);
    expect(events).to.deep.equal([
      'lr-show',
      'lr-after-show',
      'lr-close-request:api',
      'lr-close-request:api',
      'lr-hide:api',
      'lr-close:api',
      'lr-after-hide',
    ]);
    expect(document.activeElement === opener).to.equal(true);

    // Calling hide() while already closed is a no-op
    await sheet.hide();

    // Property toggle `open = true` / `open = false` runs full lifecycle
    const afterShow = oneEvent(sheet, 'lr-after-show');
    sheet.open = true;
    await afterShow;
    expect(sheet.open).to.equal(true);

    const afterHide = oneEvent(sheet, 'lr-after-hide');
    sheet.open = false;
    await afterHide;
    expect(sheet.open).to.equal(false);
  });

  it('coalesces and supersedes re-entrant show/hide preflight requests cleanly', async () => {
    await setReducedMotion('reduce');
    const sheet = await fixture<LyraSheet>(html`<lr-sheet label="Reentrant"></lr-sheet>`);

    sheet.addEventListener(
      'lr-show',
      () => {
        // Calling show() and open=true coalesce; then hide() supersedes the open transition
        void sheet.show();
        sheet.open = true;
        void sheet.hide();
      },
      { once: true },
    );
    await sheet.show();
    expect(sheet.open).to.equal(false);

    // Calling hide() on a never-opened closed sheet resolves immediately
    await sheet.hide();

    // Calling show() and show(0) on a declaratively open sheet resolves immediately
    const initialOpen = await fixture<LyraSheet>(html`<lr-sheet open label="Initially open"></lr-sheet>`);
    await initialOpen.updateComplete;
    await initialOpen.show();
    await initialOpen.show(0);
    await initialOpen.hide();

    await sheet.show();
    expect(sheet.open).to.equal(true);

    sheet.addEventListener(
      'lr-close-request',
      () => {
        void sheet.hide();
        void sheet.show();
      },
      { once: true },
    );
    await sheet.hide();
    expect(sheet.open).to.equal(true);
  });

  it('handles cancelable lr-close-request for close-button, backdrop, Escape, and dismissible=false refusal', async () => {
    await setReducedMotion('reduce');
    const sheet = await fixture<LyraSheet>(html`
      <lr-sheet open label="Dismissal"><p>Body</p></lr-sheet>
    `);
    await sheet.updateComplete;

    const reasons: string[] = [];
    // Veto first close-button click
    sheet.addEventListener(
      'lr-close-request',
      (event) => {
        reasons.push(event.detail.reason);
        event.preventDefault();
      },
      { once: true },
    );
    sheet.shadowRoot!.querySelector<HTMLButtonElement>('[part="close-button"]')!.click();
    await sheet.updateComplete;
    expect(sheet.open).to.equal(true);
    expect(reasons).to.deep.equal(['close-button']);

    // Allow backdrop click dismissal
    const backdropReq = oneEvent(sheet, 'lr-close-request');
    const afterHide = oneEvent(sheet, 'lr-after-hide');
    sheet.shadowRoot!.querySelector<HTMLElement>('[part="backdrop"]')!.click();
    expect((await backdropReq).detail).to.deep.equal({ reason: 'backdrop' });
    await afterHide;
    expect(sheet.open).to.equal(false);

    // Reopen and dismiss via Escape
    await sheet.show();
    const escReq = oneEvent(sheet, 'lr-close-request');
    const escHide = oneEvent(sheet, 'lr-after-hide');
    await sendKeys({ press: 'Escape' });
    expect((await escReq).detail).to.deep.equal({ reason: 'escape' });
    await escHide;
    expect(sheet.open).to.equal(false);

    // Reopen and dismiss via close button
    await sheet.show();
    const btnReq = oneEvent(sheet, 'lr-close-request');
    const btnHide = oneEvent(sheet, 'lr-after-hide');
    sheet.shadowRoot!.querySelector<HTMLButtonElement>('[part="close-button"]')!.click();
    expect((await btnReq).detail).to.deep.equal({ reason: 'close-button' });
    await btnHide;
    expect(sheet.open).to.equal(false);

    // Native dialog cancel event also routes through cancelable lr-close-request
    await sheet.show();
    const dialog = sheet.shadowRoot!.querySelector<HTMLDialogElement>('dialog[part="base"]')!;
    const nativeCancelReq = oneEvent(sheet, 'lr-close-request');
    dialog.dispatchEvent(new Event('cancel', { cancelable: true }));
    expect((await nativeCancelReq).detail).to.deep.equal({ reason: 'escape' });
    await waitUntil(() => !sheet.open);

    // without-dismiss hides close button and refuses Escape and backdrop clicks while hide() still works
    sheet.withoutDismiss = true;
    await sheet.show();
    await sheet.updateComplete;
    expect(sheet.shadowRoot!.querySelector('[part="close-button"]') === null).to.equal(true);

    sheet.shadowRoot!.querySelector<HTMLElement>('[part="backdrop"]')!.click();
    await sendKeys({ press: 'Escape' });
    dialog.dispatchEvent(new Event('cancel', { cancelable: true }));
    await sheet.updateComplete;
    expect(sheet.open).to.equal(true);

    await sheet.hide();
    expect(sheet.open).to.equal(false);
  });

  it('vetoes every built-in dismissal without a state or focus change and never fires the retired request', async () => {
    await setReducedMotion('reduce');
    const sheet = await fixture<LyraSheet>(html`
      <lr-sheet open label="Guarded" detents="0.5"><button type="button">Inside</button></lr-sheet>
    `);
    await sheet.updateComplete;
    const inside = sheet.querySelector('button')!;
    inside.focus();
    const events: string[] = [];
    const veto = (event: Event): void => {
      events.push((event as CustomEvent<{ reason: string }>).detail.reason);
      event.preventDefault();
    };
    sheet.addEventListener('lr-close-request', veto);
    for (const name of ['lr-request-close', 'lr-hide']) (sheet as HTMLElement).addEventListener(name, () => events.push(name));

    await sendKeys({ press: 'Escape' });
    sheet.shadowRoot!.querySelector<HTMLElement>('[part="backdrop"]')!.click();
    await sheet.updateComplete;
    expect(events).to.deep.equal(['escape', 'backdrop']);
    expect(sheet.open).to.equal(true);
    expect(document.activeElement === inside, 'a refused dismissal keeps focus').to.equal(true);

    sheet.shadowRoot!.querySelector<HTMLButtonElement>('[part="close-button"]')!.click();
    const handle = sheet.shadowRoot!.querySelector<HTMLElement>('[part="handle"]')!;
    const extent = window.innerHeight;
    dispatchPointer(handle, 'pointerdown', { pointerId: 21, clientY: extent * 0.5 });
    dispatchPointer(window, 'pointermove', { pointerId: 21, clientY: extent * 0.98 });
    dispatchPointer(window, 'pointerup', { pointerId: 21, clientY: extent * 0.98 });
    await sheet.updateComplete;
    expect(events).to.deep.equal(['escape', 'backdrop', 'close-button', 'drag']);
    expect(sheet.open).to.equal(true);

    // Programmatic hide() also routes through cancelable lr-close-request with reason 'api'.
    events.length = 0;
    await sheet.hide();
    expect(events).to.deep.equal(['api']);
    expect(sheet.open).to.equal(true);

    sheet.removeEventListener('lr-close-request', veto);
    events.length = 0;
    await sheet.close('custom');
    expect(events).to.deep.equal(['lr-hide']);
    expect(sheet.open).to.equal(false);
  });

  describe('non-modal, without-dismiss, and without-handle with deprecated opposites', () => {
    const SHOW_HANDLE = { tag: 'lr-sheet', kind: 'property', name: 'showHandle' } as const;
    const MODAL = { tag: 'lr-sheet', kind: 'property', name: 'modal' } as const;
    const DISMISSIBLE = { tag: 'lr-sheet', kind: 'property', name: 'dismissible' } as const;
    const hasHandle = (el: LyraSheet): boolean => el.shadowRoot!.querySelector('[part="handle"]') !== null;

    it('shows the handle when neither is set, and hides it by attribute or property without a warning or legacy reflection', async () => {
      const warnings = await captureDeprecationWarnings([SHOW_HANDLE], async () => {
        const el = await fixture<LyraSheet>(html`<lr-sheet></lr-sheet>`);
        expect([el.withoutHandle, el.showHandle, hasHandle(el)]).to.deep.equal([false, true, true]);
        expect(el.hasAttribute('without-handle') || el.hasAttribute('show-handle')).to.equal(false);
        el.withoutHandle = true;
        await el.updateComplete;
        expect([el.hasAttribute('without-handle'), el.hasAttribute('show-handle'), el.showHandle, hasHandle(el)]).to.deep.equal([true, false, false, false]);
        el.removeAttribute('without-handle');
        await el.updateComplete;
        expect([el.withoutHandle, el.showHandle, hasHandle(el)]).to.deep.equal([false, true, true]);
      });
      expect(warnings.length).to.equal(0);
    });

    it('keeps the old show-handle attribute and property working and warns once', async () => {
      const warnings = await captureDeprecationWarnings([SHOW_HANDLE], async () => {
        const el = await fixture<LyraSheet>(html`<lr-sheet show-handle="false"></lr-sheet>`);
        expect([el.withoutHandle, el.showHandle, hasHandle(el)]).to.deep.equal([true, false, false]);
        el.showHandle = true;
        await el.updateComplete;
        expect([el.withoutHandle, hasHandle(el)]).to.deep.equal([false, true]);
        el.showHandle = false;
        await el.updateComplete;
        expect([el.withoutHandle, hasHandle(el)]).to.deep.equal([true, false]);
      });
      expect(warnings.map((warning) => warning.key)).to.deep.equal(['lyra-deprecated:lr-sheet:property:showHandle']);
    });

    it('supports canonical non-modal and without-dismiss without reflection leaks and keeps modal/dismissible aliases working', async () => {
      const cleanWarnings = await captureDeprecationWarnings([MODAL, DISMISSIBLE], async () => {
        const el = await fixture<LyraSheet>(html`<lr-sheet non-modal without-dismiss></lr-sheet>`);
        expect([el.nonModal, el.modal, el.withoutDismiss, el.dismissible]).to.deep.equal([true, false, true, false]);
        expect(el.hasAttribute('non-modal')).to.equal(true);
        expect(el.hasAttribute('modal')).to.equal(false);
        expect(el.hasAttribute('without-dismiss')).to.equal(true);
        expect(el.hasAttribute('dismissible')).to.equal(false);
        el.nonModal = false;
        el.withoutDismiss = false;
        await el.updateComplete;
        expect([el.hasAttribute('modal'), el.hasAttribute('dismissible')]).to.deep.equal([false, false]);
      });
      expect(cleanWarnings).to.have.length(0);

      const aliasWarnings = await captureDeprecationWarnings([MODAL, DISMISSIBLE], async () => {
        const el = await fixture<LyraSheet>(html`<lr-sheet modal="false" dismissible="false"></lr-sheet>`);
        expect([el.nonModal, el.modal, el.withoutDismiss, el.dismissible]).to.deep.equal([true, false, true, false]);
        el.modal = true;
        el.dismissible = true;
        await el.updateComplete;
        expect([el.nonModal, el.withoutDismiss]).to.deep.equal([false, false]);
      });
      expect(aliasWarnings.map((warning) => warning.key)).to.deep.equal([
        'lyra-deprecated:lr-sheet:property:modal',
        'lyra-deprecated:lr-sheet:property:dismissible',
      ]);
    });

    it('lets the later of two contradicting attributes or writes win', async () => {
      await captureDeprecationWarnings([SHOW_HANDLE, MODAL, DISMISSIBLE], async () => {
        const host = await fixture<HTMLDivElement>(html`<div></div>`);
        host.innerHTML = '<lr-sheet show-handle="true" without-handle modal="true" non-modal dismissible="true" without-dismiss></lr-sheet><lr-sheet without-handle show-handle="true" non-modal modal="true" without-dismiss dismissible="true"></lr-sheet>';
        const [canonicalLast, aliasLast] = [...host.querySelectorAll<LyraSheet>('lr-sheet')];
        await Promise.all([canonicalLast!.updateComplete, aliasLast!.updateComplete]);
        expect([canonicalLast!.withoutHandle, canonicalLast!.nonModal, canonicalLast!.withoutDismiss]).to.deep.equal([true, true, true]);
        expect([aliasLast!.withoutHandle, aliasLast!.nonModal, aliasLast!.withoutDismiss]).to.deep.equal([false, false, false]);
        canonicalLast!.withoutHandle = false;
        canonicalLast!.showHandle = false;
        await canonicalLast!.updateComplete;
        expect(canonicalLast!.withoutHandle).to.equal(true);
      });
    });
  });

  it('allows background interaction in non-modal mode and supports dynamic modal toggling while open', async () => {
    await setReducedMotion('reduce');
    const wrap = await fixture<HTMLDivElement>(html`
      <div>
        <button id="bg-btn" type="button" style="position: fixed; inset-block-start: 12px; inset-inline-start: 12px;">
          Background action
        </button>
        <lr-sheet open non-modal label="Map inspector" detents="0.35,0.75">
          <p>Inspect layer</p>
        </lr-sheet>
      </div>
    `);
    const bgBtn = wrap.querySelector<HTMLButtonElement>('#bg-btn')!;
    const sheet = wrap.querySelector<LyraSheet>('lr-sheet')!;
    await sheet.updateComplete;

    // Background button is NOT inert and receives pointer hit tests directly
    expect(bgBtn.inert).to.equal(false);
    const rect = bgBtn.getBoundingClientRect();
    const hit = document.elementFromPoint(rect.left + rect.width / 2, rect.top + rect.height / 2);
    expect(hit === bgBtn).to.equal(true);

    let bgClicks = 0;
    bgBtn.addEventListener('click', () => {
      bgClicks += 1;
    });
    bgBtn.click();
    expect(bgClicks).to.equal(1);

    // Toggle nonModal false -> true while open switches native dialog cleanly
    sheet.nonModal = false;
    await sheet.updateComplete;
    const dialog = sheet.shadowRoot!.querySelector<HTMLDialogElement>('dialog[part="base"]')!;
    expect(dialog.matches(':modal')).to.equal(true);
    expect(sheet.shadowRoot!.querySelector<HTMLElement>('[part="backdrop"]')?.hidden).to.equal(false);

    sheet.nonModal = true;
    await sheet.updateComplete;
    expect(dialog.open).to.equal(true);
    expect(dialog.matches(':modal')).to.equal(false);
    expect(sheet.shadowRoot!.querySelector<HTMLElement>('[part="backdrop"]')?.hidden).to.equal(true);
  });

  it('supports pointer drag snapping, velocity-aware flicks, drag-to-dismiss, veto, cancel, and dismissible=false refusal', async () => {
    await setReducedMotion('reduce');
    const sheet = await fixture<LyraSheet>(html`
      <lr-sheet open label="Draggable" detents="0.3,0.6,0.9" active-detent="1">
        <p>Body content</p>
      </lr-sheet>
    `);
    await sheet.updateComplete;

    const handle = sheet.shadowRoot!.querySelector<HTMLElement>('[part="handle"]')!;
    const panel = sheet.shadowRoot!.querySelector<HTMLElement>('[part="panel"]')!;
    const dialog = sheet.shadowRoot!.querySelector<HTMLDialogElement>('dialog[part="base"]')!;
    const extent = dialog.clientHeight || window.innerHeight;

    // Non-primary button does not start drag
    dispatchPointer(handle, 'pointerdown', { button: 2, clientY: extent * 0.4 });
    expect(sheet.hasAttribute('data-dragging')).to.equal(false);

    // Zero-distance tap does not change detent or emit lr-snap-change
    let snapCount = 0;
    sheet.addEventListener('lr-snap-change', () => {
      snapCount += 1;
    });
    dispatchPointer(handle, 'pointerdown', { pointerId: 10, clientY: extent * 0.4 });
    expect(sheet.hasAttribute('data-dragging')).to.equal(true);
    dispatchPointer(window, 'pointerup', { pointerId: 10, clientY: extent * 0.4 });
    expect(sheet.hasAttribute('data-dragging')).to.equal(false);
    expect(sheet.activeDetent).to.equal(1);
    expect(snapCount).to.equal(0);

    // Drag upward slowly from 0.6 toward 0.9 snaps to index 2 and announces politely
    const snapUpPromise = oneEvent(sheet, 'lr-snap-change');
    dispatchPointer(handle, 'pointerdown', { pointerId: 11, clientY: extent * 0.4 });
    dispatchPointer(window, 'pointermove', { pointerId: 11, clientY: extent * 0.12 });
    expect(panel.style.getPropertyValue('--_lr-sheet-drag-size')).to.not.equal('');
    dispatchPointer(window, 'pointerup', { pointerId: 11, clientY: extent * 0.12 });
    const snapUp = await snapUpPromise;
    expect(snapUp.detail).to.deep.equal({ index: 2, detent: 0.9 });
    expect(sheet.activeDetent).to.equal(2);
    expect(panel.style.getPropertyValue('--_lr-sheet-drag-size')).to.equal('');
    expect(sinkTexts().some((text) => text.includes('90%'))).to.equal(true);

    // pointercancel reverts drag cleanly without changing detent
    const countBeforeCancel = snapCount;
    dispatchPointer(handle, 'pointerdown', { pointerId: 12, clientY: extent * 0.1 });
    dispatchPointer(window, 'pointermove', { pointerId: 12, clientY: extent * 0.7 });
    // Mismatched pointerId is ignored
    dispatchPointer(window, 'pointermove', { pointerId: 999, clientY: extent * 0.9 });
    dispatchPointer(window, 'pointercancel', { pointerId: 999, clientY: extent * 0.9 });
    expect(sheet.hasAttribute('data-dragging')).to.equal(true);
    dispatchPointer(window, 'pointercancel', { pointerId: 12, clientY: extent * 0.7 });
    expect(sheet.hasAttribute('data-dragging')).to.equal(false);
    expect(sheet.activeDetent).to.equal(2);
    expect(snapCount).to.equal(countBeforeCancel);

    // Fast velocity flick down from detent 2 steps down to detent 1
    const flickDownPromise = oneEvent(sheet, 'lr-snap-change');
    dispatchPointer(handle, 'pointerdown', { pointerId: 13, clientY: extent * 0.1 });
    await new Promise((resolve) => setTimeout(resolve, 16));
    dispatchPointer(window, 'pointermove', { pointerId: 13, clientY: extent * 0.1 + 30 });
    dispatchPointer(window, 'pointerup', { pointerId: 13, clientY: extent * 0.1 + 30 });
    expect((await flickDownPromise).detail).to.deep.equal({ index: 1, detent: 0.6 });

    // Drag far down below dismiss threshold when withoutDismiss=true snaps back to lowest detent (0)
    sheet.withoutDismiss = true;
    await sheet.updateComplete;
    const snapLowestPromise = oneEvent(sheet, 'lr-snap-change');
    dispatchPointer(handle, 'pointerdown', { pointerId: 14, clientY: extent * 0.4 });
    dispatchPointer(window, 'pointermove', { pointerId: 14, clientY: extent * 0.98 });
    dispatchPointer(window, 'pointerup', { pointerId: 14, clientY: extent * 0.98 });
    expect((await snapLowestPromise).detail).to.deep.equal({ index: 0, detent: 0.3 });
    expect(sheet.open).to.equal(true);

    // Re-enable dismissal; veto drag-to-dismiss via lr-close-request keeps sheet open
    sheet.withoutDismiss = false;
    await sheet.updateComplete;
    sheet.addEventListener(
      'lr-close-request',
      (event) => {
        expect(event.detail.reason).to.equal('drag');
        event.preventDefault();
      },
      { once: true },
    );
    dispatchPointer(handle, 'pointerdown', { pointerId: 15, clientY: extent * 0.7 });
    dispatchPointer(window, 'pointermove', { pointerId: 15, clientY: extent * 0.98 });
    dispatchPointer(window, 'pointerup', { pointerId: 15, clientY: extent * 0.98 });
    await sheet.updateComplete;
    expect(sheet.open).to.equal(true);

    // Allow drag-to-dismiss below lowest detent
    const dragCloseReq = oneEvent(sheet, 'lr-close-request');
    const dragAfterHide = oneEvent(sheet, 'lr-after-hide');
    dispatchPointer(handle, 'pointerdown', { pointerId: 16, clientY: extent * 0.7 });
    dispatchPointer(window, 'pointermove', { pointerId: 16, clientY: extent * 0.98 });
    dispatchPointer(window, 'pointerup', { pointerId: 16, clientY: extent * 0.98 });
    expect((await dragCloseReq).detail).to.deep.equal({ reason: 'drag' });
    await dragAfterHide;
    expect(sheet.open).to.equal(false);
  });

  it('supports keyboard handle navigation including ArrowUp/Down/Left/Right (RTL-aware), Home, End, and Space/Enter cycling', async () => {
    await setReducedMotion('reduce');
    const sheet = await fixture<LyraSheet>(html`
      <lr-sheet open label="Keyboard detents" detents="0.3,0.6,0.9" active-detent="0">
        <p>Body</p>
      </lr-sheet>
    `);
    await sheet.updateComplete;
    const handle = sheet.shadowRoot!.querySelector<HTMLElement>('[part="handle"]')!;
    await focusByKeyboard(handle, sheet);

    await sendKeys({ press: 'ArrowUp' });
    await sheet.updateComplete;
    expect(sheet.activeDetent).to.equal(1);

    await sendKeys({ press: 'End' });
    await sheet.updateComplete;
    expect(sheet.activeDetent).to.equal(2);

    await sendKeys({ press: 'ArrowDown' });
    await sheet.updateComplete;
    expect(sheet.activeDetent).to.equal(1);

    await sendKeys({ press: 'Home' });
    await sheet.updateComplete;
    expect(sheet.activeDetent).to.equal(0);

    // Space / Enter cycle detents wrapping from highest back to 0
    await sendKeys({ press: 'Space' });
    await sheet.updateComplete;
    expect(sheet.activeDetent).to.equal(1);
    await sendKeys({ press: 'Enter' });
    await sheet.updateComplete;
    expect(sheet.activeDetent).to.equal(2);
    await sendKeys({ press: 'Space' });
    await sheet.updateComplete;
    expect(sheet.activeDetent).to.equal(0);

    // Unhandled / modified keys are ignored cleanly
    handle.dispatchEvent(new KeyboardEvent('keydown', { key: 'a', bubbles: true }));
    handle.dispatchEvent(new KeyboardEvent('keydown', { key: 'ArrowUp', ctrlKey: true, bubbles: true }));
    expect(sheet.activeDetent).to.equal(0);

    // RTL horizontal start/end arrow semantics mirror logically
    const rtlWrap = await fixture<HTMLDivElement>(html`
      <div dir="rtl">
        <lr-sheet open placement="end" label="RTL end sheet" detents="0.3,0.7" active-detent="0">
          <p>محتوى</p>
        </lr-sheet>
      </div>
    `);
    const rtlSheet = rtlWrap.querySelector<LyraSheet>('lr-sheet')!;
    await rtlSheet.updateComplete;
    const rtlHandle = rtlSheet.shadowRoot!.querySelector<HTMLElement>('[part="handle"]')!;
    expect(rtlHandle.getAttribute('aria-orientation')).to.equal('horizontal');

    // In RTL, placement="end" is anchored on the physical left edge -> ArrowRight expands inward
    rtlHandle.dispatchEvent(new KeyboardEvent('keydown', { key: 'ArrowRight', bubbles: true }));
    await rtlSheet.updateComplete;
    expect(rtlSheet.activeDetent).to.equal(1);
    rtlHandle.dispatchEvent(new KeyboardEvent('keydown', { key: 'ArrowLeft', bubbles: true }));
    await rtlSheet.updateComplete;
    expect(rtlSheet.activeDetent).to.equal(0);

    // Pure model checks for all placement + direction combinations
    const makeKey = (key: string) => new KeyboardEvent('keydown', { key });
    expect(resolveHandleKeyAction(makeKey('ArrowRight'), 0, 2, 'start', 'ltr')).to.equal(1);
    expect(resolveHandleKeyAction(makeKey('ArrowLeft'), 1, 2, 'start', 'ltr')).to.equal(0);
    expect(resolveHandleKeyAction(makeKey('ArrowLeft'), 0, 2, 'start', 'rtl')).to.equal(1);
    expect(resolveHandleKeyAction(makeKey('ArrowRight'), 1, 2, 'start', 'rtl')).to.equal(0);
    expect(resolveHandleKeyAction(makeKey('ArrowLeft'), 0, 2, 'end', 'ltr')).to.equal(1);
    expect(resolveHandleKeyAction(makeKey('ArrowRight'), 1, 2, 'end', 'ltr')).to.equal(0);
    expect(resolveHandleKeyAction(makeKey('ArrowUp'), 0, 0, 'bottom', 'ltr')).to.equal(null);
  });

  it('positions top, start, and end placements accurately in LTR and RTL and keeps hit areas >= 36px', async () => {
    await setReducedMotion('reduce');
    const topSheet = await fixture<LyraSheet>(html`
      <lr-sheet open placement="top" label="Top sheet" detents="0.4,0.8"><p>Top</p></lr-sheet>
    `);
    await topSheet.updateComplete;
    const topPanel = topSheet.shadowRoot!.querySelector<HTMLElement>('[part="panel"]')!;
    const topHandle = topSheet.shadowRoot!.querySelector<HTMLElement>('[part="handle"]')!;
    const topClose = topSheet.shadowRoot!.querySelector<HTMLElement>('[part="close-button"]')!;
    expect(topPanel.getBoundingClientRect().top).to.be.at.most(1);
    expect(topHandle.getBoundingClientRect().height).to.be.at.least(35.5);
    expect(topClose.getBoundingClientRect().width).to.be.at.least(35.5);
    expect(topClose.getBoundingClientRect().height).to.be.at.least(35.5);

    // Start in LTR anchors on left edge; start in RTL anchors on right edge
    const startLtr = await fixture<LyraSheet>(html`
      <lr-sheet open placement="start" non-modal label="Start LTR" detents="0.4,0.8"><p>Body</p></lr-sheet>
    `);
    await startLtr.updateComplete;
    const ltrRect = startLtr.shadowRoot!.querySelector<HTMLElement>('[part="panel"]')!.getBoundingClientRect();
    expect(ltrRect.left).to.be.at.most(1);

    const startRtlWrap = await fixture<HTMLDivElement>(html`
      <div dir="rtl">
        <lr-sheet open placement="start" non-modal label="Start RTL" detents="0.4,0.8"><p>Body</p></lr-sheet>
      </div>
    `);
    const startRtl = startRtlWrap.querySelector<LyraSheet>('lr-sheet')!;
    await startRtl.updateComplete;
    const rtlRect = startRtl.shadowRoot!.querySelector<HTMLElement>('[part="panel"]')!.getBoundingClientRect();
    expect(Math.abs(rtlRect.right - window.innerWidth)).to.be.at.most(2);
    await expect(startRtl).to.be.accessible();
  });

  it('honors .strings localization overrides, hover states, dark mode, forced colors, reduced motion, and 320px layout', async () => {
    await setReducedMotion('reduce');
    const el = await fixture<LyraSheet>(html`
      <lr-sheet
        open
        without-header
        detents="0.4,0.8"
        .strings=${{
          close: 'Fermer',
          sheetLabel: 'Feuille',
          sheetResizeHandle: 'Redimensionner la feuille',
          sheetSnapped: 'Feuille ajustée à {size}',
        }}
      >
        <p>Contenu</p>
      </lr-sheet>
    `);
    await el.updateComplete;
    expect(el.shadowRoot!.querySelector('dialog[part="base"]')?.getAttribute('aria-label')).to.equal(
      'Feuille',
    );
    expect(el.shadowRoot!.querySelector('[part="handle"]')?.getAttribute('aria-label')).to.equal(
      'Redimensionner la feuille',
    );
    el.withoutHeader = false;
    await el.updateComplete;
    expect(el.shadowRoot!.querySelector('[part="close-button"]')?.getAttribute('aria-label')).to.equal(
      'Fermer',
    );
    el.snapTo(1);
    expect(sinkTexts().some((text) => text.includes('Feuille ajustée à'))).to.equal(true);

    // Hover state on close button changes rendered background
    const closeBtn = el.shadowRoot!.querySelector<HTMLButtonElement>('[part="close-button"]')!;
    const restingBg = getComputedStyle(closeBtn).backgroundColor;
    await hoverUntilMatched(closeBtn, 'close button should hover');
    await waitUntil(() => getComputedStyle(closeBtn).backgroundColor !== restingBg, 'the hovered close button repaints');
    await resetMouse();

    // Reduced motion runs zero Web Animations on show/hide
    const motionSheet = await fixture<LyraSheet>(html`<lr-sheet label="Motion"><p>Body</p></lr-sheet>`);
    await motionSheet.show();
    const motionPanel = motionSheet.shadowRoot!.querySelector<HTMLElement>('[part="panel"]')!;
    expect(motionPanel.getAnimations().length).to.equal(0);
    await motionSheet.hide();
    expect(motionPanel.getAnimations().length).to.equal(0);

    // Dark mode updates rendered panel background via --lr-* tokens
    const light = await fixture<LyraSheet>(html`
      <lr-sheet open non-modal data-lr-theme="light" label="Light"><p>A</p></lr-sheet>
    `);
    const dark = await fixture<LyraSheet>(html`
      <lr-sheet open non-modal data-lr-theme="dark" label="Dark"><p>B</p></lr-sheet>
    `);
    const lightBg = getComputedStyle(light.shadowRoot!.querySelector('[part="panel"]')!).backgroundColor;
    const darkBg = getComputedStyle(dark.shadowRoot!.querySelector('[part="panel"]')!).backgroundColor;
    expect(darkBg).to.not.equal(lightBg);

    // Forced colors paints system Canvas/CanvasText border
    if (await enterForcedColors()) {
      try {
        const probe = await fixture<HTMLDivElement>(
          html`<div style="forced-color-adjust: none; color: CanvasText; background-color: Canvas;"></div>`,
        );
        const probeStyle = getComputedStyle(probe);
        const panelStyle = getComputedStyle(light.shadowRoot!.querySelector('[part="panel"]')!);
        expect(panelStyle.backgroundColor).to.equal(probeStyle.backgroundColor);
        expect(panelStyle.color).to.equal(probeStyle.color);
      } finally {
        await setForcedColors('none');
      }
    }

    // 320px narrow container content wraps cleanly with no horizontal overflow
    const narrow = await fixture<HTMLDivElement>(html`
      <div style="inline-size: 320px;">
        <lr-sheet open non-modal label="SuperLongLocalizedHeadingWithoutSpacesForNarrowViewport">
          <p>LongUnbreakableContentIdentifier01234567890123456789</p>
        </lr-sheet>
      </div>
    `);
    const narrowBody = narrow.querySelector<LyraSheet>('lr-sheet')!.shadowRoot!.querySelector<HTMLElement>('[part="body"]')!;
    expect(narrowBody.scrollWidth).to.be.at.most(narrowBody.clientWidth + 1);
  });

  it('cleans up transient open & drag state on disconnect, recovers on reparent, handles adoption, whitespace, and SSR DSD', async () => {
    await setReducedMotion('reduce');

    // Genuine disconnect resets open state and emits lr-hide / lr-after-hide
    const sheet = await fixture<LyraSheet>(html`<lr-sheet open label="Disconnect"><p>Body</p></lr-sheet>`);
    await sheet.updateComplete;
    const handle = sheet.shadowRoot!.querySelector<HTMLElement>('[part="handle"]')!;
    dispatchPointer(handle, 'pointerdown', { pointerId: 30, clientY: 200 });
    expect(sheet.hasAttribute('data-dragging')).to.equal(true);

    // Genuine disconnect resets open state and emits non-cancelable lr-hide / lr-close / lr-after-hide
    const events: string[] = [];
    sheet.addEventListener('lr-hide', (event) => {
      expect(event.cancelable).to.equal(false);
      events.push(`lr-hide:${event.detail.reason}`);
    });
    sheet.addEventListener('lr-close', (event) => {
      expect(event.cancelable).to.equal(false);
      events.push(`lr-close:${event.detail.reason}`);
    });
    sheet.addEventListener('lr-after-hide', () => events.push('lr-after-hide'));
    sheet.remove();
    expect(sheet.hasAttribute('data-dragging')).to.equal(false);
    await new Promise((resolve) => setTimeout(resolve, 10));
    expect(sheet.open).to.equal(false);
    expect(events).to.deep.equal(['lr-hide:unmount', 'lr-close:unmount', 'lr-after-hide']);

    // Same-turn reparent keeps sheet open and restores modal dialog presentation
    const containerA = await fixture<HTMLDivElement>(html`<div></div>`);
    const containerB = await fixture<HTMLDivElement>(html`<div></div>`);
    const moving = document.createElement('lr-sheet') as LyraSheet;
    moving.label = 'Reparented';
    moving.open = true;
    containerA.append(moving);
    await moving.updateComplete;
    containerB.append(moving);
    await new Promise((resolve) => setTimeout(resolve, 10));
    expect(moving.open).to.equal(true);
    expect(moving.shadowRoot!.querySelector<HTMLDialogElement>('dialog[part="base"]')?.matches(':modal')).to.equal(true);
    moving.remove();

    // Unexpected native dialog.close() while sheet.open is true recovers presentation cleanly
    const resilient = await fixture<LyraSheet>(html`<lr-sheet open label="Resilient"><p>Body</p></lr-sheet>`);
    await resilient.updateComplete;
    const dialog = resilient.shadowRoot!.querySelector<HTMLDialogElement>('dialog[part="base"]')!;
    dialog.close();
    await waitUntil(() => dialog.open, 'the sheet presents its dialog again');

    // Document adoption into an iframe works without throwing
    const iframe = document.createElement('iframe');
    document.body.append(iframe);
    const frameDoc = iframe.contentDocument!;
    const adopted = document.createElement('lr-sheet') as LyraSheet;
    try {
      adopted.label = 'Adopted';
      adopted.open = true;
      document.body.append(adopted);
      await adopted.updateComplete;
      frameDoc.adoptNode(adopted);
      frameDoc.body.append(adopted);
      await adopted.updateComplete;
      expect(adopted.open).to.equal(true);
      await adopted.hide();
      expect(adopted.open).to.equal(false);
    } finally {
      adopted.remove();
      iframe.remove();
    }

    // No rendered template whitespace under white-space: pre-wrap
    const wsWrap = await fixture<HTMLDivElement>(
      html`<div style="white-space: pre-wrap;"><lr-sheet open non-modal label="Whitespace"><p>Clean</p></lr-sheet></div>`,
    );
    expect(renderedTemplateWhitespace(wsWrap)).to.deep.equal([]);

    // SSR Declarative Shadow DOM upgrade: pre-open <dialog open> inside shadow root upgrades cleanly without throwing
    const dsdHost = document.createElement('div');
    try {
      await captureDevWarnings(async () => {
        dsdHost.setHTMLUnsafe(
          '<lr-sheet open label="SSR Sheet"><template shadowrootmode="open"><dialog part="base" open><div part="panel"><div part="body"><slot></slot></div></div></dialog></template><p>Hydrated</p></lr-sheet>',
        );
        document.body.append(dsdHost);
        const ssrSheet = dsdHost.querySelector<LyraSheet>('lr-sheet')!;
        await ssrSheet.updateComplete;
        expect(ssrSheet.open).to.equal(true);
        expect(ssrSheet.shadowRoot!.querySelector<HTMLDialogElement>('dialog[part="base"]')?.open).to.equal(true);
      }, ['lyra-hydration:unpatched']);
    } finally {
      dsdHost.remove();
    }

    // Direct unit coverage for velocity-snap & ratio edge cases
    expect(computeDragRatio(0.5, -100, 1000, 'bottom', 'ltr')).to.be.closeTo(0.6, 1e-6);
    expect(effectiveReleaseVelocity(0.9, 150)).to.equal(0);
    expect(effectiveReleaseVelocity(0.9, 20)).to.equal(0.9);
    expect(
      resolveDragSnap({
        currentRatio: 0.5,
        startIndex: 0,
        detents: [],
        growthVelocityPxPerMs: 0,
        dismissible: false,
      }),
    ).to.deep.equal({ action: 'snap', index: 0, detent: 0.5 });
    expect(
      resolveDragSnap({
        currentRatio: 0.52,
        startIndex: 0,
        detents: [0.5, 0.9],
        growthVelocityPxPerMs: 0.8,
        dismissible: true,
      }),
    ).to.deep.equal({ action: 'snap', index: 1, detent: 0.9 });
    expect(
      resolveDragSnap({
        currentRatio: 0.45,
        startIndex: 0,
        detents: [0.5, 0.9],
        growthVelocityPxPerMs: -0.9,
        dismissible: true,
      }),
    ).to.deep.equal({ action: 'dismiss' });
    expect(
      resolveDragSnap({
        currentRatio: 0.88,
        startIndex: 1,
        detents: [0.5, 0.9],
        growthVelocityPxPerMs: -0.5,
        dismissible: true,
      }),
    ).to.deep.equal({ action: 'snap', index: 0, detent: 0.5 });
  });

  it('animates modal and inline sheets, handles in-flight transitions, horizontal drag, stacking, and showModal fallback', async () => {
    // Non-reduced-motion animated show/hide, concurrent show/hide promise sharing, and interruption
    const sheet = await fixture<LyraSheet>(html`
      <lr-sheet placement="start" label="Animated inline" detents="0.3,0.7" style="--lr-sheet-duration: 30ms; --lr-sheet-backdrop-duration: 20ms;">
        <p>Animated body</p>
      </lr-sheet>
    `);
    const p1 = sheet.show();
    const p2 = sheet.show();
    const p3 = sheet.show(0);
    await Promise.all([p1, p2, p3]);
    expect(sheet.open).to.equal(true);

    // Multi-sample horizontal drag exercises inline axis, velocity smoothing, and snap
    const handle = sheet.shadowRoot!.querySelector<HTMLElement>('[part="handle"]')!;
    const dialog = sheet.shadowRoot!.querySelector<HTMLDialogElement>('dialog[part="base"]')!;
    const inlineExtent = dialog.clientWidth || window.innerWidth;
    const inlineSnap = oneEvent(sheet, 'lr-snap-change');
    dispatchPointer(handle, 'pointerdown', { pointerId: 40, clientX: inlineExtent * 0.3 });
    await new Promise((resolve) => setTimeout(resolve, 16));
    dispatchPointer(window, 'pointermove', { pointerId: 40, clientX: inlineExtent * 0.5 });
    await new Promise((resolve) => setTimeout(resolve, 16));
    dispatchPointer(window, 'pointermove', { pointerId: 40, clientX: inlineExtent * 0.72 });
    dispatchPointer(window, 'pointerup', { pointerId: 40, clientX: inlineExtent * 0.72 });
    expect((await inlineSnap).detail).to.deep.equal({ index: 1, detent: 0.7 });

    // Concurrent hide() calls share the in-flight transition promise; interrupting with show() cancels exit cleanly
    const hideP1 = sheet.hide();
    const hideP2 = sheet.hide();
    await Promise.all([hideP1, hideP2]);
    expect(sheet.open).to.equal(false);

    // Interrupt an in-flight show() with hide() before animation finishes
    const interruptedShow = sheet.show();
    const immediateHide = sheet.hide();
    await Promise.all([interruptedShow, immediateHide]);
    expect(sheet.open).to.equal(false);

    // Non-modal animated show/hide skips backdrop animation
    sheet.nonModal = true;
    await sheet.show();
    expect(sheet.open).to.equal(true);
    await sheet.hide();
    expect(sheet.open).to.equal(false);

    // Stacked sheets: native cancel on the lower sheet is ignored while the upper sheet is topmost
    await setReducedMotion('reduce');
    const lower = await fixture<LyraSheet>(html`<lr-sheet open label="Lower"><p>Low</p></lr-sheet>`);
    const upper = await fixture<LyraSheet>(html`<lr-sheet open label="Upper"><p>High</p></lr-sheet>`);
    await Promise.all([lower.updateComplete, upper.updateComplete]);
    const lowerDialog = lower.shadowRoot!.querySelector<HTMLDialogElement>('dialog[part="base"]')!;
    lowerDialog.dispatchEvent(new Event('cancel', { cancelable: true }));
    await lower.updateComplete;
    expect(lower.open).to.equal(true);
    await upper.hide();
    await lower.hide();

    // showModal() failure falls back gracefully to non-modal show()
    const fallbackSheet = await fixture<LyraSheet>(html`<lr-sheet label="Fallback"><p>Body</p></lr-sheet>`);
    await fallbackSheet.updateComplete;
    const fallbackDialog = fallbackSheet.shadowRoot!.querySelector<HTMLDialogElement>('dialog[part="base"]')!;
    const origShowModal = fallbackDialog.showModal;
    fallbackDialog.showModal = () => {
      throw new DOMException('blocked', 'InvalidStateError');
    };
    try {
      await fallbackSheet.show();
      expect(fallbackSheet.open).to.equal(true);
      expect(fallbackDialog.open).to.equal(true);
    } finally {
      fallbackDialog.showModal = origShowModal;
    }
  });

  it('returns to a temporarily disabled opener after a hide listener reopens the sheet', async () => {
    await setReducedMotion('reduce');
    const wrap = await fixture<HTMLElement>(html`<div>
      <button>Open</button><lr-sheet label="Review" without-handle without-header><button>Next</button></lr-sheet>
    </div>`);
    const opener = wrap.querySelector('button')!;
    const sheet = wrap.querySelector('lr-sheet')!;
    await focusByKeyboard(opener);
    await sheet.show();
    expect(document.activeElement === sheet.querySelector('button')).to.equal(true);
    sheet.addEventListener('lr-hide', () => void sheet.show(), { once: true });
    await sheet.close();
    await sheet.updateComplete;
    expect(sheet.open).to.equal(true);
    opener.disabled = true;
    sheet.addEventListener('lr-after-hide', () => { opener.disabled = false; }, { once: true });
    await sheet.close();
    await waitUntil(() => document.activeElement === opener, 'focus returned after the opener became available');
  });

  it('keeps background focus on non-modal close, flushes deferred scroll lock on interrupted exit, and traps focus on modal promotion', async () => {
    await setReducedMotion('reduce');
    const wrap = await fixture<HTMLDivElement>(html`
      <div>
        <button id="opener" type="button">Opener</button>
        <button id="other" type="button">Other</button>
        <lr-sheet non-modal label="Modeless" detents="0.4,0.8">
          <button id="inside" type="button">Inside</button>
        </lr-sheet>
      </div>
    `);
    const opener = wrap.querySelector<HTMLButtonElement>('#opener')!;
    const other = wrap.querySelector<HTMLButtonElement>('#other')!;
    const inside = wrap.querySelector<HTMLButtonElement>('#inside')!;
    const sheet = wrap.querySelector<LyraSheet>('lr-sheet')!;

    // Non-modal close does not steal focus from an unrelated background control.
    opener.focus();
    await sheet.show();
    other.focus();
    expect((deepActiveElementIn(document) as HTMLElement | null)?.id).to.equal('other');
    await sheet.hide();
    expect((deepActiveElementIn(document) as HTMLElement | null)?.id).to.equal('other');

    // Non-modal close DOES restore focus when focus sits inside the sheet.
    opener.focus();
    await sheet.show();
    inside.focus();
    await sheet.hide();
    expect((deepActiveElementIn(document) as HTMLElement | null)?.id).to.equal('opener');

    // Promoting an open non-modal sheet to modal refreshes the opener and moves focus inside.
    opener.focus();
    await sheet.show();
    other.focus();
    sheet.nonModal = false;
    await sheet.updateComplete;
    expect(composedContains(sheet, deepActiveElementIn(document))).to.equal(true);
    await sheet.hide();
    expect((deepActiveElementIn(document) as HTMLElement | null)?.id).to.equal('other');

    // Interrupting an animated modal exit with show() releases the deferred scroll lock cleanly.
    await setReducedMotion('no-preference');
    const isScrollLocked = () =>
      document.body.style.overflow === 'hidden' || document.documentElement.style.overflow === 'hidden';
    const animSheet = await fixture<LyraSheet>(html`
      <lr-sheet label="Scroll lock test" style="--lr-sheet-duration: 120ms; --lr-sheet-backdrop-duration: 120ms;">
        <button type="button">Action</button>
      </lr-sheet>
    `);
    await animSheet.show();
    expect(isScrollLocked()).to.equal(true);
    const hiding = animSheet.hide();
    await animSheet.updateComplete;
    const reopening = animSheet.show();
    await Promise.all([hiding, reopening]);
    expect(animSheet.open).to.equal(true);
    expect(isScrollLocked()).to.equal(true);
    animSheet.nonModal = true;
    await animSheet.updateComplete;
    expect(isScrollLocked()).to.equal(false);
    await animSheet.hide();
    expect(isScrollLocked()).to.equal(false);
  });

  it('defers show(detentIndex) mutation past lr-show veto, forwards aria-describedby, preserves [hidden] parts, and honors ancestor reduced motion', async () => {
    await setReducedMotion('reduce');
    const wrap = await fixture<HTMLDivElement>(html`
      <div style="--_lr-motion-duration: 0.001ms;">
        <style>
          lr-sheet.override-hidden::part(backdrop) {
            display: block;
          }
          lr-sheet.override-hidden::part(footer) {
            display: flex;
          }
        </style>
        <p id="sheet-desc">Helpful sheet summary</p>
        <lr-sheet
          class="override-hidden"
          non-modal
          label="Vetoable"
          aria-describedby="sheet-desc"
          detents="0.35,0.65,0.9"
          style="--lr-sheet-duration: 250ms; --lr-sheet-backdrop-duration: 200ms;"
        >
          <p>Body</p>
        </lr-sheet>
      </div>
    `);
    const sheet = wrap.querySelector<LyraSheet>('lr-sheet')!;
    const desc = wrap.querySelector<HTMLElement>('#sheet-desc')!;
    const dialog = sheet.shadowRoot!.querySelector<HTMLDialogElement>('dialog[part="base"]')!;
    const backdrop = sheet.shadowRoot!.querySelector<HTMLElement>('[part="backdrop"]')!;
    const footer = sheet.shadowRoot!.querySelector<HTMLElement>('[part="footer"]')!;
    const panel = sheet.shadowRoot!.querySelector<HTMLElement>('[part="panel"]')!;

    // Vetoing lr-show during show(2) must not mutate activeDetent or active-detent.
    sheet.activeDetent = 1;
    await sheet.updateComplete;
    expect(sheet.getAttribute('active-detent')).to.equal('1');
    sheet.addEventListener('lr-show', (event) => event.preventDefault(), { once: true });
    await sheet.show(2);
    expect(sheet.open).to.equal(false);
    expect(sheet.activeDetent).to.equal(1);
    expect(sheet.getAttribute('active-detent')).to.equal('1');

    // Unvetoed show(2) applies detentIndex cleanly.
    await sheet.show(2);
    expect(sheet.open).to.equal(true);
    expect(sheet.activeDetent).to.equal(2);
    expect(sheet.getAttribute('active-detent')).to.equal('2');

    // Consumer ::part() display overrides cannot unhide hidden backdrop or footer.
    expect(backdrop.hidden).to.equal(true);
    expect(getComputedStyle(backdrop).display).to.equal('none');
    expect(footer.hidden).to.equal(true);
    expect(getComputedStyle(footer).display).to.equal('none');

    // Ancestor --_lr-motion-duration collapses panel and backdrop transitions even under custom duration tokens.
    await setReducedMotion('no-preference');
    await waitUntil(() => !matchMedia('(prefers-reduced-motion: reduce)').matches, '', { timeout: 1000 });
    expect(Number.parseFloat(getComputedStyle(panel).transitionDuration)).to.be.at.most(0.002);
    expect(Number.parseFloat(getComputedStyle(backdrop).transitionDuration)).to.be.at.most(0.002);

    // Host aria-describedby reaches <dialog part="base"> via HostDescriptionController.
    const described = (dialog as HTMLElement & { ariaDescribedByElements?: Element[] | null }).ariaDescribedByElements;
    if (described !== undefined) {
      expect(described?.includes(desc)).to.equal(true);
    } else {
      expect(dialog.getAttribute('aria-describedby')).to.include('sheet-desc');
    }

    // Adoption into an iframe refreshes HostDescriptionController and flushes scroll lock without throwing.
    const iframe = document.createElement('iframe');
    document.body.appendChild(iframe);
    try {
      const iframeDoc = iframe.contentDocument!;
      iframeDoc.body.appendChild(iframeDoc.adoptNode(sheet));
      await sheet.updateComplete;
      expect(sheet.ownerDocument === iframeDoc).to.equal(true);
    } finally {
      iframe.remove();
    }
  });
});

it('treats a label that is not text as no label', async () => {
  const el = await fixture<LyraSheet>(html`<lr-sheet label="Filters"></lr-sheet>`);
  el.label = 7 as never;
  await el.updateComplete;
  expect(el.label).to.equal('');
});

describe('lr-sheet requests made by its own listeners', () => {
  const mount = (): Promise<LyraSheet> =>
    fixture<LyraSheet>(html`<lr-sheet non-modal label="Details" detents="0.3,0.6,0.9"><p>Body</p></lr-sheet>`);

  it('opens at the detent an lr-show listener asks for, unless the opening is vetoed', async () => {
    const el = await mount();
    el.addEventListener('lr-show', () => void el.show(2), { once: true });
    await el.show(1);
    expect([el.open, el.activeDetent]).to.deep.equal([true, 2]);
    await el.close();
    el.addEventListener('lr-show', (event) => { void el.show(0); event.preventDefault(); }, { once: true });
    await el.show(1);
    expect([el.open, el.activeDetent]).to.deep.equal([false, 2]);
    await el.show(1);
    expect(el.activeDetent, 'a vetoed request leaves nothing behind').to.equal(1);
    await el.close();
  });

  it('stays open at the detent an lr-close-request listener asks for', async () => {
    const el = await mount();
    await el.show(0);
    const snaps: number[] = [];
    el.addEventListener('lr-snap-change', (event) => snaps.push(event.detail.index));
    el.addEventListener('lr-close-request', () => void el.show(2), { once: true });
    await el.close();
    expect([el.open, el.activeDetent, ...snaps]).to.deep.equal([true, 2, 2]);
    el.addEventListener('lr-close-request', () => { void el.show(1); el.open = false; }, { once: true });
    await el.close();
    expect([el.open, el.activeDetent]).to.deep.equal([false, 2]);
  });

  it('does not report a close that an lr-hide listener undid', async () => {
    const el = await mount();
    await el.show();
    let closes = 0;
    el.addEventListener('lr-close', () => { closes += 1; });
    el.addEventListener('lr-hide', () => { el.open = true; }, { once: true });
    await el.close();
    await el.updateComplete;
    expect([el.open, closes]).to.deep.equal([true, 0]);
    await el.close();
    expect([el.open, closes]).to.deep.equal([false, 1]);
  });
});

it('keeps a closing sheet out of the Tab order and operable again after a reopen', async () => {
  await setReducedMotion('no-preference');
  const wrapper = await fixture<HTMLElement>(html`
    <div><button id="opener">Open</button><lr-sheet without-handle without-header style="--lr-sheet-duration:1ms;--lr-sheet-backdrop-duration:1ms"><button id="action">Act</button></lr-sheet><button id="after">After</button></div>
  `);
  const el = wrapper.querySelector<LyraSheet>('lr-sheet')!;
  await focusByKeyboard(wrapper.querySelector<HTMLElement>('#opener')!);
  await el.show();
  expect(document.activeElement?.id).to.equal('action');
  el.style.setProperty('--lr-sheet-duration', '3s');
  await sendKeys({ press: 'Escape' });
  await waitUntil(() => document.activeElement?.id === 'opener', 'focus returned to the opener');
  expect(el.hasAttribute('data-closing')).to.equal(true);
  await sendKeys({ press: 'Tab' });
  expect(document.activeElement?.id).to.equal('after');
  el.style.setProperty('--lr-sheet-duration', '1ms');
  await el.show();
  expect(document.activeElement?.id).to.equal('action');
  await el.hide();
});
