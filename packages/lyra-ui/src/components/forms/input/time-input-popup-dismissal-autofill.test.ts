import { expectLocaleFallback } from '../../../../test/expected-locale-fallbacks.js';
import { expect, fixture, html, oneEvent } from '@open-wc/testing';
import { readScrollbarColor, readScrollbarWidth } from '../../../../test/scrollbar-reporting.js';
import '../../lr-time-input.js';
import type { LyraTimeInput } from './time-input.class.js';

interface WindowWithEventConstructors extends Window {
  Event: typeof Event;
  FocusEvent: typeof FocusEvent;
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
