import { fixture, html } from '@open-wc/testing';
import type { TemplateResult } from 'lit';
import type { GanttTask, LyraGantt } from '../src/components/data/gantt/gantt.class.js';
import '../src/components/lr-gantt.js';

export const TASKS: GanttTask[] = [
  { id: 'plan', title: 'Plan' },
  { id: 'spec', title: 'Write spec', parent: 'plan', start: '2026-03-02', end: '2026-03-05', progress: 1, resourceId: 'ana' },
  { id: 'review', title: 'Review', parent: 'plan', start: '2026-03-05', end: '2026-03-07', progress: 0.5, resourceId: 'ben' },
  { id: 'ship', title: 'Ship', start: '2026-03-09', milestone: true },
  { id: 'later', title: 'Unscheduled work', start: 'soon' },
];
export const RESOURCES = [{ id: 'ana', name: 'Ana' }, { id: 'ben', name: 'Ben' }];

export async function mountGantt(template: TemplateResult = html`<lr-gantt time-zone="UTC" range-start="2026-03-01" range-end="2026-03-15"
  .tasks=${TASKS} .resources=${RESOURCES} .dependencies=${[{ from: 'spec', to: 'review' }, { from: 'review', to: 'ship' }]}></lr-gantt>`, width = '60rem'): Promise<LyraGantt> {
  const wrapper = await fixture<HTMLDivElement>(html`<div style=${`inline-size: ${width}`}>${template}</div>`);
  const el = wrapper.querySelector('lr-gantt')!;
  await el.updateComplete;
  await new Promise(resolve => requestAnimationFrame(resolve));
  await el.updateComplete;
  return el;
}

export const root = (el: LyraGantt) => el.shadowRoot!;
export const bar = (el: LyraGantt, id: string) => root(el).querySelector<HTMLElement>(`[data-bar="${id}"]`);
export const rowIds = (el: LyraGantt) => [...root(el).querySelectorAll<HTMLElement>('[role="row"][data-row]')]
  .sort((a, b) => Number(a.dataset['row']) - Number(b.dataset['row']))
  .map(row => row.querySelector('[role="rowheader"] .title')?.textContent?.trim());

