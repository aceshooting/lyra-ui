import { recordScaleMeasurement } from '../../../../test/scale-budgets.js';
import { expect, fixture, html, waitUntil } from '@open-wc/testing';
import { expectDevWarning } from '../../../../test/expected-dev-warnings.js';
import { twoFrames } from '../../../../test/frames.js';
import '../../lr-lite-chart.js';
import type { LyraLiteChart } from './lite-chart.class.js';

it('preserves generated table rows across selection-only updates', async () => {
  const el = await fixture<LyraLiteChart>(html`<lr-lite-chart .labels=${['a','b']}
    .datasets=${[{label:'S', data:[1,2]}]}></lr-lite-chart>`);
  const seam = (el as unknown as { table: { renderDataTableRows(): unknown } }).table;
  const before = seam.renderDataTableRows();
  el.selectedIndices = [1];
  await el.updateComplete;
  expect(seam.renderDataTableRows() === before).to.equal(true);
});

it('appends a canonical retained window without walking its property descriptors', async () => {
  const el = await fixture<LyraLiteChart>(html`<lr-lite-chart .labels=${Array.from({length:1000}, (_,i)=>String(i))}
    .datasets=${[{label:'S',data:Array.from({length:1000},(_,i)=>i)}]}></lr-lite-chart>`);
  const original = Object.getOwnPropertyDescriptor;
  let reads = 0;
  Object.getOwnPropertyDescriptor = function (...args: Parameters<typeof original>) { reads++; return original(...args); };
  try {
    el.appendData('next', [1001], 1000);
  } finally { Object.getOwnPropertyDescriptor = original; }
  expect(reads).to.be.lessThan(1100);
  recordScaleMeasurement('lr-lite-chart', '1000 retained points append', { descriptorReads: reads });
  expect(el.datasets[0]!.data.length).to.equal(1000);
  expect(el.datasets[0]!.data[0]).to.equal(1);
  expect(el.datasets[0]!.data[999]).to.equal(1001);
});

it('skips axis measurements for a selection-only update', async () => {
  const el = await fixture<LyraLiteChart>(html`<lr-lite-chart .labels=${['a','b']}
    .datasets=${[{label:'S',data:[1,2]}]}></lr-lite-chart>`);
  const seam = (el as unknown as { labelsFit: { fitCategoryLabels(): void } }).labelsFit;
  const original = seam.fitCategoryLabels;
  let fits = 0;
  seam.fitCategoryLabels = () => { fits++; };
  try { el.selectedIndices = [1]; await el.updateComplete; }
  finally { seam.fitCategoryLabels = original; }
  expect(fits).to.equal(0);
});

it('writes all interior tick candidates before measuring their lengths', async () => {
  const el = await fixture<LyraLiteChart>(html`<lr-lite-chart .labels=${['Alpha','Bravo','Charlie']}
    .datasets=${[{label:'S',data:[1,2,3]}]}></lr-lite-chart>`);
  await waitUntil(() => el.shadowRoot!.querySelectorAll('[part="axis-label"][data-full-label]').length === 3);
  const ticks = [...el.shadowRoot!.querySelectorAll<SVGTextElement>('[part="axis-label"][data-full-label]')];
  expect(ticks.length).to.equal(3);
  let firstRead = true;
  let allReset = false;
  for (const tick of ticks) {
    tick.setAttribute('text-anchor', 'middle');
    const text = [...tick.childNodes].find(node => node.nodeType === 3) as Text;
    text.data = '…';
    tick.getComputedTextLength = () => {
      if (firstRead) {
        firstRead = false;
        allReset = ticks.every(item => item.textContent === item.getAttribute('data-full-label'));
      }
      return tick.textContent!.length * 5;
    };
  }
  (el as unknown as { labelsFit: { fitCategoryLabels(): void } }).labelsFit.fitCategoryLabels();
  expect(allReset).to.equal(true);
});

it('discloses admission loss separately from sampling and clears it on replacement', async () => {
  expectDevWarning('lr-chart-series-cap');
  const el = await fixture<LyraLiteChart>(html`<lr-lite-chart
    .strings=${{ chartInputLimit: 'Input was limited.' }}
    .datasets=${[{label:'S',data:Array.from({length:10_001},()=>1)}]}></lr-lite-chart>`);
  expect(el.shadowRoot!.querySelector('[part="limit"]')?.textContent).to.include('Input was limited.');
  el.datasets = [{label:'S',data:[1]}];
  await el.updateComplete;
  expect(el.shadowRoot!.querySelector('[part="limit"]')?.textContent ?? '').not.to.include('Input was limited.');
});

it('reuses synchronized category positions on selection updates', async () => {
  const el = await fixture<LyraLiteChart>(html`<lr-lite-chart sync-group="positions"
    .labels=${['a','b']} .datasets=${[{label:'S',data:[1,2]}]}></lr-lite-chart>`);
  await waitUntil(() => el.shadowRoot!.querySelectorAll('[part="bar"]').length === 2);
  const seam = (el as unknown as { plot: { syncCategoryPositions: Map<number, number> } }).plot;
  const before = seam.syncCategoryPositions;
  el.selectedIndices = [1]; await el.updateComplete;
  expect(seam.syncCategoryPositions === before).to.equal(true);
});


it('keeps the visible accessible table current immediately after append', async () => {
  const el = await fixture<LyraLiteChart>(html`<lr-lite-chart with-data-table .labels=${['a']}
    .datasets=${[{label:'S',data:[1]}, {label:'T',data:[2]}]}></lr-lite-chart>`);
  expect(el.shadowRoot!.querySelector('table')!.classList.contains('sr-only')).to.equal(false);
  el.appendData('b', [41, 42]);
  await el.updateComplete;
  const last = el.shadowRoot!.querySelector('tbody tr:last-child')!;
  expect(last.querySelector('th')!.textContent).to.equal('b');
  expect([...last.querySelectorAll('td')].map(cell => cell.textContent)).to.deep.equal(['41', '42']);
  expect(el.shadowRoot!.querySelector('table')!.hasAttribute('aria-hidden')).to.equal(false);
});

it('accepts the original external binding again after an internal append', async () => {
  const datasets = [{label:'S',data:[1]}];
  const el = await fixture<LyraLiteChart>(html`<lr-lite-chart .labels=${['a']} .datasets=${datasets}></lr-lite-chart>`);
  el.appendData('b', [2]);
  el.datasets = datasets;
  await el.updateComplete;
  expect([...el.datasets[0]!.data]).to.deep.equal([1]);
});

it('preserves measured plot geometry across hide/show at unchanged size while still refitting changed labels and resizes', async () => {
  const holder = await fixture<HTMLDivElement>(html`<div style="inline-size: 480px">
    <lr-lite-chart
      type="bar"
      height="200px"
      .labels=${Array.from({ length: 12 }, (_, i) => `Cat ${i}`)}
      .datasets=${[{ label: 'S', data: Array.from({ length: 12 }, (_, i) => (i + 1) * 5) }]}
    ></lr-lite-chart>
  </div>`);
  const el = holder.querySelector<LyraLiteChart>('lr-lite-chart')!;
  await waitUntil(() => el.shadowRoot!.querySelectorAll('[part="bar"]').length === 12);
  await twoFrames();

  const firstBar = el.shadowRoot!.querySelector('[part="bar"]')!;
  let updates = 0;
  const seam = el as unknown as { performUpdate(): unknown };
  const origPerformUpdate = seam.performUpdate.bind(el);
  seam.performUpdate = () => { updates += 1; return origPerformUpdate(); };
  try {
    el.hidden = true;
    await twoFrames();
    el.hidden = false;
    await twoFrames();
  } finally {
    seam.performUpdate = origPerformUpdate;
  }
  expect(updates, 'hide and show at unchanged allocation must not re-render the SVG plot').to.equal(0);
  expect(el.shadowRoot!.querySelector('[part="bar"]') === firstBar, 'SVG bar nodes stay intact across hide/show').to.equal(true);

  // Changing labels while hidden still fits them once shown at the same allocation.
  el.hidden = true;
  await twoFrames();
  const longLabels = Array.from({ length: 12 }, (_, i) => `Very long northern category ${i}`);
  el.labels = longLabels;
  await el.updateComplete;
  el.hidden = false;
  await twoFrames();
  const ref = await fixture<HTMLDivElement>(html`<div style="inline-size: 480px">
    <lr-lite-chart
      type="bar"
      height="200px"
      .labels=${longLabels}
      .datasets=${[{ label: 'S', data: Array.from({ length: 12 }, (_, i) => (i + 1) * 5) }]}
    ></lr-lite-chart>
  </div>`);
  const refChart = ref.querySelector<LyraLiteChart>('lr-lite-chart')!;
  await waitUntil(() => refChart.shadowRoot!.querySelectorAll('[part="bar"]').length === 12);
  await twoFrames();
  const texts = (chart: LyraLiteChart) =>
    [...chart.shadowRoot!.querySelectorAll('[part="axis-label"][data-full-label]')].map((n) => n.textContent?.trim());
  expect(texts(el), 'labels changed while hidden are fitted once shown at the same size').to.deep.equal(texts(refChart));

  // Changing container width while hidden still resizes the plot when shown.
  el.hidden = true;
  await twoFrames();
  holder.style.inlineSize = '300px';
  el.hidden = false;
  await waitUntil(() => Math.abs((el as unknown as { plotWidth: number }).plotWidth - 300) < 2, 'plotWidth updated after hidden resize');
});

it('skips synchronous svg.getClientRects() layout reads during data updates after hide/show when ResizeObserver already confirmed layout', async () => {
  const holder = await fixture<HTMLDivElement>(html`<div style="inline-size: 480px">
    <lr-lite-chart
      type="bar"
      height="200px"
      .labels=${['Alpha', 'Bravo', 'Charlie']}
      .datasets=${[{ label: 'S', data: [10, 20, 30] }]}
    ></lr-lite-chart>
  </div>`);
  const el = holder.querySelector<LyraLiteChart>('lr-lite-chart')!;
  await waitUntil(() => el.shadowRoot!.querySelectorAll('[part="bar"]').length === 3);
  await twoFrames();

  const svg = el.shadowRoot!.querySelector('svg')!;
  const origRects = svg.getClientRects.bind(svg);
  let rectCalls = 0;
  svg.getClientRects = () => {
    rectCalls += 1;
    return origRects();
  };
  try {
    el.hidden = true;
    await twoFrames();
    el.hidden = false;
    await twoFrames();
    el.datasets = [{ label: 'S', data: [15, 25, 35] }];
    await el.updateComplete;
    expect(rectCalls, 'observed layout box avoids synchronous getClientRects() on post-toggle data updates').to.equal(0);
  } finally {
    svg.getClientRects = origRects;
  }
});

it('skips navigationMarks() during unfocused updates at resting mark index 0 while preserving focused-mark reconciliation', async () => {
  const el = await fixture<LyraLiteChart>(html`<lr-lite-chart
    type="line"
    renderer="canvas"
    style="inline-size: 480px"
    .labels=${Array.from({ length: 200 }, (_, i) => `P${i}`)}
    .datasets=${[{ label: 'S', data: Array.from({ length: 200 }, (_, i) => i) }]}
  ></lr-lite-chart>`);
  await el.updateComplete;
  await twoFrames();

  const seam = el as unknown as { model: { navigationMarks(): unknown[] }; interaction: { activeMarkIndex: number } };
  const originalNavMarks = seam.model.navigationMarks.bind(seam.model);
  let navCalls = 0;
  seam.model.navigationMarks = () => {
    navCalls += 1;
    return originalNavMarks();
  };
  try {
    el.datasets = [{ label: 'S', data: Array.from({ length: 200 }, (_, i) => i * 2) }];
    await el.updateComplete;
    expect(navCalls, 'unfocused update at activeMarkIndex 0 must not build navigationMarks()').to.equal(0);

    // Non-zero resting index still clamps when data shrinks.
    seam.interaction.activeMarkIndex = 150;
    el.labels = ['A', 'B'];
    el.datasets = [{ label: 'S', data: [1, 2] }];
    await el.updateComplete;
    expect(navCalls, 'non-zero activeMarkIndex still reconciles against navigationMarks()').to.be.greaterThan(0);
    expect(seam.interaction.activeMarkIndex).to.equal(1);
  } finally {
    seam.model.navigationMarks = originalNavMarks;
  }
});
