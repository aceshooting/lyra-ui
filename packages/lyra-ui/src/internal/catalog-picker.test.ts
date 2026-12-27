import { expect } from '@open-wc/testing';
import type { ReactiveControllerHost } from 'lit';
import {
  CatalogPickerController,
  filterCatalogEntries,
  normalizeCatalog,
  withSyntheticCatalogValue,
  type LyraCatalogEntry,
} from './catalog-picker.js';

interface PickerHost extends HTMLElement, ReactiveControllerHost {
  readonly renderRoot: ShadowRoot;
  readonly effectiveDisabled: boolean;
  readonly updateComplete: Promise<boolean>;
}

function pickerController(
  catalog: readonly LyraCatalogEntry[] = [],
  containsFocusTarget?: (target: EventTarget | null) => boolean,
): { controller: CatalogPickerController<LyraCatalogEntry>; host: PickerHost } {
  const host = document.createElement('div') as unknown as PickerHost;
  const renderRoot = host.attachShadow({ mode: 'open' });
  Object.defineProperties(host, {
    effectiveDisabled: { configurable: true, value: false },
    renderRoot: { configurable: true, value: renderRoot },
    updateComplete: { configurable: true, value: Promise.resolve(true) },
  });
  const controller = new CatalogPickerController(host, {
    catalog: () => catalog,
    allowCustom: () => true,
    isReadonly: () => false,
    locale: () => 'en',
    searchableFields: (entry) => [entry.id, entry.label],
    emitInput: () => {},
    emitChange: () => {},
    onValueChange: () => {},
    onDefaultValueChange: () => {},
    onStateChange: () => {},
    containsFocusTarget,
  });
  return { controller, host };
}

it('normalizes string shorthand without changing complete records', () => {
  const full = { id: 'b', label: 'Beta', description: 'Second' };
  expect(normalizeCatalog(['a'])).to.deep.equal([{ id: 'a', label: 'a' }]);
  expect(normalizeCatalog([full])).to.deep.equal([full]);
});

it('keeps the first unique nonempty catalog id before any picker uses the collection', () => {
  const first = { id: 'same', label: 'First', previewUrl: 'first.mp3' };
  const later = { id: 'same', label: 'Later', previewUrl: 'later.mp3' };

  expect(normalizeCatalog(['', 'alpha', 'alpha', '   ', 'beta'])).to.deep.equal([
    { id: 'alpha', label: 'alpha' },
    { id: 'beta', label: 'beta' },
  ]);
  expect(normalizeCatalog([first, later])).to.deep.equal([first]);
});

it('omits object rows without a nonblank string label', () => {
  expect(normalizeCatalog([
    { id: 'missing' },
    { id: 'null', label: null },
    { id: 'empty', label: '' },
    { id: 'blank', label: '   ' },
    { id: 'valid', label: 'Valid' },
  ] as unknown as LyraCatalogEntry[])).to.deep.equal([
    { id: 'valid', label: 'Valid' },
  ]);
});

it('adds one synthetic stale value without mutating the source catalog', () => {
  const source = [{ id: 'a', label: 'Alpha' }];
  expect(withSyntheticCatalogValue(source, 'stale')).to.deep.equal([
    { id: 'a', label: 'Alpha', synthetic: false },
    { id: 'stale', label: 'stale', synthetic: true },
  ]);
  expect(withSyntheticCatalogValue(source, '   ')).to.deep.equal([
    { id: 'a', label: 'Alpha', synthetic: false },
  ]);
  expect(source).to.deep.equal([{ id: 'a', label: 'Alpha' }]);
});

it('filters locale-aware across caller-selected searchable fields', () => {
  const entries = [
    { id: 'en', label: 'English', language: 'English' },
    { id: 'tr', label: 'Türkçe', language: 'Türkçe' },
  ];
  expect(filterCatalogEntries(entries, 'TÜRK', 'tr', (entry) => [entry.id, entry.label, entry.language])).to.deep.equal([
    entries[1],
  ]);
});

it('keeps empty picker keyboard navigation bounded at no active row', () => {
  const { controller } = pickerController();
  controller.setOpen(true);

  for (const key of ['ArrowDown', 'ArrowUp', 'Home']) {
    const triggerEvent = new KeyboardEvent('keydown', { key, cancelable: true });
    controller.handleTriggerKeyDown(triggerEvent);
    expect(triggerEvent.defaultPrevented).to.equal(true);
    expect(controller.activeIndex).to.equal(-1);
  }
  for (const key of ['ArrowDown', 'ArrowUp', 'Home']) {
    const inputEvent = new KeyboardEvent('keydown', { key, cancelable: true });
    controller.handleInputKeyDown(inputEvent);
    expect(inputEvent.defaultPrevented).to.equal(true);
    expect(controller.activeIndex).to.equal(-1);
  }
});

it('clamps nonempty picker navigation at both row boundaries', () => {
  const { controller } = pickerController([
    { id: 'alpha', label: 'Alpha' },
    { id: 'beta', label: 'Beta' },
  ]);
  controller.setOpen(true);

  controller.handleTriggerKeyDown(new KeyboardEvent('keydown', { key: 'ArrowDown', cancelable: true }));
  controller.handleTriggerKeyDown(new KeyboardEvent('keydown', { key: 'ArrowDown', cancelable: true }));
  controller.handleTriggerKeyDown(new KeyboardEvent('keydown', { key: 'ArrowDown', cancelable: true }));
  expect(controller.activeIndex).to.equal(1);
  controller.handleTriggerKeyDown(new KeyboardEvent('keydown', { key: 'ArrowUp', cancelable: true }));
  controller.handleTriggerKeyDown(new KeyboardEvent('keydown', { key: 'Home', cancelable: true }));
  expect(controller.activeIndex).to.equal(0);

  controller.setActiveIndex(-1);
  controller.handleInputKeyDown(new KeyboardEvent('keydown', { key: 'ArrowDown', cancelable: true }));
  controller.handleInputKeyDown(new KeyboardEvent('keydown', { key: 'ArrowUp', cancelable: true }));
  controller.handleInputKeyDown(new KeyboardEvent('keydown', { key: 'Home', cancelable: true }));
  expect(controller.activeIndex).to.equal(0);
});

it('ignores an unbound input event and defers open-picker adoption safely while detached', async () => {
  const { controller } = pickerController();
  controller.handleInput(new Event('input'));
  expect(controller.query).to.equal('');

  controller.setOpen(true);
  controller.adopted();
  await Promise.resolve();
  expect(controller.open).to.equal(true);
});

it('uses a caller focus-boundary predicate before relaying control focus', () => {
  const related = document.createElement('button');
  document.body.append(related);
  let predicateTarget: EventTarget | null | undefined;
  const { controller } = pickerController([], (target) => {
    predicateTarget = target;
    return true;
  });
  const event = new FocusEvent('focus', { relatedTarget: related });

  try {
    controller.handleControlFocus(event);
    expect(predicateTarget === related).to.equal(true);
  } finally {
    related.remove();
  }
});

it('uses the rendered-root focus boundary when no caller predicate is supplied', () => {
  const { controller, host } = pickerController();
  const related = document.createElement('button');
  host.renderRoot.append(related);
  const event = new FocusEvent('focus', { relatedTarget: related });

  controller.handleControlFocus(event);
  expect(event.cancelBubble).to.equal(true);
});

it('reuses normalized rows and lowercased search keys until the catalog, value or locale change', () => {
  const rows = (prefix: string, count: number): readonly LyraCatalogEntry[] =>
    Object.freeze(
      Array.from({ length: count }, (_, index) => Object.freeze({ id: `${prefix}-${index}`, label: `${prefix} ${index}` })),
    );
  let catalog = rows('Voice', 40);
  let locale = 'en';
  let fieldReads = 0;
  const host = document.createElement('div') as unknown as PickerHost;
  const renderRoot = host.attachShadow({ mode: 'open' });
  Object.defineProperties(host, {
    effectiveDisabled: { configurable: true, value: false },
    renderRoot: { configurable: true, value: renderRoot },
    updateComplete: { configurable: true, value: Promise.resolve(true) },
  });
  const controller = new CatalogPickerController(host, {
    catalog: () => catalog,
    allowCustom: () => true,
    isReadonly: () => false,
    locale: () => locale,
    searchableFields: (entry) => {
      fieldReads += 1;
      return [entry.id, entry.label];
    },
    emitInput: () => {},
    emitChange: () => {},
    onValueChange: () => {},
    onDefaultValueChange: () => {},
    onStateChange: () => {},
  });

  controller.setQuery('voice 1');
  const filtered = controller.filteredEntries;
  expect(filtered.map((entry) => entry.id)).to.deep.equal([
    'Voice-1', ...Array.from({ length: 10 }, (_, index) => `Voice-${10 + index}`),
  ]);
  const reads = fieldReads;
  for (let render = 0; render < 5; render++) {
    expect(controller.filteredEntries === filtered).to.equal(true);
    expect(controller.visibleEntries === filtered).to.equal(true);
    expect(controller.labelFor('Voice-3')).to.equal('Voice 3');
  }
  controller.setQuery('voice 2');
  expect(controller.filteredEntries.map((entry) => entry.id)).to.include('Voice-2');
  expect(fieldReads, 'a new query reuses the lowercased keys').to.equal(reads);

  catalog = rows('Model', 3);
  controller.setQuery('model');
  expect(controller.filteredEntries.map((entry) => entry.id)).to.deep.equal(['Model-0', 'Model-1', 'Model-2']);
  catalog = Object.freeze([Object.freeze({ id: 'ist', label: '\u0130stanbul' })]);
  controller.setQuery('istanbul');
  expect(controller.filteredEntries.map((entry) => entry.id), 'the folded U+0307 still matches in English').to.deep.equal(['ist']);
  locale = 'tr';
  expect(controller.filteredEntries.map((entry) => entry.id)).to.deep.equal(['ist']);
  catalog = Object.freeze([Object.freeze({ id: 'cafe', label: 'Café Crème' }), Object.freeze({ id: 'tea', label: 'Tea' })]);
  locale = 'en';
  controller.setQuery('cafe creme');
  expect(controller.filteredEntries.map((entry) => entry.id), 'the picker folds accents like filterCatalogEntries()').to.deep.equal(['cafe']);
  controller.setQuery('CAFÉ');
  expect(controller.filteredEntries.map((entry) => entry.id)).to.deep.equal(['cafe']);
});

describe('catalog boundary shared with the international selectors', () => {
  it('reads rows only through own data properties and never runs a caller getter', () => {
    let getterRuns = 0;
    const accessorLabel = Object.defineProperty({ id: 'b' }, 'label', {
      enumerable: true,
      get() {
        getterRuns += 1;
        return 'Beta';
      },
    });
    const accessorId = Object.defineProperty({ label: 'Gamma' }, 'id', {
      enumerable: true,
      get() {
        getterRuns += 1;
        return 'g';
      },
    });
    const rows = normalizeCatalog([{ id: 'a', label: 'Alpha' }, accessorLabel, accessorId] as LyraCatalogEntry[]);
    expect(rows.map((row) => row.id)).to.deep.equal(['a']);
    const indexed = ['x'];
    Object.defineProperty(indexed, 1, {
      enumerable: true,
      get() {
        getterRuns += 1;
        return 'y';
      },
    });
    expect(normalizeCatalog(indexed as readonly string[]).map((row) => row.id)).to.deep.equal(['x']);
    expect(getterRuns).to.equal(0);
  });

  it('reads at most the shared catalog row ceiling', () => {
    const rows = normalizeCatalog(Array.from({ length: 1_500 }, (_, index) => `model-${index}`));
    expect(rows.length).to.equal(1_024);
    expect(rows.at(-1)?.id).to.equal('model-1023');
  });

  it('normalizes a frozen (owned) catalog once and shares the rows', () => {
    const catalog: readonly LyraCatalogEntry[] = Object.freeze([
      Object.freeze({ id: 'a', label: 'Ay' }),
      Object.freeze({ id: 'b', label: 'Bee' }),
    ]);
    const first = normalizeCatalog(catalog);
    expect(normalizeCatalog(catalog) === first).to.equal(true);
    const mutable = ['a'];
    expect(normalizeCatalog(mutable) === normalizeCatalog(mutable)).to.equal(false);
  });
});

describe('closed-mode type-ahead', () => {
  function closedPicker(labels: readonly string[], disabled: readonly string[] = []) {
    const host = document.createElement('div') as unknown as PickerHost;
    const renderRoot = host.attachShadow({ mode: 'open' });
    Object.defineProperties(host, {
      effectiveDisabled: { configurable: true, value: false },
      renderRoot: { configurable: true, value: renderRoot },
      updateComplete: { configurable: true, value: Promise.resolve(true) },
    });
    const changes: string[] = [];
    const catalog = Object.freeze(
      labels.map((label) => Object.freeze({ id: label.toLowerCase(), label, disabled: disabled.includes(label) })),
    );
    const controller = new CatalogPickerController(host, {
      catalog: () => catalog,
      allowCustom: () => false,
      isReadonly: () => false,
      locale: () => 'en',
      searchableFields: (entry) => [entry.id, entry.label],
      emitInput: () => {},
      emitChange: (detail) => changes.push(detail.value),
      onValueChange: () => {},
      onDefaultValueChange: () => {},
      onStateChange: () => {},
    });
    const type = (key: string): KeyboardEvent => {
      const event = new KeyboardEvent('keydown', { key, cancelable: true });
      controller.handleTriggerKeyDown(event);
      return event;
    };
    return { controller, changes, type };
  }

  it('commits the next enabled row whose label starts with the typed text while closed', () => {
    const { controller, changes, type } = closedPicker(['Alpha', 'Beta', 'Bravo', 'Charlie', 'Bistro'], ['Bistro']);
    type('b');
    expect(controller.value).to.equal('beta');
    type('r');
    expect(controller.value, 'keystrokes inside the quiet window narrow the search').to.equal('bravo');
    expect(changes).to.deep.equal(['beta', 'bravo']);
    expect(controller.open).to.equal(false);
  });

  it('cycles from the current row and skips disabled rows', async () => {
    const { controller, type } = closedPicker(['Beta', 'Bistro', 'Bravo'], ['Bistro']);
    type('b');
    expect(controller.value).to.equal('beta');
    // wait-reason: typeahead quiet window is a real-time semantic (must outlast it)
    await new Promise((resolve) => setTimeout(resolve, 600));
    type('b');
    expect(controller.value).to.equal('bravo');
    // wait-reason: typeahead quiet window is a real-time semantic (must outlast it)
    await new Promise((resolve) => setTimeout(resolve, 600));
    type('b');
    expect(controller.value, 'wraps past the end').to.equal('beta');
  });

  it('only moves the active row while open, and keeps Space as activation until a search starts', () => {
    const { controller, changes, type } = closedPicker(['Alpha', 'Big Sur', 'Bravo']);
    controller.setOpen(true);
    type(' ');
    expect(controller.open, 'Space with an empty buffer keeps its activation meaning').to.equal(false);
    expect(changes).to.deep.equal([]);
    controller.setOpen(true);
    controller.setActiveIndex(-1);
    type('b');
    expect(controller.activeIndex).to.equal(1);
    expect(type(' ').defaultPrevented).to.equal(true);
    type('s');
    expect(controller.activeIndex, '"b s" still matches Big Sur').to.equal(1);
    type('x');
    expect(controller.activeIndex, 'no match leaves the active row').to.equal(1);
    expect(changes).to.deep.equal([]);
    expect(controller.value).to.equal('');
  });

  it('ignores modified keys', () => {
    const { controller, type } = closedPicker(['Alpha', 'Beta']);
    for (const init of [{ key: 'b', ctrlKey: true }, { key: 'b', metaKey: true }, { key: 'b', altKey: true }]) {
      controller.handleTriggerKeyDown(new KeyboardEvent('keydown', { ...init, cancelable: true }));
    }
    expect(controller.value).to.equal('');
    type('Tab');
    expect(controller.value).to.equal('');
    controller.handleTriggerKeyDown(new KeyboardEvent('keydown', { key: 'b', isComposing: true, cancelable: true }));
    expect(controller.value).to.equal('');
  });
});

it('returns frozen row copies, so a later caller mutation never reaches the picker', () => {
  const source = { id: 'a', label: 'Alpha' };
  const [row] = normalizeCatalog([source]);
  source.label = 'Changed';
  expect(row!.label).to.equal('Alpha');
  expect(Object.isFrozen(row)).to.equal(true);
  expect(row).to.not.equal(source);
});


it('contains revoked and freezing-refusing caller catalogs without reading rows', () => {
  const revoked = Proxy.revocable<LyraCatalogEntry[]>([], {});
  revoked.revoke();
  expect(normalizeCatalog(revoked.proxy)).to.deep.equal([]);
  let rowReads = 0;
  const refusing = new Proxy<LyraCatalogEntry[]>([{ id: 'a', label: 'Alpha' }], {
    isExtensible() { throw new Error('catalog unavailable'); },
    getOwnPropertyDescriptor(target, key) {
      if (key === '0') rowReads++;
      return Reflect.getOwnPropertyDescriptor(target, key);
    },
  });
  expect(normalizeCatalog(refusing)).to.deep.equal([]);
  expect(rowReads).to.equal(0);
  expect(normalizeCatalog(['recovered']).map(row => row.id)).to.deep.equal(['recovered']);
});

it('clamps a missing active row to the filtered allocation and clears it when none remain', () => {
  const { controller } = pickerController([
    { id: 'a', label: 'Alpha' }, { id: 'b', label: 'Beta' }, { id: 'c', label: 'Gamma' },
  ]);
  controller.setActiveIndex(2);
  controller.setQuery('Alpha');
  controller.reconcileRows('c', false);
  expect(controller.visibleEntries.map(row => row.id)).to.deep.equal(['a']);
  expect(controller.activeIndex).to.equal(0);
  controller.setQuery('no matching row');
  controller.reconcileRows('a', false);
  expect(controller.visibleEntries).to.have.length(0);
  expect(controller.activeIndex).to.equal(-1);
});

for (const handler of ['handleInputFocus', 'handleControlFocus'] as const) {
  it(`suppresses ${handler} during a caller control handoff and resumes native focus relay afterwards`, () => {
    const { controller, host } = pickerController();
    let relayed = 0;
    host.addEventListener('focus', () => { relayed++; });
    controller.setQuery('retained query');
    controller.suppressControlEvents = true;
    const suppressed = new FocusEvent('focus');
    controller[handler](suppressed);
    expect(suppressed.cancelBubble).to.equal(true);
    expect(controller.open).to.equal(false);
    expect(controller.query).to.equal('retained query');
    expect(relayed).to.equal(0);
    controller.suppressControlEvents = false;
    controller.handleControlFocus(new FocusEvent('focus'));
    expect(relayed).to.equal(1);
  });
}

for (const representation of ['non-enumerable', 'unreadable-keys'] as const) {
  function descriptorRow(): LyraCatalogEntry {
    return representation === 'non-enumerable'
      ? Object.defineProperties({}, { id: { value: 'model' }, label: { value: 'Model' } }) as LyraCatalogEntry
      : new Proxy({ id: 'model', label: 'Model' }, { ownKeys() { throw new Error('Keys unavailable'); } });
  }

  it(`retains the admitted identity and label when catalog row fields are ${representation}`, () => {
    const source = descriptorRow();
    const rows = normalizeCatalog([source, { id: 'model', label: 'Duplicate' }]);
    expect(rows.map(row => [row.id, row.label])).to.deep.equal([['model', 'Model']]);
    expect(rows[0] === source).to.equal(false); expect(Object.isFrozen(rows[0])).to.equal(true);
  });

  it(`filters and resolves the label of a ${representation} catalog row`, () => {
    const { controller } = pickerController([descriptorRow()]);
    try {
      controller.setQuery('mod');
      expect(controller.filteredEntries.map(row => row.id)).to.deep.equal(['model']);
      expect(controller.labelFor('model')).to.equal('Model');
      expect(controller.entryFor('model')?.id).to.equal('model');
    } finally { controller.disconnected(); }
  });
}

it('rejects an unreadable catalog length without inspecting rows', () => {
  let reads = 0;
  const source = new Proxy(['model'], { getOwnPropertyDescriptor(target, key) {
    if (key === 'length') throw new Error('Length unavailable');
    if (key === '0') reads++;
    return Reflect.getOwnPropertyDescriptor(target, key);
  } });
  expect(normalizeCatalog(source)).to.deep.equal([]); expect(reads).to.equal(0);
});

it('returns a fresh unchanged row list for an empty catalog search without reading fields', () => {
  const entries = [{ id: 'model', label: 'Model' }]; let reads = 0;
  const result = filterCatalogEntries(entries, ' \t', 'en', entry => { reads++; return [entry.id, entry.label]; });
  expect(result).to.deep.equal(entries); expect(result === entries).to.equal(false); expect(reads).to.equal(0);
});

it('copies an own prototype-named catalog field without changing the normalized row prototype', () => {
  const source: LyraCatalogEntry = JSON.parse('{"id":"model","label":"Model","__proto__":{"disabled":true}}');
  const row = normalizeCatalog([source])[0]!;
  expect(Object.getPrototypeOf(row) === Object.prototype).to.equal(true);
  expect(Object.hasOwn(row, '__proto__')).to.equal(true);
  expect(row.disabled).to.equal(undefined);
  expect(Object.getOwnPropertyDescriptor(row, '__proto__')?.value).to.deep.equal({ disabled: true });
});

it('restores the committed label when a read-only picker input is edited, without searching or relaying the event', () => {
  const host = document.createElement('div') as unknown as PickerHost;
  const renderRoot = host.attachShadow({ mode: 'open' });
  Object.defineProperties(host, {
    effectiveDisabled: { configurable: true, value: false },
    renderRoot: { configurable: true, value: renderRoot },
    updateComplete: { configurable: true, value: Promise.resolve(true) },
  });
  let emitted = 0;
  const controller = new CatalogPickerController(host, {
    catalog: () => [{ id: 'a', label: 'Alpha' }, { id: 'b', label: 'Beta' }],
    allowCustom: () => false,
    isReadonly: () => true,
    locale: () => 'en',
    searchableFields: (entry) => [entry.id, entry.label],
    emitInput: () => { emitted += 1; },
    emitChange: () => { emitted += 1; },
    onValueChange: () => {},
    onDefaultValueChange: () => {},
    onStateChange: () => {},
  });
  controller.value = 'b';
  const input = document.createElement('input');
  const wrapper = document.createElement('div');
  wrapper.append(input);
  let relayed = 0;
  wrapper.addEventListener('input', () => { relayed += 1; });
  input.addEventListener('input', (event) => controller.handleInput(event));
  input.value = 'Alp';
  input.dispatchEvent(new Event('input', { bubbles: true }));
  expect(input.value).to.equal('Beta');
  expect(controller.query).to.equal('');
  expect(controller.value).to.equal('b');
  expect(relayed).to.equal(0);
  // While open, the edit is reverted to the current search text instead.
  controller.setOpen(true);
  controller.setQuery('Be');
  input.value = 'Bex';
  input.dispatchEvent(new Event('input', { bubbles: true }));
  expect(input.value).to.equal('Be');
  expect(controller.query).to.equal('Be');
  expect(relayed).to.equal(0);
  expect(emitted).to.equal(0);
  controller.setOpen(false);
});

it('leaves modified editable navigation to the native input', () => {
  const { controller } = pickerController([{ id: 'a', label: 'Alpha' }, { id: 'b', label: 'Beta' }]);
  controller.setOpen(true);
  controller.setActiveIndex(0);
  for (const init of [
    { key: 'End', ctrlKey: true }, { key: 'Home', metaKey: true },
    { key: 'ArrowDown', altKey: true }, { key: 'End', shiftKey: true },
  ]) {
    const event = new KeyboardEvent('keydown', { ...init, cancelable: true });
    controller.handleInputKeyDown(event);
    expect(event.defaultPrevented).to.equal(false);
    expect(controller.activeIndex).to.equal(0);
  }
  const end = new KeyboardEvent('keydown', { key: 'End', cancelable: true });
  controller.handleInputKeyDown(end);
  expect(end.defaultPrevented).to.equal(true);
  expect(controller.activeIndex).to.equal(1);
});

describe('commitValue', () => {
  function commitPicker() {
    const host = document.createElement('div') as unknown as PickerHost;
    const renderRoot = host.attachShadow({ mode: 'open' });
    Object.defineProperties(host, {
      effectiveDisabled: { configurable: true, value: false },
      renderRoot: { configurable: true, value: renderRoot },
      updateComplete: { configurable: true, value: Promise.resolve(true) },
    });
    const order: string[] = [];
    for (const type of ['input', 'change']) host.addEventListener(type, () => order.push(type));
    const catalog = Object.freeze([Object.freeze({ id: 'a', label: 'A' }), Object.freeze({ id: 'b', label: 'B' })]);
    const controller = new CatalogPickerController(host, {
      catalog: () => catalog,
      allowCustom: () => false,
      isReadonly: () => false,
      locale: () => 'en',
      searchableFields: (entry) => [entry.id, entry.label],
      emitInput: () => order.push('lr-input'),
      emitChange: () => order.push('lr-change'),
      onValueChange: () => {},
      onDefaultValueChange: () => {},
      onStateChange: () => {},
    });
    return { controller, order };
  }

  it('emits the native pair before the library event, change last', () => {
    const { controller, order } = commitPicker();
    controller.commitValue('a');
    expect(order).to.deep.equal(['input', 'lr-input', 'change', 'lr-change']);
  });

  it('emits nothing when the activated value is already committed', () => {
    const { controller, order } = commitPicker();
    controller.commitValue('a');
    order.length = 0;
    controller.commitValue('a');
    expect(order).to.deep.equal([]);
  });
});

describe('filterCatalogEntries folding', () => {
  it('matches regardless of accents and case', () => {
    const entries = [{ id: 'a', label: 'Café Crème' }, { id: 'b', label: 'Tea' }];
    const fields = (entry: { id: string; label: string }): string[] => [entry.label];
    expect(filterCatalogEntries(entries, 'cafe creme', 'en', fields).map((entry) => entry.id)).to.deep.equal(['a']);
    expect(filterCatalogEntries(entries, 'CAFÉ', 'en', fields).map((entry) => entry.id)).to.deep.equal(['a']);
  });
});

it('freezes string-shorthand rows in normalizeCatalog, including cached frozen catalogs', () => {
  const source = Object.freeze(['alpha', 'beta']);
  const rows = normalizeCatalog(source);
  expect(rows).to.deep.equal([{ id: 'alpha', label: 'alpha' }, { id: 'beta', label: 'beta' }]);
  expect(rows.every((row) => Object.isFrozen(row))).to.equal(true);
  expect(normalizeCatalog(['single']).every((row) => Object.isFrozen(row))).to.equal(true);
});

it('reconcileRows skips disabled remapped rows and clamps to the nearest enabled row or -1', () => {
  let catalog: LyraCatalogEntry[] = [
    { id: 'a', label: 'Alpha', disabled: true },
    { id: 'b', label: 'Beta', disabled: true },
    { id: 'c', label: 'Gamma' },
  ];
  const host = document.createElement('div') as unknown as PickerHost;
  const renderRoot = host.attachShadow({ mode: 'open' });
  Object.defineProperties(host, {
    effectiveDisabled: { configurable: true, value: false },
    renderRoot: { configurable: true, value: renderRoot },
    updateComplete: { configurable: true, value: Promise.resolve(true) },
  });
  const controller = new CatalogPickerController(host, {
    catalog: () => catalog,
    allowCustom: () => true,
    isReadonly: () => false,
    locale: () => 'en',
    searchableFields: (entry) => [entry.id, entry.label],
    emitInput: () => {},
    emitChange: () => {},
    onValueChange: () => {},
    onDefaultValueChange: () => {},
    onStateChange: () => {},
  });

  // Remapped row is disabled -> treated as missing; clampMissing=false clears to -1.
  controller.setActiveIndex(0);
  controller.reconcileRows('a', false, false);
  expect(controller.activeIndex).to.equal(-1);

  // Remapped row is disabled -> clampMissing=true searches for nearest enabled row (index 2).
  controller.setActiveIndex(1);
  controller.reconcileRows('b', false, true);
  expect(controller.activeIndex).to.equal(2);

  // When clamping falls on a trailing disabled row, searches backward to nearest enabled row (index 0).
  catalog = [
    { id: 'a', label: 'Alpha' },
    { id: 'b', label: 'Beta', disabled: true },
  ];
  controller.setActiveIndex(2);
  controller.reconcileRows('missing', false, true);
  expect(controller.activeIndex).to.equal(0);

  // When all remaining rows are disabled, falls back to -1.
  catalog = [
    { id: 'a', label: 'Alpha', disabled: true },
    { id: 'b', label: 'Beta', disabled: true },
  ];
  controller.setActiveIndex(0);
  controller.reconcileRows('a', false, true);
  expect(controller.activeIndex).to.equal(-1);
});

it('blocks key, input, and focus handlers on a same-task fieldset-disabled host', () => {
  let liveDisabled = false;
  let allowCustom = true;
  let inputEvents = 0;
  let focusCallbacks = 0;
  let hostFocusEvents = 0;
  const host = document.createElement('div') as unknown as PickerHost;
  const renderRoot = host.attachShadow({ mode: 'open' });
  const input = document.createElement('input');
  input.setAttribute('part', 'combobox-input');
  const trigger = document.createElement('button');
  trigger.setAttribute('part', 'trigger');
  renderRoot.append(input, trigger);
  Object.defineProperties(host, {
    effectiveDisabled: { configurable: true, get: () => false },
    renderRoot: { configurable: true, value: renderRoot },
    updateComplete: { configurable: true, value: Promise.resolve(true) },
    matches: { configurable: true, value: (selector: string) => selector === ':disabled' && liveDisabled },
  });
  document.body.append(host);
  host.addEventListener('focus', () => { hostFocusEvents += 1; });

  const catalog: readonly LyraCatalogEntry[] = [
    { id: 'gpt', label: 'GPT' },
    { id: 'claude', label: 'Claude' },
  ];
  const controller = new CatalogPickerController(host, {
    catalog: () => catalog,
    allowCustom: () => allowCustom,
    isReadonly: () => false,
    locale: () => 'en',
    searchableFields: (entry) => [entry.id, entry.label],
    emitInput: () => { inputEvents += 1; },
    emitChange: () => {},
    onControlFocus: () => { focusCallbacks += 1; },
    onValueChange: () => {},
    onDefaultValueChange: () => {},
    onStateChange: () => {},
  });

  try {
    controller.value = 'gpt';
    controller.show();
    expect(controller.open).to.equal(true);
    controller.setActiveIndex(0);

    // Simulate same-task ancestor <fieldset disabled>: matches(':disabled') is true while effectiveDisabled is still false.
    liveDisabled = true;

    // handleInput restores displayed value, stops propagation, and emits no lr-input or query change.
    input.value = 'cl';
    const inputEvent = new Event('input', { bubbles: true, composed: true });
    let inputStopped = false;
    inputEvent.stopPropagation = () => { inputStopped = true; };
    Object.defineProperty(inputEvent, 'currentTarget', { value: input });
    controller.handleInput(inputEvent);
    expect(inputEvents, 'handleInput must not emit lr-input while live-disabled').to.equal(0);
    expect(controller.query, 'handleInput must not mutate query while live-disabled').to.equal('GPT');
    expect(input.value, 'handleInput restores input value').to.equal('GPT');
    expect(inputStopped, 'handleInput stops propagation').to.equal(true);

    // handleInputKeyDown ignores ArrowDown while live-disabled.
    const inputDown = new KeyboardEvent('keydown', { key: 'ArrowDown', cancelable: true });
    controller.handleInputKeyDown(inputDown);
    expect(inputDown.defaultPrevented, 'handleInputKeyDown must not consume ArrowDown').to.equal(false);
    expect(controller.activeIndex, 'handleInputKeyDown must not change activeIndex').to.equal(0);

    // handleControlFocus stops propagation and does not invoke onControlFocus or relay focus.
    const focusEvent = new FocusEvent('focus');
    let focusStopped = false;
    focusEvent.stopPropagation = () => { focusStopped = true; };
    controller.handleControlFocus(focusEvent);
    expect(focusCallbacks, 'handleControlFocus must not call onControlFocus').to.equal(0);
    expect(hostFocusEvents, 'handleControlFocus must not relay focus').to.equal(0);
    expect(focusStopped, 'handleControlFocus stops propagation').to.equal(true);

    // handleTriggerKeyDown ignores type-ahead and ArrowDown while live-disabled.
    allowCustom = false;
    const typeKey = new KeyboardEvent('keydown', { key: 'c', cancelable: true });
    controller.handleTriggerKeyDown(typeKey);
    expect(typeKey.defaultPrevented, 'handleTriggerKeyDown must not run type-ahead').to.equal(false);
    expect(controller.activeIndex, 'type-ahead must not change activeIndex').to.equal(0);
    const arrowKey = new KeyboardEvent('keydown', { key: 'ArrowDown', cancelable: true });
    controller.handleTriggerKeyDown(arrowKey);
    expect(arrowKey.defaultPrevented, 'handleTriggerKeyDown must not consume ArrowDown').to.equal(false);
    expect(controller.activeIndex, 'ArrowDown must not change activeIndex').to.equal(0);
  } finally {
    host.remove();
  }
});
