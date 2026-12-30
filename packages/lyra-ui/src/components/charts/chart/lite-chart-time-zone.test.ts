import { expect, fixture, html, waitUntil } from '@open-wc/testing';
import '../../../translations/de/charts.js';
import '../../../translations/de/shared.js';
import '../../lr-lite-chart.js';
import { prepareLyraSeriesData } from '../../../utilities/data-preparation.js';

async function series(times: readonly number[]) {
  const values = times.map((x, index) => ({ x, y: 3 + index }));
  return prepareLyraSeriesData([{ id: 'samples', label: 'Samples', input: {
    count: values.length, revision: 'r', read: (start, count) => values.slice(start, start + count),
  } }]);
}

const tickLabels = (chart: HTMLElement) => [...chart.shadowRoot!.querySelectorAll('text[data-axis="x"]')].map(tick => tick.textContent);
const dayLabels = (zone: string, times: readonly number[], locale = 'en') => {
  const format = new Intl.DateTimeFormat(locale, { month: 'short', day: 'numeric', timeZone: zone });
  return times.map(time => format.format(time));
};

// Local midnights in New York either side of the 2024 spring-forward change.
const NEW_YORK_DAYS = [Date.UTC(2024, 2, 9, 5), Date.UTC(2024, 2, 10, 5), Date.UTC(2024, 2, 11, 4)];

it('keeps UTC calendar ticks when time-zone is unset or blank', async () => {
  const chart = await fixture<HTMLElementTagNameMap['lr-lite-chart']>(html`<lr-lite-chart type="line" time-axis="day"
    style="width: 650px" .preparedData=${await series([Date.UTC(2024, 0, 1), Date.UTC(2024, 0, 3)])}></lr-lite-chart>`);
  expect(chart.timeZone).to.equal('');
  await waitUntil(() => tickLabels(chart).length === 3);
  expect(tickLabels(chart)).to.deep.equal(dayLabels('UTC', [Date.UTC(2024, 0, 1), Date.UTC(2024, 0, 2), Date.UTC(2024, 0, 3)]));
});

it('places day ticks on the zone\'s midnights across a daylight-saving change and formats them in the chart locale', async () => {
  const chart = await fixture<HTMLElementTagNameMap['lr-lite-chart']>(html`<lr-lite-chart type="line" time-axis="day" locale="de"
    time-zone="America/New_York" style="width: 650px" .preparedData=${await series([NEW_YORK_DAYS[0]!, NEW_YORK_DAYS[2]!])}></lr-lite-chart>`);
  const root = chart.shadowRoot!;
  await waitUntil(() => tickLabels(chart).length === 3);
  expect(tickLabels(chart)).to.deep.equal(dayLabels('America/New_York', NEW_YORK_DAYS, 'de'));
  // The 23-hour day is drawn shorter than the 24-hour day before it.
  const [first, second, third] = [...root.querySelectorAll('text[data-axis="x"]')].map(tick => Number(tick.getAttribute('x'))) as [number, number, number];
  expect((second - first) / (third - first)).to.be.closeTo(24 / 47, 0.00001);
  const [start, end] = [...root.querySelectorAll('[part="point"]')].map(point => Number(point.getAttribute('cx')));
  expect(start).to.be.closeTo(first, 0.001);
  expect(end).to.be.closeTo(third, 0.001);
});

it('reacts to time-zone changes, accepts local and falls back to UTC for an unknown zone', async () => {
  const times = [Date.UTC(2024, 0, 1, 12), Date.UTC(2024, 0, 4, 12)];
  const chart = await fixture<HTMLElementTagNameMap['lr-lite-chart']>(html`<lr-lite-chart type="line" time-axis="day"
    style="width: 650px" .preparedData=${await series(times)}></lr-lite-chart>`);
  const expected = (zone: string) => {
    const format = new Intl.DateTimeFormat('en', { month: 'short', day: 'numeric', timeZone: zone });
    const labels = new Set<string>();
    for (let time = times[0]!; time <= times[1]!; time += 60_000) labels.add(format.format(time));
    // Only boundaries strictly inside the domain are drawn; the first day starts before it.
    return [...labels].slice(1);
  };
  chart.timeZone = 'Pacific/Kiritimati';
  await waitUntil(() => tickLabels(chart).join() === expected('Pacific/Kiritimati').join());
  chart.setAttribute('time-zone', 'local');
  await waitUntil(() => tickLabels(chart).join() === expected(new Intl.DateTimeFormat().resolvedOptions().timeZone).join());
  chart.timeZone = 'Not/A_Zone';
  await waitUntil(() => tickLabels(chart).join() === expected('UTC').join());
});

const HOUR = 3_600_000;
const hours = (start: number, count: number) => Array.from({ length: count + 1 }, (_, index) => start + index * HOUR);
for (const [name, times, fontSize] of [
  ['one day', hours(Date.UTC(2026, 8, 30), 24), ''],
  ['two days in large type', hours(Date.UTC(2026, 8, 30), 47), '14px'],
  ['the turn of a year', hours(Date.UTC(2026, 11, 31), 47), ''],
] as const) {
  it(`keeps the hour labels of ${name} apart, inside the chart and at their time`, async () => {
    for (const dir of ['ltr', 'rtl']) for (const width of [320, 700, 1400]) {
      const chart = await fixture<HTMLElementTagNameMap['lr-lite-chart']>(html`<lr-lite-chart type="line" time-axis="hour" dir=${dir}
        style="width: ${width}px; --lr-chart-tick-font-size: ${fontSize || 'initial'}" .preparedData=${await series(times)}></lr-lite-chart>`);
      const root = chart.shadowRoot!, svg = root.querySelector('svg')!;
      const labels = () => [...root.querySelectorAll<SVGTextElement>('text[data-axis="x"]')];
      const where = `${dir} ${width}px`;
      await waitUntil(() => labels().length > 0 && Math.abs(svg.viewBox.baseVal.width - svg.getBoundingClientRect().width) < 1, where);
      const boxes = labels().map(label => label.getBoundingClientRect()).sort((a, b) => a.left - b.left);
      const edge = svg.getBoundingClientRect();
      const gaps = boxes.slice(1).map((box, index) => box.left - boxes[index]!.right);
      expect(Math.min(...gaps, 1), `${where}: smallest gap`).to.be.greaterThan(0);
      expect(boxes[0]!.left, where).to.be.at.least(edge.left - 1);
      expect(boxes.at(-1)!.right, where).to.be.at.most(edge.right + 1);
      const points = [...root.querySelectorAll('[part="point"]')].map(point => Number(point.getAttribute('cx')));
      expect(labels().every(label => points.some(x => Math.abs(x - Number(label.getAttribute('x'))) < 0.01)), `${where}: times`).to.equal(true);
      for (const label of labels().filter(each => each.hasAttribute('dx'))) {
        const box = label.getBoundingClientRect();
        expect(Math.min(box.left - edge.left, edge.right - box.right), `${where}: ${label.textContent} moved without need`).to.be.below(4);
      }
      chart.remove();
    }
  });
}

it('keeps the start of an hour label that is wider than the chart', async () => {
  for (const dir of ['ltr', 'rtl']) {
    const chart = await fixture<HTMLElementTagNameMap['lr-lite-chart']>(html`<lr-lite-chart type="line" time-axis="hour" dir=${dir}
      style="width: 140px; --lr-chart-tick-font-size: 24px" .preparedData=${await series(hours(Date.UTC(2026, 11, 31), 47))}></lr-lite-chart>`);
    const svg = chart.shadowRoot!.querySelector('svg')!;
    const labels = () => [...chart.shadowRoot!.querySelectorAll('text[data-axis="x"]')];
    await waitUntil(() => labels().length === 1 && Math.abs(svg.viewBox.baseVal.width - svg.getBoundingClientRect().width) < 1, dir);
    const box = labels()[0]!.getBoundingClientRect(), edge = svg.getBoundingClientRect();
    expect(box.width, dir).to.be.greaterThan(edge.width);
    expect(dir === 'rtl' ? edge.right - box.right : box.left - edge.left, `${dir}: start edge`).to.be.within(-1, 4);
  }
});
