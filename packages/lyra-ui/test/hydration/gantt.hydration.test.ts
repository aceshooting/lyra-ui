import { html, ssrFixture } from '../wtr-ssr-fixture.js';
import { expect } from '@open-wc/testing';
import type { LyraGantt } from '../../src/components/lr-gantt.js';

// An explicit past range without the today line keeps the server and client renders equal.
const TASKS = [
  { id: 'plan', title: 'Plan' },
  { id: 'spec', title: 'Write spec', parent: 'plan', start: '2026-03-02', end: '2026-03-05', progress: 1, resourceId: 'ana' },
  { id: 'review', title: 'Review', parent: 'plan', start: '2026-03-05', end: '2026-03-07', resourceId: 'ana' },
];

it('adopts the server-rendered task tree, bars and dependency in RTL', async () => {
  const wrapper = await ssrFixture<HTMLDivElement>(html`<div dir="rtl"><lr-gantt time-zone="UTC" range-start="2026-03-01" range-end="2026-03-15"
    without-today-marker .tasks=${TASKS} .dependencies=${[{ from: 'spec', to: 'review' }]}></lr-gantt></div>`);
  const gantt = wrapper.querySelector<LyraGantt>('lr-gantt')!;
  const root = gantt.shadowRoot!;
  expect(root.querySelectorAll('[role="treegrid"] [data-row]')).to.have.length(3);
  expect(root.querySelector<HTMLElement>('[data-bar="spec"]')!.style.getPropertyValue('--_lr-gantt-at')).to.equal('1');
  expect(root.querySelectorAll('[part~="dependency"]')).to.have.length(1);
});

it('adopts the server-rendered resource view', async () => {
  const gantt = await ssrFixture<LyraGantt>(html`<lr-gantt view="resources" time-zone="UTC" range-start="2026-03-01" range-end="2026-03-15"
    without-today-marker .tasks=${TASKS} .resources=${[{ id: 'ana', name: 'Ana' }]}></lr-gantt>`);
  const root = gantt.shadowRoot!;
  expect(root.querySelector('[role="grid"]') !== null).to.equal(true);
  expect(root.querySelectorAll('[data-row="0"] [data-bar]')).to.have.length(2);
});
