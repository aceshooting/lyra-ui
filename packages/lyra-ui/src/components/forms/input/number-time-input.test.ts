import { fixture, expect, html } from '@open-wc/testing';
import { captureDeprecationWarnings } from '../../../../test/expected-deprecations.js';
import type { LyraNumberInput } from './number-input.class.js';
import '../../lr-number-input.js';
import '../../lr-native-time-input.js';
import { resetMouse, sendMouse, settlePointer } from '../../../../test/wtr-mouse.js';
import type { LyraNativeTimeInput } from './native-time-input.class.js';
import { roundedCenterOf as centerOf } from '../../../../test/geometry.js';

type DescribedNativeInput = HTMLInputElement & {
  ariaDescribedByElements?: readonly Element[] | null;
};

function hasDescribedByElementReflection(
  input: HTMLInputElement,
): boolean {
  return Reflect.has(input, 'ariaDescribedByElements');
}

function describedByIds(input: HTMLInputElement): string[] {
  if (hasDescribedByElementReflection(input)) {
    return [...((input as DescribedNativeInput).ariaDescribedByElements ?? [])]
      .map((element) => element.id);
  }
  return input.getAttribute('aria-describedby')?.match(/\S+/g) ?? [];
}

it('inherits the shared input radius in number and native-time subclasses', async () => {
  const wrapper = await fixture<HTMLElement>(html`
    <div style="--lr-input-radius: 18px">
      <lr-number-input></lr-number-input>
      <lr-native-time-input></lr-native-time-input>
    </div>
  `);
  for (const tagName of ['lr-number-input', 'lr-native-time-input']) {
    const el = wrapper.querySelector(tagName)!;
    const row = el.shadowRoot!.querySelector('[part~="input-wrapper"]') as HTMLElement;
    expect(getComputedStyle(row).borderTopLeftRadius, tagName).to.equal('18px');
  }
});

it('forces number-input to native number semantics and preserves range validation', async () => {
  const el = await fixture<LyraNumberInput>(
    html`<lr-number-input min="1" max="10" step="1"></lr-number-input>`,
  );
  expect(el.type).to.equal('number');
  expect((el.shadowRoot!.querySelector('input') as HTMLInputElement).type).to.equal('number');
  el.value = '20';
  expect(el.checkValidity()).to.be.false;
  await expect(el).to.be.accessible();
});

it('keeps a short end unit whole beside the steppers while the number field shrinks, mirrored under RTL', async () => {
  for (const direction of ['ltr', 'rtl'] as const) {
    const wrapper = await fixture<HTMLElement>(html`
      <div dir=${direction} style="inline-size: 210px">
        <lr-number-input value="1650" aria-label="Energy"><span slot="end">kWh</span></lr-number-input>
      </div>
    `);
    const el = wrapper.querySelector('lr-number-input') as LyraNumberInput;
    await el.updateComplete;
    const unit = el.querySelector('span')!;
    const native = el.shadowRoot!.querySelector<HTMLInputElement>('[part="input"]')!;
    const row = el.shadowRoot!.querySelector<HTMLElement>('[part~="input-wrapper"]')!;
    const nativeStyle = getComputedStyle(native);
    const probe = document.createElement('span');
    probe.textContent = '1650';
    probe.style.cssText = 'position: absolute; visibility: hidden; white-space: pre';
    for (const property of ['fontFamily', 'fontSize', 'fontWeight', 'fontStyle', 'letterSpacing'] as const) {
      probe.style[property] = nativeStyle[property];
    }
    document.body.append(probe);
    let valueWidth: number;
    try {
      valueWidth = probe.getBoundingClientRect().width;
    } finally {
      probe.remove();
    }
    const fieldContent =
      native.clientWidth - parseFloat(nativeStyle.paddingInlineStart) - parseFloat(nativeStyle.paddingInlineEnd);
    expect(unit.scrollWidth, `${direction}: the unit text is clipped`).to.be.at.most(unit.clientWidth);
    expect(fieldContent, `${direction}: the entered value no longer fits its field`).to.be.at.least(valueWidth);
    expect(row.scrollWidth, `${direction}: the row overflows`).to.be.at.most(row.clientWidth);
  }
});

it('lets the number field yield to the steppers in a narrow row without adornments', async () => {
  // A quantity stepper in a narrow table cell: with no adornment the field is the only item that
  // can shrink, so it must still give way before the steppers leave the bordered row.
  for (const width of [120, 130, 140]) {
    for (const direction of ['ltr', 'rtl'] as const) {
      const wrapper = await fixture<HTMLElement>(html`
        <div dir=${direction} style=${`inline-size: ${width}px`}>
          <lr-number-input value="12" aria-label="Quantity"></lr-number-input>
        </div>
      `);
      const el = wrapper.querySelector('lr-number-input') as LyraNumberInput;
      await el.updateComplete;
      const row = el.shadowRoot!.querySelector<HTMLElement>('[part~="input-wrapper"]')!;
      const rowBox = row.getBoundingClientRect();
      const steppers = [...el.shadowRoot!.querySelectorAll<HTMLElement>('[part~="stepper"]')];
      expect(steppers.length).to.equal(2);
      expect(row.scrollWidth, `${width}px ${direction}: the row overflows`).to.be.at.most(row.clientWidth);
      for (const stepper of steppers) {
        const box = stepper.getBoundingClientRect();
        expect(box.left, `${width}px ${direction}: a stepper leaves the row`).to.be.at.least(rowBox.left - 0.5);
        expect(box.right, `${width}px ${direction}: a stepper leaves the row`).to.be.at.most(rowBox.right + 0.5);
      }
    }
  }
});

it('preserves native time semantics on native-time-input', async () => {
  const el = await fixture(html`<lr-native-time-input label="Start time"></lr-native-time-input>`);
  expect((el.shadowRoot!.querySelector('input') as HTMLInputElement).type).to.equal('time');
  await expect(el).to.be.accessible();
});

it('inherits author-first host descriptions and generated hint and required descriptions without host labelledby', async () => {
  const wrapper = await fixture<HTMLDivElement>(html`
    <div>
      <span id="shared-input-description-first">First external guidance</span>
      <span id="shared-input-description-second">Second external guidance</span>
      <span id="shared-input-label">Host-only label</span>
      <lr-number-input
        aria-describedby="shared-input-description-first shared-input-unresolved shared-input-description-second shared-input-description-first"
        aria-labelledby="shared-input-label"
        hint="Enter a whole quantity"
        required
      ></lr-number-input>
      <lr-native-time-input
        aria-describedby="shared-input-description-first shared-input-unresolved shared-input-description-second shared-input-description-first"
        aria-labelledby="shared-input-label"
        hint="Choose a staffed time"
        required
      ></lr-native-time-input>
    </div>
  `);

  for (const tagName of ['lr-number-input', 'lr-native-time-input']) {
    const native = wrapper.querySelector(tagName)!.shadowRoot!.querySelector('input') as HTMLInputElement;
    const hint = wrapper.querySelector(tagName)!.shadowRoot!.querySelector<HTMLElement>('[part~="hint"]')!;
    const required = wrapper.querySelector(tagName)!.shadowRoot!
      .querySelector<HTMLElement>('[data-required-description]');
    expect(required !== null, tagName).to.equal(true);
    const ownedIds = [hint.id, required?.id ?? 'missing-required-description'];
    const expected = hasDescribedByElementReflection(native)
      ? ['shared-input-description-first', 'shared-input-description-second', ...ownedIds]
      : ownedIds;

    expect(describedByIds(native), tagName).to.deep.equal(expected);
    expect(native.getAttribute('aria-labelledby'), tagName).to.equal(null);
    expect(native.required, tagName).to.equal(true);
    expect(native.getAttribute('aria-required'), tagName).to.equal('true');
  }
});

it('keeps the required description visually clipped and referenced on the number-input subclass', async () => {
  const el = await fixture<LyraNumberInput>(html`
    <lr-number-input label="Quantity" required></lr-number-input>
  `);
  const native = el.shadowRoot!.querySelector<HTMLInputElement>('input')!;
  const required = el.shadowRoot!.querySelector<HTMLElement>('[data-required-description]')!;
  const style = getComputedStyle(required);

  expect(required.hidden).to.be.false;
  expect(required.textContent).to.equal('This field is required.');
  expect(style.position).to.equal('absolute');
  expect(style.clipPath).to.not.equal('none');
  expect(required.getBoundingClientRect().width).to.be.at.most(1);
  expect(describedByIds(native)).to.include(required.id);
  await expect(el).to.be.accessible();
});

// -- lr-number-input steppers (8.0) -----------------------------------------

describe('lr-number-input steppers', () => {
  const upOf = (el: Element) => el.shadowRoot!.querySelector('[part~="stepper-up"]') as HTMLButtonElement;
  const downOf = (el: Element) => el.shadowRoot!.querySelector('[part~="stepper-down"]') as HTMLButtonElement;

  it('renders an increment/decrement pair by default and hides the browser spin buttons', async () => {
    const el = (await fixture(
      html`<lr-number-input value="4" min="0" max="10" step="2" label="Qty"></lr-number-input>`,
    )) as LyraNumberInput;
    expect(el.withoutSteppers).to.be.false;
    expect(el.withNativeSpinButtons).to.be.false;
    expect(el.withoutSpinButtons).to.be.true;
    expect(el.hasAttribute('with-native-spin-buttons')).to.equal(false);
    expect(el.hasAttribute('without-spin-buttons')).to.equal(false);
    expect(el.shadowRoot!.querySelectorAll('[part~="stepper-up"]').length).to.equal(1);
    expect(el.shadowRoot!.querySelectorAll('[part~="stepper-down"]').length).to.equal(1);
    const native = el.shadowRoot!.querySelector('input') as HTMLInputElement;
    expect(getComputedStyle(native).appearance).to.equal('textfield');
  });

  it('steps the value on click and reports it as a user edit', async () => {
    const el = (await fixture(
      html`<lr-number-input value="4" min="0" max="10" step="2" label="Qty"></lr-number-input>`,
    )) as LyraNumberInput;
    const seen: string[] = [];
    el.addEventListener('input', () => seen.push('input'));
    el.addEventListener('change', () => seen.push('change'));
    upOf(el).click();
    await el.updateComplete;
    expect(el.value).to.equal('6');
    downOf(el).click();
    downOf(el).click();
    await el.updateComplete;
    expect(el.value).to.equal('2');
    expect(seen).to.deep.equal(['input', 'change', 'input', 'change', 'input', 'change']);
  });

  it('emits nothing when a click cannot move the value (already at the bound)', async () => {
    const el = (await fixture(
      html`<lr-number-input value="10" min="0" max="10" step="1" label="Qty"></lr-number-input>`,
    )) as LyraNumberInput;
    const seen: string[] = [];
    el.addEventListener('lr-input', () => seen.push('lr-input'));
    upOf(el).click();
    await el.updateComplete;
    expect(el.value).to.equal('10');
    expect(seen).to.deep.equal([]);
  });

  it('disables both steppers while disabled or readonly', async () => {
    const disabled = (await fixture(html`<lr-number-input disabled label="a"></lr-number-input>`)) as LyraNumberInput;
    expect(upOf(disabled).disabled).to.be.true;
    expect(downOf(disabled).disabled).to.be.true;
    const readonlyEl = (await fixture(html`<lr-number-input readonly label="b"></lr-number-input>`)) as LyraNumberInput;
    expect(upOf(readonlyEl).disabled).to.be.true;
    expect(downOf(readonlyEl).disabled).to.be.true;
  });

  it('does not paint a hover affordance on a disabled stepper', async () => {
    const el = (await fixture(html`<lr-number-input disabled value="4" label="Qty"></lr-number-input>`)) as LyraNumberInput;
    const up = upOf(el);
    const resting = getComputedStyle(up).color;
    try {
      // A hover that must paint NOTHING cannot be polled for: there is no state to wait for, and
      // `sendMouse` resolves when the synthesized command completes, not when the browser
      // processed the resulting native pointer event -- so a synchronous read cannot tell "the
      // disabled stepper correctly ignored the hover" from "the hover has not landed yet".
      // settlePointer() gives it two frames, which makes the read a real assertion
      // (test/wtr-mouse.ts, docs/agents/testing.md).
      await sendMouse({ type: 'move', position: centerOf(up) });
      await settlePointer();
      const hovered = getComputedStyle(up).color;
      expect(hovered, 'disabled stepper-up hover vs resting color').to.equal(resting);
    } finally {
      await resetMouse();
    }
  });

  it('does not paint a press affordance on a disabled stepper', async () => {
    const el = (await fixture(html`<lr-number-input disabled value="4" label="Qty"></lr-number-input>`)) as LyraNumberInput;
    const down = downOf(el);
    const restingColor = getComputedStyle(down).color;
    const restingBackground = getComputedStyle(down).backgroundColor;
    try {
      // Same as the hover case above: an inert press has no state to poll for, so settle two
      // frames after the press is dispatched or the assertion passes vacuously.
      await sendMouse({ type: 'move', position: centerOf(down) });
      await sendMouse({ type: 'down' });
      await settlePointer();
      const pressedColor = getComputedStyle(down).color;
      const pressedBackground = getComputedStyle(down).backgroundColor;
      expect(pressedColor, 'disabled stepper-down active vs resting color').to.equal(restingColor);
      expect(pressedBackground, 'disabled stepper-down active vs resting background').to.equal(restingBackground);
    } finally {
      await sendMouse({ type: 'up' });
      await resetMouse();
    }
  });

  it('renders no steppers when opted out with without-steppers, and restores the browser spin buttons with with-native-spin-buttons', async () => {
    const usage = [{ tag: 'lr-number-input', kind: 'property', name: 'withoutSpinButtons' }] as const;
    const canonicalWarnings = await captureDeprecationWarnings(usage, async () => {
      const el = (await fixture(
        html`<lr-number-input without-steppers with-native-spin-buttons label="Qty"></lr-number-input>`,
      )) as LyraNumberInput;
      expect(el.withoutSteppers).to.be.true;
      expect(el.withNativeSpinButtons).to.be.true;
      expect(el.withoutSpinButtons).to.be.false;
      expect(el.hasAttribute('with-native-spin-buttons')).to.equal(true);
      expect(el.hasAttribute('without-spin-buttons')).to.equal(false);
      expect(el.shadowRoot!.querySelectorAll('[part~="stepper-up"]').length).to.equal(0);
      expect(getComputedStyle(el.shadowRoot!.querySelector('input') as HTMLInputElement).appearance).to.not.equal(
        'textfield',
      );
      el.withNativeSpinButtons = false;
      await el.updateComplete;
      expect([el.withoutSpinButtons, el.hasAttribute('with-native-spin-buttons'), el.hasAttribute('without-spin-buttons')]).to.deep.equal([
        true,
        false,
        false,
      ]);
      expect(el.shadowRoot!.querySelector('input')!.hasAttribute('data-without-spin-buttons')).to.equal(true);
    });
    expect(canonicalWarnings.length).to.equal(0);

    const aliasWarnings = await captureDeprecationWarnings(usage, async () => {
      const legacy = (await fixture(
        html`<lr-number-input without-steppers without-spin-buttons="false" label="Qty"></lr-number-input>`,
      )) as LyraNumberInput;
      expect([legacy.withNativeSpinButtons, legacy.withoutSpinButtons, legacy.hasAttribute('with-native-spin-buttons')]).to.deep.equal([
        true,
        false,
        true,
      ]);
      expect(legacy.shadowRoot!.querySelector('input')!.hasAttribute('data-without-spin-buttons')).to.equal(false);
      legacy.withNativeSpinButtons = false;
      await legacy.updateComplete;
      expect(legacy.withoutSpinButtons).to.equal(true);
      legacy.withoutSpinButtons = false;
      await legacy.updateComplete;
      expect([legacy.withNativeSpinButtons, legacy.shadowRoot!.querySelector('input')!.hasAttribute('data-without-spin-buttons')]).to.deep.equal([
        true,
        false,
      ]);
    });
    expect(aliasWarnings.length).to.equal(1);
    expect(aliasWarnings[0]!.message).to.contain('with-native-spin-buttons');
  });

  it('floors both stepper hit areas at the shared icon-button size', async () => {
    const el = (await fixture(html`<lr-number-input label="Qty"></lr-number-input>`)) as LyraNumberInput;
    for (const button of [upOf(el), downOf(el)]) {
      const box = button.getBoundingClientRect();
      expect(box.width).to.be.at.least(36);
      expect(box.height).to.be.at.least(36);
    }
  });

  it('keeps stepper-bearing rows on the shared hit-floor-aware height ladder', async () => {
    const expected: Record<string, number> = { '2xs': 38, xs: 38, s: 38, m: 38, l: 40, xl: 56 };
    for (const [size, height] of Object.entries(expected)) {
      const el = (await fixture(html`<lr-number-input size=${size} label="Qty"></lr-number-input>`)) as LyraNumberInput;
      const row = el.shadowRoot!.querySelector<HTMLElement>('[part~="input-wrapper"]')!;
      expect(row.getBoundingClientRect().height, `size=${size}`).to.equal(height);
    }
  });

  it('renders upstream size aliases at the canonical number-input geometry', async () => {
    for (const [alias, canonical] of [['small', 's'], ['medium', 'm'], ['large', 'l']] as const) {
      const aliasEl = (await fixture(
        html`<lr-number-input size=${alias} label="Alias"></lr-number-input>`,
      )) as LyraNumberInput;
      const canonicalEl = (await fixture(
        html`<lr-number-input size=${canonical} label="Canonical"></lr-number-input>`,
      )) as LyraNumberInput;
      const rowOf = (host: LyraNumberInput) =>
        host.shadowRoot!.querySelector<HTMLElement>('[part~="input-wrapper"]')!;
      const inputOf = (host: LyraNumberInput) =>
        host.shadowRoot!.querySelector<HTMLElement>('[part="input"]')!;
      const aliasRowStyle = getComputedStyle(rowOf(aliasEl));
      const canonicalRowStyle = getComputedStyle(rowOf(canonicalEl));

      expect(rowOf(aliasEl).getBoundingClientRect().height, `size=${alias} height`).to.equal(
        rowOf(canonicalEl).getBoundingClientRect().height,
      );
      expect(getComputedStyle(inputOf(aliasEl)).fontSize, `size=${alias} font-size`).to.equal(
        getComputedStyle(inputOf(canonicalEl)).fontSize,
      );
      expect(aliasRowStyle.paddingInlineStart, `size=${alias} padding-inline`).to.equal(
        canonicalRowStyle.paddingInlineStart,
      );
      expect(aliasRowStyle.paddingBlockStart, `size=${alias} padding-block`).to.equal(
        canonicalRowStyle.paddingBlockStart,
      );
    }
  });

  it('contains long RTL stepper content in an exact 320px allocation', async () => {
    const wrapper = await fixture<HTMLDivElement>(html`
      <div dir="rtl" style="inline-size: 320px; max-inline-size: 320px">
        <lr-number-input
          value="2"
          label="InternationalizedUnbrokenQuantityLabelThatMustRemainInsideTheAllocation"
          hint="Supporting copy wraps within the same narrow allocation."
        ></lr-number-input>
      </div>
    `);
    const el = wrapper.querySelector('lr-number-input') as LyraNumberInput;
    expect(wrapper.scrollWidth).to.be.at.most(wrapper.clientWidth);
    expect(el.getBoundingClientRect().width).to.be.at.most(wrapper.getBoundingClientRect().width);
  });

  it('is accessible with the steppers rendered', async () => {
    const el = (await fixture(html`<lr-number-input label="Qty" value="3"></lr-number-input>`)) as LyraNumberInput;
    expect(el.shadowRoot!.querySelectorAll('[part~="stepper-up"]').length).to.equal(1);
    await expect(el).to.be.accessible();
  });

  it('matches the numeric defaults and exposes the positive without-steppers switch', async () => {
    const el = (await fixture(html`<lr-number-input label="Qty"></lr-number-input>`)) as LyraNumberInput;
    expect(el.appearance).to.equal('outlined');
    expect(el.inputMode).to.equal('numeric');
    expect(el.step).to.equal(1);
    expect(el.withoutSteppers).to.be.false;

    el.withoutSteppers = true;
    await el.updateComplete;
    expect(el.shadowRoot!.querySelectorAll('[part~="stepper"]').length).to.equal(0);
    expect(el.hasAttribute('without-steppers')).to.be.false;
  });

  it('exposes shared mapped parts and icon slots, and hides them with withoutSteppers', async () => {
    const el = (await fixture(html`
      <lr-number-input label="Qty">
        <span slot="decrement-icon">minus</span>
        <span slot="increment-icon">plus</span>
      </lr-number-input>
    `)) as LyraNumberInput;
    const decrement = el.shadowRoot!.querySelector('[part~="stepper-decrement"]') as HTMLButtonElement;
    const increment = el.shadowRoot!.querySelector('[part~="stepper-increment"]') as HTMLButtonElement;
    expect(decrement?.part.contains('stepper')).to.be.true;
    expect(decrement?.part.contains('stepper-down')).to.be.true;
    expect(increment?.part.contains('stepper')).to.be.true;
    expect(increment?.part.contains('stepper-up')).to.be.true;
    expect(decrement?.querySelector('slot')?.name).to.equal('decrement-icon');
    expect(increment?.querySelector('slot')?.name).to.equal('increment-icon');

    el.withoutSteppers = true;
    await el.updateComplete;
    expect(el.shadowRoot!.querySelectorAll('[part~="stepper"]').length).to.equal(0);
  });

  it('lets a cancelable native beforeinput cross the shadow boundary and be vetoed on the host', async () => {
    const el = (await fixture(html`<lr-number-input label="Qty"></lr-number-input>`)) as LyraNumberInput;
    const native = el.input!;
    let received: InputEvent | undefined;
    el.addEventListener('beforeinput', (event) => {
      received = event as InputEvent;
      event.preventDefault();
    });
    const event = new InputEvent('beforeinput', {
      bubbles: true,
      composed: true,
      cancelable: true,
      data: '4',
      inputType: 'insertText',
    });
    expect(native.dispatchEvent(event)).to.be.false;
    expect(received?.constructor === InputEvent).to.be.true;
    expect(received?.defaultPrevented).to.be.true;
  });
});

it('rotates the shared chevron into a real up/down pair rather than shipping an inert rule', async () => {
  const el = (await fixture(html`<lr-number-input label="Qty"></lr-number-input>`)) as LyraNumberInput;
  const up = el.shadowRoot!.querySelector('[part~="stepper-up"] svg') as SVGElement;
  const down = el.shadowRoot!.querySelector('[part~="stepper-down"] svg') as SVGElement;
  expect(getComputedStyle(up).transform).to.equal('matrix(0, -1, 1, 0, 0, 0)');
  expect(getComputedStyle(down).transform).to.equal('matrix(0, 1, -1, 0, 0, 0)');
});

describe('lr-native-time-input retired no-spin-buttons alias', () => {
  const nativeFlag = (el: LyraNativeTimeInput) =>
    el.shadowRoot!.querySelector('input')!.hasAttribute('data-without-spin-buttons');

  it('leaves the spin buttons on while the retired property is unset', async () => {
    const el = await fixture<LyraNativeTimeInput>(html`<lr-native-time-input></lr-native-time-input>`);
    expect('noSpinButtons' in el).to.equal(false);
    expect(nativeFlag(el)).to.equal(false);
  });
});
