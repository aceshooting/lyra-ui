import { fixture, expect, html, waitUntil } from '@open-wc/testing';
import '../../lr-table.js';
import '../../lr-select.js';
import type { LyraTable, TableColumn } from '../../lr-table.js';
import { hoverUntilMatched, resetMouse } from '../../../../test/wtr-mouse.js';
import { readScrollbarColor, readScrollbarWidth } from '../../../../test/scrollbar-reporting.js';
import '../../../translations/ar/data.js';
import {
  installTableTestHooks,
  type Row,
  columns,
  rows,
  forcedWidthHeaderCell,
  priorityColumns,
  watchPriorityChurn,
  nextPriorityFrame,
} from '../../../../test/table.js';
import { nextFrame } from '../../../../test/frames.js';

installTableTestHooks();

it('retains content-driven rows until a theme or table minimum is supplied and respects inherited density', async () => {
  const densityResponse = await fetch(new URL('../../../density.css', import.meta.url));
  expect(densityResponse.ok).to.equal(true);
  const wrapper = await fixture<HTMLElement>(html`
    <div>
      <style>${await densityResponse.text()}</style>
      <section data-lr-density="comfortable">
        <lr-table aria-label="Rows" .columns=${columns} .rows=${rows}></lr-table>
      </section>
    </div>
  `);
  const scope = wrapper.querySelector<HTMLElement>('section')!;
  const element = scope.querySelector<LyraTable<Row>>('lr-table')!;
  await element.updateComplete;
  const row = element.shadowRoot!.querySelector<HTMLElement>('[part="row"]')!;
  const header = element.shadowRoot!.querySelector<HTMLElement>('[part="head"] > tr')!;
  const baseline = row.getBoundingClientRect().height;
  scope.setAttribute('data-lr-theme-scope', '');
  scope.style.setProperty('--lr-theme-table-row-height', '80px');
  expect(row.getBoundingClientRect().height).to.be.at.least(80);
  expect(header.getBoundingClientRect().height).to.be.at.least(80);
  scope.setAttribute('data-lr-density', 'compact');
  expect(row.getBoundingClientRect().height).to.be.closeTo(68, 1);
  element.style.setProperty('--lr-table-row-height', '72px');
  expect(row.getBoundingClientRect().height).to.be.closeTo(72, 1);
  element.style.removeProperty('--lr-table-row-height');
  scope.style.removeProperty('--lr-theme-table-row-height');
  scope.setAttribute('data-lr-density', 'comfortable');
  expect(row.getBoundingClientRect().height).to.be.closeTo(baseline, 0.1);
});

it('reads the theme-level scrollbar hook on the base scrollport, defaulting to auto', async () => {
  const el = (await fixture(html`<lr-table></lr-table>`)) as LyraTable<Row>;
  el.columns = columns;
  el.rows = rows;
  await el.updateComplete;
  const base = el.shadowRoot!.querySelector('[part="base"]') as HTMLElement;
  const computed = getComputedStyle(base);
  expect(readScrollbarWidth(base, '[part="base"]')).to.equal('auto');
  expect(computed.scrollbarGutter).to.equal('auto');
  expect(readScrollbarColor(base) ?? 'auto').to.equal('auto');
});

it('lets a --lr-theme-scrollbar-width/-gutter/-color ancestor override retune the base scrollport', async () => {
  const wrapper = await fixture<HTMLElement>(html`
    <div style="--lr-theme-scrollbar-width: thin; --lr-theme-scrollbar-gutter: stable; --lr-theme-scrollbar-color: rgb(255, 0, 0) rgb(0, 0, 255)">
      <lr-table></lr-table>
    </div>
  `);
  const el = wrapper.querySelector('lr-table') as LyraTable<Row>;
  el.columns = columns;
  el.rows = rows;
  await el.updateComplete;
  const base = el.shadowRoot!.querySelector('[part="base"]') as HTMLElement;
  const computed = getComputedStyle(base);
  expect(readScrollbarWidth(base, '[part="base"]')).to.equal('thin');
  expect(computed.scrollbarGutter).to.equal('stable');
  const color = readScrollbarColor(base);
  if (color === null) expect(CSS.supports('scrollbar-color', 'red blue')).to.equal(false);
  else expect(color).to.equal('rgb(255, 0, 0) rgb(0, 0, 255)');
});

it('renders [part="reveal-columns-button"] only when at least one column declares a priority and a priority column is actually hidden', async () => {
  const el = (await fixture(html`<lr-table style="display: block; width: 300px;"></lr-table>`)) as LyraTable<Row>;
  el.columns = columns; // no priority columns
  el.rows = rows;
  await el.updateComplete;
  expect((el.shadowRoot!.querySelector('[part="reveal-columns-button"]')) == null).to.be.true;

  el.columns = priorityColumns;
  await el.updateComplete;
  // hasHiddenPriorityColumns is measured from the DOM inside updated(), one render cycle
  // after the columns change lands — wait for that settled state rather than
  // assuming a single updateComplete covers the resulting cascaded update.
  await waitUntil(() => el.shadowRoot!.querySelector('[part="reveal-columns-button"]') !== null);
  expect(el.shadowRoot!.querySelector('[part="reveal-columns-button"]')).to.exist;
});

it('hides low- and medium-priority columns in a narrow container, and reveals them via the toggle button', async () => {
  const el = (await fixture(html`<lr-table style="display: block; width: 300px;"></lr-table>`)) as LyraTable<Row>;
  el.columns = priorityColumns;
  el.rows = rows;
  await el.updateComplete;
  await waitUntil(() => el.hasHiddenPriorityColumns === true);

  const lowHeader = el.shadowRoot!.querySelector('[part="header-cell"][data-priority="low"]') as HTMLElement;
  const mediumHeader = el.shadowRoot!.querySelector('[part="header-cell"][data-priority="medium"]') as HTMLElement;
  const lowCell = el.shadowRoot!.querySelector('[part="cell"][data-priority="low"]') as HTMLElement;
  expect(lowHeader != null).to.equal(true);
  expect(mediumHeader != null).to.equal(true);
  expect(getComputedStyle(lowHeader).display).to.equal('none');
  expect(getComputedStyle(mediumHeader).display).to.equal('none');
  expect(getComputedStyle(lowCell).display).to.equal('none');

  const revealButton = el.shadowRoot!.querySelector('[part="reveal-columns-button"]') as HTMLElement;
  expect(revealButton.getAttribute('aria-expanded')).to.equal('false');
  revealButton.click();
  await el.updateComplete;

  expect(revealButton.getAttribute('aria-expanded')).to.equal('true');
  expect(getComputedStyle(lowHeader).display).to.not.equal('none');
  expect(getComputedStyle(mediumHeader).display).to.not.equal('none');
  expect(getComputedStyle(lowCell).display).to.not.equal('none');

  // Toggling back re-hides them.
  revealButton.click();
  await el.updateComplete;
  expect(getComputedStyle(lowHeader).display).to.equal('none');
});

it('hides only the low-priority column (not medium) in a mid-width container', async () => {
  const el = (await fixture(html`<lr-table style="display: block; width: 700px;"></lr-table>`)) as LyraTable<Row>;
  el.columns = priorityColumns;
  el.rows = rows;
  await el.updateComplete;
  await waitUntil(() => el.hasHiddenPriorityColumns === true);

  const lowHeader = el.shadowRoot!.querySelector('[part="header-cell"][data-priority="low"]') as HTMLElement;
  const mediumHeader = el.shadowRoot!.querySelector('[part="header-cell"][data-priority="medium"]') as HTMLElement;
  expect(getComputedStyle(lowHeader).display).to.equal('none');
  expect(getComputedStyle(mediumHeader).display).to.not.equal('none');
});

it('hides the lowest-priority column in a WIDE container once its content actually overflows -- not at a fixed width', async () => {
  // 1000px is wider than 15.0.0's old fixed 899.98px "low" breakpoint, which would never have
  // hidden anything at this width regardless of content. A `low` column forced far wider than the
  // container proves this is driven by real measured overflow, not any surviving width threshold.
  const wideOverflowColumns: TableColumn<Row>[] = [
    { key: 'name', label: 'Name', cell: (r) => r.name },
    { key: 'id', label: 'Id', priority: 'low', headerCell: forcedWidthHeaderCell(1200, 'Id'), cell: (r) => r.id },
  ];
  const el = (await fixture(html`<lr-table style="display: block; width: 1000px;"></lr-table>`)) as LyraTable<Row>;
  el.columns = wideOverflowColumns;
  el.rows = rows;
  await el.updateComplete;
  await waitUntil(() => el.hasHiddenPriorityColumns === true);

  const lowHeader = el.shadowRoot!.querySelector('[part="header-cell"][data-priority="low"]') as HTMLElement;
  expect(getComputedStyle(lowHeader).display).to.equal('none');
});

it('does not hide a priority column in a NARROW container when the content actually fits -- not at a fixed width', async () => {
  // 300px is narrower than 15.0.0's old fixed 639.98px "medium" breakpoint (and its 899.98px "low"
  // one), which would have hidden both tiers at this width regardless of content. Genuinely short,
  // unforced content that fits comfortably proves nothing hides just because the container is
  // narrow.
  const shortContentColumns: TableColumn<Row>[] = [
    { key: 'name', label: 'Name', cell: (r) => r.name },
    { key: 'score', label: 'Score', align: 'end', priority: 'medium', cell: (r) => r.score },
    { key: 'id', label: 'Id', priority: 'low', cell: (r) => r.id },
  ];
  const el = (await fixture(html`<lr-table style="display: block; width: 300px;"></lr-table>`)) as LyraTable<Row>;
  el.columns = shortContentColumns;
  el.rows = rows;
  await el.updateComplete;
  // No "becomes true" state to poll for here (the claim is that nothing ever changes), so
  // explicitly let a couple of the ResizeObserver-driven layout passes this component schedules
  // settle first -- mirrors the reconnect-settle pattern used elsewhere in this file for the same
  // ResizeObserver.
  await nextFrame();
  await nextFrame();
  await nextFrame();

  const lowHeader = el.shadowRoot!.querySelector('[part="header-cell"][data-priority="low"]') as HTMLElement;
  const mediumHeader = el.shadowRoot!.querySelector('[part="header-cell"][data-priority="medium"]') as HTMLElement;
  expect(getComputedStyle(lowHeader).display).to.not.equal('none');
  expect(getComputedStyle(mediumHeader).display).to.not.equal('none');
  expect(el.hasHiddenPriorityColumns).to.be.false;
  expect((el.shadowRoot!.querySelector('[part="reveal-columns-button"]')) == null).to.be.true;
});

it('settles into a stable hidden state across repeated layout passes, without oscillating', async () => {
  // Guards against the read+write measure/layout pass thrashing: hiding a column changes the very
  // geometry (`[part='base']`'s/`[part='table']`'s own size) the ResizeObserver this mechanism
  // shares with syncAutoScrollMode() watches, so a wrong reconstruction of "the fully-visible width"
  // would flip the decision back and forth forever instead of reaching a fixed point.
  const el = (await fixture(html`<lr-table style="display: block; width: 300px;"></lr-table>`)) as LyraTable<Row>;
  el.columns = priorityColumns;
  el.rows = rows;
  await el.updateComplete;
  await waitUntil(() => el.hasHiddenPriorityColumns === true);

  const base = el.shadowRoot!.querySelector('[part="base"]') as HTMLElement;
  const lowHeader = el.shadowRoot!.querySelector('[part="header-cell"][data-priority="low"]') as HTMLElement;
  const mediumHeader = el.shadowRoot!.querySelector('[part="header-cell"][data-priority="medium"]') as HTMLElement;
  expect(base.hasAttribute('data-hide-priority-low')).to.be.true;
  expect(base.hasAttribute('data-hide-priority-medium')).to.be.true;

  for (let i = 0; i < 6; i++) {
    await nextFrame();
    expect(base.hasAttribute('data-hide-priority-low')).to.be.true;
    expect(base.hasAttribute('data-hide-priority-medium')).to.be.true;
    expect(getComputedStyle(lowHeader).display).to.equal('none');
    expect(getComputedStyle(mediumHeader).display).to.equal('none');
  }
});

for (const extraColumn of ['expansion', 'total', 'both'] as const) {
  for (const loading of [false, true]) {
    it(`includes ${extraColumn} column widths when priority columns hide${loading ? ' during skeleton loading' : ''}`, async () => {
      const el = await fixture<LyraTable<Row>>(html`<lr-table
        style="inline-size: 100px"
        scroll-mode="auto"
        priority-columns-visible
        .columns=${[
          { key: 'name', label: 'Name', headerCell: forcedWidthHeaderCell(200, 'Name'), cell: (row: Row) => row.name },
          { key: 'score', label: 'Score', priority: 'low', headerCell: forcedWidthHeaderCell(200, 'Score'), cell: (row: Row) => row.score },
        ] satisfies TableColumn<Row>[]}
        .rows=${rows}
        .expandedContent=${extraColumn !== 'total' ? (row: Row) => html`<p>${row.name}</p>` : undefined}
        .rowTotal=${extraColumn !== 'expansion' ? (row: Row) => row.score : undefined}
        .loading=${loading}
        loading-appearance="skeleton"
      ></lr-table>`);
      const base = el.shadowRoot!.querySelector<HTMLElement>('[part="base"]')!;
      const structuralWidth = [...el.shadowRoot!.querySelectorAll<HTMLElement>('thead th:not([data-col-key])')]
        .reduce((sum, header) => sum + header.getBoundingClientRect().width, 0);
      expect(structuralWidth).to.be.greaterThan(4);
      // The data columns alone fit, but the complete grid does not. Derive the boundary from
      // rendered geometry so font metrics and expansion-control sizes can vary by engine/theme.
      const borderWidth = el.getBoundingClientRect().width - base.clientWidth;
      el.style.inlineSize = `${base.scrollWidth - structuralWidth / 2 + borderWidth}px`;
      await new Promise<void>((resolve) => requestAnimationFrame(() => resolve()));
      expect(base.scrollWidth - base.clientWidth).to.be.greaterThan(1);

      // A broken implementation can starve timers with a hide/reveal microtask loop. Detach only
      // after excessive attribute changes so the regression fails instead of wedging the runner.
      let mutations = 0;
      const observer = new MutationObserver((records) => {
        mutations += records.length;
        if (mutations > 16) el.remove();
      });
      observer.observe(base, { attributes: true, attributeFilter: ['data-hide-priority-low'] });
      try {
        el.priorityColumnsVisible = false;
        for (let frame = 0; frame < 6; frame++) {
          await new Promise<void>((resolve) => requestAnimationFrame(() => resolve()));
          expect(el.isConnected, 'priority hiding must settle without a render loop').to.be.true;
          expect(el.hasHiddenPriorityColumns).to.be.true;
          const low = el.shadowRoot!.querySelector<HTMLElement>('th[data-priority="low"]')!;
          expect(getComputedStyle(low).display).to.equal('none');
        }
        el.style.inlineSize = '1000px';
        await waitUntil(() => !el.hasHiddenPriorityColumns, 'columns did not return after widening');
        expect(mutations).to.be.at.most(2);
      } finally {
        observer.disconnect();
      }
    });
  }
}

it('settles under layout="fixed" when priority header content spills out of its fixed column share', async () => {
  // `table-layout: fixed` sizes every column from the allocation, not from its content, so these
  // 300px/350px headers spill out of an even ~100px share instead of widening their columns. The
  // table's own box then always matches the container, and a reconstruction of the fully-visible
  // width from those shares re-admits the very columns that just overflowed.
  const el = await fixture<LyraTable<Row>>(
    html`<lr-table layout="fixed" style="display: block; inline-size: 300px;"></lr-table>`
  );
  const churn = watchPriorityChurn(el);
  try {
    el.columns = priorityColumns;
    el.rows = rows;
    for (let frame = 0; frame < 6; frame++) {
      await nextPriorityFrame();
      expect(el.isConnected, 'priority hiding must settle without a hide/reveal loop').to.be.true;
    }
    const base = el.shadowRoot!.querySelector<HTMLElement>('[part="base"]')!;
    const low = el.shadowRoot!.querySelector<HTMLElement>('th[data-priority="low"]')!;
    expect(el.hasHiddenPriorityColumns).to.be.true;
    expect(getComputedStyle(low).display).to.equal('none');
    const settled = churn.count();
    const settledMedium = base.hasAttribute('data-hide-priority-medium');
    for (let frame = 0; frame < 6; frame++) {
      await nextPriorityFrame();
      expect(churn.count(), 'the settled decision must not flip on later layout passes').to.equal(settled);
      expect(base.hasAttribute('data-hide-priority-low')).to.be.true;
      expect(base.hasAttribute('data-hide-priority-medium')).to.equal(settledMedium);
    }

    // A real allocation change is still honored in both directions.
    el.style.inlineSize = '2400px';
    await waitUntil(() => !el.hasHiddenPriorityColumns, 'priority columns did not return after widening');
    for (const header of el.shadowRoot!.querySelectorAll<HTMLElement>('th[data-priority]')) {
      expect(getComputedStyle(header).display).to.not.equal('none');
    }
    el.style.inlineSize = '300px';
    await waitUntil(() => el.hasHiddenPriorityColumns, 'priority columns did not hide again after narrowing');
    for (let frame = 0; frame < 3; frame++) {
      await nextPriorityFrame();
      expect(el.isConnected, 'narrowing again must settle without a hide/reveal loop').to.be.true;
    }
    expect(getComputedStyle(low).display).to.equal('none');
  } finally {
    churn.disconnect();
  }
});

it('settles when revealing a priority column shrinks the table allocation itself', async () => {
  // Models a page scrollbar that only appears while every column renders: the host is narrower
  // while nothing is hidden than while a tier is. The full set overflows the narrower allocation,
  // so the only stable answer is to keep the tier hidden rather than re-admit it each time hiding
  // it hands the room back.
  const wrapper = await fixture(html`<div>
    <style>
      .shrinks-on-reveal {
        display: block;
        inline-size: var(--revealed-inline-size);
      }
      .shrinks-on-reveal[has-hidden-priority-columns] {
        inline-size: var(--hidden-inline-size);
      }
    </style>
    <lr-table
      class="shrinks-on-reveal"
      priority-columns-visible
      style="--revealed-inline-size: 100px; --hidden-inline-size: 100px"
      .columns=${[
        { key: 'name', label: 'Name', headerCell: forcedWidthHeaderCell(200, 'Name'), cell: (row: Row) => row.name },
        { key: 'id', label: 'Id', priority: 'low', headerCell: forcedWidthHeaderCell(200, 'Id'), cell: (row: Row) => row.id },
      ] satisfies TableColumn<Row>[]}
      .rows=${rows}
    ></lr-table>
  </div>`);
  const el = wrapper.querySelector('lr-table') as LyraTable<Row>;
  await el.updateComplete;
  await nextPriorityFrame();
  const base = el.shadowRoot!.querySelector<HTMLElement>('[part="base"]')!;
  // Derived from rendered geometry so font metrics and borders can vary by engine.
  const fullWidth = base.scrollWidth;
  const borderWidth = el.getBoundingClientRect().width - base.clientWidth;
  el.style.setProperty('--revealed-inline-size', `${fullWidth - 12 + borderWidth}px`);
  el.style.setProperty('--hidden-inline-size', `${fullWidth + 12 + borderWidth}px`);
  await nextPriorityFrame();

  const churn = watchPriorityChurn(el);
  try {
    el.priorityColumnsVisible = false;
    for (let frame = 0; frame < 6; frame++) {
      await nextPriorityFrame();
      expect(el.isConnected, 'priority hiding must settle without a hide/reveal loop').to.be.true;
    }
    expect(el.hasHiddenPriorityColumns).to.be.true;
    const settled = churn.count();
    for (let frame = 0; frame < 4; frame++) {
      await nextPriorityFrame();
      expect(churn.count(), 'the settled decision must not flip on later layout passes').to.equal(settled);
    }
    const low = el.shadowRoot!.querySelector<HTMLElement>('th[data-priority="low"]')!;
    expect(getComputedStyle(low).display).to.equal('none');

    // Once the allocation genuinely grows past both sizes, the column returns.
    el.style.setProperty('--hidden-inline-size', '1200px');
    el.style.setProperty('--revealed-inline-size', '1200px');
    await waitUntil(() => !el.hasHiddenPriorityColumns, 'the column did not return after widening');
    expect(getComputedStyle(low).display).to.not.equal('none');
  } finally {
    churn.disconnect();
  }
});

it('keeps hiding and re-admitting declared-width priority columns by their declared widths', async () => {
  // Declared widths already select `table-layout: fixed`, and their column boxes -- unlike an even
  // share -- do not depend on the allocation, so this path must keep its existing thresholds.
  const el = await fixture<LyraTable<Row>>(html`<lr-table style="display: block; inline-size: 500px;"></lr-table>`);
  const churn = watchPriorityChurn(el);
  try {
    el.columns = [
      { key: 'name', label: 'Name', width: '200px', cell: (row) => row.name },
      { key: 'score', label: 'Score', width: '200px', cell: (row) => row.score },
      { key: 'id', label: 'Id', priority: 'low', width: '200px', cell: (row) => row.id },
    ];
    el.rows = rows;
    await waitUntil(() => el.hasHiddenPriorityColumns, 'the low column did not hide in a narrow container');
    const low = el.shadowRoot!.querySelector<HTMLElement>('th[data-priority="low"]')!;
    expect(getComputedStyle(low).display).to.equal('none');
    for (let frame = 0; frame < 4; frame++) {
      await nextPriorityFrame();
      expect(el.isConnected).to.be.true;
      expect(el.hasHiddenPriorityColumns).to.be.true;
    }

    el.style.inlineSize = '800px';
    await waitUntil(() => !el.hasHiddenPriorityColumns, 'the low column did not return after widening');
    expect(getComputedStyle(low).display).to.not.equal('none');

    el.style.inlineSize = '500px';
    await waitUntil(() => el.hasHiddenPriorityColumns, 'the low column did not hide again after narrowing');
    expect(churn.count()).to.equal(3);
  } finally {
    churn.disconnect();
  }
});

it('never hides a column with no priority declared', async () => {
  const el = (await fixture(html`<lr-table style="display: block; width: 300px;"></lr-table>`)) as LyraTable<Row>;
  el.columns = priorityColumns;
  el.rows = rows;
  await el.updateComplete;
  // Waits for the settled, genuinely-hidden state (both priority tiers overflow at 300px, per
  // `priorityColumns`' forced widths) so this actually exercises "hidden columns coexist with an
  // always-visible one", not just "nothing has been measured yet".
  await waitUntil(() => el.hasHiddenPriorityColumns === true);
  const nameHeader = el.shadowRoot!.querySelector('[part="header-cell"]') as HTMLElement;
  expect(nameHeader.hasAttribute('data-priority')).to.be.false;
  expect(getComputedStyle(nameHeader).display).to.not.equal('none');
});

it('does not render [part="reveal-columns-button"] when a wide container has no hidden priority column', async () => {
  const el = (await fixture(html`<lr-table style="display: block; width: 1000px;"></lr-table>`)) as LyraTable<Row>;
  el.columns = priorityColumns;
  el.rows = rows;
  await el.updateComplete;

  const lowHeader = el.shadowRoot!.querySelector('[part="header-cell"][data-priority="low"]') as HTMLElement;
  expect(getComputedStyle(lowHeader).display).to.not.equal('none');
  expect((el.shadowRoot!.querySelector('[part="reveal-columns-button"]')) == null).to.be.true;
  expect(el.hasHiddenPriorityColumns).to.be.false;
  expect(el.hasAttribute('has-hidden-priority-columns')).to.be.false;
});

it('renders [part="reveal-columns-button"] and sets hasHiddenPriorityColumns when a priority column is hidden', async () => {
  const el = (await fixture(html`<lr-table style="display: block; width: 300px;"></lr-table>`)) as LyraTable<Row>;
  el.columns = priorityColumns;
  el.rows = rows;
  await el.updateComplete;
  // The real hidden-state is measured (offsetParent) after render, in
  // updated() — self-corrects a frame later than the initial paint, mirroring
  // lite-chart.class.ts's plotWidth/plotHeight ResizeObserver settle pattern, so
  // poll for the settled state instead of assuming a single updateComplete
  // covers the resulting cascaded update.
  await waitUntil(() => el.hasHiddenPriorityColumns === true);

  expect(el.shadowRoot!.querySelector('[part="reveal-columns-button"]')).to.exist;
  expect(el.hasAttribute('has-hidden-priority-columns')).to.be.true;
});

it('priorityColumnsVisible is a public, reflected property that stays in sync with the reveal button', async () => {
  const el = (await fixture(html`<lr-table style="display: block; width: 300px;"></lr-table>`)) as LyraTable<Row>;
  el.columns = priorityColumns;
  el.rows = rows;
  await el.updateComplete;
  await waitUntil(() => el.hasHiddenPriorityColumns === true);

  expect(el.priorityColumnsVisible).to.be.false;
  expect(el.hasAttribute('priority-columns-visible')).to.be.false;

  const revealButton = el.shadowRoot!.querySelector('[part="reveal-columns-button"]') as HTMLElement;
  revealButton.click();
  await el.updateComplete;
  expect(el.priorityColumnsVisible).to.be.true;
  expect(el.hasAttribute('priority-columns-visible')).to.be.true;

  revealButton.click();
  await el.updateComplete;
  expect(el.priorityColumnsVisible).to.be.false;
  expect(el.hasAttribute('priority-columns-visible')).to.be.false;
});

it('emits lr-priority-columns-visibility-change with the new state whenever the reveal button is toggled', async () => {
  const el = (await fixture(html`<lr-table style="display: block; width: 300px;"></lr-table>`)) as LyraTable<Row>;
  el.columns = priorityColumns;
  el.rows = rows;
  await el.updateComplete;
  await waitUntil(() => el.hasHiddenPriorityColumns === true);

  const events: boolean[] = [];
  el.addEventListener('lr-priority-columns-visibility-change', (e) =>
    events.push((e as CustomEvent).detail.visible)
  );
  const revealButton = el.shadowRoot!.querySelector('[part="reveal-columns-button"]') as HTMLElement;
  revealButton.click();
  await el.updateComplete;
  revealButton.click();
  await el.updateComplete;

  expect(events).to.deep.equal([true, false]);
});

it('restores a priorityColumnsVisible preference from the initial property/attribute', async () => {
  const el = (await fixture(
    html`<lr-table style="display: block; width: 300px;" priority-columns-visible></lr-table>`
  )) as LyraTable<Row>;
  el.columns = priorityColumns;
  el.rows = rows;
  await el.updateComplete;

  expect(el.priorityColumnsVisible).to.be.true;
  const lowHeader = el.shadowRoot!.querySelector('[part="header-cell"][data-priority="low"]') as HTMLElement;
  expect(getComputedStyle(lowHeader).display).to.not.equal('none');

  await waitUntil(() => el.shadowRoot!.querySelector('[part="reveal-columns-button"]') !== null);
  const revealButton = el.shadowRoot!.querySelector('[part="reveal-columns-button"]') as HTMLElement;
  expect(revealButton.getAttribute('aria-expanded')).to.equal('true');
});

it('persists and restores priorityColumnsVisible via storage-key', async () => {
  const key = `lr-test-table-${Math.random()}`;
  const fullKey = `lr-table:${key}`;
  localStorage.removeItem(fullKey);
  try {
    const el = await fixture<LyraTable<Row>>(html`<lr-table storage-key=${key}></lr-table>`);
    // The first `updated()` pass only flips the `persistReady` gate; the write happens on the
    // *next* pass. Set the property, then wait until the value has actually landed in storage
    // before remounting -- asserting the write flushed removes any dependence on update timing
    // (this test previously never reached its body under strict console, so the race was hidden).
    el.priorityColumnsVisible = true;
    await el.updateComplete;
    await waitUntil(() => localStorage.getItem(fullKey) !== null, 'priorityColumnsVisible was never persisted');
    el.remove();

    const restored = await fixture<LyraTable<Row>>(html`<lr-table storage-key=${key}></lr-table>`);
    expect(restored.priorityColumnsVisible).to.be.true;
  } finally {
    localStorage.removeItem(fullKey);
  }
});

it('never renders [part="reveal-columns-button"] without priority columns', async () => {
  const el = (await fixture(html`<lr-table style="display: block; width: 300px;"></lr-table>`)) as LyraTable<Row>;
  el.columns = columns; // no priority columns
  el.rows = rows;
  await el.updateComplete;

  expect((el.shadowRoot!.querySelector('[part="reveal-columns-button"]')) == null).to.be.true;
  expect(el.hasHiddenPriorityColumns).to.be.false;
});

it("gives a sticky column's header and cell the sticky positioning attribute and styles", async () => {
  const stickyColumns: TableColumn<Row>[] = [
    { key: 'name', label: 'Name', sticky: 'start', cell: (r) => r.name },
    { key: 'score', label: 'Score', align: 'end', cell: (r) => r.score },
  ];
  const el = (await fixture(html`<lr-table></lr-table>`)) as LyraTable<Row>;
  el.columns = stickyColumns;
  el.rows = rows;
  await el.updateComplete;

  const stickyHeader = el.shadowRoot!.querySelector('[part="header-cell"]') as HTMLElement;
  const stickyCell = el.shadowRoot!.querySelector('[part="cell"]') as HTMLElement;
  const nonStickyHeader = el.shadowRoot!.querySelectorAll('[part="header-cell"]')[1] as HTMLElement;

  expect(stickyHeader.hasAttribute('data-sticky')).to.be.true;
  expect(stickyCell.hasAttribute('data-sticky')).to.be.true;
  expect(nonStickyHeader.hasAttribute('data-sticky')).to.be.false;

  expect(getComputedStyle(stickyHeader).position).to.equal('sticky');
  expect(getComputedStyle(stickyCell).position).to.equal('sticky');
  expect(getComputedStyle(stickyCell).insetInlineStart).to.equal('0px');
  expect(getComputedStyle(stickyCell).boxShadow).to.not.equal('none');
});

it('fails closed for the removed boolean sticky form', async () => {
  const stickyColumns = [
    { key: 'name', label: 'Name', sticky: true, cell: (r: Row) => r.name } as unknown as TableColumn<Row>,
  ];
  const el = (await fixture(html`<lr-table></lr-table>`)) as LyraTable<Row>;
  el.columns = stickyColumns;
  el.rows = rows;
  await el.updateComplete;
  const stickyHeader = el.shadowRoot!.querySelector('[part="header-cell"]') as HTMLElement;
  expect(stickyHeader.hasAttribute('data-sticky')).to.equal(false);
});

it("pins a sticky: 'end' column's header and cell to the inline-end edge instead of inline-start", async () => {
  const stickyEndColumns: TableColumn<Row>[] = [
    { key: 'name', label: 'Name', cell: (r) => r.name },
    {
      key: 'score',
      label: 'Score',
      align: 'end',
      sticky: 'end',
      cell: (r) => r.score,
    },
  ];
  const el = (await fixture(html`<lr-table></lr-table>`)) as LyraTable<Row>;
  el.columns = stickyEndColumns;
  el.rows = rows;
  await el.updateComplete;

  const stickyHeader = el.shadowRoot!.querySelectorAll('[part="header-cell"]')[1] as HTMLElement;
  const stickyCell = el.shadowRoot!.querySelectorAll('[part="cell"]')[1] as HTMLElement;

  expect(stickyHeader.getAttribute('data-sticky')).to.equal('end');
  expect(getComputedStyle(stickyHeader).position).to.equal('sticky');
  expect(getComputedStyle(stickyCell).insetInlineEnd).to.equal('0px');
});

it('keeps a sticky header/cell at the plain surface background when no row state applies (unstyled regression)', async () => {
  const stickyColumns: TableColumn<Row>[] = [
    { key: 'name', label: 'Name', sticky: 'start', cell: (r) => r.name },
    { key: 'score', label: 'Score', align: 'end', cell: (r) => r.score },
  ];
  const el = (await fixture(html`<lr-table></lr-table>`)) as LyraTable<Row>;
  el.columns = stickyColumns;
  el.rows = rows;
  await el.updateComplete;

  // rows[1] ('b') is the second rendered row, so it never receives the internal stripe marker
  // (entryIndex % 2 === 0 only), and selection/hover are untouched -- a genuinely plain row.
  const plainRow = el.shadowRoot!.querySelectorAll('[part="row"]')[1] as HTMLElement;
  expect(plainRow.hasAttribute('data-stripe')).to.be.false;
  const stickyCell = plainRow.querySelector('[part="cell"][data-sticky]') as HTMLElement;
  const stickyHeader = el.shadowRoot!.querySelector('[part="header-cell"][data-sticky]') as HTMLElement;
  // The non-sticky header cell still declares the unconditional plain background this library
  // shipped before the fix, so it is a stable, independent reference for "unchanged".
  const plainHeader = el.shadowRoot!.querySelectorAll('[part="header-cell"]')[1] as HTMLElement;
  const surfaceBg = getComputedStyle(plainHeader).backgroundColor;

  expect(getComputedStyle(stickyHeader).backgroundColor).to.equal(surfaceBg);
  expect(getComputedStyle(stickyCell).backgroundColor).to.equal(surfaceBg);
});

it("gives a sticky cell in a striped row the row's stripe background instead of the flat surface color", async () => {
  const stickyColumns: TableColumn<Row>[] = [
    { key: 'name', label: 'Name', sticky: 'start', cell: (r) => r.name },
    { key: 'score', label: 'Score', align: 'end', cell: (r) => r.score },
  ];
  const el = (await fixture(
    html`<lr-table style="--lr-table-row-stripe-bg: rgb(9, 9, 9);"></lr-table>`,
  )) as LyraTable<Row>;
  el.columns = stickyColumns;
  el.rows = rows;
  await el.updateComplete;

  // rows[0] ('a') is the first rendered row, which carries the internal stripe marker.
  const stripedRow = el.shadowRoot!.querySelectorAll('[part="row"]')[0] as HTMLElement;
  expect(stripedRow.hasAttribute('data-stripe')).to.be.true;
  const stickyCell = stripedRow.querySelector('[part="cell"][data-sticky]') as HTMLElement;

  expect(getComputedStyle(stripedRow).backgroundColor).to.equal('rgb(9, 9, 9)');
  expect(getComputedStyle(stickyCell).backgroundColor).to.equal('rgb(9, 9, 9)');
});

it("gives a sticky cell in a hovered row the row's hover background instead of the flat surface color", async () => {
  const stickyColumns: TableColumn<Row>[] = [
    { key: 'name', label: 'Name', sticky: 'start', cell: (r) => r.name },
    { key: 'score', label: 'Score', align: 'end', cell: (r) => r.score },
  ];
  const el = (await fixture(html`<lr-table></lr-table>`)) as LyraTable<Row>;
  el.columns = stickyColumns;
  el.rows = rows;
  await el.updateComplete;

  const plainRow = el.shadowRoot!.querySelectorAll('[part="row"]')[1] as HTMLElement;
  const stickyCell = plainRow.querySelector('[part="cell"][data-sticky]') as HTMLElement;
  const before = getComputedStyle(stickyCell).backgroundColor;

  try {
    // `hoverUntilMatched` re-reads the rect and re-dispatches until `:hover` matches the cell: a
    // single move resolves before the engine has necessarily processed the pointer event, and a
    // late layout settle can slide the sticky cell out from under the dispatched position.
    await hoverUntilMatched(stickyCell, 'the sticky cell never took the pointer');
    await waitUntil(
      () => getComputedStyle(stickyCell).backgroundColor !== before,
      'hovered sticky cell never picked up the row hover background',
    );
    expect(getComputedStyle(stickyCell).backgroundColor).to.equal(getComputedStyle(plainRow).backgroundColor);
  } finally {
    await resetMouse();
  }
});

it('paints the heat tint and the editable hover fill on a sticky cell like on a non-sticky one', async () => {
  const mixed: TableColumn<Row>[] = [
    { key: 'name', label: 'Name', sticky: 'start', cell: (r) => r.name },
    { key: 'score', label: 'Score', sticky: 'end', heatValue: (r) => r.score, editTrigger: 'double-click', editType: 'number', editValue: (r) => r.score, cell: (r) => r.score },
    { key: 'plain', label: 'Plain', heatValue: (r) => r.score, editTrigger: 'double-click', editType: 'number', editValue: (r) => r.score, cell: (r) => r.score },
  ];
  const el = (await fixture(html`<lr-table></lr-table>`)) as LyraTable<Row>;
  el.columns = mixed;
  el.rows = rows;
  el.rowKey = (r) => r.id;
  await el.updateComplete;
  const row = el.shadowRoot!.querySelectorAll('[part="row"]')[1] as HTMLElement;
  const sticky = row.querySelector('[part="cell"][data-sticky][data-heat]') as HTMLElement;
  const plain = row.querySelector('[part="cell"][data-heat]:not([data-sticky])') as HTMLElement;
  expect(getComputedStyle(sticky).backgroundColor).to.equal(getComputedStyle(plain).backgroundColor);
  expect(getComputedStyle(sticky).backgroundColor).to.not.equal(getComputedStyle(row).backgroundColor);

  // Heat-free editable columns: hover feedback on the pinned cell matches the unpinned one.
  const editable: TableColumn<Row>[] = [
    { key: 'score', label: 'Score', sticky: 'start', editTrigger: 'double-click', editType: 'number', editValue: (r) => r.score, cell: (r) => r.score },
    { key: 'plain', label: 'Plain', editTrigger: 'double-click', editType: 'number', editValue: (r) => r.score, cell: (r) => r.score },
  ];
  el.columns = editable;
  await el.updateComplete;
  const cells = el.shadowRoot!.querySelectorAll('[part="row"]')[1]!.querySelectorAll<HTMLElement>('[part="cell"][data-editable]');
  const [pinned, loose] = [cells[0]!, cells[1]!];
  const probe = document.createElement('div');
  probe.style.background = 'var(--lr-color-brand-quiet)';
  document.body.append(probe);
  const expected = getComputedStyle(probe).backgroundColor;
  probe.remove();
  try {
    await hoverUntilMatched(loose, 'the plain editable cell never took the pointer');
    await waitUntil(() => getComputedStyle(loose).backgroundColor === expected, 'the plain editable cell never showed its hover fill');
    await hoverUntilMatched(pinned, 'the sticky editable cell never took the pointer');
    await waitUntil(() => getComputedStyle(pinned).backgroundColor === expected, 'the sticky editable cell never showed its own hover fill');
  } finally {
    await resetMouse();
  }
});

it('honors an override of --lr-table-cell-padding-compact on group-cell/footer-cell independently of --lr-table-cell-padding, preserving the tighter block/inline shorthand by default (unset-regression)', async () => {
  const columnsWithFooter: TableColumn<Row>[] = [
    { key: 'name', label: 'Name', cell: (r) => r.name, footer: () => 'Total' },
    { key: 'score', label: 'Score', align: 'end', cell: (r) => r.score },
  ];
  const el = (await fixture(html`<lr-table></lr-table>`)) as LyraTable<Row>;
  el.columns = columnsWithFooter;
  el.rows = rows;
  el.groupBy = (r) => (r.score > 2 ? 'Passing' : 'Needs review');
  await el.updateComplete;

  const groupCell = el.shadowRoot!.querySelector('[part="group-cell"]') as HTMLElement;
  const footerCell = el.shadowRoot!.querySelector('[part="footer-cell"]') as HTMLElement;
  const bodyCell = el.shadowRoot!.querySelector('[part="cell"]') as HTMLElement;

  // Default (unset): still the historical two-value shorthand -- tighter block spacing than
  // inline, and identical between the two parts that share the hook.
  expect(getComputedStyle(groupCell).paddingTop).to.equal(getComputedStyle(footerCell).paddingTop);
  expect(getComputedStyle(groupCell).paddingLeft).to.equal(getComputedStyle(footerCell).paddingLeft);
  expect(getComputedStyle(groupCell).paddingTop).to.not.equal(getComputedStyle(groupCell).paddingLeft);

  el.style.setProperty('--lr-table-cell-padding-compact', '3px 7px');
  await el.updateComplete;

  for (const target of [groupCell, footerCell]) {
    expect(getComputedStyle(target).paddingTop).to.equal('3px');
    expect(getComputedStyle(target).paddingLeft).to.equal('7px');
  }
  // Unaffected: the ordinary body cell reads --lr-table-cell-padding, a separate hook.
  expect(getComputedStyle(bodyCell).paddingTop).to.not.equal('3px');
});

it('stops observing removed sticky headers when sticky columns are replaced', async () => {
  const el = (await fixture(html`<lr-table></lr-table>`)) as LyraTable<Row>;
  el.columns = [
    { key: 'name', label: 'Name', sticky: 'start', cell: (r) => r.name },
    { key: 'score', label: 'Score', sticky: 'start', cell: (r) => r.score },
  ];
  el.rows = rows;
  await el.updateComplete;
  el.columns = columns;
  await el.updateComplete;
  expect(el.shadowRoot!.querySelectorAll('th[data-col-key]').length).to.equal(2);
});

it('offsets a second sticky column past the first instead of overlapping at inset 0', async () => {
  const stickyColumns: TableColumn<Row>[] = [
    { key: 'name', label: 'Name', sticky: 'start', cell: (r) => r.name },
    { key: 'score', label: 'Score', sticky: 'start', cell: (r) => r.score },
  ];
  const el = (await fixture(html`<lr-table></lr-table>`)) as LyraTable<Row>;
  el.columns = stickyColumns;
  el.rows = rows;
  await el.updateComplete;
  const cells = el.shadowRoot!.querySelectorAll('[part="header-cell"][data-sticky]');
  const first = getComputedStyle(cells[0]!).insetInlineStart;
  const second = getComputedStyle(cells[1]!).insetInlineStart;
  expect(first).to.not.equal(second);
});

it('does not trigger a Lit "scheduled an update after an update completed" dev warning when a priority column transitions to actually-hidden', async () => {
  // Reset Lit's own dedupe set first so this doesn't silently pass just
  // because an earlier test in this file (or another file in the same
  // browser session) already tripped -- and thus suppressed -- the exact
  // same warning string. Same guard chip-group.test.ts's/toast-item.test.ts's
  // equivalent tests use.
  const globalWarnings = (globalThis as { litIssuedWarnings?: Set<string> }).litIssuedWarnings;
  if (globalWarnings) {
    [...globalWarnings].filter((w) => w.includes('scheduled an update')).forEach((w) => globalWarnings.delete(w));
  }

  const originalWarn = console.warn;
  const calls: unknown[][] = [];
  console.warn = (...args: unknown[]) => calls.push(args);
  try {
    const el = (await fixture(html`<lr-table style="display: block; width: 300px;"></lr-table>`)) as LyraTable<Row>;
    el.columns = priorityColumns;
    el.rows = rows;
    await el.updateComplete;
    // recomputeColumnsHidden() runs a frame after the initial paint (see the
    // sibling hidden-priority tests above) -- wait for the settled state so the
    // synchronous-mutation-inside-updated() warning (if any) has had a chance
    // to fire before asserting on it.
    await waitUntil(() => el.hasHiddenPriorityColumns === true);
  } finally {
    console.warn = originalWarn;
  }

  const messages = calls.flat().map(String);
  expect(messages.some((m) => m.includes('scheduled an update'))).to.be.false;
});

it('rejects a column width that would inject extra declarations into the col element', async () => {
  const el = (await fixture(html`<lr-table aria-label="Scores"></lr-table>`)) as LyraTable<Row>;
  el.columns = [
    {
      key: 'name',
      label: 'Name',
      cell: (r: Row) => r.name,
      width: '10rem;background-image:url(https://example.test/b.png)',
    },
    { key: 'score', label: 'Score', cell: (r: Row) => r.score, width: '8rem' },
  ];
  el.rows = rows;
  await el.updateComplete;
  const cols = [...el.shadowRoot!.querySelectorAll<HTMLElement>('col')];
  expect(cols[0]!.style.backgroundImage, 'no injected paint server').to.equal('');
  expect(cols[0]!.style.getPropertyValue('inline-size').trim(), 'the unsafe width is dropped').to.equal('');
  expect(cols[1]!.style.getPropertyValue('inline-size').trim()).to.equal('8rem');
});

it('keeps capped paginated rows and expanded details from extending the outer page', async () => {
  const el = await fixture<LyraTable<Row>>(html`
    <lr-table page-size="50" style="--lr-table-max-height: 220px; inline-size: 320px; max-inline-size: 100%"></lr-table>
  `);
  el.columns = columns;
  const allRows = Array.from({ length: 100 }, (_, index) => ({ id: String(index + 1), name: `Account ${index + 1}`, score: index }));
  el.rows = allRows;
  await el.updateComplete;
  const pagination = el.shadowRoot!.querySelector('lr-pagination') as HTMLElement & { updateComplete: Promise<boolean> };
  await pagination.updateComplete;
  const base = el.shadowRoot!.querySelector<HTMLElement>('[part="base"]')!;
  const documentLimit = () => Math.max(innerHeight, Math.ceil(el.getBoundingClientRect().bottom + scrollY) + 20);
  expect(base.scrollHeight).to.be.greaterThan(base.clientHeight);
  expect(document.documentElement.scrollHeight, 'pagination mirror must stay inside the capped table').to.be.at.most(documentLimit());
  el.style.inlineSize = '1200px';
  expect(document.documentElement.scrollHeight).to.be.at.most(documentLimit());
  el.expandedContent = () => html`<div style="block-size: 600px">Expanded account details</div>`;
  el.rowKey = (row) => row.id;
  el.expandedRowKeys = new Set(['1']);
  await el.updateComplete;
  expect(el.shadowRoot!.querySelectorAll('[part="expanded-row"]').length).to.equal(1);
  expect(document.documentElement.scrollHeight).to.be.at.most(documentLimit());
  base.scrollTop = base.scrollHeight;
  expect(base.scrollTop).to.be.greaterThan(0);
  el.filterable = true;
  el.filterText = 'no matching account';
  await el.updateComplete;
  expect(el.shadowRoot!.querySelectorAll('[part="row"]').length).to.equal(0);
  expect(document.documentElement.scrollHeight).to.be.at.most(documentLimit());
  el.filterText = '';
  for (const visibleRows of [allRows.slice(0, 2), []]) {
    el.expandedRowKeys = new Set();
    el.rows = visibleRows;
    await el.updateComplete;
    expect(document.documentElement.scrollHeight).to.be.at.most(documentLimit());
  }
});

it('collapses and restores priority body columns without a header row', async () => {
  const el = (await fixture(html`
    <lr-table caption="Accounts" without-header-row style="display:block;width:250px"></lr-table>
  `)) as LyraTable<Row>;
  el.columns = [
    { key: 'name', label: 'Name', width: '180px', cell: row => row.name },
    { key: 'score', label: 'Score', width: '160px', priority: 'low', cell: row => row.score },
  ];
  el.rows = rows;
  await el.updateComplete;
  const root = el.shadowRoot!;
  const score = () => root.querySelector<HTMLElement>('tbody [data-col-key="score"]')!;
  expect(root.querySelector('thead') === null).to.equal(true);
  await waitUntil(() => el.hasHiddenPriorityColumns && getComputedStyle(score()).display === 'none');
  expect(getComputedStyle(root.querySelector('tbody [data-col-key="name"]')!).display).to.equal('table-cell');

  el.style.width = '500px';
  await waitUntil(() => !el.hasHiddenPriorityColumns && getComputedStyle(score()).display === 'table-cell');
  expect(root.querySelector('[part="reveal-columns-button"]') === null).to.equal(true);
});
