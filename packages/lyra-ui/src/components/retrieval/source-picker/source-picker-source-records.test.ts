import { expectLocaleFallback } from '../../../../test/expected-locale-fallbacks.js';
import { fixture, expect, html, oneEvent } from '@open-wc/testing';
import '../../lr-source-picker.js';
import type { LyraSourcePicker, LyraSourceEntry } from '../../lr-source-picker.js';

// Locale/numbering fixtures intentionally use English fallback text.
expectLocaleFallback('tr', [
  'sourceListDefaultLabel',
  'search',
  'selectAllSources',
  'sourcePickerSelection',
  'fieldRequired',
  'fileTypeFile',
  'sourcePickerMatches',
]);
expectLocaleFallback('ar-u-nu-arab', [
  'sourceListDefaultLabel',
  'search',
  'selectAllSources',
  'sourcePickerSelection',
  'fieldRequired',
  'fileTypeFile',
  'fileTypeText',
]);

it('fails closed for non-array collections and omits entries with blank or non-string labels', async () => {
  const el = (await fixture(
    html`<lr-source-picker></lr-source-picker>`
  )) as LyraSourcePicker;
  (el as unknown as { sources: unknown }).sources = [
    { id: 'missing-label' },
    { id: 'blank-label', label: '   ' },
    { id: 'valid', label: 'Valid source' },
  ];
  (el as unknown as { selectedSourceIds: unknown }).selectedSourceIds = null;
  await el.updateComplete;

  const rows = el.shadowRoot!.querySelectorAll('[role="treeitem"]');
  expect(rows).to.have.length(1);
  expect(rows[0]!.getAttribute('aria-label')).to.not.equal('');

  (el as unknown as { sources: unknown }).sources = null;
  await el.updateComplete;
  expect(el.shadowRoot!.querySelector('lr-empty')).to.exist;
});

it('distinguishes a nonempty wholly malformed source payload from a genuinely empty list', async () => {
  const el = await fixture<LyraSourcePicker>(html`
    <lr-source-picker
      .sources=${[
        { id: 'missing-label' },
        { id: 'blank-label', label: '   ' },
      ] as unknown as LyraSourceEntry[]}
      .strings=${{ valueInvalid: 'Invalid source data' }}
    ></lr-source-picker>
  `);

  const error = el.shadowRoot!.querySelector('[part="error"]');
  expect(error?.getAttribute('role')).to.equal(null);
  expect(error?.textContent?.trim()).to.equal('Invalid source data');
  expect(el.shadowRoot!.querySelector('lr-empty') === null).to.equal(true);
});

it('renders and selects only the first source occurrence for duplicate ids', async () => {
  const el = (await fixture(
    html`<lr-source-picker></lr-source-picker>`
  )) as LyraSourcePicker;
  el.sources = [
    { id: 'duplicate', label: 'First occurrence' },
    { id: 'duplicate', label: 'Second occurrence' },
  ];
  await el.updateComplete;
  const rows = el.shadowRoot!.querySelectorAll('[role="treeitem"]');
  expect(rows.length).to.equal(1);
  expect(rows[0]!.textContent).to.include('First occurrence');
  const pending = oneEvent(el, 'lr-selection-change');
  (rows[0] as HTMLElement).click();
  expect((await pending).detail.selectedSourceIds).to.deep.equal(['duplicate']);
});

it('rejects empty and whitespace-only source ids before rendering or selection', async () => {
  const el = (await fixture(
    html`<lr-source-picker></lr-source-picker>`
  )) as LyraSourcePicker;
  el.sources = [
    { id: '', label: 'Empty source id' },
    { id: '   ', label: 'Blank source id' },
    { id: 'valid', label: 'Valid source' },
  ];
  await el.updateComplete;

  const rows = el.shadowRoot!.querySelectorAll('[part~="item"]');
  expect(rows.length).to.equal(1);
  expect(rows[0]!.textContent).to.include('Valid source');

  const pending = oneEvent(el, 'lr-selection-change');
  (rows[0] as HTMLElement).click();
  expect((await pending).detail.selectedSourceIds).to.deep.equal(['valid']);
});

it('normalizes cyclic and repeated-identity source trees without recursion or duplicate controls', async () => {
  const leaf: LyraSourceEntry = { id: 'leaf', label: 'Leaf' };
  const root: LyraSourceEntry = { id: 'root', label: 'Root', children: [] };
  root.children = [root, leaf, leaf];
  const el = (await fixture(
    html`<lr-source-picker .sources=${[root]}></lr-source-picker>`
  )) as LyraSourcePicker;

  el.shadowRoot!.querySelector('[part="search"]')!.dispatchEvent(
    new CustomEvent('lr-input', {
      detail: { value: 'Leaf' },
      bubbles: true,
      composed: true,
    })
  );
  await el.updateComplete;
  const rows = [
    ...el.shadowRoot!.querySelectorAll<HTMLElement>('[role="treeitem"]'),
  ];
  expect(
    rows.map((row) => row.querySelector('[part="label"]')?.textContent)
  ).to.deep.equal(['Root', 'Leaf']);
  const pending = oneEvent(el, 'lr-selection-change');
  rows[1]!.click();
  expect((await pending).detail.selectedSourceIds).to.deep.equal(['leaf']);
});

it('caps adversarial depth and breadth and exposes a localized visible limit state', async () => {
  let deep: LyraSourceEntry = { id: 'deep-leaf', label: 'Deep leaf' };
  for (let depth = 80; depth >= 0; depth--) {
    deep = { id: `depth-${depth}`, label: `Depth ${depth}`, children: [deep] };
  }
  const wideValues = Array.from({ length: 2_100 }, (_, index) => ({
    id: `wide-${index}`,
    label: `Wide ${index}`,
  }));
  let sourceValueReads = 0;
  const wide = new Proxy(wideValues, {
    get(target, property, receiver) {
      if (typeof property === 'string' && /^\d+$/.test(property))
        sourceValueReads++;
      return Reflect.get(target, property, receiver);
    },
  });
  const el = (await fixture(
    html`<lr-source-picker
      .strings=${{ sourcePickerLimit: 'Source tree limited' }}
    ></lr-source-picker>`
  )) as LyraSourcePicker;

  el.sources = [deep];
  await el.updateComplete;
  expect(el.shadowRoot!.querySelector('[part="limit"]')!.textContent).to.equal(
    'Source tree limited'
  );
  expect(el.shadowRoot!.querySelector('[part="limit"]')!.getAttribute('role')).to.equal('note');
  const polite = document.querySelector('[data-lr-live-region="polite"]')!;
  expect(polite.lastElementChild?.textContent).to.equal('Source tree limited');

  el.sources = wide;
  await el.updateComplete;
  expect(el.shadowRoot!.querySelectorAll('[role="treeitem"]').length).to.equal(
    2_000
  );
  expect(
    el.shadowRoot!.querySelector('[part="summary"]')!.textContent
  ).to.include('2,000');
  expect(el.shadowRoot!.querySelector('[part="limit"]')!.textContent).to.equal(
    'Source tree limited'
  );
  expect(sourceValueReads).to.equal(0);
});

it('canonicalizes and prunes controlled source ids across replacement and emitted toggles', async () => {
  const el = (await fixture(
    html`<lr-source-picker
      .sources=${[
        { id: 'a', label: 'Alpha' },
        { id: 'b', label: 'Beta' },
      ]}
      .selectedSourceIds=${['a', 'a', 'ghost']}
    ></lr-source-picker>`
  )) as LyraSourcePicker;

  expect(el.selectedSourceIds).to.deep.equal(['a']);
  expect(
    el.shadowRoot!.querySelector('[part="summary"]')!.textContent
  ).to.include('1 of 2');

  const pending = oneEvent(el, 'lr-selection-change');
  el.shadowRoot!.querySelectorAll<HTMLElement>('[role="treeitem"]')[1]!.click();
  expect((await pending).detail.selectedSourceIds).to.deep.equal(['a', 'b']);

  const prunedPending = oneEvent(el, 'lr-selection-change');
  el.sources = [{ id: 'b', label: 'Beta' }];
  expect((await prunedPending).detail.selectedSourceIds).to.deep.equal(['b']);
  expect(el.selectedSourceIds).to.deep.equal(['b']);
  expect(
    el.shadowRoot!.querySelector('[part="summary"]')!.textContent
  ).to.include('1 of 1');
});

it('keeps a normalized selection when a host rebinds the same stale source array', async () => {
  const el = (await fixture(html`<lr-source-picker></lr-source-picker>`)) as LyraSourcePicker;
  el.sources = [
    { id: 'a', label: 'Alpha' },
    { id: 'b', label: 'Beta' },
  ];
  const hostSelection = ['a', 'missing'];
  el.selectedSourceIds = hostSelection;
  await el.updateComplete;
  expect(el.selectedSourceIds).to.deep.equal(['a']);

  let changes = 0;
  el.addEventListener('lr-selection-change', () => changes++);
  el.selectedSourceIds = hostSelection;
  expect(el.isUpdatePending).to.equal(false);
  expect(el.selectedSourceIds).to.deep.equal(['a']);
  expect(changes).to.equal(0);

  el.sources = [{ id: 'b', label: 'Beta' }];
  await el.updateComplete;
  expect(changes).to.equal(1);
  expect(el.selectedSourceIds).to.deep.equal([]);

  el.selectedSourceIds = ['b'];
  await el.updateComplete;
  expect(el.selectedSourceIds).to.deep.equal(['b']);
});
