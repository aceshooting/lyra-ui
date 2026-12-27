import { recordInlineStyleWrites } from '../../../../test/inline-style-writes.js';
import { fixture, expect, nextFrame, oneEvent, html, aTimeout, waitUntil } from '@open-wc/testing';
import { ANNOUNCEMENT_SINK_ATTRIBUTE } from '../../../internal/announcer.js';
import '../../lr-toast-item.js';
import '../../lr-toast.js';
import type { LyraToastItem, LyraToastSize, LyraToastVariant } from '../../lr-toast-item.js';
import { hoverUntilMatched, resetMouse, sendMouse } from '../../../../test/wtr-mouse.js';
import { setReducedMotion } from '../../../../test/wtr-media.js';
import { focusByKeyboard } from '../../../../test/wtr-focus.js';
import { contrastRatio, toRgba } from '../../../../test/color-contrast.js';
import { resolvedInShadow } from '../../../../test/shadow-style.js';

function announcementTexts(politeness: 'polite' | 'assertive', ownerDocument = document): string[] {
  const sink = ownerDocument.querySelector<HTMLElement>(`[${ANNOUNCEMENT_SINK_ATTRIBUTE}="${politeness}"]`);
  return sink ? Array.from(sink.children, (child) => child.textContent ?? '') : [];
}

class ToastMessageForwardWrapper extends HTMLElement {
  constructor() {
    super();
    const root = this.attachShadow({ mode: 'open' });
    const toast = this.ownerDocument.createElement('lr-toast-item');
    toast.duration = 0;
    toast.append(this.ownerDocument.createElement('slot'));
    root.append(toast);
  }
}

customElements.define('toast-message-forward-wrapper', ToastMessageForwardWrapper);

it('inherits close-button hover and active state hooks without changing their defaults', async () => {
  const wrapper = (await fixture(html`
    <div>
      <lr-toast-item duration="0">Themed close button</lr-toast-item>
    </div>
  `)) as HTMLElement;
  const item = wrapper.querySelector<LyraToastItem>('lr-toast-item')!;
  const close = item.shadowRoot!.querySelector<HTMLButtonElement>('[part="close-button"]')!;
  await waitUntil(() => item.hasAttribute('data-visible'));

  const rect = close.getBoundingClientRect();
  expect(rect.width, 'the close button needs rendered geometry for pointer-state coverage').to.be.greaterThan(0);

  // A real mouse release normally invokes the button's dismissal handler. Stop just that test
  // fixture's click before Lit's listener so the same visible control can cover hover and active
  // styling without entering its normal hiding state.
  const preventDismissal = (event: Event): void => event.stopImmediatePropagation();
  close.addEventListener('click', preventDismissal, { capture: true });

  try {
    // sendMouse resolves when the synthesized command completes, not when the browser processed
    // the resulting native pointer event, so neither half of the hover contract can be read
    // straight after a bare `move`. Land the pointer with hoverUntilMatched() (it re-reads the
    // rect and re-dispatches until :hover really matches), then poll the half that MUST change --
    // the default hover colour steps off the resting quiet colour. The background half ("hover
    // still withholds a fill") cannot be polled for, so it reads once the polled colour proves
    // the hover style has been applied.
    await hoverUntilMatched(close, 'the toast close button never reported :hover');
    const hoverColor = resolvedInShadow(item, 'color: var(--lr-color-text)', 'color');
    await waitUntil(
      () => getComputedStyle(close).color === hoverColor,
      'close colour never reached its default hover value',
    );
    expect(getComputedStyle(close).backgroundColor).to.equal('rgba(0, 0, 0, 0)');
    expect(getComputedStyle(close).color).to.equal(
      resolvedInShadow(item, 'color: var(--lr-color-text)', 'color'),
    );

    await sendMouse({ type: 'down' });
    await waitUntil(() => getComputedStyle(close).backgroundColor === resolvedInShadow(item, 'background: color-mix(in oklab, transparent, var(--lr-color-mix-partner) var(--lr-color-mix-active))', 'background-color', ), 'close background color never reached its pressed value');
    expect(getComputedStyle(close).color).to.equal(
      resolvedInShadow(item, 'color: var(--lr-color-text)', 'color'),
    );
    await sendMouse({ type: 'up' });

    wrapper.style.setProperty('--lr-toast-close-button-hover-bg', 'rgb(1, 2, 3)');
    wrapper.style.setProperty('--lr-toast-close-button-hover-color', 'rgb(4, 5, 6)');
    wrapper.style.setProperty('--lr-toast-close-button-active-bg', 'rgb(7, 8, 9)');
    wrapper.style.setProperty('--lr-toast-close-button-active-color', 'rgb(10, 11, 12)');
    // The pointer is still over the button but the release above may not have been processed yet,
    // in which case the ACTIVE hooks (rgb(7, 8, 9) / rgb(10, 11, 12)) are what paints. Poll back
    // to the hover pair rather than reading whichever state the browser happens to be in.
    await waitUntil(
      () => getComputedStyle(close).backgroundColor === 'rgb(1, 2, 3)',
      'close background never returned to its hover hook after the release',
    );
    expect(getComputedStyle(close).backgroundColor).to.equal('rgb(1, 2, 3)');
    expect(getComputedStyle(close).color).to.equal('rgb(4, 5, 6)');

    await sendMouse({ type: 'down' });
    await waitUntil(() => getComputedStyle(close).backgroundColor === 'rgb(7, 8, 9)', 'close background color never reached rgb(7, 8, 9)');
    expect(getComputedStyle(close).color).to.equal('rgb(10, 11, 12)');
  } finally {
    await resetMouse();
    close.removeEventListener('click', preventDismissal, { capture: true });
  }
});

it('reads both legacy transition durations directly from the toast surface', async () => {
  const wrapper = await fixture<HTMLDivElement>(html`<div>
    <style>lr-toast-item::part(toast-item) { --show-duration: 2s linear; --hide-duration: 3s linear; }</style>
    <lr-toast-item duration="0">Transition</lr-toast-item>
  </div>`);
  const el = wrapper.querySelector('lr-toast-item')!;
  await waitUntil(() => el.hasAttribute('data-visible'));
  const surface = el.shadowRoot!.querySelector('[part="toast-item"]')!;
  expect(getComputedStyle(surface).transitionDuration.split(', ')).to.deep.equal(['2s', '2s']);
  const afterHide = oneEvent(el, 'lr-after-hide');
  void el.hide();
  expect(getComputedStyle(surface).transitionDuration.split(', ')).to.deep.equal(['3s', '3s']);
  surface.dispatchEvent(new Event('transitionend', { bubbles: true }));
  await afterHide;
});

it('uses the configured hide transition duration for lifecycle completion', async () => {
  const el = (await fixture(
    html`<lr-toast-item duration="0">bye</lr-toast-item>`,
  )) as LyraToastItem;
  await oneEvent(el, 'lr-show');
  el.style.setProperty('--lr-toast-hide-duration', '20ms linear');
  const start = performance.now();
  void el.hide();
  await oneEvent(el, 'lr-after-hide');
  const elapsed = performance.now() - start;
  expect(elapsed).to.be.lessThan(150);
});

it('completes a hide on transitionend without waiting for the fallback timeout', async () => {
  const el = (await fixture(
    html`<lr-toast-item duration="0">transition</lr-toast-item>`,
  )) as LyraToastItem;
  await oneEvent(el, 'lr-show');
  el.style.setProperty('--lr-toast-hide-duration', '2s linear');
  const afterHide = oneEvent(el, 'lr-after-hide');
  const surface = el.shadowRoot!.querySelector('[part="toast-item"]')!;
  void el.hide();
  expect(getComputedStyle(surface).transitionDuration.split(', ')).to.deep.equal(['2s', '2s']);
  surface.dispatchEvent(new Event('transitionend', { bubbles: true }));
  await afterHide;
  expect(el.isConnected).to.be.false;
});

it('collapses the show transition duration under prefers-reduced-motion', async () => {
  try {
    await setReducedMotion('no-preference');
    const el = (await fixture(
      html`<lr-toast-item
        duration="0"
        style="--lr-toast-show-duration: 2s linear"
      >Motion</lr-toast-item>`,
    )) as LyraToastItem;
    await waitUntil(() => el.hasAttribute('data-visible'));
    const surface = el.shadowRoot!.querySelector<HTMLElement>('[part="toast-item"]')!;
    expect(
      getComputedStyle(surface)
        .transitionDuration.split(', ')
        .every((duration) => duration === '2s'),
    ).to.equal(true);

    await setReducedMotion('reduce');
    await waitUntil(
      () => parseFloat(getComputedStyle(surface).transitionDuration) < 0.001,
      'toast transition duration did not collapse under reduced motion',
    );
  } finally {
    await setReducedMotion('no-preference');
  }
});

it('stops the visible progress-ring animation under prefers-reduced-motion', async () => {
  const el = (await fixture(
    html`<lr-toast-item duration="5000">Reduced motion progress</lr-toast-item>`,
  )) as LyraToastItem;
  await waitUntil(() => el.hasAttribute('data-visible'));
  const indicator = el.shadowRoot!.querySelector<SVGElement>(
    '[part="progress-ring__indicator"]',
  )!;
  expect(getComputedStyle(indicator).animationName).to.equal('lr-toast-progress');
  try {
    await setReducedMotion('reduce');
    await new Promise<void>((resolve) => requestAnimationFrame(() => resolve()));
    expect(getComputedStyle(indicator).animationName).to.equal('none');
  } finally {
    await setReducedMotion('no-preference');
    el.duration = 0;
  }
});

it('skips the JS-side show/hide delay (not just the CSS transition) under prefers-reduced-motion', async () => {
  // A reduced-motion user should not wait for an animation that no longer
  // visibly plays, even if the theme supplies long transition properties.
  const originalMatchMedia = window.matchMedia;
  window.matchMedia = ((query: string) => ({
    matches: query === '(prefers-reduced-motion: reduce)',
    media: query,
    addEventListener: () => {},
    removeEventListener: () => {},
  })) as unknown as typeof window.matchMedia;

  try {
    const el = (await fixture(
      html`<lr-toast-item duration="0">reduced motion</lr-toast-item>`,
    )) as LyraToastItem;
    const showStart = performance.now();
    await oneEvent(el, 'lr-after-show');
    expect(performance.now() - showStart).to.be.lessThan(100);

    const hideStart = performance.now();
    void el.hide();
    await oneEvent(el, 'lr-after-hide');
    expect(performance.now() - hideStart).to.be.lessThan(100);
  } finally {
    window.matchMedia = originalMatchMedia;
  }
});

it('renders the close-button focus-visible outline from the shared focus-ring tokens', async () => {
  const el = await fixture<LyraToastItem>(html`
    <lr-toast-item data-lr-theme-scope
      duration="0"
      style="--lr-focus-ring-width: 6px; --lr-focus-ring-color: rgb(1, 2, 3); --lr-focus-ring-offset: 4px"
    >Focus test</lr-toast-item>
  `);
  await waitUntil(() => el.hasAttribute('data-visible'));
  const close = el.shadowRoot!.querySelector<HTMLButtonElement>('[part="close-button"]')!;
  await focusByKeyboard(close);
  await waitUntil(() => {
    const computed = getComputedStyle(close);
    return (
      computed.outlineWidth === '6px' &&
      computed.outlineColor === 'rgb(1, 2, 3)' &&
      computed.outlineOffset === '4px'
    );
  }, 'the rendered toast close-button focus ring never appeared');
});

it('keeps the inactive subtree inert and hidden, then releases a vetoed initial show', async () => {
  const el = (await fixture(
    html`<lr-toast-item duration="0">suppressed <a href="#suppressed-target">action</a></lr-toast-item>`,
  )) as LyraToastItem;
  let hiddenDuringRequest = false;
  let inertDuringRequest = false;
  el.addEventListener('lr-show', (event) => {
    const requestedSurface = el.shadowRoot!.querySelector<HTMLElement>('[part="toast-item"]')!;
    hiddenDuringRequest = requestedSurface.hidden === true;
    inertDuringRequest = requestedSurface.inert;
    event.preventDefault();
  });
  let afterShows = 0;
  el.addEventListener('lr-after-show', () => { afterShows += 1; });

  const surface = el.shadowRoot!.querySelector<HTMLElement>('[part="toast-item"]')!;
  const action = el.querySelector<HTMLAnchorElement>('a')!;
  action.focus();
  expect(surface.hidden, 'pre-show content is not painted').to.be.true;
  expect(surface.inert, 'pre-show actions are outside sequential/programmatic focus').to.be.true;
  expect(document.activeElement === action, 'an inert slotted action must reject focus').to.be.false;

  // wait-reason: asserting the surface stays hidden and inert through the veto point
  await aTimeout(80);
  expect(hiddenDuringRequest, 'the surface stays hidden throughout the veto point').to.be.true;
  expect(inertDuringRequest, 'the surface stays inert throughout the veto point').to.be.true;
  expect(el.hasAttribute('data-visible'), 'a vetoed toast never becomes visible').to.be.false;
  expect(afterShows, 'a transition that never happened has no after-event').to.equal(0);
  expect(el.isConnected, 'the rejected item releases its owner instead of lingering invisibly').to.be.false;
});

it('coalesces a reentrant hide request so the outer veto remains authoritative', async () => {
  const el = (await fixture(
    html`<lr-toast-item duration="0">reentrant dismissal</lr-toast-item>`,
  )) as LyraToastItem;
  await oneEvent(el, 'lr-after-show');
  let hideRequests = 0;
  let nestedHide: Promise<void> = Promise.resolve();
  const vetoReentrantHide = (event: Event): void => {
    hideRequests += 1;
    if (hideRequests !== 1) return;
    nestedHide = el.hide();
    event.preventDefault();
  };
  el.addEventListener('lr-close-request', vetoReentrantHide);

  const outerHide = el.hide();
  await Promise.all([outerHide, nestedHide]);
  expect(hideRequests, 'nested calls share the in-flight hide request').to.equal(1);
  expect(el.isConnected, 'the outer veto keeps the item mounted').to.be.true;
  expect(el.hasAttribute('data-visible')).to.be.true;
  expect(el.hasAttribute('data-hiding')).to.be.false;
  const close = el.shadowRoot!.querySelector<HTMLElement>('[part="close-button"]')!;
  expect(close.getAttribute('aria-disabled')).to.equal('false');

  el.removeEventListener('lr-close-request', vetoReentrantHide);
  await el.hide();
  expect(el.isConnected).to.be.false;
});

it('honours preventDefault() on lr-close-request, leaving the toast up', async () => {
  const el = (await fixture(
    html`<lr-toast-item duration="0">stays</lr-toast-item>`,
  )) as LyraToastItem;
  await oneEvent(el, 'lr-show');
  el.addEventListener('lr-close-request', (event) => event.preventDefault(), { once: true });

  await el.hide();
  // wait-reason: asserting a vetoed dismissal never removes the item
  await aTimeout(60);
  expect(el.isConnected, 'a vetoed dismissal never removes the item').to.be.true;
  expect(el.hasAttribute('data-visible')).to.be.true;
  expect(el.hasAttribute('data-hiding')).to.be.false;

  // The veto was one-shot, so the next dismissal completes normally.
  setTimeout(() => void el.hide());
  await oneEvent(el, 'lr-after-hide');
  expect(el.isConnected).to.be.false;
});

it('makes lr-show/lr-close-request cancelable and lr-hide/lr-close/lr-after-* not', async () => {
  const el = (await fixture(
    html`<lr-toast-item duration="0">lifecycle</lr-toast-item>`,
  )) as LyraToastItem;
  const seen: CustomEvent[] = [];
  for (const type of ['lr-show', 'lr-after-show', 'lr-close-request', 'lr-hide', 'lr-close', 'lr-after-hide']) {
    el.addEventListener(type, (event) => seen.push(event as CustomEvent));
  }
  await oneEvent(el, 'lr-show');
  setTimeout(() => void el.hide());
  await oneEvent(el, 'lr-after-hide');

  const byType = new Map(seen.map((event) => [event.type, event.cancelable]));
  expect(byType.get('lr-show')).to.equal(true);
  expect(byType.get('lr-close-request')).to.equal(true);
  expect(byType.get('lr-hide')).to.equal(false);
  expect(byType.get('lr-close')).to.equal(false);
  expect(byType.get('lr-after-hide')).to.equal(false);
});

it('accepts every LyraToastVariant literal via the JS property and reflects it as an attribute', async () => {
  const el = (await fixture(html`<lr-toast-item duration="0">typed</lr-toast-item>`)) as LyraToastItem;
  const variants: readonly LyraToastVariant[] = ['neutral', 'brand', 'success', 'warning', 'danger'];
  for (const variant of variants) {
    el.variant = variant;
    await el.updateComplete;
    expect(el.getAttribute('variant')).to.equal(variant);
  }
});

it('accepts every LyraToastSize literal via the JS property and reflects it as an attribute', async () => {
  const el = (await fixture(html`<lr-toast-item duration="0">typed</lr-toast-item>`)) as LyraToastItem;
  const sizes: readonly LyraToastSize[] = ['2xs', 'xs', 's', 'm', 'l', 'xl', 'small', 'medium', 'large'];
  for (const size of sizes) {
    el.size = size;
    await el.updateComplete;
    expect(el.getAttribute('size')).to.equal(size);
  }
});

describe('a slotted [hidden] action button', () => {
  it('is removed from the rendered box, not just from the accessibility tree', async () => {
    const el = (await fixture(html`
      <lr-toast-item duration="0">
        Item deleted
        <button id="gone" type="button" hidden>Undo</button>
        <button id="shown" type="button">Retry</button>
      </lr-toast-item>
    `)) as LyraToastItem;
    await el.updateComplete;
    const surface = el.shadowRoot!.querySelector<HTMLElement>('[part="toast-item"]')!;
    await waitUntil(() => !surface.hasAttribute('hidden'), 'the toast surface never mounted');
    const gone = el.querySelector<HTMLButtonElement>('#gone')!;
    const shown = el.querySelector<HTMLButtonElement>('#shown')!;
    expect(getComputedStyle(gone).display).to.equal('none');
    expect(gone.getClientRects().length).to.equal(0);
    // The companion proves the ::slotted(button) rule itself is still live, so the assertion
    // above cannot pass merely because the toast failed to style its slotted actions at all.
    expect(getComputedStyle(shown).display).to.equal('inline-block');
    expect(shown.getClientRects().length).to.equal(1);
  });
});

it('falls back to the medium rendering tier for an invalid size property write', async () => {
  const el = await fixture<LyraToastItem>(html`
    <lr-toast-item duration="0">Invalid size</lr-toast-item>
  `);
  el.size = 'unexpected' as LyraToastSize;
  await el.updateComplete;

  expect(el.getAttribute('data-effective-size')).to.equal('m');
});

it('keeps non-actionable tabindex=-1 message content in the contextual close name', async () => {
  const el = await fixture<LyraToastItem>(html`
    <lr-toast-item duration="0">
      Saved <span tabindex="-1">draft</span>
    </lr-toast-item>
  `);
  await el.updateComplete;

  expect(
    el.shadowRoot!
      .querySelector<HTMLElement>('[part="close-button"]')!
      .getAttribute('aria-label'),
  ).to.equal('Close: Saved draft');
});

it('does not resurrect a show request whose lifecycle listener disconnects the item', async () => {
  for (const veto of [false, true]) {
    const el = document.createElement('lr-toast-item') as LyraToastItem;
    el.duration = 0;
    el.textContent = veto ? 'Removed and vetoed' : 'Removed during request';
    let afterShows = 0;
    el.addEventListener('lr-show', (event) => {
      el.remove();
      if (veto) event.preventDefault();
    });
    el.addEventListener('lr-after-show', () => afterShows++);

    document.body.append(el);
    // wait-reason: asserting nothing becomes visible after a removal inside lr-show
    await aTimeout(40);

    expect(el.isConnected, `veto=${veto}`).to.be.false;
    expect(el.hasAttribute('data-visible'), `veto=${veto}`).to.be.false;
    expect(afterShows, `veto=${veto}`).to.equal(0);
  }
});

it('parses millisecond and second CSS timing lists before transition completion', async () => {
  const el = await fixture<LyraToastItem>(html`
    <lr-toast-item duration="0">Timed dismissal</lr-toast-item>
  `);
  await oneEvent(el, 'lr-after-show');
  const surface = el.shadowRoot!.querySelector<HTMLElement>('[part="toast-item"]')!;
  const nativeGetComputedStyle = window.getComputedStyle;
  window.getComputedStyle = ((element: Element, pseudo?: string | null) => {
    const computed = nativeGetComputedStyle.call(window, element, pseudo);
    if (element !== surface) return computed;
    return new Proxy(computed, {
      get(target, property, receiver) {
        if (property === 'transitionDuration') return 'invalid, 2ms, 0.003s';
        if (property === 'transitionDelay') return '0ms, 0s';
        if (property === 'animationDuration') return '0ms';
        if (property === 'animationDelay') return '0s';
        const value = Reflect.get(target, property, receiver);
        return typeof value === 'function' ? value.bind(target) : value;
      },
    });
  }) as typeof window.getComputedStyle;

  try {
    const hidden = el.hide();
    surface.dispatchEvent(new Event('transitionend'));
    await hidden;
    expect(el.isConnected).to.be.false;
  } finally {
    window.getComputedStyle = nativeGetComputedStyle;
    el.remove();
  }
});

/**
 * Regression: a label projected from slotted content must not depend on whether the component
 * currently sits inside a rendered container.
 */
describe('lr-toast-item close-button name inside a hidden container', () => {
  it('names the close button from an element-wrapped message', async () => {
    const el = await fixture<HTMLElement>(html`
      <div style="visibility: hidden">
        <lr-toast-item><span>Wrapped Toast</span></lr-toast-item>
      </div>
    `);
    await nextFrame();
    await nextFrame();

    const name = el
      .querySelector('lr-toast-item')!
      .shadowRoot?.querySelector('[part~="close-button"]')
      ?.getAttribute('aria-label');
    expect(name).to.equal('Close: Wrapped Toast');
  });
});

it('draws the panel edge in the subtle border tier while the neutral accent keeps the control-grade border', async () => {
  const el = (await fixture(html`<lr-toast-item data-lr-theme-scope
    duration="0"
    style="--lr-theme-color-surface-border-subtle: rgb(1, 2, 3); --lr-theme-color-surface-border: rgb(7, 8, 9)"
  >a</lr-toast-item>`)) as LyraToastItem;
  const surface = el.shadowRoot!.querySelector('[part="toast-item"]') as HTMLElement;
  const accent = el.shadowRoot!.querySelector('[part="accent"]') as HTMLElement;
  expect(getComputedStyle(surface).borderTopColor).to.equal('rgb(1, 2, 3)');
  expect(getComputedStyle(accent).backgroundColor).to.equal('rgb(7, 8, 9)');
});

it('announces text added by a custom child defined after the toast is shown', async () => {
  const name = `test-toast-lazy-message-${crypto.randomUUID()}`;
  const el = document.createElement('lr-toast-item') as LyraToastItem;
  el.duration = 0;
  el.append('Saved ', document.createElement(name));
  const shown = oneEvent(el, 'lr-show');
  document.body.append(el);
  try {
    await shown;
    customElements.define(name, class extends HTMLElement {
      constructor() {
        super();
        this.attachShadow({ mode: 'open' }).innerHTML = '<span>your changes</span>';
      }
    });
    await waitUntil(() => announcementTexts('polite').at(-1) === 'Saved your changes');
  } finally {
    el.remove();
  }
});

it('paints the action at AA text contrast in every variant and color scheme', async () => {
  for (const scheme of ['light', 'dark']) {
    for (const variant of ['neutral', 'brand', 'success', 'warning', 'danger'] as const) {
      const el = await fixture<LyraToastItem>(html`
        <lr-toast-item data-lr-theme=${scheme} variant=${variant} duration="0">Deleted<button>Undo</button></lr-toast-item>
      `);
      const surface = el.shadowRoot!.querySelector('[part="toast-item"]')!;
      const ratio = contrastRatio(
        getComputedStyle(el.querySelector('button')!).color,
        getComputedStyle(surface).backgroundColor,
      );
      expect(ratio, `${variant} ${scheme}`).to.be.at.least(4.5);
    }
  }
});

it('paints its surface with the shared overlay-surface family', async () => {
  const el = await fixture<LyraToastItem>(html`<lr-toast-item duration="0" data-lr-surface="solid" style="--lr-overlay-surface: rgb(1, 2, 3)">Saved</lr-toast-item>`);
  expect(toRgba(getComputedStyle(el.shadowRoot!.querySelector('[part="toast-item"]')!).backgroundColor)).to.deep.equal([1, 2, 3, 255]);
  el.style.setProperty('--lr-overlay-shadow-modal', 'none');
  expect(getComputedStyle(el.shadowRoot!.querySelector('[part="toast-item"]')!).boxShadow).to.equal('none');
});

it('pauses its countdown while the document is hidden', async () => {
  const el = await fixture<LyraToastItem>(html`<lr-toast-item duration="300">Saved</lr-toast-item>`);
  await waitUntil(() => el.hasAttribute('data-visible'), 'the toast never showed');
  Object.defineProperty(document, 'hidden', { configurable: true, get: () => true });
  try {
    document.dispatchEvent(new Event('visibilitychange'));
    // wait-reason: asserting a hidden document pauses the countdown past its duration
    await aTimeout(500);
    expect(el.isConnected, 'a hidden document pauses the countdown').to.equal(true);
  } finally {
    Reflect.deleteProperty(document, 'hidden');
    document.dispatchEvent(new Event('visibilitychange'));
  }
  await waitUntil(() => !el.isConnected, 'the countdown resumes once visible', { timeout: 1500 });
});

it('exposes the upstream progress-ring__progress-ring part on the ring SVG and styles it through ::part', async () => {
  const host = await fixture<HTMLElement>(html`
    <div>
      <style>
        lr-toast-item.aliased::part(progress-ring__progress-ring) {
          opacity: 0.5;
        }
      </style>
      <lr-toast-item class="aliased" duration="5000">Progress</lr-toast-item>
    </div>
  `);
  const el = host.querySelector('lr-toast-item') as LyraToastItem;
  await el.updateComplete;
  const ring = el.shadowRoot!.querySelector<SVGElement>('[part~="progress-ring__progress-ring"]')!;
  expect(ring.getAttribute('part')!.split(' ')).to.include.members(['progress-ring__base', 'progress-ring__progress-ring']);
  expect(ring.localName).to.equal('svg');
  expect(getComputedStyle(ring).opacity).to.equal('0.5');
  el.duration = 0;
});

const iconSquare = () => html`<span slot="icon" style="display:block;inline-size:16px;block-size:16px;background:currentColor"></span>`;

it('paints a neutral slotted icon in the quiet text tone while the accent keeps its border colour', async () => {
  const el = await fixture<LyraToastItem>(html`<lr-toast-item with-icon duration="0">${iconSquare()}Saved</lr-toast-item>`);
  const icon = el.shadowRoot!.querySelector<HTMLElement>('[part="icon"]')!;
  const accent = el.shadowRoot!.querySelector<HTMLElement>('[part="accent"]')!;
  const probe = document.createElement('span');
  probe.style.color = 'var(--lr-color-text-quiet)';
  probe.style.backgroundColor = 'var(--lr-color-border)';
  el.shadowRoot!.append(probe);
  const quiet = getComputedStyle(probe).color;
  const border = getComputedStyle(probe).backgroundColor;
  probe.remove();
  expect(toRgba(getComputedStyle(icon).color)).to.deep.equal(toRgba(quiet));
  expect(toRgba(getComputedStyle(accent).backgroundColor)).to.deep.equal(toRgba(border));
});

it('keeps each non-neutral icon on the accent colour', async () => {
  for (const variant of ['brand', 'success', 'warning', 'danger'] as const) {
    const el = await fixture<LyraToastItem>(html`<lr-toast-item variant=${variant} with-icon duration="0">${iconSquare()}Saved</lr-toast-item>`);
    const icon = getComputedStyle(el.shadowRoot!.querySelector<HTMLElement>('[part="icon"]')!).color;
    const accent = getComputedStyle(el.shadowRoot!.querySelector<HTMLElement>('[part="accent"]')!).backgroundColor;
    expect(toRgba(icon), variant).to.deep.equal(toRgba(accent));
  }
});

it('resolves --lr-toast-icon-color ahead of --lr-toast-accent-color for the icon only', async () => {
  const el = await fixture<LyraToastItem>(html`<lr-toast-item with-icon duration="0" style="--lr-toast-accent-color: rgb(1, 2, 3)">${iconSquare()}Saved</lr-toast-item>`);
  const icon = el.shadowRoot!.querySelector<HTMLElement>('[part="icon"]')!;
  const accent = el.shadowRoot!.querySelector<HTMLElement>('[part="accent"]')!;
  expect(toRgba(getComputedStyle(icon).color), 'accent hook still reaches the icon').to.deep.equal([1, 2, 3, 255]);
  el.style.setProperty('--lr-toast-icon-color', 'rgb(4, 5, 6)');
  expect(toRgba(getComputedStyle(icon).color)).to.deep.equal([4, 5, 6, 255]);
  expect(toRgba(getComputedStyle(accent).backgroundColor), 'the accent bar ignores the icon hook').to.deep.equal([1, 2, 3, 255]);
});

it('paints the default slotted icon at 3:1 non-text contrast in every variant and color scheme', async () => {
  const surfaces = new Set<string>();
  for (const scheme of ['light', 'dark']) {
    for (const variant of ['neutral', 'brand', 'success', 'warning', 'danger'] as const) {
      const el = await fixture<LyraToastItem>(html`
        <lr-toast-item data-lr-theme=${scheme} variant=${variant} with-icon duration="0">${iconSquare()}Saved</lr-toast-item>
      `);
      const surface = el.shadowRoot!.querySelector('[part="toast-item"]')!;
      const ratio = contrastRatio(
        getComputedStyle(el.shadowRoot!.querySelector('[part="icon"]')!).color,
        getComputedStyle(surface).backgroundColor,
      );
      expect(ratio, `${variant} ${scheme}`).to.be.at.least(3);
      surfaces.add(toRgba(getComputedStyle(surface).backgroundColor).join());
    }
  }
  expect(surfaces.size, 'both schemes must resolve distinct surfaces').to.be.at.least(2);
});

for (const dir of ['ltr', 'rtl'] as const) {
  it(`centres a one-line message on the close control and top-aligns a wrapped one (${dir})`, async () => {
    const wrapper = await fixture<HTMLElement>(html`
      <div dir=${dir} style="inline-size: 320px">
        <lr-toast-item with-icon duration="60000">${iconSquare()}<span class="msg" style="display: inline-block">Saved</span></lr-toast-item>
        <lr-toast-item with-icon duration="60000">${iconSquare()}<span class="msg" style="display: inline-block">${'A long notification that wraps onto several lines of text. '.repeat(3)}</span></lr-toast-item>
      </div>
    `);
    const [single, multi] = Array.from(wrapper.querySelectorAll<LyraToastItem>('lr-toast-item'));
    await waitUntil(() => single!.hasAttribute('data-visible') && multi!.hasAttribute('data-visible'));
    const centre = (rect: DOMRect): number => rect.top + rect.height / 2;
    const parts = (item: LyraToastItem) => ({
      text: item.querySelector('.msg')!.getBoundingClientRect(),
      close: item.shadowRoot!.querySelector('[part="close-button"]')!.getBoundingClientRect(),
      icon: item.querySelector('[slot="icon"]')!.getBoundingClientRect(),
    });
    const one = parts(single!);
    expect(one.close.height, 'close control is taller than one text line').to.be.greaterThan(one.text.height);
    expect(Math.abs(centre(one.text) - centre(one.close)), 'one-line text centre').to.be.at.most(1);
    expect(Math.abs(centre(one.icon) - centre(one.close)), 'icon centre').to.be.at.most(1);
    const many = parts(multi!);
    expect(many.text.height, 'the long message wraps').to.be.greaterThan(many.close.height);
    expect(Math.abs(many.text.top - many.close.top), 'wrapped text starts at the close control top').to.be.at.most(1);
    expect(many.close.bottom, 'close control stays at the top').to.be.lessThan(many.text.bottom - 1);
  });
}

it('renders the countdown ring timing without inline style attribute writes (style-src CSP)', async () => {
  let el!: LyraToastItem;
  const writes = await recordInlineStyleWrites(async () => {
    el = (await fixture(html`<lr-toast-item duration="60000">timed</lr-toast-item>`)) as LyraToastItem;
    await el.updateComplete;
  });
  expect(writes).to.deep.equal([]);
  const indicator = el.shadowRoot!.querySelector<SVGCircleElement>('[part="progress-ring__indicator"]')!;
  expect(['60000ms', '60s']).to.include(indicator.style.animationDuration);
  expect(indicator.style.animationDelay).to.not.equal('');
});

it('detaches visibilitychange from the source document after cross-document adoption', async () => {
  const frame = document.createElement('iframe');
  document.body.append(frame);
  const frameDoc = frame.contentDocument!;
  const el = document.createElement('lr-toast-item') as LyraToastItem;
  el.duration = 5000;
  el.style.setProperty('--lr-toast-show-duration', '0ms');
  el.style.setProperty('--lr-toast-hide-duration', '0ms');
  el.textContent = 'Adopted toast';

  const activeSourceListeners = new Set<EventListenerOrEventListenerObject>();
  const originalAdd = document.addEventListener;
  const originalRemove = document.removeEventListener;
  document.addEventListener = function (
    this: Document,
    type: string,
    listener: EventListenerOrEventListenerObject,
    options?: boolean | AddEventListenerOptions,
  ) {
    if (type === 'visibilitychange') activeSourceListeners.add(listener);
    return originalAdd.call(this, type, listener, options);
  } as typeof document.addEventListener;
  document.removeEventListener = function (
    this: Document,
    type: string,
    listener: EventListenerOrEventListenerObject,
    options?: boolean | EventListenerOptions,
  ) {
    if (type === 'visibilitychange') activeSourceListeners.delete(listener);
    return originalRemove.call(this, type, listener, options);
  } as typeof document.removeEventListener;

  try {
    document.body.append(el);
    await waitUntil(() => el.hasAttribute('data-visible'), 'toast showed in source document');
    expect(activeSourceListeners.size).to.equal(1);

    frameDoc.body.append(el);
    await el.updateComplete;
    expect(el.ownerDocument === frameDoc).to.equal(true);
    expect(activeSourceListeners.size, 'source document listener was detached on cross-document move').to.equal(0);

    const indicatorBefore = el.shadowRoot!.querySelector<SVGCircleElement>('[part="progress-ring__indicator"]');
    document.dispatchEvent(new Event('visibilitychange'));
    await el.updateComplete;
    const indicatorAfter = el.shadowRoot!.querySelector<SVGCircleElement>('[part="progress-ring__indicator"]');
    expect(indicatorAfter === indicatorBefore, 'source document visibilitychange must not resync the adopted toast').to.equal(true);
    el.duration = 0;
  } finally {
    document.addEventListener = originalAdd;
    document.removeEventListener = originalRemove;
    el.remove();
    frame.remove();
  }
});

it('hides the countdown ring and collapses custom show/hide durations under data-lr-motion="reduce"', async () => {
  const response = await fetch(new URL('../../../preferences.css', import.meta.url));
  expect(response.ok).to.equal(true);
  const sheet = new CSSStyleSheet();
  sheet.replaceSync(await response.text());
  const previousSheets = document.adoptedStyleSheets;
  document.adoptedStyleSheets = [...previousSheets, sheet];
  try {
    await setReducedMotion('no-preference');
    const scope = await fixture<HTMLDivElement>(html`
      <div data-lr-motion="reduce">
        <lr-toast-item
          duration="60000"
          style="--lr-toast-show-duration: 500ms; --lr-toast-hide-duration: 600ms"
        >Reduced scope</lr-toast-item>
      </div>
    `);
    const el = scope.querySelector<LyraToastItem>('lr-toast-item')!;
    await waitUntil(() => el.hasAttribute('data-visible'), 'toast became visible');
    const surface = el.shadowRoot!.querySelector<HTMLElement>('[part="toast-item"]')!;
    const indicator = el.shadowRoot!.querySelector<SVGCircleElement>('[part="progress-ring__indicator"]')!;

    expect(getComputedStyle(indicator).animationName).to.equal('none');
    expect(Number.parseFloat(getComputedStyle(indicator).strokeDashoffset)).to.equal(1);
    const showDurations = getComputedStyle(surface).transitionDuration.split(',').map((part) => Number.parseFloat(part));
    expect(showDurations.every((duration) => duration < 0.001)).to.equal(true);

    el.setAttribute('data-hiding', '');
    const hideDurations = getComputedStyle(surface).transitionDuration.split(',').map((part) => Number.parseFloat(part));
    expect(hideDurations.every((duration) => duration < 0.001)).to.equal(true);
    el.removeAttribute('data-hiding');

    scope.setAttribute('data-lr-motion', 'system');
    expect(getComputedStyle(indicator).animationName).to.equal('lr-toast-progress');
    const restoredShowDurations = getComputedStyle(surface).transitionDuration.split(',').map((part) => Number.parseFloat(part));
    expect(restoredShowDurations.every((duration) => duration >= 0.49)).to.equal(true);
    el.setAttribute('data-hiding', '');
    const restoredHideDurations = getComputedStyle(surface).transitionDuration.split(',').map((part) => Number.parseFloat(part));
    expect(restoredHideDurations.every((duration) => duration >= 0.59)).to.equal(true);
    el.duration = 0;
  } finally {
    document.adoptedStyleSheets = previousSheets;
    await setReducedMotion('no-preference');
  }
});

it('ignores unrelated document mutations for aria-labelledby messages while tracking referenced label changes', async () => {
  const wrapper = await fixture<HTMLDivElement>(html`
    <div>
      <span id="toast-ext-label">Initial notice</span>
      <div id="unrelated-host"></div>
      <lr-toast-item duration="0"><span aria-labelledby="toast-ext-label"></span></lr-toast-item>
    </div>
  `);
  const el = wrapper.querySelector<LyraToastItem>('lr-toast-item')!;
  const label = wrapper.querySelector<HTMLSpanElement>('#toast-ext-label')!;
  const unrelated = wrapper.querySelector<HTMLDivElement>('#unrelated-host')!;
  await waitUntil(() => el.hasAttribute('data-visible'), 'toast showed');
  const closeButton = () => el.shadowRoot!.querySelector<HTMLButtonElement>('[part="close-button"]')!;
  expect(closeButton().getAttribute('aria-label')).to.include('Initial notice');

  let recomputeCalls = 0;
  const proto = Object.getPrototypeOf(el) as { recomputeMessageText(): void };
  const originalRecompute = proto.recomputeMessageText;
  (el as unknown as { recomputeMessageText(): void }).recomputeMessageText = function (this: LyraToastItem) {
    recomputeCalls += 1;
    return originalRecompute.call(this);
  };

  try {
    const noise = document.createElement('div');
    noise.id = 'completely-unrelated-id';
    noise.textContent = 'Noise';
    unrelated.append(noise);
    noise.id = 'still-unrelated-id';
    noise.remove();
    await nextFrame();
    expect(recomputeCalls, 'unrelated document mutations must not trigger message recomputation').to.equal(0);

    label.textContent = 'Updated notice';
    await waitUntil(() => closeButton().getAttribute('aria-label')?.includes('Updated notice'), 'text mutation propagated');
    expect(recomputeCalls).to.be.greaterThan(0);

    const replacement = document.createElement('span');
    replacement.id = 'toast-ext-label';
    replacement.textContent = 'Replaced notice';
    label.replaceWith(replacement);
    await waitUntil(() => closeButton().getAttribute('aria-label')?.includes('Replaced notice'), 'id replacement propagated');

    el.remove();
    const callsBeforeDisconnectChurn = recomputeCalls;
    replacement.id = 'retired-toast-label';
    const late = document.createElement('span');
    late.id = 'toast-ext-label';
    late.textContent = 'After disconnect';
    wrapper.append(late);
    await nextFrame();
    expect(recomputeCalls).to.equal(callsBeforeDisconnectChurn);
  } finally {
    delete (el as unknown as { recomputeMessageText?: () => void }).recomputeMessageText;
  }
});

it('reveals without a synchronous offsetWidth reflow and releases its transition hold on the next animation frame', async () => {
  const el = await fixture<LyraToastItem>(
    html`<lr-toast-item duration="0" style="--lr-toast-show-duration: 0ms">No forced reflow</lr-toast-item>`,
  );
  const surface = el.shadowRoot!.querySelector<HTMLElement>('[part="toast-item"]')!;
  let offsetWidthReads = 0;
  const origOffsetWidth = Object.getOwnPropertyDescriptor(HTMLElement.prototype, 'offsetWidth')!.get!;
  Object.defineProperty(surface, 'offsetWidth', {
    configurable: true,
    get: () => {
      offsetWidthReads += 1;
      return origOffsetWidth.call(surface);
    },
  });
  try {
    await oneEvent(el, 'lr-show');
    expect(offsetWidthReads, 'show commit must not force synchronous layout via offsetWidth').to.equal(0);
    expect(el.hasAttribute('data-visible')).to.equal(true);
    await nextFrame();
    expect(surface.style.getPropertyValue('opacity')).to.equal('');
    expect(surface.style.getPropertyValue('transform')).to.equal('');
  } finally {
    delete (surface as { offsetWidth?: unknown }).offsetWidth;
  }
});
