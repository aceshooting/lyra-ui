import { expectStaleAttribute } from '../../../../test/expected-stale-attributes.js';
import { expectLocaleFallback } from '../../../../test/expected-locale-fallbacks.js';
import { fixture, expect, html, oneEvent, waitUntil } from '@open-wc/testing';
import { sendKeys } from '@web/test-runner-commands';
import '../../lr-tour.js';
import { expectFocusReturnsToReshownOpener } from '../../../../test/hidden-opener.js';
import type { LyraTour, LyraTourStep } from '../../lr-tour.js';
import '../../lr-dialog.js';
import type { LyraDialog } from '../../lr-dialog.js';
import '../../lr-popover.js';
import type { LyraPopover } from '../../lr-popover.js';
import { setForcedColors, setReducedMotion } from '../../../../test/wtr-media.js';
import { renderedTemplateWhitespace } from '../../../../test/rendered-whitespace.js';
import { registerLyraLocale } from '../../../internal/localization.js';
import {
  __setAnchoredOverlayRuntimeLoaderForTesting,
  type AnchoredOverlayRuntime,
} from '../../../internal/anchored-overlay-runtime.js';
import { resetMouse, sendMouse } from '../../../../test/wtr-mouse.js';
import { focusByKeyboard } from '../../../../test/wtr-focus.js';

// These fixtures deliberately verify that retired attributes remain inert.
expectStaleAttribute('lr-tour', 'show-progress');

class TourComposedFocusTarget extends HTMLElement {
  constructor() {
    super();
    const root = this.attachShadow({ mode: 'open' });
    const first = document.createElement('button');
    first.id = 'shadow-target-first';
    first.textContent = 'Shadow first';
    const slot = document.createElement('slot');
    const last = document.createElement('button');
    last.id = 'shadow-target-last';
    last.textContent = 'Shadow last';
    root.append(first, slot, last);
  }
}
if (!customElements.get('tour-composed-focus-target')) {
  customElements.define('tour-composed-focus-target', TourComposedFocusTarget);
}

function makeSteps(count: number, overridesFor?: (index: number) => Partial<LyraTourStep>): LyraTourStep[] {
  return Array.from({ length: count }, (_, index) => ({
    stepId: `step-${index}`,
    target: `#tour-target-${index}`,
    heading: `Heading ${index}`,
    content: `Body ${index}`,
    ...(overridesFor ? overridesFor(index) : {}),
  }));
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

function channelDistance(left: string, right: string): number {
  // Keep scientific-notation channels intact. Firefox serializes a near-zero Oklab channel as
  // `5.96046e-8`; splitting that into `5.96046` and `-8` makes the exponent dominate the distance
  // and can invert an otherwise-obvious deeper pressed fill.
  const channels = (color: string) => (color.match(/[-+]?(?:\d*\.?\d+)(?:e[-+]?\d+)?/gi) ?? []).map(Number);
  const a = channels(left);
  const b = channels(right);
  return Math.hypot(...a.map((value, index) => value - (b[index] ?? 0)));
}

async function hoverTarget(target: HTMLElement): Promise<void> {
  target.scrollIntoView({ block: 'center', inline: 'center' });
  await new Promise<void>((resolve) =>
    requestAnimationFrame(() => requestAnimationFrame(() => resolve()))
  );
  const rect = target.getBoundingClientRect();
  await resetMouse();
  await sendMouse({
    type: 'move',
    position: [
      Math.round(rect.left + rect.width / 2),
      Math.round(rect.top + rect.height / 2),
    ],
  });
  await waitUntil(
    () => target.matches(':hover'),
    `${target.getAttribute('part')} never received the real pointer`
  );
}

function targetButtons(count: number) {
  return html`${Array.from(
    { length: count },
    (_, index) => html`<button id="tour-target-${index}">target ${index}</button>`,
  )}`;
}

/** Deep-walks shadow roots to describe the truly focused element without ever comparing raw DOM
 *  nodes directly (a failed element-vs-element `expect().to.equal()` can hang the wtr/Playwright
 *  reporter -- compare a descriptive string instead). */
function focusedDescriptor(): string {
  let active: Element | null = document.activeElement;
  while (active?.shadowRoot?.activeElement) {
    active = active.shadowRoot.activeElement;
  }
  if (!active) return '';
  return `${active.tagName}#${active.id}[part=${active.getAttribute('part') ?? ''}]`;
}

/** Describes an `elementFromPoint()` hit by tag name + id instead of returning the raw node --
 *  same reasoning as `focusedDescriptor()` above (a failed element-vs-element
 *  `expect().to.equal()` can hang the wtr/Playwright reporter via a structuredClone
 *  DataCloneError -- compare a descriptive string instead). */
function hitDescriptor(el: Element | null): string {
  if (!el) return '(none)';
  return `${el.tagName}#${el.id}`;
}

function press(target: EventTarget, key: string, extra: KeyboardEventInit = {}): void {
  target.dispatchEvent(
    new KeyboardEvent('keydown', {
      key,
      bubbles: true,
      composed: true,
      cancelable: true,
      ...extra,
    }),
  );
}

async function waitFor<T>(read: () => T, until: (v: T) => boolean, timeoutMs = 2000): Promise<T> {
  const start = performance.now();
  for (;;) {
    const value = read();
    if (until(value)) return value;
    if (performance.now() - start > timeoutMs) throw new Error(`waitFor timed out after ${timeoutMs}ms`);
    await new Promise((resolve) => requestAnimationFrame(() => resolve(null)));
  }
}

expectLocaleFallback('ar-EG', ['next', 'previous', 'tourSkip', 'tourStepOf']);
expectLocaleFallback('fr-test-tour', ['next', 'previous', 'tourSkip']);

describe('lr-tour', () => {
  it('is closed by default and renders no backdrop/spotlight/popover until open', async () => {
    const el = (await fixture(
      html`<div>
        <lr-tour .steps=${makeSteps(2)}></lr-tour>
        ${targetButtons(2)}
      </div>`,
    )) as HTMLDivElement;
    const tour = el.querySelector('lr-tour') as LyraTour;
    expect(tour.open).to.be.false;
    expect(tour.shadowRoot!.querySelector('[part="backdrop"]') == null).to.be.true;
    expect(tour.shadowRoot!.querySelector('[part="spotlight"]') == null).to.be.true;
    expect(tour.shadowRoot!.querySelector('[part="popover"]') == null).to.be.true;
  });

  it('start() opens at the given index (default 0), sets open, and fires lr-tour-start', async () => {
    const el = (await fixture(
      html`<div>
        <lr-tour .steps=${makeSteps(3)}></lr-tour>
        ${targetButtons(3)}
      </div>`,
    )) as HTMLDivElement;
    const tour = el.querySelector('lr-tour') as LyraTour;
    const listener = oneEvent(tour, 'lr-tour-start');
    tour.start();
    const event = await listener;
    expect(tour.open).to.be.true;
    expect(tour.activeIndex).to.equal(0);
    expect((event as CustomEvent).detail).to.deep.equal({ index: 0 });

    tour.end('api');
    await tour.updateComplete;
    const listener2 = oneEvent(tour, 'lr-tour-start');
    tour.start(2);
    const event2 = await listener2;
    expect(tour.activeIndex).to.equal(2);
    expect((event2 as CustomEvent).detail).to.deep.equal({ index: 2 });
  });

  it('start() is a no-op when there are no steps', async () => {
    const tour = (await fixture(html`<lr-tour></lr-tour>`)) as LyraTour;
    let started = false;
    tour.addEventListener('lr-tour-start', () => (started = true));
    tour.start();
    await tour.updateComplete;
    expect(tour.open).to.be.false;
    expect(started).to.be.false;
    expect(tour.shadowRoot!.querySelectorAll('[part="popover"]').length).to.equal(0);
  });

  it('keeps an empty tour silent during navigation and accepts steps supplied later', async () => {
    const wrapper = await fixture<HTMLDivElement>(html`<div><lr-tour></lr-tour>${targetButtons(1)}</div>`);
    const tour = wrapper.querySelector<LyraTour>('lr-tour')!;
    const events: string[] = [];
    for (const name of ['lr-tour-start', 'lr-tour-step-change-request', 'lr-tour-end-request', 'lr-tour-end']) {
      tour.addEventListener(name, () => events.push(name));
    }
    tour.next();
    tour.goToStep(2);
    tour.back();
    tour.skip();
    await tour.updateComplete;
    expect(tour.open).to.equal(false);
    expect(tour.activeIndex).to.equal(0);
    expect(events).to.deep.equal([]);
    expect(tour.shadowRoot!.querySelectorAll('[part="popover"]').length).to.equal(0);
    tour.steps = makeSteps(1);
    tour.start();
    await tour.updateComplete;
    expect(tour.open).to.equal(true);
    expect(tour.shadowRoot!.querySelector('[part="heading"]')!.textContent).to.equal('Heading 0');
    expect(events).to.deep.equal(['lr-tour-start']);
    tour.next();
    await tour.updateComplete;
    expect(tour.open).to.equal(false);
    expect(events).to.deep.equal(['lr-tour-start', 'lr-tour-end-request', 'lr-tour-end']);
  });

  it('uses step content when the default slot contains only indentation whitespace', async () => {
    const el = (await fixture(html`<div>${targetButtons(1)}</div>`)) as HTMLDivElement;
    const tour = document.createElement('lr-tour') as LyraTour;
    // This is the text node a line break plus indentation contributes in normal consumer markup.
    tour.append('\n          ');
    tour.steps = makeSteps(1, () => ({ content: 'Fallback step body' }));
    tour.open = true;
    el.prepend(tour);
    await tour.updateComplete;

    const body = tour.shadowRoot!.querySelector('[part="body"]') as HTMLElement;
    const popover = tour.shadowRoot!.querySelector('[part="popover"]') as HTMLElement;
    expect(body.textContent?.trim()).to.equal('Fallback step body');
    expect(popover.getAttribute('aria-describedby')).to.include(body.id);
  });

  it('closes an open overlay when steps clear and reactivates a same-index replacement', async () => {
    const el = (await fixture(
      html`<div>
        <lr-tour .steps=${makeSteps(2)} open></lr-tour>
        ${targetButtons(2)}
      </div>`,
    )) as HTMLDivElement;
    const tour = el.querySelector('lr-tour') as LyraTour;
    await tour.updateComplete;

    let missing = false;
    tour.addEventListener('lr-tour-target-missing', () => (missing = true));
    tour.steps = [
      {
        ...makeSteps(1)[0]!,
        heading: 'Replacement',
        target: '#missing-replacement',
      },
    ];
    await tour.updateComplete;
    expect(tour.activeIndex).to.equal(0);
    expect(tour.shadowRoot!.querySelector('[part="heading"]')?.textContent).to.equal('Replacement');
    expect(missing).to.be.true;

    const ended = oneEvent(tour, 'lr-tour-end');
    tour.steps = [];
    await tour.updateComplete;
    expect(tour.open).to.be.false;
    expect(tour.shadowRoot!.querySelectorAll('[part="popover"]').length).to.equal(0);
    expect((await ended).detail.reason).to.equal('unavailable');
  });

  it('owns a frozen step snapshot and never mutates caller data across navigation', async () => {
    const original = makeSteps(3);
    const snapshot = JSON.parse(JSON.stringify(original));
    const el = (await fixture(
      html`<div>
        <lr-tour .steps=${original} open></lr-tour>
        ${targetButtons(3)}
      </div>`,
    )) as HTMLDivElement;
    const tour = el.querySelector('lr-tour') as LyraTour;
    await tour.updateComplete;
    expect(tour.steps).to.not.equal(original);
    expect(Object.isFrozen(tour.steps)).to.equal(true);
    expect(Object.isFrozen(tour.steps[0])).to.equal(true);

    original.push({
      stepId: 'late-caller-mutation',
      target: '#late-caller-mutation',
      heading: 'Late caller mutation',
    });
    expect(tour.steps.length).to.equal(3);

    tour.next();
    await tour.updateComplete;
    tour.back();
    await tour.updateComplete;
    tour.goToStep(2);
    await tour.updateComplete;

    expect(JSON.parse(JSON.stringify(tour.steps))).to.deep.equal(snapshot);
  });

  it('clone-normalizes a bounded foreign-realm step list without invoking hostile records', async () => {
    const tour = await fixture<LyraTour>(html`<lr-tour></lr-tour>`);
    const frame = document.createElement('iframe');
    document.body.append(frame);
    try {
      const foreignSteps = new frame.contentWindow!.Array();
      const hostile = {};
      Object.defineProperty(hostile, 'stepId', {
        get(): never {
          throw new Error('hostile step id');
        },
      });
      const mutable = {
        stepId: 'safe',
        target: '#tour-target-0',
        heading: 'Safe heading',
        content: 'Safe body',
        placement: 'not-a-placement',
        spotlightPadding: Number.POSITIVE_INFINITY,
        interactiveTarget: 'yes',
        hidePrevious: 1,
      };
      foreignSteps.push(
        hostile,
        Object.create({
          stepId: 'inherited',
          target: '#tour-target-0',
          heading: 'Inherited data',
        }),
        {
          stepId: 'forged-target',
          target: {
            nodeType: 1,
            namespaceURI: 'http://www.w3.org/1999/xhtml',
            localName: 'button',
            matches: () => true,
          },
          heading: 'Structural lookalikes are not DOM targets',
        },
        { stepId: '', target: '#tour-target-0', heading: 'Missing id' },
        mutable,
        { stepId: 'later', target: '#tour-target-1', heading: 'Later heading' },
      );

      expect(() => {
        tour.steps = foreignSteps as unknown as readonly LyraTourStep[];
      }).to.not.throw();
      await tour.updateComplete;

      mutable.heading = 'Caller mutation';
      expect(tour.steps.map((step) => step.stepId)).to.deep.equal(['safe', 'later']);
      expect(tour.steps[0]).to.deep.equal({
        stepId: 'safe',
        target: '#tour-target-0',
        heading: 'Safe heading',
        content: 'Safe body',
      });
      expect(Object.isFrozen(tour.steps)).to.equal(true);
      expect(Object.isFrozen(tour.steps[0])).to.equal(true);

      tour.steps = Array.from({ length: 300 }, (_, index) => ({
        stepId: `step-${index}`,
        target: '#tour-target-0',
        heading: `Step ${index}`,
      }));
      expect(tour.steps.length).to.equal(256);

      tour.steps = [{
        stepId: 'x'.repeat(300),
        target: `#${'y'.repeat(9_000)}`,
        heading: 'h'.repeat(5_000),
        content: 'c'.repeat(70_000),
        spotlightPadding: 1_000_000,
      }];
      expect(tour.steps[0]!.stepId.length).to.equal(256);
      expect((tour.steps[0]!.target as string).length).to.equal(8_192);
      expect(tour.steps[0]!.heading.length).to.equal(4_096);
      expect(tour.steps[0]!.content!.length).to.equal(65_536);
      expect(tour.steps[0]!.spotlightPadding).to.equal(10_000);
    } finally {
      frame.remove();
    }
  });

  it('fails closed when a revoked array proxy is assigned to steps', async () => {
    const tour = await fixture<LyraTour>(html`<lr-tour .steps=${makeSteps(1)}></lr-tour>`);
    const { proxy, revoke } = Proxy.revocable(makeSteps(1), {});
    revoke();

    expect(() => {
      tour.steps = proxy;
    }).to.not.throw();
    expect(tour.steps.length).to.equal(0);
  });

  it('accepts a recognized per-step placement override', async () => {
    const tour = await fixture<LyraTour>(
      html`<lr-tour .steps=${[{ stepId: 'a', target: '#tour-target-0', heading: 'Heading', placement: 'top' }]}></lr-tour>`,
    );
    expect(tour.steps[0]!.placement).to.equal('top');
  });

  it('drops a step carrying only the pre-rename `id` field like any other malformed step', async () => {
    const tour = await fixture<LyraTour>(html`<lr-tour></lr-tour>`);

    expect(() => {
      tour.steps = [
        { id: 'legacy', target: '#tour-target-0', heading: 'Legacy id only' } as unknown as LyraTourStep,
        { stepId: 'safe', target: '#tour-target-1', heading: 'Safe heading' },
      ];
    }).to.not.throw();
    expect(tour.steps.map((step) => step.stepId)).to.deep.equal(['safe']);
  });

  it('silently drops a step entry whose own Array.isArray/prototype reflection throws (a revoked proxy)', async () => {
    const { proxy: revokedStep, revoke } = Proxy.revocable({}, {});
    revoke();
    const tour = await fixture<LyraTour>(html`<lr-tour></lr-tour>`);

    expect(() => {
      tour.steps = [
        revokedStep as unknown as LyraTourStep,
        { stepId: 'safe', target: '#tour-target-0', heading: 'Safe heading' },
      ];
    }).to.not.throw();
    expect(tour.steps.map((step) => step.stepId)).to.deep.equal(['safe']);
  });

  it('silently drops a step whose own field descriptors throw when read', async () => {
    const poisoned = new Proxy(Object.create(null) as Record<string, unknown>, {
      getOwnPropertyDescriptor(): never {
        throw new Error('poisoned descriptor');
      },
    });
    const tour = await fixture<LyraTour>(html`<lr-tour></lr-tour>`);

    expect(() => {
      tour.steps = [
        poisoned as unknown as LyraTourStep,
        { stepId: 'safe', target: '#tour-target-0', heading: 'Safe heading' },
      ];
    }).to.not.throw();
    expect(tour.steps.map((step) => step.stepId)).to.deep.equal(['safe']);
  });

  it('fails closed when target realm checks encounter a revoked proxy', async () => {
    const { proxy: target, revoke } = Proxy.revocable({}, {});
    revoke();
    const tour = await fixture<LyraTour>(html`<lr-tour></lr-tour>`);

    expect(() => {
      tour.steps = [
        { stepId: 'revoked-target', target: target as unknown as HTMLElement, heading: 'Unsafe target' },
        { stepId: 'safe', target: '#tour-target-0', heading: 'Safe heading' },
      ];
    }).to.not.throw();
    expect(tour.steps.map((step) => step.stepId)).to.deep.equal(['safe']);
  });

  it('silently drops a step reached through a poisoned array index descriptor', async () => {
    const real = [{ stepId: 'poisoned', target: '#tour-target-0', heading: 'Poisoned index' }];
    const poisonedArray = new Proxy(real, {
      getOwnPropertyDescriptor(target, prop) {
        if (prop === '0') throw new Error('poisoned index');
        return Reflect.getOwnPropertyDescriptor(target, prop);
      },
    });
    const tour = await fixture<LyraTour>(html`<lr-tour></lr-tour>`);

    expect(() => {
      tour.steps = poisonedArray as unknown as readonly LyraTourStep[];
    }).to.not.throw();
    expect(tour.steps.length).to.equal(0);
  });

  it('treats a non-finite spoofed array length as zero steps instead of throwing or looping unbounded', async () => {
    const real = [
      { stepId: 'a', target: '#tour-target-0', heading: 'A' },
      { stepId: 'b', target: '#tour-target-1', heading: 'B' },
    ];
    const weirdLength = new Proxy(real, {
      getOwnPropertyDescriptor(target, prop) {
        if (prop === 'length') {
          return { value: Number.NaN, writable: true, enumerable: false, configurable: false };
        }
        return Reflect.getOwnPropertyDescriptor(target, prop);
      },
    });
    const tour = await fixture<LyraTour>(html`<lr-tour></lr-tour>`);

    expect(() => {
      tour.steps = weirdLength as unknown as readonly LyraTourStep[];
    }).to.not.throw();
    expect(tour.steps.length).to.equal(0);
  });

  it('reflects activeIndex as an attribute and updates it via next()/back()/goToStep()', async () => {
    const el = (await fixture(
      html`<div>
        <lr-tour .steps=${makeSteps(3)} open></lr-tour>
        ${targetButtons(3)}
      </div>`,
    )) as HTMLDivElement;
    const tour = el.querySelector('lr-tour') as LyraTour;
    await tour.updateComplete;
    expect(tour.getAttribute('active-index')).to.equal('0');

    tour.next();
    await tour.updateComplete;
    expect(tour.activeIndex).to.equal(1);
    expect(tour.getAttribute('active-index')).to.equal('1');

    tour.back();
    await tour.updateComplete;
    expect(tour.activeIndex).to.equal(0);
    expect(tour.getAttribute('active-index')).to.equal('0');

    tour.goToStep(2);
    await tour.updateComplete;
    expect(tour.activeIndex).to.equal(2);
    expect(tour.getAttribute('active-index')).to.equal('2');
  });

  it('keeps duplicate business ids unambiguous by keying each step occurrence on its public index', async () => {
    const steps = makeSteps(2).map((step) => ({ ...step, stepId: 'duplicate' }));
    const el = (await fixture(html`
      <div>
        <lr-tour .steps=${steps} open></lr-tour>
        ${targetButtons(2)}
      </div>
    `)) as HTMLDivElement;
    const tour = el.querySelector('lr-tour') as LyraTour;
    await tour.updateComplete;
    const firstPanel = tour.shadowRoot!.querySelector('[part="popover"]') as HTMLElement;
    firstPanel.dataset['occurrenceProbe'] = 'first';

    const changed = oneEvent(tour, 'lr-tour-step-change-request');
    tour.next();
    const event = await changed;
    await tour.updateComplete;

    const secondPanel = tour.shadowRoot!.querySelector('[part="popover"]') as HTMLElement;
    expect(secondPanel.dataset['occurrenceProbe']).to.equal(undefined);
    expect(Object.isFrozen(event.detail)).to.equal(true);
    expect(Object.isFrozen(event.detail.step)).to.equal(true);
    expect(event.detail.index).to.equal(1);
    expect(event.detail.previousIndex).to.equal(0);
    expect(event.detail.step.stepId).to.equal('duplicate');
  });

  it('normalizes an out-of-range/NaN activeIndex set directly (bypassing goToStep) to [0, steps.length - 1]', async () => {
    const el = (await fixture(
      html`<div>
        <lr-tour .steps=${makeSteps(3)}></lr-tour>
        ${targetButtons(3)}
      </div>`,
    )) as HTMLDivElement;
    const tour = el.querySelector('lr-tour') as LyraTour;

    tour.activeIndex = 99;
    await tour.updateComplete;
    expect(tour.activeIndex).to.equal(2);

    tour.activeIndex = -5;
    await tour.updateComplete;
    expect(tour.activeIndex).to.equal(0);

    tour.activeIndex = NaN;
    await tour.updateComplete;
    expect(tour.activeIndex).to.equal(0);
  });

  it('falls back to the default spotlight padding when spotlight-padding is invalid, instead of poisoning the cutout with NaN', async () => {
    const el = (await fixture(
      html`<div>
        <lr-tour .steps=${makeSteps(1)} spotlight-padding="not-a-number"></lr-tour>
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
    await waitFor(
      () => cutout().getAttribute('width'),
      (v) => v !== null && v !== '0',
    );

    const rect = targetButton.getBoundingClientRect();
    // Default spotlight padding is 4px -- an invalid `spotlight-padding` must fall back to it
    // rather than corrupting the cutout rect with NaN.
    expect(Number(cutout().getAttribute('x'))).to.be.closeTo(rect.left - 4, 0.5);
    expect(Number(cutout().getAttribute('y'))).to.be.closeTo(rect.top - 4, 0.5);
  });

  it('accepts a CSS length for spotlight-padding, resolving rem against the root and em against the host', async () => {
    const el = (await fixture(
      html`<div>
        <lr-tour .steps=${makeSteps(1)} spotlight-padding="1rem" style="font-size: 20px;"></lr-tour>
        <button id="tour-target-0" style="position:fixed; top:100px; left:100px; width:50px; height:30px;">
          target 0
        </button>
      </div>`,
    )) as HTMLDivElement;
    const tour = el.querySelector('lr-tour') as LyraTour;
    const targetButton = el.querySelector('#tour-target-0') as HTMLButtonElement;
    expect(tour.spotlightPadding).to.equal('1rem');
    tour.start();
    await tour.updateComplete;
    const cutout = () => tour.shadowRoot!.querySelector('[part="backdrop"] .cutout') as SVGRectElement;
    await waitFor(
      () => cutout().getAttribute('width'),
      (v) => v !== null && v !== '0',
    );
    const rootFontSize = Number.parseFloat(getComputedStyle(document.documentElement).fontSize);
    const rect = targetButton.getBoundingClientRect();
    expect(Number(cutout().getAttribute('x'))).to.be.closeTo(rect.left - rootFontSize, 0.5);

    tour.setAttribute('spotlight-padding', '0.5em');
    await tour.updateComplete;
    await waitFor(
      () => Number(cutout().getAttribute('x')),
      (x) => Math.abs(x - (rect.left - 10)) < 0.5,
    );
    expect(Number(cutout().getAttribute('y'))).to.be.closeTo(rect.top - 10, 0.5);

    tour.setAttribute('spotlight-padding', '6');
    await tour.updateComplete;
    expect(tour.spotlightPadding, 'a unitless attribute stays a number of pixels').to.equal(6);
    await waitFor(
      () => Number(cutout().getAttribute('x')),
      (x) => Math.abs(x - (rect.left - 6)) < 0.5,
    );
  });

  it('does not poison the step popover position with NaN when distance is invalid', async () => {
    const el = (await fixture(
      html`<div>
        <lr-tour .steps=${makeSteps(1)} distance="not-a-number"></lr-tour>
        <button id="tour-target-0" style="position:fixed; top:100px; left:100px; width:50px; height:30px;">
          target 0
        </button>
      </div>`,
    )) as HTMLDivElement;
    const tour = el.querySelector('lr-tour') as LyraTour;
    tour.start();
    await tour.updateComplete;
    await new Promise((r) => requestAnimationFrame(() => r(null)));
    await new Promise((r) => requestAnimationFrame(() => r(null)));
    const popover = tour.shadowRoot!.querySelector('[part="popover"]') as HTMLElement;
    expect(popover.style.left).to.not.include('NaN');
    expect(popover.style.top).to.not.include('NaN');
  });

  it('next() fires a cancelable lr-tour-step-change-request before activeIndex changes; preventDefault() keeps it unchanged', async () => {
    const el = (await fixture(
      html`<div>
        <lr-tour .steps=${makeSteps(3)} open></lr-tour>
        ${targetButtons(3)}
      </div>`,
    )) as HTMLDivElement;
    const tour = el.querySelector('lr-tour') as LyraTour;
    await tour.updateComplete;

    const listener = oneEvent(tour, 'lr-tour-step-change-request');
    tour.next();
    const event = await listener;
    expect((event as CustomEvent).cancelable).to.be.true;
    expect((event as CustomEvent).detail).to.deep.equal({
      index: 1,
      previousIndex: 0,
      step: tour.steps[1],
      via: 'next',
    });
    expect(tour.activeIndex).to.equal(1);

    tour.goToStep(0);
    await tour.updateComplete;
    tour.addEventListener('lr-tour-step-change-request', (e) => e.preventDefault());
    tour.next();
    await tour.updateComplete;
    expect(tour.activeIndex, 'preventDefault() must keep activeIndex unchanged').to.equal(0);
  });

  it('does not emit the retired event and preserves canonical pre-commit veto behavior', async () => {
    const el = (await fixture(
      html`<div>
        <lr-tour .steps=${makeSteps(3)} open></lr-tour>
        ${targetButtons(3)}
      </div>`,
    )) as HTMLDivElement;
    const tour = el.querySelector('lr-tour') as LyraTour;
    await tour.updateComplete;
    let requestedAt = -1;
    let oldEvents = 0;
    tour.addEventListener('lr-tour-step-change-request', () => { requestedAt = tour.activeIndex; });
    tour.addEventListener('lr-tour-step-change', (event) => { oldEvents += 1; event.preventDefault(); });
    tour.next();
    await tour.updateComplete;
    expect(requestedAt, 'the request is delivered before the active index changes').to.equal(0);
    expect(oldEvents).to.equal(0);
    expect(tour.activeIndex).to.equal(1);

    tour.addEventListener('lr-tour-step-change-request', (event) => event.preventDefault(), { once: true });
    tour.next();
    await tour.updateComplete;
    expect(tour.activeIndex, 'only the canonical event can veto navigation').to.equal(1);
    expect(oldEvents).to.equal(0);
  });

  it('next() on the last step ends the tour with reason "completed" and does not fire lr-tour-step-change-request', async () => {
    const el = (await fixture(
      html`<div>
        <lr-tour .steps=${makeSteps(2)} open active-index="1"></lr-tour>
        ${targetButtons(2)}
      </div>`,
    )) as HTMLDivElement;
    const tour = el.querySelector('lr-tour') as LyraTour;
    await tour.updateComplete;
    let stepChangeCount = 0;
    tour.addEventListener('lr-tour-step-change-request', () => stepChangeCount++);

    const listener = oneEvent(tour, 'lr-tour-end');
    tour.next();
    const event = await listener;
    expect((event as CustomEvent).detail).to.deep.equal({ reason: 'completed' });
    expect(tour.open).to.be.false;
    expect(stepChangeCount).to.equal(0);
  });

  it('back() decrements activeIndex and no-ops on the first step', async () => {
    const el = (await fixture(
      html`<div>
        <lr-tour .steps=${makeSteps(2)} open></lr-tour>
        ${targetButtons(2)}
      </div>`,
    )) as HTMLDivElement;
    const tour = el.querySelector('lr-tour') as LyraTour;
    await tour.updateComplete;
    let fired = false;
    tour.addEventListener('lr-tour-step-change-request', () => (fired = true));

    tour.back();
    await tour.updateComplete;
    expect(fired, 'back() on the first step must not fire anything').to.be.false;
    expect(tour.activeIndex).to.equal(0);
  });

  it('goToStep() clamps out-of-range indices into [0, steps.length - 1]', async () => {
    const el = (await fixture(
      html`<div>
        <lr-tour .steps=${makeSteps(3)} open></lr-tour>
        ${targetButtons(3)}
      </div>`,
    )) as HTMLDivElement;
    const tour = el.querySelector('lr-tour') as LyraTour;
    await tour.updateComplete;

    tour.goToStep(99);
    await tour.updateComplete;
    expect(tour.activeIndex).to.equal(2);

    tour.goToStep(-5);
    await tour.updateComplete;
    expect(tour.activeIndex).to.equal(0);
  });

  it('does not request a step transition or move focus when a jump resolves to the current step', async () => {
    const wrapper = await fixture<HTMLDivElement>(html`<div><lr-tour .steps=${makeSteps(2)}></lr-tour>${targetButtons(2)}</div>`);
    const tour = wrapper.querySelector<LyraTour>('lr-tour')!;
    await focusByKeyboard(wrapper.querySelector<HTMLButtonElement>('#tour-target-0')!);
    tour.start(1);
    await tour.updateComplete;
    await waitUntil(() => tour.shadowRoot!.activeElement !== null);
    const focused = tour.shadowRoot!.activeElement;
    const events: string[] = [];
    tour.addEventListener('lr-tour-step-change-request', () => events.push('request'));
    for (const index of [1, 99]) {
      tour.goToStep(index);
      await tour.updateComplete;
      expect(tour.activeIndex).to.equal(1);
      expect(tour.shadowRoot!.activeElement === focused).to.equal(true);
      expect(events).to.deep.equal([]);
    }
    tour.goToStep(0);
    await tour.updateComplete;
    expect(tour.activeIndex).to.equal(0);
    expect(events).to.deep.equal(['request']);
  });

  it('normalizes non-finite and fractional public indices before events or transitions', async () => {
    const el = (await fixture(
      html`<div>
        <lr-tour .steps=${makeSteps(3)}></lr-tour>
        ${targetButtons(3)}
      </div>`,
    )) as HTMLDivElement;
    const tour = el.querySelector('lr-tour') as LyraTour;

    const started = oneEvent(tour, 'lr-tour-start');
    tour.start(1.9);
    expect(((await started) as CustomEvent<{ index: number }>).detail.index).to.equal(1);
    expect(tour.activeIndex).to.equal(1);
    await tour.updateComplete;

    const changed = oneEvent(tour, 'lr-tour-step-change-request');
    tour.goToStep(2.8);
    expect(((await changed) as CustomEvent<{ index: number }>).detail.index).to.equal(2);
    expect(tour.activeIndex).to.equal(2);

    const fallback = oneEvent(tour, 'lr-tour-step-change-request');
    tour.goToStep(Number.POSITIVE_INFINITY);
    expect(((await fallback) as CustomEvent<{ index: number }>).detail.index).to.equal(0);
    expect(tour.activeIndex).to.equal(0);
  });

  it('the built-in Skip button calls end("skip"), cancelable via preventDefault()', async () => {
    const el = (await fixture(
      html`<div>
        <lr-tour .steps=${makeSteps(2)} open></lr-tour>
        ${targetButtons(2)}
      </div>`,
    )) as HTMLDivElement;
    const tour = el.querySelector('lr-tour') as LyraTour;
    await tour.updateComplete;
    const skipButton = tour.shadowRoot!.querySelector('[part="skip-button"]') as HTMLButtonElement;

    const listener = oneEvent(tour, 'lr-tour-end');
    skipButton.click();
    const event = await listener;
    expect((event as CustomEvent).detail).to.deep.equal({ reason: 'skip' });
    expect(tour.open).to.be.false;

    const el2 = (await fixture(
      html`<div>
        <lr-tour .steps=${makeSteps(2)} open></lr-tour>
        ${targetButtons(2)}
      </div>`,
    )) as HTMLDivElement;
    const tour2 = el2.querySelector('lr-tour') as LyraTour;
    await tour2.updateComplete;
    tour2.addEventListener('lr-tour-end-request', (e) => e.preventDefault());
    (tour2.shadowRoot!.querySelector('[part="skip-button"]') as HTMLButtonElement).click();
    await tour2.updateComplete;
    expect(tour2.open, 'preventDefault() must keep the tour open').to.be.true;
  });

  it('Escape fires lr-tour-end with reason "escape"', async () => {
    const el = (await fixture(
      html`<div>
        <lr-tour .steps=${makeSteps(2)} open></lr-tour>
        ${targetButtons(2)}
      </div>`,
    )) as HTMLDivElement;
    const tour = el.querySelector('lr-tour') as LyraTour;
    await tour.updateComplete;

    const listener = oneEvent(tour, 'lr-tour-end');
    document.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape' }));
    const event = await listener;
    expect((event as CustomEvent).detail).to.deep.equal({ reason: 'escape' });
    expect(tour.open).to.be.false;
  });

  describe('lightDismiss', () => {
    it('a backdrop click does nothing when unset (default)', async () => {
      const el = (await fixture(
        html`<div>
          <lr-tour .steps=${makeSteps(2)} open></lr-tour>
          ${targetButtons(2)}
        </div>`,
      )) as HTMLDivElement;
      const tour = el.querySelector('lr-tour') as LyraTour;
      await tour.updateComplete;
      (tour.shadowRoot!.querySelector('[part="backdrop"]') as SVGElement).dispatchEvent(
        new MouseEvent('click', { bubbles: true }),
      );
      await tour.updateComplete;
      expect(tour.open).to.be.true;
    });

    it('a backdrop click fires lr-tour-end("skip") once lightDismiss is true', async () => {
      const el = (await fixture(
        html`<div>
          <lr-tour .steps=${makeSteps(2)} open .lightDismiss=${true}></lr-tour>
          ${targetButtons(2)}
        </div>`,
      )) as HTMLDivElement;
      const tour = el.querySelector('lr-tour') as LyraTour;
      await tour.updateComplete;
      const listener = oneEvent(tour, 'lr-tour-end');
      (tour.shadowRoot!.querySelector('[part="backdrop"]') as SVGElement).dispatchEvent(
        new MouseEvent('click', { bubbles: true }),
      );
      const event = await listener;
      expect((event as CustomEvent).detail).to.deep.equal({ reason: 'skip' });
      expect(tour.open).to.be.false;
    });
  });

  it('moves focus into [part="popover"] when opened, and again on every step change', async () => {
    const el = (await fixture(
      html`<div>
        <lr-tour .steps=${makeSteps(2)} open></lr-tour>
        ${targetButtons(2)}
      </div>`,
    )) as HTMLDivElement;
    const tour = el.querySelector('lr-tour') as LyraTour;
    await tour.updateComplete;
    await waitFor(
      () => (tour.shadowRoot!.activeElement as HTMLElement | null)?.getAttribute('part'),
      (partName) => partName === 'popover',
    );
    expect((tour.shadowRoot!.activeElement as HTMLElement | null)?.getAttribute('part')).to.equal('popover');

    tour.next();
    await tour.updateComplete;
    await waitFor(
      () => (tour.shadowRoot!.activeElement as HTMLElement | null)?.getAttribute('part'),
      (partName) => partName === 'popover',
    );
    expect((tour.shadowRoot!.activeElement as HTMLElement | null)?.getAttribute('part')).to.equal('popover');
  });

  it('traps Tab/Shift+Tab within the popover, never reaching a light-DOM target outside it', async () => {
    const el = (await fixture(
      html`<div>
        <lr-tour .steps=${makeSteps(1)} open></lr-tour>
        ${targetButtons(1)}
      </div>`,
    )) as HTMLDivElement;
    const tour = el.querySelector('lr-tour') as LyraTour;
    await tour.updateComplete;

    const tab = new KeyboardEvent('keydown', {
      key: 'Tab',
      bubbles: true,
      cancelable: true,
    });
    document.dispatchEvent(tab);
    expect(focusedDescriptor()).to.not.include('tour-target-0');

    const shiftTab = new KeyboardEvent('keydown', {
      key: 'Tab',
      shiftKey: true,
      bubbles: true,
      cancelable: true,
    });
    document.dispatchEvent(shiftTab);
    expect(focusedDescriptor()).to.not.include('tour-target-0');
  });

  it('the default non-interactive target absorbs pointer events at its own center via the backdrop', async () => {
    const el = (await fixture(
      html`<div>
        <lr-tour .steps=${makeSteps(1)}></lr-tour>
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
      () => tour.shadowRoot!.querySelector('[part="backdrop"] .cutout')?.getAttribute('width'),
      (value) => value !== null && value !== '0',
    );

    const rect = targetButton.getBoundingClientRect();
    const cx = rect.left + rect.width / 2;
    const cy = rect.top + rect.height / 2;
    const hit = document.elementFromPoint(cx, cy);
    // document.elementFromPoint() retargets a hit inside an open shadow root to its host --
    // hitting the tour host itself (rather than the light-DOM target button) proves the
    // backdrop, not the button, is what's actually receiving the pointer event. Compared as
    // descriptor strings, not raw nodes, via hitDescriptor() -- see its own doc comment.
    expect(hitDescriptor(hit), 'the backdrop should absorb the hit, retargeted to the <lr-tour> host').to.equal(
      hitDescriptor(tour),
    );
    expect(hitDescriptor(hit)).to.not.equal(hitDescriptor(targetButton));

    targetButton.dispatchEvent(new MouseEvent('click', { bubbles: true }));
    expect(
      clicked,
      "a direct dispatch bypasses hit-testing, so this only proves the fixture button's own listener works",
    ).to.be.true;
  });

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
    tour.addEventListener('lr-tour-end-request', () => endRequests++);
    await focusByKeyboard(opener);
    const originalOverflow = document.documentElement.style.overflow;
    __setAnchoredOverlayRuntimeLoaderForTesting(() => Promise.reject(new Error('positioning unavailable')));
    try {
      tour.start();
      await waitUntil(() => !tour.open, 'unavailable placement did not close the tour');
      await tour.updateComplete;
      expect(tour.hasAttribute('open')).to.equal(false);
      expect(document.documentElement.style.overflow).to.equal(originalOverflow);
      expect(focusedDescriptor()).to.include('#tour-opener');
      expect(starts).to.deep.equal([0]);
      expect(endRequests).to.equal(0);
      expect(ends).to.deep.equal([{ reason: 'unavailable', cancelable: false }]);
    } finally {
      __setAnchoredOverlayRuntimeLoaderForTesting(undefined);
      tour.end();
    }
  });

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

  it('RTL: ArrowLeft calls next(), ArrowRight calls back() (inverse of the LTR default)', async () => {
    const el = (await fixture(
      html`<div>
        <lr-tour .steps=${makeSteps(3)} open active-index="1" dir="rtl"></lr-tour>
        ${targetButtons(3)}
      </div>`,
    )) as HTMLDivElement;
    const tour = el.querySelector('lr-tour') as LyraTour;
    await tour.updateComplete;
    const popover = tour.shadowRoot!.querySelector('[part="popover"]') as HTMLElement;

    press(popover, 'ArrowLeft');
    await tour.updateComplete;
    expect(tour.activeIndex).to.equal(2);

    press(tour.shadowRoot!.querySelector('[part="popover"]') as HTMLElement, 'ArrowRight');
    await tour.updateComplete;
    expect(tour.activeIndex).to.equal(1);
  });

  it('leaves modified directional keys available while the tour is open', async () => {
    const el = await fixture<HTMLDivElement>(html`
      <div>
        <lr-tour .steps=${makeSteps(2)} open></lr-tour>
        ${targetButtons(2)}
      </div>
    `);
    const tour = el.querySelector('lr-tour')!;
    const panel = tour.shadowRoot!.querySelector<HTMLElement>('[part="popover"]')!;
    await waitUntil(() => tour.shadowRoot!.activeElement === panel, 'the opened tour focuses its panel');
    for (const modifier of ['altKey', 'ctrlKey', 'metaKey', 'shiftKey'] as const) {
      const event = new KeyboardEvent('keydown', {
        key: 'ArrowRight', bubbles: true, composed: true, cancelable: true, [modifier]: true,
      });
      panel.dispatchEvent(event);
      expect(event.defaultPrevented).to.equal(false);
      expect(tour.activeIndex).to.equal(0);
    }
  });

  it('ignores key auto-repeat so a held ArrowRight advances once and cannot complete the tour', async () => {
    const el = (await fixture(
      html`<div>
        <lr-tour .steps=${makeSteps(3)} open></lr-tour>
        ${targetButtons(3)}
      </div>`,
    )) as HTMLDivElement;
    const tour = el.querySelector('lr-tour') as LyraTour;
    await tour.updateComplete;
    const popover = tour.shadowRoot!.querySelector('[part="popover"]') as HTMLElement;
    for (const repeat of [false, true, true, true]) {
      popover.dispatchEvent(new KeyboardEvent('keydown', {
        key: 'ArrowRight', bubbles: true, composed: true, cancelable: true, repeat,
      }));
      await tour.updateComplete;
    }
    expect(tour.activeIndex).to.equal(1);
    expect(tour.open).to.equal(true);
  });

  it('wraps the progress dots instead of overflowing a narrow popover with many steps', async () => {
    const el = (await fixture(
      html`<div style="inline-size:320px">
        <lr-tour .steps=${makeSteps(40)} open></lr-tour>
        ${targetButtons(2)}
      </div>`,
    )) as HTMLDivElement;
    const tour = el.querySelector('lr-tour') as LyraTour;
    await tour.updateComplete;
    const popover = tour.shadowRoot!.querySelector('[part="popover"]') as HTMLElement;
    const dots = tour.shadowRoot!.querySelector('.dots') as HTMLElement;
    expect(getComputedStyle(dots).flexWrap).to.equal('wrap');
    expect(popover.scrollWidth).to.be.at.most(popover.clientWidth);
  });

  it('LTR: ArrowRight calls next(), ArrowLeft calls back()', async () => {
    const el = (await fixture(
      html`<div>
        <lr-tour .steps=${makeSteps(3)} open active-index="1"></lr-tour>
        ${targetButtons(3)}
      </div>`,
    )) as HTMLDivElement;
    const tour = el.querySelector('lr-tour') as LyraTour;
    await tour.updateComplete;
    const popover = tour.shadowRoot!.querySelector('[part="popover"]') as HTMLElement;

    press(popover, 'ArrowRight');
    await tour.updateComplete;
    expect(tour.activeIndex).to.equal(2);
  });

  it('ArrowRight/ArrowLeft do nothing when the keydown target is a native text-editing control', async () => {
    const el = (await fixture(
      html`<div>
        <lr-tour .steps=${makeSteps(2)} open><input slot="" id="rich-input" /></lr-tour>
        ${targetButtons(2)}
      </div>`,
    )) as HTMLDivElement;
    const tour = el.querySelector('lr-tour') as LyraTour;
    await tour.updateComplete;
    const input = tour.querySelector('#rich-input') as HTMLInputElement;

    press(input, 'ArrowRight');
    await tour.updateComplete;
    expect(tour.activeIndex, 'ArrowRight inside a text-editing control must not advance the tour').to.equal(0);
  });

  it('does not hijack arrows from native and ARIA controls that own directional keys', async () => {
    const el = (await fixture(
      html`<div>
        <lr-tour .steps=${makeSteps(2)} open>
          <select id="rich-select">
            <option>One</option>
            <option>Two</option>
          </select>
          <input id="rich-range" type="range" />
          <div id="rich-slider" role="slider" tabindex="0" aria-valuemin="0" aria-valuemax="10"></div>
        </lr-tour>
        ${targetButtons(2)}
      </div>`,
    )) as HTMLDivElement;
    const tour = el.querySelector('lr-tour') as LyraTour;
    await tour.updateComplete;
    for (const id of ['rich-select', 'rich-range', 'rich-slider']) {
      const control = tour.querySelector(`#${id}`)!;
      const event = new KeyboardEvent('keydown', {
        key: 'ArrowRight',
        bubbles: true,
        composed: true,
        cancelable: true,
      });
      control.dispatchEvent(event);
      expect(event.defaultPrevented, `${id} keeps its ArrowRight default`).to.be.false;
      expect(tour.activeIndex).to.equal(0);
    }
  });

  it('does not hijack directional keys from a foreign-realm slotted control after adoption', async () => {
    const frame = document.createElement('iframe');
    document.body.append(frame);
    const ownerDocument = frame.contentDocument!;
    const ownerWindow = frame.contentWindow!;
    const tour = document.createElement('lr-tour') as LyraTour;
    try {
      const lifecycle = tour as unknown as {
        renderRoot: HTMLElement | DocumentFragment;
        createRenderRoot(): ShadowRoot;
      };
      lifecycle.renderRoot = lifecycle.createRenderRoot();
      ownerDocument.body.append(ownerDocument.adoptNode(tour));
      await tour.updateComplete;
      const firstTarget = ownerDocument.createElement('button');
      const secondTarget = ownerDocument.createElement('button');
      const input = ownerDocument.createElement('input');
      firstTarget.id = 'foreign-target-0';
      secondTarget.id = 'foreign-target-1';
      ownerDocument.body.append(firstTarget, secondTarget);
      tour.append(input);
      tour.steps = [
        { stepId: 'first', target: '#foreign-target-0', heading: 'First' },
        { stepId: 'second', target: '#foreign-target-1', heading: 'Second' },
      ];
      await tour.updateComplete;
      tour.start();
      await tour.updateComplete;

      const event = new ownerWindow.KeyboardEvent('keydown', {
        key: 'ArrowRight',
        bubbles: true,
        composed: true,
        cancelable: true,
      });
      input.dispatchEvent(event);
      await tour.updateComplete;

      expect(event.defaultPrevented).to.be.false;
      expect(tour.activeIndex).to.equal(0);
    } finally {
      if (tour.open) {
        tour.end('api');
        await tour.updateComplete;
      }
      tour.remove();
      frame.remove();
    }
  });

  describe('i18n', () => {
    it('renders the built-in English strings unchanged with no locale registered', async () => {
      const el = (await fixture(
        html`<div>
          <lr-tour .steps=${makeSteps(2)} open></lr-tour>
          ${targetButtons(2)}
        </div>`,
      )) as HTMLDivElement;
      const tour = el.querySelector('lr-tour') as LyraTour;
      await tour.updateComplete;
      expect(tour.shadowRoot!.querySelector('[part="previous-button"]')!.textContent!.trim()).to.equal('Previous');
      expect(tour.shadowRoot!.querySelector('[part="skip-button"]')!.textContent!.trim()).to.equal('Skip');
      expect(tour.shadowRoot!.querySelector('[part="next-button"]')!.textContent!.trim()).to.equal('Next');
      expect(tour.shadowRoot!.querySelector('[part="progress-text"]')!.textContent!.trim()).to.equal('Step 1 of 2');
    });

    it('a .strings override actually reaches the rendered Skip button', async () => {
      const el = (await fixture(
        html`<div>
          <lr-tour .steps=${makeSteps(2)} open .strings=${{ tourSkip: 'Passer' }}></lr-tour>
          ${targetButtons(2)}
        </div>`,
      )) as HTMLDivElement;
      const tour = el.querySelector('lr-tour') as LyraTour;
      await tour.updateComplete;
      expect(tour.shadowRoot!.querySelector('[part="skip-button"]')!.textContent!.trim()).to.equal('Passer');
    });

    it('a registered locale supplies tourStepOf without an explicit .strings override', async () => {
      registerLyraLocale('fr-test-tour', {
        tourStepOf: 'Étape {current} sur {total}',
      });
      const el = (await fixture(
        html`<div>
          <lr-tour .steps=${makeSteps(2)} open locale="fr-test-tour"></lr-tour>
          ${targetButtons(2)}
        </div>`,
      )) as HTMLDivElement;
      const tour = el.querySelector('lr-tour') as LyraTour;
      await tour.updateComplete;
      expect(tour.shadowRoot!.querySelector('[part="progress-text"]')!.textContent!.trim()).to.equal('Étape 1 sur 2');
    });
  });

  it('ending the tour returns focus to whatever had focus before start()/open was first set', async () => {
    const trigger = document.createElement('button');
    trigger.textContent = 'open';
    document.body.appendChild(trigger);
    trigger.focus();

    const el = (await fixture(
      html`<div>
        <lr-tour .steps=${makeSteps(2)}></lr-tour>
        ${targetButtons(2)}
      </div>`,
    )) as HTMLDivElement;
    const tour = el.querySelector('lr-tour') as LyraTour;
    tour.start();
    await tour.updateComplete;
    await waitFor(() => document.activeElement !== trigger, Boolean);
    expect(document.activeElement !== trigger).to.equal(true);

    tour.end('api');
    await tour.updateComplete;
    expect(document.activeElement === trigger).to.equal(true);

    trigger.remove();
  });

  it('returns focus to a start trigger the host re-shows only after lr-tour-end', async () => {
    const el = (await fixture(
      html`<div>
        <lr-tour .steps=${makeSteps(2)}></lr-tour>
        ${targetButtons(2)}
      </div>`,
    )) as HTMLDivElement;
    const tour = el.querySelector('lr-tour') as LyraTour;
    await expectFocusReturnsToReshownOpener({
      host: tour,
      closeEvent: 'lr-tour-end',
      open: async () => {
        tour.start();
        await tour.updateComplete;
      },
      close: async () => {
        tour.end('api');
        await tour.updateComplete;
      },
    });
  });

  it('preserves the original focus-return target across modal/interactive step transitions', async () => {
    const trigger = document.createElement('button');
    trigger.textContent = 'open';
    document.body.append(trigger);
    trigger.focus();

    try {
      const el = (await fixture(
        html`<div>
          <lr-tour
            .steps=${makeSteps(2, (index) => ({
              interactiveTarget: index === 1,
            }))}
          ></lr-tour>
          ${targetButtons(2)}
        </div>`,
      )) as HTMLDivElement;
      const tour = el.querySelector('lr-tour') as LyraTour;
      tour.start();
      await tour.updateComplete;
      await waitFor(() => document.activeElement !== trigger, Boolean);

      const veto = (event: Event): void => event.preventDefault();
      tour.addEventListener('lr-tour-step-change-request', veto);
      tour.next();
      await tour.updateComplete;
      expect(tour.activeIndex).to.equal(0);
      expect(document.activeElement === trigger).to.be.false;
      tour.removeEventListener('lr-tour-step-change-request', veto);

      tour.next();
      await tour.updateComplete;
      await waitFor(() => tour.activeIndex === 1 && document.activeElement !== trigger, Boolean);
      expect(tour.activeIndex).to.equal(1);
      expect(document.activeElement === trigger).to.be.false;

      (el.querySelector('#tour-target-1') as HTMLButtonElement).focus();
      tour.back();
      await tour.updateComplete;
      expect(tour.activeIndex).to.equal(0);
      expect(document.activeElement === trigger).to.be.false;

      tour.end('api');
      await tour.updateComplete;
      expect(document.activeElement === trigger).to.be.true;
    } finally {
      trigger.remove();
    }
  });

  describe('external removal while open', () => {
    it('fires lr-tour-end("unmount") exactly once when removed from the DOM without calling end()', async () => {
      const el = (await fixture(
        html`<div>
          <lr-tour .steps=${makeSteps(2)} open></lr-tour>
          ${targetButtons(2)}
        </div>`,
      )) as HTMLDivElement;
      const tour = el.querySelector('lr-tour') as LyraTour;
      await tour.updateComplete;
      let count = 0;
      let detail: unknown;
      let cancelable: boolean | undefined;
      tour.addEventListener('lr-tour-end', (e) => {
        count++;
        detail = (e as CustomEvent).detail;
        cancelable = e.cancelable;
      });

      tour.remove();
      await Promise.resolve();
      await Promise.resolve();

      expect(count).to.equal(1);
      expect(detail).to.deep.equal({ reason: 'unmount' });
      expect(cancelable, 'removal has already happened and cannot be vetoed').to.be.false;
      expect(tour.open).to.be.false;
    });

    it('a synchronous reparent restores the scroll lock and overlay registration without double-firing unmount', async () => {
      const el = (await fixture(
        html`<div>
          <lr-tour .steps=${makeSteps(2)} open></lr-tour>
          ${targetButtons(2)}
        </div>`,
      )) as HTMLDivElement;
      const tour = el.querySelector('lr-tour') as LyraTour;
      await tour.updateComplete;
      expect(document.documentElement.style.overflow).to.equal('hidden');
      let count = 0;
      tour.addEventListener('lr-tour-end', () => count++);

      const otherContainer = document.createElement('div');
      document.body.appendChild(otherContainer);
      otherContainer.appendChild(tour); // disconnect + reconnect synchronously, same instance

      await Promise.resolve();
      await Promise.resolve();

      expect(count, 'a reparent must not be mistaken for a real removal').to.equal(0);
      expect(tour.open).to.be.true;
      expect(document.documentElement.style.overflow).to.equal('hidden');

      tour.end('api');
      await tour.updateComplete;
      otherContainer.remove();
    });

    it('re-resolves an open step when its target disappears and returns across synchronous reparents', async () => {
      const root = await fixture<HTMLDivElement>(html`<div>
        <lr-tour .steps=${makeSteps(1)} open></lr-tour>
        ${targetButtons(1)}
        <div id="destination"></div>
      </div>`);
      const tour = root.querySelector<LyraTour>('lr-tour')!;
      const destination = root.querySelector('#destination')!;
      const target = root.querySelector('#tour-target-0')!;
      const unanchored = () => tour.shadowRoot!.querySelector('[part="popover"]')?.hasAttribute('data-unanchored');
      expect(unanchored()).to.equal(false);
      const missing = oneEvent(tour, 'lr-tour-target-missing');
      target.remove();
      destination.append(tour);
      expect((await missing).detail.index).to.equal(0);
      expect(unanchored()).to.equal(true);
      expect(tour.open).to.equal(true);

      root.append(target, tour);
      await waitUntil(() => unanchored() === false, 'restored target anchors the open step');
      expect(tour.activeIndex).to.equal(0);
      expect(tour.shadowRoot!.querySelector('[part="heading"]')?.textContent).to.equal('Heading 0');
      tour.end('api');
      await tour.updateComplete;
    });

    it('reactivates the overlay fresh on reconnect when the previous handle is no longer active', async () => {
      const el = (await fixture(
        html`<div>
          <lr-tour .steps=${makeSteps(1)} open></lr-tour>
          ${targetButtons(1)}
        </div>`,
      )) as HTMLDivElement;
      const tour = el.querySelector('lr-tour') as LyraTour;
      await tour.updateComplete;
      const overlay = (
        tour as unknown as {
          overlay?: { isActive(): boolean; deactivate: (options?: { restoreFocus?: boolean }) => void };
        }
      ).overlay;
      expect(overlay?.isActive()).to.be.true;
      // Directly deactivate the underlying overlay-manager entry without going through the
      // tour's own disconnect path, simulating a handle that is no longer active by the time a
      // reconnect happens (unlike the synchronous-reparent case above, where suspend()/resume()
      // apply).
      overlay!.deactivate({ restoreFocus: false });
      expect(overlay!.isActive()).to.be.false;

      const otherContainer = document.createElement('div');
      document.body.appendChild(otherContainer);
      otherContainer.appendChild(tour); // synchronous reparent -- disconnectedCallback then connectedCallback

      await tour.updateComplete;
      expect(tour.open).to.be.true;
      const newOverlay = (tour as unknown as { overlay?: { isActive(): boolean } }).overlay;
      expect(newOverlay?.isActive()).to.be.true;

      otherContainer.remove();
    });
  });

  it('falls back to a plain String() for the step-progress count when locale number formatting throws', async () => {
    const OriginalNumberFormat = Intl.NumberFormat;
    class ThrowingNumberFormat {
      format(): never {
        throw new Error('formatting exploded');
      }
    }
    (Intl as unknown as { NumberFormat: unknown }).NumberFormat = ThrowingNumberFormat;
    try {
      const el = (await fixture(
        html`<div>
          <lr-tour lang="en-x-tourfmt-probe" .steps=${makeSteps(2)} open></lr-tour>
          ${targetButtons(2)}
        </div>`,
      )) as HTMLDivElement;
      const tour = el.querySelector('lr-tour') as LyraTour;
      await tour.updateComplete;
      expect(tour.shadowRoot!.querySelector('[part="progress-text"]')!.textContent!.trim()).to.equal('Step 1 of 2');
    } finally {
      (Intl as unknown as { NumberFormat: unknown }).NumberFormat = OriginalNumberFormat;
    }
  });

  it('a host aria-label overrides the per-step heading-derived aria-labelledby name', async () => {
    const el = (await fixture(
      html`<div>
        <lr-tour .steps=${makeSteps(2)} open aria-label="Custom tour name"></lr-tour>
        ${targetButtons(2)}
      </div>`,
    )) as HTMLDivElement;
    const tour = el.querySelector('lr-tour') as LyraTour;
    await tour.updateComplete;
    const popover = tour.shadowRoot!.querySelector('[part="popover"]') as HTMLElement;
    expect(popover.getAttribute('aria-label')).to.equal('Custom tour name');
    expect(popover.hasAttribute('aria-labelledby')).to.be.false;
  });

  it('keeps an explicitly empty host aria-label from being re-named by the step heading', async () => {
    const el = (await fixture(
      html`<div>
        <lr-tour .steps=${makeSteps(2)} open aria-label=""></lr-tour>
        ${targetButtons(2)}
      </div>`,
    )) as HTMLDivElement;
    const tour = el.querySelector('lr-tour') as LyraTour;
    await tour.updateComplete;
    const popover = tour.shadowRoot!.querySelector('[part="popover"]') as HTMLElement;
    // `aria-label=""` is HTML/ARIA's explicit "this has no accessible name". Routing the name
    // through aria-labelledby instead does not merely ignore the author, it re-names the dialog
    // from the visible heading behind their back.
    expect(popover.hasAttribute('aria-labelledby')).to.be.false;
    expect(popover.getAttribute('aria-label')).to.equal('');
  });

  it('keeps an explicitly empty host aria-label from falling back to the step-count name', async () => {
    const tour = (await fixture(html`
      <lr-tour
        .steps=${[{ stepId: 'no-heading', target: '#missing-target', heading: '' }]}
        open
        aria-label=""
      ></lr-tour>
    `)) as LyraTour;
    await tour.updateComplete;
    const popover = tour.shadowRoot!.querySelector('[part="popover"]') as HTMLElement;
    expect(popover.getAttribute('aria-label')).to.equal('');
    expect(popover.hasAttribute('aria-labelledby')).to.be.false;
  });

  it('gives a whitespace-heading dialog a localized fallback name with rich content and a missing target', async () => {
    const tour = (await fixture(html`
      <lr-tour .steps=${[{ stepId: 'blank-heading', target: '#missing-target', heading: '  \n  ' }]} open>
        <p><strong>Rich body</strong> remains descriptive content.</p>
      </lr-tour>
    `)) as LyraTour;
    await tour.updateComplete;
    const popover = tour.shadowRoot!.querySelector('[part="popover"]') as HTMLElement;
    expect(popover.getAttribute('aria-label')).to.equal('Step 1 of 1');
    expect(popover.hasAttribute('aria-labelledby')).to.be.false;
    expect(popover.getAttribute('aria-describedby')).to.include('tour-body');
    await expect(tour).to.be.accessible();
  });

  it('mixes the Next button fill toward the shared partner on hover and further again on press', async () => {
    const el = (await fixture(
      html`<div>
        <lr-tour data-lr-theme-scope
          style="--lr-color-brand: rgb(200, 200, 200); --lr-color-mix-partner: rgb(0, 0, 0); --lr-color-mix-hover: 10%; --lr-color-mix-active: 60%"
          .steps=${makeSteps(3)}
          open
        ></lr-tour>
        ${targetButtons(3)}
      </div>`,
    )) as HTMLDivElement;
    const tour = el.querySelector('lr-tour') as LyraTour;
    await tour.updateComplete;
    const button = tour.shadowRoot!.querySelector<HTMLElement>('[part="next-button"]')!;
    const resting = getComputedStyle(button).backgroundColor;
    try {
      await hoverTarget(button);
      await waitUntil(
        () => getComputedStyle(button).backgroundColor !== resting,
        'the tour Next hover fill never painted'
      );
      const hovered = getComputedStyle(button).backgroundColor;
      expect(getComputedStyle(button).filter).to.equal('none');

      await sendMouse({ type: 'down' });
      await waitUntil(
        () => getComputedStyle(button).backgroundColor !== hovered,
        'the tour Next pressed fill never painted beyond hover'
      );
      const pressed = getComputedStyle(button).backgroundColor;
      expect(getComputedStyle(button).filter).to.equal('none');
      expect(channelDistance(pressed, resting)).to.be.greaterThan(
        channelDistance(hovered, resting)
      );
    } finally {
      await resetMouse();
    }
  });

  it('gives the Previous/Skip buttons a pressed fill deeper than their hover fill', async () => {
    for (const part of ['previous-button', 'skip-button']) {
      const el = (await fixture(
        html`<div>
          <lr-tour
            style="--lr-color-brand-quiet: rgb(200, 200, 200); --lr-color-mix-partner: rgb(0, 0, 0); --lr-color-mix-hover: 10%; --lr-color-mix-active: 60%"
            .steps=${makeSteps(3)}
            open
          ></lr-tour>
          ${targetButtons(3)}
        </div>`,
      )) as HTMLDivElement;
      const tour = el.querySelector('lr-tour') as LyraTour;
      await tour.updateComplete;
      if (part === 'previous-button') {
        tour.goToStep(1);
        await tour.updateComplete;
      }
      const button = tour.shadowRoot!.querySelector<HTMLElement>(`[part="${part}"]`)!;
      const resting = getComputedStyle(button).backgroundColor;
      try {
        await hoverTarget(button);
        await waitUntil(
          () => getComputedStyle(button).backgroundColor !== resting,
          `${part} hover fill never painted`
        );
        const hovered = getComputedStyle(button).backgroundColor;
        await sendMouse({ type: 'down' });
        await waitUntil(
          () => getComputedStyle(button).backgroundColor !== hovered,
          `${part} pressed fill never painted beyond hover`
        );
        const pressed = getComputedStyle(button).backgroundColor;
        expect(
          channelDistance(pressed, resting),
          `part=${part}; resting=${resting}; hovered=${hovered}; pressed=${pressed}`
        ).to.be.greaterThan(channelDistance(hovered, resting));
      } finally {
        await resetMouse();
      }
    }
  });

  it('lets consumer ::part(previous-button/skip-button):hover overrides win under a real pointer', async () => {
    const el = (await fixture(
      html`<div>
        <style>
          lr-tour::part(previous-button):hover,
          lr-tour::part(skip-button):hover {
            background: rgb(7, 8, 9);
          }
        </style>
        <lr-tour .steps=${makeSteps(2)} open></lr-tour>
        ${targetButtons(2)}
      </div>`,
    )) as HTMLDivElement;
    const tour = el.querySelector('lr-tour') as LyraTour;
    await tour.updateComplete;
    tour.goToStep(1);
    await tour.updateComplete;
    for (const part of ['previous-button', 'skip-button']) {
      const button = tour.shadowRoot!.querySelector<HTMLElement>(`[part="${part}"]`)!;
      try {
        await hoverTarget(button);
        await waitUntil(
          () => getComputedStyle(button).backgroundColor === 'rgb(7, 8, 9)',
          `the consumer ${part} hover override never won`
        );
      } finally {
        await resetMouse();
      }
    }
  });

  it('recolors the current progress dot from an ancestor --lr-tour-progress-dot-current-bg, not the bare shared --lr-color-brand token', async () => {
    const el = (await fixture(
      html`<div style="--lr-tour-progress-dot-current-bg: rgb(0, 51, 102);">
        <lr-tour .steps=${makeSteps(3)} open></lr-tour>
        ${targetButtons(3)}
      </div>`,
    )) as HTMLDivElement;
    const tour = el.querySelector('lr-tour') as LyraTour;
    await tour.updateComplete;
    const currentDot = tour.shadowRoot!.querySelector('[part="progress-dot"][data-current]') as HTMLElement;
    expect(getComputedStyle(currentDot).backgroundColor).to.equal('rgb(0, 51, 102)');
  });

  it('is accessible with an open, multi-step tour and a resolvable target', async () => {
    const el = (await fixture(
      html`<div>
        <lr-tour .steps=${makeSteps(3)} open></lr-tour>
        ${targetButtons(3)}
      </div>`,
    )) as HTMLDivElement;
    const tour = el.querySelector('lr-tour') as LyraTour;
    await tour.updateComplete;
    // `[part='popover']`'s lr-tour-popover-in plays from first paint regardless of `open` already
    // being set in the fixture (it's a CSS @keyframes animation, not a transition, so there is no
    // "already at rest" starting state to skip). Left running, axe's color-contrast check factors
    // in the popover's current (transitional) opacity, so sampling mid-fade blends its text and
    // background toward each other and reports a false "serious" violation. Finishing the
    // animation outright matches the idiom overlay.test.ts already uses for this same kind of
    // reveal animation.
    tour
      .shadowRoot!.querySelector('[part="popover"]')
      ?.getAnimations()
      .forEach((animation) => animation.finish());
    await expect(tour).to.be.accessible();
  });

  it('is accessible with progress disabled and a hidden Previous control', async () => {
    const el = (await fixture(
      html`<div>
        <lr-tour .steps=${makeSteps(2, () => ({ hidePrevious: true }))} open without-progress></lr-tour>
        ${targetButtons(2)}
      </div>`,
    )) as HTMLDivElement;
    const tour = el.querySelector('lr-tour') as LyraTour;
    await tour.updateComplete;
    // See the identical comment above -- `[part='popover']`'s reveal keyframes play from first
    // paint even though `open` is already set in the fixture.
    tour
      .shadowRoot!.querySelector('[part="popover"]')
      ?.getAnimations()
      .forEach((animation) => animation.finish());
    await expect(tour).to.be.accessible();
  });

  it('the popover does not overflow a narrow 320px allocation', async () => {
    const el = (await fixture(
      html`<div style="width: 320px;">
        <lr-tour
          .steps=${makeSteps(1, () => ({
            heading: 'A heading long enough to wrap across several lines in a narrow panel',
            content:
              'Body copy that is also long enough to demonstrate wrapping instead of horizontal overflow in a 320px-wide allocation.',
          }))}
          open
        ></lr-tour>
        <button id="tour-target-0" style="position:fixed; top:10px; left:10px;">target 0</button>
      </div>`,
    )) as HTMLDivElement;
    const tour = el.querySelector('lr-tour') as LyraTour;
    await tour.updateComplete;
    const popover = tour.shadowRoot!.querySelector('[part="popover"]') as HTMLElement;
    const viewportWidth = document.documentElement.clientWidth;
    expect(popover.getBoundingClientRect().width).to.be.at.most(viewportWidth);
  });

  it('wraps an unbroken heading and keeps every footer action at the shared hit-area floor', async () => {
    const el = (await fixture(
      html`<div>
        <lr-tour
          style="--lr-icon-button-size: 44px;"
          .steps=${makeSteps(1, () => ({
            heading: 'AnExceptionallyLongUnbrokenTourHeadingThatMustWrap',
          }))}
          open
        ></lr-tour>
        ${targetButtons(1)}
      </div>`,
    )) as HTMLDivElement;
    const tour = el.querySelector('lr-tour') as LyraTour;
    await tour.updateComplete;
    const heading = tour.shadowRoot!.querySelector('[part="heading"]') as HTMLElement;
    expect(getComputedStyle(heading).overflowWrap).to.equal('anywhere');
    for (const button of tour.shadowRoot!.querySelectorAll<HTMLElement>('[part$="-button"]')) {
      expect(parseFloat(getComputedStyle(button).minBlockSize)).to.be.at.least(44);
    }
  });

  it('collapses the popover enter animation under prefers-reduced-motion, and runs it otherwise', async () => {
    await setReducedMotion('no-preference');
    try {
      const el = (await fixture(
        html`<div>
          <lr-tour data-lr-theme-scope style="--lr-transition-base: 3s" .steps=${makeSteps(1)} open></lr-tour>
          ${targetButtons(1)}
        </div>`,
      )) as HTMLDivElement;
      const tour = el.querySelector('lr-tour') as LyraTour;
      await tour.updateComplete;
      const popover = tour.shadowRoot!.querySelector('[part="popover"]') as HTMLElement;

      const fullMotion = getComputedStyle(popover);
      expect(fullMotion.animationName).to.equal('lr-tour-popover-in');
      expect(fullMotion.animationDuration).to.equal('3s');

      await setReducedMotion('reduce');
      await new Promise<void>((resolve) => requestAnimationFrame(() => requestAnimationFrame(() => resolve())));
      expect(matchMedia('(prefers-reduced-motion: reduce)').matches).to.equal(true);
      const reducedMotion = getComputedStyle(popover);
      expect(reducedMotion.animationName).to.equal('none');
    } finally {
      await setReducedMotion('no-preference');
    }
  });

  it('does not trigger a Lit "scheduled an update after an update completed" dev warning across start/next/back/goToStep/a missing-target step/end', async () => {
    const globalWarnings = (globalThis as { litIssuedWarnings?: Set<string> }).litIssuedWarnings;
    globalWarnings?.forEach((warning) => {
      if (warning.includes('scheduled an update')) globalWarnings.delete(warning);
    });
    const originalWarn = console.warn;
    const calls: unknown[][] = [];
    console.warn = (...args: unknown[]) => calls.push(args);
    try {
      const el = (await fixture(
        html`<div>
          <lr-tour .steps=${makeSteps(3, (index) => (index === 1 ? { target: '#does-not-exist' } : {}))}></lr-tour>
          ${targetButtons(3)}
        </div>`,
      )) as HTMLDivElement;
      const tour = el.querySelector('lr-tour') as LyraTour;

      tour.start();
      await tour.updateComplete;
      tour.next(); // step 1: target does not resolve -- exercises the unanchored path
      await tour.updateComplete;
      tour.next(); // step 2: target resolves again
      await tour.updateComplete;
      tour.back();
      await tour.updateComplete;
      tour.goToStep(2);
      await tour.updateComplete;
      tour.end('api');
      await tour.updateComplete;
    } finally {
      console.warn = originalWarn;
    }
    expect(
      calls
        .flat()
        .map(String)
        .some((message) => message.includes('scheduled an update')),
    ).to.be.false;
  });
});

it('clamps the rendered tour popover width through the shared popover-viewport-clamp token', async () => {
  const wrapper = await fixture<HTMLElement>(html`
    <div>
      <lr-tour
        open
        style="--lr-popover-viewport-clamp: 100px"
        .steps=${makeSteps(1, () => ({
          heading: 'AnExceptionallyLongUnbrokenTourHeadingThatMustClamp',
          body: 'AnExceptionallyLongUnbrokenTourBodyThatMustClamp',
        }))}
      ></lr-tour>
      ${targetButtons(1)}
    </div>
  `);
  const tour = wrapper.querySelector('lr-tour') as LyraTour;
  await tour.updateComplete;
  const popover = tour.shadowRoot!.querySelector<HTMLElement>('[part="popover"]')!;
  await waitUntil(
    () => popover.getBoundingClientRect().width > 0,
    'the tour popover never acquired rendered geometry'
  );
  expect(popover.getBoundingClientRect().width).to.be.at.most(100.5);
});

it('does not lock scroll or hijack Escape when opened while detached', async () => {
  const el = (await fixture(html`<lr-tour></lr-tour>`)) as LyraTour;
  el.steps = [{ stepId: 'detached', target: 'body', heading: 'One', content: 'First' }];
  await el.updateComplete;

  const overflowBefore = document.documentElement.style.overflow;
  el.remove();
  await el.updateComplete;

  el.open = true;
  await el.updateComplete;
  // Lit keeps updating a detached element; without an isConnected guard this locks the real
  // document and installs a global Escape handler with nothing visible on screen.
  expect(document.documentElement.style.overflow, 'the page must stay scrollable').to.equal(overflowBefore);

  const escape = new KeyboardEvent('keydown', {
    key: 'Escape',
    bubbles: true,
    cancelable: true,
  });
  document.dispatchEvent(escape);
  expect(escape.defaultPrevented, 'Escape must not be swallowed by a detached tour').to.be.false;
});

it('requests ordinary tour completion with a reason before closing', async () => {
  const wrapper = await fixture<HTMLDivElement>(html`<div><lr-tour .steps=${makeSteps(1)}></lr-tour>${targetButtons(1)}</div>`);
  const tour = wrapper.querySelector<LyraTour>('lr-tour')!;
  tour.start();
  await tour.updateComplete;
  const order: string[] = [];
  const veto = (event: CustomEvent<{ reason: string }>) => {
    order.push('request');
    expect(tour.open).to.be.true;
    expect(event.detail).to.deep.equal({ reason: 'api' });
    event.preventDefault();
  };
  tour.addEventListener('lr-tour-end-request', veto);
  tour.addEventListener('lr-tour-end', (event) => {
    order.push('commit');
    expect(event.detail).to.deep.equal({ reason: 'api' });
    expect(event.cancelable).to.be.false;
    expect(tour.open).to.be.false;
  });
  tour.end('api');
  await tour.updateComplete;
  expect(order).to.deep.equal(['request']);
  expect(tour.open).to.be.true;
  tour.removeEventListener('lr-tour-end-request', veto);
  tour.end('api');
  expect(order).to.deep.equal(['request', 'commit']);
  expect(tour.open).to.be.false;
});

it('runs the start/end lifecycle for post-mount open writes, including the end veto', async () => {
  const wrapper = await fixture<HTMLElement>(html`
    <div><lr-tour .steps=${makeSteps(1)}></lr-tour><button id="tour-target-0">Target</button></div>
  `);
  const tour = wrapper.querySelector('lr-tour') as LyraTour;
  await tour.updateComplete;
  const started = oneEvent(tour, 'lr-tour-start');
  tour.open = true;
  await started;
  tour.addEventListener('lr-tour-end-request', (event) => event.preventDefault(), { once: true });
  tour.open = false;
  expect(tour.open, 'a vetoed end keeps the tour open').to.equal(true);
  const ended = oneEvent(tour, 'lr-tour-end');
  tour.open = false;
  expect((await ended).detail.reason).to.equal('api');
  await tour.updateComplete;
  expect(tour.hasAttribute('open')).to.equal(false);
});

it('reports the rendered step after navigation and direct index writes', async () => {
  const el = await fixture<LyraTour>(html`<lr-tour .steps=${makeSteps(3)} open></lr-tour>`);
  const events: unknown[] = [];
  el.addEventListener('lr-tour-step-activate', event => {
    const detail = (event as CustomEvent).detail;
    events.push([detail.previousIndex, detail.index, detail.step === el.steps[detail.index], detail.via,
      el.getAttribute('active-index'), event.cancelable]);
  });
  el.next();
  await el.updateComplete;
  el.activeIndex = 2;
  await el.updateComplete;
  el.addEventListener('lr-tour-step-change-request', event => event.preventDefault(), { once: true });
  el.back();
  await el.updateComplete;
  expect(events).to.deep.equal([[0, 1, true, 'next', '1', false], [1, 2, true, 'api', '2', false]]);
});

it('resolves the active target again when steps are reassigned after mounting it', async () => {
  const wrapper = await fixture<HTMLDivElement>(html`<div><lr-tour open .steps=${makeSteps(1)}></lr-tour></div>`);
  const el = wrapper.querySelector<LyraTour>('lr-tour')!;
  expect(Boolean(el.shadowRoot!.querySelector('[data-unanchored]'))).to.equal(true);
  const target = document.createElement('button');
  target.id = 'tour-target-0';
  wrapper.append(target);
  el.steps = [...el.steps];
  await el.updateComplete;
  expect(Boolean(el.shadowRoot!.querySelector('[data-unanchored]'))).to.equal(false);
});

it('keeps the step chosen by a synchronous request listener', async () => {
  const el = await fixture<LyraTour>(html`<lr-tour open .steps=${makeSteps(3)}></lr-tour>`);
  el.addEventListener('lr-tour-step-change-request', () => { el.activeIndex = 2; }, { once: true });
  el.next();
  await el.updateComplete;
  expect(el.activeIndex).to.equal(2);
});

it('keeps a declarative open pending until steps arrive, whichever is assigned first', async () => {
  const el = await fixture<LyraTour>(html`<lr-tour open></lr-tour>`);
  let ended = 0;
  el.addEventListener('lr-tour-end', () => { ended++; });
  await new Promise(resolve => setTimeout(resolve, 20));
  expect(el.open, 'open survives an empty first update').to.equal(true);
  expect(el.hasAttribute('open')).to.equal(true);
  el.steps = makeSteps(2);
  await el.updateComplete;
  expect(el.open).to.equal(true);
  expect(el.shadowRoot!.querySelector('[part="heading"]')?.textContent).to.equal('Heading 0');
  expect(ended).to.equal(0);
});

it('keeps waiting for steps through unrelated updates and ends as unavailable on an empty assignment', async () => {
  const el = await fixture<LyraTour>(html`<lr-tour open></lr-tour>`);
  const reasons: string[] = [];
  el.addEventListener('lr-tour-end', event => reasons.push((event as CustomEvent<{ reason: string }>).detail.reason));
  el.strings = { tourSkip: 'Skip it' };
  await el.updateComplete;
  expect(el.open, 'an unrelated update keeps the request pending').to.equal(true);
  expect(reasons).to.deep.equal([]);
  el.steps = [];
  await el.updateComplete;
  expect(el.open).to.equal(false);
  expect(reasons).to.deep.equal(['unavailable']);
});

it('does not report a step activation while the tour is closed', async () => {
  const el = await fixture<LyraTour>(html`<lr-tour .steps=${makeSteps(4)}></lr-tour>`);
  const events: unknown[] = [];
  el.addEventListener('lr-tour-step-activate', event => events.push((event as CustomEvent).detail.index));
  el.activeIndex = 3;
  await el.updateComplete;
  expect(events).to.deep.equal([]);
});

it('does not allocate optional body and heading rows without content', async () => {
  const steps: LyraTourStep[] = [{ stepId: 'heading', target: '#optional-tour-target', heading: 'Heading' }];
  const wrap = await fixture<HTMLDivElement>(html`
    <div><button id="optional-tour-target">Target</button><lr-tour .steps=${steps} open></lr-tour></div>
  `);
  const el = wrap.querySelector<LyraTour>('lr-tour')!;
  const part = (name: string) => el.shadowRoot!.querySelector<HTMLElement>(`[part="${name}"]`)!;
  await waitUntil(() => part('heading').getBoundingClientRect().height > 0);
  expect(part('body').getBoundingClientRect().height).to.equal(0);
  expect(getComputedStyle(part('body')).display).to.equal('none');
  el.steps = [{ ...steps[0]!, heading: '', content: 'Body' }];
  await el.updateComplete;
  expect(getComputedStyle(part('heading')).display).to.equal('none');
  expect(part('body').getBoundingClientRect().height).to.be.greaterThan(0);
});

it('coalesces end and open writes from an end-request listener', async () => {
  const root = await fixture<HTMLElement>(html`<div><button id="tour-target-0">Target</button>
    <lr-tour open .steps=${makeSteps(1)}></lr-tour></div>`);
  const tour = root.querySelector<LyraTour>('lr-tour')!;
  let requests = 0;
  let ends = 0;
  tour.addEventListener('lr-tour-end-request', () => {
    if (++requests === 1) { tour.end(); tour.open = false; }
  });
  tour.addEventListener('lr-tour-end', () => { ends++; });
  tour.end();
  expect([requests, ends, tour.open]).to.deep.equal([1, 1, false]);
});

describe('<lr-tour> lifecycle and navigation guards', () => {
  it('takes no modal overlay when a tour awaiting steps is reparented', async () => {
    const wrapper = await fixture<HTMLElement>(html`<div><lr-tour open></lr-tour><section></section></div>`);
    const tour = wrapper.querySelector<LyraTour>('lr-tour')!;
    const overlayActive = (): boolean =>
      (tour as unknown as { overlay?: { isActive(): boolean } }).overlay?.isActive() === true;
    expect(overlayActive()).to.equal(false);
    wrapper.querySelector('section')!.append(tour);
    await tour.updateComplete;
    await new Promise(resolve => setTimeout(resolve, 20));
    expect(overlayActive(), 'no invisible modal overlay').to.equal(false);
    expect(tour.open).to.equal(true);
  });

  it('restores a reparented open tour once however many synchronous moves preceded it', async () => {
    const wrapper = await fixture<HTMLElement>(html`<div><section id="a"></section><section id="b"></section>
      <lr-tour .steps=${[{ stepId: 'missing', target: '#tour-missing-target', heading: 'Missing' }]}></lr-tour></div>`);
    const tour = wrapper.querySelector<LyraTour>('lr-tour')!;
    let missing = 0;
    tour.addEventListener('lr-tour-target-missing', () => { missing++; });
    try {
      tour.start();
      await tour.updateComplete;
      await waitUntil(() => missing === 1, 'the first activation reports the missing target');
      wrapper.querySelector('#a')!.append(tour);
      wrapper.querySelector('#b')!.append(tour);
      await tour.updateComplete;
      await new Promise(resolve => setTimeout(resolve, 20));
      expect(missing).to.equal(2);
    } finally {
      tour.end('api');
    }
  });

  it('treats a non-integer activeIndex assigned in the same turn as its clamped step', async () => {
    const root = await fixture<HTMLElement>(html`<div>
      <button id="tour-target-0">0</button><button id="tour-target-1">1</button><button id="tour-target-2">2</button>
      <lr-tour .steps=${makeSteps(3)}></lr-tour></div>`);
    const tour = root.querySelector<LyraTour>('lr-tour')!;
    const requests: number[][] = [];
    tour.addEventListener('lr-tour-step-change-request', (event) => {
      const { index, previousIndex } = (event as CustomEvent<{ index: number; previousIndex: number }>).detail;
      requests.push([previousIndex, index]);
    });
    try {
      tour.start(1);
      await tour.updateComplete;
      tour.activeIndex = -1;
      tour.next();
      await tour.updateComplete;
      expect(tour.activeIndex).to.equal(1);
      tour.activeIndex = Number.NaN;
      tour.back();
      await tour.updateComplete;
      expect(requests).to.deep.equal([[0, 1]]);
      expect(tour.activeIndex).to.equal(0);
    } finally {
      tour.end('api');
    }
  });

  it('keeps the original opener when an lr-tour-end listener restarts the tour synchronously', async () => {
    const root = await fixture<HTMLElement>(html`<div><button id="tour-opener">Open</button>
      <button id="tour-target-0">Target</button><lr-tour .steps=${makeSteps(1)}></lr-tour></div>`);
    const tour = root.querySelector<LyraTour>('lr-tour')!;
    const opener = root.querySelector<HTMLButtonElement>('#tour-opener')!;
    await focusByKeyboard(opener);
    tour.start();
    await tour.updateComplete;
    await waitUntil(() => tour.shadowRoot!.activeElement !== null, 'focus enters the step');
    tour.addEventListener('lr-tour-end', () => tour.start(), { once: true });
    tour.end('api');
    await tour.updateComplete;
    await waitUntil(() => tour.shadowRoot!.activeElement !== null, 'focus stays in the restarted step');
    tour.end('api');
    await waitUntil(() => document.activeElement === opener, 'focus returns to the original opener');
  });

  it('keeps the default spotlight padding for a blank or removed attribute', async () => {
    const tour = await fixture<LyraTour>(html`<lr-tour spotlight-padding="   "></lr-tour>`);
    expect(tour.spotlightPadding).to.equal(4);
    tour.setAttribute('spotlight-padding', '0');
    expect(tour.spotlightPadding).to.equal(0);
    tour.removeAttribute('spotlight-padding');
    expect(tour.spotlightPadding).to.equal(4);
  });

  it('wraps a long progress caption inside a narrow step panel', async () => {
    const root = await fixture<HTMLElement>(html`<div><button id="tour-target-0">Target</button>
      <lr-tour style="--lr-tour-popover-max-width: 180px" .steps=${makeSteps(2)}
        .strings=${{ tourStepOf: 'Progress through this onboarding walkthrough: step {current} of {total}' }}></lr-tour></div>`);
    const tour = root.querySelector<LyraTour>('lr-tour')!;
    try {
      tour.start();
      await tour.updateComplete;
      const text = (): HTMLElement | null => tour.shadowRoot!.querySelector('[part="progress-text"]');
      const popover = (): HTMLElement => tour.shadowRoot!.querySelector<HTMLElement>('[part="popover"]')!;
      await waitUntil(() => (text()?.getBoundingClientRect().width ?? 0) > 0, 'the caption renders');
      expect(text()!.getBoundingClientRect().right).to.be.at.most(popover().getBoundingClientRect().right + 0.5);
    } finally {
      tour.end('api');
    }
  });

  it('normalizes invalid, blank, removed, and programmatic placement to bottom under RTL', async () => {
    const root = await fixture<HTMLElement>(html`<div dir="rtl">
      <button id="tour-target-0" style="position:fixed; top:200px; left:200px; width:80px; height:30px;">Target</button>
      <lr-tour placement="invalid" .steps=${makeSteps(1)}></lr-tour>
    </div>`);
    const tour = root.querySelector<LyraTour>('lr-tour')!;
    try {
      expect(tour.placement).to.equal('bottom');
      expect(tour.getAttribute('placement')).to.equal('bottom');
      tour.start();
      await tour.updateComplete;
      const popover = tour.shadowRoot!.querySelector<HTMLElement>('[part="popover"]')!;
      await waitFor(() => popover.style.top, (value) => value !== '');
      expect(tour.open).to.equal(true);

      tour.setAttribute('placement', '   ');
      await tour.updateComplete;
      expect(tour.placement).to.equal('bottom');
      expect(tour.getAttribute('placement')).to.equal('bottom');

      tour.placement = 'top';
      await tour.updateComplete;
      expect(tour.placement).to.equal('top');
      tour.removeAttribute('placement');
      await tour.updateComplete;
      expect(tour.placement).to.equal('bottom');

      Reflect.set(tour, 'placement', 'sideways');
      await tour.updateComplete;
      expect(tour.placement).to.equal('bottom');
      expect(tour.getAttribute('placement')).to.equal('bottom');
    } finally {
      tour.end('api');
    }
  });

  it('re-syncs default slot content when slotted children change while closed', async () => {
    const root = await fixture<HTMLElement>(html`<div>
      <button id="tour-target-0">Target</button>
      <lr-tour .steps=${makeSteps(1, () => ({ content: 'Step fallback copy' }))}>
        <p id="rich">Rich slotted copy</p>
      </lr-tour>
    </div>`);
    const tour = root.querySelector<LyraTour>('lr-tour')!;
    try {
      tour.start();
      await tour.updateComplete;
      let body = tour.shadowRoot!.querySelector<HTMLElement>('[part="body"]')!;
      expect(body.hidden).to.equal(false);
      expect(body.textContent).to.equal('');

      tour.end('api');
      await tour.updateComplete;
      tour.querySelector('#rich')!.remove();

      tour.start();
      await tour.updateComplete;
      body = tour.shadowRoot!.querySelector<HTMLElement>('[part="body"]')!;
      expect(body.hidden).to.equal(false);
      expect(body.textContent).to.equal('Step fallback copy');

      tour.end('api');
      await tour.updateComplete;
      const replacement = document.createElement('p');
      replacement.textContent = 'Rich again';
      tour.append(replacement);

      tour.start();
      await tour.updateComplete;
      body = tour.shadowRoot!.querySelector<HTMLElement>('[part="body"]')!;
      expect(body.hidden).to.equal(false);
      expect(body.textContent).to.equal('');
    } finally {
      tour.end('api');
    }
  });

  it('yields modified and composing Tab keys during interactive-target steps', async () => {
    const root = await fixture<HTMLElement>(html`<div>
      <button id="tour-target-0">Target</button>
      <lr-tour .steps=${makeSteps(1, () => ({ interactiveTarget: true }))}></lr-tour>
    </div>`);
    const tour = root.querySelector<LyraTour>('lr-tour')!;
    try {
      tour.start();
      await tour.updateComplete;
      const next = tour.shadowRoot!.querySelector<HTMLButtonElement>('[part="next-button"]')!;
      await waitUntil(() => tour.shadowRoot!.activeElement !== null, 'focus enters the step');
      // The panel plus target form one bounded Tab scope that pulls a Tab from outside content
      // back in, so the modality sentinels go in the tour's slotted panel content instead of body.
      await focusByKeyboard(next, tour);
      expect(focusedDescriptor()).to.include('[part=next-button]');

      for (const init of [
        { ctrlKey: true },
        { altKey: true },
        { metaKey: true },
        { isComposing: true },
      ] as const) {
        const event = new KeyboardEvent('keydown', {
          key: 'Tab',
          bubbles: true,
          composed: true,
          cancelable: true,
          ...init,
        });
        next.dispatchEvent(event);
        expect(event.defaultPrevented).to.equal(false);
        expect(focusedDescriptor()).to.include('[part=next-button]');
      }

      const plainTab = new KeyboardEvent('keydown', {
        key: 'Tab',
        bubbles: true,
        composed: true,
        cancelable: true,
      });
      next.dispatchEvent(plainTab);
      expect(plainTab.defaultPrevented).to.equal(true);
      expect(focusedDescriptor()).to.include('#tour-target-0');
    } finally {
      tour.end('api');
    }
  });

  it('re-evaluates the native modal carrier when an open tour reconnects while a native dialog is active', async () => {
    const root = await fixture<HTMLElement>(html`<div>
      <section id="host-a"><lr-tour .steps=${makeSteps(1)}></lr-tour></section>
      <section id="host-b"></section>
      <button id="tour-target-0">Target</button>
      <dialog id="native-modal"><button type="button">Inside modal</button></dialog>
    </div>`);
    const tour = root.querySelector<LyraTour>('lr-tour')!;
    const nativeModal = root.querySelector<HTMLDialogElement>('#native-modal')!;
    const carrier = (): HTMLDialogElement | null =>
      tour.shadowRoot!.querySelector<HTMLDialogElement>('dialog[data-native-modal-carrier]');
    try {
      tour.start();
      await tour.updateComplete;
      expect(carrier() === null).to.equal(true);

      tour.remove();
      nativeModal.showModal();
      root.querySelector('#host-b')!.append(tour);
      await waitUntil(() => carrier()?.matches(':modal') === true, 'reconnected tour prepares native modal carrier');
      expect(tour.open).to.equal(true);
      expect(tour.hasAttribute('data-native-modal-active')).to.equal(true);

      nativeModal.close();
      root.querySelector('#host-a')!.append(tour);
      await waitUntil(() => carrier() === null, 'reconnected tour drops native modal carrier once modal closes');
      expect(tour.open).to.equal(true);
    } finally {
      tour.end('api');
      if (nativeModal.open) nativeModal.close();
    }
  });

  it('gives progress dots a visible border and highlights the current dot under forced-colors', async () => {
    const root = await fixture<HTMLElement>(html`<div>
      ${targetButtons(2)}
      <lr-tour .steps=${makeSteps(2)}></lr-tour>
    </div>`);
    const tour = root.querySelector<LyraTour>('lr-tour')!;
    try {
      await setForcedColors('active');
      if (!matchMedia('(forced-colors: active)').matches) return;
      tour.start();
      await tour.updateComplete;
      const dots = [...tour.shadowRoot!.querySelectorAll<HTMLElement>('[part="progress-dot"]')];
      expect(dots.length).to.equal(2);
      for (const dot of dots) {
        const style = getComputedStyle(dot);
        expect(style.borderTopStyle).to.equal('solid');
        expect(parseFloat(style.borderTopWidth)).to.be.greaterThan(0);
      }
      const current = getComputedStyle(dots[0]!);
      const inactive = getComputedStyle(dots[1]!);
      expect(
        current.borderTopColor !== inactive.borderTopColor || current.backgroundColor !== inactive.backgroundColor,
        'current progress dot stays distinct from inactive dots under forced-colors',
      ).to.equal(true);
    } finally {
      tour.end('api');
      await setForcedColors('none');
    }
  });

  it('renders no template whitespace under inherited white-space: pre', async () => {
    const root = await fixture<HTMLElement>(html`<div style="white-space: pre">
      ${targetButtons(2)}
      <lr-tour .steps=${makeSteps(2)}></lr-tour>
    </div>`);
    const tour = root.querySelector<LyraTour>('lr-tour')!;
    try {
      tour.start(1);
      await tour.updateComplete;
      expect(renderedTemplateWhitespace(tour.shadowRoot!)).to.deep.equal([]);
    } finally {
      tour.end('api');
    }
  });
});
