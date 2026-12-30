import { expectStaleAttribute } from '../../../../test/expected-stale-attributes.js';
import { pageOverflow } from '../../../../test/scroll-lock-state.js';
import { expectLocaleFallback } from '../../../../test/expected-locale-fallbacks.js';
import { fixture, expect, html, oneEvent, waitUntil } from '@open-wc/testing';
import { sendKeys } from '@web/test-runner-commands';
import '../../lr-tour.js';
import type { LyraTour, LyraTourStep } from '../../lr-tour.js';
import '../../lr-dialog.js';
import type { LyraDialog } from '../../lr-dialog.js';
import '../../lr-popover.js';
import type { LyraPopover } from '../../lr-popover.js';
import { __setAnchoredOverlayRuntimeLoaderForTesting, type AnchoredOverlayRuntime } from '../../../internal/anchored-overlay-runtime.js';
import { focusByKeyboard } from '../../../../test/wtr-focus.js';
import { TourComposedFocusTarget, makeSteps, targetButtons, focusedDescriptor } from '../../../../test/tour-fixtures.js';
import { waitFor } from '../../../../test/frames.js';
import { hitDescriptor, press } from '../../../../test/tour-fixtures.js';

// These fixtures deliberately verify that retired attributes remain inert.
expectStaleAttribute('lr-tour', 'show-progress');

if (!customElements.get('tour-composed-focus-target')) {
  customElements.define('tour-composed-focus-target', TourComposedFocusTarget);
}

const motionMatchMedia = (ownerWindow: Window, matches: boolean): typeof window.matchMedia => {
  const originalMatchMedia = ownerWindow.matchMedia;
  return (query: string) => {
    const nativeQuery = originalMatchMedia.call(ownerWindow, query);
    return new Proxy(nativeQuery, {
      get(target, property) {
        if (property === 'matches') return matches;
        const value = Reflect.get(target, property, target);
        return typeof value === 'function' ? value.bind(target) : value;
      },
    });
  };
};

expectLocaleFallback('ar-EG', ['next', 'previous', 'tourSkip', 'tourStepOf']);

expectLocaleFallback('fr-test-tour', ['next', 'previous', 'tourSkip']);

describe('lr-tour: target, tab', () => {
  it('step.interactiveTarget restores real pointer/click reachability to the live target', async () => {
    const el = (await fixture(
      html`<div>
        <lr-tour .steps=${makeSteps(1, () => ({ interactiveTarget: true }))}></lr-tour>
        <button id="tour-target-0" style="position:fixed; top:200px; left:200px; width:100px; height:40px;">
          target 0
        </button>
      </div>`,
    )) as HTMLDivElement;
    const tour = el.querySelector('lr-tour') as LyraTour;
    const targetButton = el.querySelector('#tour-target-0') as HTMLButtonElement;
    let clicked = false;
    targetButton.addEventListener('click', () => (clicked = true));

    tour.start();
    await tour.updateComplete;
    await waitFor(
      () => (tour.shadowRoot!.querySelector('[part="backdrop"]') as SVGElement | null)?.style.clipPath,
      (value) => !!value && value.length > 0,
    );

    const rect = targetButton.getBoundingClientRect();
    const cx = rect.left + rect.width / 2;
    const cy = rect.top + rect.height / 2;
    const hit = document.elementFromPoint(cx, cy);
    expect(hitDescriptor(hit)).to.equal(hitDescriptor(targetButton));

    targetButton.click();
    expect(clicked).to.be.true;
  });

  it('makes an interactive-target step nonmodal and provides an explicit Tab route to and from the target', async () => {
    const el = (await fixture(
      html`<div>
        <lr-tour .steps=${makeSteps(1, () => ({ interactiveTarget: true }))} open></lr-tour>
        <button id="tour-target-0">Interactive target</button>
      </div>`,
    )) as HTMLDivElement;
    const tour = el.querySelector('lr-tour') as LyraTour;
    const target = el.querySelector('#tour-target-0') as HTMLButtonElement;
    await tour.updateComplete;
    const popover = tour.shadowRoot!.querySelector('[part="popover"]') as HTMLElement;
    expect(popover.getAttribute('aria-modal')).to.equal('false');

    const next = tour.shadowRoot!.querySelector('[part="next-button"]') as HTMLButtonElement;
    next.focus();
    press(next, 'Tab');
    expect(document.activeElement?.id).to.equal(target.id);

    press(target, 'Tab', { shiftKey: true });
    expect((tour.shadowRoot!.activeElement as HTMLElement | null)?.getAttribute('part')).to.equal('next-button');
  });

  it('yields Tab to a modal dialog stacked above an interactive-target step', async () => {
    const el = (await fixture(
      html`<div>
        <lr-tour .steps=${makeSteps(1, () => ({ interactiveTarget: true }))} open></lr-tour>
        <div id="tour-target-0"><button>Open dialog</button></div>
        <lr-dialog id="stacked-dialog" label="Dialog" style="--show-duration: 0ms; --hide-duration: 0ms">
          <button id="dialog-first">First dialog control</button>
          <button id="dialog-second">Second dialog control</button>
        </lr-dialog>
      </div>`,
    )) as HTMLDivElement;
    const tour = el.querySelector('lr-tour') as LyraTour;
    const dialog = el.querySelector('#stacked-dialog') as LyraDialog;
    await tour.updateComplete;

    dialog.open = true;
    await dialog.updateComplete;
    const first = el.querySelector('#dialog-first') as HTMLButtonElement;
    first.focus();
    await sendKeys({ press: 'Tab' });

    expect(focusedDescriptor()).to.include('#dialog-second');
  });

  it('yields Tab to a nonmodal popover stacked above an interactive-target step', async () => {
    const el = (await fixture(
      html`<div>
        <lr-tour .steps=${makeSteps(1, () => ({ interactiveTarget: true }))} open></lr-tour>
        <button id="tour-target-0">Open popover</button>
        <lr-popover
          id="stacked-popover"
          for="tour-target-0"
          style="--show-duration: 0ms; --hide-duration: 0ms"
        >
          <button id="popover-first">First popover control</button>
          <button id="popover-second">Second popover control</button>
        </lr-popover>
      </div>`,
    )) as HTMLDivElement;
    const tour = el.querySelector('lr-tour') as LyraTour;
    const popover = el.querySelector('#stacked-popover') as LyraPopover;
    await tour.updateComplete;

    await popover.show();
    await popover.updateComplete;
    const first = el.querySelector('#popover-first') as HTMLButtonElement;
    first.focus();
    await sendKeys({ press: 'Tab' });

    expect(focusedDescriptor()).to.include('#popover-second');
  });

  it('does not steal focus from a still-valid interactive target on a same-step steps replacement', async () => {
    const steps = makeSteps(1, () => ({ interactiveTarget: true }));
    const el = (await fixture(
      html`<div>
        <lr-tour .steps=${steps} open></lr-tour>
        <button id="tour-target-0">Interactive target</button>
      </div>`,
    )) as HTMLDivElement;
    const tour = el.querySelector('lr-tour') as LyraTour;
    const target = el.querySelector('#tour-target-0') as HTMLButtonElement;
    await tour.updateComplete;

    target.focus();
    expect(document.activeElement?.id).to.equal(target.id);
    tour.steps = [{ ...steps[0]!, heading: 'Updated heading' }];
    await tour.updateComplete;

    expect(document.activeElement?.id).to.equal(target.id);
    expect(tour.shadowRoot!.querySelector('[part="heading"]')?.textContent).to.equal('Updated heading');
  });

  it('returns focus to the panel when a same-index steps replacement changes or removes the interactive target', async () => {
    const steps = makeSteps(1, () => ({ interactiveTarget: true }));
    const el = (await fixture(
      html`<div>
        <lr-tour .steps=${steps} open></lr-tour>
        <button id="tour-target-0">Original target</button>
        <button id="replacement-target">Replacement target</button>
      </div>`,
    )) as HTMLDivElement;
    const tour = el.querySelector('lr-tour') as LyraTour;
    const original = el.querySelector('#tour-target-0') as HTMLButtonElement;
    const replacement = el.querySelector('#replacement-target') as HTMLButtonElement;
    await tour.updateComplete;

    original.focus();
    tour.steps = [{ ...steps[0]!, target: '#replacement-target' }];
    await tour.updateComplete;
    await waitFor(focusedDescriptor, (value) => value.includes('[part=popover]'));
    expect(focusedDescriptor()).to.include('[part=popover]');

    replacement.focus();
    replacement.remove();
    tour.steps = [{ ...steps[0]!, target: '#missing-replacement' }];
    await tour.updateComplete;
    await waitFor(focusedDescriptor, (value) => value.includes('[part=popover]'));
    expect(focusedDescriptor()).to.include('[part=popover]');
  });

  it('routes Tab only at the boundaries of a multi-control interactive target subtree', async () => {
    const el = (await fixture(
      html`<div>
        <lr-tour .steps=${makeSteps(1, () => ({ interactiveTarget: true }))} open></lr-tour>
        <div id="tour-target-0">
          <button id="target-first">First target control</button>
          <button id="target-last">Last target control</button>
        </div>
      </div>`,
    )) as HTMLDivElement;
    const tour = el.querySelector('lr-tour') as LyraTour;
    const first = el.querySelector('#target-first') as HTMLButtonElement;
    const last = el.querySelector('#target-last') as HTMLButtonElement;
    await tour.updateComplete;

    const next = tour.shadowRoot!.querySelector('[part="next-button"]') as HTMLButtonElement;
    next.focus();
    press(next, 'Tab');
    expect(document.activeElement?.id).to.equal(first.id);

    const internalTab = new KeyboardEvent('keydown', {
      key: 'Tab',
      bubbles: true,
      cancelable: true,
    });
    first.dispatchEvent(internalTab);
    expect(internalTab.defaultPrevented).to.be.false;

    const boundaryTab = new KeyboardEvent('keydown', {
      key: 'Tab',
      bubbles: true,
      cancelable: true,
    });
    last.focus();
    last.dispatchEvent(boundaryTab);
    expect(boundaryTab.defaultPrevented).to.be.true;
    expect((tour.shadowRoot!.activeElement as HTMLElement | null)?.getAttribute('part')).to.equal('skip-button');

    const panelFirst = tour.shadowRoot!.querySelector('[part="skip-button"]') as HTMLButtonElement;
    panelFirst.focus();
    press(panelFirst, 'Tab', { shiftKey: true });
    expect(document.activeElement?.id).to.equal(last.id);
  });

  it('bounds Tab across nested and forwarded target controls using their live availability', async () => {
    const el = (await fixture(
      html`<div>
        <lr-tour .steps=${makeSteps(1, () => ({ interactiveTarget: true }))} open></lr-tour>
        <tour-composed-focus-target id="tour-target-0">
          <button id="forwarded-target-control">Forwarded</button>
          <button id="inert-target-control" inert>Inert</button>
        </tour-composed-focus-target>
        <button id="unrelated-page-control">Unrelated</button>
      </div>`,
    )) as HTMLDivElement;
    const tour = el.querySelector('lr-tour') as LyraTour;
    const target = el.querySelector('tour-composed-focus-target') as TourComposedFocusTarget;
    const first = target.shadowRoot!.querySelector('#shadow-target-first') as HTMLButtonElement;
    const last = target.shadowRoot!.querySelector('#shadow-target-last') as HTMLButtonElement;
    const forwarded = target.querySelector('#forwarded-target-control') as HTMLButtonElement;
    const unrelated = el.querySelector('#unrelated-page-control') as HTMLButtonElement;
    await tour.updateComplete;

    const panelLast = tour.shadowRoot!.querySelector('[part="next-button"]') as HTMLButtonElement;
    panelLast.focus();
    press(panelLast, 'Tab');
    expect(focusedDescriptor()).to.include('shadow-target-first');

    last.disabled = true;
    forwarded.focus();
    press(forwarded, 'Tab');
    expect((tour.shadowRoot!.activeElement as HTMLElement | null)?.getAttribute('part')).to.equal('skip-button');

    first.focus();
    press(first, 'Tab', { shiftKey: true });
    expect((tour.shadowRoot!.activeElement as HTMLElement | null)?.getAttribute('part')).to.equal('next-button');

    unrelated.focus();
    press(unrelated, 'Tab');
    expect((tour.shadowRoot!.activeElement as HTMLElement | null)?.getAttribute('part')).to.equal('skip-button');
  });

  it('routes Shift+Tab from focus outside both the panel and the target to the target\'s own last control', async () => {
    const el = (await fixture(
      html`<div>
        <lr-tour .steps=${makeSteps(1, () => ({ interactiveTarget: true }))} open></lr-tour>
        <div id="tour-target-0">
          <button id="target-first">First target control</button>
          <button id="target-last">Last target control</button>
        </div>
        <button id="unrelated-page-control">Unrelated</button>
      </div>`,
    )) as HTMLDivElement;
    const tour = el.querySelector('lr-tour') as LyraTour;
    const unrelated = el.querySelector('#unrelated-page-control') as HTMLButtonElement;
    await tour.updateComplete;

    unrelated.focus();
    press(unrelated, 'Tab', { shiftKey: true });
    expect(document.activeElement?.id).to.equal('target-last');
  });

  it('yields Tab to a modal overlay stacked above an interactive-target step', async () => {
    const el = (await fixture(
      html`<div>
        <lr-tour .steps=${makeSteps(1, () => ({ interactiveTarget: true }))} open></lr-tour>
        <div id="tour-target-0"><button id="target-open">Open</button></div>
        <lr-dialog id="dlg" label="Dialog">
          <button id="dlg-first">First</button>
          <button id="dlg-second">Second</button>
        </lr-dialog>
      </div>`,
    )) as HTMLDivElement;
    const tour = el.querySelector('lr-tour') as LyraTour;
    const dialog = el.querySelector('#dlg') as LyraDialog;
    const dlgFirst = el.querySelector('#dlg-first') as HTMLButtonElement;
    await tour.updateComplete;

    dialog.open = true;
    await dialog.updateComplete;
    dlgFirst.focus();
    await sendKeys({ press: 'Tab' });
    expect(document.activeElement?.id).to.equal('dlg-second');
  });

  it('yields Tab to a nonmodal overlay stacked above an interactive-target step', async () => {
    const el = (await fixture(
      html`<div>
        <lr-tour .steps=${makeSteps(1, () => ({ interactiveTarget: true }))} open></lr-tour>
        <div id="tour-target-0"><button id="target-open">Open</button></div>
        <button id="pop-anchor">Anchor</button>
        <lr-popover id="pop" for="pop-anchor" style="--show-duration: 0ms; --hide-duration: 0ms">
          <button id="pop-first">First</button>
          <button id="pop-second">Second</button>
        </lr-popover>
      </div>`,
    )) as HTMLDivElement;
    const tour = el.querySelector('lr-tour') as LyraTour;
    const pop = el.querySelector('#pop') as LyraPopover;
    const popFirst = el.querySelector('#pop-first') as HTMLButtonElement;
    await tour.updateComplete;

    await pop.show();
    popFirst.focus();
    await sendKeys({ press: 'Tab' });
    expect(document.activeElement?.id).to.equal('pop-second');
  });

  it('leaves Tab untouched when focus sits on the popover container itself moving forward, and routes it to the target when moving backward', async () => {
    const el = (await fixture(
      html`<div>
        <lr-tour .steps=${makeSteps(1, () => ({ interactiveTarget: true }))} open></lr-tour>
        <button id="tour-target-0">Interactive target</button>
      </div>`,
    )) as HTMLDivElement;
    const tour = el.querySelector('lr-tour') as LyraTour;
    await tour.updateComplete;
    const popover = tour.shadowRoot!.querySelector('[part="popover"]') as HTMLElement;

    popover.focus();
    const forwardEvt = new KeyboardEvent('keydown', { key: 'Tab', bubbles: true, composed: true, cancelable: true });
    popover.dispatchEvent(forwardEvt);
    // Focus is on the dialog container itself (neither a panel control nor the target's own
    // focusables) moving forward -- left alone for the browser's own default Tab order.
    expect(forwardEvt.defaultPrevented).to.be.false;

    popover.focus();
    press(popover, 'Tab', { shiftKey: true });
    expect(document.activeElement?.id).to.equal('tour-target-0');
  });

  it('lets a plain, non-boundary Tab press pass through untouched from the middle of a multi-control panel', async () => {
    const el = (await fixture(
      html`<div>
        <lr-tour .steps=${makeSteps(2, () => ({ interactiveTarget: true }))} open></lr-tour>
        ${targetButtons(2)}
      </div>`,
    )) as HTMLDivElement;
    const tour = el.querySelector('lr-tour') as LyraTour;
    await tour.updateComplete;
    // Advance to the second step so the Previous control is enabled (not disabled-and-excluded),
    // giving the panel three focusable controls: previous, skip, next.
    tour.next();
    await tour.updateComplete;
    await waitFor(
      () => (tour.shadowRoot!.activeElement as HTMLElement | null)?.getAttribute('part'),
      (partName) => partName === 'popover',
    );

    const skip = tour.shadowRoot!.querySelector('[part="skip-button"]') as HTMLButtonElement;
    skip.focus();
    const evt = new KeyboardEvent('keydown', { key: 'Tab', bubbles: true, composed: true, cancelable: true });
    skip.dispatchEvent(evt);
    // "skip" sits in the *middle* of [previous, skip, next] -- neither a first-control-with-Shift
    // nor a last-control-with-forward-Tab boundary, so this is left alone.
    expect(evt.defaultPrevented).to.be.false;
  });

  it('recovers focus to the popover itself when Tab is pressed and neither the panel nor the target has any focusable content', async () => {
    const el = (await fixture(
      html`<div>
        <style>
          lr-tour::part(previous-button),
          lr-tour::part(skip-button),
          lr-tour::part(next-button) {
            display: none;
          }
        </style>
        <lr-tour .steps=${makeSteps(1, () => ({ interactiveTarget: true }))} open></lr-tour>
        <span id="tour-target-0">Not focusable</span>
      </div>`,
    )) as HTMLDivElement;
    const tour = el.querySelector('lr-tour') as LyraTour;
    await tour.updateComplete;
    const popover = tour.shadowRoot!.querySelector('[part="popover"]') as HTMLElement;

    popover.focus();
    const evt = new KeyboardEvent('keydown', { key: 'Tab', bubbles: true, composed: true, cancelable: true });
    popover.dispatchEvent(evt);

    expect(evt.defaultPrevented).to.be.true;
    expect(tour.shadowRoot!.activeElement === popover).to.be.true;
  });

  it('tracks the target rect after a resize, updating the mask cutout and spotlight ring geometry', async () => {
    const el = (await fixture(
      html`<div>
        <lr-tour .steps=${makeSteps(1)}></lr-tour>
        <button id="tour-target-0" style="position:fixed; top:100px; left:100px; width:50px; height:30px;">
          target 0
        </button>
      </div>`,
    )) as HTMLDivElement;
    const tour = el.querySelector('lr-tour') as LyraTour;
    const targetButton = el.querySelector('#tour-target-0') as HTMLButtonElement;

    tour.start();
    await tour.updateComplete;
    const cutout = () => tour.shadowRoot!.querySelector('[part="backdrop"] .cutout') as SVGRectElement;
    const spotlight = () => tour.shadowRoot!.querySelector('[part="spotlight"]') as HTMLElement;

    await waitFor(
      () => cutout().getAttribute('width'),
      (v) => v !== '0',
    );
    const initialWidth = cutout().getAttribute('width');
    expect(spotlight().style.width).to.not.equal('');

    targetButton.style.width = '150px';
    await waitFor(
      () => cutout().getAttribute('width'),
      (v) => v !== initialWidth,
      3000,
    );
    expect(Number(cutout().getAttribute('width'))).to.be.greaterThan(Number(initialWidth));
    expect(parseFloat(spotlight().style.width)).to.be.greaterThan(0);
  });

  it('clears the previous step geometry while the next deferred placement runtime is cold', async () => {
    const runtimeFor = (rect: DOMRect): AnchoredOverlayRuntime => ({
      place: (_anchor, _popup, options = {}) => {
        options.onPlaced?.({ placement: options.placement ?? 'bottom-start' });
        return () => undefined;
      },
      trackRect: (_target, onUpdate) => {
        onUpdate(rect);
        return () => undefined;
      },
    });
    __setAnchoredOverlayRuntimeLoaderForTesting(() =>
      Promise.resolve(runtimeFor(new DOMRect(10, 20, 50, 30))),
    );
    try {
      const el = (await fixture(
        html`<div>
          <lr-tour .steps=${makeSteps(2)}></lr-tour>
          ${targetButtons(2)}
        </div>`,
      )) as HTMLDivElement;
      const tour = el.querySelector('lr-tour') as LyraTour;
      tour.start();
      await tour.updateComplete;
      const cutout = () =>
        tour.shadowRoot!.querySelector('[part="backdrop"] .cutout') as SVGRectElement;
      const spotlight = () =>
        tour.shadowRoot!.querySelector('[part="spotlight"]') as HTMLElement;
      const popover = () =>
        tour.shadowRoot!.querySelector('[part="popover"]') as HTMLElement;
      await waitFor(() => cutout().getAttribute('width'), (value) => value === '58');

      let resolveRuntime!: (runtime: AnchoredOverlayRuntime) => void;
      const coldRuntime = new Promise<AnchoredOverlayRuntime>((resolve) => {
        resolveRuntime = resolve;
      });
      __setAnchoredOverlayRuntimeLoaderForTesting(() => coldRuntime);
      tour.next();
      await tour.updateComplete;

      expect(cutout().getAttribute('width')).to.equal('0');
      expect(spotlight().hidden).to.equal(true);
      expect(popover().style.getPropertyValue('visibility')).to.equal('hidden');

      resolveRuntime(runtimeFor(new DOMRect(100, 120, 80, 40)));
      await coldRuntime;
      await waitFor(() => cutout().getAttribute('width'), (value) => value === '88');
      expect(spotlight().hidden).to.equal(false);
      expect(popover().style.getPropertyValue('visibility')).to.equal('');
    } finally {
      __setAnchoredOverlayRuntimeLoaderForTesting(undefined);
    }
  });

  it('ends an opened tour when its deferred placement runtime is unavailable', async () => {
    const el = (await fixture(html`<div>
      <button id="tour-opener">Open tour</button>
      <lr-tour .steps=${makeSteps(1)}></lr-tour>
      ${targetButtons(1)}
    </div>`)) as HTMLDivElement;
    const tour = el.querySelector('lr-tour') as LyraTour;
    const opener = el.querySelector<HTMLButtonElement>('#tour-opener')!;
    const starts: number[] = [];
    const ends: Array<{ reason: string; cancelable: boolean }> = [];
    let endRequests = 0;
    tour.addEventListener('lr-tour-start', (event) => starts.push(event.detail.index));
    tour.addEventListener('lr-tour-end', (event) => {
      ends.push({ reason: event.detail.reason, cancelable: event.cancelable });
    });
    tour.addEventListener('lr-close-request', () => endRequests++);
    await focusByKeyboard(opener);
    const originalOverflow = pageOverflow();
    __setAnchoredOverlayRuntimeLoaderForTesting(() => Promise.reject(new Error('positioning unavailable')));
    try {
      tour.start();
      await waitUntil(() => !tour.open, 'unavailable placement did not close the tour');
      await tour.updateComplete;
      expect(tour.hasAttribute('open')).to.equal(false);
      expect(pageOverflow()).to.equal(originalOverflow);
      expect(focusedDescriptor()).to.include('#tour-opener');
      expect(starts).to.deep.equal([0]);
      expect(endRequests).to.equal(0);
      expect(ends).to.deep.equal([{ reason: 'unavailable', cancelable: false }]);
    } finally {
      __setAnchoredOverlayRuntimeLoaderForTesting(undefined);
      tour.end();
    }
  });

  for (const available of [true, false]) {
    it(`${available ? 'focuses' : 'ends'} a step whose distance changes while placement is ${available ? 'loading' : 'failing'}`, async () => {
      const el = await fixture<HTMLElement>(html`<div><lr-tour .steps=${makeSteps(1)}></lr-tour>${targetButtons(1)}</div>`);
      const tour = el.querySelector<LyraTour>('lr-tour')!;
      const ends: string[] = [];
      tour.addEventListener('lr-tour-end', (event) => ends.push(event.detail.reason));
      let settle!: () => void;
      const cold = new Promise<AnchoredOverlayRuntime>((resolve, reject) => {
        settle = () => (available ? resolve({
          place: (_anchor, _popup, options = {}) => {
            options.onPlaced?.({ placement: 'bottom-start' });
            return () => undefined;
          },
          trackRect: () => () => undefined,
        }) : reject(new Error('positioning unavailable')));
      });
      __setAnchoredOverlayRuntimeLoaderForTesting(() => cold);
      try {
        tour.start();
        await tour.updateComplete;
        tour.distance = 24;
        await tour.updateComplete;
        settle();
        if (available) {
          await waitUntil(() => tour.shadowRoot!.activeElement?.getAttribute('part') === 'popover', 'the step takes focus');
        } else {
          await waitUntil(() => !tour.open, 'the hidden step does not stay open');
        }
        expect(ends).to.deep.equal(available ? [] : ['unavailable']);
      } finally {
        __setAnchoredOverlayRuntimeLoaderForTesting(undefined);
        tour.end();
      }
    });
  }

  it('repositions and repaints live when placement, distance, or spotlightPadding changes', async () => {
    const el = (await fixture(
      html`<div>
        <lr-tour .steps=${makeSteps(1)} placement="bottom" distance="4" spotlight-padding="4"></lr-tour>
        <button id="tour-target-0" style="position:fixed; top:300px; left:300px; width:80px; height:30px;">
          target 0
        </button>
      </div>`,
    )) as HTMLDivElement;
    const tour = el.querySelector('lr-tour') as LyraTour;
    tour.start();
    await tour.updateComplete;
    const popover = tour.shadowRoot!.querySelector('[part="popover"]') as HTMLElement;
    const cutout = () => tour.shadowRoot!.querySelector('[part="backdrop"] .cutout') as SVGRectElement;
    await waitFor(
      () => popover.style.top,
      (value) => value !== '',
    );
    await waitFor(
      () => cutout().getAttribute('x'),
      (value) => value !== null,
    );
    const initialTop = popover.style.top;
    const initialX = cutout().getAttribute('x');

    tour.placement = 'top';
    tour.distance = 36;
    tour.spotlightPadding = 20;
    await tour.updateComplete;
    await waitFor(
      () => cutout().getAttribute('x'),
      (value) => value !== initialX,
    );
    await waitFor(
      () => popover.style.top,
      (value) => value !== initialTop,
    );
    expect(Number(cutout().getAttribute('x'))).to.be.closeTo(280, 0.5);
  });

  it('resolves a target resolver exactly once per activation and uses that connected snapshot', async () => {
    const target = document.createElement('button');
    target.id = 'single-resolution-target';
    document.body.append(target);
    let calls = 0;
    try {
      const tour = (await fixture(html`<lr-tour></lr-tour>`)) as LyraTour;
      tour.steps = [
        {
          stepId: 'resolver',
          target: () => {
            calls += 1;
            return target;
          },
          heading: 'Resolver',
        },
      ];
      tour.start();
      await tour.updateComplete;
      expect(calls).to.equal(1);
      expect(tour.shadowRoot!.querySelector('[part="popover"]')!.hasAttribute('data-unanchored')).to.be.false;
    } finally {
      target.remove();
    }
  });

  it("resolves a foreign-realm target and uses that target window's reduced-motion preference", async () => {
    const frame = document.createElement('iframe');
    document.body.append(frame);
    const ownerDocument = frame.contentDocument!;
    const ownerWindow = frame.contentWindow!;
    const originalTopMatchMedia = window.matchMedia;
    const originalOwnerMatchMedia = ownerWindow.matchMedia;
    const target = ownerDocument.createElement('button');
    const tour = document.createElement('lr-tour') as LyraTour;
    try {
      window.matchMedia = motionMatchMedia(window, false);
      ownerWindow.matchMedia = motionMatchMedia(ownerWindow, true);
      const lifecycle = tour as unknown as {
        renderRoot: HTMLElement | DocumentFragment;
        createRenderRoot(): ShadowRoot;
      };
      lifecycle.renderRoot = lifecycle.createRenderRoot();
      target.id = 'foreign-tour-target';
      ownerDocument.body.append(target, ownerDocument.adoptNode(tour));
      await tour.updateComplete;

      let behavior: ScrollBehavior | undefined;
      target.scrollIntoView = ((options?: ScrollIntoViewOptions) => {
        behavior = options?.behavior;
      }) as typeof target.scrollIntoView;
      tour.steps = [{ stepId: 'foreign', target, heading: 'Foreign target' }];
      await tour.updateComplete;
      tour.start();
      await tour.updateComplete;

      expect(tour.shadowRoot!.querySelector('[part="popover"]')!.hasAttribute('data-unanchored')).to.be.false;
      expect(behavior).to.equal('instant');
    } finally {
      if (tour.open) {
        tour.end('api');
        await tour.updateComplete;
      }
      tour.remove();
      target.remove();
      window.matchMedia = originalTopMatchMedia;
      ownerWindow.matchMedia = originalOwnerMatchMedia;
      frame.remove();
    }
  });

  it('normalizes invalid, throwing, and detached targets to the missing-target path', async () => {
    const detached = document.createElement('button');
    const targets: LyraTourStep['target'][] = [
      '[',
      () => {
        throw new Error('resolver failed');
      },
      () => detached,
    ];
    for (const target of targets) {
      const tour = (await fixture(html`<lr-tour></lr-tour>`)) as LyraTour;
      tour.steps = [{ stepId: 'bad-target', target, heading: 'Missing' }];
      let missing = 0;
      tour.addEventListener('lr-tour-target-missing', () => missing++);
      tour.start();
      await tour.updateComplete;
      expect(missing).to.equal(1);
      expect(tour.shadowRoot!.querySelector('[part="popover"]')!.hasAttribute('data-unanchored')).to.be.true;
      tour.end('api');
      await tour.updateComplete;
    }
  });

  it('fails closed when a resolver returns a connected target from another document', async () => {
    const frame = document.createElement('iframe');
    document.body.append(frame);
    const target = frame.contentDocument!.createElement('button');
    frame.contentDocument!.body.append(target);
    try {
      const tour = (await fixture(html`<lr-tour></lr-tour>`)) as LyraTour;
      tour.steps = [{ stepId: 'cross-document', target: () => target, heading: 'Missing' }];
      const missing = oneEvent(tour, 'lr-tour-target-missing');
      tour.start();
      await missing;
      await tour.updateComplete;
      expect(tour.shadowRoot!.querySelector('[part="popover"]')!.hasAttribute('data-unanchored')).to.be.true;
    } finally {
      frame.remove();
    }
  });

  it('emits lr-tour-target-missing and renders an unanchored, centered popover for a step whose target does not resolve', async () => {
    const el = (await fixture(
      html`<lr-tour .steps=${makeSteps(1, () => ({ target: '#does-not-exist' }))}></lr-tour>`,
    )) as LyraTour;

    const listener = oneEvent(el, 'lr-tour-target-missing');
    el.start();
    const event = await listener;
    expect((event as CustomEvent).detail).to.deep.equal({
      index: 0,
      step: el.steps[0],
    });

    await el.updateComplete;
    const popover = el.shadowRoot!.querySelector('[part="popover"]') as HTMLElement;
    expect(popover != null).to.equal(true);
    expect(popover.hasAttribute('data-unanchored')).to.be.true;
    expect(el.shadowRoot!.querySelector('[part="backdrop"] .cutout') == null).to.be.true;
  });

  it('withoutProgress hides the progress wrapper; the default renders "Step X of Y" text that tracks activeIndex', async () => {
    const el = (await fixture(
      html`<div>
        <lr-tour .steps=${makeSteps(3)} open></lr-tour>
        ${targetButtons(3)}
      </div>`,
    )) as HTMLDivElement;
    const tour = el.querySelector('lr-tour') as LyraTour;
    await tour.updateComplete;
    expect(tour.shadowRoot!.querySelector('[part="progress-text"]')!.textContent!.trim()).to.equal('Step 1 of 3');

    tour.next();
    await tour.updateComplete;
    expect(tour.shadowRoot!.querySelector('[part="progress-text"]')!.textContent!.trim()).to.equal('Step 2 of 3');

    tour.withoutProgress = true;
    await tour.updateComplete;
    expect(tour.shadowRoot!.querySelector('[part="progress"]') == null).to.be.true;
  });

  it('formats both progress numbers with the effective locale', async () => {
    const el = (await fixture(
      html`<div>
        <lr-tour lang="ar-EG" .steps=${makeSteps(3)} open></lr-tour>
        ${targetButtons(3)}
      </div>`,
    )) as HTMLDivElement;
    const tour = el.querySelector('lr-tour') as LyraTour;
    await tour.updateComplete;
    expect(tour.shadowRoot!.querySelector('[part="progress-text"]')!.textContent!.trim()).to.equal('Step ١ of ٣');
  });

  it('without-progress omits the progress indicator and its aria-describedby reference', async () => {
    const el = (await fixture(
      html`<div>
        <lr-tour .steps=${makeSteps(3)} open without-progress></lr-tour>
        ${targetButtons(3)}
      </div>`,
    )) as HTMLDivElement;
    const tour = el.querySelector('lr-tour') as LyraTour;
    await tour.updateComplete;
    expect(tour.withoutProgress).to.be.true;
    expect(!!tour.shadowRoot!.querySelector('[part="progress"]')).to.be.false;
    const popover = tour.shadowRoot!.querySelector('[part="popover"]') as HTMLElement;
    expect(popover.getAttribute('aria-describedby') ?? '').to.not.contain('progress');
  });

  it('ignores show-progress and retains canonical progress visibility and accessible reference', async () => {
    const legacy = (await fixture(
      html`<div>
        <lr-tour .steps=${makeSteps(3)} open show-progress="false"></lr-tour>
        ${targetButtons(3)}
      </div>`,
    )) as HTMLDivElement;
    const legacyTour = legacy.querySelector('lr-tour') as LyraTour;
    await legacyTour.updateComplete;
    Reflect.set(legacyTour, 'showProgress', false);
    await legacyTour.updateComplete;
    expect(legacyTour.withoutProgress).to.be.false;
    expect(legacyTour.shadowRoot!.querySelector('[part="progress"]')).to.not.equal(null);
    expect(legacyTour.shadowRoot!.querySelector('[part="popover"]')!.getAttribute('aria-describedby') ?? '').to.contain('progress');

    const canonical = (await fixture(
      html`<div>
        <lr-tour .steps=${makeSteps(3)} open without-progress></lr-tour>
        ${targetButtons(3)}
      </div>`,
    )) as HTMLDivElement;
    const canonicalTour = canonical.querySelector('lr-tour') as LyraTour;
    await canonicalTour.updateComplete;
    const describedBy = (tour: LyraTour): string | null =>
      tour.shadowRoot!.querySelector('[part="popover"]')!.getAttribute('aria-describedby');
    expect(!!canonicalTour.shadowRoot!.querySelector('[part="progress"]')).to.be.false;
    expect(describedBy(canonicalTour) ?? '').to.not.contain('progress');
  });

  it('the Previous button is disabled (present) on the first step; hidePrevious removes it entirely', async () => {
    const el = (await fixture(
      html`<div>
        <lr-tour .steps=${makeSteps(3, (index) => (index === 1 ? { hidePrevious: true } : {}))} open></lr-tour>
        ${targetButtons(3)}
      </div>`,
    )) as HTMLDivElement;
    const tour = el.querySelector('lr-tour') as LyraTour;
    await tour.updateComplete;
    const firstPrevious = tour.shadowRoot!.querySelector('[part="previous-button"]') as HTMLButtonElement;
    expect(firstPrevious != null).to.equal(true);
    expect(firstPrevious.disabled).to.be.true;

    tour.next();
    await tour.updateComplete;
    expect(
      tour.shadowRoot!.querySelector('[part="previous-button"]') == null,
      'hidePrevious removes the control entirely',
    ).to.be.true;

    tour.next();
    await tour.updateComplete;
    const thirdPrevious = tour.shadowRoot!.querySelector('[part="previous-button"]') as HTMLButtonElement;
    expect(thirdPrevious != null).to.equal(true);
    expect(thirdPrevious.disabled).to.be.false;
  });

  it('the last step\'s Next button reads the localized "Done" text instead of "Next"', async () => {
    const el = (await fixture(
      html`<div>
        <lr-tour .steps=${makeSteps(2)} open active-index="1"></lr-tour>
        ${targetButtons(2)}
      </div>`,
    )) as HTMLDivElement;
    const tour = el.querySelector('lr-tour') as LyraTour;
    await tour.updateComplete;
    expect(tour.shadowRoot!.querySelector('[part="next-button"]')!.textContent!.trim()).to.equal('Done');
  });
});
