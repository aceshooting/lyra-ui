import { recordScaleMeasurement } from '../../../../test/scale-budgets.js';
import { expect, fixture, html, waitUntil } from '@open-wc/testing';
import '../../lr-lite-chart.js';
import type { LyraLiteChart } from './lite-chart.class.js';
import { captureDeprecationWarnings, expectDeprecatedUsage } from '../../../../test/expected-deprecations.js';
import { expectDevWarning } from '../../../../test/expected-dev-warnings.js';
import { collectionTruncationWarningKey } from '../../../internal/collection-snapshot.js';
expectDevWarning(collectionTruncationWarningKey('lr-lite-chart', 'labels'));
expectDevWarning('lr-chart-series-cap');
// `scale` is the deprecated second spelling of `scaleType`.
expectDeprecatedUsage('lr-lite-chart', 'property', 'scale');

const labelsOf = (length: number): string[] => Array.from({ length }, (_, index) => `t${index}`);

async function mount(template: ReturnType<typeof html>): Promise<LyraLiteChart> {
  const el = await fixture<LyraLiteChart>(template);
  await waitUntil(() => {
    const chart = el as unknown as { plotWidth: number; plotHeight: number };
    return chart.plotWidth > 0 && chart.plotHeight > 0;
  });
  await el.updateComplete;
  return el;
}

/** Counts `Number.isFinite` calls -- the unit of work of the chart's per-value numeric guards. */
async function countFiniteChecks(body: () => Promise<void>): Promise<number> {
  const original = Number.isFinite;
  let count = 0;
  Number.isFinite = ((value: unknown) => {
    count += 1;
    return original(value);
  }) as typeof Number.isFinite;
  try {
    await body();
  } finally {
    Number.isFinite = original;
  }
  return count;
}

describe('lr-lite-chart deprecated scale spelling', () => {
  const data = { labels: ['a', 'b'], datasets: [{ label: 'S', data: [1, 100] }] };
  const heights = (el: LyraLiteChart) => [...el.shadowRoot!.querySelectorAll('[part="bar"]')]
    .map((bar) => Math.round(Number(bar.getAttribute('height'))));

  it('keeps the linear default, and draws the same bars from either attribute', async () => {
    const plain = await mount(html`<lr-lite-chart type="bar" .labels=${data.labels} .datasets=${data.datasets}></lr-lite-chart>`);
    expect([plain.scaleType, plain.scale]).to.deep.equal(['linear', 'linear']);
    const canonical = await mount(html`<lr-lite-chart type="bar" scale-type="sqrt" .labels=${data.labels} .datasets=${data.datasets}></lr-lite-chart>`);
    const old = await mount(html`<lr-lite-chart type="bar" scale="sqrt" .labels=${data.labels} .datasets=${data.datasets}></lr-lite-chart>`);
    expect(old.scaleType).to.equal('sqrt');
    expect(heights(old)).to.deep.equal(heights(canonical));
    expect(heights(old)).to.not.deep.equal(heights(plain));
    old.removeAttribute('scale');
    await old.updateComplete;
    expect(old.scaleType).to.equal('linear');
    expect(heights(old)).to.deep.equal(heights(plain));
  });

  it('shares one value between both spellings, so the last write wins', async () => {
    const el = await mount(html`<lr-lite-chart type="bar" scale="log" scale-type="sqrt" .labels=${data.labels} .datasets=${data.datasets}></lr-lite-chart>`);
    expect([el.scaleType, el.scale]).to.deep.equal(['sqrt', 'sqrt']);
    const compressed = heights(el);
    el.scale = 'linear';
    await el.updateComplete;
    expect(el.scaleType).to.equal('linear');
    expect(heights(el)).to.not.deep.equal(compressed);
    el.scaleType = 'sqrt';
    await el.updateComplete;
    expect(el.scale).to.equal('sqrt');
    expect(heights(el)).to.deep.equal(compressed);
  });

  it('warns once for scale and never for scale-type', async () => {
    const usage = [{ tag: 'lr-lite-chart', kind: 'property', name: 'scale' }] as const;
    expect(await captureDeprecationWarnings(usage, async () => {
      await fixture(html`<lr-lite-chart scale-type="sqrt"></lr-lite-chart>`);
    })).to.have.length(0);
    expect(await captureDeprecationWarnings(usage, async () => {
      const el = await fixture<LyraLiteChart>(html`<lr-lite-chart scale="sqrt"></lr-lite-chart>`);
      el.scale = 'linear';
    })).to.have.length(1);
  });
});

describe('lr-lite-chart logarithmic scale', () => {
  it('hands a custom tick formatter sub-decade log ticks without float noise', async () => {
    const seen: number[] = [];
    await mount(html`<lr-lite-chart type="line" scale-type="logarithmic" without-zero-baseline
      .labels=${['a', 'b', 'c', 'd']}
      .datasets=${[{ label: 'S', data: [0.25, 0.45, 0.7, 0.95] }]}
      .tickFormat=${(value: number) => {
        seen.push(value);
        return `${value} ms`;
      }}></lr-lite-chart>`);
    expect(seen.length).to.be.greaterThan(2);
    expect(seen.filter((value) => String(value).length > 8).map(String)).to.deep.equal([]);
  });

  it('finds the logarithmic floor once per data set, not once per plotted value', async () => {
    const data = Array.from({ length: 2_000 }, (_, index) => (index % 97) + 1);
    const el = await mount(html`<lr-lite-chart type="line" scale-type="logarithmic"
      .labels=${labelsOf(2_000)} .datasets=${[{ label: 'S', data }]}></lr-lite-chart>`);
    const checks = await countFiniteChecks(async () => {
      el.requestUpdate();
      await el.updateComplete;
    });
    expect(checks).to.be.lessThan(400_000);
  });

  it('builds its mark model once per data set, not per render or arrow key', async function () {
    this.timeout(30000); // Budget for a heavily loaded multi-browser host; the asserted bounds are unchanged.
    const data = Array.from({ length: 1_000 }, (_, index) => (index % 50) + 1);
    const el = await mount(html`<lr-lite-chart type="line"
      .labels=${labelsOf(1_000)} .datasets=${[{ label: 'S', data }]}></lr-lite-chart>`);
    const marks = () => (el as unknown as { model: { interactiveMarks(): unknown[] } }).model.interactiveMarks();
    const first = marks();
    el.requestUpdate();
    await el.updateComplete;
    expect(marks() === first).to.equal(true);
    el.datasets = [{ label: 'S', data: data.slice(0, 10) }];
    expect(marks() === first).to.equal(false);
  });
});


it('moves the roving mark without reevaluating the 100000-point chart', async () => {
  const datasets = [{ label: 'S', data: Array.from({ length: 100_000 }, (_, i) => i + 1) }];
  const el = await mount(html`<lr-lite-chart .labels=${labelsOf(100_000)} .datasets=${datasets}></lr-lite-chart>`);
  expect(el.labels.length).to.equal(10_000);
  expect(el.datasets[0]!.data.length).to.equal(10_000);
  const seam = el as unknown as { render(): unknown; onMarkFocus(index: number): void };
  const original = seam.render;
  let renders = 0;
  seam.render = function () { renders++; return original.call(this); };
  try {
    el.requestUpdate();
    await el.updateComplete;
    expect(renders, 'the counter sees a render').to.equal(1);
    renders = 0;
    seam.onMarkFocus(1);
    await el.updateComplete;
    expect(renders).to.equal(0);
    recordScaleMeasurement('lr-lite-chart', '100000 points focus move', { renders });
    expect(el.shadowRoot!.querySelector('[data-mark-index="0"]')!.getAttribute('tabindex')).to.equal('-1');
    expect(el.shadowRoot!.querySelector('[data-mark-index="1"]')!.getAttribute('tabindex')).to.equal('0');
  } finally { seam.render = original; }
});

it('does not retain the caller dataset array after snapshotting it', async () => {
  const datasets = [{ label: 'S', data: [1, 2] }];
  const el = await mount(html`<lr-lite-chart .labels=${['a', 'b']} .datasets=${datasets}></lr-lite-chart>`);
  expect(Object.values(el).filter((value) => value === datasets).length).to.equal(0);
});

it('bounds sampled records and scroll width while retaining an interior extremum', async () => {
  const data = Array.from({ length: 10_000 }, () => 1);
  data[4321] = 9999;
  const el = await mount(html`<lr-lite-chart layout="scroll" max-records="20"
    .labels=${labelsOf(data.length)} .datasets=${[{ label: 'S', data }]}></lr-lite-chart>`);
  const marks = el.shadowRoot!.querySelectorAll('[part="bar"]');
  expect(marks.length).to.be.at.most(20);
  expect(Array.from(marks, mark => Number(mark.getAttribute('data-index')))).to.include(4321);
  expect(el.shadowRoot!.querySelector('svg')!.getBoundingClientRect().width).to.be.lessThan(1000);
});


it('keeps the default record ceiling when maxRecords is unset or invalid', async () => {
  const data = Array.from({ length: 20 }, (_, index) => index + 1);
  const el = await mount(html`<lr-lite-chart layout="scroll" .labels=${labelsOf(20)}
    .datasets=${[{label:'S',data}]}></lr-lite-chart>`);
  expect(el.maxRecords).to.equal(1000);
  expect(el.shadowRoot!.querySelectorAll('[part="bar"]').length).to.equal(20);
  el.maxRecords = 4; await el.updateComplete;
  expect(el.shadowRoot!.querySelectorAll('[part="bar"]').length).to.be.at.most(4);
  el.maxRecords = Number.NaN; await el.updateComplete;
  expect(el.shadowRoot!.querySelectorAll('[part="bar"]').length).to.equal(20);
  el.setAttribute('max-records', '4'); await el.updateComplete;
  el.removeAttribute('max-records'); await el.updateComplete;
  expect(el.shadowRoot!.querySelectorAll('[part="bar"]').length).to.equal(20);
});
