// Interaction state, hostile collections, granularity changes, stacked dismissal, popup motion and
// read-only key/picker handling for lr-date-input.
import { expect, fixture, html } from '@open-wc/testing';
import '../../lr-date-input.js';
import type { LyraDateInput } from '../../lr-date-input.js';
import type { LyraDatePicker } from '../../lr-date-picker.js';
import { DATE_INPUT_DRAFT } from '../../../internal/date-time-value.js';

const inner = (el: LyraDateInput): HTMLInputElement =>
  el.shadowRoot!.querySelector<HTMLInputElement>('[part="input"]')!;

const userInvalid = (el: LyraDateInput): boolean => el.matches(':state(user-invalid)');

describe('lr-date-input interaction state', () => {
  it('marks aria-invalid and :state(user-invalid) together for a custom interaction event', async () => {
    const el = await fixture<LyraDateInput>(html`<lr-date-input required></lr-date-input>`);
    el.assumeInteractionOn = ['keydown'];
    await el.updateComplete;
    el.dispatchEvent(new KeyboardEvent('keydown', { key: 'a', bubbles: true }));
    await el.updateComplete;
    expect(inner(el).getAttribute('aria-invalid')).to.equal('true');
    expect(userInvalid(el)).to.equal(true);
  });

  it('lets an empty assumeInteractionOn opt out of input-driven interaction everywhere', async () => {
    const el = await fixture<LyraDateInput>(html`<lr-date-input required></lr-date-input>`);
    el.assumeInteractionOn = [];
    await el.updateComplete;
    el.dispatchEvent(new Event('input', { bubbles: true }));
    await el.updateComplete;
    expect([inner(el).getAttribute('aria-invalid'), userInvalid(el)]).to.deep.equal(['false', false]);
  });

  it('never reports aria-invalid while barred from validation', async () => {
    const el = await fixture<LyraDateInput>(html`<lr-date-input value="2026-07-15"></lr-date-input>`);
    el.setCustomValidity('Taken');
    el.reportValidity();
    await el.updateComplete;
    expect(inner(el).getAttribute('aria-invalid')).to.equal('true');
    el.disabled = true;
    await el.updateComplete;
    expect(inner(el).getAttribute('aria-invalid'), 'disabled').to.equal('false');
    el.disabled = false;
    el.readonly = true;
    await el.updateComplete;
    expect(inner(el).getAttribute('aria-invalid'), 'readonly').to.equal('false');
  });

  it('survives hostile assumeInteractionOn collections', async () => {
    const el = await fixture<LyraDateInput>(html`<lr-date-input></lr-date-input>`);
    const revocable = Proxy.revocable<string[]>([], {});
    revocable.revoke();
    el.assumeInteractionOn = revocable.proxy;
    await el.updateComplete;
    el.assumeInteractionOn = new Proxy(['blur'], {
      get(target, key, receiver): unknown {
        if (key !== 'length') throw new Error('hostile');
        return Reflect.get(target, key, receiver);
      },
    });
    await el.updateComplete;
    const priv = el as unknown as { interactionListeners: Map<string, EventListener> };
    expect([...priv.interactionListeners.keys()]).to.deep.equal(['blur']);
  });
});

describe('lr-date-input presets', () => {
  const preset = { label: 'First week', start: '2026-01-01', end: '2026-01-07' };

  it('renders a live proxy preset list without reading through its traps', async () => {
    const el = await fixture<LyraDateInput>(html`<lr-date-input mode="range" presets-placement="start" open></lr-date-input>`);
    el.presets = new Proxy([preset], {
      get(target, key, receiver): unknown {
        if (key === 'length') throw new Error('hostile');
        return Reflect.get(target, key, receiver);
      },
    });
    await el.updateComplete;
    const popup = el.shadowRoot!.querySelector<HTMLElement>('[part="popup"]')!;
    expect(popup.hasAttribute('data-side-presets')).to.equal(true);
  });

  it('reserves no side preset column for presets the picker cannot render', async () => {
    const el = await fixture<LyraDateInput>(html`<lr-date-input mode="range" presets-placement="start"
      .presets=${[{ label: '   ', start: '2026-01-01', end: '2026-01-07' }]} open></lr-date-input>`);
    const popup = el.shadowRoot!.querySelector<HTMLElement>('[part="popup"]')!;
    expect(popup.hasAttribute('data-side-presets')).to.equal(false);
  });
});

describe('lr-date-input granularity changes', () => {
  it('keeps the selected period when the granularity changes', async () => {
    const el = await fixture<LyraDateInput>(html`<lr-date-input granularity="month"></lr-date-input>`);
    el.value = '2026-07';
    el.granularity = 'year';
    expect(el.value).to.equal('2026');
    el.granularity = 'month';
    expect(el.value).to.equal('2026-01');
    el.value = '2026-07';
    el.granularity = 'day';
    expect(el.value).to.equal('2026-07-01');
    expect(el.matches(':state(blank)')).to.equal(false);
  });

  it('applies minRange and maxRange to day ranges only', async () => {
    const el = await fixture<LyraDateInput>(html`<lr-date-input granularity="week" mode="range"
      first-day-of-week="sun" max-range="7" min-range="20" value="2026-03-01/2026-03-14"></lr-date-input>`);
    expect(el.value).to.equal('2026-03-01/2026-03-14');
    expect(el.validity.valid).to.equal(true);
  });

  it('states a range limit as a plain number where the engine has no unit formatting', async () => {
    const original = Intl.NumberFormat;
    Intl.NumberFormat = new Proxy(original, {
      construct(target, [locales, options]: [string?, Intl.NumberFormatOptions?]) {
        if (options?.style === 'unit') throw new RangeError('Invalid unit argument');
        return new target(locales, options);
      },
    });
    try {
      const el = await fixture<LyraDateInput>(html`<lr-date-input lang="en-ZW" mode="range" max-range="7"
        value="2026-03-01/2026-03-14"></lr-date-input>`);
      expect(el.validity.rangeOverflow).to.equal(true);
      expect(el.validationMessage).to.match(/7/).and.not.match(/day/);
    } finally { Intl.NumberFormat = original; }
  });

  it('reports unparseable period text as bad input, not as a blank draft', async () => {
    const el = await fixture<LyraDateInput>(html`<lr-date-input granularity="month" value="2026-07"></lr-date-input>`);
    inner(el).value = 'not a month';
    expect(el[DATE_INPUT_DRAFT]()).to.equal(null);
  });

  it('rebases a clamped first week without spilling into the next week', async () => {
    const el = await fixture<LyraDateInput>(html`<lr-date-input granularity="week" mode="range"
      first-day-of-week="sun"></lr-date-input>`);
    el.value = '0000-01-01/0000-01-01';
    await el.updateComplete;
    expect(el.value).to.equal('0000-01-01/0000-01-01');
    el.firstDayOfWeek = 'mon';
    await el.updateComplete;
    expect(el.value).to.equal('0000-01-01/0000-01-02');
  });
});

describe('lr-date-input shortened boundary weeks and single-mode spans', () => {
  for (const [from, to, week, rebased] of [
    ['mon', 'sun', '0000-01-01/0000-01-02', '0000-01-01/0000-01-01'],
    ['thu', 'mon', '0000-01-01/0000-01-05', '0000-01-03/0000-01-09'],
    ['tue', 'thu', '9999-12-28/9999-12-31', '9999-12-23/9999-12-29'],
    ['sun', 'tue', '9999-12-26/9999-12-31', '9999-12-28/9999-12-31'],
  ] as const) {
    it(`keeps the single week ${week} a single week from ${from} to ${to}`, async () => {
      const el = await fixture<LyraDateInput>(html`<lr-date-input granularity="week" mode="range"
        first-day-of-week=${from}></lr-date-input>`);
      el.value = week;
      await el.updateComplete;
      expect(el.value).to.equal(week);
      el.firstDayOfWeek = to;
      await el.updateComplete;
      expect(el.value).to.equal(rebased);
    });
  }

  it('keeps the first day of a selected week when single mode switches to days', async () => {
    const el = await fixture<LyraDateInput>(html`<lr-date-input granularity="week" first-day-of-week="mon"></lr-date-input>`);
    el.value = '2026-07-06/2026-07-12';
    el.granularity = 'day';
    expect(el.value).to.equal('2026-07-06');
    expect(el.validity.badInput).to.equal(false);
    el.granularity = 'week';
    expect(el.value).to.equal('2026-07-06/2026-07-12');
    el.mode = 'range';
    el.granularity = 'day';
    expect(el.value, 'range mode keeps both days').to.equal('2026-07-06/2026-07-12');
  });
});

describe('lr-date-input value accessors', () => {
  it('never writes half a range for dates outside 0000-9999 or hostile ranges', async () => {
    const el = await fixture<LyraDateInput>(html`<lr-date-input mode="range"></lr-date-input>`);
    el.valueAsRange = { from: new Date(2026, 6, 15), to: new Date(10000, 0, 1) };
    expect(el.value).to.equal('2026-07-15');
    el.valueAsRange = new Proxy({}, { get(): never { throw new Error('hostile'); } }) as never;
    expect(el.value).to.equal('');
  });
});

describe('lr-date-input stacked dismissal', () => {
  it('stays open for a press inside a higher stacked popup', async () => {
    const wrapper = await fixture<HTMLDivElement>(html`<div>
      <lr-date-input id="lower"></lr-date-input><lr-date-input id="upper"></lr-date-input>
    </div>`);
    const lower = wrapper.querySelector<LyraDateInput>('#lower')!;
    const upper = wrapper.querySelector<LyraDateInput>('#upper')!;
    await lower.show();
    await upper.show();
    expect([lower.open, upper.open]).to.deep.equal([true, true]);
    const popup = upper.shadowRoot!.querySelector<HTMLElement>('[part="popup"]')!;
    popup.dispatchEvent(new PointerEvent('pointerdown', { bubbles: true, composed: true }));
    await lower.updateComplete;
    expect([lower.open, upper.open]).to.deep.equal([true, true]);
    document.body.dispatchEvent(new PointerEvent('pointerdown', { bubbles: true, composed: true }));
    await upper.updateComplete;
    expect([lower.open, upper.open], 'an outside press closes the topmost popup first').to.deep.equal([true, false]);
  });
});

describe('lr-date-input popup motion', () => {
  it('times the popup with a duration token and ignores presses while closed', async () => {
    const el = await fixture<LyraDateInput>(html`<lr-date-input></lr-date-input>`);
    const popup = el.shadowRoot!.querySelector<HTMLElement>('[part="popup"]')!;
    expect(getComputedStyle(popup).pointerEvents).to.equal('none');
    await el.show();
    const style = getComputedStyle(popup);
    expect(style.transitionDuration.split(',').some((part) => Number.parseFloat(part) > 0)).to.equal(true);
    expect(style.pointerEvents).to.equal('auto');
  });
});

describe('lr-date-input read-only and pasted text', () => {
  it('reformats a pasted ISO date that equals the committed value', async () => {
    const el = await fixture<LyraDateInput>(html`<lr-date-input value="2026-07-15"></lr-date-input>`);
    const shown = inner(el).value;
    expect(shown).not.to.equal('2026-07-15');
    inner(el).value = '2026-07-15';
    inner(el).dispatchEvent(new Event('change'));
    await el.updateComplete;
    expect(inner(el).value).to.equal(shown);
  });

  it('leaves Alt+ArrowDown to the platform while readonly', async () => {
    const el = await fixture<LyraDateInput>(html`<lr-date-input readonly></lr-date-input>`);
    const event = new KeyboardEvent('keydown', { key: 'ArrowDown', altKey: true, bubbles: true, composed: true, cancelable: true });
    inner(el).dispatchEvent(event);
    expect([event.defaultPrevented, el.open]).to.deep.equal([false, false]);
  });

  it('ignores nested picker commits while readonly', async () => {
    const el = await fixture<LyraDateInput>(html`<lr-date-input value="2026-07-15"></lr-date-input>`);
    await el.show();
    const picker = el.shadowRoot!.querySelector('lr-date-picker') as LyraDatePicker;
    el.readonly = true;
    await el.updateComplete;
    picker.value = '2026-08-01';
    picker.dispatchEvent(new InputEvent('input', { bubbles: true, composed: true }));
    picker.dispatchEvent(new Event('change', { bubbles: true, composed: true }));
    expect(el.value).to.equal('2026-07-15');
  });
});

it('answers a very long paste at once, in a single and in a range field', async () => {
  for (const mode of ['single', 'range'] as const) {
    const value = mode === 'range' ? '2026-07-01/2026-07-15' : '2026-07-15';
    const el = await fixture<LyraDateInput>(html`<lr-date-input mode=${mode} value=${value}></lr-date-input>`);
    const input = inner(el);
    const shown = input.value;
    for (const filler of [' ', ',', '(']) {
      const label = `${mode} ${JSON.stringify(filler)}`;
      input.value = `2026-02-01${filler.repeat(100_000)}2026-02-05`;
      const start = performance.now();
      input.dispatchEvent(new Event('input', { bubbles: true, composed: true }));
      void el[DATE_INPUT_DRAFT]();
      input.dispatchEvent(new Event('change', { bubbles: true }));
      await el.updateComplete;
      expect(performance.now() - start, label).to.be.below(1000);
      expect(el.value, label).to.equal(value);
      expect(input.value, label).to.equal(shown);
      expect(el.validity.badInput, label).to.equal(true);
    }
  }
});
