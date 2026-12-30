import { fixture, expect, html, waitUntil } from '@open-wc/testing';
import '../../lr-gauge.js';
import type { LyraGauge, LyraGaugeThreshold } from '../../lr-gauge.js';
import type { LyraProgressVariant } from '../../lr-progress-bar.js';
import { contrastRatio } from '../../../../test/color-contrast.js';
import { resolvedColorIn } from '../../../../test/shadow-style.js';
import { setForcedColors, setReducedMotion } from '../../../../test/wtr-media.js';

async function fillStroke(el: LyraGauge): Promise<string> {
  await el.updateComplete;
  return getComputedStyle(el.shadowRoot!.querySelector('[part="fill"]') as SVGElement).stroke;
}

it('uses the threshold tone beneath a customizable hatch only while uncertain, in every shape', async () => {
  for (const shape of ['radial', 'ring', 'linear'] as const) {
    const el = (await fixture(html`<lr-gauge shape=${shape} value="78"
      .thresholds=${[{ at: 70, variant: 'warning' }]}
    ></lr-gauge>`)) as LyraGauge;
    const warning = await toneStroke('warning');
    expect(await fillStroke(el)).to.equal(warning);
    const offset = el.shadowRoot!.querySelector('[part="fill"]')!.getAttribute('stroke-dashoffset');
    expect(el.shadowRoot!.querySelectorAll('pattern').length).to.equal(0);
    expect(el.getAttribute('aria-valuetext')).to.equal(null);

    el.uncertain = true;
    await el.updateComplete;
    expect(el.hasAttribute('uncertain')).to.equal(true);
    expect(await fillStroke(el)).to.equal(warning);
    const hatch = el.shadowRoot!.querySelector('.uncertain-hatch')!;
    expect(getComputedStyle(hatch).stroke).to.contain('#gauge-uncertain-pattern');
    expect(hatch.getAttribute('stroke-dashoffset')).to.equal(offset);
    expect(el.shadowRoot!.querySelector('[part="fill"]')!.getAttribute('stroke-dashoffset')).to.equal(offset);
    const pattern = el.shadowRoot!.querySelector('pattern')!;
    el.style.setProperty('--lr-gauge-uncertain-pattern', 'rebeccapurple');
    expect(getComputedStyle(pattern.querySelector('path')!).stroke).to.equal('rgb(102, 51, 153)');
    expect(el.getAttribute('aria-valuetext')).to.equal('78, Uncertain');
    expect(el.getAttribute('aria-valuenow')).to.equal('78');

    el.removeAttribute('uncertain');
    expect(await fillStroke(el)).to.equal(warning);
    expect(el.getAttribute('aria-valuetext')).to.equal(null);
  }
});

it('takes fill tokens set through ::part(fill) and ::part(base) while uncertain', async () => {
  const box = await fixture<HTMLElement>(html`<div>
    <style>
      .fill::part(fill) { --lr-gauge-fill: rgb(1, 2, 3); }
      .variant::part(base) { --lr-gauge-danger-fill: rgb(4, 5, 6); }
    </style>
    <lr-gauge class="fill" uncertain value="50"></lr-gauge>
    <lr-gauge class="variant" variant="danger" uncertain value="50"></lr-gauge>
  </div>`);
  const strokes = await Promise.all([...box.querySelectorAll('lr-gauge')].map(fillStroke));
  expect(strokes).to.deep.equal(['rgb(1, 2, 3)', 'rgb(4, 5, 6)']);
});

it('takes the stripe color from the fill part over the inherited uncertainty color', async () => {
  for (const shape of ['radial', 'ring', 'linear'] as const) {
    const box = await fixture<HTMLElement>(html`<div>
      <style>
        .local-hatch::part(fill) {
          --lr-gauge-fill: rgb(1, 2, 3);
          --lr-gauge-uncertain-pattern: rgb(4, 5, 6);
          stroke-dasharray: 1 3;
          stroke-dashoffset: 5;
          stroke-linejoin: bevel;
          stroke-linecap: round;
          stroke-opacity: 0.4;
          pointer-events: none;
        }
      </style>
      <lr-gauge shape=${shape} uncertain value="63" style="--lr-gauge-uncertain-pattern: rgb(7, 8, 9)"></lr-gauge>
    </div>`);
    const el = box.querySelector<LyraGauge>('lr-gauge')!;
    await el.updateComplete;
    const stripe = () => getComputedStyle(el.shadowRoot!.querySelector('pattern path')!).stroke;
    expect(stripe(), shape).to.equal('rgb(7, 8, 9)');
    el.classList.add('local-hatch');
    expect(await fillStroke(el), shape).to.equal('rgb(1, 2, 3)');
    expect(stripe(), shape).to.equal('rgb(4, 5, 6)');
    const fill = getComputedStyle(el.shadowRoot!.querySelector('[part="fill"]')!);
    const hatch = getComputedStyle(el.shadowRoot!.querySelector('pattern path')!);
    expect(fill.strokeDasharray, shape).not.to.equal('none');
    expect([hatch.strokeDasharray, hatch.strokeOpacity, hatch.strokeLinecap], shape).to.deep.equal(['none', '1', 'butt']);
    el.classList.remove('local-hatch');
    expect(stripe(), shape).to.equal('rgb(7, 8, 9)');
  }
});

it('localizes uncertainty alongside caller value text and keeps linear reference marks', async () => {
  const el = (await fixture(html`<lr-gauge uncertain shape="linear" value="72"
    value-text="72°F" target="80" aria-valuetext="Seventy-two degrees"
  ></lr-gauge>`)) as LyraGauge;
  expect(el.getAttribute('aria-valuetext')).to.equal('Seventy-two degrees, Uncertain');
  expect(el.getAttribute('aria-description')).to.equal('Target: 80');
  el.strings = { gaugeUncertain: 'Estimated' };
  await el.updateComplete;
  expect(el.getAttribute('aria-valuetext')).to.equal('Seventy-two degrees, Estimated');
  expect(el.shadowRoot!.querySelector('[part="value"]')?.textContent).to.equal('72°F');
  expect(el.shadowRoot!.querySelector('title')?.textContent).to.equal('72°F, Target: 80, Estimated');
  el.removeAttribute('aria-valuetext');
  await el.updateComplete;
  expect(el.getAttribute('aria-valuetext')).to.equal('72°F, Estimated');
  el.setAttribute('aria-valuetext', 'Temperature estimate');
  await el.updateComplete;
  el.uncertain = false;
  await el.updateComplete;
  expect(el.getAttribute('aria-valuetext')).to.equal('Temperature estimate');
});

it('provides uncertainty as a description when there is no valid meter range', async () => {
  const el = (await fixture(html`<lr-gauge uncertain value="Infinity"
    value-text="Unknown" aria-description="Reading unavailable"
  ></lr-gauge>`)) as LyraGauge;
  expect(el.getAttribute('role')).to.equal('img');
  expect(el.getAttribute('aria-valuetext')).to.equal(null);
  expect(el.getAttribute('aria-description')).to.equal('Reading unavailable, Uncertain');
  el.uncertain = false;
  await el.updateComplete;
  expect(el.getAttribute('aria-description')).to.equal('Reading unavailable');
});

it('keeps a distinct two-tone hatch in forced colors', async () => {
  try {
    await setForcedColors('active');
    const el = (await fixture(html`<lr-gauge uncertain value="75"></lr-gauge>`)) as LyraGauge;
    const solid = (await fixture(html`<lr-gauge value="75"></lr-gauge>`)) as LyraGauge;
    if (!matchMedia('(forced-colors: active)').matches) return;
    const pattern = el.shadowRoot!.querySelector('pattern')!;
    const solidStroke = await fillStroke(solid);
    expect(await fillStroke(el)).to.equal(solidStroke);
    expect(getComputedStyle(pattern.querySelector('path')!).stroke).not.to.equal(solidStroke);
  } finally {
    await setForcedColors('none');
  }
});

/** The resolved color for a given semantic tone, read through the already-established
 *  `--lr-gauge-fill` cssprop override (proven elsewhere in this file) rather than through
 *  `variant`/`thresholds` themselves -- so a broken threshold/variant resolution cannot coincide
 *  with this reference by both sides defaulting to the same unwired color. */
async function toneStroke(variant: LyraProgressVariant): Promise<string> {
  const reference = (await fixture(html`<lr-gauge></lr-gauge>`)) as LyraGauge;
  // The shared neutral color is the loud fill, which is the brand color in the default look.
  reference.style.setProperty('--lr-gauge-fill', `var(--lr-color-${variant === 'neutral' ? 'neutral-on-normal' : variant})`);
  return fillStroke(reference);
}

it('uses shape/valueText as the sole geometry and formatted-value vocabulary', async () => {
  type LegacyGaugeMember = Extract<'type' | 'valueLabel', keyof LyraGauge>;
  const noLegacyTypeMembers: LegacyGaugeMember extends never ? true : false = true;
  const el = (await fixture(html`
    <lr-gauge shape="linear" value="72" value-text="72 degrees" label="Temperature"></lr-gauge>
  `)) as LyraGauge;

  expect(el.shape).to.equal('linear');
  expect(el.valueText).to.equal('72 degrees');
  expect(el.shadowRoot!.querySelector('[part="track"]')!.tagName.toLowerCase()).to.equal('line');
  expect(el.shadowRoot!.querySelector('[part="value"]')!.textContent).to.equal('72 degrees');
  expect(el.getAttribute('aria-valuetext')).to.equal('72 degrees');
  expect(noLegacyTypeMembers).to.equal(true);
  expect('type' in el).to.equal(false);
  expect('valueLabel' in el).to.equal(false);
});

it('includes a supplied valueText in the non-finite fallback name without replacing an authored name', async () => {
  const generated = (await fixture(html`
    <lr-gauge value="Infinity" value-text="Unknown" label="Temperature"></lr-gauge>
  `)) as LyraGauge;
  expect(generated.getAttribute('role')).to.equal('img');
  expect(generated.getAttribute('aria-label')).to.equal('Temperature: Unknown');

  const authored = (await fixture(html`
    <lr-gauge aria-label="Sensor unavailable" value="Infinity" value-text="Unknown" label="Temperature"></lr-gauge>
  `)) as LyraGauge;
  expect(authored.getAttribute('aria-label')).to.equal('Sensor unavailable');
});

it('visibly abbreviates pathological labels without compressing glyphs and retains their full text', async () => {
  const label = 'A'.repeat(400);
  const valueText = 'B'.repeat(400);
  const el = (await fixture(html`<lr-gauge .label=${label} .valueText=${valueText}></lr-gauge>`)) as LyraGauge;
  const labelPart = el.shadowRoot!.querySelector('[part="label"]')!;
  const valuePart = el.shadowRoot!.querySelector('[part="value"]')!;

  await waitUntil(() => /^A{4,10}…$/u.test(labelPart.textContent!), 'the label shortens to the inner arc');
  expect(valuePart.textContent).to.match(/^B+…$/u);
  expect(labelPart.hasAttribute('textLength')).to.equal(false);
  expect(valuePart.hasAttribute('textLength')).to.equal(false);
  const base = el.shadowRoot!.querySelector('[part="base"]')!;
  expect(base.querySelector('title')?.textContent).to.equal(`${label}: ${valueText}`);
  expect(base.hasAttribute('title')).to.equal(false);
  expect(el.getAttribute('aria-label')).to.equal(label);
  expect(el.getAttribute('aria-valuetext')).to.equal(valueText);
});

it('provides an SVG title tooltip for truncated text in every shape', async () => {
  const fullLabel = 'A deliberately long gauge label';
  const fullValue = 'A deliberately long value that exceeds the width of the track';
  for (const shape of ['radial', 'ring', 'linear'] as const) {
    const el = (await fixture(html`<lr-gauge
      shape=${shape}
      .label=${fullLabel}
      .valueText=${fullValue}
    ></lr-gauge>`)) as LyraGauge;
    const svg = el.shadowRoot!.querySelector('svg')!;
    expect(svg.querySelector('title')?.textContent).to.equal(`${fullLabel}: ${fullValue}`);
    expect(svg.hasAttribute('title')).to.equal(false);
  }
});

it('localizes the full label/value text exposed by a truncated SVG tooltip', async () => {
  const el = (await fixture(html`<lr-gauge
    label="A deliberately long gauge label"
    value-text="A deliberately long value"
  ></lr-gauge>`)) as LyraGauge;
  el.strings = { gaugeValueLabel: '{value} for {label}' };
  await el.updateComplete;

  expect(el.shadowRoot!.querySelector('svg title')?.textContent).to.equal(
    'A deliberately long value for A deliberately long gauge label',
  );
});

it('reflects value/min/max as ARIA meter attributes', async () => {
  const el = (await fixture(
    html`<lr-gauge value="30" min="0" max="50" label="CPU"></lr-gauge>`,
  )) as LyraGauge;
  expect(el.getAttribute('role')).to.equal('meter');
  expect(el.getAttribute('aria-valuenow')).to.equal('30');
  expect(el.getAttribute('aria-valuemin')).to.equal('0');
  expect(el.getAttribute('aria-valuemax')).to.equal('50');
  expect(el.getAttribute('aria-label')).to.equal('CPU');
});

it('preserves an author-supplied host role while keeping the finite value contract current', async () => {
  const el = (await fixture(html`
    <lr-gauge role="progressbar" aria-label="Upload" value="30" min="0" max="50"></lr-gauge>
  `)) as LyraGauge;
  expect(el.getAttribute('role')).to.equal('progressbar');
  expect(el.getAttribute('aria-valuenow')).to.equal('30');

  el.value = 40;
  await el.updateComplete;
  expect(el.getAttribute('role')).to.equal('progressbar');
  expect(el.getAttribute('aria-valuenow')).to.equal('40');

  el.removeAttribute('role');
  await el.updateComplete;
  expect(el.getAttribute('role')).to.equal('meter');
});

it('preserves an explicit host accessible name instead of replacing it with the visible label', async () => {
  const el = (await fixture(html`
    <lr-gauge aria-label="Overall quality score" label="Score" value="82"></lr-gauge>
  `)) as LyraGauge;

  expect(el.getAttribute('aria-label')).to.equal('Overall quality score');
});

it('provides a localized accessible name when neither label nor host aria-label is set', async () => {
  const el = (await fixture(html`<lr-gauge value="30"></lr-gauge>`)) as LyraGauge;
  expect(el.getAttribute('aria-label')).to.equal('Gauge');
  el.strings = { gaugeLabel: 'Messwert' };
  await el.updateComplete;
  expect(el.getAttribute('aria-label')).to.equal('Messwert');
});

it('reacts to late host aria-label replacement and removal', async () => {
  const el = (await fixture(html`<lr-gauge label="CPU" value="30"></lr-gauge>`)) as LyraGauge;
  el.setAttribute('aria-label', 'Processor load');
  await el.updateComplete;
  expect(el.getAttribute('aria-label')).to.equal('Processor load');

  el.removeAttribute('aria-label');
  await el.updateComplete;
  expect(el.getAttribute('aria-label')).to.equal('CPU');
});

it('normalizes a reversed min > max domain in aria-value* so it agrees with the visual fill instead of pinning aria-valuenow', async () => {
  const lowValue = (await fixture(
    html`<lr-gauge value="5" min="100" max="0"></lr-gauge>`,
  )) as LyraGauge;
  expect(lowValue.getAttribute('aria-valuemin')).to.equal('0');
  expect(lowValue.getAttribute('aria-valuemax')).to.equal('100');
  expect(lowValue.getAttribute('aria-valuenow')).to.equal('5');

  const highValue = (await fixture(
    html`<lr-gauge value="70" min="100" max="0"></lr-gauge>`,
  )) as LyraGauge;
  // Previously pinned to `max` (0) regardless of `value` -- now tracks the
  // normalized domain, matching `ratio`'s own normalization.
  expect(highValue.getAttribute('aria-valuenow')).to.equal('70');
});

it('clamps the visual fill to [0,1] of the range and stops the arc at the sweep end', async () => {
  const el = (await fixture(html`<lr-gauge value="200" max="100"></lr-gauge>`)) as LyraGauge;
  const fill = el.shadowRoot!.querySelector('[part="fill"]') as SVGPathElement | HTMLElement;
  expect((fill) != null).to.equal(true);
  // ratio clamps to 1, so the dash pattern must be fully revealed (offset 0) —
  // i.e. the fill arc actually stops at the sweep's end point, not just "exists".
  expect(Number(fill.getAttribute('stroke-dashoffset'))).to.equal(0);
  // aria-valuenow must stay within [aria-valuemin, aria-valuemax] like the visual fill —
  // an out-of-range value announced verbatim is an invalid ARIA meter state.
  expect(el.getAttribute('aria-valuenow')).to.equal('100');
});

it('accounts for a nonzero min when computing the fill ratio', async () => {
  const el = (await fixture(html`<lr-gauge value="30" min="20" max="40"></lr-gauge>`)) as LyraGauge;
  const fill = el.shadowRoot!.querySelector('[part="fill"]') as SVGPathElement;
  const arcLength = (270 / 360) * 2 * Math.PI * 40;

  // ratio = (30 - 20) / (40 - 20) = 0.5
  expect(Number(fill.getAttribute('stroke-dashoffset'))).to.be.closeTo(arcLength * 0.5, 0.001);

  el.value = 15; // below min -> ratio clamps to 0, not a negative/overshot dashoffset
  await el.updateComplete;
  expect(Number(fill.getAttribute('stroke-dashoffset'))).to.be.closeTo(arcLength, 0.001);
});

it('renders the midpoint of the full finite number range at half fill', async () => {
  const el = (await fixture(html`
    <lr-gauge
      value="0"
      min=${-Number.MAX_VALUE}
      max=${Number.MAX_VALUE}
    ></lr-gauge>
  `)) as LyraGauge;
  const fill = el.shadowRoot!.querySelector('[part="fill"]') as SVGPathElement;
  const arcLength = (270 / 360) * 2 * Math.PI * 40;
  expect(Number(fill.getAttribute('stroke-dashoffset'))).to.be.closeTo(arcLength * 0.5, 0.001);
});

it('guards against a degenerate min===max range instead of a NaN/Infinity dashoffset', async () => {
  const el = (await fixture(html`<lr-gauge value="50" min="50" max="50"></lr-gauge>`)) as LyraGauge;
  const fill = el.shadowRoot!.querySelector('[part="fill"]') as SVGPathElement;

  const dashoffset = Number(fill.getAttribute('stroke-dashoffset'));
  expect(dashoffset).to.not.be.NaN;
  expect(Number.isFinite(dashoffset)).to.be.true;
  expect(el.getAttribute('role')).to.equal('img');
  expect(el.hasAttribute('aria-valuenow')).to.equal(false);
  expect(el.hasAttribute('aria-valuemin')).to.equal(false);
  expect(el.hasAttribute('aria-valuemax')).to.equal(false);
  expect(el.getAttribute('aria-label')).to.equal('Gauge: 50');
});

it('formats the visible fallback value with the effective locale', async () => {
  const el = (await fixture(
    html`<lr-gauge locale="de-DE" value="1234.5" max="2000" label="Score"></lr-gauge>`,
  )) as LyraGauge;
  expect(el.shadowRoot!.querySelector('[part="value"]')!.textContent).to.equal('1.234,5');
});

it('guards against a NaN/undefined value instead of leaking "NaN" into aria-valuenow and stroke-dashoffset', async () => {
  const el = (await fixture(html`<lr-gauge value="30" max="100"></lr-gauge>`)) as LyraGauge;
  el.value = undefined as unknown as number;
  await el.updateComplete;

  expect(el.hasAttribute('aria-valuenow')).to.be.false;
  const fill = el.shadowRoot!.querySelector('[part="fill"]') as SVGPathElement;
  expect(fill.getAttribute('stroke-dashoffset')).to.not.equal('NaN');
  expect(Number(fill.getAttribute('stroke-dashoffset'))).to.not.be.NaN;
});

it('renders a finite dashoffset instead of NaN when max is Infinity', async () => {
  const el = (await fixture(html`<lr-gauge value="5" max="Infinity"></lr-gauge>`)) as LyraGauge;
  const fill = el.shadowRoot!.querySelector('[part="fill"]')!;
  expect(fill.getAttribute('stroke-dashoffset')).to.not.include('NaN');
});

it('blanks the value part instead of printing the literal word when value is Infinity or -Infinity', async () => {
  const positive = (await fixture(html`<lr-gauge value="Infinity" max="100"></lr-gauge>`)) as LyraGauge;
  const positiveValue = positive.shadowRoot!.querySelector('[part="value"]')!;
  expect(positiveValue.textContent).to.equal('');

  const negative = (await fixture(html`<lr-gauge value="-Infinity" max="100"></lr-gauge>`)) as LyraGauge;
  const negativeValue = negative.shadowRoot!.querySelector('[part="value"]')!;
  expect(negativeValue.textContent).to.equal('');
});

it('does not emit an Infinity aria-valuemax', async () => {
  const el = (await fixture(html`<lr-gauge value="5" max="Infinity"></lr-gauge>`)) as LyraGauge;
  expect(el.getAttribute('aria-valuemax')).to.not.equal('Infinity');
});

it('treats a reversed min > max as an empty/zero ratio instead of a negative one', async () => {
  const el = (await fixture(html`<lr-gauge value="5" min="100" max="0"></lr-gauge>`)) as LyraGauge;
  const fill = el.shadowRoot!.querySelector('[part="fill"]')!;
  const dashoffset = Number(fill.getAttribute('stroke-dashoffset'));
  expect(dashoffset).to.be.at.least(0);
});

it('drives the radial fill via a fixed-length dasharray with dashoffset derived from ratio', async () => {
  const el = (await fixture(
    html`<lr-gauge value="0" min="0" max="100"></lr-gauge>`,
  )) as LyraGauge;
  const fill = el.shadowRoot!.querySelector('[part="fill"]') as SVGPathElement;
  const arcLength = (270 / 360) * 2 * Math.PI * 40;

  // At ratio 0 the fill must be fully hidden (offset == full arc length).
  expect(Number(fill.getAttribute('stroke-dashoffset'))).to.be.closeTo(arcLength, 0.001);
  expect(Number(fill.getAttribute('stroke-dasharray'))).to.be.closeTo(arcLength, 0.001);

  el.value = 50;
  await el.updateComplete;
  expect(Number(fill.getAttribute('stroke-dashoffset'))).to.be.closeTo(arcLength * 0.5, 0.001);
  // the `d` geometry itself must stay constant across value updates —
  // only stroke-dashoffset should change.
  const dAtHalf = fill.getAttribute('d');

  el.value = 90;
  await el.updateComplete;
  expect(Number(fill.getAttribute('stroke-dashoffset'))).to.be.closeTo(arcLength * 0.1, 0.001);
  expect(fill.getAttribute('d')).to.equal(dAtHalf);
});

it('drives the linear fill via a fixed-length dasharray with dashoffset derived from ratio', async () => {
  const el = (await fixture(
    html`<lr-gauge shape="linear" value="0" min="0" max="100"></lr-gauge>`,
  )) as LyraGauge;
  const fill = el.shadowRoot!.querySelector('[part="fill"]') as SVGLineElement;

  expect(Number(fill.getAttribute('stroke-dashoffset'))).to.be.closeTo(100, 0.001);
  expect(Number(fill.getAttribute('stroke-dasharray'))).to.be.closeTo(100, 0.001);

  el.value = 25;
  await el.updateComplete;
  expect(Number(fill.getAttribute('stroke-dashoffset'))).to.be.closeTo(75, 0.001);
  const x2AtQuarter = fill.getAttribute('x2');

  el.value = 60;
  await el.updateComplete;
  expect(Number(fill.getAttribute('stroke-dashoffset'))).to.be.closeTo(40, 0.001);
  // x2 stays fixed now — the dashoffset carries the animated progress instead.
  expect(fill.getAttribute('x2')).to.equal(x2AtQuarter);
});

it('renders fill transitions for every gauge shape and disables them under reduced motion', async () => {
  await setReducedMotion('no-preference');
  try {
    const fills = await Promise.all(
      (['radial', 'ring', 'linear'] as const).map(async (shape) => {
        const el = (await fixture(
          html`<lr-gauge shape=${shape} value="10" min="0" max="100"></lr-gauge>`,
        )) as LyraGauge;
        return {
          shape,
          fill: el.shadowRoot!.querySelector('[part="fill"]') as SVGElement,
        };
      }),
    );

    for (const { shape, fill } of fills) {
      const fullMotion = getComputedStyle(fill);
      expect(fullMotion.transitionProperty, shape).to.equal('stroke-dashoffset');
      expect(fullMotion.transitionDuration, shape).to.not.equal('0s');
    }

    await setReducedMotion('reduce');
    await new Promise<void>((resolve) => requestAnimationFrame(() => requestAnimationFrame(() => resolve())));
    expect(matchMedia('(prefers-reduced-motion: reduce)').matches).to.equal(true);

    for (const { shape, fill } of fills) {
      const reducedMotion = getComputedStyle(fill);
      expect(reducedMotion.transitionProperty, shape).to.equal('none');
      expect(reducedMotion.transitionDuration, shape).to.equal('0s');
    }
  } finally {
    await setReducedMotion('no-preference');
  }
});

it('renders a linear track when shape is linear', async () => {
  const el = (await fixture(
    html`<lr-gauge shape="linear" value="10" max="100" label="Battery"></lr-gauge>`,
  )) as LyraGauge;
  expect(el.shadowRoot!.querySelector('[part="track"]')).to.exist;
  const valueEl = el.shadowRoot!.querySelector('[part="value"]');
  const labelEl = el.shadowRoot!.querySelector('[part="label"]');
  expect((valueEl) != null).to.equal(true);
  expect(valueEl!.textContent).to.equal('10');
  expect((labelEl) != null).to.equal(true);
  expect(labelEl!.textContent).to.equal('Battery');
});

it('renders a full-circle ring with circumference-based progress when shape is ring', async () => {
  const el = (await fixture(
    html`<lr-gauge shape="ring" value="25" max="100" label="Score"></lr-gauge>`,
  )) as LyraGauge;
  const track = el.shadowRoot!.querySelector('[part="track"]') as SVGCircleElement;
  const fill = el.shadowRoot!.querySelector('[part="fill"]') as SVGCircleElement;
  const circumference = 2 * Math.PI * 40;
  expect(track.tagName.toLowerCase()).to.equal('circle');
  expect(Number(fill.getAttribute('stroke-dasharray'))).to.be.closeTo(circumference, 0.001);
  expect(Number(fill.getAttribute('stroke-dashoffset'))).to.be.closeTo(circumference * 0.75, 0.001);
  expect(fill.getAttribute('transform')).to.equal('rotate(-90 50 50)');
});

// A test asserting `styles.cssText` contains that declaration verbatim used to sit here. It was
// removed rather than updated for the private-token rename: matching stylesheet TEXT proves only
// that a string appears in a source file, never that the rule reaches the element or that the
// fallback chain resolves -- silently-inert CSS is invisible to exactly that kind of assertion.
// The describe block below already proves the public end of the chain by rendered result across
// all three shapes, and the variant/threshold tests cover the middle link the same way.

describe('--lr-gauge-fill reaches the rendered [part="fill"] stroke', () => {
  for (const shape of ['radial', 'ring', 'linear'] as const) {
    it(`retints the ${shape} fill stroke via the cssprop`, async () => {
      const el = (await fixture(
        html`<lr-gauge shape=${shape} value="30" min="0" max="100"></lr-gauge>`,
      )) as LyraGauge;
      el.style.setProperty('--lr-gauge-fill', 'rgb(10, 20, 30)');
      await el.updateComplete;
      const fill = el.shadowRoot!.querySelector('[part="fill"]') as SVGElement;
      expect(getComputedStyle(fill).stroke).to.equal('rgb(10, 20, 30)');
    });
  }

  it('renders byte-identically to the brand token default when unset', async () => {
    const el = (await fixture(html`<lr-gauge value="30" min="0" max="100"></lr-gauge>`)) as LyraGauge;
    const fill = el.shadowRoot!.querySelector('[part="fill"]') as SVGElement;
    const unset = getComputedStyle(fill).stroke;
    el.style.setProperty('--lr-gauge-fill', 'var(--lr-color-brand)');
    await el.updateComplete;
    expect(getComputedStyle(fill).stroke).to.equal(unset);
  });
});

describe('per-variant fill cssprop indirection', () => {
  it('retints only the danger variant fill via --lr-gauge-danger-fill, leaving --lr-gauge-fill unset and the danger token unread', async () => {
    const el = (await fixture(
      html`<lr-gauge variant="danger" value="30" min="0" max="100"></lr-gauge>`,
    )) as LyraGauge;
    el.style.setProperty('--lr-gauge-danger-fill', 'rgb(10, 20, 30)');
    await el.updateComplete;
    const fill = el.shadowRoot!.querySelector('[part="fill"]') as SVGElement;
    expect(getComputedStyle(fill).stroke).to.equal('rgb(10, 20, 30)');
  });

  it('does not retint the success variant when only --lr-gauge-danger-fill is set', async () => {
    const el = (await fixture(
      html`<lr-gauge variant="success" value="30" min="0" max="100"></lr-gauge>`,
    )) as LyraGauge;
    const fill = el.shadowRoot!.querySelector('[part="fill"]') as SVGElement;
    const unset = getComputedStyle(fill).stroke;
    el.style.setProperty('--lr-gauge-danger-fill', 'rgb(10, 20, 30)');
    await el.updateComplete;
    expect(getComputedStyle(fill).stroke).to.equal(unset);
  });

  it('lets --lr-gauge-fill still outrank a per-variant override, unchanged from its existing highest-priority role', async () => {
    const el = (await fixture(
      html`<lr-gauge variant="danger" value="30" min="0" max="100"></lr-gauge>`,
    )) as LyraGauge;
    el.style.setProperty('--lr-gauge-danger-fill', 'rgb(10, 20, 30)');
    el.style.setProperty('--lr-gauge-fill', 'rgb(40, 50, 60)');
    await el.updateComplete;
    const fill = el.shadowRoot!.querySelector('[part="fill"]') as SVGElement;
    expect(getComputedStyle(fill).stroke).to.equal('rgb(40, 50, 60)');
  });

  it('renders byte-identically to the pre-indirection output for every variant when the new cssprops are unset', async () => {
    for (const variant of ['neutral', 'brand', 'success', 'warning', 'danger'] as const) {
      expect(await toneStroke(variant)).to.equal(
        await fillStroke(
          (await fixture(html`<lr-gauge variant=${variant}></lr-gauge>`)) as LyraGauge,
        ),
      );
    }
  });
});

describe('thresholds', () => {
  it('defaults to an empty array and the brand variant, leaving committed behavior unchanged', async () => {
    const el = (await fixture(html`<lr-gauge value="30" min="0" max="100"></lr-gauge>`)) as LyraGauge;
    expect(el.thresholds.length).to.equal(0);
    expect(el.variant).to.equal('brand');
    const fill = el.shadowRoot!.querySelector('[part="fill"]') as SVGElement;
    const unset = getComputedStyle(fill).stroke;
    el.style.setProperty('--lr-gauge-fill', 'var(--lr-color-brand)');
    await el.updateComplete;
    expect(getComputedStyle(fill).stroke).to.equal(unset);
  });

  it('supports a higher-is-worse mapping (CPU: success at low load, warning then danger as load rises)', async () => {
    const el = (await fixture(html`<lr-gauge value="10" max="100"></lr-gauge>`)) as LyraGauge;
    el.thresholds = [
      { at: 0, variant: 'success' },
      { at: 70, variant: 'warning' },
      { at: 90, variant: 'danger' },
    ];
    await el.updateComplete;
    expect(await fillStroke(el)).to.equal(await toneStroke('success'));

    el.value = 75;
    expect(await fillStroke(el)).to.equal(await toneStroke('warning'));

    el.value = 95;
    expect(await fillStroke(el)).to.equal(await toneStroke('danger'));
  });

  it('supports a higher-is-better mapping (battery: danger at low charge, warning then success as charge rises)', async () => {
    const el = (await fixture(html`<lr-gauge value="10" max="100"></lr-gauge>`)) as LyraGauge;
    el.thresholds = [
      { at: 0, variant: 'danger' },
      { at: 20, variant: 'warning' },
      { at: 50, variant: 'success' },
    ];
    await el.updateComplete;
    expect(await fillStroke(el)).to.equal(await toneStroke('danger'));

    el.value = 30;
    expect(await fillStroke(el)).to.equal(await toneStroke('warning'));

    el.value = 60;
    expect(await fillStroke(el)).to.equal(await toneStroke('success'));
  });

  it('falls back to variant when thresholds is empty', async () => {
    const el = (await fixture(html`<lr-gauge value="50" max="100"></lr-gauge>`)) as LyraGauge;
    el.variant = 'danger';
    el.thresholds = [];
    await el.updateComplete;
    expect(await fillStroke(el)).to.equal(await toneStroke('danger'));
  });

  it('falls back to variant when value is below every threshold entry', async () => {
    const el = (await fixture(html`<lr-gauge value="10" max="100"></lr-gauge>`)) as LyraGauge;
    el.variant = 'warning';
    el.thresholds = [{ at: 50, variant: 'danger' }];
    await el.updateComplete;
    expect(await fillStroke(el)).to.equal(await toneStroke('warning'));
  });

  it('sorts thresholds by at regardless of authored order', async () => {
    const el = (await fixture(html`<lr-gauge value="75" max="100"></lr-gauge>`)) as LyraGauge;
    const outOfOrder: LyraGaugeThreshold[] = [
      { at: 90, variant: 'danger' },
      { at: 0, variant: 'success' },
      { at: 70, variant: 'warning' },
    ];
    el.thresholds = outOfOrder;
    await el.updateComplete;
    expect(await fillStroke(el)).to.equal(await toneStroke('warning'));
  });

  it('ignores a threshold entry with a non-finite at instead of matching or throwing', async () => {
    const el = (await fixture(html`<lr-gauge value="50" max="100"></lr-gauge>`)) as LyraGauge;
    el.thresholds = [
      { at: 0, variant: 'success' },
      { at: Number.NaN, variant: 'danger' },
    ];
    await el.updateComplete;
    expect(await fillStroke(el)).to.equal(await toneStroke('success'));
  });

  it('matches an entry whose at exactly equals the current value (inclusive <=)', async () => {
    const el = (await fixture(html`<lr-gauge value="70" max="100"></lr-gauge>`)) as LyraGauge;
    el.thresholds = [
      { at: 0, variant: 'success' },
      { at: 70, variant: 'warning' },
    ];
    await el.updateComplete;
    expect(await fillStroke(el)).to.equal(await toneStroke('warning'));
  });

  it('does not mutate the variant property or its reflected attribute when a threshold overrides the rendered color', async () => {
    const el = (await fixture(html`<lr-gauge value="95" max="100"></lr-gauge>`)) as LyraGauge;
    el.thresholds = [
      { at: 0, variant: 'success' },
      { at: 90, variant: 'danger' },
    ];
    await el.updateComplete;
    expect(el.variant).to.equal('brand');
    expect(el.getAttribute('variant')).to.equal('brand');
    expect(await fillStroke(el)).to.equal(await toneStroke('danger'));
  });
});

it('omits the label part in linear mode when label is empty', async () => {
  const el = (await fixture(
    html`<lr-gauge shape="linear" value="5" max="100"></lr-gauge>`,
  )) as LyraGauge;
  expect((el.shadowRoot!.querySelector('[part="label"]')) == null).to.be.true;
});

it('exposes a base part on the render root for both radial and linear', async () => {
  const radial = (await fixture(html`<lr-gauge></lr-gauge>`)) as LyraGauge;
  expect(radial.shadowRoot!.querySelector('[part="base"]')).to.exist;

  const linear = (await fixture(html`<lr-gauge shape="linear"></lr-gauge>`)) as LyraGauge;
  expect(linear.shadowRoot!.querySelector('[part="base"]')).to.exist;
});

it('sets aria-valuetext from valueText and clears it when unset', async () => {
  const el = (await fixture(html`<lr-gauge value="72" max="100"></lr-gauge>`)) as LyraGauge;
  expect(el.hasAttribute('aria-valuetext')).to.be.false;

  el.valueText = '72°F';
  await el.updateComplete;
  expect(el.getAttribute('aria-valuetext')).to.equal('72°F');

  el.valueText = undefined;
  await el.updateComplete;
  expect(el.hasAttribute('aria-valuetext')).to.be.false;
});

it('falls back to the numeric value when valueText is cleared to an empty string', async () => {
  const el = (await fixture(html`<lr-gauge value="72" max="100"></lr-gauge>`)) as LyraGauge;
  el.valueText = '72°F';
  await el.updateComplete;

  el.valueText = '';
  await el.updateComplete;
  const valueEl = el.shadowRoot!.querySelector('[part="value"]')!;
  expect(valueEl.textContent).to.equal('72');
  expect(el.hasAttribute('aria-valuetext')).to.be.false;
});

it('hides the SVG value/label text from the accessibility tree in both radial and linear modes', async () => {
  const radial = (await fixture(
    html`<lr-gauge value="30" max="100" label="CPU"></lr-gauge>`,
  )) as LyraGauge;
  const radialValue = radial.shadowRoot!.querySelector('[part="value"]')!;
  const radialLabel = radial.shadowRoot!.querySelector('[part="label"]')!;
  expect(radialValue.getAttribute('aria-hidden')).to.equal('true');
  expect(radialLabel.getAttribute('aria-hidden')).to.equal('true');

  const linear = (await fixture(
    html`<lr-gauge shape="linear" value="30" max="100" label="CPU"></lr-gauge>`,
  )) as LyraGauge;
  const linearValue = linear.shadowRoot!.querySelector('[part="value"]')!;
  const linearLabel = linear.shadowRoot!.querySelector('[part="label"]')!;
  expect(linearValue.getAttribute('aria-hidden')).to.equal('true');
  expect(linearLabel.getAttribute('aria-hidden')).to.equal('true');
});

it('is accessible', async () => {
  const el = (await fixture(
    html`<lr-gauge value="30" max="100" label="CPU"></lr-gauge>`,
  )) as LyraGauge;
  await expect(el).to.be.accessible();
});

it('is accessible in linear mode', async () => {
  const el = (await fixture(
    html`<lr-gauge shape="linear" value="30" max="100" label="CPU"></lr-gauge>`,
  )) as LyraGauge;
  await expect(el).to.be.accessible();
});

it('keeps the linear label and value inside the rendered gauge under RTL', async () => {
  const wrapper = await fixture<HTMLDivElement>(html`
    <div dir="rtl"><lr-gauge shape="linear" label="Battery" value="50" max="100"></lr-gauge></div>
  `);
  const el = wrapper.querySelector('lr-gauge')!;
  const frame = el.getBoundingClientRect();
  for (const part of ['label', 'value']) {
    const bounds = el.shadowRoot!.querySelector(`[part="${part}"]`)!.getBoundingClientRect();
    expect(bounds.left, part).to.be.at.least(frame.left - 1.05);
    expect(bounds.right, part).to.be.at.most(frame.right + 1.05);
  }
});

for (const shape of ['radial', 'ring', 'linear'] as const) {
  it(`fits long unbroken visible label/value text inside the rendered ${shape} gauge`, async () => {
    const token = `GAUGE_${'IDENTIFIER'.repeat(40)}`;
    const el = (await fixture(html`
      <lr-gauge
        shape=${shape}
        label=${token}
        value="50"
        .valueText=${token}
      ></lr-gauge>
    `)) as LyraGauge;
    await el.updateComplete;
    const frame = el.getBoundingClientRect();
    for (const part of ['label', 'value']) {
      const bounds = el.shadowRoot!.querySelector(`[part="${part}"]`)!.getBoundingClientRect();
      const margin = frame.width * 0.06;
      expect(bounds.left, part).to.be.at.least(frame.left - margin);
      expect(bounds.right, part).to.be.at.most(frame.right + margin);
    }
  });
}

for (const shape of ['radial', 'linear', 'ring'] as const) {
  it(`preserves literal native SVG tooltip text and updates for ${shape}`, async () => {
    const text = 'Literal </title><script>throw 42</script> &amp; < > \r\n العربية 😀';
    const el = (await fixture(html`<lr-gauge .shape=${shape} .label=${text} value-text="Value"></lr-gauge>`)) as LyraGauge;

    const assertTitle = (expected: string) => {
      const title = el.shadowRoot!.querySelector('title')!;
      expect(title.textContent).to.equal(expected);
      expect(title.namespaceURI).to.equal('http://www.w3.org/2000/svg');
      expect(title.childElementCount).to.equal(0);
      expect(el.shadowRoot!.querySelectorAll('script').length).to.equal(0);
    };
    assertTitle(`${text}: Value`);
    el.label = `Updated ${text}`;
    await el.updateComplete;
    assertTitle(`Updated ${text}: Value`);
  });
}

describe('size ladder', () => {
  // The geometry each tier renders, hardcoded in px (root font-size is 16px) rather than re-derived
  // from the tokens the stylesheet reads, so a token edit cannot make this test agree with itself.
  // The whole gauge box is expressed in em, so one host font size settles the frame and both SVG
  // captions at once: 8em square for radial/ring, 12em by 1.5em for linear.
  const tiers = [
    { size: '2xs', fontSize: 10 },
    { size: 'xs', fontSize: 12 },
    { size: 's', fontSize: 13 },
    { size: 'm', fontSize: 14 },
    { size: 'l', fontSize: 18 },
    { size: 'xl', fontSize: 20 },
  ] as const;

  it('scales the frame and its captions together at every tier of the shared ladder', async () => {
    for (const tier of tiers) {
      const el = (await fixture(
        html`<lr-gauge size=${tier.size} value="50" max="100" label="CPU"></lr-gauge>`,
      )) as LyraGauge;
      const rect = el.getBoundingClientRect();

      expect(getComputedStyle(el).fontSize, `size=${tier.size} font-size`).to.equal(
        `${tier.fontSize}px`,
      );
      expect(rect.width, `size=${tier.size} inline size`).to.be.closeTo(tier.fontSize * 8, 0.5);
      expect(rect.height, `size=${tier.size} block size`).to.be.closeTo(tier.fontSize * 8, 0.5);
      expect(el.size, `size=${tier.size} readback`).to.equal(tier.size);

      // The comment above this describe block promises captions scale with the frame -- assert
      // it directly instead of trusting the frame-only checks above to imply it.
      const valueEl = el.shadowRoot!.querySelector('[part="value"]');
      const labelEl = el.shadowRoot!.querySelector('[part="label"]');
      expect(getComputedStyle(valueEl!).fontSize, `size=${tier.size} value caption`).to.equal(
        `${tier.fontSize}px`,
      );
      // Firefox quantizes computed font sizes to 1/60px, so a fractional caption is compared within
      // one of those units instead of as an exact string.
      expect(parseFloat(getComputedStyle(labelEl!).fontSize), `size=${tier.size} label caption`).to.be.closeTo(
        tier.fontSize * 0.625,
        1 / 60,
      );
    }
  });

  it('accepts the Web Awesome and Shoelace long-form tier spellings without normalizing them away', async () => {
    const aliases = [
      { alias: 'small', fontSize: 13 },
      { alias: 'medium', fontSize: 14 },
      { alias: 'large', fontSize: 18 },
    ] as const;

    for (const { alias, fontSize } of aliases) {
      const el = (await fixture(
        html`<lr-gauge size=${alias} value="50" max="100" label="CPU"></lr-gauge>`,
      )) as LyraGauge;

      expect(getComputedStyle(el).fontSize, `size=${alias} font-size`).to.equal(`${fontSize}px`);
      expect(el.getBoundingClientRect().width, `size=${alias} inline size`).to.be.closeTo(
        fontSize * 8,
        0.5,
      );
      // The CSS matches both spellings in one selector list, so the authored word survives.
      expect(el.size, `size=${alias} readback`).to.equal(alias);
      expect(el.getAttribute('size'), `size=${alias} attribute`).to.equal(alias);
    }
  });

  it('renders its pre-ladder geometry untouched while size is unset, even inside a smaller text context', async () => {
    const wrapper = (await fixture(html`
      <div style="font-size: 10px"><lr-gauge label="CPU" value="50" max="100"></lr-gauge></div>
    `)) as HTMLElement;
    const el = wrapper.querySelector('lr-gauge') as LyraGauge;
    await el.updateComplete;

    expect('size' in el, 'the opt-in property exists').to.equal(true);
    expect(el.size, 'unset readback').to.equal(undefined);
    expect(el.hasAttribute('size'), 'no attribute is invented').to.equal(false);
    // The ladder is explicit-only: with no tier the gauge still inherits the ambient text size and
    // draws the same 8em frame it drew before the ladder reached this component.
    expect(getComputedStyle(el).fontSize, 'inherited font-size').to.equal('10px');
    expect(el.getBoundingClientRect().width, 'inherited inline size').to.be.closeTo(80, 0.5);
    // The value caption follows the same inherited font-size (10px), not the document root
    // (16px in this test environment) -- the fix for the caption's previous root-anchored rem.
    const valueEl = el.shadowRoot!.querySelector('[part="value"]');
    expect(
      getComputedStyle(valueEl!).fontSize,
      'value caption follows the inherited font-size',
    ).to.equal('10px');
  });

  it('treats an unsupported tier as no size at all rather than snapping to one', async () => {
    const wrapper = (await fixture(html`
      <div style="font-size: 10px">
        <lr-gauge size="huge" label="CPU" value="50" max="100"></lr-gauge>
      </div>
    `)) as HTMLElement;
    const el = wrapper.querySelector('lr-gauge') as LyraGauge;
    await el.updateComplete;

    expect(el.size, 'unsupported readback').to.equal(undefined);
    expect(el.hasAttribute('size'), 'the stale attribute is removed').to.equal(false);
    expect(getComputedStyle(el).fontSize, 'inherited font-size').to.equal('10px');
  });

  it('tiers a linear gauge without disturbing its RTL orientation', async () => {
    const wrapper = (await fixture(html`
      <div dir="rtl">
        <lr-gauge shape="linear" size="s" value="40" max="100" label="Disk"></lr-gauge>
      </div>
    `)) as HTMLElement;
    const el = wrapper.querySelector('lr-gauge') as LyraGauge;
    await el.updateComplete;
    const rect = el.getBoundingClientRect();
    const fill = el.shadowRoot!.querySelector('[part="fill"]')!;

    expect(getComputedStyle(el).fontSize, 'tier font-size').to.equal('13px');
    expect(rect.width, 'linear inline size').to.be.closeTo(13 * 12, 0.5);
    expect(rect.height, 'linear block size').to.be.closeTo(13 * 1.5, 0.5);
    // Direction still owns which physical end the fill starts from; the tier only scales the box.
    expect(fill.getAttribute('x1'), 'RTL fill start').to.equal('100');
  });

  it('keeps its tier across a disconnect and reconnect', async () => {
    const el = (await fixture(
      html`<lr-gauge size="s" value="50" max="100" label="CPU"></lr-gauge>`,
    )) as LyraGauge;
    const parent = el.parentNode!;

    el.remove();
    parent.appendChild(el);
    await el.updateComplete;

    expect(el.size, 'readback after reconnect').to.equal('s');
    expect(el.getAttribute('size'), 'attribute after reconnect').to.equal('s');
    expect(getComputedStyle(el).fontSize, 'font-size after reconnect').to.equal('13px');
  });

  it('is accessible at a tier with a populated label and formatted value', async () => {
    const el = (await fixture(html`
      <lr-gauge size="l" value="72" max="100" label="CPU" value-text="72%"></lr-gauge>
    `)) as LyraGauge;

    expect(el.size, 'tier applied').to.equal('l');
    await expect(el).to.be.accessible();
  });
});

describe('linear caption sizing scales with the host font, not the document root', () => {
  it('renders the linear value/label captions at the same resolved font-size as before this fix, with no size tier and no ambient override', async () => {
    const el = (await fixture(
      html`<lr-gauge shape="linear" value="10" max="100" label="Battery"></lr-gauge>`,
    )) as LyraGauge;
    const rootFontSizePx = parseFloat(getComputedStyle(document.documentElement).fontSize);
    // The precondition this byte-identical claim relies on: with no size tier, the host's own
    // font-size is whatever it inherits, which in this fixture is the same as the document root's.
    expect(getComputedStyle(el).fontSize, 'host inherits the root font-size here').to.equal(
      `${rootFontSizePx}px`,
    );
    const valueEl = el.shadowRoot!.querySelector('[part="value"]');
    const labelEl = el.shadowRoot!.querySelector('[part="label"]');
    // 0.5rem before this fix, now 0.5em of the host's own (here: root-equal) font-size -- the same
    // resolved pixel value either way at this default tier.
    expect(getComputedStyle(valueEl!).fontSize, 'value caption').to.equal(
      `${rootFontSizePx * 0.5}px`,
    );
    expect(getComputedStyle(labelEl!).fontSize, 'label caption').to.equal(
      `${rootFontSizePx * 0.5}px`,
    );
  });

  it("scales the linear value/label captions with a caller's own font-size on the host, not just the document root", async () => {
    const wrapper = (await fixture(html`
      <div style="font-size: 4px">
        <lr-gauge shape="linear" value="10" max="100" label="Battery"></lr-gauge>
      </div>
    `)) as HTMLElement;
    const el = wrapper.querySelector('lr-gauge') as LyraGauge;
    await el.updateComplete;

    expect(getComputedStyle(el).fontSize, 'inherited host font-size').to.equal('4px');
    const valueEl = el.shadowRoot!.querySelector('[part="value"]');
    const labelEl = el.shadowRoot!.querySelector('[part="label"]');
    // Before this fix these stayed at 0.5rem (8px given a 16px root), overflowing the 6px-tall box
    // this ambient font-size produces below.
    expect(getComputedStyle(valueEl!).fontSize, 'value caption follows the host, not the root').to.equal(
      '2px',
    );
    expect(getComputedStyle(labelEl!).fontSize, 'label caption follows the host, not the root').to.equal(
      '2px',
    );
    const rect = el.getBoundingClientRect();
    expect(rect.height, 'linear block size at this ambient font-size').to.be.closeTo(6, 0.5);
    expect(
      parseFloat(getComputedStyle(valueEl!).fontSize),
      'caption fits inside the shrunk box',
    ).to.be.lessThan(rect.height);
  });

  it('scales the linear frame and its captions together at every tier of the shared ladder, never overflowing the box', async () => {
    const tiers = [
      { size: '2xs', fontSize: 10 },
      { size: 'xs', fontSize: 12 },
      { size: 's', fontSize: 13 },
      { size: 'm', fontSize: 14 },
      { size: 'l', fontSize: 18 },
      { size: 'xl', fontSize: 20 },
    ] as const;
    for (const tier of tiers) {
      const el = (await fixture(
        html`<lr-gauge shape="linear" size=${tier.size} value="40" max="100" label="Disk"></lr-gauge>`,
      )) as LyraGauge;
      const rect = el.getBoundingClientRect();
      const valueEl = el.shadowRoot!.querySelector('[part="value"]');
      const labelEl = el.shadowRoot!.querySelector('[part="label"]');

      expect(getComputedStyle(el).fontSize, `size=${tier.size} host font-size`).to.equal(
        `${tier.fontSize}px`,
      );
      expect(rect.height, `size=${tier.size} block size`).to.be.closeTo(tier.fontSize * 1.5, 0.5);
      // Half the host's own font-size at this tier -- a fixed 8px caption (this component's old,
      // root-anchored rendering) would not have scaled down at all across this loop.
      expect(getComputedStyle(valueEl!).fontSize, `size=${tier.size} value caption`).to.equal(
        `${tier.fontSize * 0.5}px`,
      );
      expect(getComputedStyle(labelEl!).fontSize, `size=${tier.size} label caption`).to.equal(
        `${tier.fontSize * 0.5}px`,
      );
      expect(
        parseFloat(getComputedStyle(valueEl!).fontSize),
        `size=${tier.size} caption fits the box`,
      ).to.be.lessThan(rect.height);
    }
  });
});

describe('withoutValue', () => {
  for (const shape of ['radial', 'ring', 'linear'] as const) {
    it(`renders the value caption by default in ${shape} mode`, async () => {
      const el = (await fixture(
        html`<lr-gauge shape=${shape} value="42" max="100"></lr-gauge>`,
      )) as LyraGauge;
      expect(el.withoutValue, `${shape} readback`).to.equal(false);
      const valueEl = el.shadowRoot!.querySelector('[part="value"]');
      expect(valueEl != null, `${shape} value caption exists`).to.equal(true);
      expect(valueEl!.textContent, `${shape} value caption text`).to.equal('42');
    });

    it(`omits the value caption in ${shape} mode with without-value, leaving the label caption alone`, async () => {
      const el = (await fixture(
        html`<lr-gauge shape=${shape} value="42" max="100" label="CPU" without-value></lr-gauge>`,
      )) as LyraGauge;
      expect(el.withoutValue, `${shape} readback`).to.equal(true);
      const valueEl = el.shadowRoot!.querySelector('[part="value"]');
      const labelEl = el.shadowRoot!.querySelector('[part="label"]');
      expect(valueEl == null, `${shape} value caption is omitted`).to.equal(true);
      expect(labelEl != null, `${shape} label caption still renders`).to.equal(true);
      expect(labelEl!.textContent, `${shape} label caption text`).to.equal('CPU');
    });
  }

  it('accepts a .withoutValue = true property binding the same way the without-value attribute does', async () => {
    const el = (await fixture(
      html`<lr-gauge .withoutValue=${true} value="10" max="100"></lr-gauge>`,
    )) as LyraGauge;
    expect(el.shadowRoot!.querySelector('[part="value"]') == null).to.equal(true);
  });

  it('leaves aria-valuenow/aria-valuemin/aria-valuemax/aria-valuetext/aria-label/role unaffected by omitting the decorative value caption', async () => {
    const shown = (await fixture(
      html`<lr-gauge value="72" min="0" max="100" value-text="72%" label="CPU"></lr-gauge>`,
    )) as LyraGauge;
    const hidden = (await fixture(
      html`<lr-gauge value="72" min="0" max="100" value-text="72%" label="CPU" without-value></lr-gauge>`,
    )) as LyraGauge;
    for (const attr of [
      'role',
      'aria-valuenow',
      'aria-valuemin',
      'aria-valuemax',
      'aria-valuetext',
      'aria-label',
    ]) {
      expect(hidden.getAttribute(attr), attr).to.equal(shown.getAttribute(attr));
    }
    expect(hidden.getAttribute('role')).to.equal('meter');
  });

  it('is accessible with without-value and a populated label', async () => {
    const el = (await fixture(html`
      <lr-gauge
        shape="linear"
        value="72"
        max="100"
        label="CPU"
        value-text="72%"
        without-value
      ></lr-gauge>
    `)) as LyraGauge;
    expect(el.withoutValue).to.equal(true);
    await expect(el).to.be.accessible();
  });
});

describe('bidi isolation of formatted captions', () => {
  function renderedBox(root: Element, needle: string): DOMRect {
    const walker = root.ownerDocument.createTreeWalker(root, NodeFilter.SHOW_TEXT);
    for (let node = walker.nextNode() as Text | null; node; node = walker.nextNode() as Text | null) {
      const index = node.data.indexOf(needle);
      if (index < 0) continue;
      const range = root.ownerDocument.createRange();
      range.setStart(node, index);
      range.setEnd(node, index + needle.length);
      return range.getBoundingClientRect();
    }
    throw new Error(`"${needle}" is not rendered in ${root.localName}`);
  }

  for (const shape of ['radial', 'linear', 'ring'] as const) {
    it(`keeps a number-first valueText in number-unit order under dir="rtl" (${shape})`, async () => {
      const wrapper = await fixture(html`<div dir="rtl" style="inline-size: 480px; font-size: 16px">
        <lr-gauge shape=${shape} value="40" value-text="2.4 MiB/s" label="Rate"></lr-gauge>
      </div>`);
      const el = wrapper.querySelector('lr-gauge') as LyraGauge;
      await el.updateComplete;
      const value = el.shadowRoot!.querySelector('[part="value"]')!;
      const text = value.textContent ?? '';
      expect(text.startsWith('2.4'), text).to.equal(true);
      expect(renderedBox(value, '2.4').left, `"${text}"`).to.be.below(renderedBox(value, 'M').left);
      if (shape === 'linear') {
        // The value keeps its end-of-track placement: the physical left edge under RTL.
        const svg = el.shadowRoot!.querySelector('svg')!.getBoundingClientRect();
        expect(value.getBoundingClientRect().left).to.be.below(svg.left + svg.width / 2);
      }
    });
  }
});

describe('hidden SVG part getBBox resilience', () => {
  const flushFit = async (el: LyraGauge): Promise<void> => {
    await el.updateComplete;
    await new Promise<void>((resolve) => setTimeout(resolve, 0));
    await el.updateComplete;
  };

  for (const throwOnHidden of [false, true] as const) {
    for (const shape of ['radial', 'ring', 'linear'] as const) {
      it(`tolerates hidden base and label parts in ${shape} mode${throwOnHidden ? ' when getBBox throws on hidden SVG' : ''}`, async () => {
        const sheet = new CSSStyleSheet();
        document.adoptedStyleSheets = [...document.adoptedStyleSheets, sheet];
        const errors: unknown[] = [];
        const onError = (event: ErrorEvent): void => {
          errors.push(event.error ?? event.message);
        };
        window.addEventListener('error', onError);
        const bboxDescriptor = Object.getOwnPropertyDescriptor(SVGGraphicsElement.prototype, 'getBBox')!;
        if (throwOnHidden) {
          const originalGetBBox = bboxDescriptor.value as (this: SVGGraphicsElement) => DOMRect;
          Object.defineProperty(SVGGraphicsElement.prototype, 'getBBox', {
            ...bboxDescriptor,
            value(this: SVGGraphicsElement): DOMRect {
              for (let node: Element | null = this; node; node = node.parentElement) {
                if (getComputedStyle(node).display === 'none') {
                  throw new DOMException('NS_ERROR_FAILURE');
                }
              }
              return originalGetBBox.call(this);
            },
          });
        }
        try {
          sheet.replaceSync('lr-gauge::part(base) { display: none; }');
          const hiddenBase = await fixture<LyraGauge>(
            html`<lr-gauge shape=${shape} value="72" label="CPU" value-text="72.4567890123456"></lr-gauge>`,
          );
          hiddenBase.style.inlineSize = '160px';
          hiddenBase.style.blockSize = '160px';
          hiddenBase.requestUpdate();
          await flushFit(hiddenBase);
          expect(errors).to.deep.equal([]);
          expect(hiddenBase.shadowRoot!.querySelectorAll('text[visibility="hidden"]').length).to.equal(0);
          hiddenBase.remove();

          sheet.replaceSync('lr-gauge::part(label) { display: none; }');
          const hiddenLabel = await fixture<LyraGauge>(
            html`<lr-gauge shape=${shape} value="72" label="CPU" value-text="72.4567890123456"></lr-gauge>`,
          );
          hiddenLabel.style.inlineSize = shape === 'linear' ? '240px' : '160px';
          hiddenLabel.requestUpdate();
          await flushFit(hiddenLabel);
          const valueEl = hiddenLabel.shadowRoot!.querySelector<SVGTextElement>('[part="value"]')!;
          if (shape === 'linear') {
            await waitUntil(
              () => valueEl.textContent === '72.4567890123456',
              'linear value caption did not fit across the available width when label is hidden',
            );
          } else {
            await waitUntil(() => {
              const box = valueEl.getBBox();
              const dx = Math.max(Math.abs(box.x - 50), Math.abs(box.x + box.width - 50));
              const dy = Math.max(Math.abs(box.y - 50), Math.abs(box.y + box.height - 50));
              return Math.hypot(dx, dy) <= 35;
            }, `${shape} value caption did not fit when label is hidden`);
          }
          expect(errors).to.deep.equal([]);
          expect(hiddenLabel.shadowRoot!.querySelectorAll('text[visibility="hidden"]').length).to.equal(0);
        } finally {
          if (throwOnHidden) {
            Object.defineProperty(SVGGraphicsElement.prototype, 'getBBox', bboxDescriptor);
          }
          window.removeEventListener('error', onError);
          document.adoptedStyleSheets = document.adoptedStyleSheets.filter((item) => item !== sheet);
        }
      });
    }
  }
});

describe('reflected variant and shape normalization', () => {
  it('restores default variant and shape when attributes are removed and repairs bogus tokens', async () => {
    const el = await fixture<LyraGauge>(
      html`<lr-gauge variant="danger" shape="linear" style="--lr-gauge-brand-fill: rgb(1, 2, 3)" value="50"></lr-gauge>`,
    );
    el.removeAttribute('variant');
    el.removeAttribute('shape');
    await el.updateComplete;
    expect(el.variant).to.equal('brand');
    expect(el.shape).to.equal('radial');
    expect(el.getAttribute('data-effective-variant')).to.equal('brand');
    expect(getComputedStyle(el.shadowRoot!.querySelector('[part="fill"]')!).stroke).to.equal('rgb(1, 2, 3)');

    el.setAttribute('variant', 'bogus');
    el.setAttribute('shape', 'bogus');
    await el.updateComplete;
    expect(el.variant).to.equal('brand');
    expect(el.getAttribute('variant')).to.equal('brand');
    expect(el.getAttribute('data-effective-variant')).to.equal('brand');
    expect(el.shape).to.equal('radial');
    expect(el.getAttribute('shape')).to.equal('radial');
  });
});

describe('neutral fill', () => {
  for (const mode of ['light', 'dark'] as const) {
    it(`differs from the brand and has contrast to the track and the surface in ${mode} mode`, async () => {
      for (const shape of ['radial', 'ring', 'linear'] as const) {
        const root = await fixture<HTMLElement>(html`<div>
          <lr-gauge data-lr-mode=${mode} shape=${shape} variant="neutral" value="50"></lr-gauge>
          <lr-gauge data-lr-mode=${mode} shape=${shape} variant="brand" value="50"></lr-gauge>
        </div>`);
        const [neutral, brand] = [...root.querySelectorAll<LyraGauge>('lr-gauge')];
        const fill = await fillStroke(neutral!);
        expect(fill).to.not.equal(await fillStroke(brand!));
        const track = getComputedStyle(neutral!.shadowRoot!.querySelector('[part="track"]')!).stroke;
        expect(contrastRatio(fill, track), 'track').to.be.at.least(3);
        expect(contrastRatio(fill, resolvedColorIn(neutral!.shadowRoot!, 'var(--lr-color-surface)')), 'surface').to.be.at.least(3);
      }
    });
  }

  it('takes back the brand-like fill through its own property', async () => {
    const el = await fixture<LyraGauge>(html`<lr-gauge variant="neutral" value="50"
      style="--lr-gauge-neutral-fill: var(--lr-color-neutral)"></lr-gauge>`);
    expect(await fillStroke(el)).to.equal(resolvedColorIn(el.shadowRoot!, 'var(--lr-color-neutral)'));
  });

  it('uses the system highlight color in forced colors', async () => {
    await setForcedColors('active');
    try {
      if (!matchMedia('(forced-colors: active)').matches) return;
      const el = await fixture<LyraGauge>(html`<lr-gauge variant="neutral" value="50"></lr-gauge>`);
      expect(await fillStroke(el)).to.equal(resolvedColorIn(el.shadowRoot!, 'Highlight'));
    } finally {
      await setForcedColors('none');
    }
  });
});
