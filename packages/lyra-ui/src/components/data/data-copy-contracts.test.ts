import { expect, fixture, html } from '@open-wc/testing';
import '../lr-pagination.js';
import '../lr-tile-map.js';
import '../lr-scheduler.js';
import '../lr-calendar.js';
import '../lr-timeline-item.js';
import type { LyraPagination } from '../lr-pagination.js';
import type { LyraTileMap } from '../lr-tile-map.js';
import type { LyraScheduler } from '../lr-scheduler.js';
import type { LyraCalendar } from '../lr-calendar.js';
import type { LyraTimelineItem } from '../lr-timeline-item.js';

const text = (node: Element | null | undefined) => node?.textContent?.replace(/\s+/g, ' ').trim();

describe('copy overrides: omitted, explicit and empty', () => {
  it('pagination item-label: omitted localizes, a value is literal, an empty one stays empty', async () => {
    const summary = (el: LyraPagination) => text(el.shadowRoot!.querySelector('[part="summary"]'));
    const omitted = await fixture<LyraPagination>(html`<lr-pagination total="95" with-summary></lr-pagination>`);
    expect(omitted.itemLabel).to.equal(undefined);
    expect(summary(omitted)).to.match(/items$/);
    const literal = await fixture<LyraPagination>(html`<lr-pagination total="95" with-summary item-label="rows"></lr-pagination>`);
    expect(summary(literal)).to.match(/rows$/);
    const empty = await fixture<LyraPagination>(html`<lr-pagination total="95" with-summary item-label=""></lr-pagination>`);
    expect(summary(empty)).to.not.match(/items$/);
  });

  it('tile-map value-label: an empty value leaves the heading empty', async () => {
    const regions = [{ code: 'FR', value: 3 }];
    const omitted = await fixture<LyraTileMap>(html`<lr-tile-map .regions=${regions}></lr-tile-map>`);
    expect(omitted.valueLabel).to.equal(undefined);
    expect(text(omitted.shadowRoot!.querySelector('thead th:last-child'))).to.equal('Value');
    const empty = await fixture<LyraTileMap>(html`<lr-tile-map value-label="" .regions=${regions}></lr-tile-map>`);
    expect(text(empty.shadowRoot!.querySelector('thead th:last-child'))).to.equal('');
  });

  it('scheduler and calendar: an empty accessibleLabel property names nothing, omitted localizes', async () => {
    const scheduler = await fixture<LyraScheduler>(html`<lr-scheduler time-zone="UTC" view-date="2026-03-10"></lr-scheduler>`);
    expect(scheduler.accessibleLabel).to.equal(undefined);
    expect(scheduler.shadowRoot!.querySelector('[part="base"]')!.getAttribute('aria-label')).to.equal('Scheduler');
    scheduler.accessibleLabel = '';
    await scheduler.updateComplete;
    expect(scheduler.shadowRoot!.querySelector('[part="base"]')!.getAttribute('aria-label')).to.equal('');
    const calendar = await fixture<LyraCalendar>(html`<lr-calendar view-date="2026-03-01"></lr-calendar>`);
    expect(calendar.accessibleLabel).to.equal(undefined);
    calendar.accessibleLabel = '';
    await calendar.updateComplete;
    expect(calendar.shadowRoot!.querySelector('section')!.getAttribute('aria-label')).to.equal('');
  });
});

describe('dates from another window', () => {
  it('hands a timeline item its own iframe Date to the relative-time child unchanged', async () => {
    const frame = await fixture<HTMLIFrameElement>(html`<iframe></iframe>`);
    const ForeignDate = (frame.contentWindow as unknown as { Date: DateConstructor }).Date;
    const when = new ForeignDate(2025, 0, 2);
    const item = await fixture<LyraTimelineItem>(html`<lr-timeline-item .timestamp=${when}>Shipped</lr-timeline-item>`);
    const child = item.shadowRoot!.querySelector('lr-relative-time') as (Element & { date?: unknown }) | null;
    expect(child?.date === when).to.equal(true);
  });
});
