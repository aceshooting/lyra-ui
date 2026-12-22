import { expect, fixture, html } from '@open-wc/testing';
import { expectDevWarning } from '../../../../test/expected-dev-warnings.js';
import '../../lr-heatmap.js';
import type { LyraHeatmap } from '../../lr-heatmap.js';
import type { HeatmapAnnotation, HeatmapMatrixData } from './heatmap-model.js';

const data: HeatmapMatrixData = { kind: 'matrix', rowLabels: ['A', 'B'], colLabels: ['X', 'Y'], values: [[1, 2], [3, 4]] };
const stops = [{ value: 1, color: 'rgb(1, 2, 3)' }, { value: 4, color: 'rgb(4, 5, 6)' }];
const q = (el: LyraHeatmap, selector: string) => el.shadowRoot!.querySelector<HTMLElement>(selector)!;
const distance = (el: LyraHeatmap) => {
  const surface = q(el, '[part="canvas"]').getBoundingClientRect();
  const legend = q(el, '[part="legend"]').getBoundingClientRect();
  return Math.round(el.legendPlacement === 'top' ? surface.top - legend.bottom : legend.top - surface.bottom);
};

describe('lr-heatmap legend layout tokens', () => {
  it('sets the grid-to-legend distance on either edge, justify and swatch radius; defaults unchanged', async () => {
    const wrap = await fixture<HTMLElement>(html`<div style="inline-size: 480px">
      <lr-heatmap label="Load" .data=${data} .legendStops=${stops}></lr-heatmap>
      <lr-heatmap label="Load" .data=${data} .legendStops=${stops}
        style="--lr-heatmap-legend-offset: 20px; --lr-heatmap-legend-justify: space-between; --lr-heatmap-legend-swatch-radius: 50%"></lr-heatmap>
    </div>`);
    const [plain, themed] = Array.from(wrap.querySelectorAll('lr-heatmap')) as LyraHeatmap[];
    await themed!.updateComplete;
    expect(distance(plain!)).to.equal(4);
    expect(getComputedStyle(q(plain!, '[part="legend"]')).justifyContent).to.equal('normal');
    const probe = document.createElement('span');
    probe.style.borderRadius = 'var(--lr-radius-xs)';
    plain!.shadowRoot!.append(probe);
    expect(getComputedStyle(q(plain!, '[part="legend-swatch"]')).borderTopLeftRadius).to.equal(getComputedStyle(probe).borderTopLeftRadius);
    probe.remove();
    expect(distance(themed!)).to.equal(20);
    expect(getComputedStyle(q(themed!, '[part="legend"]')).justifyContent).to.equal('space-between');
    expect(getComputedStyle(q(themed!, '[part="legend-swatch"]')).borderTopLeftRadius).to.equal('50%');
    themed!.legendPlacement = 'top';
    await themed!.updateComplete;
    expect(distance(themed!)).to.equal(20);
  });

  it('applies --lr-heatmap-scroll-margin-block-start and --lr-heatmap-legend-font-variant-numeric tokens', async () => {
    const el = await fixture<LyraHeatmap>(html`
      <lr-heatmap
        label="Load"
        accessible-cells
        .data=${data}
        style="--lr-heatmap-scroll-margin-block-start: 48px"
      ></lr-heatmap>
    `);
    expect(getComputedStyle(el).scrollMarginTop).to.equal('48px');
    expect(getComputedStyle(q(el, '[part="canvas"]')).scrollMarginTop).to.equal('48px');
    expect(getComputedStyle(q(el, '[part="cell"]')).scrollMarginTop).to.equal('48px');
    expect(getComputedStyle(q(el, '[part="legend-lo"]')).fontVariantNumeric).to.equal('tabular-nums');
    expect(getComputedStyle(q(el, '[part="legend-hi"]')).fontVariantNumeric).to.equal('tabular-nums');

    el.style.setProperty('--lr-heatmap-legend-font-variant-numeric', 'normal');
    expect(getComputedStyle(q(el, '[part="legend-lo"]')).fontVariantNumeric).to.equal('normal');
    expect(getComputedStyle(q(el, '[part="legend-hi"]')).fontVariantNumeric).to.equal('normal');
  });

  it('handles sparse giant arrays for annotations and colorSteps without throwing on holes', async () => {
    expectDevWarning('lyra-collection-truncated:lr-heatmap:annotations');
    expectDevWarning('lyra-collection-truncated:lr-heatmap:colorSteps');
    const el = await fixture<LyraHeatmap>(html`<lr-heatmap label="Load" .data=${data}></lr-heatmap>`);
    el.annotations = new Array<HeatmapAnnotation>(1e7);
    el.colorSteps = new Array<string>(1e7);
    await el.updateComplete;
    expect(q(el, '[part="legend"]') !== null).to.equal(true);
    expect(el.shadowRoot!.querySelectorAll('[part="legend-annotation"]').length).to.equal(0);
  });
});
