import { expect, fixture, html, waitUntil } from '@open-wc/testing';
import { sendKeys } from '@web/test-runner-commands';
import '../../lr-calendar.js';
import type { LyraCalendar } from '../../lr-calendar.js';
import { hoverUntilMatched, resetMouse, sendMouse } from '../../../../test/wtr-mouse.js';
import { focusByKeyboard } from '../../../../test/wtr-focus.js';
import { setForcedColors } from '../../../../test/wtr-media.js';

const tabStops = (el: LyraCalendar): string[] =>
  [...el.shadowRoot!.querySelectorAll<HTMLElement>('[data-date][tabindex="0"]')].map(cell => cell.dataset['date']!);

const SHADOW_NOTE = 'calendar-remediation-shadow-note';
if (!customElements.get(SHADOW_NOTE)) {
  customElements.define(SHADOW_NOTE, class extends HTMLElement {
    constructor() {
      super();
      const text = document.createElement('span');
      text.className = 'inner';
      text.textContent = 'Note';
      this.attachShadow({ mode: 'open' }).append(text);
    }
  });
}

it('selects the day through shadow-rooted day content and the overflow notice', async () => {
  const el = await fixture<LyraCalendar>(html`<lr-calendar view-date="2026-07-01"
    .dayContent=${(date: Date) => date.getDate() === 15 ? html`<calendar-remediation-shadow-note></calendar-remediation-shadow-note>` : undefined}
    .events=${Array.from({ length: 5 }, (_, index) => ({ date: '2026-07-16', title: `Event ${index}` }))}></lr-calendar>`);
  const dates: string[] = [];
  el.addEventListener('lr-date-select', event => dates.push(event.detail.date));
  const note = el.shadowRoot!.querySelector(`[data-date="2026-07-15"] ${SHADOW_NOTE}`)!;
  note.shadowRoot!.querySelector<HTMLElement>('.inner')!.click();
  el.shadowRoot!.querySelector<HTMLElement>('[data-date="2026-07-16"] [part="event-limit"]')!.click();
  expect(dates).to.deep.equal(['2026-07-15', '2026-07-16']);
});

it('normalizes a padded value for selection and keeps one year-view tab stop', async () => {
  const el = await fixture<LyraCalendar>(html`<lr-calendar view="year" view-date="2026-01-01" value=" 2026-05-01 "></lr-calendar>`);
  expect(tabStops(el)).to.deep.equal(['2026-05-01']);
  expect(el.shadowRoot!.querySelector('[data-date="2026-05-01"]')!.getAttribute('aria-selected')).to.equal('true');
  el.view = 'month';
  el.viewDate = '2026-05-01';
  await el.updateComplete;
  expect(el.shadowRoot!.querySelector('[data-date="2026-05-01"]')!.getAttribute('aria-selected')).to.equal('true');
});

it('falls back to the visible selected day when the focused day left the grid', async () => {
  const el = await fixture<LyraCalendar>(html`<lr-calendar view-date="2026-07-01" value="2026-07-15"></lr-calendar>`);
  const selected = el.shadowRoot!.querySelector<HTMLElement>('[data-date="2026-07-15"]')!;
  await focusByKeyboard(selected);
  selected.dispatchEvent(new KeyboardEvent('keydown', { key: 'PageDown', bubbles: true, composed: true, cancelable: true }));
  await waitUntil(() => (el.shadowRoot!.activeElement as HTMLElement | null)?.dataset['date'] === '2026-08-15');
  el.shadowRoot!.querySelector<HTMLButtonElement>('[part~="previous-button"]')!.click();
  await el.updateComplete;
  expect(tabStops(el)).to.deep.equal(['2026-07-15']);
});

it('keeps month-view day cells inside their columns at 320px with week numbers', async () => {
  const el = await fixture<LyraCalendar>(html`<lr-calendar show-week-numbers view-date="2026-07-01" style="inline-size: 320px"></lr-calendar>`);
  const grid = el.shadowRoot!.querySelector('[part="grid"]')!.getBoundingClientRect();
  const cells = [...el.shadowRoot!.querySelectorAll('[part="week"]')[0]!.querySelectorAll('[part~="day"]')]
    .map(cell => cell.getBoundingClientRect());
  const overlaps = cells.slice(1).filter((cell, index) => cell.left < cells[index]!.right - 0.5).length;
  expect(overlaps).to.equal(0);
  expect(cells.at(-1)!.right).to.be.at.most(grid.right + 0.5);
});

it('moves keyboard focus to the other navigation button when one reaches the ISO range edge', async () => {
  const el = await fixture<LyraCalendar>(html`<lr-calendar view-date="0000-02-01"></lr-calendar>`);
  const previous = el.shadowRoot!.querySelector<HTMLButtonElement>('[part~="previous-button"]')!;
  await focusByKeyboard(previous);
  await sendKeys({ press: 'Enter' });
  await waitUntil(() => el.viewDate === '0000-01-01');
  await el.updateComplete;
  expect(previous.disabled).to.equal(true);
  await waitUntil(() => el.shadowRoot!.activeElement?.matches('[part~="next-button"]') === true, 'focus left the calendar');
});

it('draws the token focus ring on the title that takes focus from removed navigation', async () => {
  const el = await fixture<LyraCalendar>(html`<lr-calendar view-date="2026-07-01"></lr-calendar>`);
  await focusByKeyboard(el.shadowRoot!.querySelector<HTMLButtonElement>('[part~="next-button"]')!);
  el.withoutNavigation = true;
  await el.updateComplete;
  const title = el.shadowRoot!.querySelector<HTMLElement>('[part="title"]')!;
  expect(el.shadowRoot!.activeElement === title).to.equal(true);
  expect(title.matches(':focus-visible')).to.equal(true);
  expect(getComputedStyle(title).outlineStyle).to.equal('solid');
});

it('styles the input-limit and empty notices as quiet notes without paragraph margins', async () => {
  const { expectDevWarning } = await import('../../../../test/expected-dev-warnings.js');
  expectDevWarning('lyra-collection-truncated:lr-calendar:events');
  const el = await fixture<LyraCalendar>(html`<lr-calendar view="agenda" view-date="2026-07-01"
    .events=${Array.from({ length: 10001 }, () => ({ date: '2026-01-01', title: 'Event' }))}></lr-calendar>`);
  const root = el.shadowRoot!;
  const probe = document.createElement('span');
  probe.style.color = 'var(--lr-color-text-quiet)';
  probe.style.marginBlockStart = 'var(--lr-space-xs)';
  root.append(probe);
  try {
    const expected = getComputedStyle(probe);
    const limit = getComputedStyle(root.querySelector('[part="limit"]')!);
    const empty = getComputedStyle(root.querySelector('[part="empty"]')!);
    expect([limit.color, limit.marginBlockStart, empty.color, empty.marginBlockStart])
      .to.deep.equal([expected.color, expected.marginBlockStart, expected.color, '0px']);
  } finally {
    probe.remove();
  }
});

it('outlines hovered week-number and event buttons in forced colors', async function () {
  try {
    await setForcedColors('active');
    if (!matchMedia('(forced-colors: active)').matches) this.skip();
    const el = await fixture<LyraCalendar>(html`<lr-calendar show-week-numbers view-date="2026-07-01"
      .events=${[{ date: '2026-07-15', title: 'Meeting' }]}></lr-calendar>`);
    const styles: string[] = [];
    for (const selector of ['[part="week-number"]', '[part="event"]']) {
      const target = el.shadowRoot!.querySelector<HTMLElement>(selector)!;
      await hoverUntilMatched(target, selector);
      styles.push(getComputedStyle(target).outlineStyle);
    }
    expect(styles).to.deep.equal(['dashed', 'dashed']);
  } finally {
    await resetMouse();
    await setForcedColors('none');
  }
});

for (const year of ['0001', '0099', '0100']) {
  it(`renders and navigates the authored calendar year ${year}`, async () => {
    const el = await fixture<LyraCalendar>(html`<lr-calendar view-date=${`${year}-07-01`}></lr-calendar>`);
    expect(el.shadowRoot!.querySelectorAll(`[data-date^="${year}-07-"]`).length).to.equal(31);
    el.shadowRoot!.querySelector<HTMLButtonElement>('[part~="next-button"]')!.click();
    await el.updateComplete;
    expect(el.viewDate).to.equal(`${year}-08-01`);
    el.shadowRoot!.querySelector<HTMLButtonElement>('[part~="previous-button"]')!.click();
    await el.updateComplete;
    expect(el.viewDate).to.equal(`${year}-07-01`);
  });
}
it('keeps colored agenda foreground and fill paired through hover and press', async () => {
  // Both invariants are read only AFTER the overlay that pointer feedback actually paints has
  // rendered, and --lr-transition-fast is zeroed: [part='agenda-event'] eases background-color, so
  // a regression that recoloured the fill would still report the RESTING colour for the first
  // frames after the pointer lands and this "the pair never moved" assertion would pass vacuously.
  const el = await fixture<LyraCalendar>(html`<lr-calendar data-lr-theme-scope style="--lr-transition-fast: 0s" view="agenda" view-date="2026-07-01" .events=${[{ date: '2026-07-15', title: 'Meeting', color: 'rgb(0, 60, 120)' }]}></lr-calendar>`);
  const item = el.shadowRoot!.querySelector<HTMLElement>('[part="agenda-event"]')!;
  const rest = getComputedStyle(item).backgroundColor;
  const foreground = getComputedStyle(item).color;
  const restingImage = getComputedStyle(item).backgroundImage;
  try {
    await hoverUntilMatched(item, 'agenda action hover');
    await waitUntil(() => getComputedStyle(item).backgroundImage !== restingImage, 'the hover overlay never painted');
    const hoveredImage = getComputedStyle(item).backgroundImage;
    expect(getComputedStyle(item).backgroundColor).to.equal(rest);
    expect(getComputedStyle(item).color).to.equal(foreground);
    await sendMouse({ type: 'down' });
    await waitUntil(() => item.matches(':active'), 'the agenda event never took the press');
    await waitUntil(() => getComputedStyle(item).backgroundImage !== hoveredImage, 'the press overlay never painted');
    expect(getComputedStyle(item).backgroundColor).to.equal(rest);
    expect(getComputedStyle(item).color).to.equal(foreground);
  } finally { await resetMouse(); }
});

it('repairs a foreign view token written on a mounted month calendar', async () => {
  const el = await fixture<LyraCalendar>(html`<lr-calendar></lr-calendar>`);
  el.setAttribute('view', 'week');
  await el.updateComplete;
  expect(el.getAttribute('view')).to.equal('month');
});

it('moves the day focus by month with PageUp/PageDown and to the month edges with Home/End', async () => {
  const el = await fixture<LyraCalendar>(html`<lr-calendar view-date="2026-01-01" value="2026-01-31"></lr-calendar>`);
  const visited: string[] = [];
  for (const key of ['PageDown', 'Home', 'End', 'PageUp']) {
    const day = el.shadowRoot!.querySelector<HTMLElement>('[part="day"][tabindex="0"]')!;
    day.dispatchEvent(new KeyboardEvent('keydown', { key, bubbles: true, composed: true, cancelable: true }));
    await el.updateComplete;
    visited.push(el.shadowRoot!.querySelector<HTMLElement>('[part="day"][tabindex="0"]')!.dataset['date']!);
  }
  expect(visited).to.deep.equal(['2026-02-28', '2026-02-01', '2026-02-28', '2026-01-28']);
});

it('does not rebuild the month buckets for a roving-focus move', async () => {
  const el = await fixture<LyraCalendar>(html`<lr-calendar view-date="2026-07-01" value="2026-07-10" .events=${[{ date: '2026-07-15', title: 'Meeting' }]}></lr-calendar>`);
  const target = el as unknown as { bucketEventsByDate: (events: unknown) => unknown };
  const original = target.bucketEventsByDate;
  let calls = 0;
  target.bucketEventsByDate = function (this: unknown, events: unknown) { calls += 1; return original.call(this, events); };
  try {
    el.shadowRoot!.querySelector<HTMLElement>('[part="day"][tabindex="0"]')!.dispatchEvent(new KeyboardEvent('keydown', { key: 'ArrowRight', bubbles: true, composed: true }));
    await el.updateComplete;
  } finally {
    delete (target as Partial<typeof target>).bucketEventsByDate;
  }
  expect(calls).to.equal(0);
});

it('renders the empty agenda message as a styleable part', async () => {
  const el = await fixture<LyraCalendar>(html`<lr-calendar view="agenda" view-date="2026-07-01"></lr-calendar>`);
  expect(el.shadowRoot!.querySelector('[part="empty"]')!.textContent!.trim()).to.equal('No events this month.');
});

it('buckets events once across renders that do not replace them', async () => {
  const el = await fixture<LyraCalendar>(html`<lr-calendar view-date="2026-07-01" .events=${[{ date: '2026-07-15', title: 'Meeting' }]}></lr-calendar>`);
  let calls = 0;
  const original = Reflect.get(el, 'bucketEventsByDate') as (events: unknown) => unknown;
  Reflect.set(el, 'bucketEventsByDate', (events: unknown) => { calls += 1; return original.call(el, events); });
  for (const value of ['2026-07-02', '2026-07-03']) {
    el.value = value;
    await el.updateComplete;
  }
  expect(calls).to.equal(0);
  el.events = [{ date: '2026-07-16', title: 'Other' }];
  await el.updateComplete;
  expect(calls).to.equal(1);
});

it('selects a day once while Enter is held', async () => {
  const el = await fixture<LyraCalendar>(html`<lr-calendar view-date="2026-07-01" value="2026-07-10"></lr-calendar>`);
  let selects = 0;
  el.addEventListener('lr-date-select', () => { selects += 1; });
  const day = el.shadowRoot!.querySelector<HTMLElement>('[part="day"][tabindex="0"]')!;
  for (const repeat of [false, true, true]) {
    day.dispatchEvent(new KeyboardEvent('keydown', { key: 'Enter', repeat, bubbles: true, composed: true, cancelable: true }));
  }
  await el.updateComplete;
  expect(selects).to.equal(1);
});
