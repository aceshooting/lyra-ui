import { expect, fixture, html, waitUntil } from '@open-wc/testing';
import '../../lr-lite-chart.js';
import { expectDevWarning } from '../../../../test/expected-dev-warnings.js';
import { collectionTruncationWarningKey } from '../../../internal/collection-snapshot.js';
import type { LyraLiteChart } from './lite-chart.class.js';
import type { LiteChartInputs } from './lite-chart-inputs.js';
import type { LyraChartFormatter, LyraChartFormatterContext } from './chart.class.js';
import type { LyraPreparedSeriesData } from '../../../utilities/data-preparation.js';

type PreparedLite = LyraLiteChart & { preparedData: LyraPreparedSeriesData | null };

function revoked(): unknown {
  const { proxy, revoke } = Proxy.revocable([], {});
  revoke();
  return proxy;
}

async function settle(el: LyraLiteChart): Promise<void> {
  await waitUntil(() => {
    const chart = el as unknown as { plotWidth: number; plotHeight: number };
    return chart.plotWidth > 0 && chart.plotHeight > 0;
  }, 'plot never measured');
  await el.updateComplete;
}

async function mount(template: ReturnType<typeof html>): Promise<LyraLiteChart> {
  const el = await fixture<LyraLiteChart>(template);
  await settle(el);
  return el;
}

const marks = (el: LyraLiteChart) => el.shadowRoot!.querySelectorAll('[part="bar"], [part="point"]').length;

expectDevWarning(collectionTruncationWarningKey('lr-lite-chart', 'labels'));
expectDevWarning('lr-chart-series-cap');

describe('lr-lite-chart changes the history bound while replacing one input', () => {
  const strings = {
    chartInputLimit: 'Limited',
    liteChartInputLimitFirst: 'Kept the start',
    liteChartInputLimitLast: 'Kept the end',
  };
  const notice = (el: LyraLiteChart) => el.shadowRoot!.querySelector('[part="limit"]')?.textContent?.trim();
  const inputs = (el: LyraLiteChart) => (el as unknown as { inputs: LiteChartInputs }).inputs;

  it('leaves empty data and colors empty when aligning a collected series to shorter labels', async () => {
    const el = await fixture<LyraLiteChart>(html`<lr-lite-chart type="line" follow-latest max-records="10"
      .labels=${Array.from({ length: 10_005 }, (_, i) => String(i))}
      .datasets=${[{ label: 'Plain', data: [], colors: [] }, { label: 'Typed', data: new Float32Array(), colors: [] }]}
    ></lr-lite-chart>`);
    inputs(el).windows.datasets.source = undefined;
    el.labels = ['a'];
    await el.updateComplete;
    expect(el.datasets.map(series => [series.data.length, series.colors?.length])).to.deep.equal([[0, 0], [0, 0]]);
    expect(el.datasets[1]!.data).to.be.instanceOf(Float32Array);
    expect(notice(el)).to.equal(undefined);
  });

  for (const priorCut of [false, true]) {
    it(`discloses a color cut ${priorCut ? 'along with an earlier cut at the other end' : 'on its own'}`, async () => {
      const el = await fixture<LyraLiteChart>(html`<lr-lite-chart type="line" zoomable follow-latest max-records="10"
        .strings=${strings}></lr-lite-chart>`);
      // Move the initial window five categories forward without painting the long history.
      el.labels = new Array<string>(200_005).fill('a');
      el.datasets = [
        { label: 'Short', data: [], colors: new Array<string>(10_005).fill('red') },
        ...(priorCut ? [{ label: 'Leading', data: [1] }] : []),
      ];
      expect(el.datasets[0]!.colors?.length).to.equal(10_005);
      inputs(el).windows.datasets.source = undefined;
      el.zoomable = false;
      el.followLatest = false;
      el.labels = ['a'];
      await el.updateComplete;
      expect(el.datasets[0]!.colors?.length).to.equal(10_000);
      expect(notice(el)).to.equal(priorCut ? 'Limited' : 'Kept the start');
      expect(el.datasets[0]!.data.length).to.equal(0);
    });
  }

  it('rechecks the shared offset when reading held labels replaces the series during a mode change', async () => {
    const el = await fixture<LyraLiteChart>(html`<lr-lite-chart type="line" max-records="10"></lr-lite-chart>`);
    let armed = false;
    const labels = new Proxy(Array.from({ length: 10_005 }, (_, i) => `C${i}`), {
      getOwnPropertyDescriptor(target, key) {
        if (armed && key === '5') {
          armed = false;
          el.datasets = [{ label: 'B', data: Float32Array.from({ length: 10_010 }, (_, i) => i) }];
        }
        return Reflect.getOwnPropertyDescriptor(target, key);
      },
    });
    el.labels = labels;
    await el.updateComplete;
    armed = true;
    el.followLatest = true;
    await el.updateComplete;
    expect(armed).to.equal(false);
    expect(el.datasets[0]!.data[0]).to.equal(10);
    expect(el.labels[0]).to.equal(labels[10]);
    expect(el.labels.length).to.equal(9_995);
  });

  it('keeps the labels notice when only the new dataset saw a temporary mode', async () => {
    const labels = Array.from({ length: 10_005 }, (_, i) => `C${i}`);
    const el = await fixture<LyraLiteChart>(html`<lr-lite-chart type="line" max-records="10" .strings=${strings}
      .labels=${labels} .datasets=${[{ label: 'A', data: [1] }]}></lr-lite-chart>`);
    expect(notice(el)).to.equal('Kept the start');
    el.zoomable = true;
    el.followLatest = true;
    el.datasets = [{ label: 'B', data: [2] }];
    el.zoomable = false;
    el.followLatest = false;
    await el.updateComplete;
    expect(el.labels.at(-1)).to.equal(labels[9_999]);
    expect(notice(el)).to.equal('Kept the start');
  });

  it('keeps the typed dataset notice when only the new labels saw a temporary mode', async () => {
    const data = Float32Array.from({ length: 10_005 }, (_, i) => i);
    const el = await fixture<LyraLiteChart>(html`<lr-lite-chart type="line" max-records="10" .strings=${strings}
      .datasets=${[{ label: 'A', data }]}></lr-lite-chart>`);
    el.withOverview = true;
    el.followLatest = true;
    el.labels = ['a'];
    el.withOverview = false;
    el.followLatest = false;
    await el.updateComplete;
    expect(el.datasets[0]!.data.at(-1)).to.equal(9_999);
    expect(notice(el)).to.equal('Kept the start');
  });

  it('remembers the retained end after the original labels have been collected', async () => {
    const el = await fixture<LyraLiteChart>(html`<lr-lite-chart type="line" max-records="10" .strings=${strings}
      .labels=${Array.from({ length: 10_005 }, (_, i) => `C${i}`)}></lr-lite-chart>`);
    inputs(el).windows.labels.source = undefined;
    el.zoomable = true;
    el.followLatest = true;
    el.datasets = [{ label: 'B', data: [1] }];
    await el.updateComplete;
    expect(el.labels.at(-1)).to.equal('C9999');
    expect(notice(el)).to.equal('Kept the start');
  });

  it('does not name just one end when alignment also drops leading labels without their source', async () => {
    const el = await fixture<LyraLiteChart>(html`<lr-lite-chart type="line" max-records="10" .strings=${strings}
      .labels=${Array.from({ length: 10_005 }, (_, i) => `C${i}`)}></lr-lite-chart>`);
    inputs(el).windows.labels.source = undefined;
    el.followLatest = true;
    el.datasets = [{ label: 'B', data: Array.from({ length: 10_005 }, (_, i) => i) }];
    await el.updateComplete;
    expect(el.labels[0]).to.equal('C5');
    expect(el.labels.at(-1)).to.equal('C9999');
    expect(notice(el)).to.equal('Limited');
  });

  for (const lost of ['labels', 'datasets'] as const) {
    it(`bounds the restored prefix even when the ${lost} source was collected`, async () => {
      const el = await fixture<LyraLiteChart>(html`<lr-lite-chart type="line" follow-latest max-records="10" .strings=${strings}
        .labels=${Array.from({ length: 10_005 }, (_, i) => `C${i}`)}
        .datasets=${[{ label: 'A', data: Float32Array.from({ length: 10_005 }, (_, i) => i) }]}></lr-lite-chart>`);
      expect(notice(el)).to.equal('Kept the end');
      inputs(el).windows[lost].source = undefined;
      el.followLatest = false;
      if (lost === 'labels') el.datasets = [{ label: 'B', data: [1] }];
      else el.labels = ['a'];
      await el.updateComplete;
      if (lost === 'labels') {
        expect(el.labels.length).to.equal(10_000);
        expect(el.labels[0]).to.equal('');
        expect(el.labels.at(-1)).to.equal('C9999');
      } else {
        const values = el.datasets[0]!.data;
        expect(values.length).to.equal(10_000);
        expect(Number.isNaN(values[0])).to.equal(true);
        expect(values.at(-1)).to.equal(9_999);
      }
      expect(notice(el)).to.equal('Limited');
    });
  }

  for (const expanding of [true, false]) {
    const change = expanding ? 'expands' : 'shortens';
    const before = expanding ? 10_000 : 10_001;
    const after = expanding ? 10_001 : 10_000;

    it(`${change} labels when zoom and datasets change together`, async () => {
      const labels = Array.from({ length: 10_001 }, (_, index) => String(index));
      const el = await fixture<LyraLiteChart>(html`<lr-lite-chart type="line" max-records="10"
        .zoomable=${!expanding} .labels=${labels} .datasets=${[{ label: 'A', data: [1] }]}></lr-lite-chart>`);
      expect(el.labels.length).to.equal(before);
      el.zoomable = expanding;
      el.datasets = [{ label: 'B', data: [2] }];
      await el.updateComplete;
      expect(el.labels.length).to.equal(after);
      expect(el.labels.at(-1)).to.equal(labels[after - 1]);
      expect(el.datasets[0]!.label).to.equal('B');
      expect(el.shadowRoot!.querySelectorAll('[part="limit"]').length).to.equal(expanding ? 0 : 1);
    });

    it(`${change} series when overview and labels change together`, async () => {
      const values = Array.from({ length: 10_001 }, (_, index) => index);
      const datasets = [{ label: 'A', data: values }, { label: 'B', data: Float32Array.from(values) }];
      const el = await fixture<LyraLiteChart>(html`<lr-lite-chart type="line" max-records="10"
        .withOverview=${!expanding} .labels=${['old']} .datasets=${datasets}></lr-lite-chart>`);
      expect(el.datasets.map(series => series.data.length)).to.deep.equal([before, before]);
      el.withOverview = expanding;
      el.labels = ['new'];
      await el.updateComplete;
      expect(el.datasets.map(series => series.data.length)).to.deep.equal([after, after]);
      expect(el.datasets[1]!.data).to.be.instanceOf(Float32Array);
      expect(el.datasets[1]!.data[after - 1]).to.equal(datasets[1]!.data[after - 1]);
      expect(el.labels[0]).to.equal('new');
      expect(el.shadowRoot!.querySelectorAll('[part="limit"]').length).to.equal(expanding ? 0 : 1);
    });
  }

  it('applies the shorter snapshot bound to scatter points even with an empty data array', async () => {
    const datasets = [{ label: 'S', data: [], points: Array.from({ length: 10_001 }, (_, i) => ({ x: i, y: i })) }];
    const el = await fixture<LyraLiteChart>(html`<lr-lite-chart type="scatter" zoomable max-records="10"
      .datasets=${datasets}></lr-lite-chart>`);
    expect(el.datasets[0]!.points?.length).to.equal(10_001);
    el.zoomable = false;
    el.labels = ['a'];
    await el.updateComplete;
    const fresh = await fixture<LyraLiteChart>(html`<lr-lite-chart type="scatter" max-records="10"
      .labels=${['a']} .datasets=${datasets}></lr-lite-chart>`);
    expect(el.datasets.length).to.equal(fresh.datasets.length);
    expect(notice(el)).to.equal(notice(fresh));
  });

  it('records the mode used for the copy even if a descriptor read updates the sibling', async () => {
    const el = await fixture<LyraLiteChart>(html`<lr-lite-chart type="line" max-records="10"></lr-lite-chart>`);
    let updated = false;
    const labels = new Proxy(Array.from({ length: 10_005 }, (_, i) => `C${i}`), {
      getOwnPropertyDescriptor(target, key) {
        if (key === '0' && !updated) {
          updated = true;
          el.zoomable = true;
          el.datasets = [{ label: 'B', data: [1] }];
        }
        return Reflect.getOwnPropertyDescriptor(target, key);
      },
    });
    el.labels = labels;
    await el.updateComplete;
    expect(updated).to.equal(true);
    expect(el.labels.length).to.equal(labels.length);
    expect(notice(el)).to.equal(undefined);
  });

  it('applies the shorter limit again after restoring an unavailable prefix as blanks', async () => {
    const el = await fixture<LyraLiteChart>(html`<lr-lite-chart type="line" follow-latest max-records="10" .strings=${strings}
      .labels=${Array.from({ length: 10_005 }, (_, i) => `C${i}`)}
      .datasets=${[{ label: 'A', data: Float32Array.from({ length: 10_005 }, (_, i) => i) }]}></lr-lite-chart>`);
    inputs(el).windows.labels.source = undefined;
    inputs(el).windows.datasets.source = undefined;
    el.zoomable = true;
    el.followLatest = false;
    await el.updateComplete;
    expect(el.labels.length).to.equal(10_005);
    expect(el.labels[5]).to.equal('C5');
    expect(notice(el)).to.equal('Kept the end');
    el.zoomable = false;
    await el.updateComplete;
    expect(el.labels.length).to.equal(10_000);
    expect(el.labels.at(-1)).to.equal('C9999');
    const values = el.datasets[0]!.data;
    expect(values.length).to.equal(10_000);
    expect(values.at(-1)).to.equal(9_999);
    expect(notice(el)).to.equal('Limited');
  });

  it('bounds a collected scatter series when the labels move its window at the same time', async () => {
    const labels = Array.from({ length: 10_005 }, (_, i) => `C${i}`);
    const datasets = [{
      label: 'S', data: labels.map((_, i) => i), points: Array.from({ length: 10_001 }, (_, i) => ({ x: i, y: i })),
    }];
    const el = await fixture<LyraLiteChart>(html`<lr-lite-chart type="scatter" zoomable max-records="10" .strings=${strings}
      .labels=${labels} .datasets=${datasets}></lr-lite-chart>`);
    expect(el.datasets[0]!.points?.length).to.equal(10_001);
    inputs(el).windows.datasets.source = undefined;
    el.zoomable = false;
    el.followLatest = true;
    await el.updateComplete;
    const fresh = await fixture<LyraLiteChart>(html`<lr-lite-chart type="scatter" follow-latest max-records="10" .strings=${strings}
      .labels=${labels} .datasets=${datasets}></lr-lite-chart>`);
    expect(el.datasets[0]?.points?.length).to.equal(fresh.datasets[0]?.points?.length);
    expect(el.datasets[0]?.data[0]).to.equal(fresh.datasets[0]?.data[0]);
    expect(notice(el)).to.equal(notice(fresh));
  });

  for (const input of ['labels', 'datasets'] as const) {
    it(`keeps the original mode throughout a ${input} assignment even when reading the length changes it`, async () => {
      const el = await fixture<LyraLiteChart>(html`<lr-lite-chart type="line" zoomable max-records="10" .strings=${strings}></lr-lite-chart>`);
      let changed = false;
      function changing<T>(value: T[]): T[] {
        return new Proxy(value, {
          getOwnPropertyDescriptor(target, key) {
            if (key === 'length' && !changed) {
              changed = true;
              el.zoomable = false;
            }
            return Reflect.getOwnPropertyDescriptor(target, key);
          },
        });
      }
      const values = Array.from({ length: 10_005 }, (_, i) => i);
      if (input === 'labels') el.labels = changing(values.map(String));
      else el.datasets = changing([{ label: 'A', data: values }]);
      expect(changed).to.equal(true);
      el.zoomable = true;
      await el.updateComplete;
      const kept = input === 'labels' ? el.labels : el.datasets[0]?.data;
      expect(kept?.length).to.equal(10_005);
      expect(notice(el)).to.equal(undefined);
    });
  }

  it('records the actual offset when a label descriptor changes which end to retain', async () => {
    const el = await fixture<LyraLiteChart>(html`<lr-lite-chart type="line" max-records="10" .strings=${strings}></lr-lite-chart>`);
    el.labels = new Proxy(Array.from({ length: 10_005 }, (_, i) => `C${i}`), {
      getOwnPropertyDescriptor(target, key) {
        if (key === '0') el.followLatest = true;
        return Reflect.getOwnPropertyDescriptor(target, key);
      },
    });
    expect(el.followLatest).to.equal(true);
    inputs(el).windows.labels.source = undefined;
    await el.updateComplete;
    expect(el.labels[0]).to.equal('C5');
    expect(el.labels.at(-1)).to.equal('C9999');
    expect(notice(el)).to.equal('Limited');
  });

  it('realigns a labels assignment when a descriptor replaces the series with a longer one', async () => {
    const el = await fixture<LyraLiteChart>(html`<lr-lite-chart type="line" follow-latest max-records="10"></lr-lite-chart>`);
    const data = Float32Array.from({ length: 10_003 }, (_, i) => i);
    let replaced = false;
    el.labels = new Proxy(Array.from({ length: 10_001 }, (_, i) => `C${i}`), {
      getOwnPropertyDescriptor(target, key) {
        if (key === '1' && !replaced) {
          replaced = true;
          el.datasets = [{ label: 'B', data }];
        }
        return Reflect.getOwnPropertyDescriptor(target, key);
      },
    });
    await el.updateComplete;
    expect(replaced).to.equal(true);
    expect(el.datasets[0]!.data[0]).to.equal(3);
    expect(el.labels[0]).to.equal('C3');
    expect(el.labels.length).to.equal(9_998);
  });

  it('checks the final mode if a held source changes it while being read again', async () => {
    let armed = false;
    const el = await fixture<LyraLiteChart>(html`<lr-lite-chart type="line" max-records="10" .strings=${strings}></lr-lite-chart>`);
    const labels = new Proxy(Array.from({ length: 10_005 }, (_, i) => `C${i}`), {
      getOwnPropertyDescriptor(target, key) {
        if (armed) {
          armed = false;
          el.zoomable = false;
        }
        return Reflect.getOwnPropertyDescriptor(target, key);
      },
    });
    el.labels = labels;
    await el.updateComplete;
    armed = true;
    el.zoomable = true;
    await el.updateComplete;
    expect(el.zoomable).to.equal(false);
    expect(el.labels.length).to.equal(10_000);
    expect(notice(el)).to.equal('Kept the start');
  });

  it('shortens an already capped history without needing a change in its offset', async () => {
    const labels = Array.from({ length: 200_005 }, (_, i) => `C${i}`);
    const data = Float32Array.from({ length: labels.length }, (_, i) => i);
    const el = await fixture<LyraLiteChart>(html`<lr-lite-chart type="line" zoomable max-records="10" .strings=${strings}
      .labels=${labels} .datasets=${[{ label: 'A', data }]}></lr-lite-chart>`);
    expect(el.labels.length).to.equal(200_000);
    expect(el.datasets[0]!.data.length).to.equal(200_000);
    inputs(el).windows.labels.source = undefined;
    inputs(el).windows.datasets.source = undefined;
    el.zoomable = false;
    await el.updateComplete;
    expect(el.labels.length).to.equal(10_000);
    expect(el.datasets[0]!.data.length).to.equal(10_000);
    expect(el.labels.at(-1)).to.equal('C9999');
    expect(el.datasets[0]!.data.at(-1)).to.equal(9_999);
    expect(notice(el)).to.equal('Kept the start');
  });

  it('can shorten complete snapshots when both original arrays have been collected', async () => {
    const el = await fixture<LyraLiteChart>(html`<lr-lite-chart type="line" zoomable max-records="10" .strings=${strings}
      .labels=${Array.from({ length: 10_005 }, (_, i) => `C${i}`)}
      .datasets=${[{ label: 'A', data: Float32Array.from({ length: 10_005 }, (_, i) => i) }]}></lr-lite-chart>`);
    inputs(el).windows.labels.source = undefined;
    inputs(el).windows.datasets.source = undefined;
    el.zoomable = false;
    await el.updateComplete;
    expect(el.labels.length).to.equal(10_000);
    expect(el.datasets[0]!.data.length).to.equal(10_000);
    expect(notice(el)).to.equal('Kept the start');
  });
});

describe('lr-lite-chart unreadable and ragged inputs', () => {
  it('normalizes an unreadable datasets collection to no series', async () => {
    const el = await mount(html`<lr-lite-chart style="width:300px" .labels=${['A']} .datasets=${[{ label: 'S', data: [1] }]}></lr-lite-chart>`);
    expect(marks(el)).to.equal(1);
    el.datasets = revoked() as never;
    await el.updateComplete;
    expect(el.datasets).to.deep.equal([]);
    expect(Object.isFrozen(el.datasets)).to.equal(true);
    expect(marks(el)).to.equal(0);
  });

  it('safely retains revoked-proxy, throwing-entry, and proto-payload labels without throwing or polluting', async () => {
    const el = await mount(html`<lr-lite-chart style="width:300px" .labels=${['A']} .datasets=${[{ label: 'S', data: [1] }]}></lr-lite-chart>`);
    el.labels = revoked() as never;
    await el.updateComplete;
    expect(el.labels).to.deep.equal([]);

    const throwingRecord: Record<string, unknown> = {};
    Object.defineProperty(throwingRecord, 'label', {
      enumerable: true,
      get() { throw new Error('hostile-label-getter'); },
    });
    el.labels = [throwingRecord] as never;
    await el.updateComplete;
    expect(Object.isFrozen(el.labels)).to.equal(true);
    expect(el.labels).to.have.length(1);
    expect(el.exportData('csv')).to.include(',1');

    const protoPayload = JSON.parse('{"__proto__":{"lyraHostilePolluted":true},"id":"proto","label":"proto"}') as unknown;
    el.labels = [protoPayload] as never;
    await el.updateComplete;
    expect(Object.isFrozen(el.labels)).to.equal(true);
    expect(el.labels).to.have.length(1);
    expect(({} as Record<string, unknown>)['lyraHostilePolluted']).to.equal(undefined);
    expect(el.exportData('csv')).to.include(',1');
  });

  it('appendData pads categories that had data but no label with empty labels', async () => {
    const el = await mount(html`<lr-lite-chart style="width:300px" .labels=${['A']} .datasets=${[{ label: 'S', data: [1, 2, 3] }]}></lr-lite-chart>`);
    el.appendData('D', [4]);
    await el.updateComplete;
    expect(el.labels).to.deep.equal(['A', '', '', 'D']);
    expect(el.datasets[0]!.data).to.deep.equal([1, 2, 3, 4]);
  });

  it('keeps a fixed bar slot finite when there are no categories yet', async () => {
    const el = await mount(html`<lr-lite-chart type="bar" style="width:300px" bar-slot-width="40" .labels=${[]} .datasets=${[]}></lr-lite-chart>`);
    expect(marks(el)).to.equal(0);
    el.labels = ['A', 'B'];
    el.datasets = [{ label: 'S', data: [1, 2] }];
    await el.updateComplete;
    const bars = [...el.shadowRoot!.querySelectorAll<SVGRectElement>('[part="bar"]')].map((bar) => Number(bar.getAttribute('x')));
    expect(bars).to.have.length(2);
    expect(bars[1]! - bars[0]!).to.be.closeTo(40, 0.5);
  });
});

describe('lr-lite-chart prepared series edges', () => {
  function prepared(): LyraPreparedSeriesData {
    return {
      kind: 'series', revision: 'r1', getPoint: (ref) => ({ x: ref.sourceIndex, y: 1 }),
      series: [
        { id: 'flat', label: 'Flat', counts: { sourceCount: 1, validCount: 1, invalidCount: 0 },
          xDomain: { min: 5, max: 5 }, yDomain: { min: 3, max: 3 },
          samples: [{ x: 5, y: 3, sourceIndex: 0, breakBefore: true }] },
        { id: 'falling', label: 'Falling', counts: { sourceCount: 3, validCount: 2, invalidCount: 1 },
          xDomain: { min: 5, max: 5 }, yDomain: { min: 1, max: 4 },
          samples: [{ x: 5, y: 4, sourceIndex: 0, breakBefore: true }, { x: 5, y: 1, sourceIndex: 2, breakBefore: false }] },
      ],
    } as LyraPreparedSeriesData;
  }

  it('restores the latest ordinary series when clearing prepared data after a zoom and label change', async () => {
    const el = await fixture<PreparedLite>(html`<lr-lite-chart type="line" max-records="10" .preparedData=${prepared()}></lr-lite-chart>`);
    const datasets = [{ label: 'Latest', data: Array.from({ length: 10_001 }, (_, index) => index) }];
    el.datasets = [{ label: 'Previous', data: [1] }];
    el.datasets = datasets;
    expect(el.datasets[0]!.data.length).to.equal(10_000);
    el.zoomable = true;
    el.labels = ['new'];
    await el.updateComplete;
    el.preparedData = null;
    await el.updateComplete;
    expect(el.datasets[0]!.data.length).to.equal(datasets[0]!.data.length);
    expect(el.datasets[0]!.label).to.equal('Latest');
    expect(el.shadowRoot!.querySelectorAll('[part="limit"]').length).to.equal(0);
  });

  it('centers a zero-width x domain, describes flat and falling series, and ignores appendData', async () => {
    const el = await fixture<PreparedLite>(html`<lr-lite-chart type="line" style="width:400px" .preparedData=${prepared()}></lr-lite-chart>`);
    await settle(el);
    await waitUntil(() => el.shadowRoot!.querySelectorAll('[part="point"]').length === 3, 'three prepared points render');
    const description = el.shadowRoot!.querySelector('[part="description"]')!.textContent!;
    expect(description).to.match(/flat/i);
    expect(description).to.match(/decreas/i);
    const svg = el.shadowRoot!.querySelector('svg')!;
    const xs = [...el.shadowRoot!.querySelectorAll('[part="point"]')].map((point) => Number(point.getAttribute('cx')));
    const width = Number(svg.getAttribute('width') ?? svg.getBoundingClientRect().width);
    for (const x of xs) {
      expect(x).to.be.greaterThan(width * 0.25);
      expect(x).to.be.lessThan(width * 0.75);
    }

    const labels = el.labels;
    el.appendData('ignored', [1]);
    expect(el.labels).to.equal(labels);
    expect(el.datasets).to.deep.equal([]);
  });

  it('exports prepared observations through the formatter, falling back to the raw value', async () => {
    const el = await fixture<PreparedLite>(html`<lr-lite-chart type="line" style="width:400px" .preparedData=${prepared()}></lr-lite-chart>`);
    await settle(el);
    await waitUntil(() => el.shadowRoot!.querySelectorAll('[part="point"]').length === 3, 'three prepared points render');
    const contexts: LyraChartFormatterContext[] = [];
    // An untyped consumer may return nothing for a value.
    el.formatter = ((context: LyraChartFormatterContext) => {
      contexts.push(context);
      return context.datasetIndex === 0 ? `~${context.value}` : undefined;
    }) as LyraChartFormatter;
    const rows = el.exportData('csv').split('\r\n');
    expect(rows).to.have.length(4);
    expect(rows[1]).to.include('~3');
    expect(contexts.filter((context) => context.surface === 'export').map((context) => context.seriesLabel)).to.deep.equal(['Flat', 'Falling', 'Falling']);
    el.formatter = (() => undefined) as unknown as LyraChartFormatter;
    expect(el.exportData('csv').split('\r\n')[1]!.endsWith(',3,')).to.equal(true);
    el.formatter = undefined;
    expect(el.exportData('csv').split('\r\n')[1]!.endsWith(',3,')).to.equal(true);
  });
});

describe('lr-lite-chart retained marks and measured labels', () => {
  it('a bar retained after the chart is removed no longer activates', async () => {
    const el = await mount(html`<lr-lite-chart type="bar" style="width:300px" .labels=${['A', 'B']} .datasets=${[{ label: 'S', data: [1, 2] }]}></lr-lite-chart>`);
    const activations: unknown[] = [];
    el.addEventListener('lr-datum-activate', (event) => activations.push((event as CustomEvent).detail));
    const bar = el.shadowRoot!.querySelector<SVGElement>('[part="bar"]')!;
    bar.dispatchEvent(new MouseEvent('click', { bubbles: true, composed: true }));
    expect(activations).to.have.length(1);
    el.remove();
    bar.dispatchEvent(new MouseEvent('click', { bubbles: true, composed: true }));
    expect(activations).to.have.length(1);
  });

  it('a keyboard move whose target mark disappears before rendering keeps one valid tab stop', async () => {
    const el = await mount(html`<lr-lite-chart type="bar" style="width:300px" .labels=${['A', 'B', 'C', 'D']} .datasets=${[{ label: 'S', data: [1, 2, 3, 4] }]}></lr-lite-chart>`);
    const first = el.shadowRoot!.querySelector<SVGElement>('[part="bar"]')!;
    first.dispatchEvent(new KeyboardEvent('keydown', { key: 'ArrowRight', bubbles: true, composed: true, cancelable: true }));
    await el.updateComplete;
    const marks = () => [...el.shadowRoot!.querySelectorAll<SVGElement>('[part="bar"]')];
    expect(marks()[1]!.getAttribute('tabindex')).to.equal('0');
    first.dispatchEvent(new KeyboardEvent('keydown', { key: 'End', bubbles: true, composed: true, cancelable: true }));
    // The data shrinks in the same task, before the queued focus move renders.
    el.labels = ['A'];
    el.datasets = [{ label: 'S', data: [1] }];
    await el.updateComplete;
    await el.updateComplete;
    expect(marks()).to.have.length(1);
    // The sole surviving mark stays the roving tab stop.
    expect(marks()[0]!.getAttribute('tabindex')).to.equal('0');
  });

  it('never truncates a category label between the halves of a surrogate pair', async () => {
    const labels = Array.from({ length: 6 }, (_, index) => `${'x'.repeat(index)}${'\u{1F600}'.repeat(12)}`);
    const datasets = [{ label: 'S', data: labels.map((_, index) => index + 1) }];
    for (const width of [240, 260, 280, 300, 320, 340]) {
      const el = await mount(html`<lr-lite-chart type="bar" style=${`width:${width}px`} .labels=${labels} .datasets=${datasets}></lr-lite-chart>`);
      await waitUntil(() => [...el.shadowRoot!.querySelectorAll('[part="axis-label"]')].some((tick) => tick.textContent!.includes('…')),
        'labels were never truncated');
      for (const tick of el.shadowRoot!.querySelectorAll('[part="axis-label"]')) {
        const text = tick.textContent!.trim();
        if (!text.endsWith('…')) continue;
        const before = text.charCodeAt(text.length - 2);
        expect(before >= 0xd800 && before <= 0xdbff, `width ${width}: ${JSON.stringify(text)}`).to.equal(false);
      }
      el.remove();
    }
  });

  it('treats blank value-axis-gutter and max-labels attributes as unset instead of 0', async () => {
    const el = await mount(html`<lr-lite-chart value-axis-gutter="" max-labels="" style="width:360px"
      .labels=${['A', 'B', 'C', 'D']} .datasets=${[{ label: 'S', data: [10, 20, 30, 40] }]}></lr-lite-chart>`);
    expect(el.valueAxisGutter).to.equal(undefined);
    expect(el.maxLabels).to.equal(undefined);
    expect(el.shadowRoot!.querySelectorAll('[part="axis-label"][data-axis="x"]').length).to.equal(4);
  });

  it('names whitespace-only slice legend buttons and hides unnamed time-comparison bands from assistive tech', async () => {
    const pie = await mount(html`<lr-lite-chart type="pie" with-legend style="width:320px"
      .labels=${['   ', 'Second']} .datasets=${[{ label: 'Share', data: [10, 20] }]}></lr-lite-chart>`);
    const buttons = [...pie.shadowRoot!.querySelectorAll<HTMLButtonElement>('[part~="legend-item"]')];
    expect(buttons[0]!.textContent?.trim()).to.equal('1');
    expect(buttons[1]!.textContent?.trim()).to.equal('Second');

    const prepared = {
      kind: 'series' as const,
      revision: 'band-a11y',
      getPoint: () => null,
      series: [
        {
          id: 'low', label: 'Low', counts: { sourceCount: 2, validCount: 2, invalidCount: 0 },
          xDomain: { min: 0, max: 100 }, yDomain: { min: 0, max: 20 },
          samples: [{ x: 0, y: 2, sourceIndex: 0, breakBefore: true }, { x: 100, y: 4, sourceIndex: 1, breakBefore: false }],
        },
        {
          id: 'high', label: 'High', counts: { sourceCount: 2, validCount: 2, invalidCount: 0 },
          xDomain: { min: 0, max: 100 }, yDomain: { min: 0, max: 20 },
          samples: [{ x: 0, y: 10, sourceIndex: 0, breakBefore: true }, { x: 100, y: 14, sourceIndex: 1, breakBefore: false }],
        },
      ],
    };
    let spokenCalls = 0;
    const line = await mount(html`<lr-lite-chart type="line" time-axis="hour" with-legend legend-position="end" style="width:480px"
      .preparedData=${prepared}
      .formatter=${({ value, surface, statistic }: { value: number; surface: string; statistic?: string }) => {
        if (surface === 'spoken' && statistic !== undefined) spokenCalls++;
        return String(value);
      }}
      .timeComparison=${{ bands: [{ lower: 'low', upper: 'high', label: '   ' }, null as never] }}></lr-lite-chart>`);
    const band = line.shadowRoot!.querySelector('[part="time-band"]')!;
    expect(band.hasAttribute('role')).to.equal(false);
    expect(band.hasAttribute('aria-label')).to.equal(false);
    expect(band.getAttribute('aria-hidden')).to.equal('true');
    const readout = line.shadowRoot!.querySelector<HTMLElement>('[part="time-readout"]')!;
    expect(getComputedStyle(readout).gridColumnStart).to.equal('1');
    expect(getComputedStyle(readout).gridColumnEnd).to.equal('-1');

    spokenCalls = 0;
    line.requestUpdate();
    await line.updateComplete;
    // Two series × (min + max) formatted once per render pass instead of three times.
    expect(spokenCalls).to.equal(4);
  });

  it('refreshes preparedData synchronously during exportData("csv") before updateComplete', async () => {
    const el = document.createElement('lr-lite-chart') as LyraLiteChart;
    el.preparedData = {
      kind: 'categories',
      revision: 'sync-csv',
      aggregation: 'sum',
      counts: { sourceCount: 2, validCount: 2, invalidCount: 0 },
      categories: [{ id: 'a', label: 'Alpha' }, { id: 'b', label: 'Beta' }],
      categoryCounts: [1, 1],
      series: [{ id: 's', label: 'Metric', values: [12, 34] }],
    };
    const csv = el.exportData('csv');
    expect(csv).to.include('Alpha,12');
    expect(csv).to.include('Beta,34');
  });
});

describe('lr-lite-chart arrays that cannot be read', () => {
  const unreadable = <T>(entries: T[]): T[] =>
    new Proxy(entries, { getOwnPropertyDescriptor() { throw new Error('unreadable'); } });

  it('keeps the readable series, labels and colours', async () => {
    const el = await mount(html`<lr-lite-chart style="width:300px" .labels=${['A', 'B']}
      .datasets=${[{ label: 'S', data: new Float64Array([1, 2]), colors: unreadable(['red', 'blue']) }]}></lr-lite-chart>`);
    expect(marks(el)).to.equal(2);
    el.labels = unreadable(['A', 'B']);
    await el.updateComplete;
    expect(el.labels).to.deep.equal([]);
    el.datasets = unreadable([{ label: 'S', data: new Float64Array([1, 2]) }]);
    await el.updateComplete;
    expect(el.datasets).to.deep.equal([]);
    expect(marks(el)).to.equal(0);
  });
});

it('places prepared categories edge-aligned, reversed and banded by category id', async () => {
  const el = await mount(html`<lr-lite-chart type="bar" category-alignment="edge" reverse-categories style="width:400px"
    .categoryBands=${[{ start: 'b', end: 'c', label: 'Late' }]}
    .preparedData=${{
      kind: 'categories', revision: 'edge', aggregation: 'sum', counts: { sourceCount: 3, validCount: 3, invalidCount: 0 },
      categories: ['a', 'b', 'c'].map(id => ({ id, label: id.toUpperCase() })), categoryCounts: [1, 1, 1],
      series: [{ id: 's', label: 'Metric', values: [12, 34, 20] }],
    }}></lr-lite-chart>`);
  await waitUntil(() => marks(el) === 3, 'prepared bars');
  const x = [...el.shadowRoot!.querySelectorAll('[part="bar"]')]
    .sort((a, b) => Number(a.getAttribute('data-index')) - Number(b.getAttribute('data-index')))
    .map(bar => bar.getBoundingClientRect().left);
  expect(x[0]).to.be.greaterThan(x[1]!);
  expect(x[1]).to.be.greaterThan(x[2]!);
  expect(el.shadowRoot!.querySelectorAll('[part~="category-band"]').length).to.equal(1);
});
