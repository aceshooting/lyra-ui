import { focusByKeyboard } from '../../../../test/wtr-focus.js';
import { aTimeout, fixture, expect, html, waitUntil } from '@open-wc/testing';
import '../../lr-otp-input.js';
import '../../lr-input.js';
import '../../lr-button.js';
import type { LyraOtpInput } from './otp-input.class.js';
import { controlOf, segmentsOf, requiredItem, partOf, type } from '../../../../test/otp-input-fixtures.js';
import { segmentOf, activeIndexOf, maskGlyphOf } from '../../../../test/otp-input-fixtures.js';

const fieldOf = (el: Element): HTMLElement => el.shadowRoot!.querySelector('[part~="segments"]') as HTMLElement;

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

it('coerces non-string value, format, and setRangeText inputs without throwing', async () => {
  const el = await fixture<LyraOtpInput>(html`<lr-otp-input label="Code" length="6"></lr-otp-input>`);
  (el as unknown as { value: unknown }).value = 123456;
  await el.updateComplete;
  expect(el.value).to.equal('123456');

  (el as unknown as { format: unknown }).format = 123;
  await el.updateComplete;
  expect(el.effectiveLength).to.equal(6);

  el.setRangeText(99 as unknown as string, 0, 2);
  await el.updateComplete;
  expect(el.value).to.equal('993456');
});
