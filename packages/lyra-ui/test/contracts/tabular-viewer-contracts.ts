import { aTimeout, expect, waitUntil } from '@open-wc/testing';
import type { LyraTabularSource } from '../../src/data-sources.js';
import { recordScaleMeasurement } from '../scale-budgets.js';

export interface TabularScaleViewer extends HTMLElement {
  readonly updateComplete: Promise<boolean>;
  search(query: string): Promise<number>;
  scrollToAnchor(anchor: { kind: 'cell-range'; range: string }): Promise<boolean>;
}

export interface TabularScaleContractOptions<T extends TabularScaleViewer> {
  readonly tag: 'lr-csv-viewer' | 'lr-spreadsheet-viewer' | 'lr-dataset-viewer';
  readonly populated: () => Promise<T>;
  readonly setActiveRow: (el: T, key: number) => void;
}

/** Shared column-windowing, active-row template stability, folded-search reuse and anchor-reveal contracts for tabular viewers. */
export function describeTabularViewerScaleContract<T extends TabularScaleViewer>(
  options: TabularScaleContractOptions<T>,
): void {
  const { tag, populated, setActiveRow } = options;

  describe(`${tag} scale`, () => {
    it('windows columns within the allocated inline size', async () => {
      const el = await populated();
      const list = el.shadowRoot!.querySelector('lr-virtual-list')!;
      const row = list.shadowRoot!.querySelector('[part="data-row"]')!;
      const cells = row.querySelectorAll('[role="cell"]').length;
      recordScaleMeasurement(tag, 'columns@1000x100', { cells });
      expect(cells).to.be.at.most(30);
    });

    it('keeps cell templates stable when only the active row moves', async () => {
      const el = await populated();
      const seam = el as unknown as { renderCell(...args: unknown[]): unknown };
      const original = seam.renderCell;
      let cells = 0;
      seam.renderCell = function (...args) {
        cells++;
        return original.apply(this, args);
      };
      try {
        setActiveRow(el, 1);
        await el.updateComplete;
        await (el.shadowRoot!.querySelector('lr-virtual-list') as HTMLElement & { updateComplete: Promise<boolean> }).updateComplete;
        recordScaleMeasurement(tag, 'active-row@1000x100', { cells });
        expect(cells).to.equal(0);
      } finally {
        seam.renderCell = original;
      }
    });

    it('reuses folded cell text for a second search query', async () => {
      const el = await populated();
      await el.search('absent-one');
      const original = String.prototype.toLocaleLowerCase;
      let folds = 0;
      String.prototype.toLocaleLowerCase = function (...args) {
        if (String(this).startsWith('CELL ')) folds++;
        return Reflect.apply(original, this, args);
      };
      try {
        await el.search('absent-two');
        recordScaleMeasurement(tag, 'search@1000x100', { folds });
        expect(folds).to.equal(0);
      } finally {
        String.prototype.toLocaleLowerCase = original;
      }
    });
  });

  it('reveals a previously unmounted column through an anchor', async () => {
    const el = await populated();
    const found = await el.scrollToAnchor({ kind: 'cell-range', range: 'CV3' });
    expect(found).to.equal(true);
    const list = el.shadowRoot!.querySelector('lr-virtual-list')!;
    await waitUntil(() => !!list.shadowRoot!.querySelector('[aria-colindex="100"]'));
    expect(list.shadowRoot!.querySelectorAll('[part="data-row"] [role="cell"]').length).to.be.lessThan(1000);
  });
}

export interface TabularOwnershipViewer extends HTMLElement {
  maxRows: number;
  readonly updateComplete: Promise<boolean>;
  search(query: string): Promise<number>;
  searchNext(): Promise<boolean>;
  clearSearch(): void;
}

export interface TabularOwnershipSeam {
  fetchState: { kind: string };
  applyAnchor(anchor: unknown): Promise<boolean>;
}

export interface TabularControllerSeam {
  searchCorpus?: unknown;
  hooks: { research(query: string): Promise<number> };
}

export interface TabularSourceOwnershipSharedOptions<T extends TabularOwnershipViewer, TSource> {
  readonly mountSmall: () => Promise<T>;
  readonly mountSmallEn?: () => Promise<T>;
  readonly getController: (el: T) => TabularControllerSeam;
  readonly setDataSource: (el: T, source: TSource | undefined) => void;
  readonly createSearchSource: (queries: string[]) => TSource;
  readonly sourceNoun: 'data source' | 'workbook source';
  readonly badSheetValue: number;
  readonly validAnchor: { readonly kind: 'cell-range'; readonly range: string; readonly sheet?: string };
}

/** Shared failed-limit reload, locale re-search ownership and own-property anchor contracts for tabular viewers. */
export function describeTabularSourceOwnershipSharedTests<T extends TabularOwnershipViewer, TSource>(
  options: TabularSourceOwnershipSharedOptions<T, TSource>,
): void {
  const {
    mountSmall,
    mountSmallEn = mountSmall,
    getController,
    setDataSource,
    createSearchSource,
    sourceNoun,
    badSheetValue,
    validAnchor,
  } = options;
  const seam = (el: T): TabularOwnershipSeam => el as unknown as TabularOwnershipSeam;

  it('drops matches and indexed text with the content of a failed limit reload, then searches again', async () => {
    const el = await mountSmall();
    await el.updateComplete;
    await waitUntil(() => seam(el).fetchState.kind === 'loaded');
    expect(await el.search('alpha')).to.equal(2);
    const details: { query: string; matchCount: number }[] = [];
    el.addEventListener('lr-search-change', (event) => {
      details.push((event as CustomEvent<{ query: string; matchCount: number }>).detail);
    });
    el.maxRows = 1;
    await waitUntil(() => el.shadowRoot!.querySelector('[part="error"]') !== null, 'the lower limit never failed');
    await el.updateComplete;
    expect(details.at(-1)?.matchCount).to.equal(0);
    expect(await el.searchNext()).to.equal(false);
    expect(getController(el).searchCorpus === undefined, 'the indexed text is released').to.equal(true);
    el.maxRows = 100;
    await waitUntil(() => details.at(-1)?.matchCount === 2, 'the query is searched again once content loads');
    expect(details.at(-1)?.query).to.equal('alpha');
  });

  it(`never hands a legacy query to a ${sourceNoun} assigned before the locale re-search runs`, async () => {
    const queries: string[] = [];
    const source = createSearchSource(queries);
    const el = await mountSmallEn();
    await waitUntil(() => seam(el).fetchState.kind === 'loaded');
    await el.updateComplete;
    expect(await el.search('alpha')).to.equal(2);
    const hooks = getController(el).hooks;
    setDataSource(el, source);
    await hooks.research('alpha');
    await el.updateComplete;
    await aTimeout(30);
    expect(queries).to.deep.equal([]);
  });

  it('resolves only own cell-range anchor data, reading no accessor', async () => {
    const el = await mountSmall();
    await waitUntil(() => seam(el).fetchState.kind === 'loaded');
    let reads = 0;
    const inherited = Object.create({ kind: 'cell-range', range: 'A2' }) as object;
    const accessor = { kind: 'cell-range', get range(): string { reads++; return 'A2'; } };
    const badSheet = { kind: 'cell-range', range: 'A2', sheet: badSheetValue };
    for (const anchor of [inherited, accessor, badSheet]) expect(await seam(el).applyAnchor(anchor)).to.equal(false);
    expect(reads).to.equal(0);
    expect(await seam(el).applyAnchor(validAnchor)).to.equal(true);
  });
}

export interface TabularJumpAndSearchContractOptions<T extends TabularOwnershipViewer> {
  readonly tag: 'lr-csv-viewer' | 'lr-dataset-viewer';
  readonly mountNarrowEmpty: () => Promise<T>;
  readonly assignWide: (el: T) => void;
  readonly mountWideCapped: () => Promise<T>;
  readonly mountSmall: () => Promise<T>;
  readonly mountSmallEn: () => Promise<T>;
  readonly getController: (el: T) => TabularControllerSeam;
  readonly setDataSource: (el: T, source: LyraTabularSource | undefined) => void;
}

/** Shared jump-before-render, search/jump precedence, disconnect release, and ownership contracts for CSV & dataset viewers. */
export function describeTabularJumpAndSearchContract<T extends TabularOwnershipViewer>(
  options: TabularJumpAndSearchContractOptions<T>,
): void {
  const {
    tag,
    mountNarrowEmpty,
    assignWide,
    mountWideCapped,
    mountSmall,
    mountSmallEn,
    getController,
    setDataSource,
  } = options;
  const seam = (el: T): TabularOwnershipSeam => el as unknown as TabularOwnershipSeam;
  const activeRow = (el: T): unknown =>
    (el.shadowRoot!.querySelector('lr-virtual-list') as (HTMLElement & { activeItemId: unknown }) | null)?.activeItemId;

  async function jumpBeforeRender(el: T, range: string): Promise<boolean> {
    for (let turn = 0; turn < 100 && seam(el).fetchState.kind !== 'loaded'; turn++) await Promise.resolve();
    expect(seam(el).fetchState.kind).to.equal('loaded');
    expect(el.shadowRoot!.querySelector('[part="header-row"]') === null, 'nothing is rendered yet').to.equal(true);
    return seam(el).applyAnchor({ kind: 'cell-range', range });
  }

  describe(`${tag} jump, search and source ownership`, () => {
    it('reveals an off-window header cell for a jump made before the first render', async () => {
      const el = await mountNarrowEmpty();
      assignWide(el);
      expect(await jumpBeforeRender(el, 'BZ1')).to.equal(true);
      expect(el.shadowRoot!.querySelector('[part="header-row"] [aria-colindex="78"]') === null, 'the header cell is rendered').to.equal(false);
      const shown = [...el.shadowRoot!.querySelectorAll('[part="header-row"] [aria-colindex]')].map((cell) => Number(cell.getAttribute('aria-colindex')));
      expect(shown[0], 'columns stay windowed').to.be.greaterThan(1);
    });

    it('lets neither a cleared search nor an older jump take the active row back', async () => {
      const el = await mountWideCapped();
      await waitUntil(() => el.shadowRoot!.querySelector('lr-virtual-list') !== null);
      const search = el.search('needle');
      el.clearSearch();
      await search;
      await el.updateComplete;
      expect(activeRow(el), 'after clearSearch()').to.equal('');
      const older = seam(el).applyAnchor({ kind: 'cell-range', range: 'BZ3' });
      const newer = seam(el).applyAnchor({ kind: 'cell-range', range: 'A21' });
      expect(await newer).to.equal(true);
      expect(await older).to.equal(false);
      await el.updateComplete;
      expect(activeRow(el), 'after a newer jump').to.equal(19);
    });

    it('releases the legacy document to a data source and on a genuine disconnect', async () => {
      const source: LyraTabularSource = {
        revision: 1,
        rowCount: 2,
        columnCount: 1,
        columnAt: () => ({ key: 'name', label: 'Provider' }),
        cellAt: (row) => `cell ${row}`,
      };
      const el = await mountSmall();
      await waitUntil(() => seam(el).fetchState.kind === 'loaded');
      setDataSource(el, source);
      await el.updateComplete;
      await waitUntil(() => seam(el).fetchState.kind === 'idle', 'the superseded document is released');
      setDataSource(el, undefined);
      await waitUntil(() => seam(el).fetchState.kind === 'loaded', 'the legacy input loads again');
      const parent = el.parentElement!;
      parent.append(el);
      await aTimeout(0);
      expect(seam(el).fetchState.kind).to.equal('loaded');
      el.remove();
      await aTimeout(0);
      expect(seam(el).fetchState.kind, 'released while detached').to.equal('idle');
      parent.append(el);
      await waitUntil(
        () => seam(el).fetchState.kind === 'loaded' && el.shadowRoot!.querySelector('lr-virtual-list') !== null,
        'reloads on reconnect',
      );
    });

    describeTabularSourceOwnershipSharedTests<T, LyraTabularSource>({
      mountSmall,
      mountSmallEn,
      getController,
      setDataSource,
      createSearchSource: (queries) => ({
        revision: 1,
        rowCount: 2,
        columnCount: 1,
        columnAt: () => ({ key: 'name', label: 'Provider' }),
        cellAt: (row) => `cell ${row}`,
        search: async (request) => {
          queries.push(request.query);
          return { hits: [], total: 0, exhaustive: true };
        },
      }),
      sourceNoun: 'data source',
      badSheetValue: 42,
      validAnchor: { kind: 'cell-range', range: 'A2' },
    });
  });
}
