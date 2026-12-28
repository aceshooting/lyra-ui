import { expect, fixture, html } from '@open-wc/testing';
import '../../lr-dashboard-grid.js';
import type { LyraDashboardGrid } from '../../lr-dashboard-grid.js';
import { resolveLyraDashboardPlacement, type LyraDashboardCell } from './layout.js';

const cell = (cellId: string, x: number, extra: Partial<LyraDashboardCell> = {}): LyraDashboardCell => ({ cellId, x, y: 0, w: 1, h: 1, ...extra });
const mount = async (layout: LyraDashboardCell[]) => fixture<LyraDashboardGrid>(html`<lr-dashboard-grid cells-draggable cells-resizable
  collision="overlap" .layout=${layout}></lr-dashboard-grid>`);
const press = (el: LyraDashboardGrid, shiftKey = false) => el.shadowRoot!.querySelector('[data-cell-id="a"]')!.dispatchEvent(
  new KeyboardEvent('keydown', { key: 'ArrowRight', ctrlKey: true, shiftKey, bubbles: true, composed: true, cancelable: true }));
const EVENTS = ['lr-collision', 'lr-cell-move', 'lr-cell-resize', 'lr-layout-change'] as const;

it('never moves a locked cell, not even one locked during the same key press', async () => {
  for (const policy of ['reject', 'push', 'overlap'] as const) {
    const result = resolveLyraDashboardPlacement([cell('a', 0, { locked: true })], 'a', { x: 1, y: 0, w: 1, h: 1 }, 12, policy);
    expect([result.accepted, result.layout[0]!.x], policy).to.deep.equal([false, 0]);
  }
  for (const shift of [false, true]) {
    const el = await mount([cell('a', 0)]);
    let events = 0;
    for (const name of EVENTS) el.addEventListener(name, () => { events += 1; });
    el.addEventListener('keydown', () => { el.layout = [cell('a', 0, { locked: true })]; }, { capture: true });
    press(el, shift);
    expect(events).to.equal(0);
  }
});

it('proposes only layouts of the cells it holds after each listener', async () => {
  const moved = [cell('a', 1), cell('b', 1)];
  const replacements: [string, (layout: readonly LyraDashboardCell[]) => LyraDashboardCell[], string[] | null][] = [
    ['other cells', () => [cell('a', 0), cell('c', 4)], null],
    ['the same cells, relabelled', layout => layout.map(entry => ({ ...entry, label: 'New' })), ['a1New', 'b1New']],
    ['the move itself', () => moved.map(entry => ({ ...entry, label: 'Applied' })), ['a1Applied', 'b1Applied']],
  ];
  for (const at of ['lr-collision', 'lr-cell-move'] as const) {
    for (const [name, replace, expected] of replacements) {
      const el = await mount([cell('a', 0), cell('b', 1)]);
      const proposals: string[][] = [];
      el.addEventListener('lr-layout-change', event => proposals.push(event.detail.layout.map(entry => `${entry.cellId}${entry.x}${entry.label ?? ''}`)));
      el.addEventListener(at, () => { el.layout = replace(el.layout); }, { once: true });
      press(el);
      expect(proposals, `${at}: ${name}`).to.deep.equal(expected ? [expected] : []);
    }
  }
});

it('proposes the full layout when a listener applies only the requested change', async () => {
  const start = [cell('a', 0), cell('b', 1), cell('c', 1, { y: 1 })];
  const requests: [string, 'lr-cell-move' | 'lr-cell-resize', Partial<LyraDashboardCell>][] = [
    ['a moved', 'lr-cell-move', { x: 1 }],
    ['a resized', 'lr-cell-resize', { w: 2 }],
  ];
  for (const [name, at, change] of requests) {
    for (const [outcome, others] of [['applied', {}], ['locked meanwhile', { locked: true }]] as const) {
      const el = await mount(start);
      el.collision = 'push';
      await el.updateComplete;
      const proposals: number[][] = [];
      el.addEventListener('lr-layout-change', event => proposals.push(event.detail.layout.flatMap(({ x, y, w }) => [x, y, w])));
      el.addEventListener(at, () => {
        el.layout = el.layout.map(entry => entry.cellId === 'a' ? { ...entry, ...change } : { ...entry, ...others });
      });
      press(el, at === 'lr-cell-resize');
      const a = [change.x ?? 0, 0, change.w ?? 1];
      expect(proposals, `${name}, ${outcome}`).to.deep.equal(outcome === 'applied' ? [[...a, 1, 1, 1, 1, 2, 1]] : []);
    }
  }
});
