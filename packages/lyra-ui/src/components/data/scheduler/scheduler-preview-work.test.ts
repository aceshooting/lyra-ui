import { expect, fixture, html, waitUntil } from '@open-wc/testing';
import { sendKeys } from '@web/test-runner-commands';
import { focusByKeyboard } from '../../../../test/wtr-focus.js';
import type { SchedulerItem, SchedulerPreview } from './scheduler-model.js';
import type { LyraScheduler, SchedulerEvent } from './scheduler.class.js';
import '../../lr-scheduler.js';

const DAY = 86_400_000;
const NOON = Date.UTC(2026, 2, 11, 12);
const event = (id: string, start: number): SchedulerEvent => ({ id, title: id, date: start, end: start + 1_800_000 });
interface Internals {
  readonly items: SchedulerItem[];
  preview?: SchedulerPreview;
  offsetMemo?: { zone: string; read: (instant: number) => number };
}
const internals = (el: LyraScheduler) => el as unknown as Internals;
const buttons = (el: LyraScheduler) => [...el.shadowRoot!.querySelectorAll<HTMLElement>('[data-event-key]')];
const keys = (el: LyraScheduler) => buttons(el).map((button) => button.dataset['eventKey']!.slice(3));

async function mount(events: SchedulerEvent[]): Promise<LyraScheduler> {
  const el = await fixture<LyraScheduler>(html`<lr-scheduler editable view="day" time-zone="UTC" view-date="2026-03-11"
    style="inline-size: 40rem" .events=${events}></lr-scheduler>`);
  await el.updateComplete;
  return el;
}

/** Previews `id` at the wall time `start`. */
async function preview(el: LyraScheduler, id: string, start: number): Promise<void> {
  const item = internals(el).items.find((candidate) => candidate.key === `id:${id}`)!;
  internals(el).preview = { kind: 'move', item, allDay: false, start, end: start + 1_800_000 } as SchedulerPreview;
  await el.updateComplete;
}

describe('<lr-scheduler> previews', () => {
  it('reads no time of an unchanged event for the next step of a picked-up one', async () => {
    const others = 1_000;
    const el = await mount([event('noon', NOON), ...Array.from({ length: others }, (_, index) => event(`other${index}`, NOON + (index % 50 + 1) * DAY))]);
    let reads = 0;
    internals(el).offsetMemo = { zone: 'UTC', read: () => { reads += 1; return 0; } };
    const button = () => buttons(el)[0]!;
    await focusByKeyboard(button());
    await sendKeys({ press: 'Space' });
    await waitUntil(() => button().dataset['preview'] === 'true');
    await el.updateComplete;
    const top = button().getBoundingClientRect().top;
    reads = 0;
    await sendKeys({ press: 'ArrowDown' });
    await el.updateComplete;
    expect(button().getBoundingClientRect().top).to.be.greaterThan(top);
    expect(reads, `${reads} reads`).to.be.lessThan(others / 2);
  });

  it('shows an event that moves into the visible day in its place, and leaves out one that moves away', async () => {
    const el = await mount([event('late', NOON + 7_200_000), event('tie', NOON), event('noon', NOON), event('away', NOON + DAY)]);
    expect(keys(el)).to.deep.equal(['tie', 'noon', 'late']);
    await preview(el, 'away', NOON + 3_600_000);
    expect(keys(el)).to.deep.equal(['tie', 'noon', 'away', 'late']);
    expect(buttons(el).map((button) => button.dataset['preview'] === 'true')).to.deep.equal([false, false, true, false]);
    await preview(el, 'away', NOON);
    expect(keys(el), 'a tie keeps the order of the data').to.deep.equal(['tie', 'noon', 'away', 'late']);
    await preview(el, 'tie', NOON + DAY);
    expect(keys(el)).to.deep.equal(['noon', 'late']);
    await preview(el, 'tie', NOON);
    expect(keys(el)).to.deep.equal(['tie', 'noon', 'late']);
    internals(el).preview = undefined;
    await el.updateComplete;
    expect(keys(el)).to.deep.equal(['tie', 'noon', 'late']);
  });

  it('follows new hours, a new day and new data while an event is moved', async () => {
    const el = await mount([event('noon', NOON), event('evening', NOON + 21_600_000), event('next', NOON + DAY)]);
    await preview(el, 'noon', NOON + 3_600_000);
    el.dayEndHour = 14;
    await el.updateComplete;
    expect(keys(el)).to.deep.equal(['noon']);
    internals(el).preview = undefined;
    el.viewDate = '2026-03-12';
    await el.updateComplete;
    expect(keys(el)).to.deep.equal(['next']);
    el.events = [event('new', NOON + DAY)];
    await el.updateComplete;
    expect(keys(el)).to.deep.equal(['new']);
  });

  it('keeps a moved event past the limit of drawn events', async () => {
    const el = await mount([...Array.from({ length: 505 }, (_, index) => event(`e${index}`, NOON - 3_600_000)), event('away', NOON + DAY)]);
    expect(buttons(el)).to.have.length(500);
    await preview(el, 'away', NOON);
    expect(buttons(el)).to.have.length(501);
    expect(keys(el).at(-1)).to.equal('away');
    await preview(el, 'e0', NOON + 3_600_000);
    expect([buttons(el).length, keys(el)[0], keys(el).at(-1)]).to.deep.equal([501, 'e1', 'e0']);
  });
});
