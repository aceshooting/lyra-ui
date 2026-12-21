import { expectLocaleFallback } from '../../../../test/expected-locale-fallbacks.js';
import { fixture, expect, html, waitUntil } from '@open-wc/testing';
import '../../lr-calendar.js';
import type { LyraCalendar } from '../../lr-calendar.js';
import { focusByKeyboard } from '../../../../test/wtr-focus.js';
import { sendKeys } from '@web/test-runner-commands';
import { hoverUntilMatched, resetMouse, sendMouse } from '../../../../test/wtr-mouse.js';
import { setForcedColors } from '../../../../test/wtr-media.js';

expectLocaleFallback('ar', ['calendarLabel', 'calendarNextMonth', 'calendarPreviousMonth']);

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
