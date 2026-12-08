import { expect, fixture, html, oneEvent, waitUntil } from '@open-wc/testing';
import { focusByKeyboard } from '../../../../test/wtr-focus.js';
import { loadIcal } from './calendar-loader.js';
import '../../lr-calendar-viewer.js';
import type { LyraCalendarViewer } from '../../lr-calendar-viewer.js';

for (const year of ['0001', '0099', '0100']) {
  it(`loads ${year} all-day ICS through the real peer and preserves exclusive DTEND`, async () => {
    const original = window.fetch;
    window.fetch = (async () => new Response([
      'BEGIN:VCALENDAR', 'VERSION:2.0', 'BEGIN:VEVENT', 'UID:early',
      `DTSTART;VALUE=DATE:${year}0714`, `DTEND;VALUE=DATE:${year}0716`,
      'SUMMARY:Early event', 'END:VEVENT', 'END:VCALENDAR', '',
    ].join('\r\n'))) as typeof window.fetch;
    try {
      const el = await fixture<LyraCalendarViewer>(html`<lr-calendar-viewer lang="en" src="https://example.test/early.ics"></lr-calendar-viewer>`);
      await waitUntil(() => el.shadowRoot!.querySelector('[part="event"], [part="error"]') !== null, undefined, { timeout: 10000 });
      expect(el.shadowRoot!.querySelectorAll('[part="error"]').length).to.equal(0);
      const from = new Date(0);
      from.setUTCFullYear(Number(year), 6, 14);
      const to = new Date(0);
      to.setUTCFullYear(Number(year), 6, 15);
      const formatter = new Intl.DateTimeFormat('en', { dateStyle: 'medium', timeZone: 'UTC' });
      expect(el.shadowRoot!.querySelector('[part="event-time"]')!.textContent).to.equal(formatter.formatRange(from, to));
    } finally { window.fetch = original; }
  });
}

const vevent = (uid: string, summary: string): string[] =>
  ['BEGIN:VEVENT', `UID:${uid}`, 'DTSTAMP:20260701T090000Z', 'DTSTART:20260714T140000Z', `SUMMARY:${summary}`, 'END:VEVENT'];
const ics = (...events: string[][]): string =>
  ['BEGIN:VCALENDAR', 'VERSION:2.0', 'PRODID:-//lyra-ui//test//EN', ...events.flat(), 'END:VCALENDAR', ''].join('\r\n');
const summaryTexts = (el: LyraCalendarViewer): string[] =>
  Array.from(el.shadowRoot!.querySelectorAll('[part="event-summary"]'), (node) => node.textContent ?? '');

describe('lr-calendar-viewer source ownership', () => {
  it('ignores src changes and reconnects while events take precedence', async () => {
    const records = [{ title: 'Supplied', start: '2026-07-14T10:00:00Z' }];
    const el = await fixture<LyraCalendarViewer>(html`<lr-calendar-viewer src="https://example.test/a.ics" .events=${records}></lr-calendar-viewer>`);
    await waitUntil(() => summaryTexts(el)[0] === 'Supplied');
    let loads = 0;
    el.addEventListener('lr-load', () => { loads++; });
    records[0]!.title = 'Mutated';
    el.src = 'https://example.test/b.ics';
    await el.updateComplete;
    const parent = el.parentElement!;
    el.remove();
    await Promise.resolve();
    parent.append(el);
    await el.updateComplete;
    await el.updateComplete;
    expect([loads, ...summaryTexts(el)]).to.deep.equal([0, 'Supplied']);
  });

  it('never reports the failure of a fetch superseded by a src change', async () => {
    const original = window.fetch;
    const rejects: ((reason: unknown) => void)[] = [];
    window.fetch = ((input: RequestInfo | URL) => String(input).endsWith('/old.ics')
      ? new Promise<Response>((_resolve, reject) => { rejects.push(reject); })
      : Promise.resolve(new Response(ics(vevent('new', 'Current event'))))) as typeof window.fetch;
    try {
      const el = await fixture<LyraCalendarViewer>(html`<lr-calendar-viewer src="https://example.test/old.ics"></lr-calendar-viewer>`);
      await waitUntil(() => rejects.length === 1);
      const errors: unknown[] = [];
      el.addEventListener('lr-render-error', (event) => { errors.push(event.detail.error); });
      el.src = 'https://example.test/new.ics';
      rejects[0]!(new TypeError('stale network failure'));
      await waitUntil(() => summaryTexts(el)[0] === 'Current event');
      expect(errors.length).to.equal(0);
    } finally { window.fetch = original; }
  });

  it('renders the localized fallback for a whitespace-only SUMMARY', async () => {
    const original = window.fetch;
    window.fetch = (async () => new Response(ics(vevent('blank', '   ')))) as typeof window.fetch;
    try {
      const el = await fixture<LyraCalendarViewer>(html`<lr-calendar-viewer src="https://example.test/blank.ics"></lr-calendar-viewer>`);
      await waitUntil(() => summaryTexts(el).length === 1);
      expect(summaryTexts(el)).to.deep.equal(['(no title)']);
    } finally { window.fetch = original; }
  });

  it('counts folded BEGIN:VEVENT markers before the peer parses the document', async () => {
    const api = await loadIcal();
    if (!api) throw new Error('The calendar peer is unavailable.');
    const originalParse = api.parse;
    const original = window.fetch;
    let parses = 0;
    api.parse = ((source: string) => { parses++; return originalParse(source); }) as typeof api.parse;
    const folded = (uid: string): string[] => ['BEGIN:VE', ' VENT', ...vevent(uid, uid).slice(1)];
    window.fetch = (async () => new Response(ics(folded('a'), folded('b'), folded('c')))) as typeof window.fetch;
    try {
      const el = await fixture<LyraCalendarViewer>(html`<lr-calendar-viewer max-events="2"></lr-calendar-viewer>`);
      const failed = oneEvent(el, 'lr-render-error');
      el.src = 'https://example.test/folded.ics';
      await failed;
      expect(parses).to.equal(0);
    } finally { api.parse = originalParse; window.fetch = original; }
  });

  it('draws an inset tokenized focus ring on the keyboard-focused scroll body', async () => {
    const el = await fixture<LyraCalendarViewer>(html`<lr-calendar-viewer max-height="60px"
      .events=${Array.from({ length: 12 }, (_, index) => ({ title: `Item ${index}`, start: '2026-07-14T10:00:00Z' }))}></lr-calendar-viewer>`);
    const body = el.shadowRoot!.querySelector<HTMLElement>('[part="body"]')!;
    await waitUntil(() => body.getAttribute('tabindex') === '0');
    await focusByKeyboard(body);
    const style = getComputedStyle(body);
    expect([style.outlineStyle !== 'none', parseFloat(style.outlineOffset) < 0]).to.deep.equal([true, true]);
  });
});
