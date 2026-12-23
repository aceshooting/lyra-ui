import { aTimeout, expect, fixture, html, waitUntil } from '@open-wc/testing';
import type { LitElement, TemplateResult } from 'lit';
import { twoFrames } from '../test/frames.js';
import './components/lr-gantt.js';
import './components/lr-log-viewer.js';
import './components/lr-span-waterfall.js';
import './components/lr-task-list.js';
import './components/lr-trace-tree.js';
import './components/lr-transcript-feed.js';

const COUNT = 1_500;
const list = <T>(item: (index: number) => T): T[] => Array.from({ length: COUNT }, (_, index) => item(index));
const spans = list(index => ({ id: `s${index}`, name: `Span ${index}`, kind: 'tool', status: 'success', startMs: index, endMs: index + 5 }));
const box = (content: TemplateResult) => html`<div data-scroller style="block-size: 300px; overflow: auto">${content}</div>`;

const lists: Readonly<Record<string, () => TemplateResult>> = {
  'lr-span-waterfall': () => box(html`<lr-span-waterfall .maxNodes=${5_000} .spans=${spans}></lr-span-waterfall>`),
  'lr-trace-tree': () => box(html`<lr-trace-tree .maxNodes=${5_000} .spans=${spans}></lr-trace-tree>`),
  'lr-task-list': () => box(html`<lr-task-list .maxNodes=${5_000}
    .items=${list(index => ({ id: `t${index}`, label: `Task ${index}`, status: 'pending' }))}></lr-task-list>`),
  'lr-transcript-feed': () => html`<lr-transcript-feed style="display: block; block-size: 300px" .maxRenderedEntries=${5_000}
    .entries=${list(index => ({ id: `e${index}`, speaker: 'A', text: `Line ${index}` }))}></lr-transcript-feed>`,
  'lr-log-viewer': () => html`<lr-log-viewer style="block-size: 300px"
    .entries=${list(index => ({ id: `l${index}`, message: `Line ${index}` }))}></lr-log-viewer>`,
  'lr-gantt': () => html`<lr-gantt style="block-size: 300px" time-zone="UTC"
    .tasks=${list(index => ({ id: `g${index}`, label: `Task ${index}`, start: '2026-01-01', end: '2026-01-05' }))}></lr-gantt>`,
};

/** The ancestor that scrolls the list, or the part of its own shadow tree that does. */
const scrollerOf = (root: HTMLElement, list: Element): HTMLElement => root.querySelector<HTMLElement>('[data-scroller]') ??
  Array.from(list.shadowRoot!.querySelectorAll<HTMLElement>('*')).find(element =>
    element.scrollHeight > element.clientHeight + 1_000 && /auto|scroll/.test(getComputedStyle(element).overflowY))!;

for (const [name, view] of Object.entries(lists)) {
  it(`${name} stays where a long list was scrolled to while its rows are replaced`, async () => {
    const root = await fixture<HTMLElement>(html`<div>${view()}</div>`);
    const element = root.querySelector<LitElement>(name)!;
    await element.updateComplete;
    await waitUntil(() => Boolean(scrollerOf(root, element)), 'the list scrolls');
    await twoFrames();
    const scroller = scrollerOf(root, element);
    for (const share of [0.5, 0.25, 0.75]) {
      const target = Math.round(scroller.scrollHeight * share);
      scroller.scrollTop = target;
      // wait-reason: a jump follows the rows that replace the old window, some frames after the scroll
      await aTimeout(200);
      expect(Math.abs(scroller.scrollTop - target), `moved from ${target} to ${scroller.scrollTop}`).to.be.lessThan(100);
    }
  });
}
