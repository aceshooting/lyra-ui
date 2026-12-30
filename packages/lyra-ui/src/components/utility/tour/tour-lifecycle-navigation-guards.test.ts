import { expectStaleAttribute } from '../../../../test/expected-stale-attributes.js';
import { expectLocaleFallback } from '../../../../test/expected-locale-fallbacks.js';
import { fixture, expect, html, waitUntil } from '@open-wc/testing';
import '../../lr-tour.js';
import type { LyraTour } from '../../lr-tour.js';
import '../../lr-dialog.js';
import '../../lr-popover.js';
import { setForcedColors } from '../../../../test/wtr-media.js';
import { renderedTemplateWhitespace } from '../../../../test/rendered-whitespace.js';
import { focusByKeyboard } from '../../../../test/wtr-focus.js';
import { captureReentrantUpdateWarning } from '../../../../test/expected-lit-update.js';
import { TourComposedFocusTarget, makeSteps, targetButtons, focusedDescriptor } from '../../../../test/tour-fixtures.js';
import { waitFor } from '../../../../test/frames.js';

// These fixtures deliberately verify that retired attributes remain inert.
expectStaleAttribute('lr-tour', 'show-progress');

if (!customElements.get('tour-composed-focus-target')) {
  customElements.define('tour-composed-focus-target', TourComposedFocusTarget);
}

expectLocaleFallback('ar-EG', ['next', 'previous', 'tourSkip', 'tourStepOf']);

expectLocaleFallback('fr-test-tour', ['next', 'previous', 'tourSkip']);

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

  it('reports a tour that was open before its steps arrived like any other', async () => {
    const wrapper = await fixture<HTMLElement>(html`<div><lr-tour open></lr-tour>${targetButtons(1)}</div>`);
    const tour = wrapper.querySelector<LyraTour>('lr-tour')!;
    const events: string[] = [];
    for (const name of ['lr-after-show', 'lr-after-hide']) tour.addEventListener(name, () => events.push(name));
    tour.steps = makeSteps(1);
    await tour.updateComplete;
    tour.distance = 20;
    await tour.updateComplete;
    expect(events).to.deep.equal(['lr-after-show']);
    tour.end();
    await tour.updateComplete;
    expect(events).to.deep.equal(['lr-after-show', 'lr-after-hide']);
  });

  it('stays closed when a show listener takes the steps away', async () => {
    const wrapper = await fixture<HTMLElement>(html`<div><lr-tour .steps=${makeSteps(1)}></lr-tour>${targetButtons(1)}</div>`);
    const tour = wrapper.querySelector<LyraTour>('lr-tour')!;
    tour.addEventListener('lr-show', () => { tour.steps = []; }, { once: true });
    tour.open = true;
    await tour.updateComplete;
    expect([tour.open, tour.hasAttribute('open')]).to.deep.equal([false, false]);
  });

  for (const [name, act, expected] of [
    ['moves on', (tour: LyraTour) => tour.goToStep(2), ['0-2']],
    ['ends the tour', (tour: LyraTour) => tour.end(), ['lr-after-hide']],
  ] as const) {
    it(`reports each step and state once when a missing-target listener ${name}`, async () => {
      const steps = makeSteps(3, (index) => (index === 1 ? { target: '#tour-target-not-there' } : {}));
      const wrapper = await fixture<HTMLElement>(html`<div><lr-tour open .steps=${steps}></lr-tour>${targetButtons(3)}</div>`);
      const tour = wrapper.querySelector<LyraTour>('lr-tour')!;
      await tour.updateComplete;
      const events: string[] = [];
      tour.addEventListener('lr-tour-target-missing', () => act(tour), { once: true });
      tour.addEventListener('lr-tour-step-activate', (event) => events.push(`${event.detail.previousIndex}-${event.detail.index}`));
      for (const type of ['lr-after-show', 'lr-after-hide']) tour.addEventListener(type, () => events.push(type));
      await captureReentrantUpdateWarning('lr-tour', async () => {
        tour.goToStep(1);
        await tour.updateComplete;
        await new Promise((resolve) => { setTimeout(resolve, 50); });
      });
      if (name === 'moves on') {
        expect(events.length, events.join()).to.equal(1);
        expect(events[0]).to.match(/-2$/);
      } else expect(events).to.deep.equal(expected);
    });
  }

  it('reports neither show nor hide when a missing first target ends the tour', async () => {
    const wrapper = await fixture<HTMLElement>(html`<div><lr-tour></lr-tour>${targetButtons(1)}</div>`);
    const tour = wrapper.querySelector<LyraTour>('lr-tour')!;
    const events: string[] = [];
    for (const type of ['lr-after-show', 'lr-after-hide']) tour.addEventListener(type, () => events.push(type));
    tour.addEventListener('lr-tour-target-missing', () => tour.end(), { once: true });
    const settle = () => captureReentrantUpdateWarning('lr-tour', async () => {
      await tour.updateComplete;
      await new Promise((resolve) => { setTimeout(resolve, 50); });
    });
    tour.steps = makeSteps(1, () => ({ target: '#tour-target-not-there' }));
    tour.start();
    await settle();
    expect([tour.open, events]).to.deep.equal([false, []]);
    tour.steps = makeSteps(1);
    tour.start();
    await settle();
    tour.end();
    await settle();
    expect(events).to.deep.equal(['lr-after-show', 'lr-after-hide']);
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

  it('reports no close or end when an lr-hide listener restarts it', async () => {
    const root = await fixture<HTMLElement>(html`<div><button id="tour-target-0">Target</button><lr-tour .steps=${makeSteps(1)}></lr-tour></div>`);
    const tour = root.querySelector<LyraTour>('lr-tour')!;
    tour.start();
    await tour.updateComplete;
    const ended: string[] = [];
    for (const name of ['lr-close', 'lr-tour-end']) tour.addEventListener(name, () => ended.push(name));
    tour.addEventListener('lr-hide', () => tour.start(), { once: true });
    tour.end('api');
    expect([tour.open, ended.length]).to.deep.equal([true, 0]);
    tour.end('api');
    expect(ended).to.deep.equal(['lr-close', 'lr-tour-end']);
  });

  describe('requests and restarts made by its own listeners', () => {
    const lifecycle = ['lr-show', 'lr-tour-start', 'lr-close-request', 'lr-hide', 'lr-close', 'lr-tour-end'];
    async function mountTour(): Promise<{ tour: LyraTour; log: string[] }> {
      const root = await fixture<HTMLElement>(html`<div>${targetButtons(3)}<lr-tour .steps=${makeSteps(3)}></lr-tour></div>`);
      const tour = root.querySelector<LyraTour>('lr-tour')!;
      const log: string[] = [];
      for (const name of lifecycle) tour.addEventListener(name, () => log.push(name));
      return { tour, log };
    }
    const opened = ['lr-show', 'lr-tour-start'];
    const closed = ['lr-close-request', 'lr-hide', 'lr-close', 'lr-tour-end'];

    it('proposes one opening when an lr-show listener asks for it again', async () => {
      const repeats: ((tour: LyraTour) => void)[] = [
        (tour) => { tour.open = true; },
        (tour) => tour.setAttribute('open', ''),
        (tour) => tour.start(),
        (tour) => tour.show(),
      ];
      for (const repeat of repeats) {
        const { tour, log } = await mountTour();
        tour.addEventListener('lr-show', () => { if (log.length < 5) repeat(tour); });
        tour.start();
        await tour.updateComplete;
        expect([tour.open, tour.hasAttribute('open'), ...log]).to.deep.equal([true, true, ...opened]);
        tour.end();
      }
    });

    it('uses the last request of an lr-show listener', async () => {
      const { tour, log } = await mountTour();
      tour.addEventListener('lr-show', () => { tour.start(2); }, { once: true });
      tour.start();
      expect([tour.activeIndex, ...log]).to.deep.equal([2, ...opened]);
      tour.end();
      log.length = 0;
      tour.addEventListener('lr-show', () => { tour.open = true; tour.open = false; }, { once: true });
      tour.setAttribute('open', '');
      await tour.updateComplete;
      expect([tour.open, tour.hasAttribute('open'), ...log]).to.deep.equal([false, false, 'lr-show']);
      tour.start();
      expect(tour.open).to.equal(true);
      tour.end();
    });

    it('proposes one close when a listener asks for it again, and stays open when it asks to restart', async () => {
      const { tour, log } = await mountTour();
      tour.start();
      log.length = 0;
      tour.addEventListener('lr-close-request', () => { tour.start(1); }, { once: true });
      tour.end();
      await tour.updateComplete;
      expect([tour.open, tour.activeIndex, ...log]).to.deep.equal([true, 1, 'lr-close-request', 'lr-tour-start']);
      log.length = 0;
      tour.addEventListener('lr-close-request', () => { tour.open = false; tour.end('skip'); }, { once: true });
      tour.end();
      expect([tour.open, ...log]).to.deep.equal([false, ...closed]);
    });

    it('reports nothing of the old run after a listener restarted it', async () => {
      for (const [index, name] of closed.entries()) {
        if (index === 0) continue;
        const { tour, log } = await mountTour();
        tour.start();
        log.length = 0;
        tour.addEventListener(name, () => { tour.start(); }, { once: true });
        tour.end();
        expect([tour.open, ...log], name).to.deep.equal([true, ...closed.slice(0, index + 1), ...opened]);
        log.length = 0;
        tour.addEventListener(name, () => { tour.start(); tour.end(); }, { once: true });
        tour.end();
        expect([tour.open, ...log], `${name}, ended again`)
          .to.deep.equal([false, ...closed.slice(0, index + 1), ...opened, ...closed]);
      }
    });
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

      // Ensure .glass-scroll-layer does not trigger unwanted scrollbar overflow on a short popover.
      const popover = tour.shadowRoot!.querySelector<HTMLElement>('[part="popover"]')!;
      expect(popover.scrollHeight, 'short popover should not overflow vertically').to.be.at.most(popover.clientHeight + 1);
      expect(popover.scrollWidth, 'short popover should not overflow horizontally').to.be.at.most(popover.clientWidth + 1);

      // Even when the popover genuinely overflows (and becomes a focusable scroll container),
      // Tab from the last button still wraps to the interactive target rather than matching the popover.
      popover.style.maxBlockSize = '80px';
      await focusByKeyboard(next, tour);
      const overflowTab = new KeyboardEvent('keydown', {
        key: 'Tab',
        bubbles: true,
        composed: true,
        cancelable: true,
      });
      next.dispatchEvent(overflowTab);
      expect(overflowTab.defaultPrevented).to.equal(true);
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

  it('aborts end() and step transitions on disconnect or reentrancy inside request listeners', async () => {
    const root = await fixture<HTMLElement>(html`<div>
      ${targetButtons(3)}
      <lr-tour .steps=${makeSteps(3)}></lr-tour>
    </div>`);
    const tour = root.querySelector<LyraTour>('lr-tour')!;
    tour.start(0);
    await tour.updateComplete;

    // Reentrant next() inside lr-tour-step-change-request does not dispatch duplicate requests.
    let stepRequests = 0;
    const requestAgain = (): void => {
      stepRequests += 1;
      if (stepRequests < 5) tour.next();
    };
    tour.addEventListener('lr-tour-step-change-request', requestAgain);
    tour.next();
    tour.removeEventListener('lr-tour-step-change-request', requestAgain);
    await tour.updateComplete;
    expect(stepRequests).to.equal(1);
    expect(tour.activeIndex).to.equal(1);

    // Disconnect inside lr-tour-step-change-request aborts without changing activeIndex.
    tour.addEventListener('lr-tour-step-change-request', () => { tour.remove(); }, { once: true });
    tour.next();
    expect(tour.activeIndex).to.equal(1);

    // Disconnect inside lr-close-request aborts without committing open=false or emitting lr-tour-end synchronously.
    const root2 = await fixture<HTMLElement>(html`<div>
      ${targetButtons(2)}
      <lr-tour .steps=${makeSteps(2)}></lr-tour>
    </div>`);
    const tour2 = root2.querySelector<LyraTour>('lr-tour')!;
    tour2.start(0);
    await tour2.updateComplete;
    const endReasons: string[] = [];
    tour2.addEventListener('lr-tour-end', (event) => {
      endReasons.push((event as CustomEvent<{ reason: string }>).detail.reason);
    });
    tour2.addEventListener('lr-close-request', () => { tour2.remove(); }, { once: true });
    tour2.end('skip');
    expect(endReasons).to.deep.equal([]);
    expect(tour2.open).to.equal(true);
  });

  it('lands on the step a request listener redirects to, and ends when two redirects point at each other', async () => {
    const root = await fixture<HTMLElement>(html`<div>
      ${targetButtons(4)}
      <lr-tour .steps=${makeSteps(4)}></lr-tour>
    </div>`);
    const tour = root.querySelector<LyraTour>('lr-tour')!;
    try {
      tour.start(0);
      await tour.updateComplete;
      const requested: number[] = [];
      let redirects: Record<number, number> = { 1: 2 };
      tour.addEventListener('lr-tour-step-change-request', (event) => {
        const { index } = (event as CustomEvent<{ index: number }>).detail;
        requested.push(index);
        const target = redirects[index];
        if (target === undefined) return;
        event.preventDefault();
        tour.goToStep(target);
      });
      tour.next();
      await tour.updateComplete;
      expect(tour.activeIndex).to.equal(2);
      expect(requested).to.deep.equal([1, 2]);

      redirects = { 1: 3, 3: 1 };
      requested.length = 0;
      tour.back();
      expect(tour.activeIndex).to.equal(2);
      expect(requested).to.deep.equal([1, 3]);
    } finally {
      tour.end('api');
    }
  });

  it('emits standard cancelable lr-show/lr-close-request and non-cancelable lr-hide/lr-close/lr-after-* events', async () => {
    const root = await fixture<HTMLElement>(html`<div>
      ${targetButtons(1)}
      <lr-tour .steps=${makeSteps(1)}></lr-tour>
    </div>`);
    const tour = root.querySelector<LyraTour>('lr-tour')!;
    tour.addEventListener('lr-show', (event) => event.preventDefault(), { once: true });
    tour.show();
    await tour.updateComplete;
    expect(tour.open).to.equal(false);

    const events: string[] = [];
    tour.addEventListener('lr-show', (event) => {
      expect(event.cancelable).to.equal(true);
      events.push('show');
    });
    tour.addEventListener('lr-after-show', (event) => {
      expect(event.cancelable).to.equal(false);
      events.push('after-show');
    });
    tour.addEventListener('lr-close-request', (event) => {
      expect(event.cancelable).to.equal(true);
      events.push(`close-request:${event.detail.reason}`);
    });
    tour.addEventListener('lr-hide', (event) => {
      expect(event.cancelable).to.equal(false);
      events.push(`hide:${event.detail.reason}`);
    });
    tour.addEventListener('lr-close', (event) => {
      expect(event.cancelable).to.equal(false);
      events.push(`close:${event.detail.reason}`);
    });
    tour.addEventListener('lr-after-hide', (event) => {
      expect(event.cancelable).to.equal(false);
      events.push('after-hide');
    });

    tour.show();
    await tour.updateComplete;
    expect(tour.open).to.equal(true);
    expect(events).to.deep.equal(['show', 'after-show']);

    tour.addEventListener('lr-close-request', (event) => event.preventDefault(), { once: true });
    tour.close('api');
    await tour.updateComplete;
    expect(tour.open).to.equal(true);
    expect(events).to.deep.equal(['show', 'after-show', 'close-request:api']);

    events.length = 0;
    tour.hide();
    await tour.updateComplete;
    expect(tour.open).to.equal(false);
    expect(events).to.deep.equal(['close-request:api', 'hide:api', 'close:api', 'after-hide']);

    // Unmount teardown emits non-cancelable lr-hide, lr-close, lr-tour-end, and lr-after-hide.
    events.length = 0;
    tour.show();
    await tour.updateComplete;
    events.length = 0;
    tour.remove();
    await Promise.resolve();
    expect(tour.open).to.equal(false);
    expect(events).to.deep.equal(['hide:unmount', 'close:unmount', 'after-hide']);
  });
});
