import { expect, fixture, html } from '@open-wc/testing';
import { captureDeprecationWarnings } from '../../../../test/expected-deprecations.js';
import { setForcedColors } from '../../../../test/wtr-media.js';
import '../../lr-gauge.js';
import '../../../translations/ar/data.js';
import type { LyraGauge } from '../../lr-gauge.js';

function marks(gauge: LyraGauge, part: 'threshold' | 'target'): SVGLineElement[] {
  return Array.from(gauge.shadowRoot!.querySelectorAll<SVGLineElement>(`[part="${part}"]`));
}

it('keeps thresholds as fill colors unless a linear gauge opts into reference marks', async () => {
  const el = await fixture<LyraGauge>(html`<lr-gauge shape="linear" label="Reading" value="20"
    .thresholds=${[{ at: 10, variant: 'success' }]}></lr-gauge>`);
  expect(el.getAttribute('data-effective-variant')).to.equal('success');
  expect(marks(el, 'threshold')).to.have.length(0);
  expect(marks(el, 'target')).to.have.length(0);
  expect(el.getAttribute('aria-valuetext')).to.equal(null);
  expect(el.getAttribute('aria-description')).to.equal(null);

  el.withThresholds = true;
  el.target = 40;
  await el.updateComplete;
  expect(marks(el, 'threshold')).to.have.length(1);
  expect(marks(el, 'target')).to.have.length(1);

  for (const shape of ['ring', 'radial'] as const) {
    el.shape = shape;
    await el.updateComplete;
    expect(el.getAttribute('data-effective-variant')).to.equal('success');
    expect(marks(el, 'threshold')).to.have.length(0);
    expect(marks(el, 'target')).to.have.length(0);
    expect(el.getAttribute('aria-valuetext')).to.equal(null);
  }
});

it('shows sorted distinct finite thresholds in the normalized range and leaves current fill behavior intact', async () => {
  const thresholds = [
    { at: 40, variant: 'danger' },
    null,
    { at: 30, variant: 'invalid' },
    { at: -10, variant: 'neutral' },
    { at: 40, variant: 'success' },
    { at: Infinity, variant: 'warning' },
    { at: -20, variant: 'danger' },
    { at: '15', variant: 'success' },
    { at: 10, variant: 'warning' },
    { at: 41, variant: 'brand' },
  ];
  const el = await fixture<LyraGauge>(html`<lr-gauge shape="linear" label="Reading" value="45"
    min="40" max="-10" with-thresholds .thresholds=${thresholds}></lr-gauge>`);
  expect(el.getAttribute('data-effective-variant')).to.equal('brand');
  expect(marks(el, 'threshold').map((line) => line.x1.baseVal.value)).to.deep.equal([0, 40, 100]);
  expect(el.getAttribute('aria-valuenow')).to.equal('40');
  expect(el.getAttribute('aria-valuetext')).to.equal('45, Thresholds: -10, 10, and 40');
  expect(thresholds.map((threshold) => threshold?.at)).to.deep.equal([40, undefined, 30, -10, 40, Infinity, -20, '15', 10, 41]);
});

it('interprets zero as a target and removes the mark when the target cannot be placed on the track', async () => {
  const el = await fixture<LyraGauge>(html`<lr-gauge shape="linear" label="Reading"
    target="0" value="20"></lr-gauge>`);
  expect(el.target).to.equal(0);
  expect(marks(el, 'target').map((line) => line.x1.baseVal.value)).to.deep.equal([0]);
  expect(el.getAttribute('aria-valuetext')).to.equal('20, Target: 0');

  for (const target of [' ', 'invalid', 'Infinity', '-1', '101']) {
    el.setAttribute('target', target);
    await el.updateComplete;
    expect(marks(el, 'target'), target).to.have.length(0);
    expect(el.getAttribute('aria-valuetext'), target).to.equal(null);
  }

  el.target = 50;
  await el.updateComplete;
  expect(marks(el, 'target')).to.have.length(1);
  el.setAttribute('target', '50');
  el.removeAttribute('target');
  await el.updateComplete;
  expect(el.target).to.equal(undefined);
  expect(marks(el, 'target')).to.have.length(0);
  expect(el.getAttribute('aria-valuetext')).to.equal(null);
});

it('announces neutral, minimum, and maximum targets without changing the numeric reading or caption', async () => {
  const el = await fixture<LyraGauge>(html`<lr-gauge shape="linear" label="Reading"
    value="14" target="17" target-kind="floor"></lr-gauge>`);
  expect(el.getAttribute('aria-valuetext')).to.equal('14, Target: at least 17');
  expect(el.shadowRoot!.querySelector('[part="value"]')!.textContent).to.equal('14');
  expect(el.getAttribute('aria-labelledby')).to.equal(null);
  expect(el.getAttribute('aria-label')).to.equal('Reading');
  expect(el.getAttribute('aria-valuenow')).to.equal('14');
  expect(el.getAttribute('aria-valuemin')).to.equal('0');
  expect(el.getAttribute('aria-valuemax')).to.equal('100');
  await expect(el).to.be.accessible();

  el.targetKind = 'ceiling';
  await el.updateComplete;
  expect(el.getAttribute('aria-valuetext')).to.equal('14, Target: at most 17');

  el.removeAttribute('target-kind');
  await el.updateComplete;
  expect(el.targetKind).to.equal('neutral');
  expect(el.getAttribute('aria-valuetext')).to.equal('14, Target: 17');
});

it('formats target and thresholds in the effective locale and exposes string overrides', async () => {
  const el = await fixture<LyraGauge>(html`<lr-gauge shape="linear" locale="de-DE" label="Reading"
    value="1234.5" max="2000" target="1500.5" target-kind="floor" with-thresholds without-value
    .thresholds=${[{ at: 1200.5, variant: 'success' }]}
    .strings=${{ gaugeTargetFloor: 'Sollwert mindestens {target}', gaugeThresholds: 'Grenzwerte: {thresholds}' }}></lr-gauge>`);
  expect(el.getAttribute('aria-valuetext')).to.contain('1.234,5');
  expect(el.getAttribute('aria-valuetext')).to.contain('Sollwert mindestens 1.500,5');
  expect(el.getAttribute('aria-valuetext')).to.contain('Grenzwerte: 1.200,5');
  expect(el.shadowRoot!.querySelector('title')?.textContent).to.contain('Sollwert mindestens 1.500,5');
});

it('preserves value text and authored ARIA, and supplies marks as a description when it can', async () => {
  const el = await fixture<LyraGauge>(html`<lr-gauge shape="linear" aria-label="Measured pace"
    label="Speed" value="44" value-text="44 km/h" target="48" target-kind="ceiling"></lr-gauge>`);
  expect(el.shadowRoot!.querySelector('[part="value"]')!.textContent).to.equal('44 km/h');
  expect(el.getAttribute('aria-label')).to.equal('Measured pace');
  expect(el.getAttribute('aria-valuetext')).to.equal('44 km/h');
  expect(el.getAttribute('aria-description')).to.equal('Target: at most 48');

  el.setAttribute('aria-valuetext', 'Custom reading');
  el.setAttribute('aria-description', 'Custom description');
  el.value = 43;
  await el.updateComplete;
  expect(el.getAttribute('aria-valuetext')).to.equal('Custom reading');
  expect(el.getAttribute('aria-description')).to.equal('Custom description');

  el.removeAttribute('aria-valuetext');
  el.removeAttribute('aria-description');
  await el.updateComplete;
  expect(el.getAttribute('aria-valuetext')).to.equal('44 km/h');
  expect(el.getAttribute('aria-description')).to.equal('Target: at most 48');

  el.valueText = '';
  await el.updateComplete;
  expect(el.getAttribute('aria-valuetext')).to.equal('43, Target: at most 48');
  expect(el.getAttribute('aria-description')).to.equal(null);
});

it('describes visible reference marks when the reading is unavailable and hides them when the range collapses', async () => {
  const el = await fixture<LyraGauge>(html`<lr-gauge shape="linear" label="Reading"
    .value=${NaN} target="20" with-thresholds .thresholds=${[{ at: 15, variant: 'warning' }]}></lr-gauge>`);
  expect(el.getAttribute('role')).to.equal('img');
  expect(el.getAttribute('aria-valuetext')).to.equal(null);
  expect(el.getAttribute('aria-description')).to.equal('Target: 20, Thresholds: 15');
  expect(marks(el, 'threshold')).to.have.length(1);
  expect(marks(el, 'target')).to.have.length(1);

  el.min = 20;
  el.max = 20;
  await el.updateComplete;
  expect(el.getAttribute('aria-description')).to.equal(null);
  expect(marks(el, 'threshold')).to.have.length(0);
  expect(marks(el, 'target')).to.have.length(0);
});

it('positions and translates both marks along a compact right-to-left track', async () => {
  const wrapper = await fixture<HTMLDivElement>(html`<div dir="rtl" lang="ar">
    <lr-gauge shape="linear" style="inline-size: 100px" label="Reading" value="20" target="25"
      with-thresholds .thresholds=${[{ at: 60, variant: 'warning' }]}></lr-gauge></div>`);
  const el = wrapper.querySelector('lr-gauge')!;
  const track = el.shadowRoot!.querySelector('[part="track"]')!.getBoundingClientRect();
  const [threshold] = marks(el, 'threshold');
  const [target] = marks(el, 'target');
  expect(threshold!.getBoundingClientRect().left).to.be.closeTo(track.left + track.width * 0.4, 1);
  expect(target!.getBoundingClientRect().left).to.be.closeTo(track.left + track.width * 0.75, 1);
  const numbers = new Intl.NumberFormat('ar');
  expect(el.getAttribute('aria-valuetext')).to.contain(`القيمة المستهدفة: ${numbers.format(25)}`);
  expect(el.getAttribute('aria-valuetext')).to.contain(`قيم العتبة: ${numbers.format(60)}`);
});

it('uses visible system colors and distinct stroke geometry for reference marks', async () => {
  await setForcedColors('active');
  try {
    if (!matchMedia('(forced-colors: active)').matches) return;
    const wrapper = await fixture<HTMLDivElement>(html`<div>
      <lr-gauge shape="linear" label="Reading" value="20" target="50"
        with-thresholds .thresholds=${[{ at: 50, variant: 'warning' }]}></lr-gauge>
      <svg style="forced-color-adjust: none; stroke: CanvasText"></svg>
    </div>`);
    const el = wrapper.querySelector('lr-gauge')!;
    const [threshold] = marks(el, 'threshold');
    const [target] = marks(el, 'target');
    const systemStroke = getComputedStyle(wrapper.lastElementChild!).stroke;
    expect(getComputedStyle(threshold!).stroke).to.equal(systemStroke);
    expect(getComputedStyle(target!).stroke).to.equal(systemStroke);
    expect(target!.getBoundingClientRect().height).to.be.greaterThan(threshold!.getBoundingClientRect().height);
  } finally {
    await setForcedColors('none');
  }
});

it('reflects canonical with-thresholds without stamping show-thresholds and keeps deprecated show-thresholds working with one warning', async () => {
  const usage = [{ tag: 'lr-gauge', kind: 'property', name: 'showThresholds' }] as const;
  const canonicalWarnings = await captureDeprecationWarnings(usage, async () => {
    const el = await fixture<LyraGauge>(html`<lr-gauge shape="linear" label="Reading" value="20"
      .thresholds=${[{ at: 10, variant: 'success' }]}></lr-gauge>`);
    expect([el.withThresholds, el.showThresholds]).to.deep.equal([false, false]);
    expect([el.hasAttribute('with-thresholds'), el.hasAttribute('show-thresholds')]).to.deep.equal([false, false]);
    el.withThresholds = true;
    await el.updateComplete;
    expect([el.withThresholds, el.showThresholds, marks(el, 'threshold').length]).to.deep.equal([true, true, 1]);
    expect([el.hasAttribute('with-thresholds'), el.hasAttribute('show-thresholds')]).to.deep.equal([true, false]);
    el.withThresholds = false;
    await el.updateComplete;
    expect([el.hasAttribute('with-thresholds'), el.hasAttribute('show-thresholds'), marks(el, 'threshold').length]).to.deep.equal([false, false, 0]);
  });
  expect(canonicalWarnings.length).to.equal(0);

  const aliasWarnings = await captureDeprecationWarnings(usage, async () => {
    const el = await fixture<LyraGauge>(html`<lr-gauge shape="linear" label="Reading" value="20"
      show-thresholds .thresholds=${[{ at: 10, variant: 'success' }]}></lr-gauge>`);
    expect([el.withThresholds, el.showThresholds, marks(el, 'threshold').length]).to.deep.equal([true, true, 1]);
    expect(el.hasAttribute('with-thresholds')).to.equal(true);
    el.withThresholds = false;
    await el.updateComplete;
    expect([el.showThresholds, marks(el, 'threshold').length]).to.deep.equal([false, 0]);
    el.showThresholds = true;
    await el.updateComplete;
    expect([el.withThresholds, marks(el, 'threshold').length]).to.deep.equal([true, 1]);
  });
  expect(aliasWarnings.length).to.equal(1);
  expect(aliasWarnings[0]!.message).to.contain('with-thresholds');
});
