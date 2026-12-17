import { expectLocaleFallback } from '../../../../test/expected-locale-fallbacks.js';
import { fixture, expect, html, waitUntil } from '@open-wc/testing';
import { dispatchEnterKeyAndSettle } from '../../../../test/contracts/enter-submit.js';
import { render, type PropertyValues } from 'lit';
import '../../lr-known-date.js';
import '../../lr-input.js';
import '../../lr-button.js';
import { LyraKnownDate, type LyraKnownDateParts } from '../../lr-known-date.js';
import { LyraElement } from '../../../internal/lyra-element.js';
import { hoverUntilMatched, resetMouse, sendMouse } from '../../../../test/wtr-mouse.js';
import { forceCoarsePointer } from '../../../../test/coarse-pointer-media.js';
import { KnownDateErrorForwardWrapper, fields, fieldFor, typeInto } from '../../../../test/known-date-fixtures.js';

customElements.define('known-date-error-forward-wrapper', KnownDateErrorForwardWrapper);

expectLocaleFallback('ar', ['dateInputInvalid', 'knownDateDay', 'knownDateMonth', 'knownDateYear']);

expectLocaleFallback('de-DE', ['dateInputInvalid', 'knownDateDay', 'knownDateMonth', 'knownDateYear']);

expectLocaleFallback('fa', ['dateInputInvalid', 'knownDateDay', 'knownDateMonth', 'knownDateYear']);

expectLocaleFallback('ja-JP', ['knownDateDay', 'knownDateMonth', 'knownDateYear']);

describe('per-tier field min-height and exact-height hatch', () => {
  const anyField = (el: LyraKnownDate): HTMLElement =>
    el.shadowRoot!.querySelector('[part="field-input"]') as HTMLElement;

  it('does NOT declare the --lr-known-date-field-height sentinel (guards the lr-select trap)', async () => {
    const el = (await fixture(html`<lr-known-date></lr-known-date>`)) as LyraKnownDate;
    await el.updateComplete;
    expect(getComputedStyle(el).getPropertyValue('--lr-known-date-field-height').trim()).to.equal('');
  });

  it("wires --lr-known-date-field-min-height per tier (rendered min-block-size), matching lr-input's own scale", async () => {
    // xs=1.5rem/24px, s=1.875rem/30px, m=2.5rem/40px, l=3rem/48px, xl=3.5rem/56px -- lr-input's/
    // lr-date-input's own --lr-*-control-min-height scale, not lr-button's (previously xs=20px,
    // s=24px, m=32px, l=40px, xl=48px, an 8px/25% mismatch at the shared default tier).
    const expected: Record<string, string> = {
      xs: '24px',
      s: '32px',
      m: '36px',
      l: '40px',
      xl: '56px',
    };
    for (const [size, px] of Object.entries(expected)) {
      const el = (await fixture(html`<lr-known-date size=${size}></lr-known-date>`)) as LyraKnownDate;
      await el.updateComplete;
      expect(getComputedStyle(anyField(el)).minBlockSize, `size=${size}`).to.equal(px);
    }
  });

  it('renders at the same height as a sibling lr-input at the shared default size, closing the visible seam', async () => {
    const kd = (await fixture(html`<lr-known-date></lr-known-date>`)) as LyraKnownDate;
    await kd.updateComplete;
    const input = (await fixture(html`<lr-input></lr-input>`)) as HTMLElement & { updateComplete: Promise<unknown> };
    await input.updateComplete;
    const kdBlockSize = getComputedStyle(anyField(kd)).blockSize;
    const inputWrapper = input.shadowRoot!.querySelector('[part~="input-wrapper"]') as HTMLElement;
    expect(kdBlockSize).to.equal(getComputedStyle(inputWrapper).blockSize);
  });

  it('leaves the rendered field height at or above the per-tier floor when the height hatch is unset', async () => {
    for (const size of ['xs', 's', 'm', 'l', 'xl'] as const) {
      const el = (await fixture(html`<lr-known-date size=${size}></lr-known-date>`)) as LyraKnownDate;
      await el.updateComplete;
      const field = anyField(el);
      const natural = getComputedStyle(field).blockSize;
      // At xs/s/m the per-tier floor now exceeds the field's own padding/font-driven content
      // height and actively pins the rendered box to the floor (natural === minBlockSize); at
      // l/xl the content height still exceeds the floor, so the floor stays dead there, same as
      // before. Either way the rendered height never drops below the floor.
      expect(Number.parseFloat(natural), `size=${size}`).to.be.at.least(
        Number.parseFloat(getComputedStyle(field).minBlockSize),
      );
      el.style.setProperty('--lr-known-date-field-height', '90px');
      await el.updateComplete;
      expect(getComputedStyle(field).blockSize, `size=${size} pinned`).to.equal('90px');
      el.style.removeProperty('--lr-known-date-field-height');
      await el.updateComplete;
      expect(getComputedStyle(field).blockSize, `size=${size} restored`).to.equal(natural);
    }
  });

  it('lets a consumer raise --lr-known-date-field-min-height past the field content', async () => {
    const el = (await fixture(html`<lr-known-date></lr-known-date>`)) as LyraKnownDate;
    await el.updateComplete;
    const field = anyField(el);
    const natural = Number.parseFloat(getComputedStyle(field).blockSize);
    el.style.setProperty('--lr-known-date-field-min-height', `${natural + 24}px`);
    await el.updateComplete;
    expect(Number.parseFloat(getComputedStyle(field).blockSize)).to.equal(natural + 24);
  });

  it('stays accessible with a pinned exact field height', async () => {
    const el = (await fixture(
      html`<lr-known-date label="Birth date" style="--lr-known-date-field-height: 44px;"></lr-known-date>`,
    )) as LyraKnownDate;
    await el.updateComplete;
    await expect(el).to.be.accessible();
  });
});

describe('field-input hover (mouse-user parity with :focus-visible)', () => {
  it('changes the border color on hover, matching the keyboard focus-visible affordance', async () => {
    const el = (await fixture(html`<lr-known-date></lr-known-date>`)) as LyraKnownDate;
    await el.updateComplete;
    const field = el.shadowRoot!.querySelector('[part="field-input"]') as HTMLElement;
    const restBorder = getComputedStyle(field).borderColor;
    try {
      await hoverUntilMatched(field, 'field-input never received the pointer hover state');
      await waitUntil(
        () => getComputedStyle(field).borderColor !== restBorder,
        'field-input never picked up its hover border',
      );
    } finally {
      await resetMouse();
    }
  });

  // Hover is border-only here, so an appearance that repaints the border out-ranking the hover rule
  // leaves that appearance with no pointer feedback whatsoever -- not a dimmer one.
  for (const appearance of ['outlined', 'filled', 'filled-outlined'] as const) {
    it(`changes the border color on hover in the ${appearance} appearance`, async () => {
      const el = (await fixture(html`
        <lr-known-date data-lr-theme-scope appearance=${appearance} style="--lr-transition-fast: 0s"></lr-known-date>
      `)) as LyraKnownDate;
      await el.updateComplete;
      const field = el.shadowRoot!.querySelector('[part="field-input"]') as HTMLElement;
      const restBorder = getComputedStyle(field).borderTopColor;
      const rect = field.getBoundingClientRect();
      try {
        await sendMouse({
          type: 'move',
          position: [Math.round(rect.left + rect.width / 2), Math.round(rect.top + rect.height / 2)],
        });
        await waitUntil(
          () => getComputedStyle(field).borderTopColor !== restBorder,
          `${appearance} field never picked up its hover border`,
        );
      } finally {
        await resetMouse();
      }
    });
  }
});

describe('invalid-border cssprop indirection', () => {
  it('recolors the invalid-field border from --lr-known-date-invalid-border-color on an ancestor, not a bare shared token', async () => {
    const el = (await fixture(html`<lr-known-date required></lr-known-date>`)) as LyraKnownDate;
    el.style.setProperty('--lr-known-date-invalid-border-color', 'rgb(10, 20, 30)');
    // The invalid-field border now eases over --lr-transition-fast instead of snapping; zero it so
    // this token/override assertion reads the settled colour, not a mid-interpolation sample.
    el.setAttribute('data-lr-theme-scope', '');
    el.style.setProperty('--lr-transition-fast', '0s');
    const day = el.shadowRoot!.querySelector('input[data-field="day"]') as HTMLInputElement;
    day.focus();
    day.dispatchEvent(new FocusEvent('blur', { relatedTarget: null }));
    await el.updateComplete;
    expect(el.hasAttribute('data-invalid')).to.be.true;
    const field = el.shadowRoot!.querySelector('[part="field-input"]') as HTMLElement;
    expect(getComputedStyle(field).borderColor).to.equal('rgb(10, 20, 30)');
  });

  it('renders byte-identically to the pre-cssprop-indirection output when the prop is unset', async () => {
    const el = (await fixture(html`<lr-known-date required></lr-known-date>`)) as LyraKnownDate;
    // The invalid-field border now eases over --lr-transition-fast instead of snapping; zero it so
    // this token/override assertion reads the settled colour, not a mid-interpolation sample.
    el.style.setProperty('--lr-transition-fast', '0s');
    const day = el.shadowRoot!.querySelector('input[data-field="day"]') as HTMLInputElement;
    day.focus();
    day.dispatchEvent(new FocusEvent('blur', { relatedTarget: null }));
    await el.updateComplete;
    const field = el.shadowRoot!.querySelector('[part="field-input"]') as HTMLElement;
    // The invariant is that the fallback arm still resolves to --lr-color-danger -- NOT that danger
    // is any particular hex. Resolving the token here rather than restating its value keeps this
    // honest across a palette regeneration, which is exactly what broke the literal it replaced.
    const probe = document.createElement('span');
    probe.style.color = getComputedStyle(el).getPropertyValue('--lr-color-danger').trim();
    el.shadowRoot!.append(probe);
    const danger = getComputedStyle(probe).color;
    probe.remove();
    expect(danger).to.match(/^rgb/);
    expect(getComputedStyle(field).borderColor).to.equal(danger);
  });
});

describe('lifecycle: willUpdate calls super', () => {
  it('calls super.willUpdate() so a future base-class/mixin hook is not silently skipped', async () => {
    let sawCall = false;
    const basePrototype = LyraElement.prototype as unknown as {
      willUpdate: (changed: PropertyValues) => void;
    };
    const original = basePrototype.willUpdate;
    basePrototype.willUpdate = function (this: LyraElement, changed: PropertyValues) {
      sawCall = true;
      return (original as (changed: PropertyValues) => void).call(this, changed);
    };
    try {
      const el = (await fixture(html`<lr-known-date locale="en-GB"></lr-known-date>`)) as LyraKnownDate;
      await el.updateComplete;
      expect(sawCall).to.be.true;
    } finally {
      basePrototype.willUpdate = original;
    }
  });
});

describe('lr-known-date implicit form submission', () => {
  const enterOn = (el: LyraKnownDate, init: KeyboardEventInit = {}) =>
    dispatchEnterKeyAndSettle(fields(el)[0]!, init);

  it('submits the ancestor form when Enter is pressed in a date field', async () => {
    const form = (await fixture(html`
      <form>
        <lr-known-date name="bday" value="2007-03-27" label="Birthdate"></lr-known-date>
      </form>
    `)) as HTMLFormElement;
    const el = form.querySelector('lr-known-date') as LyraKnownDate;
    await el.updateComplete;
    let submits = 0;
    let submittedValue: string | null = null;
    form.addEventListener('submit', (e) => {
      e.preventDefault();
      submits += 1;
      submittedValue = new FormData(form).get('bday') as string | null;
    });
    await enterOn(el);
    expect(submits).to.equal(1);
    expect(submittedValue).to.equal('2007-03-27');
  });

  it('flushes a pending change before submitting, so a listener sees the committed date', async () => {
    const form = (await fixture(html`
      <form><lr-known-date name="bday" label="Birthdate"></lr-known-date></form>
    `)) as HTMLFormElement;
    const el = form.querySelector('lr-known-date') as LyraKnownDate;
    await el.updateComplete;
    const order: string[] = [];
    el.addEventListener('change', () => order.push('change'));
    form.addEventListener('submit', (e) => {
      e.preventDefault();
      order.push('submit');
    });
    for (const input of fields(el)) {
      input.value = input.dataset['field'] === 'year' ? '2007' : input.dataset['field'] === 'month' ? '03' : '27';
      input.dispatchEvent(new InputEvent('input', { bubbles: true, composed: true }));
    }
    await el.updateComplete;
    expect(el.value, 'the three fields resolve to a real date').to.equal('2007-03-27');
    await enterOn(el);
    expect(order.join(','), 'change is flushed ahead of the submission').to.equal('change,submit');
  });

  it('submits through an lr-button submitter, which requestSubmit() itself would reject', async () => {
    const form = (await fixture(html`
      <form>
        <lr-known-date name="bday" value="2007-03-27" label="Birthdate"></lr-known-date>
        <lr-button type="submit" name="action" value="save">Go</lr-button>
      </form>
    `)) as HTMLFormElement;
    const el = form.querySelector('lr-known-date') as LyraKnownDate;
    await el.updateComplete;
    let submits = 0;
    let submitterName = '';
    form.addEventListener('submit', (e) => {
      e.preventDefault();
      submits += 1;
      submitterName = ((e as SubmitEvent).submitter as HTMLButtonElement | null)?.name ?? '';
    });
    await enterOn(el);
    expect(submits).to.equal(1);
    expect(submitterName, 'the lr-button was the submitter').to.equal('action');
  });

  it('never submits while readonly, on a held modifier, during IME composition, or after a veto', async () => {
    const form = (await fixture(html`
      <form>
        <lr-known-date name="bday" value="2007-03-27" label="Birthdate"></lr-known-date>
      </form>
    `)) as HTMLFormElement;
    const el = form.querySelector('lr-known-date') as LyraKnownDate;
    await el.updateComplete;
    let submits = 0;
    form.addEventListener('submit', (e) => {
      e.preventDefault();
      submits += 1;
    });
    await enterOn(el, { shiftKey: true });
    await enterOn(el, { ctrlKey: true });
    await enterOn(el, { altKey: true });
    await enterOn(el, { metaKey: true });
    await enterOn(el, { isComposing: true });
    expect(submits).to.equal(0);

    // Capture on the host runs before the internal input's own listener.
    const veto = (e: Event): void => e.preventDefault();
    el.addEventListener('keydown', veto, true);
    await enterOn(el);
    el.removeEventListener('keydown', veto, true);
    expect(submits).to.equal(0);

    el.readonly = true;
    await el.updateComplete;
    await enterOn(el);
    expect(submits, 'a readonly control never submits').to.equal(0);

    el.readonly = false;
    await el.updateComplete;
    await enterOn(el);
    expect(submits, 'a bare Enter still submits').to.equal(1);
  });
});

// A control barred from constraint validation is neither :valid nor :invalid natively -- a real
// `<input required disabled>` and `<input required readonly>` both match neither -- so a barred
// composite date must publish no violation at all. This override used to guard only `readonly`, so
// a disabled required field kept `valueMissing` raised and `:state(invalid)` published.
describe('lr-known-date barred from constraint validation', () => {
  it('reports no violation while disabled, and restores it on re-enable', async () => {
    const el = (await fixture(html`<lr-known-date required disabled></lr-known-date>`)) as LyraKnownDate;
    await el.updateComplete;
    expect(el.validity.valueMissing, 'valueMissing while disabled').to.be.false;
    expect(el.validationMessage, 'no message while disabled').to.equal('');

    el.disabled = false;
    await el.updateComplete;
    expect(el.validity.valueMissing, 'valueMissing once enabled').to.be.true;
  });

  it('reports no range violation while disabled', async () => {
    const el = (await fixture(
      html`<lr-known-date value="2026-07-15" min="2026-08-01" disabled></lr-known-date>`,
    )) as LyraKnownDate;
    await el.updateComplete;
    expect(el.validity.rangeUnderflow, 'rangeUnderflow while disabled').to.be.false;
    expect(el.validity.valid, 'valid while disabled').to.be.true;
  });

  it('reports no violation inside a disabled fieldset', async () => {
    const form = (await fixture(html`
      <form>
        <fieldset disabled><lr-known-date required></lr-known-date></fieldset>
      </form>
    `)) as HTMLFormElement;
    const el = form.querySelector('lr-known-date') as LyraKnownDate;
    await el.updateComplete;
    expect(el.validity.valueMissing, 'valueMissing inside a disabled fieldset').to.be.false;
    expect(el.checkValidity(), 'checkValidity() inside a disabled fieldset').to.be.true;
  });

  it('still reports no violation while readonly', async () => {
    const el = (await fixture(html`<lr-known-date required readonly></lr-known-date>`)) as LyraKnownDate;
    await el.updateComplete;
    expect(el.validity.valueMissing, 'valueMissing while readonly').to.be.false;
  });
});

describe('under a re-rendering parent', () => {
  it('keeps typed fields when a template re-commits the same parts object', async () => {
    const host = document.createElement('div');
    document.body.append(host);
    try {
      const draft = { day: '1', month: '', year: '' };
      const template = () => html`<lr-known-date locale="en-GB" .parts=${draft}></lr-known-date>`;
      render(template(), host);
      const el = host.querySelector('lr-known-date') as LyraKnownDate;
      await el.updateComplete;
      typeInto(fieldFor(el, 'month'), '3');
      render(template(), host);
      await el.updateComplete;
      expect(el.parts).to.deep.equal({ day: '1', month: '3', year: '' });
      expect(fieldFor(el, 'month').value).to.equal('3');
    } finally {
      host.remove();
    }
  });

  it('keeps zero padding and still fires change when a controlled value is echoed back', async () => {
    const host = document.createElement('div');
    document.body.append(host);
    try {
      let value = '';
      const template = () =>
        html`<lr-known-date
          locale="en-GB"
          .value=${value}
          @input=${(event: Event) => {
            value = (event.target as LyraKnownDate).value;
            render(template(), host);
          }}
        ></lr-known-date>`;
      render(template(), host);
      const el = host.querySelector('lr-known-date') as LyraKnownDate;
      await el.updateComplete;
      let changes = 0;
      el.addEventListener('change', () => (changes += 1));
      typeInto(fieldFor(el, 'day'), '27');
      typeInto(fieldFor(el, 'month'), '03');
      typeInto(fieldFor(el, 'year'), '2007');
      await el.updateComplete;
      fieldFor(el, 'year').dispatchEvent(new FocusEvent('blur', { relatedTarget: null }));
      expect(fieldFor(el, 'month').value).to.equal('03');
      expect(el.value).to.equal('2007-03-27');
      expect(changes).to.equal(1);
    } finally {
      host.remove();
    }
  });
});

describe('lr-known-date barred presentation, reset, dirty tracking, readonly input, and touch font floor', () => {
  it('suppresses data-invalid, validation error text, and aria-invalid while barred by disabled, readonly, or fieldset', async () => {
    const form = await fixture<HTMLFormElement>(html`
      <form>
        <fieldset>
          <lr-known-date></lr-known-date>
        </fieldset>
      </form>
    `);
    const fieldset = form.querySelector<HTMLFieldSetElement>('fieldset')!;
    const el = form.querySelector<LyraKnownDate>('lr-known-date')!;
    el.setCustomValidity('Taken');
    el.addEventListener('invalid', (event) => event.preventDefault());
    el.reportValidity();
    await el.updateComplete;

    const errorEl = () => el.shadowRoot!.querySelector<HTMLElement>('[part="error"]')!;
    const invalidStates = () => fields(el).map((input) => input.getAttribute('aria-invalid'));
    expect(el.hasAttribute('data-invalid')).to.equal(true);
    expect(errorEl().hidden).to.equal(false);
    expect(errorEl().textContent?.trim()).to.equal('Taken');
    expect(invalidStates()).to.deep.equal(['true', 'true', 'true']);

    el.disabled = true;
    await el.updateComplete;
    expect(el.hasAttribute('data-invalid')).to.equal(false);
    expect(errorEl().hidden).to.equal(true);
    expect(invalidStates()).to.deep.equal(['false', 'false', 'false']);

    el.disabled = false;
    await el.updateComplete;
    expect(el.hasAttribute('data-invalid')).to.equal(true);
    expect(errorEl().hidden).to.equal(false);
    expect(invalidStates()).to.deep.equal(['true', 'true', 'true']);

    el.readonly = true;
    await el.updateComplete;
    expect(el.hasAttribute('data-invalid')).to.equal(false);
    expect(errorEl().hidden).to.equal(true);
    expect(invalidStates()).to.deep.equal(['false', 'false', 'false']);

    el.readonly = false;
    await el.updateComplete;
    expect(el.hasAttribute('data-invalid')).to.equal(true);

    fieldset.disabled = true;
    await waitUntil(() => !el.hasAttribute('data-invalid'));
    expect(errorEl().hidden).to.equal(true);
    expect(invalidStates()).to.deep.equal(['false', 'false', 'false']);

    fieldset.disabled = false;
    await waitUntil(() => el.hasAttribute('data-invalid'));
    expect(errorEl().hidden).to.equal(false);
    expect(invalidStates()).to.deep.equal(['true', 'true', 'true']);
  });

  it('does not mark touched on a synchronous force-blur caused by disabling an ancestor fieldset', async () => {
    const fieldset = await fixture<HTMLFieldSetElement>(html`
      <fieldset>
        <lr-known-date required></lr-known-date>
      </fieldset>
    `);
    const el = fieldset.querySelector<LyraKnownDate>('lr-known-date')!;
    const first = fields(el)[0]!;
    first.focus();
    fieldset.disabled = true;
    first.dispatchEvent(new FocusEvent('blur', { relatedTarget: null }));
    await waitUntil(() => el.effectiveDisabled);
    fieldset.disabled = false;
    await waitUntil(() => !el.effectiveDisabled);
    await el.updateComplete;
    expect(el.hasAttribute('data-invalid')).to.equal(false);
  });

  it('marks dirty on same-date value write, restores raw field text on form reset, and clears stale partsSource', async () => {
    const form = await fixture<HTMLFormElement>(html`
      <form>
        <lr-known-date locale="en-GB" value="2007-03-27"></lr-known-date>
      </form>
    `);
    const el = form.querySelector<LyraKnownDate>('lr-known-date')!;
    // Same-date programmatic assignment marks the value dirty so later defaultValue changes do not overwrite it.
    el.value = '2007-03-27';
    el.defaultValue = '2020-01-01';
    expect(el.value).to.equal('2007-03-27');

    // Resetting restores default parts even when the typed zero-padded fields share the same canonical ISO value.
    el.defaultValue = '2007-03-27';
    form.reset();
    await el.updateComplete;
    typeInto(fieldFor(el, 'month'), '03');
    await el.updateComplete;
    expect(el.value).to.equal('2007-03-27');
    expect(el.parts.month).to.equal('03');
    form.reset();
    await el.updateComplete;
    expect(el.value).to.equal('2007-03-27');
    expect(el.parts.month).to.equal('3');

    // Assigning value or resetting clears partsSource so re-applying the same parts object takes effect.
    const saved: LyraKnownDateParts = { day: '15', month: '06', year: '2022' };
    el.parts = saved;
    expect(el.value).to.equal('2022-06-15');
    el.value = '2025-01-02';
    expect(el.value).to.equal('2025-01-02');
    el.parts = saved;
    expect(el.value).to.equal('2022-06-15');
    expect(el.parts.month).to.equal('06');

    form.reset();
    expect(el.value).to.equal('2007-03-27');
    el.parts = saved;
    expect(el.value).to.equal('2022-06-15');
  });

  it('ignores field input events while readonly is active', async () => {
    const el = await fixture<LyraKnownDate>(html`<lr-known-date readonly value="2007-03-27"></lr-known-date>`);
    let emitted = 0;
    el.addEventListener('lr-input', () => { emitted += 1; });
    const input = fieldFor(el, 'day');
    input.value = '12';
    input.dispatchEvent(new Event('input', { bubbles: true, composed: true }));
    expect(emitted).to.equal(0);
    expect(el.value).to.equal('2007-03-27');
    expect(el.parts.day).to.equal('27');
  });

  it('floors [part="field-input"] font size at 16px under a coarse pointer and respects --lr-form-control-touch-font-size-min', async () => {
    const el = await fixture<LyraKnownDate>(html`<lr-known-date size="s"></lr-known-date>`);
    const frame = () => new Promise<void>((resolve) => requestAnimationFrame(() => resolve()));
    const size = () => parseFloat(getComputedStyle(fields(el)[0]!).fontSize);
    const fine = size();
    expect(fine).to.be.below(16);
    const restore = forceCoarsePointer(el);
    try {
      await frame();
      expect(size()).to.equal(16);
      el.style.setProperty('--lr-form-control-touch-font-size-min', '0px');
      await frame();
      expect(size()).to.equal(fine);
      el.style.setProperty('--lr-form-control-touch-font-size-min', '20px');
      await frame();
      expect(size()).to.equal(20);
    } finally {
      restore();
    }
  });
});
