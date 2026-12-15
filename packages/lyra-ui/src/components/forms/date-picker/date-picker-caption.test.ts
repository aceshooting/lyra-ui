import { expect, fixture, html } from '@open-wc/testing';
import { expectLocaleFallback } from '../../../../test/expected-locale-fallbacks.js';
import '../../lr-date-picker.js';
import type { LyraDatePicker } from '../../lr-date-picker.js';

const root = (el: LyraDatePicker): ShadowRoot => el.shadowRoot!;
const select = (el: LyraDatePicker, part: 'month-select' | 'year-select'): HTMLSelectElement | null =>
  root(el).querySelector<HTMLSelectElement>(`[part="${part}"]`);
const optionTexts = (element: HTMLSelectElement): string[] =>
  Array.from(element.options, (option) => option.textContent.trim());
const disabledOptions = (element: HTMLSelectElement): string[] =>
  Array.from(element.options).filter((option) => option.disabled).map((option) => option.value);
const shownDays = (el: LyraDatePicker): string[] =>
  Array.from(root(el).querySelectorAll('[part~="day"]'), (cell) => cell.getAttribute('data-date')!);

async function choose(el: LyraDatePicker, element: HTMLSelectElement, value: string): Promise<void> {
  element.value = value;
  element.dispatchEvent(new Event('change', { bubbles: true }));
  await el.updateComplete;
}

function recordEvents(el: LyraDatePicker): string[] {
  const log: string[] = [];
  for (const name of ['lr-change-request', 'input', 'change', 'lr-change', 'lr-view-change'] as const)
    el.addEventListener(name, () => log.push(name));
  return log;
}

// The RTL fixture formats with a locale whose catalog this file does not register.
expectLocaleFallback('ar-EG', ['datePickerTitleDescription', 'knownDateMonth', 'knownDateYear', 'nextMonth', 'previousMonth']);

describe('lr-date-picker caption layout', () => {
  it('keeps the label title by default, with a decorative caret and a localized description', async () => {
    const el = await fixture<LyraDatePicker>(html`<lr-date-picker focused-date="2026-05-14"></lr-date-picker>`);
    expect(el.captionLayout).to.equal('label');
    expect(el.hasAttribute('caption-layout')).to.equal(false);
    expect(select(el, 'month-select') === null).to.equal(true);
    expect(select(el, 'year-select') === null).to.equal(true);
    const title = root(el).querySelector<HTMLButtonElement>('[part="title"]')!;
    expect(title.querySelector('[part="month-label"]')!.textContent.trim()).to.equal('May 2026');
    expect(title.querySelector('.caret')!.getAttribute('aria-hidden')).to.equal('true');
    const description = root(el).getElementById(title.getAttribute('aria-describedby')!)!;
    expect(description.textContent.trim()).to.equal('Choose month and year');
    await expect(el).shadowDom.to.be.accessible();
    title.click();
    await el.updateComplete;
    expect(el.view).to.equal('months');

    const overridden = await fixture<LyraDatePicker>(html`<lr-date-picker
      .strings=${{ datePickerTitleDescription: 'Choisir le mois' }}></lr-date-picker>`);
    const overriddenTitle = root(overridden).querySelector('[part="title"]')!;
    expect(root(overridden).getElementById(overriddenTitle.getAttribute('aria-describedby')!)!.textContent.trim())
      .to.equal('Choisir le mois');
  });

  it('moves the view, never the value, from month and year selects', async () => {
    const el = await fixture<LyraDatePicker>(html`<lr-date-picker caption-layout="dropdown"
      value="2026-05-14"></lr-date-picker>`);
    const months = select(el, 'month-select')!;
    const years = select(el, 'year-select')!;
    expect(months.getAttribute('aria-label')).to.equal('Month');
    expect(years.getAttribute('aria-label')).to.equal('Year');
    expect(months.options).to.have.length(12);
    expect(months.value).to.equal('4');
    expect(years.value).to.equal('2026');
    expect(root(el).querySelector('[part="title"]') === null).to.equal(true);
    const grid = root(el).querySelector('[part="grid"]')!;
    expect(root(el).getElementById(grid.getAttribute('aria-labelledby')!)!.textContent.trim()).to.equal('May 2026');
    await expect(el).shadowDom.to.be.accessible();

    const log = recordEvents(el);
    const views: string[] = [];
    el.addEventListener('lr-view-change', (event) => {
      const { view, date } = event.detail;
      views.push(`${view} ${date.getFullYear()}-${date.getMonth() + 1}`);
    });
    await choose(el, months, '7');
    expect(shownDays(el)).to.include('2026-08-31');
    await choose(el, years, '2028');
    expect(shownDays(el)).to.include('2028-08-01');
    expect(el.value).to.equal('2026-05-14');
    expect(log).to.deep.equal(['lr-view-change', 'lr-view-change']);
    expect(views).to.deep.equal(['days 2026-8', 'days 2028-8']);

    root(el).querySelector<HTMLButtonElement>('[part="next"]')!.click();
    await el.updateComplete;
    expect(select(el, 'month-select')!.value, 'paging updates the selects').to.equal('8');
    expect(select(el, 'year-select')!.value).to.equal('2028');
  });

  it('lists years from min to max and disables months with no selectable day', async () => {
    const el = await fixture<LyraDatePicker>(html`<lr-date-picker caption-layout="dropdown"
      min="2024-03-10" max="2027-06-30" focused-date="2024-04-01"></lr-date-picker>`);
    expect(Array.from(select(el, 'year-select')!.options, (option) => option.value))
      .to.deep.equal(['2024', '2025', '2026', '2027']);
    expect(disabledOptions(select(el, 'month-select')!)).to.deep.equal(['0', '1']);

    const open = await fixture<LyraDatePicker>(html`<lr-date-picker caption-layout="dropdown-years"
      focused-date="2026-05-14" disable-future today="2026-05-14"></lr-date-picker>`);
    const years = select(open, 'year-select')!;
    expect(years.options).to.have.length(201);
    expect(years.options[0]!.value).to.equal('1926');
    expect(years.options[200]!.value).to.equal('2126');
    expect(disabledOptions(years)[0]).to.equal('2027');
    expect(select(open, 'month-select') === null).to.equal(true);
    expect(root(open).querySelector('.caption [part="month-label"]')!.textContent.trim()).to.equal('May');
  });

  it('caps a wide explicit year range at 100 years each side and disables the displayed unavailable period', async () => {
    const el = await fixture<LyraDatePicker>(html`<lr-date-picker caption-layout="dropdown"
      min="1800-01-01" max="2200-12-31" focused-date="2026-04-15"
      .isDateDisabled=${() => true}></lr-date-picker>`);
    const years = select(el, 'year-select')!;
    expect(years.options[0]!.value).to.equal('1926');
    expect(years.options[years.options.length - 1]!.value).to.equal('2126');
    expect(years.selectedOptions[0]!.disabled).to.equal(true);
    expect(select(el, 'month-select')!.selectedOptions[0]!.disabled).to.equal(true);
  });

  it('names the displayed year when paging beyond a bound', async () => {
    const el = await fixture<LyraDatePicker>(html`<lr-date-picker caption-layout="dropdown"
      min="2026-01-01" max="2027-12-31" focused-date="2026-01-01"></lr-date-picker>`);
    root(el).querySelector<HTMLButtonElement>('[part="previous"]')!.click();
    await el.updateComplete;
    const years = select(el, 'year-select')!;
    expect(years.value).to.equal('2025');
    expect(years.selectedOptions[0]!.disabled).to.equal(true);
    await choose(el, years, '2026');
    expect(shownDays(el)).to.include('2026-12-01');
  });

  it('shows a single month select with dropdown-months and keeps the second month on its label', async () => {
    const el = await fixture<LyraDatePicker>(html`<lr-date-picker caption-layout="dropdown-months" months="2"
      mode="range" value="2026-05-14"></lr-date-picker>`);
    expect(root(el).querySelectorAll('[part="month-select"]')).to.have.length(1);
    expect(select(el, 'year-select') === null).to.equal(true);
    expect(root(el).querySelector('.caption [part="month-label"]')!.textContent.trim()).to.equal('2026');
    const titles = root(el).querySelectorAll('[part="title"]');
    expect(titles).to.have.length(1);
    expect(titles[0]!.textContent.trim()).to.equal('June 2026');
    await choose(el, select(el, 'month-select')!, '9');
    expect(root(el).querySelector('[part="title"]')!.textContent.trim()).to.equal('November 2026');
    expect(el.value, 'a pending range start survives navigation').to.equal('2026-05-14');
  });

  it('uses locale month names and year numerals, also under RTL', async () => {
    const el = await fixture<LyraDatePicker>(html`<lr-date-picker caption-layout="dropdown" dir="rtl"
      locale="ar-EG" value="2026-05-14"></lr-date-picker>`);
    const years = select(el, 'year-select')!;
    const expectedYear = new Intl.DateTimeFormat('ar-EG', { year: 'numeric' }).format(new Date(2026, 0, 1));
    expect(years.options[years.selectedIndex]!.textContent.trim()).to.equal(expectedYear);
    const months = select(el, 'month-select')!;
    const expectedMonth = new Intl.DateTimeFormat('ar-EG', { month: 'long' }).format(new Date(2026, 4, 1));
    expect(optionTexts(months)[4]).to.equal(expectedMonth);
    await choose(el, months, '0');
    expect(shownDays(el)).to.include('2026-01-31');
    await expect(el).shadowDom.to.be.accessible();
  });

  it('has no effect under month or year granularity and normalizes unknown layouts', async () => {
    const el = await fixture<LyraDatePicker>(html`<lr-date-picker caption-layout="dropdown"
      granularity="month" value="2026-05"></lr-date-picker>`);
    expect(select(el, 'month-select') === null).to.equal(true);
    expect(select(el, 'year-select') === null).to.equal(true);

    const unknown = await fixture<LyraDatePicker>(html`<lr-date-picker caption-layout="wheel"></lr-date-picker>`);
    expect(unknown.captionLayout).to.equal('label');
    expect(root(unknown).querySelector('[part="title"]')).to.exist;
  });
});
