import { expectLocaleFallback } from '../../../../test/expected-locale-fallbacks.js';
import { fixture, expect, html, oneEvent } from '@open-wc/testing';
import { focusByKeyboard } from '../../../../test/wtr-focus.js';
import '../../lr-source-picker.js';
import type { LyraSourcePicker } from '../../lr-source-picker.js';
import { selectAllCheckbox, checkboxControl, sources } from '../../../../test/source-picker-fixtures.js';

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

it('keyboard: Space toggles the focused row, ArrowDown moves focus, ArrowRight expands a folder', async () => {
  const el = (await fixture(
    html`<lr-source-picker></lr-source-picker>`
  )) as LyraSourcePicker;
  el.sources = sources;
  await el.updateComplete;
  const tree = el.shadowRoot!.querySelector('[part="tree"]')!;
  tree.dispatchEvent(
    new KeyboardEvent('keydown', {
      key: 'ArrowRight',
      bubbles: true,
      cancelable: true,
    })
  );
  await el.updateComplete;
  // folder1 expanded: folder1 + its 2 children (doc1, doc2) + doc3 = 4. This matches the `sources`
  // fixture and the tri-state/folder-toggle tests, which also treat both children as visible.
  expect(el.shadowRoot!.querySelectorAll('[role="treeitem"]').length).to.equal(
    4
  );

  const listener = oneEvent(el, 'lr-selection-change');
  tree.dispatchEvent(
    new KeyboardEvent('keydown', { key: ' ', bubbles: true, cancelable: true })
  );
  const event = await listener;
  expect([...event.detail.selectedSourceIds].sort()).to.deep.equal([
    'doc1',
    'doc2',
  ]);
});

it('commits one source selection per Space or Enter press', async () => {
  const el = await fixture<LyraSourcePicker>(html`
    <lr-source-picker .sources=${[{ id: 'leaf', label: 'Leaf' }]}></lr-source-picker>
  `);
  const leaf = el.shadowRoot!.querySelector('[role="treeitem"]')!;
  const selected: string[][] = [];
  el.addEventListener('lr-selection-change', event => {
    el.selectedSourceIds = [...event.detail.selectedSourceIds];
    selected.push([...el.selectedSourceIds]);
  });
  for (const key of [' ', 'Enter']) {
    for (const repeat of [false, true, true]) {
      const press = new KeyboardEvent('keydown', { key, repeat, bubbles: true, cancelable: true });
      leaf.dispatchEvent(press);
      expect(press.defaultPrevented).to.equal(true);
    }
  }
  expect(selected).to.deep.equal([['leaf'], []]);
});

it('keyboard: the shared select-all checkbox toggles with Space and leaves Enter to the form', async () => {
  const el = (await fixture(
    html`<lr-source-picker></lr-source-picker>`
  )) as LyraSourcePicker;
  el.sources = sources;
  await el.updateComplete;
  const selectAll = selectAllCheckbox(el);
  await selectAll.updateComplete;
  const control = checkboxControl(selectAll);

  const selectListener = oneEvent(el, 'lr-selection-change');
  const space = new KeyboardEvent('keydown', {
    key: ' ',
    bubbles: true,
    cancelable: true,
  });
  control.dispatchEvent(space);
  const selected = await selectListener;
  expect([...selected.detail.selectedSourceIds].sort()).to.deep.equal([
    'doc1',
    'doc2',
    'doc3',
  ]);
  expect(space.defaultPrevented).to.be.true; // Space must not scroll

  el.selectedSourceIds = ['doc1', 'doc2', 'doc3'];
  await el.updateComplete;
  let enterChanges = 0;
  el.addEventListener('lr-selection-change', () => enterChanges++);
  control.dispatchEvent(
    new KeyboardEvent('keydown', {
      key: 'Enter',
      bubbles: true,
      cancelable: true,
    })
  );
  await el.updateComplete;
  expect(enterChanges).to.equal(0);

  const deselectListener = oneEvent(el, 'lr-selection-change');
  control.dispatchEvent(
    new KeyboardEvent('keydown', {
      key: ' ',
      bubbles: true,
      cancelable: true,
    })
  );
  const deselected = await deselectListener;
  expect(deselected.detail.selectedSourceIds).to.deep.equal([]);
});

it('keyboard: ArrowDown/ArrowUp move the active row and DOM focus between top-level entries', async () => {
  const el = (await fixture(
    html`<lr-source-picker></lr-source-picker>`
  )) as LyraSourcePicker;
  el.sources = sources;
  await el.updateComplete;
  const tree = el.shadowRoot!.querySelector('[part="tree"]')!;

  tree.dispatchEvent(
    new KeyboardEvent('keydown', {
      key: 'ArrowDown',
      bubbles: true,
      cancelable: true,
    })
  );
  await el.updateComplete;
  let items = el.shadowRoot!.querySelectorAll('[role="treeitem"]');
  expect(items[1]!.getAttribute('tabindex')).to.equal('0');
  expect(items[0]!.getAttribute('tabindex')).to.equal('-1');
  expect(el.shadowRoot!.activeElement === items[1]).to.equal(true);

  tree.dispatchEvent(
    new KeyboardEvent('keydown', {
      key: 'ArrowUp',
      bubbles: true,
      cancelable: true,
    })
  );
  await el.updateComplete;
  items = el.shadowRoot!.querySelectorAll('[role="treeitem"]');
  expect(items[0]!.getAttribute('tabindex')).to.equal('0');
  expect(el.shadowRoot!.activeElement === items[0]).to.equal(true);
});

it('keeps an in-flight keyboard focus target by id when sources reorder before the update', async () => {
  const el = (await fixture(
    html`<lr-source-picker
      .sources=${[
        { id: 'a', label: 'Alpha' },
        { id: 'b', label: 'Beta' },
        { id: 'c', label: 'Gamma' },
      ]}
    ></lr-source-picker>`
  )) as LyraSourcePicker;
  const tree = el.shadowRoot!.querySelector('[part="tree"]')!;

  tree.dispatchEvent(
    new KeyboardEvent('keydown', {
      key: 'ArrowDown',
      bubbles: true,
      cancelable: true,
    })
  );
  el.sources = [
    { id: 'c', label: 'Gamma' },
    { id: 'a', label: 'Alpha' },
    { id: 'b', label: 'Beta' },
  ];
  await el.updateComplete;
  await new Promise<void>((resolve) => requestAnimationFrame(() => resolve()));

  expect(el.shadowRoot!.activeElement?.textContent).to.include('Beta');
  expect(
    el.shadowRoot!.querySelectorAll('[role="treeitem"][tabindex="0"]')
  ).to.have.length(1);
  expect(
    el.shadowRoot!.querySelector('[role="treeitem"][tabindex="0"]')?.textContent
  ).to.include('Beta');
});

for (const retirement of ['newer key press', 'removed target', 'disconnect'] as const) {
  it(`drops an in-flight keyboard focus move superseded by a ${retirement}`, async () => {
    const el = await fixture<LyraSourcePicker>(html`<lr-source-picker .sources=${[
      { id: 'a', label: 'Alpha' }, { id: 'b', label: 'Beta' }, { id: 'c', label: 'Gamma' },
    ]}></lr-source-picker>`);
    const parent = el.parentNode!;
    const tree = el.shadowRoot!.querySelector('[part="tree"]')!;
    const press = (key: string) => tree.dispatchEvent(new KeyboardEvent('keydown', { key, bubbles: true, cancelable: true }));
    press('ArrowDown');
    if (retirement === 'newer key press') press('ArrowDown');
    else if (retirement === 'removed target') el.sources = [{ id: 'a', label: 'Alpha' }, { id: 'c', label: 'Gamma' }];
    else el.remove();
    await el.updateComplete;
    await new Promise<void>((resolve) => requestAnimationFrame(() => resolve()));
    const focused = el.shadowRoot!.activeElement?.textContent ?? '';
    if (retirement === 'newer key press') expect(focused).to.include('Gamma');
    else expect(el.shadowRoot!.activeElement === null).to.equal(true);
    if (retirement === 'disconnect') parent.appendChild(el);
  });
}

it('keyboard: Home/End jump the active row to the first/last visible entry', async () => {
  const el = (await fixture(
    html`<lr-source-picker></lr-source-picker>`
  )) as LyraSourcePicker;
  el.sources = sources;
  await el.updateComplete;
  const tree = el.shadowRoot!.querySelector('[part="tree"]')!;

  tree.dispatchEvent(
    new KeyboardEvent('keydown', {
      key: 'ArrowRight',
      bubbles: true,
      cancelable: true,
    })
  ); // expand folder1
  await el.updateComplete;
  expect(el.shadowRoot!.querySelectorAll('[role="treeitem"]').length).to.equal(
    4
  );

  tree.dispatchEvent(
    new KeyboardEvent('keydown', {
      key: 'End',
      bubbles: true,
      cancelable: true,
    })
  );
  await el.updateComplete;
  let items = el.shadowRoot!.querySelectorAll('[role="treeitem"]');
  expect(items[3]!.getAttribute('tabindex')).to.equal('0'); // doc3, the last visible row
  expect(el.shadowRoot!.activeElement === items[3]).to.equal(true);

  tree.dispatchEvent(
    new KeyboardEvent('keydown', {
      key: 'Home',
      bubbles: true,
      cancelable: true,
    })
  );
  await el.updateComplete;
  items = el.shadowRoot!.querySelectorAll('[role="treeitem"]');
  expect(items[0]!.getAttribute('tabindex')).to.equal('0'); // folder1, the first visible row
  expect(el.shadowRoot!.activeElement === items[0]).to.equal(true);
});

it('keyboard: ArrowRight on an already-expanded, focused folder moves focus into its first child', async () => {
  const el = (await fixture(
    html`<lr-source-picker></lr-source-picker>`
  )) as LyraSourcePicker;
  el.sources = sources;
  await el.updateComplete;
  const tree = el.shadowRoot!.querySelector('[part="tree"]')!;

  tree.dispatchEvent(
    new KeyboardEvent('keydown', {
      key: 'ArrowRight',
      bubbles: true,
      cancelable: true,
    })
  ); // expand
  await el.updateComplete;
  tree.dispatchEvent(
    new KeyboardEvent('keydown', {
      key: 'ArrowRight',
      bubbles: true,
      cancelable: true,
    })
  ); // move into child
  await el.updateComplete;

  const items = el.shadowRoot!.querySelectorAll('[role="treeitem"]');
  expect(items.length).to.equal(4);
  expect(items[1]!.getAttribute('tabindex')).to.equal('0'); // doc1, folder1's first child
  expect(el.shadowRoot!.activeElement === items[1]).to.equal(true);
});

it('keyboard: ArrowLeft collapses an expanded, focused folder', async () => {
  const el = (await fixture(
    html`<lr-source-picker></lr-source-picker>`
  )) as LyraSourcePicker;
  el.sources = sources;
  await el.updateComplete;
  const tree = el.shadowRoot!.querySelector('[part="tree"]')!;

  tree.dispatchEvent(
    new KeyboardEvent('keydown', {
      key: 'ArrowRight',
      bubbles: true,
      cancelable: true,
    })
  ); // expand
  await el.updateComplete;
  expect(el.shadowRoot!.querySelectorAll('[role="treeitem"]').length).to.equal(
    4
  );

  const reserved = new KeyboardEvent('keydown', {
    key: 'ArrowLeft', altKey: true, bubbles: true, cancelable: true,
  });
  tree.dispatchEvent(reserved);
  await el.updateComplete;
  expect(reserved.defaultPrevented).to.equal(false);
  expect(tree.querySelector('[role="treeitem"]')!.getAttribute('aria-expanded')).to.equal('true');

  tree.dispatchEvent(
    new KeyboardEvent('keydown', {
      key: 'ArrowLeft',
      bubbles: true,
      cancelable: true,
    })
  ); // collapse
  await el.updateComplete;
  const items = el.shadowRoot!.querySelectorAll('[role="treeitem"]');
  expect(items.length).to.equal(2);
  expect(items[0]!.getAttribute('aria-expanded')).to.equal('false');
});

it('keyboard: ArrowLeft on a focused leaf walks focus back to its ancestor folder', async () => {
  const el = (await fixture(
    html`<lr-source-picker></lr-source-picker>`
  )) as LyraSourcePicker;
  el.sources = sources;
  await el.updateComplete;
  const tree = el.shadowRoot!.querySelector('[part="tree"]')!;

  tree.dispatchEvent(
    new KeyboardEvent('keydown', {
      key: 'ArrowRight',
      bubbles: true,
      cancelable: true,
    })
  ); // expand folder1
  await el.updateComplete;
  tree.dispatchEvent(
    new KeyboardEvent('keydown', {
      key: 'ArrowDown',
      bubbles: true,
      cancelable: true,
    })
  ); // focus doc1
  await el.updateComplete;
  let items = el.shadowRoot!.querySelectorAll('[role="treeitem"]');
  expect(items[1]!.getAttribute('tabindex')).to.equal('0'); // sanity: doc1 is focused, has no children

  tree.dispatchEvent(
    new KeyboardEvent('keydown', {
      key: 'ArrowLeft',
      bubbles: true,
      cancelable: true,
    })
  );
  await el.updateComplete;
  items = el.shadowRoot!.querySelectorAll('[role="treeitem"]');
  expect(items[0]!.getAttribute('tabindex')).to.equal('0'); // back to folder1
  expect(el.shadowRoot!.activeElement === items[0]).to.equal(true);
});

it('keyboard: Enter on the focused tree row toggles it, same as Space', async () => {
  const el = (await fixture(
    html`<lr-source-picker></lr-source-picker>`
  )) as LyraSourcePicker;
  el.sources = sources;
  await el.updateComplete;
  const tree = el.shadowRoot!.querySelector('[part="tree"]')!;
  const listener = oneEvent(el, 'lr-selection-change');
  tree.dispatchEvent(
    new KeyboardEvent('keydown', {
      key: 'Enter',
      bubbles: true,
      cancelable: true,
    })
  );
  const event = await listener;
  expect([...event.detail.selectedSourceIds].sort()).to.deep.equal([
    'doc1',
    'doc2',
  ]);
});

it('keyboard: under dir="rtl", ArrowLeft expands and ArrowRight collapses (expand/collapse keys swap)', async () => {
  const el = (await fixture(
    html`<lr-source-picker dir="rtl"></lr-source-picker>`
  )) as LyraSourcePicker;
  el.sources = sources;
  await el.updateComplete;
  const tree = el.shadowRoot!.querySelector('[part="tree"]')!;

  tree.dispatchEvent(
    new KeyboardEvent('keydown', {
      key: 'ArrowLeft',
      bubbles: true,
      cancelable: true,
    })
  );
  await el.updateComplete;
  expect(el.shadowRoot!.querySelectorAll('[role="treeitem"]').length).to.equal(
    4
  );

  tree.dispatchEvent(
    new KeyboardEvent('keydown', {
      key: 'ArrowRight',
      bubbles: true,
      cancelable: true,
    })
  );
  await el.updateComplete;
  expect(el.shadowRoot!.querySelectorAll('[role="treeitem"]').length).to.equal(
    2
  );
});

it('keyboard: an unrecognized key is a no-op', async () => {
  const el = (await fixture(
    html`<lr-source-picker></lr-source-picker>`
  )) as LyraSourcePicker;
  el.sources = sources;
  await el.updateComplete;
  const tree = el.shadowRoot!.querySelector('[part="tree"]')!;
  let fired = false;
  el.addEventListener('lr-selection-change', () => {
    fired = true;
  });

  tree.dispatchEvent(
    new KeyboardEvent('keydown', { key: 'a', bubbles: true, cancelable: true })
  );
  await el.updateComplete;
  expect(fired).to.be.false;
  expect(
    el
      .shadowRoot!.querySelectorAll('[role="treeitem"]')[0]!
      .getAttribute('tabindex')
  ).to.equal('0');
});

it('focusing a row directly (e.g. via Tab) moves the active/tabindex row to it', async () => {
  const el = (await fixture(
    html`<lr-source-picker></lr-source-picker>`
  )) as LyraSourcePicker;
  el.sources = sources;
  await el.updateComplete;
  const items = el.shadowRoot!.querySelectorAll('[role="treeitem"]');
  expect(items[0]!.getAttribute('tabindex')).to.equal('0');

  (items[1] as HTMLElement).focus();
  await el.updateComplete;
  const updated = el.shadowRoot!.querySelectorAll('[role="treeitem"]');
  expect(updated[1]!.getAttribute('tabindex')).to.equal('0');
  expect(updated[0]!.getAttribute('tabindex')).to.equal('-1');
});

it('moves real DOM focus to the closest survivor when the focused source is removed', async () => {
  const el = (await fixture(
    html`<lr-source-picker
      .sources=${[
        { id: 'a', label: 'Alpha' },
        { id: 'b', label: 'Beta' },
        { id: 'c', label: 'Gamma' },
      ]}
    ></lr-source-picker>`
  )) as LyraSourcePicker;
  const rows =
    el.shadowRoot!.querySelectorAll<HTMLElement>('[role="treeitem"]');
  rows[1]!.focus();
  expect(el.shadowRoot!.activeElement?.textContent).to.include('Beta');

  el.sources = [
    { id: 'a', label: 'Alpha' },
    { id: 'c', label: 'Gamma' },
  ];
  await el.updateComplete;
  await new Promise<void>((resolve) => requestAnimationFrame(() => resolve()));

  expect(el.shadowRoot!.activeElement?.getAttribute('role')).to.equal(
    'treeitem'
  );
  expect(el.shadowRoot!.activeElement?.textContent).to.include('Gamma');
  expect(
    el.shadowRoot!.querySelectorAll('[role="treeitem"][tabindex="0"]')
  ).to.have.length(1);
});

it('moves real DOM focus to a stable base when the focused source is removed with the whole tree', async () => {
  const el = (await fixture(
    html`<lr-source-picker
      .sources=${[{ id: 'only', label: 'Only source' }]}
    ></lr-source-picker>`
  )) as LyraSourcePicker;
  el.shadowRoot!.querySelector<HTMLElement>('[role="treeitem"]')!.focus();

  el.sources = [];
  await el.updateComplete;
  await new Promise<void>((resolve) => requestAnimationFrame(() => resolve()));

  expect(el.shadowRoot!.activeElement?.getAttribute('part')).to.equal('base');
  expect(
    (el.shadowRoot!.activeElement as HTMLElement | null)?.tabIndex
  ).to.equal(-1);
});

it('moves real DOM focus to the visible survivor when filtering removes the focused source', async () => {
  const el = (await fixture(
    html`<lr-source-picker
      .sources=${[
        { id: 'a', label: 'Alpha' },
        { id: 'b', label: 'Beta' },
        { id: 'c', label: 'Gamma' },
      ]}
    ></lr-source-picker>`
  )) as LyraSourcePicker;
  const rows =
    el.shadowRoot!.querySelectorAll<HTMLElement>('[role="treeitem"]');
  rows[1]!.focus();
  el.shadowRoot!.querySelector('lr-input')!.dispatchEvent(
    new CustomEvent('lr-input', {
      detail: { value: 'gamma' },
      bubbles: true,
      composed: true,
    })
  );
  await el.updateComplete;
  await new Promise<void>((resolve) => requestAnimationFrame(() => resolve()));

  expect(el.shadowRoot!.activeElement?.getAttribute('role')).to.equal(
    'treeitem'
  );
  expect(el.shadowRoot!.activeElement?.textContent).to.include('Gamma');
  expect(
    el.shadowRoot!.querySelectorAll('[role="treeitem"][tabindex="0"]')
  ).to.have.length(1);
});

it('keyboard: a non-activation key on the select-all checkbox is a no-op', async () => {
  const el = (await fixture(
    html`<lr-source-picker></lr-source-picker>`
  )) as LyraSourcePicker;
  el.sources = sources;
  await el.updateComplete;
  const selectAll = selectAllCheckbox(el);
  await selectAll.updateComplete;
  let fired = false;
  el.addEventListener('lr-selection-change', () => {
    fired = true;
  });
  const tab = new KeyboardEvent('keydown', {
    key: 'Tab',
    bubbles: true,
    cancelable: true,
  });
  checkboxControl(selectAll).dispatchEvent(tab);
  await el.updateComplete;
  expect(fired).to.be.false;
  expect(tab.defaultPrevented).to.be.false;
});

it('returns focus to the search control when filtering removes every focused row', async () => {
  const el = await fixture<LyraSourcePicker>(html`
    <lr-source-picker .sources=${sources}></lr-source-picker>
  `);
  el.shadowRoot!.querySelector<HTMLElement>('[role="treeitem"]')!.focus();
  el.shadowRoot!.querySelector('lr-input')!.dispatchEvent(
    new CustomEvent('lr-input', {
      detail: { value: 'no matching source' },
      bubbles: true,
      composed: true,
    })
  );
  await el.updateComplete;

  expect(el.shadowRoot!.querySelectorAll('[role="treeitem"]')).to.have.length(
    0
  );
  expect(el.shadowRoot!.activeElement?.getAttribute('part')).to.include(
    'search'
  );
});

it('cancels pending keyboard focus movement across a same-turn disconnect and reconnect', async () => {
  const wrapper = await fixture<HTMLDivElement>(html`
    <div>
      <button id="outside" type="button">Outside</button>
      <lr-source-picker .sources=${sources}></lr-source-picker>
    </div>
  `);
  const outside = wrapper.querySelector<HTMLButtonElement>('#outside')!;
  const el = wrapper.querySelector<LyraSourcePicker>('lr-source-picker')!;
  const firstRow = el.shadowRoot!.querySelector<HTMLElement>('[part~="item"]')!;
  await focusByKeyboard(firstRow);

  firstRow.dispatchEvent(new KeyboardEvent('keydown', { key: 'ArrowDown', bubbles: true, cancelable: true }));
  el.remove();
  wrapper.append(el);
  outside.focus();
  await el.updateComplete;
  await Promise.resolve();

  expect(document.activeElement === outside).to.equal(true);
  expect(el.shadowRoot!.activeElement === null).to.equal(true);
});

it('keeps one tab stop when another locale filters out the active row', async () => {
  const el = await fixture<LyraSourcePicker>(html`<lr-source-picker locale="en" .sources=${[
    { id: 'dotless', label: 'I' }, { id: 'dotted', label: 'i' },
  ]}></lr-source-picker>`);
  (el as unknown as { query: string }).query = 'i';
  await el.updateComplete;
  const stops = () => [...el.shadowRoot!.querySelectorAll<HTMLElement>('[role="treeitem"]')].map((row) => row.tabIndex);
  expect(stops()).to.deep.equal([0, -1]);
  el.locale = 'tr';
  await el.updateComplete;
  expect(stops()).to.deep.equal([0]);
});
