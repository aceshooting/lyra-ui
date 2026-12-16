import { focusByKeyboard } from '../../../../test/wtr-focus.js';
import { assertNativeFocusBlurPair } from '../../../../test/contracts/native-focus-blur.js';
import { settleEnterSubmission } from '../../../../test/contracts/enter-submit.js';
import { aTimeout, fixture, expect, html, oneEvent, waitUntil } from '@open-wc/testing';
import '../../lr-otp-input.js';
import '../../lr-input.js';
import '../../lr-button.js';
import { hoverUntilMatched, resetMouse } from '../../../../test/wtr-mouse.js';
import type { LyraOtpInput } from './otp-input.class.js';

const controlOf = (el: Element): HTMLInputElement =>
  el.shadowRoot!.querySelector('[part="control"]') as HTMLInputElement;
const segmentsOf = (el: Element): HTMLElement[] =>
  [...el.shadowRoot!.querySelectorAll('[part~="segment"]')] as HTMLElement[];
const requiredItem = <T>(items: ArrayLike<T>, index: number, description: string): T => {
  const item = items[index];
  if (item === undefined) {
    throw new Error(`Expected ${description} at index ${index}.`);
  }
  return item;
};
const segmentOf = (el: Element, index = 0): HTMLElement =>
  requiredItem(segmentsOf(el), index, 'OTP segment');
const fieldOf = (el: Element): HTMLElement => el.shadowRoot!.querySelector('[part~="segments"]') as HTMLElement;
const partOf = (el: Element, name: string): HTMLElement =>
  el.shadowRoot!.querySelector(`[part~="${name}"]`) as HTMLElement;
const activeIndexOf = (el: Element): number =>
  segmentsOf(el).findIndex((segment) => segment.getAttribute('part')!.split(/\s+/).includes('active'));

it('falls back to numeric filtering for inherited and unsupported type names', async () => {
  for (const foreign of ['constructor', 'toString', '__proto__', 'unsupported']) {
    const el = await fixture<LyraOtpInput>(html`<lr-otp-input type=${foreign} value="12a3"></lr-otp-input>`);
    expect(el.value).to.equal('123');
    el.type = foreign as LyraOtpInput['type'];
    el.value = '4b56';
    await el.updateComplete;
    expect(el.value).to.equal('456');
  }
  for (const [type, expected] of [['numeric', '123'], ['alpha', 'a'], ['alphanumeric', '12a3']] as const) {
    const el = await fixture<LyraOtpInput>(html`<lr-otp-input type=${type} value="12a3"></lr-otp-input>`);
    expect(el.value).to.equal(expected);
  }
});

it('inherits public segment paint and radius across an appearance fallback', async () => {
  const wrapper = await fixture<HTMLElement>(html`
    <div style="--lr-otp-input-segment-fill: rgb(1, 2, 3); --lr-otp-input-segment-border-color: rgb(4, 5, 6); --lr-otp-input-segment-radius: 17px">
      <lr-otp-input appearance="filled-outlined" length="4"></lr-otp-input>
    </div>
  `);
  const el = wrapper.querySelector('lr-otp-input') as LyraOtpInput;
  const segment = segmentOf(el);
  const computed = getComputedStyle(segment);
  expect(computed.backgroundColor).to.equal('rgb(1, 2, 3)');
  expect(computed.borderTopColor).to.equal('rgb(4, 5, 6)');
  expect(computed.borderTopLeftRadius).to.equal('17px');
});

it("restores every nonempty declared default when its attribute is removed", async () => {
  const el = (await fixture(html`
    <lr-otp-input
      appearance="contained"
      length="8"
      type="alphanumeric"
      case="upper"
      autocomplete="off"
    ></lr-otp-input>
  `)) as LyraOtpInput;
  for (const name of ["appearance", "length", "type", "case", "autocomplete"])
    el.removeAttribute(name);
  await el.updateComplete;
  expect(el.appearance).to.equal("outlined");
  expect(el.length).to.equal(6);
  expect(el.type).to.equal("numeric");
  expect(el.case).to.equal("preserve");
  expect(el.autocomplete).to.equal("one-time-code");
});

it('uses scoped active and invalid segment paint inherited from an ancestor', async () => {
  const activeWrapper = await fixture<HTMLElement>(html`
    <div data-lr-theme-scope style="--lr-transition-fast: 0ms; --lr-otp-input-active-border-color: rgb(1, 2, 3); --lr-otp-input-active-ring-color: rgb(4, 5, 6)">
      <lr-otp-input></lr-otp-input>
    </div>
  `);
  const activeEl = activeWrapper.querySelector('lr-otp-input') as LyraOtpInput;
  for (const segment of segmentsOf(activeEl)) segment.style.transition = 'none';
  controlOf(activeEl).focus();
  await activeEl.updateComplete;
  const active = partOf(activeEl, 'active');
  const activeStyle = getComputedStyle(active);
  expect(activeStyle.getPropertyValue('--lr-otp-input-active-border-color').trim()).to.equal('rgb(1, 2, 3)');
  expect(activeStyle.borderTopColor).to.equal('rgb(1, 2, 3)');
  expect(activeStyle.boxShadow).to.contain('rgb(4, 5, 6)');

  const invalidWrapper = await fixture<HTMLElement>(html`
    <div data-lr-theme-scope style="--lr-transition-fast: 0ms; --lr-otp-input-invalid-border-color: rgb(7, 8, 9)">
      <lr-otp-input required></lr-otp-input>
    </div>
  `);
  const invalidEl = invalidWrapper.querySelector('lr-otp-input') as LyraOtpInput;
  for (const segment of segmentsOf(invalidEl)) segment.style.transition = 'none';
  invalidEl.reportValidity();
  await invalidEl.updateComplete;
  // reportValidity() focuses the field, so its first segment keeps the active edge; read an idle one.
  const invalid = segmentsOf(invalidEl)[1]!;
  expect(getComputedStyle(invalid).borderTopColor).to.equal('rgb(7, 8, 9)');
});
const key = (el: Element, value: string, init: KeyboardEventInit = {}): KeyboardEvent => {
  const event = new KeyboardEvent('keydown', {
    key: value,
    bubbles: true,
    composed: true,
    cancelable: true,
    ...init,
  });
  controlOf(el).dispatchEvent(event);
  return event;
};
const paste = (el: Element, value: string): Event => {
  const event = new Event('paste', { bubbles: true, composed: true, cancelable: true });
  Object.defineProperty(event, 'clipboardData', {
    value: { getData: (type: string) => (type === 'text' ? value : '') },
  });
  controlOf(el).dispatchEvent(event);
  return event;
};
/** The glyph a segment actually paints through its `::after`, or `''` when it paints nothing.
 *  Computed style, not stylesheet text — a rule that never matches reads as `''` here. */
const maskGlyphOf = (segment: HTMLElement): string => {
  const content = getComputedStyle(segment, '::after').content;
  if (content === 'none' || content === 'normal' || content === '') return '';
  return content.replace(/^["']|["']$/g, '');
};

interface OtpInputEditingFacade {
  readonly input: HTMLInputElement | null;
  selectionStart: number | null;
  selectionEnd: number | null;
  selectionDirection: 'forward' | 'backward' | 'none' | null;
  setSelectionRange(start: number | null, end: number | null, direction?: 'forward' | 'backward' | 'none'): void;
  setRangeText(replacement: string): void;
  setRangeText(replacement: string, start: number, end: number, selectMode?: SelectionMode): void;
}

it('emits one cancelable lr-invalid alias when a validity check fails', async () => {
  const el = await fixture<LyraOtpInput>(html`<lr-otp-input required label="Code"></lr-otp-input>`);
  const aliases: CustomEvent[] = [];
  el.addEventListener('lr-invalid', (event) => aliases.push(event as CustomEvent));

  expect(el.checkValidity()).to.be.false;
  expect(aliases).to.have.lengthOf(1);
  const alias = requiredItem(aliases, 0, 'invalid alias event');
  expect(alias.target === el).to.equal(true);
  expect(alias.bubbles && alias.composed).to.be.true;
  expect(alias.cancelable).to.be.true;
});

it('forwards preventDefault() on lr-invalid to the native invalid event', async () => {
  // The alias is a real veto point: cancelling it cancels the native `invalid` it aliases, which is
  // what suppresses the browser's own validation bubble. The host's alias listener is installed in
  // the constructor, so it runs before this recorder and its preventDefault() is visible here.
  const el = await fixture<LyraOtpInput>(html`<lr-otp-input required label="Code"></lr-otp-input>`);
  el.addEventListener('lr-invalid', (event) => event.preventDefault());
  const natives: Event[] = [];
  el.addEventListener('invalid', (event) => natives.push(event));

  expect(el.checkValidity()).to.be.false;
  expect(natives).to.have.lengthOf(1);
  const native = requiredItem(natives, 0, 'native invalid event');
  expect(native.cancelable, 'the native invalid event is cancelable').to.be.true;
  expect(native.defaultPrevented).to.be.true;
});

it('leaves the native invalid event alone when the lr-invalid alias is not cancelled', async () => {
  const el = await fixture<LyraOtpInput>(html`<lr-otp-input required label="Code"></lr-otp-input>`);
  const natives: Event[] = [];
  el.addEventListener('invalid', (event) => natives.push(event));

  expect(el.checkValidity()).to.be.false;
  expect(natives).to.have.lengthOf(1);
  expect(requiredItem(natives, 0, 'native invalid event').defaultPrevented).to.be.false;
});

it('bars constraint validation while disabled or fieldset-disabled, not only while readonly', async () => {
  // `readonly` was already suspended (see the readonly suspension test below); `disabled` was not,
  // so a <lr-otp-input required disabled> reported valueMissing and published :state(invalid)
  // while no barred native control does.
  const el = await fixture<LyraOtpInput>(html`<lr-otp-input required label="Code" length="4" disabled></lr-otp-input>`);
  expect(el.validity.valueMissing, 'disabled + required').to.equal(false);
  expect(el.validity.valid).to.equal(true);
  expect(el.matches(':state(invalid)'), 'disabled must not be :state(invalid)').to.equal(false);
  el.reportValidity();
  expect(el.matches(':state(user-invalid)'), 'disabled must not be :state(user-invalid)').to.equal(false);

  el.disabled = false;
  await el.updateComplete;
  expect(el.validity.valueMissing, 'enabled again').to.equal(true);

  const form = await fixture<HTMLFormElement>(html`
    <form>
      <fieldset disabled>
        <lr-otp-input required label="Nested" length="4" name="nested"></lr-otp-input>
      </fieldset>
    </form>
  `);
  const nested = form.querySelector('lr-otp-input') as LyraOtpInput;
  await nested.updateComplete;
  expect(nested.disabled, 'a fieldset never mutates the control own disabled').to.equal(false);
  expect(nested.validity.valueMissing, 'fieldset-disabled + required').to.equal(false);
  expect(nested.matches(':state(invalid)')).to.equal(false);
});

const type = async (el: LyraOtpInput, text: string): Promise<void> => {
  const control = controlOf(el);
  control.value = text;
  control.dispatchEvent(new Event('input', { bubbles: true, composed: true }));
  await el.updateComplete;
};

it('renders six segments and one focusable control by default', async () => {
  const el = await fixture<LyraOtpInput>(html`<lr-otp-input label="Verification code"></lr-otp-input>`);
  expect(segmentsOf(el)).to.have.lengthOf(6);
  expect(el.effectiveLength).to.equal(6);
  expect('segmentCount' in el).to.equal(false);
  expect(el.appearance).to.equal('outlined');
  expect(el.autofocus).to.be.false;
  expect(el.autosubmit).to.be.false;
  expect(el.size).to.equal('m');
  expect(fieldOf(el).getAttribute('part')!.split(/\s+/)).to.include.members(['field', 'segments']);
  // One tab stop, not one per character.
  expect(el.shadowRoot!.querySelectorAll('input')).to.have.lengthOf(1);
  await expect(el).to.be.accessible();
});

it('honours length', async () => {
  const el = await fixture<LyraOtpInput>(html`<lr-otp-input label="PIN" length="4"></lr-otp-input>`);
  expect(segmentsOf(el)).to.have.lengthOf(4);
  expect(controlOf(el).maxLength).to.equal(4);
});

it('derives segments and separators from format, overriding length', async () => {
  const el = await fixture<LyraOtpInput>(html`<lr-otp-input label="Key" length="9" format="###-###"></lr-otp-input>`);
  expect(segmentsOf(el)).to.have.lengthOf(6);
  expect(el.effectiveLength).to.equal(6);
  const separators = el.shadowRoot!.querySelectorAll('[part~="segment-literal"]');
  expect(separators).to.have.lengthOf(1);
  const separator = requiredItem(separators, 0, 'format separator');
  expect(separator.getAttribute('part')!.split(/\s+/)).to.include.members(['separator', 'segment-literal']);
  expect(separator.textContent).to.equal('-');
});

it('treats a nonempty format with no segment markers as unset and falls back to length', async () => {
  const el = await fixture<LyraOtpInput>(html` <lr-otp-input label="Key" length="4" format="---"></lr-otp-input> `);
  expect(segmentsOf(el)).to.have.lengthOf(4);
  expect(el.effectiveLength).to.equal(4);
  expect(controlOf(el).maxLength).to.equal(4);
  expect(el.shadowRoot!.querySelectorAll('[part~="segment-literal"]')).to.have.lengthOf(0);
});

it('keeps programmatic format assignment attribute-silent while still updating the layout', async () => {
  const el = await fixture<LyraOtpInput>(html`<lr-otp-input label="Key" length="6"></lr-otp-input>`);
  expect(el.hasAttribute('format')).to.equal(false);

  el.format = '##-##';
  await el.updateComplete;

  expect(el.hasAttribute('format')).to.equal(false);
  expect(el.effectiveLength).to.equal(4);
  expect(segmentsOf(el)).to.have.lengthOf(4);
});

it('coalesces an adversarial literal run so format cannot render an unbounded cell count', async () => {
  const el = await fixture<LyraOtpInput>(html`<lr-otp-input label="Key"></lr-otp-input>`);
  el.format = `#${'-'.repeat(100_000)}`;
  await el.updateComplete;

  expect(el.effectiveLength).to.equal(1);
  expect(controlOf(el).maxLength).to.equal(1);
  expect(segmentsOf(el)).to.have.lengthOf(1);
  expect(el.shadowRoot!.querySelectorAll('[part~="segment-literal"]')).to.have.lengthOf(1);
  expect(el.shadowRoot!.querySelector('[part~="segment-literal"]')!.textContent).to.have.lengthOf(4_095);
  expect(fieldOf(el).children.length, 'one segment, one coalesced literal, and one input').to.equal(3);
});

it('bounds value and format preprocessing before scanning adversarial source strings', async () => {
  const el = await fixture<LyraOtpInput>(html`<lr-otp-input label="Key" length="4"></lr-otp-input>`);
  el.value = `${'x'.repeat(1_000_000)}1234`;
  el.format = `${'-'.repeat(1_000_000)}####`;
  await el.updateComplete;

  expect(el.value).to.equal('');
  expect(el.effectiveLength).to.equal(4);
  expect(segmentsOf(el)).to.have.length(4);
  expect(el.shadowRoot!.querySelectorAll('[part~="segment-literal"]')).to.have.length(0);
});

it('enforces the exact value-source boundary', () => {
  const el = document.createElement('lr-otp-input') as LyraOtpInput;
  el.length = 4;

  el.value = `${'x'.repeat(4_095)}7`;
  expect(el.value).to.equal('7');

  el.value = `${'x'.repeat(4_096)}7`;
  expect(el.value).to.equal('');
});

it('stops value normalization as soon as the effective segment cap is filled', () => {
  const el = document.createElement('lr-otp-input') as LyraOtpInput;
  el.length = 4;
  const originalTest = RegExp.prototype.test;
  let characterChecks = 0;
  try {
    RegExp.prototype.test = function (this: RegExp, value: string): boolean {
      if (this.source === '[0-9]') characterChecks += 1;
      return originalTest.call(this, value);
    };
    el.value = `1234${'9'.repeat(1_000_000)}`;
  } finally {
    RegExp.prototype.test = originalTest;
  }

  expect(el.value).to.equal('1234');
  expect(characterChecks).to.equal(4);
});

it('reuses one bounded format projection until the public format string changes', () => {
  const el = document.createElement('lr-otp-input') as LyraOtpInput;
  const withFormatCache = el as unknown as { readonly formattedCells: readonly unknown[] | null;
  };
  el.format = '##-##';
  const first = withFormatCache.formattedCells;
  const second = withFormatCache.formattedCells;
  expect(second).to.equal(first);

  el.format = '###-###';
  const replacement = withFormatCache.formattedCells;
  expect(replacement).to.not.equal(first);
  expect(replacement).to.have.lengthOf(7);
});

it('bounds range replacements and the existing native value before invoking setRangeText()', async () => {
  const el = await fixture<LyraOtpInput>(html`<lr-otp-input label="Key" length="4"></lr-otp-input>`);
  const native = controlOf(el);
  native.value = '1'.repeat(1_000_000);

  const originalSetRangeText = native.setRangeText;
  let receivedReplacementLength = 0;
  let receivedValueLength = 0;
  native.setRangeText = function (
    this: HTMLInputElement,
    replacement: string,
    start?: number,
    end?: number,
    selectMode?: SelectionMode,
  ): void {
    receivedReplacementLength = replacement.length;
    receivedValueLength = this.value.length;
    if (start === undefined || end === undefined) Reflect.apply(originalSetRangeText, this, [replacement]);
    else Reflect.apply(originalSetRangeText, this, [replacement, start, end, selectMode]);
  } as HTMLInputElement['setRangeText'];

  try {
    el.setRangeText(`34${'9'.repeat(1_000_000)}`, 0, 0, 'end');
  } finally {
    native.setRangeText = originalSetRangeText;
  }

  expect(receivedReplacementLength).to.be.at.most(4);
  expect(receivedValueLength).to.be.at.most(4);
  expect(el.value).to.equal('3499');
});

it('supports the mapped appearances and shared size ladder', async () => {
  const outlined = await fixture<LyraOtpInput>(html`
    <lr-otp-input label="Outlined" appearance="outlined" size="xs"></lr-otp-input>
  `);
  const filled = await fixture<LyraOtpInput>(html`
    <lr-otp-input label="Filled" appearance="filled" size="xl"></lr-otp-input>
  `);
  const filledOutlined = await fixture<LyraOtpInput>(html`
    <lr-otp-input label="Filled outlined" appearance="filled-outlined"></lr-otp-input>
  `);
  const contained = await fixture<LyraOtpInput>(html`
    <lr-otp-input label="Contained" appearance="contained"></lr-otp-input>
  `);

  expect(outlined.appearance).to.equal('outlined');
  expect(outlined.size).to.equal('xs');
  expect(filled.appearance).to.equal('filled');
  expect(filledOutlined.appearance).to.equal('filled-outlined');
  expect(contained.appearance).to.equal('contained');
  expect(getComputedStyle(segmentOf(filled)).backgroundColor).to.not.equal(
    getComputedStyle(segmentOf(outlined)).backgroundColor
  );
  expect(segmentOf(filled).getBoundingClientRect().height).to.be.greaterThan(
    segmentOf(outlined).getBoundingClientRect().height
  );
  expect(getComputedStyle(fieldOf(contained)).gap).to.equal('0px');
  expect(getComputedStyle(fieldOf(contained)).borderStyle).to.equal('solid');
});

it('clamps an unsupported appearance attribute set at first parse to the default', async () => {
  const el = await fixture<LyraOtpInput>(
    html`<lr-otp-input label="OTP" appearance="accent"></lr-otp-input>`
  );
  await el.updateComplete;
  expect(el.appearance).to.equal('outlined');
  expect(el.getAttribute('appearance')).to.equal('outlined');
});

it('clamps an unsupported appearance attribute written later, repairing the raw attribute', async () => {
  const el = await fixture<LyraOtpInput>(
    html`<lr-otp-input label="OTP"></lr-otp-input>`
  );
  el.setAttribute('appearance', 'plain');
  await el.updateComplete;
  expect(el.appearance).to.equal('outlined');
  expect(el.getAttribute('appearance')).to.equal('outlined');
});

it('keeps every documented appearance value unchanged', async () => {
  for (const appearance of ['outlined', 'filled', 'filled-outlined', 'contained'] as const) {
    const el = await fixture<LyraOtpInput>(
      html`<lr-otp-input label="OTP"></lr-otp-input>`
    );
    el.setAttribute('appearance', appearance);
    await el.updateComplete;
    expect(el.appearance).to.equal(appearance);
    expect(el.getAttribute('appearance')).to.equal(appearance);
  }
});

it('uses standalone m fallbacks while an unset size inherits a nested outer size context', async () => {
  const standalone = await fixture<LyraOtpInput>(html` <lr-otp-input label="Standalone"></lr-otp-input> `);
  const explicitMedium = await fixture<LyraOtpInput>(html`
    <lr-otp-input label="Explicit medium" size="m"></lr-otp-input>
  `);
  const outer = await fixture<LyraOtpInput>(html`
    <lr-otp-input label="Outer" size="xs">
      <lr-otp-input slot="hint" label="Nested"></lr-otp-input>
    </lr-otp-input>
  `);
  const nested = outer.querySelector('lr-otp-input') as LyraOtpInput;
  await nested.updateComplete;
  const standaloneStyle = getComputedStyle(segmentOf(standalone));
  const explicitStyle = getComputedStyle(segmentOf(explicitMedium));
  const outerStyle = getComputedStyle(segmentOf(outer));
  const nestedStyle = getComputedStyle(segmentOf(nested));

  expect(standalone.size).to.equal('m');
  expect(standalone.hasAttribute('size')).to.equal(false);
  expect(standaloneStyle.fontSize).to.equal(explicitStyle.fontSize);
  expect(standaloneStyle.borderRadius).to.equal(explicitStyle.borderRadius);
  expect(nested.size).to.equal('m');
  expect(nested.hasAttribute('size')).to.equal(false);
  expect(nestedStyle.fontSize).to.equal(outerStyle.fontSize);
  expect(nestedStyle.borderRadius).to.equal(outerStyle.borderRadius);
  expect(getComputedStyle(nested).getPropertyValue('--lr-form-control-height').trim()).to.equal(
    getComputedStyle(outer).getPropertyValue('--lr-form-control-height').trim()
  );
  expect(nestedStyle.fontSize).to.not.equal(standaloneStyle.fontSize);
  expect(nestedStyle.borderRadius).to.not.equal(standaloneStyle.borderRadius);
});

it('lets explicit same-default m property and attribute writes override inherited size context', async () => {
  const outer = await fixture<LyraOtpInput>(html`
    <lr-otp-input label="Outer" size="xs">
      <lr-otp-input slot="hint" label="Property override" style="--lr-form-control-height-m: 73px;"></lr-otp-input>
      <lr-otp-input slot="hint" label="Attribute override" size="m"></lr-otp-input>
    </lr-otp-input>
  `);
  const inners = outer.querySelectorAll<LyraOtpInput>('lr-otp-input');
  const propertyOverride = requiredItem(inners, 0, 'property-size override');
  const attributeOverride = requiredItem(inners, 1, 'attribute-size override');
  await propertyOverride.updateComplete;
  await attributeOverride.updateComplete;

  expect(propertyOverride.size).to.equal('m');
  expect(propertyOverride.hasAttribute('size')).to.equal(false);
  propertyOverride.size = 'm';
  await propertyOverride.updateComplete;

  expect(propertyOverride.getAttribute('size')).to.equal('m');
  expect(attributeOverride.getAttribute('size')).to.equal('m');
  const propertyStyle = getComputedStyle(segmentOf(propertyOverride));
  const attributeStyle = getComputedStyle(segmentOf(attributeOverride));
  const outerStyle = getComputedStyle(segmentOf(outer));
  expect(propertyStyle.fontSize).to.equal(attributeStyle.fontSize);
  expect(propertyStyle.borderRadius).to.equal(attributeStyle.borderRadius);
  expect(getComputedStyle(propertyOverride).getPropertyValue('--lr-form-control-height').trim()).to.equal('73px');
  expect(propertyStyle.fontSize).to.not.equal(outerStyle.fontSize);
  expect(propertyStyle.borderRadius).to.not.equal(outerStyle.borderRadius);
});

it('restores inherited size context when an explicit size attribute is removed', async () => {
  const outer = await fixture<LyraOtpInput>(html`
    <lr-otp-input label="Outer" size="xs">
      <lr-otp-input slot="hint" label="Nested" size="m"></lr-otp-input>
    </lr-otp-input>
  `);
  const nested = outer.querySelector('lr-otp-input') as LyraOtpInput;
  await nested.updateComplete;
  const explicitFontSize = getComputedStyle(segmentOf(nested)).fontSize;

  nested.removeAttribute('size');
  await nested.updateComplete;

  expect(nested.size).to.equal('m');
  expect(nested.hasAttribute('size')).to.equal(false);
  const restoredStyle = getComputedStyle(segmentOf(nested));
  const outerStyle = getComputedStyle(segmentOf(outer));
  expect(restoredStyle.fontSize).to.equal(outerStyle.fontSize);
  expect(restoredStyle.borderRadius).to.equal(outerStyle.borderRadius);
  expect(restoredStyle.fontSize).to.not.equal(explicitFontSize);
});

it('tracks dynamic ancestor size changes while its own size stays unset', async () => {
  const outer = await fixture<LyraOtpInput>(html`
    <lr-otp-input label="Outer" size="xs">
      <lr-otp-input slot="hint" label="Nested"></lr-otp-input>
    </lr-otp-input>
  `);
  const nested = outer.querySelector('lr-otp-input') as LyraOtpInput;
  await nested.updateComplete;
  const initialStyle = getComputedStyle(segmentOf(nested));
  const initialFontSize = initialStyle.fontSize;
  const initialRadius = initialStyle.borderRadius;
  const initialHeight = getComputedStyle(nested).getPropertyValue('--lr-form-control-height').trim();

  outer.size = 'xl';
  await outer.updateComplete;

  expect(nested.hasAttribute('size')).to.equal(false);
  const nestedStyle = getComputedStyle(segmentOf(nested));
  const outerStyle = getComputedStyle(segmentOf(outer));
  const nestedHeight = getComputedStyle(nested).getPropertyValue('--lr-form-control-height').trim();
  const outerHeight = getComputedStyle(outer).getPropertyValue('--lr-form-control-height').trim();
  expect(nestedStyle.fontSize).to.equal(outerStyle.fontSize);
  expect(nestedStyle.borderRadius).to.equal(outerStyle.borderRadius);
  expect(nestedHeight).to.equal(outerHeight);
  expect(nestedStyle.fontSize).to.not.equal(initialFontSize);
  expect(nestedStyle.borderRadius).to.not.equal(initialRadius);
  expect(nestedHeight).to.not.equal(initialHeight);
});

it('applies the mapped segment custom properties while retaining the Lyra mask alias', async () => {
  const el = await fixture<LyraOtpInput>(html`
    <lr-otp-input
      label="Styled PIN"
      length="4"
      mask
      with-mask
      style="--mask-char: '*'; --segment-size: 4rem; --segment-gap: 1rem; --segment-border-radius: 1rem;"
    ></lr-otp-input>
  `);
  const first = segmentOf(el);
  expect(maskGlyphOf(first)).to.equal('*');
  expect(first.getBoundingClientRect().width).to.be.closeTo(64, 1);
  expect(first.getBoundingClientRect().height).to.be.closeTo(64, 1);
  expect(getComputedStyle(first).borderRadius).to.equal('16px');
  expect(getComputedStyle(fieldOf(el)).gap).to.equal('16px');
});

it('uses the pinned 2.5em default independently of the shared control-height token', async () => {
  const el = await fixture<LyraOtpInput>(html`
    <lr-otp-input
      label="Code"
      style="--lr-form-control-font-size: 20px; --lr-form-control-height: 7rem;"
    ></lr-otp-input>
  `);
  const segment = segmentOf(el);
  const style = getComputedStyle(segment);
  const expected = Number.parseFloat(style.fontSize) * 2.5;
  expect(segment.getBoundingClientRect().width).to.be.closeTo(expected, 1);
  expect(segment.getBoundingClientRect().height).to.be.closeTo(expected, 1);
});

it('honors a compact segment-size exactly while keeping the combined input target large enough', async () => {
  const compact = await fixture<LyraOtpInput>(html`
    <lr-otp-input label="Compact" length="1" style="--segment-size: 1rem;"></lr-otp-input>
  `);
  const xs = await fixture<LyraOtpInput>(html`
    <lr-otp-input label="Extra small" length="1" size="xs"></lr-otp-input>
  `);
  const medium = await fixture<LyraOtpInput>(html` <lr-otp-input label="Medium" length="1" size="m"></lr-otp-input> `);
  const cellRect = segmentOf(compact).getBoundingClientRect();
  const targetRect = fieldOf(compact).getBoundingClientRect();
  const inputRect = controlOf(compact).getBoundingClientRect();
  expect(cellRect.width).to.be.closeTo(16, 1);
  expect(cellRect.height).to.be.closeTo(16, 1);
  expect(targetRect.width).to.be.at.least(36);
  expect(targetRect.height).to.be.at.least(36);
  expect(inputRect.width).to.be.closeTo(targetRect.width, 1);
  expect(inputRect.height).to.be.closeTo(targetRect.height, 1);
  expect(segmentOf(medium).getBoundingClientRect().height).to.be.greaterThan(
    segmentOf(xs).getBoundingClientRect().height
  );
});

it('contains a long RTL fixed-cell row in a 320px allocation while keeping every cell reachable', async () => {
  const wrapper = await fixture<HTMLElement>(html`
    <div dir="rtl" style="inline-size: 320px; max-inline-size: 320px;">
      <lr-otp-input
        label="InternationalizedUnbrokenVerificationCodeLabelThatMustWrapInsideItsAllocatedContainer"
        hint="A very long supporting hint that must also wrap without widening the containing page"
        style="--segment-size: 3rem"
        length="8"
      ></lr-otp-input>
    </div>
  `);
  const el = wrapper.querySelector('lr-otp-input') as LyraOtpInput;
  const row = fieldOf(el);
  const cells = segmentsOf(el);
  const wrapperRect = wrapper.getBoundingClientRect();
  const rowRect = row.getBoundingClientRect();
  expect(wrapper.scrollWidth).to.be.at.most(320);
  expect(el.getBoundingClientRect().width).to.be.at.most(wrapperRect.width);
  expect(row.clientWidth).to.be.at.most(320);
  expect(row.scrollWidth).to.be.greaterThan(row.clientWidth);
  expect(requiredItem(cells, 0, 'first overflow segment').getBoundingClientRect().left).to.be.at.least(rowRect.left - 1);

  row.scrollLeft = row.scrollWidth;
  await aTimeout(0);
  expect(cells.at(-1)!.getBoundingClientRect().right).to.be.at.most(rowRect.right + 1);
  expect(partOf(el, 'label').getBoundingClientRect().width).to.be.at.most(wrapperRect.width);
  expect(partOf(el, 'hint').getBoundingClientRect().width).to.be.at.most(wrapperRect.width);
});

it('shows a mask-image edge fade on the horizontally-scrolling segment row once it overflows, matching lr-tab-group/lr-segmented/lr-stepper', async () => {
  const el = await fixture<LyraOtpInput>(html`
    <lr-otp-input
      style="display: block; max-inline-size: 90px"
      label="Code"
      length="8"
    ></lr-otp-input>
  `);
  const row = fieldOf(el);
  await new Promise((resolve) =>
    requestAnimationFrame(() => requestAnimationFrame(resolve))
  );
  expect(row.scrollWidth).to.be.greaterThan(row.clientWidth);
  const computed = getComputedStyle(row);
  const maskImage =
    computed.getPropertyValue('mask-image') ||
    computed.getPropertyValue('-webkit-mask-image');
  expect(maskImage).to.not.equal('none');
  expect(maskImage).to.contain('gradient');
});

it('reveals the projected caret after the native input commits text', async () => {
  const wrapper = await fixture<HTMLElement>(html`
    <div style="inline-size: 320px">
      <lr-otp-input style="--segment-size: 3rem" length="12"></lr-otp-input>
    </div>
  `);
  const el = wrapper.querySelector('lr-otp-input') as LyraOtpInput;
  const control = controlOf(el);
  const row = fieldOf(el);
  await focusByKeyboard(control);
  expect(row.scrollWidth).to.be.greaterThan(row.clientWidth);
  control.value = '123456789';
  control.dispatchEvent(new InputEvent('input', { bubbles: true, inputType: 'insertText' }));
  await el.updateComplete;
  expect(activeIndexOf(el)).to.equal(9);
  await waitUntil(() => segmentOf(el, 9).getBoundingClientRect().right <= row.getBoundingClientRect().right + 1);
});

it('leaves a segment row that fits completely unmasked', async () => {
  const el = await fixture<LyraOtpInput>(
    html`<lr-otp-input label="Code"></lr-otp-input>`
  );
  const row = fieldOf(el);
  await new Promise((resolve) =>
    requestAnimationFrame(() => requestAnimationFrame(resolve))
  );
  expect(row.scrollWidth).to.be.at.most(row.clientWidth + 1);
  const computed = getComputedStyle(row);
  const maskImage =
    computed.getPropertyValue('mask-image') ||
    computed.getPropertyValue('-webkit-mask-image');
  expect(maskImage).to.equal('none');
});

it('forwards autofocus to the real input and focuses it after first render', async () => {
  const el = await fixture<LyraOtpInput>(html` <lr-otp-input label="Code" autofocus></lr-otp-input> `);
  await aTimeout(0);
  expect(el.autofocus).to.be.true;
  expect(controlOf(el).autofocus).to.be.true;
  expect(el.shadowRoot!.activeElement === controlOf(el)).to.be.true;
});

it('drops characters the type rejects', async () => {
  const el = await fixture<LyraOtpInput>(html`<lr-otp-input label="Code"></lr-otp-input>`);
  await type(el, 'A1B2');
  expect(el.value).to.equal('12');
  expect(controlOf(el).value).to.equal('12');
});

it('accepts letters when type is alphanumeric and applies the case transform', async () => {
  const el = await fixture<LyraOtpInput>(
    html`<lr-otp-input label="Code" type="alphanumeric" case="upper"></lr-otp-input>`
  );
  await type(el, 'ab1');
  expect(el.value).to.equal('AB1');
});

it('keeps the declared ASCII alpha vocabulary under a Turkish locale case transform', async () => {
  // Turkish has no shipped lyra-ui catalog at all, so typing a single (incomplete) character
  // below deliberately falls back to the English default for otpInputIncomplete -- expected, not
  // a bug -- while this isolates the Turkish dotless-i case-folding behavior under test. Capture
  // and assert the one-time fallback warning rather than letting it escape under
  // WTR_STRICT_CONSOLE.
  const originalWarn = console.warn;
  const warnings: string[] = [];
  console.warn = (...args: unknown[]) => warnings.push(args.map(String).join(' '));
  let upper!: LyraOtpInput;
  let lower!: LyraOtpInput;
  try {
    upper = await fixture<LyraOtpInput>(html`
      <lr-otp-input label="Code" locale="tr" type="alpha" case="upper"></lr-otp-input>
    `);
    await type(upper, 'i');

    lower = await fixture<LyraOtpInput>(html`
      <lr-otp-input label="Code" locale="tr" type="alpha" case="lower"></lr-otp-input>
    `);
    await type(lower, 'I');
  } finally {
    console.warn = originalWarn;
  }
  expect(warnings.some((message) => message.includes('locale "tr"'))).to.equal(true);
  expect(upper.value).to.equal('I');
  expect(lower.value).to.equal('i');
});

it('defers sanitization and public editing events while IME composition is in progress', async () => {
  const el = await fixture<LyraOtpInput>(html`
    <lr-otp-input label="Code" type="alphanumeric" case="upper"></lr-otp-input>
  `);
  const control = controlOf(el);
  const inputs: InputEvent[] = [];
  const completions: CustomEvent[] = [];
  el.addEventListener('input', (event) => inputs.push(event as InputEvent));
  el.addEventListener('lr-complete', (event) => completions.push(event as CustomEvent));

  control.value = 'あ';
  control.dispatchEvent(
    new InputEvent('input', {
      bubbles: true,
      composed: true,
      data: 'あ',
      inputType: 'insertCompositionText',
      isComposing: true,
    })
  );
  expect(el.value).to.equal('');
  expect(control.value).to.equal('あ');
  expect(inputs).to.have.lengthOf(0);
  expect(completions).to.have.lengthOf(0);

  control.dispatchEvent(new CompositionEvent('compositionend', { bubbles: true, composed: true, data: 'a1' }));
  control.value = 'a1';
  control.dispatchEvent(
    new InputEvent('input', {
      bubbles: true,
      composed: true,
      data: 'a1',
      inputType: 'insertCompositionText',
      isComposing: false,
    })
  );
  await el.updateComplete;
  expect(el.value).to.equal('A1');
  expect(control.value).to.equal('A1');
  expect(inputs).to.have.lengthOf(1);
  expect(completions).to.have.lengthOf(0);
});

it('defers a genuinely foreign composing InputEvent after adoption', async () => {
  const iframe = document.createElement('iframe');
  document.body.append(iframe);
  const frameDocument = iframe.contentDocument!;
  const frameWindow = iframe.contentWindow!;
  const el = await fixture<LyraOtpInput>(html`
    <lr-otp-input label="Code" type="alphanumeric" case="upper"></lr-otp-input>
  `);

  try {
    el.remove();
    frameDocument.body.append(frameDocument.adoptNode(el));
    await el.updateComplete;
    const control = controlOf(el);
    const publicInputs: InputEvent[] = [];
    el.addEventListener('input', (event) => publicInputs.push(event as InputEvent));
    const composing = new frameWindow.InputEvent('input', {
      bubbles: true,
      composed: true,
      data: 'あ',
      inputType: 'insertCompositionText',
      isComposing: true,
    });
    expect(composing instanceof InputEvent, 'the composition event is not ambient-branded').to.be.false;

    control.value = 'あ';
    control.dispatchEvent(composing);

    expect(el.value, 'composition text is not sanitized into the public value early').to.equal('');
    expect(control.value, 'the native editor retains its composition text').to.equal('あ');
    expect(publicInputs.length, 'no public edit is published before composition ends').to.equal(0);
  } finally {
    el.remove();
    iframe.remove();
  }
});

it('re-sanitizes an existing value when type narrows', async () => {
  const el = await fixture<LyraOtpInput>(html`<lr-otp-input label="Code" type="alphanumeric"></lr-otp-input>`);
  await type(el, 'a1b2');
  expect(el.value).to.equal('a1b2');
  el.type = 'numeric';
  await el.updateComplete;
  expect(el.value).to.equal('12');
});

it('leaves composing navigation with the OTP input method', async () => {
  const el = await fixture<LyraOtpInput>(html`<lr-otp-input label="Code" length="4" value="1234"></lr-otp-input>`);
  const native = controlOf(el);
  await focusByKeyboard(native);
  await el.updateComplete;
  const active = activeIndexOf(el);
  const selection = [native.selectionStart, native.selectionEnd];

  for (const composing of [{ isComposing: true }, { keyCode: 229 }]) {
    expect(key(el, 'ArrowLeft', composing).defaultPrevented).to.equal(false);
    await el.updateComplete;
    expect(activeIndexOf(el)).to.equal(active);
    expect([native.selectionStart, native.selectionEnd]).to.deep.equal(selection);
    expect(native.value).to.equal('1234');
  }
});

it('moves the active segment with clamped physical arrows in LTR and RTL', async () => {
  const ltr = await fixture<LyraOtpInput>(html` <lr-otp-input label="Code" length="4" value="1234"></lr-otp-input> `);
  ltr.focus();
  await ltr.updateComplete;
  expect(activeIndexOf(ltr)).to.equal(3);
  expect(key(ltr, 'ArrowLeft').defaultPrevented).to.equal(true);
  await ltr.updateComplete;
  expect(activeIndexOf(ltr)).to.equal(2);
  key(ltr, 'ArrowRight');
  key(ltr, 'ArrowRight');
  await ltr.updateComplete;
  expect(activeIndexOf(ltr), 'right edge clamps').to.equal(3);

  const rtl = await fixture<LyraOtpInput>(html`
    <div dir="rtl"><lr-otp-input label="Code" length="4" value="12"></lr-otp-input></div>
  `).then((wrapper) => wrapper.querySelector('lr-otp-input') as LyraOtpInput);
  rtl.focus();
  await rtl.updateComplete;
  expect(activeIndexOf(rtl)).to.equal(2);
  key(rtl, 'ArrowLeft');
  key(rtl, 'ArrowLeft');
  await rtl.updateComplete;
  expect(activeIndexOf(rtl), 'visually-left edge clamps').to.equal(3);
  key(rtl, 'ArrowRight');
  await rtl.updateComplete;
  expect(activeIndexOf(rtl)).to.equal(2);
});

it('clears fixed cells with Backspace and Delete without shifting trailing characters', async () => {
  const el = await fixture<LyraOtpInput>(html` <lr-otp-input label="Code" length="4" value="1234"></lr-otp-input> `);
  const inputs: InputEvent[] = [];
  el.addEventListener('input', (event) => inputs.push(event as InputEvent));
  el.focus();
  key(el, 'ArrowLeft');
  await el.updateComplete;
  expect(activeIndexOf(el)).to.equal(2);

  expect(key(el, 'Backspace').defaultPrevented).to.equal(true);
  await el.updateComplete;
  expect(segmentsOf(el).map((segment) => segment.textContent)).to.deep.equal(['1', '2', '', '4']);
  expect(el.value).to.equal('124');
  expect(activeIndexOf(el)).to.equal(1);
  expect(inputs).to.have.lengthOf(1);
  expect(requiredItem(inputs, 0, 'backspace input event').inputType).to.equal('deleteContentBackward');

  key(el, 'Delete');
  await el.updateComplete;
  expect(segmentsOf(el).map((segment) => segment.textContent)).to.deep.equal(['1', '', '', '4']);
  expect(el.value).to.equal('14');
  expect(activeIndexOf(el)).to.equal(1);
  expect(inputs).to.have.lengthOf(2);
  expect(requiredItem(inputs, 1, 'delete input event').inputType).to.equal('deleteContentForward');

  key(el, 'Backspace');
  await el.updateComplete;
  expect(segmentsOf(el).map((segment) => segment.textContent)).to.deep.equal(['1', '', '', '4']);
  expect(activeIndexOf(el), 'an empty current cell still moves back without clearing another').to.equal(0);
  expect(inputs, 'an empty-cell no-op emits no edit').to.have.lengthOf(2);
});

it('does not emit lr-clear when fixed-cell Backspace clears the last occupied cell', async () => {
  const el = await fixture<LyraOtpInput>(html` <lr-otp-input label="Code" length="1" value="7"></lr-otp-input> `);
  const order: string[] = [];
  el.addEventListener('input', () => order.push('input'));
  el.addEventListener('lr-clear', () => order.push('lr-clear'));
  el.focus();

  expect(key(el, 'Backspace').defaultPrevented).to.equal(true);
  await el.updateComplete;

  expect(el.value).to.equal('');
  expect(segmentsOf(el).map((segment) => segment.textContent)).to.deep.equal(['']);
  expect(activeIndexOf(el)).to.equal(0);
  expect(order, 'editing the field empty is not an explicit clear').to.deep.equal(['input']);
});

it('makes select-all replacement part of fixed-cell keyboard editing', async () => {
  const el = await fixture<LyraOtpInput>(html` <lr-otp-input label="Code" length="4" value="1234"></lr-otp-input> `);
  el.select();

  key(el, '9');
  await el.updateComplete;

  expect(el.value).to.equal('9');
  expect(segmentsOf(el).map((segment) => segment.textContent)).to.deep.equal(['9', '', '', '']);
  expect(activeIndexOf(el)).to.equal(1);
  expect(controlOf(el).selectionStart).to.equal(1);
  expect(controlOf(el).selectionEnd).to.equal(1);
});

it('exposes a silent compact-string selection and range-editing facade', async () => {
  const form = await fixture<HTMLFormElement>(html`
    <form>
      <lr-otp-input
        name="code"
        label="Code"
        length="4"
        type="alphanumeric"
        case="upper"
        required
        value="12AB"
      ></lr-otp-input>
    </form>
  `);
  const el = form.querySelector('lr-otp-input') as LyraOtpInput;
  const facade = el as LyraOtpInput & OtpInputEditingFacade;
  const native = controlOf(el);
  const events: string[] = [];
  for (const type of ['input', 'change', 'lr-clear', 'lr-complete']) {
    el.addEventListener(type, () => events.push(type));
  }

  expect(facade.input === native).to.equal(true);
  facade.setSelectionRange(1, 3, 'forward');
  expect(facade.selectionStart).to.equal(1);
  expect(facade.selectionEnd).to.equal(3);
  expect(facade.selectionDirection).to.equal('forward');

  facade.setRangeText('z-', 1, 3, 'select');
  await el.updateComplete;
  expect(el.value).to.equal('1ZB');
  expect(native.value).to.equal('1ZB');
  expect(segmentsOf(el).map((segment) => segment.textContent)).to.deep.equal(['1', 'Z', 'B', '']);
  expect(facade.selectionStart).to.equal(1);
  expect(facade.selectionEnd).to.equal(2);
  expect(el.validity.tooShort).to.equal(true);
  expect(new FormData(form).get('code')).to.equal('1ZB');

  facade.selectionStart = 1;
  facade.selectionEnd = 2;
  facade.selectionDirection = 'backward';
  facade.setRangeText('99');
  await el.updateComplete;
  expect(el.value).to.equal('199B');
  expect(el.validity.valid).to.equal(true);
  expect(new FormData(form).get('code')).to.equal('199B');
  expect(events).to.deep.equal([]);
});

it('maps a collapsed host selection to the fixed-cell keyboard target', async () => {
  const el = await fixture<LyraOtpInput>(html` <lr-otp-input label="Code" length="4" value="1234"></lr-otp-input> `);
  const facade = el as LyraOtpInput & OtpInputEditingFacade;

  el.focus();
  facade.setSelectionRange(1, 1);
  key(el, '9');
  await el.updateComplete;

  expect(el.value).to.equal('1934');
  expect(segmentsOf(el).map((segment) => segment.textContent)).to.deep.equal(['1', '9', '3', '4']);
  expect(activeIndexOf(el)).to.equal(2);
});

it('synchronizes printable and deletion edits from native Home, End, and pointer-like caret changes', async () => {
  const setNativeCaret = (el: LyraOtpInput, offset: number, eventType: 'click' | 'keyup' | 'select'): void => {
    const native = controlOf(el);
    native.setSelectionRange(offset, offset);
    native.dispatchEvent(eventType === 'keyup'
      ? new KeyboardEvent('keyup', { key: offset === 0 ? 'Home' : 'End', bubbles: true, composed: true })
      : new Event(eventType, { bubbles: true, composed: true }));
  };

  const home = await fixture<LyraOtpInput>(html`<lr-otp-input length="4" value="1234"></lr-otp-input>`);
  home.focus();
  setNativeCaret(home, 0, 'keyup');
  key(home, '9');
  await home.updateComplete;
  expect(home.value).to.equal('9234');

  const end = await fixture<LyraOtpInput>(html`<lr-otp-input length="4" value="1234"></lr-otp-input>`);
  end.focus();
  setNativeCaret(end, 4, 'select');
  key(end, '9');
  await end.updateComplete;
  expect(end.value).to.equal('1239');

  const pointer = await fixture<LyraOtpInput>(html`<lr-otp-input length="4" value="1234"></lr-otp-input>`);
  pointer.focus();
  setNativeCaret(pointer, 1, 'click');
  key(pointer, 'Delete');
  await pointer.updateComplete;
  expect(segmentsOf(pointer).map((segment) => segment.textContent)).to.deep.equal(['1', '', '3', '4']);

  setNativeCaret(pointer, 0, 'select');
  key(pointer, 'Backspace');
  await pointer.updateComplete;
  expect(segmentsOf(pointer).map((segment) => segment.textContent)).to.deep.equal(['', '', '3', '4']);
});

it('makes the selection facade safe before the native input renders', () => {
  const facade = document.createElement('lr-otp-input') as LyraOtpInput & OtpInputEditingFacade;

  expect(facade.input === null).to.equal(true);
  expect(facade.selectionStart).to.equal(null);
  expect(facade.selectionEnd).to.equal(null);
  expect(facade.selectionDirection).to.equal(null);
  expect(() => {
    facade.selectionStart = 0;
    facade.selectionEnd = 0;
    facade.selectionDirection = 'forward';
    facade.select();
    facade.setSelectionRange(0, 0);
    facade.setRangeText('ignored');
  }).to.not.throw();
  expect(facade.value).to.equal('');
});

it('clears a select-all range with either deletion key in one input operation', async () => {
  for (const deletionKey of ['Backspace', 'Delete']) {
    const el = await fixture<LyraOtpInput>(html` <lr-otp-input label="Code" length="4" value="1234"></lr-otp-input> `);
    const inputs: InputEvent[] = [];
    let clears = 0;
    el.addEventListener('input', (event) => inputs.push(event as InputEvent));
    el.addEventListener('lr-clear', () => {
      clears += 1;
    });
    el.select();

    key(el, deletionKey);
    await el.updateComplete;

    expect(el.value, deletionKey).to.equal('');
    expect(
      segmentsOf(el).map((segment) => segment.textContent),
      deletionKey
    ).to.deep.equal(['', '', '', '']);
    expect(inputs, deletionKey).to.have.lengthOf(1);
    expect(requiredItem(inputs, 0, `${deletionKey} input event`).inputType).to.equal(
      deletionKey === 'Backspace' ? 'deleteContentBackward' : 'deleteContentForward'
    );
    expect(clears, deletionKey).to.equal(0);
    expect(activeIndexOf(el), deletionKey).to.equal(0);
    expect(controlOf(el).selectionStart, deletionKey).to.equal(0);
    expect(controlOf(el).selectionEnd, deletionKey).to.equal(0);
  }
});

it('maps a compact native selection range back onto occupied fixed cells', async () => {
  const el = await fixture<LyraOtpInput>(html` <lr-otp-input label="Code" length="4" value="1234"></lr-otp-input> `);
  el.focus();
  key(el, 'ArrowLeft');
  key(el, 'Delete');
  await el.updateComplete;
  expect(segmentsOf(el).map((segment) => segment.textContent)).to.deep.equal(['1', '2', '', '4']);
  expect(controlOf(el).value).to.equal('124');

  controlOf(el).setSelectionRange(1, 3);
  key(el, '9');
  await el.updateComplete;

  expect(el.value).to.equal('19');
  expect(segmentsOf(el).map((segment) => segment.textContent)).to.deep.equal(['1', '9', '', '']);
  expect(activeIndexOf(el)).to.equal(2);
  expect(controlOf(el).selectionStart).to.equal(2);
  expect(controlOf(el).selectionEnd).to.equal(2);
});

it('replaces a fixed cell and advances when typing after a middle deletion', async () => {
  const el = await fixture<LyraOtpInput>(html` <lr-otp-input label="Code" length="4" value="1234"></lr-otp-input> `);
  el.focus();
  key(el, 'ArrowLeft');
  key(el, 'Delete');
  await el.updateComplete;
  expect(segmentsOf(el).map((segment) => segment.textContent)).to.deep.equal(['1', '2', '', '4']);

  key(el, '9');
  await el.updateComplete;
  expect(segmentsOf(el).map((segment) => segment.textContent)).to.deep.equal(['1', '2', '9', '4']);
  expect(el.value).to.equal('1294');
  expect(activeIndexOf(el)).to.equal(3);
});

it('emits one native change when a fixed-cell keyboard edit settles on blur', async () => {
  const wrapper = await fixture<HTMLElement>(html` <div><lr-otp-input label="Code" length="4"></lr-otp-input></div> `);
  const el = wrapper.querySelector('lr-otp-input') as LyraOtpInput;
  const changes: Event[] = [];
  wrapper.addEventListener('change', (event) => changes.push(event));

  el.focus();
  key(el, '1');
  el.blur();

  expect(changes).to.have.lengthOf(1);
  const change = requiredItem(changes, 0, 'settled change event');
  expect(change.target === el).to.equal(true);
  expect(change.bubbles && change.composed).to.equal(true);
  expect(change.cancelable).to.equal(false);
});

it('submits its owning form exactly once on Enter, leaving the keystroke uncancelled', async () => {
  const form = await fixture<HTMLFormElement>(html`
    <form><lr-otp-input name="code" label="Code" length="4" value="1234"></lr-otp-input></form>
  `);
  const el = form.querySelector('lr-otp-input') as LyraOtpInput;
  let submits = 0;
  form.addEventListener('submit', (event) => {
    event.preventDefault();
    submits += 1;
  });

  // The internal input has no form owner, so the keystroke has no default action to cancel here;
  // cancelling it would only suppress unrelated handlers downstream.
  expect(key(el, 'Enter').defaultPrevented).to.equal(false);
  await settleEnterSubmission();
  expect(submits).to.equal(1);
});

it('flushes a pending segment change once before a deferred Enter submission', async () => {
  // A partial code is invalid; bypass validation here to isolate commit/submission ordering.
  const form = await fixture<HTMLFormElement>(html`
    <form novalidate><lr-otp-input name="code" label="Code" length="4"></lr-otp-input><button type="submit">Go</button></form>
  `);
  const el = form.querySelector('lr-otp-input') as LyraOtpInput;
  const order: string[] = [];
  el.addEventListener('change', () => order.push('change'));
  form.addEventListener('submit', (event) => {
    event.preventDefault();
    order.push('submit');
  });
  key(el, '1');
  key(el, 'Enter');
  await settleEnterSubmission();
  expect(order).to.deep.equal(['change', 'submit']);

  key(el, 'Enter');
  await settleEnterSubmission();
  expect(order).to.deep.equal(['change', 'submit', 'submit']);
});

it('never submits on an Enter that commits an IME candidate', async () => {
  const form = await fixture<HTMLFormElement>(html`
    <form><lr-otp-input name="code" label="Code" length="4" value="1234"></lr-otp-input></form>
  `);
  const el = form.querySelector('lr-otp-input') as LyraOtpInput;
  let submits = 0;
  form.addEventListener('submit', (event) => {
    event.preventDefault();
    submits += 1;
  });

  const composing = key(el, 'Enter', { isComposing: true });
  expect(submits, 'Enter commits the highlighted candidate, it does not submit').to.equal(0);
  expect(composing.defaultPrevented, 'and the keystroke is left to the IME').to.equal(false);

  key(el, 'Enter', { keyCode: 229 });
  expect(submits, 'keyCode 229 is the fallback for engines that under-report isComposing').to.equal(0);

  key(el, 'Enter');
  await settleEnterSubmission();
  expect(submits, 'a bare Enter still submits').to.equal(1);
});

it('never submits on a modifier-held Enter', async () => {
  const form = await fixture<HTMLFormElement>(html`
    <form><lr-otp-input name="code" label="Code" length="4" value="1234"></lr-otp-input></form>
  `);
  const el = form.querySelector('lr-otp-input') as LyraOtpInput;
  let submits = 0;
  form.addEventListener('submit', (event) => {
    event.preventDefault();
    submits += 1;
  });

  for (const modifier of ['ctrlKey', 'metaKey', 'altKey', 'shiftKey'] as const) {
    const event = key(el, 'Enter', { [modifier]: true });
    expect(submits, `${modifier}+Enter is an application shortcut, never a submission`).to.equal(0);
    expect(event.defaultPrevented, `${modifier}+Enter stays available to the application`).to.equal(false);
  }

  key(el, 'Enter');
  await settleEnterSubmission();
  expect(submits).to.equal(1);
});

it('leaves an already-vetoed Enter keydown vetoed', async () => {
  const form = await fixture<HTMLFormElement>(html`
    <form><lr-otp-input name="code" label="Code" length="4" value="1234"></lr-otp-input></form>
  `);
  const el = form.querySelector('lr-otp-input') as LyraOtpInput;
  let submits = 0;
  form.addEventListener('submit', (event) => {
    event.preventDefault();
    submits += 1;
  });

  const veto = (event: Event): void => event.preventDefault();
  el.addEventListener('keydown', veto, true);
  key(el, 'Enter');
  el.removeEventListener('keydown', veto, true);
  expect(submits).to.equal(0);

  key(el, 'Enter');
  await settleEnterSubmission();
  expect(submits).to.equal(1);
});

it('does not submit on Enter while readonly', async () => {
  const form = await fixture<HTMLFormElement>(html`
    <form><lr-otp-input name="code" label="Code" length="4" value="1234" readonly></lr-otp-input></form>
  `);
  const el = form.querySelector('lr-otp-input') as LyraOtpInput;
  let submits = 0;
  form.addEventListener('submit', (event) => {
    event.preventDefault();
    submits += 1;
  });

  key(el, 'Enter');
  expect(submits, 'a non-interactive control stays inert, as every sibling control does').to.equal(0);

  el.readonly = false;
  await el.updateComplete;
  key(el, 'Enter');
  await settleEnterSubmission();
  expect(submits).to.equal(1);
});

it("names the form's default (first) submit button as SubmitEvent.submitter and submits nothing while it is disabled", async () => {
  const form = await fixture<HTMLFormElement>(html`
    <form>
      <lr-otp-input name="code" label="Code" length="4" value="1234"></lr-otp-input>
      <button type="submit" id="go" name="action" value="save">Go</button>
      <button type="submit" id="other">Other</button>
    </form>
  `);
  const el = form.querySelector('lr-otp-input') as LyraOtpInput;
  const submitters: string[] = [];
  form.addEventListener('submit', (event) => {
    event.preventDefault();
    submitters.push(((event as SubmitEvent).submitter as HTMLElement | null)?.id ?? '');
  });

  key(el, 'Enter');
  await settleEnterSubmission();
  expect(submitters, 'the default button carries its own name/value into the submission').to.deep.equal(['go']);
  form.querySelector<HTMLButtonElement>('#go')!.disabled = true;
  key(el, 'Enter');
  await settleEnterSubmission();
  expect(submitters, 'a disabled default button blocks Enter rather than handing it to the next button').to
    .deep.equal(['go']);
});

it('activates an lr-button submitter, which requestSubmit() itself would reject', async () => {
  const form = await fixture<HTMLFormElement>(html`
    <form>
      <lr-otp-input name="code" label="Code" length="4" value="1234"></lr-otp-input>
      <lr-button id="go" type="submit" name="action" value="save">Go</lr-button>
    </form>
  `);
  const el = form.querySelector('lr-otp-input') as LyraOtpInput;
  let submits = 0;
  let submitterName = '';
  form.addEventListener('submit', (event) => {
    event.preventDefault();
    submits += 1;
    // lr-button routes its own submission through a transient named native submitter, so the name
    // proves the button was activated rather than the form being submitted behind it.
    submitterName = ((event as SubmitEvent).submitter as HTMLButtonElement | null)?.name ?? '';
  });

  key(el, 'Enter');
  await settleEnterSubmission();
  expect(submits).to.equal(1);
  expect(submitterName, 'the lr-button was the submitter').to.equal('action');
});

it('autosubmits through the resolved default button rather than behind it', async () => {
  const form = await fixture<HTMLFormElement>(html`
    <form>
      <lr-otp-input name="code" label="Code" length="3" autosubmit></lr-otp-input>
      <button type="submit" id="go">Go</button>
    </form>
  `);
  const el = form.querySelector('lr-otp-input') as LyraOtpInput;
  let submitterId = '';
  form.addEventListener('submit', (event) => {
    event.preventDefault();
    submitterId = ((event as SubmitEvent).submitter as HTMLElement | null)?.id ?? '';
  });

  await type(el, '123');
  await aTimeout(0);
  expect(submitterId).to.equal('go');
});

it('does not autosubmit through a later submit button while the default button is disabled', async () => {
  const form = await fixture<HTMLFormElement>(html`
    <form>
      <lr-otp-input name="code" label="Code" length="3" autosubmit></lr-otp-input>
      <button type="submit" id="save" disabled>Save</button>
      <button type="submit" id="delete" formaction="/delete">Delete</button>
    </form>
  `);
  const el = form.querySelector('lr-otp-input') as LyraOtpInput;
  const submitters: string[] = [];
  form.addEventListener('submit', (event) => {
    event.preventDefault();
    submitters.push(((event as SubmitEvent).submitter as HTMLElement | null)?.id ?? '');
  });

  await type(el, '123');
  await aTimeout(0);
  expect(submitters, 'a disabled default button blocks the submission').to.deep.equal([]);
});

it('does not autosubmit a form without a submit button that holds another blocking field', async () => {
  const form = await fixture<HTMLFormElement>(html`
    <form>
      <input name="email" />
      <lr-otp-input name="code" label="Code" length="2" autosubmit></lr-otp-input>
    </form>
  `);
  const el = form.querySelector('lr-otp-input') as LyraOtpInput;
  let submits = 0;
  form.addEventListener('submit', (event) => {
    event.preventDefault();
    submits += 1;
  });

  await type(el, '12');
  await aTimeout(0);
  expect(submits, 'the platform implicit-submission rule for button-less forms').to.equal(0);
});

it('passes a foreign native autosubmit button to requestSubmit instead of clicking it', async () => {
  const iframe = document.createElement('iframe');
  document.body.append(iframe);
  const frameDocument = iframe.contentDocument!;
  const form = await fixture<HTMLFormElement>(html`
    <form><lr-otp-input name="code" label="Code" length="1" autosubmit></lr-otp-input></form>
  `);
  const button = frameDocument.createElement('button');
  button.type = 'submit';
  form.append(button);
  const el = form.querySelector('lr-otp-input') as LyraOtpInput;
  const requested: Array<HTMLElement | undefined> = [];
  let clicks = 0;
  form.requestSubmit = ((submitter?: HTMLElement) => requested.push(submitter)) as typeof form.requestSubmit;
  button.click = (() => {
    clicks += 1;
  }) as typeof button.click;

  try {
    expect(button instanceof HTMLButtonElement, 'the submitter is genuinely foreign').to.be.false;
    const control = controlOf(el);
    control.value = '7';
    control.dispatchEvent(
      new InputEvent('input', {
        bubbles: true,
        composed: true,
        data: '7',
        inputType: 'insertText',
      })
    );
    await aTimeout(0);

    expect(requested.length).to.equal(1);
    expect(requested[0] === button).to.be.true;
    expect(clicks, 'native submitters do not take the FACE activation branch').to.equal(0);
  } finally {
    iframe.remove();
  }
});

it('lets a listener that vetoes lr-complete asynchronously suppress the autosubmission', async () => {
  const form = await fixture<HTMLFormElement>(html`
    <form><lr-otp-input name="code" label="Code" length="3" autosubmit></lr-otp-input></form>
  `);
  const el = form.querySelector('lr-otp-input') as LyraOtpInput;
  let submits = 0;
  form.addEventListener('submit', (event) => {
    event.preventDefault();
    submits += 1;
  });
  // The veto point is real, so it has to survive one await — a listener that checks the code
  // before letting the form go cannot decide synchronously.
  el.addEventListener(
    'lr-complete',
    async (event) => {
      await Promise.resolve();
      event.preventDefault();
    },
    { once: true }
  );

  await type(el, '123');
  await aTimeout(0);
  expect(submits).to.equal(0);
});

it('fills an empty field from a full sanitized paste with one input and one completion', async () => {
  const el = await fixture<LyraOtpInput>(html` <lr-otp-input label="Code" length="4"></lr-otp-input> `);
  const inputs: InputEvent[] = [];
  const completions: CustomEvent<{ value: string }>[] = [];
  el.addEventListener('input', (event) => inputs.push(event as InputEvent));
  el.addEventListener('lr-complete', (event) => completions.push(event as CustomEvent<{ value: string }>));

  const event = paste(el, 'ABC-1234');
  await el.updateComplete;

  expect(event.defaultPrevented).to.equal(true);
  expect(el.value).to.equal('1234');
  expect(segmentsOf(el).map((segment) => segment.textContent)).to.deep.equal(['1', '2', '3', '4']);
  expect(inputs).to.have.lengthOf(1);
  expect(requiredItem(inputs, 0, 'paste input event').inputType).to.equal('insertFromPaste');
  expect(completions).to.have.lengthOf(1);
  expect(requiredItem(completions, 0, 'completion event').detail.value).to.equal('1234');
});

it('emits completion and autosubmits only on an incomplete-to-complete transition', async () => {
  const form = await fixture<HTMLFormElement>(html`
    <form><lr-otp-input name="code" label="Code" length="4" autosubmit></lr-otp-input></form>
  `);
  const el = form.querySelector('lr-otp-input') as LyraOtpInput;
  let completions = 0;
  let submits = 0;
  el.addEventListener('lr-complete', () => {
    completions += 1;
  });
  form.addEventListener('submit', (event) => {
    event.preventDefault();
    submits += 1;
  });

  await type(el, '1234');
  await aTimeout(0);
  expect(completions).to.equal(1);
  expect(submits).to.equal(1);

  el.focus();
  key(el, 'ArrowLeft');
  key(el, '9');
  await el.updateComplete;
  await aTimeout(0);
  expect(el.value).to.equal('1294');
  expect(completions, 'a replacement kept the field complete').to.equal(1);
  expect(submits).to.equal(1);

  key(el, 'Delete');
  key(el, '8');
  await el.updateComplete;
  await aTimeout(0);
  expect(completions, 'refilling a cleared cell completes again').to.equal(2);
  expect(submits).to.equal(2);
});

it('sanitizes a direct value assignment synchronously for the IDL and FormData without events', async () => {
  const form = await fixture<HTMLFormElement>(html`
    <form><lr-otp-input name="code" label="Code" length="4"></lr-otp-input></form>
  `);
  const el = form.querySelector('lr-otp-input') as LyraOtpInput;
  const events: string[] = [];
  el.addEventListener('input', () => events.push('input'));
  el.addEventListener('change', () => events.push('change'));
  el.addEventListener('lr-complete', () => events.push('lr-complete'));

  el.value = 'a1b2c345';

  expect(el.value).to.equal('1234');
  expect(new FormData(form).get('code')).to.equal('1234');
  expect(events).to.deep.equal([]);
});

it('sanitizes a pristine declarative default while preserving dirty/default reset semantics', async () => {
  const form = await fixture<HTMLFormElement>(html`
    <form>
      <lr-otp-input name="code" label="Code" length="4" value="a1b2c345"></lr-otp-input>
    </form>
  `);
  const el = form.querySelector('lr-otp-input') as LyraOtpInput;
  expect(el.value).to.equal('1234');
  expect(new FormData(form).get('code')).to.equal('1234');

  await type(el, '9876');
  el.setAttribute('value', 'x5y6z789');
  await el.updateComplete;
  expect(el.value, 'a dirty live value is not overwritten by a changed default').to.equal('9876');

  form.reset();
  await el.updateComplete;
  expect(el.value, 'reset restores the sanitized current default').to.equal('5678');
  expect(controlOf(el).value).to.equal('5678');
});

it('sanitizes a defaultValue assignment into the live value while the control is pristine', async () => {
  const el = await fixture<LyraOtpInput>(html` <lr-otp-input label="Code" length="4"></lr-otp-input> `);

  el.defaultValue = 'a1b2c345';

  expect(el.defaultValue).to.equal('a1b2c345');
  expect(el.value).to.equal('1234');
  await el.updateComplete;
  expect(controlOf(el).value).to.equal('1234');
});

it('emits lr-complete on an incomplete-to-complete input transition', async () => {
  const el = await fixture<LyraOtpInput>(html`<lr-otp-input label="Code" length="3"></lr-otp-input>`);
  const complete = oneEvent(el, 'lr-complete');
  await type(el, '123');
  const event = await complete;
  expect(event.detail.value).to.equal('123');
  expect(event.cancelable).to.be.true;
  expect(event.bubbles && event.composed).to.be.true;
});

it('clear() empties the value with input, change, then lr-clear, and leaves focus alone', async () => {
  const el = await fixture<LyraOtpInput>(html` <lr-otp-input label="Code" length="4" value="1234"></lr-otp-input> `);
  const order: string[] = [];
  let clearEvent: Event | undefined;
  for (const type of ['input', 'change', 'lr-clear']) {
    el.addEventListener(type, (event) => {
      order.push(type);
      if (type === 'lr-clear') clearEvent = event;
    });
  }
  el.clear();
  await el.updateComplete;
  expect(el.value).to.equal('');
  expect(controlOf(el).value).to.equal('');
  expect(order).to.deep.equal(['input', 'change', 'lr-clear']);
  expect(el.shadowRoot!.activeElement === null, 'focus is not moved into the field').to.equal(true);
  expect(clearEvent!.bubbles && clearEvent!.composed).to.be.true;
  expect(clearEvent!.cancelable).to.be.false;
  el.clear();
  expect(order, 'a blank field has nothing to clear').to.have.lengthOf(3);
});

for (const reentrant of [false, true]) {
  for (const action of ['clear', 'restore'] as const) {
    it(`retires an uncommitted key edit on ${action} ${reentrant ? 'from the input listener' : 'before blur'}`, async () => {
      const el = await fixture<LyraOtpInput>(html`<lr-otp-input label="Code"></lr-otp-input>`);
      await focusByKeyboard(controlOf(el));
      let nativeChanges = 0;
      const changes: string[] = [];
      el.addEventListener('change', () => { nativeChanges++; });
      el.addEventListener('lr-change', event => changes.push(event.detail.value));
      const replace = () => {
        if (action === 'clear') el.clear();
        else el.formStateRestoreCallback('456', 'restore');
      };

      if (reentrant) el.addEventListener('lr-input', replace, { once: true });
      key(el, '1');
      if (!reentrant) replace();
      await el.updateComplete;
      controlOf(el).blur();
      expect(el.value).to.equal(action === 'clear' ? '' : '456');
      expect(changes).to.deep.equal(action === 'clear' ? [''] : []);
      expect(nativeChanges).to.equal(changes.length);

      await focusByKeyboard(controlOf(el));
      el.setSelectionRange(el.value.length, el.value.length);
      key(el, '7');
      controlOf(el).blur();
      expect(changes.at(-1)).to.equal(action === 'clear' ? '7' : '4567');
      expect(nativeChanges).to.equal(action === 'clear' ? 2 : 1);
    });
  }
}

it('does not emit lr-clear when user editing clears the last entered character', async () => {
  const el = await fixture<LyraOtpInput>(html`<lr-otp-input label="Code"></lr-otp-input>`);
  await type(el, '1');
  let clears = 0;
  el.addEventListener('lr-clear', () => clears++);
  await type(el, '');
  expect(el.value).to.equal('');
  expect(clears).to.equal(0);
});

it('autosubmits only after the cancelable completion event and honors preventDefault()', async () => {
  const form = await fixture<HTMLFormElement>(html`
    <form>
      <lr-otp-input name="code" label="Code" length="3" autosubmit></lr-otp-input>
    </form>
  `);
  const el = form.querySelector('lr-otp-input') as LyraOtpInput;
  const order: string[] = [];
  el.addEventListener('lr-complete', () => order.push('complete'));
  form.addEventListener('submit', (event) => {
    event.preventDefault();
    order.push('submit');
  });

  await type(el, '123');
  await aTimeout(0);
  expect(order).to.deep.equal(['complete', 'submit']);

  el.clear();
  order.length = 0;
  el.addEventListener('lr-complete', (event) => event.preventDefault(), { once: true });
  await type(el, '456');
  await aTimeout(0);
  expect(order).to.deep.equal(['complete']);
});

it('does not let one completion task submit a synchronously replaced full code', async () => {
  const form = await fixture<HTMLFormElement>(html`
    <form>
      <lr-otp-input name="code" label="Code" length="3" autosubmit></lr-otp-input>
    </form>
  `);
  const el = form.querySelector('lr-otp-input') as LyraOtpInput;
  const submittedCodes: string[] = [];
  form.addEventListener('submit', (event) => {
    event.preventDefault();
    submittedCodes.push(String(new FormData(form).get('code')));
  });
  el.addEventListener('lr-complete', () => {
    el.value = '456';
  }, { once: true });

  await type(el, '123');
  await aTimeout(0);

  expect(el.value).to.equal('456');
  expect(submittedCodes).to.deep.equal([]);
});

it('retires a queued autosubmit across default, reset, and state-restore mutations', async () => {
  const cases: Array<{
    name: string;
    mutate(el: LyraOtpInput, form: HTMLFormElement): void;
  }> = [
    { name: 'default write', mutate: (el) => { el.defaultValue = '456'; } },
    {
      name: 'form reset',
      mutate: (el, form) => {
        el.defaultValue = '456';
        form.reset();
      },
    },
    { name: 'state restore', mutate: (el) => { el.formStateRestoreCallback('456', 'restore'); } },
  ];

  for (const testCase of cases) {
    const form = await fixture<HTMLFormElement>(html`
      <form>
        <lr-otp-input name="code" label="Code" length="3" autosubmit></lr-otp-input>
      </form>
    `);
    const el = form.querySelector('lr-otp-input') as LyraOtpInput;
    let submits = 0;
    form.addEventListener('submit', (event) => {
      event.preventDefault();
      submits += 1;
    });
    el.addEventListener('lr-complete', () => testCase.mutate(el, form), { once: true });

    await type(el, '123');
    await aTimeout(0);

    expect(submits, testCase.name).to.equal(0);
  }
});

it('does not submit on completion while autosubmit is unset', async () => {
  const form = await fixture<HTMLFormElement>(html`
    <form><lr-otp-input name="code" label="Code" length="3"></lr-otp-input></form>
  `);
  const el = form.querySelector('lr-otp-input') as LyraOtpInput;
  let submits = 0;
  form.addEventListener('submit', (event) => {
    event.preventDefault();
    submits += 1;
  });
  await type(el, '123');
  await aTimeout(0);
  expect(submits).to.equal(0);
});

it('relays exactly one non-composing native InputEvent with its editing payload from the real input', async () => {
  const wrapper = await fixture<HTMLElement>(html` <div><lr-otp-input label="Code" length="4"></lr-otp-input></div> `);
  const el = wrapper.querySelector('lr-otp-input') as LyraOtpInput;
  const control = controlOf(el);
  const events: InputEvent[] = [];
  wrapper.addEventListener('input', (event) => events.push(event as InputEvent));

  control.value = '7';
  control.dispatchEvent(
    new InputEvent('input', {
      bubbles: true,
      composed: true,
      data: '7',
      inputType: 'insertText',
      isComposing: false,
    })
  );

  expect(events).to.have.lengthOf(1);
  const event = requiredItem(events, 0, 'relayed input event');
  expect(event instanceof InputEvent).to.be.true;
  expect(event.target === el && event.bubbles && event.composed).to.be.true;
  expect(event.data).to.equal('7');
  expect(event.inputType).to.equal('insertText');
  expect(event.isComposing).to.be.false;
});

it('relays exactly one host-target native non-cancelable change event', async () => {
  const wrapper = await fixture<HTMLElement>(html` <div><lr-otp-input label="Code" length="4"></lr-otp-input></div> `);
  const el = wrapper.querySelector('lr-otp-input') as LyraOtpInput;
  const events: Event[] = [];
  wrapper.addEventListener('change', (event) => events.push(event));

  controlOf(el).dispatchEvent(new Event('change', { bubbles: true, composed: true }));

  expect(events).to.have.lengthOf(1);
  const event = requiredItem(events, 0, 'relayed change event');
  expect(event instanceof Event).to.be.true;
  expect(event.target === el).to.equal(true);
  expect(event.bubbles && event.composed).to.be.true;
  expect(event.cancelable).to.be.false;
});

it('does not emit lr-complete while the code is short', async () => {
  const el = await fixture<LyraOtpInput>(html`<lr-otp-input label="Code" length="3"></lr-otp-input>`);
  let fired = false;
  el.addEventListener('lr-complete', () => {
    fired = true;
  });
  await type(el, '12');
  expect(fired).to.equal(false);
});

it('submits its value through an ancestor form under its name', async () => {
  const form = await fixture<HTMLFormElement>(html`
    <form><lr-otp-input name="code" label="Code" length="4"></lr-otp-input></form>
  `);
  const el = form.querySelector('lr-otp-input') as LyraOtpInput;
  await type(el, '1234');
  expect(new FormData(form).get('code')).to.equal('1234');
});

it('reports a partial code as invalid and a full one as valid', async () => {
  const el = await fixture<LyraOtpInput>(html`<lr-otp-input label="Code" length="4"></lr-otp-input>`);
  await type(el, '12');
  expect(el.validity.valid).to.equal(false);
  await type(el, '1234');
  expect(el.validity.valid).to.equal(true);
});

it('reports valueMissing only when required and empty', async () => {
  const el = await fixture<LyraOtpInput>(html`<lr-otp-input label="Code" length="4" required></lr-otp-input>`);
  expect(el.validity.valueMissing).to.equal(true);
  await type(el, '1234');
  expect(el.validity.valid).to.equal(true);
});

it('restores the attribute value on form reset', async () => {
  const form = await fixture<HTMLFormElement>(html`
    <form><lr-otp-input name="code" label="Code" length="4" value="1111"></lr-otp-input></form>
  `);
  const el = form.querySelector('lr-otp-input') as LyraOtpInput;
  await type(el, '2222');
  expect(el.value).to.equal('2222');
  form.reset();
  await el.updateComplete;
  expect(el.value).to.equal('1111');
});

it('returns intrinsic invalid rendering to pristine on form reset', async () => {
  const form = await fixture<HTMLFormElement>(html`
    <form><lr-otp-input name="code" label="Code" length="4" required></lr-otp-input></form>
  `);
  const el = form.querySelector('lr-otp-input') as LyraOtpInput;
  await type(el, '1');
  expect(controlOf(el).getAttribute('aria-invalid')).to.equal('true');
  expect(segmentsOf(el).some((segment) => segment.getAttribute('part')!.split(/\s+/).includes('invalid'))).to.equal(
    true
  );

  form.reset();
  await el.updateComplete;

  expect(el.value).to.equal('');
  expect(el.validity.valueMissing).to.equal(true);
  expect(controlOf(el).getAttribute('aria-invalid')).to.equal('false');
  expect(segmentsOf(el).some((segment) => segment.getAttribute('part')!.split(/\s+/).includes('invalid'))).to.equal(
    false
  );
});

it('sanitizes browser-restored state without emitting editing events', async () => {
  const el = await fixture<LyraOtpInput>(html` <lr-otp-input label="Code" length="4"></lr-otp-input> `);
  const events: string[] = [];
  el.addEventListener('input', () => events.push('input'));
  el.addEventListener('change', () => events.push('change'));

  el.formStateRestoreCallback('a1b2c345', 'restore');

  expect(el.value).to.equal('1234');
  expect(events).to.deep.equal([]);
});

it('masks the displayed characters without changing the value', async () => {
  const el = await fixture<LyraOtpInput>(html`<lr-otp-input label="PIN" length="4" mask></lr-otp-input>`);
  await type(el, '1234');
  expect(el.value).to.equal('1234');
  const filled = segmentsOf(el);
  const first = requiredItem(filled, 0, 'first filled segment');
  expect(first.textContent).to.equal('');
  expect(first.getAttribute('part')!.split(/\s+/)).to.include('masked');
});

it('renders the mask glyph in empty segments when with-mask is set on its own', async () => {
  const el = await fixture<LyraOtpInput>(html`<lr-otp-input label="PIN" length="4" with-mask></lr-otp-input>`);
  const first = segmentOf(el);
  expect(first.getAttribute('part')!.split(/\s+/)).to.include('placeholder-mask');
  // Rendered result, not stylesheet text: an empty segment must actually paint the glyph, so the
  // field reads as a fixed-length code before any entry.
  expect(maskGlyphOf(first), 'empty segment under with-mask').to.equal('•');
  // The real value stays empty -- the glyph is generated content on an aria-hidden box, so it
  // can never be read back as part of the field's value.
  expect(el.value).to.equal('');
  expect(first.textContent).to.equal('');
  expect(controlOf(el).value).to.equal('');
  await expect(el).to.be.accessible();
});

it('keeps entered characters visible when with-mask is set without mask', async () => {
  const el = await fixture<LyraOtpInput>(html`<lr-otp-input label="PIN" length="4" with-mask></lr-otp-input>`);
  await type(el, '12');
  const segments = segmentsOf(el);
  const first = requiredItem(segments, 0, 'first visible segment');
  const third = requiredItem(segments, 2, 'third visible segment');
  expect(first.textContent).to.equal('1');
  expect(maskGlyphOf(first), 'filled segment').to.equal('');
  expect(maskGlyphOf(third), 'empty segment').to.equal('•');
});

it('keeps empty segments blank when with-mask is not set', async () => {
  const el = await fixture<LyraOtpInput>(html`<lr-otp-input label="PIN" length="4" mask></lr-otp-input>`);
  const first = segmentOf(el);
  expect(first.getAttribute('part')!.split(/\s+/)).to.not.include('placeholder-mask');
  expect(maskGlyphOf(first), 'empty segment without with-mask').to.equal('');
});

it('paints the mask glyph on filled segments too', async () => {
  const el = await fixture<LyraOtpInput>(html`<lr-otp-input label="PIN" length="4" mask with-mask></lr-otp-input>`);
  await type(el, '12');
  const segments = segmentsOf(el);
  expect(maskGlyphOf(requiredItem(segments, 0, 'first masked segment')), 'filled segment').to.equal('•');
  expect(maskGlyphOf(requiredItem(segments, 2, 'third masked segment')), 'still-empty segment').to.equal('•');
});

it('honours a custom mask glyph on both filled and empty segments', async () => {
  const el = await fixture<LyraOtpInput>(html`
    <lr-otp-input label="PIN" length="4" mask with-mask style="--lr-otp-input-mask-char: '*'"></lr-otp-input>
  `);
  await type(el, '1');
  const segments = segmentsOf(el);
  expect(maskGlyphOf(requiredItem(segments, 0, 'first custom-mask segment')), 'filled segment').to.equal('*');
  expect(maskGlyphOf(requiredItem(segments, 1, 'second custom-mask segment')), 'empty segment').to.equal('*');
});

it('dims the segments and disables the control inside a disabled fieldset', async () => {
  const form = await fixture<HTMLFormElement>(html`
    <form>
      <fieldset disabled><lr-otp-input name="code" label="Code" length="4"></lr-otp-input></fieldset>
    </form>
  `);
  const el = form.querySelector('lr-otp-input') as LyraOtpInput;
  await el.updateComplete;
  // A fieldset never mutates the control's own `disabled`, exactly like a native <input>.
  expect(el.disabled, 'own disabled property').to.equal(false);
  expect(el.effectiveDisabled, 'effective disabled state').to.equal(true);
  expect(controlOf(el).disabled, 'the real input').to.equal(true);
  let delegatedCalls = 0;
  controlOf(el).click = () => {
    delegatedCalls += 1;
  };
  controlOf(el).focus = () => {
    delegatedCalls += 1;
  };
  el.click();
  el.focus();
  expect(delegatedCalls, 'fieldset disablement gates host click/focus delegation').to.equal(0);
  const first = segmentOf(el);
  expect(Number(getComputedStyle(first).opacity), 'segment opacity').to.be.lessThan(1);
  expect(getComputedStyle(controlOf(el)).cursor, 'control cursor').to.equal('not-allowed');
});

it('dims the segments for its own disabled attribute too', async () => {
  const el = await fixture<LyraOtpInput>(html`<lr-otp-input label="Code" length="4" disabled></lr-otp-input>`);
  expect(controlOf(el).disabled).to.equal(true);
  expect(Number(getComputedStyle(segmentOf(el)).opacity), 'segment opacity').to.be.lessThan(1);
  expect(getComputedStyle(controlOf(el)).cursor, 'control cursor').to.equal('not-allowed');
});

it('marks the next segment active only while focused', async () => {
  const el = await fixture<LyraOtpInput>(html`<lr-otp-input label="Code" length="4"></lr-otp-input>`);
  await type(el, '12');
  expect(segmentsOf(el).some((s) => s.getAttribute('part')!.includes('active'))).to.equal(false);
  controlOf(el).focus();
  await el.updateComplete;
  const active = segmentsOf(el).findIndex((s) => s.getAttribute('part')!.includes('active'));
  expect(active).to.equal(2);
});

it('shows a visible focus indicator while readonly', async () => {
  const el = await fixture<LyraOtpInput>(html`
    <lr-otp-input data-lr-theme-scope readonly value="1234" label="Code" style="--lr-transition-fast: 0s"></lr-otp-input>
  `);
  const segments = segmentsOf(el);
  for (const segment of segments) segment.style.transition = 'none';
  const unfocusedShadows = segments.map((segment) => getComputedStyle(segment).boxShadow);

  el.focus();
  await waitUntil(
    () => el.shadowRoot!.activeElement === controlOf(el),
    'the readonly native control did not receive focus',
  );
  await waitUntil(() => activeIndexOf(el) >= 0, 'no visible segment reflected readonly focus');

  const activeIndex = activeIndexOf(el);
  const activeSegment = requiredItem(segments, activeIndex, 'active readonly segment');
  const activeStyle = getComputedStyle(activeSegment);
  expect(activeStyle.boxShadow).to.not.equal(unfocusedShadows[activeIndex]);
  expect(activeStyle.boxShadow).to.not.equal('none');
});

it('relays one native focus/blur pair from the real input, and never lr-focus/lr-blur', async () => {
  const wrapper = await fixture<HTMLElement>(html` <div><lr-otp-input label="Code" length="4"></lr-otp-input></div> `);
  const el = wrapper.querySelector('lr-otp-input') as LyraOtpInput;
  const nativeEvents: FocusEvent[] = [];
  const aliases: string[] = [];
  wrapper.addEventListener('focus', (event) => nativeEvents.push(event as FocusEvent));
  wrapper.addEventListener('blur', (event) => nativeEvents.push(event as FocusEvent));
  wrapper.addEventListener('lr-focus', () => aliases.push('lr-focus'));
  wrapper.addEventListener('lr-blur', () => aliases.push('lr-blur'));

  el.focus();
  el.blur();

  assertNativeFocusBlurPair(el, nativeEvents, aliases);
});

it('does not mark touched from a blur caused by the control itself becoming disabled', async () => {
  // Disabling a focused native control blurs it as plain platform
  // behaviour, not a real user interaction — that forced blur must not flip `touched`.
  const el = await fixture<LyraOtpInput>(html`<lr-otp-input label="Code" length="4"></lr-otp-input>`);
  controlOf(el).focus();
  await el.updateComplete;
  expect(el.shadowRoot!.activeElement === controlOf(el), 'precondition: the real input is focused').to.equal(true);

  el.disabled = true;
  await el.updateComplete;

  expect(
    (el as unknown as { touched: boolean }).touched,
    'a platform-forced blur from becoming disabled must not count as user interaction'
  ).to.equal(false);
});

it('still marks touched from a real blur while enabled', async () => {
  const el = await fixture<LyraOtpInput>(html`<lr-otp-input label="Code" length="4"></lr-otp-input>`);
  controlOf(el).focus();
  await el.updateComplete;

  controlOf(el).blur();
  await el.updateComplete;

  expect((el as unknown as { touched: boolean }).touched).to.equal(true);
});

it('select() forwards to the real input and selects the complete code', async () => {
  const el = await fixture<LyraOtpInput>(html` <lr-otp-input label="Code" length="4" value="1234"></lr-otp-input> `);
  el.select();
  expect(controlOf(el).selectionStart).to.equal(0);
  expect(controlOf(el).selectionEnd).to.equal(4);
});

it('exposes form-control part aliases and paints the required marker on a populated label', async () => {
  const el = await fixture<LyraOtpInput>(html` <lr-otp-input label="Code" required></lr-otp-input> `);
  const base = partOf(el, 'base');
  const label = partOf(el, 'label');
  expect(base.getAttribute('part')!.split(/\s+/)).to.include.members(['base', 'form-control']);
  expect(label.getAttribute('part')!.split(/\s+/)).to.include.members(['label', 'form-control-label']);
  expect(getComputedStyle(label, '::after').content).to.contain('*');
});

it('renders label, hint and error text before their slotted content, like every sibling field', async () => {
  const el = await fixture<LyraOtpInput>(html`
    <lr-otp-input label="Attribute label" hint="Attribute hint" error-text="Attribute error">
      <span slot="label">Slot label</span>
      <span slot="hint">Slot hint</span>
      <span slot="error">Slot error</span>
    </lr-otp-input>
  `);
  await aTimeout(0);
  await el.updateComplete;

  for (const [name, text] of [['label', 'Attribute label'], ['hint', 'Attribute hint'], ['error', 'Attribute error']]) {
    const part = partOf(el, name!);
    const slot = part.querySelector('slot') as HTMLSlotElement;
    expect(part.textContent!.trim(), `${name} text`).to.equal(text);
    expect(slot.hidden, `${name} slot is rendered too`).to.equal(false);
    expect(requiredItem(slot.assignedElements(), 0, `assigned ${name} element`).textContent).to.equal(`Slot ${name}`);
  }
  const label = partOf(el, 'label');
  expect(controlOf(el).getAttribute('aria-labelledby')).to.equal(label.id);
  expect(controlOf(el).getAttribute('aria-describedby')!.split(/\s+/)).to.deep.equal([
    partOf(el, 'error').id,
    partOf(el, 'hint').id,
  ]);
  expect(controlOf(el).getAttribute('aria-invalid')).to.equal('true');
  await expect(el).to.be.accessible();
});

it('uses populated label, hint, and error slots as the accessible chrome when attributes are empty', async () => {
  const el = await fixture<LyraOtpInput>(html`
    <lr-otp-input>
      <span slot="label">Slot label</span>
      <span slot="hint">Slot hint</span>
      <span slot="error">Slot error</span>
    </lr-otp-input>
  `);
  await aTimeout(0);
  await el.updateComplete;

  for (const name of ['label', 'hint', 'error']) {
    const part = partOf(el, name);
    const slot = part.querySelector('slot') as HTMLSlotElement;
    expect(slot.hidden, `${name} slot is rendered`).to.equal(false);
    expect(requiredItem(slot.assignedElements(), 0, `assigned ${name} element`).textContent).to.equal(`Slot ${name}`);
  }
  expect(controlOf(el).hasAttribute('aria-label')).to.equal(false);
  expect(controlOf(el).getAttribute('aria-labelledby')).to.equal(partOf(el, 'label').id);
  expect(controlOf(el).getAttribute('aria-invalid')).to.equal('true');
  await expect(el).to.be.accessible();
});

it('renders explicit errorText and its ARIA state immediately without faking intrinsic interaction', async () => {
  const el = await fixture<LyraOtpInput>(html`
    <lr-otp-input label="Code" error-text="That code is unavailable."></lr-otp-input>
  `);
  const error = partOf(el, 'error');
  expect(error.hidden).to.equal(false);
  expect(error.textContent!.trim()).to.equal('That code is unavailable.');
  expect(controlOf(el).getAttribute('aria-describedby')!.split(/\s+/)).to.include(error.id);
  expect(controlOf(el).getAttribute('aria-invalid')).to.equal('true');
  expect(segmentsOf(el).some((segment) => segment.getAttribute('part')!.split(/\s+/).includes('invalid'))).to.equal(
    false
  );
});

it('renders the English fallback label with no locale registered', async () => {
  const el = await fixture<LyraOtpInput>(html`<lr-otp-input></lr-otp-input>`);
  expect(controlOf(el).getAttribute('aria-label')).to.equal('Verification code');
});

it('lets a strings override reach the DOM', async () => {
  const el = await fixture<LyraOtpInput>(html`<lr-otp-input></lr-otp-input>`);
  el.strings = { otpInputLabel: 'Code de vérification' };
  await el.updateComplete;
  expect(controlOf(el).getAttribute('aria-label')).to.equal('Code de vérification');
});

it('prefers a host aria-label over the computed name', async () => {
  const el = await fixture<LyraOtpInput>(html`<lr-otp-input label="Code" aria-label="Two-factor code"></lr-otp-input>`);
  expect(controlOf(el).getAttribute('aria-label')).to.equal('Two-factor code');
});

it('is not editable while readonly but still submits', async () => {
  const form = await fixture<HTMLFormElement>(html`
    <form><lr-otp-input name="code" label="Code" length="4" value="4321" readonly></lr-otp-input></form>
  `);
  const el = form.querySelector('lr-otp-input') as LyraOtpInput;
  expect(controlOf(el).readOnly).to.equal(true);
  expect(new FormData(form).get('code')).to.equal('4321');
});

it('suspends intrinsic required/completeness validity while readonly and restores it when editable', async () => {
  const el = await fixture<LyraOtpInput>(html` <lr-otp-input label="Code" length="4" required></lr-otp-input> `);
  await type(el, '12');
  expect(el.validity.tooShort).to.equal(true);

  el.readonly = true;
  await el.updateComplete;
  expect(el.validity.valid).to.equal(true);

  el.readonly = false;
  await el.updateComplete;
  expect(el.validity.tooShort).to.equal(true);

  el.value = '';
  el.readonly = true;
  await el.updateComplete;
  expect(el.validity.valid).to.equal(true);
  el.readonly = false;
  await el.updateComplete;
  expect(el.validity.valueMissing).to.equal(true);
});

it('exposes the real input and validation target as public readonly views', async () => {
  const disconnected = document.createElement('lr-otp-input') as LyraOtpInput;
  expect(disconnected.input === null).to.equal(true);
  expect(disconnected.validationTarget === null).to.equal(true);

  const el = await fixture<LyraOtpInput>(html`<lr-otp-input label="Code"></lr-otp-input>`);
  expect(el.input === controlOf(el)).to.equal(true);
  expect(el.validationTarget === controlOf(el)).to.equal(true);
});

describe('lr-otp-input custom validity', () => {
  it('raises and clears a consumer-supplied error', async () => {
    const el = await fixture<LyraOtpInput>(html`<lr-otp-input label="Code" length="4"></lr-otp-input>`);
    await type(el, '1234');
    expect(el.validity.valid).to.equal(true);

    el.setCustomValidity('That code has expired.');
    expect(el.validity.customError, 'customError').to.equal(true);
    expect(el.validationMessage).to.equal('That code has expired.');
    expect(el.checkValidity()).to.equal(false);

    el.setCustomValidity('');
    expect(el.validity.valid, 'cleared').to.equal(true);
  });

  it('keeps the custom error across the intrinsic recomputation every keystroke runs', async () => {
    const el = await fixture<LyraOtpInput>(html`<lr-otp-input label="Code" length="4"></lr-otp-input>`);
    el.setCustomValidity('That code has expired.');
    await type(el, '12');
    expect(el.validity.customError, 'survives an incomplete entry').to.equal(true);
    await type(el, '1234');
    expect(el.validity.customError, 'survives a complete entry').to.equal(true);
    expect(el.validationMessage).to.equal('That code has expired.');
  });

  it('does not let a cleared custom error mark an intrinsically invalid control valid', async () => {
    const el = await fixture<LyraOtpInput>(html`<lr-otp-input label="Code" length="4" required></lr-otp-input>`);
    el.setCustomValidity('Server said no.');
    el.setCustomValidity('');
    expect(el.validity.valueMissing, 'still required and empty').to.equal(true);
    expect(el.validity.valid).to.equal(false);
  });

  it('resetValidity() clears the consumer error and restores intrinsic validity', async () => {
    const el = await fixture<LyraOtpInput>(html` <lr-otp-input label="Code" length="4" required></lr-otp-input> `);
    el.setCustomValidity('Server said no.');
    expect(el.validity.customError).to.equal(true);

    el.resetValidity();

    expect(el.validity.customError).to.equal(false);
    expect(el.validity.valueMissing).to.equal(true);
    expect(el.validationMessage).to.equal('This field is required.');
  });
});

// `internals.states` (CustomStateSet) reached Chromium 125 / Safari 17.4 / Firefox 126, and the
// `:state()` SELECTOR landed separately from the API. Both are guarded because the states are a
// styling convenience that no-ops where either is missing -- an unguarded assertion fails on
// WebKit rather than skipping.
const supportsCustomStates = (() => {
  try {
    return typeof CustomStateSet === 'function';
  } catch {
    return false;
  }
})();
const supportsStateSelector = (() => {
  try {
    document.createElement('div').matches(':state(x)');
    return true;
  } catch {
    return false;
  }
})();

describe('lr-otp-input validity custom states', () => {
  it('publishes mapped blank/filled, disabled, and readonly states', async function () {
    if (!supportsCustomStates || !supportsStateSelector) this.skip();
    const el = await fixture<LyraOtpInput>(html`
      <lr-otp-input label="Code" length="3" readonly disabled></lr-otp-input>
    `);
    expect(el.matches(':state(--blank)'), '--blank').to.equal(true);
    expect(el.matches(':state(--filled)'), '--filled').to.equal(false);
    expect(el.matches(':state(disabled)'), 'disabled').to.equal(true);
    expect(el.matches(':state(readonly)'), 'readonly').to.equal(true);

    el.disabled = false;
    el.readonly = false;
    el.value = '123';
    await el.updateComplete;
    expect(el.matches(':state(--blank)'), '--blank after fill').to.equal(false);
    expect(el.matches(':state(--filled)'), '--filled after fill').to.equal(true);
    expect(el.matches(':state(disabled)'), 'enabled').to.equal(false);
    expect(el.matches(':state(readonly)'), 'editable').to.equal(false);
  });

  it('publishes required/optional and valid/invalid from the first render', async function () {
    if (!supportsCustomStates || !supportsStateSelector) this.skip();
    const el = await fixture<LyraOtpInput>(html`<lr-otp-input label="Code" length="4" required></lr-otp-input>`);
    expect(el.matches(':state(required)'), 'required').to.equal(true);
    expect(el.matches(':state(optional)'), 'optional').to.equal(false);
    expect(el.matches(':state(invalid)'), 'invalid').to.equal(true);
    expect(el.matches(':state(valid)'), 'valid').to.equal(false);

    const optional = await fixture<LyraOtpInput>(html`<lr-otp-input label="Code" length="4"></lr-otp-input>`);
    expect(optional.matches(':state(optional)'), 'optional').to.equal(true);
    expect(optional.matches(':state(required)'), 'required').to.equal(false);
    expect(optional.matches(':state(valid)'), 'valid').to.equal(true);
  });

  it('withholds user-valid/user-invalid until the user has actually typed', async function () {
    if (!supportsCustomStates || !supportsStateSelector) this.skip();
    const el = await fixture<LyraOtpInput>(html`<lr-otp-input label="Code" length="4" required></lr-otp-input>`);
    expect(el.matches(':state(invalid)')).to.equal(true);
    expect(el.matches(':state(user-invalid)'), 'pristine required must not read as an error').to.equal(false);

    await type(el, '12');
    expect(el.matches(':state(user-invalid)'), 'an incomplete code after typing').to.equal(true);
    await type(el, '1234');
    expect(el.matches(':state(user-valid)'), 'user-valid once complete').to.equal(true);
    expect(el.matches(':state(user-invalid)')).to.equal(false);
  });

  it('counts a reportValidity() call -- what a submit attempt runs -- as interaction', async function () {
    if (!supportsCustomStates || !supportsStateSelector) this.skip();
    const el = await fixture<LyraOtpInput>(html`<lr-otp-input label="Code" length="4" required></lr-otp-input>`);
    expect(el.matches(':state(user-invalid)')).to.equal(false);
    el.reportValidity();
    expect(el.matches(':state(user-invalid)')).to.equal(true);
  });

  it('reveals intrinsic ARIA and segment invalid styling after reportValidity()', async () => {
    const el = await fixture<LyraOtpInput>(html` <lr-otp-input label="Code" length="4" required></lr-otp-input> `);
    expect(controlOf(el).getAttribute('aria-invalid')).to.equal('false');
    expect(segmentsOf(el).some((segment) => segment.getAttribute('part')!.split(/\s+/).includes('invalid'))).to.equal(
      false
    );

    el.reportValidity();
    await el.updateComplete;

    expect(controlOf(el).getAttribute('aria-invalid')).to.equal('true');
    expect(segmentsOf(el).every((segment) => segment.getAttribute('part')!.split(/\s+/).includes('invalid'))).to.equal(
      true
    );
  });

  it('tracks a custom error in valid/invalid', async function () {
    if (!supportsCustomStates || !supportsStateSelector) this.skip();
    const el = await fixture<LyraOtpInput>(html`<lr-otp-input label="Code" length="4"></lr-otp-input>`);
    await type(el, '1234');
    expect(el.matches(':state(valid)')).to.equal(true);
    el.setCustomValidity('Server said no.');
    expect(el.matches(':state(invalid)'), 'a custom error is an invalid control').to.equal(true);
    expect(el.matches(':state(user-invalid)'), 'the user has already typed').to.equal(true);
  });
});

describe('explicitly empty host aria-label', () => {
  it('keeps the control explicitly unnamed instead of substituting the localized fallback', async () => {
    const explicit = (await fixture(
      html`<lr-otp-input length="4" aria-label=""></lr-otp-input>`,
    )) as LyraOtpInput;
    await explicit.updateComplete;
    const control = controlOf(explicit);
    expect(control.hasAttribute('aria-label')).to.equal(true);
    expect(control.getAttribute('aria-label')).to.equal('');

    const omitted = (await fixture(html`<lr-otp-input length="4"></lr-otp-input>`)) as LyraOtpInput;
    await omitted.updateComplete;
    expect(controlOf(omitted).getAttribute('aria-label')).to.equal('Verification code');
  });

  it('still points a visible label at the control through aria-labelledby when the host name is explicitly empty', async () => {
    const el = (await fixture(
      html`<lr-otp-input length="4" label="Code" aria-label=""></lr-otp-input>`,
    )) as LyraOtpInput;
    await el.updateComplete;
    const control = controlOf(el);
    expect(control.getAttribute('aria-label')).to.equal('');
    expect(control.getAttribute('aria-labelledby')).to.equal(el.shadowRoot!.querySelector('[part~="label"]')!.id);
  });
});

describe('value/length assignment order (regression)', () => {
  it('keeps a native key edit when length grows and still honors later controlled changes', async () => {
    const el = await fixture<LyraOtpInput>(html`<lr-otp-input value="123"></lr-otp-input>`);
    const control = controlOf(el);
    await focusByKeyboard(control);
    key(el, '4');
    expect(control.value).to.equal('1234');

    el.length = 7;
    await el.updateComplete;
    expect(el.value).to.equal('1234');
    expect(control.value).to.equal('1234');
    expect(segmentsOf(el)).to.have.lengthOf(7);

    el.length = 2;
    await el.updateComplete;
    expect(control.value).to.equal('12');

    el.value = '98765';
    el.length = 5;
    await el.updateComplete;
    expect(control.value).to.equal('98765');
  });

  it('does not permanently truncate a value assigned before a widening length in the same update', async () => {
    const el = (await fixture(html`<lr-otp-input></lr-otp-input>`)) as LyraOtpInput;
    await el.updateComplete;
    // Same microtask, value assigned first against the still-default length=6 -- must not
    // permanently discard the trailing digits once length widens to 8 in the same batched update.
    el.value = '12345678';
    el.length = 8;
    await el.updateComplete;
    expect(el.value).to.equal('12345678');
  });

  it('does not permanently truncate a value assigned before length in a lit template binding order', async () => {
    const el = (await fixture(
      html`<lr-otp-input .value=${'12345678'} .length=${8}></lr-otp-input>`,
    )) as LyraOtpInput;
    await el.updateComplete;
    expect(el.value).to.equal('12345678');
  });
});

describe('collecting an already-slotted label/hint/error without relying on the initial slotchange', () => {
  it('shows the already-slotted label when the initial slotchange is suppressed (simulating happy-dom)', async () => {
    // happy-dom (through at least 20.14.5) never fires `slotchange` for a slot's INITIAL
    // assignment. This suite runs in a real browser, which DOES fire it -- so to reproduce the
    // happy-dom condition deterministically here, swallow that one event with a capture-phase
    // listener on the render root: capture-phase fires on the way down to the <slot> itself,
    // before the slot's own bubble-phase `@slotchange` binding (`onLabelSlotChange`) ever sees it.
    const labelSpan = document.createElement('span');
    labelSpan.slot = 'label';
    labelSpan.textContent = 'Verification code';
    const el = document.createElement('lr-otp-input') as LyraOtpInput;
    el.append(labelSpan);
    document.body.append(el);
    // Synchronously after connect: `renderRoot` already exists (created in the constructor,
    // before the first render), well before the browser can dispatch the initial event.
    let intercepted = 0;
    el.renderRoot!.addEventListener(
      'slotchange',
      (e) => {
        intercepted++;
        e.stopImmediatePropagation();
      },
      { capture: true, once: true },
    );
    try {
      await el.updateComplete;
      // Give a real initial slotchange (queued around slot assignment) time to arrive and be
      // swallowed, so the assertions below only see whatever `firstUpdated()` alone collected.
      await waitUntil(() => intercepted === 1, 'the initial slotchange was intercepted');
      expect(
        intercepted,
        "a real browser does fire the slot's initial slotchange -- this test suppresses it to reproduce happy-dom, which never fires it at all",
      ).to.equal(1);
      const label = partOf(el, 'label');
      expect(
        label.hidden,
        "firstUpdated() collected the already-slotted label content, so the label wrapper is not hidden, with no slotchange ever reaching the component's own listener",
      ).to.equal(false);
      expect(controlOf(el).getAttribute('aria-labelledby')).to.equal(label.id);
    } finally {
      el.remove();
    }
  });

  it('is idempotent: a real slotchange landing on top of the firstUpdated() collection leaves the label/hint/error state unchanged', async () => {
    // No interception here -- both `firstUpdated()`'s own call and the real, un-suppressed
    // initial `slotchange` fire for the same batch. The diagnostic listener below proves the
    // second (real) firing actually happened, so this test exercises the double-invocation path
    // it claims to, rather than accidentally passing because the browser only fired the event
    // once.
    const labelSpan = document.createElement('span');
    labelSpan.slot = 'label';
    labelSpan.textContent = 'Verification code';
    const hintSpan = document.createElement('span');
    hintSpan.slot = 'hint';
    hintSpan.textContent = 'Sent by SMS';
    const el = document.createElement('lr-otp-input') as LyraOtpInput;
    el.append(labelSpan, hintSpan);
    document.body.append(el);
    let realSlotchangeCount = 0;
    el.renderRoot!.addEventListener('slotchange', () => realSlotchangeCount++, { capture: true });
    try {
      await el.updateComplete;
      await waitUntil(() => realSlotchangeCount > 0, 'the real initial slotchange fired');
      expect(
        realSlotchangeCount,
        'the real initial slotchange must actually have fired for this to prove anything about double-invocation',
      ).to.be.greaterThan(0);
      const label = partOf(el, 'label');
      const hint = partOf(el, 'hint');
      // `.textContent` on the wrapper would not see the slotted content either way -- a `<slot>`
      // does not reparent its assigned nodes into its own DOM children, only projects them for
      // rendering -- so the meaningful, fix-specific assertion is the `hidden` state (and the
      // aria wiring it drives), not the wrapper's own text.
      expect(label.hidden, 'label stays shown, not flipped back off by the second (real) collection').to.equal(false);
      expect(hint.hidden, 'hint stays shown, not flipped back off by the second (real) collection').to.equal(false);
      expect(controlOf(el).getAttribute('aria-labelledby')).to.equal(label.id);
      expect(controlOf(el).getAttribute('aria-describedby')!.split(/\s+/)).to.include(hint.id);
      expect(
        requiredItem(label.querySelector('slot')!.assignedElements(), 0, 'assigned label element').textContent,
      ).to.equal('Verification code');
      expect(
        requiredItem(hint.querySelector('slot')!.assignedElements(), 0, 'assigned hint element').textContent,
      ).to.equal('Sent by SMS');
    } finally {
      el.remove();
    }
  });
});

it('publishes the family-wide :state(blank) next to its --blank and --filled states', async () => {
  const el = await fixture<LyraOtpInput>(html`<lr-otp-input label="Code" length="2"></lr-otp-input>`);
  const states = () => ['blank', '--blank', '--filled'].map((name) => el.matches(`:state(${name})`));
  expect(states(), 'empty').to.deep.equal([true, true, false]);
  await type(el, '12');
  await el.updateComplete;
  expect(states(), 'filled').to.deep.equal([false, false, true]);
});

it('fades the segment row edge only while it overflows', async () => {
  const mask = (el: LyraOtpInput) => {
    const computed = getComputedStyle(el.shadowRoot!.querySelector('[part~="segments"]')!);
    return computed.getPropertyValue('mask-image') || computed.getPropertyValue('-webkit-mask-image');
  };
  const narrow = await fixture<HTMLDivElement>(html`<div style="inline-size: 120px"><lr-otp-input label="Code" length="12"></lr-otp-input></div>`);
  const overflowing = narrow.querySelector('lr-otp-input') as LyraOtpInput;
  await waitUntil(() => mask(overflowing).includes('gradient'), 'an overflowing row fades its edge');
  const wide = await fixture<LyraOtpInput>(html`<lr-otp-input label="Code" length="4"></lr-otp-input>`);
  await wide.updateComplete;
  expect(mask(wide)).to.equal('none');
});

it('honors the with-label and with-hint SSR presence hints', async () => {
  const el = await fixture<LyraOtpInput>(html`<lr-otp-input with-label with-hint></lr-otp-input>`);
  await el.updateComplete;
  expect([partOf(el, 'label').hidden, partOf(el, 'hint').hidden]).to.deep.equal([false, false]);
});

it('sets its label in the same type as the sibling fields', async () => {
  const el = await fixture<LyraOtpInput>(html`<lr-otp-input label="Code"></lr-otp-input>`);
  const computed = getComputedStyle(partOf(el, 'label'));
  const probe = document.createElement('lr-input');
  probe.setAttribute('label', 'Name');
  document.body.append(probe);
  try {
    await (probe as HTMLElement & { updateComplete: Promise<unknown> }).updateComplete;
    const sibling = getComputedStyle(probe.shadowRoot!.querySelector('[part="form-control-label"]')!);
    expect([computed.fontSize, computed.fontWeight]).to.deep.equal([sibling.fontSize, sibling.fontWeight]);
  } finally {
    probe.remove();
  }
});

it('publishes data-invalid after interaction and keeps the resting segment border unless the invalid token is set', async () => {
  const el = await fixture<LyraOtpInput>(html`<lr-otp-input label="Code" length="2" required></lr-otp-input>`);
  // reportValidity() focuses the field, so the first segment takes the active edge; read an idle one.
  const border = () => getComputedStyle(segmentsOf(el)[1]!).borderTopColor;
  const resting = border();
  el.reportValidity();
  await el.updateComplete;
  expect(el.hasAttribute('data-invalid')).to.equal(true);
  expect(border(), 'no default danger edge').to.equal(resting);
  el.style.setProperty('--lr-otp-input-invalid-border-color', 'rgb(200, 0, 0)');
  await waitUntil(() => border() === 'rgb(200, 0, 0)', 'the invalid hook still paints');
});

it('forwards the host name to its native control', async () => {
  const el = (await fixture(html`<lr-otp-input name="code"></lr-otp-input>`)) as LyraOtpInput;
  expect(el.shadowRoot!.querySelector('input[part="control"]')!.getAttribute('name')).to.equal('code');
});

describe('lr-otp-input segment hover feedback', () => {
  it('steps the border of a hovered idle segment through the hover token and leaves a disabled one alone', async () => {
    const el = await fixture<LyraOtpInput>(html`
      <lr-otp-input data-lr-theme-scope
        label="Code"
        style="--lr-transition-fast: 0s; --lr-otp-input-hover-border-color: rgb(1, 2, 3)"
      ></lr-otp-input>
    `);
    const segments = [...el.shadowRoot!.querySelectorAll<HTMLElement>('[part~="segment"]')];
    const idle = segments[segments.length - 1]!;
    const resting = getComputedStyle(idle).borderTopColor;
    try {
      await hoverUntilMatched(el.shadowRoot!.querySelector<HTMLElement>('[part~="field"]')!, 'the pointer reached the field');
      await waitUntil(() => getComputedStyle(idle).borderTopColor === 'rgb(1, 2, 3)', 'hover border applied');
      expect(resting).to.not.equal('rgb(1, 2, 3)');
      el.disabled = true;
      await el.updateComplete;
      await aTimeout(50);
      expect(getComputedStyle(idle).borderTopColor).to.not.equal('rgb(1, 2, 3)');
    } finally {
      await resetMouse();
    }
  });
});
