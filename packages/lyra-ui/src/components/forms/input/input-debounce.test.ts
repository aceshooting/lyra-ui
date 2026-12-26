import { fixture, expect, html, waitUntil } from '@open-wc/testing';
import '../../lr-input.js';
import '../../lr-button.js';
import '../../lr-number-input.js';
import type { LyraInput } from './input.class.js';

describe('lr-input debounce', () => {
  // A 40ms debounce with waits of 2.5x it keeps the timing contract while the suite stays fast.
  for (const replacement of ['normalized', 'initial']) {
    it(`reports the native edit alone when a controlled listener writes "${replacement}"`, async () => {
      const el = await fixture<LyraInput>(html`
        <lr-input debounce="40" value="initial" aria-label="Controlled"></lr-input>
      `);
      const native = el.shadowRoot!.querySelector('input')!;
      const edit: string[] = [];
      const settled: string[] = [];
      el.addEventListener('input', () => { el.value = replacement; }, { once: true });
      el.addEventListener('lr-input', (event) => edit.push(event.detail.value));
      el.addEventListener('lr-input-settled', (event) => settled.push(event.detail.value));

      native.value = 'edited';
      native.dispatchEvent(new Event('input', { bubbles: true }));
      await el.updateComplete;
      expect(edit).to.deep.equal(['edited']);
      expect(el.value).to.equal(replacement);
      expect(native.value).to.equal(replacement);
      // wait-reason: a cancelled settle must stay silent past the debounce window
      await new Promise<void>((resolve) => setTimeout(resolve, 100));
      expect(settled).to.deep.equal([]);
    });
  }

  it('debounces exactly one lr-input-settled one debounce interval after the last keystroke, while input/lr-input still fire per keystroke', async () => {
    const el = (await fixture(html`<lr-input debounce="40" aria-label="Search"></lr-input>`)) as LyraInput;
    const input = el.shadowRoot!.querySelector('input') as HTMLInputElement;
    const settled: CustomEvent[] = [];
    const rawInputs: string[] = [];
    el.addEventListener('lr-input-settled', (event) => settled.push(event as CustomEvent));
    el.addEventListener('lr-input', () => rawInputs.push(el.value));

    for (const next of ['a', 'ab', 'abc']) {
      input.value = next;
      input.dispatchEvent(new Event('input', { bubbles: true }));
      await el.updateComplete;
    }
    expect(rawInputs).to.deep.equal(['a', 'ab', 'abc']);
    expect(settled).to.have.length(0);

    await waitUntil(() => settled.length === 1, 'debounced settle fires once');
    expect(settled).to.have.length(1);
    expect(settled[0]!.detail).to.deep.equal({ value: 'abc' });
    expect(settled[0]!.cancelable).to.be.false;
  });

  it('flushes a pending debounce immediately on blur, with no dropped keystroke and no later stray settle', async () => {
    const el = (await fixture(html`<lr-input debounce="40" aria-label="Search"></lr-input>`)) as LyraInput;
    const input = el.shadowRoot!.querySelector('input') as HTMLInputElement;
    const settled: CustomEvent[] = [];
    el.addEventListener('lr-input-settled', (event) => settled.push(event as CustomEvent));

    input.focus();
    input.value = 'zz';
    input.dispatchEvent(new Event('input', { bubbles: true }));
    await el.updateComplete;
    expect(settled).to.have.length(0);

    el.blur();
    await el.updateComplete;
    expect(settled).to.have.length(1);
    expect(settled[0]!.detail).to.deep.equal({ value: 'zz' });

    // wait-reason: asserting no settle fires after the 40 ms debounce window (negative assertion)
    await new Promise((resolve) => setTimeout(resolve, 70));
    expect(settled).to.have.length(1);
  });

  it('flushes a pending debounce immediately on Enter and on the native change event', async () => {
    const form = (await fixture(html`<form><lr-input debounce="40" aria-label="Search"></lr-input></form>`)) as HTMLFormElement;
    form.addEventListener('submit', (event) => event.preventDefault());
    const el = form.querySelector('lr-input') as LyraInput;
    const input = el.shadowRoot!.querySelector('input') as HTMLInputElement;
    const settled: CustomEvent[] = [];
    el.addEventListener('lr-input-settled', (event) => settled.push(event as CustomEvent));

    input.value = 'aa';
    input.dispatchEvent(new Event('input', { bubbles: true }));
    await el.updateComplete;
    input.dispatchEvent(
      new KeyboardEvent('keydown', { key: 'Enter', bubbles: true, composed: true, cancelable: true })
    );
    await el.updateComplete;
    expect(settled).to.have.length(1);
    expect(settled[0]!.detail).to.deep.equal({ value: 'aa' });

    input.value = 'bb';
    input.dispatchEvent(new Event('input', { bubbles: true }));
    await el.updateComplete;
    input.dispatchEvent(new Event('change', { bubbles: true }));
    await el.updateComplete;
    expect(settled).to.have.length(2);
    expect(settled[1]!.detail).to.deep.equal({ value: 'bb' });
  });

  it('does not cancel a pending debounce when a programmatic write re-binds the identical value (controlled-input pattern)', async () => {
    const el = (await fixture(html`<lr-input debounce="40" aria-label="Search"></lr-input>`)) as LyraInput;
    const input = el.shadowRoot!.querySelector('input') as HTMLInputElement;
    const settled: CustomEvent[] = [];
    el.addEventListener('lr-input-settled', (event) => settled.push(event as CustomEvent));

    input.value = 'typed';
    input.dispatchEvent(new Event('input', { bubbles: true }));
    await el.updateComplete;

    // The idiomatic controlled-input pattern: a framework template re-writes the value it was
    // just handed back on the very next microtask (e.g. a Lit `.value=${state}` binding fed from
    // this same input's own `lr-input` handler). That echo must not cancel the in-flight debounce.
    await Promise.resolve();
    el.value = 'typed';
    await el.updateComplete;

    expect(settled, 'a same-value rebind must not cancel the pending settle').to.have.length(0);
    await waitUntil(() => settled.length === 1, 'same-value rebind settle fires');
    expect(settled).to.have.length(1);
    expect(settled[0]!.detail).to.deep.equal({ value: 'typed' });
  });

  it('treats a null/undefined programmatic write as equal to an already-empty pending value (normalization)', async () => {
    const el = (await fixture(html`<lr-input debounce="40" aria-label="Search"></lr-input>`)) as LyraInput;
    const input = el.shadowRoot!.querySelector('input') as HTMLInputElement;
    const settled: CustomEvent[] = [];
    el.addEventListener('lr-input-settled', (event) => settled.push(event as CustomEvent));

    input.value = '';
    input.dispatchEvent(new Event('input', { bubbles: true }));
    await el.updateComplete;

    el.value = null;
    await el.updateComplete;

    expect(settled, 'a null write matching an already-empty pending value must not cancel').to.have.length(0);
    // wait-reason: asserting no settle fires after the 40 ms debounce window (negative assertion)
    await new Promise((resolve) => setTimeout(resolve, 70));
    expect(settled).to.have.length(1);
    expect(settled[0]!.detail).to.deep.equal({ value: '' });
  });

  it('cancels a pending debounce on a programmatic value write that actually changes the value, with no stray settle', async () => {
    const el = (await fixture(html`<lr-input debounce="40" aria-label="Search"></lr-input>`)) as LyraInput;
    const input = el.shadowRoot!.querySelector('input') as HTMLInputElement;
    const settled: CustomEvent[] = [];
    el.addEventListener('lr-input-settled', (event) => settled.push(event as CustomEvent));

    input.value = 'typed';
    input.dispatchEvent(new Event('input', { bubbles: true }));
    await el.updateComplete;

    el.value = 'x';
    await el.updateComplete;

    // wait-reason: asserting no settle fires after the 40 ms debounce window (negative assertion)
    await new Promise((resolve) => setTimeout(resolve, 70));
    expect(settled).to.have.length(0);
    expect(el.value).to.equal('x');
  });

  it('cancels a pending debounce on the built-in clear button, and on disconnect', async () => {
    const el = (await fixture(html`<lr-input debounce="40" clearable aria-label="Search"></lr-input>`)) as LyraInput;
    const input = el.shadowRoot!.querySelector('input') as HTMLInputElement;
    const settled: CustomEvent[] = [];
    el.addEventListener('lr-input-settled', (event) => settled.push(event as CustomEvent));

    input.value = 'typed';
    input.dispatchEvent(new Event('input', { bubbles: true }));
    await el.updateComplete;
    (el.shadowRoot!.querySelector('[part="clear-button"]') as HTMLButtonElement).click();
    await el.updateComplete;
    // wait-reason: asserting no settle fires after the 40 ms debounce window (negative assertion)
    await new Promise((resolve) => setTimeout(resolve, 70));
    expect(settled).to.have.length(0);

    const second = (await fixture(html`<lr-input debounce="40" aria-label="Search"></lr-input>`)) as LyraInput;
    const secondInput = second.shadowRoot!.querySelector('input') as HTMLInputElement;
    second.addEventListener('lr-input-settled', (event) => settled.push(event as CustomEvent));
    secondInput.value = 'typed';
    secondInput.dispatchEvent(new Event('input', { bubbles: true }));
    await second.updateComplete;
    second.remove();
    // wait-reason: asserting no settle fires after the 40 ms debounce window (negative assertion)
    await new Promise((resolve) => setTimeout(resolve, 70));
    expect(settled).to.have.length(0);
  });

  it('never fires lr-input-settled with debounce unset or 0 -- byte-identical to today (unset-regression)', async () => {
    for (const markup of [
      html`<lr-input aria-label="Search"></lr-input>`,
      html`<lr-input debounce="0" aria-label="Search"></lr-input>`,
    ]) {
      const el = (await fixture(markup)) as LyraInput;
      const input = el.shadowRoot!.querySelector('input') as HTMLInputElement;
      const settled: CustomEvent[] = [];
      const rawInputs: string[] = [];
      el.addEventListener('lr-input-settled', (event) => settled.push(event as CustomEvent));
      el.addEventListener('lr-input', () => rawInputs.push(el.value));

      input.value = 'abc';
      input.dispatchEvent(new Event('input', { bubbles: true }));
      await el.updateComplete;
      expect(rawInputs).to.deep.equal(['abc']);

      // wait-reason: asserting no settle ever fires with debounce unset or 0 (negative assertion)
      await new Promise((resolve) => setTimeout(resolve, 70));
      expect(settled).to.have.length(0);
    }
  });
});

describe('lr-input native value views', () => {
  it('round-trips valueAsDate and valueAsNumber through the native input', async () => {
    const el = (await fixture(html`<lr-input type="date"></lr-input>`)) as LyraInput;
    expect(el.valueAsDate).to.equal(null);
    expect(Number.isNaN(el.valueAsNumber)).to.equal(true);

    el.valueAsDate = new Date(Date.UTC(2024, 4, 17));
    await el.updateComplete;
    expect(el.value).to.equal('2024-05-17');
    expect(el.valueAsDate?.toISOString()).to.equal('2024-05-17T00:00:00.000Z');
    expect(el.valueAsNumber).to.equal(Date.UTC(2024, 4, 17));

    el.valueAsDate = null;
    await el.updateComplete;
    expect(el.value).to.equal('');

    const number = (await fixture(html`<lr-input type="number"></lr-input>`)) as LyraInput;
    number.valueAsNumber = 42;
    await number.updateComplete;
    expect(number.value).to.equal('42');
    expect(number.valueAsNumber).to.equal(42);

    // A programmatic `value` write must be visible to the native views without a re-render.
    number.value = '7';
    expect(number.valueAsNumber).to.equal(7);
  });
});

const matchShadowHostTag = 'lr-input-match-shadow-host-fixture';

if (!customElements.get(matchShadowHostTag)) {
  customElements.define(
    matchShadowHostTag,
    class extends HTMLElement {
      connectedCallback(): void {
        this.attachShadow({ mode: 'open' }).innerHTML =
          '<lr-input id="nested-password" value="secret-nested"></lr-input>';
      }
    },
  );
}

describe('lr-input match constraint', () => {
  it('reports a localized mismatch when match (an id) points at a sibling with a different value', async () => {
    const form = await fixture<HTMLFormElement>(html`
      <form>
        <lr-input id="password" aria-label="Password" value="hunter2"></lr-input>
        <lr-input id="confirm" aria-label="Confirm" match="password" value="hunter3"></lr-input>
      </form>
    `);
    const confirm = form.querySelector('#confirm') as LyraInput;
    expect(confirm.checkValidity()).to.be.false;
    expect(confirm.validationMessage).to.equal('The values do not match.');

    confirm.value = 'hunter2';
    await confirm.updateComplete;
    expect(confirm.checkValidity()).to.be.true;
  });

  it('accepts a direct element reference in addition to an id', async () => {
    const form = await fixture<HTMLFormElement>(html`
      <form>
        <lr-input id="password" aria-label="Password" value="hunter2"></lr-input>
        <lr-input id="confirm" aria-label="Confirm" value="hunter3"></lr-input>
      </form>
    `);
    const password = form.querySelector('#password') as LyraInput;
    const confirm = form.querySelector('#confirm') as LyraInput;
    confirm.match = password;
    await confirm.updateComplete;
    expect(confirm.checkValidity()).to.be.false;

    confirm.value = 'hunter2';
    await confirm.updateComplete;
    expect(confirm.checkValidity()).to.be.true;
  });

  it('re-validates the moment the referenced field changes, without touching the constrained field', async () => {
    const form = await fixture<HTMLFormElement>(html`
      <form>
        <lr-input id="password" aria-label="Password" value="hunter2"></lr-input>
        <lr-input id="confirm" aria-label="Confirm" match="password" value="hunter2"></lr-input>
      </form>
    `);
    const password = form.querySelector('#password') as LyraInput;
    const confirm = form.querySelector('#confirm') as LyraInput;
    expect(confirm.checkValidity(), 'starts matching').to.be.true;

    password.value = 'hunter2-changed';
    password.input!.dispatchEvent(new Event('input', { bubbles: true, composed: true }));
    expect(confirm.checkValidity(), 'the sibling edit alone must invalidate confirm').to.be.false;

    password.value = 'hunter2';
    password.input!.dispatchEvent(new Event('input', { bubbles: true, composed: true }));
    expect(confirm.checkValidity()).to.be.true;
  });

  it('stays valid against a dangling reference instead of permanently blocking submission', async () => {
    const el = (await fixture(html`
      <lr-input aria-label="Confirm" match="does-not-exist" value="anything"></lr-input>
    `)) as LyraInput;
    expect(el.checkValidity()).to.be.true;
  });

  it('resolves an element-reference match across a shadow boundary', async () => {
    const root = await fixture<HTMLElement>(html`
      <div>
        <lr-input-match-shadow-host-fixture></lr-input-match-shadow-host-fixture>
        <lr-input id="confirm" aria-label="Confirm" value="secret-outer"></lr-input>
      </div>
    `);
    const shadowHost = root.querySelector(matchShadowHostTag)!;
    const nestedPassword = shadowHost.shadowRoot!.querySelector('#nested-password') as LyraInput;
    const confirm = root.querySelector('#confirm') as LyraInput;
    confirm.match = nestedPassword;
    await confirm.updateComplete;
    expect(confirm.checkValidity()).to.be.false;

    confirm.value = 'secret-nested';
    await confirm.updateComplete;
    expect(confirm.checkValidity()).to.be.true;
  });

  it('survives formResetCallback: the constraint re-evaluates against the restored default value', async () => {
    const form = await fixture<HTMLFormElement>(html`
      <form>
        <lr-input id="password" aria-label="Password" value="hunter2"></lr-input>
        <lr-input id="confirm" aria-label="Confirm" match="password" value="hunter2"></lr-input>
      </form>
    `);
    const confirm = form.querySelector('#confirm') as LyraInput;
    expect(confirm.checkValidity(), 'matches before reset').to.be.true;

    // Edit it away from the default, mismatching the sibling.
    confirm.value = 'typo';
    await confirm.updateComplete;
    expect(confirm.checkValidity(), 'edited away from the default mismatches').to.be.false;

    form.reset();
    await confirm.updateComplete;
    expect(confirm.value).to.equal('hunter2');
    expect(confirm.checkValidity(), 'the restored default matches the sibling again').to.be.true;
  });
});

describe('lr-input motion preference and type normalization', () => {
  it('drops the opt-in field transition under data-lr-motion="reduce"', async () => {
    const response = await fetch(new URL('../../../preferences.css', import.meta.url));
    expect(response.ok).to.equal(true);
    const preferenceSheet = new CSSStyleSheet();
    preferenceSheet.replaceSync(await response.text());
    const previousSheets = document.adoptedStyleSheets;
    document.adoptedStyleSheets = [...previousSheets, preferenceSheet];
    try {
      const scope = await fixture<HTMLElement>(html`<div style="--lr-form-control-transition: border-color 1s">
        <div data-lr-motion="system"><lr-input id="system" label="System"></lr-input></div>
        <div data-lr-motion="reduce"><lr-input id="reduce" label="Reduced"></lr-input></div>
      </div>`);
      const wrapper = (id: string): HTMLElement => scope.querySelector<LyraInput>(`#${id}`)!.shadowRoot!.querySelector<HTMLElement>('[part~="input-wrapper"]')!;
      if (!matchMedia('(prefers-reduced-motion: reduce)').matches) {
        expect(getComputedStyle(wrapper('system')).transitionProperty).to.equal('border-color');
      }
      expect(getComputedStyle(wrapper('reduce')).transitionProperty).to.equal('none');
    } finally {
      document.adoptedStyleSheets = previousSheets;
    }
  });

  it('repairs an unsupported reflected type that normalizes to the current type', async () => {
    const el = await fixture<LyraInput>(html`<lr-input label="Name"></lr-input>`);
    el.setAttribute('type', 'bogus');
    await el.updateComplete;
    expect(el.type).to.equal('text');
    expect(el.getAttribute('type')).to.equal('text');
    el.type = 'email';
    el.setAttribute('type', 'bogus');
    await el.updateComplete;
    expect([el.type, el.getAttribute('type')]).to.deep.equal(['text', 'text']);
  });
});

for (const [name, template, button] of [
  ['stepper click', html`<lr-number-input debounce="40" value="4" label="Amount"></lr-number-input>`, '[part~="stepper-increment"]'],
  ['keypad key', html`<lr-input keypad debounce="40" value="4" label="Code"></lr-input>`, '[part="keypad-key"]'],
] as const) {
  it(`settles nothing for a ${name} whose change request was vetoed`, async () => {
    const el = await fixture<LyraInput>(template);
    const settled: string[] = [];
    let requests = 0;
    el.addEventListener('lr-input-settled', (event) => settled.push(event.detail.value));
    el.addEventListener('lr-change-request', (event) => {
      requests += 1;
      if (requests === 1) event.preventDefault();
    });
    const press = (): void => el.shadowRoot!.querySelector<HTMLButtonElement>(button)!.click();
    press();
    expect(requests).to.equal(1);
    expect(el.value).to.equal('4');
    // wait-reason: the rejected value must stay silent past the debounce window
    await new Promise<void>((resolve) => setTimeout(resolve, 120));
    expect(settled).to.deep.equal([]);
    press();
    await waitUntil(() => settled.length === 1);
    expect(settled).to.deep.equal([el.value]);
  });
}

it('still settles an accepted step when the next step is vetoed within the debounce', async () => {
  const el = await fixture<LyraInput>(html`<lr-number-input debounce="60" value="4" label="Amount"></lr-number-input>`);
  const settled: string[] = [];
  let requests = 0;
  el.addEventListener('lr-input-settled', (event) => settled.push(event.detail.value));
  el.addEventListener('lr-change-request', (event) => {
    requests += 1;
    if (requests === 2) event.preventDefault();
  });
  const step = el.shadowRoot!.querySelector<HTMLButtonElement>('[part~="stepper-increment"]')!;
  step.click();
  step.click();
  expect([requests, el.value]).to.deep.equal([2, '5']);
  await waitUntil(() => settled.length > 0, 'the accepted step never settled');
  expect(settled).to.deep.equal(['5']);
});
