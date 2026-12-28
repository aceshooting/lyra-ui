import { expectLocaleFallback } from '../../../../test/expected-locale-fallbacks.js';
import { fixture, expect, oneEvent, html } from '@open-wc/testing';
import '../../lr-known-date.js';
import '../../lr-input.js';
import '../../lr-button.js';
import { LyraKnownDate } from '../../lr-known-date.js';
import { focusByKeyboard } from '../../../../test/wtr-focus.js';
import { KnownDateErrorForwardWrapper, fields, fieldOrder, fieldFor, typeInto } from '../../../../test/known-date-fixtures.js';

customElements.define('known-date-error-forward-wrapper', KnownDateErrorForwardWrapper);

expectLocaleFallback('ar', ['dateInputInvalid', 'knownDateDay', 'knownDateMonth', 'knownDateYear']);

expectLocaleFallback('de-DE', ['dateInputInvalid', 'knownDateDay', 'knownDateMonth', 'knownDateYear']);

expectLocaleFallback('fa', ['dateInputInvalid', 'knownDateDay', 'knownDateMonth', 'knownDateYear']);

expectLocaleFallback('ja-JP', ['knownDateDay', 'knownDateMonth', 'knownDateYear']);

describe('mirrored Web Awesome public surface', () => {
  it('defaults appearance/pill and renders distinct filled and pill treatments', async () => {
    const el = (await fixture(html`<lr-known-date locale="en-GB"></lr-known-date>`)) as LyraKnownDate;
    await el.updateComplete;
    const day = fieldFor(el, 'day');
    const outlinedBackground = getComputedStyle(day).backgroundColor;
    const outlinedRadius = getComputedStyle(day).borderRadius;

    expect(el.appearance).to.equal('outlined');
    expect(el.pill).to.be.false;

    el.appearance = 'filled';
    el.pill = true;
    await el.updateComplete;
    expect(el.getAttribute('appearance')).to.equal('filled');
    expect(el.hasAttribute('pill')).to.be.true;
    expect(getComputedStyle(day).backgroundColor).to.not.equal(outlinedBackground);
    expect(getComputedStyle(day).borderRadius).to.not.equal(outlinedRadius);
  });

  it('uses with-label/with-hint as SSR slot-presence signals and supports unsetting them', async () => {
    const el = (await fixture(html`<lr-known-date with-label with-hint></lr-known-date>`)) as LyraKnownDate;
    await el.updateComplete;
    const legend = el.shadowRoot!.querySelector('[part~="legend"]') as HTMLElement;
    const hint = el.shadowRoot!.querySelector('[part~="hint"]') as HTMLElement;
    expect(getComputedStyle(legend).display).to.not.equal('none');
    expect(getComputedStyle(hint).display).to.not.equal('none');

    el.withLabel = false;
    el.withHint = false;
    await el.updateComplete;
    expect(getComputedStyle(legend).display).to.equal('none');
    expect(getComputedStyle(hint).display).to.equal('none');
  });

  it('publishes the exact compatibility part aliases and no removed label part', async () => {
    const el = (await fixture(
      html`<lr-known-date locale="en-GB" label="Birth date"></lr-known-date>`,
    )) as LyraKnownDate;
    await el.updateComplete;
    const label = el.shadowRoot!.querySelector('[part~="form-control-label"]') as HTMLElement;
    const fieldsRow = el.shadowRoot!.querySelector('[part~="form-control-input"]') as HTMLElement;
    expect(label.part.contains('form-control-label')).to.be.true;
    expect(el.shadowRoot!.querySelectorAll('[part~="label"]').length).to.equal(0);
    expect(fieldsRow.part.contains('fields')).to.be.true;
    for (const field of ['day', 'month', 'year'] as const) {
      const block = fieldFor(el, field).parentElement!;
      expect(block.part.contains('field')).to.be.true;
      expect(block.part.contains(`field-${field}`)).to.be.true;
    }
  });

  it('round-trips the public parts object and keeps the hidden valueInput mirror synchronized', async () => {
    const el = (await fixture(html`
      <lr-known-date locale="en-GB" min="2000-01-01" max="2030-12-31" required></lr-known-date>
    `)) as LyraKnownDate;
    await el.updateComplete;

    el.parts = { day: '5', month: '3', year: '2026' };
    await el.updateComplete;
    expect(el.value).to.equal('2026-03-05');
    expect(fieldFor(el, 'day').value).to.equal('5');
    expect(el.valueInput?.constructor.name === 'HTMLInputElement').to.equal(true);
    expect(el.valueInput.type).to.equal('date');
    expect(el.valueInput.value).to.equal('2026-03-05');
    expect(el.valueInput.min).to.equal('2000-01-01');
    expect(el.valueInput.max).to.equal('2030-12-31');
    expect(el.valueInput.required).to.be.true;

    el.value = '2027-04-06';
    await el.updateComplete;
    expect(el.parts).to.deep.equal({ day: '6', month: '4', year: '2027' });
    expect(el.valueInput.value).to.equal('2027-04-06');
  });

  it('publishes blank and disabled custom states, including fieldset-cascaded disablement', async () => {
    const form = (await fixture(html`
      <form>
        <fieldset><lr-known-date></lr-known-date></fieldset>
      </form>
    `)) as HTMLFormElement;
    const fieldset = form.querySelector('fieldset')!;
    const el = form.querySelector('lr-known-date') as LyraKnownDate;
    await el.updateComplete;
    expect(el.internals.states.has('blank')).to.be.true;
    expect(el.internals.states.has('disabled')).to.be.false;

    fieldset.disabled = true;
    await el.updateComplete;
    expect(el.internals.states.has('disabled')).to.be.true;

    el.value = '2026-03-05';
    await el.updateComplete;
    expect(el.internals.states.has('blank')).to.be.false;
  });

  it('focuses the first empty field and resetValidity clears only consumer validity', async () => {
    const el = (await fixture(html`<lr-known-date locale="en-GB" required></lr-known-date>`)) as LyraKnownDate;
    await el.updateComplete;
    el.parts = { day: '5', month: '', year: '' };
    await el.updateComplete;
    el.focus();
    expect(el.shadowRoot!.activeElement === fieldFor(el, 'month')).to.equal(true);

    el.setCustomValidity('Server rejected this date');
    expect(el.validity.customError).to.be.true;
    el.resetValidity();
    expect(el.validity.customError).to.be.false;
    expect(el.validity.badInput).to.be.true;
  });

  it('anchors validationTarget on the first visible field, not the hidden native mirror', async () => {
    const el = (await fixture(
      html`<lr-known-date locale="en-GB" required></lr-known-date>`
    )) as LyraKnownDate;
    await el.updateComplete;

    const visibleFields = fields(el);
    expect(visibleFields.length).to.equal(3);
    expect(el.validationTarget === visibleFields[0]).to.be.true;
    expect(el.validationTarget === el.valueInput).to.be.false;
    expect(el.validationTarget?.hasAttribute('hidden')).to.be.false;
    expect(el.validationTarget?.getAttribute('tabindex')).to.not.equal('-1');
  });

  it('lets validationTarget be overridden and restored to the default field anchor', async () => {
    const el = (await fixture(
      html`<lr-known-date locale="en-GB"></lr-known-date>`
    )) as LyraKnownDate;
    await el.updateComplete;

    const defaultTarget = el.validationTarget;
    const anchor = document.createElement('span');
    expect(defaultTarget === fields(el)[0]).to.be.true;

    el.validationTarget = anchor;
    expect(el.validationTarget === anchor).to.equal(true);

    el.validationTarget = undefined;
    expect(el.validationTarget === defaultTarget).to.equal(true);
  });
});

describe('auto-advance and backspace navigation', () => {
  it('does not auto-advance after an input listener moved focus elsewhere', async () => {
    const el = (await fixture(html`<lr-known-date locale="en-GB"></lr-known-date>`)) as LyraKnownDate;
    await el.updateComplete;
    fieldFor(el, 'day').focus();
    el.addEventListener('lr-input', () => fieldFor(el, 'year').focus(), { once: true });
    typeInto(fieldFor(el, 'day'), '27');
    await el.updateComplete;
    expect(el.shadowRoot!.activeElement === fieldFor(el, 'year')).to.equal(true);
  });

  it('stays in a field that an input listener cleared', async () => {
    const el = (await fixture(html`<lr-known-date locale="en-GB"></lr-known-date>`)) as LyraKnownDate;
    await el.updateComplete;
    fieldFor(el, 'day').focus();
    el.addEventListener('lr-input', () => { el.value = '2020-01-02'; el.value = ''; }, { once: true });
    typeInto(fieldFor(el, 'day'), '27');
    await el.updateComplete;
    expect(fieldFor(el, 'day').value).to.equal('');
    expect(el.shadowRoot!.activeElement === fieldFor(el, 'day')).to.equal(true);
  });

  it('checks min, max and readonly at once', async () => {
    const el = (await fixture(html`<lr-known-date value="2020-05-05"></lr-known-date>`)) as LyraKnownDate;
    await el.updateComplete;
    el.min = '2021-01-01';
    expect(el.checkValidity()).to.equal(false);
    el.readonly = true;
    expect(el.checkValidity()).to.equal(true);
  });

  it('auto-advances focus after the 2nd digit in day or month, but not after the 4th digit in year', async () => {
    const el = (await fixture(html`<lr-known-date locale="en-GB"></lr-known-date>`)) as LyraKnownDate;
    await el.updateComplete;

    typeInto(fieldFor(el, 'day'), '27');
    await el.updateComplete;
    expect(el.shadowRoot!.activeElement === fieldFor(el, 'month')).to.equal(true);

    typeInto(fieldFor(el, 'month'), '03');
    await el.updateComplete;
    expect(el.shadowRoot!.activeElement === fieldFor(el, 'year')).to.equal(true);

    fieldFor(el, 'year').focus();
    typeInto(fieldFor(el, 'year'), '2007');
    await el.updateComplete;
    // Nothing after year -- focus stays put instead of moving off the control.
    expect(el.shadowRoot!.activeElement === fieldFor(el, 'year')).to.equal(true);
  });

  it('moves focus to the previous field on Backspace in an already-empty field, without altering its content', async () => {
    const el = (await fixture(
      html`<lr-known-date locale="en-GB" value="2007-03-27"></lr-known-date>`,
    )) as LyraKnownDate;
    await el.updateComplete;

    const month = fieldFor(el, 'month');
    month.value = '';
    month.dispatchEvent(new Event('input', { bubbles: true, composed: true }));
    await el.updateComplete;

    month.focus();
    month.setSelectionRange(0, 0);
    month.dispatchEvent(
      new KeyboardEvent('keydown', {
        key: 'Backspace',
        bubbles: true,
        composed: true,
        cancelable: true,
      }),
    );
    await el.updateComplete;

    expect(el.shadowRoot!.activeElement === fieldFor(el, 'day')).to.equal(true);
    expect(fieldFor(el, 'day').value).to.equal('27'); // untouched by the previous field's Backspace
  });

  it('is a no-op pressing Backspace on the first field (locale order) when it is already empty', async () => {
    const el = (await fixture(html`<lr-known-date locale="en-GB"></lr-known-date>`)) as LyraKnownDate;
    await el.updateComplete;

    const day = fieldFor(el, 'day');
    day.focus();
    day.dispatchEvent(
      new KeyboardEvent('keydown', {
        key: 'Backspace',
        bubbles: true,
        composed: true,
        cancelable: true,
      }),
    );
    await el.updateComplete;
    expect(el.shadowRoot!.activeElement === day).to.equal(true);
  });
});

describe('arrow-key field-to-field navigation and RTL', () => {
  it('leaves modified boundary arrows and Backspace available to the native field', async () => {
    const el = await fixture<LyraKnownDate>(html`
      <lr-known-date locale="en-GB" value="2007-03-27"></lr-known-date>
    `);
    const month = fieldFor(el, 'month');
    await focusByKeyboard(month);
    month.setSelectionRange(0, 0);
    for (const modifier of ['altKey', 'ctrlKey', 'metaKey', 'shiftKey'] as const) {
      const event = new KeyboardEvent('keydown', {
        key: 'ArrowLeft', bubbles: true, composed: true, cancelable: true, [modifier]: true,
      });
      month.dispatchEvent(event);
      expect(event.defaultPrevented).to.equal(false);
      expect(el.shadowRoot!.activeElement === month).to.equal(true);
    }

    month.value = '';
    month.dispatchEvent(new Event('input', { bubbles: true, composed: true }));
    const deletion = new KeyboardEvent('keydown', {
      key: 'Backspace', bubbles: true, composed: true, cancelable: true, ctrlKey: true,
    });
    month.dispatchEvent(deletion);
    expect(deletion.defaultPrevented).to.equal(false);
    expect(el.shadowRoot!.activeElement === month).to.equal(true);
  });

  it('moves to the next field on ArrowRight at the end of the text, and to the previous on ArrowLeft at the start', async () => {
    const el = (await fixture(
      html`<lr-known-date locale="en-GB" value="2007-03-27"></lr-known-date>`,
    )) as LyraKnownDate;
    await el.updateComplete;

    const day = fieldFor(el, 'day');
    day.focus();
    day.setSelectionRange(2, 2); // caret at the end of "27"
    day.dispatchEvent(
      new KeyboardEvent('keydown', {
        key: 'ArrowRight',
        bubbles: true,
        composed: true,
        cancelable: true,
      }),
    );
    await el.updateComplete;
    expect(el.shadowRoot!.activeElement === fieldFor(el, 'month')).to.equal(true);

    const month = fieldFor(el, 'month');
    month.setSelectionRange(0, 0); // caret at the start
    month.dispatchEvent(
      new KeyboardEvent('keydown', {
        key: 'ArrowLeft',
        bubbles: true,
        composed: true,
        cancelable: true,
      }),
    );
    await el.updateComplete;
    expect(el.shadowRoot!.activeElement === day).to.equal(true);
  });

  it('flips which physical arrow key means "next field" under an inherited RTL ancestor, without changing the field order itself', async () => {
    const wrapper = await fixture(html`
      <div dir="rtl">
        <lr-known-date locale="en-GB" value="2007-03-27"></lr-known-date>
      </div>
    `);
    const el = wrapper.querySelector('lr-known-date') as LyraKnownDate;
    await el.updateComplete;

    // Field order itself is unaffected by direction.
    expect(fieldOrder(el)).to.deep.equal(['day', 'month', 'year']);

    const day = fieldFor(el, 'day');
    day.focus();
    day.setSelectionRange(2, 2); // caret at the end of "27"
    // Under RTL, ArrowRight-at-end moves toward the *previous* field visually
    // (physically pointing back toward the start of the reading direction) --
    // there is no previous field before "day", so this must be a no-op.
    day.dispatchEvent(
      new KeyboardEvent('keydown', {
        key: 'ArrowRight',
        bubbles: true,
        composed: true,
        cancelable: true,
      }),
    );
    await el.updateComplete;
    expect(el.shadowRoot!.activeElement === day).to.equal(true);

    // ArrowLeft-at-start now means "toward the next field" under RTL.
    day.setSelectionRange(0, 0);
    day.dispatchEvent(
      new KeyboardEvent('keydown', {
        key: 'ArrowLeft',
        bubbles: true,
        composed: true,
        cancelable: true,
      }),
    );
    await el.updateComplete;
    expect(el.shadowRoot!.activeElement === fieldFor(el, 'month')).to.equal(true);
  });
});

describe('required vs. partially-filled validity', () => {
  it('reports valueMissing with fieldRequired only when all three fields are blank', async () => {
    const el = (await fixture(html`<lr-known-date locale="en-GB" required></lr-known-date>`)) as LyraKnownDate;
    await el.updateComplete;
    expect(el.internals.validity.valueMissing).to.be.true;
    expect(el.internals.validity.badInput).to.be.false;
    expect(el.internals.validationMessage).to.equal('This field is required.');
  });

  it('reports badInput, not valueMissing, once required is partially filled', async () => {
    const el = (await fixture(html`<lr-known-date locale="en-GB" required></lr-known-date>`)) as LyraKnownDate;
    await el.updateComplete;

    typeInto(fieldFor(el, 'day'), '27');
    await el.updateComplete;

    expect(el.internals.validity.valueMissing).to.be.false;
    expect(el.internals.validity.badInput).to.be.true;
  });
});

describe('min/max bounds', () => {
  it('produces rangeUnderflow/rangeOverflow with interpolated messages', async () => {
    const el = (await fixture(html`
      <lr-known-date locale="en-GB" min="2020-01-01" max="2020-12-31"></lr-known-date>
    `)) as LyraKnownDate;
    await el.updateComplete;

    el.value = '2019-06-01';
    expect(el.internals.validity.rangeUnderflow).to.be.true;
    expect(el.internals.validationMessage).to.equal('Date must be on or after 01/01/2020.');

    el.value = '2021-06-01';
    expect(el.internals.validity.rangeOverflow).to.be.true;
    expect(el.internals.validationMessage).to.equal('Date must be on or before 31/12/2020.');
  });
});

describe('disabled', () => {
  it('disables all three fields and reflects the attribute', async () => {
    const el = (await fixture(html`<lr-known-date disabled></lr-known-date>`)) as LyraKnownDate;
    await el.updateComplete;
    expect(el.hasAttribute('disabled')).to.be.true;
    for (const input of fields(el)) expect(input.disabled).to.be.true;
  });

  it('reflects an ancestor fieldset disabled state without mutating the component own disabled property', async () => {
    const form = (await fixture(html`
      <form>
        <fieldset disabled><lr-known-date name="dob"></lr-known-date></fieldset>
      </form>
    `)) as HTMLFormElement;
    const el = form.querySelector('lr-known-date') as LyraKnownDate;
    await el.updateComplete;
    expect(el.disabled).to.be.false;
    expect(el.effectiveDisabled).to.be.true;
    for (const input of fields(el)) expect(input.disabled).to.be.true;
  });
});

describe('readonly', () => {
  it('bars required validation while active and restores it once cleared', async () => {
    const el = (await fixture(html`<lr-known-date required></lr-known-date>`)) as LyraKnownDate;
    expect(el.checkValidity()).to.be.false;

    el.readonly = true;
    expect(el.checkValidity()).to.be.true;
    expect(el.internals.willValidate).to.be.false;

    el.readonly = false;
    expect(el.internals.willValidate).to.be.true;
    expect(el.internals.validity.valueMissing).to.be.true;
  });
});

describe('form participation', () => {
  it('includes name/value in FormData only once complete and valid, and restores the constructed default on reset', async () => {
    const form = (await fixture(html`
      <form><lr-known-date name="dob" value="2007-03-27"></lr-known-date></form>
    `)) as HTMLFormElement;
    const el = form.querySelector('lr-known-date') as LyraKnownDate;
    await el.updateComplete;
    expect(new FormData(form).get('dob')).to.equal('2007-03-27');

    el.value = '2010-01-01';
    expect(new FormData(form).get('dob')).to.equal('2010-01-01');

    form.reset();
    expect(el.value).to.equal('2007-03-27');
  });

  it('round-trips a string state via formStateRestoreCallback', async () => {
    const el = (await fixture(html`<lr-known-date></lr-known-date>`)) as LyraKnownDate;
    el.formStateRestoreCallback('2007-03-27');
    expect(el.value).to.equal('2007-03-27');

    el.formStateRestoreCallback(new FormData());
    expect(el.value).to.equal('');
  });
});

describe('declarative value sanitization', () => {
  it('sanitizes a non-padded and a calendar-invalid declarative value to empty', async () => {
    const nonPadded = (await fixture(html`<lr-known-date value="2007-3-27"></lr-known-date>`)) as LyraKnownDate;
    expect(nonPadded.value).to.equal('');

    const invalid = (await fixture(html`<lr-known-date value="2007-02-30"></lr-known-date>`)) as LyraKnownDate;
    expect(invalid.value).to.equal('');
  });

  it('accepts valid four-digit ISO years below 100 without the Date constructor remap', async () => {
    const el = await fixture<LyraKnownDate>(html`
      <lr-known-date value="0001-01-01"></lr-known-date>
    `);
    expect(el.value).to.equal('0001-01-01');
    expect(el.parts).to.deep.equal({ day: '1', month: '1', year: '1' });
    expect(el.valueAsDate?.getFullYear()).to.equal(1);

    el.parts = { day: '29', month: '2', year: '4' };
    expect(el.value).to.equal('0004-02-29');
  });
});

describe('valueAsDate', () => {
  it('round-trips through the getter/setter, zero-padding single-digit day/month', async () => {
    const el = (await fixture(html`<lr-known-date></lr-known-date>`)) as LyraKnownDate;
    expect(el.valueAsDate).to.equal(null);

    el.valueAsDate = new Date(2026, 2, 5); // March 5th
    expect(el.value).to.equal('2026-03-05');
    expect(el.valueAsDate?.getTime()).to.equal(new Date(2026, 2, 5).getTime());

    el.valueAsDate = null;
    expect(el.value).to.equal('');
  });

  it('zero-pads a valueAsDate year below 100 to canonical four-digit ISO', async () => {
    const el = await fixture<LyraKnownDate>(html`<lr-known-date></lr-known-date>`);
    const ancient = new Date(0);
    ancient.setHours(0, 0, 0, 0);
    ancient.setFullYear(99, 11, 31);

    el.valueAsDate = ancient;
    expect(el.value).to.equal('0099-12-31');
    expect(el.valueAsDate?.getFullYear()).to.equal(99);
  });

  it('clears to empty, not a malformed non-4-digit-year string, for a year outside 0000-9999', async () => {
    const el = await fixture<LyraKnownDate>(html`<lr-known-date></lr-known-date>`);
    el.valueAsDate = new Date(10000, 0, 1);
    expect(el.value).to.equal('');
    expect(el.valueAsDate).to.equal(null);

    el.valueAsDate = new Date(2026, 2, 5);
    expect(el.value).to.equal('2026-03-05');

    const negative = new Date(0);
    negative.setFullYear(-1, 0, 1);
    el.valueAsDate = negative;
    expect(el.value).to.equal('');
    expect(el.valueAsDate).to.equal(null);
  });
});

describe(':state(blank)', () => {
  it('toggles present/absent as the composite value goes blank/complete/blank again', async () => {
    const el = (await fixture(html`<lr-known-date locale="en-GB"></lr-known-date>`)) as LyraKnownDate;
    await el.updateComplete;
    expect(el.internals.states.has('blank')).to.be.true;

    el.value = '2007-03-27';
    await el.updateComplete;
    expect(el.internals.states.has('blank')).to.be.false;

    (el as unknown as { formResetCallback(): void }).formResetCallback();
    await el.updateComplete;
    expect(el.internals.states.has('blank')).to.be.true;
  });
});

describe('focus/blur bridging', () => {
  it('fires a bubbling, composed focus event when any internal field focuses', async () => {
    const el = (await fixture(html`<lr-known-date locale="en-GB"></lr-known-date>`)) as LyraKnownDate;
    await el.updateComplete;
    const eventPromise = oneEvent(el, 'focus');
    fieldFor(el, 'day').focus();
    const ev = await eventPromise;
    expect(ev.bubbles).to.be.true;
    expect(ev.composed).to.be.true;
  });

  it('delivers exactly one public focus event for a trusted internal focus transition', async () => {
    const el = (await fixture(html`<lr-known-date></lr-known-date>`)) as LyraKnownDate;
    let focusCount = 0;
    el.addEventListener('focus', () => focusCount++);
    fieldFor(el, 'day').focus();
    await Promise.resolve();
    expect(focusCount).to.equal(1);
  });

  it('does not fire blur on the host while Tabbing day -> month -> year, only when leaving the whole control', async () => {
    const el = (await fixture(html`<lr-known-date locale="en-GB"></lr-known-date>`)) as LyraKnownDate;
    await el.updateComplete;

    let blurCount = 0;
    el.addEventListener('blur', () => blurCount++);

    const day = fieldFor(el, 'day');
    const month = fieldFor(el, 'month');
    const year = fieldFor(el, 'year');

    // Real focus() calls fire real, non-bubbling native blur/focus pairs with
    // a real, browser-computed relatedTarget -- more faithful than a
    // hand-constructed FocusEvent, and avoids accidentally giving a synthetic
    // event `bubbles`/`composed` (native blur/focus never has either).
    day.focus();
    month.focus();
    await el.updateComplete;
    year.focus();
    await el.updateComplete;
    expect(blurCount).to.equal(0);

    const eventPromise = oneEvent(el, 'blur');
    year.blur(); // nothing else takes focus -> relatedTarget is null -> leaves the whole control
    const ev = await eventPromise;
    expect(blurCount).to.equal(1);
    expect(ev.bubbles).to.be.true;
    expect(ev.composed).to.be.true;
  });

  it('recognizes internal focus transitions after adoption without consulting ambient element constructors', async () => {
    const frame = document.createElement('iframe');
    document.body.append(frame);
    const el = (await fixture(html`<lr-known-date locale="en-GB"></lr-known-date>`)) as LyraKnownDate;
    el.remove();
    const descriptor = Object.getOwnPropertyDescriptor(window, 'HTMLInputElement');

    try {
      frame.contentDocument!.body.append(frame.contentDocument!.adoptNode(el));
      await el.updateComplete;
      const day = fieldFor(el, 'day');
      const month = fieldFor(el, 'month');
      let blurCount = 0;
      el.addEventListener('blur', () => blurCount++);

      Object.defineProperty(window, 'HTMLInputElement', {
        configurable: true,
        value: class AmbientInputTrap {},
      });
      day.focus();
      month.focus();
      await el.updateComplete;

      expect(blurCount).to.equal(0);
    } finally {
      el.remove();
      if (descriptor) Object.defineProperty(window, 'HTMLInputElement', descriptor);
      frame.remove();
    }
  });

  it('does not mark touched from a blur caused by a field itself becoming disabled', async () => {
    // Regression test: disabling the control mid-focus force-blurs
    // whichever internal native field currently holds focus -- a platform reaction to the
    // field's own `?disabled=${this.effectiveDisabled}` binding turning true, not a user
    // interaction. onFieldBlur() unconditionally marking `touched = true` for it was, depending on
    // timing, capable of reentering an in-flight update and tripping Lit's dev-mode "scheduled an
    // update after an update completed" warning for a state flip nothing observable needed (a
    // disabled control is barred from validation regardless). Proven observably here:
    // re-enabling afterwards must still see the field as untouched.
    const el = (await fixture(html`<lr-known-date locale="en-GB"></lr-known-date>`)) as LyraKnownDate;
    await el.updateComplete;
    const isTouched = () => (el as unknown as { touched: boolean }).touched;

    fieldFor(el, 'day').focus();
    await el.updateComplete;

    el.disabled = true;
    expect(isTouched(), 'a disable-forced blur must not mark touched').to.be.false;
    await el.updateComplete;
    el.disabled = false;
    await el.updateComplete;
    expect(isTouched(), 'still not touched after re-enabling').to.be.false;

    // A genuine user-driven blur (not caused by disablement) still marks touched, unchanged.
    fieldFor(el, 'day').focus();
    await el.updateComplete;
    fieldFor(el, 'day').blur();
    expect(isTouched(), 'a real blur still marks touched').to.be.true;
  });
});

describe('per-field labels', () => {
  it('reaches the rendered per-field label text and is wired through localize()', async () => {
    const el = (await fixture(html`
      <lr-known-date locale="en-GB" day-label="Jour" .strings=${{ knownDateMonth: 'Mois' }}></lr-known-date>
    `)) as LyraKnownDate;
    await el.updateComplete;

    const labels = Array.from(el.shadowRoot!.querySelectorAll('[part="field-label"]')) as HTMLLabelElement[];
    const dayText = labels.find((l) => l.htmlFor === fieldFor(el, 'day').id)?.textContent?.trim();
    const monthText = labels.find((l) => l.htmlFor === fieldFor(el, 'month').id)?.textContent?.trim();
    const yearText = labels.find((l) => l.htmlFor === fieldFor(el, 'year').id)?.textContent?.trim();

    expect(dayText).to.equal('Jour'); // explicit day-label attribute override
    expect(monthText).to.equal('Mois'); // .strings override of knownDateMonth
    expect(yearText).to.equal('Year'); // untouched built-in default
  });

  it('falls back to the localized per-field label for a whitespace-only label', async () => {
    const el = (await fixture(html`
      <lr-known-date day-label="   " month-label=" " year-label="&#9;"></lr-known-date>
    `)) as LyraKnownDate;
    const labels = Array.from(el.shadowRoot!.querySelectorAll('[part="field-label"]')) as HTMLLabelElement[];
    expect(labels.map((l) => l.textContent?.trim()).sort()).to.deep.equal(['Day', 'Month', 'Year']);
  });

  it('does not rewrite or commit a field while an IME composition is pending', async () => {
    const el = (await fixture(html`<lr-known-date locale="en-GB"></lr-known-date>`)) as LyraKnownDate;
    const day = fieldFor(el, 'day');
    day.value = '1a';
    day.dispatchEvent(new InputEvent('input', { bubbles: true, composed: true, isComposing: true }));
    expect(day.value).to.equal('1a');
    day.dispatchEvent(new CompositionEvent('compositionend', { bubbles: true, composed: true }));
    expect(day.value).to.equal('1');
  });

  it('renders the built-in English fallback with no locale registered', async () => {
    const el = (await fixture(html`<lr-known-date locale="en-GB"></lr-known-date>`)) as LyraKnownDate;
    await el.updateComplete;
    const labels = Array.from(el.shadowRoot!.querySelectorAll('[part="field-label"]')).map((l) =>
      l.textContent?.trim(),
    );
    expect(labels).to.deep.equal(['Day', 'Month', 'Year']);
  });

  it('keeps explicit empty and old-English per-field labels caller-owned', async () => {
    const el = (await fixture(html`
      <lr-known-date
        day-label="Day"
        month-label=""
        .strings=${{ knownDateDay: 'Jour', knownDateMonth: 'Mois', knownDateYear: 'Année' }}
      ></lr-known-date>
    `)) as LyraKnownDate;
    await el.updateComplete;
    const labels = Array.from(el.shadowRoot!.querySelectorAll('[part="field-label"]')) as HTMLLabelElement[];
    expect(labels.find((label) => label.htmlFor === fieldFor(el, 'day').id)?.textContent).to.equal('Day');
    expect(labels.find((label) => label.htmlFor === fieldFor(el, 'month').id)?.textContent).to.equal('');
    expect(labels.find((label) => label.htmlFor === fieldFor(el, 'year').id)?.textContent).to.equal('Année');
  });
});

describe('slot vs. attribute precedence and empty-state hiding', () => {
  it('hides the hint and error parts when empty, shows them once populated', async () => {
    const el = (await fixture(html`<lr-known-date></lr-known-date>`)) as LyraKnownDate;
    await el.updateComplete;

    const hintPart = el.shadowRoot!.querySelector('[part="hint"]') as HTMLElement;
    const errorPart = el.shadowRoot!.querySelector('[part="error"]') as HTMLElement;
    expect(getComputedStyle(hintPart).display).to.equal('none');
    expect(getComputedStyle(errorPart).display).to.equal('none');

    el.hint = 'DD MM YYYY';
    el.errorText = 'Required';
    await el.updateComplete;
    expect(getComputedStyle(hintPart).display).to.not.equal('none');
    expect(getComputedStyle(errorPart).display).to.not.equal('none');
  });

  it('assigns slotted label content to the label slot instead of falling back to the label attribute', async () => {
    // `Element.textContent` never flattens slot assignment (it walks the
    // shadow tree's own literal children, which for a <slot> means its
    // fallback content) -- checking `assignedElements()` is what actually
    // proves the light-DOM child won the slot, matching how the browser's
    // own slot-projection renders it, rather than asserting on textContent.
    const el = (await fixture(
      html`<lr-known-date label="Ignored"><span slot="label">Birth date</span></lr-known-date>`,
    )) as LyraKnownDate;
    await el.updateComplete;
    const slot = el.shadowRoot!.querySelector('slot[name="label"]') as HTMLSlotElement;
    const assigned = slot.assignedElements({ flatten: true });
    expect(assigned).to.have.length(1);
    expect(assigned[0]!.textContent).to.equal('Birth date');
  });
});

describe('required-field asterisk', () => {
  it('appears only when both required and a real label are set', async () => {
    const el = (await fixture(html`<lr-known-date label="Birth date" required></lr-known-date>`)) as LyraKnownDate;
    await el.updateComplete;
    const legend = el.shadowRoot!.querySelector('[part="legend"]') as HTMLElement;
    const after = getComputedStyle(legend, '::after');
    expect(after.content).to.contain('*');
  });

  it('does not render an orphaned asterisk when required but no label is provided', async () => {
    const el = (await fixture(html`<lr-known-date required></lr-known-date>`)) as LyraKnownDate;
    await el.updateComplete;
    const legend = el.shadowRoot!.querySelector('[part="legend"]') as HTMLElement;
    expect(getComputedStyle(legend).display).to.equal('none');
  });
});

describe('size', () => {
  it('reflects the attribute and drives the --lr-known-date-field-* custom properties', async () => {
    const el = (await fixture(html`<lr-known-date size="l"></lr-known-date>`)) as LyraKnownDate;
    await el.updateComplete;
    expect(el.getAttribute('size')).to.equal('l');
    const input = fieldFor(el, 'day');
    const fontSize = getComputedStyle(input).fontSize;
    expect(fontSize).to.not.equal('');

    el.size = 'xs';
    await el.updateComplete;
    const smallFontSize = getComputedStyle(input).fontSize;
    expect(smallFontSize).to.not.equal(fontSize);
  });

  // The tiers come from the library's one shared ladder, which matches both spellings of each
  // step in the same selector list -- so migrating from an upstream that spells them
  // small/medium/large is an attribute-value no-op rather than a rewrite.
  it('accepts the small/medium/large spellings at the same rendered field height as s/m/l', async () => {
    const heightOf = async (size: string): Promise<string> => {
      const el = (await fixture(html`<lr-known-date size=${size}></lr-known-date>`)) as LyraKnownDate;
      await el.updateComplete;
      return getComputedStyle(fieldFor(el, 'day')).minBlockSize;
    };
    for (const [alias, step] of [
      ['small', 's'],
      ['medium', 'm'],
      ['large', 'l'],
    ] as const) {
      expect(await heightOf(alias), alias).to.equal(await heightOf(step));
    }
  });

  // The shared ladder's own 2xs height is 1.25rem/20px; a text field is a pointer target, so the
  // per-tier floor clamps at WCAG 2.2 SC 2.5.8's 24px minimum rather than following it down.
  it('supports the 2xs tier, floored at the 24px pointer-target minimum', async () => {
    const el = (await fixture(html`<lr-known-date size="2xs"></lr-known-date>`)) as LyraKnownDate;
    await el.updateComplete;
    expect(el.getAttribute('size')).to.equal('2xs');
    expect(getComputedStyle(fieldFor(el, 'day')).minBlockSize).to.equal('24px');
  });
});

describe('accessibility', () => {
  it('is accessible when empty and untouched', async () => {
    const el = (await fixture(
      html`<lr-known-date label="Birth date" hint="DD MM YYYY"></lr-known-date>`,
    )) as LyraKnownDate;
    await el.updateComplete;
    await expect(el).to.be.accessible();
  });

  it('is accessible when touched and invalid with a rendered error message', async () => {
    const el = (await fixture(html`<lr-known-date label="Birth date" required></lr-known-date>`)) as LyraKnownDate;
    await el.updateComplete;
    fieldFor(el, 'day').focus();
    fieldFor(el, 'day').dispatchEvent(new FocusEvent('blur', { relatedTarget: null }));
    await el.updateComplete;
    expect(el.hasAttribute('data-invalid')).to.be.true;
    await expect(el).to.be.accessible();
  });

  it('forwards a host aria-label onto the fieldset, winning over the legend', async () => {
    const el = (await fixture(
      html`<lr-known-date label="Ignored legend" aria-label="Date of birth"></lr-known-date>`,
    )) as LyraKnownDate;
    await el.updateComplete;
    const fieldset = el.shadowRoot!.querySelector('[part="fieldset"]') as HTMLElement;
    expect(fieldset.getAttribute('aria-label')).to.equal('Date of birth');
  });

  it('preserves an explicitly empty host aria-label on the fieldset', async () => {
    const el = (await fixture(
      html`<lr-known-date label="Ignored legend" aria-label=""></lr-known-date>`,
    )) as LyraKnownDate;
    await el.updateComplete;
    const fieldset = el.shadowRoot!.querySelector('[part="fieldset"]') as HTMLElement;
    expect(fieldset.hasAttribute('aria-label')).to.be.true;
    expect(fieldset.getAttribute('aria-label')).to.equal('');
  });

  it('wires aria-describedby, aria-invalid, and aria-required onto every field-input', async () => {
    const el = (await fixture(html`<lr-known-date hint="DD MM YYYY" required></lr-known-date>`)) as LyraKnownDate;
    await el.updateComplete;
    for (const input of fields(el)) {
      expect(input.getAttribute('aria-describedby')).to.equal(el.shadowRoot!.querySelector('[part=hint]')!.id);
      expect(input.getAttribute('aria-required')).to.equal('true');
      expect(input.getAttribute('aria-invalid')).to.equal('false');
    }
  });

  it('marks each field-input aria-readonly when readonly is set', async () => {
    const el = (await fixture(html`<lr-known-date readonly></lr-known-date>`)) as LyraKnownDate;
    await el.updateComplete;
    for (const input of fields(el)) {
      expect(input.readOnly).to.be.true;
      expect(input.getAttribute('aria-readonly')).to.equal('true');
    }
  });
});

describe('autocomplete forwarding', () => {
  it('expands "bday" into per-field companion tokens', async () => {
    const el = (await fixture(html`<lr-known-date autocomplete="bday"></lr-known-date>`)) as LyraKnownDate;
    await el.updateComplete;
    expect(fieldFor(el, 'day').getAttribute('autocomplete')).to.equal('bday-day');
    expect(fieldFor(el, 'month').getAttribute('autocomplete')).to.equal('bday-month');
    expect(fieldFor(el, 'year').getAttribute('autocomplete')).to.equal('bday-year');
  });

  it('forwards the field-agnostic "off" token to all three fields', async () => {
    const el = (await fixture(html`<lr-known-date autocomplete="off"></lr-known-date>`)) as LyraKnownDate;
    await el.updateComplete;
    for (const input of fields(el)) expect(input.getAttribute('autocomplete')).to.equal('off');
  });

  it('forwards a field-specific token only to the year field', async () => {
    const el = (await fixture(html`<lr-known-date autocomplete="one-time-code"></lr-known-date>`)) as LyraKnownDate;
    await el.updateComplete;
    expect(fieldFor(el, 'day').hasAttribute('autocomplete')).to.be.false;
    expect(fieldFor(el, 'month').hasAttribute('autocomplete')).to.be.false;
    expect(fieldFor(el, 'year').getAttribute('autocomplete')).to.equal('one-time-code');
  });
});
