import { expectLocaleFallback } from '../../../../test/expected-locale-fallbacks.js';
import { expect, fixture, html, oneEvent, waitUntil } from '@open-wc/testing';
import { sendKeys } from '@web/test-runner-commands';
import { roundedCenterOf } from '../../../../test/geometry.js';
import { hoverUntilMatched, resetMouse, sendMouse } from '../../../../test/wtr-mouse.js';
import { focusByKeyboard } from '../../../../test/wtr-focus.js';
import '../../lr-time-input.js';
import type { LyraTimeInput } from './time-input.class.js';

type DescribedTimeInput = HTMLElement & {
  ariaDescribedByElements?: readonly Element[] | null;
};

function hasDescribedByElementReflection(target: HTMLElement): boolean {
  return Reflect.has(target, 'ariaDescribedByElements');
}

function describedByIds(target: HTMLElement): string[] {
  const reflected = target as DescribedTimeInput;
  if (hasDescribedByElementReflection(target)) {
    return [...(reflected.ariaDescribedByElements ?? [])].map((element) => element.id);
  }
  return target.getAttribute('aria-describedby')?.match(/\S+/g) ?? [];
}

const segment = (el: LyraTimeInput, name: string): HTMLElement =>
  el.shadowRoot!.querySelector(`[data-segment="${name}"]`)!;

const key = (target: Element, value: string, init: KeyboardEventInit = {}): void => {
  target.dispatchEvent(new KeyboardEvent('keydown', { key: value, bubbles: true, composed: true, ...init }));
};

const paste = (target: Element, value: string): Event => {
  const event = new Event('paste', { bubbles: true, composed: true, cancelable: true });
  Object.defineProperty(event, 'clipboardData', {
    value: { getData: (type: string) => type === 'text' ? value : '' },
  });
  target.dispatchEvent(event);
  return event;
};

expectLocaleFallback('ar-EG', ['fieldRequired', 'timeInputEmptySegment', 'timeInputHour', 'timeInputInvalid', 'timeInputLabel', 'timeInputMinMessage', 'timeInputMinute', 'timeInputOpen', 'timeInputPopup']);

expectLocaleFallback('fa-IR', ['fieldRequired', 'timeInputHour', 'timeInputLabel', 'timeInputMinute', 'timeInputOpen', 'timeInputPopup']);

expectLocaleFallback('de-DE', ['fieldRequired', 'timeInputHour', 'timeInputLabel', 'timeInputMinute', 'timeInputOpen', 'timeInputPopup']);

expectLocaleFallback('ja-JP', ['fieldRequired', 'timeInputEmptySegment', 'timeInputHour', 'timeInputInvalid', 'timeInputLabel', 'timeInputMinute', 'timeInputOpen', 'timeInputPopup']);

describe('lr-time-input segmented field', () => {
  it('starts a new hour after clicking into minutes and back', async () => {
    const el = await fixture<LyraTimeInput>(html`<lr-time-input hour-format="24" value="09:30"></lr-time-input>`);
    const hour = segment(el, 'hour');
    await focusByKeyboard(hour);
    await sendKeys({ press: '1' });
    expect(el.value).to.equal('01:30');
    try {
      for (const target of [segment(el, 'minute'), hour]) {
        await hoverUntilMatched(target, 'pointer reaches the next segment');
        await sendMouse({ type: 'click', position: roundedCenterOf(target) });
        await waitUntil(() => el.shadowRoot!.activeElement === target, 'click focuses the segment');
      }
      await sendKeys({ press: '7' });
      expect(el.value, 'the earlier hour digit belongs to the previous edit').to.equal('07:30');
    } finally {
      await resetMouse();
    }
  });

  it('restores the displayed hour after an unfinished 12-hour prefix on every blur', async () => {
    const el = await fixture<LyraTimeInput>(html`<lr-time-input hour-format="12" value="09:30"></lr-time-input>`);
    const hour = segment(el, 'hour');
    for (let visit = 0; visit < 2; visit++) {
      await focusByKeyboard(hour);
      await sendKeys({ press: '0' });
      await el.updateComplete;
      expect(hour.textContent).to.equal('0');
      el.blur();
      await el.updateComplete;
      expect(el.value).to.equal('09:30');
      expect(hour.textContent, 'the field must display the submitted hour').to.equal('9');
    }
  });

  it('keeps the keyboard focus fill when a focused segment is hovered', async () => {
    const el = await fixture<LyraTimeInput>(html`
      <lr-time-input
        style="
          --lr-time-input-segment-hover-bg: rgb(1, 2, 3);
          --lr-time-input-segment-focus-bg: rgb(4, 5, 6);
        "
      ></lr-time-input>
    `);
    const target = segment(el, 'hour');
    await focusByKeyboard(target);
    try {
      await hoverUntilMatched(target, 'the pointer reached the focused hour segment');
      expect(target.matches(':focus-visible:hover')).to.be.true;
      await waitUntil(() => getComputedStyle(target).backgroundColor === 'rgb(4, 5, 6)');
    } finally {
      await resetMouse();
    }
  });

  it('contains a throwing shadow-root activeElement getter while blurring', async () => {
    const el = await fixture<LyraTimeInput>(html`<lr-time-input></lr-time-input>`);
    const root = el.shadowRoot!;
    const prior = Object.getOwnPropertyDescriptor(root, 'activeElement');
    let unavailable = true;
    Object.defineProperty(root, 'activeElement', {
      configurable: true,
      get(): Element {
        if (unavailable) throw new TypeError('active element unavailable');
        return {} as Element;
      },
    });
    try {
      el.blur();
      unavailable = false;
      el.blur();
      expect(el.isConnected).to.equal(true);
    } finally {
      if (prior) Object.defineProperty(root, 'activeElement', prior);
      else delete (root as unknown as { activeElement?: unknown }).activeElement;
    }
  });

  it('projects resolved host descriptions ahead of owned descriptions without projecting host labelledby', async () => {
    const wrapper = await fixture<HTMLDivElement>(html`
      <div>
        <span id="time-input-external-description">External time guidance</span>
        <span id="time-input-host-label">Host-only label</span>
        <lr-time-input
          aria-describedby="time-input-external-description time-input-unresolved time-input-external-description"
          aria-labelledby="time-input-host-label"
          error-text="Invalid time"
          hint="Choose a staffed time"
          label="Appointment time"
          required
        ></lr-time-input>
      </div>
    `);
    const el = wrapper.querySelector('lr-time-input') as LyraTimeInput;
    const input = el.shadowRoot!.querySelector<HTMLElement>('[part~="input"]')!;
    const label = el.shadowRoot!.querySelector<HTMLElement>('[part~="form-control-label"]')!;
    const hint = el.shadowRoot!.querySelector<HTMLElement>('[part="hint"]')!;
    const error = el.shadowRoot!.querySelector<HTMLElement>('[part="error"]')!;
    const ownedIds = [error.id, hint.id];
    const expected = hasDescribedByElementReflection(input)
      ? ['time-input-external-description', ...ownedIds]
      : ownedIds;

    expect(describedByIds(input)).to.deep.equal(expected);
    expect(input.getAttribute('aria-labelledby')).to.equal(label.id);
    expect(input.getAttribute('aria-labelledby')).not.to.include('time-input-host-label');
  });

  it('reacquires live host descriptions through reconnect and adoption', async () => {
    const wrapper = await fixture<HTMLDivElement>(html`
      <div>
        <span id="time-input-adopted-description">Original guidance</span>
        <lr-time-input aria-describedby="time-input-adopted-description" hint="Choose a time"></lr-time-input>
      </div>
    `);
    const el = wrapper.querySelector('lr-time-input') as LyraTimeInput;
    const input = el.shadowRoot!.querySelector<HTMLElement>('[part~="input"]')!;
    const source = wrapper.querySelector<HTMLElement>('#time-input-adopted-description')!;
    const hint = el.shadowRoot!.querySelector<HTMLElement>('[part="hint"]')!;

    if (!hasDescribedByElementReflection(input)) {
      expect(describedByIds(input)).to.deep.equal([hint.id]);
      return;
    }

    expect((input as DescribedTimeInput).ariaDescribedByElements?.[0] === source).to.equal(true);
    el.remove();
    wrapper.append(el);
    await waitUntil(
      () => (input as DescribedTimeInput).ariaDescribedByElements?.[0] === source,
      'the reconnected time input did not restore its external description',
    );

    const replacement = document.createElement('span');
    replacement.id = source.id;
    replacement.textContent = 'Replacement guidance';
    source.replaceWith(replacement);
    await waitUntil(
      () => (input as DescribedTimeInput).ariaDescribedByElements?.[0] === replacement,
      'the replaced time-input description was not projected',
    );

    const frame = document.createElement('iframe');
    document.body.append(frame);
    const foreignDocument = frame.contentDocument;
    if (!foreignDocument) {
      frame.remove();
      throw new Error('The iframe document was unavailable.');
    }

    try {
      foreignDocument.adoptNode(wrapper);
      foreignDocument.body.append(wrapper);
      await waitUntil(
        () => (input as DescribedTimeInput).ariaDescribedByElements?.[0] === replacement,
        'the adopted time input did not restore its external description',
      );

      const alternative = foreignDocument.createElement('span');
      alternative.id = 'time-input-adopted-alternative';
      alternative.textContent = 'Alternative guidance';
      wrapper.prepend(alternative);
      el.setAttribute('aria-describedby', alternative.id);
      await waitUntil(
        () => (input as DescribedTimeInput).ariaDescribedByElements?.[0] === alternative,
        'the adopted owner realm did not observe a changed external description',
      );
    } finally {
      if (wrapper.ownerDocument !== document) document.adoptNode(wrapper);
      wrapper.remove();
      frame.remove();
    }
  });

  it('completes its open-state first update on an SSR-shaped host without Element.matches()', async () => {
    const container = await fixture<HTMLDivElement>(html`<div></div>`);
    const el = container.ownerDocument.createElement('lr-time-input') as LyraTimeInput;
    Object.defineProperty(el, 'matches', {
      configurable: true,
      value: undefined,
    });

    expect(typeof (el as unknown as { matches?: unknown }).matches).to.equal('undefined');
    // Lit's server element shim applies the public state before the first render, but does not
    // implement the browser-only selector predicate. Keep this order: setting `open` is the path
    // that consults live disabled state before the source component's first update.
    el.setAttribute('open', '');
    container.append(el);
    await el.updateComplete;

    expect(el.hasUpdated).to.equal(true);
    expect(el.open).to.equal(true);
    expect(el.shadowRoot!.querySelector('[part~="time-input"]')).to.exist;
  });

  it('inherits component-scoped gap and radius hooks across size and pill fallbacks', async () => {
    const wrapper = await fixture<HTMLDivElement>(html`
      <div style="--lr-time-input-gap: 13px; --lr-time-input-radius: 17px">
        <lr-time-input size="2xs" pill value="10:00"></lr-time-input>
      </div>
    `);
    const el = wrapper.querySelector('lr-time-input') as LyraTimeInput;
    const row = el.shadowRoot!.querySelector<HTMLElement>('[part~="time-input"]')!;
    expect(getComputedStyle(row).gap).to.equal('13px');
    expect(getComputedStyle(row).borderRadius).to.equal('17px');
  });

  it('uses scoped open and selected-option paint inherited from an ancestor', async () => {
    const wrapper = await fixture<HTMLDivElement>(html`
      <div
        style="
          --lr-time-input-focus-border-color: rgb(1, 2, 3);
          --lr-time-input-column-selected-bg: rgb(4, 5, 6);
          --lr-time-input-column-selected-color: rgb(7, 8, 9);
          --lr-time-input-column-selected-font-weight: 350;
        "
      >
        <lr-time-input value="10:00"></lr-time-input>
      </div>
    `);
    const el = wrapper.querySelector('lr-time-input') as LyraTimeInput;
    await el.show();
    await el.updateComplete;
    const row = el.shadowRoot!.querySelector<HTMLElement>('[part~="time-input"]')!;
    const selected = el.shadowRoot!.querySelector<HTMLElement>('[part~="column-item-selected"]')!;
    expect(getComputedStyle(row).borderTopColor).to.equal('rgb(1, 2, 3)');
    expect(getComputedStyle(selected).backgroundColor).to.equal('rgb(4, 5, 6)');
    expect(getComputedStyle(selected).color).to.equal('rgb(7, 8, 9)');
    expect(getComputedStyle(selected).fontWeight).to.equal('350');
  });

  it('matches date field heights while keeping both time actions at least 24px wide and tall', async () => {
    const expected = { '2xs': 26, xs: 26, s: 32, m: 36, l: 40, xl: 56 };
    for (const [size, height] of Object.entries(expected)) {
      const el = await fixture<LyraTimeInput>(html`<lr-time-input size=${size} value="10:00" with-clear></lr-time-input>`);
      const row = el.shadowRoot!.querySelector<HTMLElement>('[part~="time-input"]')!;
      expect(row.getBoundingClientRect().height, size).to.equal(height);
      for (const part of ['clear-button', 'expand-button']) {
        const rect = el.shadowRoot!.querySelector(`[part="${part}"]`)!.getBoundingClientRect();
        expect(Math.min(rect.width, rect.height), `${size} ${part}`).to.be.at.least(24);
      }
    }
  });

  it('contains a long RTL open-seconds composition in an exact 320px allocation', async () => {
    const wrapper = await fixture<HTMLDivElement>(html`
      <div dir="rtl" style="inline-size: 320px; max-inline-size: 320px">
        <lr-time-input
          open
          step="15"
          value="10:00:15"
          label="InternationalizedUnbrokenAppointmentLabelThatMustRemainInsideTheAllocation"
          hint="Supporting copy wraps within the same narrow allocation."
        ></lr-time-input>
      </div>
    `);
    const el = wrapper.querySelector('lr-time-input') as LyraTimeInput;
    await el.updateComplete;
    const label = el.shadowRoot!.querySelector<HTMLElement>('[part~="form-control-label"]')!;
    expect(wrapper.scrollWidth).to.be.at.most(wrapper.clientWidth);
    expect(el.getBoundingClientRect().width).to.be.at.most(wrapper.getBoundingClientRect().width);
    expect(label.getBoundingClientRect().width).to.be.at.most(wrapper.getBoundingClientRect().width);
  });

  it('reflects the pinned Web Awesome positioning, format, and range properties', async () => {
    const el = await fixture<LyraTimeInput>(html`<lr-time-input></lr-time-input>`);
    el.distance = 12;
    el.hourFormat = '24';
    el.min = '08:00';
    el.max = '18:00';
    el.placement = 'top-end';
    await el.updateComplete;

    expect(el.getAttribute('distance')).to.equal('12');
    expect(el.getAttribute('hour-format')).to.equal('24');
    expect(el.getAttribute('min')).to.equal('08:00');
    expect(el.getAttribute('max')).to.equal('18:00');
    expect(el.getAttribute('placement')).to.equal('top-end');
  });

  it('renders one locale-derived tab stop and preserves a canonical 24-hour value', async () => {
    const el = await fixture<LyraTimeInput>(
      html`<lr-time-input label="Start time" locale="en-US" hour-format="12" value="23:04"></lr-time-input>`,
    );
    expect(el.value).to.equal('23:04');
    expect(segment(el, 'hour').textContent?.trim()).to.equal('11');
    expect(segment(el, 'minute').textContent?.trim()).to.equal('04');
    expect(segment(el, 'dayPeriod').textContent?.trim()).to.equal('PM');
    expect(el.shadowRoot!.querySelectorAll('[data-segment][tabindex="0"]').length).to.equal(1);
    await expect(el).to.be.accessible();
  });

  it('shows seconds only for a sub-minute numeric step', async () => {
    const minute = await fixture<LyraTimeInput>(html`<lr-time-input step="60"></lr-time-input>`);
    expect((minute.shadowRoot!.querySelector('[data-segment="second"]')) === (null)).to.equal(true);
    const second = await fixture<LyraTimeInput>(html`<lr-time-input step="30" value="09:04:30"></lr-time-input>`);
    expect(segment(second, 'second').textContent?.trim()).to.equal('30');
    expect(second.value).to.equal('09:04:30');
  });

  it('accepts active-locale digits and localizes range placeholders through the segment presentation', async () => {
    const el = await fixture<LyraTimeInput>(html`
      <lr-time-input locale="ar-EG" hour-format="24" min="13:45"></lr-time-input>
    `);
    key(segment(el, 'hour'), '١');
    key(segment(el, 'hour'), '٢');
    key(segment(el, 'minute'), '٣');
    key(segment(el, 'minute'), '٠');
    await el.updateComplete;

    expect(el.value).to.equal('12:30');
    expect(segment(el, 'hour').textContent?.trim()).to.equal('١٢');
    expect(segment(el, 'minute').textContent?.trim()).to.equal('٣٠');
    expect(el.validity.rangeUnderflow).to.equal(true);
    expect(el.validationMessage).to.include('١٣:٤٥');
    expect(el.validationMessage).not.to.include('13:45');
  });

  it('builds the native digit map once per locale while keeping ASCII and unknown keys unchanged', async () => {
    const el = await fixture<LyraTimeInput>(html`<lr-time-input locale="ar-EG" hour-format="24"></lr-time-input>`);
    const original = Intl.NumberFormat.prototype.formatToParts;
    let reads = 0;
    Intl.NumberFormat.prototype.formatToParts = function (...args: Parameters<typeof original>) {
      reads += 1;
      return original.apply(this, args);
    };
    try {
      key(segment(el, 'hour'), '1');
      expect(reads).to.equal(0);
      key(segment(el, 'hour'), '٢');
      expect(reads).to.equal(10);
      key(segment(el, 'minute'), '٣');
      key(segment(el, 'minute'), 'x');
      expect(reads).to.equal(10);
      await el.updateComplete;
      expect(el.value).to.equal('12:03');

      el.locale = 'fa-IR';
      await el.updateComplete;
      el.blur();
      el.value = '12:03';
      key(segment(el, 'minute'), '۴');
      expect(reads).to.equal(20);
      key(segment(el, 'minute'), '۵');
      expect(reads).to.equal(20);
      await el.updateComplete;
      expect(el.value).to.equal('12:45');
    } finally {
      Intl.NumberFormat.prototype.formatToParts = original;
    }
  });

  it('fills segments with digits, auto-advances, and emits native plus compatibility events', async () => {
    const el = await fixture<LyraTimeInput>(html`<lr-time-input hour-format="24"></lr-time-input>`);
    const seen: string[] = [];
    el.addEventListener('input', (event) => seen.push(event instanceof InputEvent ? 'input' : 'wrong'));
    el.addEventListener('change', (event) => seen.push(event instanceof Event ? 'change' : 'wrong'));
    el.addEventListener('lr-input', () => seen.push('lr-input'));
    el.addEventListener('lr-change', () => seen.push('lr-change'));
    segment(el, 'hour').focus();
    key(segment(el, 'hour'), '2');
    key(segment(el, 'hour'), '3');
    key(segment(el, 'minute'), '0');
    key(segment(el, 'minute'), '4');
    await el.updateComplete;
    expect(el.value).to.equal('23:04');
    expect(seen).to.include.members(['input', 'change', 'lr-input', 'lr-change']);
  });

  it('keeps time segments in left-to-right visual order aligned to inline-start in RTL with visual arrows', async () => {
    const ltr = await fixture<LyraTimeInput>(html`<lr-time-input hour-format="24" value="09:30"></lr-time-input>`);
    segment(ltr, 'hour').focus();
    key(segment(ltr, 'hour'), 'ArrowRight');
    expect((ltr.shadowRoot!.activeElement) === (segment(ltr, 'minute'))).to.equal(true);

    const wrapper = await fixture<HTMLDivElement>(html`
      <div dir="rtl" style="inline-size: 320px">
        <lr-time-input locale="en-US" hour-format="12" value="09:30"></lr-time-input>
      </div>
    `);
    const rtl = wrapper.querySelector('lr-time-input') as LyraTimeInput;
    await rtl.updateComplete;
    const input = rtl.shadowRoot!.querySelector<HTMLElement>('[part="input"]')!;
    const hour = segment(rtl, 'hour');
    const minute = segment(rtl, 'minute');
    const period = segment(rtl, 'dayPeriod');
    expect(getComputedStyle(input).direction).to.equal('ltr');
    expect(hour.getBoundingClientRect().right).to.be.at.most(minute.getBoundingClientRect().left + 1);
    expect(minute.getBoundingClientRect().right).to.be.at.most(period.getBoundingClientRect().left + 1);
    expect(input.getBoundingClientRect().right - period.getBoundingClientRect().right).to.be.lessThan(4);
    expect(hour.getBoundingClientRect().left - input.getBoundingClientRect().left).to.be.greaterThan(40);

    hour.focus();
    key(hour, 'ArrowRight');
    expect((rtl.shadowRoot!.activeElement) === minute).to.equal(true);

    await rtl.show();
    const columns = [...rtl.shadowRoot!.querySelectorAll<HTMLElement>('[part="column"]')];
    expect(columns[0]!.getBoundingClientRect().right).to.be.at.most(columns[1]!.getBoundingClientRect().left + 1);
    await rtl.hide();
  });

  it('keeps the previous time when the host cancels a valid paste', async () => {
    const el = await fixture<LyraTimeInput>(html`<lr-time-input value="09:30" hour-format="24"></lr-time-input>`);
    const events: string[] = [];
    for (const name of ['input', 'change', 'lr-input', 'lr-change']) el.addEventListener(name, () => events.push(name));
    el.addEventListener('paste', event => event.preventDefault(), true);
    paste(segment(el, 'hour'), '14:25');
    await el.updateComplete;
    expect([el.value, events]).to.deep.equal(['09:30', []]);
  });

  it('pastes a canonical time as one native-style edit and ignores invalid text', async () => {
    const el = await fixture<LyraTimeInput>(html`<lr-time-input hour-format="24"></lr-time-input>`);
    let input: InputEvent | undefined;
    el.addEventListener('input', (event) => { input = event as InputEvent; });

    const accepted = paste(segment(el, 'hour'), ' 14:25 ');
    await el.updateComplete;
    expect(accepted.defaultPrevented).to.equal(true);
    expect(el.value).to.equal('14:25');
    expect(input?.inputType).to.equal('insertFromPaste');

    const rejected = paste(segment(el, 'minute'), 'tomorrow morning');
    expect(rejected.defaultPrevented).to.equal(false);
    expect(el.value).to.equal('14:25');
  });

  it('submits only complete values and restores the declarative default', async () => {
    const form = await fixture<HTMLFormElement>(html`
      <form><lr-time-input name="start" value="09:30" hour-format="24"></lr-time-input></form>
    `);
    const el = form.querySelector('lr-time-input') as LyraTimeInput;
    expect(new FormData(form).get('start')).to.equal('09:30');
    el.value = '11:45';
    form.reset();
    expect(el.value).to.equal('09:30');

    segment(el, 'hour').focus();
    key(segment(el, 'hour'), 'Backspace');
    expect(el.value).to.equal('');
    expect(new FormData(form).get('start')).to.equal('');
    expect(el.validity.badInput).to.equal(true);
  });

  it('participates through an external form owner and restores persisted state', async () => {
    const root = await fixture<HTMLDivElement>(html`
      <div>
        <form id="time-owner"></form>
        <lr-time-input form="time-owner" name="start" value="09:30"></lr-time-input>
      </div>
    `);
    const form = root.querySelector('form')!;
    const el = root.querySelector('lr-time-input') as LyraTimeInput;
    expect((el.getForm()) === (form)).to.equal(true);
    expect(new FormData(form).get('start')).to.equal('09:30');

    el.formStateRestoreCallback('17:45', 'restore');
    await el.updateComplete;
    expect(el.value).to.equal('17:45');
    expect(segment(el, 'hour').textContent?.trim()).to.match(/^(17|5)$/);
    expect(new FormData(form).get('start')).to.equal('17:45');
  });

  it('validates required, ordinary/overnight ranges, and step grids', async () => {
    const el = await fixture<LyraTimeInput>(
      html`<lr-time-input required min="22:00" max="06:00" step="300"></lr-time-input>`,
    );
    expect(el.validity.valueMissing).to.equal(true);
    el.value = '23:05';
    expect(el.checkValidity()).to.equal(true);
    el.value = '12:00';
    expect(el.checkValidity()).to.equal(false);
    el.value = '23:04';
    expect(el.validity.stepMismatch).to.equal(true);
  });

  it('publishes a WA-compatible static validators catalog observing the intrinsic constraint attributes', async () => {
    const el = await fixture<LyraTimeInput>(html`<lr-time-input required></lr-time-input>`);
    const ctor = customElements.get('lr-time-input') as unknown as {
      validators: Array<{
        observedAttributes?: string[];
        checkValidity: (element: LyraTimeInput) => { isValid: boolean; message: string; invalidKeys: string[] };
      }>;
    };
    const catalog = ctor.validators;
    expect(catalog).to.have.lengthOf(1);
    expect(catalog[0]!.observedAttributes).to.deep.equal(['required', 'disabled', 'readonly', 'value', 'min', 'max', 'step']);

    let result = catalog[0]!.checkValidity(el);
    expect(result.isValid).to.equal(false);
    expect(result.invalidKeys).to.include('valueMissing');
    expect(result.message).to.equal(el.validationMessage);

    el.value = '09:30';
    result = catalog[0]!.checkValidity(el);
    expect(result.isValid).to.equal(true);
    expect(result.message).to.equal('');
  });

  it('matches native time step-base precedence through live values, invalid bases, and reset', async () => {
    const form = await fixture<HTMLFormElement>(html`
      <form>
        <input type="time" value="00:00:30" step="60">
        <lr-time-input value="00:00:30" step="60"></lr-time-input>
      </form>
    `);
    const native = form.querySelector('input')!;
    const el = form.querySelector('lr-time-input') as LyraTimeInput;
    native.value = '00:01:30';
    el.value = '00:01:30';
    expect(el.validity.stepMismatch).to.equal(native.validity.stepMismatch).and.to.equal(false);

    native.min = '00:00:15';
    el.min = '00:00:15';
    await el.updateComplete;
    expect(el.validity.stepMismatch).to.equal(native.validity.stepMismatch).and.to.equal(true);
    native.min = 'invalid';
    el.min = 'invalid';
    await el.updateComplete;
    expect(el.validity.stepMismatch).to.equal(native.validity.stepMismatch).and.to.equal(false);

    form.reset();
    expect(el.value).to.equal(native.value).and.to.equal('00:00:30');
    expect(el.validity.stepMismatch).to.equal(native.validity.stepMismatch).and.to.equal(false);
  });

  it('accepts Date/null values and exposes local-clock valueAsDate/valueAsNumber getters', async () => {
    const el = await fixture<LyraTimeInput>(html`<lr-time-input></lr-time-input>`);
    el.value = new Date(2026, 6, 15, 7, 8, 9);
    expect(el.value).to.equal('07:08:09');
    expect(el.valueAsNumber).to.equal((7 * 60 * 60 + 8 * 60 + 9) * 1000);
    expect(el.valueAsDate?.getHours()).to.equal(7);
    el.value = null;
    expect(el.value).to.equal('');
    expect(el.valueAsDate).to.equal(null);
  });

  it('relays focus and blur once when focus crosses the component boundary, and never lr-focus/lr-blur', async () => {
    const el = await fixture<LyraTimeInput>(html`<lr-time-input></lr-time-input>`);
    const seen: string[] = [];
    el.addEventListener('focus', () => seen.push('focus'));
    el.addEventListener('lr-focus', () => seen.push('lr-focus'));
    el.addEventListener('blur', () => seen.push('blur'));
    el.addEventListener('lr-blur', () => seen.push('lr-blur'));
    el.focus();
    await el.updateComplete;
    el.blur();
    // v9 dropped the v8 lr-focus/lr-blur compatibility aliases -- only the native pair remains.
    expect(seen).to.deep.equal(['focus', 'blur']);
  });

  it('rejects host focus while directly or fieldset disabled without relaying focus events', async () => {
    const direct = await fixture<LyraTimeInput>(html`<lr-time-input disabled value="10:00"></lr-time-input>`);
    const form = await fixture<HTMLFormElement>(html`
      <form><fieldset><lr-time-input value="10:00"></lr-time-input></fieldset></form>
    `);
    const inherited = form.querySelector('lr-time-input') as LyraTimeInput;
    (form.querySelector('fieldset') as HTMLFieldSetElement).disabled = true;

    for (const el of [direct, inherited]) {
      const seen: string[] = [];
      el.addEventListener('focus', () => seen.push('focus'));
      el.focus();
      await el.updateComplete;
      expect(el.shadowRoot!.activeElement === null).to.equal(true);
      expect(seen).to.deep.equal([]);
    }
  });
});

describe('hostile focus ownership', () => {
  it('contains a throwing shadow-root activeElement getter while blurring', async () => {
    const el = await fixture<LyraTimeInput>(html`<lr-time-input></lr-time-input>`);
    const root = el.shadowRoot!;
    const prior = Object.getOwnPropertyDescriptor(root, 'activeElement');
    Object.defineProperty(root, 'activeElement', {
      configurable: true,
      get(): never {
        throw new TypeError('active element unavailable');
      },
    });
    try {
      el.blur();
      expect(el.isConnected).to.equal(true);
    } finally {
      if (prior) Object.defineProperty(root, 'activeElement', prior);
      else delete (root as unknown as { activeElement?: unknown }).activeElement;
    }
  });
});

describe('lr-time-input popup and actions', () => {
  it('honors cancelable show/hide lifecycle events and settles after-events', async () => {
    const el = await fixture<LyraTimeInput>(
      html`<lr-time-input style="--show-duration: 0.001ms; --hide-duration: 0.001ms"></lr-time-input>`,
    );
    el.addEventListener('lr-show', (event) => event.preventDefault(), { once: true });
    await el.show();
    expect(el.open).to.equal(false);

    const afterShow = oneEvent(el, 'lr-after-show');
    await el.show();
    await afterShow;
    expect(el.open).to.equal(true);

    el.addEventListener('lr-hide', (event) => event.preventDefault(), { once: true });
    await el.hide();
    expect(el.open).to.equal(true);
    const afterHide = oneEvent(el, 'lr-after-hide');
    await el.hide();
    await afterHide;
    expect(el.open).to.equal(false);
  });

  it('opens from Alt+ArrowDown and commits popup columns unless readonly', async () => {
    const el = await fixture<LyraTimeInput>(html`<lr-time-input hour-format="24" value="10:00"></lr-time-input>`);
    key(segment(el, 'hour'), 'ArrowDown', { altKey: true });
    await el.updateComplete;
    expect(el.open).to.equal(true);
    // `[part='popup']`'s opacity transition (via [data-hidden] removal) is still running right
    // after `open` becomes true and the update settles. Left running, axe's color-contrast check
    // factors in the popup's current (transitional) opacity, so sampling mid-fade blends its text
    // and background toward each other and reports a false "serious" violation. Finishing it
    // outright matches the idiom overlay.test.ts already uses for this same kind of reveal
    // animation.
    el.shadowRoot!.querySelector('[part="popup"]')?.getAnimations().forEach((animation) => animation.finish());
    await expect(el).to.be.accessible();
    const hourNine = el.shadowRoot!.querySelector('[data-column="hour"][data-value="9"]') as HTMLButtonElement;
    hourNine.click();
    await el.updateComplete;
    expect(segment(el, 'hour').textContent?.trim()).to.equal('09');

    // Readonly never opens the picker and closes an open one.
    const readonly = await fixture<LyraTimeInput>(html`<lr-time-input hour-format="24" readonly value="10:00"></lr-time-input>`);
    await readonly.show();
    key(segment(readonly, 'hour'), 'ArrowDown', { altKey: true });
    await readonly.updateComplete;
    expect(readonly.open, 'a readonly picker never opens').to.equal(false);
    expect(readonly.shadowRoot!.querySelector<HTMLButtonElement>('[part="expand-button"]')!.disabled).to.equal(true);

    const closing = await fixture<LyraTimeInput>(html`<lr-time-input hour-format="24" value="10:00"></lr-time-input>`);
    await closing.show();
    const closingHour = closing.shadowRoot!.querySelector<HTMLButtonElement>('[data-column="hour"][data-value="9"]')!;
    closing.readonly = true;
    await closing.updateComplete;
    expect(closing.open, 'setting readonly closes an open picker').to.equal(false);
    closingHour.click();
    expect(closing.value).to.equal('10:00');
  });

  it('provides one roving option per popup column with Arrow, Home, End, and native activation', async () => {
    const el = await fixture<LyraTimeInput>(html`
      <lr-time-input hour-format="24" value="10:05"></lr-time-input>
    `);
    await el.show();
    await el.updateComplete;
    const selected = el.shadowRoot!
      .querySelector<HTMLButtonElement>('[data-column="minute"][aria-selected="true"]')!;
    const column = selected.closest<HTMLElement>('[role="listbox"]')!;
    expect(column.querySelectorAll('[role="option"][tabindex="0"]')).to.have.length(1);

    selected.focus();
    key(selected, 'ArrowDown');
    const next = el.shadowRoot!.activeElement as HTMLButtonElement;
    expect(next.dataset['value']).to.equal('6');
    expect(column.querySelectorAll('[role="option"][tabindex="0"]')).to.have.length(1);

    key(next, 'End');
    const last = el.shadowRoot!.activeElement as HTMLButtonElement;
    expect(last.dataset['value']).to.equal('59');
    key(last, 'Home');
    const first = el.shadowRoot!.activeElement as HTMLButtonElement;
    expect(first.dataset['value']).to.equal('0');
    expect(first.localName).to.equal('button');
    expect(first.type).to.equal('button');
    first.click();
    await el.updateComplete;
    expect(el.value).to.equal('10:00');
    expect(el.shadowRoot!.activeElement === segment(el, 'minute')).to.be.true;
  });

  it('roves a popup column backward with ArrowUp, wrapping from the first option to the last', async () => {
    const el = await fixture<LyraTimeInput>(html`<lr-time-input hour-format="24" value="10:05"></lr-time-input>`);
    await el.show();
    await el.updateComplete;
    const selected = el.shadowRoot!
      .querySelector<HTMLButtonElement>('[data-column="minute"][aria-selected="true"]')!;
    selected.focus();
    key(selected, 'ArrowUp');
    const previous = el.shadowRoot!.activeElement as HTMLButtonElement;
    expect(previous.dataset['value']).to.equal('4');

    key(previous, 'Home');
    const first = el.shadowRoot!.activeElement as HTMLButtonElement;
    key(first, 'ArrowUp');
    const wrapped = el.shadowRoot!.activeElement as HTMLButtonElement;
    expect(wrapped.dataset['value'], 'ArrowUp from the first option wraps to the last').to.equal('59');
  });

  it('ignores popup column keydowns while disabled and for keys outside the roving set', async () => {
    // A same-task keydown can still reach an option before the forced close unmounts it.
    const disabled = await fixture<LyraTimeInput>(
      html`<lr-time-input hour-format="24" value="10:05"></lr-time-input>`,
    );
    await disabled.show();
    const option = disabled.shadowRoot!.querySelector<HTMLButtonElement>('[role="option"]')!;
    disabled.disabled = true;
    key(option, 'ArrowDown');
    await disabled.updateComplete;
    expect(disabled.shadowRoot!.activeElement === null, 'no focus change while disabled').to.equal(true);

    const el = await fixture<LyraTimeInput>(html`<lr-time-input hour-format="24" value="10:05"></lr-time-input>`);
    await el.show();
    await el.updateComplete;
    const selected = el.shadowRoot!
      .querySelector<HTMLButtonElement>('[data-column="minute"][aria-selected="true"]')!;
    selected.focus();
    key(selected, 'a');
    expect(
      el.shadowRoot!.activeElement === selected,
      'a key outside Arrow/Home/End leaves focus and the roving tab stop untouched',
    ).to.equal(true);
  });

  it('derives offset, hourly, multi-hour, and overnight popup options from the full valid grid', async () => {
    const offset = await fixture<LyraTimeInput>(html`
      <lr-time-input hour-format="24" step="600" min="00:05" value="00:05"></lr-time-input>
    `);
    const optionValues = (el: LyraTimeInput, name: string): number[] =>
      [...el.shadowRoot!.querySelectorAll<HTMLElement>(`[data-column="${name}"]`)]
        .map((option) => Number(option.dataset['value']));
    await offset.show();
    expect(optionValues(offset, 'minute')).to.deep.equal([5, 15, 25, 35, 45, 55]);
    expect(offset.shadowRoot!.querySelector('[data-column="minute"][data-value="5"][aria-selected="true"]')).to.exist;

    const hourly = await fixture<LyraTimeInput>(html`
      <lr-time-input hour-format="24" step="3600" min="00:30" value="03:30"></lr-time-input>
    `);
    await hourly.show();
    expect(optionValues(hourly, 'minute')).to.deep.equal([30]);
    expect(optionValues(hourly, 'hour')).to.deep.equal(Array.from({ length: 24 }, (_, hour) => hour));

    const multiHour = await fixture<LyraTimeInput>(html`
      <lr-time-input hour-format="24" step="7200" min="00:30" value="04:30"></lr-time-input>
    `);
    await multiHour.show();
    expect(optionValues(multiHour, 'minute')).to.deep.equal([30]);
    expect(optionValues(multiHour, 'hour')).to.deep.equal(Array.from({ length: 12 }, (_, index) => index * 2));

    const overnight = await fixture<LyraTimeInput>(html`
      <lr-time-input
        hour-format="24"
        step="3600"
        min="22:30"
        max="06:30"
        value="23:30"
      ></lr-time-input>
    `);
    await overnight.show();
    expect(optionValues(overnight, 'minute')).to.deep.equal([30]);
    expect(optionValues(overnight, 'hour')).to.deep.equal([0, 1, 2, 3, 4, 5, 6, 22, 23]);
  });

  it('derives the picker grid from a sub-second-precision step by keeping only genuinely whole-second candidates', async () => {
    const optionValues = (el: LyraTimeInput, name: string): number[] =>
      [...el.shadowRoot!.querySelectorAll<HTMLElement>(`[data-column="${name}"]`)]
        .map((option) => Number(option.dataset['value']));

    // stepMilliseconds >= 1000 but not an exact multiple of 1000 (1.5s): half the raw grid points
    // land at a half-second offset, forcing the wholeSecond check's second OR operand (closeness to
    // the *next* whole second, evaluated only once the first operand is false) to actually run
    // instead of always short-circuiting on the first.
    const el = await fixture<LyraTimeInput>(html`<lr-time-input hour-format="24" step="1.5"></lr-time-input>`);
    await el.show();
    const coarseSeconds = optionValues(el, 'second');
    expect(coarseSeconds.every((value) => value % 3 === 0), 'only every third whole second lands on a 1.5s grid').to
      .equal(true);
    expect(coarseSeconds).to.include(0);
    expect(coarseSeconds).to.not.include(1);

    // stepMilliseconds < 1000 (300ms) walks the day one whole second at a time instead, still
    // finding only the whole seconds that happen to fall exactly on the sub-second step.
    el.step = 0.3;
    await el.updateComplete;
    const fineSeconds = optionValues(el, 'second');
    expect(fineSeconds.every((value) => value % 3 === 0), 'only every third whole second lands on a 300ms grid').to
      .equal(true);
    expect(fineSeconds).to.include(0);
    expect(fineSeconds).to.not.include(1);
  });

  it('produces an empty picker grid when a sub-second min base puts every whole second off the 1s step', async () => {
    // `min`'s sub-second remainder (500ms) means no whole-second value ever lands on a 1-second
    // step grid, so both operands of the offset-from-either-edge check run and the picker
    // legitimately has zero options in every column -- not a crash, just nothing selectable.
    const el = await fixture<LyraTimeInput>(
      html`<lr-time-input hour-format="24" step="1" min="00:00:00.500"></lr-time-input>`,
    );
    await el.show();
    await el.updateComplete;
    expect(el.shadowRoot!.querySelectorAll('[role="option"]').length).to.equal(0);
  });

  it('removes popup options and their tab stops when disabled', async () => {
    const el = await fixture<LyraTimeInput>(html`
      <lr-time-input hour-format="24" value="10:05"></lr-time-input>
    `);
    await el.show();
    expect(el.shadowRoot!.querySelectorAll('[role="option"]').length).to.be.greaterThan(0);
    el.disabled = true;
    await el.updateComplete;
    expect(el.shadowRoot!.querySelectorAll('[role="option"]').length).to.equal(0);
  });

  it('supports localized clear and now actions while a footer slot replaces the default now action', async () => {
    const el = await fixture<LyraTimeInput>(
      html`<lr-time-input with-clear with-now value="09:30"></lr-time-input>`,
    );
    el.strings = { clear: 'Effacer', timeInputNow: 'Maintenant' };
    await el.updateComplete;
    const clear = el.shadowRoot!.querySelector('[part="clear-button"]') as HTMLButtonElement;
    expect(clear.getAttribute('aria-label')).to.equal('Effacer');
    const cleared = oneEvent(el, 'lr-clear');
    clear.click();
    await cleared;
    expect(el.value).to.equal('');
    expect(el.shadowRoot!.querySelector('[part="now-button"]')?.textContent?.trim()).to.equal('Maintenant');

    const footer = await fixture<LyraTimeInput>(html`
      <lr-time-input with-now><button slot="footer">Custom footer</button></lr-time-input>
    `);
    expect((footer.shadowRoot!.querySelector('[part="now-button"]')) === (null)).to.equal(true);
    expect(footer.shadowRoot!.querySelector('slot[name="footer"]')).not.to.equal(null);
  });

  it('forwards autocomplete to the hidden native autofill seam without double-submitting it', async () => {
    const form = await fixture<HTMLFormElement>(html`
      <form><lr-time-input name="start" autocomplete="bday" value="09:30"></lr-time-input></form>
    `);
    const el = form.querySelector('lr-time-input') as LyraTimeInput;
    const native = el.shadowRoot!.querySelector('input[data-autofill]') as HTMLInputElement;
    // Firefox normalizes unsupported/unknown autocomplete IDL tokens to an empty string even
    // while preserving the authored attribute; forwarding is the cross-engine contract here.
    expect(native.getAttribute('autocomplete')).to.equal('bday');
    expect(native.name).to.equal('');
    expect([...new FormData(form).entries()]).to.deep.equal([['start', '09:30']]);
  });
});
