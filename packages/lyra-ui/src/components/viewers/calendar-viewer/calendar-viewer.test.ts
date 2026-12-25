import { twoFrames } from '../../../../test/frames.js';
import { expectLocaleFallback } from '../../../../test/expected-locale-fallbacks.js';
import { aTimeout, expect, fixture, html, oneEvent, waitUntil } from '@open-wc/testing';
import '../../lr-calendar-viewer.js';
import type { LyraCalendarViewer } from '../../lr-calendar-viewer.js';
import { getDefaultDocumentRendererRegistry, loadDocumentRenderer } from '../document-viewer/registry.js';
import type { LyraHighlight } from '../../../internal/document-anchors.js';
import { loadIcal } from './calendar-loader.js';
import { viewerHostRole } from '../viewer-semantic-owner.js';

const SAMPLE_ICS = ['BEGIN:VCALENDAR', 'VERSION:2.0', 'PRODID:-//lyra-ui//test//EN', 'BEGIN:VEVENT', 'UID:event-1@example.test', 'DTSTAMP:20260701T090000Z', 'DTSTART:20260714T140000Z', 'DTEND:20260714T150000Z', 'SUMMARY:Quarterly planning', 'LOCATION:Room 204', 'DESCRIPTION:Review roadmap and budget.', 'END:VEVENT', 'END:VCALENDAR', ''].join('\r\n');
const TWO_EVENTS = SAMPLE_ICS.replace('END:VCALENDAR', ['BEGIN:VEVENT', 'UID:event-2@example.test', 'DTSTAMP:20260701T090000Z', 'DTSTART:20260715T100000Z', 'DTEND:20260715T110000Z', 'SUMMARY:Design review', 'END:VEVENT', 'END:VCALENDAR'].join('\r\n'));
const EMPTY_ICS = ['BEGIN:VCALENDAR', 'VERSION:2.0', 'PRODID:-//lyra-ui//test//EN', 'END:VCALENDAR', ''].join('\r\n');
const SPARSE_ICS = ['BEGIN:VCALENDAR', 'VERSION:2.0', 'PRODID:-//lyra-ui//test//EN', 'BEGIN:VEVENT', 'DTSTAMP:20260701T090000Z', 'DTSTART:20260714T140000Z', 'END:VEVENT', 'END:VCALENDAR', ''].join('\r\n');

function response(body: string, ok = true): Response { return { ok, status: ok ? 200 : 404, statusText: ok ? 'OK' : 'Not Found', text: () => Promise.resolve(body) } as Response; }
function stubFetch(body: string, ok = true): () => void { const original = window.fetch; window.fetch = (() => Promise.resolve(response(body, ok))) as typeof window.fetch; return () => { window.fetch = original; }; }
async function loaded(body: string): Promise<{ el: LyraCalendarViewer; restore: () => void }> { const restore = stubFetch(body); const el = await fixture<LyraCalendarViewer>(html`<lr-calendar-viewer src="https://example.test/calendar.ics"></lr-calendar-viewer>`); await waitUntil(() => el.shadowRoot!.querySelector('[part="event"]') !== null || el.shadowRoot!.querySelector('[part="error"]') !== null, undefined, { timeout: 5000 }); return { el, restore }; }

expectLocaleFallback('ja', ['calendarViewerLabel', 'documentPreviewEmpty', 'documentPreviewTypeCalendar', 'loadingDocument', 'scrollerLabel']);

describe('lr-calendar-viewer', () => {
  it('does not search its own empty-state text', async () => {
    const el = await fixture<LyraCalendarViewer>(html`<lr-calendar-viewer></lr-calendar-viewer>`);
    const note = el.shadowRoot!.querySelector('[part="body"]')!.textContent!.trim();
    expect(note.length).to.be.greaterThan(0);
    expect(await el.search(note.split(' ')[0]!)).to.equal(0);
  });

  it('renders a localized empty state by default', async () => { const el = await fixture<LyraCalendarViewer>(html`<lr-calendar-viewer></lr-calendar-viewer>`); expect(el.shadowRoot!.querySelector('.empty-note')!.textContent).to.equal('No calendar to display.'); });
  it('parses and renders events with plain text fields', async () => { const { el, restore } = await loaded(SAMPLE_ICS); try { expect(el.shadowRoot!.querySelectorAll('[part="event"]')).to.have.lengthOf(1); expect(el.shadowRoot!.querySelector('[part="event-summary"]')!.textContent).to.contain('Quarterly planning'); expect(el.shadowRoot!.querySelector('[part="event-location"]')!.textContent).to.contain('Room 204'); expect(el.shadowRoot!.querySelector('[part="event-description"]')!.textContent).to.contain('Review roadmap'); expect(el.shadowRoot!.querySelector('[part="event-time"]')!.textContent).to.not.equal(''); } finally { restore(); } });
  it('reports found:false for a fragment matching generated event data because event markup has no ids', async () => {
    const { el, restore } = await loaded(SAMPLE_ICS);
    try {
      const timing = el as unknown as {
        anchorTimeoutMs: number;
        anchorRetryIntervalMs: number;
      };
      timing.anchorTimeoutMs = 20;
      timing.anchorRetryIntervalMs = 2;
      expect(
        el.shadowRoot!.querySelector('[part="event"]')!.hasAttribute('id'),
      ).to.equal(false);
      const resultEvent = oneEvent(el, 'lr-anchor-result');
      expect(
        await el.scrollToAnchor({
          kind: 'fragment',
          id: 'event-1@example.test',
        }),
      ).to.equal(false);
      expect((await resultEvent).detail).to.deep.equal({ found: false });
    } finally {
      restore();
    }
  });
  it('uses the locale date-range formatter instead of fixed punctuation', async () => {
    const restore = stubFetch(SAMPLE_ICS);
    try {
      const el = await fixture<LyraCalendarViewer>(html`<lr-calendar-viewer lang="ja" src="https://example.test/calendar.ics"></lr-calendar-viewer>`);
      await waitUntil(() => el.shadowRoot!.querySelector('[part="event-time"]') !== null);
      const formatter = new Intl.DateTimeFormat('ja', { dateStyle: 'medium', timeStyle: 'short' });
      expect(el.shadowRoot!.querySelector('[part="event-time"]')!.textContent).to.equal(
        formatter.formatRange(new Date('2026-07-14T14:00:00Z'), new Date('2026-07-14T15:00:00Z')),
      );
    } finally { restore(); }
  });
  it('normalizes an end-before-start event to a single start instant', async () => {
    const reversed = SAMPLE_ICS.replace('DTEND:20260714T150000Z', 'DTEND:20260714T130000Z');
    const { el, restore } = await loaded(reversed);
    try {
      expect(el.shadowRoot!.querySelector('[part="event-time"]')!.textContent).to.equal(
        new Intl.DateTimeFormat('en', { dateStyle: 'medium', timeStyle: 'short' }).format(
          new Date('2026-07-14T14:00:00Z'),
        ),
      );
    } finally { restore(); }
  });
  it('preserves DATE semantics and treats an all-day DTEND as exclusive', async () => {
    const allDay = [
      'BEGIN:VCALENDAR', 'VERSION:2.0', 'BEGIN:VEVENT', 'UID:all-day',
      'DTSTART;VALUE=DATE:20260714', 'DTEND;VALUE=DATE:20260717', 'SUMMARY:Retreat',
      'END:VEVENT', 'END:VCALENDAR', '',
    ].join('\r\n');
    const { el, restore } = await loaded(allDay);
    try {
      const formatter = new Intl.DateTimeFormat('en', { dateStyle: 'medium', timeZone: 'UTC' });
      expect(el.shadowRoot!.querySelector('[part="event-time"]')!.textContent).to.equal(
        formatter.formatRange(new Date(Date.UTC(2026, 6, 14)), new Date(Date.UTC(2026, 6, 16))),
      );
      const state = (el as unknown as {
        fetchState: { kind: 'loaded'; events: Array<{ startKind: string; endKind: string }> };
      }).fetchState;
      expect(state.events[0]).to.include({ startKind: 'date', endKind: 'date' });
    } finally { restore(); }
  });
  it('formats a one-day all-day event without a fabricated midnight time or extra day', async () => {
    const allDay = [
      'BEGIN:VCALENDAR', 'VERSION:2.0', 'BEGIN:VEVENT',
      'DTSTART;VALUE=DATE:20260714', 'DTEND;VALUE=DATE:20260715', 'SUMMARY:Holiday',
      'END:VEVENT', 'END:VCALENDAR', '',
    ].join('\r\n');
    const { el, restore } = await loaded(allDay);
    try {
      const expected = new Intl.DateTimeFormat('en', { dateStyle: 'medium', timeZone: 'UTC' })
        .format(new Date(Date.UTC(2026, 6, 14)));
      expect(el.shadowRoot!.querySelector('[part="event-time"]')!.textContent).to.equal(expected);
    } finally { restore(); }
  });
  it('formats an all-day event without DTEND as one date', async () => {
    const allDay = [
      'BEGIN:VCALENDAR', 'VERSION:2.0', 'BEGIN:VEVENT',
      'DTSTART;VALUE=DATE:20260714', 'SUMMARY:Open-ended holiday',
      'END:VEVENT', 'END:VCALENDAR', '',
    ].join('\r\n');
    const { el, restore } = await loaded(allDay);
    try {
      const expected = new Intl.DateTimeFormat('en', { dateStyle: 'medium', timeZone: 'UTC' })
        .format(new Date(Date.UTC(2026, 6, 14)));
      expect(el.shadowRoot!.querySelector('[part="event-time"]')!.textContent).to.equal(expected);
    } finally {
      restore();
    }
  });
  it('renders sparse valid events with a localizable fallback summary and no empty optional chrome', async () => {
    const restore = stubFetch(SPARSE_ICS);
    try {
      const el = await fixture<LyraCalendarViewer>(html`
        <lr-calendar-viewer
          src="https://example.test/sparse.ics"
          .strings=${{ calendarViewerNoSummary: 'Untitled calendar event' }}
        ></lr-calendar-viewer>
      `);
      await waitUntil(() => el.shadowRoot!.querySelector('[part="event"]') !== null);
      expect(el.shadowRoot!.querySelector('[part="event-summary"]')!.textContent).to.equal(
        'Untitled calendar event',
      );
      expect(el.shadowRoot!.querySelectorAll('[part="event-location"]')).to.have.lengthOf(0);
      expect(el.shadowRoot!.querySelectorAll('[part="event-description"]')).to.have.lengthOf(0);
    } finally { restore(); }
  });
  it('uses its localized failed-load state when the calendar response is not OK', async () => {
    const restore = stubFetch('', false);
    try {
      const el = await fixture<LyraCalendarViewer>(html`
        <lr-calendar-viewer
          .strings=${{ documentPreviewFailedToLoad: 'Calendar could not be loaded.' }}
        ></lr-calendar-viewer>
      `);
      const failure = oneEvent(el, 'lr-render-error');
      el.src = 'https://example.test/missing.ics';
      await failure;
      await waitUntil(() => el.shadowRoot!.querySelector('[part="error"]') !== null);
      expect(el.shadowRoot!.querySelector('[part="error"]')!.textContent).to.equal(
        'Calendar could not be loaded.',
      );
    } finally { restore(); }
  });
  it('rejects a calendar whose event count exceeds the retained-entry ceiling', async () => {
    const events = Array.from({ length: 251 }, (_unused, index) => [
      'BEGIN:VEVENT',
      `UID:${index}@example.test`,
      'DTSTART:20260714T140000Z',
      'SUMMARY:Event',
      'END:VEVENT',
    ].join('\r\n')).join('\r\n');
    const restore = stubFetch(`BEGIN:VCALENDAR\r\nVERSION:2.0\r\n${events}\r\nEND:VCALENDAR\r\n`);
    try {
      const el = await fixture<LyraCalendarViewer>(html`<lr-calendar-viewer></lr-calendar-viewer>`);
      const event = oneEvent(el, 'lr-render-error');
      el.src = 'https://example.test/large.ics';
      await event;
      await waitUntil(() => el.shadowRoot!.querySelector('[part="error"]') !== null);
      expect(el.shadowRoot!.querySelector('[part="error"]')!.textContent).to.equal('This document is too large to preview.');
    } finally { restore(); }
  });
  it('rejects an over-ceiling event count before the peer parses the calendar', async () => {
    const ical = (await loadIcal())!;
    const parse = ical.parse;
    let parses = 0;
    ical.parse = (source: string) => { parses++; return parse(source); };
    const events = Array.from({ length: 251 }, (_unused, index) => `BEGIN:VEVENT\r\nUID:${index}\r\nDTSTART:20260714T140000Z\r\nEND:VEVENT`).join('\r\n');
    const restore = stubFetch(`BEGIN:VCALENDAR\r\nVERSION:2.0\r\n${events}\r\nEND:VCALENDAR\r\n`);
    try {
      const el = await fixture<LyraCalendarViewer>(html`<lr-calendar-viewer></lr-calendar-viewer>`);
      const failed = oneEvent(el, 'lr-render-error');
      el.src = 'https://example.test/large.ics';
      await failed;
      expect(parses).to.equal(0);
    } finally {
      ical.parse = parse;
      restore();
    }
  });
  it('keeps the other events when one event has an invalid date', async () => {
    const broken = TWO_EVENTS.replace('END:VCALENDAR', ['BEGIN:VEVENT', 'UID:event-3@example.test', 'DTSTAMP:20260701T090000Z', 'DTSTART;VALUE=DATE:2023XX31', 'SUMMARY:Impossible day', 'END:VEVENT', 'END:VCALENDAR'].join('\r\n'));
    const { el, restore } = await loaded(broken);
    try {
      const events = [...el.shadowRoot!.querySelectorAll('[part="event"]')];
      expect(events.map((event) => event.querySelector('[part="event-summary"]')!.textContent))
        .to.deep.equal(['Quarterly planning', 'Design review', 'Impossible day']);
      expect(events[2]!.querySelector('[part="event-time"]')!.textContent).to.equal('');
    } finally { restore(); }
  });
  it('rejects bounded input whose retained event text exceeds the rendering ceiling', async () => {
    const oversized = [
      'BEGIN:VCALENDAR',
      'VERSION:2.0',
      'BEGIN:VEVENT',
      'UID:large@example.test',
      'DTSTART:20260714T140000Z',
      `SUMMARY:${'x'.repeat(2 * 1024 * 1024 + 1)}`,
      'END:VEVENT',
      'END:VCALENDAR',
      '',
    ].join('\r\n');
    const restore = stubFetch(oversized);
    try {
      const el = await fixture<LyraCalendarViewer>(html`<lr-calendar-viewer></lr-calendar-viewer>`);
      const failure = oneEvent(el, 'lr-render-error');
      el.src = 'https://example.test/text-heavy.ics';
      await failure;
      await waitUntil(() => el.shadowRoot!.querySelector('[part="error"]') !== null);
      expect(el.shadowRoot!.querySelector('[part="error"]')!.textContent)
        .to.equal('This document is too large to preview.');
    } finally {
      restore();
    }
  });
  it('wraps a long unbreakable location inside a 320px host', async () => {
    const restore = stubFetch(SAMPLE_ICS.replace('LOCATION:Room 204', `LOCATION:https://meet.example.test/${'a'.repeat(160)}`));
    try {
      const el = await fixture<LyraCalendarViewer>(html`<lr-calendar-viewer style="inline-size:320px" src="https://example.test/calendar.ics"></lr-calendar-viewer>`);
      await waitUntil(() => el.shadowRoot!.querySelector('[part="event"]') !== null, undefined, { timeout: 5000 });
      const event = el.shadowRoot!.querySelector('[part="event"]')!;
      expect(event.scrollWidth).to.be.at.most(event.clientWidth);
    } finally { restore(); }
  });
  it('renders multiple events in source order', async () => { const { el, restore } = await loaded(TWO_EVENTS); try { expect(Array.from(el.shadowRoot!.querySelectorAll('[part="event-summary"]')).map((node) => node.textContent)).to.deep.equal(['Quarterly planning', 'Design review']); } finally { restore(); } });
  it('renders a non-error empty-note for a well-formed calendar with zero events, not assertively-announced error chrome', async () => {
    // Regression test: a well-formed .ics with no VEVENTs used to throw the same
    // LyraUserFacingError funneled through the generic catch block into `case 'error'` --
    // an assertive announcement and error-styled chrome for a state that isn't actually a failure.
    const restore = stubFetch(EMPTY_ICS);
    try {
      const el = await fixture<LyraCalendarViewer>(html`<lr-calendar-viewer></lr-calendar-viewer>`);
      let renderErrors = 0;
      el.addEventListener('lr-render-error', () => { renderErrors++; });
      el.src = 'https://example.test/calendar.ics';
      await waitUntil(() => el.shadowRoot!.querySelector('.empty-note')?.textContent === 'This calendar has no events.');
      expect(el.shadowRoot!.querySelector('.empty-note')!.textContent).to.equal('This calendar has no events.');
      expect(el.shadowRoot!.querySelectorAll('[part="error"]')).to.have.lengthOf(0);
      expect(renderErrors).to.equal(0);
    } finally {
      restore();
    }
  });
  it('rejects unsafe URLs, emits exactly one error event, and applies max-height', async () => {
    const el = await fixture<LyraCalendarViewer>(html`<lr-calendar-viewer max-height="20rem"></lr-calendar-viewer>`);
    let count = 0;
    el.addEventListener('lr-render-error', () => { count++; });
    const event = oneEvent(el, 'lr-render-error');
    el.src = 'java\tscript:alert(1)';
    await event;
    await aTimeout(0);
    expect(count).to.equal(1);
    expect(el.shadowRoot!.querySelector('[part="error"]') !== null).to.be.true;
    expect((el.shadowRoot!.querySelector('[part="base"]') as HTMLElement).style.getPropertyValue('--lr-calendar-viewer-max-height')).to.equal('20rem');
  });
  it('keeps its loaded content across a same-task DOM move', async () => {
    const original = window.fetch;
    let calls = 0;
    window.fetch = (() => { calls++; return Promise.resolve(response(SAMPLE_ICS)); }) as typeof window.fetch;
    try {
      const el = await fixture<LyraCalendarViewer>(html`<lr-calendar-viewer src="https://example.test/calendar.ics"></lr-calendar-viewer>`);
      await waitUntil(() => el.shadowRoot!.querySelector('[part="event"]') !== null);
      el.parentElement!.append(document.createElement('span'), el);
      await twoFrames();
      expect(calls).to.equal(1);
      expect(el.shadowRoot!.querySelector('[part="event"]') !== null).to.be.true;
    } finally {
      window.fetch = original;
    }
  });
  it('reloads the same source after reconnecting and restores its named region', async () => {
    const original = window.fetch;
    let calls = 0;
    window.fetch = (() => { calls++; return Promise.resolve(response(SAMPLE_ICS)); }) as typeof window.fetch;
    try {
      const el = await fixture<LyraCalendarViewer>(html`<lr-calendar-viewer src="https://example.test/calendar.ics"></lr-calendar-viewer>`);
      await waitUntil(() => calls === 1 && el.shadowRoot!.querySelector('[part="event"]') !== null);
      const parent = el.parentElement!;
      el.remove();
      await aTimeout(0);
      parent.append(el);
      await waitUntil(() => calls === 2);
      expect(el.shadowRoot!.querySelector('[part="base"]')!.getAttribute('role')).to.equal('region');
    } finally { window.fetch = original; }
  });
  it('ignores a stale response body after a newer source has loaded', async () => {
    const original = window.fetch;
    const fresh = SAMPLE_ICS.replace('Quarterly planning', 'Fresh calendar');
    const stale = SAMPLE_ICS.replace('Quarterly planning', 'Stale calendar');
    let staleReadStarted = false;
    let resolveStale!: (value: string) => void;
    let fetches = 0;
    window.fetch = ((url: RequestInfo | URL) => {
      fetches++;
      const body = String(url).includes('stale')
        ? new Promise<string>((resolve) => {
            staleReadStarted = true;
            resolveStale = resolve;
          })
        : Promise.resolve(fresh);
      return Promise.resolve({
        ok: true,
        status: 200,
        statusText: 'OK',
        text: () => body,
      } as Response);
    }) as typeof window.fetch;
    try {
      const el = await fixture<LyraCalendarViewer>(html`<lr-calendar-viewer></lr-calendar-viewer>`);
      el.src = 'https://example.test/stale.ics';
      await waitUntil(() => staleReadStarted);
      el.src = 'https://example.test/fresh.ics';
      await waitUntil(() => fetches === 2);
      await waitUntil(
        () => el.shadowRoot!.querySelector('[part="event-summary"]')?.textContent === 'Fresh calendar',
      );

      resolveStale(stale);
      await aTimeout(0);

      expect(el.shadowRoot!.querySelector('[part="event-summary"]')!.textContent)
        .to.equal('Fresh calendar');
    } finally {
      window.fetch = original;
    }
  });
  it('loads without passing a signal when AbortController is unavailable', async () => {
    const originalAbortController = globalThis.AbortController;
    const originalFetch = window.fetch;
    let observedSignal: AbortSignal | null | undefined = null;
    globalThis.AbortController = undefined as unknown as typeof AbortController;
    window.fetch = ((_url: RequestInfo | URL, init?: RequestInit) => {
      observedSignal = init?.signal;
      return Promise.resolve(response(SAMPLE_ICS));
    }) as typeof window.fetch;
    try {
      const el = await fixture<LyraCalendarViewer>(html`<lr-calendar-viewer></lr-calendar-viewer>`);
      el.src = 'https://example.test/no-abort-controller.ics';
      await waitUntil(() => el.shadowRoot!.querySelector('[part="event"]') !== null);
      expect(observedSignal).to.equal(undefined);
    } finally {
      window.fetch = originalFetch;
      globalThis.AbortController = originalAbortController;
    }
  });
  it('supports localized empty-state strings', async () => { const el = await fixture<LyraCalendarViewer>(html`<lr-calendar-viewer .strings=${{ documentPreviewEmpty: 'Aucun {type} à afficher.', documentPreviewTypeCalendar: 'calendrier' }}></lr-calendar-viewer>`); expect(el.shadowRoot!.querySelector('.empty-note')!.textContent).to.equal('Aucun calendrier à afficher.'); });
  it('is accessible', async () => { const el = await fixture<LyraCalendarViewer>(html`<lr-calendar-viewer></lr-calendar-viewer>`); await expect(el).to.be.accessible(); });
  it('is accessible with events listed', async () => { const { el, restore } = await loaded(TWO_EVENTS); try { expect(el.shadowRoot!.querySelectorAll('[part="event"]')).to.have.lengthOf(2); await expect(el).to.be.accessible(); } finally { restore(); } });
  it('uses the name property as the accessible name of the base region', async () => { const el = await fixture<LyraCalendarViewer>(html`<lr-calendar-viewer name="Team offsite.ics"></lr-calendar-viewer>`); expect(el.shadowRoot!.querySelector('[part="base"]')!.getAttribute('aria-label')).to.equal('Team offsite.ics'); });
  it('makes a host named by aria-label the region instead of copying the name to the shadow region', async () => {
    const el = await fixture<LyraCalendarViewer>(html`<lr-calendar-viewer aria-label="Holiday schedule"></lr-calendar-viewer>`);
    const base = el.shadowRoot!.querySelector('[part="base"]')!;
    expect(base.getAttribute('aria-label')).to.be.null;
    expect(base.getAttribute('role')).to.be.null;
    expect(el.getAttribute('aria-label')).to.equal('Holiday schedule');
    expect(viewerHostRole(el)).to.equal('region');
    el.removeAttribute('aria-label');
    await el.updateComplete;
    expect(viewerHostRole(el)).to.equal(null);
    expect(base.getAttribute('role')).to.equal('region');
    expect(base.getAttribute('aria-label')).to.equal('Calendar viewer');
  });
  it('treats a whitespace-only name as absent and uses the localized default', async () => {
    const el = await fixture<LyraCalendarViewer>(html`<lr-calendar-viewer name="   "></lr-calendar-viewer>`);
    expect(el.shadowRoot!.querySelector('[part="base"]')!.getAttribute('aria-label')).to.equal('Calendar viewer');
  });
  it('lets a host aria-label override the name property without creating a second owner', async () => { const el = await fixture<LyraCalendarViewer>(html`<lr-calendar-viewer name="Team offsite.ics" aria-label="Host label"></lr-calendar-viewer>`); const base = el.shadowRoot!.querySelector('[part="base"]')!; expect(base.getAttribute('aria-label')).to.be.null; expect(base.getAttribute('role')).to.be.null; });
  it('preserves an explicitly empty host aria-label ahead of name', async () => { const el = await fixture<LyraCalendarViewer>(html`<lr-calendar-viewer name="Team offsite.ics" aria-label=""></lr-calendar-viewer>`); const base = el.shadowRoot!.querySelector('[part="base"]')!; expect(base.hasAttribute('aria-label')).to.be.true; expect(base.getAttribute('aria-label')).to.equal(''); });
  it('falls back to the localized calendarViewerLabel default when neither name nor a host aria-label is set', async () => { const el = await fixture<LyraCalendarViewer>(html`<lr-calendar-viewer></lr-calendar-viewer>`); expect(el.shadowRoot!.querySelector('[part="base"]')!.getAttribute('aria-label')).to.equal('Calendar viewer'); });
  it('supports a .strings override for the calendarViewerLabel fallback', async () => { const el = await fixture<LyraCalendarViewer>(html`<lr-calendar-viewer .strings=${{ calendarViewerLabel: 'Visionneuse de calendrier' }}></lr-calendar-viewer>`); expect(el.shadowRoot!.querySelector('[part="base"]')!.getAttribute('aria-label')).to.equal('Visionneuse de calendrier'); });
  it('forwards document anchors/highlights and advertises its text contracts', async () => {
    const definition = getDefaultDocumentRendererRegistry().get('text/calendar')!;
    const loaded = await loadDocumentRenderer(definition);
    const highlights: LyraHighlight[] = [{ id: 'event', anchor: { kind: 'text-quote', quote: 'planning' } }];
    const anchor = { kind: 'fragment' as const, id: 'event' };
    const host = await fixture<HTMLElement>(html`<div>${loaded.render!({
      name: 'team.ics',
      mimeType: 'text/calendar',
      src: 'https://example.test/team.ics',
      anchor,
      highlights,
    })}</div>`);
    const rendered = host.querySelector('lr-calendar-viewer') as LyraCalendarViewer;
    expect(rendered.anchor).to.deep.equal(anchor);
    expect(rendered.anchor).not.to.equal(anchor);
    expect(Object.isFrozen(rendered.anchor)).to.be.true;
    expect(rendered.highlights).to.deep.equal(highlights);
    expect(definition.capabilities).to.deep.equal({
      anchors: ['text-quote', 'fragment'],
      search: true,
      textSelect: true,
    });
  });
});

it('validates maxHeight before assigning the base custom property', async () => {
  const el = await fixture<LyraCalendarViewer>(html`<lr-calendar-viewer></lr-calendar-viewer>`);
  el.maxHeight = '10rem;position:fixed';
  await el.updateComplete;
  const base = el.shadowRoot!.querySelector('[part="base"]') as HTMLElement;
  expect(base.style.position).to.equal('');
  expect(base.style.getPropertyValue('--lr-calendar-viewer-max-height')).to.equal('');
  el.maxHeight = 'calc(10rem + 2px)';
  await el.updateComplete;
  expect(base.style.getPropertyValue('--lr-calendar-viewer-max-height')).to.equal('calc(10rem + 2px)');
});

// -- Document-renderer registry entry ---------------------------------------

it('registers a text/calendar renderer whose matches() and render() behave as declared', async () => {
  const { getDefaultDocumentRendererRegistry } = await import('../document-viewer/registry.js');
  const def = getDefaultDocumentRendererRegistry().get('text/calendar');
  expect(def, 'importing the module registers the renderer').to.exist;
  expect(def!.matches!({ name: 'Sprint.ICS', mimeType: 'text/calendar', src: 'https://example.test/f' }), 'Sprint.ICS').to.be.true;
  expect(def!.matches!({ name: 'sprint.txt', mimeType: 'text/plain', src: 'https://example.test/f' }), 'sprint.txt').to.be.false;
  expect(def!.capabilities, 'capabilities are declared for host feature-detection').to.exist;

  const loaded = await loadDocumentRenderer(def!);
  const host = (await fixture(html`<div>${loaded.render!({
    name: 'Sprint.ICS', mimeType: 'text/calendar', src: 'https://example.test/f',
  })}</div>`)) as HTMLElement;
  expect(host.querySelector('lr-calendar-viewer'), 'render() produces the viewer element').to.exist;
});

it('isolates calendar fields from the surrounding direction', async () => {
  const { el, restore } = await loaded(SAMPLE_ICS);
  try {
    el.dir = 'rtl';
    for (const part of ['event-summary', 'event-location', 'event-description', 'event-time']) {
      const value = el.shadowRoot!.querySelector(`[part="${part}"] bdi`)!;
      expect(getComputedStyle(value).unicodeBidi, part).to.equal('isolate');
    }
  } finally { restore(); }
});

it('omits malformed peer text fields and preserves valid event text', async () => {
  const peer = (await import('ical.js')).default;
  const descriptor = Object.getOwnPropertyDescriptor(peer.Event.prototype, 'summary')!;
  Object.defineProperty(peer.Event.prototype, 'summary', { configurable: true, get: () => 42 });
  try {
    const { el, restore } = await loaded(SAMPLE_ICS);
    try {
      expect(el.shadowRoot!.querySelector('[part="event-summary"]')?.textContent).to.equal('(no title)');
      expect(el.shadowRoot!.querySelector('[part="event-location"]')?.textContent).to.equal('Room 204');
    } finally { restore(); }
  } finally { Object.defineProperty(peer.Event.prototype, 'summary', descriptor); }
});

it('rechecks the same document when max-events changes', async () => {
  const previous = window.fetch;
  window.fetch = () => Promise.resolve(new Response(TWO_EVENTS));
  try {
    const el = await fixture<LyraCalendarViewer>(html`<lr-calendar-viewer src="/c.ics"></lr-calendar-viewer>`);
    await waitUntil(() => el.shadowRoot!.querySelectorAll('[part="event"]').length === 2);
    el.setAttribute('max-events', '1');
    await waitUntil(() => el.shadowRoot!.querySelector('[part="error"]') !== null);
    el.removeAttribute('max-events');
    await waitUntil(() => el.shadowRoot!.querySelectorAll('[part="event"]').length === 2);
  } finally { window.fetch = previous; }
});

it('admits a document above the default on request and enforces the absolute maximum', async () => {
  const originalFetch = window.fetch;
  let count = 251;
  window.fetch = async () => new Response(['BEGIN:VCALENDAR', 'VERSION:2.0', ...Array.from({ length: count }, (_, i) => 'BEGIN:VEVENT\r\nUID:' + i + '\r\nDTSTART:20260714T140000Z\r\nSUMMARY:Meeting\r\nEND:VEVENT'), 'END:VCALENDAR'].join('\r\n'));
  try {
    const el = await fixture<LyraCalendarViewer>(html`<lr-calendar-viewer src="/directory"></lr-calendar-viewer>`);
    const error = () => el.shadowRoot!.querySelector('[part="error"]') !== null;
    await waitUntil(error);
    el.setAttribute('max-events', '251');
    await waitUntil(() => el.shadowRoot!.querySelectorAll('[part="event"]').length === 251, 'raised limit admits 251 records');
    count = 2501;
    // A changed limit reuses the loaded file; the longer one needs its own address.
    el.setAttribute('max-events', '99999');
    el.src = '/longer-directory';
    await waitUntil(error);
    expect(el.shadowRoot!.querySelectorAll('[part="event"]').length).to.equal(0);
  } finally { window.fetch = originalFetch; }
});
