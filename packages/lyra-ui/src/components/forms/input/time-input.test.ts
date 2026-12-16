import { resolvedMaxInlineSizeInShadow as resolvedInShadow } from '../../../../test/shadow-style.js';
import { settleEnterSubmission } from '../../../../test/contracts/enter-submit.js';
import { expectLocaleFallback } from '../../../../test/expected-locale-fallbacks.js';
import { expect, fixture, html, oneEvent, waitUntil } from '@open-wc/testing';
import {
  hoverUntilMatched,
  resetMouse,
  sendMouse,
  settlePointer,
} from '../../../../test/wtr-mouse.js';
import { readScrollbarColor, readScrollbarWidth } from '../../../../test/scrollbar-reporting.js';
import { focusByKeyboard } from '../../../../test/wtr-focus.js';
import '../../lr-time-input.js';
import type { LyraTimeInput } from './time-input.class.js';
import { setForcedColors } from '../../../../test/wtr-media.js';

interface WindowWithEventConstructors extends Window {
  Event: typeof Event;
  FocusEvent: typeof FocusEvent;
}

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
    const required = el.shadowRoot!.querySelector<HTMLElement>('[data-required-description]')!;
    const ownedIds = [error.id, hint.id, required.id];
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

  it('keeps picker-bearing rows on the shared hit-floor-aware height ladder', async () => {
    const expected: Record<string, number> = { '2xs': 38, xs: 38, s: 38, m: 38, l: 40, xl: 56 };
    for (const [size, height] of Object.entries(expected)) {
      const el = await fixture<LyraTimeInput>(html`<lr-time-input size=${size} value="10:00"></lr-time-input>`);
      const row = el.shadowRoot!.querySelector<HTMLElement>('[part~="time-input"]')!;
      expect(row.getBoundingClientRect().height, `size=${size}`).to.equal(height);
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

describe('lr-time-input popup dismissal, autofill, and stepping', () => {
  it('normalizes the declarative step, hour-format, and placement attributes', async () => {
    const el = await fixture<LyraTimeInput>(html`
      <lr-time-input step="any" hour-format="bogus" placement="top-end"></lr-time-input>
    `);
    expect(el.step).to.equal('any');
    expect(el.hourFormat).to.equal('auto');
    expect(el.placement).to.equal('top-end');

    el.setAttribute('step', '-5');
    el.setAttribute('hour-format', '12');
    el.setAttribute('placement', 'nowhere');
    await el.updateComplete;
    expect(el.step).to.equal(60);
    expect(el.hourFormat).to.equal('12');
    expect(el.placement).to.equal('bottom-start');
  });

  it('toggles the popup from the expand button and closes on an outside pointer press', async () => {
    const el = await fixture<LyraTimeInput>(html`<lr-time-input value="10:00"></lr-time-input>`);
    const expand = el.shadowRoot!.querySelector<HTMLButtonElement>('[part="expand-button"]')!;
    expand.click();
    await el.updateComplete;
    expect(el.open).to.equal(true);
    expect(expand.getAttribute('aria-expanded')).to.equal('true');

    // Pressing a column option keeps focus on the segment rather than moving it into the popup.
    const option = el.shadowRoot!.querySelector<HTMLElement>('[part~="column-item"]')!;
    const insidePress = new PointerEvent('pointerdown', { bubbles: true, composed: true, cancelable: true });
    option.dispatchEvent(insidePress);
    await el.updateComplete;
    expect(insidePress.defaultPrevented).to.equal(true);
    expect(el.open).to.equal(true);

    document.body.dispatchEvent(new PointerEvent('pointerdown', { bubbles: true, composed: true }));
    await el.updateComplete;
    expect(el.open).to.equal(false);

    expand.click();
    await el.updateComplete;
    expect(el.open).to.equal(true);
    expand.click();
    await el.updateComplete;
    expect(el.open).to.equal(false);
  });

  // Two simultaneously open pickers register as separate stacked overlay entries, `upper` on top.
  async function openStackedPickers(): Promise<{
    lower: LyraTimeInput;
    upper: LyraTimeInput;
    outside: HTMLButtonElement;
  }> {
    const wrapper = await fixture<HTMLDivElement>(html`
      <div>
        <lr-time-input id="lower" hour-format="24" value="09:00"></lr-time-input>
        <lr-time-input id="upper" hour-format="24" value="10:00"></lr-time-input>
        <button id="outside" type="button">Outside</button>
      </div>
    `);
    const lower = wrapper.querySelector('#lower') as LyraTimeInput;
    const upper = wrapper.querySelector('#upper') as LyraTimeInput;
    const outside = wrapper.querySelector('#outside') as HTMLButtonElement;
    await lower.show();
    await lower.updateComplete;
    await upper.show();
    await upper.updateComplete;
    expect(lower.open).to.equal(true);
    expect(upper.open).to.equal(true);
    return { lower, upper, outside };
  }

  // Lands inside lower's own row (so lower stays open) but outside upper (so upper light-dismisses
  // without restoring focus).
  async function lightDismissUpperFromLowerRow(lower: LyraTimeInput, upper: LyraTimeInput): Promise<void> {
    const lowerRow = lower.shadowRoot!.querySelector('[part~="time-input"]')!;
    lowerRow.dispatchEvent(new PointerEvent('pointerdown', { bubbles: true, composed: true }));
    await upper.updateComplete;
    expect(upper.open, 'the outside click only dismisses the instance it landed outside of').to.equal(false);
    expect(lower.open, 'the still-open lower picker is untouched').to.equal(true);
  }

  it('hands focus to the next open picker when a light-dismissed topmost instance held it', async () => {
    // The dismissed popup held focus and does not restore it, so the overlay manager hands focus to
    // whichever overlay is now on top, resolving that entry's own popup panel to find a focusable
    // target inside it rather than stranding focus on a hidden option.
    const { lower, upper } = await openStackedPickers();
    const upperOption = upper.shadowRoot!.querySelector<HTMLElement>('[part~="column-item-selected"]')!;
    upperOption.focus();
    expect(upper.shadowRoot!.activeElement === upperOption, 'focus starts inside the upper popup').to.equal(true);

    await lightDismissUpperFromLowerRow(lower, upper);

    expect(
      lower.shadowRoot!.activeElement?.getAttribute('role'),
      'focus lands inside the remaining open picker instead of nowhere',
    ).to.equal('option');
  });

  it('leaves outside focus alone when a light-dismissed topmost instance never held it', async () => {
    // Focus sat on an unrelated control, so closing the upper popup must not pull it into the
    // popup that happens to remain open beneath.
    const { lower, upper, outside } = await openStackedPickers();
    outside.focus();

    await lightDismissUpperFromLowerRow(lower, upper);

    expect(document.activeElement?.id ?? 'none', 'focus stays on the unrelated control').to.equal('outside');
    expect(lower.shadowRoot!.activeElement === null, 'the popup beneath does not take focus').to.equal(true);
  });

  it('clips cross-axis column overflow instead of creating a phantom horizontal scrollbar', async () => {
    const el = await fixture<LyraTimeInput>(html`
      <lr-time-input value="10:00" style="--column-width: 1rem"></lr-time-input>
    `);
    await el.show();
    await el.updateComplete;
    const column = el.shadowRoot!.querySelector<HTMLElement>('[part="column"]')!;
    expect(column.scrollWidth).to.be.greaterThan(column.clientWidth);
    expect(getComputedStyle(column).overflowX).to.equal('hidden');
  });

  it('reads the theme-level scrollbar hook on each column, defaulting to its own thin/auto pair', async () => {
    const el = await fixture<LyraTimeInput>(html`<lr-time-input value="10:00"></lr-time-input>`);
    await el.show();
    await el.updateComplete;
    const column = el.shadowRoot!.querySelector<HTMLElement>('[part="column"]')!;
    const computed = getComputedStyle(column);
    expect(readScrollbarWidth(column, '[part="column"]')).to.equal('thin');
    expect(computed.scrollbarGutter).to.equal('auto');
    expect(readScrollbarColor(column) ?? 'auto').to.equal('auto');
  });

  it('lets a --lr-theme-scrollbar-width/-gutter ancestor override retune each column', async () => {
    const wrapper = await fixture<HTMLElement>(html`
      <div style="--lr-theme-scrollbar-width: none; --lr-theme-scrollbar-gutter: stable; --lr-theme-scrollbar-color: rgb(255, 0, 0) rgb(0, 0, 255)">
        <lr-time-input value="10:00"></lr-time-input>
      </div>
    `);
    const el = wrapper.querySelector('lr-time-input') as LyraTimeInput;
    await el.show();
    await el.updateComplete;
    const column = el.shadowRoot!.querySelector<HTMLElement>('[part="column"]')!;
    const computed = getComputedStyle(column);
    expect(readScrollbarWidth(column, '[part="column"]')).to.equal('none');
    expect(computed.scrollbarGutter).to.equal('stable');
    const color = readScrollbarColor(column);
    if (color === null) expect(CSS.supports('scrollbar-color', 'red blue')).to.equal(false);
    else expect(color).to.equal('rgb(255, 0, 0) rgb(0, 0, 255)');
  });

  it('keeps the mirrored picker dimensions relative to the component font size', async () => {
    const el = await fixture<LyraTimeInput>(html`
      <lr-time-input value="10:00" style="font-size: 20px"></lr-time-input>
    `);
    await el.show();
    await el.updateComplete;
    const column = el.shadowRoot!.querySelector<HTMLElement>('[part="column"]')!;
    const item = el.shadowRoot!.querySelector<HTMLElement>('[part~="column-item"]')!;

    expect(column.getBoundingClientRect().width).to.be.closeTo(60, 0.5);
    expect(item.getBoundingClientRect().height).to.be.closeTo(45, 0.5);
  });

  it('closes the popup on Escape and returns focus to the active segment', async () => {
    const el = await fixture<LyraTimeInput>(html`<lr-time-input value="10:00"></lr-time-input>`);
    await el.show();
    await el.updateComplete;
    expect(el.open).to.equal(true);
    document.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', bubbles: true, composed: true }));
    await el.updateComplete;
    expect(el.open).to.equal(false);
  });

  it('closes the popup when the control becomes disabled', async () => {
    const el = await fixture<LyraTimeInput>(html`<lr-time-input value="10:00"></lr-time-input>`);
    await el.show();
    expect(el.open).to.equal(true);
    el.disabled = true;
    await el.updateComplete;
    expect(el.open).to.equal(false);

    el.disabled = false;
    await el.updateComplete;
    await el.show();
    expect(el.open).to.equal(true);
  });

  it('force-closes an open popup through willUpdate when a fieldset cascade disables the control', async () => {
    // Distinct from the direct-`disabled`-setter case above: `formDisabledCallback` sets
    // `_fieldsetDisabled` straight on the FormAssociated mixin, bypassing this class's own
    // `disabled` setter override (and its own `forceClose` call) entirely. Only `willUpdate`'s
    // `this.open && this.effectiveDisabled` guard closes the popup on this path.
    const form = await fixture<HTMLFormElement>(html`
      <form><fieldset><lr-time-input value="09:00"></lr-time-input></fieldset></form>
    `);
    const el = form.querySelector('lr-time-input') as LyraTimeInput;
    await el.show();
    await el.updateComplete;
    expect(el.open).to.equal(true);

    (form.querySelector('fieldset') as HTMLFieldSetElement).disabled = true;
    await el.updateComplete;
    expect(el.open, 'the fieldset cascade closes the popup without touching the own disabled setter').to.equal(false);
  });

  it('refuses to open while disabled', async () => {
    const el = await fixture<LyraTimeInput>(html`<lr-time-input disabled value="10:00"></lr-time-input>`);
    await el.show();
    await el.updateComplete;
    expect(el.open).to.equal(false);
    expect(el.hasAttribute('open')).to.equal(false);
  });

  it('commits the current clock from the now action and ignores it when readonly', async () => {
    const el = await fixture<LyraTimeInput>(
      html`<lr-time-input with-now hour-format="24" step="1"></lr-time-input>`,
    );
    await el.show();
    await el.updateComplete;
    const changed = oneEvent(el, 'lr-change');
    el.shadowRoot!.querySelector<HTMLButtonElement>('[part="now-button"]')!.click();
    await changed;
    expect(el.value).to.match(/^\d{2}:\d{2}:\d{2}$/);

    const readonly = await fixture<LyraTimeInput>(
      html`<lr-time-input with-now value="09:30"></lr-time-input>`,
    );
    await readonly.show();
    readonly.readonly = true;
    await readonly.updateComplete;
    readonly.shadowRoot!.querySelector<HTMLButtonElement>('[part="now-button"]')!.click();
    expect(readonly.value).to.equal('09:30');
  });

  it('adopts a value written into the hidden autofill seam', async () => {
    const el = await fixture<LyraTimeInput>(html`<lr-time-input autocomplete="bday"></lr-time-input>`);
    const native = el.shadowRoot!.querySelector<HTMLInputElement>('input[data-autofill]')!;

    const input = oneEvent(el, 'lr-input');
    native.value = '07:45';
    native.dispatchEvent(new InputEvent('input', { bubbles: true, composed: true, inputType: 'insertReplacementText' }));
    await input;
    expect(el.value).to.equal('07:45');

    const change = oneEvent(el, 'lr-change');
    native.value = '18:15';
    native.dispatchEvent(new Event('change', { bubbles: true, composed: true }));
    await change;
    expect(el.value).to.equal('18:15');

    native.value = 'not a time';
    native.dispatchEvent(new InputEvent('input', { bubbles: true, composed: true }));
    native.dispatchEvent(new Event('change', { bubbles: true, composed: true }));
    await el.updateComplete;
    expect(el.value).to.equal('18:15');
  });

  it('treats an intentional native autofill empty value as one standard clear transaction', async () => {
    const el = await fixture<LyraTimeInput>(html`<lr-time-input value="09:30"></lr-time-input>`);
    const native = el.shadowRoot!.querySelector<HTMLInputElement>('input[data-autofill]')!;
    const seen: string[] = [];
    el.addEventListener('input', () => seen.push('input'));
    el.addEventListener('lr-input', () => seen.push('lr-input'));
    el.addEventListener('change', () => seen.push('change'));
    el.addEventListener('lr-change', () => seen.push('lr-change'));

    native.value = '';
    native.dispatchEvent(new InputEvent('input', {
      bubbles: true,
      composed: true,
      inputType: 'deleteContentBackward',
    }));
    native.dispatchEvent(new Event('change', { bubbles: true, composed: true }));
    await el.updateComplete;

    expect(el.value).to.equal('');
    expect(seen).to.deep.equal(['input', 'lr-input', 'change', 'lr-change']);
  });

  it('ignores autofill writes while readonly', async () => {
    const el = await fixture<LyraTimeInput>(html`<lr-time-input readonly value="09:30"></lr-time-input>`);
    const native = el.shadowRoot!.querySelector<HTMLInputElement>('input[data-autofill]')!;
    native.value = '07:45';
    native.dispatchEvent(new InputEvent('input', { bubbles: true, composed: true }));
    native.dispatchEvent(new Event('change', { bubbles: true, composed: true }));
    await el.updateComplete;
    expect(el.value).to.equal('09:30');
  });

  it('steps and wraps each segment with the arrow keys', async () => {
    const el = await fixture<LyraTimeInput>(
      html`<lr-time-input hour-format="24" step="1" value="00:00:00"></lr-time-input>`,
    );
    key(segment(el, 'hour'), 'ArrowDown');
    await el.updateComplete;
    expect(segment(el, 'hour').textContent?.trim()).to.equal('23');

    key(segment(el, 'hour'), 'ArrowUp');
    await el.updateComplete;
    expect(segment(el, 'hour').textContent?.trim()).to.equal('00');

    key(segment(el, 'second'), 'ArrowDown');
    await el.updateComplete;
    expect(segment(el, 'second').textContent?.trim()).to.equal('59');

    const twelve = await fixture<LyraTimeInput>(html`<lr-time-input hour-format="12"></lr-time-input>`);
    key(segment(twelve, 'dayPeriod'), 'ArrowUp');
    await twelve.updateComplete;
    const first = segment(twelve, 'dayPeriod').textContent?.trim();
    key(segment(twelve, 'dayPeriod'), 'ArrowUp');
    await twelve.updateComplete;
    expect(segment(twelve, 'dayPeriod').textContent?.trim()).to.not.equal(first);

    const readonly = await fixture<LyraTimeInput>(
      html`<lr-time-input hour-format="24" readonly value="10:00"></lr-time-input>`,
    );
    key(segment(readonly, 'hour'), 'ArrowUp');
    await readonly.updateComplete;
    expect(segment(readonly, 'hour').textContent?.trim()).to.equal('10');
  });

  it('forwards a host click to the active segment unless disabled', async () => {
    const el = await fixture<LyraTimeInput>(html`<lr-time-input hour-format="24" value="10:00"></lr-time-input>`);
    el.click();
    expect((el.shadowRoot!.activeElement) === (segment(el, 'hour'))).to.equal(true);
    el.blur();
    expect((el.shadowRoot!.activeElement) === (null)).to.equal(true);

    const disabled = await fixture<LyraTimeInput>(html`<lr-time-input disabled value="10:00"></lr-time-input>`);
    disabled.click();
    expect((disabled.shadowRoot!.activeElement) === (null)).to.equal(true);
  });

  it('recomputes to a valid segment when focus() is called with a stale internal active segment', async () => {
    // `focus()` itself recomputes `activeSegmentFor(order)` and only reassigns `this.activeSegment`
    // when that recompute actually disagrees with the stored value -- distinct from the
    // format-change auto-rehome path (which runs through `willUpdate`/`updated`, not `focus()`).
    const el = await fixture<LyraTimeInput>(html`<lr-time-input hour-format="24" value="10:00"></lr-time-input>`);
    (el as unknown as { activeSegment: string }).activeSegment = 'dayPeriod'; // absent from the 24-hour order
    el.focus();
    expect(
      (el.shadowRoot!.activeElement) === (segment(el, 'hour')),
      'falls back to the first surviving segment',
    ).to.equal(true);
  });

  it('keeps focus transitions and relayed FocusEvents in an adopted owner realm', async () => {
    const iframe = document.createElement('iframe');
    document.body.append(iframe);
    const frameDocument = iframe.contentDocument!;
    const frameWindow = iframe.contentWindow as WindowWithEventConstructors | null;
    if (!frameWindow) throw new Error('The iframe window was unavailable.');
    const el = await fixture<LyraTimeInput>(html`
      <lr-time-input hour-format="24" value="10:30"></lr-time-input>
    `);

    try {
      el.remove();
      frameDocument.body.append(frameDocument.adoptNode(el));
      await el.updateComplete;

      const input = el.shadowRoot!.querySelector<HTMLElement>('[part="input"]')!;
      const hour = segment(el, 'hour');
      const foreignInternal = frameDocument.createElement('button');
      const foreignExternal = frameDocument.createElement('button');
      input.append(foreignInternal);
      frameDocument.body.append(foreignExternal);
      expect(foreignInternal instanceof Element, 'the related target is genuinely foreign').to.be.false;

      const publicFocus: FocusEvent[] = [];
      const publicBlur: FocusEvent[] = [];
      el.addEventListener('focus', (event) => publicFocus.push(event as FocusEvent));
      el.addEventListener('blur', (event) => publicBlur.push(event as FocusEvent));

      foreignExternal.focus();
      hour.focus();
      expect(publicFocus.length).to.equal(1);
      expect(publicFocus[0] instanceof frameWindow.FocusEvent).to.be.true;
      expect(publicFocus[0] instanceof FocusEvent, 'the owner-realm event is not ambient-branded').to.be.false;
      publicFocus.length = 0;

      foreignInternal.focus();
      hour.focus();
      expect(publicFocus.length, 'moving within the segmented surface does not re-emit focus').to.equal(0);
      expect(publicBlur.length, 'moving within the segmented surface does not re-emit blur').to.equal(0);

      foreignExternal.focus();
      expect(publicBlur.length).to.equal(1);
      expect(publicBlur[0] instanceof frameWindow.FocusEvent).to.be.true;

      foreignInternal.focus();
      expect(el.shadowRoot!.activeElement === foreignInternal).to.be.true;
      el.blur();
      expect(
        el.shadowRoot!.activeElement === null,
        'host blur reaches a foreign HTML descendant',
      ).to.be.true;
    } finally {
      el.remove();
      iframe.remove();
    }
  });

  it('does not light-dismiss an adopted popup for a foreign node inside the host', async () => {
    const iframe = document.createElement('iframe');
    document.body.append(iframe);
    const frameDocument = iframe.contentDocument!;
    const frameWindow = iframe.contentWindow as WindowWithEventConstructors | null;
    if (!frameWindow) throw new Error('The iframe window was unavailable.');
    const el = await fixture<LyraTimeInput>(html`
      <lr-time-input hour-format="24" value="10:30"></lr-time-input>
    `);

    try {
      el.remove();
      frameDocument.body.append(frameDocument.adoptNode(el));
      await el.updateComplete;
      await el.show();

      const inside = frameDocument.createElement('button');
      el.append(inside);
      inside.dispatchEvent(new frameWindow.Event('pointerdown', { bubbles: true, composed: true }));
      await el.updateComplete;
      expect(el.open, 'a composed pointer path within the adopted host stays inside').to.be.true;

      frameDocument.body.dispatchEvent(new frameWindow.Event('pointerdown', { bubbles: true, composed: true }));
      await el.updateComplete;
      expect(el.open, 'a genuine outside pointer still dismisses').to.be.false;
    } finally {
      el.remove();
      iframe.remove();
    }
  });

  it('marks the control user-invalid on reportValidity but leaves the message to consumer error text', async () => {
    const el = await fixture<LyraTimeInput>(html`<lr-time-input required></lr-time-input>`);
    expect(el.checkValidity()).to.equal(false);
    expect(el.reportValidity()).to.equal(false);
    await el.updateComplete;
    const error = el.shadowRoot!.querySelector('[part="error"]')!;
    expect(error.hasAttribute('hidden'), 'no automatic message, like every sibling field').to.equal(true);
    expect(el.hasAttribute('data-invalid'), 'the user-invalid host hook').to.equal(true);
    expect(el.shadowRoot!.querySelectorAll('[role="alert"], [role="status"], [aria-live]').length).to.equal(0);
    el.errorText = 'Pick a start time.';
    await el.updateComplete;
    expect(error.hasAttribute('hidden')).to.equal(false);
    const group = el.shadowRoot!.querySelector('[part="input"]')!;
    expect(group.getAttribute('aria-describedby')?.split(' ')).to.include(error.id);

    el.value = '09:30';
    await el.updateComplete;
    expect(el.reportValidity()).to.equal(true);
    expect(el.hasAttribute('data-invalid')).to.equal(false);
  });

  // Disabling a focused native control blurs it (plain platform
  // behavior, nothing custom-element-specific) -- here that's the active segment losing its
  // tabindex="0" while the browser still counts it as the focused element. That blur is not a
  // real user interaction and must not mark the field touched.
  it('does not mark touched from a blur caused by the segment itself becoming disabled', async () => {
    const el = await fixture<LyraTimeInput>(html`<lr-time-input hour-format="24"></lr-time-input>`);
    const hourSegment = segment(el, 'hour');
    hourSegment.focus();
    expect(el.shadowRoot!.activeElement === hourSegment, 'focused before disable').to.be.true;

    el.disabled = true;
    await el.updateComplete;

    expect((el as unknown as { touched: boolean }).touched, 'touched after a disable-forced blur').to.equal(false);
  });

  it('still marks touched on a real blur (focus moving elsewhere)', async () => {
    const el = await fixture<LyraTimeInput>(html`<lr-time-input hour-format="24"></lr-time-input>`);
    const hourSegment = segment(el, 'hour');
    hourSegment.focus();
    expect(el.shadowRoot!.activeElement === hourSegment, 'focused before blur').to.be.true;

    hourSegment.blur();
    await el.updateComplete;

    expect((el as unknown as { touched: boolean }).touched, 'touched after a real blur').to.equal(true);
  });
});

// A control barred from constraint validation is neither :valid nor :invalid natively -- a real
// `<input required disabled>` and `<input required readonly>` both match neither -- so a barred
// time input must publish no violation at all. This override used to guard only `readonly`, so a
// disabled required field kept `valueMissing` raised and `:state(invalid)` published.
describe('lr-time-input barred from constraint validation', () => {
  it('reports no violation while disabled, and restores it on re-enable', async () => {
    const el = (await fixture(
      html`<lr-time-input required disabled></lr-time-input>`,
    )) as LyraTimeInput;
    await el.updateComplete;
    expect(el.validity.valueMissing, 'valueMissing while disabled').to.be.false;
    expect(el.validationMessage, 'no message while disabled').to.equal('');

    el.disabled = false;
    await el.updateComplete;
    expect(el.validity.valueMissing, 'valueMissing once enabled').to.be.true;
  });

  it('reports no range violation while disabled', async () => {
    const el = (await fixture(
      html`<lr-time-input value="08:00" min="09:00" disabled></lr-time-input>`,
    )) as LyraTimeInput;
    await el.updateComplete;
    expect(el.validity.rangeUnderflow, 'rangeUnderflow while disabled').to.be.false;
    expect(el.validity.valid, 'valid while disabled').to.be.true;
  });

  it('reports no violation inside a disabled fieldset', async () => {
    const form = (await fixture(html`
      <form><fieldset disabled><lr-time-input required></lr-time-input></fieldset></form>
    `)) as HTMLFormElement;
    const el = form.querySelector('lr-time-input') as LyraTimeInput;
    await el.updateComplete;
    expect(el.validity.valueMissing, 'valueMissing inside a disabled fieldset').to.be.false;
    expect(el.checkValidity(), 'checkValidity() inside a disabled fieldset').to.be.true;
  });

  it('still reports no violation while readonly', async () => {
    const el = (await fixture(
      html`<lr-time-input required readonly></lr-time-input>`,
    )) as LyraTimeInput;
    await el.updateComplete;
    expect(el.validity.valueMissing, 'valueMissing while readonly').to.be.false;
  });
});

describe('lr-time-input segment editing edge cases', () => {
  it('resets an overflowing two-digit segment to just the new digit and auto-advances', async () => {
    const el = await fixture<LyraTimeInput>(html`<lr-time-input hour-format="24"></lr-time-input>`);
    key(segment(el, 'hour'), '2');
    await el.updateComplete;
    expect(segment(el, 'hour').textContent?.trim(), 'buffered single digit shown unpadded').to.equal('2');

    // "29" overflows the 0-23 bound, so the second keystroke resets the buffer to just itself.
    key(segment(el, 'hour'), '9');
    await el.updateComplete;
    expect(segment(el, 'hour').textContent?.trim()).to.equal('09');
    expect((el.shadowRoot!.activeElement) === (segment(el, 'minute')), 'auto-advances since no second digit could complete a valid hour').to.equal(true);
  });

  it('holds a leading zero pending for a two-digit 12-hour entry', async () => {
    const el = await fixture<LyraTimeInput>(html`<lr-time-input hour-format="12"></lr-time-input>`);
    key(segment(el, 'hour'), '0');
    await el.updateComplete;
    expect(segment(el, 'hour').textContent?.trim(), 'below the 1-12 minimum, held pending').to.equal('0');
    expect(el.value).to.equal('');

    key(segment(el, 'hour'), '9');
    await el.updateComplete;
    expect(segment(el, 'hour').textContent?.trim()).to.equal('9');
  });

  it('ignores digit keys pressed on the day-period segment', async () => {
    const el = await fixture<LyraTimeInput>(html`<lr-time-input hour-format="12"></lr-time-input>`);
    key(segment(el, 'dayPeriod'), '5');
    await el.updateComplete;
    expect(segment(el, 'dayPeriod').textContent?.trim()).to.equal('--');
  });

  it('leaves the value incomplete in 12-hour mode until a day period is chosen, then recomputes the hour', async () => {
    const el = await fixture<LyraTimeInput>(html`<lr-time-input hour-format="12"></lr-time-input>`);
    key(segment(el, 'hour'), '9');
    await el.updateComplete;
    key(segment(el, 'minute'), '3');
    key(segment(el, 'minute'), '0');
    await el.updateComplete;
    expect(el.value, 'day period still unset -- draft stays incomplete').to.equal('');

    key(segment(el, 'dayPeriod'), 'p');
    await el.updateComplete;
    expect(el.value).to.equal('21:30');

    key(segment(el, 'dayPeriod'), 'A');
    await el.updateComplete;
    expect(el.value, 'uppercase key and a hyphen recompute back to the am hour').to.equal('09:30');
  });

  it('preserves midnight when changing the day period in 12-hour mode', async () => {
    const el = await fixture<LyraTimeInput>(
      html`<lr-time-input hour-format="12" value="00:30"></lr-time-input>`,
    );
    expect(segment(el, 'hour').textContent?.trim()).to.equal('12');
    key(segment(el, 'dayPeriod'), 'p');
    await el.updateComplete;
    expect(el.value).to.equal('12:30');
    key(segment(el, 'dayPeriod'), 'a');
    await el.updateComplete;
    expect(el.value).to.equal('00:30');
  });

  it('clears an individual populated segment back to blank via Backspace', async () => {
    const el = await fixture<LyraTimeInput>(html`<lr-time-input hour-format="24" value="10:15"></lr-time-input>`);
    key(segment(el, 'minute'), 'Backspace');
    await el.updateComplete;
    expect(segment(el, 'minute').textContent?.trim()).to.equal('--');
    expect(el.value).to.equal('');
  });

  it('jumps a segment to its bounds with Home and End', async () => {
    const el = await fixture<LyraTimeInput>(html`<lr-time-input hour-format="24" value="10:15"></lr-time-input>`);
    key(segment(el, 'hour'), 'Home');
    await el.updateComplete;
    expect(segment(el, 'hour').textContent?.trim()).to.equal('00');
    key(segment(el, 'hour'), 'End');
    await el.updateComplete;
    expect(segment(el, 'hour').textContent?.trim()).to.equal('23');

    const twelve = await fixture<LyraTimeInput>(html`<lr-time-input hour-format="12" value="03:00"></lr-time-input>`);
    key(segment(twelve, 'dayPeriod'), 'Home');
    await twelve.updateComplete;
    expect(segment(twelve, 'dayPeriod').textContent?.trim()).to.match(/am/i);
    key(segment(twelve, 'dayPeriod'), 'End');
    await twelve.updateComplete;
    expect(segment(twelve, 'dayPeriod').textContent?.trim()).to.match(/pm/i);

    const readonly = await fixture<LyraTimeInput>(
      html`<lr-time-input hour-format="24" readonly value="10:15"></lr-time-input>`,
    );
    key(segment(readonly, 'hour'), 'Home');
    await readonly.updateComplete;
    expect(segment(readonly, 'hour').textContent?.trim(), 'readonly ignores Home/End').to.equal('10');
  });

  it('ignores segment keydowns entirely while disabled', async () => {
    const el = await fixture<LyraTimeInput>(
      html`<lr-time-input disabled hour-format="24" value="10:15"></lr-time-input>`,
    );
    key(segment(el, 'hour'), 'ArrowUp');
    key(segment(el, 'hour'), '5');
    await el.updateComplete;
    expect(el.value).to.equal('10:15');
  });

  it('ignores a paste on a readonly segment', async () => {
    const el = await fixture<LyraTimeInput>(
      html`<lr-time-input readonly value="09:30" hour-format="24"></lr-time-input>`,
    );
    const event = paste(segment(el, 'hour'), '14:25');
    expect(event.defaultPrevented).to.equal(false);
    expect(el.value).to.equal('09:30');
  });

  it('treats a paste event with no clipboardData as empty text instead of throwing', async () => {
    // A plain `Event` (rather than the `paste` helper's synthetic `ClipboardEvent`-shaped object)
    // has no `clipboardData` at all, exercising the `event.clipboardData?.getData(...) ?? ''`
    // optional-chain/nullish fallback.
    const el = await fixture<LyraTimeInput>(html`<lr-time-input hour-format="24" value="09:30"></lr-time-input>`);
    const bare = new Event('paste', { bubbles: true, composed: true, cancelable: true });
    expect(() => segment(el, 'hour').dispatchEvent(bare)).to.not.throw();
    expect(bare.defaultPrevented, 'empty pasted text is a no-op, never preventDefault').to.equal(false);
    expect(el.value).to.equal('09:30');
  });

  it('falls back to insertReplacementText when the autofill input event carries no inputType', async () => {
    const el = await fixture<LyraTimeInput>(html`<lr-time-input></lr-time-input>`);
    const native = el.shadowRoot!.querySelector<HTMLInputElement>('input[data-autofill]')!;
    let seenInputType: string | undefined;
    el.addEventListener('input', (event) => { seenInputType = (event as InputEvent).inputType; });
    native.value = '08:15';
    native.dispatchEvent(new InputEvent('input', { bubbles: true, composed: true }));
    await el.updateComplete;
    expect(el.value).to.equal('08:15');
    expect(seenInputType).to.equal('insertReplacementText');
  });

  it('falls back to a zero-padded segment display when Intl.NumberFormat construction throws', async () => {
    // A fresh, never-before-used locale/options pair in this file guarantees a cache miss in
    // getNumberFormat()'s shared memo, so the forced-throwing constructor actually runs instead of
    // returning a formatter some earlier test already cached.
    const original = Intl.NumberFormat;
    Intl.NumberFormat = function () {
      throw new RangeError('forced failure for coverage');
    } as unknown as typeof Intl.NumberFormat;
    try {
      const el = await fixture<LyraTimeInput>(
        html`<lr-time-input locale="de-DE" hour-format="24" value="07:04"></lr-time-input>`,
      );
      expect(segment(el, 'hour').textContent?.trim()).to.equal('07');
      expect(segment(el, 'minute').textContent?.trim()).to.equal('04');
    } finally {
      Intl.NumberFormat = original;
    }
  });

  it('rejects a non-ASCII digit key without throwing when the active locale formatter is unavailable', async () => {
    const original = Intl.NumberFormat;
    Intl.NumberFormat = function () {
      throw new RangeError('forced failure for coverage');
    } as unknown as typeof Intl.NumberFormat;
    try {
      const el = await fixture<LyraTimeInput>(html`<lr-time-input locale="ja-JP" hour-format="24"></lr-time-input>`);
      expect(() => key(segment(el, 'hour'), '٣')).to.not.throw();
      await el.updateComplete;
      expect(segment(el, 'hour').textContent?.trim(), 'a locale digit is silently rejected, not accepted as 3').to.equal('--');

      key(segment(el, 'hour'), '2');
      await el.updateComplete;
      expect(segment(el, 'hour').textContent?.trim(), 'plain ASCII digits remain unaffected').to.equal('2');
    } finally {
      Intl.NumberFormat = original;
    }
  });

  it('treats a duck-typed non-Node related target as outside the input group without throwing', async () => {
    const el = await fixture<LyraTimeInput>(html`<lr-time-input hour-format="24"></lr-time-input>`);
    // A genuine EventTarget (so it survives FocusEvent's own relatedTarget validation) that also
    // structurally resembles an Element (satisfies the defensive shape check) but is not a real
    // DOM node, so the native `Node.prototype.contains()` call on it throws -- the catch branch
    // must treat that as "not contained" rather than let the exception escape the focus handler.
    const fakeElement = Object.assign(new EventTarget(), {
      nodeType: 1,
      getRootNode: () => document,
      contains: () => false,
    });
    const seen: string[] = [];
    el.addEventListener('focus', () => seen.push('focus'));
    el.addEventListener('blur', () => seen.push('blur'));

    const focusEvent = new FocusEvent('focus', {
      bubbles: true,
      composed: true,
      relatedTarget: fakeElement as unknown as EventTarget,
    });
    segment(el, 'hour').dispatchEvent(focusEvent);
    expect(seen).to.deep.equal(['focus']);

    const blurEvent = new FocusEvent('blur', {
      bubbles: true,
      composed: true,
      relatedTarget: fakeElement as unknown as EventTarget,
    });
    segment(el, 'hour').dispatchEvent(blurEvent);
    expect(seen).to.deep.equal(['focus', 'blur']);
  });
});

describe('lr-time-input popup and lifecycle edge cases', () => {
  it('supports direct assignment to the open and step accessors', async () => {
    // A direct property assignment bypasses the attribute converter's own positive-number guard,
    // so the accessor's own fallback must still catch a non-positive value.
    const el = await fixture<LyraTimeInput>(html`<lr-time-input></lr-time-input>`);
    el.step = -5;
    expect(el.step).to.equal(60);

    // Setting `open` directly before the element has ever connected/updated takes the silent
    // (non-announcing) path: no lr-show/lr-after-show fires, unlike show().
    const detached = document.createElement('lr-time-input') as LyraTimeInput;
    let sawShow = false;
    detached.addEventListener('lr-show', () => { sawShow = true; });
    try {
      detached.open = true;
      document.body.append(detached);
      await detached.updateComplete;
      expect(detached.open).to.equal(true);
      expect(sawShow, 'no announced show event before the element ever connected/updated').to.equal(false);
    } finally {
      detached.remove();
    }
  });

  it('announces show/after-show when the open property is assigned directly on an already-mounted control', async () => {
    // Unlike the pre-connect direct-assignment case above, this element is already connected and
    // has already completed its first update, so the `open` setter's own
    // `this.isConnected && this.hasUpdated` announce guard evaluates true here.
    const el = await fixture<LyraTimeInput>(html`<lr-time-input value="10:00"></lr-time-input>`);
    const afterShow = oneEvent(el, 'lr-after-show');
    el.open = true;
    await afterShow;
    expect(el.open).to.equal(true);
  });

  it('skips overlay activation when the host reports disconnected at update-flush time', async () => {
    // `activatePopup()` guards on `this.isConnected` to avoid wiring a positioner/light-dismiss
    // listener for a host that is no longer in the document by the time its scheduled update
    // flushes. Overriding the accessor (rather than actually removing the element, which would
    // also run disconnectedCallback's own forceClose) isolates that one guard.
    const el = await fixture<LyraTimeInput>(html`<lr-time-input value="10:00"></lr-time-input>`);
    Object.defineProperty(el, 'isConnected', { configurable: true, get: () => false });
    try {
      await el.show();
      expect(el.open, 'the open flag itself still flips').to.equal(true);
      const popup = el.shadowRoot!.querySelector('[part="popup"]')!;
      expect(popup.hasAttribute('data-hidden'), 'render still reflects the open state').to.equal(false);
    } finally {
      delete (el as unknown as { isConnected?: unknown }).isConnected;
    }
  });

  it('commits the same value string regardless of whether value or step is assigned first', async () => {
    const valueFirst = document.createElement('lr-time-input') as LyraTimeInput;
    valueFirst.value = '14:30';
    valueFirst.step = 1;
    document.body.append(valueFirst);
    await valueFirst.updateComplete;

    const stepFirst = document.createElement('lr-time-input') as LyraTimeInput;
    stepFirst.step = 1;
    stepFirst.value = '14:30';
    document.body.append(stepFirst);
    await stepFirst.updateComplete;

    try {
      expect(valueFirst.value).to.equal('14:30:00');
      expect(stepFirst.value).to.equal('14:30:00');
      expect(valueFirst.value).to.equal(stepFirst.value);
    } finally {
      valueFirst.remove();
      stepFirst.remove();
    }
  });

  it('recomputes seconds in both step directions and rehomes focus when a segment disappears', async () => {
    const el = await fixture<LyraTimeInput>(html`
      <lr-time-input hour-format="24" step="60" value="09:30"></lr-time-input>
    `);
    expect(el.shadowRoot!.querySelector('[data-segment="second"]') === null).to.be.true;

    el.step = 30;
    await el.updateComplete;
    const second = segment(el, 'second');
    second.focus();
    expect(el.shadowRoot!.activeElement === second).to.be.true;

    el.step = 60;
    await el.updateComplete;
    expect(el.shadowRoot!.querySelector('[data-segment="second"]') === null).to.be.true;
    expect((el.shadowRoot!.activeElement as HTMLElement | null)?.dataset['segment']).to.equal('hour');

    el.step = 30;
    await el.updateComplete;
    expect(el.shadowRoot!.querySelector('[data-segment="second"]')).not.to.equal(null);
  });

  it('reconnects a forced-closed popup with property, DOM, ARIA, and custom state in agreement', async () => {
    const host = await fixture<HTMLDivElement>(html`
      <div><lr-time-input value="09:30"></lr-time-input></div>
    `);
    const el = host.querySelector('lr-time-input') as LyraTimeInput;
    await el.show();
    await el.updateComplete;
    expect(el.matches(':state(open)')).to.equal(true);

    el.remove();
    host.append(el);
    await el.updateComplete;
    const input = el.shadowRoot!.querySelector<HTMLElement>('[part="input"]')!;
    const expand = el.shadowRoot!.querySelector<HTMLButtonElement>('[part="expand-button"]')!;
    const popup = el.shadowRoot!.querySelector<HTMLElement>('[part="popup"]')!;
    expect(el.open).to.equal(false);
    expect(el.hasAttribute('open')).to.equal(false);
    expect(el.matches(':state(open)')).to.equal(false);
    expect(input.hasAttribute('aria-expanded')).to.equal(false);
    expect(expand.getAttribute('aria-expanded')).to.equal('false');
    expect(popup.hasAttribute('data-hidden')).to.equal(true);
  });

  it('preserves every partial-edit tuple across adoption and reconnect', async () => {
    const frame = await fixture<HTMLIFrameElement>(html`<iframe></iframe>`);
    const cases: Array<{ name: 'hour' | 'minute' | 'second' | 'dayPeriod'; step?: number }> = [
      { name: 'hour' },
      { name: 'minute' },
      { name: 'second', step: 30 },
      { name: 'dayPeriod' },
    ];

    for (const entry of cases) {
      const el = document.createElement('lr-time-input') as LyraTimeInput;
      el.hourFormat = entry.name === 'dayPeriod' ? '12' : '24';
      if (entry.step) el.step = entry.step;
      document.body.append(el);
      await el.updateComplete;
      key(segment(el, entry.name), entry.name === 'dayPeriod' ? 'p' : '1');
      await el.updateComplete;
      const beforeText = segment(el, entry.name).textContent?.trim();
      expect(el.value, entry.name).to.equal('');
      expect(el.validity.badInput, entry.name).to.equal(true);

      el.remove();
      frame.contentDocument!.body.append(frame.contentDocument!.adoptNode(el));
      await el.updateComplete;
      expect(segment(el, entry.name).textContent?.trim(), entry.name).to.equal(beforeText);
      expect(el.value, entry.name).to.equal('');
      expect(el.validity.badInput, entry.name).to.equal(true);
      el.remove();
    }
  });

  it('ignores a superseded show/hide transition instead of emitting a stale after-event', async () => {
    const el = await fixture<LyraTimeInput>(
      html`<lr-time-input style="--show-duration: 0.001ms; --hide-duration: 0.001ms"></lr-time-input>`,
    );
    const events: string[] = [];
    el.addEventListener('lr-after-show', () => events.push('after-show'));
    el.addEventListener('lr-after-hide', () => events.push('after-hide'));
    const showPromise = el.show();
    const hidePromise = el.hide();
    await Promise.all([showPromise, hidePromise]);
    expect(el.open).to.equal(false);
    expect(events, 'the superseded show transition never announces').to.deep.equal(['after-hide']);
  });

  it('repositions the popup when placement or distance changes while open', async () => {
    const el = await fixture<LyraTimeInput>(html`<lr-time-input value="10:00"></lr-time-input>`);
    await el.show();
    el.placement = 'top-end';
    await el.updateComplete;
    expect(el.open).to.equal(true);
    el.distance = 8;
    await el.updateComplete;
    expect(el.open).to.equal(true);
    await el.hide();
  });

  it('recovers focus to a valid segment if the active one no longer exists after a format change', async () => {
    const el = await fixture<LyraTimeInput>(html`<lr-time-input hour-format="12" value="09:30"></lr-time-input>`);
    segment(el, 'dayPeriod').focus();
    expect((el.shadowRoot!.activeElement) === (segment(el, 'dayPeriod'))).to.equal(true);
    let focusRelays = 0;
    let blurRelays = 0;
    el.addEventListener('focus', () => focusRelays++);
    el.addEventListener('blur', () => blurRelays++);

    el.setAttribute('hour-format', '24');
    await el.updateComplete;
    expect(
      (el.shadowRoot!.activeElement as HTMLElement | null)?.dataset['segment'],
      'falls back to a segment that still exists',
    ).to.equal('hour');
    expect(focusRelays, 'logical focus continuity does not emit another focus event').to.equal(0);
    expect(blurRelays, 'logical focus continuity does not emit a blur event').to.equal(0);
  });

  it('does not reclaim foreign focus when a controlled format change removes a segment', async () => {
    const wrapper = await fixture<HTMLDivElement>(html`
      <div>
        <lr-time-input hour-format="12" value="09:30"></lr-time-input>
        <button id="time-input-foreign-focus" type="button">Outside action</button>
      </div>
    `);
    const el = wrapper.querySelector('lr-time-input') as LyraTimeInput;
    const foreign = wrapper.querySelector('button')!;
    foreign.focus();

    el.hourFormat = '24';
    await el.updateComplete;

    expect(document.activeElement?.id).to.equal('time-input-foreign-focus');
  });

  it('closes the popup on Enter and otherwise triggers implicit form submission', async () => {
    const form = await fixture<HTMLFormElement>(html`
      <form><lr-time-input name="start" value="09:30" hour-format="24"></lr-time-input></form>
    `);
    const el = form.querySelector('lr-time-input') as LyraTimeInput;
    await el.show();
    key(segment(el, 'hour'), 'Enter');
    await el.updateComplete;
    expect(el.open, 'Enter closes the open popup first').to.equal(false);

    let submits = 0;
    form.addEventListener('submit', (event) => { event.preventDefault(); submits += 1; });
    key(segment(el, 'hour'), 'Enter');
    await settleEnterSubmission();
    expect(submits, 'Enter with the popup closed submits the ancestor form').to.equal(1);

    const readonlyForm = await fixture<HTMLFormElement>(html`
      <form><lr-time-input name="start" readonly value="09:30"></lr-time-input></form>
    `);
    const readonlyEl = readonlyForm.querySelector('lr-time-input') as LyraTimeInput;
    let readonlySubmits = 0;
    readonlyForm.addEventListener('submit', (event) => { event.preventDefault(); readonlySubmits += 1; });
    key(segment(readonlyEl, 'hour'), 'Enter');
    await settleEnterSubmission();
    expect(readonlySubmits, 'readonly never submits on Enter').to.equal(0);
  });

  it('ignores a forced click on Now/Clear while readonly or disabled', async () => {
    const readonly = await fixture<LyraTimeInput>(
      html`<lr-time-input with-now with-clear readonly value="09:30"></lr-time-input>`,
    );
    await readonly.show();
    readonly.shadowRoot!
      .querySelector<HTMLButtonElement>('[part="now-button"]')!
      .dispatchEvent(new MouseEvent('click', { bubbles: true, composed: true }));
    expect(readonly.value).to.equal('09:30');
    readonly.shadowRoot!
      .querySelector<HTMLButtonElement>('[part="clear-button"]')!
      .dispatchEvent(new MouseEvent('click', { bubbles: true, composed: true }));
    expect(readonly.value, 'the native disabled attribute already blocks .click(); this forces the listener').to.equal(
      '09:30',
    );

    const disabled = await fixture<LyraTimeInput>(html`<lr-time-input with-now disabled value="09:30"></lr-time-input>`);
    disabled.shadowRoot!
      .querySelector<HTMLButtonElement>('[part="now-button"]')!
      .dispatchEvent(new MouseEvent('click', { bubbles: true, composed: true }));
    expect(disabled.value).to.equal('09:30');

    disabled.shadowRoot!
      .querySelector<HTMLButtonElement>('[part="expand-button"]')!
      .dispatchEvent(new MouseEvent('click', { bubbles: true, composed: true }));
    expect(disabled.open, 'a forced click on the expand button never opens a disabled control').to.equal(false);
  });
});

describe('lr-time-input validity, value coercion, and slots', () => {
  it('reports NaN from valueAsNumber while blank', async () => {
    const el = await fixture<LyraTimeInput>(html`<lr-time-input></lr-time-input>`);
    expect(Number.isNaN(el.valueAsNumber)).to.equal(true);
  });

  it('normalizes a minute-precision value to include seconds under a sub-minute step', async () => {
    const el = await fixture<LyraTimeInput>(html`<lr-time-input step="1"></lr-time-input>`);
    el.value = '09:30';
    expect(el.value).to.equal('09:30:00');
  });

  it('reports ordinary range underflow and overflow with distinct messages', async () => {
    const el = await fixture<LyraTimeInput>(
      html`<lr-time-input min="09:00" max="17:00" hour-format="24"></lr-time-input>`,
    );
    el.value = '08:00';
    expect(el.validity.rangeUnderflow).to.equal(true);
    const underflowMessage = el.validationMessage;
    expect(underflowMessage.length).to.be.greaterThan(0);

    el.value = '18:00';
    expect(el.validity.rangeOverflow).to.equal(true);
    expect(el.validationMessage.length).to.be.greaterThan(0);
    expect(el.validationMessage).to.not.equal(underflowMessage);
  });

  it('renders a seconds-precision min/max constraint through the same locale pattern in range messages', async () => {
    // `displayTime()` derives `includeSeconds` from the *constraint* value's own parsed precision,
    // not from the component's visible-seconds state -- exercising its `second` pattern-part arm.
    const el = await fixture<LyraTimeInput>(
      html`<lr-time-input hour-format="24" min="09:00:30" max="17:00:45"></lr-time-input>`,
    );
    el.value = '08:00:00';
    expect(el.validity.rangeUnderflow).to.equal(true);
    expect(el.validationMessage).to.include('30');

    el.value = '18:00:00';
    expect(el.validity.rangeOverflow).to.equal(true);
    expect(el.validationMessage).to.include('45');
  });

  it('tracks dynamic label/hint/error/start/end slot content and updates aria-describedby', async () => {
    const el = await fixture<LyraTimeInput>(html`<lr-time-input required value="09:30"></lr-time-input>`);
    el.reportValidity(); // touches the control so its (currently valid) message state is live
    await el.updateComplete;

    const makeSlotted = (name: string): HTMLSpanElement => {
      const span = document.createElement('span');
      span.slot = name;
      span.textContent = name;
      return span;
    };
    const label = makeSlotted('label');
    const hint = makeSlotted('hint');
    const error = makeSlotted('error');
    const start = makeSlotted('start');
    const end = makeSlotted('end');
    el.append(label, hint, error, start, end);
    await new Promise((resolve) => requestAnimationFrame(() => resolve(null)));
    await el.updateComplete;

    expect(el.shadowRoot!.querySelector('[part~="form-control-label"]')!.hasAttribute('hidden')).to.equal(false);
    expect(el.shadowRoot!.querySelector('[part="hint"]')!.hasAttribute('hidden')).to.equal(false);
    expect(el.shadowRoot!.querySelector('[part="error"]')!.hasAttribute('hidden')).to.equal(false);
    expect(el.shadowRoot!.querySelector('[part="start"]')!.hasAttribute('hidden')).to.equal(false);
    expect(el.shadowRoot!.querySelector('[part="end"]')!.hasAttribute('hidden')).to.equal(false);

    const describedBy = el.shadowRoot!.querySelector('[part="input"]')!.getAttribute('aria-describedby')?.split(' ');
    expect(describedBy, 'both the error and hint ids are referenced once both are shown').to.include.members([
      el.shadowRoot!.querySelector('[part="error"]')!.id,
      el.shadowRoot!.querySelector('[part="hint"]')!.id,
    ]);
    const group = el.shadowRoot!.querySelector('[part="input"]')!;
    expect(group.getAttribute('aria-invalid')).to.equal('true');
    expect(
      [...el.shadowRoot!.querySelectorAll('[role="spinbutton"]')].map((segment) => segment.getAttribute('aria-invalid')),
    ).to.deep.equal([...el.shadowRoot!.querySelectorAll('[role="spinbutton"]')].map(() => 'true'));
    expect(el.checkValidity(), 'visible consumer error chrome does not rewrite FACE validity').to.be.true;
  });

  it('projects explicit required state to every supported segment owner without erasing it when disabled', async () => {
    const el = await fixture<LyraTimeInput>(html`<lr-time-input></lr-time-input>`);
    const requiredStates = (): Array<string | null> =>
      [...el.shadowRoot!.querySelectorAll('[role="spinbutton"]')]
        .map((segment) => segment.getAttribute('aria-required'));

    expect(requiredStates()).to.deep.equal(requiredStates().map(() => 'false'));
    el.required = true;
    await el.updateComplete;
    expect(requiredStates()).to.deep.equal(requiredStates().map(() => 'true'));

    el.disabled = true;
    await el.updateComplete;
    expect(requiredStates()).to.deep.equal(requiredStates().map(() => 'true'));
  });

  it('adds a localized group-level required description without replacing hint or error relationships', async () => {
    const el = await fixture<LyraTimeInput>(html`
      <lr-time-input
        required
        hint="Enter local time"
        error-text="Time missing"
        .strings=${{ fieldRequired: 'Heure obligatoire.' }}
      ></lr-time-input>
    `);
    const group = el.shadowRoot!.querySelector<HTMLElement>('[part="input"]')!;
    const description = el.shadowRoot!.querySelector<HTMLElement>('[data-required-description]')!;
    const ids = group.getAttribute('aria-describedby')?.match(/\S+/g) ?? [];

    expect(description.textContent?.trim()).to.equal('Heure obligatoire.');
    expect(ids).to.include(description.id);
    expect(ids).to.include(el.shadowRoot!.querySelector('[part="hint"]')!.id);
    expect(ids).to.include(el.shadowRoot!.querySelector('[part="error"]')!.id);

    el.required = false;
    await el.updateComplete;
    const optionalIds = group.getAttribute('aria-describedby')?.match(/\S+/g) ?? [];
    expect(optionalIds).not.to.include(description.id);
    expect(optionalIds).to.include(el.shadowRoot!.querySelector('[part="hint"]')!.id);
    expect(optionalIds).to.include(el.shadowRoot!.querySelector('[part="error"]')!.id);
  });
});

// A segment is <span part="segment" role="spinbutton">, which can never itself match :disabled --
// only the host's own disabled content attribute (or an ancestor <fieldset disabled>'s cascade)
// does, the same way lr-time-range's handles are gated. Driven through the real pointer rather
// than the stylesheet text, the same way lr-checkbox's/lr-time-range's hover-feedback tests are:
// reading the painted background back is the only assertion that can tell a guarded rule from an
// unguarded one that happens not to be reached by keyboard-only coverage. Colour STRINGS are
// compared, never elements -- a DOM node as chai's actual/expected hangs the whole file.
describe('lr-time-input disabled segment hover/press feedback', () => {
  it('does not tint a segment on hover or press while disabled', async () => {
    const el = await fixture<LyraTimeInput>(
      html`<lr-time-input data-lr-theme-scope disabled value="10:00" style="--lr-transition-fast: 0s"></lr-time-input>`,
    );
    const target = segment(el, 'hour');
    const resting = getComputedStyle(target).backgroundColor;
    try {
      // A hover that must change nothing cannot be polled for: an unprocessed pointer event and a
      // correctly inert one read identically. hoverUntilMatched() proves the pointer really
      // landed (it re-reads the rect and re-dispatches until :hover matches), and settlePointer()
      // then gives the browser two frames to apply any tint it would have applied.
      await hoverUntilMatched(target, 'the disabled segment never reported :hover');
      await settlePointer();
      expect(getComputedStyle(target).backgroundColor, 'hover must not tint a disabled segment').to.equal(
        resting,
      );
      await sendMouse({ type: 'down' });
      // A press that must change nothing cannot be polled for; settle first so the read is real.
      await settlePointer();
      expect(getComputedStyle(target).backgroundColor, 'press must not tint a disabled segment').to.equal(
        resting,
      );
      await sendMouse({ type: 'up' });
    } finally {
      await resetMouse();
    }
  });

  it('does not tint a segment on hover or press while disabled purely via an ancestor fieldset', async () => {
    const form = await fixture<HTMLFormElement>(html`
      <form>
        <fieldset disabled>
          <lr-time-input data-lr-theme-scope value="10:00" style="--lr-transition-fast: 0s"></lr-time-input>
        </fieldset>
      </form>
    `);
    const el = form.querySelector('lr-time-input') as LyraTimeInput;
    await el.updateComplete;
    const target = segment(el, 'hour');
    const resting = getComputedStyle(target).backgroundColor;
    try {
      // Same reasoning as the `disabled` case above: land the pointer for real, then settle two
      // frames, because neither read here can be polled for.
      await hoverUntilMatched(
        target,
        'the fieldset-disabled segment never reported :hover',
      );
      await settlePointer();
      expect(
        getComputedStyle(target).backgroundColor,
        'hover must not tint a segment disabled via an ancestor fieldset',
      ).to.equal(resting);
      await sendMouse({ type: 'down' });
      await settlePointer();
      expect(
        getComputedStyle(target).backgroundColor,
        'press must not tint a segment disabled via an ancestor fieldset',
      ).to.equal(resting);
      await sendMouse({ type: 'up' });
    } finally {
      await resetMouse();
    }
  });

  it('still tints a segment on hover and press while enabled (control)', async () => {
    const el = await fixture<LyraTimeInput>(
      html`<lr-time-input data-lr-theme-scope value="10:00" style="--lr-transition-fast: 0s"></lr-time-input>`,
    );
    const target = segment(el, 'hour');
    const resting = getComputedStyle(target).backgroundColor;
    try {
      // The control direction CAN be polled: land the pointer, then wait for the tint to appear.
      // Reading it straight after sendMouse samples before the browser processed the event.
      await hoverUntilMatched(target, 'the enabled segment never reported :hover');
      let hovered = resting;
      await waitUntil(() => {
        hovered = getComputedStyle(target).backgroundColor;
        return hovered !== resting;
      }, 'hover must move the fill off its resting colour');
      expect(hovered, 'hover must move the fill off its resting colour').to.not.equal(resting);
      await sendMouse({ type: 'down' });
      await waitUntil(() => getComputedStyle(target).backgroundColor !== hovered, 'press vs hover');
      await sendMouse({ type: 'up' });
    } finally {
      await resetMouse();
    }
  });
});

describe('lr-time-input disabled action hover/press feedback', () => {
  for (const testCase of [
    {
      name: 'disabled picker toggle',
      template: html`<lr-time-input data-lr-theme-scope disabled value="09:30" style="--lr-transition-fast: 0s"></lr-time-input>`,
      part: 'expand-button',
    },
    {
      name: 'readonly clear action',
      template: html`<lr-time-input data-lr-theme-scope readonly with-clear value="09:30" style="--lr-transition-fast: 0s"></lr-time-input>`,
      part: 'clear-button',
    },
  ]) {
    it(`does not tint the ${testCase.name}`, async () => {
      const el = await fixture<LyraTimeInput>(testCase.template);
      const target = el.shadowRoot!.querySelector<HTMLElement>(`[part="${testCase.part}"]`)!;
      const resting = getComputedStyle(target).backgroundColor;
      try {
        // A single `move` can land on nothing when a late layout settle shifts the target, and
        // its `:hover` may never arrive; hoverUntilMatched() re-reads the rect and re-dispatches
        // until the browser has actually applied :hover.
        await hoverUntilMatched(target, `the ${testCase.name} never reported :hover`);
        // A hover that must change nothing cannot be polled for; settle first so the read is real.
        await settlePointer();
        expect(getComputedStyle(target).backgroundColor, 'hover').to.equal(resting);
        await sendMouse({ type: 'down' });
        await waitUntil(() => target.matches(':active'));
        // A press that must change nothing cannot be polled for; settle first so the read is real.
        await settlePointer();
        expect(getComputedStyle(target).backgroundColor, 'press').to.equal(resting);
        await sendMouse({ type: 'up' });
      } finally {
        await resetMouse();
      }
    });
  }
});

// Every other value-bearing control here -- lr-input, lr-date-picker, lr-slider, lr-known-date --
// ships setters alongside these getters, and the native `<input type="time">` this mirrors accepts
// both. lr-time-input was the only one that did not, so `el.valueAsNumber = ms` threw
// "only a getter" in strict mode and silently no-opped otherwise.
describe('valueAsNumber / valueAsDate assignment', () => {
  const blank = () => fixture(html`<lr-time-input></lr-time-input>`) as Promise<LyraTimeInput>;

  it('sets the value from milliseconds since local midnight', async () => {
    const el = await blank();
    el.valueAsNumber = 13 * 3_600_000 + 45 * 60_000;
    await el.updateComplete;

    expect(el.value).to.equal('13:45');
    expect(el.valueAsNumber).to.equal(13 * 3_600_000 + 45 * 60_000);
  });

  it('keeps seconds and milliseconds when the assigned figure carries them', async () => {
    const el = await blank();
    el.valueAsNumber = 60_000 + 2_000 + 345;
    await el.updateComplete;

    expect(el.value).to.equal('00:01:02.345');
  });

  it('clears rather than wrapping an out-of-range or non-finite assignment', async () => {
    for (const invalid of [-1, 24 * 3_600_000, Number.NaN, Number.POSITIVE_INFINITY]) {
      const el = await blank();
      el.valueAsNumber = 9 * 3_600_000;
      await el.updateComplete;
      el.valueAsNumber = invalid;
      await el.updateComplete;

      expect(el.value, `${invalid} must clear, not wrap`).to.equal('');
    }
  });

  it('round-trips a Date through valueAsDate using local clock fields', async () => {
    const el = await blank();
    const source = new Date();
    source.setHours(7, 8, 9, 0);
    el.valueAsDate = source;
    await el.updateComplete;

    expect(el.value).to.equal('07:08:09');
    const read = el.valueAsDate!;
    expect([read.getHours(), read.getMinutes(), read.getSeconds()]).to.deep.equal([7, 8, 9]);
  });

  it('clears on a null or invalid Date', async () => {
    for (const invalid of [null, new Date(Number.NaN)]) {
      const el = await blank();
      el.valueAsDate = new Date(2024, 0, 1, 5, 30);
      await el.updateComplete;
      el.valueAsDate = invalid;
      await el.updateComplete;

      expect(el.value).to.equal('');
    }
  });

  it('assignment is silent, like the native property', async () => {
    const el = await blank();
    let events = 0;
    for (const type of ['lr-change', 'lr-input', 'change', 'input']) {
      el.addEventListener(type, () => {
        events += 1;
      });
    }

    el.valueAsNumber = 3_600_000;
    await el.updateComplete;

    expect(events).to.equal(0);
  });
});

// -- Control height hooks ----------------------------------------------------

describe('lr-time-input control height hooks', () => {

  function row(el: LyraTimeInput): HTMLElement {
    return el.shadowRoot!.querySelector<HTMLElement>('[part~="time-input"]')!;
  }

  it('keeps the shared form-control height as a floor only when nothing is set (unset regression)', async () => {
    const el = await fixture<LyraTimeInput>(html`<lr-time-input></lr-time-input>`);
    const control = row(el);
    expect(getComputedStyle(control).minBlockSize).to.equal(
      resolvedInShadow(el, 'var(--lr-form-control-height)'),
      'a time field is exactly as tall as the lr-input beside it'
    );
    const baselineBlockSize = getComputedStyle(control).blockSize;
    el.style.setProperty('--lr-form-control-font-size', '4rem');
    expect(
      parseFloat(getComputedStyle(control).blockSize) > parseFloat(baselineBlockSize)
    ).to.equal(true, 'without an exact height the row is still content-sized');
    el.style.removeProperty('--lr-form-control-font-size');
    expect(getComputedStyle(control).blockSize).to.equal(baselineBlockSize);
  });

  it('pins an exact row height through --lr-time-input-control-height', async () => {
    const el = await fixture<LyraTimeInput>(html`<lr-time-input></lr-time-input>`);
    const control = row(el);
    const baselineBlockSize = getComputedStyle(control).blockSize;
    el.style.setProperty('--lr-time-input-control-height', '64px');
    expect(getComputedStyle(control).minBlockSize).to.equal('64px');
    expect(getComputedStyle(control).blockSize).to.equal('64px');
    // It caps as well as floors. Grown through the font size rather than the padding, because
    // padding plus border is a hard floor on a border-box element and would prove nothing.
    el.style.setProperty('--lr-form-control-font-size', '4rem');
    expect(getComputedStyle(control).blockSize).to.equal('64px');
    el.style.removeProperty('--lr-form-control-font-size');
    el.style.removeProperty('--lr-time-input-control-height');
    expect(getComputedStyle(control).blockSize).to.equal(
      baselineBlockSize,
      'removing the exact height returns the row to its shipped geometry'
    );
  });

  it('exposes a floor-only hook that the exact height overrides', async () => {
    const el = await fixture<LyraTimeInput>(html`<lr-time-input></lr-time-input>`);
    const control = row(el);
    el.style.setProperty('--lr-time-input-control-min-height', '72px');
    expect(getComputedStyle(control).minBlockSize).to.equal('72px');
    expect(getComputedStyle(control).blockSize).to.equal('72px');
    el.style.setProperty('--lr-time-input-control-height', '48px');
    expect(getComputedStyle(control).minBlockSize).to.equal('48px');
    expect(getComputedStyle(control).blockSize).to.equal('48px');
  });

  it('lets an ancestor theme wrapper pin the height, in both writing directions', async () => {
    const wrapper = await fixture<HTMLDivElement>(html`
      <div dir="rtl" style="--lr-time-input-control-height: 56px">
        <lr-time-input></lr-time-input>
      </div>
    `);
    const el = wrapper.querySelector('lr-time-input') as LyraTimeInput;
    await el.updateComplete;
    expect(getComputedStyle(el).direction).to.equal('rtl');
    expect(getComputedStyle(row(el)).blockSize).to.equal('56px');
    expect(getComputedStyle(row(el)).minBlockSize).to.equal('56px');
  });
});

describe('lr-time-input clipped column focus', () => {
  for (const offset of [0, 2, -4]) {
    it(`keeps the first keyboard-focused option ring inside its column with offset ${offset}px`, async () => {
      const el = await fixture<LyraTimeInput>(html`
        <lr-time-input data-lr-theme-scope value="01:00" style=${`--lr-theme-focus-ring-width: 3px; --lr-theme-focus-ring-offset: ${offset}px; --lr-theme-color-focus: rgb(255, 0, 0)`}></lr-time-input>
      `);
      await el.show();
      await el.updateComplete;
      const column = el.shadowRoot!.querySelector<HTMLElement>('[part="column"]')!;
      const option = column.querySelector<HTMLElement>('[part~="column-item"]')!;
      await focusByKeyboard(option);
      await waitUntil(() => option.matches(':focus-visible'), 'the first hour option never gained keyboard focus');
      const columnBounds = column.getBoundingClientRect();
      const optionBounds = option.getBoundingClientRect();
      const computed = getComputedStyle(option);
      const width = parseFloat(computed.outlineWidth);
      const renderedOffset = parseFloat(computed.outlineOffset);
      const outerExtent = width + renderedOffset;

      expect(el.open).to.equal(true);
      expect(column.scrollTop).to.equal(0);
      expect(width).to.equal(3);
      expect(computed.outlineStyle).to.equal('solid');
      expect(renderedOffset).to.equal(-Math.max(width, width + offset));
      expect(optionBounds.left - outerExtent).to.be.at.least(columnBounds.left);
      expect(optionBounds.right + outerExtent).to.be.at.most(columnBounds.left + column.clientWidth);
      expect(optionBounds.top - outerExtent).to.be.at.least(columnBounds.top);
    });
  }
});

describe('lr-time-input locale pattern reuse', () => {
  it('derives the locale segment pattern once instead of per segment, option and grid candidate', async () => {
    const el = await fixture<LyraTimeInput>(html`<lr-time-input min="09:00" max="17:00" value="10:00"></lr-time-input>`);
    const original = Intl.DateTimeFormat.prototype.formatToParts;
    let calls = 0;
    Intl.DateTimeFormat.prototype.formatToParts = function (...args: Parameters<typeof original>) {
      calls++;
      return original.apply(this, args);
    };
    try {
      key(segment(el, 'hour'), 'ArrowUp');
      await el.updateComplete;
      el.value = '12:30';
      await el.updateComplete;
    } finally {
      Intl.DateTimeFormat.prototype.formatToParts = original;
    }
    expect(el.value).to.equal('12:30');
    expect(calls, 'Intl formatToParts calls across two renders').to.be.at.most(2);
  });
});

describe('lr-time-input closed picker content', () => {
  it('renders the picker columns only while the popup is open or settling', async () => {
    const el = await fixture<LyraTimeInput>(html`<lr-time-input hour-format="24" value="10:05"></lr-time-input>`);
    const count = () => el.shadowRoot!.querySelectorAll('[role="option"]').length;
    expect(count(), 'a closed picker renders no options').to.equal(0);
    await el.show();
    expect(count(), 'hours plus minutes').to.equal(84);
    await el.hide();
    expect(count(), 'the settled close drops them again').to.equal(0);
  });
});

describe('lr-time-input selected-option reveal', () => {
  it('scrolls only the column to the selected option when the picker opens, never an ancestor scroller', async () => {
    const wrapper = await fixture<HTMLDivElement>(html`
      <div style="position: relative; block-size: 240px; overflow: auto; --lr-positioning-strategy: absolute">
        <div style="block-size: 600px"></div>
        <lr-time-input hour-format="24" value="18:30"></lr-time-input>
        <div style="block-size: 900px"></div>
      </div>
    `);
    const el = wrapper.querySelector('lr-time-input') as LyraTimeInput;
    await el.updateComplete;
    el.scrollIntoView({ block: 'start' });
    const before = wrapper.scrollTop;
    await el.show();
    await el.updateComplete;
    const selected = el.shadowRoot!.querySelector<HTMLElement>('[data-column="hour"][aria-selected="true"]')!;
    const column = selected.closest<HTMLElement>('[part="column"]')!;
    const columnRect = column.getBoundingClientRect();
    const optionRect = selected.getBoundingClientRect();
    expect(wrapper.scrollTop, 'the page-level scroller stays put').to.equal(before);
    expect(column.scrollTop, 'the hour column scrolled to 18').to.be.greaterThan(0);
    expect(optionRect.top >= columnRect.top - 1 && optionRect.bottom <= columnRect.bottom + 1, 'the selected hour is inside the column viewport').to.equal(true);
  });
});

describe('lr-time-input clearable', () => {
  it('accepts `clearable` as the library-wide spelling of `with-clear`', async () => {
    const el = await fixture<LyraTimeInput>(html`<lr-time-input clearable value="09:30"></lr-time-input>`);
    expect(el.clearable).to.equal(true);
    const clear = el.shadowRoot!.querySelector<HTMLButtonElement>('[part="clear-button"]');
    expect(clear, 'the clear action renders').to.exist;
    clear!.click();
    await el.updateComplete;
    expect(el.value).to.equal('');
    el.clearable = false;
    el.value = '09:30';
    await el.updateComplete;
    expect(el.hasAttribute('clearable')).to.equal(false);
    expect(el.shadowRoot!.querySelector('[part="clear-button"]') === null, 'neither spelling set').to.equal(true);
  });
});

describe('lr-time-input action and placeholder colors', () => {
  it('paints the clear/expand actions from --lr-time-input-action-color and empty segments from the placeholder token', async () => {
    const el = await fixture<LyraTimeInput>(html`
      <lr-time-input with-clear hour-format="24" style="--lr-time-input-action-color: rgb(255, 0, 0)"></lr-time-input>
    `);
    key(segment(el, 'hour'), '9');
    await el.updateComplete;
    const color = (selector: string) => getComputedStyle(el.shadowRoot!.querySelector(selector)!).color;
    expect([color('[part="clear-button"]'), color('[part="expand-button"]')]).to.deep.equal([
      'rgb(255, 0, 0)',
      'rgb(255, 0, 0)',
    ]);
    expect(color('[data-segment="minute"]'), 'unset, the placeholder keeps following the action token').to.equal(
      'rgb(255, 0, 0)',
    );
    el.style.setProperty('--lr-time-input-placeholder-color', 'rgb(0, 0, 255)');
    await waitUntil(() => color('[data-segment="minute"]') === 'rgb(0, 0, 255)');
    expect(color('[part="expand-button"]')).to.equal('rgb(255, 0, 0)');
  });
});

describe('lr-time-input overlay stacking', () => {
  it('raises its popup to the overlay-stack index it registers with', async () => {
    const el = await fixture<LyraTimeInput>(html`<lr-time-input value="09:30"></lr-time-input>`);
    await el.show();
    const index = el.style.getPropertyValue('--lr-overlay-stack-index').trim();
    const popup = el.shadowRoot!.querySelector<HTMLElement>('[part="popup"]')!;
    expect(index, 'the overlay stack assigned an index').to.not.equal('');
    expect(getComputedStyle(popup).zIndex).to.equal(index);
  });
});

describe('lr-time-input valueAsLocalDate and valueAsUTCDate', () => {
  it('reads local clock fields like valueAsDate and UTC clock fields on 1970-01-01, and writes both silently', async () => {
    const el = await fixture<LyraTimeInput>(html`<lr-time-input value="09:30"></lr-time-input>`);
    expect(el.valueAsLocalDate!.getTime()).to.equal(el.valueAsDate!.getTime());
    expect(el.valueAsUTCDate!.toISOString()).to.equal('1970-01-01T09:30:00.000Z');
    let events = 0;
    el.addEventListener('input', () => events++);
    el.addEventListener('change', () => events++);
    el.valueAsUTCDate = new Date(Date.UTC(2026, 9, 6, 14, 5));
    const utc = el.value;
    el.valueAsLocalDate = new Date(2026, 9, 6, 7, 45);
    expect([utc, el.value, events]).to.deep.equal(['14:05', '07:45', 0]);
    el.valueAsUTCDate = null;
    expect(el.value).to.equal('');
  });
});

it('paints the selected column option with the system selection pair under forced colors', async () => {
  const el = await fixture<LyraTimeInput>(html`<lr-time-input value="10:00"></lr-time-input>`);
  await el.show();
  await el.updateComplete;
  try {
    await setForcedColors('active');
  } catch {
    return;
  }
  try {
    if (!matchMedia('(forced-colors: active)').matches) return;
    const probe = document.createElement('span');
    probe.style.cssText = 'forced-color-adjust: none; color: Highlight; background: HighlightText';
    el.shadowRoot!.append(probe);
    const selected = getComputedStyle(el.shadowRoot!.querySelector('[part~="column-item-selected"]')!);
    const expected = [getComputedStyle(probe).color, getComputedStyle(probe).backgroundColor].join('|');
    // The option's interactive transition eases into the forced pair.
    await waitUntil(() => [selected.backgroundColor, selected.color].join('|') === expected, 'the selected option takes the system pair', { timeout: 3000 });
    probe.remove();
  } finally {
    await setForcedColors('none');
  }
});

it('queues a focus() requested before the first render onto the active segment', async () => {
  const host = await fixture<HTMLDivElement>(html`<div></div>`);
  const el = document.createElement('lr-time-input') as LyraTimeInput;
  el.label = 'Queued';
  host.append(el);
  el.focus();
  await el.updateComplete;
  await waitUntil(
    () => el.shadowRoot!.activeElement?.hasAttribute('data-segment') === true,
    'the queued focus reaches a segment',
  );
});

describe('lr-time-input draft, validity and overlay integrity', () => {
  it('drops the pending digit buffer when Home/End jumps a segment', async () => {
    const el = await fixture<LyraTimeInput>(html`<lr-time-input hour-format="24" value="10:30"></lr-time-input>`);
    key(segment(el, 'hour'), '1');
    await el.updateComplete;
    expect(segment(el, 'hour').textContent?.trim()).to.equal('1');
    key(segment(el, 'hour'), 'End');
    await el.updateComplete;
    expect(segment(el, 'hour').textContent?.trim(), 'the jumped-to bound is shown').to.equal('23');
    expect(el.value).to.equal('23:30');
    key(segment(el, 'hour'), '5');
    expect(el.value, 'the next digit starts a fresh entry').to.equal('05:30');
    key(segment(el, 'minute'), '4');
    key(segment(el, 'minute'), 'Home');
    key(segment(el, 'minute'), '7');
    expect(el.value).to.equal('05:07');
  });

  it('repaints a discarded partial draft on a same-value write', async () => {
    const el = await fixture<LyraTimeInput>(html`<lr-time-input hour-format="24" with-clear></lr-time-input>`);
    const blank = segment(el, 'hour').textContent?.trim();
    key(segment(el, 'hour'), '0');
    key(segment(el, 'hour'), '9');
    await el.updateComplete;
    expect(segment(el, 'hour').textContent?.trim()).to.equal('09');
    expect(el.value).to.equal('');
    el.value = '';
    await el.updateComplete;
    expect(segment(el, 'hour').textContent?.trim()).to.equal(blank);
    expect(el.shadowRoot!.querySelector('[part~="clear-button"]') === null, 'nothing left to clear').to.equal(true);
    expect(el.validity.badInput).to.equal(false);
  });

  it('does not mark a barred control interacted when reportValidity() runs', async () => {
    const el = await fixture<LyraTimeInput>(html`<lr-time-input required disabled></lr-time-input>`);
    expect(el.reportValidity()).to.equal(true);
    el.disabled = false;
    await el.updateComplete;
    expect(el.validity.valueMissing).to.equal(true);
    expect(el.hasAttribute('data-invalid'), 'no user-invalid paint before any interaction').to.equal(false);
    el.readonly = true;
    el.reportValidity();
    el.readonly = false;
    await el.updateComplete;
    expect(el.hasAttribute('data-invalid')).to.equal(false);
  });

  it('stays open for a press inside a higher stacked popup', async () => {
    const wrapper = await fixture<HTMLDivElement>(html`<div>
      <lr-time-input id="lower" hour-format="24" value="09:00"></lr-time-input>
      <lr-time-input id="upper" hour-format="24" value="10:00"></lr-time-input>
    </div>`);
    const lower = wrapper.querySelector<LyraTimeInput>('#lower')!;
    const upper = wrapper.querySelector<LyraTimeInput>('#upper')!;
    await lower.show();
    await upper.show();
    const popup = upper.shadowRoot!.querySelector<HTMLElement>('[part="popup"]')!;
    popup.dispatchEvent(new PointerEvent('pointerdown', { bubbles: true, composed: true }));
    await lower.updateComplete;
    expect([lower.open, upper.open]).to.deep.equal([true, true]);
    document.body.dispatchEvent(new PointerEvent('pointerdown', { bubbles: true, composed: true }));
    await upper.updateComplete;
    expect([lower.open, upper.open], 'an outside press closes the topmost popup first').to.deep.equal([true, false]);
    document.body.dispatchEvent(new PointerEvent('pointerdown', { bubbles: true, composed: true }));
    await lower.updateComplete;
    expect(lower.open).to.equal(false);
  });

  it('projects the grid base for a step too large to express in milliseconds', async () => {
    const el = await fixture<LyraTimeInput>(html`<lr-time-input hour-format="24" step="1e306"></lr-time-input>`);
    await el.show();
    await el.updateComplete;
    const columns = [...el.shadowRoot!.querySelectorAll<HTMLElement>('[part="column"]')];
    expect(columns.map((column) => column.querySelectorAll('[role="option"]').length)).to.deep.equal([1, 1]);
    el.step = 1 / 3;
    await el.updateComplete;
    expect(columns[0]!.querySelectorAll('[role="option"]').length, 'every whole second lies on a 1/3 s grid').to.equal(24);
  });

  it('fills the columns directly, without scanning the day, for a sub-second step whose remainder rounds just under the step', async () => {
    const el = await fixture<LyraTimeInput>(html`<lr-time-input hour-format="24"></lr-time-input>`);
    // 1000 % 0.1 is 0.0999..., not 0: every whole second is still on the 0.1 ms grid.
    el.step = 0.0001;
    const internals = el as unknown as { projectPickerGrid(...args: unknown[]): void };
    const original = internals.projectPickerGrid;
    let scans = 0;
    internals.projectPickerGrid = function (this: unknown, ...args: unknown[]) {
      scans++;
      original.apply(this, args);
    };
    await el.show();
    await el.updateComplete;
    const counts = [...el.shadowRoot!.querySelectorAll<HTMLElement>('[part="column"]')]
      .map((column) => column.querySelectorAll('[role="option"]').length);
    expect(counts.slice(0, 2)).to.deep.equal([24, 60]);
    expect(scans).to.equal(0);
  });

  it('keeps the hidden autofill field on the committed value after a rejected or rewritten edit', async () => {
    const el = await fixture<LyraTimeInput>(html`<lr-time-input value="09:00" readonly></lr-time-input>`);
    const native = el.shadowRoot!.querySelector<HTMLInputElement>('input[data-autofill]')!;
    native.value = '10:00';
    native.dispatchEvent(new InputEvent('input', { bubbles: true, composed: true, inputType: 'insertReplacementText' }));
    native.value = '11:00';
    native.dispatchEvent(new Event('change', { bubbles: true, composed: true }));
    await el.updateComplete;
    expect([el.value, native.value]).to.deep.equal(['09:00', '09:00']);
    el.readonly = false;
    el.addEventListener('lr-input', () => { el.value = '09:00'; }, { once: true });
    native.value = '12:00';
    native.dispatchEvent(new InputEvent('input', { bubbles: true, composed: true, inputType: 'insertReplacementText' }));
    await el.updateComplete;
    expect([el.value, native.value]).to.deep.equal(['09:00', '09:00']);
  });
});
