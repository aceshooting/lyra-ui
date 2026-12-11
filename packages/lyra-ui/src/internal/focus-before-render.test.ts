import { expect, fixture, html } from '@open-wc/testing';
import { LyraElement } from './lyra-element.js';
import { defineElement, tag } from './prefix.js';
import '../components/lr-button.js';
import '../components/lr-input.js';
import '../components/lr-textarea.js';
import '../components/lr-select.js';
import '../components/lr-combobox.js';
import '../components/lr-emoji-picker.js';
import '../components/lr-color-picker.js';
import '../components/lr-locale-picker.js';
import '../components/lr-rubric-form.js';
import '../components/lr-signature-pad.js';
import '../components/lr-code-editor.js';
import '../components/lr-slider.js';
import '../components/lr-toggle.js';
import '../components/lr-otp-input.js';
import '../components/lr-checkbox.js';
import '../components/lr-token-input.js';
import '../components/lr-time-range.js';
import '../components/lr-icon-button.js';
import '../components/lr-swatch-picker.js';
import '../components/lr-date-input.js';
import '../components/lr-date-time-input.js';
import '../components/lr-duration-input.js';
import '../components/lr-period-picker.js';
import '../components/lr-date-picker.js';
import '../components/lr-radio.js';
import '../components/lr-time-input.js';
import '../components/lr-switch.js';
import '../components/lr-phone-input.js';
import '../components/lr-country-picker.js';
import '../components/lr-model-select.js';

/** Each delegating control and the internal element its `focus()` forwards to. */
const TARGETS = [
  ['button', '[part~="base"]'],
  ['input', '[part="input"]'],
  ['textarea', '[part="textarea"]'],
  ['select', '[part="trigger"]'],
  ['combobox', '[part="combobox-input"]'],
  ['duration-input', 'input[part="input"]'],
  ['period-picker', 'button[part="trigger"]'],
] as const;

class NeverRenders extends LyraElement {
  calls = 0;
  protected override shouldUpdate(): boolean {
    return false;
  }
  override focus(options?: FocusOptions): void {
    if (this.deferFocusUntilRendered(options)) return;
    this.calls += 1;
  }
}
defineElement('focus-never-renders-probe', NeverRenders);

async function container(): Promise<HTMLDivElement> {
  return fixture<HTMLDivElement>(html`<div></div>`);
}

for (const [name, selector] of TARGETS) {
  it(`${name} honours focus() called before its first render`, async () => {
    const el = document.createElement(tag(name)) as LyraElement;
    (await container()).append(el);
    el.focus();
    el.focus({ preventScroll: true });
    await el.updateComplete;
    await Promise.resolve();
    expect(document.activeElement === el, 'host is the active element').to.be.true;
    expect(el.shadowRoot!.activeElement === el.shadowRoot!.querySelector(selector), 'inner target').to.be.true;
  });
}

it('date-time-input forwards initial focus through its date field to the native input', async () => {
  const host = await container();
  const el = document.createElement('lr-date-time-input');
  el.label = 'Appointment';
  host.append(el);
  expect(el.hasUpdated).to.equal(false);
  el.focus({ preventScroll: true });
  await el.updateComplete;
  const date = el.shadowRoot!.querySelector('lr-date-input')!;
  await date.updateComplete;
  const input = date.shadowRoot!.querySelector<HTMLInputElement>('input[part="input"]');
  expect(document.activeElement === el && el.shadowRoot!.activeElement === date).to.equal(true);
  expect(input !== null && date.shadowRoot!.activeElement === input).to.equal(true);
});

for (const name of ['duration-input', 'period-picker', 'date-time-input'] as const) {
  it(`${name} rechecks disabled before replaying focus and can be focused after re-enabling`, async () => {
    const host = await container();
    const outside = document.createElement('button');
    host.append(outside);
    outside.focus();
    const el = document.createElement(`lr-${name}` as const);
    host.append(el);
    el.focus();
    el.disabled = true;
    await el.updateComplete;
    expect(document.activeElement === outside).to.equal(true);
    el.disabled = false;
    await el.updateComplete;
    el.focus();
    expect(document.activeElement === el).to.equal(true);
  });
}

it('keeps a disabled control unfocused when focus() was queued before render', async () => {
  const el = document.createElement(tag('input')) as LyraElement;
  el.setAttribute('disabled', '');
  (await container()).append(el);
  el.focus();
  await el.updateComplete;
  await Promise.resolve();
  expect(document.activeElement === el).to.be.false;
});

it('drops a queued focus when the control disconnects before its first render', async () => {
  const host = await container();
  const el = document.createElement(tag('button')) as LyraElement;
  el.textContent = 'Save';
  host.append(el);
  el.focus();
  el.remove();
  host.append(el);
  await el.updateComplete;
  await Promise.resolve();
  expect(document.activeElement === el).to.be.false;
});

it('replays a queued focus once even when the element never renders', async () => {
  const el = document.createElement(tag('focus-never-renders-probe')) as NeverRenders;
  (await container()).append(el);
  el.focus();
  await el.updateComplete;
  await Promise.resolve();
  await Promise.resolve();
  expect(el.calls).to.equal(1);
});

/** Every other delegating form control: a pre-render focus() is queued, then lands inside it. */
const QUEUED = [
  'emoji-picker', 'color-picker', 'locale-picker', 'signature-pad', 'code-editor', 'slider', 'toggle',
  'otp-input', 'checkbox', 'token-input', 'time-range', 'icon-button', 'date-input', 'date-picker',
  'time-input', 'switch', 'phone-input', 'country-picker', 'model-select',
];
for (const name of QUEUED) {
  it(`${name} applies a focus() queued before its first render`, async () => {
    const el = document.createElement(tag(name)) as LyraElement;
    if ('label' in el) el.setAttribute('label', 'Field');
    else el.textContent = 'Field';
    // Flag glyphs need an optional peer this suite does not install.
    if (name === 'locale-picker') el.setAttribute('without-flags', '');
    (await container()).append(el);
    el.focus();
    await el.updateComplete;
    await Promise.resolve();
    expect(document.activeElement === el, 'host contains focus').to.be.true;
  });
}

/** Controls whose focus target needs content: the queued call replays without a target. */
for (const name of ['rubric-form', 'swatch-picker', 'radio']) {
  it(`${name} replays a queued focus() harmlessly when it has nothing to focus`, async () => {
    const el = document.createElement(tag(name)) as LyraElement;
    (await container()).append(el);
    el.focus();
    await el.updateComplete;
    await Promise.resolve();
    expect(el.hasUpdated).to.be.true;
  });
}

it('blur() before the first render cancels a queued focus', async () => {
  const el = document.createElement(tag('button')) as LyraElement;
  el.textContent = 'Save';
  (await container()).append(el);
  el.focus();
  el.blur();
  await el.updateComplete;
  await Promise.resolve();
  expect(document.activeElement === el).to.be.false;
  expect(Object.prototype.hasOwnProperty.call(el, 'blur'), 'no instance blur left behind').to.be.false;
});

it('a queued focus never steals focus that moved elsewhere before the first render', async () => {
  const host = await container();
  const other = document.createElement('input');
  host.append(other);
  const el = document.createElement(tag('input')) as LyraElement;
  host.append(el);
  el.focus();
  other.focus();
  await el.updateComplete;
  await Promise.resolve();
  expect(document.activeElement === other).to.be.true;
});

it('a first update that throws drops the queued focus without an extra rejection', async () => {
  class ThrowsOnRender extends LyraElement {
    calls = 0;
    protected override update(changed: Map<PropertyKey, unknown>): void {
      super.update(changed);
      throw new Error('render failed');
    }
    override focus(options?: FocusOptions): void {
      if (this.deferFocusUntilRendered(options)) return;
      this.calls += 1;
    }
  }
  defineElement('focus-throws-probe', ThrowsOnRender);
  const unhandled: unknown[] = [];
  const onUnhandled = (event: PromiseRejectionEvent): void => {
    unhandled.push(event.reason);
    event.preventDefault();
  };
  const onError = (event: ErrorEvent): void => event.preventDefault();
  window.addEventListener('unhandledrejection', onUnhandled);
  window.addEventListener('error', onError);
  try {
    const el = document.createElement(tag('focus-throws-probe')) as ThrowsOnRender;
    (await container()).append(el);
    el.focus();
    await el.updateComplete.catch(() => undefined);
    await new Promise((resolve) => setTimeout(resolve, 50));
    expect(el.calls).to.equal(0);
    expect(unhandled.length, 'unhandled rejections').to.equal(0);
  } finally {
    window.removeEventListener('unhandledrejection', onUnhandled);
    window.removeEventListener('error', onError);
  }
});

it('preserves a newer focus destination within the same application shadow root', async () => {
  const host = await container();
  const root = host.attachShadow({ mode: 'open' });
  const first = document.createElement('button');
  const second = document.createElement('button');
  root.append(first, second);
  first.focus();
  const el = document.createElement(tag('input')) as LyraElement;
  root.append(el);
  el.focus();
  second.focus();
  await el.updateComplete;
  await Promise.resolve();
  expect(root.activeElement === second).to.equal(true);
});

it('reports a focus() override that throws on replay instead of leaving a stray rejection', async () => {
  class ThrowsOnReplay extends LyraElement {
    override focus(options?: FocusOptions): void {
      if (this.deferFocusUntilRendered(options)) return;
      throw new Error('focus target missing');
    }
  }
  defineElement('focus-replay-throws-probe', ThrowsOnReplay);
  const reported: unknown[] = [];
  const unhandled: unknown[] = [];
  const onUnhandled = (event: PromiseRejectionEvent): void => { unhandled.push(event.reason); event.preventDefault(); };
  const descriptor = Object.getOwnPropertyDescriptor(globalThis, 'reportError');
  Object.defineProperty(globalThis, 'reportError', { configurable: true, writable: true, value: (error: unknown) => { reported.push(error); } });
  window.addEventListener('unhandledrejection', onUnhandled);
  try {
    const el = document.createElement(tag('focus-replay-throws-probe')) as ThrowsOnReplay;
    (await container()).append(el);
    el.focus();
    await el.updateComplete;
    await new Promise((resolve) => setTimeout(resolve, 20));
    expect(reported.map((error) => (error as Error).message)).to.deep.equal(['focus target missing']);
    expect(unhandled.length, 'unhandled rejections').to.equal(0);
  } finally {
    window.removeEventListener('unhandledrejection', onUnhandled);
    if (descriptor) Object.defineProperty(globalThis, 'reportError', descriptor);
    else Reflect.deleteProperty(globalThis, 'reportError');
  }
});

it('keeps a caller-assigned instance blur() while a focus is queued', async () => {
  const el = document.createElement(tag('input')) as LyraElement;
  let blurred = 0;
  const own = (): void => { blurred += 1; };
  Object.defineProperty(el, 'blur', { configurable: true, writable: true, value: own });
  (await container()).append(el);
  el.focus();
  expect(el.blur === own).to.equal(true);
  el.blur();
  expect(blurred).to.equal(1);
  await el.updateComplete;
  await Promise.resolve();
  expect(el.blur === own).to.equal(true);
});
