import { fixture, expect, html, oneEvent, waitUntil } from '@open-wc/testing';
import { assertInvalidAlias } from '../../../../test/contracts/invalid-alias.js';
import { hoverUntilMatched, resetMouse, sendMouse, settlePointer } from '../../../../test/wtr-mouse.js';
import '../../lr-input.js';
import '../../lr-button.js';
import type { LyraInput } from './input.class.js';
import { styles } from './input.styles.js';

type DescribedInput = HTMLInputElement & {
  ariaDescribedByElements?: readonly Element[] | null;
};

function hasDescribedByElementReflection(input: HTMLInputElement): boolean {
  return Reflect.has(input, 'ariaDescribedByElements');
}

function describedByIds(input: HTMLInputElement): string[] {
  if (hasDescribedByElementReflection(input)) {
    return Array.from((input as DescribedInput).ariaDescribedByElements ?? [])
      .map((element) => element.id);
  }
  return input.getAttribute('aria-describedby')?.match(/\S+/g) ?? [];
}

describe('lr-input', () => {
  it('applies the documented resting action color to clear and password actions', async () => {
    const wrapper = await fixture<HTMLDivElement>(html`
      <div style="--lr-input-action-color: rgb(1, 2, 3)">
        <lr-input type="password" password-toggle value="secret"></lr-input>
        <lr-input clearable value="clear me"></lr-input>
      </div>
    `);
    const password = wrapper.querySelector<LyraInput>('lr-input[type="password"]');
    const clearable = wrapper.querySelector<LyraInput>('lr-input[clearable]');
    if (!password || !clearable) throw new Error('Both input action fixtures were not rendered.');
    for (const [el, part] of [
      [password, 'password-toggle'],
      [clearable, 'clear-button'],
    ] as const) {
      const action = el.shadowRoot!.querySelector<HTMLElement>(`[part~="${part}"]`)!;
      expect(getComputedStyle(action).color, part).to.equal('rgb(1, 2, 3)');
    }
  });

  it('uses the component-scoped focus border hook inherited from an ancestor', async () => {
    const wrapper = await fixture<HTMLDivElement>(html`
      <div style="--lr-input-focus-border-color: rgb(1, 2, 3)">
        <lr-input aria-label="Name"></lr-input>
      </div>
    `);
    const el = wrapper.querySelector('lr-input') as LyraInput;
    el.shadowRoot!.querySelector<HTMLInputElement>('[part="input"]')!.focus();
    const row = el.shadowRoot!.querySelector<HTMLElement>('[part~="input-wrapper"]')!;
    expect(getComputedStyle(row).borderTopColor).to.equal('rgb(1, 2, 3)');
  });

  it('emits one cancelable lr-invalid for a failed check and stays silent once valid', async () => {
    const el = (await fixture(html`<lr-input required aria-label="Name"></lr-input>`)) as LyraInput;
    const aliases = assertInvalidAlias(el, { native: 'ignore' });

    el.value = 'Ada';
    expect(el.checkValidity()).to.be.true;
    expect(aliases).to.have.lengthOf(1);
  });

  it('forwards preventDefault() on lr-invalid to the native invalid event', async () => {
    const el = (await fixture(html`<lr-input required aria-label="Name"></lr-input>`)) as LyraInput;
    assertInvalidAlias(el, { alias: 'cancel', native: 'cancelled', nativeCancelable: true });
  });

  it('leaves the native invalid event alone when the alias is not cancelled', async () => {
    const el = (await fixture(html`<lr-input required aria-label="Name"></lr-input>`)) as LyraInput;
    assertInvalidAlias(el, { alias: 'ignore' });
  });

  it('bars constraint validation while disabled, fieldset-disabled or readonly', async () => {
    // A native <input required disabled> and <input required readonly> match neither :valid nor
    // :invalid, so a barred lyra control must not raise valueMissing or publish
    // :state(invalid)/:state(user-invalid) either -- otherwise the documented
    // `lr-input:state(user-invalid) { ... }` error styling paints every disabled required field.
    const el = (await fixture(
      html`<lr-input required aria-label="Name" disabled></lr-input>`,
    )) as LyraInput;
    expect(el.validity.valueMissing, 'disabled + required').to.be.false;
    expect(el.validity.valid).to.be.true;
    expect(el.matches(':state(invalid)'), 'disabled must not be :state(invalid)').to.be.false;
    el.reportValidity();
    expect(el.matches(':state(user-invalid)'), 'disabled must not be :state(user-invalid)').to.be.false;

    el.disabled = false;
    await el.updateComplete;
    expect(el.validity.valueMissing, 'enabled again').to.be.true;
    expect(el.matches(':state(invalid)')).to.be.true;

    el.readonly = true;
    await el.updateComplete;
    expect(el.validity.valueMissing, 'readonly + required').to.be.false;
    expect(el.matches(':state(invalid)'), 'readonly must not be :state(invalid)').to.be.false;

    el.readonly = false;
    await el.updateComplete;
    const form = (await fixture(html`
      <form>
        <fieldset disabled>
          <lr-input required aria-label="Nested" name="nested"></lr-input>
        </fieldset>
      </form>
    `)) as HTMLFormElement;
    const nested = form.querySelector('lr-input') as LyraInput;
    await nested.updateComplete;
    expect(nested.disabled, 'a fieldset never mutates the control own disabled').to.be.false;
    expect(nested.validity.valueMissing, 'fieldset-disabled + required').to.be.false;
    expect(nested.matches(':state(invalid)')).to.be.false;
  });

  it('defaults to type="text" with an empty value', async () => {
    const el = (await fixture(html`<lr-input></lr-input>`)) as LyraInput;
    expect(el.type).to.equal('text');
    expect(el.value).to.equal('');
    const input = el.shadowRoot!.querySelector('input') as HTMLInputElement;
    expect(input.type).to.equal('text');
  });

  it('reflects the pinned Web Awesome type property', async () => {
    const el = (await fixture(html`<lr-input></lr-input>`)) as LyraInput;
    el.type = 'email';
    await el.updateComplete;
    expect(el.getAttribute('type')).to.equal('email');
  });

  it('defaults to size "m" and reflects a size attribute', async () => {
    const defaultEl = (await fixture(html`<lr-input></lr-input>`)) as LyraInput;
    expect(defaultEl.size).to.equal('m');
    const el = (await fixture(html`<lr-input size="s"></lr-input>`)) as LyraInput;
    expect(el.getAttribute('size')).to.equal('s');
    expect(el.size).to.equal('s');
  });

  it('forwards placeholder/autocomplete/min/max/step onto the native input', async () => {
    const el = (await fixture(
      html`<lr-input type="number" placeholder="Qty" autocomplete="off" min="1" max="10" step="2"></lr-input>`,
    )) as LyraInput;
    const input = el.shadowRoot!.querySelector('input') as HTMLInputElement;
    expect(input.placeholder).to.equal('Qty');
    expect(input.autocomplete).to.equal('off');
    expect(input.min).to.equal('1');
    expect(input.max).to.equal('10');
    expect(input.step).to.equal('2');
  });

  it('forwards name and a host-supplied id onto the native input, keeping the label in sync', async () => {
    const el = (await fixture(
      html`<lr-input name="username" id="username-field"></lr-input>`,
    )) as LyraInput;
    const input = el.shadowRoot!.querySelector('input') as HTMLInputElement;
    const label = el.shadowRoot!.querySelector('label') as HTMLLabelElement;
    expect(input.name).to.equal('username');
    expect(input.id).to.equal('username-field');
    expect(label.htmlFor).to.equal('username-field');
  });

  it('leaves the native input id/name/label at their unset defaults with no host id/name', async () => {
    const el = (await fixture(html`<lr-input></lr-input>`)) as LyraInput;
    const input = el.shadowRoot!.querySelector('input') as HTMLInputElement;
    const label = el.shadowRoot!.querySelector('label') as HTMLLabelElement;
    expect(input.id).to.equal('input');
    expect(input.hasAttribute('name')).to.be.false;
    expect(label.htmlFor).to.equal('input');
  });

  it('forwards editing-assistance attributes and exposes native-style input/change events', async () => {
    const el = (await fixture(html`
      <lr-input spellcheck="false" autocapitalize="off" autocorrect="off" inputmode="email" enterkeyhint="done"></lr-input>
    `)) as LyraInput;
    const input = el.shadowRoot!.querySelector('input') as HTMLInputElement;
    expect(input.spellcheck).to.be.false;
    expect(input.getAttribute('autocapitalize')).to.equal('off');
    expect(input.getAttribute('autocorrect')).to.equal('off');
    expect(input.getAttribute('inputmode')).to.equal('email');
    expect(input.getAttribute('enterkeyhint')).to.equal('done');
    const seen: string[] = [];
    el.addEventListener('input', (event) => { seen.push(event.type); });
    el.addEventListener('change', (event) => { seen.push(event.type); });
    input.value = 'x';
    input.dispatchEvent(new Event('input', { bubbles: true }));
    input.dispatchEvent(new Event('change', { bubbles: true }));
    expect(seen).to.deep.equal(['input', 'change']);
  });

  it('relays one native InputEvent with its editing payload and typed alias', async () => {
    const el = (await fixture(html`<lr-input></lr-input>`)) as LyraInput;
    const input = el.shadowRoot!.querySelector('input') as HTMLInputElement;
    const nativeEvents: InputEvent[] = [];
    const aliases: CustomEvent[] = [];
    el.addEventListener('input', (event) => nativeEvents.push(event as InputEvent));
    el.addEventListener('lr-input', (event) => aliases.push(event as CustomEvent));

    input.value = 'x';
    input.dispatchEvent(new InputEvent('input', {
      bubbles: true,
      composed: true,
      data: 'x',
      inputType: 'insertText',
    }));

    expect(nativeEvents).to.have.length(1);
    const nativeEvent = nativeEvents[0];
    if (!nativeEvent) throw new Error('The native input event was not relayed.');
    expect(nativeEvent instanceof InputEvent).to.be.true;
    expect(nativeEvent.target === el).to.be.true;
    expect(nativeEvent.data).to.equal('x');
    expect(nativeEvent.inputType).to.equal('insertText');
    expect(aliases).to.have.length(1);
    const alias = aliases[0];
    if (!alias) throw new Error('The input alias was not emitted.');
    expect(alias.detail).to.deep.equal({ value: 'x' });
  });

  it('exposes exactly one native focus/blur pair, and never lr-focus/lr-blur', async () => {
    const el = (await fixture(html`<lr-input></lr-input>`)) as LyraInput;
    const nativeEvents: FocusEvent[] = [];
    const aliases: string[] = [];
    for (const type of ['focus', 'blur']) {
      el.addEventListener(type, (event) => nativeEvents.push(event as FocusEvent));
    }
    for (const type of ['lr-focus', 'lr-blur']) {
      el.addEventListener(type, () => aliases.push(type));
    }

    el.focus();
    el.blur();

    expect(nativeEvents.map((event) => event.type)).to.deep.equal(['focus', 'blur']);
    expect(nativeEvents.every((event) => event instanceof FocusEvent)).to.be.true;
    expect(nativeEvents.every((event) => event.target === el)).to.be.true;
    // v9 dropped the v8 lr-focus/lr-blur compatibility aliases -- only the native pair remains.
    expect(aliases).to.deep.equal([]);
  });

  it('updates value and fires lr-input on user typing', async () => {
    const el = (await fixture(html`<lr-input></lr-input>`)) as LyraInput;
    const input = el.shadowRoot!.querySelector('input') as HTMLInputElement;
    input.value = 'hello';
    setTimeout(() => input.dispatchEvent(new Event('input', { bubbles: true })));
    const ev = await oneEvent(el, 'lr-input');
    expect(ev.detail).to.deep.equal({ value: 'hello' });
    expect(el.value).to.equal('hello');
  });

  it('fires lr-change on the native change timing', async () => {
    const el = (await fixture(html`<lr-input></lr-input>`)) as LyraInput;
    const input = el.shadowRoot!.querySelector('input') as HTMLInputElement;
    input.value = 'hello';
    setTimeout(() => input.dispatchEvent(new Event('change', { bubbles: true })));
    const ev = await oneEvent(el, 'lr-change');
    expect(ev.detail).to.deep.equal({ value: 'hello' });
  });

  describe('adornments and clearable input', () => {
    it('renders start/end adornment slots inside the input wrapper', async () => {
      const el = (await fixture(html`
        <lr-input aria-label="Search"><span slot="start">⌕</span><kbd slot="end">⌘K</kbd></lr-input>
      `)) as LyraInput;
      const start = el.shadowRoot!.querySelector('[part="start"]') as HTMLElement;
      const end = el.shadowRoot!.querySelector('[part="end"]') as HTMLElement;
      expect(start.hidden).to.be.false;
      expect(end.hidden).to.be.false;
      expect(start.querySelector('slot')!.assignedElements()).to.have.length(1);
      expect(end.querySelector('slot')!.assignedElements()).to.have.length(1);
    });

    it('clears text/search values with native and typed events, then restores input focus', async () => {
      for (const type of ['text', 'search'] as const) {
        const el = (await fixture(html`
          <lr-input type=${type} clearable value="query" aria-label="Search"></lr-input>
        `)) as LyraInput;
        const native = el.shadowRoot!.querySelector('input') as HTMLInputElement;
        const button = el.shadowRoot!.querySelector('[part="clear-button"]') as HTMLButtonElement;
        expect(el.clearable, type).to.be.true;
        expect(button.getAttribute('aria-label'), type).to.equal('Clear');
        const seen: string[] = [];
        for (const name of ['input', 'lr-input', 'change', 'lr-change', 'lr-clear']) {
          el.addEventListener(name, () => seen.push(name));
        }
        button.click();
        await el.updateComplete;
        expect(el.value, type).to.equal('');
        expect(native.value, type).to.equal('');
        expect(seen, type).to.deep.equal(['input', 'lr-input', 'change', 'lr-change', 'lr-clear']);
        expect(el.shadowRoot!.activeElement?.id, type).to.equal('input');
        expect((el.shadowRoot!.querySelector('[part="clear-button"]')) == null, type).to.be.true;
      }
    });

    it('keeps clear disabled for disabled/read-only inputs and limits it to text/search types', async () => {
      const disabled = (await fixture(html`
        <lr-input clearable disabled value="query"></lr-input>
      `)) as LyraInput;
      expect((disabled.shadowRoot!.querySelector('[part="clear-button"]') as HTMLButtonElement).disabled).to.be.true;

      const readonly = (await fixture(html`
        <lr-input clearable readonly value="query"></lr-input>
      `)) as LyraInput;
      expect(readonly.readonly).to.be.true;
      expect((readonly.shadowRoot!.querySelector('input') as HTMLInputElement).readOnly).to.be.true;
      expect((readonly.shadowRoot!.querySelector('[part="clear-button"]') as HTMLButtonElement).disabled).to.be.true;

      const email = (await fixture(html`
        <lr-input type="email" clearable value="user@example.com"></lr-input>
      `)) as LyraInput;
      expect((email.shadowRoot!.querySelector('[part="clear-button"]')) == null).to.be.true;
    });

    it('onClear() guard: no-ops when disabled, read-only, or the value is already empty', async () => {
      const el = (await fixture(html`<lr-input clearable value="query"></lr-input>`)) as LyraInput;
      const handlers = el as unknown as { onClear: () => void };
      let clearCount = 0;
      el.addEventListener('lr-clear', () => { clearCount += 1; });

      el.disabled = true;
      handlers.onClear();
      expect(el.value).to.equal('query');
      el.disabled = false;

      el.readonly = true;
      handlers.onClear();
      expect(el.value).to.equal('query');
      el.readonly = false;

      el.value = '';
      handlers.onClear();
      expect(clearCount).to.equal(0);
    });

    it('is accessible with populated adornments and a clear action', async () => {
      const el = await fixture(html`
        <lr-input clearable value="query" aria-label="Search">
          <span slot="start" aria-hidden="true">⌕</span>
          <span slot="end" aria-hidden="true">⌘K</span>
        </lr-input>
      `);
      expect(el.shadowRoot!.querySelector('[part="clear-button"]')).to.exist;
      await expect(el).to.be.accessible();
    });
  });

  describe('label/hint/error chrome', () => {
    it('renders no chrome by default', async () => {
      const el = (await fixture(html`<lr-input></lr-input>`)) as LyraInput;
      const label = el.shadowRoot!.querySelector('[part="form-control-label"]') as HTMLElement;
      expect(label.hidden).to.be.true;
    });

    it('shows label/hint/error text and wires aria-describedby', async () => {
      const el = (await fixture(
        html`<lr-input label="Email" hint="We'll never share it." error-text="Required"></lr-input>`,
      )) as LyraInput;
      const input = el.shadowRoot!.querySelector('input') as HTMLInputElement;
      expect(input.getAttribute('aria-describedby')).to.equal('input-error input-hint');
    });

    it('projects resolved host descriptions before owned error, hint, and required descriptions without projecting labelledby', async () => {
      const wrapper = await fixture<HTMLDivElement>(html`
        <div>
          <span id="input-external-first">First external description</span>
          <span id="input-external-second">Second external description</span>
          <span id="input-host-label">Host-only label</span>
          <lr-input
            aria-describedby="input-external-first input-unresolved input-external-second input-external-first"
            aria-labelledby="input-host-label"
            hint="Supporting text"
            error-text="Invalid value"
            required
          ></lr-input>
        </div>
      `);
      const el = wrapper.querySelector('lr-input') as LyraInput;
      const input = el.shadowRoot!.querySelector('input') as HTMLInputElement;
      const required = el.shadowRoot!.querySelector<HTMLElement>('[data-required-description]');
      expect(required !== null).to.equal(true);
      const requiredId = required?.id ?? 'missing-required-description';
      const expected = hasDescribedByElementReflection(input)
        ? ['input-external-first', 'input-external-second', 'input-error', 'input-hint', requiredId]
        : ['input-error', 'input-hint', requiredId];

      expect(describedByIds(input)).to.deep.equal(expected);
      expect(input.getAttribute('aria-labelledby')).to.equal(null);
      expect(input.required).to.equal(true);
      expect(input.getAttribute('aria-required')).to.equal('true');
    });

    it('keeps host description projection live for late, replaced, removed, and reinserted targets', async () => {
      const wrapper = await fixture<HTMLDivElement>(html`
        <div>
          <lr-input aria-describedby="input-late-description" hint="Supporting text" error-text="Invalid value"></lr-input>
        </div>
      `);
      const el = wrapper.querySelector('lr-input') as LyraInput;
      const input = el.shadowRoot!.querySelector('input') as HTMLInputElement;
      const baseline = ['input-error', 'input-hint'];

      if (!hasDescribedByElementReflection(input)) {
        expect(describedByIds(input)).to.deep.equal(baseline);
        return;
      }

      expect(describedByIds(input)).to.deep.equal(baseline);
      const first = document.createElement('span');
      first.id = 'input-late-description';
      first.textContent = 'Late description';
      wrapper.prepend(first);
      await waitUntil(
        () => describedByIds(input)[0] === first.id,
        'the late host description was not projected',
      );
      expect(input.ariaDescribedByElements?.[0] === first).to.equal(true);

      const replacement = document.createElement('span');
      replacement.id = first.id;
      replacement.textContent = 'Replacement description';
      first.replaceWith(replacement);
      await waitUntil(
        () => input.ariaDescribedByElements?.[0] === replacement,
        'the same-id replacement was not projected',
      );

      replacement.remove();
      await waitUntil(
        () => describedByIds(input).join(' ') === baseline.join(' '),
        'the removed host description was retained',
      );

      wrapper.prepend(replacement);
      await waitUntil(
        () => input.ariaDescribedByElements?.[0] === replacement,
        'the reinserted host description was not projected',
      );

      el.setAttribute('aria-describedby', 'input-replacement-description input-late-description');
      const alternative = document.createElement('span');
      alternative.id = 'input-replacement-description';
      alternative.textContent = 'Alternative description';
      wrapper.prepend(alternative);
      await waitUntil(
        () => describedByIds(input).join(' ') ===
          ['input-replacement-description', 'input-late-description', ...baseline].join(' '),
        'the changed host description list was not projected',
      );
    });

    it('rebinds host descriptions in an adopted document', async () => {
      const wrapper = await fixture<HTMLDivElement>(html`
        <div>
          <span id="input-adopted-description">Original guidance</span>
          <lr-input aria-describedby="input-adopted-description" hint="Supporting text"></lr-input>
        </div>
      `);
      const el = wrapper.querySelector('lr-input') as LyraInput;
      const input = el.shadowRoot!.querySelector('input') as HTMLInputElement;
      const source = wrapper.querySelector('#input-adopted-description')!;

      if (!hasDescribedByElementReflection(input)) {
        expect(describedByIds(input)).to.deep.equal(['input-hint']);
        return;
      }

      expect(input.ariaDescribedByElements?.[0] === source).to.equal(true);
      el.remove();
      wrapper.append(el);
      await waitUntil(
        () => input.ariaDescribedByElements?.[0] === source,
        'the reconnected input did not restore its external description',
      );

      const frame = document.createElement('iframe');
      document.body.append(frame);
      const foreignDocument = frame.contentDocument;
      if (!foreignDocument) {
        frame.remove();
        throw new Error('The iframe document was unavailable.');
      }

      try {
        foreignDocument.adoptNode(wrapper);
        foreignDocument.body.append(wrapper);
        await waitUntil(
          () => input.ariaDescribedByElements?.[0] === source,
          'the adopted description was not restored',
        );

        const replacement = foreignDocument.createElement('span');
        replacement.id = 'input-adopted-replacement';
        replacement.textContent = 'Replacement guidance';
        wrapper.prepend(replacement);
        el.setAttribute('aria-describedby', replacement.id);
        await waitUntil(
          () => input.ariaDescribedByElements?.[0] === replacement,
          'the adopted document did not observe host description changes',
        );
      } finally {
        if (wrapper.ownerDocument !== document) document.adoptNode(wrapper);
        wrapper.remove();
        frame.remove();
      }
    });
  });

  describe('accessibleLabel', () => {
    it('falls back to placeholder', async () => {
      const el = (await fixture(html`<lr-input placeholder="Search"></lr-input>`)) as LyraInput;
      const input = el.shadowRoot!.querySelector('input') as HTMLInputElement;
      expect(input.getAttribute('aria-label')).to.equal('Search');
    });

    it('a host aria-label wins over label and placeholder', async () => {
      const el = (await fixture(
        html`<lr-input aria-label="Search field" label="Query" placeholder="Type here"></lr-input>`,
      )) as LyraInput;
      const input = el.shadowRoot!.querySelector('input') as HTMLInputElement;
      expect(input.getAttribute('aria-label')).to.equal('Search field');
    });
  });

  describe('type="password"', () => {
    it('renders a password-toggle button that flips the native input type and passwordVisible', async () => {
      const el = (await fixture(
        html`<lr-input type="password" password-toggle label="Password"></lr-input>`,
      )) as LyraInput;
      const input = el.shadowRoot!.querySelector('input') as HTMLInputElement;
      const toggle = el.shadowRoot!.querySelector('[part="password-toggle"]') as HTMLButtonElement;
      expect(input.type).to.equal('password');
      toggle.click();
      await el.updateComplete;
      expect(el.passwordVisible).to.be.true;
      expect(input.type).to.equal('text');
      toggle.click();
      await el.updateComplete;
      expect(el.passwordVisible).to.be.false;
      expect(input.type).to.equal('password');
    });

    it('names the password toggle by its action and carries no pressed state', async () => {
      const el = (await fixture(
        html`<lr-input type="password" password-toggle label="Password"></lr-input>`,
      )) as LyraInput;
      const toggle = el.shadowRoot!.querySelector('[part="password-toggle"]') as HTMLButtonElement;
      expect([toggle.getAttribute('aria-label'), toggle.hasAttribute('aria-pressed')]).to.deep.equal(['Show password', false]);
      toggle.click();
      await el.updateComplete;
      expect([toggle.getAttribute('aria-label'), toggle.hasAttribute('aria-pressed')]).to.deep.equal(['Hide password', false]);
    });

    it('omits the password-toggle button for every other type', async () => {
      const el = (await fixture(html`<lr-input type="email" password-toggle></lr-input>`)) as LyraInput;
      expect(el.shadowRoot!.querySelectorAll('[part="password-toggle"]').length).to.equal(0);
    });
  });

  describe('type="search"', () => {
    it('is a valid LyraInputType and forwards straight through to a native type="search" input, unlike password/number/email it has no special-cased behavior', async () => {
      const el = (await fixture(html`<lr-input></lr-input>`)) as LyraInput;
      // A real, typed property assignment (not a template attribute string), so this line only
      // compiles once 'search' is a member of the exported `LyraInputType` union.
      el.type = 'search';
      await el.updateComplete;
      expect(el.type).to.equal('search');
      const input = el.shadowRoot!.querySelector('input') as HTMLInputElement;
      expect(input.type).to.equal('search');
      expect(el.shadowRoot!.querySelectorAll('[part="password-toggle"]').length).to.equal(0);
    });

    it('supports typing and emits lr-input like every other plain-text type', async () => {
      const el = (await fixture(html`<lr-input type="search"></lr-input>`)) as LyraInput;
      const input = el.shadowRoot!.querySelector('input') as HTMLInputElement;
      input.value = 'workflows';
      setTimeout(() => input.dispatchEvent(new Event('input', { bubbles: true })));
      const ev = await oneEvent(el, 'lr-input');
      expect(ev.detail).to.deep.equal({ value: 'workflows' });
      expect(el.value).to.equal('workflows');
    });
  });

  describe('validity', () => {
    it('type="email" rejects a malformed address via native constraint validation', async () => {
      const el = (await fixture(html`<lr-input type="email"></lr-input>`)) as LyraInput;
      el.value = 'not-an-email';
      expect(el.checkValidity()).to.be.false;
      el.value = 'ada@example.com';
      expect(el.checkValidity()).to.be.true;
    });

    it('type="number" enforces min/max/step', async () => {
      const el = (await fixture(
        html`<lr-input type="number" min="1" max="10" step="1"></lr-input>`,
      )) as LyraInput;
      el.value = '99';
      expect(el.checkValidity()).to.be.false;
      el.value = '5';
      expect(el.checkValidity()).to.be.true;
    });

    it('required + empty is invalid, matching every other FormAssociated control', async () => {
      const el = (await fixture(html`<lr-input required></lr-input>`)) as LyraInput;
      expect(el.checkValidity()).to.be.false;
      el.value = 'anything';
      expect(el.checkValidity()).to.be.true;
    });

    it('type="number" rejects a non-numeric value silently sanitized away by the native input', async () => {
      const el = (await fixture(html`<lr-input type="number"></lr-input>`)) as LyraInput;
      el.value = 'not-a-number';
      expect(el.checkValidity()).to.be.false;
    });

    it('recomputes validity when max narrows below the current value without a value write', async () => {
      const el = (await fixture(
        html`<lr-input type="number" max="10" value="5"></lr-input>`,
      )) as LyraInput;
      expect(el.checkValidity()).to.be.true;
      el.max = 3;
      await el.updateComplete;
      expect(el.checkValidity()).to.be.false;
    });

    it('does not reassign native.value (and reset the caret) when it already agrees with the reactive value', async () => {
      // Regression test for an unconditional `native.value = this.value` write on every keystroke:
      // even when the two already agree, reassigning `.value` moves the caret to the end in every
      // browser, so a user editing in the middle of a number got bounced to the end on every keypress.
      const el = (await fixture(html`<lr-input value="12345"></lr-input>`)) as LyraInput;
      const native = el.shadowRoot!.querySelector('input') as HTMLInputElement;
      native.setSelectionRange(2, 2);
      native.dispatchEvent(new Event('input', { bubbles: true }));
      await el.updateComplete;
      expect(native.selectionStart).to.equal(2);
    });

    it('forwards minlength/maxlength/pattern onto the native input', async () => {
      const el = (await fixture(
        html`<lr-input minlength="2" maxlength="8" pattern="[a-z]+"></lr-input>`,
      )) as LyraInput;
      const native = el.shadowRoot!.querySelector('input') as HTMLInputElement;
      expect(el.minlength).to.equal(2);
      expect(el.maxlength).to.equal(8);
      expect(el.pattern).to.equal('[a-z]+');
      expect(native.minLength).to.equal(2);
      expect(native.maxLength).to.equal(8);
      expect(native.pattern).to.equal('[a-z]+');
    });

    it('bridges tooLong to the host validity', async () => {
      const el = (await fixture(html`<lr-input maxlength="3"></lr-input>`)) as LyraInput;
      const native = el.shadowRoot!.querySelector('input') as HTMLInputElement;
      native.focus();
      native.value = 'abcdef';
      native.dispatchEvent(new Event('input', { bubbles: true }));
      await el.updateComplete;

      expect(el.validity.tooLong).to.equal(true);
      expect(el.checkValidity()).to.equal(false);
    });

    it('bridges tooShort to the host validity', async () => {
      const el = (await fixture(html`<lr-input minlength="5"></lr-input>`)) as LyraInput;
      const native = el.shadowRoot!.querySelector('input') as HTMLInputElement;
      native.focus();
      native.value = 'ab';
      native.dispatchEvent(new Event('input', { bubbles: true }));
      await el.updateComplete;

      expect(el.validity.tooShort).to.equal(true);
      expect(el.checkValidity()).to.equal(false);
      // Native `minlength` never fires on an empty value -- an empty optional field stays valid.
      native.value = '';
      native.dispatchEvent(new Event('input', { bubbles: true }));
      await el.updateComplete;
      expect(el.validity.tooShort).to.equal(false);
      expect(el.checkValidity()).to.equal(true);
    });

    it('bridges patternMismatch to the host validity', async () => {
      const el = (await fixture(html`<lr-input pattern="[a-z]+"></lr-input>`)) as LyraInput;
      const native = el.shadowRoot!.querySelector('input') as HTMLInputElement;
      native.focus();
      native.value = 'ABC123';
      native.dispatchEvent(new Event('input', { bubbles: true }));
      await el.updateComplete;

      expect(el.validity.patternMismatch).to.equal(true);
      expect(el.checkValidity()).to.equal(false);
      native.value = 'abc';
      native.dispatchEvent(new Event('input', { bubbles: true }));
      await el.updateComplete;
      expect(el.validity.patternMismatch).to.equal(false);
      expect(el.checkValidity()).to.equal(true);
    });

    it('reports a programmatically assigned over-length value as invalid, despite the native dirty-value flag', async () => {
      const el = (await fixture(html`<lr-input maxlength="3"></lr-input>`)) as LyraInput;
      el.value = 'abcdef';
      expect(el.validity.tooLong).to.equal(true);
      expect(el.checkValidity()).to.equal(false);
      el.value = 'ab';
      expect(el.validity.tooLong).to.equal(false);
      expect(el.checkValidity()).to.equal(true);
    });

    it('recomputes validity when maxlength narrows below the current value without a value write', async () => {
      const el = (await fixture(html`<lr-input value="abcdef"></lr-input>`)) as LyraInput;
      expect(el.checkValidity()).to.equal(true);
      el.maxlength = 3;
      await el.updateComplete;
      expect(el.validity.tooLong).to.equal(true);
      expect(el.checkValidity()).to.equal(false);
    });

    it('leaves maxlength inert on type="number", exactly as the platform does', async () => {
      // The platform ignores minlength/maxlength on number/time, so the script-value supplement
      // must ignore them there too rather than being stricter than the control it wraps --
      // otherwise `lr-number-input` would reject values a native <input type="number"> accepts.
      const numeric = (await fixture(
        html`<lr-input type="number" maxlength="3"></lr-input>`,
      )) as LyraInput;
      numeric.value = '123456';
      expect(numeric.validity.tooLong).to.equal(false);
      expect(numeric.checkValidity()).to.equal(true);

      // The same limit and the same value length on a text input is the contrasting case that
      // proves the assertion above is about the type, not about the constraint being unwired.
      const text = (await fixture(html`<lr-input type="text" maxlength="3"></lr-input>`)) as LyraInput;
      text.value = '123456';
      expect(text.validity.tooLong).to.equal(true);
      expect(text.checkValidity()).to.equal(false);
    });

    it('unset regression: renders and validates exactly as before when minlength/maxlength/pattern are unset', async () => {
      const el = (await fixture(html`<lr-input></lr-input>`)) as LyraInput;
      const native = el.shadowRoot!.querySelector('input') as HTMLInputElement;
      expect(el.minlength).to.equal(undefined);
      expect(el.maxlength).to.equal(undefined);
      expect(el.pattern).to.equal(undefined);
      expect(native.hasAttribute('minlength')).to.equal(false);
      expect(native.hasAttribute('maxlength')).to.equal(false);
      expect(native.hasAttribute('pattern')).to.equal(false);
      // -1 / '' are the native "no constraint" sentinels for the absent attributes.
      expect(native.minLength).to.equal(-1);
      expect(native.maxLength).to.equal(-1);
      expect(native.pattern).to.equal('');

      el.value = 'a value far longer than any plausible default limit would ever allow';
      expect(el.checkValidity()).to.equal(true);
      expect(el.validity.tooLong).to.equal(false);
      expect(el.validity.tooShort).to.equal(false);
      expect(el.validity.patternMismatch).to.equal(false);
      expect(el.validationMessage).to.equal('');
    });

    it('accepts step="any" instead of coercing to NaN and blocking decimals', async () => {
      const el = (await fixture(
        html`<lr-input type="number" step="any" value="1.5"></lr-input>`,
      )) as LyraInput;
      const native = el.shadowRoot!.querySelector('input') as HTMLInputElement;
      expect(native.getAttribute('step')).to.equal('any');
      expect(el.checkValidity()).to.be.true;
    });
  });

  describe('touched state', () => {
    it('reportValidity() on an untouched required input marks it invalid', async () => {
      const el = (await fixture(html`<lr-input required></lr-input>`)) as LyraInput;
      const native = el.shadowRoot!.querySelector('input') as HTMLInputElement;
      expect(native.getAttribute('aria-invalid')).to.equal('false');
      el.reportValidity();
      await el.updateComplete;
      expect(native.getAttribute('aria-invalid')).to.equal('true');
    });

    it('clears touched (and aria-invalid) on form reset', async () => {
      const form = (await fixture(html`
        <form><lr-input name="x" required></lr-input></form>
      `)) as HTMLFormElement;
      const el = form.querySelector('lr-input') as LyraInput;
      const native = el.shadowRoot!.querySelector('input') as HTMLInputElement;
      native.dispatchEvent(new Event('blur', { bubbles: true }));
      await el.updateComplete;
      expect(native.getAttribute('aria-invalid')).to.equal('true');
      form.reset();
      await el.updateComplete;
      expect(native.getAttribute('aria-invalid')).to.equal('false');
    });

    it('does not mark touched from a blur caused by the control itself becoming disabled', async () => {
      // Regression test: the browser force-blurs a focused
      // descendant when a form-associated custom element's own `disabled` state becomes true --
      // confirmed via a captured marker showing the native `blur` event firing synchronously
      // inside the `disabled` property setter, before Lit's own async re-render has even reached
      // the internal native <input>'s own `disabled` attribute. That is not a user interaction:
      // onBlur() unconditionally marking `touched = true` for it was, depending on exactly when in
      // the update cycle the blur landed, capable of reentering an in-flight update and tripping
      // Lit's dev-mode "scheduled an update after an update completed" warning for a state flip
      // nothing observable needed in that instant (a disabled control is barred from validation
      // regardless). Proven observably here: re-enabling afterwards must still see the field as
      // untouched, not retroactively user-invalid from a blur the user never actually caused.
      const el = (await fixture(html`<lr-input required></lr-input>`)) as LyraInput;
      const native = el.shadowRoot!.querySelector('input') as HTMLInputElement;
      const isTouched = () => (el as unknown as { touched: boolean }).touched;
      native.focus();
      await new Promise((resolve) => setTimeout(resolve, 0));

      el.disabled = true;
      expect(isTouched(), 'a disable-forced blur must not mark touched').to.be.false;
      await el.updateComplete;
      el.disabled = false;
      await el.updateComplete;
      expect(isTouched(), 'still not touched after re-enabling').to.be.false;

      // A genuine user-driven blur (not caused by disablement) still marks touched, unchanged.
      native.dispatchEvent(new Event('blur', { bubbles: true }));
      expect(isTouched(), 'a real blur still marks touched').to.be.true;
    });
  });

  describe('sr-only required description and the error part', () => {
    it('keeps the required description visually hidden when a prefilled input is valid', async () => {
      const el = await fixture<LyraInput>(html`
        <lr-input label="Name" required value="Ada"></lr-input>
      `);
      const required = el.shadowRoot!.querySelector<HTMLElement>('[data-required-description]')!;
      const input = el.shadowRoot!.querySelector('input')!;
      const requiredStyles = getComputedStyle(required);

      expect(el.validity.valueMissing).to.be.false;
      expect(input.getAttribute('aria-invalid')).to.equal('false');
      expect(required.hidden).to.be.false;
      expect(required.textContent).to.equal('This field is required.');
      expect(requiredStyles.position).to.equal('absolute');
      expect(requiredStyles.clipPath).to.not.equal('none');
      expect(required.getBoundingClientRect().width).to.be.at.most(1);
      expect(input.getAttribute('aria-describedby')).to.include(required.id);
      await expect(el).to.be.accessible();
    });

    it('clips the required-field description to the shared sr-only geometry on a pristine input, keeps the error part hidden, and reveals a real validation error only after a failed submission attempt', async () => {
      // Regression test for the sr-only class rendering as ordinary visible text: composing the
      // shared `srOnly` export into this component's own `static override styles` is what
      // actually clips the required-field description -- the class name alone does nothing (see
      // check-visually-hidden.mjs).
      const form = (await fixture(html`
        <form><lr-input name="name" label="Name" required></lr-input></form>
      `)) as HTMLFormElement;
      const el = form.querySelector('lr-input') as LyraInput;
      const required = el.shadowRoot!.querySelector('#input-required') as HTMLElement;
      const errorPart = el.shadowRoot!.querySelector('[part="error"]') as HTMLElement;

      // Pristine: the required-field description exists for assistive tech but is not visible
      // (rendered result, not `hidden` -- it is deliberately never `?hidden` while required), and
      // no error is shown yet.
      expect(required.hidden, 'the description is present, not display:none-hidden').to.be.false;
      expect(required.textContent).to.equal('This field is required.');
      const requiredStyles = getComputedStyle(required);
      expect(requiredStyles.position).to.equal('absolute');
      expect(requiredStyles.clipPath).to.not.equal('none');
      expect(required.getBoundingClientRect().width).to.be.at.most(1);
      expect(errorPart.hidden, 'no error is authored yet').to.be.true;

      // A failed submission attempt: the empty required field blocks native constraint
      // validation, so `submit` never fires and `invalid` does -- exactly the signal a real
      // consumer wires to its own error message.
      let submits = 0;
      form.addEventListener('submit', (event) => {
        event.preventDefault();
        submits += 1;
      });
      el.addEventListener('invalid', () => {
        el.errorText = 'Name is required.';
      });
      form.requestSubmit();
      await el.updateComplete;

      expect(submits, 'the empty required field blocks submission').to.equal(0);
      expect(errorPart.hidden, 'the wired-up error is now shown').to.be.false;
      expect(errorPart.textContent).to.contain('Name is required.');
    });
  });

  describe('.strings override', () => {
    it('localizes the required-field validation message (the pre-first-render fallback path, before the native input mounts)', () => {
      const el = document.createElement('lr-input') as LyraInput;
      el.strings = { fieldRequired: 'Ce champ est obligatoire.' };
      el.required = true;
      expect(el.validationMessage).to.equal('Ce champ est obligatoire.');
    });

    it('localizes native required and type-mismatch messages after rendering', async () => {
      const el = await fixture<LyraInput>(html`<lr-input required type="email"
        .strings=${{ fieldRequired: 'Enter an address', inputEmailMismatch: 'Check the address' }}></lr-input>`);
      expect(el.validationMessage).to.equal('Enter an address');
      el.value = 'invalid';
      await el.updateComplete;
      expect(el.validity.typeMismatch).to.equal(true);
      expect(el.validationMessage).to.equal('Check the address');
    });

    it('localizes the default accessible-name fallback', async () => {
      const el = (await fixture(html`<lr-input></lr-input>`)) as LyraInput;
      el.strings = { inputLabel: 'Texte' };
      await el.updateComplete;
      const input = el.shadowRoot!.querySelector('input') as HTMLInputElement;
      expect(input.getAttribute('aria-label')).to.equal('Texte');
    });

    it('localizes the password-toggle button labels', async () => {
      const el = (await fixture(html`<lr-input type="password" password-toggle></lr-input>`)) as LyraInput;
      el.strings = { showPassword: 'Afficher', hidePassword: 'Masquer' };
      await el.updateComplete;
      const toggle = el.shadowRoot!.querySelector('[part="password-toggle"]') as HTMLButtonElement;
      expect(toggle.getAttribute('aria-label')).to.equal('Afficher');
      toggle.click();
      await el.updateComplete;
      expect(toggle.getAttribute('aria-label')).to.equal('Masquer');
    });

    it('localizes the sanitized-away (badInput) validation message', async () => {
      const el = (await fixture(html`<lr-input type="number"></lr-input>`)) as LyraInput;
      el.strings = { valueInvalid: 'Valeur invalide.' };
      el.value = 'not-a-number';
      await el.updateComplete;
      expect(el.validationMessage).to.equal('Valeur invalide.');
    });

    it('localizes the clear-button accessible name', async () => {
      const el = (await fixture(
        html`<lr-input clearable value="query" aria-label="Search"></lr-input>`,
      )) as LyraInput;
      el.strings = { clear: 'Effacer' };
      await el.updateComplete;
      const button = el.shadowRoot!.querySelector('[part="clear-button"]') as HTMLButtonElement;
      expect(button.getAttribute('aria-label')).to.equal('Effacer');
    });
  });

  describe('selection API passthrough', () => {
    it('forwards selectionStart/selectionEnd getters and setters to the native input', async () => {
      const el = (await fixture(html`<lr-input value="hello world"></lr-input>`)) as LyraInput;
      el.selectionStart = 2;
      el.selectionEnd = 5;
      const input = el.shadowRoot!.querySelector('input') as HTMLInputElement;
      expect(input.selectionStart).to.equal(2);
      expect(input.selectionEnd).to.equal(5);
      expect(el.selectionStart).to.equal(2);
      expect(el.selectionEnd).to.equal(5);
    });

    it('forwards setSelectionRange() to the native input', async () => {
      const el = (await fixture(html`<lr-input value="hello world"></lr-input>`)) as LyraInput;
      el.setSelectionRange(1, 4, 'backward');
      const input = el.shadowRoot!.querySelector('input') as HTMLInputElement;
      expect(input.selectionStart).to.equal(1);
      expect(input.selectionEnd).to.equal(4);
      expect(input.selectionDirection).to.equal('backward');
    });

    it('forwards setRangeText() to the native input and syncs the reactive value', async () => {
      const el = (await fixture(html`<lr-input value="hello world"></lr-input>`)) as LyraInput;
      el.setRangeText('there', 6, 11);
      expect(el.value).to.equal('hello there');
      const input = el.shadowRoot!.querySelector('input') as HTMLInputElement;
      expect(input.value).to.equal('hello there');
    });

    it('setRangeText() replaces the current selection when called with no start/end (native single-arg overload)', async () => {
      const el = (await fixture(html`<lr-input value="hello world"></lr-input>`)) as LyraInput;
      el.setSelectionRange(0, 5); // select "hello"
      el.setRangeText('goodbye');
      expect(el.value).to.equal('goodbye world');
      const input = el.shadowRoot!.querySelector('input') as HTMLInputElement;
      expect(input.value).to.equal('goodbye world');
    });

    it('normalizes a nullish selectionStart/selectionEnd assignment to 0 on the native input', async () => {
      const el = (await fixture(html`<lr-input value="hello world"></lr-input>`)) as LyraInput;
      const input = el.shadowRoot!.querySelector('input') as HTMLInputElement;
      el.selectionStart = null;
      el.selectionEnd = null;
      expect(input.selectionStart).to.equal(0);
      expect(input.selectionEnd).to.equal(0);
    });

    it('exposes the native input via the public input getter', async () => {
      const el = (await fixture(html`<lr-input></lr-input>`)) as LyraInput;
      expect((el.input) === (el.shadowRoot!.querySelector('input'))).to.equal(true);
    });

    it('forwards focus() and blur() to the native input', async () => {
      const el = (await fixture(html`<lr-input></lr-input>`)) as LyraInput;
      el.focus();
      expect(el.shadowRoot!.activeElement === el.input).to.be.true;
      el.blur();
      expect((el.shadowRoot!.activeElement) === (null)).to.equal(true);
    });

    it('forwards select() to select the full native input value', async () => {
      const el = (await fixture(html`<lr-input value="hello world"></lr-input>`)) as LyraInput;
      el.select();
      expect(el.selectionStart).to.equal(0);
      expect(el.selectionEnd).to.equal(el.value.length);
    });
  });

  describe('forwarding getters/setters/methods before first render', () => {
    it('returns null / no-ops instead of throwing when called before the native input has rendered', () => {
      const el = document.createElement('lr-input') as LyraInput;
      expect((el.input) === (null)).to.equal(true);
      expect(el.valueAsDate).to.equal(null);
      expect(Number.isNaN(el.valueAsNumber)).to.equal(true);
      expect(el.selectionStart).to.equal(null);
      expect(el.selectionEnd).to.equal(null);
      expect(() => {
        el.valueAsDate = new Date(Date.UTC(2026, 0, 1));
        el.valueAsNumber = 42;
        el.selectionStart = 2;
      }).to.not.throw();
      expect(() => {
        el.selectionEnd = 4;
      }).to.not.throw();
      expect(() => el.setRangeText('x')).to.not.throw();
      expect(() => el.showPicker()).to.not.throw();
      expect(() => el.stepUp()).to.not.throw();
      expect(() => el.stepDown()).to.not.throw();
      expect(el.value).to.equal('');
    });

    it('onInput/onChange no-op if somehow invoked before the native input has rendered', () => {
      const el = document.createElement('lr-input') as LyraInput;
      const handlers = el as unknown as { onInput: () => void; onChange: () => void };
      let seen = 0;
      el.addEventListener('lr-input', () => { seen += 1; });
      el.addEventListener('lr-change', () => { seen += 1; });
      handlers.onInput();
      handlers.onChange();
      expect(el.value).to.equal('');
      expect(seen).to.equal(0);
    });
  });

  it('is accessible', async () => {
    const el = await fixture(html`<lr-input label="Name"></lr-input>`);
    await expect(el).to.be.accessible();
  });

  it('is accessible as type="password" with the toggle rendered', async () => {
    const el = await fixture(html`<lr-input type="password" password-toggle label="Password"></lr-input>`);
    expect(el.shadowRoot!.querySelectorAll('[part="password-toggle"]').length).to.equal(1);
    await expect(el).to.be.accessible();
  });

  it('paints hover and pressed feedback on both input action buttons', async () => {
    const wrapper = await fixture<HTMLDivElement>(html`
      <div style="--lr-input-action-hover-color: rgb(1, 2, 3); --lr-input-action-active-bg: rgb(4, 5, 6)">
        <lr-input type="password" password-toggle value="secret"></lr-input>
        <lr-input clearable value="clear me"></lr-input>
      </div>
    `);
    for (const [selector, part] of [
      ['[password-toggle]', 'password-toggle'],
      ['[clearable]', 'clear-button'],
    ] as const) {
      const el = wrapper.querySelector<LyraInput>(selector)!;
      const action = el.shadowRoot!
        .querySelector<HTMLButtonElement>(`[part="${part}"]`)!;
      try {
        el.disabled = true;
        await el.updateComplete;
        const restingColor = getComputedStyle(action).color;
        const restingBackground = getComputedStyle(action).backgroundColor;
        await hoverUntilMatched(action, `${part} must receive hover while disabled`);
        await sendMouse({ type: 'down' });
        await settlePointer();
        expect(action.disabled).to.be.true;
        expect(getComputedStyle(action).color).to.equal(restingColor);
        expect(getComputedStyle(action).backgroundColor).to.equal(restingBackground);
        await resetMouse();

        el.disabled = false;
        await el.updateComplete;
        await hoverUntilMatched(action, `${part} must receive hover`);
        await waitUntil(() => getComputedStyle(action).color === 'rgb(1, 2, 3)');
        await sendMouse({ type: 'down' });
        await waitUntil(() => getComputedStyle(action).backgroundColor === 'rgb(4, 5, 6)');
      } finally {
        await resetMouse();
      }
    }
  });

  it('declares a non-zero transition on the password-toggle/clear-button paint so hover/press ease like lr-button', async () => {
    const wrapper = await fixture<HTMLDivElement>(html`
      <div>
        <lr-input type="password" password-toggle value="secret"></lr-input>
        <lr-input clearable value="clear me"></lr-input>
      </div>
    `);
    const password = wrapper.querySelector<LyraInput>('lr-input[type="password"]')!;
    const clearable = wrapper.querySelector<LyraInput>('lr-input[clearable]')!;
    for (const [el, part] of [
      [password, 'password-toggle'],
      [clearable, 'clear-button'],
    ] as const) {
      const target = el.shadowRoot!.querySelector<HTMLElement>(`[part="${part}"]`)!;
      const computed = getComputedStyle(target);
      expect(computed.transitionDuration, part).to.not.equal('0s');
      expect(computed.transitionProperty, part).to.include('background-color');
      expect(computed.transitionProperty, part).to.include('color');
    }
  });

  it('leaves the resting password-toggle/clear-button background unchanged (unset-regression)', async () => {
    const wrapper = await fixture<HTMLDivElement>(html`
      <div>
        <lr-input type="password" password-toggle value="secret"></lr-input>
        <lr-input clearable value="clear me"></lr-input>
      </div>
    `);
    const password = wrapper.querySelector<LyraInput>('lr-input[type="password"]')!;
    const clearable = wrapper.querySelector<LyraInput>('lr-input[clearable]')!;
    for (const [el, part] of [
      [password, 'password-toggle'],
      [clearable, 'clear-button'],
    ] as const) {
      const target = el.shadowRoot!.querySelector<HTMLElement>(`[part="${part}"]`)!;
      expect(getComputedStyle(target).backgroundColor, part).to.equal('rgba(0, 0, 0, 0)');
    }
  });

  it('resets native appearance unconditionally for search, and restyles (not suppresses) the time picker indicator', () => {
    const css = styles.cssText.replace(/\s+/g, ' ');
    // Previously gated behind :host([clearable]) -- the common non-clearable case kept the glyph.
    expect(css).to.match(/\[part='input'\]\[type='search'\]::-webkit-search-cancel-button/);
    expect(css).to.not.match(
      /:host\(\[clearable\]\) \[part='input'\]\[type='search'\]::-webkit-search-cancel-button/,
    );
    expect(css).to.match(
      /\[part='input'\]\[type='time'\]::-webkit-calendar-picker-indicator\s*\{[^}]*cursor:\s*pointer/,
    );
    expect(css).to.match(/\[type='time'\]:not\(:disabled\):hover::-webkit-calendar-picker-indicator/);
    expect(css).to.match(/\[type='time'\]:not\(:disabled\):active::-webkit-calendar-picker-indicator/);
    expect(css).to.match(/\[type='time'\]:not\(:disabled\):focus-visible::-webkit-calendar-picker-indicator/);
  });

  it('renders canonical focus-ring and distinct pressed tokens on the native time indicator', async () => {
    const el = await fixture<LyraInput>(html`
      <lr-input data-lr-theme-scope
        type="time"
        aria-label="Start time"
        style="
          --lr-focus-ring-color: rgb(1, 2, 3);
          --lr-input-time-picker-active-bg: rgb(4, 5, 6);
          --lr-transition-fast: 0ms;
        "
      ></lr-input>
    `);
    const input = el.input!;
    input.focus();
    expect(getComputedStyle(input).getPropertyValue('--lr-focus-ring-color').trim()).to.equal('rgb(1, 2, 3)');

    const bounds = input.getBoundingClientRect();
    await sendMouse({
      type: 'move',
      position: [Math.round(bounds.left + bounds.width / 2), Math.round(bounds.top + bounds.height / 2)],
    });
    await sendMouse({ type: 'down' });
    try {
      await waitUntil(() => input.matches(':active'), 'native time input did not enter its pressed state');
      await waitUntil(() => getComputedStyle(input).getPropertyValue('--lr-input-time-picker-active-bg').trim() === 'rgb(4, 5, 6)', 'input --lr-input-time-picker-active-bg never reached rgb(4, 5, 6)');
    } finally {
      await sendMouse({ type: 'up' });
      await resetMouse();
    }
  });

  it('normalizes unsupported attribute and property types before native validity and chrome branch', async () => {
    const el = await fixture<LyraInput>(html`
      <lr-input type="unsupported" clearable minlength="3" value="x"></lr-input>
    `);
    let native = el.shadowRoot!.querySelector<HTMLInputElement>('[part="input"]')!;
    expect(el.type).to.equal('text');
    expect(el.getAttribute('type')).to.equal('text');
    expect(native.type).to.equal('text');
    expect(el.shadowRoot!.querySelector('[part="clear-button"]')).not.to.equal(null);

    el.type = 'also-unsupported' as LyraInput['type'];
    el.value = 'x';
    await el.updateComplete;
    native = el.shadowRoot!.querySelector<HTMLInputElement>('[part="input"]')!;
    expect(el.type).to.equal('text');
    expect(native.type).to.equal('text');
    expect(el.validity.tooShort).to.equal(true);
  });

  it('supports size="2xs": tighter padding/font-size than xs, and the ladder\'s tightest floor', async () => {
    const el = (await fixture(html`<lr-input size="2xs" aria-label="Name"></lr-input>`)) as LyraInput;
    const xsEl = (await fixture(html`<lr-input size="xs" aria-label="Name"></lr-input>`)) as LyraInput;
    const field = (host: LyraInput) => host.shadowRoot!.querySelector('[part="input"]') as HTMLElement;
    const row = (host: LyraInput) => host.shadowRoot!.querySelector('[part~="input-wrapper"]') as HTMLElement;
    expect(parseFloat(getComputedStyle(field(el)).fontSize)).to.be.lessThan(
      parseFloat(getComputedStyle(field(xsEl)).fontSize),
    );
    expect(parseFloat(getComputedStyle(row(el)).paddingInlineStart)).to.be.lessThan(
      parseFloat(getComputedStyle(row(xsEl)).paddingInlineStart),
    );
    expect(getComputedStyle(row(el)).minBlockSize).to.equal('20px');
  });

  it('keeps each field height stable as its clear action appears and disappears', async () => {
    for (const size of ['2xs', 'xs', 's', 'm', 'l', 'xl']) {
      const field = await fixture<LyraInput>(html`<lr-input size=${size} clearable aria-label="Name"></lr-input>`);
      const wrapper = field.shadowRoot!.querySelector<HTMLElement>('[part~="input-wrapper"]')!;
      const height = wrapper.getBoundingClientRect().height;
      field.value = 'content';
      await field.updateComplete;
      expect(wrapper.getBoundingClientRect().height, size).to.equal(height);
      const clear = field.shadowRoot!.querySelector<HTMLButtonElement>('[part="clear-button"]')!;
      expect(clear.getBoundingClientRect().height, size).to.be.at.least(24);
      clear.click();
      await field.updateComplete;
      expect(wrapper.getBoundingClientRect().height, size).to.equal(height);
    }
  });

  it('keeps the clear-button hit target at the WCAG 2.5.8 24px floor even at the 2xs size tier', async () => {
    const el = (await fixture(html`
      <lr-input size="2xs" clearable value="content" aria-label="Name"></lr-input>
    `)) as LyraInput;
    const button = el.shadowRoot!.querySelector('[part="clear-button"]') as HTMLButtonElement;
    const rect = button.getBoundingClientRect();
    expect(rect.width).to.be.at.least(24);
    expect(rect.height).to.be.at.least(24);
  });

  it('contains long RTL action/adornment content in an exact 320px allocation', async () => {
    const wrapper = await fixture<HTMLDivElement>(html`
      <div dir="rtl" style="inline-size: 320px; max-inline-size: 320px">
        <lr-input
          clearable
          value="content"
          label="InternationalizedUnbrokenFieldLabelThatMustRemainInsideTheAllocation"
          hint="Supporting copy wraps within the same narrow allocation."
        >
          <span slot="start">VeryLongLeadingAdornment</span>
          <span slot="end">VeryLongTrailingAdornment</span>
        </lr-input>
      </div>
    `);
    const el = wrapper.querySelector('lr-input') as LyraInput;
    expect(wrapper.scrollWidth).to.be.at.most(wrapper.clientWidth);
    expect(el.getBoundingClientRect().width).to.be.at.most(wrapper.getBoundingClientRect().width);
  });

  describe('adornment allocation in a constrained row', () => {
    const part = (el: LyraInput, name: string) =>
      el.shadowRoot!.querySelector<HTMLElement>(`[part~="${name}"]`)!;
    const inlinePadding = (node: Element) => {
      const style = getComputedStyle(node);
      return parseFloat(style.paddingInlineStart) + parseFloat(style.paddingInlineEnd);
    };
    // Rendered width of `text` in the native field's own font, measured on a light-DOM probe: the
    // field's scroll metrics alone cannot tell a fitting value from one scrolled out of view in
    // every engine.
    const textWidth = (reference: Element, text: string) => {
      const style = getComputedStyle(reference);
      const probe = document.createElement('span');
      probe.textContent = text;
      probe.style.cssText = 'position: absolute; visibility: hidden; white-space: pre';
      for (const property of ['fontFamily', 'fontSize', 'fontWeight', 'fontStyle', 'letterSpacing'] as const) {
        probe.style[property] = style[property];
      }
      document.body.append(probe);
      try {
        return probe.getBoundingClientRect().width;
      } finally {
        probe.remove();
      }
    };

    it('keeps a short end unit whole beside a narrow number value, mirrored under RTL', async () => {
      for (const direction of ['ltr', 'rtl'] as const) {
        const wrapper = await fixture<HTMLDivElement>(html`
          <div dir=${direction} style="inline-size: 210px">
            <lr-input type="number" value="1650" aria-label="Energy"><span slot="end">kWh</span></lr-input>
          </div>
        `);
        const el = wrapper.querySelector('lr-input') as LyraInput;
        await el.updateComplete;
        const unit = el.querySelector('span')!;
        const end = part(el, 'end');
        const native = part(el, 'input');
        const row = part(el, 'input-wrapper');
        expect(unit.scrollWidth, `${direction}: the unit text is clipped`).to.be.at.most(unit.clientWidth);
        expect(end.scrollWidth, `${direction}: the end part clips its unit`).to.be.at.most(end.clientWidth);
        expect(
          native.clientWidth - inlinePadding(native),
          `${direction}: the entered value no longer fits its field`,
        ).to.be.at.least(textWidth(native, '1650'));
        expect(row.scrollWidth, `${direction}: the row overflows`).to.be.at.most(row.clientWidth);
        const endBox = end.getBoundingClientRect();
        const inputBox = native.getBoundingClientRect();
        if (direction === 'ltr') {
          expect(endBox.left, 'ltr: the unit trails the value').to.be.at.least(inputBox.right - 0.5);
        } else {
          expect(endBox.right, 'rtl: the unit trails the value on the left').to.be.at.most(inputBox.left + 0.5);
        }
      }
    });

    it('keeps a short start adornment whole too', async () => {
      const el = await fixture<LyraInput>(html`
        <lr-input style="inline-size: 160px" clearable value="1650" aria-label="Price">
          <span slot="start">EUR</span>
        </lr-input>
      `);
      const prefix = el.querySelector('span')!;
      const native = part(el, 'input');
      expect(prefix.scrollWidth, 'the prefix text is clipped').to.be.at.most(prefix.clientWidth);
      expect(native.clientWidth - inlinePadding(native), 'the value no longer fits').to.be.at.least(
        textWidth(native, '1650'),
      );
    });

    it('still caps a genuinely long adornment at half the row and ellipsizes it', async () => {
      const el = await fixture<LyraInput>(html`
        <lr-input style="inline-size: 210px" value="1650" aria-label="Energy">
          <span slot="end">kilowatt-hours per billing period</span>
        </lr-input>
      `);
      const unit = el.querySelector('span')!;
      const end = part(el, 'end');
      const row = part(el, 'input-wrapper');
      expect(getComputedStyle(unit).textOverflow).to.equal('ellipsis');
      expect(unit.scrollWidth, 'the long adornment is not truncated').to.be.greaterThan(unit.clientWidth);
      expect(end.getBoundingClientRect().width).to.be.at.most((row.clientWidth - inlinePadding(row)) / 2 + 0.5);
      expect(row.scrollWidth).to.be.at.most(row.clientWidth);
    });

    it('keeps a four-character value floor between two long adornments', async () => {
      const el = await fixture<LyraInput>(html`
        <lr-input style="inline-size: 210px" value="1650" aria-label="Energy">
          <span slot="start">VeryLongLeadingAdornment</span>
          <span slot="end">VeryLongTrailingAdornment</span>
        </lr-input>
      `);
      const native = part(el, 'input');
      const row = part(el, 'input-wrapper');
      expect(native.getBoundingClientRect().width, 'the value field collapsed').to.be.at.least(
        textWidth(native, '0000') - 0.5,
      );
      for (const slot of ['start', 'end'] as const) {
        const adornment = el.querySelector<HTMLElement>(`[slot="${slot}"]`)!;
        expect(adornment.scrollWidth, `${slot} is not truncated`).to.be.greaterThan(adornment.clientWidth);
      }
      expect(row.scrollWidth).to.be.at.most(row.clientWidth);
    });

    it('never overflows a row narrower than the value floor', async () => {
      for (const width of [40, 90]) {
        const el = await fixture<LyraInput>(html`
          <lr-input style=${`inline-size: ${width}px`} value="1650" aria-label="Energy"><span slot="end">kWh</span></lr-input>
        `);
        const row = part(el, 'input-wrapper');
        expect(row.scrollWidth, `${width}px`).to.be.at.most(row.clientWidth);
        expect(el.getBoundingClientRect().width, `${width}px`).to.be.closeTo(width, 0.5);
      }
    });

    it('lets the field of a row without adornments yield to its fixed actions', async () => {
      // The value floor only protects the field against adornments. Without one the field is the
      // only item that can shrink, so a narrow row must still fit its clear and password buttons.
      for (const direction of ['ltr', 'rtl'] as const) {
        const wrapper = await fixture<HTMLDivElement>(html`
          <div dir=${direction}>
            <lr-input style="inline-size: 80px" clearable value="1650" aria-label="Code"></lr-input>
            <lr-input style="inline-size: 80px" type="password" password-toggle value="secret" aria-label="Secret"></lr-input>
          </div>
        `);
        for (const [host, action] of [
          [wrapper.querySelector<LyraInput>('[clearable]')!, 'clear-button'],
          [wrapper.querySelector<LyraInput>('[password-toggle]')!, 'password-toggle'],
        ] as const) {
          await host.updateComplete;
          const row = part(host, 'input-wrapper');
          const button = part(host, action);
          const rowBox = row.getBoundingClientRect();
          const buttonBox = button.getBoundingClientRect();
          expect(row.scrollWidth, `${direction} ${action}: the row overflows`).to.be.at.most(row.clientWidth);
          expect(buttonBox.left, `${direction} ${action}: the action leaves the row`).to.be.at.least(rowBox.left - 0.5);
          expect(buttonBox.right, `${direction} ${action}: the action leaves the row`).to.be.at.most(rowBox.right + 0.5);
        }
      }
    });

    it('keeps its intrinsic width in a shrink-to-fit container', async () => {
      // The row's small flex basis only governs how a constrained row is shared out: an inline
      // block, an auto grid track and a flex item still size the field to its native intrinsic
      // width, exactly as an explicit auto basis does.
      const wrapper = await fixture<HTMLDivElement>(html`
        <div>
          <style>
            .auto-basis::part(input) {
              flex-basis: auto;
            }
          </style>
          <div style="display: inline-block">
            <lr-input value="1650" aria-label="Energy"><span slot="end">kWh</span></lr-input>
          </div>
          <div style="display: inline-block">
            <lr-input class="auto-basis" value="1650" aria-label="Energy"><span slot="end">kWh</span></lr-input>
          </div>
          <div style="display: grid; grid-template-columns: auto 1fr">
            <lr-input value="1650" aria-label="Energy"><span slot="end">kWh</span></lr-input>
            <span></span>
          </div>
          <div style="display: flex">
            <lr-input value="1650" aria-label="Energy"><span slot="end">kWh</span></lr-input>
          </div>
        </div>
      `);
      const hosts = [...wrapper.querySelectorAll<LyraInput>('lr-input')];
      expect(hosts.length).to.equal(4);
      const [inlineBlock, reference, gridItem, flexItem] = hosts as [LyraInput, LyraInput, LyraInput, LyraInput];
      const expected = reference.getBoundingClientRect().width;
      for (const [label, host] of [['inline-block', inlineBlock], ['grid auto track', gridItem], ['flex item', flexItem]] as const) {
        expect(host.getBoundingClientRect().width, label).to.be.closeTo(expected, 1);
        const unit = host.querySelector('span')!;
        expect(unit.scrollWidth, `${label}: the unit text is clipped`).to.be.at.most(unit.clientWidth);
      }
    });
  });

  it('reflects size="2xs" as a host attribute', async () => {
    const el = (await fixture(html`<lr-input size="2xs"></lr-input>`)) as LyraInput;
    expect(el.size).to.equal('2xs');
    expect(el.getAttribute('size')).to.equal('2xs');
  });

  describe('exact-height escape hatch', () => {
    const wrapper = (el: LyraInput) =>
      el.shadowRoot!.querySelector('[part~="input-wrapper"]') as HTMLElement;

    it('keeps the per-size min-height floor when --lr-input-control-height is unset', async () => {
      const mEl = (await fixture(html`<lr-input aria-label="Name"></lr-input>`)) as LyraInput;
      const sEl = (await fixture(html`<lr-input size="s" aria-label="Name"></lr-input>`)) as LyraInput;
      expect(getComputedStyle(wrapper(mEl)).minBlockSize).to.equal('36px');
      expect(getComputedStyle(wrapper(sEl)).minBlockSize).to.equal('32px');
    });

    it('pins an exact control height with no ::part() rule, at the default and non-default sizes', async () => {
      const mEl = (await fixture(html`<lr-input aria-label="Name"></lr-input>`)) as LyraInput;
      mEl.style.setProperty('--lr-input-control-height', '44px');
      await mEl.updateComplete;
      expect(getComputedStyle(wrapper(mEl)).blockSize).to.equal('44px');
      expect(getComputedStyle(wrapper(mEl)).minBlockSize).to.equal('44px');

      const sEl = (await fixture(html`<lr-input size="s" aria-label="Name"></lr-input>`)) as LyraInput;
      sEl.style.setProperty('--lr-input-control-height', '44px');
      await sEl.updateComplete;
      expect(getComputedStyle(wrapper(sEl)).blockSize).to.equal('44px');
    });
  });

  describe('gap/radius custom properties', () => {
    const wrapper = (el: LyraInput) =>
      el.shadowRoot!.querySelector('[part~="input-wrapper"]') as HTMLElement;

    it('exposes --lr-input-gap and --lr-input-radius, defaulting to the shared token defaults', async () => {
      const el = (await fixture(html`<lr-input aria-label="Name"></lr-input>`)) as LyraInput;
      const cs = getComputedStyle(wrapper(el));
      expect(cs.gap).to.equal('4px');
      expect(cs.borderRadius).to.equal('8px');
    });

    it('retunes the input-wrapper gap and corner radius with no ::part() rule', async () => {
      const el = (await fixture(html`<lr-input aria-label="Name"></lr-input>`)) as LyraInput;
      el.style.setProperty('--lr-input-gap', '12px');
      el.style.setProperty('--lr-input-radius', '3px');
      await el.updateComplete;
      const cs = getComputedStyle(wrapper(el));
      expect(cs.gap).to.equal('12px');
      expect(cs.borderRadius).to.equal('3px');
    });

    it('keeps the gap constant across tiers while the radius follows the shared ladder', async () => {
      const wrapperOf = (host: LyraInput) =>
        host.shadowRoot!.querySelector('[part~="input-wrapper"]') as HTMLElement;
      const mEl = (await fixture(html`<lr-input aria-label="Name"></lr-input>`)) as LyraInput;
      const xsEl = (await fixture(html`<lr-input size="xs" aria-label="Name"></lr-input>`)) as LyraInput;
      // The adornment gap is deliberately outside the ladder -- it never varied by tier.
      expect(getComputedStyle(wrapperOf(mEl)).gap).to.equal('4px');
      expect(getComputedStyle(wrapperOf(xsEl)).gap).to.equal('4px');
      // The radius does vary: an 8px corner on a 24px-tall control reads as a lozenge.
      expect(getComputedStyle(wrapperOf(mEl)).borderTopLeftRadius).to.equal('8px');
      expect(getComputedStyle(wrapperOf(xsEl)).borderTopLeftRadius).to.equal('4px');
    });
  });
});

it('dims the input-wrapper chrome via the :disabled pseudo-class when disabled directly or only through an ancestor fieldset', async () => {
  // :host([disabled]) alone only ever matches a directly-set disabled attribute -- a form-
  // associated custom element (FormAssociated mixin, `static formAssociated = true`) is also
  // :disabled when an ancestor <fieldset disabled> cascades into it, and only :host(:disabled)
  // tracks that. Mirrors lr-date-input's/lr-radio's identical fix.
  const direct = (await fixture(html`<lr-input disabled></lr-input>`)) as LyraInput;
  const directWrapper = direct.shadowRoot!.querySelector('[part~="input-wrapper"]') as HTMLElement;
  expect(getComputedStyle(directWrapper).opacity).to.equal(
    getComputedStyle(directWrapper).getPropertyValue('--lr-opacity-disabled').trim(),
  );
  expect(getComputedStyle(directWrapper).cursor).to.equal('not-allowed');

  const form = (await fixture(html`
    <form><fieldset disabled><lr-input></lr-input></fieldset></form>
  `)) as HTMLFormElement;
  const el = form.querySelector('lr-input') as LyraInput;
  const wrapper = el.shadowRoot!.querySelector('[part~="input-wrapper"]') as HTMLElement;
  expect(el.hasAttribute('disabled'), 'the host attribute must not be mutated by fieldset cascading').to.be.false;
  expect(getComputedStyle(wrapper).opacity).to.equal(
    getComputedStyle(wrapper).getPropertyValue('--lr-opacity-disabled').trim(),
  );
  expect(getComputedStyle(wrapper).cursor).to.equal('not-allowed');
});

it('forwards host click to the native input and suppresses it while effectively disabled', async () => {
  const form = (await fixture(html`
    <form><fieldset><lr-input></lr-input></fieldset></form>
  `)) as HTMLFormElement;
  const el = form.querySelector('lr-input') as LyraInput;
  const fieldset = form.querySelector('fieldset') as HTMLFieldSetElement;
  const input = el.shadowRoot!.querySelector('input') as HTMLInputElement;
  let clicks = 0;
  input.addEventListener('click', () => clicks++);

  el.click();
  expect(clicks).to.equal(1);
  fieldset.disabled = true;
  el.click();
  expect(clicks).to.equal(1);
});

// -- Slotted supporting text ------------------------------------------------

it('preserves rendered hint/error behavior while shared slot presence changes', async () => {
  const el = (await fixture(html`
    <lr-input label="Name">
      <span slot="hint">Full legal name</span>
      <span slot="error">Required</span>
    </lr-input>
  `)) as LyraInput;
  await el.updateComplete;
  const hint = el.shadowRoot!.querySelector('[part~="hint"]') as HTMLElement;
  const error = el.shadowRoot!.querySelector('[part="error"]') as HTMLElement;
  expect(hint.hidden).to.be.false;
  expect(error.hidden).to.be.false;

  el.querySelector('[slot="hint"]')!.remove();
  el.querySelector('[slot="error"]')!.remove();
  await new Promise((r) => requestAnimationFrame(() => r(null)));
  await el.updateComplete;
  expect(hint.hidden).to.be.true;
  expect(error.hidden).to.be.true;
});

it('inherits public row geometry and paint hooks across size, appearance, and pill fallbacks', async () => {
  const wrapper = await fixture<HTMLElement>(html`
    <div style="--lr-input-control-min-height: 47px; --lr-input-padding-inline: 17px; --lr-input-font-size: 18px; --lr-input-gap: 13px; --lr-input-radius: 21px; --lr-input-fill: rgb(1, 2, 3); --lr-input-border-color: rgb(4, 5, 6)">
      <lr-input size="xs" appearance="filled" pill>
        <span slot="start">start</span>
      </lr-input>
    </div>
  `);
  const el = wrapper.querySelector('lr-input') as LyraInput;
  const row = el.shadowRoot!.querySelector('[part~="input-wrapper"]') as HTMLElement;
  const input = el.shadowRoot!.querySelector('[part="input"]') as HTMLInputElement;
  const computed = getComputedStyle(row);
  expect(computed.minBlockSize).to.equal('47px');
  expect(computed.paddingInlineStart).to.equal('17px');
  expect(computed.gap).to.equal('13px');
  expect(computed.borderTopLeftRadius).to.equal('21px');
  expect(computed.backgroundColor).to.equal('rgb(1, 2, 3)');
  expect(computed.borderTopColor).to.equal('rgb(4, 5, 6)');
  expect(getComputedStyle(input).fontSize).to.equal('18px');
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
