import { aTimeout, expect, fixture, html, oneEvent, waitUntil } from '@open-wc/testing';
import { sendKeys } from '@web/test-runner-commands';
import { resetMouse, sendMouse } from '../../../../test/wtr-mouse.js';
import '../../lr-combobox.js';
import '../../lr-option.js';
import type { LyraCombobox } from '../../lr-combobox.js';
import type { LyraOption } from '../../lr-option.js';
import { focusByKeyboard } from '../../../../test/wtr-focus.js';

const inputOf = (el: LyraCombobox) => el.shadowRoot!.querySelector<HTMLInputElement>('[part="combobox-input"]')!;

async function typeText(el: LyraCombobox, text: string): Promise<HTMLInputElement> {
  const input = inputOf(el);
  input.value = text;
  input.dispatchEvent(new InputEvent('input', { bubbles: true, composed: true, data: text, inputType: 'insertText' }));
  await el.updateComplete;
  return input;
}

const key = (input: HTMLInputElement, name: string) => {
  const event = new KeyboardEvent('keydown', { key: name, bubbles: true, composed: true, cancelable: true });
  input.dispatchEvent(event);
  return event;
};

async function mount(): Promise<{ form: HTMLFormElement; el: LyraCombobox; after: HTMLButtonElement }> {
  const form = await fixture<HTMLFormElement>(html`
    <form>
      <lr-combobox label="Description" name="description" commit="text">
        <lr-option value="art-1">Steel bracket</lr-option>
        <lr-option value="art-2">Steel bolt</lr-option>
      </lr-combobox>
      <button type="button">After</button>
    </form>
  `);
  const el = form.querySelector('lr-combobox') as LyraCombobox;
  (el.querySelectorAll('lr-option')[1] as LyraOption).data = { sku: 42 };
  await el.updateComplete;
  return { form, el, after: form.querySelector('button')! };
}

describe('lr-combobox commit="text"', () => {
  // A press that fails mid-test must not leave the pointer down or hovering for the next one.
  afterEach(() => resetMouse());

  it('writes a picked label into the value, reports the option data, and keeps the text after blur', async () => {
    const { form, el, after } = await mount();
    const input = await typeText(el, 'bolt');
    key(input, 'ArrowDown');
    await el.updateComplete;
    const change = oneEvent(el, 'lr-change');
    key(input, 'Enter');
    const { detail } = await change;
    expect(detail.value).to.equal('Steel bolt');
    expect(detail.data).to.deep.equal([{ sku: 42 }]);
    expect(el.value).to.equal('Steel bolt');
    expect(new FormData(form).get('description')).to.equal('Steel bolt');
    after.focus();
    await el.updateComplete;
    expect(inputOf(el).value).to.equal('Steel bolt');
    expect(el.shadowRoot!.querySelector('[part="unknown-value"]') === null).to.be.true;
  });

  it('commits free text on Enter (consuming it while the list is open) and on blur', async () => {
    const { el, after } = await mount();
    const input = await typeText(el, 'Custom part');
    expect(el.open).to.be.true;
    const enter = key(input, 'Enter');
    await el.updateComplete;
    expect(enter.defaultPrevented).to.be.true;
    expect(el.value).to.equal('Custom part');
    expect(el.open).to.be.false;

    // Reopening edits the committed text in place rather than blanking it.
    await el.show();
    expect(inputOf(el).value).to.equal('Custom part');
    input.focus();
    await typeText(el, 'Custom part 2');
    const change = oneEvent(el, 'lr-change');
    after.focus();
    const { detail } = await change;
    expect(detail.value).to.equal('Custom part 2');
    expect(detail.data).to.deep.equal([undefined]);
    await el.updateComplete;
    expect(inputOf(el).value).to.equal('Custom part 2');
  });

  async function pendingSearch() {
    let resolveResults!: (options: { value: string; label: string }[]) => void;
    const pending = new Promise<{ value: string; label: string }[]>(resolve => { resolveResults = resolve; });
    const el = await fixture<LyraCombobox>(html`
      <lr-combobox label="Search" commit="text" source-delay="0" open
        .source=${async (query: string) => query === 'Pending' ? pending : [{ value: 'a', label: 'Alpha' }]}>
      </lr-combobox>`);
    const rowLabel = () => el.shadowRoot!.querySelector('[part~="option"]')?.textContent?.trim();
    await waitUntil(() => rowLabel() === 'Alpha', 'initial results render');
    const input = await typeText(el, 'Pending');
    await waitUntil(() => el.matches(':state(showing-loading-row)'), 'pending request replaces the list with a status row');
    expect(rowLabel()).to.equal(undefined);
    return { el, input, resolveResults, rowLabel };
  }

  it('commits the draft after ArrowDown and Enter on a loading-only source', async () => {
    const { el, input } = await pendingSearch();
    const changes: (string | readonly string[])[] = [];
    const activations: string[] = [];
    el.addEventListener('lr-change-request', event => changes.push(event.detail.value));
    el.addEventListener('lr-activate', event => activations.push(event.detail.value));
    key(input, 'ArrowDown');
    await el.updateComplete;
    const active = input.getAttribute('aria-activedescendant');
    key(input, 'Enter');
    await el.updateComplete;
    expect({ active, value: el.value, open: el.open }).to.deep.equal({ active: null, value: 'Pending', open: false });
    expect(changes).to.deep.equal(['Pending']);
    expect(activations).to.deep.equal([]);
  });

  it('navigates and commits the returned row after a loading-only source settles', async () => {
    const { el, input, resolveResults, rowLabel } = await pendingSearch();
    for (const name of ['End', 'ArrowUp', 'Home']) {
      key(input, name);
      await el.updateComplete;
      expect(input.hasAttribute('aria-activedescendant'), name).to.equal(false);
    }
    resolveResults([{ value: 'p', label: 'Pending result' }]);
    await waitUntil(() => rowLabel() === 'Pending result', 'new result renders');
    expect(input.hasAttribute('aria-activedescendant')).to.equal(false);
    key(input, 'ArrowDown');
    await el.updateComplete;
    const active = input.getAttribute('aria-activedescendant');
    expect(el.shadowRoot!.getElementById(active ?? '')?.textContent?.trim()).to.equal('Pending result');
    const activations: string[] = [];
    el.addEventListener('lr-activate', event => activations.push(event.detail.value));
    key(input, 'Enter');
    await el.updateComplete;
    expect(el.value).to.equal('Pending result');
    expect(activations).to.deep.equal(['p']);
  });

  it('removes a highlighted local option from keyboard navigation when public loading hides it', async () => {
    const { el } = await mount();
    const input = await typeText(el, 'bolt');
    key(input, 'ArrowDown');
    await el.updateComplete;
    expect(input.hasAttribute('aria-activedescendant')).to.equal(true);
    el.loading = true;
    await el.updateComplete;
    expect(el.matches(':state(showing-loading-row)')).to.equal(true);
    const active = input.getAttribute('aria-activedescendant');
    key(input, 'Enter');
    await el.updateComplete;
    expect({ active, value: el.value }).to.deep.equal({ active: null, value: 'bolt' });
  });

  it('does not restore a highlight that public loading hid once the list returns', async () => {
    const { el } = await mount();
    const input = await typeText(el, 'Steel');
    key(input, 'ArrowDown');
    await el.updateComplete;
    expect(input.hasAttribute('aria-activedescendant')).to.equal(true);
    el.loading = true;
    await el.updateComplete;
    el.loading = false;
    await el.updateComplete;
    expect(input.hasAttribute('aria-activedescendant')).to.equal(false);
  });

  it('commits free text on Enter while closed and still submits the form', async () => {
    const { form, el } = await mount();
    const input = await typeText(el, 'Zzz');
    await el.hide();
    // Escape-like dismissal reverts the draft; type again with the list closed by a veto.
    expect(el.value).to.equal('');
    el.addEventListener('lr-show', (event) => event.preventDefault(), { once: true });
    await typeText(el, 'Zzz');
    expect(el.open).to.be.false;
    form.addEventListener('submit', (event) => event.preventDefault());
    const submitted = oneEvent(form, 'submit');
    key(input, 'Enter');
    await el.updateComplete;
    expect(el.value).to.equal('Zzz');
    await submitted;
  });

  for (const write of ['none', 'value', 'inputValue'] as const) {
    it(`retires refused text on blur without repeating the request (listener write: ${write})`, async () => {
      const { form, el, after } = await mount();
      el.value = 'Old';
      await el.updateComplete;
      const requests: unknown[] = [];
      el.addEventListener('lr-change-request', event => {
        requests.push(event.detail.value);
        event.preventDefault();
        if (write === 'value') el.value = 'Replacement';
        if (write === 'inputValue') el.inputValue = 'Suggested';
      });
      await focusByKeyboard(inputOf(el));
      const input = await typeText(el, 'New');
      await focusByKeyboard(after);
      await el.updateComplete;
      const value = write === 'value' ? 'Replacement' : 'Old';
      const displayed = input.value;
      await focusByKeyboard(input);
      await focusByKeyboard(after);
      await el.updateComplete;
      expect(requests).to.deep.equal(['New']);
      expect(displayed).to.equal(write === 'inputValue' ? 'Suggested' : value);
      expect([el.value, new FormData(form).get('description')]).to.deep.equal([value, value]);
    });
  }

  it('does not submit the old value when Enter on a closed list is refused', async () => {
    const { form, el } = await mount();
    el.value = 'Old';
    await el.updateComplete;
    await focusByKeyboard(inputOf(el));
    const input = await typeText(el, 'New');
    key(input, 'Escape');
    await el.updateComplete;
    expect(el.open).to.be.false;
    const events: string[] = [];
    el.addEventListener('lr-change-request', event => { events.push(event.type); event.preventDefault(); });
    form.addEventListener('submit', event => { events.push(event.type); event.preventDefault(); });
    const enter = key(input, 'Enter');
    await aTimeout(0); // Implicit submission is deferred until after keydown.
    expect(events).to.deep.equal(['lr-change-request']);
    expect(enter.defaultPrevented).to.be.true;
    expect(el.value).to.equal('Old');
  });

  it('clears the value when the text is emptied and focus leaves', async () => {
    const { el, after } = await mount();
    el.value = 'Old text';
    await el.updateComplete;
    expect(inputOf(el).value).to.equal('Old text');
    inputOf(el).focus();
    await el.updateComplete;
    await typeText(el, '');
    after.focus();
    await el.updateComplete;
    expect(el.value).to.equal('');
  });

  it('keeps the default value mode committing the option value', async () => {
    const el = await fixture<LyraCombobox>(html`
      <lr-combobox label="Part"><lr-option value="art-1">Steel bracket</lr-option></lr-combobox>
    `);
    const input = await typeText(el, 'bracket');
    key(input, 'ArrowDown');
    await el.updateComplete;
    key(input, 'Enter');
    await el.updateComplete;
    expect(el.value).to.equal('art-1');
    expect(el.commit).to.equal('value');
  });

  it('opens on keyboard focus and reopens on a press of the already-focused input', async () => {
    const { el } = await mount();
    await focusByKeyboard(inputOf(el));
    await el.updateComplete;
    expect(el.open).to.be.true;
    await el.hide();
    expect(el.shadowRoot!.activeElement === inputOf(el)).to.be.true;
    const rect = inputOf(el).getBoundingClientRect();
    await sendMouse({ type: 'click', position: [Math.round(rect.left + 8), Math.round(rect.top + rect.height / 2)] });
    await resetMouse();
    await el.updateComplete;
    expect(el.open).to.be.true;
    await sendKeys({ press: 'Escape' });
    await el.updateComplete;
    expect(el.open).to.be.false;
  });
  it('honours a vetoed change request, the clear button, a source and the minimum query', async () => {
    const { el } = await mount();
    el.addEventListener('lr-change-request', (event) => event.preventDefault(), { once: true });
    key(await typeText(el, 'Vetoed'), 'Enter');
    await el.updateComplete;
    expect(el.value).to.equal('');

    el.withClear = true;
    el.value = 'Some text';
    await el.updateComplete;
    el.shadowRoot!.querySelector<HTMLButtonElement>('[part~="clear-button"]')!.click();
    await el.updateComplete;
    expect(el.value).to.equal('');

    const sourced = await fixture<LyraCombobox>(html`<lr-combobox label="Sourced" commit="text"></lr-combobox>`);
    sourced.source = async () => [];
    sourced.value = 'From source';
    await sourced.updateComplete;
    await sourced.show();
    expect(inputOf(sourced).value).to.equal('From source');

    const gated = await fixture<LyraCombobox>(html`<lr-combobox label="Gated" commit="text" min-query-length="5"></lr-combobox>`);
    gated.value = 'abc';
    await gated.updateComplete;
    await gated.show();
    expect(gated.open).to.be.false;
    expect(inputOf(gated).value).to.equal('abc');
  });

  it('opens once on a first press and does not toggle on a press while open', async () => {
    const { el } = await mount();
    let shows = 0;
    el.addEventListener('lr-show', () => (shows += 1));
    const press = async () => {
      const rect = inputOf(el).getBoundingClientRect();
      await sendMouse({ type: 'click', position: [Math.round(rect.left + 8), Math.round(rect.top + rect.height / 2)] });
      await resetMouse();
      await el.updateComplete;
    };
    // Unfocused: the press itself does not open; the focus it causes does.
    await press();
    expect(el.open).to.be.true;
    expect(shows).to.equal(1);
    await press();
    expect(el.open).to.be.true;
    expect(shows).to.equal(1);
  });

  it('does not reopen a readonly focused input on press', async () => {
    const { el } = await mount();
    el.readonly = true;
    await el.updateComplete;
    inputOf(el).focus();
    const rect = inputOf(el).getBoundingClientRect();
    await sendMouse({ type: 'click', position: [Math.round(rect.left + 8), Math.round(rect.top + rect.height / 2)] });
    await resetMouse();
    await el.updateComplete;
    expect(el.open).to.be.false;
  });
  it('does not commit the pre-reset text on the blur after a programmatic form reset', async () => {
    const form = await fixture<HTMLFormElement>(html`
      <form>
        <lr-combobox label="Description" name="description" commit="text" .defaultValue=${'Steel bolt'}>
          <lr-option value="art-1">Steel bracket</lr-option>
        </lr-combobox>
        <button type="button">After</button>
      </form>
    `);
    const el = form.querySelector('lr-combobox') as LyraCombobox;
    await el.updateComplete;
    await focusByKeyboard(inputOf(el));
    await typeText(el, 'Custom part');
    form.reset();
    await el.updateComplete;
    expect(el.value).to.equal('Steel bolt');
    const changes: unknown[] = [];
    el.addEventListener('lr-change', (event) => changes.push((event as CustomEvent).detail));
    await focusByKeyboard(form.querySelector('button')!);
    await el.updateComplete;
    expect(el.value, 'the reset default survives the blur').to.equal('Steel bolt');
    expect(changes.length).to.equal(0);
  });
  it('normalizes an unsupported commit mode on the property and the attribute', async () => {
    const { el } = await mount();
    el.commit = 'label' as 'text';
    await el.updateComplete;
    expect([el.commit, el.getAttribute('commit')]).to.deep.equal(['value', 'value']);
    el.setAttribute('commit', 'Text');
    await el.updateComplete;
    expect([el.commit, el.getAttribute('commit')]).to.deep.equal(['value', 'value']);
  });
});

describe('lr-combobox commit="text" empty value', () => {
  it('treats an empty-string value as no value: the placeholder shows and required reports valueMissing', async () => {
    const el = await fixture<LyraCombobox>(html`
      <lr-combobox label="Description" commit="text" placeholder="Describe the part" required>
        <lr-option value="art-1">Steel bracket</lr-option>
      </lr-combobox>
    `);
    el.value = 'Steel bracket';
    await el.updateComplete;
    expect(inputOf(el).placeholder).to.equal('');
    el.value = '';
    await el.updateComplete;
    expect(el.value).to.equal('');
    expect(inputOf(el).placeholder).to.equal('Describe the part');
    expect(el.validity.valueMissing).to.equal(true);
    el.defaultValue = '';
    el.formResetCallback();
    await el.updateComplete;
    expect(inputOf(el).placeholder).to.equal('Describe the part');
  });

  it('drops an empty value written before commit="text" is set', async () => {
    const el = await fixture<LyraCombobox>(html`
      <lr-combobox label="Description" placeholder="Describe the part" .value=${''}></lr-combobox>
    `);
    el.commit = 'text';
    await el.updateComplete;
    expect(inputOf(el).placeholder).to.equal('Describe the part');
  });
});

describe('lr-combobox commit="text" row picks', () => {
  async function pickActiveRow(el: LyraCombobox, text: string): Promise<void> {
    const input = await typeText(el, text);
    key(input, 'ArrowDown');
    await el.updateComplete;
    key(input, 'Enter');
    await el.updateComplete;
  }

  it('reports no activation for a vetoed pick', async () => {
    const { el } = await mount();
    const activations: string[] = [];
    el.addEventListener('lr-activate', (event) => activations.push(event.detail.value));
    el.addEventListener('lr-change-request', (event) => event.preventDefault());
    await pickActiveRow(el, 'bolt');
    expect(el.value).to.equal('');
    expect(activations).to.deep.equal([]);
  });

  it('rejects a pick whose option a request listener withdraws', async () => {
    const { el } = await mount();
    const bolt = el.querySelectorAll('lr-option')[1] as LyraOption;
    el.addEventListener('lr-change-request', () => { bolt.disabled = true; }, { once: true });
    await pickActiveRow(el, 'bolt');
    expect(el.value).to.equal('');
  });

  it('appends the option an accepted create row makes', async () => {
    const { el } = await mount();
    el.allowCreate = true;
    const created: string[] = [];
    el.addEventListener('lr-create', (event) => created.push(event.detail.inputValue));
    await pickActiveRow(el, 'Copper rivet');
    expect(created).to.deep.equal(['Copper rivet']);
    expect(el.value).to.equal('Copper rivet');
    expect(el.querySelector('lr-option[value="Copper rivet"]')?.textContent).to.equal('Copper rivet');
  });
});
