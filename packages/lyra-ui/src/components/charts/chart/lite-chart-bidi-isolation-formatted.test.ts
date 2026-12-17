import { LYRA_DEFAULT_STRINGS, registerLyraLocale } from '../../../internal/localization.js';
import { renderedChartTextBox as renderedBox } from '../../../../test/chart-rendered-box.js';
import { fixture, expect, html } from '@open-wc/testing';
import '../../lr-lite-chart.js';
import { LyraLiteChart } from '../../lr-lite-chart.js';
import type { LyraChartFormatterContext } from './chart.class.js';
import { expectLocaleFallback } from '../../../../test/expected-locale-fallbacks.js';
import { mount, categoryAxisLabels, textGeometryBox, valueAxisLabels } from '../../../../test/lite-chart-fixtures.js';

// Locale formatting and RTL fixtures deliberately retain the unregistered English messages.
expectLocaleFallback('de-DE', ['chartData', 'liteChartBarLabel']);

expectLocaleFallback('ar-EG', [
  'chartCategory',
  'chartData',
  'liteChartBarLabel',
]);

// 11.0.0 gave lr-chart and lr-box-plot the dataTableToggle disclosure but not lr-lite-chart, which
// extends LyraElement directly and inherits nothing. That left the CHEAP component with the
// expensive workaround: lite-chart exists precisely to avoid the Chart.js peers, so an app that
// chose it for that reason had to either hand-roll a <details> around a duplicated table -- the
// exact thing 11.0.0 set out to remove -- or adopt lr-chart and pull in Chart.js for a button.
describe('data-table disclosure', () => {
  async function liteChartWith(markup: unknown): Promise<LyraLiteChart> {
    const el = (await fixture(markup as never)) as LyraLiteChart;
    el.labels = ['Q1', 'Q2'];
    el.datasets = [
      { label: 'Revenue', data: [1, 2] },
      { label: 'Cost', data: [3, 4] },
    ];
    await el.updateComplete;
    return el;
  }

  const toggle = (el: LyraLiteChart): HTMLButtonElement | null =>
    el.shadowRoot!.querySelector<HTMLButtonElement>('[part~="data-table-toggle"]');
  const wrapper = (el: LyraLiteChart): HTMLElement =>
    el.shadowRoot!.querySelector<HTMLElement>('[part~="data-table"]')!;

  it('renders no toggle while the property is unset', async () => {
    const el = await liteChartWith(html`<lr-lite-chart></lr-lite-chart>`);
    expect(toggle(el) === null, 'opt-in only').to.be.true;
    expect(wrapper(el).hasAttribute('data-visually-hidden')).to.be.true;
  });

  it('makes the table visible with with-data-table, matching lr-chart', async () => {
    const el = await liteChartWith(html`<lr-lite-chart with-data-table></lr-lite-chart>`);
    expect(wrapper(el).hasAttribute('data-visually-hidden')).to.be.false;
  });

  it('renders a wired disclosure button when opted in', async () => {
    const el = await liteChartWith(html`<lr-lite-chart data-table-toggle></lr-lite-chart>`);
    const button = toggle(el)!;

    expect(button, 'the disclosure renders').to.exist;
    expect(button.textContent?.trim(), 'localized, not hard-coded').to.not.equal('');
    expect(button.getAttribute('aria-expanded')).to.equal('false');
    expect(button.getAttribute('aria-controls')).to.equal(wrapper(el).id);
  });

  it('keeps a short localized disclosure label at the token hit-area width', async () => {
    const el = await liteChartWith(html`<lr-lite-chart
      data-table-toggle
      style="--lr-icon-button-size: 64px"
      .strings=${{ chartData: 'i' }}
    ></lr-lite-chart>`);
    const button = toggle(el);

    expect(button !== null, 'the disclosure renders').to.equal(true);
    if (!button) throw new Error('Expected a data-table disclosure button');
    expect(button.textContent?.trim()).to.equal('i');
    button.style.justifySelf = 'start';
    expect(button.getBoundingClientRect().width).to.be.at.least(64);
  });

  it('reveals the table on activation and keeps it in the DOM throughout', async () => {
    const el = await liteChartWith(html`<lr-lite-chart data-table-toggle></lr-lite-chart>`);
    expect(el.shadowRoot!.querySelector('table'), 'present while collapsed').to.exist;

    toggle(el)!.click();
    await el.updateComplete;
    expect(toggle(el)!.getAttribute('aria-expanded')).to.equal('true');
    expect(wrapper(el).hasAttribute('data-visually-hidden')).to.be.false;
    expect(el.shadowRoot!.querySelector('table'), 'never left the DOM').to.exist;
  });

  it('reveals the existing single-series data list through the same disclosure state', async () => {
    const el = await mount(html`<lr-lite-chart
      data-table-toggle
      .labels=${['Q1', 'Q2']}
      .datasets=${[{ label: 'Revenue', data: [1, 2] }]}
    ></lr-lite-chart>`);
    const list = el.shadowRoot!.querySelector<HTMLElement>('[part="data-list"]')!;

    expect(list.classList.contains('sr-only')).to.be.true;
    toggle(el)!.click();
    await el.updateComplete;
    expect(list.classList.contains('sr-only')).to.be.false;
  });

  it('synchronizes a slotted data alternative with the disclosure state', async () => {
    const el = await liteChartWith(html`
      <lr-lite-chart data-table-toggle>
        <table slot="data-table">
          <caption>Custom data</caption>
          <tbody><tr><td>Revenue</td></tr></tbody>
        </table>
      </lr-lite-chart>
    `);
    const custom = el.querySelector<HTMLTableElement>('table[slot="data-table"]')!;

    expect(wrapper(el).hasAttribute('data-visually-hidden')).to.be.true;
    expect(wrapper(el).getBoundingClientRect().height).to.equal(1);
    expect(custom.textContent).to.contain('Revenue');

    toggle(el)!.click();
    await el.updateComplete;

    expect(toggle(el)!.getAttribute('aria-expanded')).to.equal('true');
    expect(wrapper(el).hasAttribute('data-visually-hidden')).to.be.false;
    expect(wrapper(el).getBoundingClientRect().height).to.be.greaterThan(1);
  });

  it('starts expanded when with-data-table is set alongside the toggle', async () => {
    const el = await liteChartWith(
      html`<lr-lite-chart with-data-table data-table-toggle></lr-lite-chart>`,
    );
    expect(toggle(el)!.getAttribute('aria-expanded')).to.equal('true');
  });

  it('is accessible collapsed and expanded', async () => {
    const el = await liteChartWith(html`<lr-lite-chart data-table-toggle></lr-lite-chart>`);
    await expect(el).to.be.accessible();
    toggle(el)!.click();
    await el.updateComplete;
    await expect(el).to.be.accessible();
  });
});

describe('lr-lite-chart formatter metadata', () => {
  it('names the value axis and the datum on every surface it formats', async () => {
    const seen: LyraChartFormatterContext[] = [];
    const el = await mount(html`<lr-lite-chart
      type="bar"
      with-legend
      .labels=${['Jan', 'Feb']}
      .datasets=${[{ label: 'Revenue', data: [1, 2] }]}
      .formatter=${(context: LyraChartFormatterContext) => {
        seen.push(context);
        return `#${context.value}`;
      }}
    ></lr-lite-chart>`);

    const tick = seen.find((context) => context.surface === 'tick');
    expect(tick?.axis, 'a value-axis tick names its scale').to.equal('y');

    const visual = seen.find((context) => context.surface === 'visual');
    expect(visual?.axis, 'a mark label names its scale').to.equal('y');
    expect(visual?.index, 'and the category it belongs to').to.be.a('number');
    expect(visual?.seriesLabel, 'and its series').to.equal('Revenue');

    const legend = seen.find((context) => context.surface === 'legend');
    expect(legend?.axis, 'a legend entry names its scale').to.equal('y');
    expect(legend?.datasetIndex, 'and its dataset').to.equal(0);

    expect(
      el.shadowRoot!.querySelectorAll('[part="legend-text"]').length,
      'the legend entry still renders its formatted text',
    ).to.equal(1);
  });

  it('tells the visual formatter which category a mark is, not just which series', async () => {
    const indexes: (number | undefined)[] = [];
    await mount(html`<lr-lite-chart
      type="line"
      .labels=${['A', 'B', 'C']}
      .datasets=${[{ label: 'Series', data: [1, 2, 3] }]}
      .formatter=${(context: LyraChartFormatterContext) => {
        if (context.surface === 'visual') indexes.push(context.index);
        return String(context.value);
      }}
    ></lr-lite-chart>`);
    expect(indexes, 'every plotted point reports its own category index').to.deep.equal([0, 1, 2]);
  });
});

describe('bidi isolation of formatted labels', () => {
  const BIDI_CONTROLS = /[\u061c\u200e\u200f\u202a-\u202e\u2066-\u2069]/;

  /** Viewport box of `needle`'s first rendered occurrence under `root`, measured through a DOM
   *  Range so the bidi reordering the engine actually painted is what gets compared. SVG's own
   *  getExtentOfChar() is no substitute: WebKit reports logical rather than visual positions and
   *  Gecko mis-offsets every character after a bidi control. */


  const rateLabel = (value: number) => `${value} MiB/s`;

  it('keeps a number-first formatted value tick in number-unit order under dir="rtl" without moving the axis', async () => {
    const el = await mount(html`<lr-lite-chart
      dir="rtl"
      type="line"
      value-axis-gutter="auto"
      style="inline-size: 480px"
      .labels=${['Jan', 'Feb', 'Mar']}
      .datasets=${[{ label: 'Throughput', data: [1.2, 2.4, 3.6] }]}
      .tickFormat=${rateLabel}
    ></lr-lite-chart>`);
    const ticks = valueAxisLabels(el);
    expect(ticks.length, 'value-axis ticks').to.be.greaterThan(1);
    const plotRight = Math.max(
      ...[...el.shadowRoot!.querySelectorAll<SVGLineElement>('[part="grid-line"]')].map(
        (line) => line.x2.baseVal.value,
      ),
    );
    for (const tick of ticks) {
      const text = tick.textContent ?? '';
      expect(text, 'the tick keeps the formatter string verbatim').to.match(/^\d[\d.]* MiB\/s$/);
      const number = renderedBox(tick, text[0]!);
      const unit = renderedBox(tick, 'MiB/s');
      expect(number.left, `"${text}" paints its number before its unit`).to.be.below(unit.left);
      // The value axis keeps its logical-start (right-hand under RTL) placement: the `end` anchor
      // still resolves against the host's RTL direction, so the label grows rightward from its
      // own x, clear of the plot's right edge. A flipped anchor would put it over the plot.
      const box = tick.getBBox();
      expect(box.x, `"${text}" is anchored at its own x`).to.be.closeTo(tick.x.baseVal[0]!.value, 0.5);
      expect(box.x, `"${text}" stays in the right-hand gutter`).to.be.at.least(plotRight);
    }
    const categories = categoryAxisLabels(el);
    const order = categories
      .map((label) => ({ text: label.textContent, left: textGeometryBox(label).left }))
      .sort((a, b) => a.left - b.left)
      .map((label) => label.text);
    expect(order, 'categories stay chronological left-to-right').to.deep.equal(['Jan', 'Feb', 'Mar']);
    // The boundary ticks keep their interior-facing RTL anchors: the first grows rightward from its
    // x, the last leftward. A flipped anchor would move either by its whole width; the 2px margin
    // only absorbs Chromium's glyph box for `J`, which starts 1px before the pen position.
    const first = categories[0]!;
    const last = categories[categories.length - 1]!;
    expect(first.getBBox().x, 'first category anchor').to.be.closeTo(first.x.baseVal[0]!.value, 2);
    const lastBox = last.getBBox();
    expect(lastBox.x + lastBox.width, 'last category anchor').to.be.closeTo(last.x.baseVal[0]!.value, 2);
  });

  it('keeps an Arabic-script formatted tick right-to-left under dir="rtl" (first-strong, not forced LTR)', async () => {
    const unitWord = 'كيلوبايت';
    const el = await mount(html`<lr-lite-chart
      dir="rtl"
      type="line"
      value-axis-gutter="auto"
      style="inline-size: 480px"
      .labels=${['Jan', 'Feb', 'Mar']}
      .datasets=${[{ label: 'Throughput', data: [10, 20, 30] }]}
      .tickFormat=${(value: number) => `${value} ${unitWord}`}
    ></lr-lite-chart>`);
    const ticks = valueAxisLabels(el).filter((tick) => (tick.textContent ?? '').startsWith('1'));
    expect(ticks.length, 'a tick whose number starts with 1').to.be.greaterThan(0);
    for (const tick of ticks) {
      const text = tick.textContent ?? '';
      const number = renderedBox(tick, '1');
      const unit = renderedBox(tick, unitWord);
      expect(number.left, `"${text}" reads right-to-left: number on the right`).to.be.above(unit.left);
    }
  });

  it('keeps a number-first category tick in logical order under dir="rtl"', async () => {
    const el = await mount(html`<lr-lite-chart
      dir="rtl"
      type="bar"
      style="inline-size: 480px"
      .labels=${['9:00 AM', '10:00 AM', '11:00 AM']}
      .datasets=${[{ label: 'Visits', data: [1, 2, 3] }]}
    ></lr-lite-chart>`);
    const labels = categoryAxisLabels(el);
    expect(labels.map((label) => label.textContent)).to.deep.equal(['9:00 AM', '10:00 AM', '11:00 AM']);
    for (const label of labels) {
      const text = label.textContent ?? '';
      expect(renderedBox(label, text[0]!).left, `"${text}" paints its time before AM`).to.be.below(
        renderedBox(label, 'AM').left,
      );
    }
    const order = labels
      .map((label) => ({ text: label.textContent, left: textGeometryBox(label).left }))
      .sort((a, b) => a.left - b.left)
      .map((label) => label.text);
    expect(order).to.deep.equal(['9:00 AM', '10:00 AM', '11:00 AM']);
  });

  it('isolates formatted legend text and generated table cells under dir="rtl"', async () => {
    const el = await mount(html`<lr-lite-chart
      dir="rtl"
      type="bar"
      with-legend
      with-data-table
      style="inline-size: 480px"
      .labels=${['9:00 AM', '10:00 AM']}
      .datasets=${[
        { label: 'Up', data: [1.5, 2.5] },
        { label: 'Down', data: [3.5, 4.5] },
      ]}
      .legendText=${() => '7.5 MiB/s'}
      .tableCellFormatter=${rateLabel}
    ></lr-lite-chart>`);
    const legendTexts = [...el.shadowRoot!.querySelectorAll('[part="legend-text"]')];
    expect(legendTexts.length).to.equal(2);
    for (const legendText of legendTexts) {
      expect(legendText.textContent).to.equal('7.5 MiB/s');
      expect(renderedBox(legendText, '7.5').left, 'legend value before unit').to.be.below(
        renderedBox(legendText, 'MiB/s').left,
      );
    }
    const cells = [...el.shadowRoot!.querySelectorAll('[part="table"] td')];
    expect(cells.map((cell) => cell.textContent)).to.deep.equal([
      '1.5 MiB/s', '3.5 MiB/s', '2.5 MiB/s', '4.5 MiB/s',
    ]);
    for (const cell of cells) {
      const text = cell.textContent ?? '';
      expect(renderedBox(cell, text.slice(0, 3)).left, `cell "${text}"`).to.be.below(
        renderedBox(cell, 'MiB/s').left,
      );
    }
    const rowHeaders = [...el.shadowRoot!.querySelectorAll('[part="table"] tbody th')];
    for (const header of rowHeaders) {
      const text = header.textContent ?? '';
      expect(renderedBox(header, text[0]!).left, `row header "${text}"`).to.be.below(
        renderedBox(header, 'AM').left,
      );
    }
  });

  it('isolates the formatted value inside each visible single-series data-list item under dir="rtl"', async () => {
    const el = await mount(html`<lr-lite-chart
      dir="rtl"
      type="line"
      with-data-table
      .labels=${['Jan', 'Feb']}
      .datasets=${[{ label: 'Throughput', data: [1.5, 2.5] }]}
      .pointText=${(_label: string, value: number) => rateLabel(value)}
    ></lr-lite-chart>`);
    const items = [...el.shadowRoot!.querySelectorAll('[part="data-list"] li')];
    expect(items.map((item) => item.textContent)).to.deep.equal([
      '1.5 MiB/s (1 of 2)',
      '2.5 MiB/s (2 of 2)',
    ]);
    for (const item of items) {
      const text = item.textContent ?? '';
      expect(renderedBox(item, text.slice(0, 3)).left, `"${text}"`).to.be.below(
        renderedBox(item, 'MiB/s').left,
      );
    }
  });

  it('keeps accessible names, spoken text and CSV free of bidi control characters', async () => {
    const el = await mount(html`<lr-lite-chart
      dir="rtl"
      type="bar"
      with-legend
      .labels=${['9:00 AM', '10:00 AM']}
      .datasets=${[
        { label: 'Up', data: [1.5, 2.5] },
        { label: 'Down', data: [3.5, 4.5] },
      ]}
      .tickFormat=${rateLabel}
      .pointText=${(label: string, value: number) => `${label}: ${value} MiB/s`}
      .legendText=${() => '7.5 MiB/s'}
      .tableCellFormatter=${rateLabel}
    ></lr-lite-chart>`);
    const root = el.shadowRoot!;
    for (const node of root.querySelectorAll('[aria-label]')) {
      expect(BIDI_CONTROLS.test(node.getAttribute('aria-label') ?? ''), `${node.localName} aria-label`).to.equal(false);
    }
    for (const title of root.querySelectorAll('title')) {
      expect(BIDI_CONTROLS.test(title.textContent ?? ''), 'mark <title>').to.equal(false);
    }
    expect(BIDI_CONTROLS.test(root.textContent ?? ''), 'rendered text').to.equal(false);
    expect(BIDI_CONTROLS.test(el.exportData('csv')), 'CSV export').to.equal(false);
  });

  it('leaves the LTR rendering of formatted labels unchanged', async () => {
    const el = await mount(html`<lr-lite-chart
      type="line"
      value-axis-gutter="auto"
      style="inline-size: 480px"
      .labels=${['Jan', 'Feb', 'Mar']}
      .datasets=${[{ label: 'Throughput', data: [1.2, 2.4, 3.6] }]}
      .tickFormat=${rateLabel}
    ></lr-lite-chart>`);
    const svgBox = el.shadowRoot!.querySelector('svg')!.getBoundingClientRect();
    for (const tick of valueAxisLabels(el)) {
      const text = tick.textContent ?? '';
      expect(renderedBox(tick, text[0]!).left).to.be.below(renderedBox(tick, 'MiB/s').left);
      expect(textGeometryBox(tick).right, `"${text}" stays in the left-hand gutter`).to.be.below(
        svgBox.left + svgBox.width / 2,
      );
    }
  });
});

describe('csv decimal mark', () => {
  // A private-use tag: formats like fr-FR without replacing the real fr-FR catalog for later tests.
  before(() => registerLyraLocale('fr-FR-x-litecsv', { ...LYRA_DEFAULT_STRINGS }));

  it('writes the fr-FR decimal comma on request and keeps the established point by default', async () => {
    const element = await fixture<LyraLiteChart>(html`<lr-lite-chart lang="fr-FR-x-litecsv"
      .labels=${['a', 'b']} .datasets=${[{ label: 'S', data: [1234.5, -12.5] }]}></lr-lite-chart>`);
    expect(element.exportData('csv')).to.equal('label,S\r\na,1234.5\r\nb,-12.5');
    expect(element.exportData('csv', { delimiter: 'auto' })).to.equal('label;S\r\na;1234,5\r\nb;-12,5');
    expect(element.exportData('csv', { delimiter: '\t', decimal: 'auto' })).to.equal('label\tS\r\na\t1234,5\r\nb\t-12,5');
    expect(element.exportData('csv', { decimal: ',' })).to.equal('label,S\r\na,"1234,5"\r\nb,"-12,5"');
  });
});
