import { expectLocaleFallback } from '../../../../test/expected-locale-fallbacks.js';
import { fixture, expect, html, oneEvent, waitUntil } from '@open-wc/testing';
import '../../lr-sequence-strip.js';
import type { LyraSequenceStrip } from '../../lr-sequence-strip.js';
import { hoverUntilMatched, resetMouse, sendMouse } from '../../../../test/wtr-mouse.js';
import { getListFormat } from '../../../internal/intl-cache.js';
import { focusByKeyboard } from '../../../../test/wtr-focus.js';
import { expectStaleAttribute } from '../../../../test/expected-stale-attributes.js';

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

describe('hover tooltip', () => {
  const labeledItems = [
    { id: '1', categoryId: 'text', label: 'Turn 1: text' },
    { id: '2', categoryId: 'tool', label: 'Turn 2: tool' },
  ];

  it('hides the tooltip until a cell is hovered', async () => {
    const el = (await fixture(html`<lr-sequence-strip></lr-sequence-strip>`)) as LyraSequenceStrip;
    el.items = labeledItems;
    el.categories = categories;
    await el.updateComplete;
    expect((el.shadowRoot!.querySelector('[part="tooltip"]') as HTMLElement).hasAttribute('hidden')).to.be.true;
  });

  it('shows the item label in the tooltip on pointerenter and hides it on pointerleave', async () => {
    const el = (await fixture(html`<lr-sequence-strip></lr-sequence-strip>`)) as LyraSequenceStrip;
    el.items = labeledItems;
    el.categories = categories;
    await el.updateComplete;
    const cell = el.shadowRoot!.querySelectorAll('[part="cell"]')[1] as HTMLElement;

    cell.dispatchEvent(new PointerEvent('pointerenter', { bubbles: true }));
    await el.updateComplete;
    const tooltip = el.shadowRoot!.querySelector('[part="tooltip"]') as HTMLElement;
    expect(tooltip.hasAttribute('hidden')).to.be.false;
    expect(tooltip.textContent!.trim()).to.equal('Turn 2: tool');

    cell.dispatchEvent(new PointerEvent('pointerleave', { bubbles: true }));
    await el.updateComplete;
    expect((el.shadowRoot!.querySelector('[part="tooltip"]') as HTMLElement).hasAttribute('hidden')).to.be.true;
  });

  it('anchors the pointer tooltip to the hovered cell rather than the whole strip', async () => {
    const wrapper = await fixture<HTMLElement>(html`
      <div style="inline-size: 480px">
        <lr-sequence-strip></lr-sequence-strip>
      </div>
    `);
    const el = wrapper.querySelector('lr-sequence-strip') as LyraSequenceStrip;
    el.items = [
      ...labeledItems,
      { id: '3', categoryId: 'text', label: 'Turn 3: text' },
      { id: '4', categoryId: 'tool', label: 'Turn 4: tool' },
    ];
    el.categories = categories;
    await el.updateComplete;
    const cell = el.shadowRoot!.querySelectorAll<HTMLElement>('[part="cell"]')[0]!;
    const cellRect = cell.getBoundingClientRect();

    await resetMouse();
    try {
      await sendMouse({
        type: 'move',
        position: [
          Math.round(cellRect.left + cellRect.width / 2),
          Math.round(cellRect.top + cellRect.height / 2),
        ],
      });
      await waitUntil(
        () => el.shadowRoot!.querySelector<HTMLElement>('[part="tooltip"]')?.hidden === false,
        'pointer tooltip did not open over the hovered cell',
      );
      const tooltipRect = el.shadowRoot!
        .querySelector<HTMLElement>('[part="tooltip"]')!
        .getBoundingClientRect();

      expect(tooltipRect.left + tooltipRect.width / 2).to.be.closeTo(
        cellRect.left + cellRect.width / 2,
        1,
      );
    } finally {
      await resetMouse();
    }
  });

  it('anchors the focus tooltip to the focused cell rather than the whole strip', async () => {
    const wrapper = await fixture<HTMLElement>(html`
      <div style="inline-size: 480px">
        <lr-sequence-strip></lr-sequence-strip>
      </div>
    `);
    const el = wrapper.querySelector('lr-sequence-strip') as LyraSequenceStrip;
    el.items = [
      ...labeledItems,
      { id: '3', categoryId: 'text', label: 'Turn 3: text' },
      { id: '4', categoryId: 'tool', label: 'Turn 4: tool' },
    ];
    el.categories = categories;
    await el.updateComplete;
    const cell = el.shadowRoot!.querySelectorAll<HTMLElement>('[part="cell"]')[3]!;

    await focusByKeyboard(cell);
    await el.updateComplete;
    const tooltip = el.shadowRoot!.querySelector<HTMLElement>('[part="tooltip"]')!;
    const cellRect = cell.getBoundingClientRect();
    const tooltipRect = tooltip.getBoundingClientRect();

    expect(tooltipRect.left + tooltipRect.width / 2).to.be.closeTo(
      cellRect.left + cellRect.width / 2,
      1,
    );
  });

  it('shows item details on keyboard focus and roves with arrow/Home/End keys', async () => {
    const el = (await fixture(html`<lr-sequence-strip></lr-sequence-strip>`)) as LyraSequenceStrip;
    el.items = labeledItems;
    el.categories = categories;
    await el.updateComplete;
    let cells = [...el.shadowRoot!.querySelectorAll<HTMLElement>('[part="cell"]')];
    await focusByKeyboard(cells[0]!);
    await el.updateComplete;
    expect(el.shadowRoot!.querySelector('[part="tooltip"]')!.textContent!.trim()).to.equal('Turn 1: text');
    expect(cells[0]!.getAttribute('aria-describedby')).to.equal('sequence-strip-help');

    cells[0]!.dispatchEvent(new KeyboardEvent('keydown', { key: 'ArrowRight', bubbles: true }));
    await el.updateComplete;
    cells = [...el.shadowRoot!.querySelectorAll<HTMLElement>('[part="cell"]')];
    expect((el.shadowRoot!.activeElement) === (cells[1])).to.equal(true);
    expect(cells.map((cell) => cell.tabIndex)).to.deep.equal([-1, 0]);
    expect(el.shadowRoot!.querySelector('[part="tooltip"]')!.textContent!.trim()).to.equal('Turn 2: tool');

    cells[1]!.dispatchEvent(new KeyboardEvent('keydown', { key: 'Home', bubbles: true }));
    await el.updateComplete;
    expect((el.shadowRoot!.activeElement) === (cells[0])).to.equal(true);
  });

  it('uses logical forward and backward arrow keys in RTL', async () => {
    const el = (await fixture(html`
      <lr-sequence-strip dir="rtl"></lr-sequence-strip>
    `)) as LyraSequenceStrip;
    el.items = labeledItems;
    el.categories = categories;
    await el.updateComplete;
    const cells = [...el.shadowRoot!.querySelectorAll<HTMLElement>('[part="cell"]')];
    cells[0]!.focus();

    cells[0]!.dispatchEvent(
      new KeyboardEvent('keydown', { key: 'ArrowLeft', bubbles: true })
    );
    await el.updateComplete;
    expect(el.shadowRoot!.activeElement === cells[1]).to.equal(true);

    cells[1]!.dispatchEvent(
      new KeyboardEvent('keydown', { key: 'ArrowRight', bubbles: true })
    );
    await el.updateComplete;
    expect(el.shadowRoot!.activeElement === cells[0]).to.equal(true);
  });

  it('preserves real focus and the sole roving stop by item id across a controlled refresh', async () => {
    const el = (await fixture(html`<lr-sequence-strip></lr-sequence-strip>`)) as LyraSequenceStrip;
    el.items = labeledItems;
    el.categories = categories;
    await el.updateComplete;
    el.shadowRoot!.querySelectorAll<HTMLElement>('[part="cell"]')[1]!.focus();

    el.items = labeledItems.map((item) => ({ ...item }));
    await el.updateComplete;

    const cells = [...el.shadowRoot!.querySelectorAll<HTMLElement>('[part="cell"]')];
    const focusedId = cells.find((cell) => cell === el.shadowRoot!.activeElement)?.dataset['itemId'];
    expect(focusedId).to.equal('2');
    expect(cells.filter((cell) => cell.tabIndex === 0).map((cell) => cell.dataset['itemId'])).to.deep.equal(['2']);
  });

  it('moves real focus to the reachable roving stop when the retained item becomes disabled', async () => {
    const el = await fixture<LyraSequenceStrip>(html`
      <lr-sequence-strip .items=${labeledItems} .categories=${categories}></lr-sequence-strip>
    `);
    const cells = () => [...el.shadowRoot!.querySelectorAll<HTMLElement>('[part="cell"]')];
    await focusByKeyboard(cells()[1]!);
    el.items = labeledItems.map((item, index) => index === 1 ? { ...item, disabled: true } : item);
    await el.updateComplete;

    const focused = cells().find((cell) => cell === el.shadowRoot!.activeElement);
    const roving = cells().find((cell) => cell.tabIndex === 0);
    expect(focused?.dataset['itemId']).to.equal(roving?.dataset['itemId']);
    expect(focused?.getAttribute('aria-disabled')).not.to.equal('true');
  });

  it('leaves no tooltip behind a pointer-focused cell once the pointer leaves', async () => {
    const el = await fixture<LyraSequenceStrip>(html`<lr-sequence-strip .items=${labeledItems} .categories=${categories}></lr-sequence-strip>`);
    const cell = el.shadowRoot!.querySelectorAll<HTMLElement>('[part="cell"]')[1]!;
    const rect = cell.getBoundingClientRect();
    try {
      await sendMouse({ type: 'click', position: [Math.round(rect.left + rect.width / 2), Math.round(rect.top + rect.height / 2)] });
      await sendMouse({ type: 'move', position: [0, 0] });
      await el.updateComplete;
      expect(el.shadowRoot!.activeElement === cell).to.equal(true);
      expect(el.shadowRoot!.querySelector<HTMLElement>('[part="tooltip"]')!.hidden).to.equal(true);
    } finally {
      await resetMouse();
    }
  });

  it('paints hover with a thin outline and keeps the focus ring for keyboard focus', async () => {
    const el = await fixture<LyraSequenceStrip>(html`<lr-sequence-strip .items=${labeledItems} .categories=${categories}></lr-sequence-strip>`);
    const [first, second] = el.shadowRoot!.querySelectorAll<HTMLElement>('[part="cell"]');
    try {
      await hoverUntilMatched(second!, 'cell hovered');
      const hover = parseFloat(getComputedStyle(second!).outlineWidth);
      await focusByKeyboard(first!);
      expect(hover).to.be.above(0).and.below(parseFloat(getComputedStyle(first!).outlineWidth));
    } finally {
      await resetMouse();
    }
  });

  it('does not rebuild the generated summary while the pointer moves across cells', async () => {
    const el = await fixture<LyraSequenceStrip>(html`<lr-sequence-strip locale="en" .items=${labeledItems} .categories=${categories}></lr-sequence-strip>`);
    const list = getListFormat('en', { style: 'long', type: 'unit' });
    const format = list.format;
    let calls = 0;
    list.format = (values) => { calls += 1; return format.call(list, values); };
    try {
      for (const cell of el.shadowRoot!.querySelectorAll<HTMLElement>('[part="cell"]')) {
        cell.dispatchEvent(new PointerEvent('pointerenter', { bubbles: true }));
        await el.updateComplete;
      }
    } finally {
      list.format = format;
    }
    expect(calls).to.equal(0);
  });

  it('keeps the hover tooltip and a queued arrow focus when the same items are re-assigned', async () => {
    const el = await fixture<LyraSequenceStrip>(html`<lr-sequence-strip .items=${labeledItems} .categories=${categories}></lr-sequence-strip>`);
    const cells = () => [...el.shadowRoot!.querySelectorAll<HTMLElement>('[part="cell"]')];
    cells()[1]!.dispatchEvent(new PointerEvent('pointerenter', { bubbles: true }));
    el.items = labeledItems;
    el.categories = categories;
    await el.updateComplete;
    expect(el.shadowRoot!.querySelector<HTMLElement>('[part="tooltip"]')!.hidden).to.equal(false);

    await focusByKeyboard(cells()[0]!);
    cells()[0]!.dispatchEvent(new KeyboardEvent('keydown', { key: 'ArrowRight', bubbles: true }));
    el.items = labeledItems;
    await el.updateComplete;
    expect((el.shadowRoot!.activeElement as HTMLElement | null)?.dataset['itemId']).to.equal('2');
  });

  it('cancels a queued arrow focus when the item model is replaced in the same turn', async () => {
    const el = (await fixture(html`<lr-sequence-strip></lr-sequence-strip>`)) as LyraSequenceStrip;
    el.items = labeledItems;
    el.categories = categories;
    await el.updateComplete;
    const first = el.shadowRoot!.querySelectorAll<HTMLElement>('[part="cell"]')[0]!;
    first.focus();
    first.dispatchEvent(new KeyboardEvent('keydown', { key: 'ArrowRight', bubbles: true }));
    el.items = [
      { id: 'replacement-a', categoryId: 'text', label: 'Replacement A' },
      { id: 'replacement-b', categoryId: 'tool', label: 'Replacement B' },
    ];
    await el.updateComplete;

    expect(
      (el.shadowRoot!.activeElement as HTMLElement | null)?.dataset['itemId'],
      'controlled refresh owns focus repair; the stale numeric ArrowRight target is ignored',
    ).to.equal('replacement-a');
  });

  it('cancels a queued arrow focus across disconnect and reconnect', async () => {
    const el = (await fixture(html`<lr-sequence-strip></lr-sequence-strip>`)) as LyraSequenceStrip;
    el.items = labeledItems;
    el.categories = categories;
    await el.updateComplete;
    const first = el.shadowRoot!.querySelectorAll<HTMLElement>('[part="cell"]')[0]!;
    first.focus();
    first.dispatchEvent(new KeyboardEvent('keydown', { key: 'ArrowRight', bubbles: true }));

    const parent = el.parentElement!;
    el.remove();
    parent.append(el);
    await el.updateComplete;

    expect((el.shadowRoot!.activeElement as HTMLElement | null)?.dataset['itemId']).to.be.undefined;
    expect(
      [...el.shadowRoot!.querySelectorAll<HTMLElement>('[part="cell"]')]
        .filter((cell) => cell.tabIndex === 0)
        .map((cell) => cell.dataset['itemId']),
    ).to.deep.equal(['1']);
  });

  it('clamps owned focus to a survivor and then the stable base as items shrink', async () => {
    const el = (await fixture(html`<lr-sequence-strip></lr-sequence-strip>`)) as LyraSequenceStrip;
    el.items = items;
    el.categories = categories;
    await el.updateComplete;
    el.shadowRoot!.querySelectorAll<HTMLElement>('[part="cell"]')[2]!.focus();

    el.items = items.slice(0, 2);
    await el.updateComplete;
    expect((el.shadowRoot!.activeElement as HTMLElement | null)?.dataset['itemId']).to.equal('2');
    expect(el.shadowRoot!.querySelectorAll('[part="cell"][tabindex="0"]')).to.have.lengthOf(1);

    el.items = [];
    await el.updateComplete;
    expect(el.shadowRoot!.activeElement?.getAttribute('part')).to.equal('base');
  });

  it('does not move external focus when an unfocused strip refreshes', async () => {
    const wrapper = await fixture(html`
      <div>
        <button id="outside-sequence">Outside</button>
        <lr-sequence-strip></lr-sequence-strip>
      </div>
    `);
    const el = wrapper.querySelector('lr-sequence-strip') as LyraSequenceStrip;
    el.items = items;
    el.categories = categories;
    await el.updateComplete;
    wrapper.querySelector<HTMLElement>('#outside-sequence')!.focus();

    el.items = items.slice(0, 1);
    await el.updateComplete;
    expect(el.ownerDocument.activeElement?.id).to.equal('outside-sequence');
  });

  it('clears transient hover/focus details across disconnect and item replacement', async () => {
    const el = (await fixture(html`<lr-sequence-strip></lr-sequence-strip>`)) as LyraSequenceStrip;
    el.items = labeledItems;
    el.categories = categories;
    await el.updateComplete;
    const cell = el.shadowRoot!.querySelectorAll<HTMLElement>('[part="cell"]')[1]!;
    cell.dispatchEvent(new PointerEvent('pointerenter', { bubbles: true }));
    cell.focus();
    await el.updateComplete;
    expect((el.shadowRoot!.querySelector('[part="tooltip"]') as HTMLElement).hidden).to.equal(false);

    const parent = el.parentElement!;
    el.remove();
    parent.append(el);
    await el.updateComplete;
    expect((el.shadowRoot!.querySelector('[part="tooltip"]') as HTMLElement).hidden).to.equal(true);

    el.items = [{ id: 'fresh', categoryId: 'text', label: 'Fresh' }];
    await el.updateComplete;
    expect((el.shadowRoot!.querySelector('[part="tooltip"]') as HTMLElement).hidden).to.equal(true);
    expect(el.shadowRoot!.querySelector<HTMLElement>('[part="cell"]')!.tabIndex).to.equal(0);
  });

  it('falls back to the category label when the item has no label of its own', async () => {
    const el = (await fixture(html`<lr-sequence-strip></lr-sequence-strip>`)) as LyraSequenceStrip;
    el.items = items; // no per-item label set
    el.categories = categories;
    await el.updateComplete;
    const cell = el.shadowRoot!.querySelectorAll('[part="cell"]')[0] as HTMLElement;
    cell.dispatchEvent(new PointerEvent('pointerenter', { bubbles: true }));
    await el.updateComplete;
    expect(el.shadowRoot!.querySelector('[part="tooltip"]')!.textContent!.trim()).to.equal('Text');
  });

  it('flips the tooltip centering translate under dir="rtl"', async () => {
    const tooltipGeometry = async (dirAttr: string): Promise<{ centerDelta: number; translateX: number }> => {
      const el = (await fixture(
        html`<lr-sequence-strip dir=${dirAttr}></lr-sequence-strip>`,
      )) as LyraSequenceStrip;
      el.items = labeledItems;
      el.categories = categories;
      await el.updateComplete;
      const cell = el.shadowRoot!.querySelectorAll('[part="cell"]')[0] as HTMLElement;
      cell.dispatchEvent(new PointerEvent('pointerenter', { bubbles: true }));
      await el.updateComplete;
      const tooltip = el.shadowRoot!.querySelector('[part="tooltip"]') as HTMLElement;
      const cellRect = cell.getBoundingClientRect();
      const tooltipRect = tooltip.getBoundingClientRect();
      return {
        centerDelta:
          tooltipRect.left + tooltipRect.width / 2 -
          (cellRect.left + cellRect.width / 2),
        translateX: new DOMMatrixReadOnly(getComputedStyle(tooltip).transform).m41,
      };
    };
    // The tooltip centers on inset-inline-start: 50%, which anchors to the physical right edge
    // under RTL -- its centering translateX must resolve leftward (negative) in LTR and
    // rightward (positive) in RTL to stay over the active cell's horizontal center.
    const ltr = await tooltipGeometry('ltr');
    const rtl = await tooltipGeometry('rtl');
    expect(ltr.translateX).to.be.lessThan(0);
    expect(rtl.translateX).to.be.greaterThan(0);
    expect(ltr.centerDelta).to.be.closeTo(0, 1);
    expect(rtl.centerDelta).to.be.closeTo(0, 1);
  });

  it('is accessible with items, categories, and markers set', async () => {
    const el = (await fixture(html`<lr-sequence-strip></lr-sequence-strip>`)) as LyraSequenceStrip;
    el.items = items;
    el.categories = categories;
    await el.updateComplete;
    await expect(el).to.be.accessible();
  });
});

describe('category legend', () => {
  it('renders no legend by default, leaving the strip markup unchanged', async () => {
    const el = (await fixture(html`<lr-sequence-strip></lr-sequence-strip>`)) as LyraSequenceStrip;
    el.items = items;
    el.categories = categories;
    await el.updateComplete;
    expect(el.withLegend).to.be.false;
    expect(el.hasAttribute('with-legend')).to.be.false;
    expect((el.shadowRoot!.querySelector('[part="legend"]')) == null).to.be.true;
    expect(el.shadowRoot!.querySelector('[part="base"]')!.getAttribute('role')).to.equal('list');
    expect(el.shadowRoot!.querySelectorAll('[part="cell"]')).to.have.length(3);
  });

  it('renders one legend item per category, in order, with that category color and label', async () => {
    const el = (await fixture(
      html`<lr-sequence-strip with-legend></lr-sequence-strip>`,
    )) as LyraSequenceStrip;
    el.items = items;
    el.categories = categories;
    await el.updateComplete;
    expect(el.withLegend).to.be.true;
    const legend = el.shadowRoot!.querySelector('[part="legend"]')!;
    const entries = [...legend.querySelectorAll('[part="legend-item"]')];
    expect(entries.length).to.equal(2);
    expect(entries.map((entry) => entry.querySelector('[part="legend-label"]')!.textContent!.trim())).to.deep.equal([
      'Text',
      'Tool',
    ]);
    const swatches = entries.map((entry) => entry.querySelector('[part="legend-swatch"]') as HTMLElement);
    const cells = [...el.shadowRoot!.querySelectorAll('[part="cell"]')] as HTMLElement[];
    expect(swatches[0]!.style.backgroundColor).to.equal(cells[0]!.style.backgroundColor);
    expect(swatches[1]!.style.backgroundColor).to.equal(cells[1]!.style.backgroundColor);
  });

  it('bounds a large legend and discloses the rendered and total category counts', async () => {
    const el = (await fixture(html`
      <lr-sequence-strip with-legend></lr-sequence-strip>
    `)) as LyraSequenceStrip;
    el.categories = Array.from({ length: 205 }, (_, index) => ({
      id: `category-${index}`,
      color: '#123456',
      label: `Category ${index}`,
    }));
    await el.updateComplete;

    expect(el.shadowRoot!.querySelectorAll('[part="legend-item"]').length).to.equal(200);
    expect(el.shadowRoot!.querySelector('[part="legend-limit"]')!.textContent!.trim()).to.equal(
      '200 / 205'
    );
  });

  it('keys the whole scheme: an unused category still renders, an uncategorized item adds nothing', async () => {
    const el = (await fixture(html`<lr-sequence-strip></lr-sequence-strip>`)) as LyraSequenceStrip;
    el.withLegend = true;
    el.categories = [...categories, { id: 'mixed', color: '#b45309', label: 'Mixed' }];
    el.items = [
      { id: '1', categoryId: 'text' },
      { id: '2', categoryId: 'unknown' }, // matches no category entry
    ];
    await el.updateComplete;
    expect(el.hasAttribute('with-legend')).to.be.true; // reflected
    const labels = [...el.shadowRoot!.querySelectorAll('[part="legend-label"]')].map((n) => n.textContent!.trim());
    expect(labels).to.deep.equal(['Text', 'Tool', 'Mixed']); // 'Mixed' has no items but still keys the scheme
    expect(labels).to.not.include('unknown');
  });

  it('does not announce the legend a second time — it duplicates the strip aria-label visually only', async () => {
    const el = (await fixture(
      html`<lr-sequence-strip with-legend></lr-sequence-strip>`,
    )) as LyraSequenceStrip;
    el.items = items;
    el.categories = categories;
    await el.updateComplete;
    const base = el.shadowRoot!.querySelector('[part="base"]') as HTMLElement;
    const legend = el.shadowRoot!.querySelector('[part="legend"]') as HTMLElement;
    // The strip keeps sole ownership of the announced summary.
    expect(base.getAttribute('role')).to.equal('list');
    expect(base.getAttribute('aria-label')).to.equal('Text: 2, Tool: 1');
    expect(base.contains(legend)).to.be.false;
    // The legend is a decorative duplicate of that same text, so it is pruned from the
    // accessibility tree entirely: aria-hidden, and nothing inside it re-exposes itself.
    expect(legend.getAttribute('aria-hidden')).to.equal('true');
    expect(legend.querySelectorAll('[role], [aria-label], [aria-labelledby], [title], [alt]').length).to.equal(0);
    expect(legend.textContent).to.contain('Text'); // ...while still being visible text on screen
  });

  it('wraps the legend onto multiple lines in a narrow allocation instead of overflowing', async () => {
    const el = (await fixture(
      html`<div style="inline-size: 320px">
        <lr-sequence-strip with-legend></lr-sequence-strip>
      </div>`,
    )).querySelector('lr-sequence-strip') as LyraSequenceStrip;
    el.items = items;
    el.categories = [
      ...categories,
      { id: 'mixed', color: '#b45309', label: 'Mixed responses and tool calls' },
      { id: 'sub', color: '#0e7490', label: 'Dispatched to a subagent' },
      { id: 'err', color: '#be123c', label: 'Errored tool invocation' },
    ];
    await el.updateComplete;
    const entries = [...el.shadowRoot!.querySelectorAll('[part="legend-item"]')] as HTMLElement[];
    const rows = new Set(entries.map((entry) => entry.getBoundingClientRect().top));
    expect(rows.size).to.be.greaterThan(1); // wrapped
    const legend = el.shadowRoot!.querySelector('[part="legend"]') as HTMLElement;
    expect(legend.scrollWidth).to.be.at.most(legend.clientWidth + 1); // no horizontal overflow
  });

  it('is accessible with the legend shown', async () => {
    const el = (await fixture(
      html`<lr-sequence-strip with-legend></lr-sequence-strip>`,
    )) as LyraSequenceStrip;
    el.items = items;
    el.categories = categories;
    await el.updateComplete;
    await expect(el).to.be.accessible();
  });
});

describe('marker legend entry', () => {
  const threeCategories = [...categories, { id: 'mixed', color: '#b45309', label: 'Mixed' }];

  async function strip(template: ReturnType<typeof html>): Promise<LyraSequenceStrip> {
    const el = (await fixture(template)) as LyraSequenceStrip;
    el.items = items;
    el.categories = threeCategories;
    await el.updateComplete;
    return el;
  }

  it('appends one extra legend item, last, whose swatch is the marker swatch', async () => {
    const el = await strip(html`<lr-sequence-strip with-legend marker-label="Subagent"></lr-sequence-strip>`);
    expect(el.markerLabel).to.equal('Subagent');
    const entries = [...el.shadowRoot!.querySelectorAll('[part="legend-item"]')];
    expect(entries.length).to.equal(4); // 3 categories + the marker row
    const last = entries[3]!;
    expect(last.querySelector('[part="legend-marker-swatch"]')).to.exist;
    expect((last.querySelector('[part="legend-swatch"]')) == null).to.be.true;
    expect(last.querySelector('[part="legend-label"]')!.textContent!.trim()).to.equal('Subagent');
    // ...and only the marker row carries it.
    expect(el.shadowRoot!.querySelectorAll('[part="legend-marker-swatch"]').length).to.equal(1);
  });

  it('keeps the category-only legend shape when markerLabel is unset', async () => {
    const el = (await fixture(html`<lr-sequence-strip with-legend></lr-sequence-strip>`)) as LyraSequenceStrip;
    el.items = items;
    el.categories = categories;
    await el.updateComplete;
    expect(el.markerLabel).to.equal(undefined);
    expect((el.shadowRoot!.querySelector('[part="legend-marker-swatch"]')) == null).to.be.true;
    const legend = el.shadowRoot!.querySelector('[part="legend"]')!;
    expect(legend.querySelectorAll('[part="legend-item"]')).to.have.length(2);
    expect((legend.querySelector('[part="legend-marker-swatch"]')) == null).to.be.true;
  });

  it('reproduces the cell marker treatment: a neutral chip with a bottom bar in the marker color', async () => {
    const el = await strip(html`<lr-sequence-strip with-legend marker-label="Subagent"></lr-sequence-strip>`);
    const swatch = el.shadowRoot!.querySelector('[part="legend-marker-swatch"]') as HTMLElement;
    const cellMarker = el.shadowRoot!.querySelector('[part="marker"]') as HTMLElement;
    const swatchStyle = getComputedStyle(swatch);
    const categorySwatch = getComputedStyle(el.shadowRoot!.querySelector('[part="legend-swatch"]') as HTMLElement);

    // Same footprint as a category swatch (both size off --lr-sequence-strip-legend-swatch-size).
    expect(swatchStyle.inlineSize).to.equal(categorySwatch.inlineSize);
    expect(swatchStyle.blockSize).to.equal(categorySwatch.blockSize);
    // The bar is an inset box-shadow in exactly the color the cell's own marker paints with.
    expect(swatchStyle.boxShadow).to.contain('inset');
    expect(swatchStyle.boxShadow).to.contain(getComputedStyle(cellMarker).backgroundColor);
    // ...over a neutral chip that is neither transparent nor a category color.
    expect(swatchStyle.backgroundColor).to.not.equal('rgba(0, 0, 0, 0)');
    expect(swatchStyle.backgroundColor).to.not.equal(categorySwatch.backgroundColor);
  });

  it('follows --lr-sequence-strip-marker-color and its own neutral-chip cssprop', async () => {
    const wrapper = (await fixture(html`
      <div style="--lr-sequence-strip-marker-color: rgb(0, 51, 102); --lr-sequence-strip-legend-marker-bg: rgb(200, 201, 202);">
        <lr-sequence-strip with-legend marker-label="Subagent"></lr-sequence-strip>
      </div>
    `)) as HTMLElement;
    const el = wrapper.querySelector('lr-sequence-strip') as LyraSequenceStrip;
    el.items = items;
    el.categories = threeCategories;
    await el.updateComplete;
    const swatchStyle = getComputedStyle(el.shadowRoot!.querySelector('[part="legend-marker-swatch"]') as HTMLElement);
    expect(swatchStyle.boxShadow).to.contain('rgb(0, 51, 102)');
    expect(swatchStyle.backgroundColor).to.equal('rgb(200, 201, 202)');
  });

  it('announces the marker count in the summary, so the legend row has a spoken counterpart', async () => {
    const el = await strip(html`<lr-sequence-strip with-legend marker-label="Subagent"></lr-sequence-strip>`);
    const label = el.shadowRoot!.querySelector('[part="base"]')!.getAttribute('aria-label')!;
    expect(label).to.equal('Text: 2, Tool: 1, Subagent: 1');
  });

  it('leaves the summary untouched when markerLabel is unset, and defers to a host aria-label when set', async () => {
    const bare = await strip(html`<lr-sequence-strip with-legend></lr-sequence-strip>`);
    expect(bare.shadowRoot!.querySelector('[part="base"]')!.getAttribute('aria-label')).to.equal('Text: 2, Tool: 1');

    const custom = await strip(
      html`<lr-sequence-strip with-legend marker-label="Subagent" aria-label="Custom"></lr-sequence-strip>`,
    );
    expect(custom.shadowRoot!.querySelector('[part="base"]')!.getAttribute('aria-label')).to.equal('Custom');
  });

  it('omits the marker count when no item carries a marker, exactly like a zero-count category', async () => {
    const el = (await fixture(
      html`<lr-sequence-strip with-legend marker-label="Subagent"></lr-sequence-strip>`,
    )) as LyraSequenceStrip;
    el.items = [{ id: '1', categoryId: 'text' }];
    el.categories = categories;
    await el.updateComplete;
    expect(el.shadowRoot!.querySelector('[part="base"]')!.getAttribute('aria-label')).to.equal('Text: 1');
    // The row still keys the scheme, like a category with no matching item.
    expect(el.shadowRoot!.querySelector('[part="legend-marker-swatch"]')).to.exist;
  });

  it('renders no legend at all when markerLabel is set but withLegend is off', async () => {
    const el = await strip(html`<lr-sequence-strip marker-label="Subagent"></lr-sequence-strip>`);
    expect((el.shadowRoot!.querySelector('[part="legend"]')) == null).to.be.true;
    expect(el.shadowRoot!.querySelector('[part="base"]')!.getAttribute('aria-label')).to.contain('Subagent: 1');
  });

  it('is accessible with the marker legend row shown', async () => {
    const el = await strip(html`<lr-sequence-strip with-legend marker-label="Subagent"></lr-sequence-strip>`);
    await expect(el).to.be.accessible();
  });
});

describe('item activation and selection', () => {
  const build = async () => {
    const el = (await fixture(
      html`<lr-sequence-strip style="inline-size: 400px"></lr-sequence-strip>`
    )) as LyraSequenceStrip;
    el.categories = categories;
    el.items = [
      { id: 'a', categoryId: 'text' },
      { id: 'b', categoryId: 'tool' },
      { id: 'c', categoryId: 'text' },
    ];
    await el.updateComplete;
    return el;
  };

  const cellAt = (el: LyraSequenceStrip, index: number) =>
    el.shadowRoot!.querySelector<HTMLElement>(`[part="cell"][data-index="${index}"]`)!;

  it('emits lr-item-activate on click, carrying the index and id', async () => {
    const el = await build();
    const listener = oneEvent(el, 'lr-item-activate');
    cellAt(el, 1).click();
    const event = await listener;
    expect(event.detail.index).to.equal(1);
    expect(event.detail.id).to.equal('b');
    expect(event.detail.item.categoryId).to.equal('tool');
  });

  it('ignores callbacks retained by a stale cell after a controlled shrink', async () => {
    const el = await build();
    const staleCell = cellAt(el, 2);
    const activations: CustomEvent[] = [];
    el.addEventListener('lr-item-activate', ((event: CustomEvent) => {
      activations.push(event);
    }) as EventListener);

    el.items = [];
    await el.updateComplete;
    staleCell.click();
    const keydown = new KeyboardEvent('keydown', {
      key: 'ArrowRight',
      bubbles: true,
      cancelable: true,
    });
    staleCell.dispatchEvent(keydown);

    expect(activations).to.deep.equal([]);
    expect(keydown.defaultPrevented).to.equal(false);
  });

  it('activates a focused cell from the keyboard, not only the pointer', async () => {
    // The cells already carried a roving tabindex, so without this they were reachable but inert.
    for (const key of ['Enter', ' ']) {
      const el = await build();
      const listener = oneEvent(el, 'lr-item-activate');
      cellAt(el, 2).dispatchEvent(
        new KeyboardEvent('keydown', { key, bubbles: true, composed: true, cancelable: true })
      );
      const event = await listener;
      expect(event.detail.index, `activated with ${JSON.stringify(key)}`).to.equal(2);
    }
  });

  it('bubbles and crosses the shadow boundary, like every library event', async () => {
    const el = await build();
    const seen: number[] = [];
    document.addEventListener('lr-item-activate', ((event: CustomEvent) => {
      seen.push(event.detail.index as number);
    }) as EventListener, { once: true });
    cellAt(el, 0).click();
    expect(seen, 'reached a document-level listener').to.deep.equal([0]);
  });

  it('marks the controlled selection without recolouring the category', async () => {
    const el = await build();
    el.selectedIndex = 1;
    await el.updateComplete;
    expect(cellAt(el, 1).getAttribute('aria-current'), 'announced as current').to.equal('true');
    expect(cellAt(el, 1).hasAttribute('data-selected'), 'and styleable').to.be.true;
    expect(cellAt(el, 0).hasAttribute('data-selected'), 'siblings unaffected').to.be.false;
    expect(cellAt(el, 0).getAttribute('aria-current'), 'non-current cells render an explicit false').to.equal(
      'false',
    );
  });

  it('does not move the selection itself, leaving the consumer in control', async () => {
    // Controlled on purpose: the strip must not drift from a playback index it does not own.
    const el = await build();
    el.selectedIndex = 0;
    await el.updateComplete;
    cellAt(el, 2).click();
    await el.updateComplete;
    expect(el.selectedIndex, 'unchanged until the consumer sets it').to.equal(0);
  });

  it('selects nothing for an out-of-range or non-integer index', async () => {
    const el = await build();
    for (const value of [-1, 99, 1.5, Number.NaN]) {
      el.selectedIndex = value;
      await el.updateComplete;
      expect(
        el.shadowRoot!.querySelectorAll('[part="cell"][data-selected]').length,
        `selectedIndex=${value}`
      ).to.equal(0);
    }
  });

  it('defaults to no selection', async () => {
    const el = await build();
    expect(el.selectedIndex).to.equal(-1);
    expect(el.shadowRoot!.querySelectorAll('[part="cell"][data-selected]')).to.have.length(0);
  });
});
