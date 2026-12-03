import { expect, fixture, html, waitUntil } from '@open-wc/testing';
import '../../lr-chart.js';

it('resolves raw dataset arrays and scriptable colors again when their theme changes', async () => {
  const expression = 'var(--chart-accent)';
  const pointColors = [expression, 'orange'];
  const colorCallback = function (this: unknown, context: { custom?: string }) {
    return context.custom ?? expression;
  };
  const rawDataset = { label: 'Signal', data: [{ x: 1, y: 2 }, { x: 2, y: 4 }],
    backgroundColor: expression, borderColor: 'color-mix(in srgb, var(--chart-accent), white)',
    pointBackgroundColor: pointColors, pointHoverBorderColor: colorCallback,
    hoverBackgroundColor: 'light-dark(red, blue)' };
  const config = { type: 'scatter', data: { datasets: [rawDataset] } };
  const chart = await fixture<HTMLElementTagNameMap['lr-chart']>(html`<lr-chart without-animation
    style="--chart-accent: rgb(10, 20, 30); color-scheme: light" .config=${config}></lr-chart>`);
  const dataset = () => chart.chart?.data.datasets[0];
  await waitUntil(() => dataset()?.backgroundColor === 'rgb(10, 20, 30)');
  const storedConfig = chart.config;
  const before = dataset()!;
  expect(before.borderColor).to.be.a('string').and.not.to.include('var(');
  expect(before.pointBackgroundColor).to.deep.equal(['rgb(10, 20, 30)', 'orange']);
  const hoverBefore = Reflect.get(before, 'hoverBackgroundColor') as string;
  const call = (field: unknown) => Reflect.apply(field as (value: object) => unknown, { test: true }, [{ custom: expression }]);
  expect(call(Reflect.get(before, 'pointHoverBorderColor'))).to.equal('rgb(10, 20, 30)');
  chart.style.setProperty('--chart-accent', 'rgb(80, 90, 100)');
  chart.style.colorScheme = 'dark';
  await waitUntil(() => dataset()?.backgroundColor === 'rgb(80, 90, 100)');
  const after = dataset()!;
  expect(after.pointBackgroundColor).to.deep.equal(['rgb(80, 90, 100)', 'orange']);
  expect(after.borderColor).not.to.equal(before.borderColor);
  expect(Reflect.get(after, 'hoverBackgroundColor')).not.to.equal(hoverBefore);
  expect(call(Reflect.get(after, 'pointHoverBorderColor'))).to.equal('rgb(80, 90, 100)');
  expect(chart.config === storedConfig).to.equal(true);
  expect(rawDataset.backgroundColor).to.equal(expression);
  expect(rawDataset.pointBackgroundColor).to.deep.equal([expression, 'orange']);
  expect(rawDataset.pointHoverBorderColor).to.equal(colorCallback);
});
