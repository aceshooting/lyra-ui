import { expect, fixture, html } from '@open-wc/testing';
import type { TemplateResult } from 'lit';
import { twoFrames } from '../../test/frames.js';
import '../components/lr-gantt.js';
import '../components/lr-kanban.js';
import '../components/lr-log-viewer.js';
import '../components/lr-span-waterfall.js';
import '../components/lr-task-list.js';
import '../components/lr-trace-tree.js';

const COUNT = 1_500;
const list = <T>(make: (index: number) => T, count = COUNT): T[] => Array.from({ length: count }, (_, index) => make(index));
const spans = list((i) => ({ id: `s${i}`, name: `Span ${i}`, kind: 'tool', status: 'success', startMs: i, endMs: i + 5 }) as const);
const box = (content: TemplateResult): TemplateResult => html`<div style="block-size: 300px; overflow: auto">${content}</div>`;

/** A windowed list, its focusable rows, and the box that scrolls it when that is not the wrapper. */
const cases: [tag: string, view: TemplateResult, rows: string, scroller?: string][] = [
  ['lr-log-viewer', html`<div><lr-log-viewer .entries=${list((i) => ({ message: `Entry ${i}` }))}></lr-log-viewer></div>`,
    '[part~="row"]', '[part="viewport"]'],
  ['lr-trace-tree', box(html`<lr-trace-tree max-nodes="5000" .spans=${spans}></lr-trace-tree>`), '[part="row"]'],
  ['lr-span-waterfall', box(html`<lr-span-waterfall .maxNodes=${5_000} .spans=${spans}></lr-span-waterfall>`), '[part="bar"]'],
  ['lr-task-list', box(html`<lr-task-list reorderable .maxNodes=${5_000}
    .items=${list((i) => ({ id: `t${i}`, label: `Task ${i}`, status: 'pending' as const }))}></lr-task-list>`), '[part="item"]'],
  ['lr-kanban', html`<div><lr-kanban virtualize-threshold="50" .columns=${[{ id: 'todo', label: 'To do' }]}
    .cards=${list((i) => ({ id: `c${i}`, column: 'todo', label: `Card ${i}` }), 300)}></lr-kanban></div>`,
    '[data-card-id]', '[part="cards"]'],
  ['lr-gantt', html`<div><lr-gantt time-zone="UTC"
    .tasks=${list((i) => ({ id: `t${i}`, title: `Task ${i}`, start: '2026-03-05', end: '2026-03-08' }), 300)}></lr-gantt></div>`,
    '[part="row-header"]', '[part="body"]'],
];

describe('a focused row outside the rendered window', () => {
  for (const [tag, view, rows, inner] of cases) {
    it(`keeps its element and its focus in ${tag}, also when the window jumps past it`, async () => {
      const wrapper = await fixture<HTMLElement>(view);
      const el = wrapper.querySelector(tag as 'lr-log-viewer')!;
      const root = el.shadowRoot!;
      const settle = async (): Promise<void> => {
        for (let turn = 0; turn < 3; turn += 1) { await twoFrames(); await el.updateComplete; }
      };
      await settle();
      const scroller = inner ? root.querySelector<HTMLElement>(inner)! : wrapper;
      const jump = async (share: number): Promise<void> => {
        scroller.scrollTop = (scroller.scrollHeight - scroller.clientHeight) * share;
        await settle();
      };
      const inView = (row: Element): boolean => {
        const [a, b] = [row.getBoundingClientRect(), scroller.getBoundingClientRect()];
        return a.bottom > b.top && a.top < b.bottom;
      };
      await jump(0.4);
      const row = [...root.querySelectorAll<HTMLElement>(rows)].filter(inView)[2]!;
      row.focus({ preventScroll: true });
      await settle();
      // Counted in the document, not by `blur`: a page that loses its own focus sends that too.
      let moves = 0;
      const observer = new MutationObserver((records) => {
        for (const { removedNodes } of records) if ([...removedNodes].some((node) => node.contains(row))) moves += 1;
      });
      observer.observe(root, { childList: true, subtree: true });
      for (const share of [1, 0, 1, 0.4]) {
        await jump(share);
        expect([root.activeElement === row, moves, inView(row)], `at ${share}`).to.deep.equal([true, 0, share === 0.4]);
      }
      observer.disconnect();
    });
  }
});
