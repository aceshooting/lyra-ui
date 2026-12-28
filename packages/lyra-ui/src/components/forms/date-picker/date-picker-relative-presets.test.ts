import { expect, fixture, html } from '@open-wc/testing';
import '../../lr-date-picker.js';
import '../../../translations/de/forms.js';
import '../../../translations/de/shared.js';
import type { LyraDatePicker, LyraDatePickerValueDetail, LyraDateRangePreset } from '../../lr-date-picker.js';
import type { LyraTimeInput } from '../../lr-time-input.js';

function control<T extends HTMLElement>(picker: LyraDatePicker, part: string): T {
  return picker.shadowRoot!.querySelector<T>(`[part~="${part}"]`)!;
}

it('resolves a relative preset on each activation and commits date and time together', async () => {
  const calls: Date[] = [];
  let day = '2026-03-16';
  let endTime = '11:25';
  const preset: LyraDateRangePreset = {
    label: 'Recent activity',
    id: 'recent',
    resolve(now) {
      calls.push(now);
      return { start: day, end: day, startTime: '10:25', endTime };
    },
  };
  const picker = await fixture<LyraDatePicker>(html`
    <lr-date-picker mode="range" with-time today="2026-03-16" .presets=${[preset]}></lr-date-picker>
  `);
  const changes: LyraDatePickerValueDetail[] = [];
  picker.addEventListener('lr-change', event => { changes.push(event.detail); });
  expect(calls.length).to.equal(0);
  const button = control<HTMLButtonElement>(picker, 'preset-button');
  button.click();
  await picker.updateComplete;
  expect(calls.length).to.equal(1);
  expect(Number.isFinite(calls[0]?.getTime())).to.equal(true);
  expect(picker.appliedPreset === preset).to.equal(true);
  expect(button.getAttribute('aria-pressed')).to.equal('true');
  expect(changes[0]).to.deep.equal({
    value: '2026-03-16/2026-03-16', previousValue: '', startTime: '10:25', endTime: '11:25',
  });
  day = '2026-03-17';
  endTime = '12:00';
  button.click();
  await picker.updateComplete;
  expect(calls.length).to.equal(2);
  expect(changes[1]).to.include({ value: '2026-03-17/2026-03-17', endTime: '12:00' });
});

it('edits optional time fields through the vetoable picker contract', async () => {
  const picker = await fixture<LyraDatePicker>(html`
    <lr-date-picker mode="range" with-time value="2026-03-16/2026-03-16"
      start-time="10:00" end-time="12:00" .strings=${{ rangeStart: 'From', rangeEnd: 'To' }}>
    </lr-date-picker>
  `);
  const from = control<LyraTimeInput>(picker, 'start-time');
  const to = control<LyraTimeInput>(picker, 'end-time');
  await Promise.all([from.updateComplete, to.updateComplete]);
  expect(from.shadowRoot?.querySelector('[part~="form-control-label"]')?.textContent?.trim()).to.equal('From');
  expect(to.shadowRoot?.querySelector('[part~="form-control-label"]')?.textContent?.trim()).to.equal('To');
  const changes: LyraDatePickerValueDetail[] = [];
  picker.addEventListener('lr-change', event => { changes.push(event.detail); });
  const edit = (value: string) => {
    to.value = value;
    to.dispatchEvent(new Event('change', { bubbles: true, composed: true }));
    to.dispatchEvent(new CustomEvent('lr-change', { detail: { value }, bubbles: true, composed: true }));
  };
  edit('09:59');
  expect(to.value).to.equal('12:00');
  picker.addEventListener('lr-change-request', event => event.preventDefault(), { once: true });
  edit('11:30');
  expect(to.value).to.equal('12:00');
  expect(changes).to.deep.equal([]);
  edit('11:30');
  expect(to.value).to.equal('11:30');
  expect(changes).to.deep.equal([{
    value: '2026-03-16/2026-03-16', previousValue: '2026-03-16/2026-03-16', startTime: '10:00', endTime: '11:30',
  }]);
  await expect(picker).to.be.accessible();
});

it('retains the date-only selection and events when time controls are off', async () => {
  const picker = await fixture<LyraDatePicker>(html`
    <lr-date-picker mode="range" today="2026-03-16" value="2026-03-16" .presets=${[
      { label: 'Week', resolve: () => ({ start: '2026-03-16', end: '2026-03-22', startTime: '08:00' }) },
    ]}></lr-date-picker>
  `);
  const changes: LyraDatePickerValueDetail[] = [];
  picker.addEventListener('lr-change', event => { changes.push(event.detail); });
  control<HTMLButtonElement>(picker, 'preset-button').click();
  expect(picker.shadowRoot!.querySelector('lr-time-input') === null).to.equal(true);
  expect(picker.startTime).to.equal('');
  expect(changes).to.deep.equal([{ value: '2026-03-16/2026-03-22', previousValue: '2026-03-16' }]);
});

it('renders the picker locale in composed clock fields and preserves ISO times across locale changes', async () => {
  const picker = await fixture<LyraDatePicker>(html`
    <lr-date-picker mode="range" with-time lang="en" locale="de"
      value="2026-03-16/2026-03-16" start-time="13:45" end-time="16:30"></lr-date-picker>
  `);
  const start = control<LyraTimeInput>(picker, 'start-time');
  const end = control<LyraTimeInput>(picker, 'end-time');
  await Promise.all([start.updateComplete, end.updateComplete]);
  const hour = () => start.shadowRoot!.querySelector('[data-segment="hour"]')?.getAttribute('aria-valuenow');
  const dayPeriod = () => start.shadowRoot!.querySelector('[data-segment="dayPeriod"]') !== null;
  expect(hour()).to.equal('13');
  expect(dayPeriod()).to.equal(false);
  picker.locale = 'en';
  await picker.updateComplete;
  await Promise.all([start.updateComplete, end.updateComplete]);
  expect(hour()).to.equal('1');
  expect(dayPeriod()).to.equal(true);
  expect(start.value).to.equal('13:45');
  expect(end.value).to.equal('16:30');
  expect(picker.startTime).to.equal('13:45');
  expect(picker.endTime).to.equal('16:30');
  const changes: LyraDatePickerValueDetail[] = [];
  picker.addEventListener('lr-change', event => { changes.push(event.detail); });
  start.shadowRoot!.querySelector('[data-segment="hour"]')!.dispatchEvent(
    new KeyboardEvent('keydown', { key: 'ArrowUp', bubbles: true, composed: true, cancelable: true }),
  );
  expect(picker.startTime).to.equal('14:45');
  expect(changes).to.deep.equal([{
    value: '2026-03-16/2026-03-16', previousValue: '2026-03-16/2026-03-16', startTime: '14:45', endTime: '16:30',
  }]);
});

for (const dir of ['ltr', 'rtl']) {
  it(`places presets at inline start in ${dir} and stacks them under narrow allocation`, async () => {
    const picker = await fixture<LyraDatePicker>(html`
      <lr-date-picker mode="range" presets-placement="start" dir=${dir} size="s" today="2026-03-16"
        style="inline-size:560px" .presets=${[
          { label: 'Today', start: '2026-03-16', end: '2026-03-16' },
          { label: 'Yesterday', start: '2026-03-15', end: '2026-03-15' },
        ]}></lr-date-picker>
    `);
    const list = control(picker, 'presets');
    const calendar = control(picker, 'months');
    const listRect = list.getBoundingClientRect();
    const calendarRect = calendar.getBoundingClientRect();
    expect(getComputedStyle(list).flexDirection).to.equal('column');
    expect(listRect.top).to.be.closeTo(calendarRect.top, 1);
    expect(dir === 'ltr' ? listRect.right <= calendarRect.left : calendarRect.right <= listRect.left).to.equal(true);
    picker.style.inlineSize = '260px';
    expect(list.getBoundingClientRect().bottom).to.be.at.most(calendar.getBoundingClientRect().top + 1);
  });
}

it('passes the supplied reporting day to relative presets and keeps a committed range when resolution fails', async () => {
  const anchorDays: number[][] = [];
  const valid: LyraDateRangePreset = { label: 'Reporting day', resolve(anchor) {
    anchorDays.push([anchor.getFullYear(), anchor.getMonth() + 1, anchor.getDate()]);
    return { start: '2024-12-31', end: '2025-01-01', startTime: '08:00', endTime: '17:00' };
  } };
  const accessor = Object.defineProperty({ end: '2024-12-31' }, 'start', { get() { throw new Error('Unreadable'); } });
  const invalid = [
    { label: 'Throws', resolve() { throw new Error('Unavailable'); } },
    { label: 'No bounds', resolve: () => null },
    { label: 'Accessor', resolve: () => accessor },
    { label: 'Invalid time', resolve: () => ({ start: '2024-12-30', end: '2024-12-31', startTime: '26:30' }) },
    { label: 'Bad callback', resolve: 'invalid' },
  ];
  const picker = await fixture<LyraDatePicker>(html`<lr-date-picker time-zone="Pacific/Kiritimati" today="2024-12-31"
    mode="range" with-time .presets=${[valid, ...invalid]}></lr-date-picker>`);
  const buttons = [...picker.shadowRoot!.querySelectorAll<HTMLButtonElement>('[part="preset-button"]')];
  expect(buttons.length).to.equal(5);
  let changes = 0;
  picker.addEventListener('lr-change', () => changes++);
  for (const button of buttons) button.click();
  expect(anchorDays).to.deep.equal([[2024, 12, 31]]);
  expect(picker.value).to.equal('2024-12-31/2025-01-01');
  expect(picker.startTime).to.equal('08:00');
  expect(picker.appliedPreset === valid).to.equal(true);
  expect(changes).to.equal(1);
});

it('revalidates completed ranges and coarse selections after change-request listeners revise constraints', async () => {
  const picker = await fixture<LyraDatePicker>(html`<lr-date-picker mode="range" today="2026-03-16" value="2026-03-16"></lr-date-picker>`);
  const root = picker.shadowRoot!;
  const end = root.querySelector<HTMLButtonElement>('[data-date="2026-03-18"]')!;
  picker.addEventListener('lr-change-request', () => { picker.max = '2026-03-17'; }, { once: true });
  end.click();
  expect(picker.value).to.equal('2026-03-16');
  picker.max = '';
  picker.granularity = 'month';
  picker.value = '2026-03';
  await picker.updateComplete;
  picker.addEventListener('lr-change-request', () => { picker.min = '2026-05-01'; }, { once: true });
  root.querySelector<HTMLButtonElement>('[data-view-start="2026-04-01"]')!.click();
  expect(picker.value).to.equal('2026-03');
});

it('drops an overnight end time when the second click makes the interval one day and rechecks edited times after a request', async () => {
  const picker = await fixture<LyraDatePicker>(html`<lr-date-picker mode="range" with-time value="2026-03-16"
    start-time="21:00" end-time="07:00"></lr-date-picker>`);
  const day = () => picker.shadowRoot!.querySelector<HTMLButtonElement>('[data-date="2026-03-16"]')!;
  const committed: LyraDatePickerValueDetail[] = [];
  picker.addEventListener('lr-change', event => committed.push(event.detail));
  day().click();
  expect(picker.value).to.equal('2026-03-16/2026-03-16');
  expect(committed[0]).to.include({ startTime: '21:00', endTime: '' });
  picker.value = '2026-03-16';
  picker.startTime = '08:00';
  picker.endTime = '18:00';
  await picker.updateComplete;
  picker.addEventListener('lr-change-request', () => { picker.endTime = '06:00'; }, { once: true });
  day().click();
  expect(picker.value).to.equal('2026-03-16');
  expect(committed.length).to.equal(1);
});

it('matches a static preset only when its bounds and both selected times match', async () => {
  const preset = { label: 'Shift', start: '2026-03-16', end: '2026-03-17', startTime: '09:00', endTime: '17:00' };
  const untimed = { label: 'Whole day', start: '2026-03-18', end: '2026-03-18', endTime: undefined };
  const picker = await fixture<LyraDatePicker>(html`<lr-date-picker mode="range" with-time
    value="2026-03-16/2026-03-17" start-time="09:00" end-time="18:00" .presets=${[preset, untimed]}>
  </lr-date-picker>`);
  const button = control<HTMLButtonElement>(picker, 'preset-button');
  expect(button.getAttribute('aria-pressed')).to.equal('false');
  picker.endTime = '17:00';
  await picker.updateComplete;
  expect(button.getAttribute('aria-pressed')).to.equal('true');
  picker.shadowRoot!.querySelectorAll<HTMLButtonElement>('[part="preset-button"]')[1]!.click();
  expect(picker.value).to.equal('2026-03-18/2026-03-18');
  expect(picker.endTime).to.equal('');
});

it('settles the localized clock fields when time editing is enabled on an existing range', async () => {
  const picker = await fixture<LyraDatePicker>(html`
    <lr-date-picker mode="range" value="2026-03-16/2026-03-18" start-time="08:30"></lr-date-picker>`);
  expect(picker.shadowRoot!.querySelector('[part="start-time"]') === null).to.equal(true);
  picker.withTime = true;
  await picker.updateComplete;
  const start = control<LyraTimeInput>(picker, 'start-time');
  expect(start.matches(':defined')).to.equal(true);
  expect(start.value).to.equal('08:30');
  expect(Boolean(start.shadowRoot?.querySelector('input'))).to.equal(true);
  picker.withTime = false;
  await picker.updateComplete;
  expect(picker.shadowRoot!.querySelector('[part="start-time"]') === null).to.equal(true);
});

it('limits a range only while its end is still to be picked', async () => {
  for (const [value, limited] of [['2026-03-16/', false], ['2026-03-16', true]] as const) {
    for (const attribute of ['min-range', 'max-range']) {
      const picker = await fixture<LyraDatePicker>(html`<lr-date-picker mode="range" today="2026-03-16" value=${value}></lr-date-picker>`);
      picker.setAttribute(attribute, '3');
      await picker.updateComplete;
      const day = (iso: string) => picker.shadowRoot!.querySelector<HTMLButtonElement>(`[data-date="${iso}"]`)!.disabled;
      expect(day(attribute === 'min-range' ? '2026-03-17' : '2026-03-25'), `${attribute} with ${value}`).to.equal(limited);
    }
  }
});

it('keeps the open end of a finished range when its start time is edited', async () => {
  const picker = await fixture<LyraDatePicker>(html`<lr-date-picker mode="range" with-time value="2026-03-16/" start-time="10:00"></lr-date-picker>`);
  const requests: string[] = [];
  const changes: LyraDatePickerValueDetail[] = [];
  picker.addEventListener('lr-change-request', event => { requests.push(event.detail.value); });
  picker.addEventListener('lr-change', event => { changes.push(event.detail); });
  const start = control<LyraTimeInput>(picker, 'start-time');
  start.dispatchEvent(new CustomEvent('lr-change', { detail: { value: '11:30' }, bubbles: true, composed: true }));
  expect(picker.value).to.equal('2026-03-16/');
  expect(picker.startTime).to.equal('11:30');
  expect(requests).to.deep.equal(['2026-03-16/']);
  expect(changes.map(({ value, startTime }) => [value, startTime])).to.deep.equal([['2026-03-16/', '11:30']]);
});

it('applies only the preset that its button shows', async () => {
  const preset = (label: string, month: string) => ({ label, start: `2026-${month}-01`, end: `2026-${month}-20` });
  const picker = await fixture<LyraDatePicker>(html`<lr-date-picker mode="range" .presets=${[preset('January', '01')]}></lr-date-picker>`);
  const button = control<HTMLButtonElement>(picker, 'preset-button');
  picker.presets = [preset('February', '02')];
  button.click();
  expect(picker.value, 'the button still reads January').to.equal('');
  await picker.updateComplete;
  control<HTMLButtonElement>(picker, 'preset-button').click();
  expect(picker.value).to.equal('2026-02-01/2026-02-20');
});
