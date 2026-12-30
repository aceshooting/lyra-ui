import { expectStaleAttribute } from '../../../../test/expected-stale-attributes.js';
import { pageOverflow } from '../../../../test/scroll-lock-state.js';
import { expectLocaleFallback } from '../../../../test/expected-locale-fallbacks.js';
import { fixture, expect, html, oneEvent, waitUntil } from '@open-wc/testing';
import '../../lr-tour.js';
import { expectFocusReturnsToReshownOpener } from '../../../../test/hidden-opener.js';
import type { LyraTour, LyraTourStep } from '../../lr-tour.js';
import '../../lr-dialog.js';
import '../../lr-popover.js';
import { setReducedMotion } from '../../../../test/wtr-media.js';
import { registerLyraLocale } from '../../../internal/localization.js';
import { resetMouse, sendMouse } from '../../../../test/wtr-mouse.js';
import { TourComposedFocusTarget, makeSteps, targetButtons } from '../../../../test/tour-fixtures.js';
import { waitFor } from '../../../../test/frames.js';
import { press } from '../../../../test/tour-fixtures.js';

// These fixtures deliberately verify that retired attributes remain inert.
expectStaleAttribute('lr-tour', 'show-progress');

if (!customElements.get('tour-composed-focus-target')) {
  customElements.define('tour-composed-focus-target', TourComposedFocusTarget);
}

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

expectLocaleFallback('ar-EG', ['next', 'previous', 'tourSkip', 'tourStepOf']);

expectLocaleFallback('fr-test-tour', ['next', 'previous', 'tourSkip']);

describe('lr-tour: arrow, right', () => {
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
      expect(pageOverflow()).to.equal('hidden');
      let count = 0;
      tour.addEventListener('lr-tour-end', () => count++);

      const otherContainer = document.createElement('div');
      document.body.appendChild(otherContainer);
      otherContainer.appendChild(tour); // disconnect + reconnect synchronously, same instance

      await Promise.resolve();
      await Promise.resolve();

      expect(count, 'a reparent must not be mistaken for a real removal').to.equal(0);
      expect(tour.open).to.be.true;
      expect(pageOverflow()).to.equal('hidden');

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

  const overflowBefore = pageOverflow();
  el.remove();
  await el.updateComplete;

  el.open = true;
  await el.updateComplete;
  // Lit keeps updating a detached element; without an isConnected guard this locks the real
  // document and installs a global Escape handler with nothing visible on screen.
  expect(pageOverflow(), 'the page must stay scrollable').to.equal(overflowBefore);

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
  tour.addEventListener('lr-close-request', veto);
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
  tour.removeEventListener('lr-close-request', veto);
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
  tour.addEventListener('lr-close-request', (event) => event.preventDefault(), { once: true });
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
  tour.addEventListener('lr-close-request', () => {
    if (++requests === 1) { tour.end(); tour.open = false; }
  });
  tour.addEventListener('lr-tour-end', () => { ends++; });
  tour.end();
  expect([requests, ends, tour.open]).to.deep.equal([1, 1, false]);
});
