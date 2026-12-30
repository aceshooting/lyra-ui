import { layoutPassDone } from '../../../../test/layout-pass.js';
import { twoFrames } from '../../../../test/frames.js';
import { expect, fixture, html, waitUntil } from '@open-wc/testing';
import { sendKeys } from '@web/test-runner-commands';
import { focusByKeyboard } from '../../../../test/wtr-focus.js';
import { hoverUntilMatched, resetMouse } from '../../../../test/wtr-mouse.js';
import '../../lr-otp-input.js';
import { LyraOtpInput } from './otp-input.class.js';

const control = (el: LyraOtpInput): HTMLInputElement =>
  el.shadowRoot!.querySelector<HTMLInputElement>('[part="control"]')!;
const segments = (el: LyraOtpInput): HTMLElement[] =>
  [...el.shadowRoot!.querySelectorAll<HTMLElement>('[part~="segment"]')];
const activeIndex = (el: LyraOtpInput): number =>
  segments(el).findIndex((segment) => (segment.getAttribute('part') ?? '').split(' ').includes('active'));

describe('lr-otp-input keyboard and listener ownership', () => {
  it('moves the active cell across empty cells with real arrow presses', async () => {
    const el = await fixture<LyraOtpInput>(html`<lr-otp-input label="Code" length="4"></lr-otp-input>`);
    await focusByKeyboard(control(el));
    await sendKeys({ press: 'ArrowRight' });
    await sendKeys({ press: 'ArrowRight' });
    await el.updateComplete;
    expect(activeIndex(el)).to.equal(2);
    await sendKeys({ type: '5' });
    await el.updateComplete;
    expect([segments(el)[2]?.textContent?.trim(), activeIndex(el)]).to.deep.equal(['5', 3]);
  });

  it('lets an input listener that rejects a keystroke keep its cell and native text', async () => {
    const el = await fixture<LyraOtpInput>(html`<lr-otp-input label="Code" length="4"></lr-otp-input>`);
    await focusByKeyboard(control(el));
    el.addEventListener('lr-input', () => { el.value = ''; }, { once: true });
    control(el).dispatchEvent(new KeyboardEvent('keydown', { key: '7', bubbles: true, composed: true, cancelable: true }));
    await el.updateComplete;
    expect([el.value, control(el).value, activeIndex(el)]).to.deep.equal(['', '', 0]);
  });

  it('does not count a blur inside the fieldset cascade window as interaction', async () => {
    const el = await fixture<LyraOtpInput>(html`<lr-otp-input label="Code" length="4" required></lr-otp-input>`);
    Object.defineProperty(el, 'matches', {
      configurable: true,
      value: (selector: string) => selector === ':disabled' || Element.prototype.matches.call(el, selector),
    });
    try {
      control(el).dispatchEvent(new FocusEvent('blur'));
      await el.updateComplete;
      expect((el as unknown as { touched: boolean }).touched).to.equal(false);
    } finally {
      Reflect.deleteProperty(el, 'matches');
    }
  });
});

describe('lr-otp-input barred validity and validator catalog', () => {
  it('drops intrinsic invalid chrome while disabled, even with a custom error', async () => {
    const el = await fixture<LyraOtpInput>(html`<lr-otp-input label="Code" length="4"></lr-otp-input>`);
    el.setCustomValidity('Rejected');
    el.reportValidity();
    await el.updateComplete;
    expect(control(el).getAttribute('aria-invalid')).to.equal('true');
    el.disabled = true;
    await el.updateComplete;
    const invalidSegments = el.shadowRoot!.querySelectorAll('[part~="invalid"]').length;
    expect([control(el).getAttribute('aria-invalid'), invalidSegments]).to.deep.equal(['false', 0]);
  });

  it('observes the attributes that shape its segments and accepted characters', () => {
    const observed = LyraOtpInput.validators[0]!.observedAttributes ?? [];
    expect(observed).to.include.members(['length', 'format', 'type']);
    expect(observed).not.to.include('pattern');
  });
});

describe('lr-otp-input contained appearance', () => {
  it('steps the contained row border under the pointer', async () => {
    const el = await fixture<LyraOtpInput>(html`
      <lr-otp-input label="Code" length="4" appearance="contained" style="--lr-otp-input-hover-border-color: rgb(1, 2, 3)"></lr-otp-input>
    `);
    const row = el.shadowRoot!.querySelector<HTMLElement>('[part~="segments"]')!;
    try {
      await hoverUntilMatched(row, 'the pointer reaches the contained row');
      await waitUntil(() => getComputedStyle(row).borderTopColor === 'rgb(1, 2, 3)', 'the contained row border steps', { timeout: 3000 });
    } finally {
      await resetMouse();
    }
  });

  it('updates the edge fade in the first layout pass after changing the code length', async () => {
    const el = await fixture<LyraOtpInput>(html`
      <lr-otp-input label="Code" length="2" style="inline-size: 140px; --segment-size: 40px"></lr-otp-input>
    `);
    await twoFrames();
    const track = el.shadowRoot!.querySelector<HTMLElement>('[part~="segments"]')!;
    expect(track.scrollWidth - track.clientWidth).to.be.at.most(1);
    expect(track.hasAttribute('data-scroll-overflow')).to.be.false;

    const pass = layoutPassDone();
    el.length = 8;
    await el.updateComplete;
    await pass;
    expect(track.scrollWidth).to.be.greaterThan(track.clientWidth + 1);
    expect(track.hasAttribute('data-scroll-overflow')).to.be.true;
  });

  it('skips scroll-overflow layout reads when toggling disabled, readonly, required, or autosubmit', async () => {
    const el = await fixture<LyraOtpInput>(html`<lr-otp-input label="Code" length="6"></lr-otp-input>`);
    await new Promise((resolve) => requestAnimationFrame(() => requestAnimationFrame(resolve)));
    const row = el.shadowRoot!.querySelector<HTMLElement>('[part~="segments"]')!;
    const scrollWidth = Object.getOwnPropertyDescriptor(Element.prototype, 'scrollWidth')!;
    let reads = 0;
    Object.defineProperty(row, 'scrollWidth', {
      configurable: true,
      get() { reads += 1; return scrollWidth.get!.call(this); },
    });
    try {
      for (const attr of ['disabled', 'readonly', 'required', 'autosubmit'] as const) {
        el.toggleAttribute(attr);
        await el.updateComplete;
      }
      await new Promise((resolve) => requestAnimationFrame(() => requestAnimationFrame(resolve)));
      expect(reads, 'non-geometric toggles never re-measure segments scrollWidth').to.equal(0);
    } finally {
      Reflect.deleteProperty(row, 'scrollWidth');
    }
  });
});
