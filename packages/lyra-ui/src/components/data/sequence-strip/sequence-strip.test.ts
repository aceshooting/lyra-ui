import { expectLocaleFallback } from '../../../../test/expected-locale-fallbacks.js';
import { fixture, expect, html, oneEvent, waitUntil } from '@open-wc/testing';
import '../../lr-sequence-strip.js';
import type { LyraSequenceStrip, SequenceStripCategory, SequenceStripItem } from '../../lr-sequence-strip.js';
import { resetMouse, sendMouse } from '../../../../test/wtr-mouse.js';
import { focusByKeyboard } from '../../../../test/wtr-focus.js';
import { expectStaleAttribute } from '../../../../test/expected-stale-attributes.js';
import type { LyraSequenceRangeSummary, LyraSequenceSource } from './sequence-strip-source.js';

// Removed-attribute regression tests below deliberately author these; see the helper.
expectStaleAttribute('lr-sequence-strip', 'orientation');

const categories = [
  { id: 'text', color: '#4f46e5', label: 'Text' },
  { id: 'tool', color: '#16a34a', label: 'Tool' },
];

const items = [
  { id: '1', categoryId: 'text' },
  { id: '2', categoryId: 'tool', marker: true },
  { id: '3', categoryId: 'text' },
];

expectLocaleFallback('ar', ['sequenceStripCategoryCount', 'sequenceStripEmpty', 'sequenceStripCellKeyboardHelp']);

expectLocaleFallback('fa-IR', ['sequenceStripCategoryCount', 'sequenceStripEmpty', 'sequenceStripCellKeyboardHelp']);

expectLocaleFallback('ja', ['sequenceStripCategoryCount', 'sequenceStripEmpty', 'sequenceStripCellKeyboardHelp']);

it('rejects declaration-breaking and url category paint values', async () => {
  const el = await fixture<LyraSequenceStrip>(html`<lr-sequence-strip with-legend></lr-sequence-strip>`);
  el.items = [{ id: '1', categoryId: 'bad' }];
  el.categories = [{ id: 'bad', color: 'red;position:fixed', label: 'Bad' }];
  await el.updateComplete;
  const cell = el.shadowRoot!.querySelector('[part="cell"]') as HTMLElement;
  const swatch = el.shadowRoot!.querySelector('[part="legend-swatch"]') as HTMLElement;
  expect(cell.style.position).to.equal('');
  expect(cell.style.backgroundColor).to.equal('transparent');
  expect(swatch.style.position).to.equal('');

  el.categories = [{ id: 'bad', color: 'var(--lr-color-brand)', label: 'Good' }];
  await el.updateComplete;
  expect((el.shadowRoot!.querySelector('[part="cell"]') as HTMLElement).style.backgroundColor).to.equal(
    'var(--lr-color-brand)',
  );
});

it('contains a throwing shadow-root activeElement getter during item reconciliation', async () => {
  const el = (await fixture(html`
    <lr-sequence-strip .items=${[{ id: 'first', categoryId: 'a' }]}></lr-sequence-strip>
  `)) as LyraSequenceStrip;
  const root = el.shadowRoot!;
  const prior = Object.getOwnPropertyDescriptor(root, 'activeElement');
  let unavailable = true;
  Object.defineProperty(root, 'activeElement', {
    configurable: true,
    get(): Element {
      if (unavailable) throw new TypeError('active element unavailable');
      return {} as Element;
    },
  });
  try {
    el.items = [{ id: 'second', categoryId: 'a' }];
    await el.updateComplete;
    unavailable = false;
    el.items = [{ id: 'third', categoryId: 'a' }];
    await el.updateComplete;
    expect(el.items[0]!.id).to.equal('third');
  } finally {
    if (prior) Object.defineProperty(root, 'activeElement', prior);
    else delete (root as unknown as { activeElement?: unknown }).activeElement;
  }
});

it('defaults to empty items/categories', async () => {
  const el = (await fixture(html`<lr-sequence-strip></lr-sequence-strip>`)) as LyraSequenceStrip;
  expect(el.items).to.deep.equal([]);
  expect(el.categories).to.deep.equal([]);
});

it('exposes no `orientation` property or attribute (removed in 9.0.0)', async () => {
  // The single-member `'horizontal'` union was read by nothing -- neither the template nor the
  // stylesheet ever mentioned it -- so the reflected attribute styled nothing either.
  const el = (await fixture(
    html`<lr-sequence-strip orientation="vertical"></lr-sequence-strip>`,
  )) as LyraSequenceStrip;
  el.items = items;
  el.categories = categories;
  await el.updateComplete;
  expect('orientation' in el).to.equal(false);
  // A stray authored attribute is inert: it neither reflects back nor changes the rendered strip.
  expect(el.getAttribute('orientation')).to.equal('vertical');
  const strip = el.shadowRoot!.querySelector('[part="base"]') as HTMLElement;
  expect(getComputedStyle(strip).flexDirection).to.equal('row');
});

it('renders one cell per item, colored by its category', async () => {
  const el = (await fixture(html`<lr-sequence-strip></lr-sequence-strip>`)) as LyraSequenceStrip;
  el.items = items;
  el.categories = categories;
  await el.updateComplete;
  const cells = [...el.shadowRoot!.querySelectorAll('[part="cell"]')] as HTMLElement[];
  expect(cells.length).to.equal(3);
  expect(cells[0]!.style.backgroundColor).to.not.equal('');
  expect(cells[0]!.style.backgroundColor).to.equal(cells[2]!.style.backgroundColor); // both 'text'
  expect(cells[0]!.style.backgroundColor).to.not.equal(cells[1]!.style.backgroundColor);
});

it('fills 320px with the whole span in both directions, one item per cell at the cap and ranges past it', async () => {
  for (const count of [200, 500] as const) {
    for (const direction of ['ltr', 'rtl'] as const) {
      const wrapper = (await fixture(html`
        <div dir=${direction} style="inline-size: 320px; max-inline-size: 100%">
          <lr-sequence-strip></lr-sequence-strip>
        </div>
      `)) as HTMLElement;
      const el = wrapper.querySelector('lr-sequence-strip') as LyraSequenceStrip;
      el.categories = categories;
      el.items = Array.from({ length: count }, (_, index) => ({
        id: `item-${index + 1}`,
        categoryId: index % 2 === 0 ? 'text' : 'tool',
        label: `Item ${index + 1}`,
      }));
      await el.updateComplete;
      const base = el.shadowRoot!.querySelector('[part="base"]') as HTMLElement;
      let cells = [...base.querySelectorAll<HTMLElement>('[part="cell"]')];

      expect(cells.length, `${count} ${direction} cell count`).to.equal(200);
      expect(wrapper.scrollWidth, `${count} ${direction} wrapper`).to.be.at.most(wrapper.clientWidth + 1);
      expect(base.scrollWidth, `${count} ${direction} strip`).to.be.at.most(base.clientWidth + 1);
      expect(
        Math.min(...cells.map((cell) => cell.getBoundingClientRect().width)),
        `${count} ${direction} visible cell width`,
      ).to.be.greaterThan(0);
      // Span preserved regardless of cardinality: the rendered cells tile [0, count) exactly once.
      expect(cells[0]!.dataset['rangeStart'], `${count} ${direction} first range`).to.equal('0');
      expect(cells.at(-1)!.dataset['rangeEnd'], `${count} ${direction} last range`).to.equal(
        String(count - 1),
      );

      cells[0]!.focus();
      cells[0]!.dispatchEvent(new KeyboardEvent('keydown', { key: 'End', bubbles: true }));
      await el.updateComplete;
      cells = [...base.querySelectorAll<HTMLElement>('[part="cell"]')];
      // Absolute literals, not a value re-read off the element under test: at the cap cell 199 is
      // item index 199, and at 500 items `ceil(199 * 500 / 200)` puts its range at [498, 499], so
      // End must land on item index 498 -- id `item-499`, since ids are 1-based here.
      const expectedLastRange = count === 200 ? { start: '199', id: 'item-200' } : { start: '498', id: 'item-499' };
      expect(cells.at(-1)!.dataset['rangeStart'], `${count} ${direction} last range start`).to.equal(
        expectedLastRange.start,
      );
      expect(
        (el.shadowRoot!.activeElement as HTMLElement | null)?.dataset['itemId'],
        `${count} ${direction} End focus`,
      ).to.equal(expectedLastRange.id);
      expect(cells.filter((cell) => cell.tabIndex === 0).map((cell) => cell.dataset['index'])).to.deep.equal([
        '199',
      ]);
      expect(cells.at(-1)?.getAttribute('aria-posinset')).to.equal('200');
      expect(cells.at(-1)?.getAttribute('aria-setsize')).to.equal('200');
      const summary = el.shadowRoot!.querySelector('[part="bucket-summary"]')?.textContent?.trim();
      if (count > 200) {
        expect(summary, `${count} ${direction} summary`).to.contain('500');
        expect(summary, `${count} ${direction} summary`).to.contain('200');
      } else {
        expect(summary, `${count} ${direction} has nothing to summarise`).to.equal(undefined);
      }
    }
  }
});

it('anchors the sole keyboard entry stop on the cell that owns a valid controlled selection', async () => {
  const el = (await fixture(html`<lr-sequence-strip></lr-sequence-strip>`)) as LyraSequenceStrip;
  el.categories = categories;
  el.items = Array.from({ length: 500 }, (_, index) => ({
    id: `item-${index + 1}`,
    categoryId: index % 2 === 0 ? 'text' : 'tool',
    label: `Item ${index + 1}`,
  }));
  el.selectedIndex = 499;
  await el.updateComplete;

  const selected = el.shadowRoot!.querySelector<HTMLElement>('[part="cell"][data-selected]');
  expect(selected === null, 'the controlled item has an owning cell').to.equal(false);
  expect(selected!.dataset['index'], 'the last of the 200 ranges owns item 499').to.equal('199');
  expect(Number(selected!.dataset['rangeStart'])).to.be.at.most(499);
  expect(Number(selected!.dataset['rangeEnd'])).to.equal(499);
  expect(selected!.getAttribute('aria-current')).to.equal('true');
  expect(selected!.tabIndex, 'the strip retains one keyboard entry stop').to.equal(0);
  expect(el.shadowRoot!.querySelectorAll('[part="cell"]')).to.have.length(200);
});

it('snapshots readonly models and enforces first-wins unique item/category ids', async () => {
  const el = (await fixture(html`<lr-sequence-strip with-legend></lr-sequence-strip>`)) as LyraSequenceStrip;
  const sourceItems = [
    { id: '', categoryId: 'first', label: 'Missing item identity' },
    { id: '   ', categoryId: 'first', label: 'Blank item identity' },
    { id: 'same', categoryId: 'first', label: 'First item' },
    { id: 'same', categoryId: 'second', label: 'Duplicate item' },
  ];
  const sourceCategories = [
    { id: '', color: '#000', label: 'Missing category identity' },
    { id: '   ', color: '#000', label: 'Blank category identity' },
    { id: 'first', color: '#111', label: 'First category' },
    { id: 'first', color: '#222', label: 'Duplicate category' },
  ];
  el.items = sourceItems;
  el.categories = sourceCategories;
  sourceItems[2]!.label = 'Mutated caller value';
  sourceCategories[2]!.label = 'Mutated caller category';
  await el.updateComplete;

  expect(el.items.length).to.equal(1);
  expect(el.categories.length).to.equal(1);
  expect(Object.isFrozen(el.items)).to.equal(true);
  expect(Object.isFrozen(el.items[0]!)).to.equal(true);
  expect(el.shadowRoot!.querySelector('[part="cell"]')!.getAttribute('aria-label')).to.equal('First item');
  expect(el.shadowRoot!.querySelector('[part="legend-label"]')!.textContent?.trim()).to.equal('First category');
});

it('retains later valid records after hostile and malformed collection entries', async () => {
  const hostileItem = new Proxy(
    {},
    {
      get(_target, property) {
        if (property === 'id') throw new Error('hostile item');
        return undefined;
      },
    }
  );
  const hostileCategory = new Proxy(
    {},
    {
      get(_target, property) {
        if (property === 'id') throw new Error('hostile category');
        return undefined;
      },
    }
  );
  const el = (await fixture(html`
    <lr-sequence-strip with-legend></lr-sequence-strip>
  `)) as LyraSequenceStrip;
  el.items = [
    hostileItem,
    { id: 'valid', categoryId: 7, label: 'Valid item' },
  ] as unknown as readonly SequenceStripItem[];
  el.categories = [
    hostileCategory,
    { id: 'valid-category', color: 7, label: 'Valid category' },
  ] as unknown as readonly SequenceStripCategory[];
  await el.updateComplete;

  expect(el.items).to.deep.equal([{ id: 'valid', categoryId: '', label: 'Valid item' }]);
  expect(el.categories).to.deep.equal([
    { id: 'valid-category', color: '', label: 'Valid category' },
  ]);
  expect(el.shadowRoot!.querySelectorAll('[part="cell"]').length).to.equal(1);
});

it('renders a marker on cells whose item sets marker: true, and none otherwise', async () => {
  const el = (await fixture(html`<lr-sequence-strip></lr-sequence-strip>`)) as LyraSequenceStrip;
  el.items = items;
  el.categories = categories;
  await el.updateComplete;
  const cells = [...el.shadowRoot!.querySelectorAll('[part="cell"]')] as HTMLElement[];
  expect((cells[0]!.querySelector('[part="marker"]')) == null).to.be.true;
  expect(cells[1]!.querySelector('[part="marker"]')).to.exist;
  expect((cells[2]!.querySelector('[part="marker"]')) == null).to.be.true;
});

it('is a labeled list whose items expose their individual details', async () => {
  const el = (await fixture(html`<lr-sequence-strip></lr-sequence-strip>`)) as LyraSequenceStrip;
  el.items = items;
  el.categories = categories;
  await el.updateComplete;
  const root = el.shadowRoot!.querySelector('[part="base"]') as HTMLElement;
  expect(root.getAttribute('role')).to.equal('list');
  const label = root.getAttribute('aria-label')!;
  expect(label).to.include('Text');
  expect(label).to.include('2'); // 2 'text' items
  expect(label).to.include('Tool');
  expect(label).to.include('1'); // 1 'tool' item
  const cells = [...root.querySelectorAll<HTMLElement>('[part="cell"]')];
  expect(cells.map((cell) => cell.getAttribute('role'))).to.deep.equal(['listitem', 'listitem', 'listitem']);
  expect(cells.map((cell) => cell.getAttribute('aria-label'))).to.deep.equal(['Text', 'Tool', 'Text']);
  expect(cells.map((cell) => cell.tabIndex)).to.deep.equal([0, -1, -1]);
});

it('formats generated category counts with the effective locale', async () => {
  const el = (await fixture(html`<lr-sequence-strip locale="fa-IR"></lr-sequence-strip>`)) as LyraSequenceStrip;
  el.items = items;
  el.categories = categories;
  await el.updateComplete;
  const label = el.shadowRoot!.querySelector('[part="base"]')!.getAttribute('aria-label')!;
  const number = new Intl.NumberFormat('fa-IR');

  expect(label).to.include(`Text: ${number.format(2)}`);
  expect(label).to.include(`Tool: ${number.format(1)}`);
});

it('joins generated clauses with the effective locale list punctuation', async () => {
  for (const locale of ['ar', 'ja'] as const) {
    const el = (await fixture(html`<lr-sequence-strip locale=${locale}></lr-sequence-strip>`)) as LyraSequenceStrip;
    el.items = items;
    el.categories = categories;
    await el.updateComplete;
    const localize = (
      el as unknown as {
        localize(
          key: string,
          fallback?: string,
          values?: Record<string, string | number>
        ): string;
      }
    ).localize.bind(el);
    const clauses = [
      localize('sequenceStripCategoryCount', undefined, { label: 'Text', count: new Intl.NumberFormat(locale).format(2), pluralCount: 2 }),
      localize('sequenceStripCategoryCount', undefined, { label: 'Tool', count: new Intl.NumberFormat(locale).format(1), pluralCount: 1 }),
    ];
    expect(el.shadowRoot!.querySelector('[part="base"]')!.getAttribute('aria-label')).to.equal(
      new Intl.ListFormat(locale, { style: 'long', type: 'unit' }).format(clauses),
    );
  }
});

it('uses the host aria-label instead of the auto-generated summary when set', async () => {
  const el = (await fixture(
    html`<lr-sequence-strip aria-label="Custom summary"></lr-sequence-strip>`,
  )) as LyraSequenceStrip;
  el.items = items;
  el.categories = categories;
  await el.updateComplete;
  expect(el.shadowRoot!.querySelector('[part="base"]')!.getAttribute('aria-label')).to.equal('Custom summary');
});

it('treats an explicitly empty host aria-label as a real override, distinct from an omitted one', async () => {
  const explicit = (await fixture(
    html`<lr-sequence-strip aria-label=""></lr-sequence-strip>`,
  )) as LyraSequenceStrip;
  await explicit.updateComplete;
  expect(explicit.shadowRoot!.querySelector('[part="base"]')!.getAttribute('aria-label')).to.equal('');

  const omitted = (await fixture(html`<lr-sequence-strip></lr-sequence-strip>`)) as LyraSequenceStrip;
  await omitted.updateComplete;
  expect(omitted.shadowRoot!.querySelector('[part="base"]')!.getAttribute('aria-label')).to.equal('No items');
});

it('prefers the host aria-label and restores the generated summary on removal', async () => {
  const el = (await fixture(html`
    <lr-sequence-strip aria-label="Host label"></lr-sequence-strip>
  `)) as LyraSequenceStrip;
  el.items = items;
  el.categories = categories;
  await el.updateComplete;
  const renderedLabel = (): string | null =>
    el.shadowRoot!.querySelector('[part="base"]')!.getAttribute('aria-label');
  expect(el.getAttribute('aria-label')).to.equal('Host label');
  expect(renderedLabel()).to.equal('Host label');

  el.setAttribute('aria-label', 'Updated host label');
  await el.updateComplete;
  expect(el.getAttribute('aria-label')).to.equal('Updated host label');
  expect(renderedLabel()).to.equal('Updated host label');

  el.removeAttribute('aria-label');
  await el.updateComplete;
  expect(el.getAttribute('aria-label')).to.be.null;
  expect('accessibleLabel' in el).to.equal(false);
  expect(renderedLabel()).to.equal('Text: 2, Tool: 1');
});

it('names the list from label, lets a host aria-label win, and keeps the summary while label is unset or blank', async () => {
  const el = (await fixture(html`<lr-sequence-strip label="Agent run"></lr-sequence-strip>`)) as LyraSequenceStrip;
  el.items = items;
  el.categories = categories;
  await el.updateComplete;
  const renderedLabel = (): string | null =>
    el.shadowRoot!.querySelector('[part="base"]')!.getAttribute('aria-label');
  expect(renderedLabel()).to.equal('Agent run');
  await expect(el).to.be.accessible();

  el.setAttribute('aria-label', 'Host label');
  await el.updateComplete;
  expect(renderedLabel()).to.equal('Host label');

  el.removeAttribute('aria-label');
  el.label = '   ';
  await el.updateComplete;
  expect(renderedLabel()).to.equal('Text: 2, Tool: 1');

  el.label = undefined;
  await el.updateComplete;
  expect(renderedLabel()).to.equal('Text: 2, Tool: 1');
});

it('renders an empty strip (no cells, generic aria-label) when items is empty', async () => {
  const el = (await fixture(html`<lr-sequence-strip></lr-sequence-strip>`)) as LyraSequenceStrip;
  await el.updateComplete;
  expect(el.shadowRoot!.querySelectorAll('[part="cell"]').length).to.equal(0);
  expect(el.shadowRoot!.querySelector('[part="base"]')!.getAttribute('aria-label')).to.be.a('string');
  const empty = el.shadowRoot!.querySelector<HTMLElement>('[part="empty"]')!;
  expect([empty.textContent!.trim(), empty.getBoundingClientRect().height > 0]).to.deep.equal(['No items', true]);
});

it('honors a .strings override for the empty-state summary in the rendered aria-label', async () => {
  const el = (await fixture(
    html`<lr-sequence-strip .strings=${{ sequenceStripEmpty: 'Aucun élément' }}></lr-sequence-strip>`,
  )) as LyraSequenceStrip;
  await el.updateComplete;
  expect(el.shadowRoot!.querySelector('[part="base"]')!.getAttribute('aria-label')).to.equal('Aucun élément');
});

it('honors a .strings override for the per-category summary clause in the rendered aria-label', async () => {
  const el = (await fixture(
    html`<lr-sequence-strip .strings=${{ sequenceStripCategoryCount: '{label} ({count})' }}></lr-sequence-strip>`,
  )) as LyraSequenceStrip;
  el.items = items;
  el.categories = categories;
  await el.updateComplete;
  expect(el.shadowRoot!.querySelector('[part="base"]')!.getAttribute('aria-label')).to.equal(
    'Text (2), Tool (1)',
  );
});

it('gives an unnamed category a localized nonempty list-item and tooltip label', async () => {
  const el = (await fixture(html`
    <lr-sequence-strip
      .strings=${{ sequenceStripUnnamedCategory: 'Sans catégorie' }}
    ></lr-sequence-strip>
  `)) as LyraSequenceStrip;
  el.items = [{ id: 'unnamed-item', categoryId: 'unnamed-category' }];
  el.categories = [{ id: 'unnamed-category', color: '#4f46e5', label: '   ' }];
  await el.updateComplete;

  const cell = el.shadowRoot!.querySelector<HTMLElement>('[part="cell"]')!;
  expect(cell.getAttribute('aria-label')).to.equal('Sans catégorie');
  cell.dispatchEvent(new PointerEvent('pointerenter', { bubbles: true }));
  await el.updateComplete;
  expect(el.shadowRoot!.querySelector('[part="tooltip"]')!.textContent!.trim()).to.equal('Sans catégorie');
  await expect(el).to.be.accessible();
});

it('uses the English unnamed-category fallback without exposing an internal category id', async () => {
  const el = (await fixture(html`<lr-sequence-strip></lr-sequence-strip>`)) as LyraSequenceStrip;
  el.items = [{ id: 'unnamed-item', categoryId: 'internal-category-id' }];
  el.categories = [{ id: 'internal-category-id', color: '#4f46e5' }];
  await el.updateComplete;

  const cell = el.shadowRoot!.querySelector<HTMLElement>('[part="cell"]')!;
  expect(cell.getAttribute('aria-label')).to.equal('Unnamed category');
  cell.focus();
  await el.updateComplete;
  expect(el.shadowRoot!.querySelector('[part="tooltip"]')!.textContent!.trim()).to.equal('Unnamed category');
});

// Regression: [part='cell'][data-selected] declares the same `outline`/`outline-offset` the
// [part='cell']:hover, [part='cell']:focus-visible rule does, at the identical (0,2,0) specificity,
// and sits later in the stylesheet -- so the selection ring won outright and a focused selected
// cell rendered pixel-for-pixel like the same cell at rest. Same ring width, different colour, so
// only a computed-colour comparison against a genuinely focused unselected cell can see it.
it('keeps a SELECTED cell distinguishable once focused, instead of showing only the selection ring', async () => {
  const el = (await fixture(html`<lr-sequence-strip></lr-sequence-strip>`)) as LyraSequenceStrip;
  el.items = items;
  el.categories = categories;
  el.selectedIndex = 1;
  await el.updateComplete;
  const selected = el.shadowRoot!.querySelector<HTMLElement>('[part="cell"][data-index="1"]')!;
  const plain = el.shadowRoot!.querySelector<HTMLElement>('[part="cell"][data-index="0"]')!;
  expect(selected.hasAttribute('data-selected'), 'sanity: cell 1 must be the selected one').to.equal(
    true,
  );

  const selectionRing = getComputedStyle(selected).outlineColor;
  await focusByKeyboard(plain);
  // Read the reference ring while `plain` still holds focus: an unfocused cell declares no outline
  // at all, so its computed outline-width falls back to the CSS initial `medium` (3px).
  const focusRing = getComputedStyle(plain).outlineColor;
  const focusRingWidth = getComputedStyle(plain).outlineWidth;
  const focusRingOffset = getComputedStyle(plain).outlineOffset;
  expect(
    focusRing,
    'sanity: the focus ring and the selection ring must be different colours for this test to discriminate',
  ).to.not.equal(selectionRing);

  await focusByKeyboard(selected);
  expect(
    getComputedStyle(selected).outlineColor,
    'a focused selected cell must show the focus ring, not just its selection ring',
  ).to.equal(focusRing);
  // The ring geometry is unchanged -- only the colour channel carries the focus indicator.
  expect(getComputedStyle(selected).outlineWidth).to.equal(focusRingWidth);
  expect(getComputedStyle(selected).outlineOffset).to.equal(focusRingOffset);
});

// The complementary half of the same cascade decision: the selection ring deliberately survives
// hover (a hovered selected cell still reads as selected), which is only safe while focus has its
// own answer above.
it('leaves the selection ring in place while a selected cell is merely hovered', async () => {
  const el = (await fixture(html`<lr-sequence-strip></lr-sequence-strip>`)) as LyraSequenceStrip;
  el.items = items;
  el.categories = categories;
  el.selectedIndex = 1;
  await el.updateComplete;
  const selected = el.shadowRoot!.querySelector<HTMLElement>('[part="cell"][data-index="1"]')!;
  selected.scrollIntoView({ block: 'center', inline: 'center' });
  const selectionRing = getComputedStyle(selected).outlineColor;
  const rect = selected.getBoundingClientRect();
  try {
    await sendMouse({
      type: 'move',
      position: [Math.round(rect.left + rect.width / 2), Math.round(rect.top + rect.height / 2)],
    });
    await waitUntil(
      () => selected.matches(':hover'),
      'the selected cell never reported itself hovered',
    );
    expect(getComputedStyle(selected).outlineColor).to.equal(selectionRing);
  } finally {
    await resetMouse();
  }
});

// ---------------------------------------------------------------------------
// Span-preserving bucketed overview past the render cap (16.0.0).
// ---------------------------------------------------------------------------

/** Builds `count` items split into two equal, contiguous category halves. */
function halvedItems(count: number): SequenceStripItem[] {
  return Array.from({ length: count }, (_unused, index) => ({
    id: `item-${index + 1}`,
    categoryId: index < count / 2 ? 'text' : 'tool',
  }));
}

it('summarises past the render cap as span-preserving ranges rather than a stretched window', async () => {
  const el = (await fixture(html`<lr-sequence-strip></lr-sequence-strip>`)) as LyraSequenceStrip;
  el.categories = categories;
  el.items = halvedItems(600);
  await el.updateComplete;
  const cells = [...el.shadowRoot!.querySelectorAll<HTMLElement>('[part="cell"]')];

  expect(cells.length, 'the rendered cell count stays at the 200 cap').to.equal(200);
  const colors = new Set(cells.map((cell) => cell.style.backgroundColor));
  expect(
    colors.size,
    'the strip paints both halves of the 600-item sequence, not a stretched leading window',
  ).to.equal(2);
  expect(cells[0]!.dataset['rangeStart'], 'the first cell starts at the first item').to.equal('0');
  expect(cells.at(-1)!.dataset['rangeEnd'], 'the last cell ends at the last item').to.equal('599');
});

it('paints each range by its dominant category, breaking a tie toward the earliest one', async () => {
  const el = (await fixture(html`<lr-sequence-strip></lr-sequence-strip>`)) as LyraSequenceStrip;
  el.categories = [
    { id: 'text', color: 'rgb(1, 2, 3)', label: 'Text' },
    { id: 'tool', color: 'rgb(4, 5, 6)', label: 'Tool' },
  ];
  // 600 over 200 cells is exactly three items per range. Range 0 is a strict tool majority whose
  // FIRST item is text, so a cell that merely copied its range's first item would read 'text'.
  // Range 1 is a 2-1 text majority. Ranges 2+ are uniform text.
  el.items = Array.from({ length: 600 }, (_, index) => {
    const dominantToolIndexes = new Set([0, 1, 2, 4]);
    return {
      id: `item-${index + 1}`,
      categoryId: index === 0 ? 'text' : dominantToolIndexes.has(index) ? 'tool' : 'text',
    };
  });
  await el.updateComplete;
  const cells = [...el.shadowRoot!.querySelectorAll<HTMLElement>('[part="cell"]')];
  expect(cells[0]!.dataset['rangeEnd'], 'three items land in the first range').to.equal('2');
  expect(cells[0]!.style.backgroundColor, 'a 2-1 tool majority paints the first range').to.equal(
    'rgb(4, 5, 6)',
  );
  expect(cells[1]!.style.backgroundColor, 'a 2-1 text majority paints the second range').to.equal(
    'rgb(1, 2, 3)',
  );

  // A 1-1 tie inside one range resolves to the category that appears earliest in it.
  el.items = Array.from({ length: 400 }, (_, index) => ({
    id: `tie-${index + 1}`,
    categoryId: index % 2 === 0 ? 'text' : 'tool',
  }));
  await el.updateComplete;
  const tied = el.shadowRoot!.querySelector<HTMLElement>('[part="cell"][data-index="0"]')!;
  expect(tied.dataset['rangeEnd'], 'two items land in each range').to.equal('1');
  expect(tied.style.backgroundColor, 'the earliest category in the range wins the tie').to.equal(
    'rgb(1, 2, 3)',
  );
});

it('reports a range as marked when any single item inside it is marked', async () => {
  const el = (await fixture(html`<lr-sequence-strip></lr-sequence-strip>`)) as LyraSequenceStrip;
  el.categories = categories;
  el.items = Array.from({ length: 600 }, (_, index) => ({
    id: `item-${index + 1}`,
    categoryId: 'text',
    ...(index === 2 ? { marker: true } : {}),
  }));
  await el.updateComplete;
  const cells = [...el.shadowRoot!.querySelectorAll<HTMLElement>('[part="cell"]')];
  expect(cells[0]!.dataset['rangeEnd'], 'the marked item is the third of the first range').to.equal('2');
  expect(
    cells[0]!.querySelector('[part="marker"]') !== null,
    'the range containing the marked item reports the marker',
  ).to.equal(true);
  expect(
    cells[1]!.querySelector('[part="marker"]') !== null,
    'an unmarked range reports nothing',
  ).to.equal(false);
});

it('roves and activates over ranges, emitting the focused range first item', async () => {
  const el = (await fixture(html`<lr-sequence-strip></lr-sequence-strip>`)) as LyraSequenceStrip;
  el.categories = categories;
  el.items = Array.from({ length: 600 }, (_, index) => ({
    id: `item-${index + 1}`,
    categoryId: index % 2 === 0 ? 'text' : 'tool',
  }));
  await el.updateComplete;
  const base = el.shadowRoot!.querySelector('[part="base"]') as HTMLElement;
  base.querySelector<HTMLElement>('[part="cell"][data-index="0"]')!.focus();
  el.shadowRoot!.activeElement!.dispatchEvent(new KeyboardEvent('keydown', { key: 'ArrowRight', bubbles: true }));
  await el.updateComplete;
  expect(
    (el.shadowRoot!.activeElement as HTMLElement | null)?.dataset['index'],
    'ArrowRight advances one range, not one item',
  ).to.equal('1');

  // Activation reads the range the user is actually focused on, not a remembered index.
  const focused = el.shadowRoot!.activeElement as HTMLElement;
  const expectedStart = Number(focused.dataset['rangeStart']);
  const activated = oneEvent(el, 'lr-item-activate');
  focused.dispatchEvent(new KeyboardEvent('keydown', { key: 'Enter', bubbles: true }));
  const event = await activated;
  expect(event.detail.index, 'the range reports its first item').to.equal(expectedStart);
  expect(event.detail.id).to.equal(`item-${expectedStart + 1}`);
  expect(el.selectedIndex, 'activation stays controlled').to.equal(-1);
});

it('reverses range order and arrow direction under RTL', async () => {
  const wrapper = (await fixture(html`
    <div dir="rtl"><lr-sequence-strip></lr-sequence-strip></div>
  `)) as HTMLElement;
  const el = wrapper.querySelector('lr-sequence-strip') as LyraSequenceStrip;
  el.categories = categories;
  el.items = Array.from({ length: 600 }, (_, index) => ({
    id: `item-${index + 1}`,
    categoryId: 'text',
  }));
  await el.updateComplete;
  const cells = [...el.shadowRoot!.querySelectorAll<HTMLElement>('[part="cell"]')];
  expect(
    cells[0]!.getBoundingClientRect().left > cells.at(-1)!.getBoundingClientRect().left,
    'the first range sits at the physical end under RTL',
  ).to.equal(true);

  cells[0]!.focus();
  cells[0]!.dispatchEvent(new KeyboardEvent('keydown', { key: 'ArrowLeft', bubbles: true }));
  await el.updateComplete;
  expect(
    (el.shadowRoot!.activeElement as HTMLElement | null)?.dataset['index'],
    'ArrowLeft advances forward under RTL',
  ).to.equal('1');
});

it('clamps the roving range when the item list shrinks below the focused range', async () => {
  const el = (await fixture(html`<lr-sequence-strip></lr-sequence-strip>`)) as LyraSequenceStrip;
  el.categories = categories;
  el.items = Array.from({ length: 600 }, (_, index) => ({
    id: `item-${index + 1}`,
    categoryId: 'text',
  }));
  await el.updateComplete;
  const base = el.shadowRoot!.querySelector('[part="base"]') as HTMLElement;
  base.querySelector<HTMLElement>('[part="cell"][data-index="0"]')!.focus();
  el.shadowRoot!.activeElement!.dispatchEvent(new KeyboardEvent('keydown', { key: 'End', bubbles: true }));
  await el.updateComplete;
  expect((el.shadowRoot!.activeElement as HTMLElement | null)?.dataset['index']).to.equal('199');

  // Every id the old ranges referenced disappears, and there are now far fewer cells than the
  // range index that owned focus.
  el.items = [
    { id: 'fresh-1', categoryId: 'text' },
    { id: 'fresh-2', categoryId: 'tool' },
    { id: 'fresh-3', categoryId: 'text' },
  ];
  await el.updateComplete;
  await waitUntil(
    () => (el.shadowRoot!.activeElement as HTMLElement | null)?.getAttribute('part') === 'cell',
    'focus never returned to a surviving cell',
  );
  const cells = [...el.shadowRoot!.querySelectorAll<HTMLElement>('[part="cell"]')];
  expect(cells.length).to.equal(3);
  expect(
    (el.shadowRoot!.activeElement as HTMLElement | null)?.dataset['index'],
    'the roving stop clamps to the last surviving cell',
  ).to.equal('2');
  expect(cells.filter((cell) => cell.tabIndex === 0).length, 'exactly one entry stop remains').to.equal(1);
});

it('buckets unsorted input by position, never by category order', async () => {
  const el = (await fixture(html`<lr-sequence-strip></lr-sequence-strip>`)) as LyraSequenceStrip;
  el.categories = categories;
  // Deliberately interleaved: a sorting projection would group the categories and destroy the
  // sequence the strip exists to show.
  el.items = Array.from({ length: 600 }, (_, index) => ({
    id: `item-${index + 1}`,
    categoryId: index % 7 === 0 ? 'tool' : 'text',
  }));
  await el.updateComplete;
  const cells = [...el.shadowRoot!.querySelectorAll<HTMLElement>('[part="cell"]')];
  const starts = cells.map((cell) => Number(cell.dataset['rangeStart']));
  const ends = cells.map((cell) => Number(cell.dataset['rangeEnd']));
  expect(starts[0]).to.equal(0);
  expect(ends.at(-1)).to.equal(599);
  const contiguous = starts.every((start, index) => (index === 0 ? start === 0 : start === ends[index - 1]! + 1));
  expect(contiguous, 'the ranges tile the sequence in order with no gap or overlap').to.equal(true);
  expect(
    ends.every((end, index) => end >= starts[index]!),
    'every range holds at least one item',
  ).to.equal(true);
});

it('honors .strings overrides for the range name and the overview disclosure', async () => {
  const el = (await fixture(html`
    <lr-sequence-strip
      .strings=${{
        sequenceStripBucketLabel: '{label} — de {start} à {end}',
        sequenceStripBucketSummary: '{items} en {ranges}',
        sequenceStripItemCount: { one: '{count} élément', other: '{count} éléments' },
        sequenceStripRangeCount: { one: '{count} plage', other: '{count} plages' },
      }}
    ></lr-sequence-strip>
  `)) as LyraSequenceStrip;
  el.categories = categories;
  el.items = Array.from({ length: 600 }, (_, index) => ({
    id: `item-${index + 1}`,
    categoryId: 'text',
  }));
  await el.updateComplete;
  expect(
    el.shadowRoot!.querySelector('[part="cell"]')!.getAttribute('aria-label'),
  ).to.equal('Text — de 1 à 3');
  expect(el.shadowRoot!.querySelector('[part="bucket-summary"]')!.textContent?.trim()).to.equal(
    '600 éléments en 200 plages',
  );
  expect(
    el.shadowRoot!.querySelector('[part="base"]')!.getAttribute('aria-label'),
    'the overview clause reaches the list name too',
  ).to.contain('600 éléments en 200 plages');
});

it('selects nothing for a non-integer or out-of-range selectedIndex past the cap', async () => {
  const el = (await fixture(html`<lr-sequence-strip></lr-sequence-strip>`)) as LyraSequenceStrip;
  el.categories = categories;
  el.items = Array.from({ length: 600 }, (_, index) => ({
    id: `item-${index + 1}`,
    categoryId: 'text',
  }));
  for (const value of [Number.NaN, Number.POSITIVE_INFINITY, 12.5, -3, 600]) {
    el.selectedIndex = value;
    await el.updateComplete;
    expect(
      el.shadowRoot!.querySelectorAll('[part="cell"][data-selected]').length,
      `selectedIndex ${String(value)} selects nothing`,
    ).to.equal(0);
    expect(
      el.shadowRoot!.querySelectorAll('[part="cell"][aria-current="true"]').length,
      `selectedIndex ${String(value)} marks nothing current`,
    ).to.equal(0);
  }
  el.selectedIndex = 300;
  await el.updateComplete;
  const selected = el.shadowRoot!.querySelector<HTMLElement>('[part="cell"][data-selected]');
  expect(selected === null, 'a valid index still resolves to its owning range').to.equal(false);
  expect(Number(selected!.dataset['rangeStart'])).to.be.at.most(300);
  expect(Number(selected!.dataset['rangeEnd'])).to.be.at.least(300);
});

it('is accessible while showing a bucketed overview with a legend and a selection', async () => {
  const el = (await fixture(html`<lr-sequence-strip with-legend marker-label="Subagent"></lr-sequence-strip>`)) as LyraSequenceStrip;
  el.categories = categories;
  el.items = Array.from({ length: 600 }, (_, index) => ({
    id: `item-${index + 1}`,
    categoryId: index % 3 === 0 ? 'tool' : 'text',
    ...(index % 50 === 0 ? { marker: true } : {}),
  }));
  el.selectedIndex = 120;
  await el.updateComplete;
  await expect(el).to.be.accessible();
});

it('rebuilds a bucketed overview after a disconnect and reconnect', async () => {
  const el = (await fixture(html`<lr-sequence-strip></lr-sequence-strip>`)) as LyraSequenceStrip;
  el.categories = categories;
  el.items = Array.from({ length: 600 }, (_, index) => ({
    id: `item-${index + 1}`,
    categoryId: 'text',
  }));
  await el.updateComplete;
  const parent = el.parentNode!;
  el.remove();
  parent.appendChild(el);
  await el.updateComplete;
  const cells = [...el.shadowRoot!.querySelectorAll<HTMLElement>('[part="cell"]')];
  expect(cells.length).to.equal(200);
  expect(cells.at(-1)!.dataset['rangeEnd']).to.equal('599');
  expect(cells.filter((cell) => cell.tabIndex === 0).length, 'one entry stop survives reconnect').to.equal(1);
});

it('tiles awkward totals exactly and maps every selectable item into its own range', async () => {
  const el = (await fixture(html`<lr-sequence-strip></lr-sequence-strip>`)) as LyraSequenceStrip;
  el.categories = categories;
  // 201 leaves a single two-item range among 199 singletons; 333 and 601 leave uneven remainders.
  // These are the totals where a floor/floor pairing of the range boundary and the item->range
  // lookup disagreed about which range owns an item near a boundary.
  for (const total of [201, 333, 601] as const) {
    el.items = Array.from({ length: total }, (_unused, index) => ({
      id: `n${total}-${index}`,
      categoryId: 'text',
    }));
    await el.updateComplete;
    const cells = [...el.shadowRoot!.querySelectorAll<HTMLElement>('[part="cell"]')];
    expect(cells.length, `${total} cell count`).to.equal(200);
    let expectedStart = 0;
    for (const cell of cells) {
      expect(Number(cell.dataset['rangeStart']), `${total} contiguity`).to.equal(expectedStart);
      expect(Number(cell.dataset['rangeEnd']), `${total} non-empty range`).to.be.at.least(expectedStart);
      expectedStart = Number(cell.dataset['rangeEnd']) + 1;
    }
    expect(expectedStart, `${total} ranges cover every item exactly once`).to.equal(total);

    // Sample both sides of several range boundaries: the owning cell must actually contain the
    // selected item, never the neighbour that merely rounds to it.
    const probes = new Set<number>([0, 1, total - 2, total - 1]);
    for (const cell of cells.slice(0, 6)) {
      probes.add(Number(cell.dataset['rangeStart']));
      probes.add(Number(cell.dataset['rangeEnd']));
    }
    for (const probe of probes) {
      el.selectedIndex = probe;
      await el.updateComplete;
      const owner = el.shadowRoot!.querySelector<HTMLElement>('[part="cell"][data-selected]');
      expect(owner === null, `${total} item ${probe} has an owning range`).to.equal(false);
      expect(Number(owner!.dataset['rangeStart']), `${total} item ${probe} lower bound`).to.be.at.most(probe);
      expect(Number(owner!.dataset['rangeEnd']), `${total} item ${probe} upper bound`).to.be.at.least(probe);
    }
    el.selectedIndex = -1;
    await el.updateComplete;
  }
});

it('lets host aria-label presence override the generated name, including empty', async () => {
  const el = await fixture<LyraSequenceStrip>(html`<lr-sequence-strip aria-label="Host name" .items=${items} .categories=${categories}></lr-sequence-strip>`);
  const owner = () => el.shadowRoot!.querySelector('[part="base"]')!;
  expect(owner().getAttribute('aria-label')).to.equal('Host name');
  el.ariaLabel = '';
  await el.updateComplete;
  expect(owner().getAttribute('aria-label')).to.equal('');
  el.removeAttribute('aria-label');
  await el.updateComplete;
  expect(owner().getAttribute('aria-label')).to.equal('Text: 2, Tool: 1');
});

it('ignores a local cell click if capture replaces its items before activation', async () => {
  const el = await fixture<LyraSequenceStrip>(html`<lr-sequence-strip .items=${items}></lr-sequence-strip>`);
  const ids: string[] = [];
  el.addEventListener('lr-item-activate', (event) => ids.push(event.detail.id));
  el.addEventListener('click', () => {
    el.items = [{ id: 'replacement', categoryId: 'text' }];
  }, { capture: true, once: true });
  const cell = () => el.shadowRoot!.querySelector<HTMLElement>('[part="cell"]')!;
  cell().click();
  expect(ids).to.deep.equal([]);
  await el.updateComplete;
  cell().click();
  expect(ids).to.deep.equal(['replacement']);
});

it('clamps the tooltip cleanly inside a container narrower than the tooltip and handles missing anchor cells', async () => {
  const el = await fixture<LyraSequenceStrip>(html`
    <lr-sequence-strip style="inline-size: 40px"></lr-sequence-strip>
  `);
  el.items = [{ id: 'only', categoryId: 'text', label: 'A tooltip label much wider than forty pixels' }];
  el.categories = categories;
  await el.updateComplete;
  const cell = el.shadowRoot!.querySelector<HTMLElement>('[part="cell"]')!;
  cell.dispatchEvent(new PointerEvent('pointerenter', { bubbles: true }));
  await el.updateComplete;
  const tip = el.shadowRoot!.querySelector<HTMLElement>('[part="tooltip"]')!;
  const start = Number.parseFloat(tip.style.insetInlineStart);
  expect(Number.isFinite(start)).to.equal(true);
  expect(start).to.be.at.least(0);
  expect(start).to.be.at.most(40);
  // Missing cell anchor is a safe no-op.
  tip.dataset['anchorIndex'] = '999';
  expect(() => (el as unknown as { placeTooltip(node?: HTMLElement | null): void }).placeTooltip(tip)).not.to.throw();
});

it('clears pending focus restoration state when entering source mode via invalidateSource', async () => {
  const summaries: LyraSequenceRangeSummary[] = [{ startIndex: 0, endIndex: 1, categoryCounts: { text: 1 }, markerCount: 0, enabledCount: 1 }];
  const src: LyraSequenceSource<SequenceStripItem> = {
    revision: 1, length: 1,
    getItem: () => ({ id: 's0', categoryId: 'text' }),
    findIndex: () => 0,
    summarize: () => summaries,
  };
  const wrapper = await fixture<HTMLDivElement>(html`<div>
    <lr-sequence-strip></lr-sequence-strip>
    <button type="button">Outside</button>
  </div>`);
  const el = wrapper.querySelector<LyraSequenceStrip>('lr-sequence-strip')!;
  const outside = wrapper.querySelector<HTMLButtonElement>('button')!;
  el.items = items;
  el.categories = categories;
  await el.updateComplete;
  // Seed pending focus-restore state as if an items-mode update had captured focus continuity.
  Object.assign(el as unknown as Record<string, unknown>, {
    restoringOwnedFocus: true,
    pendingFocusTarget: 0,
    pendingFocusContinuity: () => true,
    sourceModuleFailed: true,
  });
  outside.focus();
  el.source = src;
  await waitUntil(() => Boolean(el.shadowRoot!.querySelector('[part="source-exact"]')));
  const state = el as unknown as {
    restoringOwnedFocus: boolean;
    pendingFocusTarget: unknown;
    pendingFocusContinuity: unknown;
    sourceModuleFailed: boolean;
  };
  expect(state.restoringOwnedFocus).to.equal(false);
  expect(state.pendingFocusTarget).to.equal(undefined);
  expect(state.pendingFocusContinuity).to.equal(undefined);
  expect(state.sourceModuleFailed).to.equal(false);
  expect(document.activeElement === outside).to.equal(true);
});

it('omits [part="legend"] when with-legend has no categories or marker label', async () => {
  const el = await fixture<LyraSequenceStrip>(html`<lr-sequence-strip with-legend></lr-sequence-strip>`);
  await el.updateComplete;
  expect(el.shadowRoot!.querySelector('[part="legend"]') === null).to.equal(true);
});
