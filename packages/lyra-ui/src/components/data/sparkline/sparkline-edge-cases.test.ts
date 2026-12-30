import { expect, fixture, html } from '@open-wc/testing';
import type { LyraPreparedSeriesData } from '../../../utilities/data-preparation.js';
import type { LyraSparkline } from './sparkline.class.js';
import '../../lr-sparkline.js';

describe('lr-sparkline edge cases', () => {
  it('filters non-finite typed-array entries, decimates large typed arrays, and rejects BigInt views', async () => {
    const el = await fixture<LyraSparkline>(html`<lr-sparkline></lr-sparkline>`);

    // Empty typed array renders an empty plot cleanly.
    el.values = new Float64Array(0) as unknown as readonly number[];
    await el.updateComplete;
    expect(el.shadowRoot!.querySelector('[part="line"]') === null).to.equal(true);

    // Typed array with NaN and Infinity falls back to scanning finite values only.
    el.values = new Float64Array([2, Number.NaN, 10, Number.POSITIVE_INFINITY, 6]) as unknown as readonly number[];
    await el.updateComplete;
    expect(el.shadowRoot!.querySelector('[part="line"]')!.getAttribute('d')).to.match(/^M0,100 L50,0 L100,50$/);

    // Large typed array (> 500 points) decimates while preserving total count in accessible summary.
    const large = new Float32Array(620);
    for (let i = 0; i < large.length; i += 1) large[i] = Math.sin(i / 10) * 50 + 50;
    el.values = large as unknown as readonly number[];
    await el.updateComplete;
    expect(el.shadowRoot!.querySelector('[part="line"]')!.getAttribute('d')).to.match(/^M/);
    expect(el.shadowRoot!.querySelector('svg')!.getAttribute('aria-label')).to.include('620');

    // Non-numeric ArrayBuffer views (BigInt64Array, BigUint64Array, DataView) are rejected safely.
    for (const unsupported of [
      new BigInt64Array([1n, 2n, 3n]),
      new BigUint64Array([1n, 2n, 3n]),
      new DataView(new ArrayBuffer(16)),
    ]) {
      el.values = unsupported as unknown as readonly number[];
      await el.updateComplete;
      expect(el.shadowRoot!.querySelector('[part="line"]') === null).to.equal(true);
    }
  });

  it('safely falls back when an array proxy throws from getPrototypeOf and skips non-index keys in sparse arrays', async () => {
    const el = await fixture<LyraSparkline>(html`<lr-sparkline></lr-sparkline>`);
    const hostileProtoArray = new Proxy([1, 5, 3], {
      getPrototypeOf() {
        throw new Error('blocked prototype');
      },
    });
    el.values = hostileProtoArray;
    await el.updateComplete;
    expect(el.shadowRoot!.querySelector('[part="line"]')!.getAttribute('d')).to.match(/^M0,100 L50,0 L100,50$/);

    // Sparse array longer than dense scan limit with extra non-index property.
    const sparse: number[] = [];
    sparse[0] = 2;
    sparse[1_000_005] = 8;
    (sparse as unknown as Record<string, unknown>)['extra'] = 999;
    el.values = sparse;
    await el.updateComplete;
    expect(el.shadowRoot!.querySelector('[part="line"]')!.getAttribute('d')).to.match(/^M0,100 L100,0$/);

    // Large array with empty middle buckets (> 500 finite samples across 1200 slots).
    const gapped = new Array<number>(1200);
    for (let i = 0; i < 300; i += 1) gapped[i] = i;
    for (let i = 900; i < 1200; i += 1) gapped[i] = i;
    el.values = gapped;
    await el.updateComplete;
    expect(el.shadowRoot!.querySelector('[part="line"]')!.getAttribute('d')).to.match(/^M/);
  });

  it('formats sub-1e-18 values scientifically and supports single-point, merged-bar memo, and decorative empty aria-label modes', async () => {
    const el = await fixture<LyraSparkline>(html`<lr-sparkline .values=${[1e-20, 2.5e-20]}></lr-sparkline>`);
    const scientificLabel = el.shadowRoot!.querySelector('svg')!.getAttribute('aria-label') ?? '';
    expect(scientificLabel).to.match(/e-20/i);

    // Single-point line fill style (no fill path).
    el.fillStyle = 'line';
    el.values = [42];
    await el.updateComplete;
    expect(el.shadowRoot!.querySelector('[part="fill"]') === null).to.equal(true);
    expect(el.shadowRoot!.querySelector('[part="line"]')!.getAttribute('d')).to.equal('M50,50 L50,50');

    // Single-point bar mode centers the single bar.
    el.mark = 'bar';
    await el.updateComplete;
    expect(el.shadowRoot!.querySelectorAll('[part="bar"]').length).to.equal(1);

    // Merged bar path (> 64 bars) reuses its cached path across an unrelated label update.
    el.values = Array.from({ length: 80 }, (_, index) => index + 1);
    await el.updateComplete;
    const mergedBefore = el.shadowRoot!.querySelector('[part="bar"]')!.getAttribute('d');
    el.label = 'Merged bars';
    await el.updateComplete;
    expect(el.shadowRoot!.querySelector('[part="bar"]')!.getAttribute('d')).to.equal(mergedBefore);

    // Explicitly empty host aria-label marks the SVG decorative across bar, gradient, and line modes.
    el.setAttribute('aria-label', '');
    await el.updateComplete;
    expect(el.shadowRoot!.querySelector('svg')!.hasAttribute('role')).to.equal(false);
    expect(el.shadowRoot!.querySelector('svg')!.hasAttribute('aria-label')).to.equal(false);

    el.mark = 'line';
    el.fillStyle = 'gradient';
    await el.updateComplete;
    expect(el.shadowRoot!.querySelector('svg')!.hasAttribute('role')).to.equal(false);
    expect(el.shadowRoot!.querySelector('[part="fill"]') !== null).to.equal(true);

    el.fillStyle = 'line';
    await el.updateComplete;
    expect(el.shadowRoot!.querySelector('svg')!.hasAttribute('role')).to.equal(false);
    expect(el.shadowRoot!.querySelector('[part="fill"]') === null).to.equal(true);
  });

  it('handles degenerate preparedData domains, flat/decreasing summaries, and adoption after invalid announcements', async () => {
    const noRead = () => {
      throw new Error('Unexpected source read');
    };
    const singleDomain: LyraPreparedSeriesData = {
      kind: 'series',
      revision: 'single-x',
      getPoint: noRead,
      series: [{
        id: 's',
        label: 'Flat',
        counts: { sourceCount: 2, validCount: 2, invalidCount: 0 },
        xDomain: { min: 5, max: 5 },
        yDomain: { min: 10, max: 10 },
        samples: [
          { x: 5, y: 10, sourceIndex: 0, breakBefore: true },
          { x: 5, y: 10, sourceIndex: 1, breakBefore: false },
        ],
      }],
    };
    const el = await fixture<LyraSparkline>(html`<lr-sparkline .preparedData=${singleDomain}></lr-sparkline>`);
    expect(el.shadowRoot!.querySelector('[part="line"]')!.getAttribute('d')).to.include('50,50');
    expect(el.shadowRoot!.querySelector('svg')!.getAttribute('aria-label')).to.include('Flat');

    const decreasing: LyraPreparedSeriesData = {
      kind: 'series',
      revision: 'dec',
      getPoint: noRead,
      series: [{
        id: 's',
        label: 'Drop',
        counts: { sourceCount: 2, validCount: 2, invalidCount: 0 },
        xDomain: { min: 0, max: 10 },
        yDomain: { min: 1, max: 9 },
        samples: [
          { x: 0, y: 9, sourceIndex: 0, breakBefore: true },
          { x: 10, y: 1, sourceIndex: 1, breakBefore: false },
        ],
      }],
    };
    el.preparedData = decreasing;
    await el.updateComplete;
    expect(el.shadowRoot!.querySelector('svg')!.getAttribute('aria-label')).to.include('decreasing');

    // Empty preparedData series (validCount: 0, no yDomain) renders summary without domain breakdown.
    const emptyPrepared: LyraPreparedSeriesData = {
      kind: 'series',
      revision: 'empty-valid',
      getPoint: noRead,
      series: [{
        id: 's',
        label: 'Empty',
        counts: { sourceCount: 3, validCount: 0, invalidCount: 3 },
        xDomain: null,
        yDomain: null,
        samples: [],
      }],
    };
    el.preparedData = emptyPrepared;
    await el.updateComplete;
    expect(el.shadowRoot!.querySelector('[part="line"]') === null).to.equal(true);
    expect(el.shadowRoot!.querySelector('svg')!.getAttribute('aria-label')).to.include('0');

    // Transition to invalid preparedData after mount so AnnouncementSinkController is instantiated, then adopt.
    el.preparedData = { kind: 'series', revision: 'invalid', getPoint: noRead, series: [] } as unknown as LyraPreparedSeriesData;
    await el.updateComplete;
    expect(el.shadowRoot!.querySelector('[part="status"]') !== null).to.equal(true);

    const iframe = document.createElement('iframe');
    document.body.append(iframe);
    try {
      const doc = iframe.contentDocument!;
      doc.body.append(el);
      await el.updateComplete;
      expect(el.ownerDocument === doc).to.equal(true);
      expect(el.shadowRoot!.querySelector('[part="status"]') !== null).to.equal(true);
    } finally {
      iframe.remove();
    }
  });
});

it('reads a small list once, so one that fails afterwards still renders', async () => {
  let reads = 0;
  const once = new Proxy([1, 5, 3], {
    getOwnPropertyDescriptor(target, key) {
      if (typeof key === 'string' && /^\d+$/u.test(key) && ++reads > 3) throw new Error('read again');
      return Reflect.getOwnPropertyDescriptor(target, key);
    },
  });
  const el = await fixture<LyraSparkline>(html`<lr-sparkline .values=${once}></lr-sparkline>`);
  const line = () => el.shadowRoot!.querySelector('[part="line"]')?.getAttribute('d') ?? '';
  const drawn = line();
  expect(drawn).to.not.equal('');
  el.curve = 'step';
  await el.updateComplete;
  expect(line()).to.not.equal(drawn);
});

it('handles cross-realm typed arrays and rejects cross-realm DataView and BigInt views safely', async () => {
  const iframe = document.createElement('iframe');
  document.body.append(iframe);
  try {
    const win = iframe.contentWindow as Window & typeof globalThis;
    const el = await fixture<LyraSparkline>(html`<lr-sparkline></lr-sparkline>`);

    el.values = new win.Float64Array([1, 5, 2, 8]) as unknown as readonly number[];
    await el.updateComplete;
    expect(el.shadowRoot!.querySelector('[part="line"]')?.getAttribute('d')).to.match(/^M/);

    const buffer = new win.ArrayBuffer(16);
    for (const view of [
      new win.DataView(buffer),
      new win.BigInt64Array(buffer),
      new win.BigUint64Array(buffer),
    ]) {
      el.values = view as unknown as readonly number[];
      await el.updateComplete;
      expect(el.shadowRoot!.querySelector('[part="line"]') === null).to.equal(true);
    }
  } finally {
    iframe.remove();
  }
});

it('rejects typed arrays with throwing Symbol.toStringTag, arrays with throwing length descriptors, and no-op appearance writes', async () => {
  const el = await fixture<LyraSparkline>(html`<lr-sparkline></lr-sparkline>`);

  const hostileTyped = new Float64Array([1, 2, 3]);
  Object.defineProperty(hostileTyped, Symbol.toStringTag, {
    get() {
      throw new Error('blocked tag');
    },
  });
  el.values = hostileTyped as unknown as readonly number[];
  await el.updateComplete;
  expect(el.shadowRoot!.querySelector('[part="line"]') === null).to.equal(true);

  const hostileLength = new Proxy([1, 2, 3], {
    getOwnPropertyDescriptor(target, key) {
      if (key === 'length') throw new Error('blocked length');
      return Reflect.getOwnPropertyDescriptor(target, key);
    },
  });
  el.values = hostileLength;
  await el.updateComplete;
  expect(el.shadowRoot!.querySelector('[part="line"]') === null).to.equal(true);

  el.appearance = 'solid';
  expect(el.appearance).to.equal('solid');
});

it('skips numeric accessors in short and long lists without calling them', async () => {
  const el = await fixture<LyraSparkline>(html`<lr-sparkline></lr-sparkline>`);
  for (const length of [3, 600]) {
    const values = Array.from({ length }, (_, index) => index + 1);
    let calls = 0;
    Object.defineProperty(values, length - 1, { get() { calls += 1; return 90; } });
    el.values = values;
    await el.updateComplete;
    expect(calls, `${length}`).to.equal(0);
    expect(el.shadowRoot!.querySelector('svg')!.getAttribute('aria-label')).to.equal(`Trend of ${length - 1} values, last ${length - 1}`);
  }
});

it('merges dense prepared bar series into a single clamped bar path and reuses the memoized path across label updates', async () => {
  const count = 80;
  const data: LyraPreparedSeriesData = {
    kind: 'series',
    revision: 'dense-bars-clamped',
    getPoint: () => { throw new Error('Unexpected source read'); },
    series: [{
      id: 'bars',
      label: 'Throughput',
      counts: { sourceCount: count, validCount: count, invalidCount: 0 },
      xDomain: { min: 0, max: count - 1 },
      yDomain: { min: -25, max: 125 },
      samples: Array.from({ length: count }, (_, index) => ({
        x: index,
        y: index === 0 ? -25 : index === 1 ? 125 : (index * 7) % 101,
        sourceIndex: index,
        breakBefore: index === 0,
      })),
    }],
  };
  const el = await fixture<LyraSparkline>(html`<lr-sparkline mark="bar" .min=${0} .max=${100} .preparedData=${data}></lr-sparkline>`);
  const path = el.shadowRoot!.querySelector<SVGPathElement>('path[part="bar"]');
  expect(path !== null).to.equal(true);
  expect(el.shadowRoot!.querySelectorAll('rect[part="bar"]').length).to.equal(0);
  const firstD = path!.getAttribute('d')!;
  const segments = firstD.match(/M-?[0-9.]+,(-?[0-9.]+)/g) ?? [];
  expect(segments.length).to.equal(count);
  for (const segment of segments) {
    const y = Number(segment.split(',')[1]);
    expect(y).to.be.at.least(0);
    expect(y).to.be.at.most(100);
  }
  // Unrelated label update reuses the memoized merged bar path (L847).
  el.label = 'Updated bars';
  await el.updateComplete;
  expect(el.shadowRoot!.querySelector<SVGPathElement>('path[part="bar"]')!.getAttribute('d')).to.equal(firstD);
});
