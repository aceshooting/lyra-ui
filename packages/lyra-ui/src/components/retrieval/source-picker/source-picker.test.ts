import { setForcedColors, setReducedMotion } from '../../../../test/wtr-media.js';
import { resolvedInShadow } from '../../../../test/shadow-style.js';
import { expectLocaleFallback } from '../../../../test/expected-locale-fallbacks.js';
import { fixture, expect, html, oneEvent, waitUntil } from '@open-wc/testing';
import { sendKeys } from '@web/test-runner-commands';
import { resetMouse, sendMouse } from '../../../../test/wtr-mouse.js';
import '../../lr-source-picker.js';
import type { LyraSourcePicker, LyraSourceEntry } from '../../lr-source-picker.js';
import { ANNOUNCEMENT_SINK_ATTRIBUTE } from '../../../internal/announcer.js';
import { type CheckboxElement, selectAllCheckbox, checkboxControl, sources } from '../../../../test/source-picker-fixtures.js';

const checkboxBox = (checkbox: CheckboxElement): HTMLElement =>
  checkbox.shadowRoot!.querySelector<HTMLElement>('[part~="box"]')!;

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
it('defaults to empty sources/selectedSourceIds, withoutSelectAll=false, withoutSearch=false, omitted label', async () => {
  const el = (await fixture(
    html`<lr-source-picker></lr-source-picker>`
  )) as LyraSourcePicker;
  expect(el.sources).to.deep.equal([]);
  expect(el.selectedSourceIds).to.deep.equal([]);
  expect(el.withoutSelectAll).to.be.false;
  expect(el.withoutSearch).to.be.false;
  expect(el.label).to.equal(undefined);
});

it('renders a role="tree" with one treeitem per visible entry (top-level collapsed by default)', async () => {
  const el = (await fixture(
    html`<lr-source-picker></lr-source-picker>`
  )) as LyraSourcePicker;
  el.sources = sources;
  await el.updateComplete;
  const items = el.shadowRoot!.querySelectorAll('[role="treeitem"]');
  expect(items.length).to.equal(2); // folder1 (collapsed) + doc3
  expect(
    el
      .shadowRoot!.querySelector('[part="tree"]')!
      .getAttribute('aria-multiselectable')
  ).to.equal('true');
});

it('does not derive a file badge token from group labels', async () => {
  const el = await fixture<LyraSourcePicker>(html`
    <lr-source-picker .sources=${[
      { id: 'folder', label: 'docs.python.org', children: [{ id: 'leaf', label: 'report.pdf' }] },
    ] as LyraSourceEntry[]}></lr-source-picker>
  `);
  const icons = [...el.shadowRoot!.querySelectorAll('lr-file-icon')] as HTMLElement[];
  expect(icons).to.have.length(1);
  const groupIcon = icons[0]!;
  expect(groupIcon.shadowRoot!.querySelector('.token') === null).to.be.true;

  (el.shadowRoot!.querySelector('[part="disclosure"]') as HTMLElement).click();
  await el.updateComplete;
  await el.updateComplete;
  const leafIcon = [...el.shadowRoot!.querySelectorAll('lr-file-icon')]
    .find((icon) => icon !== groupIcon) as HTMLElement;
  expect(leafIcon).to.exist;
  expect(leafIcon.shadowRoot!.querySelector('.token')?.textContent).to.equal('PDF');
});

it('uses aria-checked as the sole false, true, and mixed treeitem selection state', async () => {
  const el = (await fixture(
    html`<lr-source-picker></lr-source-picker>`
  )) as LyraSourcePicker;
  el.sources = sources;
  el.selectedSourceIds = ['doc1'];
  await el.updateComplete;
  const folderRow = el.shadowRoot!.querySelector('[role="treeitem"]')!;
  expect(folderRow.getAttribute('aria-checked')).to.equal('mixed');
  expect(folderRow.getAttribute('aria-selected')).to.equal(null);

  el.selectedSourceIds = ['doc1', 'doc2'];
  await el.updateComplete;
  expect(
    el
      .shadowRoot!.querySelector('[role="treeitem"]')!
      .getAttribute('aria-checked')
  ).to.equal('true');
  expect(
    el
      .shadowRoot!.querySelector('[role="treeitem"]')!
      .getAttribute('aria-selected')
  ).to.equal(null);

  el.selectedSourceIds = [];
  await el.updateComplete;
  expect(
    el
      .shadowRoot!.querySelector('[role="treeitem"]')!
      .getAttribute('aria-checked')
  ).to.equal('false');
  expect(
    el
      .shadowRoot!.querySelector('[role="treeitem"]')!
      .getAttribute('aria-selected')
  ).to.equal(null);
});

it('toggling a folder selects/deselects all of its descendant leaves and emits lr-selection-change', async () => {
  const el = (await fixture(
    html`<lr-source-picker></lr-source-picker>`
  )) as LyraSourcePicker;
  el.sources = sources;
  await el.updateComplete;
  const folderRow = el.shadowRoot!.querySelector(
    '[role="treeitem"]'
  ) as HTMLElement;
  const listener = oneEvent(el, 'lr-selection-change');
  folderRow.click();
  const event = await listener;
  expect([...event.detail.selectedSourceIds].sort()).to.deep.equal([
    'doc1',
    'doc2',
  ]);
  expect([...el.selectedSourceIds].sort()).to.deep.equal(['doc1', 'doc2']);
});

it('toggling select-all selects/deselects every leaf', async () => {
  const el = (await fixture(
    html`<lr-source-picker></lr-source-picker>`
  )) as LyraSourcePicker;
  el.sources = sources;
  await el.updateComplete;
  const selectAll = selectAllCheckbox(el);
  const listener = oneEvent(el, 'lr-selection-change');
  selectAll.click();
  const event = await listener;
  expect([...event.detail.selectedSourceIds].sort()).to.deep.equal([
    'doc1',
    'doc2',
    'doc3',
  ]);
  expect(
    el.shadowRoot!.querySelector('[part="summary"]')!.textContent
  ).to.include('3 of 3');
});

it('normalizes selected source ids once per render and once per select-all operation', async () => {
  const entries: LyraSourceEntry[] = Array.from(
    { length: 4 },
    (_unused, index) => ({
      id: `source-${index}`,
      label: `Source ${index}`,
    })
  );
  const el = await fixture<LyraSourcePicker>(html`
    <lr-source-picker
      .sources=${entries}
      .selectedSourceIds=${entries.map((entry) => entry.id)}
    ></lr-source-picker>
  `);
  const boundary = el as unknown as {
    normalizedSelectedSourceIds(): string[];
  };
  const original = boundary.normalizedSelectedSourceIds.bind(el);
  let calls = 0;
  Object.defineProperty(el, 'normalizedSelectedSourceIds', {
    configurable: true,
    value: () => {
      calls += 1;
      return original();
    },
  });

  el.requestUpdate();
  await el.updateComplete;
  expect(calls).to.equal(1);

  calls = 0;
  selectAllCheckbox(el).click();
  expect(calls).to.equal(1);
  await el.updateComplete;
});

it('search filters by label, auto-expanding and keeping visible any matching descendant', async () => {
  const el = (await fixture(
    html`<lr-source-picker></lr-source-picker>`
  )) as LyraSourcePicker;
  el.sources = sources;
  await el.updateComplete;
  const input = el.shadowRoot!.querySelector('[part="search"]')!;
  input.dispatchEvent(
    new CustomEvent('lr-input', { detail: { value: 'curie' }, bubbles: true })
  );
  await el.updateComplete;
  const labels = [...el.shadowRoot!.querySelectorAll('[part="label"]')].map(
    (l) => l.textContent
  );
  expect(labels).to.include('curie-bio.pdf');
  expect(labels).to.include('Research papers'); // ancestor stays visible
  expect(labels).to.not.include('nobel-list.csv');
  expect(labels).to.not.include('notes.txt');
});

it('shows noMatches when the filter empties the tree, and noData when sources itself is empty', async () => {
  const el = (await fixture(
    html`<lr-source-picker></lr-source-picker>`
  )) as LyraSourcePicker;
  el.sources = sources;
  await el.updateComplete;
  const input = el.shadowRoot!.querySelector('[part="search"]')!;
  input.dispatchEvent(
    new CustomEvent('lr-input', {
      detail: { value: 'zzz-no-match' },
      bubbles: true,
    })
  );
  await el.updateComplete;
  expect(
    el.shadowRoot!.querySelector('[part="empty"]')!.getAttribute('heading')
  ).to.equal('No matches');

  el.sources = [];
  await el.updateComplete;
  expect(el.shadowRoot!.querySelector('lr-empty')).to.exist;
});

it('keeps explicit-empty and dynamic host naming distinct from the source tree', async () => {
  const el = (await fixture(
    html`<lr-source-picker
      aria-label="Grounding sources"
      label="Sources"
    ></lr-source-picker>`
  )) as LyraSourcePicker;
  el.sources = sources;
  await el.updateComplete;
  expect(el.accessibleLabel).to.equal('Grounding sources');
  expect(el.getAttribute('aria-label')).to.equal('Grounding sources');
  const tree = el.shadowRoot!.querySelector('[role="tree"]')!;
  expect(tree.getAttribute('aria-label')).to.equal('Sources');

  el.setAttribute('aria-label', '');
  await el.updateComplete;
  expect(el.getAttribute('aria-label')).to.equal('');
  expect(tree.getAttribute('aria-label')).to.equal('Sources');

  el.setAttribute('aria-label', 'Revised sources');
  await el.updateComplete;
  expect(el.getAttribute('aria-label')).to.equal('Revised sources');
  expect(tree.getAttribute('aria-label')).to.equal('Sources');

  el.removeAttribute('aria-label');
  await el.updateComplete;
  expect(el.getAttribute('aria-label')).to.equal(null);
  expect(
    el.shadowRoot!.querySelector('[role="tree"]')!.getAttribute('aria-label')
  ).to.equal('Sources');
});

it('forwards a JS-only accessibleLabel override onto the internal tree', async () => {
  const el = (await fixture(
    html`<lr-source-picker></lr-source-picker>`
  )) as LyraSourcePicker;
  el.sources = sources;
  el.accessibleLabel = 'Grounding sources tree';
  await el.updateComplete;
  expect(el.hasAttribute('aria-label')).to.equal(false);
  expect(
    el.shadowRoot!.querySelector('[role="tree"]')!.getAttribute('aria-label')
  ).to.equal('Grounding sources tree');

  el.setAttribute('aria-label', 'Host name wins');
  await el.updateComplete;
  expect(
    el.shadowRoot!.querySelector('[role="tree"]')!.getAttribute('aria-label')
  ).to.not.equal('Grounding sources tree');
});

it('falls back to the localized tree name for an explicitly empty label', async () => {
  const el = (await fixture(
    html`<lr-source-picker></lr-source-picker>`
  )) as LyraSourcePicker;
  el.sources = sources;
  await el.updateComplete;
  const tree = () => el.shadowRoot!.querySelector('[role="tree"]')!;
  expect(el.label).to.equal(undefined);
  expect(tree().getAttribute('aria-label')).to.equal('Sources');

  el.label = '';
  await el.updateComplete;
  expect(tree().getAttribute('aria-label')).to.equal('Sources');

  el.label = undefined;
  await el.updateComplete;
  expect(tree().getAttribute('aria-label')).to.equal('Sources');
});

it('falls back to the localized tree name for an empty label when the host already has an aria-label', async () => {
  const el = (await fixture(
    html`<lr-source-picker aria-label="Grounding sources"></lr-source-picker>`
  )) as LyraSourcePicker;
  el.sources = sources;
  await el.updateComplete;
  const tree = () => el.shadowRoot!.querySelector('[role="tree"]')!;
  expect(el.label).to.equal(undefined);
  expect(tree().getAttribute('aria-label')).to.equal('Sources');

  el.label = '';
  await el.updateComplete;
  expect(tree().getAttribute('aria-label')).to.equal('Sources');

  el.label = undefined;
  await el.updateComplete;
  expect(tree().getAttribute('aria-label')).to.equal('Sources');
});

it('honors a .strings override for the select-all label and the empty/no-matches states', async () => {
  const el = (await fixture(
    html`<lr-source-picker></lr-source-picker>`
  )) as LyraSourcePicker;
  el.sources = sources;
  el.strings = {
    selectAllSources: 'Tout sélectionner',
    noMatches: 'Aucun résultat',
    noData: 'Aucune donnée',
  };
  await el.updateComplete;

  const selectAll = selectAllCheckbox(el);
  expect(selectAll.textContent).to.equal('Tout sélectionner');

  const input = el.shadowRoot!.querySelector('[part="search"]')!;
  input.dispatchEvent(
    new CustomEvent('lr-input', {
      detail: { value: 'zzz-no-match' },
      bubbles: true,
    })
  );
  await el.updateComplete;
  expect(el.shadowRoot!.querySelector('[part="empty"]')!.getAttribute('heading')).to.equal(
    'Aucun résultat'
  );

  el.sources = [];
  await el.updateComplete;
  const emptyHeading = el
    .shadowRoot!.querySelector('lr-empty')!
    .getAttribute('heading');
  expect(emptyHeading).to.equal('Aucune donnée');
});

it('delegates select-all interaction semantics to lr-checkbox and maps the component state tokens', async () => {
  const el = (await fixture(
    html`<lr-source-picker
      style="--lr-source-picker-mixed-bg: rgb(1, 2, 3); --lr-source-picker-checked-border-color: rgb(4, 5, 6)"
      .sources=${sources}
      .selectedSourceIds=${['doc1']}
    ></lr-source-picker>`
  )) as LyraSourcePicker;
  const checkbox = selectAllCheckbox(el);
  await checkbox.updateComplete;
  expect(checkbox.indeterminate).to.equal(true);
  expect(checkboxControl(checkbox).getAttribute('role')).to.equal('checkbox');
  expect(checkboxControl(checkbox).getAttribute('aria-checked')).to.equal(
    'mixed'
  );
  expect(getComputedStyle(checkboxBox(checkbox)).backgroundColor).to.equal(
    'rgb(1, 2, 3)'
  );
  expect(getComputedStyle(checkboxBox(checkbox)).borderColor).to.equal(
    'rgb(4, 5, 6)'
  );
});

it('is not FormAssociated -- no internals/checkValidity surface', async () => {
  const el = (await fixture(
    html`<lr-source-picker></lr-source-picker>`
  )) as LyraSourcePicker;
  expect((el as unknown as { checkValidity?: unknown }).checkValidity).to.equal(
    undefined
  );
});

it('is accessible with a mixed-selection tree', async () => {
  const el = (await fixture(
    html`<lr-source-picker></lr-source-picker>`
  )) as LyraSourcePicker;
  el.sources = sources;
  el.selectedSourceIds = ['doc1'];
  await el.updateComplete;
  await expect(el).to.be.accessible();
});

it('toggling a fully-selected folder deselects all of its descendant leaves', async () => {
  const el = (await fixture(
    html`<lr-source-picker></lr-source-picker>`
  )) as LyraSourcePicker;
  el.sources = sources;
  el.selectedSourceIds = ['doc1', 'doc2'];
  await el.updateComplete;
  const folderRow = el.shadowRoot!.querySelector(
    '[role="treeitem"]'
  ) as HTMLElement;
  expect(folderRow.getAttribute('aria-checked')).to.equal('true');
  const listener = oneEvent(el, 'lr-selection-change');
  folderRow.click();
  const event = await listener;
  expect(event.detail.selectedSourceIds).to.deep.equal([]);
  expect(el.selectedSourceIds).to.deep.equal([]);
});

it('withoutSearch omits the built-in filter input', async () => {
  const el = (await fixture(
    html`<lr-source-picker></lr-source-picker>`
  )) as LyraSourcePicker;
  el.withoutSearch = true;
  el.sources = sources;
  await el.updateComplete;
  expect(el.shadowRoot!.querySelectorAll('[part="search"]').length).to.equal(0);
});

it('without-search set as a plain HTML attribute (not a property binding) also omits the filter input', async () => {
  const el = (await fixture(
    html`<lr-source-picker without-search></lr-source-picker>`
  )) as LyraSourcePicker;
  expect(el.withoutSearch).to.be.true;
  el.sources = sources;
  await el.updateComplete;
  expect(el.shadowRoot!.querySelectorAll('[part="search"]').length).to.equal(0);
});

it('withoutSelectAll omits the select-all header row', async () => {
  const el = (await fixture(
    html`<lr-source-picker></lr-source-picker>`
  )) as LyraSourcePicker;
  el.withoutSelectAll = true;
  el.sources = sources;
  await el.updateComplete;
  expect(
    el.shadowRoot!.querySelectorAll('[part="select-all"]').length
  ).to.equal(0);
});

it('without-select-all set as a plain HTML attribute (not a property binding) also omits the select-all row', async () => {
  const el = (await fixture(
    html`<lr-source-picker without-select-all></lr-source-picker>`
  )) as LyraSourcePicker;
  expect(el.withoutSelectAll).to.be.true;
  el.sources = sources;
  await el.updateComplete;
  expect(
    el.shadowRoot!.querySelectorAll('[part="select-all"]').length
  ).to.equal(0);
});

describe('checked-state cssprop escape hatch', () => {
  async function picker(
    selectedSourceIds: string[],
    style = ''
  ): Promise<LyraSourcePicker> {
    const wrapper = (await fixture(
      html`<div style=${style}><lr-source-picker></lr-source-picker></div>`
    )) as HTMLElement;
    const el = wrapper.querySelector('lr-source-picker') as LyraSourcePicker;
    el.sources = sources;
    el.selectedSourceIds = selectedSourceIds;
    await el.updateComplete;
    await selectAllCheckbox(el).updateComplete;
    return el;
  }
  const selectAllControl = (el: LyraSourcePicker) =>
    checkboxControl(selectAllCheckbox(el));
  const selectAllBox = (el: LyraSourcePicker) =>
    checkboxBox(selectAllCheckbox(el));
  const folderCheckbox = (el: LyraSourcePicker) =>
    el.shadowRoot!.querySelector(
      '[role="treeitem"] [part="checkbox"]'
    ) as HTMLElement;

  it('--lr-source-picker-checked-bg recolors both the checked select-all pill and a fully-selected folder box', async () => {
    const el = await picker(
      ['doc1', 'doc2', 'doc3'],
      '--lr-source-picker-checked-bg: rgb(0, 51, 102)'
    );
    expect(selectAllControl(el).getAttribute('aria-checked')).to.equal('true');
    expect(getComputedStyle(selectAllBox(el)).backgroundColor).to.equal(
      'rgb(0, 51, 102)'
    );
    expect(folderCheckbox(el).getAttribute('data-state')).to.equal('true');
    expect(getComputedStyle(folderCheckbox(el)).backgroundColor).to.equal(
      'rgb(0, 51, 102)'
    );
  });

  it('--lr-source-picker-checked-border-color recolors the checked border', async () => {
    const el = await picker(
      ['doc1', 'doc2', 'doc3'],
      '--lr-source-picker-checked-border-color: rgb(0, 51, 102)'
    );
    expect(getComputedStyle(selectAllBox(el)).borderTopColor).to.equal(
      'rgb(0, 51, 102)'
    );
    expect(getComputedStyle(folderCheckbox(el)).borderTopColor).to.equal(
      'rgb(0, 51, 102)'
    );
  });

  it('--lr-source-picker-mixed-bg recolors a partially-selected folder box', async () => {
    const el = await picker(
      ['doc1'],
      '--lr-source-picker-mixed-bg: rgb(0, 51, 102)'
    );
    expect(folderCheckbox(el).getAttribute('data-state')).to.equal('mixed');
    expect(getComputedStyle(folderCheckbox(el)).backgroundColor).to.equal(
      'rgb(0, 51, 102)'
    );
  });

  it('renders byte-identical to the pre-hatch tokens when unset', async () => {
    const allSel = await picker(['doc1', 'doc2', 'doc3']);
    expect(getComputedStyle(selectAllBox(allSel)).backgroundColor).to.equal(
      resolvedInShadow(
        allSel,
        'background: var(--lr-color-brand-quiet)',
        'background-color'
      )
    );
    expect(getComputedStyle(selectAllBox(allSel)).borderTopColor).to.equal(
      resolvedInShadow(
        allSel,
        'border-top-color: var(--lr-color-brand)',
        'border-top-color'
      )
    );
    expect(getComputedStyle(folderCheckbox(allSel)).backgroundColor).to.equal(
      resolvedInShadow(
        allSel,
        'background: var(--lr-color-brand)',
        'background-color'
      )
    );
    const mixed = await picker(['doc1']);
    expect(getComputedStyle(folderCheckbox(mixed)).backgroundColor).to.equal(
      resolvedInShadow(
        mixed,
        'background: color-mix(in srgb, var(--lr-color-brand) 50%, var(--lr-color-surface))',
        'background-color'
      )
    );
  });

  // A LIGHT checked background on purpose: the select-all pill carries its own label text in
  // `--lr-color-text`, which this hatch deliberately does not restyle, so the contrast floor there
  // is the consumer's to keep -- the same tradeoff every bg-only cssprop in the library carries.
  it('is accessible with the checked-state props themed', async () => {
    const el = await picker(
      ['doc1', 'doc2', 'doc3'],
      '--lr-source-picker-checked-bg: rgb(255, 243, 205); --lr-source-picker-checked-border-color: rgb(120, 80, 0)'
    );
    await expect(el).to.be.accessible();
  });
});

it('exposes tree levels and a separate pointer disclosure affordance for folders', async () => {
  const el = (await fixture(
    html`<lr-source-picker .sources=${sources}></lr-source-picker>`
  )) as LyraSourcePicker;
  const folder = el.shadowRoot!.querySelector('[role="treeitem"]')!;
  expect(folder.getAttribute('aria-level')).to.equal('1');
  const disclosure = folder.querySelector('[part="disclosure"]') as HTMLElement;
  expect(disclosure.tagName).to.equal('SPAN');
  expect(disclosure.getAttribute('role')).to.equal(null);
  expect(disclosure.getAttribute('aria-hidden')).to.equal('true');
  expect(getComputedStyle(disclosure).minInlineSize).to.equal('36px');
  expect(getComputedStyle(disclosure).minBlockSize).to.equal('36px');
  disclosure.click();
  await el.updateComplete;
  expect(el.shadowRoot!.querySelectorAll('[role="treeitem"]').length).to.equal(
    4
  );
  expect(
    el
      .shadowRoot!.querySelectorAll('[role="treeitem"]')[1]!
      .getAttribute('aria-level')
  ).to.equal('2');
});

it('case-folds source search with the effective locale', async () => {
  const el = (await fixture(
    html`<lr-source-picker
      lang="tr"
      .sources=${[{ id: 'i', label: 'İzmir' }]}
    ></lr-source-picker>`
  )) as LyraSourcePicker;
  const input = el.shadowRoot!.querySelector('lr-input') as HTMLElement & {
    value: string;
  };
  input.dispatchEvent(
    new CustomEvent('lr-input', {
      detail: { value: 'iz' },
      bubbles: true,
      composed: true,
    })
  );
  await el.updateComplete;
  expect(el.shadowRoot!.querySelectorAll('[role="treeitem"]').length).to.equal(
    1
  );
});

it('suppresses the raw child input event after consuming it', async () => {
  const el = (await fixture(
    html`<lr-source-picker .sources=${sources}></lr-source-picker>`
  )) as LyraSourcePicker;
  let leaked = 0;
  el.addEventListener('lr-input', () => leaked++);
  el.shadowRoot!.querySelector('lr-input')!.dispatchEvent(
    new CustomEvent('lr-input', {
      detail: { value: 'paper' },
      bubbles: true,
      composed: true,
    })
  );
  await el.updateComplete;
  expect(leaked).to.equal(0);
});

it('formats the selection summary counts with the effective locale', async () => {
  const el = (await fixture(
    html`<lr-source-picker
      lang="ar-u-nu-arab"
      .sources=${sources}
    ></lr-source-picker>`
  )) as LyraSourcePicker;
  expect(
    el.shadowRoot!.querySelector('[part="summary"]')!.textContent
  ).to.contain('٠');
  expect(
    el.shadowRoot!.querySelector('[part="summary"]')!.textContent
  ).to.contain('٣');
});

it('announces post-mount no-match transitions only through the light-DOM sink', async () => {
  const el = (await fixture(
    html`<lr-source-picker .sources=${sources} .strings=${{ sourcePickerMatches: { one: 'Found {count} matching source', other: 'Found {count} matching sources' } }}></lr-source-picker>`
  )) as LyraSourcePicker;
  const sink = document.querySelector<HTMLElement>(
    `[${ANNOUNCEMENT_SINK_ATTRIBUTE}="polite"]`
  )!;
  const before = sink.children.length;
  const search = el.shadowRoot!.querySelector('[part="search"]')!;

  search.dispatchEvent(
    new CustomEvent('lr-input', {
      detail: { value: 'no-such-source' },
      bubbles: true,
      composed: true,
    })
  );
  await el.updateComplete;
  await waitUntil(() => sink.children.length > before);
  expect(sink.lastElementChild?.textContent).to.equal('No matches');
  expect(el.shadowRoot!.querySelector('[part="empty"]')?.getAttribute('role')).to.equal(null);
  search.dispatchEvent(
    new CustomEvent('lr-input', {
      detail: { value: 'curie' },
      bubbles: true,
      composed: true,
    })
  );
  await el.updateComplete;
  await waitUntil(() => (sink.lastElementChild?.textContent ?? '').startsWith('Found '));
  expect(sink.lastElementChild?.textContent).to.match(/^Found \d+ matching source(?:s)?$/);
  expect(el.shadowRoot!.querySelector('[part="empty"]') === null).to.equal(true);

  search.dispatchEvent(
    new CustomEvent('lr-input', {
      detail: { value: '' },
      bubbles: true,
      composed: true,
    })
  );
  await el.updateComplete;
  expect(sink.children.length).to.equal(before + 2);
  expect(
    el.shadowRoot!.querySelectorAll('[role="status"], [role="alert"]').length
  ).to.equal(0);
});

describe('depth indent', () => {
  const deep: LyraSourceEntry[] = [
    {
      id: 'l0',
      label: 'Level 0',
      children: [
        {
          id: 'l1',
          label: 'Level 1',
          children: [{ id: 'l2', label: 'Level 2', mimeType: 'text/plain' }],
        },
      ],
    },
  ];

  async function expandedDeepPicker(): Promise<LyraSourcePicker> {
    const el = (await fixture(
      html`<lr-source-picker></lr-source-picker>`
    )) as LyraSourcePicker;
    el.sources = deep;
    await el.updateComplete;
    // Filtering auto-expands every folder, which is the cheapest way to render all three levels
    // without driving two disclosure clicks.
    el.shadowRoot!.querySelector('[part="search"]')!.dispatchEvent(
      new CustomEvent('lr-input', {
        detail: { value: 'Level' },
        bubbles: true,
        composed: true,
      })
    );
    await el.updateComplete;
    return el;
  }

  function rows(el: LyraSourcePicker): HTMLElement[] {
    return Array.from(
      el.shadowRoot!.querySelectorAll<HTMLElement>('[part="item"]')
    );
  }

  it('drives the per-level indent from a retheme-able token instead of a hardcoded literal', async () => {
    const el = await expandedDeepPicker();
    expect(rows(el).length).to.equal(3);
    const before = rows(el).map((row) =>
      Number.parseFloat(getComputedStyle(row).paddingInlineStart)
    );
    expect(
      before[1]! - before[0]!,
      'one indent step per level'
    ).to.be.greaterThan(0);
    expect(before[2]! - before[1]!, 'and the step is uniform').to.be.closeTo(
      before[1]! - before[0]!,
      0.5
    );

    el.style.setProperty('--lr-source-picker-indent-size', '3rem');
    await el.updateComplete;
    const after = rows(el).map((row) =>
      Number.parseFloat(getComputedStyle(row).paddingInlineStart)
    );
    expect(
      after[1]! - after[0]!,
      'the override reaches the rendered indent'
    ).to.be.closeTo(48, 0.5);
    expect(after[2]! - after[1]!).to.be.closeTo(48, 0.5);
  });

  it('caps runaway nesting so a deep tree cannot push its labels out of view', async () => {
    const el = await expandedDeepPicker();
    // 8rem = 128px is the shared cap; a 20rem step would otherwise indent level 1 by 320px.
    el.style.setProperty('--lr-source-picker-indent-size', '20rem');
    await el.updateComplete;
    const padding = rows(el).map((row) =>
      Number.parseFloat(getComputedStyle(row).paddingInlineStart)
    );
    const base = padding[0]!;
    for (const value of padding) {
      expect(value - base, 'no row indents past the cap').to.be.at.most(128.5);
    }
    expect(
      padding[1]! - base,
      'and the cap is what actually bit'
    ).to.be.closeTo(128, 0.5);
  });
});

it('collapses an expanded folder from its pointer disclosure without toggling selection', async () => {
  const el = await fixture<LyraSourcePicker>(html`
    <lr-source-picker .sources=${sources}></lr-source-picker>
  `);
  const disclosure = () =>
    el.shadowRoot!.querySelector<HTMLElement>(
      '[role="treeitem"] [part="disclosure"]'
    )!;
  disclosure().click();
  await el.updateComplete;
  expect(el.shadowRoot!.querySelectorAll('[role="treeitem"]')).to.have.length(
    4
  );

  disclosure().click();
  await el.updateComplete;
  expect(el.shadowRoot!.querySelectorAll('[role="treeitem"]')).to.have.length(
    2
  );
  expect(el.selectedSourceIds).to.deep.equal([]);
});

describe('select-all checkbox containment', () => {
  const CHECKBOX_EVENTS = ['lr-checkbox-toggle-request', 'input', 'change', 'lr-input', 'lr-change'];

  function trackLeaks(el: HTMLElement): { leaked: string[]; stop: () => void } {
    const leaked: string[] = [];
    const onHost = (event: Event): void => {
      leaked.push(`host:${event.type}`);
    };
    const onDocument = (event: Event): void => {
      leaked.push(`document:${event.type}`);
    };
    for (const name of CHECKBOX_EVENTS) {
      el.addEventListener(name, onHost);
      document.addEventListener(name, onDocument);
    }
    return {
      leaked,
      stop: () => {
        for (const name of CHECKBOX_EVENTS) {
          el.removeEventListener(name, onHost);
          document.removeEventListener(name, onDocument);
        }
      },
    };
  }

  it('keeps the toggle proposal and its input/change aliases inside for native pointer and keyboard activation while lr-selection-change still reports', async () => {
    const el = await fixture<LyraSourcePicker>(
      html`<lr-source-picker .sources=${sources}></lr-source-picker>`
    );
    const selectAll = selectAllCheckbox(el);
    await selectAll.updateComplete;
    const proposals: CustomEvent<{ checked: boolean }>[] = [];
    const onProposal = (event: Event): void => {
      proposals.push(event as CustomEvent<{ checked: boolean }>);
    };
    const changes: string[][] = [];
    const onChange = (event: Event): void => {
      changes.push([
        ...(event as CustomEvent<{ selectedSourceIds: string[] }>).detail.selectedSourceIds,
      ]);
    };
    selectAll.addEventListener('lr-checkbox-toggle-request', onProposal);
    el.addEventListener('lr-selection-change', onChange);
    const { leaked, stop } = trackLeaks(el);
    try {
      await resetMouse();
      selectAll.scrollIntoView({ block: 'center', inline: 'center' });
      const rect = checkboxBox(selectAll).getBoundingClientRect();
      await sendMouse({
        type: 'click',
        position: [Math.round(rect.left + rect.width / 2), Math.round(rect.top + rect.height / 2)],
      });
      await waitUntil(() => changes.length === 1, 'native pointer activation did not select every source');
      await selectAll.updateComplete;

      selectAll.focus();
      await sendKeys({ press: 'Space' });
      await waitUntil(() => changes.length === 2, 'keyboard activation did not clear the selection');
    } finally {
      await resetMouse();
      stop();
      selectAll.removeEventListener('lr-checkbox-toggle-request', onProposal);
      el.removeEventListener('lr-selection-change', onChange);
    }

    expect(leaked).to.deep.equal([]);
    expect(proposals.map((event) => event.detail.checked)).to.deep.equal([true, false]);
    expect(
      proposals.map((event) => event.defaultPrevented),
      'containment never cancels the child proposal'
    ).to.deep.equal([false, false]);
    expect([...changes[0]!].sort()).to.deep.equal(['doc1', 'doc2', 'doc3']);
    expect(changes[1]).to.deep.equal([]);
  });

  it('keeps a checkbox-level veto authoritative while containing the proposal', async () => {
    const el = await fixture<LyraSourcePicker>(
      html`<lr-source-picker .sources=${sources}></lr-source-picker>`
    );
    const selectAll = selectAllCheckbox(el);
    await selectAll.updateComplete;
    const vetoes: boolean[] = [];
    const onProposal = (event: Event): void => {
      event.preventDefault();
      vetoes.push(event.defaultPrevented);
    };
    let changes = 0;
    const onChange = (): void => {
      changes += 1;
    };
    selectAll.addEventListener('lr-checkbox-toggle-request', onProposal);
    el.addEventListener('lr-selection-change', onChange);
    const { leaked, stop } = trackLeaks(el);
    try {
      selectAll.focus();
      await sendKeys({ press: 'Space' });
      await waitUntil(() => vetoes.length === 1, 'keyboard activation did not propose a toggle');
      await selectAll.updateComplete;
      await el.updateComplete;
    } finally {
      stop();
      selectAll.removeEventListener('lr-checkbox-toggle-request', onProposal);
      el.removeEventListener('lr-selection-change', onChange);
    }

    expect(vetoes).to.deep.equal([true]);
    expect(leaked).to.deep.equal([]);
    expect(changes).to.equal(0);
    expect(el.selectedSourceIds).to.deep.equal([]);
    expect(selectAll.checked).to.equal(false);
  });
});

describe('lr-source-picker retired show-select-all alias', () => {
  const observe = (el: LyraSourcePicker): string => String(el.shadowRoot!.querySelectorAll('[part="select-all"]').length);
  const mount = (markup: ReturnType<typeof html>) => fixture<LyraSourcePicker>(markup);

  it('applies without-select-all with canonical defaults', async () => {
    let canonical = '';
    let plain = '';
    canonical = observe(await mount(html`<lr-source-picker .sources=${sources} without-select-all></lr-source-picker>`));
    plain = observe(await mount(html`<lr-source-picker .sources=${sources}></lr-source-picker>`));
    expect(canonical).to.not.equal(plain);
  });
});

describe('lr-source-picker retired searchable alias', () => {
  const observe = (el: LyraSourcePicker): string => String(el.shadowRoot!.querySelectorAll('[part="search"]').length);
  const mount = (markup: ReturnType<typeof html>) => fixture<LyraSourcePicker>(markup);

  it('applies without-search with canonical defaults', async () => {
    let canonical = '';
    let plain = '';
    canonical = observe(await mount(html`<lr-source-picker .sources=${sources} without-search></lr-source-picker>`));
    plain = observe(await mount(html`<lr-source-picker .sources=${sources}></lr-source-picker>`));
    expect(canonical).to.not.equal(plain);
  });
});

it('reports a toggle only as lr-selection-change, never the removed lr-sources-change', async () => {
  const el = await fixture<LyraSourcePicker>(html`<lr-source-picker .sources=${sources}></lr-source-picker>`);
  const seen: string[] = [];
  for (const name of ['lr-selection-change', 'lr-sources-change'])
    el.addEventListener(name, () => seen.push(name));
  selectAllCheckbox(el).click();
  await el.updateComplete;
  expect(seen).to.deep.equal(['lr-selection-change']);
});

describe('folder disclosure glyph', () => {
  // The wrapping part turns and mirrors, so a replaced glyph follows too.
  const transformOf = (el: LyraSourcePicker) =>
    getComputedStyle(el.shadowRoot!.querySelector('[role="treeitem"] [part="disclosure"]')!).transform;

  it('renders a chevron icon that rotates when expanded and mirrors under RTL', async () => {
    await setReducedMotion('reduce');
    try {
      const el = (await fixture(html`<lr-source-picker .sources=${sources}></lr-source-picker>`)) as LyraSourcePicker;
      const disclosure = el.shadowRoot!.querySelector('[role="treeitem"] [part="disclosure"]')!;
      expect(disclosure.textContent!.trim()).to.equal('');
      expect(disclosure.querySelector('svg') !== null).to.equal(true);
      expect(transformOf(el)).to.equal('none');
      el.dir = 'rtl';
      await el.updateComplete;
      await waitUntil(() => transformOf(el) === 'matrix(-1, 0, 0, 1, 0, 0)', 'collapsed chevron mirrors under RTL');
      (disclosure as HTMLElement).click();
      await el.updateComplete;
      expect(el.shadowRoot!.querySelector('[role="treeitem"]')!.getAttribute('aria-expanded')).to.equal('true');
      await waitUntil(() => {
        const [a, b] = transformOf(el).replace(/^matrix\(|\)$/g, '').split(',').map(Number);
        return Math.abs(a!) < 1e-6 && Math.abs(b! - 1) < 1e-6;
      }, 'expanded chevron rotates a quarter turn');
    } finally {
      await setReducedMotion('no-preference');
    }
  });
});

describe('accent-insensitive search', () => {
  const accented: LyraSourceEntry[] = [
    { id: 'f', label: 'Résumés', children: [{ id: 'cafe', label: 'Café menu.pdf' }, { id: 'tea', label: 'Tea list.pdf' }] },
    { id: 'naive', label: 'NAÏVE notes.txt' },
  ];
  const search = async (el: LyraSourcePicker, value: string) => {
    el.shadowRoot!.querySelector('[part="search"]')!.dispatchEvent(new CustomEvent('lr-input', { detail: { value }, bubbles: true }));
    await el.updateComplete;
    return [...el.shadowRoot!.querySelectorAll('[part="label"]')].map((label) => label.textContent);
  };

  it('matches labels regardless of case and diacritics, in either direction', async () => {
    const el = (await fixture(html`<lr-source-picker .sources=${accented}></lr-source-picker>`)) as LyraSourcePicker;
    expect(await search(el, 'cafe')).to.deep.equal(['Résumés', 'Café menu.pdf']);
    expect(await search(el, '  CAFÉ ')).to.deep.equal(['Résumés', 'Café menu.pdf']);
    expect(await search(el, 'naive')).to.deep.equal(['NAÏVE notes.txt']);
    expect(await search(el, 'resume')).to.deep.equal(['Résumés']);
  });

  it('does not refold the corpus on an update that changes neither the query nor the sources', async () => {
    const many: LyraSourceEntry[] = Array.from({ length: 60 }, (_unused, index) => ({ id: `d${index}`, label: `Dossier ${index}.pdf` }));
    const el = (await fixture(html`<lr-source-picker .sources=${many}></lr-source-picker>`)) as LyraSourcePicker;
    await search(el, 'dossier 1');
    const original = String.prototype.normalize;
    let calls = 0;
    String.prototype.normalize = function (this: string, form?: string) { calls += 1; return original.call(this, form); };
    try {
      el.requestUpdate();
      await el.updateComplete;
      expect(calls < 10).to.equal(true);
      calls = 0;
      expect((await search(el, 'dossier 2')).length).to.equal(11);
      expect(calls < 10).to.equal(true);
    } finally {
      String.prototype.normalize = original;
    }
  });
});

describe('forced-colors contrast and pointer feedback', () => {
  it('paints distinct checkbox fill and mark colors under forced-colors: active and keeps hover outlines visible', async () => {
    await setForcedColors('active');
    try {
      const el = await fixture<LyraSourcePicker>(html`
        <lr-source-picker .sources=${sources} .selectedSourceIds=${['doc1', 'doc3']}></lr-source-picker>
      `);
      await el.updateComplete;
      const mixedBox = el.shadowRoot!.querySelector<HTMLElement>('[part="checkbox"][data-state="mixed"]')!;
      const checkedBox = el.shadowRoot!.querySelector<HTMLElement>('[part="checkbox"][data-state="true"]')!;
      const mixedBg = getComputedStyle(mixedBox).backgroundColor;
      const mixedMark = getComputedStyle(mixedBox, '::after').borderBottomColor;
      const checkedBg = getComputedStyle(checkedBox).backgroundColor;
      const checkedMark = getComputedStyle(checkedBox, '::after').borderRightColor;
      expect(mixedBg).to.not.equal(mixedMark);
      expect(checkedBg).to.not.equal(checkedMark);

      const disclosure = el.shadowRoot!.querySelector<HTMLElement>('[part="disclosure"]')!;
      const rect = disclosure.getBoundingClientRect();
      await sendMouse({ type: 'move', position: [Math.round(rect.left + rect.width / 2), Math.round(rect.top + rect.height / 2)] });
      expect(getComputedStyle(disclosure).outlineStyle).to.not.equal('none');

      el.readonly = true;
      await el.updateComplete;
      const readonlyBg = getComputedStyle(checkedBox).backgroundColor;
      const readonlyMark = getComputedStyle(checkedBox, '::after').borderRightColor;
      expect(readonlyBg).to.not.equal(readonlyMark);
    } finally {
      await resetMouse();
      await setForcedColors('none');
    }
  });
});
