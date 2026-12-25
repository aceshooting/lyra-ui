import { expect, fixture } from '@open-wc/testing';
import { expectStaleAttribute } from '../../../../test/expected-stale-attributes.js';
import { html, unsafeStatic } from 'lit/static-html.js';
import { fetchedModule } from '../../../../test/resource-entries.js';
import { LyraNumberInput } from '../../lr-number-input.js';
import { captureConsoleWarnings } from '../../../../test/expected-dev-warnings.js';
import '../../lr-native-time-input.js';
import '../../lr-recurrence-input.js';
import type { LyraInput } from './input.class.js';

const cases = [
  ['lr-number-input', 'number', '5'],
  ['lr-native-time-input', 'time', '09:00'],
  ['lr-recurrence-input', 'text', '0 9 * * MON'],
] as const;

// An authored type (or password attribute) on a fixed-type field stays inert since 39.0.0.
for (const [tag] of cases) for (const name of ['type', 'password-toggle', 'password-visible']) expectStaleAttribute(tag, name);

const native = (el: Element): HTMLInputElement => el.shadowRoot!.querySelector('input')!;

// First in the file: later tests load `lr-input`.
it('loads neither the lr-input class nor the password styles for the fixed-type fields', () => {
  const control = '/input-shared.ts';
  expect(fetchedModule('/input.class.ts', { control })).to.equal(false);
  expect(fetchedModule('/password-toggle.styles.ts', { control })).to.equal(false);
});

for (const [tag, type, value] of cases) {
  it(`${tag} has a fixed ${type} type and no password reveal surface`, async () => {
    const el = await fixture<HTMLElement & { type: string; value: string; updateComplete: Promise<unknown> }>(html`
      <${unsafeStatic(tag)} label="Field" type="password" value=${value} password-toggle password-visible>
        <span slot="show-password-icon">Show</span><span slot="hide-password-icon">Hide</span>
      </${unsafeStatic(tag)}>`);
    expect(el.type).to.equal(type);
    expect(native(el).type).to.equal(type);
    el.setAttribute('type', 'email');
    await el.updateComplete;
    expect(el.type).to.equal(type);
    expect(native(el).type).to.equal(type);
    expect(el.value).to.equal(value);
    for (const member of ['passwordToggle', 'passwordVisible']) expect(member in el, member).to.equal(false);
    expect(el.shadowRoot!.querySelectorAll('[part~="password-toggle"], slot[name$="password-icon"]').length).to.equal(0);
  });

  it(`${tag} ignores a type write without throwing and warns once when it differs`, async () => {
    const el = await fixture<HTMLElement & { type: string; updateComplete: Promise<unknown> }>(html`
      <${unsafeStatic(tag)} label="Field" value=${value}></${unsafeStatic(tag)}>`);
    expect(await captureConsoleWarnings(() => { el.type = type; })).to.have.length(0);
    const warnings = await captureConsoleWarnings(async () => {
      el.type = 'password';
      el.type = 'email';
      await el.updateComplete;
    });
    expect(warnings).to.have.length(1);
    expect(String(warnings[0]![0])).to.include(tag);
    expect(el.type).to.equal(type);
    expect(native(el).type).to.equal(type);
    expect(el.hasAttribute('type')).to.equal(false);
  });

  it(`${tag} reflects no type attribute when none is authored`, async () => {
    const el = await fixture(html`<${unsafeStatic(tag)} label="Field"></${unsafeStatic(tag)}>`);
    expect(el.hasAttribute('type')).to.equal(false);
  });
}

it('ignores a type assigned before the element is upgraded', async () => {
  class LateNumberInput extends LyraNumberInput {}
  const el = document.createElement('late-number-input') as LyraNumberInput;
  Reflect.set(el, 'type', 'password');
  document.body.append(el);
  const warnings = await captureConsoleWarnings(() => customElements.define('late-number-input', LateNumberInput));
  try {
    await el.updateComplete;
    expect(warnings).to.have.length(1);
    expect(el.type).to.equal('number');
    expect(native(el).type).to.equal('number');
    expect(await captureConsoleWarnings(() => {
      // @ts-expect-error A different literal is rejected at compile time.
      el.type = 'text';
    })).to.have.length(1);
    expect(el.type).to.equal('number');
  } finally {
    el.remove();
  }
});

it('drops the text-only lr-input members from number and recurrence fields', () => {
  for (const member of ['keypadCommit', 'mask', 'formatValue', 'parseValue']) {
    expect(member in document.createElement('lr-number-input'), member).to.equal(false);
    expect(member in document.createElement('lr-recurrence-input'), member).to.equal(false);
  }
  expect('keypad' in document.createElement('lr-number-input')).to.equal(true);
  expect('noSpinButtons' in document.createElement('lr-number-input')).to.equal(true);
});

it('keeps the settable type and the whole password surface on lr-input', async () => {
  await import('../../lr-input.js');
  const el = await fixture<LyraInput>(html`<lr-input label="Secret" type="password" password-toggle value="abc">
    <span slot="show-password-icon">Show</span><span slot="hide-password-icon">Hide</span></lr-input>`);
  const button = el.shadowRoot!.querySelector<HTMLButtonElement>('[part="password-toggle"]')!;
  expect(button.previousElementSibling === native(el), 'the action follows the field').to.equal(true);
  expect(button.getAttribute('aria-label')).to.equal('Show password');
  expect(getComputedStyle(button).cursor).to.equal('pointer');
  expect(button.querySelector('slot[name="show-password-icon"]') !== null).to.equal(true);
  button.click();
  await el.updateComplete;
  expect(el.passwordVisible).to.equal(true);
  expect(native(el).type).to.equal('text');
  expect(button.getAttribute('aria-label')).to.equal('Hide password');
  expect(button.querySelector('slot[name="hide-password-icon"]') !== null).to.equal(true);
  el.type = 'email';
  await el.updateComplete;
  expect(el.getAttribute('type')).to.equal('email');
  expect(native(el).type).to.equal('email');
  expect(el.shadowRoot!.querySelectorAll('[part="password-toggle"]').length).to.equal(0);
});
