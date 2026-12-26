import { expect, fixture, html, oneEvent } from '@open-wc/testing';
import { ANNOUNCEMENT_SINK_ATTRIBUTE } from '../../../internal/announcer.js';
import { captureDeprecationWarnings, expectDeprecatedUsage } from '../../../../test/expected-deprecations.js';
import { renderedTemplateWhitespace } from '../../../../test/rendered-whitespace.js';
import {
  enterForcedColors,
  setColorScheme,
  setForcedColors,
  setReducedMotion,
} from '../../../../test/wtr-media.js';
import '../../lr-barcode.js';
import {
  LyraBarcode,
  type BarcodeFormat,
  type LyraBarcodeErrorEventDetail,
} from '../../lr-barcode.js';

// `displayValue` is the deprecated inverse of `withoutValueText`.
expectDeprecatedUsage('lr-barcode', 'property', 'displayValue');

function assertiveAnnouncements(): string[] {
  const sink = document.querySelector<HTMLElement>(
    `[${ANNOUNCEMENT_SINK_ATTRIBUTE}="assertive"]`,
  );
  return sink ? Array.from(sink.children, (child) => child.textContent ?? '') : [];
}

describe('lr-barcode', () => {
  it('defaults properties to their documented values and renders the localized empty state', async () => {
    const el = await fixture<LyraBarcode>(html`<lr-barcode></lr-barcode>`);
    expect(el.value).to.equal('');
    expect(el.format).to.equal('code128');
    expect(el.label).to.equal('');
    expect(el.withoutValueText).to.equal(false);
    expect(el.displayValue).to.equal(true);
    expect(el.hasAttribute('without-value-text')).to.equal(false);
    expect(el.hasAttribute('display-value')).to.equal(false);
    expect(el.width).to.equal(2);
    expect(el.height).to.equal(80);
    expect(el.margin).to.equal(10);
    expect(el.checkDigit).to.equal(false);
    expect(el.bearerBars).to.equal(false);
    expect(el.decorative).to.equal(false);
    expect(el.fill).to.equal('');
    expect(el.background).to.equal('');

    const empty = el.shadowRoot!.querySelector<HTMLElement>('[part="empty"]');
    expect(empty !== null).to.equal(true);
    expect(empty!.textContent).to.equal('No data');
    expect(el.shadowRoot!.querySelector('[part="svg"]') === null).to.equal(true);
    expect(el.shadowRoot!.querySelector('[part="error"]') === null).to.equal(true);
  });

  it('renders crisp SVG bars and text for all 7 supported symbologies', async () => {
    const samples: ReadonlyArray<readonly [BarcodeFormat, string, string]> = [
      ['code128', 'LYRA-123456', 'LYRA-123456'],
      ['ean13', '400638133393', '4006381333931'],
      ['ean8', '9638507', '96385074'],
      ['upca', '03600029145', '036000291452'],
      ['code39', 'CODE-39', 'CODE-39'],
      ['itf14', '0001234560001', '00012345600012'],
      ['codabar', 'A12345B', 'A12345B'],
    ];

    for (const [format, input, expectedText] of samples) {
      const el = await fixture<LyraBarcode>(
        html`<lr-barcode format=${format} value=${input}></lr-barcode>`,
      );
      const svgEl = el.shadowRoot!.querySelector<SVGSVGElement>('[part="svg"]');
      const barsGroup = el.shadowRoot!.querySelector<SVGGElement>('[part="bars"]');
      const textEl = el.shadowRoot!.querySelector<SVGTextElement>('[part="text"]');
      expect(svgEl !== null).to.equal(true);
      expect(barsGroup !== null).to.equal(true);
      expect(textEl !== null).to.equal(true);
      expect(barsGroup!.querySelectorAll('rect').length).to.be.greaterThan(5);
      expect(textEl!.textContent).to.equal(expectedText);
      expect(svgEl!.getAttribute('role')).to.equal('img');
      expect(svgEl!.getAttribute('aria-label')).to.equal(expectedText);
      expect(svgEl!.getAttribute('viewBox')).to.match(/^0 0 \d+ \d+$/);
    }
  });

  it('renders EAN-13, EAN-8, and UPC-A split digit groups and falls back cleanly when margin is narrow', async () => {
    const ean13 = await fixture<LyraBarcode>(
      html`<lr-barcode format="ean13" value="4006381333931"></lr-barcode>`,
    );
    expect(ean13.shadowRoot!.querySelectorAll('[part="text"] tspan').length).to.equal(3);
    expect(ean13.shadowRoot!.querySelector('[part="text"]')!.textContent).to.equal('4006381333931');

    // Narrow margin avoids clipping outside digits by switching to centered text below guards.
    ean13.margin = 0;
    await ean13.updateComplete;
    expect(ean13.shadowRoot!.querySelectorAll('[part="text"] tspan').length).to.equal(0);
    expect(ean13.shadowRoot!.querySelector('[part="text"]')!.textContent).to.equal('4006381333931');

    const ean8 = await fixture<LyraBarcode>(
      html`<lr-barcode format="ean8" value="96385074" margin="0"></lr-barcode>`,
    );
    expect(ean8.shadowRoot!.querySelectorAll('[part="text"] tspan').length).to.equal(2);
    expect(ean8.shadowRoot!.querySelector('[part="text"]')!.textContent).to.equal('96385074');

    const upca = await fixture<LyraBarcode>(
      html`<lr-barcode format="upca" value="036000291452"></lr-barcode>`,
    );
    expect(upca.shadowRoot!.querySelectorAll('[part="text"] tspan').length).to.equal(4);
    expect(upca.shadowRoot!.querySelector('[part="text"]')!.textContent).to.equal('036000291452');

    upca.margin = 2;
    await upca.updateComplete;
    expect(upca.shadowRoot!.querySelectorAll('[part="text"] tspan').length).to.equal(0);
  });

  it('supports optional Code 39 check-digit and ITF-14 bearer-bars', async () => {
    const code39 = await fixture<LyraBarcode>(
      html`<lr-barcode format="code39" value="CODE39" check-digit></lr-barcode>`,
    );
    expect(code39.shadowRoot!.querySelector('[part="text"]')!.textContent).to.equal('CODE39W');

    const itf = await fixture<LyraBarcode>(
      html`<lr-barcode format="itf14" value="00012345600012"></lr-barcode>`,
    );
    const baseRectCount = itf.shadowRoot!.querySelectorAll('[part="bars"] rect').length;
    const baseWidth = Number(itf.shadowRoot!.querySelector('[part="svg"]')!.getAttribute('width'));
    const baseHeight = Number(itf.shadowRoot!.querySelector('[part="svg"]')!.getAttribute('height'));

    itf.bearerBars = true;
    await itf.updateComplete;
    const bearerRectCount = itf.shadowRoot!.querySelectorAll('[part="bars"] rect').length;
    const bearerWidth = Number(itf.shadowRoot!.querySelector('[part="svg"]')!.getAttribute('width'));
    const bearerHeight = Number(itf.shadowRoot!.querySelector('[part="svg"]')!.getAttribute('height'));
    expect(bearerRectCount).to.equal(baseRectCount + 4);
    expect(bearerWidth).to.be.greaterThan(baseWidth);
    expect(bearerHeight).to.be.greaterThan(baseHeight);
  });

  it('honors trueDefaultBooleanConverter on display-value in markup and JS properties', async () => {
    const hiddenByAttr = await fixture<LyraBarcode>(
      html`<lr-barcode value="123456" display-value="false"></lr-barcode>`,
    );
    expect(hiddenByAttr.displayValue).to.equal(false);
    expect(hiddenByAttr.shadowRoot!.querySelector('[part="text"]') === null).to.equal(true);
    expect(Number(hiddenByAttr.shadowRoot!.querySelector('[part="svg"]')!.getAttribute('height'))).to.equal(80);

    hiddenByAttr.displayValue = true;
    await hiddenByAttr.updateComplete;
    expect(hiddenByAttr.hasAttribute('display-value')).to.equal(false);
    expect(hiddenByAttr.shadowRoot!.querySelector('[part="text"]') !== null).to.equal(true);

    hiddenByAttr.displayValue = false;
    await hiddenByAttr.updateComplete;
    expect(hiddenByAttr.getAttribute('display-value')).to.equal('false');
    expect(hiddenByAttr.shadowRoot!.querySelector('[part="text"]') === null).to.equal(true);
  });

  it('hides the value text with without-value-text, and shares its state with display-value', async () => {
    const textOf = (target: LyraBarcode) => target.shadowRoot!.querySelector('[part="text"]');
    const el = await fixture<LyraBarcode>(html`<lr-barcode value="123456" without-value-text></lr-barcode>`);
    expect(textOf(el) === null).to.equal(true);
    expect(el.displayValue).to.equal(false);
    expect(el.hasAttribute('display-value'), 'the deprecated attribute stays out of new markup').to.equal(false);

    el.withoutValueText = false;
    await el.updateComplete;
    expect(el.hasAttribute('without-value-text')).to.equal(false);
    expect(textOf(el) !== null).to.equal(true);

    el.displayValue = false;
    await el.updateComplete;
    expect(el.withoutValueText).to.equal(true);
    expect(el.hasAttribute('without-value-text')).to.equal(true);

    const both = await fixture<LyraBarcode>(html`<lr-barcode value="123456" display-value="false" without-value-text></lr-barcode>`);
    expect(textOf(both) === null).to.equal(true);
    both.removeAttribute('display-value');
    await both.updateComplete;
    expect(both.withoutValueText, 'the last write wins').to.equal(false);
    expect(textOf(both) !== null).to.equal(true);
  });

  it('warns once for display-value and never for without-value-text', async () => {
    const usage = [{ tag: 'lr-barcode', kind: 'property', name: 'displayValue' }] as const;
    expect(await captureDeprecationWarnings(usage, async () => {
      const el = await fixture<LyraBarcode>(html`<lr-barcode value="1" without-value-text></lr-barcode>`);
      el.withoutValueText = false;
      await el.updateComplete;
    })).to.have.length(0);
    expect(await captureDeprecationWarnings(usage, async () => {
      const el = await fixture<LyraBarcode>(html`<lr-barcode value="1" display-value="false"></lr-barcode>`);
      el.displayValue = true;
      await el.updateComplete;
    })).to.have.length(1);
  });

  it('uses blankNumberConverter and clamps width, height, and margin safely', async () => {
    const el = await fixture<LyraBarcode>(
      html`<lr-barcode value="123456" width="" height="   " margin=""></lr-barcode>`,
    );
    expect(el.width).to.equal(2);
    expect(el.height).to.equal(80);
    expect(el.margin).to.equal(10);

    el.width = 0;
    el.height = 5;
    el.margin = -4;
    await el.updateComplete;
    expect(el.width).to.equal(1);
    expect(el.height).to.equal(16);
    expect(el.margin).to.equal(0);

    el.width = 999;
    el.height = 9999;
    el.margin = 999;
    await el.updateComplete;
    expect(el.width).to.equal(20);
    expect(el.height).to.equal(600);
    expect(el.margin).to.equal(50);

    el.width = Number.NaN;
    el.height = Number.POSITIVE_INFINITY;
    el.margin = Number.NEGATIVE_INFINITY;
    await el.updateComplete;
    expect(el.width).to.equal(2);
    expect(el.height).to.equal(80);
    expect(el.margin).to.equal(10);
  });

  it('normalizes value, label, and format against invalid runtime writes', async () => {
    const el = await fixture<LyraBarcode>(
      html`<lr-barcode format="bogus" value="1234"></lr-barcode>`,
    );
    expect(el.format).to.equal('code128');
    expect(el.getAttribute('format')).to.equal('code128');

    el.format = 'code128';
    expect(el.format).to.equal('code128');

    el.value = 98765 as unknown as string;
    await el.updateComplete;
    expect(el.value).to.equal('98765');

    el.value = Number.NaN as unknown as string;
    await el.updateComplete;
    expect(el.value).to.equal('');

    el.label = null as unknown as string;
    await el.updateComplete;
    expect(el.label).to.equal('');
  });

  it('fails closed with a localized error state, emits lr-error, and announces post-mount errors only', async () => {
    const initialCount = assertiveAnnouncements().length;

    // Initial mount with an invalid value renders error and emits lr-error, but stays silent in the live region.
    const initialErrorEvents: LyraBarcodeErrorEventDetail[] = [];
    const mountedInvalid = document.createElement('lr-barcode') as LyraBarcode;
    mountedInvalid.format = 'ean13';
    mountedInvalid.value = 'not-digits';
    mountedInvalid.addEventListener('lr-error', (event) => {
      initialErrorEvents.push(event.detail);
    });
    await fixture(mountedInvalid);
    await mountedInvalid.updateComplete;
    expect(initialErrorEvents).to.deep.equal([
      { reason: 'invalid-characters', value: 'not-digits', format: 'ean13' },
    ]);
    expect(mountedInvalid.shadowRoot!.querySelector('[part="svg"]') === null).to.equal(true);
    expect(mountedInvalid.shadowRoot!.querySelector('[part="error"]')!.textContent).to.equal(
      'The value is invalid.',
    );
    expect(assertiveAnnouncements().length).to.equal(initialCount);

    // Post-mount transition into error emits lr-error (composed + bubbling, non-cancelable) and announces assertively.
    const el = await fixture<LyraBarcode>(
      html`<lr-barcode format="ean13" value="4006381333931"></lr-barcode>`,
    );
    const errorPromise = oneEvent(el, 'lr-error') as Promise<CustomEvent<LyraBarcodeErrorEventDetail>>;
    el.value = '4006381333939';
    const event = await errorPromise;
    expect(event.bubbles).to.equal(true);
    expect(event.composed).to.equal(true);
    expect(event.cancelable).to.equal(false);
    expect(event.detail).to.deep.equal({
      reason: 'invalid-checksum',
      value: '4006381333939',
      format: 'ean13',
    });
    expect(el.shadowRoot!.querySelector('[part="error"]')!.textContent).to.equal(
      'The value is invalid.',
    );
    expect(el.shadowRoot!.querySelector('[part="svg"]') === null).to.equal(true);
    expect(assertiveAnnouncements().slice(initialCount)).to.deep.equal(['The value is invalid.']);

    // Styling updates while already in the same error state must not re-fire lr-error.
    let extraErrors = 0;
    el.addEventListener('lr-error', () => {
      extraErrors += 1;
    });
    el.width = 4;
    await el.updateComplete;
    expect(extraErrors).to.equal(0);

    // Clearing to empty never emits lr-error, and returning to the invalid value re-emits lr-error.
    el.value = '';
    await el.updateComplete;
    expect(el.shadowRoot!.querySelector('[part="empty"]') !== null).to.equal(true);
    expect(extraErrors).to.equal(0);

    el.value = '4006381333939';
    await el.updateComplete;
    expect(extraErrors).to.equal(1);
  });

  it('applies .strings overrides to both empty and error states', async () => {
    const el = await fixture<LyraBarcode>(html`<lr-barcode></lr-barcode>`);
    el.strings = {
      noData: 'Aucune donnée',
      valueInvalid: 'Code-barres invalide.',
    };
    await el.updateComplete;
    expect(el.shadowRoot!.querySelector('[part="empty"]')!.textContent).to.equal('Aucune donnée');

    el.format = 'ean8';
    el.value = '123';
    await el.updateComplete;
    expect(el.shadowRoot!.querySelector('[part="error"]')!.textContent).to.equal(
      'Code-barres invalide.',
    );
  });

  it('resolves accessible name precedence (host aria-label > label > value > format) and decorative opt-outs', async () => {
    const el = await fixture<LyraBarcode>(
      html`<lr-barcode value="SKU-42" label="Product barcode" aria-label="Primary label"></lr-barcode>`,
    );
    const svgEl = (): SVGSVGElement => el.shadowRoot!.querySelector('[part="svg"]')!;
    expect(svgEl().getAttribute('role')).to.equal('img');
    expect(svgEl().getAttribute('aria-label')).to.equal('Primary label');

    el.removeAttribute('aria-label');
    await el.updateComplete;
    expect(svgEl().getAttribute('aria-label')).to.equal('Product barcode');

    el.label = '';
    await el.updateComplete;
    expect(svgEl().getAttribute('aria-label')).to.equal('SKU-42');

    // Whitespace-only Code 128 payload still receives a non-empty accessible name.
    el.value = '   ';
    await el.updateComplete;
    expect(svgEl().getAttribute('aria-label')).to.equal('CODE128');

    // Explicit empty host aria-label marks the graphic decorative.
    el.setAttribute('aria-label', '');
    await el.updateComplete;
    expect(svgEl().getAttribute('aria-hidden')).to.equal('true');
    expect(svgEl().getAttribute('role')).to.equal(null);
    expect(svgEl().getAttribute('aria-label')).to.equal(null);

    // Decorative property behaves identically.
    el.removeAttribute('aria-label');
    el.decorative = true;
    await el.updateComplete;
    expect(svgEl().getAttribute('aria-hidden')).to.equal('true');
    expect(svgEl().getAttribute('role')).to.equal(null);
  });

  it('passes axe accessibility checks on populated, labeled, decorative, empty, and error states', async () => {
    const populated = await fixture<LyraBarcode>(
      html`<lr-barcode format="ean13" value="4006381333931" label="EAN-13 product code"></lr-barcode>`,
    );
    expect(populated.shadowRoot!.querySelector('[part="svg"]') !== null).to.equal(true);
    await expect(populated).to.be.accessible();

    populated.setAttribute('aria-label', 'Host override barcode');
    await populated.updateComplete;
    await expect(populated).to.be.accessible();

    populated.decorative = true;
    await populated.updateComplete;
    await expect(populated).to.be.accessible();

    populated.decorative = false;
    populated.removeAttribute('aria-label');
    populated.value = 'invalid';
    await populated.updateComplete;
    expect(populated.shadowRoot!.querySelector('[part="error"]') !== null).to.equal(true);
    await expect(populated).to.be.accessible();

    populated.value = '';
    await populated.updateComplete;
    expect(populated.shadowRoot!.querySelector('[part="empty"]') !== null).to.equal(true);
    await expect(populated).to.be.accessible();
  });

  it('preserves physical LTR bar geometry under dir="rtl" while error/empty text inherit RTL', async () => {
    const rtlWrap = await fixture<HTMLDivElement>(html`
      <div dir="rtl">
        <lr-barcode format="code128" value="SKU-001"></lr-barcode>
      </div>
    `);
    const ltrWrap = await fixture<HTMLDivElement>(html`
      <div dir="ltr">
        <lr-barcode format="code128" value="SKU-001"></lr-barcode>
      </div>
    `);

    const rtlEl = rtlWrap.querySelector<LyraBarcode>('lr-barcode')!;
    const ltrEl = ltrWrap.querySelector<LyraBarcode>('lr-barcode')!;
    const rtlSvg = rtlEl.shadowRoot!.querySelector<SVGSVGElement>('[part="svg"]')!;
    const ltrSvg = ltrEl.shadowRoot!.querySelector<SVGSVGElement>('[part="svg"]')!;

    expect(getComputedStyle(rtlSvg).direction).to.equal('ltr');
    const rtlText = rtlEl.shadowRoot!.querySelector<SVGTextElement>('[part="text"]')!;
    expect(getComputedStyle(rtlText).direction).to.equal('ltr');

    const rtlRects = Array.from(rtlSvg.querySelectorAll('[part="bars"] rect'));
    const ltrRects = Array.from(ltrSvg.querySelectorAll('[part="bars"] rect'));
    expect(rtlRects.length).to.equal(ltrRects.length);

    const rtlSvgLeft = rtlSvg.getBoundingClientRect().left;
    const ltrSvgLeft = ltrSvg.getBoundingClientRect().left;
    let prevLeft = -1;
    for (let i = 0; i < rtlRects.length; i++) {
      const rtlOffset = rtlRects[i]!.getBoundingClientRect().left - rtlSvgLeft;
      const ltrOffset = ltrRects[i]!.getBoundingClientRect().left - ltrSvgLeft;
      expect(rtlOffset).to.be.closeTo(ltrOffset, 0.5);
      expect(rtlOffset).to.be.greaterThan(prevLeft);
      prevLeft = rtlOffset;
    }

    // Localized empty and error messages follow the inherited RTL direction.
    rtlEl.value = '';
    await rtlEl.updateComplete;
    expect(getComputedStyle(rtlEl.shadowRoot!.querySelector('[part="empty"]')!).direction).to.equal(
      'rtl',
    );
    rtlEl.format = 'ean13';
    rtlEl.value = 'bad';
    await rtlEl.updateComplete;
    expect(getComputedStyle(rtlEl.shadowRoot!.querySelector('[part="error"]')!).direction).to.equal(
      'rtl',
    );
  });

  it('applies --lr-barcode-fill, --lr-barcode-bg, and fill/background properties while ignoring invalid colors', async () => {
    const el = await fixture<LyraBarcode>(html`
      <lr-barcode
        value="COLOR-123"
        style="--lr-barcode-fill: rgb(10, 20, 30); --lr-barcode-bg: rgb(240, 245, 250);"
      ></lr-barcode>
    `);
    const svgEl = (): SVGSVGElement => el.shadowRoot!.querySelector('[part="svg"]')!;
    const barsEl = (): SVGGElement => el.shadowRoot!.querySelector('[part="bars"]')!;
    expect(getComputedStyle(barsEl()).fill).to.equal('rgb(10, 20, 30)');
    expect(getComputedStyle(svgEl()).backgroundColor).to.equal('rgb(240, 245, 250)');

    el.fill = 'rgb(200, 0, 0)';
    el.background = 'rgb(255, 255, 0)';
    await el.updateComplete;
    expect(getComputedStyle(barsEl()).fill).to.equal('rgb(200, 0, 0)');
    expect(getComputedStyle(svgEl()).backgroundColor).to.equal('rgb(255, 255, 0)');

    // Invalid color values fall back cleanly to the CSS custom properties.
    el.fill = 'not-a-real-color';
    el.background = null as unknown as string;
    await el.updateComplete;
    expect(getComputedStyle(barsEl()).fill).to.equal('rgb(10, 20, 30)');
    expect(getComputedStyle(svgEl()).backgroundColor).to.equal('rgb(240, 245, 250)');
  });

  it('passes color overrides cleanly when CSS.supports is unavailable (SSR compatibility)', async () => {
    const originalCss = Object.getOwnPropertyDescriptor(globalThis, 'CSS');
    Object.defineProperty(globalThis, 'CSS', { configurable: true, value: undefined });
    try {
      const el = await fixture<LyraBarcode>(
        html`<lr-barcode value="SSR-123" fill="rgb(12, 34, 56)" background="rgb(250, 250, 250)"></lr-barcode>`,
      );
      const svgEl = el.shadowRoot!.querySelector<SVGSVGElement>('[part="svg"]')!;
      expect(svgEl.style.getPropertyValue('--_lr-barcode-fill')).to.equal('rgb(12, 34, 56)');
      expect(svgEl.style.getPropertyValue('--_lr-barcode-bg')).to.equal('rgb(250, 250, 250)');
    } finally {
      if (originalCss) Object.defineProperty(globalThis, 'CSS', originalCss);
    }
  });

  it('paints high-contrast CanvasText bars on Canvas under forced-colors: active', async function () {
    const entered = await enterForcedColors();
    if (!entered) this.skip();
    try {
      const el = await fixture<LyraBarcode>(
        html`<lr-barcode value="HCM-123" fill="rgb(200, 0, 0)" background="rgb(0, 200, 0)"></lr-barcode>`,
      );
      const svgEl = el.shadowRoot!.querySelector<SVGSVGElement>('[part="svg"]')!;
      const barsEl = el.shadowRoot!.querySelector<SVGGElement>('[part="bars"]')!;
      const probe = await fixture<HTMLDivElement>(
        html`<div style="forced-color-adjust: none; color: CanvasText; background-color: Canvas;"></div>`,
      );
      const probeStyle = getComputedStyle(probe);
      expect(getComputedStyle(barsEl).fill).to.equal(probeStyle.color);
      expect(getComputedStyle(svgEl).backgroundColor).to.equal(probeStyle.backgroundColor);
    } finally {
      await setForcedColors('none');
    }
  });

  it('tracks dark mode via data-lr-theme="dark" and prefers-color-scheme: dark', async () => {
    const light = await fixture<LyraBarcode>(
      html`<lr-barcode data-lr-theme="light" value="THEME-1"></lr-barcode>`,
    );
    const dark = await fixture<LyraBarcode>(
      html`<lr-barcode data-lr-theme="dark" value="THEME-1"></lr-barcode>`,
    );
    const lightFill = getComputedStyle(light.shadowRoot!.querySelector('[part="bars"]')!).fill;
    const darkFill = getComputedStyle(dark.shadowRoot!.querySelector('[part="bars"]')!).fill;
    expect(darkFill).to.not.equal(lightFill);

    await setColorScheme('dark');
    try {
      const osDark = await fixture<LyraBarcode>(html`<lr-barcode value="THEME-2"></lr-barcode>`);
      expect(getComputedStyle(osDark.shadowRoot!.querySelector('[part="bars"]')!).fill).to.equal(
        darkFill,
      );
    } finally {
      await setColorScheme('no-preference');
    }
  });

  it('renders cleanly under prefers-reduced-motion: reduce with zero running animations', async () => {
    await setReducedMotion('reduce');
    try {
      const el = await fixture<LyraBarcode>(html`<lr-barcode value="MOTION-123"></lr-barcode>`);
      const svgEl = el.shadowRoot!.querySelector<SVGSVGElement>('[part="svg"]')!;
      expect(svgEl.getAnimations().length).to.equal(0);
    } finally {
      await setReducedMotion('no-preference');
    }
  });

  it('shrinks to fit inside a 320px container and keeps intrinsic width in a shrink-to-fit grid', async () => {
    const narrow = await fixture<HTMLDivElement>(html`
      <div style="inline-size: 320px; box-sizing: border-box;">
        <lr-barcode value="VERY-LONG-WAREHOUSE-PARCEL-IDENTIFIER-000123456789" width="3"></lr-barcode>
      </div>
    `);
    const narrowEl = narrow.querySelector<LyraBarcode>('lr-barcode')!;
    const narrowSvg = narrowEl.shadowRoot!.querySelector<SVGSVGElement>('[part="svg"]')!;
    const narrowRect = narrowSvg.getBoundingClientRect();
    expect(narrowRect.width).to.be.greaterThan(0);
    expect(narrowRect.width).to.be.at.most(320.5);
    expect(narrowRect.height).to.be.greaterThan(0);

    const grid = await fixture<HTMLDivElement>(html`
      <div style="display: grid; place-items: center; inline-size: 600px;">
        <lr-barcode format="ean8" value="96385074"></lr-barcode>
      </div>
    `);
    const gridEl = grid.querySelector<LyraBarcode>('lr-barcode')!;
    const gridRect = gridEl.getBoundingClientRect();
    const expectedWidth = Number(gridEl.shadowRoot!.querySelector('[part="svg"]')!.getAttribute('width'));
    expect(gridRect.width).to.be.closeTo(expectedWidth, 1);
  });

  it('emits no rendered template whitespace under white-space: pre-wrap', async () => {
    const wrap = await fixture<HTMLDivElement>(
      html`<div style="white-space: pre-wrap;"><lr-barcode format="ean13" value="4006381333931"></lr-barcode><lr-barcode format="ean8" value="96385074"></lr-barcode><lr-barcode format="upca" value="036000291452"></lr-barcode><lr-barcode format="itf14" value="00012345600012" bearer-bars></lr-barcode><lr-barcode format="code128" value="ABC-123"></lr-barcode><lr-barcode></lr-barcode><lr-barcode format="ean13" value="bad"></lr-barcode></div>`,
    );
    expect(renderedTemplateWhitespace(wrap)).to.deep.equal([]);
  });

  it('handles document adoption into an iframe without leaking or throwing', async () => {
    const iframe = document.createElement('iframe');
    document.body.append(iframe);
    const frameDoc = iframe.contentDocument!;
    const el = document.createElement('lr-barcode') as LyraBarcode;
    try {
      el.value = 'ADOPT-123';
      document.body.append(el);
      await el.updateComplete;
      frameDoc.adoptNode(el);
      frameDoc.body.append(el);
      await el.updateComplete;
      expect(el.shadowRoot!.querySelector('[part="svg"]') !== null).to.equal(true);
      el.format = 'ean13';
      el.value = 'bad';
      await el.updateComplete;
      expect(el.shadowRoot!.querySelector('[part="error"]') !== null).to.equal(true);
    } finally {
      el.remove();
      iframe.remove();
    }
  });

  it('rejects unsafe fill/background CSS payloads at styleMap sinks and forwards host aria-describedby', async () => {
    const wrap = await fixture<HTMLDivElement>(html`
      <div>
        <p id="barcode-desc">Shipping parcel code</p>
        <lr-barcode value="SAFE-123" aria-describedby="barcode-desc"></lr-barcode>
      </div>
    `);
    const el = wrap.querySelector<LyraBarcode>('lr-barcode')!;
    const desc = wrap.querySelector<HTMLElement>('#barcode-desc')!;
    const svgEl = (): SVGSVGElement => el.shadowRoot!.querySelector('[part="svg"]')!;

    const described = (svgEl() as unknown as { ariaDescribedByElements?: Element[] | null }).ariaDescribedByElements;
    if (described !== undefined) {
      expect(described?.includes(desc)).to.equal(true);
    } else {
      expect(svgEl().getAttribute('aria-describedby')).to.include('barcode-desc');
    }

    const unsafeColors = [
      'var(--x, url(https://evil.example/pixel.png))',
      'var(--x, image-set("https://evil.example/a.png" 1x))',
      'red; background: blue',
      'rgb(0 0 0',
      'red !important',
      'var(--x, red !important)',
    ];
    for (const payload of unsafeColors) {
      el.fill = payload;
      el.background = payload;
      await el.updateComplete;
      expect(svgEl().style.getPropertyValue('--_lr-barcode-fill'), payload).to.equal('');
      expect(svgEl().style.getPropertyValue('--_lr-barcode-bg'), payload).to.equal('');
    }

    // Same payloads are rejected even when CSS.supports is unavailable (SSR fallback).
    const originalCss = Object.getOwnPropertyDescriptor(globalThis, 'CSS');
    Object.defineProperty(globalThis, 'CSS', { configurable: true, value: undefined });
    try {
      for (const payload of unsafeColors) {
        el.fill = payload;
        el.background = payload;
        await el.updateComplete;
        expect(svgEl().style.getPropertyValue('--_lr-barcode-fill'), `ssr ${payload}`).to.equal('');
        expect(svgEl().style.getPropertyValue('--_lr-barcode-bg'), `ssr ${payload}`).to.equal('');
      }
    } finally {
      if (originalCss) Object.defineProperty(globalThis, 'CSS', originalCss);
    }

    // Switching to decorative detaches description from the hidden SVG cleanly.
    el.decorative = true;
    await el.updateComplete;
    expect(svgEl().hasAttribute('role')).to.equal(false);
  });
});
