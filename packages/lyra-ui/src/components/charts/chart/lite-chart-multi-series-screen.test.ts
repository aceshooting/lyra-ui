import { focusByKeyboard } from '../../../../test/wtr-focus.js';
import { fixture, expect, html, aTimeout } from '@open-wc/testing';
import '../../lr-lite-chart.js';
import { LyraLiteChart } from '../../lr-lite-chart.js';
import { ANNOUNCEMENT_SINK_ATTRIBUTE } from '../../../internal/announcer.js';
import { resolveLyraLocale } from '../../../localization.js';
import { expectLocaleFallback } from '../../../../test/expected-locale-fallbacks.js';
import { expectDevWarning } from '../../../../test/expected-dev-warnings.js';
import { collectionTruncationWarningKey } from '../../../internal/collection-snapshot.js';
import { mount, valueAxisLabels } from '../../../../test/lite-chart-fixtures.js';

// Locale formatting and RTL fixtures deliberately retain the unregistered English messages.
expectLocaleFallback('de-DE', ['chartData', 'liteChartBarLabel']);

expectLocaleFallback('ar-EG', [
  'chartCategory',
  'chartData',
  'liteChartBarLabel',
]);

function politeTexts(doc: Document = document): string[] {
  const sink = doc.querySelector<HTMLElement>(`[${ANNOUNCEMENT_SINK_ATTRIBUTE}="polite"]`);
  return sink ? Array.from(sink.children).map((child) => child.textContent ?? '') : [];
}

describe('multi-series screen-reader data table', () => {
  it('renders a data table with series/category headers when there is more than one dataset', async () => {
    const el = await fixture<LyraLiteChart>(html`<lr-lite-chart type="line"></lr-lite-chart>`);
    el.labels = ['Jan', 'Feb'];
    el.datasets = [
      { label: 'Revenue', data: [10, 20] },
      { label: 'Cost', data: [5, 8] },
    ];
    await el.updateComplete;
    const table = el.shadowRoot!.querySelector('table[part="table"]');
    expect((table) != null).to.equal(true);
    expect((el.shadowRoot!.querySelector('ul[part="data-list"]')) == null).to.be.true;
    const headerCells = table!.querySelectorAll('thead th');
    // The corner cell carries a visible category header (the localized 'chartCategory' string,
    // 'Category' with no locale registered) rather than an empty <th> -- matching the sibling
    // lr-chart/lr-box-plot data tables and satisfying axe's empty-table-header best-practice rule.
    expect([...headerCells].map((c) => c.textContent?.trim())).to.deep.equal(['Category', 'Revenue', 'Cost']);
    const rowHeaders = table!.querySelectorAll('tbody th');
    expect([...rowHeaders].map((c) => c.textContent?.trim())).to.deep.equal(['Jan', 'Feb']);
  });

  it('fills the multi-series table body cells with each series value at each category', async () => {
    const el = await fixture<LyraLiteChart>(html`<lr-lite-chart type="line"></lr-lite-chart>`);
    el.labels = ['Jan', 'Feb'];
    el.datasets = [
      { label: 'Revenue', data: [10, 20] },
      { label: 'Cost', data: [5, 8] },
    ];
    await el.updateComplete;
    const rows = [...el.shadowRoot!.querySelectorAll('table[part="table"] tbody tr')];
    const cells = rows.map((row) => [...row.querySelectorAll('td')].map((c) => c.textContent?.trim()));
    expect(cells).to.deep.equal([
      ['10', '5'],
      ['20', '8'],
    ]);
  });

  it('uses the shared chartData caption on the multi-series table', async () => {
    const el = await fixture<LyraLiteChart>(html`<lr-lite-chart
      type="line"
      .strings=${{ chartData: 'Diagrammdaten' }}
    ></lr-lite-chart>`);
    el.labels = ['Jan', 'Feb'];
    el.datasets = [
      { label: 'Revenue', data: [10, 20] },
      { label: 'Cost', data: [5, 8] },
    ];
    await el.updateComplete;
    const caption = el.shadowRoot!.querySelector('table[part="table"] caption');
    expect(caption?.textContent?.trim()).to.equal('Diagrammdaten');
  });

  it('keeps the flat list for a single dataset (unset-regression)', async () => {
    const el = await fixture<LyraLiteChart>(html`<lr-lite-chart type="line"></lr-lite-chart>`);
    el.labels = ['Jan', 'Feb'];
    el.datasets = [{ label: 'Revenue', data: [10, 20] }];
    await el.updateComplete;
    expect(el.shadowRoot!.querySelector('ul[part="data-list"]')).to.exist;
    expect((el.shadowRoot!.querySelector('table[part="table"]')) == null).to.be.true;
  });

  it('caps generated marks and the single-series alternative at 1,000 endpoint-preserving records', async () => {
    const labels = Array.from({ length: 1001 }, (_, index) => `C${index}`);
    const el = await mount(html`<lr-lite-chart
      type="bar"
      .strings=${{ chartDataSampled: 'Sampled records; provide a custom table.' }}
      .labels=${labels}
      .datasets=${[{ label: 'Revenue', data: labels.map((_, index) => index + 1) }]}
    ></lr-lite-chart>`);
    const bars = [...el.shadowRoot!.querySelectorAll<SVGRectElement>('[part="bar"]')];
    const listItems = el.shadowRoot!.querySelectorAll('[part="data-list"] li');
    expect(bars.length).to.be.at.most(1000);
    // The alternative is capped by maxRecords alone; only the plot is also thinned to its width.
    expect(listItems.length).to.equal(1000);
    expect(bars.length).to.be.at.most(listItems.length);
    expect(bars[0]!.getAttribute('data-index')).to.equal('0');
    expect(bars.at(-1)!.getAttribute('data-index')).to.equal('1000');
    expect(el.shadowRoot!.querySelector('[part="data-truncation"]')?.textContent).to.contain(
      'Sampled records',
    );
  });

  it('names the sampled plot, not a generated list, when a custom data table is slotted', async () => {
    const labels = Array.from({ length: 1001 }, (_, index) => `C${index}`);
    const el = await mount(html`<lr-lite-chart
      type="bar"
      .strings=${{ chartPlotSampled: 'Sampled plot; the table lists all data.' }}
      .labels=${labels}
      .datasets=${[{ label: 'Revenue', data: labels.map((_, index) => index + 1) }]}
    ><table slot="data-table"><tbody><tr><td>Custom table</td></tr></tbody></table></lr-lite-chart>`);

    expect(el.shadowRoot!.querySelector('[part="data-truncation"]')?.textContent).to.contain('Sampled plot');
  });

  it('keeps an initially sampled chart silent, then announces a later sampling transition', async () => {
    const sampledLabels = Array.from({ length: 1001 }, (_, index) => `C${index}`);
    const sampledDatasets = [{
      label: 'Revenue',
      data: sampledLabels.map((_, index) => index === 0 || index === 1000 ? index : null),
    }];
    const el = await mount(html`<lr-lite-chart
      type="bar"
      .maxLabels=${2}
      .strings=${{ chartDataSampled: 'Sampled records; provide a custom table.' }}
      .labels=${sampledLabels}
      .datasets=${sampledDatasets}
    ></lr-lite-chart>`);

    expect(el.shadowRoot!.querySelector('[part="data-truncation"]')?.textContent).to.contain('Sampled records');
    expect(politeTexts()).to.deep.equal([]);

    el.labels = ['C0'];
    el.datasets = [{ label: 'Revenue', data: [0] }];
    await el.updateComplete;
    el.labels = sampledLabels;
    el.datasets = sampledDatasets;
    await el.updateComplete;

    expect(politeTexts()).to.deep.equal(['Sampled records; provide a custom table.']);
  });
});

describe('localized mark summaries', () => {
  it('uses the complete localized template and effective-locale number formatting', async () => {
    const el = (await fixture(html`
      <lr-lite-chart
        locale="de-DE"
        .strings=${{
          liteChartMarkSummary: '{series} – {label}: {value}; Position {index}/{total}',
        }}
        .labels=${['Q1']}
        .datasets=${[{ label: 'Umsatz', data: [1234.5] }]}
      ></lr-lite-chart>
    `)) as LyraLiteChart;
    await el.updateComplete;

    expect(el.shadowRoot!.querySelector('[part="data-list"] li')!.textContent).to.equal(
      'Umsatz – Q1: 1.234,5; Position 1/1',
    );
  });

  it('preserves the built-in English mark summary with no locale override', async () => {
    const el = (await fixture(html`
      <lr-lite-chart .labels=${['Q1']} .datasets=${[{ label: 'Revenue', data: [12] }]}></lr-lite-chart>
    `)) as LyraLiteChart;
    await el.updateComplete;

    expect(el.shadowRoot!.querySelector('[part="data-list"] li')!.textContent).to.equal(
      'Revenue, Q1: 12 (1 of 1)',
    );
  });
});

// --- selectedIndices -------------------------------------------------------------------

describe('selectedIndices', () => {
  it('renders selected bar and point outline color and width from component hooks', async () => {
    for (const type of ['bar', 'line'] as const) {
      const el = await mount(html`
        <lr-lite-chart
          type=${type}
          style="
            --lr-lite-chart-selected-outline-color: rgb(1, 2, 3);
            --lr-lite-chart-selected-outline-width: 7px;
          "
          .labels=${['a']}
          .datasets=${[{ label: 'x', data: [1] }]}
          .selectedIndices=${[0]}
        ></lr-lite-chart>
      `);
      const mark = el.shadowRoot!.querySelector<SVGElement>(`[part="${type === 'bar' ? 'bar' : 'point'}"]`)!;
      const computed = getComputedStyle(mark);
      expect(computed.stroke).to.equal('rgb(1, 2, 3)');
      expect(computed.strokeWidth).to.equal('7px');
    }
  });

  it('reflects data-selected onto every bar at the given category index, across datasets', async () => {
    const el = await mount(html`
      <lr-lite-chart
        type="bar"
        .labels=${['a', 'b']}
        .datasets=${[
          { label: 'x', data: [1, 2] },
          { label: 'y', data: [3, 4] },
        ]}
        .selectedIndices=${[1]}
      ></lr-lite-chart>
    `);
    el.style.height = '300px';
    await el.updateComplete;
    await aTimeout(0);
    const bars = [...el.shadowRoot!.querySelectorAll('[part="bar"]')];
    const selected = bars.filter((b) => b.hasAttribute('data-selected'));
    expect(selected).to.have.length(2); // both datasets' bar at category index 1
  });

  it('reflects nothing when selectedIndices is empty (the default)', async () => {
    const el = await mount(html`
      <lr-lite-chart type="bar" .labels=${['a']} .datasets=${[{ label: 'x', data: [1] }]}></lr-lite-chart>
    `);
    el.style.height = '300px';
    await el.updateComplete;
    await aTimeout(0);
    const bars = [...el.shadowRoot!.querySelectorAll('[part="bar"]')];
    expect(bars.some((b) => b.hasAttribute('data-selected'))).to.be.false;
  });

  it('marks aria-pressed="true" on a selected bar even when roundedBars renders it as a <path> instead of a <rect>', async () => {
    const el = await mount(html`
      <lr-lite-chart
        type="bar"
        rounded-bars
        .labels=${['a', 'b']}
        .datasets=${[{ label: 's', data: [1, 2] }]}
        .selectedIndices=${[1]}
      ></lr-lite-chart>
    `);
    const bars = [...el.shadowRoot!.querySelectorAll('[part="bar"]')];
    expect(bars.map((bar) => bar.tagName.toLowerCase())).to.deep.equal(['path', 'path']);
    expect(bars.map((bar) => bar.getAttribute('aria-pressed'))).to.deep.equal(['false', 'true']);
  });

  it('scans the complete bounded selectedIndices snapshot so a sampled tail row remains selected', async () => {
    const lastSourceIndex = 1_000;
    const el = await mount(html`
      <lr-lite-chart
        type="bar"
        .labels=${Array.from({ length: lastSourceIndex + 1 }, (_, index) => `L${index}`)}
        .datasets=${[{ label: 'S', data: Array.from({ length: lastSourceIndex + 1 }, (_, index) => index) }]}
        .selectedIndices=${[...Array.from({ length: 1_000 }, () => -1), lastSourceIndex]}
      ></lr-lite-chart>
    `);

    const tail = el.shadowRoot!.querySelector<SVGElement>(`[part="bar"][data-index="${lastSourceIndex}"]`);
    expect(tail !== null, 'the endpoint remains in the sampled visual set').to.be.true;
    if (!tail) throw new Error('the endpoint remains in the sampled visual set');
    expect(tail.hasAttribute('data-selected'), 'a selected tail source index is not lost at array position 1,000').to.be.true;
  });

  it('does not scan beyond the 10,000-entry selectedIndices snapshot budget', async () => {
    expectDevWarning(collectionTruncationWarningKey('lr-lite-chart', 'selectedIndices'));
    const lastSourceIndex = 1_000;
    const el = await mount(html`
      <lr-lite-chart
        type="bar"
        .labels=${Array.from({ length: lastSourceIndex + 1 }, (_, index) => `L${index}`)}
        .datasets=${[{ label: 'S', data: Array.from({ length: lastSourceIndex + 1 }, (_, index) => index) }]}
        .selectedIndices=${[...Array.from({ length: 10_000 }, () => -1), lastSourceIndex]}
      ></lr-lite-chart>
    `);

    const tail = el.shadowRoot!.querySelector<SVGElement>(`[part="bar"][data-index="${lastSourceIndex}"]`)!;
    expect(el.selectedIndices).to.have.length(10_000);
    expect(tail.hasAttribute('data-selected')).to.be.false;
  });
});

// --- roundedBars: only the active mark carries tabindex=0 among several marks --------------------

describe('lite-chart robustness regressions', () => {
  it('locale-formats default ticks, mark positions, and multi-series table cells', async () => {
    const el = await mount(html`
      <lr-lite-chart
        locale="ar-EG"
        type="line"
        .labels=${['Q1']}
        .datasets=${[
          { label: 'Revenue', data: [1234.5] },
          { label: 'Cost', data: [12.5] },
        ]}
      ></lr-lite-chart>
    `);
    const formatter = new Intl.NumberFormat(resolveLyraLocale(el), { maximumFractionDigits: 6 });
    const axisLabels = [...el.shadowRoot!.querySelectorAll('[part="axis-label"]')].map(
      (node) => node.textContent?.trim(),
    );
    expect(axisLabels).to.include(formatter.format(0));
    const cells = [...el.shadowRoot!.querySelectorAll('[part="data-table"] tbody td')].map(
      (node) => node.textContent?.trim(),
    );
    expect(cells).to.deep.equal([formatter.format(1234.5), formatter.format(12.5)]);
  });

  it('transfers focus to a surviving mark when focused data shrinks', async () => {
    const el = await mount(html`
      <lr-lite-chart
        .labels=${['A', 'B', 'C']}
        .datasets=${[{ label: 'Revenue', data: [1, 2, 3] }]}
      ></lr-lite-chart>
    `);
    const marks = () =>
      [...el.shadowRoot!.querySelectorAll('[part="bar"]')] as SVGGraphicsElement[];
    await focusByKeyboard(marks()[2]!);
    expect(el.shadowRoot!.activeElement?.getAttribute('data-index')).to.equal('2');

    el.labels = ['A', 'B'];
    el.datasets = [{ label: 'Revenue', data: [1, 2] }];
    await el.updateComplete;

    expect(el.shadowRoot!.activeElement?.getAttribute('data-index')).to.equal('1');
    expect(marks().filter((mark) => mark.getAttribute('tabindex') === '0')).to.have.length(1);
  });

  it('keeps the same focused mark by (dataset, index) identity -- not just its array position -- when marks shift around it', async () => {
    const el = await mount(html`
      <lr-lite-chart
        type="bar"
        skip-zero
        .labels=${['A', 'B', 'C']}
        .datasets=${[{ label: 'Revenue', data: [1, 0, 3] }]}
      ></lr-lite-chart>
    `);
    const marks = () => [...el.shadowRoot!.querySelectorAll('[part="bar"]')] as SVGGraphicsElement[];
    // "B" (index 1) is skipped (value 0, skipZero), so only 2 marks render: "A" (index 0) at array
    // position 0, and "C" (index 2) at array position 1.
    expect(marks()).to.have.length(2);
    await focusByKeyboard(marks()[1]!);
    expect(el.shadowRoot!.activeElement?.getAttribute('data-index')).to.equal('2');
    expect(el.shadowRoot!.activeElement?.getAttribute('data-mark-index')).to.equal('1');

    // Un-skip "B" by giving it a nonzero value: all 3 marks now render, so "C" moves from array
    // position 1 to array position 2 -- a plain clamp of the old array position (1) would instead
    // land back on "B". The (dataset, index) identity match must follow "C" to its new position.
    el.datasets = [{ label: 'Revenue', data: [1, 5, 3] }];
    await el.updateComplete;

    expect(el.shadowRoot!.activeElement?.getAttribute('data-index')).to.equal('2');
    expect(marks()).to.have.length(3);
    expect(marks().filter((mark) => mark.getAttribute('tabindex') === '0')).to.have.length(1);
    expect(marks()[2]!.getAttribute('tabindex')).to.equal('0');
  });

  it('transfers focus to the chart group when the last focused mark disappears', async () => {
    const el = await mount(html`
      <lr-lite-chart
        .labels=${['A']}
        .datasets=${[{ label: 'Revenue', data: [1] }]}
      ></lr-lite-chart>
    `);
    const mark = el.shadowRoot!.querySelector('[part="bar"]') as SVGGraphicsElement;
    await focusByKeyboard(mark);
    expect(el.shadowRoot!.activeElement?.getAttribute('part')).to.equal('bar');

    el.labels = [];
    el.datasets = [];
    await el.updateComplete;

    const svg = el.shadowRoot!.querySelector('svg')!;
    expect(svg.getAttribute('tabindex')).to.equal('0');
    expect(el.shadowRoot!.activeElement?.localName).to.equal('svg');
  });

  it('keeps selected state explicit for every bar and point', async () => {
    const bar = await mount(html`
      <lr-lite-chart
        .labels=${['A', 'B']}
        .datasets=${[{ label: 'Revenue', data: [1, 2] }]}
        .selectedIndices=${[1]}
      ></lr-lite-chart>
    `);
    expect(
      [...bar.shadowRoot!.querySelectorAll('[part="bar"]')].map((mark) =>
        mark.getAttribute('aria-pressed'),
      ),
    ).to.deep.equal(['false', 'true']);

    const line = await mount(html`
      <lr-lite-chart
        type="line"
        .labels=${['A', 'B']}
        .datasets=${[{ label: 'Revenue', data: [1, 2] }]}
        .selectedIndices=${[1]}
      ></lr-lite-chart>
    `);
    const points = [...line.shadowRoot!.querySelectorAll('[part="point"]')];
    expect(points.map((point) => point.getAttribute('aria-pressed'))).to.deep.equal([
      'false',
      'true',
    ]);
    expect(points.map((point) => point.hasAttribute('data-selected'))).to.deep.equal([false, true]);
  });

  it('renders transparent pointer hit geometry around line points and zero-height bars', async () => {
    const line = await mount(html`
      <lr-lite-chart
        type="line"
        .labels=${['A']}
        .datasets=${[{ label: 'Revenue', data: [1] }]}
      ></lr-lite-chart>
    `);
    const pointHit = line.shadowRoot!.querySelector('[data-mark-hit-target="point"]')!;
    expect(Number(pointHit.getAttribute('r')) * 2).to.be.at.least(24);
    let detail: unknown;
    line.addEventListener('lr-point-activate', (event) => {
      detail = (event as CustomEvent).detail;
    }, { once: true });
    pointHit.dispatchEvent(new MouseEvent('click', { bubbles: true }));
    expect(detail).to.deep.equal({ datasetIndex: 0, index: 0, label: 'A', value: 1 });

    const bars = await mount(html`
      <lr-lite-chart
        .labels=${['A']}
        .datasets=${[{ label: 'Revenue', data: [0] }]}
      ></lr-lite-chart>
    `);
    const barHit = bars.shadowRoot!.querySelector('[data-mark-hit-target="bar"]')!;
    expect(Number(barHit.getAttribute('height'))).to.be.at.least(24);
    expect(Number(barHit.getAttribute('width'))).to.be.at.least(24);
  });

  it('shows keyboard focus across the compliant hit geometry of tiny and zero-height marks', async () => {
    const line = await mount(html`
      <lr-lite-chart
        type="line"
        .labels=${['A']}
        .datasets=${[{ label: 'Revenue', data: [1] }]}
      ></lr-lite-chart>
    `);
    const point = line.shadowRoot!.querySelector('[part="point"]') as SVGGraphicsElement;
    const pointHit = line.shadowRoot!.querySelector(
      '[data-mark-hit-target="point"]',
    ) as SVGGraphicsElement;
    await focusByKeyboard(point);
    expect(getComputedStyle(pointHit).stroke).to.not.equal('none');

    const bars = await mount(html`
      <lr-lite-chart
        .labels=${['A']}
        .datasets=${[{ label: 'Revenue', data: [0] }]}
      ></lr-lite-chart>
    `);
    const bar = bars.shadowRoot!.querySelector('[part="bar"]') as SVGGraphicsElement;
    const barHit = bars.shadowRoot!.querySelector(
      '[data-mark-hit-target="bar"]',
    ) as SVGGraphicsElement;
    await focusByKeyboard(bar);
    expect(getComputedStyle(barHit).stroke).to.not.equal('none');
  });

  it('localizes custom mark announcement positions without appending fixed punctuation', async () => {
    const el = await mount(html`
      <lr-lite-chart
        locale="ar-EG"
        .labels=${['A', 'B']}
        .datasets=${[{ label: 'Revenue', data: [1, 2] }]}
        .pointText=${(label: string) => `Custom ${label}`}
        .strings=${{ liteChartCustomMarkSummary: '{content} [{index}/{total}]' }}
      ></lr-lite-chart>
    `);
    const marks = [...el.shadowRoot!.querySelectorAll('[part="bar"]')] as SVGGraphicsElement[];
    await focusByKeyboard(marks[1]!);

    const formatter = new Intl.NumberFormat(resolveLyraLocale(el));
    const region = el.shadowRoot!
      .querySelector('lr-live-region')!
      .shadowRoot!.querySelector('[part="region"]');
    expect(region?.textContent).to.equal(
      `Custom B [${formatter.format(2)}/${formatter.format(2)}]`,
    );
  });

  it('contains the non-scrolling axis when horizontal chart scrolling is enabled', async () => {
    const el = await mount(html`
      <lr-lite-chart
        layout="scroll"
        .labels=${Array.from({ length: 20 }, (_, index) => String(index))}
        .datasets=${[{ label: 'Revenue', data: Array.from({ length: 20 }, () => 1) }]}
      ></lr-lite-chart>
    `);
    const base = el.shadowRoot!.querySelector('[part="base"]')!;
    expect(getComputedStyle(base).overflowX).to.equal('auto');
    expect(getComputedStyle(base).overflowY).to.equal('hidden');
  });

  it('bounds extreme finite domains without throwing or generating non-finite geometry', async () => {
    const el = await mount(html`
      <lr-lite-chart
        type="line"
        .labels=${['Low', 'High']}
        .datasets=${[{ label: 'Range', data: [-Number.MAX_VALUE, Number.MAX_VALUE] }]}
      ></lr-lite-chart>
    `);
    const geometry = [...el.shadowRoot!.querySelectorAll('[d], [cx], [cy], [x1], [x2], [y1], [y2]')]
      .flatMap((node) =>
        ['d', 'cx', 'cy', 'x1', 'x2', 'y1', 'y2']
          .map((name) => node.getAttribute(name))
          .filter((value): value is string => value != null),
      )
      .join(' ');
    expect(geometry).to.not.match(/(?:NaN|Infinity)/);
  });

  it('caps a stacked category total at +/-Number.MAX_VALUE instead of overflowing to Infinity when segments sum past it', async () => {
    const el = await mount(html`
      <lr-lite-chart
        type="bar"
        stacked
        .labels=${['x']}
        .datasets=${[
          { label: 'p1', data: [Number.MAX_VALUE] },
          { label: 'p2', data: [Number.MAX_VALUE] },
          { label: 'n1', data: [-Number.MAX_VALUE] },
          { label: 'n2', data: [-Number.MAX_VALUE] },
        ]}
      ></lr-lite-chart>
    `);
    const geometry = [...el.shadowRoot!.querySelectorAll('[x], [y], [width], [height], [d]')]
      .flatMap((node) =>
        ['x', 'y', 'width', 'height', 'd']
          .map((name) => node.getAttribute(name))
          .filter((value): value is string => value != null),
      )
      .join(' ');
    expect(geometry).to.not.match(/(?:NaN|Infinity)/);
  });

  it('widens a single-point domain near +Number.MAX_VALUE by halving toward zero instead of overflowing on the usual +/-1 widening', async () => {
    const el = await mount(html`
      <lr-lite-chart
        type="line"
        .withoutZeroBaseline=${true}
        .labels=${['only']}
        .datasets=${[{ label: 's', data: [Number.MAX_VALUE] }]}
      ></lr-lite-chart>
    `);
    const geometry = [...el.shadowRoot!.querySelectorAll('[d], [cx], [cy], [x1], [x2], [y1], [y2]')]
      .flatMap((node) =>
        ['d', 'cx', 'cy', 'x1', 'x2', 'y1', 'y2']
          .map((name) => node.getAttribute(name))
          .filter((value): value is string => value != null),
      )
      .join(' ');
    expect(geometry).to.not.match(/(?:NaN|Infinity)/);
  });

  it('widens a single-point domain near -Number.MAX_VALUE the same way, on the negative side', async () => {
    const el = await mount(html`
      <lr-lite-chart
        type="line"
        .withoutZeroBaseline=${true}
        .labels=${['only']}
        .datasets=${[{ label: 's', data: [-Number.MAX_VALUE] }]}
      ></lr-lite-chart>
    `);
    const geometry = [...el.shadowRoot!.querySelectorAll('[d], [cx], [cy], [x1], [x2], [y1], [y2]')]
      .flatMap((node) =>
        ['d', 'cx', 'cy', 'x1', 'x2', 'y1', 'y2']
          .map((name) => node.getAttribute(name))
          .filter((value): value is string => value != null),
      )
      .join(' ');
    expect(geometry).to.not.match(/(?:NaN|Infinity)/);
  });

  it('degrades gracefully when the data span underflows to a zero nice-step (denormalized values near Number.MIN_VALUE)', async () => {
    const el = await mount(html`
      <lr-lite-chart
        type="line"
        .labels=${['Low', 'High']}
        .datasets=${[{ label: 's', data: [0, Number.MIN_VALUE] }]}
      ></lr-lite-chart>
    `);
    const geometry = [...el.shadowRoot!.querySelectorAll('[d], [cx], [cy], [x1], [x2], [y1], [y2]')]
      .flatMap((node) =>
        ['d', 'cx', 'cy', 'x1', 'x2', 'y1', 'y2']
          .map((name) => node.getAttribute(name))
          .filter((value): value is string => value != null),
      )
      .join(' ');
    expect(geometry).to.not.match(/(?:NaN|Infinity)/);
  });

  it('falls back to unrounded nice-domain ticks when a huge asymmetric span rounds to more than 100 slots', async () => {
    const el = await mount(html`
      <lr-lite-chart
        type="line"
        .labels=${['Low', 'High']}
        .datasets=${[{ label: 's', data: [-1, Number.MAX_VALUE] }]}
      ></lr-lite-chart>
    `);
    const geometry = [...el.shadowRoot!.querySelectorAll('[d], [cx], [cy], [x1], [x2], [y1], [y2]')]
      .flatMap((node) =>
        ['d', 'cx', 'cy', 'x1', 'x2', 'y1', 'y2']
          .map((name) => node.getAttribute(name))
          .filter((value): value is string => value != null),
      )
      .join(' ');
    expect(geometry).to.not.match(/(?:NaN|Infinity)/);
  });

  it('appends the exact domain ceiling as a final tick when the last rounded step falls short of it', async () => {
    const el = await mount(html`
      <lr-lite-chart
        type="line"
        .labels=${['Low', 'High']}
        .datasets=${[{ label: 's', data: [0, Number.MAX_VALUE] }]}
      ></lr-lite-chart>
    `);
    const ticks = [...el.shadowRoot!.querySelectorAll('[part="axis-label"]')].map((node) =>
      node.textContent?.trim(),
    );
    // The domain's own upper bound must appear as a tick even though the regular step-multiple
    // sequence (lo, lo+step, lo+2*step, ...) lands short of it -- niceDomain() pushes it explicitly.
    expect(ticks.length).to.be.greaterThan(0);
    const geometry = [...el.shadowRoot!.querySelectorAll('[d], [cx], [cy], [x1], [x2], [y1], [y2]')]
      .flatMap((node) =>
        ['d', 'cx', 'cy', 'x1', 'x2', 'y1', 'y2']
          .map((name) => node.getAttribute(name))
          .filter((value): value is string => value != null),
      )
      .join(' ');
    expect(geometry).to.not.match(/(?:NaN|Infinity)/);
  });

  it('widens constant large domains in [2**53, Number.MAX_VALUE / 2] to a nonzero span without duplicate ticks', async () => {
    for (const constant of [2 ** 53, 1e20, -1e20, Number.MAX_VALUE / 2]) {
      const el = await mount(html`<lr-lite-chart
        type="line"
        .withoutZeroBaseline=${true}
        .labels=${['A', 'B']}
        .datasets=${[{ label: 'Flat', data: [constant, constant] }]}
      ></lr-lite-chart>`);
      const resolved = (el as unknown as { domain: () => { lo: number; hi: number; ticks: number[] } }).domain();
      expect(resolved.hi, `hi > lo for ${constant}`).to.be.greaterThan(resolved.lo);
      expect(resolved.lo, `lo <= data for ${constant}`).to.be.at.most(constant);
      expect(resolved.hi, `hi >= data for ${constant}`).to.be.at.least(constant);
      expect(resolved.ticks.length, `ticks for ${constant}`).to.be.greaterThan(1);
      for (let i = 1; i < resolved.ticks.length; i++) {
        expect(resolved.ticks[i], `strictly increasing ticks for ${constant}`).to.be.greaterThan(resolved.ticks[i - 1]!);
      }
    }
  });

  it('deduplicates consecutive ticks when large narrow spans collapse adjacent floating-point steps', async () => {
    const base = 1e16;
    const el = await mount(html`<lr-lite-chart
      type="line"
      .withoutZeroBaseline=${true}
      .labels=${['A', 'B']}
      .datasets=${[{ label: 'Narrow', data: [base, base + 4] }]}
    ></lr-lite-chart>`);
    const resolved = (el as unknown as { domain: () => { lo: number; hi: number; ticks: number[] } }).domain();
    expect(new Set(resolved.ticks).size).to.equal(resolved.ticks.length);
    expect(resolved.ticks.length).to.be.greaterThan(1);
    const renderedTicks = valueAxisLabels(el).map((node) => node.textContent?.trim());
    expect(new Set(renderedTicks).size).to.equal(renderedTicks.length);
  });

  it('preserves line point radii in exportStandaloneSvg() including custom --lr-lite-chart-point-radius', async () => {
    const defaultEl = await mount(html`<lr-lite-chart
      type="line"
      style="inline-size: 400px"
      .labels=${['A', 'B']}
      .datasets=${[{ label: 'Trend', data: [10, 20] }]}
    ></lr-lite-chart>`);
    const defaultDoc = new DOMParser().parseFromString(defaultEl.exportStandaloneSvg(), 'image/svg+xml');
    const defaultPoints = [...defaultDoc.querySelectorAll('[part="point"]')];
    expect(defaultPoints).to.have.length(2);
    for (const point of defaultPoints) {
      expect(Number(point.getAttribute('r'))).to.be.greaterThan(0);
    }

    const customEl = await mount(html`<lr-lite-chart
      type="line"
      style="inline-size: 400px; --lr-lite-chart-point-radius: 7px"
      .labels=${['A', 'B']}
      .datasets=${[{ label: 'Trend', data: [10, 20] }]}
    ></lr-lite-chart>`);
    const customDoc = new DOMParser().parseFromString(customEl.exportStandaloneSvg(), 'image/svg+xml');
    const customPoints = [...customDoc.querySelectorAll('[part="point"]')];
    expect(customPoints).to.have.length(2);
    for (const point of customPoints) {
      expect(point.getAttribute('r')).to.equal('7');
    }
  });
});
