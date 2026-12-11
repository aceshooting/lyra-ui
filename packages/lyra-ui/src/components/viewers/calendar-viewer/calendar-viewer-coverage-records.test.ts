import { expect, fixture, html, waitUntil } from '@open-wc/testing';
import '../../lr-calendar-viewer.js';
import type { LyraCalendarViewer } from '../../lr-calendar-viewer.js';
import type { LyraCalendarViewerEventRecord } from './calendar-viewer.class.js';
import { LyraResourceLimitError } from '../../../internal/resource-loader.js';

const summaries = (el: LyraCalendarViewer): string[] =>
  Array.from(el.shadowRoot!.querySelectorAll('[part="event-summary"]'), node => node.textContent ?? '');
const times = (el: LyraCalendarViewer): string[] =>
  Array.from(el.shadowRoot!.querySelectorAll('[part="event-time"]'), node => node.textContent ?? '');

async function withEvents(events: unknown): Promise<LyraCalendarViewer> {
  const el = await fixture<LyraCalendarViewer>(html`<lr-calendar-viewer .events=${events as LyraCalendarViewerEventRecord[]}></lr-calendar-viewer>`);
  await waitUntil(() => el.shadowRoot!.querySelector('[part="event"], [part="error"], .empty-note') !== null);
  return el;
}

describe('lr-calendar-viewer record edges', () => {
  it('treats an overlong date string and an impossible clock time as missing dates', async () => {
    const el = await withEvents([
      { title: 'Overlong', start: `2026-07-14T10:00:00Z${' '.repeat(60)}` },
      { title: 'Hour 25', start: '2026-07-14T25:61:00Z' },
      { title: 'Valid', start: '2026-07-14T10:00:00Z' },
    ]);
    expect(summaries(el)).to.deep.equal(['Overlong', 'Hour 25', 'Valid']);
    const single = new Intl.DateTimeFormat('en', { dateStyle: 'medium', timeStyle: 'short' }).format(new Date('2026-07-14T10:00:00Z'));
    expect(times(el)).to.deep.equal(['', '', single]);
  });

  it('rejects more events than the hard ceiling with the resource-limit state', async () => {
    const records = Array.from({ length: 2501 }, (_unused, index) => ({ title: `Event ${index}`, start: '2026-07-14' }));
    const el = await fixture<LyraCalendarViewer>(html`<lr-calendar-viewer></lr-calendar-viewer>`);
    const errors: unknown[] = [];
    el.addEventListener('lr-render-error', (event) => errors.push((event as CustomEvent<{ error: unknown }>).detail.error));
    el.events = records;
    await waitUntil(() => el.shadowRoot!.querySelector('[part="error"]') !== null, 'resource-limit error');
    expect(summaries(el)).to.deep.equal([]);
    expect(el.events).to.deep.equal([]);
    expect(errors.some((error) => error instanceof LyraResourceLimitError)).to.equal(true);
  });

  it('shows the error state for a non-array events value and recovers when given records', async () => {
    const el = await fixture<LyraCalendarViewer>(html`<lr-calendar-viewer></lr-calendar-viewer>`);
    Reflect.set(el, 'events', 'not a list');
    await waitUntil(() => el.shadowRoot!.querySelector('[part="error"]') !== null, 'invalid events error');
    expect(el.events).to.deep.equal([]);
    el.events = [{ title: 'Recovered', start: '2026-07-14' }];
    await waitUntil(() => summaries(el)[0] === 'Recovered');
  });

  it('ignores reassigning the same array and repeated clears', async () => {
    const records = [{ title: 'Kept', start: '2026-07-14' }];
    const el = await withEvents(records);
    const admitted = el.events;
    el.events = records;
    await el.updateComplete;
    expect(el.events === admitted).to.equal(true);
    expect(summaries(el)).to.deep.equal(['Kept']);
    el.events = null;
    await el.updateComplete;
    el.events = null;
    await el.updateComplete;
    expect(el.events).to.equal(null);
    expect(summaries(el)).to.deep.equal([]);
  });
});
