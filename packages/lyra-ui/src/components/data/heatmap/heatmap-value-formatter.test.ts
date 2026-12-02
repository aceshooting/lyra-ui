import { expect, fixture, html } from '@open-wc/testing';
import '../../lr-heatmap.js';
import type { LyraHeatmap } from '../../lr-heatmap.js';

const DATA = { kind: 'matrix', rowLabels: ['Row'], colLabels: ['A', 'B'], values: [[2, 8]] } as const;

const text = (el: LyraHeatmap, part: string): string[] =>
  [...el.shadowRoot!.querySelectorAll(`[part="${part}"]`)].map((node) => node.textContent?.trim() ?? '');

describe('<lr-heatmap> valueFormatter', () => {
  it('keeps the locale default unset, then formats legend endpoints, stop labels and the range summary', async () => {
    const el = await fixture<LyraHeatmap>(html`<lr-heatmap style="inline-size: 320px" .data=${DATA}></lr-heatmap>`);
    expect([...text(el, 'legend-lo'), ...text(el, 'legend-hi')]).to.deep.equal(['2', '8']);
    expect(el.getAttribute('aria-label')).to.include('2–8');

    el.valueFormatter = (value) => `${value} kWh`;
    await el.updateComplete;
    expect([...text(el, 'legend-lo'), ...text(el, 'legend-hi')]).to.deep.equal(['2 kWh', '8 kWh']);
    expect(el.getAttribute('aria-label')).to.include('2 kWh–8 kWh');

    el.legendStops = [{ value: 2, color: 'red' }, { value: 8, label: 'High' }];
    await el.updateComplete;
    expect(text(el, 'legend-stop-label')).to.deep.equal(['2 kWh', 'High']);
  });

  it('falls back to the locale default when the formatter throws or returns nothing', async () => {
    const el = await fixture<LyraHeatmap>(html`<lr-heatmap style="inline-size: 320px" .data=${DATA}
      .valueFormatter=${(value: number) => {
        if (value === 2) throw new Error('formatter failed');
        return undefined as unknown as string;
      }}></lr-heatmap>`);
    expect([...text(el, 'legend-lo'), ...text(el, 'legend-hi')]).to.deep.equal(['2', '8']);
  });
});

describe('<lr-heatmap> legendStops', () => {
  it('renders an explicitly empty label as a swatch named by the formatted value', async () => {
    const el = await fixture<LyraHeatmap>(html`<lr-heatmap .data=${DATA}
      .valueFormatter=${(value: number) => `${value} kWh`}
      .legendStops=${[
        { value: 0, label: 'Less' },
        { value: 2, color: 'red', label: '' },
        { value: 5, color: 'green', label: 'Medium' },
        { value: 8, color: 'blue' },
        { value: 10, label: 'More' },
      ]}></lr-heatmap>`);

    const stops = el.shadowRoot!.querySelectorAll('[part="legend-stop"]');
    expect(stops.length).to.equal(5);
    expect(stops[1]?.children.length, 'only the swatch contributes a layout box').to.equal(1);
    expect(text(el, 'legend-stop-label')).to.deep.equal(['Less', 'Medium', '8 kWh', 'More']);
    const swatch = stops[1]?.querySelector('[part="legend-swatch"]');
    expect(swatch?.getAttribute('role')).to.equal('img');
    expect(swatch?.getAttribute('aria-label')).to.equal('2 kWh');
  });

  it('skips a nullish stop or one with neither a finite value nor a label instead of printing NaN', async () => {
    const stops = [
      null,
      { value: Number.NaN, color: 'red' },
      { value: undefined, color: 'blue' },
      { value: Number.NaN, label: 'Captioned' },
      { value: 4, color: 'green' },
    ] as unknown as LyraHeatmap['legendStops'];
    const el = await fixture<LyraHeatmap>(html`<lr-heatmap .data=${DATA} .legendStops=${stops}></lr-heatmap>`);
    expect(text(el, 'legend-stop-label')).to.deep.equal(['Captioned', '4']);
  });
});

describe('<lr-heatmap> exportData CSV options', () => {
  it('keeps comma/CRLF by default and honors a delimiter and line ending', async () => {
    const el = await fixture<LyraHeatmap>(html`<lr-heatmap .data=${{
      kind: 'matrix', rowLabels: ['R;1'], colLabels: ['A'], values: [[1.5]],
    }}></lr-heatmap>`);
    expect(el.exportData('csv')).to.equal('row,column,value\r\nR;1,A,1.5');
    expect(el.exportData('csv', { delimiter: ';', lineEnding: '\n' })).to.equal('row;column;value\n"R;1";A;1.5');
    el.data = { kind: 'calendar', days: [{ date: '2026-01-01', value: 3 }] };
    await el.updateComplete;
    expect(el.exportData('csv', { delimiter: '\t' })).to.equal('date\tvalue\r\n2026-01-01\t3');
  });
});
