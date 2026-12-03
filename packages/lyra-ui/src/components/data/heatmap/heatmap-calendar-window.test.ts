import { expect, fixture, html, waitUntil } from '@open-wc/testing';
import '../../lr-heatmap.js';
import type { LyraHeatmap, LyraHeatmapCalendarGeometry } from '../../lr-heatmap.js';
import { focusByKeyboard } from '../../../../test/wtr-focus.js';

const data = {
  kind: 'calendar' as const,
  days: [
    { date: '2026-01-18', value: 18 },
    { date: '2026-01-04', value: 4 },
    { date: '2026-01-11', value: 11 },
    { date: '2026-01-25', value: 25 },
  ],
};

it('fits the newest whole weeks, updates their range on resize, and keeps calendar cell dates', async () => {
  const el = await fixture<LyraHeatmap>(html`
    <lr-heatmap fit-calendar-window fit-to-width accessible-cells min-cell-size="28"
      cell-gap-x="40" style="inline-size: 154px; --lr-icon-button-size: 28px" .data=${data}></lr-heatmap>
  `);
  const query = (selector: string) => el.shadowRoot!.querySelector<HTMLElement>(selector);
  await waitUntil(() => el.calendarGeometry?.weekCount === 2);
  expect(el.calendarGeometry).to.include({ visibleStart: '2026-01-18', visibleEnd: '2026-01-31' });
  expect(el.calendarGeometry!.cellSize).to.be.at.least(28);
  expect(query('[part="canvas"]')!.getBoundingClientRect().width).to.be.at.most(154);
  expect(query('[data-cell-identity="2026-01-04"]') === null).to.equal(true);
  await focusByKeyboard(query('[data-cell-identity="2026-01-25"]')!);

  let detail: LyraHeatmapCalendarGeometry | undefined;
  el.addEventListener('lr-calendar-geometry-change', (event) => {
    detail = event.detail;
  });
  el.style.inlineSize = '96px';
  await waitUntil(() => detail?.visibleStart === '2026-01-25');
  expect(detail === el.calendarGeometry).to.equal(true);
  expect(el.calendarGeometry).to.include({ visibleEnd: '2026-01-31', weekCount: 1 });
  await waitUntil(() => el.shadowRoot!.activeElement?.getAttribute('data-cell-identity') === '2026-01-25');

  el.style.inlineSize = '270px';
  await waitUntil(() => detail?.weekCount === 4);
  expect(detail?.visibleStart).to.equal('2026-01-04');
  el.removeAttribute('fit-calendar-window');
  await waitUntil(() => detail?.weekCount === 4 && detail?.visibleStart === undefined);
});

it('preserves all weeks without the option and respects custom column coordinates', async () => {
  const el = await fixture<LyraHeatmap>(html`
    <lr-heatmap fit-to-width min-cell-size="28" style="inline-size: 90px" .data=${data}></lr-heatmap>
  `);
  await waitUntil(() => el.calendarGeometry?.weekCount === 4);
  expect(el.calendarGeometry?.visibleStart).to.equal(undefined);
  el.data = { ...data, columnX: (week) => 28 + week * 34 };
  el.fitCalendarWindow = true;
  await el.updateComplete;
  expect(el.calendarGeometry?.weekCount).to.equal(4);
  expect(el.calendarGeometry?.visibleStart).to.equal(undefined);
});

it('retains the controlled selection in older weeks when proposing a change in the window', async () => {
  const el = await fixture<LyraHeatmap>(html`
    <lr-heatmap fit-calendar-window fit-to-width accessible-cells multiple min-cell-size="28"
      style="inline-size: 98px; --lr-icon-button-size: 28px" .data=${data}
      .selectedCells=${[{ date: '2026-01-04' }]}></lr-heatmap>
  `);
  await waitUntil(() => el.calendarGeometry?.weekCount === 2);
  let dates: (string | undefined)[] = [];
  el.addEventListener('lr-selection-change', (event) => {
    dates = event.detail.selectedCells.map(cell => cell.date);
  });
  el.shadowRoot!.querySelector<HTMLButtonElement>('[data-cell-identity="2026-01-25"]')!.click();
  expect(dates).to.deep.equal(['2026-01-04', '2026-01-25']);
});

it('ends at the newest admitted date even when a sparse span exceeds the calendar budget', async () => {
  const days = [{ date: '2050-06-05', value: 2 }, { date: '2000-01-02', value: 1 }];
  const el = await fixture<LyraHeatmap>(html`
    <lr-heatmap fit-calendar-window fit-to-width accessible-cells min-cell-size="28"
      style="inline-size: 98px; --lr-icon-button-size: 28px" .data=${{ kind: 'calendar', days }}></lr-heatmap>
  `);
  const visible = (date: string) => !!el.shadowRoot?.querySelector(`[data-cell-identity="${date}"]`);
  await waitUntil(() => visible('2050-06-05'));
  expect(visible('2000-01-02')).to.equal(false);
  el.fitCalendarWindow = false;
  await waitUntil(() => visible('2000-01-02'));
  expect(visible('2050-06-05')).to.equal(false);
});

it('keeps canvas keyboard activation on the same date as earlier weeks become visible', async () => {
  const el = await fixture<LyraHeatmap>(html`<lr-heatmap fit-calendar-window fit-to-width
    min-cell-size="28" cell-gap-x="40" style="inline-size:96px" .data=${data}></lr-heatmap>`);
  await waitUntil(() => el.calendarGeometry?.weekCount === 1);
  const canvas = el.shadowRoot!.querySelector<HTMLCanvasElement>('canvas[role="application"]')!;
  const key = (value: string) => canvas.dispatchEvent(new KeyboardEvent('keydown', { key: value, bubbles: true }));
  const dates: string[] = [];
  el.addEventListener('lr-cell-activate', event => { if ('date' in event.detail) dates.push(event.detail.date); });
  await focusByKeyboard(canvas);
  key('ArrowRight');
  key('Enter');
  expect(dates).to.deep.equal(['2026-01-25']);
  el.style.inlineSize = '320px';
  await waitUntil(() => el.calendarGeometry?.weekCount === 4);
  key('Enter');
  expect(dates).to.deep.equal(['2026-01-25', '2026-01-25']);
});
