import { expect, fixture, html, waitUntil } from '@open-wc/testing';
import '../../lr-otp-input.js';
import type { LyraOtpInput } from './otp-input.class.js';
import { renderedTemplateWhitespace } from '../../../../test/rendered-whitespace.js';
import { dispatchEnterKeyAndSettle } from '../../../../test/contracts/enter-submit.js';

const control = (el: LyraOtpInput): HTMLInputElement =>
  el.shadowRoot!.querySelector<HTMLInputElement>('[part="control"]')!;
const segments = (el: LyraOtpInput): HTMLElement[] =>
  [...el.shadowRoot!.querySelectorAll<HTMLElement>('[part~="segment"]')];
const hasPart = (node: Element, name: string): boolean =>
  (node.getAttribute('part') ?? '').split(/\s+/).includes(name);
const keydown = (el: LyraOtpInput, key: string, init: KeyboardEventInit = {}): KeyboardEvent => {
  const event = new KeyboardEvent('keydown', { key, bubbles: true, composed: true, cancelable: true, ...init });
  control(el).dispatchEvent(event);
  return event;
};
const nativeInput = (el: LyraOtpInput, value: string): void => {
  control(el).value = value;
  control(el).dispatchEvent(new InputEvent('input', { bubbles: true, composed: true, inputType: 'insertText', data: value.slice(-1) }));
};
const paste = (el: LyraOtpInput, value: string): void => {
  const event = new Event('paste', { bubbles: true, composed: true, cancelable: true });
  Object.defineProperty(event, 'clipboardData', { value: { getData: (type: string) => (type === 'text' ? value : '') } });
  control(el).dispatchEvent(event);
};
const record = (el: LyraOtpInput, names: string[]): string[] => {
  const events: string[] = [];
  for (const name of names) el.addEventListener(name, () => events.push(name));
  return events;
};

it('takes typed digits outside the basic plane, like pasted ones', async () => {
  const el = await fixture<LyraOtpInput>(html`<lr-otp-input label="Code" length="4"></lr-otp-input>`);
  expect(keydown(el, '\u{1e953}').defaultPrevented).to.equal(true);
  expect(el.value).to.equal('3');
});

describe('lr-otp-input default tracking', () => {
  it('keeps an upgraded pristine value tracking its default after a narrower length applies', async () => {
    const el = await fixture<LyraOtpInput>(html`<lr-otp-input value="123456" label="Code"></lr-otp-input>`);
    el.length = 4;
    await el.updateComplete;
    expect(el.value).to.equal('1234');
    el.defaultValue = '9876';
    await el.updateComplete;
    expect(el.value).to.equal('9876');
  });

  it('keeps a dirty value dirty when the length narrows it', async () => {
    const el = await fixture<LyraOtpInput>(html`<lr-otp-input label="Code"></lr-otp-input>`);
    el.value = '123456';
    el.length = 4;
    await el.updateComplete;
    el.defaultValue = '9876';
    await el.updateComplete;
    expect(el.value).to.equal('1234');
  });
});

describe('lr-otp-input guards and lifecycle', () => {
  it('ignores native input while readonly', async () => {
    const el = await fixture<LyraOtpInput>(html`<lr-otp-input label="Code" length="4" readonly></lr-otp-input>`);
    const events = record(el, ['input', 'lr-input']);
    nativeInput(el, '12');
    await el.updateComplete;
    expect(el.value).to.equal('');
    expect(control(el).value).to.equal('');
    expect(events).to.deep.equal([]);
  });

  it('does not relay focus in the same task an ancestor fieldset disables it', async () => {
    const fieldset = await fixture<HTMLFieldSetElement>(html`<fieldset><lr-otp-input label="Code"></lr-otp-input></fieldset>`);
    const el = fieldset.querySelector('lr-otp-input')!;
    await el.updateComplete;
    const events = record(el, ['focus']);
    fieldset.disabled = true;
    control(el).focus();
    await el.updateComplete;
    expect(events).to.deep.equal([]);
    expect(segments(el).some((segment) => hasPart(segment, 'active'))).to.equal(false);
  });

  it('forgets focus and a pending change when disconnected', async () => {
    const wrapper = await fixture<HTMLElement>(html`<div><lr-otp-input label="Code" length="4"></lr-otp-input></div>`);
    const el = wrapper.querySelector('lr-otp-input')!;
    control(el).focus();
    await waitUntil(() => el.shadowRoot!.activeElement === control(el), 'control focused');
    keydown(el, '1');
    await el.updateComplete;
    el.remove();
    wrapper.append(el);
    await el.updateComplete;
    expect(segments(el).some((segment) => hasPart(segment, 'active'))).to.equal(false);
    const events = record(el, ['change']);
    control(el).focus();
    control(el).blur();
    expect(events).to.deep.equal([]);
  });

  it('does not treat reportValidity() on a barred control as interaction', async () => {
    const el = await fixture<LyraOtpInput>(html`<lr-otp-input label="Code" required disabled></lr-otp-input>`);
    el.reportValidity();
    el.disabled = false;
    await el.updateComplete;
    expect(el.hasAttribute('data-invalid')).to.equal(false);
    expect(control(el).getAttribute('aria-invalid')).to.equal('false');
  });
});

describe('lr-otp-input keyboard and change commits', () => {
  it('leaves Shift+Arrow selection extension to the native input', async () => {
    const el = await fixture<LyraOtpInput>(html`<lr-otp-input label="Code" length="4" value="1234"></lr-otp-input>`);
    expect(keydown(el, 'ArrowRight', { shiftKey: true }).defaultPrevented).to.equal(false);
    expect(keydown(el, 'ArrowLeft', { shiftKey: true }).defaultPrevented).to.equal(false);
    expect(keydown(el, 'ArrowLeft').defaultPrevented).to.equal(true);
  });

  it('commits a native-input edit with change on blur', async () => {
    const el = await fixture<LyraOtpInput>(html`<lr-otp-input label="Code" length="4"></lr-otp-input>`);
    control(el).focus();
    const events = record(el, ['change', 'lr-change']);
    nativeInput(el, '12');
    control(el).blur();
    expect(events).to.deep.equal(['change', 'lr-change']);
  });

  it('commits a native-input edit before an Enter submission, once', async () => {
    const form = await fixture<HTMLFormElement>(html`<form novalidate><lr-otp-input label="Code" length="4"></lr-otp-input><button type="submit">Go</button></form>`);
    const el = form.querySelector('lr-otp-input')!;
    await el.updateComplete;
    const order: string[] = [];
    el.addEventListener('change', () => order.push('change'));
    form.addEventListener('submit', (event) => { event.preventDefault(); order.push('submit'); });
    control(el).focus();
    nativeInput(el, '12');
    await dispatchEnterKeyAndSettle(control(el));
    // The browser's own blur-time native change for the same edit is not a second commit.
    control(el).dispatchEvent(new Event('change', { bubbles: true }));
    control(el).blur();
    expect(order).to.deep.equal(['change', 'submit']);
  });

  it('emits nothing for a paste identical to the current code', async () => {
    const el = await fixture<LyraOtpInput>(html`<lr-otp-input label="Code" length="4" value="1234"></lr-otp-input>`);
    const events = record(el, ['input', 'lr-input', 'lr-complete']);
    paste(el, '1234');
    await el.updateComplete;
    expect(events).to.deep.equal([]);
    paste(el, '5678');
    expect(el.value).to.equal('5678');
    expect(events.slice(0, 2)).to.deep.equal(['input', 'lr-input']);
  });
});

describe('lr-otp-input contained invalid paint', () => {
  it('paints the contained row, not each segment, when invalid', async () => {
    const el = await fixture<LyraOtpInput>(html`<lr-otp-input data-lr-theme-scope label="Code" length="2" required appearance="contained"
      style="--lr-transition-fast: 0s; --lr-otp-input-invalid-border-color: rgb(200, 0, 0)"></lr-otp-input>`);
    el.reportValidity();
    await el.updateComplete;
    expect(segments(el).every((segment) => hasPart(segment, 'invalid'))).to.equal(true);
    // reportValidity() focuses the field, so the first cell is active; the idle cell shows the rule.
    const idle = segments(el).find((segment) => !hasPart(segment, 'active'))!;
    expect(getComputedStyle(idle).borderTopColor).to.equal('rgba(0, 0, 0, 0)');
    const row = el.shadowRoot!.querySelector('[part~="segments"]')!;
    expect(getComputedStyle(row).borderTopColor).to.equal('rgb(200, 0, 0)');
  });
});

describe('lr-otp-input template whitespace', () => {
  it('renders no template whitespace under an inherited preserving white-space', async () => {
    const wrapper = await fixture<HTMLElement>(html`<div style="white-space: pre-wrap"><lr-otp-input label="Code"></lr-otp-input></div>`);
    await wrapper.querySelector('lr-otp-input')!.updateComplete;
    expect(renderedTemplateWhitespace(wrapper)).to.deep.equal([]);
  });
});

describe('lr-otp-input disablement with an uncommitted edit', () => {
  for (const target of ['host', 'fieldset'] as const) {
    it(`commits nothing when disabling its ${target} blurs the control`, async () => {
      const fieldset = await fixture<HTMLFieldSetElement>(html`<fieldset><lr-otp-input label="Code" length="4"></lr-otp-input></fieldset>`);
      const el = fieldset.querySelector('lr-otp-input')!;
      await el.updateComplete;
      control(el).focus();
      await waitUntil(() => el.shadowRoot!.activeElement === control(el), 'control focused');
      keydown(el, '1');
      const events = record(el, ['change', 'lr-change']);
      if (target === 'host') el.disabled = true;
      else fieldset.disabled = true;
      control(el).blur();
      await el.updateComplete;
      expect(events, 'disabled').to.deep.equal([]);
      if (target === 'host') el.disabled = false;
      else fieldset.disabled = false;
      await el.updateComplete;
      control(el).focus();
      control(el).blur();
      expect(events, 'the abandoned edit is not committed later').to.deep.equal([]);
    });
  }
});

describe('lr-otp-input active edge', () => {
  for (const appearance of ['outlined', 'filled', 'contained'] as const) {
    it(`keeps the active edge on the focused segment of an invalid ${appearance} field`, async () => {
      const el = await fixture<LyraOtpInput>(html`<lr-otp-input data-lr-theme-scope label="Code" length="2" required appearance=${appearance}
        style="--lr-transition-fast: 0s; --lr-otp-input-invalid-border-color: rgb(200, 0, 0); --lr-otp-input-active-border-color: rgb(0, 0, 200)"></lr-otp-input>`);
      control(el).focus();
      el.reportValidity();
      await el.updateComplete;
      const [active, idle] = segments(el);
      expect([hasPart(active!, 'active'), hasPart(active!, 'invalid'), hasPart(idle!, 'invalid')]).to.deep.equal([true, true, true]);
      expect(getComputedStyle(active!).borderTopColor).to.equal('rgb(0, 0, 200)');
      if (appearance !== 'contained') expect(getComputedStyle(idle!).borderTopColor).to.equal('rgb(200, 0, 0)');
    });
  }
});
