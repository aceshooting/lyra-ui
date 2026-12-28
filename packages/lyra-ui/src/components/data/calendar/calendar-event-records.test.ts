import { expectLocaleFallback } from '../../../../test/expected-locale-fallbacks.js';
import { fixture, expect, html, oneEvent } from '@open-wc/testing';
import '../../lr-calendar.js';
import type { LyraCalendar } from '../../lr-calendar.js';

expectLocaleFallback('ar', ['calendarLabel', 'calendarNextMonth', 'calendarPreviousMonth']);

it('drops malformed or unnamed event rows while retaining valid neighboring events', async () => {
  const el = (await fixture(
    html`<lr-calendar view-date="2026-07-01"></lr-calendar>`,
  )) as LyraCalendar;
  el.events = [
    null,
    { id: 'missing-date', title: 'Missing date' },
    { id: 'blank-title', date: '2026-07-15', title: '   ' },
    { id: 'non-string-title', date: '2026-07-15', title: 42 },
    { id: 'kept', date: '2026-07-15', title: 'Standup' },
  ] as unknown as typeof el.events;

  await el.updateComplete;

  expect(el.shadowRoot!.querySelectorAll('[part~="day"]')).to.have.lengthOf(42);
  expect(el.shadowRoot!.querySelectorAll('[part~="event"]')).to.have.lengthOf(1);
  expect(el.shadowRoot!.querySelector('[part~="event"]')!.textContent).to.equal('Standup');
});

it('keeps rendering the month grid when every event row is malformed', async () => {
  const el = (await fixture(
    html`<lr-calendar view-date="2026-07-01"></lr-calendar>`,
  )) as LyraCalendar;
  el.events = [null, { id: 'missing-date', title: 'Standup' }] as unknown as typeof el.events;

  await el.updateComplete;

  expect(el.shadowRoot!.querySelectorAll('[part~="day"]')).to.have.lengthOf(42);
  expect(el.shadowRoot!.querySelectorAll('[part~="event"]')).to.have.lengthOf(0);
});

it('projects calendar event fields once from own data descriptors while retaining event identity', async () => {
  const target = {
    date: '2026-07-15',
    title: 'Safe event',
    color: 'rgb(12, 34, 56)',
    data: { opaque: true },
  };
  let descriptorReads = 0;
  const source = new Proxy(target, {
    get(): never {
      throw new Error('the event source must remain opaque after projection');
    },
    getOwnPropertyDescriptor(value, key): PropertyDescriptor | undefined {
      descriptorReads += 1;
      return Reflect.getOwnPropertyDescriptor(value, key);
    },
  });
  const unsafe = Object.defineProperty({}, 'date', {
    enumerable: true,
    get(): never {
      throw new Error('unsafe event accessor');
    },
  });
  const el = (await fixture(
    html`<lr-calendar view-date="2026-07-01"></lr-calendar>`,
  )) as LyraCalendar;

  el.events = [unsafe, source] as unknown as typeof el.events;
  await el.updateComplete;
  const marker = el.shadowRoot!.querySelector<HTMLButtonElement>('[part~="event"]')!;
  expect(marker.textContent?.trim()).to.equal('Safe event');
  expect(descriptorReads, 'only date, title, color, textColor and id are projected').to.equal(5);

  target.title = 'Mutated after assignment';
  el.value = '2026-07-15';
  await el.updateComplete;
  const retainedMarker = el.shadowRoot!.querySelector<HTMLButtonElement>('[part~="event"]')!;
  expect(retainedMarker.textContent?.trim()).to.equal('Safe event');

  const selected = oneEvent(el, 'lr-event-select');
  retainedMarker.click();
  expect((await selected).detail.event).to.equal(source);
});

it('omits a revoked event proxy while retaining a later valid event and its source identity', async () => {
  const { proxy: revoked, revoke } = Proxy.revocable(
    { date: '2026-07-15', title: 'Revoked event' },
    {},
  );
  revoke();
  const source = { date: '2026-07-15', title: 'Safe event' };
  const el = (await fixture(
    html`<lr-calendar view-date="2026-07-01"></lr-calendar>`,
  )) as LyraCalendar;

  el.events = [revoked, source] as unknown as typeof el.events;
  await el.updateComplete;

  const marker = el.shadowRoot!.querySelector<HTMLButtonElement>('[part~="event"]')!;
  expect(marker.textContent?.trim()).to.equal('Safe event');
  const selected = oneEvent(el, 'lr-event-select');
  marker.click();
  expect((await selected).detail.event).to.equal(source);
});

it('accepts finite number and branded Date event dates without invoking overridden Date methods', async () => {
  const guarded = new Date(2026, 6, 15);
  Object.defineProperty(guarded, 'getTime', {
    configurable: true,
    get(): never {
      throw new Error('calendar must use the native Date slot');
    },
  });
  const numeric = new Date(2026, 6, 16).getTime();
  const structural = { getTime: () => new Date(2026, 6, 17).getTime() };
  const el = (await fixture(
    html`<lr-calendar view-date="2026-07-01"></lr-calendar>`,
  )) as LyraCalendar;

  el.events = [
    { date: guarded, title: 'Branded date' },
    { date: numeric, title: 'Epoch number' },
    { date: structural, title: 'Structural impostor' },
  ] as unknown as typeof el.events;
  await el.updateComplete;

  expect(el.shadowRoot!.querySelectorAll('[part~="event"]')).to.have.lengthOf(2);
  expect(
    Array.from(el.shadowRoot!.querySelectorAll('[part~="event"]')).map((event) =>
      event.textContent?.trim(),
    ),
  ).to.deep.equal(['Branded date', 'Epoch number']);
});

it('applies a valid CalendarEvent.color as the event marker background', async () => {
  const el = (await fixture(html`<lr-calendar view-date="2026-07-01"></lr-calendar>`)) as LyraCalendar;
  el.events = [{ date: '2026-07-15', title: 'Safe', color: '#ff0000' }];
  await el.updateComplete;
  const marker = el.shadowRoot!.querySelector('[data-date="2026-07-15"] [part="event"]') as HTMLElement;
  expect(marker.style.backgroundColor).to.not.equal('');
});

it('preserves a colored event\'s computed foreground and background in agenda view', async () => {
  const event = { date: '2026-07-15', title: 'Color parity', color: 'rgb(12, 34, 56)' };
  const el = await fixture<LyraCalendar>(html`
    <lr-calendar view-date="2026-07-01" .events=${[event]}></lr-calendar>
  `);
  const monthEvent = el.shadowRoot!.querySelector('[part="event"]') as HTMLElement;
  const monthStyle = getComputedStyle(monthEvent);
  const expectedBackground = monthStyle.backgroundColor;
  const expectedForeground = monthStyle.color;

  el.view = 'agenda';
  await el.updateComplete;
  const agendaEvent = el.shadowRoot!.querySelector('[part="agenda-event"]') as HTMLElement;
  const agendaStyle = getComputedStyle(agendaEvent);
  expect(agendaStyle.backgroundColor).to.equal(expectedBackground);
  expect(agendaStyle.color).to.equal(expectedForeground);
});

it('does not let CalendarEvent.color inject extra CSS declarations via the event marker style attribute', async () => {
  const el = (await fixture(html`<lr-calendar view-date="2026-07-01"></lr-calendar>`)) as LyraCalendar;
  el.events = [{ date: '2026-07-15', title: 'Bad', color: 'red; position: fixed; top: 0px' }];
  await el.updateComplete;
  const marker = el.shadowRoot!.querySelector('[data-date="2026-07-15"] [part="event"]') as HTMLElement;
  expect(marker.style.position).to.equal('');
  expect(marker.style.top).to.equal('');
});

it('does not accept a non-color CSS value (e.g. url()) as an event marker background', async () => {
  const el = (await fixture(html`<lr-calendar view-date="2026-07-01"></lr-calendar>`)) as LyraCalendar;
  el.events = [{ date: '2026-07-15', title: 'Bad', color: 'url(https://attacker.example/beacon.gif)' }];
  await el.updateComplete;
  const marker = el.shadowRoot!.querySelector('[data-date="2026-07-15"] [part="event"]') as HTMLElement;
  expect(marker.style.backgroundColor).to.equal('');
});

it('renders every event for a day in its cell, in order, and none in event-free cells', async () => {
  const el = (await fixture(html`<lr-calendar view-date="2026-07-01"></lr-calendar>`)) as LyraCalendar;
  el.events = [
    { date: '2026-07-15', title: 'A' },
    { date: '2026-07-20', title: 'C' },
    { date: '2026-07-15', title: 'B' },
  ];
  await el.updateComplete;
  const markers = [...el.shadowRoot!.querySelectorAll('[data-date="2026-07-15"] [part="event"]')];
  expect(markers.map((marker) => marker.textContent!.trim())).to.deep.equal(['A', 'B']);
  expect(el.shadowRoot!.querySelectorAll('[data-date="2026-07-20"] [part="event"]')).to.have.length(1);
  expect(el.shadowRoot!.querySelectorAll('[data-date="2026-07-16"] [part="event"]')).to.have.length(0);
});

it('renders the month grid instead of throwing when an event row is missing its date', async () => {
  // Regression: `bucketEventsByDate()`/the agenda filter dereferenced `event.date`
  // unguarded, so a row shaped like an API partial (no `date` yet) threw from
  // render() and left the whole grid -- not just the bad event -- unrendered.
  const el = (await fixture(html`<lr-calendar></lr-calendar>`)) as LyraCalendar;
  (el as unknown as { events: unknown }).events = [{ id: 'a', title: 'Standup' }];
  await el.updateComplete;
  expect(el.shadowRoot!.querySelectorAll('[part~="day"]')).to.have.length(42);
});

it('renders the month grid instead of throwing when an event row is null', async () => {
  const el = (await fixture(html`<lr-calendar></lr-calendar>`)) as LyraCalendar;
  (el as unknown as { events: unknown }).events = [null];
  await el.updateComplete;
  expect(el.shadowRoot!.querySelectorAll('[part~="day"]')).to.have.length(42);
});

it('still renders a well-formed event, by reference, alongside a malformed one', async () => {
  const el = (await fixture(html`<lr-calendar view-date="2026-07-01"></lr-calendar>`)) as LyraCalendar;
  const good = { date: '2026-07-15', title: 'Standup' };
  (el as unknown as { events: unknown }).events = [good, { id: 'bad', title: 'No date' }];
  await el.updateComplete;
  const markers = el.shadowRoot!.querySelectorAll('[part~="event"]');
  expect(markers).to.have.length(1);
  expect(markers[0]!.textContent!.trim()).to.equal('Standup');
  const selected = oneEvent(el, 'lr-event-select');
  (markers[0] as HTMLButtonElement).click();
  expect((await selected).detail.event).to.equal(good);
});

describe('lr-calendar render cap', () => {
  it('caps rendered event buttons at 4 per day cell and shows a localized "+N more" notice', async () => {
    const manyEventsOneDay = Array.from({ length: 10 }, (_unused, index) => ({
      id: `e-${index}`,
      date: '2026-07-15',
      title: `Event ${index}`,
    }));
    const el = (await fixture(
      html`<lr-calendar view-date="2026-07-01" .events=${manyEventsOneDay}></lr-calendar>`,
    )) as LyraCalendar;
    const day = el.shadowRoot!.querySelector('[data-date="2026-07-15"]')!;
    expect(
      day.querySelectorAll('[part="event"]').length,
      'the day-cell event projection stays capped',
    ).to.equal(4);
    const limit = day.querySelector('[part="event-limit"]');
    expect(limit, 'a localized "+N more" notice is shown').to.exist;
    expect(limit!.textContent).to.contain('6');
  });

  it('renders no per-day-cell overflow notice at or under the per-cell render cap', async () => {
    const el = (await fixture(
      html`<lr-calendar
        view-date="2026-07-01"
        .events=${[{ id: 'e1', date: '2026-07-15', title: 'Standup' }]}
      ></lr-calendar>`,
    )) as LyraCalendar;
    expect(el.shadowRoot!.querySelector('[part="event-limit"]') === null).to.equal(true);
  });

  it('caps rendered agenda events at 500 and shows a localized "+N more" notice', async () => {
    const manyEvents = Array.from({ length: 520 }, (_unused, index) => ({
      id: `e-${index}`,
      date: `2026-07-${String((index % 28) + 1).padStart(2, '0')}`,
      title: `Event ${index}`,
    }));
    const el = (await fixture(
      html`<lr-calendar view="agenda" view-date="2026-07-01" .events=${manyEvents}></lr-calendar>`,
    )) as LyraCalendar;
    expect(
      el.shadowRoot!.querySelectorAll('[part="agenda-event"]').length,
      'the agenda projection stays capped',
    ).to.equal(500);
    const limit = el.shadowRoot!.querySelector('[part="agenda-limit"]');
    expect(limit, 'a localized "+N more" notice is shown').to.exist;
    expect(limit!.textContent).to.contain('20');
  });

  it('renders no agenda overflow notice at or under the agenda render cap', async () => {
    const el = (await fixture(
      html`<lr-calendar
        view="agenda"
        view-date="2026-07-01"
        .events=${[{ id: 'e1', date: '2026-07-15', title: 'Standup' }]}
      ></lr-calendar>`,
    )) as LyraCalendar;
    expect(el.shadowRoot!.querySelector('[part="agenda-limit"]') === null).to.equal(true);
  });
});

it('handles non-array events inputs safely across month, agenda, and year views', async () => {
  const el = await fixture<LyraCalendar>(html`<lr-calendar view-date="2026-07-01"></lr-calendar>`);
  const root = el.shadowRoot!;
  for (const view of ['month', 'agenda', 'year'] as const) {
    el.view = view;
    for (const invalid of [null, undefined, 42, 'abc']) {
      el.events = invalid as unknown as typeof el.events;
      await el.updateComplete;
      if (view === 'month') {
        expect(root.querySelectorAll('[part~="day"]').length).to.equal(42);
        expect(root.querySelectorAll('[part="event"]').length).to.equal(0);
      } else if (view === 'agenda') {
        expect(root.querySelectorAll('[part="agenda-event"]').length).to.equal(0);
        expect(root.querySelector('[part="empty"]')?.textContent?.trim()).to.equal('No events this month.');
      } else {
        expect(root.querySelectorAll('[part="year-month"]').length).to.equal(12);
        expect(root.querySelectorAll('[part="year-event-count"]').length).to.equal(0);
      }
    }
  }
  el.view = 'month';
  el.events = [{ date: '2026-07-15', title: 'Recovered' }];
  await el.updateComplete;
  expect(root.querySelectorAll('[part="event"]').length).to.equal(1);
  expect(root.querySelector('[part="event"]')?.textContent?.trim()).to.equal('Recovered');
});

describe('calendar activation while new data waits for its render', () => {
  const eventA = { date: '2026-07-15', title: 'A' };
  const eventB = { date: '2026-07-15', title: 'B' };
  for (const [view, part] of [['month', 'event'], ['agenda', 'agenda-event']] as const) {
    for (const when of ['before the click', 'in a capturing click listener'] as const) {
      it(`selects the ${view} event on screen when events change ${when}`, async () => {
        const el = await fixture<LyraCalendar>(html`<lr-calendar view=${view} view-date="2026-07-01" .events=${[eventA]}></lr-calendar>`);
        const marker = el.shadowRoot!.querySelector<HTMLElement>(`[part="${part}"]`)!;
        const titles: string[] = [];
        el.addEventListener('lr-event-select', (event) => titles.push(event.detail.event.title));
        const replace = (): void => { el.events = [eventB]; };
        if (when === 'before the click') replace();
        else el.addEventListener('click', replace, { capture: true, once: true });
        marker.click();
        expect(titles).to.deep.equal(['A']);
        await el.updateComplete;
        el.shadowRoot!.querySelector<HTMLElement>(`[part="${part}"]`)!.click();
        expect(titles).to.deep.equal(['A', 'B']);
      });
    }
  }

  it('selects the agenda event on screen while another month is pending', async () => {
    const el = await fixture<LyraCalendar>(html`<lr-calendar view="agenda" view-date="2026-07-01"
      .events=${[eventA, { date: '2026-08-02', title: 'August' }]}></lr-calendar>`);
    const titles: string[] = [];
    el.addEventListener('lr-event-select', (event) => titles.push(event.detail.event.title));
    el.viewDate = '2026-08-01';
    el.shadowRoot!.querySelector<HTMLElement>('[part="agenda-event"]')!.click();
    expect(titles).to.deep.equal(['A']);
  });

  it('opens the month of the year on screen while another year is pending', async () => {
    const el = await fixture<LyraCalendar>(html`<lr-calendar view="year" view-date="2026-07-01"></lr-calendar>`);
    const months: string[] = [];
    el.addEventListener('lr-month-select', (event) => months.push(event.detail.viewDate));
    el.viewDate = '2027-07-01';
    el.shadowRoot!.querySelector<HTMLElement>('[part="month-select"][data-month-index="2"]')!.click();
    expect(months).to.deep.equal(['2026-03-01']);
  });
});
