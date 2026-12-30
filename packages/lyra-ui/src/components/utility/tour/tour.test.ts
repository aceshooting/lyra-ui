import { expectStaleAttribute } from '../../../../test/expected-stale-attributes.js';
import { expectLocaleFallback } from '../../../../test/expected-locale-fallbacks.js';
import { fixture, expect, html, nextFrame, oneEvent, waitUntil } from '@open-wc/testing';
import { setForcedColors } from '../../../../test/wtr-media.js';
import { hoverUntilMatched, resetMouse } from '../../../../test/wtr-mouse.js';
import '../../lr-tour.js';
import type { LyraTour, LyraTourStep } from '../../lr-tour.js';
import '../../lr-dialog.js';
import '../../lr-popover.js';
import { focusByKeyboard } from '../../../../test/wtr-focus.js';
import { TourComposedFocusTarget, makeSteps, targetButtons, focusedDescriptor } from '../../../../test/tour-fixtures.js';
import { waitFor } from '../../../../test/frames.js';
import { hitDescriptor } from '../../../../test/tour-fixtures.js';

// These fixtures deliberately verify that retired attributes remain inert.
expectStaleAttribute('lr-tour', 'show-progress');

if (!customElements.get('tour-composed-focus-target')) {
  customElements.define('tour-composed-focus-target', TourComposedFocusTarget);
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

  it('lets a consumer replace the panel padding and gap through the popover-content part', async () => {
    const el = await fixture<HTMLDivElement>(html`<div>
      <style>lr-tour.flush::part(popover-content) { padding: 0; gap: 4px; }</style>
      <lr-tour class="flush" .steps=${makeSteps(2)}></lr-tour>
      ${targetButtons(2)}
    </div>`);
    const tour = el.querySelector<LyraTour>('lr-tour')!;
    tour.start();
    await tour.updateComplete;
    const part = (name: string) => tour.shadowRoot!.querySelector<HTMLElement>(`[part="${name}"]`)!;
    const box = getComputedStyle(part('popover').querySelector(':scope > div')!);
    expect([box.paddingTop, box.rowGap]).to.deep.equal(['0px', '4px']);
    const popover = part('popover');
    expect(part('heading').getBoundingClientRect().left)
      .to.be.closeTo(popover.getBoundingClientRect().left + popover.clientLeft, 0.5);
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
    for (const name of ['lr-tour-start', 'lr-tour-step-change-request', 'lr-close-request', 'lr-tour-end']) {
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
    expect(events).to.deep.equal(['lr-tour-start', 'lr-close-request', 'lr-tour-end']);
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
    tour2.addEventListener('lr-close-request', (e) => e.preventDefault());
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

  it('preserves high-contrast primary next-button fill/text and spotlight border under forced colors', async function () {
    try {
      await setForcedColors('active');
      await nextFrame();
      if (!matchMedia('(forced-colors: active)').matches) this.skip();
      const wrapper = await fixture<HTMLDivElement>(
        html`<div>
          <lr-tour .steps=${makeSteps(2)} open></lr-tour>
          ${targetButtons(2)}
        </div>`,
      );
      const tour = wrapper.querySelector<LyraTour>('lr-tour')!;
      await tour.updateComplete;
      const nextBtn = tour.shadowRoot!.querySelector<HTMLButtonElement>('[part="next-button"]')!;
      const spotlight = tour.shadowRoot!.querySelector<HTMLElement>('[part="spotlight"]')!;
      const restingBg = getComputedStyle(nextBtn).backgroundColor;
      const restingColor = getComputedStyle(nextBtn).color;
      expect(restingBg, 'primary button has distinct resting contrast').to.not.equal(restingColor);
      expect(getComputedStyle(spotlight).borderTopStyle).to.equal('solid');

      await hoverUntilMatched(nextBtn, 'tour next-button never hovered');
      expect(getComputedStyle(nextBtn).backgroundColor, 'hover must not collapse to Canvas/ButtonFace').to.equal(restingBg);
      expect(getComputedStyle(nextBtn).color, 'hover foreground stays readable').to.equal(restingColor);
      expect(getComputedStyle(nextBtn).outlineStyle).to.equal('solid');
    } finally {
      await resetMouse();
      await setForcedColors('none');
    }
  });
});
