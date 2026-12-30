import { expect, fixture, html, waitUntil } from '@open-wc/testing';
import type { TemplateResult } from 'lit';
import { wav } from '../../../test/wav-fixture.js';
import '../lr-audio-waveform.js';
import '../lr-kanban.js';
import '../lr-lite-chart.js';
import '../lr-pagination.js';
import '../lr-scheduler.js';
import '../lr-todo-list.js';

/** The painted left edge of the first occurrence of `text` in `element`. */
function leftOf(element: Element, text: string): number {
  const walker = document.createTreeWalker(element, NodeFilter.SHOW_TEXT);
  const nodes: Text[] = [];
  while (walker.nextNode()) nodes.push(walker.currentNode as Text);
  const at = nodes.map(node => node.data).join('').indexOf(text);
  expect(at, text).to.be.at.least(0);
  let start = 0;
  const node = nodes.find(candidate => { const inside = at < start + candidate.length; if (!inside) start += candidate.length; return inside; })!;
  const range = document.createRange();
  range.setStart(node, at - start);
  range.setEnd(node, at - start + 1);
  return range.getBoundingClientRect().left;
}

const EVENT = { id: 'plan', date: '2026-03-10T14:00', end: '2026-03-10T15:00', title: 'Planning' };
const scheduler = (locale: string): TemplateResult =>
  html`<lr-scheduler locale=${locale} time-zone="UTC" view="day" view-date="2026-03-10" .events=${[EVENT]}></lr-scheduler>`;

/** Each message without a translation for the page, its part, and pieces in the order to read them. */
const messages: Record<string, [content: TemplateResult, selector: string, pieces: string[]]> = {
  kanban: [html`<lr-kanban .columns=${[{ id: 'a', label: 'Doing', limit: 2 }]}
    .cards=${['x', 'y', 'z'].map(id => ({ id, column: 'a', label: id }))}></lr-kanban>`, '[part="column-count"]', ['3', 'of', '2']],
  'to-do list': [html`<lr-todo-list .items=${[{ text: 'Read' }, { text: 'Write' }, { text: 'Send', done: true }]}></lr-todo-list>`,
    '[part="summary"]', ['2', 'remaining', '3', 'in all']],
  pagination: [html`<lr-pagination total="237" page-size="20" with-summary></lr-pagination>`, '[part="summary"]', ['1', '20', 'of', '237']],
  waveform: [html`<lr-audio-waveform src=${URL.createObjectURL(wav(2))}></lr-audio-waveform>`, '[part="time"]', ['0:00.0', 'of', '0:02.0']],
  'chart list': [html`<lr-lite-chart type="bar" with-data-table .labels=${['Jan', 'Feb']} .datasets=${[{ label: 'Up', data: [10, 100] }]}></lr-lite-chart>`,
    '[part="data-list"] li', ['Up', 'Jan', 'of']],
  scheduler: [scheduler('en-US'), '[part="event-time"]', ['2:00', 'PM']],
};

for (const [name, [content, selector, pieces]] of Object.entries(messages)) {
  it(`${name}: keeps the word order of a message in a right-to-left layout`, async () => {
    const page = await fixture<HTMLElement>(html`<div dir="rtl" style="inline-size: 700px">${content}</div>`);
    const root = page.firstElementChild!.shadowRoot!;
    await waitUntil(() => pieces.every(piece => root.querySelector(selector)?.textContent?.includes(piece)), `${name} is shown`, { timeout: 5000 });
    const lefts = pieces.map(piece => leftOf(root.querySelector(selector)!, piece));
    expect(lefts).to.deep.equal([...lefts].sort((a, b) => a - b));
  });
}

it('scheduler: a time range of digits follows the layout', async () => {
  const page = await fixture<HTMLElement>(html`<div dir="rtl" style="inline-size: 700px">${scheduler('en-GB')}</div>`);
  const root = page.firstElementChild!.shadowRoot!;
  await waitUntil(() => root.querySelector('[part="event-time"]')?.textContent?.includes('15:00'));
  const time = root.querySelector('[part="event-time"]')!;
  expect(leftOf(time, '14:00')).to.be.greaterThan(leftOf(time, '15:00'));
});
