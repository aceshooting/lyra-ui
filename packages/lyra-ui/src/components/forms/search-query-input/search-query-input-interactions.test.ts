import { expect, fixture, html, oneEvent, waitUntil } from '@open-wc/testing';
import { sendKeys } from '@web/test-runner-commands';
import { resetMouse, sendMouse } from '../../../../test/wtr-mouse.js';
import { roundedCenterOf } from '../../../../test/geometry.js';
import { __setAnchoredOverlayRuntimeLoaderForTesting } from '../../../internal/anchored-overlay-runtime.js';
import { ANNOUNCEMENT_SINK_ATTRIBUTE } from '../../../internal/announcer.js';
import { getNumberFormat } from '../../../internal/intl-cache.js';
import type {
  LyraSearchFacet,
  LyraSearchQueryEventDetail,
  LyraSearchQuerySearchDetail,
  LyraSearchQueryInput,
  LyraSearchQueryToken,
} from './search-query-input.class.js';
import '../../lr-search-query-input.js';

const FACETS: readonly LyraSearchFacet[] = [
  {
    key: 'status',
    label: 'Status',
    description: 'Workflow status',
    operators: [':', '!='],
    options: [
      { value: 'open', label: 'Open', description: 'Open issues' },
      { value: 'closed', label: 'Closed', description: 'Closed issues' },
    ],
  },
  {
    key: 'level',
    label: 'Level',
    description: 'Severity level',
    negated: true,
    options: [
      { value: 'debug', label: 'Debug' },
      { value: 'error', label: 'Error' },
    ],
  },
  {
    key: 'latency',
    label: 'Latency',
    description: 'Response latency in ms',
    operators: [':', '>', '>=', '<', '<='],
    options: [
      { value: '100', label: '100ms' },
      { value: '250', label: '250ms' },
    ],
  },
  {
    key: 'locked',
    label: 'Locked',
    negated: false,
    options: [{ value: 'true', label: 'Yes' }],
  },
];

function setInputDraft(input: HTMLInputElement, text: string): void {
  input.value = text;
  input.dispatchEvent(new Event('input', { bubbles: true }));
}

describe('<lr-search-query-input> interactions, autocomplete, and hardening', () => {
  it('suggests a facet when its typed label mixes ASCII and other letters', async () => {
    const el = await fixture<LyraSearchQueryInput>(html`
      <lr-search-query-input
        .facets=${[
          { key: 'process', label: 'İşlem' },
          { key: 'record', label: 'Kayıt' },
          { key: 'size', label: 'Größe' },
        ]}
      ></lr-search-query-input>
    `);
    const input = el.shadowRoot!.querySelector<HTMLInputElement>('input')!;
    input.focus();
    for (const [typed, label] of [
      ['işl', 'İşlem'],
      ['kayıt', 'Kayıt'],
      ['größe', 'Größe'],
    ] as const) {
      setInputDraft(input, typed);
      await el.updateComplete;
      const options = [...el.shadowRoot!.querySelectorAll('[role="option"]')];
      expect(options.length, typed).to.equal(1);
      expect(options[0]!.textContent, typed).to.contain(label);
    }
  });

  afterEach(async () => {
    await resetMouse();
  });

  it('navigates contextual facet -> operator -> option suggestions via keyboard and stays accessible while open', async () => {
    const el = await fixture<LyraSearchQueryInput>(html`
      <lr-search-query-input
        label="Search telemetry"
        with-clear
        .facets=${FACETS}
      ></lr-search-query-input>
    `);
    await el.updateComplete;
    const input = el.shadowRoot!.querySelector<HTMLInputElement>('[part="input"]')!;

    el.focus();
    await el.updateComplete;
    await waitUntil(() => el.shadowRoot!.querySelector('[part="listbox"][data-positioned]') !== null);

    expect(input.getAttribute('aria-expanded')).to.equal('true');
    const initialOptions = el.shadowRoot!.querySelectorAll('[part="option"]');
    expect(initialOptions.length).to.equal(4);
    await expect(el).to.be.accessible();

    // Filter facets by typing 'lat'
    setInputDraft(input, 'lat');
    await el.updateComplete;
    const filteredFacets = el.shadowRoot!.querySelectorAll('[part="option"]');
    expect(filteredFacets.length).to.equal(1);
    expect(filteredFacets[0]!.textContent).to.include('Latency');

    // ArrowDown highlights the facet, Tab accepts -> inserts 'latency:' and shows operators + options
    await sendKeys({ press: 'ArrowDown' });
    await el.updateComplete;
    expect(input.getAttribute('aria-activedescendant')).to.equal(filteredFacets[0]!.id);
    expect(filteredFacets[0]!.getAttribute('aria-selected')).to.equal('true');

    await sendKeys({ press: 'Tab' });
    await el.updateComplete;
    expect(input.value).to.equal('latency:');
    expect(input.getAttribute('aria-expanded')).to.equal('true');
    const opAndOptRows = el.shadowRoot!.querySelectorAll('[part="option"]');
    // Operators (> >= < <=) + options (100, 250) = 6
    expect(opAndOptRows.length).to.equal(6);

    // ArrowDown twice to select '>=' operator and press Enter
    await sendKeys({ press: 'ArrowDown' });
    await sendKeys({ press: 'ArrowDown' });
    await el.updateComplete;
    await sendKeys({ press: 'Enter' });
    await el.updateComplete;
    expect(input.value).to.equal('latency:>=');

    // Now options for latency are shown; press ArrowUp to wrap to '250ms' and press Enter to commit chip
    const changePromise = oneEvent(el, 'lr-change');
    await sendKeys({ press: 'ArrowUp' });
    await el.updateComplete;
    await sendKeys({ press: 'Enter' });
    const changeEvent = (await changePromise) as CustomEvent<LyraSearchQueryEventDetail>;
    await el.updateComplete;

    expect(changeEvent.detail.value).to.equal('latency:>=250');
    expect(el.value).to.equal('latency:>=250');
    expect(el.shadowRoot!.querySelectorAll('[part="token"]').length).to.equal(1);
    expect(input.value).to.equal('');
    expect(input.getAttribute('aria-expanded')).to.equal('false');
  });

  it('commits typed facets on Space, emits lr-search on Enter without active suggestion or submit click, and handles Escape', async () => {
    const el = await fixture<LyraSearchQueryInput>(html`
      <lr-search-query-input label="Logs" .facets=${FACETS}></lr-search-query-input>
    `);
    await el.updateComplete;
    const input = el.shadowRoot!.querySelector<HTMLInputElement>('[part="input"]')!;

    el.focus();
    await el.updateComplete;
    expect(input.getAttribute('aria-expanded')).to.equal('true');

    // Escape dismisses popup without losing input focus
    await sendKeys({ press: 'Escape' });
    await el.updateComplete;
    expect(input.getAttribute('aria-expanded')).to.equal('false');
    expect(el.shadowRoot!.activeElement === input).to.equal(true);

    // ArrowDown reopens popup
    await sendKeys({ press: 'ArrowDown' });
    await el.updateComplete;
    expect(input.getAttribute('aria-expanded')).to.equal('true');

    // Typing a negated facet prefix excludes facets with negated: false
    setInputDraft(input, '-');
    await el.updateComplete;
    const negatedSuggestions = Array.from(el.shadowRoot!.querySelectorAll('[part="option"]')).map(
      (n) => n.textContent ?? '',
    );
    expect(negatedSuggestions.some((text) => text.includes('Locked'))).to.equal(false);
    expect(negatedSuggestions.some((text) => text.includes('Level'))).to.equal(true);

    // Typing a complete facet followed by space promotes it to a chip
    setInputDraft(input, '-level:debug ');
    await el.updateComplete;
    expect(el.shadowRoot!.querySelectorAll('[part="token"]').length).to.equal(1);
    expect(input.value).to.equal('');
    expect(el.value).to.equal('-level:debug');

    // Typing free text and pressing Enter emits lr-search (no active suggestion)
    setInputDraft(input, 'timeout');
    await el.updateComplete;
    const searchPromise = oneEvent(el, 'lr-search');
    await sendKeys({ press: 'Enter' });
    const searchEvent = (await searchPromise) as CustomEvent<LyraSearchQuerySearchDetail>;
    expect(searchEvent.detail.query).to.equal('-level:debug timeout');
    expect(searchEvent.detail.value, 'deprecated copy').to.equal('-level:debug timeout');
    expect(searchEvent.detail.tokens.length).to.equal(2);
    expect(Object.isFrozen(searchEvent.detail)).to.equal(true);
    expect(Object.isFrozen(searchEvent.detail.tokens)).to.equal(true);

    // Clicking submit button also emits lr-search
    const submitBtn = el.shadowRoot!.querySelector<HTMLButtonElement>('[part="submit-button"]')!;
    const submitPromise = oneEvent(el, 'lr-search');
    submitBtn.click();
    const submitEvent = (await submitPromise) as CustomEvent<LyraSearchQuerySearchDetail>;
    expect(submitEvent.detail.query).to.equal('-level:debug timeout');
  });

  it('removes last chip on Backspace with polite announcement, supports click removal, and swaps arrows in RTL', async () => {
    const container = await fixture<HTMLDivElement>(html`
      <div dir="rtl">
        <lr-search-query-input
          label="RTL search"
          .facets=${FACETS}
          value="status:open -level:debug latency:>=250"
        ></lr-search-query-input>
      </div>
    `);
    const el = container.querySelector<LyraSearchQueryInput>('lr-search-query-input')!;
    await el.updateComplete;
    const input = el.shadowRoot!.querySelector<HTMLInputElement>('[part="input"]')!;

    el.focus();
    await el.updateComplete;

    // Backspace on empty draft removes the last chip and announces via light-DOM sink
    await sendKeys({ press: 'Backspace' });
    await el.updateComplete;
    expect(el.value).to.equal('status:open -level:debug');
    expect(el.shadowRoot!.querySelectorAll('[part="token"]').length).to.equal(2);
    const politeSink = document.querySelector(`[${ANNOUNCEMENT_SINK_ATTRIBUTE}="polite"]`);
    expect(politeSink?.textContent ?? '').to.include('latency:>=250');

    // Under dir="rtl", ArrowRight moves backward from empty input onto the last token remove button
    await sendKeys({ press: 'ArrowRight' });
    await el.updateComplete;
    const removeButtons = el.shadowRoot!.querySelectorAll<HTMLButtonElement>('[part="token-remove"]');
    expect(el.shadowRoot!.activeElement === removeButtons[1]).to.equal(true);

    // ArrowRight again moves to token 0; ArrowLeft moves forward back to token 1, then to input
    await sendKeys({ press: 'ArrowRight' });
    expect(el.shadowRoot!.activeElement === removeButtons[0]).to.equal(true);
    await sendKeys({ press: 'ArrowLeft' });
    expect(el.shadowRoot!.activeElement === removeButtons[1]).to.equal(true);
    await sendKeys({ press: 'ArrowLeft' });
    expect(el.shadowRoot!.activeElement === input).to.equal(true);

    // Delete key on focused remove button deletes that chip and keeps focus on surviving chip
    removeButtons[0]!.focus();
    await sendKeys({ press: 'Delete' });
    await el.updateComplete;
    expect(el.value).to.equal('-level:debug');
    const remainingRemove = el.shadowRoot!.querySelector<HTMLButtonElement>('[part="token-remove"]')!;
    expect(el.shadowRoot!.activeElement === remainingRemove).to.equal(true);

    // Clicking remaining remove button clears last chip and returns focus to input
    remainingRemove.click();
    await el.updateComplete;
    expect(el.value).to.equal('');
    expect(el.shadowRoot!.activeElement === input).to.equal(true);
  });

  it('dismisses popup on outside pointer click and supports clicking suggestions and wrapper', async () => {
    const host = await fixture<HTMLDivElement>(html`
      <div>
        <button id="outside" type="button">Outside</button>
        <lr-search-query-input label="Pointer test" .facets=${FACETS}></lr-search-query-input>
      </div>
    `);
    const outside = host.querySelector<HTMLButtonElement>('#outside')!;
    const el = host.querySelector<LyraSearchQueryInput>('lr-search-query-input')!;
    await el.updateComplete;
    const input = el.shadowRoot!.querySelector<HTMLInputElement>('[part="input"]')!;
    const wrapper = el.shadowRoot!.querySelector<HTMLElement>('[part="input-wrapper"]')!;

    // Click wrapper area to focus input and open popup
    await sendMouse({ type: 'click', position: roundedCenterOf(wrapper) });
    await el.updateComplete;
    await waitUntil(() => el.shadowRoot!.querySelector('[part="listbox"][data-positioned]') !== null);
    expect(input.getAttribute('aria-expanded')).to.equal('true');

    // Clicking first facet option inserts 'status:' and keeps popup open for its options
    const firstOption = el.shadowRoot!.querySelector<HTMLElement>('[part="option"]')!;
    await sendMouse({ type: 'click', position: roundedCenterOf(firstOption) });
    await el.updateComplete;
    expect(input.value).to.equal('status:');
    expect(input.getAttribute('aria-expanded')).to.equal('true');

    // Clicking an option row commits the facet chip
    const optionRows = el.shadowRoot!.querySelectorAll<HTMLElement>('[part="option"]');
    const openOption = Array.from(optionRows).find((row) => row.textContent?.includes('Open'))!;
    await sendMouse({ type: 'click', position: roundedCenterOf(openOption) });
    await el.updateComplete;
    expect(el.value).to.equal('status:open');
    expect(input.getAttribute('aria-expanded')).to.equal('false');

    // Re-clicking already-focused input reopens popup
    await sendMouse({ type: 'click', position: roundedCenterOf(input) });
    await el.updateComplete;
    await waitUntil(() => el.shadowRoot!.querySelector('[part="listbox"][data-positioned]') !== null);
    expect(input.getAttribute('aria-expanded')).to.equal('true');

    // Clicking padding on wrapper (outside input) while unfocused focuses input and opens popup
    await sendMouse({ type: 'click', position: roundedCenterOf(outside) });
    await el.updateComplete;
    expect(input.getAttribute('aria-expanded')).to.equal('false');

    // Non-primary (right) mouse press on wrapper does not steal focus or open popup
    wrapper.dispatchEvent(new MouseEvent('mousedown', { button: 2, bubbles: true }));
    await el.updateComplete;
    expect(input.getAttribute('aria-expanded')).to.equal('false');

    // Clicking the chip wrapper (non-button descendant of wrapper) focuses input and opens popup
    const chip = el.shadowRoot!.querySelector<HTMLElement>('[part="token"]')!;
    const chipKey = chip.querySelector<HTMLElement>('[part="token-key"]')!;
    chipKey.dispatchEvent(new MouseEvent('mousedown', { button: 0, bubbles: true, composed: true }));
    await el.updateComplete;
    expect(input.getAttribute('aria-expanded')).to.equal('true');

    // Clicking outside dismisses popup
    await sendMouse({ type: 'click', position: roundedCenterOf(outside) });
    await el.updateComplete;
    expect(input.getAttribute('aria-expanded')).to.equal('false');
  });

  it('enforces max-tokens ceiling and announces when exceeded', async () => {
    const el = await fixture<LyraSearchQueryInput>(html`
      <lr-search-query-input
        label="Capped"
        max-tokens="2"
        .facets=${FACETS}
        value="status:open -level:debug"
      ></lr-search-query-input>
    `);
    await el.updateComplete;
    expect(el.tokens.length).to.equal(2);

    // Blank max-tokens attribute falls back to default 50
    const blankEl = await fixture<LyraSearchQueryInput>(html`
      <lr-search-query-input label="Default cap" max-tokens=""></lr-search-query-input>
    `);
    expect(blankEl.maxTokens).to.equal(50);

    // Trying to accept a 3rd option chip while at max-tokens=2 refuses and announces limit
    const input = el.shadowRoot!.querySelector<HTMLInputElement>('[part="input"]')!;
    el.focus();
    setInputDraft(input, 'latency:');
    await el.updateComplete;
    await sendKeys({ press: 'ArrowUp' });
    await sendKeys({ press: 'Enter' });
    await el.updateComplete;
    expect(el.shadowRoot!.querySelectorAll('[part="token"]').length).to.equal(2);
    const politeSink = document.querySelector(`[${ANNOUNCEMENT_SINK_ATTRIBUTE}="polite"]`);
    expect(politeSink?.textContent ?? '').to.include('2');

    // Trying to promote via space at max-tokens also stays capped
    setInputDraft(input, 'latency:100 ');
    await el.updateComplete;
    expect(el.shadowRoot!.querySelectorAll('[part="token"]').length).to.equal(2);
  });

  it('survives hostile facets and tokens payloads without throwing or hanging', async () => {
    const el = await fixture<LyraSearchQueryInput>(html`
      <lr-search-query-input label="Hostile inputs"></lr-search-query-input>
    `);

    // 1. Revoked Proxy
    const revocable = Proxy.revocable([], {});
    revocable.revoke();
    el.facets = revocable.proxy as unknown as readonly LyraSearchFacet[];
    expect(el.facets).to.deep.equal([]);

    // 2. Throwing getter on facet element
    const throwingFacet = {};
    Object.defineProperty(throwingFacet, 'key', {
      enumerable: true,
      get() {
        throw new Error('boom');
      },
    });
    el.facets = [throwingFacet as unknown as LyraSearchFacet];
    expect(el.facets).to.deep.equal([]);

    // 3. Huge sparse array (Array(1e7))
    const sparse = new Array<LyraSearchFacet>(1e7);
    sparse[0] = { key: 'status', options: [{ value: 'open' }] };
    el.facets = sparse;
    expect(el.facets.length).to.equal(1);
    expect(el.facets[0]!.key).to.equal('status');

    // 4. Cyclic object & __proto__ payload
    const cyclic: Record<string, unknown> = { key: 'safe', label: 'Safe' };
    cyclic['self'] = cyclic;
    const protoPayload = JSON.parse('{"key":"__proto__","options":[{"value":"polluted"}]}') as LyraSearchFacet;
    el.facets = [cyclic as unknown as LyraSearchFacet, protoPayload];
    expect(({} as Record<string, unknown>)['polluted']).to.equal(undefined);

    // 5. Hostile tokens assignment
    const revocableTokens = Proxy.revocable([], {});
    revocableTokens.revoke();
    el.tokens = revocableTokens.proxy as unknown as readonly LyraSearchQueryToken[];
    expect(el.tokens).to.deep.equal([]);
    expect(el.value).to.equal('');

    const sparseTokens = new Array<LyraSearchQueryToken>(1e7);
    sparseTokens[0] = {
      kind: 'facet',
      key: 'status',
      operator: ':',
      value: 'open',
      negated: false,
      raw: '',
    };
    el.tokens = sparseTokens;
    expect(el.tokens.length).to.equal(1);
    expect(el.value).to.equal('status:open');
  });

  it('forwards native text attributes, selection/range editing methods, and focus/blur events', async () => {
    const el = await fixture<LyraSearchQueryInput>(html`
      <lr-search-query-input
        label="Native editing"
        autocomplete="on"
        inputmode="search"
        enterkeyhint="go"
        spellcheck="true"
        autocapitalize="words"
        autocorrect="on"
        value="timeout"
      ></lr-search-query-input>
    `);
    await el.updateComplete;
    const input = el.shadowRoot!.querySelector<HTMLInputElement>('[part="input"]')!;

    expect(input.getAttribute('autocomplete')).to.equal('on');
    expect(input.getAttribute('inputmode')).to.equal('search');
    expect(input.getAttribute('enterkeyhint')).to.equal('go');
    expect(input.getAttribute('spellcheck')).to.equal('true');
    expect(input.getAttribute('autocapitalize')).to.equal('words');
    expect(input.getAttribute('autocorrect')).to.equal('on');

    expect(el.inputmode).to.equal('search');
    expect(el.enterkeyhint).to.equal('go');
    el.inputmode = 'text';
    el.enterkeyhint = 'search';
    expect(el.inputMode).to.equal('text');
    expect(el.enterKeyHint).to.equal('search');

    // Selection & range edits sync value silently
    let inputEvents = 0;
    el.addEventListener('lr-input', () => {
      inputEvents += 1;
    });
    el.focus();
    el.select();
    expect(el.selectionStart).to.equal(0);
    expect(el.selectionEnd).to.equal(7);
    el.setSelectionRange(0, 4, 'forward');
    expect(el.selectionStart).to.equal(0);
    expect(el.selectionEnd).to.equal(4);
    el.setRangeText('read', 0, 4, 'end');
    expect(el.value).to.equal('readout');
    expect(inputEvents).to.equal(0);

    // Focus/blur relay as native FocusEvents
    const blurPromise = oneEvent(el, 'blur');
    el.blur();
    const blurEv = (await blurPromise) as unknown as FocusEvent;
    expect(blurEv.type).to.equal('blur');
  });

  it('commits trailing facet on blur and suppresses IME composition keys', async () => {
    const el = await fixture<LyraSearchQueryInput>(html`
      <lr-search-query-input label="Blur commit" .facets=${FACETS}></lr-search-query-input>
    `);
    await el.updateComplete;
    const input = el.shadowRoot!.querySelector<HTMLInputElement>('[part="input"]')!;

    el.focus();
    setInputDraft(input, 'status:closed');
    await el.updateComplete;

    // Composing Enter must not submit search
    let searches = 0;
    el.addEventListener('lr-search', () => {
      searches += 1;
    });
    input.dispatchEvent(
      new KeyboardEvent('keydown', { key: 'Enter', isComposing: true, bubbles: true }),
    );
    expect(searches).to.equal(0);

    // Blur promotes completed trailing facet to a chip and emits lr-change
    const changePromise = oneEvent(el, 'lr-change');
    el.blur();
    const changeEv = (await changePromise) as CustomEvent<LyraSearchQueryEventDetail>;
    await el.updateComplete;
    expect(changeEv.detail.value).to.equal('status:closed');
    expect(el.shadowRoot!.querySelectorAll('[part="token"]').length).to.equal(1);
  });

  it('covers LTR chip arrow/Home/End navigation, popup clamping, internal blur transfer, setRangeText overload, and form Enter submit', async () => {
    const form = await fixture<HTMLFormElement>(html`
      <form>
        <lr-search-query-input
          name="q"
          label="LTR keyboard"
          .facets=${FACETS}
          value="status:open -level:debug latency:>=250"
        ></lr-search-query-input>
        <button type="submit">Go</button>
      </form>
    `);
    const el = form.querySelector<LyraSearchQueryInput>('lr-search-query-input')!;
    await el.updateComplete;
    const input = el.shadowRoot!.querySelector<HTMLInputElement>('[part="input"]')!;

    el.focus();
    await el.updateComplete;

    // ArrowLeft from empty draft in LTR focuses last chip remove button
    await sendKeys({ press: 'ArrowLeft' });
    const removes = el.shadowRoot!.querySelectorAll<HTMLButtonElement>('[part="token-remove"]');
    expect(el.shadowRoot!.activeElement === removes[2]).to.equal(true);

    // Home jumps to first chip remove button; ArrowLeft at index 0 stays at 0; End jumps to last; non-nav & composing ignored
    await sendKeys({ press: 'Home' });
    expect(el.shadowRoot!.activeElement === removes[0]).to.equal(true);
    await sendKeys({ press: 'ArrowLeft' });
    expect(el.shadowRoot!.activeElement === removes[0]).to.equal(true);
    await sendKeys({ press: 'End' });
    expect(el.shadowRoot!.activeElement === removes[2]).to.equal(true);
    removes[2]!.dispatchEvent(new KeyboardEvent('keydown', { key: 'a', bubbles: true }));
    removes[2]!.dispatchEvent(
      new KeyboardEvent('keydown', { key: 'Backspace', isComposing: true, bubbles: true }),
    );
    expect(el.shadowRoot!.activeElement === removes[2]).to.equal(true);

    // Delete on middle chip removes it and moves focus to adjacent chip remove button
    removes[1]!.focus();
    await sendKeys({ press: 'Delete' });
    await el.updateComplete;
    expect(el.shadowRoot!.querySelectorAll('[part="token"]').length).to.equal(2);
    const remainingRemoves = el.shadowRoot!.querySelectorAll<HTMLButtonElement>('[part="token-remove"]');
    expect(el.shadowRoot!.activeElement === remainingRemoves[1]).to.equal(true);

    // ArrowRight from last chip moves back to input
    await sendKeys({ press: 'ArrowRight' });
    expect(el.shadowRoot!.activeElement === input).to.equal(true);

    // Outside primary pointerdown dismisses popup via outsidePressHandler
    const outsideBtn = form.querySelector<HTMLButtonElement>('button[type="submit"]')!;
    expect(input.getAttribute('aria-expanded')).to.equal('true');
    outsideBtn.dispatchEvent(
      new PointerEvent('pointerdown', { bubbles: true, composed: true, isPrimary: true, button: 0 }),
    );
    await el.updateComplete;
    expect(input.getAttribute('aria-expanded')).to.equal('false');

    // Clicking already-focused input reopens popup; right-click on wrapper is ignored; clicking button inside wrapper does not focus input
    const wrapper = el.shadowRoot!.querySelector<HTMLElement>('[part="input-wrapper"]')!;
    wrapper.dispatchEvent(new MouseEvent('mousedown', { button: 2, bubbles: true, composed: true }));
    expect(input.getAttribute('aria-expanded')).to.equal('false');
    input.dispatchEvent(new MouseEvent('mousedown', { button: 0, bubbles: true, composed: true }));
    await el.updateComplete;
    expect(input.getAttribute('aria-expanded')).to.equal('true');

    // Internal focus transfer (blur with relatedTarget inside shadow root) does not close popup prematurely
    const submitBtn = el.shadowRoot!.querySelector<HTMLButtonElement>('[part="submit-button"]')!;
    submitBtn.dispatchEvent(new MouseEvent('mousedown', { button: 0, bubbles: true, composed: true }));
    input.dispatchEvent(new FocusEvent('blur', { relatedTarget: submitBtn, bubbles: true }));
    await el.updateComplete;
    expect(input.getAttribute('aria-expanded')).to.equal('true');

    // Typing a query with zero matching facets closes the open popup; highlighting then narrowing clamps activeIndex
    await sendKeys({ press: 'ArrowUp' });
    await el.updateComplete;
    setInputDraft(input, 'st');
    await el.updateComplete;
    setInputDraft(input, 'zzzznomatch');
    await el.updateComplete;
    expect(input.getAttribute('aria-expanded')).to.equal('false');

    // setRangeText 1-argument overload replaces selected range silently
    el.setSelectionRange(0, 4);
    el.setRangeText('ok');
    expect(input.value).to.equal('oknomatch');

    // Readonly Enter emits lr-search without mutating or submitting the form
    el.readonly = true;
    await el.updateComplete;
    let submitted = false;
    form.addEventListener('submit', (event) => {
      event.preventDefault();
      submitted = true;
    });
    const readonlySearch = oneEvent(el, 'lr-search');
    await sendKeys({ press: 'Enter' });
    await readonlySearch;
    expect(submitted).to.equal(false);
    el.readonly = false;
    await el.updateComplete;

    // Enter inside a form promotes trailing facet, emits lr-search, and triggers implicit form submission
    setInputDraft(input, 'status:closed');
    await el.updateComplete;
    const searchPromise = oneEvent(el, 'lr-search');
    await sendKeys({ press: 'Enter' });
    const searchEv = (await searchPromise) as CustomEvent<LyraSearchQuerySearchDetail>;
    expect(searchEv.detail.value).to.contain('status:closed');
    await waitUntil(() => submitted);
    expect(submitted).to.equal(true);

    // Removing a token and immediately disconnecting before microtask completes exits cleanly
    const removeBtn = el.shadowRoot!.querySelector<HTMLButtonElement>('[part="token-remove"]');
    expect(removeBtn !== null).to.equal(true);
    removeBtn!.click();
    el.remove();
    await el.updateComplete;
  });

  it('ignores stale clicks and keyboard events when state flips before the next render', async () => {
    const el = await fixture<LyraSearchQueryInput>(html`
      <lr-search-query-input
        label="Mid-frame guards"
        with-clear
        .facets=${FACETS}
        value="status:open"
      ></lr-search-query-input>
    `);
    await el.updateComplete;

    const input = el.shadowRoot!.querySelector<HTMLInputElement>('[part="input"]')!;
    const clearBtn = el.shadowRoot!.querySelector<HTMLButtonElement>('[part="clear-button"]')!;
    const submitBtn = el.shadowRoot!.querySelector<HTMLButtonElement>('[part="submit-button"]')!;
    const removeBtn = el.shadowRoot!.querySelector<HTMLButtonElement>('[part="token-remove"]')!;
    const tokenValueText = el.shadowRoot!.querySelector('[part="token-value"]')!.firstChild!;

    // Mousedown originating on a text node inside the wrapper focuses input cleanly
    tokenValueText.dispatchEvent(new MouseEvent('mousedown', { button: 0, bubbles: true, composed: true }));
    await el.updateComplete;
    expect(input.getAttribute('aria-expanded')).to.equal('true');
    const firstOption = el.shadowRoot!.querySelector<HTMLElement>('[part="option"]')!;

    // Flipping readonly mid-frame before re-render blocks stale option/clear/remove clicks & disabled chip keydown
    el.readonly = true;
    firstOption.dispatchEvent(new MouseEvent('click', { bubbles: true }));
    clearBtn.dispatchEvent(new MouseEvent('click', { bubbles: true }));
    removeBtn.dispatchEvent(new MouseEvent('click', { bubbles: true }));
    await el.updateComplete;
    removeBtn.dispatchEvent(new KeyboardEvent('keydown', { key: 'ArrowLeft', bubbles: true }));
    expect(el.value).to.equal('status:open');

    // Flipping disabled mid-frame blocks stale submit click
    el.readonly = false;
    await el.updateComplete;
    let searches = 0;
    el.addEventListener('lr-search', () => {
      searches += 1;
    });
    el.disabled = true;
    submitBtn.dispatchEvent(new MouseEvent('click', { bubbles: true }));
    expect(searches).to.equal(0);
    el.disabled = false;
    await el.updateComplete;

    // Clicking clear button mid-frame after programmatic clear is a no-op; ArrowDown with empty facets is a no-op
    const liveClearBtn = el.shadowRoot!.querySelector<HTMLButtonElement>('[part="clear-button"]')!;
    el.value = '';
    let clears = 0;
    el.addEventListener('lr-clear', () => {
      clears += 1;
    });
    liveClearBtn.dispatchEvent(new MouseEvent('click', { bubbles: true }));
    expect(clears).to.equal(0);

    el.facets = [];
    await el.updateComplete;
    input.dispatchEvent(new KeyboardEvent('keydown', { key: 'ArrowDown', bubbles: true }));
    expect(input.getAttribute('aria-expanded')).to.equal('false');
  });

  it('stays one field across slotted controls and is left for a link in its hint', async () => {
    const wrapper = await fixture<HTMLDivElement>(html`<div>
      <button id="before" type="button">Before</button>
      <lr-search-query-input label="Search" .facets=${FACETS}>
        <button slot="start" type="button">Start</button><button slot="end" type="button">End</button>
        <a slot="hint" href="#help">Help</a>
      </lr-search-query-input>
      <button id="after" type="button">After</button>
    </div>`);
    const el = wrapper.querySelector<LyraSearchQueryInput>('lr-search-query-input')!;
    await el.updateComplete;
    const input = el.shadowRoot!.querySelector<HTMLInputElement>('[part="input"]')!;
    const log: string[] = [];
    for (const type of ['focus', 'blur'] as const) el.addEventListener(type, (event) => { if (event.target === el) log.push(type); });
    const steps: Array<[string, () => void, string[], string]> = [
      ['input', () => el.focus(), ['focus'], 'true'],
      ['slotted end', () => wrapper.querySelector<HTMLElement>('[slot="end"]')!.focus(), [], 'true'],
      ['after', () => wrapper.querySelector<HTMLElement>('#after')!.focus(), ['blur'], 'false'],
      ['slotted start', () => wrapper.querySelector<HTMLElement>('[slot="start"]')!.focus(), ['focus'], 'false'],
      ['input again', () => input.focus(), [], 'true'],
      ['hint link', () => wrapper.querySelector<HTMLElement>('[slot="hint"]')!.focus(), ['blur'], 'false'],
      ['before', () => wrapper.querySelector<HTMLElement>('#before')!.focus(), [], 'false'],
    ];
    for (const [name, move, events, open] of steps) {
      log.length = 0;
      move();
      await el.updateComplete;
      expect([log.join(), input.getAttribute('aria-expanded')], name).to.deep.equal([events.join(), open]);
    }
  });

  it('suppresses spurious blur on internal focus moves, closes popup when leaving from submit-button, repairs button focus, and formats localized limit counts', async () => {
    const wrapper = await fixture<HTMLDivElement>(html`
      <div>
        <lr-search-query-input
          label="Search"
          clearable
          .facets=${FACETS}
          value="status:open"
        ></lr-search-query-input>
        <button id="after" type="button">After</button>
      </div>
    `);
    const el = wrapper.querySelector<LyraSearchQueryInput>('lr-search-query-input')!;
    const afterBtn = wrapper.querySelector<HTMLButtonElement>('#after')!;
    await el.updateComplete;

    let blurs = 0;
    let focuses = 0;
    el.addEventListener('blur', () => { blurs += 1; });
    el.addEventListener('focus', () => { focuses += 1; });

    const input = el.shadowRoot!.querySelector<HTMLInputElement>('[part="input"]')!;
    const submitBtn = el.shadowRoot!.querySelector<HTMLButtonElement>('[part="submit-button"]')!;
    const clearBtn = el.shadowRoot!.querySelector<HTMLButtonElement>('[part="clear-button"]')!;

    el.focus();
    await el.updateComplete;
    expect(input.getAttribute('aria-expanded')).to.equal('true');
    expect(focuses).to.equal(1);
    expect(blurs).to.equal(0);

    // Moving focus internally from input -> submit-button emits zero spurious host blur/focus.
    submitBtn.focus();
    await el.updateComplete;
    expect(blurs).to.equal(0);
    expect(focuses).to.equal(1);

    // Leaving from submit-button to external control closes popup and emits exactly one host blur.
    afterBtn.focus();
    await el.updateComplete;
    expect(input.getAttribute('aria-expanded')).to.equal('false');
    expect(blurs).to.equal(1);

    // Programmatic clearable = false and readonly = true repair button focus back to input.
    clearBtn.focus();
    el.clearable = false;
    await el.updateComplete;
    expect(el.shadowRoot!.activeElement === input).to.equal(true);

    const removeBtn = el.shadowRoot!.querySelector<HTMLButtonElement>('[part="token-remove"]')!;
    removeBtn.focus();
    el.readonly = true;
    await el.updateComplete;
    expect(el.shadowRoot!.activeElement === input).to.equal(true);
    el.readonly = false;
    await el.updateComplete;

    // Locale-formatted limit announcement uses locale digits under en-u-nu-arab.
    el.locale = 'en-u-nu-arab';
    el.maxTokens = 1;
    await el.updateComplete;
    setInputDraft(input, 'level:error ');
    await el.updateComplete;
    const expectedDigit = getNumberFormat('en-u-nu-arab').format(1);
    const politeSink = document.querySelector(`[${ANNOUNCEMENT_SINK_ATTRIBUTE}="polite"]`);
    expect(politeSink?.textContent ?? '').to.include(expectedDigit);
  });
});

it('keeps focus in the field when the application removes the token whose button is focused', async () => {
  const el = await fixture<LyraSearchQueryInput>(html`<lr-search-query-input label="Search" .facets=${FACETS} value="status:open level:error "></lr-search-query-input>`);
  const buttons = (): HTMLButtonElement[] => [...el.shadowRoot!.querySelectorAll<HTMLButtonElement>('[part="token-remove"]')];
  expect(buttons().length).to.equal(2);
  buttons()[1]!.focus();
  el.value = 'status:open ';
  await el.updateComplete;
  expect(buttons().length).to.equal(1);
  expect(el.shadowRoot!.activeElement === buttons()[0], 'the remaining token takes the focus').to.equal(true);
  el.value = '';
  await el.updateComplete;
  expect(el.shadowRoot!.activeElement?.localName).to.equal('input');
});

it('drops suggestions that cannot be placed, so Enter searches instead of picking an unseen one', async () => {
  const el = await fixture<LyraSearchQueryInput>(html`<lr-search-query-input label="Search" .facets=${[{ key: 'status', label: 'Status', options: [{ value: 'open', label: 'Open' }] }]}></lr-search-query-input>`);
  let failLoad = (): void => {};
  __setAnchoredOverlayRuntimeLoaderForTesting(() => new Promise((_resolve, reject) => {
    failLoad = () => reject(new Error('Positioning chunk unavailable'));
  }));
  try {
    const input = el.shadowRoot!.querySelector<HTMLInputElement>('[part="input"]')!;
    input.focus();
    input.value = 'sta';
    input.dispatchEvent(new InputEvent('input', { bubbles: true, composed: true }));
    await waitUntil(() => input.getAttribute('aria-expanded') === 'true');
    input.dispatchEvent(new KeyboardEvent('keydown', { key: 'ArrowDown', bubbles: true, composed: true, cancelable: true }));
    failLoad();
    await waitUntil(() => input.getAttribute('aria-expanded') === 'false', 'the unplaced popup closes');
    input.dispatchEvent(new KeyboardEvent('keydown', { key: 'Enter', bubbles: true, composed: true, cancelable: true }));
    await el.updateComplete;
    expect(el.value).to.equal('sta');
  } finally {
    __setAnchoredOverlayRuntimeLoaderForTesting(undefined);
  }
});

it('keeps an explicitly empty host aria-label instead of a computed name', async () => {
  const el = await fixture<LyraSearchQueryInput>(html`<lr-search-query-input aria-label=""></lr-search-query-input>`);
  expect(el.shadowRoot!.querySelector('[part="input"]')!.getAttribute('aria-label')).to.equal('');
});
