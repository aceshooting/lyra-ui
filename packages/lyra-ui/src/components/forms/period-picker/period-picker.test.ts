import { expect, fixture, html, oneEvent, waitUntil } from '@open-wc/testing';
import { sendKeys, setViewport } from '@web/test-runner-commands';
import type { LyraPeriodPicker, LyraPeriodPickerChangeDetail } from './period-picker.class.js';
import type { LyraKnownDate } from '../../utility/known-date/known-date.class.js';
import type { LyraDatePicker } from '../date-picker/date-picker.class.js';
import '../../lr-period-picker.js';
import { focusByKeyboard } from '../../../../test/wtr-focus.js';
import { LYRA_DEFAULT_STRINGS, registerLyraLocale } from '../../../internal/localization.js';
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
  'knownDateDay',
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

async function endpoints(el: LyraPeriodPicker): Promise<LyraKnownDate[]> {
  const fields = [...el.shadowRoot!.querySelectorAll<LyraKnownDate>('lr-known-date')];
  expect(fields.length).to.equal(2);
  await customElements.whenDefined(fields[0]!.localName);
  await Promise.all(fields.map((field) => field.updateComplete));
  return fields;
}

function editEndpoint(field: LyraKnownDate, iso: string): void {
  const values = iso.split('-');
  for (const [index, name] of ['year', 'month', 'day'].entries()) {
    const input = field.shadowRoot!.querySelector<HTMLInputElement>(`input[data-field="${name}"]`)!;
    input.value = values[index] ?? '';
    input.dispatchEvent(new Event('input', { bubbles: true, composed: true }));
  }
}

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
    await waitUntil(() => customElements.get(picker.localName) !== undefined, 'date picker never registered', { timeout: 5000 });
    await picker.updateComplete;
  }
  return picker;
}

async function pressGranularity(el: LyraPeriodPicker, granularity: string): Promise<LyraDatePicker | null> {
  el.shadowRoot!.querySelector<HTMLButtonElement>(`[data-granularity="${granularity}"]`)!.click();
  await el.updateComplete;
  const picker = el.shadowRoot!.querySelector<LyraDatePicker>('[part~="date-picker"]');
  if (picker) {
    await waitUntil(() => customElements.get(picker.localName) !== undefined, 'date picker never registered', { timeout: 5000 });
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

  it('closes the popover and keeps the listener answer when a nested vetoed request opens the value guard', async () => {
    const el = await mount();
    await openPopup(el);
    let changes = 0;
    el.addEventListener('lr-change', () => changes++);
    let depth = 0;
    el.addEventListener('lr-change-request', (event) => {
      depth++;
      if (depth > 1) {
        event.preventDefault();
        return;
      }
      // Write back the existing value and trigger a nested vetoed request on the same guard.
      el.value = 'month:2026-11';
      part(el, 'previous').click();
    });

    await pressGranularity(el, 'all');
    await el.updateComplete;

    expect(el.value).to.equal('month:2026-11');
    expect(changes).to.equal(0);
    expect(
      part(el, 'trigger').getAttribute('aria-expanded'),
      'the outer listener answered the request so the popover must still close',
    ).to.equal('false');

    // Same reentrant sequence when the outer listener also vetoes (so only period-picker's
    // own touchedSince() check decides whether the popover closes).
    await openPopup(el);
    depth = 0;
    el.addEventListener('lr-change-request', (event) => {
      event.preventDefault();
    });
    await pressGranularity(el, 'all');
    await el.updateComplete;
    expect(el.value).to.equal('month:2026-11');
    expect(changes).to.equal(0);
    expect(
      part(el, 'trigger').getAttribute('aria-expanded'),
      'the outer write before the nested vetoed open() must still settle and close the popover',
    ).to.equal('false');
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

  it('uses a message-only locale in both endpoints and the calendar while Intl formats independently', async () => {
    const locale = 'x-period-endpoint';
    registerLyraLocale(locale, {
      ...LYRA_DEFAULT_STRINGS,
      knownDateDay: 'Catalog day',
      knownDateMonth: 'Catalog month',
      knownDateYear: 'Catalog year',
      nextMonth: 'Catalog next month',
    });
    const el = await mount(html`<lr-period-picker locale=${locale} value="custom:2026-03-01/2026-03-10"></lr-period-picker>`);
    const calendar = (await openPopup(el))!;
    for (const endpoint of await endpoints(el)) {
      const labels = [...endpoint.shadowRoot!.querySelectorAll('label[part="field-label"]')];
      expect(labels.map((label) => label.textContent?.trim())).to.deep.equal(['Catalog month', 'Catalog day', 'Catalog year']);
    }
    expect(calendar.shadowRoot!.querySelector('[part="next"]')?.getAttribute('aria-label')).to.equal('Catalog next month');
  });

  it('orders the editable fields by the component locale and preserves a partially typed date', async () => {
    const el = await mount(html`<lr-period-picker locale="en-GB" value="custom:2026-03-01/2026-03-10"></lr-period-picker>`);
    await openPopup(el);
    const [start] = await endpoints(el);
    const order = () => [...start!.shadowRoot!.querySelectorAll<HTMLInputElement>('input[data-field]')].map((input) => input.dataset['field']);
    expect(order()).to.deep.equal(['day', 'month', 'year']);
    el.locale = 'en-US';
    await el.updateComplete;
    await start!.updateComplete;
    expect(order()).to.deep.equal(['month', 'day', 'year']);
    const day = start!.shadowRoot!.querySelector<HTMLInputElement>('input[data-field="day"]')!;
    day.value = '';
    day.dispatchEvent(new Event('input', { bubbles: true, composed: true }));
    await el.updateComplete;
    await start!.updateComplete;
    expect(start!.shadowRoot!.querySelector<HTMLInputElement>('input[data-field="year"]')!.value).to.equal('2026');
    expect(part<HTMLButtonElement>(el, 'apply').disabled).to.equal(true);
  });

  it('keeps the day calendar beside the mode list even when the intrinsic day grid is narrow', async () => {
    const previous = { width: window.innerWidth, height: window.innerHeight };
    try {
      await setViewport({ width: 1024, height: 900 });
      const el = await mount(html`<lr-period-picker style="position:fixed;left:48%;top:12px;width:14rem"
        value="day:2026-03-01" .strings=${{ periodPickerCustom: 'Custom period' }}></lr-period-picker>`);
      await openPopup(el);
      const list = part(el, 'granularities');
      const grid = part(el, 'date-picker');
      await waitUntil(() => grid.getBoundingClientRect().left >= list.getBoundingClientRect().right);
    } finally {
      await setViewport(previous);
    }
  });

  it('shifts a wide dialog beside long labels and respects its maximum width', async () => {
    const previous = { width: window.innerWidth, height: window.innerHeight };
    try {
      await setViewport({ width: 760, height: 450 });
      const el = await mount(html`<lr-period-picker style="position:fixed;left:48%;top:12px;width:14rem"
        value="custom:2026-03-01/2026-03-10" .strings=${{ periodPickerCustom: 'Période personnalisée' }}></lr-period-picker>`);
      await openPopup(el);
      const popup = part(el, 'popup');
      const list = part(el, 'granularities');
      const panel = part(el, 'panel');
      await waitUntil(() => list.getBoundingClientRect().right <= panel.getBoundingClientRect().left &&
        popup.getBoundingClientRect().right <= window.innerWidth && popup.getBoundingClientRect().left >= 0);
      const custom = list.querySelector<HTMLButtonElement>('[data-granularity="custom"]')!;
      const range = document.createRange();
      range.selectNodeContents(custom);
      expect(range.getClientRects().length).to.equal(1);
      expect(popup.scrollWidth).to.be.at.most(popup.clientWidth + 1);
      expect(popup.getBoundingClientRect().left).to.be.lessThan(part(el, 'trigger').getBoundingClientRect().left);
      el.style.setProperty('--lr-period-picker-popup-max-inline-size', '300px');
      await waitUntil(() => popup.getBoundingClientRect().width <= 301);
      expect(panel.getBoundingClientRect().top).to.be.at.least(list.getBoundingClientRect().bottom);
    } finally {
      await setViewport(previous);
    }
  });

  it('keeps typed endpoints within bounds and commits both only on Apply', async () => {
    const el = await mount(html`<lr-period-picker value="custom:2026-03-01/2026-03-10" min="2026-01-01"
      today="2026-05-01" to-date .strings=${{ rangeStart: 'From', rangeEnd: 'To' }}></lr-period-picker>`);
    const picker = (await openPopup(el))!;
    expect(picker.captionLayout).to.equal('dropdown');
    const [from, to] = await endpoints(el);
    expect(from!.shadowRoot!.querySelector('legend')!.textContent!.trim()).to.equal('From');
    expect(to!.shadowRoot!.querySelector('legend')!.textContent!.trim()).to.equal('To');
    expect(from!.value).to.equal('2026-03-01');
    expect(to!.value).to.equal('2026-03-10');
    await expect(el).to.be.accessible();
    const outside: string[] = [];
    for (const name of ['change', 'input', 'lr-input', 'lr-change']) el.addEventListener(name, () => outside.push(name));
    const apply = part<HTMLButtonElement>(el, 'apply');
    for (const end of ['', '2026-02-28', '2026-05-02', '2026-04-15']) {
      editEndpoint(to!, end);
      await el.updateComplete;
      expect(apply.disabled).to.equal(end !== '2026-04-15');
      expect(el.value).to.equal('custom:2026-03-01/2026-03-10');
    }
    expect(picker.value).to.equal('2026-03-01/2026-04-15');
    expect(outside).to.deep.equal([]);
    apply.click();
    expect(outside).to.deep.equal(['lr-change']);
    expect(el.value).to.equal('custom:2026-03-01/2026-04-15');
  });

  it('combines typing and calendar picks in either order', async () => {
    const el = await mount();
    await openPopup(el);
    const picker = (await pressGranularity(el, 'custom'))!;
    const [from, to] = await endpoints(el);
    const edit = async (input: LyraKnownDate, value: string) => {
      editEndpoint(input, value);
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

it('omits the step buttons on request and still applies the bounds to step()', async () => {
  const el = await mount(html`<lr-period-picker without-steps value="month:2026-01"
    min="2026-01-01" max="2026-02-28"></lr-period-picker>`);
  expect(part(el, 'previous') === null).to.equal(true);
  expect(part(el, 'next') === null).to.equal(true);
  expect(el.step(-1)).to.equal(false);
  expect(el.step(1)).to.equal(true);
  expect(el.value).to.equal('month:2026-02');
  expect(el.step(1)).to.equal(false);
  el.withoutSteps = false;
  await el.updateComplete;
  expect(part<HTMLButtonElement>(el, 'previous').disabled).to.equal(false);
  expect(part<HTMLButtonElement>(el, 'next').disabled).to.equal(true);
});

it('rechecks the period bounds after a step request', async () => {
  const el = await fixture<LyraPeriodPicker>(html`<lr-period-picker value="month:2026-11"></lr-period-picker>`);
  el.addEventListener('lr-change-request', () => { el.max = '2026-11-30'; });
  expect(el.step(1)).to.equal(false);
  expect(el.value).to.equal('month:2026-11');
});

it('keeps the existing period when a request listener removes the proposed granularity', async () => {
  const el = await mount(html`<lr-period-picker value="month:2026-11" granularities="month all"></lr-period-picker>`);
  await openPopup(el);
  let changes = 0;
  el.addEventListener('lr-change', () => changes++);
  el.addEventListener('lr-change-request', () => { el.granularities = 'month'; }, { once: true });
  el.shadowRoot!.querySelector<HTMLButtonElement>('[data-granularity="all"]')!.click();
  expect(el.value).to.equal('month:2026-11');
  expect(changes).to.equal(0);
});

it('keeps a custom range draft uncommitted if a request listener tightens its upper bound', async () => {
  const el = await mount();
  await openPopup(el);
  const picker = (await pressGranularity(el, 'custom'))!;
  picker.value = '';
  await picker.updateComplete;
  for (const date of ['2026-11-03', '2026-11-12']) {
    picker.shadowRoot!.querySelector<HTMLButtonElement>(`[data-date="${date}"]`)!.click();
    await el.updateComplete;
  }
  el.addEventListener('lr-change-request', () => { el.max = '2026-11-05'; }, { once: true });
  part<HTMLButtonElement>(el, 'apply').click();
  expect(el.value).to.equal('month:2026-11');
});

it('accepts a calendar month that overlaps newly supplied bounds even if both endpoints are outside', async () => {
  const el = await mount();
  const picker = (await openPopup(el))!;
  el.addEventListener('lr-change-request', () => {
    el.min = '2026-12-10';
    el.max = '2026-12-20';
  }, { once: true });
  picker.shadowRoot!.querySelector<HTMLButtonElement>('[data-view-start="2026-12-01"]')!.click();
  expect(el.value).to.equal('month:2026-12');
});

describe('<lr-period-picker> drafts from the reported end', () => {
  type Cutoff = { name: string; toDate: boolean; today: string; max: string; reportedEnd: boolean };
  // Every case cuts 2026 at 20 November: under to-date by today or by an earlier max, or by max alone.
  const cutoffs: Cutoff[] = [
    { name: 'to-date at today', toDate: true, today: '2026-11-20', max: '', reportedEnd: true },
    { name: 'to-date at an earlier max', toDate: true, today: '2026-12-15', max: '2026-11-20', reportedEnd: true },
    { name: 'max without to-date', toDate: false, today: '2026-11-20', max: '2026-11-20', reportedEnd: false },
  ];
  type Target = { granularity: string; pickerValue: string; pick: string; value: string; start: string; nominalEnd: string };
  const targets: Target[] = [
    { granularity: 'year', pickerValue: '2026', pick: '[data-view-start="2026-01-01"]', value: 'year:2026', start: '2026-01-01', nominalEnd: '2026-12-31' },
    { granularity: 'month', pickerValue: '2026-11', pick: '[data-view-start="2026-11-01"]', value: 'month:2026-11', start: '2026-11-01', nominalEnd: '2026-11-30' },
    { granularity: 'week', pickerValue: '2026-11-16/2026-11-22', pick: '[data-date="2026-11-18"]', value: 'week:2026-11-16', start: '2026-11-16', nominalEnd: '2026-11-22' },
    { granularity: 'day', pickerValue: '2026-11-20', pick: '[data-date="2026-11-20"]', value: 'day:2026-11-20', start: '2026-11-20', nominalEnd: '2026-11-20' },
  ];
  const mountCut = (cutoff: Cutoff, value: string, min = '') => fixture<LyraPeriodPicker>(html`<lr-period-picker
    value=${value} today=${cutoff.today} max=${cutoff.max} min=${min} ?to-date=${cutoff.toDate}
    granularities="all year month week day custom" locale="en-GB" first-day-of-week="mon"></lr-period-picker>`);

  for (const cutoff of cutoffs) {
    for (const from of ['year:2026', 'month:2026-11', 'week:2026-11-16', 'day:2026-11-20', 'custom:2026-01-01/2026-11-20']) {
      it(`${cutoff.name}: seeds an applicable custom draft from ${from}`, async () => {
        const el = await mountCut(cutoff, from);
        await openPopup(el);
        await pressGranularity(el, 'custom');
        const expected = from === 'custom:2026-01-01/2026-11-20' ? '2026-01-01'
          : from.startsWith('year') ? '2026-01-01' : from.startsWith('month') ? '2026-11-01'
          : from.startsWith('week') ? '2026-11-16' : '2026-11-20';
        const [start, end] = await endpoints(el);
        expect([start!.value, end!.value]).to.deep.equal([expected, '2026-11-20']);
        const apply = part<HTMLButtonElement>(el, 'apply');
        expect(apply.disabled).to.equal(false);
        const custom = `custom:${expected}/2026-11-20`;
        if (custom === from) return;
        const changed = oneEvent(el, 'lr-change');
        apply.click();
        const { detail } = await changed;
        expect(detail.value).to.equal(custom);
        expect(detail.period).to.deep.equal({ granularity: 'custom', start: expected, end: '2026-11-20' });
      });
    }

    for (const target of targets) {
      const from = target.granularity === 'year' ? 'month:2026-11' : 'year:2026';
      it(`${cutoff.name}: switching from ${from} to ${target.granularity} selects the period holding the reported end`, async () => {
        const el = await mountCut(cutoff, from);
        await openPopup(el);
        const picker = (await pressGranularity(el, target.granularity))!;
        expect(picker.value).to.equal(target.pickerValue);
        const changed = oneEvent(el, 'lr-change');
        picker.shadowRoot!.querySelector<HTMLButtonElement>(target.pick)!.click();
        const { detail } = await changed;
        const end = cutoff.reportedEnd ? '2026-11-20' : target.nominalEnd;
        expect(detail.value).to.equal(target.value);
        expect(detail.period).to.deep.equal({ granularity: target.granularity, start: target.start, end });
        expect(el.period).to.deep.equal(detail.period);
      });
    }
  }

  it('switches back from a finer to-date period to the year and the custom range it reports', async () => {
    const el = await mountCut(cutoffs[0]!, 'month:2026-11');
    expect(el.period).to.deep.equal({ granularity: 'month', start: '2026-11-01', end: '2026-11-20' });
    await openPopup(el);
    expect((await pressGranularity(el, 'year'))!.value).to.equal('2026');
    await pressGranularity(el, 'custom');
    const [start, end] = await endpoints(el);
    expect([start!.value, end!.value]).to.deep.equal(['2026-11-01', '2026-11-20']);
    expect((await pressGranularity(el, 'week'))!.value).to.equal('2026-11-16/2026-11-22');
  });

  it('clamps the seeded custom draft to min and fills it from bounded all time', async () => {
    const el = await mountCut(cutoffs[0]!, 'year:2026', '2026-03-05');
    expect(el.period).to.deep.equal({ granularity: 'year', start: '2026-01-01', end: '2026-11-20' });
    await openPopup(el);
    await pressGranularity(el, 'custom');
    let [start, end] = await endpoints(el);
    expect([start!.value, end!.value]).to.deep.equal(['2026-03-05', '2026-11-20']);
    expect(part<HTMLButtonElement>(el, 'apply').disabled).to.equal(false);
    part<HTMLButtonElement>(el, 'trigger').click();
    await el.updateComplete;

    el.value = 'all';
    await el.updateComplete;
    await openPopup(el);
    await pressGranularity(el, 'custom');
    [start, end] = await endpoints(el);
    expect([start!.value, end!.value]).to.deep.equal(['2026-03-05', '2026-11-20']);
    expect((await pressGranularity(el, 'month'))!.value).to.equal('2026-11');
  });

  it('leaves the custom draft empty for unbounded all time', async () => {
    const el = await fixture<LyraPeriodPicker>(html`<lr-period-picker value="all" locale="en-GB"></lr-period-picker>`);
    await openPopup(el);
    await pressGranularity(el, 'custom');
    const [start, end] = await endpoints(el);
    expect([start!.value, end!.value]).to.deep.equal(['', '']);
    expect(part<HTMLButtonElement>(el, 'apply').disabled).to.equal(true);
  });

  it('steps a to-date period to whole earlier periods and reports the cut end when stepping back', async () => {
    const el = await mountCut(cutoffs[0]!, 'year:2026');
    expect(part<HTMLButtonElement>(el, 'next').disabled).to.equal(true);
    let changed = oneEvent(el, 'lr-change');
    part(el, 'previous').click();
    expect((await changed).detail.period).to.deep.equal({ granularity: 'year', start: '2025-01-01', end: '2025-12-31' });
    await el.updateComplete;
    changed = oneEvent(el, 'lr-change');
    part(el, 'next').click();
    expect((await changed).detail.period).to.deep.equal({ granularity: 'year', start: '2026-01-01', end: '2026-11-20' });
  });
});

describe('<lr-period-picker> trigger and control tokens', () => {
  const make = (style = ''): Promise<LyraPeriodPicker> =>
    fixture<LyraPeriodPicker>(html`<lr-period-picker style=${style}></lr-period-picker>`);

  it('keeps the existing typography, wrapping and sizing without tokens', async () => {
    const el = await make();
    expect(getComputedStyle(part(el, 'trigger')).fontWeight).to.equal('600');
    expect(getComputedStyle(part(el, 'label')).whiteSpace).to.equal('nowrap');
  });

  it('re-types the trigger and wraps the label through tokens', async () => {
    const el = await make(
      '--lr-period-picker-trigger-font-size: 11px; --lr-period-picker-trigger-font-weight: 400;' +
        '--lr-period-picker-label-white-space: normal; --lr-period-picker-label-line-height: 20px',
    );
    const trigger = getComputedStyle(part(el, 'trigger'));
    expect(trigger.fontSize).to.equal('11px');
    expect(trigger.fontWeight).to.equal('400');
    const label = getComputedStyle(part(el, 'label'));
    expect(label.whiteSpace).to.equal('normal');
    expect(label.lineHeight).to.equal('20px');
  });

  it('raises the trigger and step buttons to the control min block size, never below the hit area', async () => {
    const el = await make('--lr-icon-button-size: 30px; --lr-period-picker-control-min-block-size: 50px');
    for (const name of ['trigger', 'previous', 'next']) {
      expect(getComputedStyle(part(el, name)).minBlockSize, name).to.equal('50px');
    }
    const small = await make('--lr-icon-button-size: 30px; --lr-period-picker-control-min-block-size: 10px');
    for (const name of ['trigger', 'previous', 'next']) {
      expect(getComputedStyle(part(small, name)).minBlockSize, name).to.equal('30px');
    }
  });

  it('shrinks to fit in a flex toolbar without forcing a 16rem container width and exposes panel/trigger tokens', async () => {
    const toolbar = await fixture<HTMLElement>(html`<div style="display: flex; align-items: center; inline-size: 600px">
      <lr-period-picker value="year:2026" style="--lr-period-picker-trigger-gap: 14px; --lr-period-picker-panel-min-inline-size: 18rem"></lr-period-picker>
    </div>`);
    const el = toolbar.querySelector<LyraPeriodPicker>('lr-period-picker')!;
    await el.updateComplete;
    expect(getComputedStyle(el).containerType).to.equal('normal');
    expect(el.getBoundingClientRect().width).to.be.lessThan(250);
    expect(getComputedStyle(part(el, 'trigger')).columnGap).to.equal('14px');
    await openPopup(el);
    expect(getComputedStyle(part(el, 'panel')).containerType).to.equal('inline-size');
  });

  it('forwards primary calendar and custom endpoint surfaces through prefixed exportparts', async () => {
    const wrap = await fixture<HTMLDivElement>(html`<div>
      <style>
        lr-period-picker.styled::part(picker-view-item) { letter-spacing: 2px; }
        lr-period-picker.styled::part(picker-grid) { word-spacing: 4px; }
        lr-period-picker.styled::part(picker-day) { letter-spacing: 3px; }
        lr-period-picker.styled::part(endpoint-label) { letter-spacing: 5px; }
        lr-period-picker.styled::part(endpoint-input) { word-spacing: 6px; }
      </style>
      <lr-period-picker class="styled" value="month:2026-11"></lr-period-picker>
    </div>`);
    const el = wrap.querySelector<LyraPeriodPicker>('lr-period-picker')!;
    await openPopup(el);
    const picker = el.shadowRoot!.querySelector<HTMLElement & { updateComplete: Promise<boolean> }>('lr-date-picker')!;
    await picker.updateComplete;
    expect(getComputedStyle(picker.shadowRoot!.querySelector('[part~="view-item"]')!).letterSpacing).to.equal('2px');

    el.shadowRoot!.querySelector<HTMLButtonElement>('[data-granularity="custom"]')!.click();
    await el.updateComplete;
    const customPicker = el.shadowRoot!.querySelector<HTMLElement & { updateComplete: Promise<boolean> }>('lr-date-picker')!;
    const endpoint = el.shadowRoot!.querySelector<HTMLElement & { updateComplete: Promise<boolean> }>('lr-known-date')!;
    await Promise.all([customPicker.updateComplete, endpoint.updateComplete]);
    expect(getComputedStyle(customPicker.shadowRoot!.querySelector('[part~="grid"]')!).wordSpacing).to.equal('4px');
    expect(getComputedStyle(customPicker.shadowRoot!.querySelector('[part~="day"]')!).letterSpacing).to.equal('3px');
    expect(getComputedStyle(endpoint.shadowRoot!.querySelector('[part~="field-label"]')!).letterSpacing).to.equal('5px');
    expect(getComputedStyle(endpoint.shadowRoot!.querySelector('[part~="field-input"]')!).wordSpacing).to.equal('6px');
  });
});

it('starts the mode list at the padding edge of the popup', async () => {
  for (const dir of ['ltr', 'rtl']) {
    const el = await mount(html`<lr-period-picker dir=${dir} value="month:2026-03"></lr-period-picker>`);
    await openPopup(el);
    const popup = part(el, 'popup');
    const style = getComputedStyle(popup);
    const outer = popup.getBoundingClientRect();
    const list = part(el, 'granularities').getBoundingClientRect();
    const inset = dir === 'ltr' ? list.left - outer.left : outer.right - list.right;
    expect(inset, dir).to.be.closeTo(parseFloat(style.paddingInlineStart) + parseFloat(style.borderInlineStartWidth), 1);
  }
});
