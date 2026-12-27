import { fixture, expect, oneEvent, html, waitUntil } from '@open-wc/testing';
import { resetMouse } from '../../../../test/wtr-mouse.js';
import { focusByKeyboard } from '../../../../test/wtr-focus.js';
import '../../lr-voice-picker.js';
import type { LyraVoicePicker } from '../../lr-voice-picker.js';
import { collectionTruncationWarningKey } from '../../../internal/collection-snapshot.js';
import { expectDevWarning } from '../../../../test/expected-dev-warnings.js';
import { CATALOG, trigger, input, rows, previewButton, listbox, syntheticRow, DisabledProbe } from '../../../../test/voice-picker-fixtures.js';
import { OBJECT_CATALOG, SILENT_AUDIO_DATA_URL, PREVIEW_CATALOG, stubMediaPlay } from '../../../../test/voice-picker-fixtures.js';

// A press that fails mid-test must not leave the pointer down or hovering for the next test.
afterEach(() => resetMouse());

// Fixtures below hand over hostile catalog rows on purpose; the one-time truncation diagnostic is expected.
expectDevWarning(collectionTruncationWarningKey('lr-voice-picker', 'catalog'));

it('keeps the active voice by id across a live catalog refresh', async () => {
  const el = await fixture<LyraVoicePicker>(html`<lr-voice-picker .catalog=${CATALOG}></lr-voice-picker>`);
  el.open = true;
  await el.updateComplete;
  trigger(el).dispatchEvent(new KeyboardEvent('keydown', { key: 'ArrowDown', bubbles: true, cancelable: true }));
  await el.updateComplete;
  el.catalog = ['alloy', 'replacement'];
  await el.updateComplete;
  trigger(el).dispatchEvent(new KeyboardEvent('keydown', { key: 'Enter', bubbles: true, cancelable: true }));
  expect(el.value).to.equal('alloy');
});

it('rebases an open free-text draft when its controlled value changes', async () => {
  const el = await fixture<LyraVoicePicker>(html`
    <lr-voice-picker allow-custom value="alloy" .catalog=${CATALOG}></lr-voice-picker>
  `);
  await focusByKeyboard(input(el));
  input(el).value = 'obsolete draft';
  input(el).dispatchEvent(new Event('input', { bubbles: true }));
  await el.updateComplete;
  el.value = 'verse';
  await el.updateComplete;
  expect(input(el).value).to.equal('verse');
});

it('keeps a keyboard focus stop when switching to a disabled rendering mode', async () => {
  const el = await fixture<LyraVoicePicker>(html`
    <lr-voice-picker .catalog=${CATALOG}></lr-voice-picker>
  `);
  await focusByKeyboard(trigger(el));
  el.allowCustom = true;
  el.disabled = true;
  await el.updateComplete;
  await el.updateComplete;
  expect(el.shadowRoot!.activeElement === el.shadowRoot!.querySelector('[part="form-control"]')).to.equal(true);
});

interface VoicePickerEditingFacade {
  readonly input: HTMLInputElement | null;
  selectionStart: number | null;
  selectionEnd: number | null;
  selectionDirection: 'forward' | 'backward' | 'none' | null;
  select(): void;
  setSelectionRange(start: number | null, end: number | null, direction?: 'forward' | 'backward' | 'none'): void;
  setRangeText(replacement: string): void;
  setRangeText(replacement: string, start: number, end: number, selectMode?: SelectionMode): void;
}

// -- Mode selection (mirrors lr-model-select) ------------------------------

it('renders a closed dropdown when catalog is non-empty and allow-custom is unset', async () => {
  const el = (await fixture(html`<lr-voice-picker .catalog=${CATALOG}></lr-voice-picker>`)) as LyraVoicePicker;
  expect(trigger(el) != null).to.equal(true);
  expect((el.shadowRoot!.querySelector('[part="combobox-input"]')) === null).to.be.true;
});

it('renders a free-text input when catalog is empty/undefined or allow-custom is set', async () => {
  const el = (await fixture(html`<lr-voice-picker></lr-voice-picker>`)) as LyraVoicePicker;
  expect(input(el) != null).to.equal(true);

  const el2 = (await fixture(
    html`<lr-voice-picker allow-custom .catalog=${CATALOG}></lr-voice-picker>`
  )) as LyraVoicePicker;
  expect(input(el2) != null).to.equal(true);
});

it('reflects readonly and exposes literal readonly semantics on both picker modes', async () => {
  const closed = (await fixture(
    html`<lr-voice-picker readonly .catalog=${CATALOG}></lr-voice-picker>`,
  )) as LyraVoicePicker;
  const free = (await fixture(
    html`<lr-voice-picker readonly allow-custom .catalog=${CATALOG}></lr-voice-picker>`,
  )) as LyraVoicePicker;
  const unset = (await fixture(
    html`<lr-voice-picker .catalog=${CATALOG}></lr-voice-picker>`,
  )) as LyraVoicePicker;

  expect(closed.readonly).to.equal(true);
  expect(closed.getAttribute('readonly')).to.equal('');
  expect(trigger(closed).getAttribute('aria-readonly')).to.equal('true');
  expect(input(free).readOnly).to.equal(true);
  expect(input(free).getAttribute('aria-readonly')).to.equal('true');
  expect(unset.readonly).to.equal(false);
  expect(unset.hasAttribute('readonly')).to.equal(false);
  expect(trigger(unset).getAttribute('aria-readonly')).to.equal('false');

  await expect(closed).to.be.accessible();
  await expect(free).to.be.accessible();
});

it('keeps omitted readonly editable across both catalog modes', async () => {
  const form = (await fixture(html`
    <form>
      <lr-voice-picker name="closed" .catalog=${CATALOG}></lr-voice-picker>
      <lr-voice-picker name="free" allow-custom .catalog=${CATALOG}></lr-voice-picker>
    </form>
  `)) as HTMLFormElement;
  const [closed, free] = Array.from(form.querySelectorAll('lr-voice-picker')) as LyraVoicePicker[];
  const closedChange = oneEvent(closed!, 'lr-change');
  trigger(closed!).click();
  await closed!.updateComplete;
  rows(closed!)[1]!.click();
  expect((await closedChange).detail).to.deep.equal({ value: 'verse', inCatalog: true });

  const editable = input(free!);
  editable.focus();
  editable.value = 'custom-voice';
  editable.dispatchEvent(new Event('input', { bubbles: true, composed: true }));
  await free!.updateComplete;
  const freeChange = oneEvent(free!, 'lr-change');
  editable.dispatchEvent(
    new KeyboardEvent('keydown', { key: 'Enter', bubbles: true, cancelable: true }),
  );
  expect((await freeChange).detail).to.deep.equal({ value: 'custom-voice', inCatalog: false });
  expect(editable.readOnly).to.equal(false);
  expect(new FormData(form).get('closed')).to.equal('verse');
  expect(new FormData(form).get('free')).to.equal('custom-voice');
});

it('keeps readonly controls browseable while blocking user commits and preserving previews/form/programmatic flows', async () => {
  const form = (await fixture(html`
    <form>
      <lr-voice-picker
        readonly
        required
        name="closed"
        value="aria"
        .catalog=${PREVIEW_CATALOG}
      ></lr-voice-picker>
      <lr-voice-picker
        readonly
        required
        name="free"
        value="aria"
        allow-custom
        .catalog=${PREVIEW_CATALOG}
      ></lr-voice-picker>
      <lr-voice-picker readonly required name="blank" .catalog=${PREVIEW_CATALOG}></lr-voice-picker>
    </form>
  `)) as HTMLFormElement;
  const [closed, free, blank] = Array.from(form.querySelectorAll('lr-voice-picker')) as LyraVoicePicker[];
  const closedChanges: Event[] = [];
  const freeChanges: Event[] = [];
  closed!.addEventListener('lr-change', (event) => closedChanges.push(event));
  free!.addEventListener('lr-change', (event) => freeChanges.push(event));

  expect(blank!.validity.valid).to.equal(true);
  expect(new FormData(form).get('blank')).to.equal('');
  expect(trigger(closed!).disabled).to.equal(false);
  trigger(closed!).focus();
  trigger(closed!).click();
  await closed!.updateComplete;
  const browse = new KeyboardEvent('keydown', { key: 'ArrowUp', bubbles: true, cancelable: true });
  trigger(closed!).dispatchEvent(browse);
  await closed!.updateComplete;
  expect(browse.defaultPrevented).to.equal(true);
  expect(trigger(closed!).getAttribute('aria-activedescendant')).to.not.equal('');
  rows(closed!)[2]!.click();
  await closed!.updateComplete;
  expect(closed!.value).to.equal('aria');
  expect(closed!.open).to.equal(true);
  expect(closedChanges).to.deep.equal([]);
  expect(previewButton(closed!).disabled).to.equal(false);
  closed!.addEventListener('lr-preview-request', (event) => event.preventDefault(), { once: true });
  const previewRequest = oneEvent(closed!, 'lr-preview-request');
  previewButton(closed!).click();
  expect((await previewRequest).detail).to.deep.equal({ voiceId: 'aria', previewUrl: SILENT_AUDIO_DATA_URL });

  const native = input(free!);
  native.focus();
  native.select();
  expect(native.selectionStart).to.equal(0);
  expect(native.selectionEnd).to.equal('aria'.length);
  const copy = new Event('copy', { bubbles: true, cancelable: true });
  native.dispatchEvent(copy);
  expect(copy.defaultPrevented).to.equal(false);
  native.value = '';
  native.dispatchEvent(new Event('input', { bubbles: true, composed: true }));
  await free!.updateComplete;
  expect(native.value).to.equal('Aria');
  const navigate = new KeyboardEvent('keydown', { key: 'ArrowDown', bubbles: true, cancelable: true });
  native.dispatchEvent(navigate);
  await free!.updateComplete;
  expect(navigate.defaultPrevented).to.equal(true);
  const commit = new KeyboardEvent('keydown', { key: 'Enter', bubbles: true, cancelable: true });
  native.dispatchEvent(commit);
  await free!.updateComplete;
  expect(commit.defaultPrevented).to.equal(true);
  expect(free!.value).to.equal('aria');
  expect(free!.open).to.equal(true);
  expect(freeChanges).to.deep.equal([]);

  closed!.value = 'nova';
  free!.setRangeText('programmatic', 0, native.value.length, 'select');
  await Promise.all([closed!.updateComplete, free!.updateComplete]);
  expect(new FormData(form).get('closed')).to.equal('nova');
  expect(free!.value).to.equal('programmatic');
  expect(new FormData(form).get('free')).to.equal('programmatic');

  form.reset();
  await Promise.all([closed!.updateComplete, free!.updateComplete]);
  expect(closed!.value).to.equal('aria');
  expect(free!.value).to.equal('aria');
  free!.remove();
  form.append(free!);
  await free!.updateComplete;
  expect(free!.readonly).to.equal(true);
  expect(input(free!).readOnly).to.equal(true);
  expect(new FormData(form).get('free')).to.equal('aria');
});

it('keeps focus and pristine invalid semantics through live mode changes', async () => {
  const el = (await fixture(
    html`<lr-voice-picker required .catalog=${CATALOG}></lr-voice-picker>`
  )) as LyraVoicePicker;
  trigger(el).focus();
  expect(el.shadowRoot!.activeElement === trigger(el)).to.equal(true);

  el.allowCustom = true;
  await el.updateComplete;
  await el.updateComplete;
  expect(el.shadowRoot!.activeElement === input(el)).to.equal(true);
  expect(input(el).getAttribute('aria-invalid')).to.equal('false');

  el.allowCustom = false;
  await el.updateComplete;
  await el.updateComplete;
  expect(el.shadowRoot!.activeElement === trigger(el)).to.equal(true);
  expect(trigger(el).getAttribute('aria-invalid')).to.equal('false');
});

it('keeps both picker modes inside an exact 320px RTL allocation with long unbroken content', async () => {
  const long = 'VoiceIdentifierWithoutNaturalBreaks'.repeat(12);
  const catalog = [{ id: long, label: long, language: long, description: long }];
  const container = (await fixture(html`
    <div dir="rtl" style="display:grid;gap:var(--lr-space-s);inline-size:320px">
      <lr-voice-picker
        provider=${long}
        label=${long}
        hint=${long}
        error-text=${long}
        value=${long}
        .catalog=${catalog}
      ></lr-voice-picker>
      <lr-voice-picker
        allow-custom
        provider=${long}
        label=${long}
        hint=${long}
        error-text=${long}
        value=${long}
        .catalog=${catalog}
      ></lr-voice-picker>
    </div>
  `)) as HTMLDivElement;
  const pickers = Array.from(container.querySelectorAll('lr-voice-picker'));
  const dropdown = pickers[0]!;
  const custom = pickers[1]!;
  dropdown.open = true;
  custom.click();
  await Promise.all([dropdown.updateComplete, custom.updateComplete]);

  expect(Math.round(container.getBoundingClientRect().width)).to.equal(320);
  expect(rows(dropdown).length).to.equal(1);
  expect(rows(custom).length).to.equal(1);
  expect(input(custom).value).to.equal(long);
  // The fixed listboxes are independently viewport-clamped popovers, so this allocation check
  // deliberately measures only the inline field chrome rather than treating an owned popup as
  // parent overflow.
  for (const [picker, control] of [
    [dropdown, trigger(dropdown)],
    [custom, custom.shadowRoot!.querySelector('[part="combobox"]') as HTMLElement],
  ] as const) {
    expect(Math.round(picker.getBoundingClientRect().width)).to.equal(320);
    expect(control.scrollWidth).to.be.at.most(control.clientWidth + 1);
    for (const part of picker.shadowRoot!.querySelectorAll<HTMLElement>(
      '[part="form-control-label"], [part="hint"], [part="error"]',
    )) {
      expect(part.scrollWidth).to.be.at.most(part.clientWidth + 1);
    }
  }
});

it('forwards selection and range editing in free-text mode while synchronizing form state', async () => {
  const form = (await fixture(html`
    <form>
      <lr-voice-picker name="voice" required value="verse"></lr-voice-picker>
    </form>
  `)) as HTMLFormElement;
  const el = form.querySelector('lr-voice-picker') as LyraVoicePicker;
  const facade = el as unknown as LyraVoicePicker & VoicePickerEditingFacade;
  const native = input(el);
  const valueEvents: string[] = [];
  el.addEventListener('input', (event) => valueEvents.push(event.type));
  el.addEventListener('change', (event) => valueEvents.push(event.type));

  expect(facade.input === native).to.be.true;
  facade.select();
  expect(facade.selectionStart).to.equal(0);
  expect(facade.selectionEnd).to.equal('verse'.length);

  facade.setSelectionRange(1, 4, 'forward');
  expect(facade.selectionStart).to.equal(1);
  expect(facade.selectionEnd).to.equal(4);
  expect(facade.selectionDirection).to.equal('forward');

  facade.selectionStart = 0;
  facade.selectionEnd = native.value.length;
  facade.selectionDirection = 'backward';
  expect(native.selectionStart).to.equal(0);
  expect(native.selectionEnd).to.equal('verse'.length);
  expect(native.selectionDirection).to.equal('backward');

  facade.setRangeText('', 0, native.value.length, 'end');
  expect(el.value).to.equal('');
  expect(el.validity.valueMissing).to.be.true;
  expect(new FormData(form).get('voice')).to.equal('');

  facade.setRangeText('custom-voice');
  expect(el.value).to.equal('custom-voice');
  expect(el.validity.valid).to.be.true;
  expect(new FormData(form).get('voice')).to.equal('custom-voice');
  expect(valueEvents).to.deep.equal([]);
});

it('keeps the free-text editing facade inert outside free-text mode and before render', async () => {
  const closed = (await fixture(html`
    <lr-voice-picker value="verse" .catalog=${CATALOG}></lr-voice-picker>
  `)) as LyraVoicePicker;
  const closedFacade = closed as unknown as LyraVoicePicker & VoicePickerEditingFacade;
  const detached = document.createElement('lr-voice-picker') as LyraVoicePicker & VoicePickerEditingFacade;

  for (const facade of [closedFacade, detached]) {
    expect(facade.input === null).to.be.true;
    expect(facade.selectionStart).to.equal(null);
    expect(facade.selectionEnd).to.equal(null);
    expect(facade.selectionDirection).to.equal(null);
    expect(() => {
      facade.selectionStart = 0;
      facade.selectionEnd = 0;
      facade.selectionDirection = 'forward';
      facade.select();
      facade.setSelectionRange(0, 0);
      facade.setRangeText('ignored');
    }).to.not.throw();
  }
  expect(closed.value).to.equal('verse');
});

it('renders object-catalog rows with a language/description second line', async () => {
  const el = (await fixture(html`<lr-voice-picker .catalog=${OBJECT_CATALOG}></lr-voice-picker>`)) as LyraVoicePicker;
  el.open = true;
  await el.updateComplete;
  const meta = rows(el)[0]!.querySelector('[part="option-meta"]')!;
  expect(meta.textContent).to.equal('en-US · Warm, narrative');
});

it('fails closed when a hostile catalog container hides its length', async () => {
  const catalog = new Proxy([], {
    get(target, key, receiver) {
      if (key === 'length') throw new Error('unreadable catalog length');
      return Reflect.get(target, key, receiver);
    },
  });
  const el = (await fixture(html`
    <lr-voice-picker .catalog=${catalog}></lr-voice-picker>
  `)) as LyraVoicePicker;

  expect(el.shadowRoot?.querySelectorAll('[part="option"]').length).to.equal(0);
  expect(input(el).getAttribute('role')).to.equal('combobox');
});

it('treats non-array and sparse catalogs as safe empty snapshots', async () => {
  const el = (await fixture(html`<lr-voice-picker></lr-voice-picker>`)) as LyraVoicePicker;

  (el as unknown as { catalog: unknown }).catalog = { 0: 'not-an-array', length: 1 };
  await el.updateComplete;
  expect(el.shadowRoot?.querySelectorAll('[part="option"]').length).to.equal(0);
  expect(input(el).getAttribute('role')).to.equal('combobox');

  const sparse = new Array<string>(2);
  (el as unknown as { catalog: unknown }).catalog = sparse;
  await el.updateComplete;
  expect(el.shadowRoot?.querySelectorAll('[part="option"]').length).to.equal(0);
});

it('limits voice catalog admission to the shared first 1,024 source rows', async () => {
  const catalog = Array.from({ length: 1_025 }, (_, index) => ({
    id: `voice-${index}`,
    label: `Voice ${index}`,
  }));
  const el = (await fixture(html`<lr-voice-picker open .catalog=${catalog}></lr-voice-picker>`)) as LyraVoicePicker;

  expect(el.shadowRoot?.querySelectorAll('[part="option"]').length).to.equal(1_024);
});

it('retains valid mixed catalog rows around descriptor traps and accessor-only fields', async () => {
  const hostileEntry = new Proxy({}, {
    getOwnPropertyDescriptor(): never {
      throw new Error('unreadable entry descriptor');
    },
  });
  const accessorEntry = {};
  Object.defineProperties(accessorEntry, {
    id: { configurable: true, enumerable: true, get: () => 'accessor-id' },
    label: { configurable: true, enumerable: true, value: 'Accessor label' },
  });
  const source = [
    'alloy',
    { id: 'skipped', label: 'Skipped' },
    { id: 'aria', label: 'Aria' },
    'verse',
    42,
    hostileEntry,
    accessorEntry,
  ];
  const catalog = new Proxy(source, {
    getOwnPropertyDescriptor(target, key) {
      if (key === '1') throw new Error('unreadable catalog entry');
      return Reflect.getOwnPropertyDescriptor(target, key);
    },
  });
  const el = (await fixture(html`
    <lr-voice-picker .catalog=${catalog as never}></lr-voice-picker>
  `)) as LyraVoicePicker;

  el.open = true;
  await el.updateComplete;
  const ids = Array.from(el.shadowRoot?.querySelectorAll<HTMLElement>('[part="option"]') ?? [], (row) => row.dataset['value']);
  expect(ids).to.deep.equal(['alloy', 'aria', 'verse']);
  expect(Object.isFrozen(el.catalog)).to.be.true;
});

it('a value not present in catalog renders as a synthetic stale row with the not-in-catalog badge', async () => {
  const el = (await fixture(
    html`<lr-voice-picker .catalog=${CATALOG} value="retired-voice"></lr-voice-picker>`
  )) as LyraVoicePicker;
  el.open = true;
  await el.updateComplete;
  const stale = syntheticRow(el);
  expect(stale.querySelector('[part="option-badge"]')!.textContent).to.equal('not in catalog');
});

// -- Selection / lr-change ---------------------------------------------

it('selecting a closed-dropdown option commits value and emits lr-change with inCatalog true', async () => {
  const el = (await fixture(html`<lr-voice-picker .catalog=${CATALOG}></lr-voice-picker>`)) as LyraVoicePicker;
  trigger(el).click();
  await el.updateComplete;
  const changePromise = oneEvent(el, 'lr-change');
  (rows(el)[1] as HTMLElement).click();
  const ev = await changePromise;
  expect(ev.detail).to.deep.equal({ value: 'verse', inCatalog: true });
  expect(el.value).to.equal('verse');
});

it('emits native input/change events after adoption into a document without a window', async () => {
  const el = (await fixture(html`<lr-voice-picker open .catalog=${CATALOG}></lr-voice-picker>`)) as LyraVoicePicker;
  const detachedDocument = document.implementation.createHTMLDocument('detached');
  detachedDocument.body.append(detachedDocument.adoptNode(el));
  try {
    expect(el.ownerDocument === detachedDocument).to.equal(true);
    expect(detachedDocument.defaultView).to.equal(null);
    const events: Event[] = [];
    el.addEventListener('input', (event) => events.push(event));
    el.addEventListener('change', (event) => events.push(event));

    const changed = oneEvent(el, 'lr-change');
    rows(el)[0]!.click();
    await changed;

    expect(events.map((event) => event.type)).to.deep.equal(['input', 'change']);
    expect(events.every((event) => event.constructor === Event && event.bubbles && event.composed)).to.be.true;
  } finally {
    el.remove();
  }
});

it('free-text filtering also matches language and description', async () => {
  const el = (await fixture(
    html`<lr-voice-picker allow-custom .catalog=${OBJECT_CATALOG}></lr-voice-picker>`
  )) as LyraVoicePicker;
  const el2 = input(el);
  el2.focus();
  el2.value = 'narrative';
  el2.dispatchEvent(new Event('input', { bubbles: true }));
  await el.updateComplete;
  expect(rows(el).length).to.equal(1);
  expect(rows(el)[0]!.dataset['value']).to.equal('aria');
});

// -- Preview -----------------------------------------------------------

it('the standalone preview-button previews the committed value and is disabled with no candidate', async () => {
  const el = (await fixture(html`<lr-voice-picker .catalog=${CATALOG}></lr-voice-picker>`)) as LyraVoicePicker;
  expect(previewButton(el).disabled).to.be.true; // no value yet

  el.value = 'alloy';
  await el.updateComplete;
  expect(previewButton(el).disabled).to.be.false;
  expect(previewButton(el).getAttribute('aria-label')).to.equal('Preview alloy');
});

it('gives the standalone preview-button the shared minimum tappable size', async () => {
  const el = (await fixture(
    html`<lr-voice-picker .catalog=${CATALOG} value="alloy"></lr-voice-picker>`
  )) as LyraVoicePicker;
  await el.updateComplete;
  const btn = previewButton(el);
  expect(getComputedStyle(btn).minInlineSize).to.equal('36px');
  expect(getComputedStyle(btn).minBlockSize).to.equal('36px');
});

it('inherits component-scoped gap and radius hooks across both modes and the compact/large tiers', async () => {
  const wrapper = (await fixture(html`
    <div style="--lr-voice-picker-gap:13px;--lr-voice-picker-radius:17px">
      <lr-voice-picker
        size="2xs"
        value="aria"
        .catalog=${OBJECT_CATALOG}
      ></lr-voice-picker>
      <lr-voice-picker
        size="xl"
        value="aria"
        allow-custom
        .catalog=${OBJECT_CATALOG}
      ></lr-voice-picker>
    </div>
  `)) as HTMLDivElement;
  const pickers = Array.from(wrapper.querySelectorAll('lr-voice-picker')) as LyraVoicePicker[];
  const closed = pickers[0]!;
  const freeText = pickers[1]!;
  closed.open = true;
  freeText.open = true;
  await Promise.all([closed.updateComplete, freeText.updateComplete]);

  for (const picker of [closed, freeText]) {
    const control = picker.shadowRoot!.querySelector(
      picker === closed ? '[part="trigger"]' : '[part="combobox"]',
    ) as HTMLElement;
    const controlRow = picker.shadowRoot!.querySelector('.control-row') as HTMLElement;
    const option = rows(picker)[0]!;
    const optionPreview = option.querySelector('[part="option-preview"]') as HTMLElement;

    expect(getComputedStyle(controlRow).gap).to.equal('13px');
    expect(getComputedStyle(control).gap).to.equal('13px');
    expect(getComputedStyle(option).gap).to.equal('13px');
    for (const rounded of [control, previewButton(picker), option, optionPreview]) {
      expect(getComputedStyle(rounded).borderTopLeftRadius).to.equal('17px');
    }
    // [part="listbox"] is decoupled from --lr-voice-picker-radius and uses --lr-overlay-radius.
    expect(getComputedStyle(listbox(picker)).borderTopLeftRadius).to.not.equal('17px');
  }
});

it('rounds only the trigger/combobox when pill is set and reads --lr-overlay-radius on the listbox', async () => {
  const wrapper = await fixture<HTMLDivElement>(html`
    <div style="--lr-overlay-radius: 19px;">
      <lr-voice-picker pill value="aria" .catalog=${OBJECT_CATALOG}></lr-voice-picker>
      <lr-voice-picker pill value="aria" allow-custom .catalog=${OBJECT_CATALOG}></lr-voice-picker>
    </div>
  `);
  const [closed, freeText] = Array.from(wrapper.querySelectorAll<LyraVoicePicker>('lr-voice-picker'));
  closed!.open = true;
  freeText!.open = true;
  await Promise.all([closed!.updateComplete, freeText!.updateComplete]);

  const closedTrigger = closed!.shadowRoot!.querySelector<HTMLElement>('[part="trigger"]')!;
  const freeTextCombobox = freeText!.shadowRoot!.querySelector<HTMLElement>('[part="combobox"]')!;
  const closedOption = rows(closed!)[0]!;

  expect(parseFloat(getComputedStyle(closedTrigger).borderTopLeftRadius)).to.be.greaterThan(100);
  expect(parseFloat(getComputedStyle(freeTextCombobox).borderTopLeftRadius)).to.be.greaterThan(100);
  expect(getComputedStyle(listbox(closed!)).borderTopLeftRadius).to.equal('19px');
  expect(parseFloat(getComputedStyle(closedOption).borderTopLeftRadius)).to.be.lessThan(100);
});

it('clicking preview fires cancelable lr-preview-request with the resolved previewUrl', async () => {
  const el = (await fixture(
    html`<lr-voice-picker .catalog=${OBJECT_CATALOG} value="aria"></lr-voice-picker>`
  )) as LyraVoicePicker;
  const reqPromise = oneEvent(el, 'lr-preview-request');
  previewButton(el).click();
  const ev = await reqPromise;
  expect(ev.detail).to.deep.equal({
    voiceId: 'aria',
    previewUrl: 'https://example.test/aria.mp3',
  });
  expect(ev.cancelable).to.be.true;
});

it('an unprevented request with a previewUrl plays through an internal <audio>, firing lr-preview-change, and the same voice toggles it off', async () => {
  const restore = stubMediaPlay(() => Promise.resolve());
  try {
    const el = (await fixture(
      html`<lr-voice-picker .catalog=${OBJECT_CATALOG} value="aria"></lr-voice-picker>`
    )) as LyraVoicePicker;
    const changePromise = oneEvent(el, 'lr-preview-change');
    previewButton(el).click();
    const ev = await changePromise;
    expect(ev.detail).to.deep.equal({ voiceId: 'aria' });
    expect(previewButton(el).hasAttribute('data-playing')).to.equal(true);

    const stopPromise = oneEvent(el, 'lr-preview-change');
    previewButton(el).click(); // same voice -- toggles off, no new lr-preview-request
    const stopEv = await stopPromise;
    expect(stopEv.detail).to.deep.equal({ voiceId: null });
    expect(previewButton(el).hasAttribute('data-playing')).to.equal(false);
  } finally {
    restore();
  }
});

it('publishes internal preview start only after the current play() promise fulfills', async () => {
  let resolvePlay!: () => void;
  const restore = stubMediaPlay(
    () =>
      new Promise<void>((resolve) => {
        resolvePlay = resolve;
      }),
  );
  try {
    const el = (await fixture(
      html`<lr-voice-picker .catalog=${OBJECT_CATALOG} value="aria"></lr-voice-picker>`,
    )) as LyraVoicePicker;
    const changes: Array<string | null> = [];
    el.addEventListener('lr-preview-change', (event) => changes.push(event.detail.voiceId));

    previewButton(el).click();
    await Promise.resolve();
    await el.updateComplete;
    expect(changes).to.deep.equal([]);
    expect(previewButton(el).hasAttribute('data-playing')).to.equal(false);

    const started = oneEvent(el, 'lr-preview-change');
    resolvePlay();
    expect((await started).detail).to.deep.equal({ voiceId: 'aria' });
    await el.updateComplete;
    expect(changes).to.deep.equal(['aria']);
    expect(previewButton(el).hasAttribute('data-playing')).to.equal(true);
  } finally {
    restore();
  }
});

it('keeps a rejected pending play silent and never exposes a false playing state', async () => {
  const restore = stubMediaPlay(() => Promise.reject(new Error('play blocked')));
  try {
    const el = (await fixture(
      html`<lr-voice-picker .catalog=${OBJECT_CATALOG} value="aria"></lr-voice-picker>`,
    )) as LyraVoicePicker;
    const changes: Array<string | null> = [];
    el.addEventListener('lr-preview-change', (event) => changes.push(event.detail.voiceId));

    previewButton(el).click();
    await new Promise((resolve) => setTimeout(resolve, 0));
    await el.updateComplete;

    expect(changes).to.deep.equal([]);
    expect(previewButton(el).hasAttribute('data-playing')).to.equal(false);
    expect((el as unknown as { audioEl?: HTMLAudioElement }).audioEl === undefined).to.be.true;
  } finally {
    restore();
  }
});

it('contains a synchronous media play failure without publishing a preview state', async () => {
  const restore = stubMediaPlay(() => {
    throw new Error('play threw synchronously');
  });
  try {
    const el = (await fixture(
      html`<lr-voice-picker .catalog=${OBJECT_CATALOG} value="aria"></lr-voice-picker>`,
    )) as LyraVoicePicker;
    const changes: Array<string | null> = [];
    el.addEventListener('lr-preview-change', (event) => changes.push(event.detail.voiceId));

    expect(() => previewButton(el).click()).to.not.throw();
    await el.updateComplete;
    expect(changes).to.deep.equal([]);
    expect((el as unknown as { audioEl?: HTMLAudioElement }).audioEl === undefined).to.be.true;
    expect(previewButton(el).hasAttribute('data-playing')).to.equal(false);
  } finally {
    restore();
  }
});

it('publishes a start immediately followed by a stop when a genuine audio error arrives before play() settles', async () => {
  let resolvePlay: (() => void) | undefined;
  const restore = stubMediaPlay(
    () =>
      new Promise<void>((resolve) => {
        resolvePlay = resolve;
      }),
  );
  try {
    const el = (await fixture(
      html`<lr-voice-picker .catalog=${OBJECT_CATALOG} value="aria"></lr-voice-picker>`,
    )) as LyraVoicePicker;
    const sequence: Array<string | null> = [];
    el.addEventListener('lr-preview-change', (event) => sequence.push(event.detail.voiceId));

    previewButton(el).click();
    await el.updateComplete;
    const audio = (el as unknown as { audioEl?: HTMLAudioElement }).audioEl;
    expect(audio === undefined).to.be.false;
    audio!.dispatchEvent(new Event('error'));

    expect(sequence).to.deep.equal(['aria', null]);
    expect(previewButton(el).hasAttribute('data-playing')).to.equal(false);
    expect((el as unknown as { audioEl?: HTMLAudioElement }).audioEl === undefined).to.be.true;
  } finally {
    resolvePlay?.();
    restore();
  }
});

it('retires the playing voice before dispatching a prevented request for another candidate', async () => {
  const restore = stubMediaPlay(() => Promise.resolve());
  try {
    const el = (await fixture(
      html`<lr-voice-picker .catalog=${PREVIEW_CATALOG} value="aria"></lr-voice-picker>`,
    )) as LyraVoicePicker;
    const started = oneEvent(el, 'lr-preview-change');
    previewButton(el).click();
    await started;

    el.open = true;
    await el.updateComplete;
    const sequence: string[] = [];
    el.addEventListener('lr-preview-change', (event) => sequence.push(`preview:${event.detail.voiceId}`));
    el.addEventListener('lr-preview-request', (event) => {
      if (event.detail.voiceId === 'nova') {
        sequence.push('request:nova');
        event.preventDefault();
      }
    });

    const novaPreview = rows(el)[2]!.querySelector('[part="option-preview"]') as HTMLElement;
    novaPreview.click();
    await el.updateComplete;

    expect(sequence).to.deep.equal(['preview:null', 'request:nova']);
    expect((el as unknown as { audioEl?: HTMLAudioElement }).audioEl === undefined).to.be.true;
    expect(previewButton(el).hasAttribute('data-playing')).to.equal(false);
  } finally {
    restore();
  }
});

it('retires the playing voice before committing a no-preview candidate', async () => {
  const restore = stubMediaPlay(() => Promise.resolve());
  try {
    const el = (await fixture(
      html`<lr-voice-picker .catalog=${PREVIEW_CATALOG} value="aria"></lr-voice-picker>`,
    )) as LyraVoicePicker;
    const started = oneEvent(el, 'lr-preview-change');
    previewButton(el).click();
    await started;

    el.open = true;
    await el.updateComplete;
    const sequence: string[] = [];
    el.addEventListener('lr-preview-change', (event) => sequence.push(`preview:${event.detail.voiceId}`));
    el.addEventListener('lr-change', (event) => sequence.push(`value:${event.detail.value}`));
    rows(el)[1]!.click();
    await el.updateComplete;

    expect(sequence).to.deep.equal(['preview:null', 'value:sage']);
    expect(el.value).to.equal('sage');
    expect((el as unknown as { audioEl?: HTMLAudioElement }).audioEl === undefined).to.be.true;

    const requested = oneEvent(el, 'lr-preview-request');
    previewButton(el).click();
    expect((await requested).detail).to.deep.equal({ voiceId: 'sage', previewUrl: undefined });
    expect((el as unknown as { audioEl?: HTMLAudioElement }).audioEl === undefined).to.be.true;
  } finally {
    restore();
  }
});

customElements.define('test-voice-picker-disabled-probe', DisabledProbe);

for (const custom of [false, true]) {
  const mode = custom ? 'free-text' : 'closed';
  const controlOf = (el: LyraVoicePicker): HTMLElement => (custom ? input(el) : trigger(el));

  it(`hides a custom error while the touched ${mode} picker is barred and shows it again after`, async () => {
    const fieldset = await fixture<HTMLFieldSetElement>(html`
      <fieldset><lr-voice-picker ?allow-custom=${custom} .catalog=${CATALOG}></lr-voice-picker></fieldset>
    `);
    const el = fieldset.querySelector<LyraVoicePicker>('lr-voice-picker')!;
    await el.updateComplete;
    el.reportValidity();
    el.setCustomValidity('Rejected');
    await el.updateComplete;
    const shown = (): string[] => [String(el.hasAttribute('data-invalid')), controlOf(el).getAttribute('aria-invalid')!];
    expect(shown()).to.deep.equal(['true', 'true']);
    const bars: Record<string, (on: boolean) => void> = {
      disabled: (on) => { el.disabled = on; },
      fieldset: (on) => { fieldset.disabled = on; },
      readonly: (on) => { el.readonly = on; },
    };
    for (const [name, bar] of Object.entries(bars)) {
      bar(true);
      await el.updateComplete;
      expect(shown(), `${name} on`).to.deep.equal(['false', 'false']);
      bar(false);
      await el.updateComplete;
      expect(shown(), `${name} off`).to.deep.equal(['true', 'true']);
    }
  });

  it(`ignores interaction with the ${mode} picker before it hears that its fieldset is disabled`, async () => {
    // The probe's own callback runs first, while the picker already matches `:disabled`.
    const fieldset = await fixture<HTMLFieldSetElement>(html`
      <fieldset><test-voice-picker-disabled-probe></test-voice-picker-disabled-probe
        ><lr-voice-picker required ?allow-custom=${custom} .catalog=${CATALOG}></lr-voice-picker></fieldset>
    `);
    const el = fieldset.querySelector<LyraVoicePicker>('lr-voice-picker')!;
    const probe = fieldset.querySelector<DisabledProbe>('test-voice-picker-disabled-probe')!;
    await el.updateComplete;
    const disableWhile = (action: () => void): void => {
      let early = false;
      probe.onDisabled = () => {
        early = el.matches(':disabled') && !el.effectiveDisabled;
        action();
      };
      fieldset.disabled = true;
      probe.onDisabled = undefined;
      expect(early, 'the probe ran inside the window under test').to.equal(true);
    };

    let state: boolean[] = [];
    disableWhile(() => {
      el.focus();
      state = [el.shadowRoot!.activeElement !== null];
      el.click();
      state.push(el.open, el.shadowRoot!.activeElement !== null);
      controlOf(el).click();
      state.push(el.open);
    });
    expect(state).to.deep.equal([false, false, false, false]);

    fieldset.disabled = false;
    await el.updateComplete;
    el.focus();
    expect(el.shadowRoot!.activeElement === controlOf(el)).to.equal(true);
    disableWhile(() => controlOf(el).blur());
    await el.updateComplete;
    fieldset.disabled = false;
    await el.updateComplete;
    expect(el.hasAttribute('data-invalid')).to.equal(false);
    expect(controlOf(el).getAttribute('aria-invalid')).to.equal('false');

    // An ordinary blur still reveals the missing value.
    el.focus();
    el.blur();
    await el.updateComplete;
    expect(el.hasAttribute('data-invalid')).to.equal(true);
  });
}

it('ignores trigger keydown, free-text input, and focus in the same task a fieldset disables voice-picker', async () => {
  const fieldset = await fixture<HTMLFieldSetElement>(html`
    <fieldset
      ><test-voice-picker-disabled-probe></test-voice-picker-disabled-probe
      ><lr-voice-picker allow-custom .catalog=${CATALOG}></lr-voice-picker
    ></fieldset>
  `);
  const el = fieldset.querySelector<LyraVoicePicker>('lr-voice-picker')!;
  const probe = fieldset.querySelector<DisabledProbe>('test-voice-picker-disabled-probe')!;
  await el.updateComplete;
  const input = el.shadowRoot!.querySelector<HTMLInputElement>('input')!;
  const events: string[] = [];
  el.addEventListener('lr-input', (event) => events.push(event.detail.value));

  let observedEarly = false;
  probe.onDisabled = () => {
    observedEarly = el.matches(':disabled') && !el.effectiveDisabled;
    input.dispatchEvent(new KeyboardEvent('keydown', { key: 'ArrowDown', bubbles: true }));
    input.value = 'blocked';
    input.dispatchEvent(new InputEvent('input', { bubbles: true, composed: true }));
    input.dispatchEvent(new FocusEvent('focus'));
  };
  fieldset.disabled = true;
  probe.onDisabled = undefined;
  await el.updateComplete;

  expect(observedEarly).to.equal(true);
  expect(el.open).to.equal(false);
  expect(events).to.deep.equal([]);
});

it('normalizes invalid or removed reflected size attribute on lr-voice-picker', async () => {
  const el = await fixture<LyraVoicePicker>(html`
    <lr-voice-picker size="bogus" .catalog=${CATALOG}></lr-voice-picker>
  `);
  expect(el.size).to.equal('m');
  expect(el.getAttribute('size')).to.equal('m');
  el.size = 'l';
  await el.updateComplete;
  el.removeAttribute('size');
  await el.updateComplete;
  expect(el.size).to.equal('m');
});

it('submits its form on Enter in the closed free-text field', async () => {
  const form = await fixture<HTMLFormElement>(html`<form><lr-voice-picker allow-custom name="pick" value="alloy" .catalog=${CATALOG}></lr-voice-picker></form>`);
  const el = form.querySelector<LyraVoicePicker>('lr-voice-picker')!;
  await el.updateComplete;
  let submits = 0;
  form.addEventListener('submit', (event) => { event.preventDefault(); submits += 1; });
  const press = () => input(el).dispatchEvent(new KeyboardEvent('keydown', { key: 'Enter', bubbles: true, composed: true, cancelable: true }));
  press();
  // The field waits for the end of the event, which a listener may still cancel.
  await waitUntil(() => submits === 1, 'the form is submitted');
  el.open = true;
  await el.updateComplete;
  press();
  await new Promise((resolve) => setTimeout(resolve, 20));
  expect(submits, 'an open list takes the key').to.equal(1);
});

it('has no aria-activedescendant while nothing is highlighted, closed or open', async () => {
  const list = await fixture<LyraVoicePicker>(html`<lr-voice-picker .catalog=${CATALOG}></lr-voice-picker>`);
  const free = await fixture<LyraVoicePicker>(html`<lr-voice-picker allow-custom .catalog=${CATALOG}></lr-voice-picker>`);
  const active = () => [trigger(list), input(free)].map((control) => control.getAttribute('aria-activedescendant'));
  expect(active(), 'closed').to.deep.equal([null, null]);
  free.value = 'none of them';
  free.open = true;
  await free.updateComplete;
  expect(active(), 'open').to.deep.equal([null, null]);
});
