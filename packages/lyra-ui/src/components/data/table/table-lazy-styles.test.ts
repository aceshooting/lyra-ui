import { expect, fixture, html, waitUntil } from '@open-wc/testing';
import { enterForcedColors, setForcedColors } from '../../../../test/wtr-media.js';
import { hoverUntilMatched, resetMouse } from '../../../../test/wtr-mouse.js';
import '../../lr-table.js';
import type { LyraTable, TableColumn } from './table.class.js';
import { TABLE_FEATURE_SHEETS } from './table-lifecycle.js';

interface Row {
  readonly id: string;
  readonly name: string;
  readonly status: string;
}

const ROWS: readonly Row[] = [
  { id: '1', name: 'Alpha', status: 'open' },
  { id: '2', name: 'Beta', status: 'closed' },
];

const STATIC_COLUMNS: readonly TableColumn<Row>[] = [
  { key: 'name', label: 'Name', cell: (row) => row.name },
  { key: 'status', label: 'Status', cell: (row) => row.status },
];

const EDITABLE_COLUMNS: readonly TableColumn<Row>[] = [
  { key: 'name', label: 'Name', editTrigger: 'always' },
  {
    key: 'status',
    label: 'Status',
    editTrigger: 'always',
    editType: 'select',
    editOptions: [
      { value: 'open', label: 'Open' },
      { value: 'closed', label: 'Closed' },
    ],
  },
];

describe('lr-table lazy feature stylesheets', () => {
  it('omits optional editing and control stylesheets on a read-only table and adopts them on activation', async () => {
    const el = await fixture<LyraTable<Row>>(html`
      <lr-table aria-label="Items" .columns=${STATIC_COLUMNS} .rows=${ROWS}></lr-table>
    `);
    await el.updateComplete;
    const baseSheetCount = el.shadowRoot!.adoptedStyleSheets.length;

    // Enabling inline editing adopts the editing stylesheet and styles cell editors.
    el.columns = EDITABLE_COLUMNS;
    await el.updateComplete;
    expect(el.shadowRoot!.adoptedStyleSheets.length).to.equal(baseSheetCount + 1);
    const selectEditor = el.shadowRoot!.querySelector<HTMLSelectElement>('select[part="cell-editor"]')!;
    expect(getComputedStyle(selectEditor).appearance).to.equal('none');
    expect(getComputedStyle(selectEditor).cursor).to.equal('pointer');

    // Enabling hasMore adopts the optional controls stylesheet and styles [part="more-button"].
    el.hasMore = true;
    await el.updateComplete;
    expect(el.shadowRoot!.adoptedStyleSheets.length).to.equal(baseSheetCount + 2);
    const moreButton = el.shadowRoot!.querySelector<HTMLButtonElement>('[part="more-button"]')!;
    expect(getComputedStyle(moreButton).display).to.equal('block');
    expect(getComputedStyle(moreButton).cursor).to.equal('pointer');
  });

  it('shows the styled filter with the first render, without rendering the rows again', async () => {
    let cells = 0;
    const el = await fixture<LyraTable<Row>>(html`<lr-table aria-label="Items" filterable
      .columns=${[{ key: 'name', label: 'Name', cell: (row: Row) => { cells += 1; return row.name; } }]} .rows=${ROWS}></lr-table>`);
    await el.updateComplete;
    const filterLabel = el.shadowRoot!.querySelector<HTMLElement>('[part="filter-label"]')!;
    expect(getComputedStyle(filterLabel).display).to.equal('flex');
    expect(cells).to.equal(ROWS.length);
  });

  it('does not re-render priority rows on a wide viewport when table-controls.styles loads with no controls UI', async () => {
    const controlsSheet = TABLE_FEATURE_SHEETS.controls as { css?: string };
    const previousCss = controlsSheet.css;
    delete controlsSheet.css;
    try {
      let cells = 0;
      const wideCols: readonly TableColumn<Row>[] = [
        { key: 'name', label: 'Name', cell: (row: Row) => { cells += 1; return row.name; } },
        { key: 'status', label: 'Status', priority: 'low', cell: (row: Row) => row.status },
      ];
      const wide = await fixture<LyraTable<Row>>(html`<lr-table
        aria-label="Wide priority"
        style="display: block; width: 1000px;"
        .columns=${wideCols}
        .rows=${ROWS}
      ></lr-table>`);
      await wide.updateComplete;
      expect(controlsSheet.css !== undefined, 'controls sheet loaded').to.equal(true);
      expect(wide.shadowRoot!.querySelector('[part="reveal-columns-button"]') === null).to.equal(true);
      expect(cells, 'wide priority table renders each row once').to.equal(ROWS.length);

      // On a narrow viewport with cold controls styles, priority overflow still renders the styled toggle.
      delete controlsSheet.css;
      const narrowCols: readonly TableColumn<Row>[] = [
        { key: 'name', label: 'Name', width: '220px', cell: (row: Row) => row.name },
        { key: 'status', label: 'Status', priority: 'low', width: '220px', cell: (row: Row) => row.status },
      ];
      const narrow = await fixture<LyraTable<Row>>(html`<lr-table
        aria-label="Narrow priority"
        style="display: block; width: 300px;"
        .columns=${narrowCols}
        .rows=${ROWS}
      ></lr-table>`);
      await narrow.updateComplete;
      await waitUntil(() => narrow.shadowRoot!.querySelector('[part="reveal-columns-button"]') !== null);
      const toggle = narrow.shadowRoot!.querySelector<HTMLButtonElement>('[part="reveal-columns-button"]')!;
      expect(narrow.hasHiddenPriorityColumns).to.equal(true);
      expect(getComputedStyle(toggle).cursor).to.equal('pointer');
    } finally {
      if (previousCss !== undefined) controlsSheet.css = previousCss;
    }
  });

  it('retains adopted filter and editing styles across cross-document adoptedCallback()', async () => {
    const el = await fixture<LyraTable<Row>>(html`
      <lr-table aria-label="Adoptable" filterable .columns=${EDITABLE_COLUMNS} .rows=${ROWS}></lr-table>
    `);
    await el.updateComplete;

    const iframe = document.createElement('iframe');
    document.body.append(iframe);
    try {
      const iframeDoc = iframe.contentDocument!;
      iframeDoc.body.append(iframeDoc.adoptNode(el));
      await el.updateComplete;

      const iframeWin = iframe.contentWindow!;
      const filterLabel = el.shadowRoot!.querySelector<HTMLElement>('[part="filter-label"]')!;
      const selectEditor = el.shadowRoot!.querySelector<HTMLSelectElement>('select[part="cell-editor"]')!;
      expect(iframeWin.getComputedStyle(filterLabel).display).to.equal('flex');
      expect(iframeWin.getComputedStyle(selectEditor).appearance).to.equal('none');
    } finally {
      iframe.remove();
    }
  });

  it('hides the select edit sizer before editing styles load and waits for editing styles before measuring double-click priorities', async () => {
    const controlsSheet = TABLE_FEATURE_SHEETS.controls as { css?: string; load: () => Promise<string> };
    const editingSheet = TABLE_FEATURE_SHEETS.editing as { css?: string; load: () => Promise<string> };
    const previousControlsCss = controlsSheet.css;
    const previousEditingCss = editingSheet.css;
    const originalEditingLoad = editingSheet.load;
    let resolveEditing!: (css: string | Promise<string>) => void;
    let editingResolved = false;
    const deferredEditing = new Promise<string>((resolve) => {
      resolveEditing = (value) => {
        editingResolved = true;
        resolve(value);
      };
    });
    delete controlsSheet.css;
    delete editingSheet.css;
    editingSheet.load = () => deferredEditing;

    const selectOptions = [
      { value: 'a', label: 'Awaiting initial review' },
      { value: 'b', label: 'Scheduled for deployment' },
      { value: 'c', label: 'Verification in progress' },
      { value: 'd', label: 'Approved by maintainer' },
      { value: 'e', label: 'Archived after release' },
    ];
    const cols: readonly TableColumn<Row>[] = [
      {
        key: 'status',
        label: 'Status',
        editTrigger: 'double-click',
        editType: 'select',
        editOptions: selectOptions,
        cell: (row) => row.status,
      },
      { key: 'name', label: 'Name', priority: 'low', cell: (row) => row.name },
    ];

    try {
      const container = document.createElement('div');
      container.style.width = '460px';
      document.body.append(container);
      try {
        const el = document.createElement('lr-table') as LyraTable<Row>;
        el.setAttribute('aria-label', 'Deferred double-click editing');
        el.columns = cols;
        el.rows = ROWS;
        container.append(el);

        await waitUntil(
          () => el.shadowRoot?.querySelector('[data-edit-sizer]') !== null && controlsSheet.css !== undefined,
          'controls sheet and initial render never settled',
        );
        await new Promise<void>((resolve) => requestAnimationFrame(() => requestAnimationFrame(() => resolve())));

        const sizer = el.shadowRoot!.querySelector<HTMLElement>('[data-edit-sizer]')!;
        expect(sizer.getBoundingClientRect().height, 'edit sizer must not flash in header before editing sheet loads').to.equal(0);
        expect(getComputedStyle(sizer).visibility, 'edit sizer must stay hidden before editing sheet loads').to.equal('hidden');
        expect(el.hasHiddenPriorityColumns, 'priorities must not hide columns while editing styles are pending').to.equal(false);

        resolveEditing(originalEditingLoad());
        await el.updateComplete;
        await new Promise<void>((resolve) => requestAnimationFrame(() => resolve()));

        expect(editingSheet.css !== undefined, 'editing sheet adopted').to.equal(true);
        expect(el.hasHiddenPriorityColumns, 'styled double-click table fits without hiding priority column').to.equal(false);
        expect(el.shadowRoot!.querySelector('[part="reveal-columns-button"]') === null).to.equal(true);
      } finally {
        container.remove();
      }
    } finally {
      if (!editingResolved) resolveEditing(originalEditingLoad());
      await deferredEditing.catch(() => undefined);
      editingSheet.load = originalEditingLoad;
      if (previousEditingCss !== undefined) editingSheet.css = previousEditingCss;
      if (previousControlsCss !== undefined) controlsSheet.css = previousControlsCss;
    }
  });

  it('waits for editing styles before measuring editTrigger="always" priorities and measures once they arrive', async () => {
    const controlsSheet = TABLE_FEATURE_SHEETS.controls as { css?: string; load: () => Promise<string> };
    const editingSheet = TABLE_FEATURE_SHEETS.editing as { css?: string; load: () => Promise<string> };
    const previousControlsCss = controlsSheet.css;
    const previousEditingCss = editingSheet.css;
    const originalEditingLoad = editingSheet.load;
    let resolveEditing!: (css: string | Promise<string>) => void;
    let editingResolved = false;
    const deferredEditing = new Promise<string>((resolve) => {
      resolveEditing = (value) => {
        editingResolved = true;
        resolve(value);
      };
    });
    delete controlsSheet.css;
    delete editingSheet.css;
    editingSheet.load = () => deferredEditing;

    const alwaysCols: readonly TableColumn<Row>[] = [
      {
        key: 'status',
        label: 'Status',
        width: '120px',
        editTrigger: 'always',
        editType: 'select',
        reserveEditWidth: false,
        editOptions: [
          { value: 'open', label: 'Open' },
          {
            value: 'closed',
            label: 'An extraordinarily long translated status option label that overflows an unstyled native select',
          },
        ],
      },
      { key: 'name', label: 'Name', width: '120px', priority: 'low', cell: (row) => row.name },
    ];

    try {
      const container = document.createElement('div');
      container.style.width = '300px';
      document.body.append(container);
      try {
        const el = document.createElement('lr-table') as LyraTable<Row>;
        el.setAttribute('aria-label', 'Deferred always editing');
        el.columns = alwaysCols;
        el.rows = ROWS;
        container.append(el);

        await waitUntil(
          () => el.shadowRoot?.querySelector('select[part="cell-editor"]') !== null && controlsSheet.css !== undefined,
          'controls sheet and always-on editor never rendered',
        );
        await new Promise<void>((resolve) => requestAnimationFrame(() => requestAnimationFrame(() => resolve())));

        expect(el.hasHiddenPriorityColumns, 'priorities wait for editing sheet on always-on select').to.equal(false);

        resolveEditing(originalEditingLoad());
        await el.updateComplete;
        await new Promise<void>((resolve) => requestAnimationFrame(() => resolve()));

        expect(editingSheet.css !== undefined, 'editing sheet adopted').to.equal(true);
        expect(el.hasHiddenPriorityColumns, 'styled always-on select fits without hiding priority column').to.equal(false);
        expect(el.shadowRoot!.querySelector('[part="reveal-columns-button"]') === null).to.equal(true);

        // When the container genuinely overflows, priorities still hide the low-priority column once editing arrives.
        delete editingSheet.css;
        let resolveNarrowEditing!: (css: string | Promise<string>) => void;
        let narrowResolved = false;
        const deferredNarrowEditing = new Promise<string>((resolve) => {
          resolveNarrowEditing = (value) => {
            narrowResolved = true;
            resolve(value);
          };
        });
        editingSheet.load = () => deferredNarrowEditing;
        container.style.width = '180px';
        const narrow = document.createElement('lr-table') as LyraTable<Row>;
        narrow.setAttribute('aria-label', 'Narrow deferred always editing');
        narrow.columns = alwaysCols;
        narrow.rows = ROWS;
        container.append(narrow);
        try {
          await waitUntil(
            () => narrow.shadowRoot?.querySelector('select[part="cell-editor"]') !== null,
            'narrow always-on editor never rendered',
          );
          await new Promise<void>((resolve) => requestAnimationFrame(() => requestAnimationFrame(() => resolve())));
          expect(narrow.hasHiddenPriorityColumns, 'narrow table waits for editing sheet before hiding').to.equal(false);

          resolveNarrowEditing(originalEditingLoad());
          await narrow.updateComplete;
          await waitUntil(() => narrow.shadowRoot!.querySelector('[part="reveal-columns-button"]') !== null);
          expect(narrow.hasHiddenPriorityColumns, 'narrow table hides priority column once editing sheet settles').to.equal(true);
        } finally {
          if (!narrowResolved) resolveNarrowEditing(originalEditingLoad());
          await deferredNarrowEditing.catch(() => undefined);
        }
      } finally {
        container.remove();
      }
    } finally {
      if (!editingResolved) resolveEditing(originalEditingLoad());
      await deferredEditing.catch(() => undefined);
      editingSheet.load = originalEditingLoad;
      if (previousEditingCss !== undefined) editingSheet.css = previousEditingCss;
      if (previousControlsCss !== undefined) controlsSheet.css = previousControlsCss;
    }
  });

  it('re-measures priorities and restores fitting columns when a late editing sheet arrives after initial render and column updates', async () => {
    const editingSheet = TABLE_FEATURE_SHEETS.editing as { css?: string; load: () => Promise<string> };
    const previousEditingCss = editingSheet.css;
    const originalEditingLoad = editingSheet.load;
    let resolveEditing!: (css: string | Promise<string>) => void;
    let editingResolved = true;
    let deferredEditing: Promise<string> = Promise.resolve('');

    const wideStaticCols: readonly TableColumn<Row>[] = [
      { key: 'status', label: 'Status', width: '240px', cell: (row) => row.status },
      { key: 'name', label: 'Name', width: '160px', priority: 'low', cell: (row) => row.name },
    ];
    const fittingEditableCols: readonly TableColumn<Row>[] = [
      {
        key: 'status',
        label: 'Status',
        width: '120px',
        editTrigger: 'always',
        editType: 'select',
        reserveEditWidth: false,
        editOptions: [
          { value: 'open', label: 'Open' },
          {
            value: 'closed',
            label: 'An extraordinarily long translated status option label that overflows an unstyled native select',
          },
        ],
      },
      { key: 'name', label: 'Name', width: '120px', priority: 'low', cell: (row) => row.name },
    ];

    try {
      const container = document.createElement('div');
      container.style.width = '300px';
      document.body.append(container);
      try {
        // 1. Initial render without editing hides the low-priority column and records cached widths.
        const el = document.createElement('lr-table') as LyraTable<Row>;
        el.setAttribute('aria-label', 'Late editing column switch');
        el.columns = wideStaticCols;
        el.rows = ROWS;
        container.append(el);
        await el.updateComplete;
        await waitUntil(() => el.hasHiddenPriorityColumns, 'initial wide static columns never hid priority column');

        // 2. Switching to fitting editable columns while editing styles are deferred + container resizes.
        delete editingSheet.css;
        editingResolved = false;
        deferredEditing = new Promise<string>((resolve) => {
          resolveEditing = (value) => {
            editingResolved = true;
            resolve(value);
          };
        });
        editingSheet.load = () => deferredEditing;

        el.columns = fittingEditableCols;
        await waitUntil(
          () => el.shadowRoot?.querySelector('select[part="cell-editor"]') !== null,
          'editable column never rendered',
        );
        container.style.width = '296px';
        await new Promise<void>((resolve) => requestAnimationFrame(() => requestAnimationFrame(() => resolve())));
        container.style.width = '300px';
        await new Promise<void>((resolve) => requestAnimationFrame(() => requestAnimationFrame(() => resolve())));

        resolveEditing(originalEditingLoad());
        await el.updateComplete;
        await new Promise<void>((resolve) => requestAnimationFrame(() => resolve()));

        expect(el.hasHiddenPriorityColumns, 'late editing sheet restores fitting priority column after column switch').to.equal(false);
        expect(el.shadowRoot!.querySelector('[part="reveal-columns-button"]') === null).to.equal(true);
        const restoredHeader = el.shadowRoot!.querySelector<HTMLElement>('[part="header-cell"][data-col-key="name"]')!;
        expect(restoredHeader.offsetParent, 'low-priority column header is visible again').to.not.equal(null);

        // 3. Offline editing failure poisons #hiddenAt; later recovery without a columns change still restores it.
        delete editingSheet.css;
        editingSheet.load = () => Promise.reject(new Error('offline'));
        const recovering = document.createElement('lr-table') as LyraTable<Row>;
        recovering.setAttribute('aria-label', 'Recovering late editing sheet');
        recovering.columns = fittingEditableCols;
        recovering.rows = ROWS;
        container.append(recovering);
        await recovering.updateComplete;
        await waitUntil(() => recovering.hasHiddenPriorityColumns, 'unstyled select never triggered initial overflow');

        editingSheet.load = originalEditingLoad;
        recovering.caption = 'Recovered';
        await waitUntil(() => editingSheet.css !== undefined, 'editing sheet never recovered');
        await recovering.updateComplete;
        await new Promise<void>((resolve) => requestAnimationFrame(() => resolve()));

        expect(
          recovering.hasHiddenPriorityColumns,
          'recovered editing sheet invalidates cached hidden-at width and restores fitting column',
        ).to.equal(false);
        expect(recovering.shadowRoot!.querySelector('[part="reveal-columns-button"]') === null).to.equal(true);

        // 4. Reverse arrival order: editing resolves first while controls is still pending.
        const controlsSheet = TABLE_FEATURE_SHEETS.controls as { css?: string; load: () => Promise<string> };
        const previousControlsCss = controlsSheet.css;
        const originalControlsLoad = controlsSheet.load;
        let resolveControls!: (css: string | Promise<string>) => void;
        let controlsResolved = false;
        const deferredControls = new Promise<string>((resolve) => {
          resolveControls = (value) => {
            controlsResolved = true;
            resolve(value);
          };
        });
        delete controlsSheet.css;
        controlsSheet.load = () => deferredControls;
        container.style.width = '180px';
        try {
          const reverse = document.createElement('lr-table') as LyraTable<Row>;
          reverse.setAttribute('aria-label', 'Deferred controls with ready editing');
          reverse.columns = fittingEditableCols;
          reverse.rows = ROWS;
          container.append(reverse);

          await waitUntil(
            () => reverse.shadowRoot?.querySelector('select[part="cell-editor"]') !== null,
            'reverse-order editor never rendered',
          );
          await new Promise<void>((resolve) => requestAnimationFrame(() => requestAnimationFrame(() => resolve())));
          expect(reverse.hasHiddenPriorityColumns, 'priorities wait for controls sheet even when editing is ready').to.equal(false);

          resolveControls(originalControlsLoad());
          await reverse.updateComplete;
          await waitUntil(() => reverse.shadowRoot!.querySelector('[part="reveal-columns-button"]') !== null);
          expect(reverse.hasHiddenPriorityColumns, 'priorities measure once controls sheet also settles').to.equal(true);
        } finally {
          if (!controlsResolved) resolveControls(originalControlsLoad());
          await deferredControls.catch(() => undefined);
          controlsSheet.load = originalControlsLoad;
          if (previousControlsCss !== undefined) controlsSheet.css = previousControlsCss;
        }
      } finally {
        container.remove();
      }
    } finally {
      if (!editingResolved) resolveEditing(originalEditingLoad());
      await deferredEditing.catch(() => undefined);
      editingSheet.load = originalEditingLoad;
      if (previousEditingCss !== undefined) editingSheet.css = previousEditingCss;
    }
  });
});

it('shows hover on optional controls in forced colors', async () => {
  const el = await fixture<LyraTable<Row>>(html`<lr-table aria-label="Items" filterable has-more
    .columns=${EDITABLE_COLUMNS} .rows=${ROWS}></lr-table>`);
  await el.updateComplete;
  if (!(await enterForcedColors())) return;
  try {
    for (const selector of ['[part="filter"]', '[part="more-button"]', 'select[part="cell-editor"]']) {
      const target = el.shadowRoot!.querySelector<HTMLElement>(selector)!;
      expect(getComputedStyle(target).outlineStyle, selector).to.equal('none');
      await hoverUntilMatched(target, `${selector} never matched :hover`);
      expect(getComputedStyle(target).outlineStyle, selector).to.equal('solid');
    }
  } finally {
    await setForcedColors('none');
    await resetMouse();
  }
});
