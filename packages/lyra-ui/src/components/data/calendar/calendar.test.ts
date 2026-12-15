import { expectLabelInName } from '../../../../test/reviewed-labels.js';
import { accessibleName } from '../../../../test/accessible-name.js';
import { expectLocaleFallback } from '../../../../test/expected-locale-fallbacks.js';
import { fixture, expect, html, oneEvent, waitUntil } from '@open-wc/testing';
import '../../lr-calendar.js';
import type { LyraCalendar } from '../../lr-calendar.js';
import { formatISO } from '../../../internal/calendar-core.js';
import { focusByKeyboard } from '../../../../test/wtr-focus.js';
import { sendKeys } from '@web/test-runner-commands';
import { hoverUntilMatched, resetMouse, sendMouse } from '../../../../test/wtr-mouse.js';
import { setForcedColors } from '../../../../test/wtr-media.js';

/**
 * Resolve a design token in the same scope `calendar.styles.ts` reads it from -- the calendar host,
 * where the palette's `:host` block declares it. A fixture (or assertion) that restates a token's
 * literal value is asserting the palette rather than the calendar, and breaks on every legitimate
 * regeneration of the OKLCH ramp.
 */
const readToken = (el: Element, name: string): string =>
  getComputedStyle(el).getPropertyValue(name).trim();

expectLocaleFallback('ar', ['calendarLabel', 'calendarNextMonth', 'calendarPreviousMonth']);

it('renders a month and emits date selections', async () => {
  const el = (await fixture(html`<lr-calendar view-date="2026-07-01"></lr-calendar>`)) as LyraCalendar;
  expect(el.shadowRoot!.querySelectorAll('[part="day"]')).to.have.length(42);
  const selected = oneEvent(el, 'lr-date-select');
  (el.shadowRoot!.querySelector('[data-date="2026-07-15"]') as HTMLElement).click();
  expect((await selected).detail.date).to.equal('2026-07-15');
});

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
  expect(descriptorReads, 'only date, title, color, and textColor are projected').to.equal(4);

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

it('keeps exactly one focusable day after navigating the view away from any anchor date', async () => {
  // Regression test: the roving tab stop was `focusedDate || value || today`
  // with no fallback -- a visible month containing none of those three
  // (e.g. three months forward from a fresh calendar with no selection and
  // no prior keyboard focus) left zero cells with tabindex="0", making the
  // whole grid keyboard-unreachable.
  const el = (await fixture(html`<lr-calendar></lr-calendar>`)) as LyraCalendar;
  await el.updateComplete;
  const next = el.shadowRoot!.querySelector('[part~="next-button"]') as HTMLButtonElement;
  for (let i = 0; i < 3; i++) {
    next.click();
    await el.updateComplete;
  }
  const focusable = el.shadowRoot!.querySelectorAll('[part="day"][tabindex="0"]');
  expect(focusable, 'expected exactly one focusable day after navigating three months forward').to.have.length(1);
  const now = new Date();
  const expectedFirstOfMonth = formatISO(new Date(now.getFullYear(), now.getMonth() + 3, 1));
  expect((focusable[0] as HTMLElement).dataset['date']).to.equal(expectedFirstOfMonth);
});

it('rolls the view to the next month when ArrowDown moves focus past the bottom of the 6-week grid', async () => {
  // Regression test: arrow-key navigation only advanced focusedDate, never
  // viewDate -- moving past the grid's last rendered row (August 9, the
  // trailing edge of the July grid: Jun 29 - Aug 9) left focusedDate
  // pointing at a date with no matching cell anywhere on screen, a
  // keyboard dead end.
  const el = (await fixture(html`<lr-calendar view-date="2026-07-01"></lr-calendar>`)) as LyraCalendar;
  await el.updateComplete;
  const aug7 = el.shadowRoot!.querySelector('[data-date="2026-08-07"]') as HTMLElement;
  aug7.focus();
  const reserved = new KeyboardEvent('keydown', {
    key: 'ArrowLeft', altKey: true, bubbles: true, cancelable: true,
  });
  aug7.dispatchEvent(reserved);
  await el.updateComplete;
  expect(reserved.defaultPrevented).to.equal(false);
  expect(el.shadowRoot!.activeElement === aug7).to.equal(true);

  aug7.dispatchEvent(new KeyboardEvent('keydown', { key: 'ArrowDown', bubbles: true, composed: true }));
  await el.updateComplete;

  const title = el.shadowRoot!.querySelector('[part="title"]')!.textContent!.toLowerCase();
  expect(title, 'expected the view to have rolled forward to August').to.contain('august');

  const focused = el.shadowRoot!.querySelector('[data-date="2026-08-14"]') as HTMLElement;
  expect((focused) != null, 'expected Aug 14 to be rendered once the view rolled to August').to.equal(true);
  expect(focused.getAttribute('tabindex')).to.equal('0');
  expect((el.shadowRoot!.activeElement) === (focused)).to.equal(true);
});

it('keeps focus on a control chosen by a month-change listener during keyboard navigation', async () => {
  const wrapper = await fixture<HTMLElement>(html`<div><lr-calendar view-date="2026-03-15"></lr-calendar><button>Results</button></div>`);
  const calendar = wrapper.querySelector<LyraCalendar>('lr-calendar')!;
  const outside = wrapper.querySelector('button')!;
  const day = calendar.shadowRoot!.querySelector<HTMLElement>('[data-date="2026-03-15"]')!;
  await focusByKeyboard(day);
  calendar.addEventListener('lr-month-change', () => outside.focus(), { once: true });
  day.dispatchEvent(new KeyboardEvent('keydown', { key: 'PageDown', bubbles: true, composed: true }));
  await calendar.updateComplete;
  expect(document.activeElement === outside).to.equal(true);
});

it('gives the previous/next month nav buttons the shared minimum hit area and matching chrome', async () => {
  const el = (await fixture(html`<lr-calendar view-date="2026-07-01"></lr-calendar>`)) as LyraCalendar;
  const previous = el.shadowRoot!.querySelector('button[part~="previous-button"]') as HTMLElement;
  const next = el.shadowRoot!.querySelector('button[part~="next-button"]') as HTMLElement;
  for (const button of [previous, next]) {
    expect(getComputedStyle(button).minInlineSize).to.equal('36px');
    expect(getComputedStyle(button).minBlockSize).to.equal('36px');
  }
  const previousStyle = getComputedStyle(previous);
  const nextStyle = getComputedStyle(next);
  expect(previousStyle.cursor, 'previous button must get the same pointer cursor as next').to.equal('pointer');
  expect(nextStyle.borderTopWidth).to.equal(previousStyle.borderTopWidth);
  expect(nextStyle.backgroundColor).to.equal(previousStyle.backgroundColor);
  expect(nextStyle.color).to.equal(previousStyle.color);
  expect(nextStyle.borderRadius).to.equal(previousStyle.borderRadius);
});

it('renders hover and keyboard focus-visible treatment on nav, day, and agenda-event buttons', async () => {
  const month = (await fixture(html`
    <lr-calendar data-lr-theme-scope
      view-date="2026-07-01"
      style="--lr-color-brand-quiet: rgb(1, 2, 3); --lr-focus-ring-width: 6px; --lr-focus-ring-color: rgb(4, 5, 6);"
    ></lr-calendar>
  `)) as LyraCalendar;
  const agenda = (await fixture(html`
    <lr-calendar data-lr-theme-scope
      view="agenda"
      view-date="2026-07-01"
      style="--lr-color-brand-quiet: rgb(1, 2, 3); --lr-focus-ring-width: 6px; --lr-focus-ring-color: rgb(4, 5, 6);"
      .events=${[{ id: 'standup', date: '2026-07-15', title: 'Standup' }]}
    ></lr-calendar>
  `)) as LyraCalendar;
  const targets = [
    month.shadowRoot!.querySelector<HTMLElement>('button[part~="nav"]')!,
    month.shadowRoot!.querySelector<HTMLElement>('[part="day"]')!,
    agenda.shadowRoot!.querySelector<HTMLElement>('[part="agenda-event"]')!,
  ];

  for (const target of targets) {
    target.scrollIntoView({ block: 'center' });
    const rect = target.getBoundingClientRect();
    const rest = getComputedStyle(target).backgroundColor;
    // An unselected day hovers with a neutral step, never the brand-quiet selected fill.
    const hovered = target.getAttribute('part') === 'day'
      ? (color: string) => color !== rest && color !== 'rgb(1, 2, 3)'
      : (color: string) => color === 'rgb(1, 2, 3)';
    try {
      await sendMouse({
        type: 'move',
        position: [Math.round(rect.left + rect.width / 2), Math.round(rect.top + rect.height / 2)],
      });
      await waitUntil(
        () => hovered(getComputedStyle(target).backgroundColor),
        `${target.getAttribute('part')} never painted its hover feedback`,
      );
    } finally {
      await resetMouse();
    }

    await sendKeys({ press: 'Tab' });
    target.focus();
    await waitUntil(() => {
      const computed = getComputedStyle(target);
      return computed.outlineWidth === '6px' && computed.outlineColor === 'rgb(4, 5, 6)';
    }, `${target.getAttribute('part')} never painted its keyboard focus ring`);
  }
});

it('keeps calendar nav, day, and agenda hover and active paint hooks independent', async () => {
  const month = (await fixture(html`
    <lr-calendar
      view-date="2026-07-01"
      style="
        --lr-calendar-nav-hover-bg: rgb(1, 2, 3);
        --lr-calendar-nav-active-bg: rgb(4, 5, 6);
        --lr-calendar-day-hover-bg: rgb(7, 8, 9);
        --lr-calendar-day-active-bg: rgb(10, 11, 12);
      "
    ></lr-calendar>
  `)) as LyraCalendar;
  const agenda = (await fixture(html`
    <lr-calendar
      view="agenda"
      view-date="2026-07-01"
      style="
        --lr-calendar-agenda-event-hover-bg: rgb(13, 14, 15);
        --lr-calendar-agenda-event-active-bg: rgb(16, 17, 18);
      "
      .events=${[{ date: '2026-07-15', title: 'Standup' }]}
    ></lr-calendar>
  `)) as LyraCalendar;
  const targets: Array<{
    target: HTMLElement;
    hover: string;
    active: string;
  }> = [
    {
      target: month.shadowRoot!.querySelector<HTMLElement>('button[part~="nav"]')!,
      hover: 'rgb(1, 2, 3)',
      active: 'rgb(4, 5, 6)',
    },
    {
      target: month.shadowRoot!.querySelector<HTMLElement>('[data-date="2026-07-15"]')!,
      hover: 'rgb(7, 8, 9)',
      active: 'rgb(10, 11, 12)',
    },
    {
      target: agenda.shadowRoot!.querySelector<HTMLElement>('[part="agenda-event"]')!,
      hover: 'rgb(13, 14, 15)',
      active: 'rgb(16, 17, 18)',
    },
  ];

  for (const { target, hover, active } of targets) {
    try {
      await hoverUntilMatched(
        target,
        `${target.getAttribute('part')} did not receive its hover pointer`,
      );
      await waitUntil(
        () => getComputedStyle(target).backgroundColor === hover,
        `${target.getAttribute('part')} did not apply its hover hook`,
      );
      await sendMouse({ type: 'down' });
      await waitUntil(
        () => getComputedStyle(target).backgroundColor === active,
        `${target.getAttribute('part')} did not apply its active hook`,
      );
    } finally {
      await sendMouse({ type: 'up' });
      await resetMouse();
    }
  }
});

it('inherits the calendar nav and day control font while its nav glyph stays one em', async () => {
  const el = (await fixture(html`
    <lr-calendar view-date="2026-07-01" style="font-size: 20px"></lr-calendar>
  `)) as LyraCalendar;
  const nav = el.shadowRoot!.querySelector<HTMLElement>('button[part~="nav"]')!;
  const day = el.shadowRoot!.querySelector<HTMLElement>('[part="day"]')!;
  const glyph = nav.querySelector<HTMLElement>('[part="nav-glyph"]')!;

  expect(getComputedStyle(nav).fontSize).to.equal('20px');
  expect(getComputedStyle(day).fontSize).to.equal('20px');
  expect(getComputedStyle(glyph).fontSize).to.equal('20px');
});

// Regression test: [part='day'][data-selected='true'] used to be declared AFTER the
// [part='day']:hover/:active rules, so at equal (0,2,0) specificity source order alone let the
// static selected fill always win -- hovering or pressing an already-selected day showed no
// feedback beyond that flat background. Overriding --lr-calendar-day-selected-bg to a value that
// can't coincide with either state rule's own token/color-mix output makes the masking provable
// through getComputedStyle instead of by accident.
it('shows hover and pressed feedback layered on top of an already-selected day, not masked by the static selected fill', async () => {
  const wrapper = (await fixture(html`
    <div style="--lr-calendar-day-selected-bg: rgb(9, 9, 9)">
      <lr-calendar view-date="2026-07-01" value="2026-07-15"></lr-calendar>
    </div>
  `)) as HTMLElement;
  const el = wrapper.querySelector('lr-calendar') as LyraCalendar;
  await el.updateComplete;
  const day = el.shadowRoot!.querySelector<HTMLElement>('[data-selected="true"]')!;
  day.scrollIntoView();
  const restingColor = getComputedStyle(day).backgroundColor;
  expect(
    restingColor,
    'sanity: the selected-bg cssprop must actually apply while resting',
  ).to.equal('rgb(9, 9, 9)');

  try {
    await hoverUntilMatched(day, 'selected calendar day is hovered');
    await waitUntil(
      () => getComputedStyle(day).backgroundColor !== restingColor,
      'a hovered selected day must show hover feedback, not just the static selected fill',
    );

    await sendMouse({ type: 'down' });
    await waitUntil(
      () => day.matches(':active') && getComputedStyle(day).backgroundColor !== restingColor,
      'a pressed selected day must show active feedback, not just the static selected fill',
    );
  } finally {
    await sendMouse({ type: 'up' });
    await resetMouse();
  }
});

it('renders the selected-day paint hook and falls back to brand quiet only when the hook is unset', async () => {
  const overriddenWrapper = (await fixture(html`
    <div data-lr-theme-scope style="--lr-calendar-day-selected-bg: rgb(1, 2, 3); --lr-theme-color-brand-fill-quiet: rgb(4, 5, 6)">
      <lr-calendar view-date="2026-07-01" value="2026-07-15"></lr-calendar>
    </div>
  `)) as HTMLElement;
  const overridden = overriddenWrapper.querySelector('lr-calendar') as LyraCalendar;
  await overridden.updateComplete;
  const overriddenSelected = overridden.shadowRoot!.querySelector<HTMLElement>('[data-selected="true"]')!;
  expect(getComputedStyle(overriddenSelected).backgroundColor).to.equal('rgb(1, 2, 3)');

  const fallbackWrapper = (await fixture(html`
    <div data-lr-theme-scope style="--lr-theme-color-brand-fill-quiet: rgb(4, 5, 6)">
      <lr-calendar view-date="2026-07-01" value="2026-07-15"></lr-calendar>
    </div>
  `)) as HTMLElement;
  const fallback = fallbackWrapper.querySelector('lr-calendar') as LyraCalendar;
  await fallback.updateComplete;
  const fallbackSelected = fallback.shadowRoot!.querySelector<HTMLElement>('[data-selected="true"]')!;
  expect(getComputedStyle(fallbackSelected).backgroundColor).to.equal('rgb(4, 5, 6)');
});

it('inherits independent selected, outside-month, and today paint hooks from a theme ancestor', async () => {
  const wrapper = (await fixture(html`
    <div
      style="
        --lr-calendar-day-selected-bg: rgb(1, 2, 3);
        --lr-calendar-day-outside-color: rgb(4, 5, 6);
        --lr-calendar-day-outside-bg: rgb(7, 8, 9);
      "
    >
      <lr-calendar view-date="2026-07-01" value="2026-07-15"></lr-calendar>
    </div>
  `)) as HTMLElement;
  const el = wrapper.querySelector('lr-calendar') as LyraCalendar;
  await el.updateComplete;
  const selected = el.shadowRoot!.querySelector<HTMLElement>('[data-selected="true"]')!;
  const outside = el.shadowRoot!.querySelector<HTMLElement>('[data-outside="true"]')!;
  expect(getComputedStyle(selected).backgroundColor).to.equal('rgb(1, 2, 3)');
  expect(getComputedStyle(outside).color).to.equal('rgb(4, 5, 6)');
  expect(getComputedStyle(outside).backgroundColor).to.equal('rgb(7, 8, 9)');

  const now = new Date();
  const currentMonth = `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, '0')}-01`;
  const todayWrapper = (await fixture(html`
    <div style="--lr-calendar-day-today-outline-color: rgb(10, 11, 12)">
      <lr-calendar .viewDate=${currentMonth}></lr-calendar>
    </div>
  `)) as HTMLElement;
  const todayCalendar = todayWrapper.querySelector('lr-calendar') as LyraCalendar;
  await todayCalendar.updateComplete;
  const today = todayCalendar.shadowRoot!.querySelector<HTMLElement>('[data-today="true"]')!;
  expect(getComputedStyle(today).outlineColor).to.equal('rgb(10, 11, 12)');
});

it('is accessible', async () => {
  const el = await fixture(html`<lr-calendar aria-label="Schedule"></lr-calendar>`);
  await expect(el).to.be.accessible({ ignoredRules: ['label-content-name-mismatch'] });
  await expectLabelInName(el, []);
});

// Regression: the today cell never got aria-current="date", so a screen reader user tabbing/
// arrowing through the grid heard every date announced identically with no "today" cue.
it('marks the today cell with aria-current="date" and no other cell', async () => {
  const el = (await fixture(html`<lr-calendar></lr-calendar>`)) as LyraCalendar;
  await el.updateComplete;
  const today = el.shadowRoot!.querySelector<HTMLElement>('[data-today="true"]')!;
  expect(today.getAttribute('aria-current')).to.equal('date');
  const others = [
    ...el.shadowRoot!.querySelectorAll<HTMLElement>('[part="day"]:not([data-today="true"])'),
  ];
  expect(others.every((day) => !day.hasAttribute('aria-current'))).to.equal(true);
});

it('is accessible with a populated month view (selection + multiple events per day)', async () => {
  const el = (await fixture(
    html`<lr-calendar aria-label="Schedule" view-date="2026-07-01" value="2026-07-15"></lr-calendar>`,
  )) as LyraCalendar;
  // A month-view event marker keeps `color: var(--lr-color-on-brand)` whatever background the
  // caller supplies, so the brand fill is the one background the palette actually guarantees a
  // readable foreground against -- resolve it live instead of restating a hex. (The literal that
  // used to sit here was the pre-8.0.0 brand blue; once the ramp moved --lr-color-on-brand off it,
  // axe measured 4.47:1 against a colour the calendar no longer has anything to do with.)
  const brand = readToken(el, '--lr-color-brand');
  expect(brand, 'expected --lr-color-brand to resolve on the calendar host').to.match(/^(#|rgb)/);
  el.events = [
    { date: '2026-07-15', title: 'Standup', color: brand },
    { date: '2026-07-15', title: 'Review' },
    { date: '2026-07-20', title: 'Deadline' },
  ];
  await el.updateComplete;
  await expect(el).to.be.accessible({ ignoredRules: ['label-content-name-mismatch'] });
  await expectLabelInName(el, []);
});

it('is accessible with a populated agenda view', async () => {
  const el = (await fixture(
    html`<lr-calendar aria-label="Schedule" view="agenda" view-date="2026-07-01"></lr-calendar>`,
  )) as LyraCalendar;
  // Same rule as the month-view case above: no palette literal in a fixture.
  el.events = [
    { date: '2026-07-15', title: 'Standup', color: readToken(el, '--lr-color-brand') },
    { date: '2026-07-20', title: 'Deadline' },
  ];
  await el.updateComplete;
  await expect(el).to.be.accessible({ ignoredRules: ['label-content-name-mismatch'] });
  await expectLabelInName(el, []);
});

// Regression: each day cell carried an aria-label holding only the full date, which overrode the
// visible day number, event titles and overflow notice it contains (axe label-content-name-mismatch,
// WCAG 2.5.3). The cell is now named from its content, the visible day number first.
it('names populated day cells from their visible content (label in name)', async () => {
  const el = await fixture<LyraCalendar>(html`<lr-calendar aria-label="Schedule" view-date="2026-10-01" locale="en-US"></lr-calendar>`);
  el.events = [
    { date: '2026-10-01', title: 'Standup' },
    { date: '2026-10-01', title: 'Review' },
    ...Array.from({ length: 6 }, (_, i) => ({ date: '2026-10-20', title: `Slot ${i + 1}` })),
  ];
  await el.updateComplete;
  await expect(el).to.be.accessible({ ignoredRules: ['label-content-name-mismatch'] });
  await expectLabelInName(el, []);
  const full = (day: number): string => new Intl.DateTimeFormat('en-US', { dateStyle: 'full' }).format(new Date(2026, 9, day));
  const cell = (date: string): HTMLElement => el.shadowRoot!.querySelector<HTMLElement>(`[data-date="${date}"]`)!;
  expect(accessibleName(cell('2026-10-01'))).to.equal(`1 ${full(1)} Standup Review`);
  // Unregistered English fallback for the overflow notice that now joins the name.
  expect(accessibleName(cell('2026-10-20'))).to.equal(`20 ${full(20)} Slot 1 Slot 2 Slot 3 Slot 4 +2 more`);
  expect(accessibleName(cell('2026-10-02'))).to.equal(`2 ${full(2)}`);
  el.strings = { calendarEventsOverflow: 'and {n} others' };
  await el.updateComplete;
  expect(accessibleName(cell('2026-10-20'))).to.equal(`20 ${full(20)} Slot 1 Slot 2 Slot 3 Slot 4 and 2 others`);
  // The grid keyboard model is unchanged: the cell itself stays the roving tab stop.
  await focusByKeyboard(cell('2026-10-01'));
  await sendKeys({ press: 'ArrowRight' });
  await el.updateComplete;
  expect((el.shadowRoot!.activeElement as HTMLElement).dataset['date']).to.equal('2026-10-02');
});

it('exposes month-grid day cells as gridcells with per-day selection state and a full-date accessible name', async () => {
  const el = (await fixture(
    html`<lr-calendar view-date="2026-07-01" value="2026-07-15" locale="en-US"></lr-calendar>`,
  )) as LyraCalendar;
  expect(el.shadowRoot!.querySelector('[part="grid"]')?.getAttribute('role')).to.equal('grid');
  expect(el.shadowRoot!.querySelector('[part="week"]')?.getAttribute('role')).to.equal('row');
  const selectedDay = el.shadowRoot!.querySelector('[data-date="2026-07-15"]') as HTMLElement;
  expect(selectedDay.getAttribute('role')).to.equal('gridcell');
  expect(selectedDay.getAttribute('aria-selected')).to.equal('true');
  expect(selectedDay.hasAttribute('aria-label')).to.equal(false);
  await expect(el).to.be.accessible();
  expect(accessibleName(selectedDay)).to.equal(
    `15 ${new Intl.DateTimeFormat('en-US', { dateStyle: 'full' }).format(new Date(2026, 6, 15))}`,
  );
  const unselectedDay = el.shadowRoot!.querySelector('[data-date="2026-07-16"]') as HTMLElement;
  expect(unselectedDay.getAttribute('aria-selected')).to.equal('false');
});

it('mirrors the previous/next chevron glyphs under RTL', async () => {
  const el = await fixture(html`<lr-calendar dir="rtl" view-date="2026-07-01"></lr-calendar>`);
  const glyph = el.shadowRoot!.querySelector('[part="nav-glyph"]') as HTMLElement;
  expect(getComputedStyle(glyph).transform).to.contain('matrix(-1');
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

// The regression this guards: the hover/press feedback used to be `filter: brightness()`, which
// multiplies every channel and therefore does NOTHING to a pure white (or pure black) chip -- and a
// plain `background:` swap could not replace it either, because CalendarEvent.color is written as an
// inline background-color and an inline declaration beats every stylesheet rule. Asserted through
// getComputedStyle on a really hovered/pressed chip, never against the stylesheet text.
it('shows a rendered hover and a stronger pressed overlay on a white event chip, without losing its fill', async () => {
  const el = (await fixture(html`<lr-calendar view-date="2026-07-01"></lr-calendar>`)) as LyraCalendar;
  el.events = [{ date: '2026-07-15', title: 'White', color: '#ffffff' }];
  await el.updateComplete;
  const chip = el.shadowRoot!.querySelector('[data-date="2026-07-15"] [part="event"]') as HTMLElement;
  chip.scrollIntoView();
  const restingImage = getComputedStyle(chip).backgroundImage;
  const restingColor = getComputedStyle(chip).backgroundColor;
  expect(restingImage).to.equal('none');
  try {
    await hoverUntilMatched(chip, 'event chip is hovered');
    await waitUntil(
      () => getComputedStyle(chip).backgroundImage !== 'none',
      'a hovered chip must paint an overlay',
    );
    const hoveredImage = getComputedStyle(chip).backgroundImage;
    await sendMouse({ type: 'down' });
    await waitUntil(
      () => chip.matches(':active') && getComputedStyle(chip).backgroundImage !== hoveredImage,
      'the pressed overlay must be stronger than the hovered one',
    );
    expect(
      getComputedStyle(chip).backgroundColor,
      "the consumer's own fill survives both states",
    ).to.equal(restingColor);
  } finally {
    await sendMouse({ type: 'up' });
    await resetMouse();
  }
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

it('renders month events as valid focusable controls that keyboard users can activate', async () => {
  const event = { date: '2026-07-15', title: 'Keyboard event' };
  const el = (await fixture(
    html`<lr-calendar view-date="2026-07-01" .events=${[event]}></lr-calendar>`,
  )) as LyraCalendar;
  const marker = el.shadowRoot!.querySelector('[data-date="2026-07-15"] [part="event"]') as HTMLButtonElement;
  expect(marker.localName).to.equal('button');
  expect((marker.closest('button')) === (marker)).to.equal(true);
  marker.focus();
  const selected = oneEvent(el, 'lr-event-select');
  marker.click();
  expect((await selected).detail.event).to.equal(event);
});

it('keeps month-event buttons at least 24px in both axes in a narrow allocation', async () => {
  const wrapper = await fixture(html`
    <div style="inline-size: 320px">
      <lr-calendar
        view-date="2026-07-01"
        .events=${[{ date: '2026-07-15', title: 'I' }]}
      ></lr-calendar>
    </div>
  `);
  const el = wrapper.querySelector('lr-calendar') as LyraCalendar;
  const marker = el.shadowRoot!.querySelector(
    '[data-date="2026-07-15"] [part="event"]',
  ) as HTMLButtonElement;
  const rect = marker.getBoundingClientRect();
  expect(rect.width).to.be.at.least(24);
  expect(rect.height).to.be.at.least(24);
});

it('contains long RTL month content in an exact 320px allocation', async () => {
  const wrapper = (await fixture(html`
    <div dir="rtl" style="inline-size: 320px; max-inline-size: 100%;">
      <lr-calendar
        aria-label="جدول الإصدارات والمراجعات الشهرية"
        view-date="2026-07-01"
        .events=${[
          { date: '2026-07-15', title: 'مراجعة تخطيط الإصدار لجميع مناطق النشر والإنتاج' },
          { date: '2026-07-22', title: 'release-approval-with-an-intentionally-unbroken-identifier' },
        ]}
      ></lr-calendar>
    </div>
  `)) as HTMLElement;
  const el = wrapper.querySelector('lr-calendar') as LyraCalendar;
  await el.updateComplete;
  const grid = el.shadowRoot!.querySelector<HTMLElement>('[part="grid"]')!;
  expect(wrapper.clientWidth).to.equal(320);
  expect(wrapper.scrollWidth).to.be.at.most(wrapper.clientWidth);
  expect(grid.scrollWidth).to.be.at.most(grid.clientWidth);
  expect(getComputedStyle(el).direction).to.equal('rtl');
});

it('locale-formats visible month day numbers and agenda dates', async () => {
  const event = { date: '2026-07-15', title: 'Localized date' };
  const month = (await fixture(
    html`<lr-calendar locale="ar" view-date="2026-07-01" .events=${[event]}></lr-calendar>`,
  )) as LyraCalendar;
  expect(
    month.shadowRoot!.querySelector('[data-date="2026-07-15"] [part="date"]')!.textContent,
  ).to.equal(new Intl.NumberFormat('ar').format(15));

  month.view = 'agenda';
  await month.updateComplete;
  const visibleDate = month.shadowRoot!.querySelector('[part="agenda-event"] strong')!.textContent;
  expect(visibleDate).to.equal(
    new Intl.DateTimeFormat('ar', { dateStyle: 'medium' }).format(new Date(2026, 6, 15)),
  );
  expect(visibleDate).to.not.equal('2026-07-15');
});

it('uses calendar-specific localized names for month navigation', async () => {
  const el = (await fixture(
    html`<lr-calendar
      .strings=${{
        calendarPreviousMonth: 'Earlier month',
        calendarNextMonth: 'Later month',
      }}
    ></lr-calendar>`,
  )) as LyraCalendar;
  const previous = el.shadowRoot!.querySelector('button[part~="previous-button"]') as HTMLButtonElement;
  const next = el.shadowRoot!.querySelector('button[part~="next-button"]') as HTMLButtonElement;
  expect(previous.getAttribute('aria-label')).to.equal('Earlier month');
  expect(next.getAttribute('aria-label')).to.equal('Later month');
});

it('exposes a stable navigation wrapper and purpose-specific parts on both direct buttons', async () => {
  const el = (await fixture(html`<lr-calendar></lr-calendar>`)) as LyraCalendar;
  const wrapper = el.shadowRoot!.querySelector('[part~="navigation"]') as HTMLElement;
  const previous = el.shadowRoot!.querySelector('button[part~="previous-button"]') as HTMLButtonElement;
  const next = el.shadowRoot!.querySelector('button[part~="next-button"]') as HTMLButtonElement;
  expect(wrapper.localName).to.equal('header');
  expect(previous.parentElement?.localName).to.equal('header');
  expect(next.parentElement?.localName).to.equal('header');
  expect(previous.getAttribute('part')?.split(/\s+/)).to.include('nav');
  expect(next.getAttribute('part')?.split(/\s+/)).to.include('nav');
});

it('normalizes a foreign view token to the month contract and reflected value', async () => {
  const el = (await fixture(html`<lr-calendar view="foreign"></lr-calendar>`)) as LyraCalendar;
  await el.updateComplete;
  expect(el.view).to.equal('month');
  expect(el.shadowRoot!.querySelectorAll('[part="day"]').length).to.equal(42);
  // The reflected surface must not keep advertising a branch runtime never uses.
  expect(el.getAttribute('view')).to.equal('month');
});

it('uses the normalized current month for agenda filtering when view-date is invalid', async () => {
  const now = new Date();
  const date = formatISO(new Date(now.getFullYear(), now.getMonth(), 15));
  const el = (await fixture(html`
    <lr-calendar view="agenda" view-date="not-a-date" .events=${[{ date, title: 'Current event' }]}></lr-calendar>
  `)) as LyraCalendar;
  expect(el.shadowRoot!.querySelectorAll('[part="agenda-event"]').length).to.equal(1);
  expect(el.shadowRoot!.querySelector('[part="agenda-event"]')?.textContent).to.contain('Current event');
});

it('uses an authored host aria-label as the internal section name instead of the generic default', async () => {
  const el = (await fixture(html`<lr-calendar aria-label="Product schedule"></lr-calendar>`)) as LyraCalendar;
  const section = el.shadowRoot!.querySelector('section')!;
  expect(el.getAttribute('aria-label')).to.equal('Product schedule');
  expect(section.getAttribute('aria-label')).to.equal('Product schedule');
});

it('uses a programmatic accessibleLabel as the internal section name', async () => {
  const el = (await fixture(html`<lr-calendar></lr-calendar>`)) as LyraCalendar;
  el.accessibleLabel = 'Programmatic schedule';
  await el.updateComplete;

  expect(el.hasAttribute('aria-label')).to.equal(false);
  expect(el.shadowRoot!.querySelector('section')!.getAttribute('aria-label')).to.equal(
    'Programmatic schedule',
  );
});

it('themes the title and date weights through the shared semibold token', async () => {
  const el = (await fixture(
    html`<lr-calendar view-date="2026-07-01" style="--lr-font-weight-semibold: 700"></lr-calendar>`,
  )) as LyraCalendar;
  const title = el.shadowRoot!.querySelector('[part="title"]') as HTMLElement;
  const date = el.shadowRoot!.querySelector('[part="date"]') as HTMLElement;
  expect(getComputedStyle(title).fontWeight).to.equal('700');
  expect(getComputedStyle(date).fontWeight).to.equal('700');
});

it('falls back to a sane first-day-of-week instead of producing Invalid Date for a non-numeric attribute', async () => {
  const el = (await fixture(
    html`<lr-calendar view-date="2026-07-01" first-day-of-week="not-a-number"></lr-calendar>`,
  )) as LyraCalendar;
  const days = [...el.shadowRoot!.querySelectorAll('[part="day"]')] as HTMLElement[];
  expect(days).to.have.length(42);
  expect(days.every((day) => /^\d{4}-\d{2}-\d{2}$/.test(day.dataset['date'] || ''))).to.be.true;
});

// Jan 1 2023 is a Sunday and Jan 2 2023 is a Monday -- fixed, well-known anchor dates used to
// name-check the localized weekday header independent of calendar-core's own internals.
const weekdayName = (locale: string, day: 'sun' | 'mon'): string =>
  new Intl.DateTimeFormat(locale, { weekday: 'short' }).format(
    day === 'sun' ? new Date(2023, 0, 1) : new Date(2023, 0, 2),
  );
const firstWeekdayHeader = (el: LyraCalendar): string | null =>
  el.shadowRoot!.querySelector('[part="weekday"]')!.textContent;

it('defaults firstDayOfWeek to "auto" when unset (regression: previously hardcoded to a fixed Monday start)', async () => {
  const el = (await fixture(html`<lr-calendar></lr-calendar>`)) as LyraCalendar;
  expect(el.firstDayOfWeek).to.equal('auto');
});

it('derives Sunday-first week alignment from a Sunday-first locale when first-day-of-week is unset', async () => {
  const el = (await fixture(
    html`<lr-calendar view-date="2026-07-01" locale="en-US"></lr-calendar>`,
  )) as LyraCalendar;
  expect(firstWeekdayHeader(el)).to.equal(weekdayName('en-US', 'sun'));
});

it('derives Monday-first week alignment from a Monday-first locale when first-day-of-week is unset', async () => {
  const el = (await fixture(
    html`<lr-calendar view-date="2026-07-01" locale="en-GB"></lr-calendar>`,
  )) as LyraCalendar;
  expect(firstWeekdayHeader(el)).to.equal(weekdayName('en-GB', 'mon'));
});

it('no longer treats a numeric-looking first-day-of-week attribute as a weekday index (removed back-compat form)', async () => {
  // en-GB derives a Monday-first week (see the "derives Monday-first" test above), and the
  // removed numeric contract also read "1" as the literal weekday index for Monday -- so both
  // the old numeric form and plain locale derivation would render Monday-first here. Only the
  // *current* behavior -- an unrecognized token falling back to the same plain Sunday default
  // as any other malformed string, exactly like `lr-date-picker`/`lr-date-input` -- renders
  // Sunday-first, which is what this asserts.
  const el = (await fixture(
    html`<lr-calendar view-date="2026-07-01" first-day-of-week="1" locale="en-GB"></lr-calendar>`,
  )) as LyraCalendar;
  expect(firstWeekdayHeader(el)).to.equal(weekdayName('en-GB', 'sun'));
});

it('accepts a string weekday name ("sun") for first-day-of-week, overriding an otherwise Monday-first locale', async () => {
  const el = (await fixture(
    html`<lr-calendar view-date="2026-07-01" first-day-of-week="sun" locale="en-GB"></lr-calendar>`,
  )) as LyraCalendar;
  expect(firstWeekdayHeader(el)).to.equal(weekdayName('en-GB', 'sun'));
});

it('narrows the day-cell floor inside a narrow container, resolving it through the shared 4rem size token', async () => {
  const wrapper = (await fixture(html`
    <div data-lr-theme-scope style="container-type: inline-size; inline-size: 300px; --lr-theme-size-4rem: 5rem">
      <lr-calendar view-date="2026-07-01"></lr-calendar>
    </div>
  `)) as HTMLElement;
  const el = wrapper.querySelector('lr-calendar') as LyraCalendar;
  await el.updateComplete;
  const day = el.shadowRoot!.querySelector('[part="day"]') as HTMLElement;
  expect(getComputedStyle(day).minBlockSize).to.equal('80px');
});

it("establishes its own inline-size containment, so the narrow @container query fires without a consumer having to declare container-type on some ancestor themselves", async () => {
  const wrapper = (await fixture(html`
    <div style="inline-size: 300px">
      <lr-calendar view-date="2026-07-01"></lr-calendar>
    </div>
  `)) as HTMLElement;
  const el = wrapper.querySelector('lr-calendar') as LyraCalendar;
  await el.updateComplete;
  expect(getComputedStyle(el).containerType).to.equal('inline-size');
  const day = el.shadowRoot!.querySelector('[part="day"]') as HTMLElement;
  expect(getComputedStyle(day).minBlockSize).to.equal('64px'); // var(--lr-size-4rem) narrow floor
});

it('keeps the narrow day-cell floor overridable through its own cssprop', async () => {
  const wrapper = (await fixture(html`
    <div style="container-type: inline-size; inline-size: 300px; --lr-calendar-day-min-block-size-narrow: 2rem">
      <lr-calendar view-date="2026-07-01"></lr-calendar>
    </div>
  `)) as HTMLElement;
  const el = wrapper.querySelector('lr-calendar') as LyraCalendar;
  await el.updateComplete;
  const day = el.shadowRoot!.querySelector('[part="day"]') as HTMLElement;
  expect(getComputedStyle(day).minBlockSize).to.equal('32px');
});

it('inherits the regular day-cell floor from a theme ancestor', async () => {
  const wrapper = await fixture(html`
    <div style="inline-size: 600px; --lr-calendar-day-min-block-size: 7rem">
      <lr-calendar view-date="2026-07-01"></lr-calendar>
    </div>
  `);
  const el = wrapper.querySelector('lr-calendar') as LyraCalendar;
  const day = el.shadowRoot!.querySelector('[part="day"]') as HTMLElement;
  expect(getComputedStyle(day).minBlockSize).to.equal('112px');
});

it('centers the chevron glyph in each icon-only month-nav button', async () => {
  // The same defect first reported on <lr-widget>'s view toggle: [part='nav'] carries the
  // min-inline-size hit-area floor, its content is a single chevron far narrower than that
  // floor, and the default justify-content (normal => flex-start) left the glyph hugging the
  // button's leading edge. Measured off the rendered boxes, not the stylesheet text.
  const el = (await fixture(html`<lr-calendar></lr-calendar>`)) as LyraCalendar;
  await el.updateComplete;
  const buttons = [
    ...el.shadowRoot!.querySelectorAll('button[part~="nav"]'),
  ] as HTMLElement[];
  expect(buttons.length, 'both a previous and a next button').to.equal(2);
  for (const button of buttons) {
    const glyph = button.querySelector('[part="nav-glyph"]') as HTMLElement;
    const box = button.getBoundingClientRect();
    const mark = glyph.getBoundingClientRect();
    expect(
      box.width,
      'the button must actually be floored wider than its glyph for this to test anything',
    ).to.be.greaterThan(mark.width + 2);
    const offset = Math.abs(mark.left + mark.width / 2 - (box.left + box.width / 2));
    expect(offset, `chevron is ${offset}px off the button's centre`).to.be.at.most(0.5);
  }
});

// Regression: [part='day'][data-outside='true'] used to be declared AFTER the [part='day']:hover
// and :active rules. All three are (0,2,0), so source order alone decided, and the static
// adjacent-month fill won -- every leading/trailing day in the 6x7 grid (up to a dozen cells, all
// of them clickable: the click handler calls selectDate for an outside cell exactly as it does for
// an in-month one) answered the pointer with nothing at all. Overriding the outside paint hook to a
// literal makes the masking provable through getComputedStyle instead of by coincidence.
it('shows hover and pressed feedback on an adjacent-month day, not just the flat outside-month fill', async () => {
  const wrapper = (await fixture(html`
    <div style="--lr-calendar-day-outside-bg: rgb(9, 9, 9)">
      <lr-calendar view-date="2026-07-01"></lr-calendar>
    </div>
  `)) as HTMLElement;
  const el = wrapper.querySelector('lr-calendar') as LyraCalendar;
  await el.updateComplete;
  const outside = el.shadowRoot!.querySelector<HTMLElement>('[part="day"][data-outside="true"]')!;
  outside.scrollIntoView({ block: 'center', inline: 'center' });
  const restingColor = getComputedStyle(outside).backgroundColor;
  expect(
    restingColor,
    'sanity: the outside-month paint hook must actually apply while resting',
  ).to.equal('rgb(9, 9, 9)');

  const rect = outside.getBoundingClientRect();
  try {
    await sendMouse({
      type: 'move',
      position: [Math.round(rect.left + rect.width / 2), Math.round(rect.top + rect.height / 2)],
    });
    await waitUntil(
      () => getComputedStyle(outside).backgroundColor !== restingColor,
      'a hovered adjacent-month day showed no hover feedback at all',
    );
    const hoveredColor = getComputedStyle(outside).backgroundColor;

    await sendMouse({ type: 'down' });
    await waitUntil(
      () => getComputedStyle(outside).backgroundColor !== hoveredColor,
      'a pressed adjacent-month day showed no active feedback beyond its hover fill',
    );
  } finally {
    await sendMouse({ type: 'up' });
    await resetMouse();
  }
});

// Same ordering defect, other end of it: the outside-month rule also out-ranked
// [part='day'][data-selected='true'], so picking an adjacent-month day (a supported interaction --
// the cell's own click handler selects it) left nothing on screen saying which day was chosen.
it('renders the selected fill on an adjacent-month day, not the outside-month fill', async () => {
  const wrapper = (await fixture(html`
    <div style="--lr-calendar-day-selected-bg: rgb(1, 2, 3); --lr-calendar-day-outside-bg: rgb(9, 9, 9)">
      <lr-calendar view-date="2026-07-01"></lr-calendar>
    </div>
  `)) as HTMLElement;
  const el = wrapper.querySelector('lr-calendar') as LyraCalendar;
  await el.updateComplete;
  const outsideDate = el
    .shadowRoot!.querySelector<HTMLElement>('[part="day"][data-outside="true"]')!
    .getAttribute('data-date')!;
  el.value = outsideDate;
  await el.updateComplete;
  const cell = el.shadowRoot!.querySelector<HTMLElement>(`[data-date="${outsideDate}"]`)!;
  expect(cell.getAttribute('data-outside'), 'sanity: still an adjacent-month cell').to.equal('true');
  expect(cell.getAttribute('data-selected'), 'sanity: and now the selected one').to.equal('true');
  // The day's background now eases over --lr-transition-fast instead of snapping, so a bare
  // synchronous read right after updateComplete can still show the pre-selection outside-fill --
  // poll for the settled selected colour instead.
  await waitUntil(
    () => getComputedStyle(cell).backgroundColor === 'rgb(1, 2, 3)',
    'a selected adjacent-month day must paint as selected',
  );
});

// Regression: [part='day'][data-today='true'] used to be declared AFTER [part='day']:focus-visible.
// Both are (0,2,0) and both declare `outline`/`outline-offset`, so the today decoration won and the
// focus ring never rendered on today's cell -- focused and unfocused were the same pixels. The two
// only differ once --lr-calendar-day-today-outline-color is moved off its --lr-color-brand default,
// which --lr-focus-ring-color also resolves to. Focus arrives by real Tab rather than .focus():
// Firefox declines :focus-visible for a programmatic focus with no keyboard interaction behind it,
// so a .focus()-driven version of this test silently proves nothing there.
it("renders the focus ring, not the today outline, on a focused today cell", async () => {
  const wrapper = (await fixture(html`
    <div style="--lr-calendar-day-today-outline-color: rgb(10, 11, 12)">
      <button type="button">before</button>
      <lr-calendar></lr-calendar>
    </div>
  `)) as HTMLElement;
  const el = wrapper.querySelector('lr-calendar') as LyraCalendar;
  await el.updateComplete;
  const today = el.shadowRoot!.querySelector<HTMLElement>('[part="day"][data-today="true"]')!;
  expect(
    getComputedStyle(today).outlineColor,
    'sanity: the today paint hook must apply while unfocused',
  ).to.equal('rgb(10, 11, 12)');

  (wrapper.querySelector('button') as HTMLElement).focus();
  // First Tab lands on the previous-month nav button, whose :focus-visible rule declares the very
  // same `outline` shorthand the day cell's does -- so it is the reference ring, read live rather
  // than restated as a literal.
  await sendKeys({ press: 'Tab' });
  const nav = el.shadowRoot!.activeElement as HTMLElement;
  const focusRing = getComputedStyle(nav).outlineColor;
  const focusRingWidth = getComputedStyle(nav).outlineWidth;
  expect(
    focusRing,
    'sanity: the focus ring and the today outline must be different colours here',
  ).to.not.equal('rgb(10, 11, 12)');

  let guard = 0;
  while (guard++ < 8 && el.shadowRoot!.activeElement !== today) await sendKeys({ press: 'Tab' });
  expect(el.shadowRoot!.activeElement === today, "Tab must reach today's cell").to.equal(true);
  expect(
    getComputedStyle(today).outlineColor,
    'a focused today cell must show the focus ring, not the static today outline',
  ).to.equal(focusRing);
  expect(getComputedStyle(today).outlineWidth).to.equal(focusRingWidth);

  // ...and the today decoration comes straight back once the roving focus moves off it.
  await sendKeys({ press: 'ArrowRight' });
  await waitUntil(
    () => el.shadowRoot!.activeElement !== today,
    'ArrowRight never moved the roving focus off today',
  );
  expect(getComputedStyle(today).outlineColor).to.equal('rgb(10, 11, 12)');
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

for (const { month, endpoint, edge, arrow, page, inward, nextMonth } of [
  { month: '0000-01-01', endpoint: '0000-01-01', edge: 'previous', arrow: 'ArrowLeft', page: 'PageUp', inward: 'next', nextMonth: '0000-02-01' },
  { month: '9999-12-01', endpoint: '9999-12-31', edge: 'next', arrow: 'ArrowRight', page: 'PageDown', inward: 'previous', nextMonth: '9999-11-01' },
]) {
  it(`keeps month and keyboard navigation within the ISO range at ${endpoint}`, async () => {
    const el = await fixture<LyraCalendar>(html`<lr-calendar lang="en" view-date=${month}></lr-calendar>`);
    const root = el.shadowRoot!;
    const edgeButton = root.querySelector<HTMLButtonElement>(`[part~="${edge}-button"]`)!;
    const inwardButton = root.querySelector<HTMLButtonElement>(`[part~="${inward}-button"]`)!;
    const viewChanges: string[] = [];
    const dates: string[] = [];
    el.addEventListener('lr-month-change', (event) => viewChanges.push(event.detail.viewDate));
    el.addEventListener('lr-date-select', (event) => dates.push(event.detail.date));

    expect(edgeButton.disabled).to.equal(true);
    expect(inwardButton.disabled).to.equal(false);
    edgeButton.click();
    const overflow = root.querySelector<HTMLElement>('[role="gridcell"][aria-disabled="true"]')!;
    expect(overflow.hasAttribute('data-date')).to.equal(false);
    expect(overflow.getAttribute('aria-selected')).to.equal('false');
    expect(overflow.tabIndex).to.equal(-1);
    overflow.click();
    expect(dates).to.deep.equal([]);

    const day = root.querySelector<HTMLElement>(`[data-date="${endpoint}"]`)!;
    await focusByKeyboard(day);
    for (const key of [arrow, page]) {
      day.dispatchEvent(new KeyboardEvent('keydown', { key, bubbles: true, cancelable: true }));
      await el.updateComplete;
      expect(root.activeElement?.getAttribute('data-date')).to.equal(endpoint);
    }
    expect(el.viewDate).to.equal(month);
    expect(el.value).to.equal('');
    expect(viewChanges).to.deep.equal([]);
    day.click();
    expect(dates).to.deep.equal([endpoint]);
    inwardButton.click();
    await el.updateComplete;
    expect(viewChanges).to.deep.equal([nextMonth]);
  });
}

it('keeps localized month, accessible dates, agenda dates and selected ISO values Gregorian', async () => {
  const locale = 'en-US-u-ca-persian';
  const el = await fixture<LyraCalendar>(html`<lr-calendar
    lang=${locale} view-date="2026-03-01" .events=${[{ date: '2026-03-31', title: 'Deadline' }]}
  ></lr-calendar>`);
  const root = el.shadowRoot!;
  const last = root.querySelector<HTMLElement>('[data-date="2026-03-31"]')!;
  const date = new Date(2026, 2, 31);
  const month = new Intl.DateTimeFormat(locale, { calendar: 'gregory', month: 'long', year: 'numeric' });
  const full = new Intl.DateTimeFormat(locale, { calendar: 'gregory', dateStyle: 'full' });
  const medium = new Intl.DateTimeFormat(locale, { calendar: 'gregory', dateStyle: 'medium' });
  expect(root.querySelector('[part="title"]')?.textContent).to.equal(month.format(date));
  expect(last.querySelector('[part="date"]')?.textContent).to.equal('31');
  expect(last.querySelector('.sr-only')?.textContent).to.equal(full.format(date));
  const selected = oneEvent(el, 'lr-date-select');
  last.querySelector<HTMLElement>('[part="date"]')!.click();
  expect((await selected).detail.date).to.equal('2026-03-31');
  el.view = 'agenda';
  await el.updateComplete;
  expect(root.querySelector('[part="agenda-event"] strong')?.textContent).to.equal(medium.format(date));
});

describe('.strings overrides (every localize() key)', () => {
  // Every key `<lr-calendar>` localizes, each proven to reach the rendered DOM through a `.strings`
  // override. Markers are distinctive (not the production English) so a dropped override fails.
  const strings = {
    calendarLabel: 'LABEL-MARKER',
    calendarPreviousMonth: 'PREV-MARKER',
    calendarNextMonth: 'NEXT-MARKER',
    calendarEmpty: 'EMPTY-MARKER',
    calendarEventsOverflow: 'OVERFLOW-MARKER n={n}',
    calendarInputLimit: 'LIMIT-MARKER {count}/{total}',
  };
  const text = (root: ShadowRoot, selector: string) => root.querySelector(selector)?.textContent?.trim() ?? '';

  it('routes the grid chrome, day overflow and input limit keys to the DOM', async () => {
    const { expectDevWarning } = await import('../../../../test/expected-dev-warnings.js');
    expectDevWarning('lyra-collection-truncated:lr-calendar:events');
    const events = Array.from({ length: 10_001 }, (_, i) => ({ date: '2026-07-15', title: `E${i}` }));
    const el = await fixture<LyraCalendar>(html`<lr-calendar view-date="2026-07-01" .strings=${strings} .events=${events}></lr-calendar>`);
    const root = el.shadowRoot!;
    expect(root.querySelector('section')?.getAttribute('aria-label')).to.equal('LABEL-MARKER');
    expect(root.querySelector('[part~="previous-button"]')?.getAttribute('aria-label')).to.equal('PREV-MARKER');
    expect(root.querySelector('[part~="next-button"]')?.getAttribute('aria-label')).to.equal('NEXT-MARKER');
    expect(text(root, '[part="limit"]')).to.match(/^LIMIT-MARKER \S+\/\S+$/);
    expect(text(root, '[data-date="2026-07-15"] [part="event-limit"]')).to.match(/^OVERFLOW-MARKER n=\S+$/);
    el.view = 'agenda';
    await el.updateComplete;
    expect(text(root, '[part="agenda-limit"]')).to.match(/^OVERFLOW-MARKER n=\S+$/);
  });

  it('routes calendarEmpty to the empty agenda', async () => {
    const el = await fixture<LyraCalendar>(html`<lr-calendar view="agenda" view-date="2026-07-01" .strings=${strings}></lr-calendar>`);
    expect(text(el.shadowRoot!, '[part="empty"]')).to.equal('EMPTY-MARKER');
  });
});

it('isolates caller event titles in RTL month and agenda views', async () => {
  const events = [{ id: 'a', date: '2026-07-15', title: 'v2 - (draft)' }];
  const month = (await fixture(html`<lr-calendar dir="rtl" view-date="2026-07-01" .events=${events}></lr-calendar>`)) as LyraCalendar;
  const agenda = (await fixture(html`<lr-calendar dir="rtl" view="agenda" view-date="2026-07-01" .events=${events}></lr-calendar>`)) as LyraCalendar;
  const isolated = (el: LyraCalendar, part: string): string | null => {
    const node = el.shadowRoot!.querySelector(`[part="${part}"] > bdi`);
    return node ? `${node.getAttribute('dir')}:${node.textContent}` : null;
  };
  expect(isolated(month, 'event')).to.equal('auto:v2 - (draft)');
  expect(isolated(agenda, 'agenda-event')).to.equal('auto:v2 - (draft)');
});

it('centers the month title without navigation and follows external view dates', async () => {
  const el = await fixture<LyraCalendar>(html`<lr-calendar without-navigation lang="en" view-date="2026-07-01"></lr-calendar>`);
  const root = el.shadowRoot!;
  let changes = 0;
  el.addEventListener('lr-month-change', () => changes++);
  for (const view of ['month', 'agenda'] as const) {
    el.view = view;
    for (const dir of ['ltr', 'rtl']) {
      el.dir = dir;
      el.style.width = dir === 'rtl' ? '320px' : '600px';
      await el.updateComplete;
      expect(root.querySelectorAll('[part~="nav"]').length).to.equal(0);
      const title = root.querySelector('[part="title"]')!.getBoundingClientRect();
      const header = root.querySelector('header')!.getBoundingClientRect();
      expect(title.left + title.width / 2).to.be.closeTo(header.left + header.width / 2, 1);
    }
  }
  el.viewDate = '2026-09-01';
  await el.updateComplete;
  expect(root.querySelector('[part="title"]')!.textContent).to.equal('September 2026');
  expect(changes).to.equal(0);
});

it('moves focus from a removed navigation button to the title and restores the default controls', async () => {
  const el = await fixture<LyraCalendar>(html`<lr-calendar view-date="2026-07-01"></lr-calendar>`);
  const root = el.shadowRoot!;
  expect(root.querySelectorAll('[part~="nav"]').length).to.equal(2);
  await focusByKeyboard(root.querySelector<HTMLElement>('[part~="next-button"]')!);
  el.withoutNavigation = true;
  await el.updateComplete;
  expect(root.activeElement?.getAttribute('part')).to.equal('title');
  await sendKeys({ press: 'Tab' });
  expect(root.activeElement?.getAttribute('role')).to.equal('gridcell');
  el.withoutNavigation = false;
  await el.updateComplete;
  expect(root.querySelectorAll('[part~="nav"]').length).to.equal(2);
  expect(root.activeElement?.getAttribute('role')).to.equal('gridcell');
});

it('reports adjacent months to the external control while its navigation buttons are absent', async () => {
  const el = await fixture<LyraCalendar>(html`
    <lr-calendar without-navigation dir="rtl" view-date="2026-07-01"></lr-calendar>
  `);
  const root = el.shadowRoot!;
  await focusByKeyboard(root.querySelector<HTMLElement>('[data-date="2026-08-07"]')!);
  const changed = oneEvent(el, 'lr-month-change');
  await sendKeys({ press: 'ArrowDown' });
  expect((await changed).detail.viewDate).to.equal('2026-08-01');
  await el.updateComplete;
  expect(root.activeElement?.getAttribute('data-date')).to.equal('2026-08-14');
  expect(root.querySelectorAll('[part~="nav"]').length).to.equal(0);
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

it('preserves keyboard focus from a focused day cell across viewDate and view transitions', async () => {
  const events = [{ date: '2024-07-15', title: 'Release review' }];
  const el = await fixture<LyraCalendar>(html`
    <lr-calendar view-date="2024-07-01" value="2024-07-15" .events=${events}></lr-calendar>
  `);
  const root = el.shadowRoot!;

  // Changing viewDate in month view moves focus onto the new month's roving tab stop.
  await focusByKeyboard(root.querySelector<HTMLElement>('[data-date="2024-07-15"]')!);
  el.viewDate = '2024-09-01';
  await el.updateComplete;
  await waitUntil(() => root.activeElement?.getAttribute('tabindex') === '0', 'focus did not move to new month tab stop');
  expect(root.activeElement?.getAttribute('data-date')).to.equal('2024-09-01');

  // Switching to agenda view with events focuses the first agenda event.
  el.viewDate = '2024-07-01';
  await el.updateComplete;
  await waitUntil(() => root.activeElement?.getAttribute('data-date') === '2024-07-15');
  el.view = 'agenda';
  await el.updateComplete;
  await waitUntil(() => root.activeElement?.getAttribute('part') === 'agenda-event', 'focus did not move to agenda event');
  expect(root.activeElement?.textContent).to.include('Release review');

  // Switching to an empty agenda falls back to the header title.
  el.view = 'month';
  el.viewDate = '2024-08-01';
  await el.updateComplete;
  await focusByKeyboard(root.querySelector<HTMLElement>('[data-date="2024-08-01"]')!);
  el.view = 'agenda';
  await el.updateComplete;
  await waitUntil(() => root.activeElement?.getAttribute('part') === 'title', 'focus did not fall back to title');

  // Switching from month to year keeps focus on a day tab stop.
  el.view = 'month';
  await el.updateComplete;
  await focusByKeyboard(root.querySelector<HTMLElement>('[data-date="2024-08-01"]')!);
  el.view = 'year';
  await el.updateComplete;
  await waitUntil(() => root.activeElement?.getAttribute('tabindex') === '0', 'focus did not reach year tab stop');
  expect(root.activeElement?.hasAttribute('data-date')).to.equal(true);
});

it('lets month-view event clicks bubble to host and ancestors without selecting the day', async () => {
  const item = { id: 'ev-1', date: '2026-07-15', title: 'Launch' };
  const wrapper = await fixture<HTMLDivElement>(html`
    <div><lr-calendar view-date="2026-07-01" .events=${[item]}></lr-calendar></div>
  `);
  const el = wrapper.querySelector<LyraCalendar>('lr-calendar')!;
  let hostClicks = 0;
  let ancestorClicks = 0;
  let dateSelects = 0;
  let selectedEvent: unknown;
  wrapper.addEventListener('click', () => { ancestorClicks += 1; });
  el.addEventListener('click', () => { hostClicks += 1; });
  el.addEventListener('lr-date-select', () => { dateSelects += 1; });
  el.addEventListener('lr-event-select', (event) => { selectedEvent = event.detail.event; });

  el.shadowRoot!.querySelector<HTMLButtonElement>('[part="event"]')!.click();
  expect(selectedEvent === item).to.equal(true);
  expect(dateSelects).to.equal(0);
  expect(hostClicks).to.equal(1);
  expect(ancestorClicks).to.equal(1);
});

it('preserves the focus-visible ring on selected and hovered calendar controls under forced colors', async function () {
  await setForcedColors('active');
  try {
    if (!matchMedia('(forced-colors: active)').matches) this.skip();
    const el = await fixture<LyraCalendar>(html`
      <lr-calendar view-date="2024-07-01" value="2024-07-15"
        .events=${[{ date: '2024-07-15', title: 'Meeting' }]}></lr-calendar>
    `);
    const root = el.shadowRoot!;
    const unselectedDay = root.querySelector<HTMLElement>('[data-date="2024-07-10"]')!;
    const selectedDay = root.querySelector<HTMLElement>('[data-date="2024-07-15"]')!;
    const eventButton = root.querySelector<HTMLButtonElement>('[part="event"]')!;
    const nextButton = root.querySelector<HTMLButtonElement>('[part~="next-button"]')!;

    // Capture the canonical forced-colors focus ring from an unselected, unhovered day.
    await focusByKeyboard(unselectedDay);
    const focusRingStyle = getComputedStyle(unselectedDay);
    const ringStyle = focusRingStyle.outlineStyle;
    const ringWidth = focusRingStyle.outlineWidth;
    const ringOffset = focusRingStyle.outlineOffset;
    expect(ringStyle).to.equal('solid');
    expect(Number.parseFloat(ringWidth)).to.be.greaterThan(0);

    // Unfocused selected day keeps its forced-colors selection outline.
    expect(getComputedStyle(selectedDay).outlineStyle).to.equal('solid');

    // Focusing the selected day must keep the full focus-visible ring instead of the selection outline.
    await focusByKeyboard(selectedDay);
    expect(getComputedStyle(selectedDay).outlineStyle).to.equal(ringStyle);
    expect(getComputedStyle(selectedDay).outlineWidth).to.equal(ringWidth);
    expect(getComputedStyle(selectedDay).outlineOffset).to.equal(ringOffset);

    // Hovering the focused selected day must not replace the solid focus ring with a dashed hover outline.
    await hoverUntilMatched(selectedDay, 'focused selected day did not receive hover', (rect) => [
      rect.left + rect.width / 2,
      rect.top + 4,
    ]);
    expect(getComputedStyle(selectedDay).outlineStyle).to.equal(ringStyle);
    expect(getComputedStyle(selectedDay).outlineWidth).to.equal(ringWidth);

    // Hovering a focused event button or nav button must also keep the solid focus ring.
    await focusByKeyboard(eventButton);
    await hoverUntilMatched(eventButton, 'focused event button did not receive hover');
    expect(getComputedStyle(eventButton).outlineStyle).to.equal(ringStyle);
    expect(getComputedStyle(eventButton).outlineWidth).to.equal(ringWidth);

    await focusByKeyboard(nextButton);
    await hoverUntilMatched(nextButton, 'focused next button did not receive hover');
    expect(getComputedStyle(nextButton).outlineStyle).to.equal(ringStyle);
    expect(getComputedStyle(nextButton).outlineWidth).to.equal(ringWidth);
  } finally {
    await resetMouse();
    await setForcedColors('none');
  }
});
