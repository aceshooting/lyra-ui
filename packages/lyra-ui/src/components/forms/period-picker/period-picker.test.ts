import { expect, fixture, html, oneEvent, waitUntil } from '@open-wc/testing';
import { sendKeys } from '@web/test-runner-commands';
import type { LyraPeriodPicker, LyraPeriodPickerChangeDetail } from './period-picker.class.js';
import type { LyraDatePicker } from '../date-picker/date-picker.class.js';
import '../../lr-period-picker.js';
import { focusByKeyboard } from '../../../../test/wtr-focus.js';
import { resetMouse, sendMouse } from '../../../../test/wtr-mouse.js';
import { sinkTexts } from '../../../../test/announcements.js';
import { expectLocaleFallback } from '../../../../test/expected-locale-fallbacks.js';

expectLocaleFallback('en-GB', [
  'calendarWeekLabel',
  'periodPickerLabel',
  'periodPickerPrevious',
  'periodPickerNext',
  'periodPickerAllTime',
  'periodPickerYear',
  'periodPickerMonth',
  'periodPickerWeek',
  'periodPickerDay',
  'periodPickerCustom',
  'periodPickerApply',
  'rangeStart',
  'rangeEnd',
  'knownDateYear',
  'knownDateMonth',
  'nextMonth',
  'previousMonth',
  'next',
  'previous',
]);

const part = <T extends HTMLElement = HTMLElement>(el: LyraPeriodPicker, name: string): T =>
  el.shadowRoot!.querySelector<T>(`[part~="${name}"]`)!;

const labelText = (el: LyraPeriodPicker): string => part(el, 'label').textContent ?? '';

function deepActive(): Element | null {
  let active: Element | null = document.activeElement;
  while (active?.shadowRoot?.activeElement) active = active.shadowRoot.activeElement;
  return active;
}

async function openPopup(el: LyraPeriodPicker): Promise<LyraDatePicker | null> {
  part(el, 'trigger').click();
  await el.updateComplete;
  await waitUntil(() => {
    const popup = el.shadowRoot!.querySelector<HTMLElement>('[part~="popup"]');
    return popup !== null && getComputedStyle(popup).visibility === 'visible';
  }, 'popup never placed');
  const picker = el.shadowRoot!.querySelector<LyraDatePicker>('[part~="date-picker"]');
  if (picker) {
    await waitUntil(() => customElements.get(picker.localName) !== undefined, 'date picker never registered');
    await picker.updateComplete;
  }
  return picker;
}

async function pressGranularity(el: LyraPeriodPicker, granularity: string): Promise<LyraDatePicker | null> {
  el.shadowRoot!.querySelector<HTMLButtonElement>(`[data-granularity="${granularity}"]`)!.click();
  await el.updateComplete;
  const picker = el.shadowRoot!.querySelector<LyraDatePicker>('[part~="date-picker"]');
  if (picker) {
    await waitUntil(() => customElements.get(picker.localName) !== undefined, 'date picker never registered');
    await picker.updateComplete;
  }
  return picker;
}

async function mount(markup = html`<lr-period-picker value="month:2026-11" today="2026-12-01" locale="en-GB" first-day-of-week="mon"></lr-period-picker>`): Promise<LyraPeriodPicker> {
  return fixture<LyraPeriodPicker>(markup);
}

describe('<lr-period-picker>', () => {
  afterEach(async () => {
    await resetMouse();
  });

  it('labels each granularity through Intl in the effective locale', async () => {
    // The browser's own Intl output is the oracle; range punctuation differs between ICU versions.
    const date = (iso: string): Date => new Date(`${iso}T00:00:00`);
    const range = (a: string, b: string): string =>
      new Intl.DateTimeFormat('en-GB', { year: 'numeric', month: 'short', day: 'numeric' }).formatRange(date(a), date(b));
    const el = await mount();
    expect(labelText(el)).to.equal('November 2026');
    el.value = 'year:2026';
    await el.updateComplete;
    expect(labelText(el)).to.equal('2026');
    el.value = 'week:2026-11-26';
    await el.updateComplete;
    expect(labelText(el)).to.equal(`Week 48, ${range('2026-11-23', '2026-11-29')}`);
    el.value = 'day:2026-11-30';
    await el.updateComplete;
    expect(labelText(el)).to.equal(
      new Intl.DateTimeFormat('en-GB', { weekday: 'short', year: 'numeric', month: 'short', day: 'numeric' }).format(date('2026-11-30')),
    );
    expect(labelText(el)).to.contain('30 Nov 2026');
    el.value = 'custom:2026-01-05/2026-03-01';
    await el.updateComplete;
    expect(labelText(el)).to.equal(range('2026-01-05', '2026-03-01'));
    el.value = 'all';
    await el.updateComplete;
    expect(labelText(el)).to.equal('All time');
  });

  it('uses localized endpoint labels when Intl range formatting is unavailable', async () => {
    const descriptor = Object.getOwnPropertyDescriptor(Intl.DateTimeFormat.prototype, 'formatRange');
    const format = new Intl.DateTimeFormat('en-GB', { year: 'numeric', month: 'short', day: 'numeric' });
    Object.defineProperty(Intl.DateTimeFormat.prototype, 'formatRange', {
      configurable: true,
      value: undefined,
    });
    try {
      const el = await mount(html`<lr-period-picker
        value="custom:2026-04-04/2026-05-09" locale="en-GB"></lr-period-picker>`);
      expect(labelText(el)).to.equal(`${format.format(new Date(2026, 3, 4))} – ${format.format(new Date(2026, 4, 9))}`);
    } finally {
      if (descriptor) Object.defineProperty(Intl.DateTimeFormat.prototype, 'formatRange', descriptor);
      else Reflect.deleteProperty(Intl.DateTimeFormat.prototype, 'formatRange');
    }
  });

  it('renders the unregistered English fallback and lets .strings reach the DOM', async () => {
    const el = await fixture<LyraPeriodPicker>(html`<lr-period-picker></lr-period-picker>`);
    expect(labelText(el)).to.equal('Select period');
    expect(part(el, 'previous').getAttribute('aria-label')).to.equal('Previous period');
    expect(part(el, 'next').getAttribute('aria-label')).to.equal('Next period');
    expect(part(el, 'base').getAttribute('aria-label')).to.equal('Period');
    expect(el.period).to.equal(null);
    el.strings = { periodPickerPrevious: 'Période précédente', periodPickerPlaceholder: 'Choisir', periodPickerAllTime: 'Tout' };
    await el.updateComplete;
    expect(part(el, 'previous').getAttribute('aria-label')).to.equal('Période précédente');
    expect(labelText(el)).to.equal('Choisir');
    el.value = 'all';
    await el.updateComplete;
    expect(labelText(el)).to.equal('Tout');
  });

  it('is accessible closed, names its group from a host aria-label and exposes the dialog trigger', async () => {
    const el = await mount(html`<lr-period-picker aria-label="Reporting period" value="month:2026-11" locale="en-GB"></lr-period-picker>`);
    expect(part(el, 'base').getAttribute('aria-label')).to.equal('Reporting period');
    const trigger = part(el, 'trigger');
    expect(trigger.getAttribute('aria-haspopup')).to.equal('dialog');
    expect(trigger.getAttribute('aria-expanded')).to.equal('false');
    expect(trigger.hasAttribute('aria-controls')).to.equal(false);
    await expect(el).to.be.accessible();
  });

  it('steps by the period length with a cancelable request, a change and a polite announcement', async () => {
    const el = await mount();
    const requested: LyraPeriodPickerChangeDetail[] = [];
    el.addEventListener('lr-change-request', (event) => requested.push(event.detail));
    const changed = oneEvent(el, 'lr-change');
    part(el, 'next').click();
    const { detail } = await changed;
    expect(detail.value).to.equal('month:2026-12');
    expect(detail.previousValue).to.equal('month:2026-11');
    expect(detail.period).to.deep.equal({ granularity: 'month', start: '2026-12-01', end: '2026-12-31' });
    expect(requested.map((entry) => entry.value)).to.deep.equal(['month:2026-12']);
    expect(el.value).to.equal('month:2026-12');
    await el.updateComplete;
    expect(labelText(el)).to.equal('December 2026');
    await waitUntil(() => sinkTexts().includes('December 2026'), 'step was not announced');
    part(el, 'previous').click();
    part(el, 'previous').click();
    expect(el.value).to.equal('month:2026-10');

    el.value = 'custom:2026-01-01/2026-01-10';
    await el.updateComplete;
    part(el, 'next').click();
    expect(el.value).to.equal('custom:2026-01-11/2026-01-20');
    el.value = 'week:2026-11-23';
    await el.updateComplete;
    part(el, 'previous').click();
    expect(el.value).to.equal('week:2026-11-16');
  });

  it('keeps the value when lr-change-request is cancelled, and accepts a listener-written answer', async () => {
    const el = await mount();
    let changes = 0;
    el.addEventListener('lr-change', () => changes++);
    const veto = (event: Event): void => event.preventDefault();
    el.addEventListener('lr-change-request', veto);
    part(el, 'next').click();
    expect(el.value).to.equal('month:2026-11');
    expect(changes).to.equal(0);
    el.removeEventListener('lr-change-request', veto);

    const answer = (event: Event): void => {
      event.preventDefault();
      el.value = 'month:2027-01';
    };
    el.addEventListener('lr-change-request', answer);
    part(el, 'next').click();
    expect(el.value).to.equal('month:2027-01');
    expect(changes).to.equal(0);
  });

  it('disables stepping for all time and at min/max, and fills all-time ends from the bounds', async () => {
    const el = await mount(html`<lr-period-picker value="month:2026-11" min="2026-10-15" max="2026-12-05" locale="en-GB"></lr-period-picker>`);
    const previous = part<HTMLButtonElement>(el, 'previous');
    const next = part<HTMLButtonElement>(el, 'next');
    expect(previous.disabled).to.equal(false);
    expect(next.disabled).to.equal(false);
    el.value = 'month:2026-10';
    await el.updateComplete;
    expect(previous.disabled).to.equal(true);
    el.value = 'month:2026-12';
    await el.updateComplete;
    expect(next.disabled).to.equal(true);
    part(el, 'next').click();
    expect(el.value).to.equal('month:2026-12');
    el.value = 'all';
    await el.updateComplete;
    expect(previous.disabled).to.equal(true);
    expect(next.disabled).to.equal(true);
    expect(el.period).to.deep.equal({ granularity: 'all', start: '2026-10-15', end: '2026-12-05' });
    el.removeAttribute('min');
    el.removeAttribute('max');
    await el.updateComplete;
    expect(el.period).to.deep.equal({ granularity: 'all', start: null, end: null });
  });

  it('clamps the current period to today under to-date and stops stepping there', async () => {
    const el = await mount(html`<lr-period-picker value="month:2026-12" today="2026-12-10" to-date locale="en-GB"></lr-period-picker>`);
    expect(el.period).to.deep.equal({ granularity: 'month', start: '2026-12-01', end: '2026-12-10' });
    expect(part<HTMLButtonElement>(el, 'next').disabled).to.equal(true);
    el.value = 'month:2026-11';
    await el.updateComplete;
    expect(el.period!.end).to.equal('2026-11-30');
    expect(part<HTMLButtonElement>(el, 'next').disabled).to.equal(false);
    el.value = 'all';
    await el.updateComplete;
    expect(el.period!.end).to.equal('2026-12-10');
    el.toDate = false;
    el.value = 'month:2026-12';
    await el.updateComplete;
    expect(el.period!.end).to.equal('2026-12-31');
    expect(part<HTMLButtonElement>(el, 'next').disabled).to.equal(false);
  });

  it('uses formatLabel for the trigger and the step announcement', async () => {
    const el = await mount();
    el.formatLabel = (period, defaultLabel) => `${period.granularity}: ${defaultLabel}`;
    await el.updateComplete;
    expect(labelText(el)).to.equal('month: November 2026');
    part(el, 'next').click();
    await waitUntil(() => sinkTexts().includes('month: December 2026'), 'custom label was not announced');
  });

  it('reads and writes the period object and normalizes invalid values to no period', async () => {
    const el = await mount();
    el.period = { granularity: 'week', start: '2026-11-26', end: '2026-11-26' };
    expect(el.value).to.equal('week:2026-11-23');
    el.value = 'month:2026-13';
    await el.updateComplete;
    expect(el.period).to.equal(null);
    expect(labelText(el)).to.equal('Select period');
    expect(part<HTMLButtonElement>(el, 'next').disabled).to.equal(true);
  });

  it('preserves external focus chosen while the popup is opening', async () => {
    const el = await mount();
    const outside = await fixture<HTMLButtonElement>(html`<button>Outside</button>`);
    part<HTMLButtonElement>(el, 'trigger').click();
    outside.focus();
    await el.updateComplete;
    await new Promise<void>(resolve => requestAnimationFrame(() => requestAnimationFrame(() => resolve())));
    expect(el.matches(':state(open)')).to.equal(true);
    expect(document.activeElement === outside).to.equal(true);
  });

  it('opens a dialog focused on the pressed granularity and commits a month pick', async () => {
    const el = await mount();
    const outside: string[] = [];
    for (const name of ['change', 'input', 'lr-input', 'lr-view-change', 'lr-focus-day']) {
      // None of these is part of this control's contract; a leak from the composed picker shows up here.
      el.addEventListener(name, () => outside.push(name));
    }
    const picker = (await openPopup(el))!;
    const popup = part(el, 'popup');
    expect(popup.getAttribute('role')).to.equal('dialog');
    expect(part(el, 'trigger').getAttribute('aria-expanded')).to.equal('true');
    expect(el.matches(':state(open)')).to.equal(true);
    expect(part(el, 'trigger').getAttribute('aria-controls')).to.equal(popup.id);
    await waitUntil(() => deepActive()?.getAttribute('data-granularity') === 'month', 'pressed granularity was not focused');
    expect(part(el, 'granularity-pressed').getAttribute('aria-pressed')).to.equal('true');
    expect(picker.granularity).to.equal('month');
    expect(picker.value).to.equal('2026-11');
    await expect(el).to.be.accessible();

    const changed = oneEvent(el, 'lr-change');
    picker.shadowRoot!.querySelector<HTMLButtonElement>('[part~="view-item"][data-view-start="2026-08-01"]')!.click();
    expect((await changed).detail.value).to.equal('month:2026-08');
    await el.updateComplete;
    expect(el.shadowRoot!.querySelector('[part~="popup"]') === null).to.equal(true);
    expect(outside).to.deep.equal([]);
    expect(el.matches(':state(open)')).to.equal(false);
    await waitUntil(() => deepActive() === part(el, 'trigger'), 'focus did not return to the trigger');
  });

  it('switches directly from the year grid to the twelve selectable months', async () => {
    const el = await mount();
    await openPopup(el);
    const year = (await pressGranularity(el, 'year'))!;
    expect(year.view).to.equal('years');
    const month = (await pressGranularity(el, 'month'))!;
    const items = [...month.shadowRoot!.querySelectorAll<HTMLButtonElement>('[part~="view-item"]')];
    expect(items.map((item) => item.dataset['viewStart'])).to.deep.equal(
      Array.from({ length: 12 }, (_, index) => `2026-${String(index + 1).padStart(2, '0')}-01`),
    );
    items[7]!.click();
    expect(el.value).to.equal('month:2026-08');
  });

  for (const granularity of ['year', 'week', 'day', 'custom'] as const) {
    it(`shows an accessible ${granularity} picker`, async () => {
      const el = await mount();
      await openPopup(el);
      const picker = (await pressGranularity(el, granularity))!;
      expect(part(el, 'granularity-pressed').getAttribute('data-granularity')).to.equal(granularity);
      expect(picker.granularity).to.equal(granularity === 'custom' ? 'day' : granularity);
      expect(picker.mode).to.equal(granularity === 'custom' ? 'range' : 'single');
      expect(Boolean(el.shadowRoot!.querySelector('[part~="apply"]'))).to.equal(granularity === 'custom');
      await expect(el).to.be.accessible();
    });
  }

  it('commits a whole week from the week picker', async () => {
    const el = await mount(html`<lr-period-picker value="month:2026-11" locale="en-GB" first-day-of-week="mon" with-week-numbers></lr-period-picker>`);
    await openPopup(el);
    const picker = (await pressGranularity(el, 'week'))!;
    expect(picker.withWeekNumbers).to.equal(true);
    picker.shadowRoot!.querySelector<HTMLButtonElement>('[data-date="2026-11-26"]')!.click();
    expect(el.value).to.equal('week:2026-11-23');
    expect(el.period).to.deep.equal({ granularity: 'week', start: '2026-11-23', end: '2026-11-29' });
  });

  it('keeps typed endpoints within bounds and commits both only on Apply', async () => {
    const el = await mount(html`<lr-period-picker value="custom:2026-03-01/2026-03-10" min="2026-01-01"
      today="2026-05-01" to-date .strings=${{ rangeStart: 'From', rangeEnd: 'To' }}></lr-period-picker>`);
    const picker = (await openPopup(el))!;
    expect(picker.captionLayout).to.equal('dropdown');
    const [from, to] = el.shadowRoot!.querySelectorAll<HTMLInputElement>('input[type="date"]');
    expect(from!.labels![0]!.textContent!.trim()).to.equal('From');
    expect(to!.labels![0]!.textContent!.trim()).to.equal('To');
    expect(from!.value).to.equal('2026-03-01');
    expect(to!.value).to.equal('2026-03-10');
    const apply = part<HTMLButtonElement>(el, 'apply');
    for (const end of ['', '2026-02-28', '2026-05-02', '2026-04-15']) {
      to!.value = end;
      to!.dispatchEvent(new Event('input', { bubbles: true, composed: true }));
      await el.updateComplete;
      expect(apply.disabled).to.equal(end !== '2026-04-15');
      expect(el.value).to.equal('custom:2026-03-01/2026-03-10');
    }
    expect(picker.value).to.equal('2026-03-01/2026-04-15');
    apply.click();
    expect(el.value).to.equal('custom:2026-03-01/2026-04-15');
  });

  it('combines typing and calendar picks in either order', async () => {
    const el = await mount();
    await openPopup(el);
    const picker = (await pressGranularity(el, 'custom'))!;
    const [from, to] = el.shadowRoot!.querySelectorAll<HTMLInputElement>('input[type="date"]');
    const edit = async (input: HTMLInputElement, value: string) => {
      input.value = value;
      input.dispatchEvent(new Event('input', { bubbles: true, composed: true }));
      await el.updateComplete;
      await picker.updateComplete;
    };
    const pick = async (day: string) => {
      picker.shadowRoot!.querySelector<HTMLButtonElement>(`[data-date="${day}"]`)!.click();
      await el.updateComplete;
      await picker.updateComplete;
    };
    await edit(to!, '');
    await edit(from!, '2026-11-06');
    await pick('2026-11-13');
    expect(to!.value).to.equal('2026-11-13');
    await edit(from!, '');
    await pick('2026-11-04');
    expect(from!.value).to.equal('2026-11-04');
    expect(to!.value).to.equal('2026-11-13');
    await pick('2026-11-07');
    expect(to!.value).to.equal('');
    await edit(to!, '2026-11-18');
    expect(el.value).to.equal('month:2026-11');
    part<HTMLButtonElement>(el, 'apply').click();
    expect(el.value).to.equal('custom:2026-11-07/2026-11-18');
  });

  it('commits a custom range only on Apply, keeping the range calendar events inside', async () => {
    const el = await mount();
    const outside: string[] = [];
    for (const name of ['change', 'input', 'lr-input', 'lr-view-change', 'lr-focus-day']) {
      el.addEventListener(name, () => outside.push(name));
    }
    let changes = 0;
    el.addEventListener('lr-change', () => changes++);
    await openPopup(el);
    const picker = (await pressGranularity(el, 'custom'))!;
    picker.value = '';
    await picker.updateComplete;
    picker.shadowRoot!.querySelector<HTMLButtonElement>('[data-date="2026-11-03"]')!.click();
    await el.updateComplete;
    const apply = part<HTMLButtonElement>(el, 'apply');
    expect(apply.disabled).to.equal(true);
    picker.shadowRoot!.querySelector<HTMLButtonElement>('[data-date="2026-11-12"]')!.click();
    await el.updateComplete;
    expect(el.value).to.equal('month:2026-11');
    expect(apply.disabled).to.equal(false);
    expect(changes).to.equal(0);
    apply.click();
    expect(el.value).to.equal('custom:2026-11-03/2026-11-12');
    expect(changes).to.equal(1);
    expect(outside).to.deep.equal([]);
    await el.updateComplete;
    expect(el.shadowRoot!.querySelector('[part~="popup"]') === null).to.equal(true);
  });

  it('commits all time on press and offers only the configured granularities in order', async () => {
    const el = await mount(html`<lr-period-picker value="month:2026-11" granularities="month, all bogus year" locale="en-GB"></lr-period-picker>`);
    await openPopup(el);
    const offered = Array.from(el.shadowRoot!.querySelectorAll('[part~="granularity"]'), (button) => button.getAttribute('data-granularity'));
    expect(offered).to.deep.equal(['month', 'all', 'year']);
    el.shadowRoot!.querySelector<HTMLButtonElement>('[data-granularity="all"]')!.click();
    expect(el.value).to.equal('all');
    await el.updateComplete;
    expect(el.shadowRoot!.querySelector('[part~="popup"]') === null).to.equal(true);
  });

  for (const [value, granularity, selected] of [
    ['year:2026', 'year', '2026'],
    ['week:2026-11-26', 'week', '2026-11-23/2026-11-29'],
    ['day:2026-11-26', 'day', '2026-11-26'],
  ] as const) {
    it(`preselects the committed ${granularity} when reopening the dialog`, async () => {
      const el = await mount(html`<lr-period-picker .value=${value} first-day-of-week="mon"
        granularities="unknown" locale="en-GB"></lr-period-picker>`);
      const picker = (await openPopup(el))!;
      expect(el.shadowRoot!.querySelectorAll('[data-granularity]').length).to.equal(6);
      expect(part(el, 'granularity-pressed').getAttribute('data-granularity')).to.equal(granularity);
      expect(picker.value).to.equal(selected);
    });
  }

  it('stops imperative steps at the ISO year boundaries even without authored bounds', async () => {
    const el = await mount();
    const events: string[] = [];
    el.addEventListener('lr-change-request', event => events.push(event.detail.value));
    for (const [value, direction, button] of [
      ['year:0000', -1, 'previous'],
      ['month:9999-12', 1, 'next'],
      ['day:9999-12-31', 1, 'next'],
      ['custom:0000-01-01/0000-01-02', -1, 'previous'],
    ] as const) {
      el.value = value;
      await el.updateComplete;
      expect(part<HTMLButtonElement>(el, button).disabled).to.equal(true);
      expect(el.step(direction)).to.equal(false);
      expect(el.value).to.equal(value);
    }
    expect(events).to.deep.equal([]);
  });

  it('updates the calendar when its open dialog stops offering the current granularity', async () => {
    const el = await mount();
    const month = (await openPopup(el))!;
    expect(month.value).to.equal('2026-11');
    el.granularities = 'all day';
    await el.updateComplete;
    const day = part<LyraDatePicker>(el, 'date-picker');
    await day.updateComplete;
    expect(day.granularity).to.equal('day');
    expect(part(el, 'granularity-pressed').getAttribute('data-granularity')).to.equal('day');
    expect(el.value).to.equal('month:2026-11');

    el.granularities = 'all';
    await el.updateComplete;
    expect(el.shadowRoot!.querySelector('[part~="date-picker"]') === null).to.equal(true);
    part(el, 'granularity-pressed').click();
    expect(el.value).to.equal('all');
  });

  it('supports trigger activation and blur through the host facade', async () => {
    const el = await mount();
    const trigger = part(el, 'trigger');
    await focusByKeyboard(el);
    expect(deepActive() === trigger).to.equal(true);
    el.blur();
    expect(deepActive() === trigger).to.equal(false);

    el.click();
    await el.updateComplete;
    expect(trigger.getAttribute('aria-expanded')).to.equal('true');
    el.click();
    await el.updateComplete;
    expect(trigger.getAttribute('aria-expanded')).to.equal('false');

    el.disabled = true;
    el.click();
    expect(el.step(1)).to.equal(false);
    await el.updateComplete;
    expect(trigger.getAttribute('aria-expanded')).to.equal('false');
    expect(el.value).to.equal('month:2026-11');
  });

  it('opens from the keyboard and closes on Escape, returning focus to the trigger', async () => {
    const el = await mount();
    const trigger = part(el, 'trigger');
    await focusByKeyboard(el);
    expect(deepActive() === trigger).to.equal(true);
    await sendKeys({ press: 'Enter' });
    await el.updateComplete;
    await waitUntil(() => deepActive()?.getAttribute('data-granularity') === 'month', 'dialog did not take focus');
    await sendKeys({ press: 'Escape' });
    await el.updateComplete;
    expect(el.shadowRoot!.querySelector('[part~="popup"]') === null).to.equal(true);
    expect(trigger.getAttribute('aria-expanded')).to.equal('false');
    await waitUntil(() => deepActive() === trigger, 'Escape did not return focus');
  });

  it('closes on an outside press', async () => {
    const el = await mount();
    await openPopup(el);
    await sendMouse({ type: 'click', position: [2, window.innerHeight - 2] });
    await el.updateComplete;
    expect(el.shadowRoot!.querySelector('[part~="popup"]') === null).to.equal(true);
    expect(el.value).to.equal('month:2026-11');
  });

  it('closes when disabled or disconnected', async () => {
    const el = await mount();
    await openPopup(el);
    el.disabled = true;
    await el.updateComplete;
    expect(el.shadowRoot!.querySelector('[part~="popup"]') === null).to.equal(true);
    expect(part<HTMLButtonElement>(el, 'trigger').disabled).to.equal(true);
    expect(part<HTMLButtonElement>(el, 'next').disabled).to.equal(true);
    el.disabled = false;
    await el.updateComplete;
    await openPopup(el);
    const parent = el.parentNode!;
    el.remove();
    parent.appendChild(el);
    await el.updateComplete;
    expect(el.shadowRoot!.querySelector('[part~="popup"]') === null).to.equal(true);
  });

  it('mirrors the step chevrons under RTL through their wrapping parts', async () => {
    const wrapper = await fixture<HTMLElement>(html`<div dir="rtl"><lr-period-picker value="month:2026-11"></lr-period-picker></div>`);
    const el = wrapper.querySelector<LyraPeriodPicker>('lr-period-picker')!;
    await el.updateComplete;
    const ltr = await mount(html`<lr-period-picker value="month:2026-11"></lr-period-picker>`);
    expect(getComputedStyle(part(el, 'previous-icon')).transform).to.equal(getComputedStyle(part(ltr, 'next-icon')).transform);
    expect(getComputedStyle(part(el, 'next-icon')).transform).to.equal(getComputedStyle(part(ltr, 'previous-icon')).transform);
    expect(getComputedStyle(part(el, 'previous-icon')).transform).to.not.equal(getComputedStyle(part(ltr, 'previous-icon')).transform);
    const previous = part(el, 'previous').getBoundingClientRect();
    const next = part(el, 'next').getBoundingClientRect();
    expect(previous.left > next.left).to.equal(true);
  });

  it('fits a 320px allocation with a shrinking trigger and full hit areas', async () => {
    const wrapper = await fixture<HTMLElement>(html`<div style="inline-size: 320px">
      <lr-period-picker value="custom:2026-01-05/2026-03-01" locale="en-GB"></lr-period-picker>
    </div>`);
    const el = wrapper.querySelector<LyraPeriodPicker>('lr-period-picker')!;
    await el.updateComplete;
    const base = part(el, 'base').getBoundingClientRect();
    expect(base.width <= 320).to.equal(true);
    for (const name of ['previous', 'trigger', 'next']) {
      const rect = part(el, name).getBoundingClientRect();
      expect(rect.right <= base.right + 0.5, name).to.equal(true);
      expect(rect.height >= 24, name).to.equal(true);
    }
    const shrink = await fixture<HTMLElement>(html`<div style="display: grid; place-items: center; inline-size: 320px">
      <lr-period-picker value="month:2026-11" locale="en-GB"></lr-period-picker>
    </div>`);
    const shrunk = shrink.querySelector<LyraPeriodPicker>('lr-period-picker')!;
    await shrunk.updateComplete;
    expect(shrunk.getBoundingClientRect().width > 0).to.equal(true);
  });

  it('stays still under reduced motion: the popup declares no transition of its own', async () => {
    const el = await mount();
    await openPopup(el);
    const popup = part(el, 'popup');
    expect(getComputedStyle(popup).transitionDuration.split(',').every((value) => parseFloat(value) === 0)).to.equal(true);
  });
});
