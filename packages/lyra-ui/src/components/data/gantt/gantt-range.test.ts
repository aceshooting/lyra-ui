import { expect, html, oneEvent } from '@open-wc/testing';
import { bar, mountGantt, root } from '../../../../test/gantt-fixtures.js';
import { focusByKeyboard } from '../../../../test/wtr-focus.js';

describe('<lr-gantt> timeline bounds', () => {
  for (const dir of ['ltr', 'rtl'] as const) {
    const start = (rect: DOMRect) => dir === 'rtl' ? rect.right : rect.left;
    const end = (rect: DOMRect) => dir === 'rtl' ? rect.left : rect.right;
    const sign = dir === 'rtl' ? -1 : 1;

    it(`aligns the sticky table and timeline across allocations and scroll (${dir})`, async () => {
      const el = await mountGantt(html`<lr-gantt dir=${dir} lang="en-US" time-zone="UTC"
        style="--lr-gantt-table-inline-size: 25%; --lr-gantt-unit-inline-size: 40px"
        range-start="2026-03-01" range-end="2026-04-01"
        .tasks=${[
          { id: 'a', title: 'Plan', start: '2026-03-01', end: '2026-03-04' },
          { id: 'b', title: 'Build', start: '2026-03-06', end: '2026-03-10' },
        ]} .dependencies=${[{ from: 'a', to: 'b' }]}></lr-gantt>`, '60rem');
      const body = root(el).querySelector<HTMLElement>('[part="body"]')!;
      const rect = (selector: string) => root(el).querySelector(selector)!.getBoundingClientRect();
      const check = (width: number, splitter: boolean) => {
        const chart = rect('[part="chart"]');
        const origin = start(chart);
        expect(start(rect('[part="timescale"]'))).to.be.closeTo(origin, 1);
        expect(start(rect('[part="dependencies"]'))).to.be.closeTo(origin, 1);
        expect(start(rect('[part="non-working"]'))).to.be.closeTo(origin, 1);
        expect(start(rect('[data-bar="a"]'))).to.be.closeTo(origin, 1);
        expect(start(rect('[part~="dependency"] line'))).to.be.closeTo(origin + sign * 120, 1);
        expect(body.scrollWidth).to.be.closeTo(width + chart.width, 1);
        if (!width) return;
        const table = rect('[part="table"]');
        expect(table.width).to.be.closeTo(width, 1);
        expect(end(rect('[part="table-header"]'))).to.be.closeTo(end(table), 1);
        expect(end(table)).to.be.closeTo(origin + sign * Math.abs(body.scrollLeft), 1);
        if (splitter) {
          const rule = rect('[part="splitter"]');
          expect(rule.left + rule.width / 2).to.be.closeTo(end(table), 1);
        }
      };
      check(body.clientWidth / 4, true);
      body.scrollLeft = sign * 160;
      check(body.clientWidth / 4, true);
      body.scrollLeft = 0;
      el.tableInlineSize = 'calc(30% + 10px)';
      el.parentElement!.style.inlineSize = '35rem';
      await el.updateComplete;
      check(body.clientWidth * 0.3 + 10, true);
      el.parentElement!.style.inlineSize = '25rem';
      check(8 * parseFloat(getComputedStyle(document.documentElement).fontSize), false);
      el.parentElement!.style.inlineSize = '19rem';
      check(0, false);
    });

    it(`clips bars and links to the shown dates and retains off-range keyboard targets (${dir})`, async () => {
      const el = await mountGantt(html`<lr-gantt dir=${dir} time-zone="UTC" without-table editable
        style="--lr-gantt-unit-inline-size: 40px" range-start="2026-03-10" range-end="2026-03-20"
        .tasks=${[
          { id: 'before', title: 'Before', start: '2026-03-01', end: '2026-03-10' },
          { id: 'a', title: 'Plan', start: '2026-03-05', end: '2026-03-15', progress: 0.75 },
          { id: 'b', title: 'Build', start: '2026-03-18', end: '2026-03-28' },
          { id: 'after', title: 'Release', start: '2026-03-20' },
        ]} .dependencies=${[{ from: 'a', to: 'b', type: 'start-to-finish' }]}></lr-gantt>`, '22rem');
      const body = root(el).querySelector<HTMLElement>('[part="body"]')!;
      const chart = root(el).querySelector('[part="chart"]')!.getBoundingClientRect();
      const a = bar(el, 'a')!;
      const b = bar(el, 'b')!;
      expect(start(a.getBoundingClientRect())).to.be.closeTo(start(chart), 1);
      expect(end(b.getBoundingClientRect())).to.be.closeTo(end(chart), 1);
      const label = b.querySelector('[part="bar-label"]')!.getBoundingClientRect();
      expect(label.left).to.be.at.least(chart.left - 1);
      expect(label.right).to.be.at.most(chart.right + 1);
      expect(a.querySelector('[part="progress"]')!.getBoundingClientRect().width).to.be.closeTo(100, 1);
      expect(a.querySelectorAll('[data-handle="start"]').length).to.equal(0);
      expect(b.querySelectorAll('[data-handle="end"]').length).to.equal(0);
      expect(getComputedStyle(root(el).querySelector('[part="dependencies"]')!).overflowX).to.equal('hidden');
      expect(body.scrollWidth).to.be.closeTo(chart.width, 1);
      await focusByKeyboard(bar(el, 'before')!);
      expect((root(el).activeElement as HTMLElement)?.dataset['bar']).to.equal('before');
      expect(root(el).querySelectorAll('[data-grid] [tabindex="0"]').length).to.equal(1);
      const handle = a.querySelector('[data-handle="progress"]')!;
      const box = handle.getBoundingClientRect();
      const pointer = (type: string, dx: number) => handle.dispatchEvent(new PointerEvent(type, {
        bubbles: true, composed: true, pointerId: 7, pointerType: 'mouse', isPrimary: true,
        clientX: box.left + box.width / 2 + sign * dx, clientY: box.top + box.height / 2,
      }));
      const changed = oneEvent(el, 'lr-task-progress-request');
      pointer('pointerdown', 0);
      pointer('pointermove', 40);
      pointer('pointerup', 40);
      expect((await changed).detail.progress).to.equal(0.85);
    });
  }
});
