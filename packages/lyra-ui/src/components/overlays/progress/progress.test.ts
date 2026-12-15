import { recordInlineStyleWrites } from '../../../../test/inline-style-writes.js';
import { expectStaleAttribute } from '../../../../test/expected-stale-attributes.js';
import { expectLocaleFallback } from '../../../../test/expected-locale-fallbacks.js';
import { fixture, expect, html, nextFrame, oneEvent, waitUntil } from '@open-wc/testing';
import '../../lr-progress-bar.js';
import '../../lr-progress-ring.js';
import type { LyraProgressBar, LyraProgressVariant } from '../../lr-progress-bar.js';
import type { LyraProgressRing } from '../../lr-progress-ring.js';
import { formatProgressPercent } from './progress-shared.js';
import { setReducedMotion } from '../../../../test/wtr-media.js';

// These fixtures deliberately verify that retired attributes remain inert.
expectStaleAttribute('lr-progress-bar', 'accessible-label');
expectStaleAttribute('lr-progress-ring', 'accessible-label');

class ProgressBarLabelForwardWrapper extends HTMLElement {
  constructor() {
    super();
    const root = this.attachShadow({ mode: 'open' });
    const progress = this.ownerDocument.createElement('lr-progress-bar');
    progress.append(this.ownerDocument.createElement('slot'));
    root.append(progress);
  }
}
customElements.define('progress-bar-label-forward-wrapper', ProgressBarLabelForwardWrapper);

class ProgressRingLabelForwardWrapper extends HTMLElement {
  constructor() {
    super();
    const root = this.attachShadow({ mode: 'open' });
    const progress = this.ownerDocument.createElement('lr-progress-ring');
    progress.append(this.ownerDocument.createElement('slot'));
    root.append(progress);
  }
}
customElements.define('progress-ring-label-forward-wrapper', ProgressRingLabelForwardWrapper);

for (const forwarded of [false, true]) {
  it(`repeatedly reveals ${forwarded ? 'forwarded' : 'nested'} progress labels after ancestor presentation changes`, async () => {
    const content = html`<span><b style="display: var(--progress-test-label-display, inline)">Upload</b><i hidden>Hidden</i><i aria-hidden="true">Decorative</i></span>`;
    const ancestor = await fixture<HTMLElement>(html`
      <div>
        ${forwarded
          ? html`<progress-bar-label-forward-wrapper>${content}</progress-bar-label-forward-wrapper>`
          : html`<lr-progress-bar>${content}</lr-progress-bar>`}
      </div>
    `);
    const bar = (forwarded
      ? ancestor.querySelector('progress-bar-label-forward-wrapper')!.shadowRoot!.querySelector('lr-progress-bar')
      : ancestor.querySelector('lr-progress-bar')) as LyraProgressBar;
    const role = bar.shadowRoot!.querySelector('[role="progressbar"]')!;
    const label = bar.shadowRoot!.querySelector<HTMLElement>('[part="label"]')!;
    await waitUntil(() => role.getAttribute('aria-label') === 'Upload');
    for (let round = 0; round < 2; round += 1) {
      ancestor.style.setProperty('--progress-test-label-display', 'none');
      await waitUntil(() => label.hidden && role.getAttribute('aria-label') === 'Progress');
      // Drain the post-cascade refresh before revealing, so it cannot mask a missed mutation.
      await nextFrame();
      await nextFrame();
      await bar.updateComplete;
      ancestor.style.removeProperty('--progress-test-label-display');
      await waitUntil(() => !label.hidden && role.getAttribute('aria-label') === 'Upload');
    }
  });
}

const SERVER_SHADOW = '<template shadowrootmode="open"></template>';

async function mountServerRenderedProgressRing(markup: string): Promise<LyraProgressRing> {
  const container = (await fixture(html`<div></div>`)) as HTMLDivElement & {
    setHTMLUnsafe(value: string): void;
  };
  container.setHTMLUnsafe(markup);
  return container.firstElementChild as LyraProgressRing;
}

expectLocaleFallback('ar', ['progress']);
expectLocaleFallback('de', ['progress']);

it('reflects value on both progress components', async () => {
  const bar = (await fixture(html`<lr-progress-bar></lr-progress-bar>`)) as LyraProgressBar;
  const ring = (await fixture(html`<lr-progress-ring></lr-progress-ring>`)) as LyraProgressRing;
  bar.value = 25;
  ring.value = 30;
  await Promise.all([bar.updateComplete, ring.updateComplete]);
  expect(bar.getAttribute('value')).to.equal('25');
  expect(ring.getAttribute('value')).to.equal('30');
});

it('tears down label observation safely after adoption into an ownerless document', async () => {
  const ownerless = document.implementation.createHTMLDocument('ownerless');
  const bar = (await fixture(html`<lr-progress-bar>Upload</lr-progress-bar>`)) as LyraProgressBar;
  const ring = (await fixture(html`<lr-progress-ring>Upload</lr-progress-ring>`)) as LyraProgressRing;
  bar.remove();
  ring.remove();
  ownerless.adoptNode(bar);
  ownerless.adoptNode(ring);

  expect(() => ownerless.body.append(bar, ring)).to.not.throw();
  await Promise.all([bar.updateComplete, ring.updateComplete]);
  expect(bar.ownerDocument.defaultView).to.equal(null);
  expect(ring.ownerDocument.defaultView).to.equal(null);
  document.body.append(bar, ring);
  try {
    bar.textContent = 'Reconnected upload';
    ring.textContent = 'Reconnected sync';
    await waitUntil(() => bar.shadowRoot?.querySelector('[role="progressbar"]')?.getAttribute('aria-label') === 'Reconnected upload');
    await waitUntil(() => ring.shadowRoot?.querySelector('[role="progressbar"]')?.getAttribute('aria-label') === 'Reconnected sync');
  } finally {
    bar.remove();
    ring.remove();
  }
});

it('keeps visible-label extraction safe when the style engine rejects a visibility probe', async () => {
  const el = (await fixture(html`<lr-progress-bar>Upload</lr-progress-bar>`)) as LyraProgressBar;
  const originalGetComputedStyle = window.getComputedStyle;
  window.getComputedStyle = (() => {
    throw new DOMException('No style engine', 'InvalidStateError');
  }) as typeof window.getComputedStyle;
  try {
    expect(() => (
      el as unknown as { computeVisibleLabelText(): string }
    ).computeVisibleLabelText()).to.not.throw();
  } finally {
    window.getComputedStyle = originalGetComputedStyle;
  }
});

for (const tag of ['lr-progress-bar', 'lr-progress-ring'] as const) {
  it(`returns null from ${tag}.indicator until first render`, async () => {
    const host = await fixture(html`<div></div>`);
    const el = document.createElement(tag);
    expect(el.indicator === null).to.equal(true);
    host.append(el);
    expect(el.indicator === null).to.equal(true);
    await el.updateComplete;
    expect(el.indicator?.getAttribute('part')).to.equal('indicator');
    el.remove();
    expect(el.indicator?.getAttribute('part')).to.equal('indicator');
  });
}

it('exposes the live progress-ring indicator and normalized offset', async () => {
  const el = (await fixture(html`<lr-progress-ring value="25"></lr-progress-ring>`)) as LyraProgressRing;
  const first = el.indicator;
  expect(first === el.shadowRoot!.querySelector('[part="indicator"]')).to.equal(true);
  expect(el.indicatorOffset).to.be.closeTo(Number(first!.getAttribute('stroke-dashoffset')), 0.001);
  el.value = 75;
  await el.updateComplete;
  expect(el.indicator === first).to.equal(true);
  expect(el.indicatorOffset).to.be.closeTo(Number(first!.getAttribute('stroke-dashoffset')), 0.001);
  const parent = el.parentElement!;
  el.remove();
  parent.append(el);
  await el.updateComplete;
  expect(el.indicator === first).to.equal(true);
  expect(el.indicatorOffset).to.be.closeTo(Number(first!.getAttribute('stroke-dashoffset')), 0.001);
});

it('accepts both upstream progress custom-property vocabularies', async () => {
  const bar = await fixture(html`
    <lr-progress-bar
      value="50"
      style="--height: 12px; --track-color: rgb(1, 2, 3); --indicator-color: rgb(4, 5, 6); --label-color: rgb(7, 8, 9)"
    >Upload</lr-progress-bar>
  `);
  const track = bar.shadowRoot!.querySelector<HTMLElement>('[part="track"]')!;
  const indicator = bar.shadowRoot!.querySelector<HTMLElement>('[part="indicator"]')!;
  const label = bar.shadowRoot!.querySelector<HTMLElement>('[part="label"]')!;
  expect(getComputedStyle(track).blockSize).to.equal('12px');
  expect(getComputedStyle(track).backgroundColor).to.equal('rgb(1, 2, 3)');
  expect(getComputedStyle(indicator).backgroundColor).to.equal('rgb(4, 5, 6)');
  expect(getComputedStyle(label).color).to.equal('rgb(7, 8, 9)');

  const ring = await fixture(html`
    <lr-progress-ring
      value="50"
      style="--size: 64px; --track-width: 8px; --indicator-width: 6px; --track-color: rgb(10, 11, 12); --indicator-color: rgb(13, 14, 15); --indicator-transition-duration: 2s"
    ></lr-progress-ring>
  `);
  const ringBase = ring.shadowRoot!.querySelector<HTMLElement>('[part~="base"]')!;
  const ringTrack = ring.shadowRoot!.querySelector<SVGCircleElement>('[part="track"]')!;
  const ringIndicator = ring.shadowRoot!.querySelector<SVGCircleElement>('[part="indicator"]')!;
  expect(getComputedStyle(ringBase).inlineSize).to.equal('64px');
  expect(getComputedStyle(ringTrack).strokeWidth).to.equal('8px');
  expect(getComputedStyle(ringIndicator).strokeWidth).to.equal('6px');
  expect(getComputedStyle(ringTrack).stroke).to.equal('rgb(10, 11, 12)');
  expect(getComputedStyle(ringIndicator).stroke).to.equal('rgb(13, 14, 15)');
  expect(getComputedStyle(ringIndicator).transitionDuration).to.equal('2s');
});

it('renders determinate progress with a bounded value', async () => {
  const el = (await fixture(html`<lr-progress-bar value="25" max="50"></lr-progress-bar>`)) as LyraProgressBar;
  const base = el.shadowRoot!.querySelector('[part~="base"]') as HTMLElement;
  expect(base.getAttribute('aria-valuenow')).to.equal('25');
  expect(base.querySelector('[part="indicator"]')?.getAttribute('style')).to.contain('50%');
  await expect(el).to.be.accessible();
});

it('shows the computed percent, not the raw value, in the with-value label when max is not 100', async () => {
  const el = (await fixture(
    html`<lr-progress-bar value="25" max="50" with-value></lr-progress-bar>`,
  )) as LyraProgressBar;
  const label = el.shadowRoot!.querySelector('[part="label"] span');
  expect(label?.textContent).to.equal('50%');
});

it('keeps a default-slot label visible and accessible independently of with-value', async () => {
  const el = (await fixture(html`
    <lr-progress-bar value="25">Uploading files</lr-progress-bar>
  `)) as LyraProgressBar;
  const label = el.shadowRoot!.querySelector('[part="label"]') as HTMLElement;
  const base = el.shadowRoot!.querySelector('[role="progressbar"]') as HTMLElement;
  expect(label.hidden).to.be.false;
  const slot = label.querySelector('slot:not([name])') as HTMLSlotElement;
  expect(slot.assignedNodes().map((node) => node.textContent).join('').trim()).to.equal('Uploading files');
  expect(getComputedStyle(label).display).to.equal('flex');
  expect(base.getAttribute('aria-label')).to.equal('Uploading files');
});

// The default slot's FALLBACK content (the literal children Lit renders inside `<slot>...
// </slot>`) is always present as a real DOM child of the slot, whether or not it is the thing
// actually painted -- plain `Element.textContent` reads that literal child regardless of
// projection, so it cannot tell "fallback is showing" apart from "fallback exists but assigned
// content is showing instead". `assignedNodes({flatten:true})` is the one API that returns the
// real assigned nodes when present and falls back to the slot's own children only when nothing is
// assigned (the same trick `computeVisibleLabelText()` in progress-ring.class.ts relies on), so
// it reflects what is actually rendered in both cases.
function ringRenderedLabelText(el: LyraProgressRing): string {
  const slot = el.shadowRoot!.querySelector<HTMLSlotElement>('[part="label"] slot:not([name])')!;
  return slot
    .assignedNodes({ flatten: true })
    .map((node) => node.textContent ?? '')
    .join('')
    .trim();
}

describe('lr-progress-ring with-value', () => {
  it('defaults with-value to false, rendering no percentage text for a determinate ring with no slotted content', async () => {
    const el = (await fixture(html`<lr-progress-ring value="40"></lr-progress-ring>`)) as LyraProgressRing;
    expect(el.withValue).to.be.false;
    expect(el.hasAttribute('with-value')).to.be.false;
    expect(ringRenderedLabelText(el)).to.equal('');
  });

  it('renders the formatted percentage when with-value is set on a determinate ring', async () => {
    const el = (await fixture(
      html`<lr-progress-ring lang="en" value="40" with-value></lr-progress-ring>`,
    )) as LyraProgressRing;
    expect(el.withValue).to.be.true;
    expect(ringRenderedLabelText(el)).to.equal(formatProgressPercent('en', 40));
  });

  it('lets slotted content win over the percentage fallback regardless of with-value', async () => {
    const withoutShowValue = (await fixture(
      html`<lr-progress-ring value="40">Uploading</lr-progress-ring>`,
    )) as LyraProgressRing;
    expect(ringRenderedLabelText(withoutShowValue)).to.equal('Uploading');

    const withShowValue = (await fixture(
      html`<lr-progress-ring value="40" with-value>Uploading</lr-progress-ring>`,
    )) as LyraProgressRing;
    expect(ringRenderedLabelText(withShowValue)).to.equal('Uploading');
  });

  it('leaves the indeterminate ring unaffected by with-value', async () => {
    const withoutShowValue = (await fixture(
      html`<lr-progress-ring indeterminate></lr-progress-ring>`,
    )) as LyraProgressRing;
    expect(ringRenderedLabelText(withoutShowValue)).to.equal('');

    const withShowValue = (await fixture(
      html`<lr-progress-ring indeterminate with-value></lr-progress-ring>`,
    )) as LyraProgressRing;
    expect(ringRenderedLabelText(withShowValue)).to.equal('');
  });

  it('defaults to with-value=false, leaving every other determinate-ring behavior unchanged', async () => {
    const el = (await fixture(
      html`<lr-progress-ring lang="en" value="40"></lr-progress-ring>`,
    )) as LyraProgressRing;
    const base = el.shadowRoot!.querySelector('[role="progressbar"]') as HTMLElement;
    const indicator = el.shadowRoot!.querySelector('[part="indicator"]') as SVGCircleElement;
    expect(el.withValue).to.be.false;
    expect(base.getAttribute('aria-valuenow')).to.equal('40');
    expect(base.getAttribute('aria-valuemin')).to.equal('0');
    expect(base.getAttribute('aria-valuemax')).to.equal('100');
    // aria-valuetext still carries the percentage for assistive tech, independent of with-value
    // -- only the visible slot fallback is gated, matching `<lr-progress-bar>`'s own
    // aria-valuetext/with-value independence.
    expect(base.getAttribute('aria-valuetext')).to.equal(formatProgressPercent('en', 40));
    expect(indicator.getAttribute('stroke-dashoffset')).to.equal(String(el.indicatorOffset));
  });
});

it('supports label plus a host aria-label as progress naming surfaces', async () => {
  const bar = (await fixture(html`
    <lr-progress-bar value="25" label="Upload progress"></lr-progress-bar>
  `)) as LyraProgressBar;
  expect(bar.shadowRoot!.querySelector('[role="progressbar"]')!.getAttribute('aria-label')).to.equal(
    'Upload progress',
  );

  const ring = await fixture(html`
    <lr-progress-ring value="25" aria-label="Sync progress"></lr-progress-ring>
  `);
  expect(ring.shadowRoot!.querySelector('[role="progressbar"]')!.getAttribute('aria-label')).to.equal(
    'Sync progress',
  );
});

it('applies mapped progress color, size, and transition aliases to rendered parts', async () => {
  const bar = await fixture(html`
    <lr-progress-bar
      value="50"
      style="
        --lr-progress-track-height: 12px;
        --lr-progress-track-color: rgb(1, 2, 3);
        --lr-progress-indicator-color: rgb(4, 5, 6);
        --lr-progress-label-color: rgb(7, 8, 9);
      "
    >Upload</lr-progress-bar>
  `);
  const track = bar.shadowRoot!.querySelector('[part="track"]') as HTMLElement;
  const indicator = bar.shadowRoot!.querySelector('[part="indicator"]') as HTMLElement;
  const label = bar.shadowRoot!.querySelector('[part="label"]') as HTMLElement;
  expect(getComputedStyle(track).blockSize).to.equal('12px');
  expect(getComputedStyle(track).backgroundColor).to.equal('rgb(1, 2, 3)');
  expect(getComputedStyle(indicator).backgroundColor).to.equal('rgb(4, 5, 6)');
  expect(getComputedStyle(label).color).to.equal('rgb(7, 8, 9)');

  const ring = await fixture(html`
    <lr-progress-ring
      value="50"
      style="
        --lr-progress-ring-size: 64px;
        --lr-progress-ring-track-width: 8px;
        --lr-progress-ring-indicator-width: 6px;
        --lr-progress-ring-track-color: rgb(10, 11, 12);
        --lr-progress-ring-indicator-color: rgb(13, 14, 15);
        --lr-progress-ring-indicator-transition-duration: 2s;
      "
    ></lr-progress-ring>
  `);
  const ringBase = ring.shadowRoot!.querySelector('[part~="base"]') as HTMLElement;
  const ringTrack = ring.shadowRoot!.querySelector('[part="track"]') as SVGCircleElement;
  const ringIndicator = ring.shadowRoot!.querySelector('[part="indicator"]') as SVGCircleElement;
  expect(getComputedStyle(ringBase).inlineSize).to.equal('64px');
  expect(getComputedStyle(ringTrack).strokeWidth).to.equal('8px');
  expect(getComputedStyle(ringIndicator).strokeWidth).to.equal('6px');
  expect(getComputedStyle(ringTrack).stroke).to.equal('rgb(10, 11, 12)');
  expect(getComputedStyle(ringIndicator).stroke).to.equal('rgb(13, 14, 15)');
  expect(getComputedStyle(ringIndicator).transitionDuration).to.equal('2s');
});

it('exposes --lr-progress-track-radius, defaulting to the pill radius and inherited by the indicator', async () => {
  const bar = (await fixture(html`<lr-progress-bar value="50"></lr-progress-bar>`)) as LyraProgressBar;
  const track = bar.shadowRoot!.querySelector('[part="track"]') as HTMLElement;
  const indicator = bar.shadowRoot!.querySelector('[part="indicator"]') as HTMLElement;
  expect(getComputedStyle(track).borderRadius).to.equal('999px');
  expect(getComputedStyle(indicator).borderRadius).to.equal('999px');
});

it('lets a consumer retune the track (and inherited indicator) corner radius with no ::part(track) rule', async () => {
  const bar = (await fixture(html`
    <lr-progress-bar value="50" style="--lr-progress-track-radius: 4px"></lr-progress-bar>
  `)) as LyraProgressBar;
  const track = bar.shadowRoot!.querySelector('[part="track"]') as HTMLElement;
  const indicator = bar.shadowRoot!.querySelector('[part="indicator"]') as HTMLElement;
  expect(getComputedStyle(track).borderRadius).to.equal('4px');
  expect(getComputedStyle(indicator).borderRadius).to.equal('4px');
});

it('recolors the bar indicator per variant instead of always rendering brand regardless of the attribute', async () => {
  const brand = (await fixture(html`<lr-progress-bar data-lr-theme-scope style="--lr-theme-color-brand-fill-loud: rgb(1, 2, 3); --lr-theme-color-success-fill-loud: rgb(4, 5, 6); --lr-theme-color-danger-fill-loud: rgb(7, 8, 9)" value="50"></lr-progress-bar>`)) as LyraProgressBar;
  const neutral = (await fixture(
    html`<lr-progress-bar data-lr-theme-scope style="--lr-theme-color-brand-fill-loud: rgb(1, 2, 3); --lr-theme-color-success-fill-loud: rgb(4, 5, 6); --lr-theme-color-danger-fill-loud: rgb(7, 8, 9)" variant="neutral" value="50"></lr-progress-bar>`,
  )) as LyraProgressBar;
  const success = (await fixture(
    html`<lr-progress-bar data-lr-theme-scope style="--lr-theme-color-brand-fill-loud: rgb(1, 2, 3); --lr-theme-color-success-fill-loud: rgb(4, 5, 6); --lr-theme-color-danger-fill-loud: rgb(7, 8, 9)" variant="success" value="50"></lr-progress-bar>`,
  )) as LyraProgressBar;
  const danger = (await fixture(
    html`<lr-progress-bar data-lr-theme-scope style="--lr-theme-color-brand-fill-loud: rgb(1, 2, 3); --lr-theme-color-success-fill-loud: rgb(4, 5, 6); --lr-theme-color-danger-fill-loud: rgb(7, 8, 9)" variant="danger" value="50"></lr-progress-bar>`,
  )) as LyraProgressBar;

  // 'brand' is the property default and must reflect even though no attribute was authored.
  expect(brand.getAttribute('variant')).to.equal('brand');

  const indicatorColor = (el: LyraProgressBar): string =>
    getComputedStyle(el.shadowRoot!.querySelector('[part="indicator"]')!).backgroundColor;

  expect(indicatorColor(danger)).to.not.equal(indicatorColor(success));
  expect(indicatorColor(neutral)).to.not.equal(indicatorColor(brand));
  expect(indicatorColor(brand)).to.not.equal(indicatorColor(success));
});

it('recolors the ring indicator per variant instead of always rendering brand regardless of the attribute', async () => {
  const brand = (await fixture(html`<lr-progress-ring data-lr-theme-scope style="--lr-theme-color-brand-fill-loud: rgb(1, 2, 3); --lr-theme-color-success-fill-loud: rgb(4, 5, 6); --lr-theme-color-danger-fill-loud: rgb(7, 8, 9)" value="50"></lr-progress-ring>`)) as LyraProgressRing;
  const neutral = (await fixture(
    html`<lr-progress-ring data-lr-theme-scope style="--lr-theme-color-brand-fill-loud: rgb(1, 2, 3); --lr-theme-color-success-fill-loud: rgb(4, 5, 6); --lr-theme-color-danger-fill-loud: rgb(7, 8, 9)" variant="neutral" value="50"></lr-progress-ring>`,
  )) as LyraProgressRing;
  const success = (await fixture(
    html`<lr-progress-ring data-lr-theme-scope style="--lr-theme-color-brand-fill-loud: rgb(1, 2, 3); --lr-theme-color-success-fill-loud: rgb(4, 5, 6); --lr-theme-color-danger-fill-loud: rgb(7, 8, 9)" variant="success" value="50"></lr-progress-ring>`,
  )) as LyraProgressRing;
  const danger = (await fixture(
    html`<lr-progress-ring data-lr-theme-scope style="--lr-theme-color-brand-fill-loud: rgb(1, 2, 3); --lr-theme-color-success-fill-loud: rgb(4, 5, 6); --lr-theme-color-danger-fill-loud: rgb(7, 8, 9)" variant="danger" value="50"></lr-progress-ring>`,
  )) as LyraProgressRing;

  // 'brand' is the property default and must reflect even though no attribute was authored,
  // matching the sibling lr-progress-bar contract.
  expect(brand.getAttribute('variant')).to.equal('brand');

  const indicatorColor = (el: LyraProgressRing): string =>
    getComputedStyle(el.shadowRoot!.querySelector('[part="indicator"]')!).stroke;

  expect(indicatorColor(danger)).to.not.equal(indicatorColor(success));
  expect(indicatorColor(neutral)).to.not.equal(indicatorColor(brand));
  expect(indicatorColor(brand)).to.not.equal(indicatorColor(success));
});

it('accepts every LyraProgressVariant literal via the JS property on both lr-progress-bar and lr-progress-ring', async () => {
  const bar = (await fixture(html`<lr-progress-bar></lr-progress-bar>`)) as LyraProgressBar;
  const ring = (await fixture(html`<lr-progress-ring></lr-progress-ring>`)) as LyraProgressRing;
  const variants: readonly LyraProgressVariant[] = ['neutral', 'brand', 'success', 'warning', 'danger'];
  for (const variant of variants) {
    bar.variant = variant;
    ring.variant = variant;
    await Promise.all([bar.updateComplete, ring.updateComplete]);
    expect(bar.getAttribute('variant')).to.equal(variant);
    expect(ring.getAttribute('variant')).to.equal(variant);
  }
});

it('locale-formats visible percentage output and forwards live host naming to both progress roles', async () => {
  const bar = (await fixture(
    html`<lr-progress-bar lang="ar" value="25" max="50" with-value aria-label="Upload"></lr-progress-bar>`,
  )) as LyraProgressBar;
  const barBase = bar.shadowRoot!.querySelector('[part~="base"]') as HTMLElement;
  expect(bar.shadowRoot!.querySelector('[part="label"] span')?.textContent).to.equal(
    new Intl.NumberFormat('ar', { style: 'percent', maximumFractionDigits: 0 }).format(0.5),
  );
  expect(barBase.getAttribute('aria-label')).to.equal('Upload');
  bar.setAttribute('aria-label', 'Download');
  await bar.updateComplete;
  expect(barBase.getAttribute('aria-label')).to.equal('Download');

  const ring = await fixture(html`<lr-progress-ring lang="de" value="25" max="50" with-value aria-label="Sync"></lr-progress-ring>`);
  const ringBase = ring.shadowRoot!.querySelector('[part~="base"]') as HTMLElement;
  expect(ring.shadowRoot!.querySelector('[part="label"]')?.textContent).to.equal(
    new Intl.NumberFormat('de', { style: 'percent', maximumFractionDigits: 0 }).format(0.5),
  );
  expect(ringBase.getAttribute('aria-label')).to.equal('Sync');
});

it('uses visible consumer labels in the accessible names of both progress roles', async () => {
  const bar = (await fixture(html`
    <lr-progress-bar value="25" with-value><span slot="label">Upload files</span></lr-progress-bar>
  `)) as LyraProgressBar;
  const barBase = bar.shadowRoot!.querySelector('[part~="base"]') as HTMLElement;
  expect(barBase.getAttribute('aria-label')).to.equal('Upload files');

  const ring = await fixture(html`
    <lr-progress-ring value="25"><strong>Sync files</strong></lr-progress-ring>
  `);
  const ringBase = ring.shadowRoot!.querySelector('[part~="base"]') as HTMLElement;
  expect(ringBase.getAttribute('aria-label')).to.equal('Sync files');

  const label = bar.querySelector('[slot="label"]')!;
  label.textContent = 'Upload documents';
  await new Promise<void>((resolve) => queueMicrotask(resolve));
  await bar.updateComplete;
  expect(barBase.getAttribute('aria-label')).to.equal('Upload documents');
});

it('projects the progress-ring label slot and keeps its accessible text live', async () => {
  const el = (await fixture(html`
    <lr-progress-ring value="25"><strong slot="label">Uploading files</strong></lr-progress-ring>
  `)) as LyraProgressRing;
  const role = el.shadowRoot!.querySelector<HTMLElement>('[role="progressbar"]')!;
  const label = el.querySelector<HTMLElement>('[slot="label"]')!;
  const namedSlots = el.shadowRoot!.querySelectorAll<HTMLSlotElement>('slot[name="label"]');

  expect(namedSlots.length).to.equal(1);
  expect(
    namedSlots[0]!
      .assignedNodes({ flatten: true })
      .map((node) => node.textContent ?? '')
      .join('')
      .trim(),
  ).to.equal('Uploading files');
  expect(role.getAttribute('aria-label')).to.equal('Uploading files');

  label.textContent = 'Finishing upload';
  await Promise.resolve();
  await el.updateComplete;
  expect(role.getAttribute('aria-label')).to.equal('Finishing upload');
});

it('can render the indeterminate ring before a browser render root exists', () => {
  const el = document.createElement('lr-progress-ring') as LyraProgressRing;
  el.indeterminate = true;
  el.append('Syncing files');
  expect(() => el.render()).not.to.throw();
});

it('keeps the server-first progress name during hydration, then adopts the declarative ring label', async () => {
  const el = await mountServerRenderedProgressRing(
    `<lr-progress-ring indeterminate>${SERVER_SHADOW}Syncing files</lr-progress-ring>`,
  );
  await el.updateComplete;
  expect(el.shadowRoot?.querySelector('[role="progressbar"]')?.getAttribute('aria-label')).to.equal(
    'Progress',
  );

  await el.updateComplete;
  expect(el.shadowRoot?.querySelector('[role="progressbar"]')?.getAttribute('aria-label')).to.equal(
    'Syncing files',
  );
});

it('derives the ring label before the first paint on a browser-only mount', async () => {
  const el = document.createElement('lr-progress-ring') as LyraProgressRing;
  el.indeterminate = true;
  el.append('Syncing files');
  document.body.append(el);
  try {
    await el.updateComplete;
    expect(el.shadowRoot?.querySelector('[role="progressbar"]')?.getAttribute('aria-label')).to.equal(
      'Syncing files',
    );
  } finally {
    el.remove();
  }
});

it('tracks accessible label mutations and reassignment through forwarding slots', async () => {
  const barWrapper = (await fixture(html`
    <progress-bar-label-forward-wrapper>
      <span data-label>Uploading files</span>
    </progress-bar-label-forward-wrapper>
  `)) as ProgressBarLabelForwardWrapper;
  const ringWrapper = (await fixture(html`
    <progress-ring-label-forward-wrapper>
      <span data-label>Syncing files</span>
    </progress-ring-label-forward-wrapper>
  `)) as ProgressRingLabelForwardWrapper;
  const bar = barWrapper.shadowRoot!.querySelector('lr-progress-bar') as LyraProgressBar;
  const ring = ringWrapper.shadowRoot!.querySelector('lr-progress-ring') as LyraProgressRing;
  await Promise.all([bar.updateComplete, ring.updateComplete]);
  const barRole = bar.shadowRoot!.querySelector<HTMLElement>('[role="progressbar"]')!;
  const ringRole = ring.shadowRoot!.querySelector<HTMLElement>('[role="progressbar"]')!;
  const barLabel = barWrapper.querySelector<HTMLElement>('[data-label]')!;
  const ringLabel = ringWrapper.querySelector<HTMLElement>('[data-label]')!;
  expect(barRole.getAttribute('aria-label')).to.equal('Uploading files');
  expect(ringRole.getAttribute('aria-label')).to.equal('Syncing files');

  barLabel.textContent = 'Uploading reports';
  ringLabel.textContent = 'Syncing reports';
  await Promise.resolve();
  await Promise.all([bar.updateComplete, ring.updateComplete]);
  expect(barRole.getAttribute('aria-label')).to.equal('Uploading reports');
  expect(ringRole.getAttribute('aria-label')).to.equal('Syncing reports');

  barLabel.setAttribute('aria-label', 'Uploading exports');
  ringLabel.setAttribute('aria-label', 'Syncing exports');
  await Promise.resolve();
  await Promise.all([bar.updateComplete, ring.updateComplete]);
  expect(barRole.getAttribute('aria-label')).to.equal('Uploading exports');
  expect(ringRole.getAttribute('aria-label')).to.equal('Syncing exports');

  barLabel.hidden = true;
  ringLabel.style.display = 'none';
  await Promise.resolve();
  await Promise.all([bar.updateComplete, ring.updateComplete]);
  expect(barRole.getAttribute('aria-label')).to.equal('Progress');
  expect(ringRole.getAttribute('aria-label')).to.equal('Progress');

  barLabel.hidden = false;
  ringLabel.style.removeProperty('display');
  barLabel.removeAttribute('aria-label');
  ringLabel.removeAttribute('aria-label');
  barLabel.textContent = 'Excluded bar text ';
  ringLabel.textContent = 'Excluded ring text ';
  const visibleBarChild = barWrapper.ownerDocument.createElement('span');
  visibleBarChild.style.visibility = 'visible';
  visibleBarChild.textContent = 'Exposed upload label';
  const visibleRingChild = ringWrapper.ownerDocument.createElement('span');
  visibleRingChild.style.visibility = 'visible';
  visibleRingChild.textContent = 'Exposed sync label';
  barLabel.append(visibleBarChild);
  ringLabel.append(visibleRingChild);
  barLabel.style.visibility = 'hidden';
  ringLabel.style.visibility = 'hidden';
  // Let the observer enqueue its owner-realm post-cascade refresh, then drain that frame and timer.
  await Promise.resolve();
  await new Promise<void>((resolve) => requestAnimationFrame(() => resolve()));
  await nextFrame();
  await Promise.all([bar.updateComplete, ring.updateComplete]);
  expect(barRole.getAttribute('aria-label')).to.equal('Exposed upload label');
  expect(ringRole.getAttribute('aria-label')).to.equal('Exposed sync label');

  barLabel.setAttribute('aria-hidden', 'true');
  ringLabel.setAttribute('aria-hidden', ' TRUE ');
  await Promise.resolve();
  await Promise.all([bar.updateComplete, ring.updateComplete]);
  expect(barRole.getAttribute('aria-label')).to.equal('Progress');
  expect(ringRole.getAttribute('aria-label')).to.equal('Progress');

  const barReplacement = barWrapper.ownerDocument.createElement('span');
  barReplacement.textContent = 'Uploading invoices';
  const ringReplacement = ringWrapper.ownerDocument.createElement('span');
  ringReplacement.textContent = 'Syncing invoices';
  const barReassigned = oneEvent(bar.querySelector('slot')!, 'slotchange');
  const ringReassigned = oneEvent(ring.querySelector('slot')!, 'slotchange');
  barLabel.replaceWith(barReplacement);
  ringLabel.replaceWith(ringReplacement);
  await Promise.all([barReassigned, ringReassigned]);
  await Promise.all([bar.updateComplete, ring.updateComplete]);
  expect(barRole.getAttribute('aria-label')).to.equal('Uploading invoices');
  expect(ringRole.getAttribute('aria-label')).to.equal('Syncing invoices');
});

it('preserves an explicitly empty host aria-label on both progress roles', async () => {
  const bar = (await fixture(html`
    <lr-progress-bar aria-label="">Upload files</lr-progress-bar>
  `)) as LyraProgressBar;
  const ring = (await fixture(html`
    <lr-progress-ring aria-label="">Sync files</lr-progress-ring>
  `)) as LyraProgressRing;
  await Promise.all([bar.updateComplete, ring.updateComplete]);
  expect(bar.shadowRoot!.querySelector('[role="progressbar"]')!.getAttribute('aria-label')).to.equal('');
  expect(ring.shadowRoot!.querySelector('[role="progressbar"]')!.getAttribute('aria-label')).to.equal('');
});

it('constructs progress label observers in the adopted owner realm', async () => {
  const frame = document.createElement('iframe');
  document.body.append(frame);
  const frameWindow = frame.contentWindow as Window & typeof globalThis;
  const frameDocument = frame.contentDocument!;
  const observerDescriptor = Object.getOwnPropertyDescriptor(frameWindow, 'MutationObserver');
  const NativeMutationObserver = frameWindow.MutationObserver;
  let constructions = 0;
  const observedLabels = new Set<Node>();
  class TrackingMutationObserver extends NativeMutationObserver {
    constructor(callback: MutationCallback) {
      super(callback);
      constructions += 1;
    }
    override observe(target: Node, options?: MutationObserverInit): void {
      if ((target === bar || target === ring) && options?.characterData && options.subtree) observedLabels.add(target);
      super.observe(target, options);
    }
  }
  Object.defineProperty(frameWindow, 'MutationObserver', {
    configurable: true,
    value: TrackingMutationObserver,
  });

  const bar = (await fixture(html`<lr-progress-bar>Upload</lr-progress-bar>`)) as LyraProgressBar;
  const ring = (await fixture(html`<lr-progress-ring>Sync</lr-progress-ring>`)) as LyraProgressRing;
  bar.remove();
  ring.remove();
  try {
    frameDocument.body.append(frameDocument.adoptNode(bar), frameDocument.adoptNode(ring));
    await Promise.all([bar.updateComplete, ring.updateComplete]);
    expect(
      constructions,
      'both components construct label observers in the adopted realm',
    ).to.be.at.least(2);
    expect(observedLabels.size, 'both adopted label subtrees are observed').to.equal(2);
    bar.textContent = 'Adopted upload';
    ring.textContent = 'Adopted sync';
    await waitUntil(() => bar.shadowRoot?.querySelector('[role="progressbar"]')?.getAttribute('aria-label') === 'Adopted upload');
    await waitUntil(() => ring.shadowRoot?.querySelector('[role="progressbar"]')?.getAttribute('aria-label') === 'Adopted sync');
  } finally {
    bar.remove();
    ring.remove();
    if (observerDescriptor) {
      Object.defineProperty(frameWindow, 'MutationObserver', observerDescriptor);
    } else {
      Reflect.deleteProperty(frameWindow, 'MutationObserver');
    }
    frame.remove();
  }
});

it('refreshes the cached ring label after it changes while disconnected', async () => {
  const el = (await fixture(html`<lr-progress-ring>Syncing files</lr-progress-ring>`)) as LyraProgressRing;
  el.remove();
  el.textContent = 'Syncing reports';
  document.body.append(el);
  try {
    await el.updateComplete;
    expect(el.shadowRoot?.querySelector('[role="progressbar"]')?.getAttribute('aria-label')).to.equal(
      'Syncing reports',
    );
  } finally {
    el.remove();
  }
});

it('applies --lr-progress-height to the track', async () => {
  const el = (await fixture(
    html`<lr-progress-bar style="--lr-progress-height: 10px"></lr-progress-bar>`,
  )) as LyraProgressBar;
  const track = el.shadowRoot!.querySelector('[part="track"]') as HTMLElement;
  expect(getComputedStyle(track).blockSize).to.equal('10px');
});

it('keeps the track at the pre-existing 1rem height when size is left unset (regression: size tier addition)', async () => {
  const el = (await fixture(html`<lr-progress-bar></lr-progress-bar>`)) as LyraProgressBar;
  expect(el.size, 'size defaults to the pre-existing m tier without markup authoring it').to.equal('m');
  const track = el.shadowRoot!.querySelector('[part="track"]') as HTMLElement;
  const remPx = parseFloat(getComputedStyle(document.documentElement).fontSize);
  expect(getComputedStyle(track).blockSize).to.equal(`${remPx}px`);
});

describe('track size ladder', () => {
  const trackBlockSize = async (size?: string): Promise<number> => {
    const el = (await fixture(
      size == null
        ? html`<lr-progress-bar></lr-progress-bar>`
        : html`<lr-progress-bar size=${size}></lr-progress-bar>`,
    )) as LyraProgressBar;
    await el.updateComplete;
    const track = el.shadowRoot!.querySelector('[part="track"]') as HTMLElement;
    return Number.parseFloat(getComputedStyle(track).blockSize);
  };

  it('defaults size to m and reflects every assignment onto the host attribute', async () => {
    const el = (await fixture(html`<lr-progress-bar></lr-progress-bar>`)) as LyraProgressBar;
    expect(el.size).to.equal('m');
    expect(el.getAttribute('size')).to.equal('m');
    el.size = 'xl';
    await el.updateComplete;
    expect(el.getAttribute('size')).to.equal('xl');
  });

  it('steps the track thickness across the shared six-step ladder, in both spellings, with the unset default on m', async () => {
    const remPx = parseFloat(getComputedStyle(document.documentElement).fontSize);
    const expectFor = async (size: string | undefined, rem: number): Promise<void> => {
      expect(await trackBlockSize(size), `size=${String(size)}`).to.be.closeTo(rem * remPx, 0.5);
    };
    await expectFor(undefined, 1);
    await expectFor('2xs', 0.25);
    await expectFor('xs', 0.375);
    await expectFor('s', 0.625);
    await expectFor('small', 0.625);
    await expectFor('m', 1);
    await expectFor('medium', 1);
    await expectFor('l', 1.25);
    await expectFor('large', 1.25);
    await expectFor('xl', 1.5);
  });
});

it('keeps the ring at the pre-existing 2.5rem diameter when size is left unset (regression: size tier addition)', async () => {
  const el = (await fixture(html`<lr-progress-ring></lr-progress-ring>`)) as LyraProgressRing;
  expect(el.size, 'size defaults to the pre-existing m tier without markup authoring it').to.equal('m');
  const base = el.shadowRoot!.querySelector('[part~="base"]') as HTMLElement;
  const remPx = parseFloat(getComputedStyle(document.documentElement).fontSize);
  expect(getComputedStyle(base).inlineSize).to.equal(`${2.5 * remPx}px`);
});

describe('ring diameter size ladder', () => {
  const ringDiameter = async (size?: string): Promise<number> => {
    const el = (await fixture(
      size == null
        ? html`<lr-progress-ring></lr-progress-ring>`
        : html`<lr-progress-ring size=${size}></lr-progress-ring>`,
    )) as LyraProgressRing;
    await el.updateComplete;
    const base = el.shadowRoot!.querySelector('[part~="base"]') as HTMLElement;
    return Number.parseFloat(getComputedStyle(base).inlineSize);
  };

  it('defaults size to m and reflects every assignment onto the host attribute', async () => {
    const el = (await fixture(html`<lr-progress-ring></lr-progress-ring>`)) as LyraProgressRing;
    expect(el.size).to.equal('m');
    expect(el.getAttribute('size')).to.equal('m');
    el.size = 'xl';
    await el.updateComplete;
    expect(el.getAttribute('size')).to.equal('xl');
  });

  it('steps the diameter across the shared six-step ladder, in both spellings, with the unset default on m', async () => {
    const remPx = parseFloat(getComputedStyle(document.documentElement).fontSize);
    const expectFor = async (size: string | undefined, rem: number): Promise<void> => {
      expect(await ringDiameter(size), `size=${String(size)}`).to.be.closeTo(rem * remPx, 0.5);
    };
    await expectFor(undefined, 2.5);
    await expectFor('2xs', 1.25);
    await expectFor('xs', 1.75);
    await expectFor('s', 2.25);
    await expectFor('small', 2.25);
    await expectFor('m', 2.5);
    await expectFor('medium', 2.5);
    await expectFor('l', 3);
    await expectFor('large', 3);
    await expectFor('xl', 3.5);
  });

  it('still lets an explicit --lr-progress-ring-size (or the upstream --size alias) win over every tier', async () => {
    const el = (await fixture(
      html`<lr-progress-ring size="xl" style="--lr-progress-ring-size: 20px"></lr-progress-ring>`,
    )) as LyraProgressRing;
    const base = el.shadowRoot!.querySelector('[part~="base"]') as HTMLElement;
    expect(getComputedStyle(base).inlineSize).to.equal('20px');

    const upstream = (await fixture(
      html`<lr-progress-ring size="2xs" style="--size: 30px"></lr-progress-ring>`,
    )) as LyraProgressRing;
    const upstreamBase = upstream.shadowRoot!.querySelector('[part~="base"]') as HTMLElement;
    expect(getComputedStyle(upstreamBase).inlineSize).to.equal('30px');
  });
});

it('omits aria-valuenow for indeterminate progress', async () => {
  const el = (await fixture(html`<lr-progress-bar indeterminate></lr-progress-bar>`)) as LyraProgressBar;
  const base = el.shadowRoot!.querySelector('[part~="base"]') as HTMLElement;
  expect(base.hasAttribute('aria-valuenow')).to.be.false;
});

it('keeps an indeterminate bar and ring distinct from a determinate value when motion is off', async () => {
  const still = '--_lr-motion-animation: none';
  const bar = (await fixture(html`<lr-progress-bar indeterminate style=${still}></lr-progress-bar>`)) as LyraProgressBar;
  const fixed = (await fixture(html`<lr-progress-bar value="40"></lr-progress-bar>`)) as LyraProgressBar;
  const fill = (el: LyraProgressBar): { ratio: number; opacity: string } => {
    const indicator = el.shadowRoot!.querySelector('[part="indicator"]') as HTMLElement;
    const track = el.shadowRoot!.querySelector('[part="track"]') as HTMLElement;
    return {
      ratio: Math.round((indicator.getBoundingClientRect().width / track.getBoundingClientRect().width) * 100),
      opacity: getComputedStyle(indicator).opacity,
    };
  };
  expect(fill(fixed)).to.deep.equal({ ratio: 40, opacity: '1' });
  expect(fill(bar).ratio).to.equal(100);
  expect(Number(fill(bar).opacity)).to.be.lessThan(1);
  if (!matchMedia('(prefers-reduced-motion: reduce)').matches) {
    const moving = (await fixture(html`<lr-progress-bar indeterminate></lr-progress-bar>`)) as LyraProgressBar;
    expect(fill(moving)).to.deep.equal({ ratio: 40, opacity: '1' });
  }

  const ring = (await fixture(html`<lr-progress-ring indeterminate style=${still}></lr-progress-ring>`)) as LyraProgressRing;
  const indicator = ring.shadowRoot!.querySelector('[part="indicator"]') as HTMLElement;
  expect(getComputedStyle(indicator).strokeDasharray).to.equal('none');
  expect(Number(getComputedStyle(indicator).opacity)).to.be.lessThan(1);
});

it('falls back to the brand variant for an unsupported value, like the other tone-bearing components', async () => {
  const paint = (el: HTMLElement): string =>
    getComputedStyle(el.shadowRoot!.querySelector('[part="indicator"]')!).backgroundColor;
  const brand = (await fixture(html`<lr-progress-bar variant="brand" value="50"></lr-progress-bar>`)) as LyraProgressBar;
  const bar = (await fixture(html`<lr-progress-bar variant="loud" value="50"></lr-progress-bar>`)) as LyraProgressBar;
  const ring = (await fixture(html`<lr-progress-ring variant="loud" value="50"></lr-progress-ring>`)) as LyraProgressRing;
  expect(bar.variant).to.equal('brand');
  expect(bar.getAttribute('variant')).to.equal('brand');
  expect(ring.getAttribute('variant')).to.equal('brand');
  expect(paint(bar)).to.equal(paint(brand));
  bar.variant = 'primary' as LyraProgressBar['variant'];
  await bar.updateComplete;
  expect(bar.getAttribute('variant')).to.equal('primary');
});

it('mirrors the indeterminate bar sweep under dir="rtl" with reversed keyframes', async () => {
  const ltr = (await fixture(html`<lr-progress-bar indeterminate></lr-progress-bar>`)) as LyraProgressBar;
  const ltrIndicator = ltr.shadowRoot!.querySelector('[part="indicator"]') as HTMLElement;
  expect(getComputedStyle(ltrIndicator).animationName).to.equal('lr-progress-slide');

  // translateX keyframes are physical, so the RTL sweep needs its own mirrored keyframes to
  // travel end-to-start (the indicator's static position is right-anchored under RTL).
  const rtl = (await fixture(
    html`<lr-progress-bar indeterminate dir="rtl"></lr-progress-bar>`,
  )) as LyraProgressBar;
  const rtlIndicator = rtl.shadowRoot!.querySelector('[part="indicator"]') as HTMLElement;
  expect(getComputedStyle(rtlIndicator).animationName).to.equal('lr-progress-slide-rtl');
});

it('anchors the determinate fill to the inline-start edge, mirroring under dir="rtl"', async () => {
  const wrapper = (await fixture(
    html`<div dir="rtl" style="inline-size:200px"><lr-progress-bar value="25"></lr-progress-bar></div>`,
  )) as HTMLDivElement;
  const bar = wrapper.querySelector('lr-progress-bar') as LyraProgressBar;
  await bar.updateComplete;
  const track = bar.shadowRoot!.querySelector('[part="track"]') as HTMLElement;
  const indicator = bar.shadowRoot!.querySelector('[part="indicator"]') as HTMLElement;
  // The determinate indicator is a plain block box sized by inline-size, so it lines up with
  // the track's physical right edge under RTL with no extra CSS.
  expect(
    Math.abs(indicator.getBoundingClientRect().right - track.getBoundingClientRect().right),
  ).to.be.lessThan(1);
  expect(indicator.getBoundingClientRect().width).to.be.closeTo(track.getBoundingClientRect().width * 0.25, 1);
});

it('renders an accessible progress ring', async () => {
  const el = await fixture(html`<lr-progress-ring value="40"></lr-progress-ring>`);
  await expect(el).to.be.accessible();
});

it('guards against a non-finite or non-positive max (would otherwise divide by zero / render aria-valuemax="NaN")', async () => {
  const nanMax = (await fixture(html`<lr-progress-bar max="abc" value="25"></lr-progress-bar>`)) as LyraProgressBar;
  const nanBase = nanMax.shadowRoot!.querySelector('[part~="base"]') as HTMLElement;
  expect(nanBase.getAttribute('aria-valuemax')).to.equal('100');
  expect(nanBase.querySelector('[part="indicator"]')?.getAttribute('style')).to.not.contain('NaN');

  const zeroMax = (await fixture(html`<lr-progress-bar max="0" value="25"></lr-progress-bar>`)) as LyraProgressBar;
  const zeroBase = zeroMax.shadowRoot!.querySelector('[part~="base"]') as HTMLElement;
  expect(zeroBase.getAttribute('aria-valuemax')).to.equal('100');

  const ring = await fixture(html`<lr-progress-ring max="-10" value="25"></lr-progress-ring>`);
  expect(ring.shadowRoot!.querySelector('[part~="base"]')!.getAttribute('aria-valuemax')).to.equal('100');
});

it('clamps an out-of-range or non-finite value to [0, max] for progress-bar and progress-ring', async () => {
  const negative = (await fixture(html`<lr-progress-bar value="-10" max="50"></lr-progress-bar>`)) as LyraProgressBar;
  expect(negative.shadowRoot!.querySelector('[part~="base"]')!.getAttribute('aria-valuenow')).to.equal('0');

  const over = (await fixture(html`<lr-progress-bar value="9999" max="50"></lr-progress-bar>`)) as LyraProgressBar;
  expect(over.shadowRoot!.querySelector('[part~="base"]')!.getAttribute('aria-valuenow')).to.equal('50');

  const nan = (await fixture(html`<lr-progress-bar max="50"></lr-progress-bar>`)) as LyraProgressBar;
  nan.value = NaN;
  await nan.updateComplete;
  expect(nan.shadowRoot!.querySelector('[part~="base"]')!.getAttribute('aria-valuenow')).to.equal('0');
  expect(nan.shadowRoot!.querySelector('[part="indicator"]')?.getAttribute('style')).to.not.contain('NaN');

  const ring = await fixture(html`<lr-progress-ring value="9999" max="50"></lr-progress-ring>`);
  expect(ring.shadowRoot!.querySelector('[part~="base"]')!.getAttribute('aria-valuenow')).to.equal('50');
});

// The bar and the ring publish the same value/max/label contract from one shared module
// (./progress-shared.ts). This walks the adversarial inputs across both at once, so a future
// divergence between the two components fails here rather than in a consumer's screen reader.
it('normalizes value/max and resolves the accessible name identically for the bar and the ring', async () => {
  const cases: { value: string; max: string; valuenow: string; valuemax: string }[] = [
    { value: '25', max: 'abc', valuenow: '25', valuemax: '100' },
    { value: '25', max: '0', valuenow: '25', valuemax: '100' },
    { value: '25', max: '-10', valuenow: '25', valuemax: '100' },
    { value: '-10', max: '50', valuenow: '0', valuemax: '50' },
    { value: '9999', max: '50', valuenow: '50', valuemax: '50' },
  ];
  for (const { value, max, valuenow, valuemax } of cases) {
    const wrapper = await fixture(html`<div>
      <lr-progress-bar value=${value} max=${max}></lr-progress-bar>
      <lr-progress-ring value=${value} max=${max}></lr-progress-ring>
    </div>`);
    const roles = [...wrapper.querySelectorAll('lr-progress-bar, lr-progress-ring')].map(
      (element) => element.shadowRoot!.querySelector('[part~="base"]') as HTMLElement,
    );
    const label = `value=${value} max=${max}`;
    expect(roles.map((role) => role.getAttribute('aria-valuenow')), label).to.deep.equal([
      valuenow,
      valuenow,
    ]);
    expect(roles.map((role) => role.getAttribute('aria-valuemax')), label).to.deep.equal([
      valuemax,
      valuemax,
    ]);
    expect(roles.map((role) => role.getAttribute('aria-valuetext')), label).to.deep.equal([
      roles[0]!.getAttribute('aria-valuetext'),
      roles[0]!.getAttribute('aria-valuetext'),
    ]);
  }

  // Naming precedence: host aria-label (presence-based) > label > visible text > localized.
  const named = await fixture(html`<div>
    <lr-progress-bar label="Mapped"></lr-progress-bar>
    <lr-progress-ring label="Mapped"></lr-progress-ring>
  </div>`);
  const namedRoles = [...named.querySelectorAll('lr-progress-bar, lr-progress-ring')];
  await Promise.all(
    namedRoles.map((element) => (element as LyraProgressBar | LyraProgressRing).updateComplete),
  );
  const names = (): (string | null)[] =>
    namedRoles.map(
      (element) =>
        element.shadowRoot!.querySelector('[part~="base"]')!.getAttribute('aria-label'),
    );
  expect(names()).to.deep.equal(['Mapped', 'Mapped']);

  for (const element of namedRoles) {
    element.removeAttribute('label');
    (element as LyraProgressBar | LyraProgressRing).label = '';
    await (element as LyraProgressBar | LyraProgressRing).updateComplete;
  }
  expect(names()).to.deep.equal(['Progress', 'Progress']);

  for (const element of namedRoles) {
    element.setAttribute('aria-label', '');
    await (element as LyraProgressBar | LyraProgressRing).updateComplete;
  }
  expect(names()).to.deep.equal(['', '']);
});

it('spins the indeterminate ring indicator and disables the animation under prefers-reduced-motion', async () => {
  const el = await fixture(html`<lr-progress-ring indeterminate></lr-progress-ring>`);
  const indicator = el.shadowRoot!.querySelector('[part="indicator"]') as HTMLElement;
  if (matchMedia('(prefers-reduced-motion: reduce)').matches) {
    expect(getComputedStyle(indicator).animationName).to.equal('none');
    return;
  }
  expect(getComputedStyle(indicator).animationName).to.equal('lr-progress-ring-spin');
  const reducedRule = el.shadowRoot!.adoptedStyleSheets
    .flatMap((sheet) => [...sheet.cssRules])
    .find(
      (rule): rule is CSSMediaRule =>
        rule instanceof CSSMediaRule &&
        rule.conditionText === '(prefers-reduced-motion: reduce)' &&
        [...rule.cssRules].some(
          (nested) =>
            nested instanceof CSSStyleRule &&
            nested.selectorText.includes('indicator') &&
            nested.style.getPropertyPriority('animation') === 'important',
        ),
    );
  expect(reducedRule).to.exist;
  const originalCondition = reducedRule!.media.mediaText;
  try {
    reducedRule!.media.mediaText = 'all';
    await new Promise<void>((resolve) => requestAnimationFrame(() => resolve()));
    expect(getComputedStyle(indicator).animationName).to.equal('none');
  } finally {
    reducedRule!.media.mediaText = originalCondition;
  }
});

it('inherits the shared ambient timing token for indeterminate bar and ring motion', async () => {
  const bar = await fixture(
    html`<lr-progress-bar indeterminate style="--lr-transition-ambient: 3s linear"></lr-progress-bar>`,
  );
  const barIndicator = bar.shadowRoot!.querySelector('[part="indicator"]') as HTMLElement;
  expect(getComputedStyle(barIndicator).animationDuration).to.equal('3s');
  expect(getComputedStyle(barIndicator).animationTimingFunction).to.equal('linear');

  const ring = await fixture(
    html`<lr-progress-ring indeterminate style="--lr-transition-ambient: 2.5s linear"></lr-progress-ring>`,
  );
  const ringIndicator = ring.shadowRoot!.querySelector('[part="indicator"]') as HTMLElement;
  expect(getComputedStyle(ringIndicator).animationDuration).to.equal('2.5s');
  expect(getComputedStyle(ringIndicator).animationTimingFunction).to.equal('linear');
});

it('names an unslotted ring from the localized fallback, not from its own percent text', async () => {
  const el = (await fixture(html`<lr-progress-ring value="40"></lr-progress-ring>`)) as LyraProgressRing;
  await el.updateComplete;
  const bar = el.shadowRoot!.querySelector('[role="progressbar"]') as HTMLElement;
  // The slot's fallback content is the formatted percent. assignedNodes({flatten:true}) returns
  // fallback children when nothing is assigned, so an unguarded read would name the control "40%"
  // and make the localized name (and any registerLyraLocale override) unreachable.
  expect(bar.getAttribute('aria-label')).to.equal('Progress');

  const overridden = (await fixture(html`
    <lr-progress-ring value="40" .strings=${{ progress: 'Chargement' }}></lr-progress-ring>
  `)) as LyraProgressRing;
  await overridden.updateComplete;
  expect(
    overridden.shadowRoot!.querySelector('[role="progressbar"]')!.getAttribute('aria-label'),
    'a locale override must still reach the name',
  ).to.equal('Chargement');
});

it('still lets genuinely slotted content name the ring', async () => {
  const el = (await fixture(html`<lr-progress-ring value="40">Uploading</lr-progress-ring>`)) as LyraProgressRing;
  await el.updateComplete;
  expect(el.shadowRoot!.querySelector('[role="progressbar"]')!.getAttribute('aria-label')).to.contain('Uploading');
});

it('bounds style resolution for adversarially deep slotted progress labels', async () => {
  const el = (await fixture(html`<lr-progress-bar></lr-progress-bar>`)) as LyraProgressBar;
  let parent: HTMLElement = el;
  for (let index = 0; index < 1200; index++) {
    const child = document.createElement('span');
    parent.append(child);
    parent = child;
  }
  parent.textContent = 'Unbounded tail';

  const ownerWindow = el.ownerDocument.defaultView!;
  const original = ownerWindow.getComputedStyle;
  let styleReads = 0;
  ownerWindow.getComputedStyle = ((element: Element, pseudo?: string | null) => {
    styleReads++;
    return original.call(ownerWindow, element, pseudo);
  }) as typeof ownerWindow.getComputedStyle;
  try {
    expect(() =>
      (el as unknown as { computeVisibleLabelText(): string }).computeVisibleLabelText(),
    ).to.not.throw();
    expect(styleReads, 'one label extraction has a fixed descendant budget').to.be.at.most(600);
  } finally {
    ownerWindow.getComputedStyle = original;
  }
});

/**
 * Regression: a label projected from slotted content must not depend on whether the component
 * currently sits inside a rendered container.
 */
describe('lr-progress-bar name inside a hidden container', () => {
  it('names the bar from an element-wrapped label', async () => {
    const el = await fixture<HTMLElement>(html`
      <div style="visibility: hidden">
        <lr-progress-bar><span>Wrapped Progress</span></lr-progress-bar>
      </div>
    `);
    await nextFrame();
    await nextFrame();

    const name = el
      .querySelector('lr-progress-bar')!
      .shadowRoot?.querySelector('[part~="progress-bar"]')
      ?.getAttribute('aria-label');
    expect(name).to.equal('Wrapped Progress');
  });
});

it('reads lr-progress-ring track/indicator stroke width from its own --lr-theme-progress-ring-track-width input, not a raw literal (regression: theming purpose)', async () => {
  const defaultRing = (await fixture(
    html`<lr-progress-ring value="50"></lr-progress-ring>`
  )) as LyraProgressRing;
  const defaultTrack = defaultRing.shadowRoot!.querySelector<SVGCircleElement>('[part="track"]')!;
  // Retuning the dedicated theme input must not change the default rendering when the consumer
  // never opts in.
  expect(getComputedStyle(defaultTrack).strokeWidth).to.equal('4px');

  const retunedRing = (await fixture(
    html`<lr-progress-ring
      value="50"
      style="--lr-theme-progress-ring-track-width: 11px;"
    ></lr-progress-ring>`
  )) as LyraProgressRing;
  const track = retunedRing.shadowRoot!.querySelector<SVGCircleElement>('[part="track"]')!;
  const indicator = retunedRing.shadowRoot!.querySelector<SVGCircleElement>('[part="indicator"]')!;
  expect(getComputedStyle(track).strokeWidth).to.equal('11px');
  expect(getComputedStyle(indicator).strokeWidth).to.equal('11px');
});

// --lr-theme-progress-ring-track-width is opt-in, matching the --lr-theme-scrollbar-width/-gutter
// hooks (CI.scrollbar-theme-bridge): importing theme.css must not itself introduce a global default
// that overrides the ring's own literal fallback. This is the exact regression this task fixes --
// theme.css unconditionally declares --lr-theme-border-width-thick: 3px for the widely-shared
// --lr-border-width-thick alias, and the ring used to bridge that same shared input directly, so a
// consumer who imported theme.css and set no override at all got a 3px ring stroke instead of the
// documented 4px.
let progressRingThemeSheetPromise: Promise<CSSStyleSheet> | undefined;

function loadProgressRingThemeSheet(): Promise<CSSStyleSheet> {
  progressRingThemeSheetPromise ??= fetch(new URL('../../../theme.css', import.meta.url))
    .then((response) => response.text())
    .then((text) => {
      const sheet = new CSSStyleSheet();
      sheet.replaceSync(text);
      return sheet;
    });
  return progressRingThemeSheetPromise;
}

async function withProgressRingThemeCss<T>(run: () => Promise<T>): Promise<T> {
  const sheet = await loadProgressRingThemeSheet();
  document.adoptedStyleSheets = [...document.adoptedStyleSheets, sheet];
  try {
    return await run();
  } finally {
    document.adoptedStyleSheets = document.adoptedStyleSheets.filter((adopted) => adopted !== sheet);
  }
}

it('leaves the lr-progress-ring track/indicator stroke width at its own 4px default when theme.css is imported with no ancestor override', async () => {
  await withProgressRingThemeCss(async () => {
    const el = (await fixture(
      html`<lr-progress-ring value="50"></lr-progress-ring>`
    )) as LyraProgressRing;
    const track = el.shadowRoot!.querySelector<SVGCircleElement>('[part="track"]')!;
    const indicator = el.shadowRoot!.querySelector<SVGCircleElement>('[part="indicator"]')!;
    expect(getComputedStyle(track).strokeWidth).to.equal('4px');
    expect(getComputedStyle(indicator).strokeWidth).to.equal('4px');
  });
});

it('still lets a --lr-theme-progress-ring-track-width ancestor override retune the ring with theme.css imported', async () => {
  await withProgressRingThemeCss(async () => {
    const wrapper = await fixture<HTMLElement>(html`
      <div style="--lr-theme-progress-ring-track-width: 11px;">
        <lr-progress-ring value="50"></lr-progress-ring>
      </div>
    `);
    const el = wrapper.querySelector('lr-progress-ring') as LyraProgressRing;
    const track = el.shadowRoot!.querySelector<SVGCircleElement>('[part="track"]')!;
    const indicator = el.shadowRoot!.querySelector<SVGCircleElement>('[part="indicator"]')!;
    expect(getComputedStyle(track).strokeWidth).to.equal('11px');
    expect(getComputedStyle(indicator).strokeWidth).to.equal('11px');
  });
});

for (const tag of ['lr-progress-bar', 'lr-progress-ring'] as const) {
  describe(`${tag} retired show-value alias`, () => {
    const mount = async (markup: string): Promise<LyraProgressBar | LyraProgressRing> => {
      const host = await fixture<HTMLDivElement>(html`<div></div>`);
      host.innerHTML = markup;
      const el = host.firstElementChild as LyraProgressBar | LyraProgressRing;
      await el.updateComplete;
      return el;
    };

    it('renders the canonical with-value and defaults to hidden', async () => {
      const el = await mount(`<${tag} value="40" with-value></${tag}>`);
      expect(el.withValue).to.be.true;
      const bare = await mount(`<${tag} value="40"></${tag}>`);
      expect(bare.withValue).to.be.false;
    });

  });

  describe(`${tag} retired accessible-label attribute`, () => {
    const mount = async (markup: string): Promise<LyraProgressBar | LyraProgressRing> => {
      const host = await fixture<HTMLDivElement>(html`<div></div>`);
      host.innerHTML = markup;
      const el = host.firstElementChild as LyraProgressBar | LyraProgressRing;
      await el.updateComplete;
      return el;
    };
    const name = (el: Element): string | null =>
      el.shadowRoot!.querySelector('[role="progressbar"]')!.getAttribute('aria-label');

    it('names the progressbar through the host aria-label', async () => {
      const el = await mount(`<${tag} value="25" aria-label="Sync progress"></${tag}>`);
      expect(name(el)).to.equal('Sync progress');
      el.setAttribute('aria-label', 'Upload progress');
      await el.updateComplete;
      expect(name(el)).to.equal('Upload progress');
      await expect(el).to.be.accessible();
    });

    it('ignores accessible-label and keeps the localized progress name', async () => {
      let el!: LyraProgressBar | LyraProgressRing;
      el = await mount(`<${tag} value="25" accessible-label="Sync progress"></${tag}>`);
      await mount(`<${tag} value="25" accessible-label="Other"></${tag}>`);
      expect(name(el)).to.equal('Progress');
    });

    it('lets the host aria-label win over accessible-label, with the localized fallback after removal', async () => {
      const el = await mount(`<${tag} value="25" accessible-label="Alias" aria-label="Host"></${tag}>`);
      expect(name(el)).to.equal('Host');
      el.removeAttribute('aria-label');
      await el.updateComplete;
      expect(name(el)).to.equal('Progress');
      el.removeAttribute('accessible-label');
      await el.updateComplete;
      expect(name(el)).to.equal('Progress');
    });

  });
}

describe('shared progress surface', () => {
  it('exposes indicator and indicatorOffset on both the bar and the ring', async () => {
    const bar = await fixture<LyraProgressBar>(html`<lr-progress-bar value="25"></lr-progress-bar>`);
    expect(bar.indicator?.getAttribute('part')).to.equal('indicator');
    expect(bar.indicatorOffset).to.equal(75);
    bar.indeterminate = true;
    await bar.updateComplete;
    expect(bar.indicatorOffset).to.equal(65);
    const ring = await fixture<LyraProgressRing>(html`<lr-progress-ring value="25"></lr-progress-ring>`);
    expect(ring.indicator?.getAttribute('part')).to.equal('indicator');
    expect(ring.indicatorOffset).to.be.closeTo(2 * Math.PI * 42 * 0.75, 1e-9);
  });
});

it('paints a neutral bar and ring indicator in the quiet text grey, not the brand-tied loud tier', async () => {
  const wrapper = await fixture<HTMLElement>(html`<div>
    <lr-progress-bar value="50"></lr-progress-bar><lr-progress-bar variant="neutral" value="50"></lr-progress-bar>
    <lr-progress-ring value="50"></lr-progress-ring><lr-progress-ring variant="neutral" value="50"></lr-progress-ring>
    <span style="color: var(--lr-color-text-quiet)"></span>
  </div>`);
  const grey = getComputedStyle(wrapper.querySelector('span')!).color;
  const [brandBar, neutralBar] = [...wrapper.querySelectorAll<LyraProgressBar>('lr-progress-bar')];
  const [brandRing, neutralRing] = [...wrapper.querySelectorAll<LyraProgressRing>('lr-progress-ring')];
  const indicator = (el: Element) => getComputedStyle(el.shadowRoot!.querySelector('[part="indicator"]')!);
  expect([indicator(neutralBar!).backgroundColor, indicator(neutralRing!).stroke]).to.deep.equal([grey, grey]);
  expect(indicator(brandBar!).backgroundColor).to.not.equal(grey);
  expect(indicator(brandRing!).stroke).to.not.equal(grey);
});

it('renders the determinate indicator width without inline style attribute writes (style-src CSP)', async () => {
  let bar!: LyraProgressBar;
  const writes = await recordInlineStyleWrites(async () => {
    bar = await fixture<LyraProgressBar>(html`<lr-progress-bar value="25"></lr-progress-bar>`);
    await bar.updateComplete;
    bar.value = 60;
    await bar.updateComplete;
  });
  expect(writes).to.deep.equal([]);
  const indicator = bar.shadowRoot!.querySelector<HTMLElement>('[part="indicator"]')!;
  expect(indicator.style.inlineSize).to.equal('60%');
});

it('fits long center labels inside the opening at small sizes', async () => {
  const el = await fixture<LyraProgressRing>(html`<lr-progress-ring size="2xs">Importing records</lr-progress-ring>`);
  const label = el.shadowRoot!.querySelector<HTMLElement>('[part="label"]')!;
  const diameter = el.getBoundingClientRect().width;
  expect(label.clientWidth).to.be.lessThan(diameter * 0.8);
  expect(label.scrollWidth).to.be.above(label.clientWidth);
  expect(getComputedStyle(label).textOverflow).to.equal('ellipsis');
  const compact = parseFloat(getComputedStyle(label).fontSize);
  el.size = 'xl';
  await el.updateComplete;
  expect(parseFloat(getComputedStyle(label).fontSize)).to.be.above(compact);
});

it('collapses custom progress-ring indicator transition durations under data-lr-motion="reduce"', async () => {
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
        <lr-progress-ring
          id="canonical"
          value="50"
          style="--lr-progress-ring-indicator-transition-duration: 2s"
        ></lr-progress-ring>
        <lr-progress-ring
          id="aliased"
          value="50"
          style="--indicator-transition-duration: 1.5s"
        ></lr-progress-ring>
      </div>
    `);
    const canonical = scope.querySelector<LyraProgressRing>('#canonical')!.indicator!;
    const aliased = scope.querySelector<LyraProgressRing>('#aliased')!.indicator!;

    expect(Number.parseFloat(getComputedStyle(canonical).transitionDuration)).to.be.below(0.001);
    expect(Number.parseFloat(getComputedStyle(aliased).transitionDuration)).to.be.below(0.001);

    scope.setAttribute('data-lr-motion', 'system');
    expect(Number.parseFloat(getComputedStyle(canonical).transitionDuration)).to.be.closeTo(2, 0.01);
    expect(Number.parseFloat(getComputedStyle(aliased).transitionDuration)).to.be.closeTo(1.5, 0.01);
  } finally {
    document.adoptedStyleSheets = previousSheets;
    await setReducedMotion('no-preference');
  }
});
