import { fixture, expect, html, oneEvent, waitUntil } from '@open-wc/testing';
import { hoverUntilMatched, resetMouse, sendMouse, settlePointer } from '../../../../test/wtr-mouse.js';
import '../../lr-input.js';
import '../../lr-button.js';
import type { LyraInput } from './input.class.js';
import { styles } from './input.styles.js';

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
  });});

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

it('omits #input-required unless required is set and syncs data-user-invalid on the wrapper across validation and form reset', async () => {
  const form = await fixture<HTMLFormElement>(html`<form><lr-input label="Code"></lr-input></form>`);
  const el = form.querySelector('lr-input') as LyraInput;
  await el.updateComplete;
  const input = el.shadowRoot!.querySelector<HTMLInputElement>('[part="input"]')!;
  const wrapper = el.shadowRoot!.querySelector<HTMLElement>('[part~="input-wrapper"]')!;

  expect(el.shadowRoot!.querySelector('#input-required') === null).to.equal(true);
  expect(wrapper.hasAttribute('data-user-invalid')).to.equal(false);

  el.required = true;
  await el.updateComplete;
  expect(el.shadowRoot!.querySelector('#input-required') !== null).to.equal(true);
  expect(input.getAttribute('aria-describedby') ?? '').to.include('input-required');

  // Reporting validity on an empty required input marks user-invalid on the wrapper; form reset clears it.
  expect(el.reportValidity()).to.equal(false);
  await el.updateComplete;
  expect(wrapper.hasAttribute('data-user-invalid')).to.equal(true);

  form.reset();
  await el.updateComplete;
  expect(wrapper.hasAttribute('data-user-invalid')).to.equal(false);
});
