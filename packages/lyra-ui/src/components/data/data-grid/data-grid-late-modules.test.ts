import { expect, fixture, html, nextFrame, waitUntil } from '@open-wc/testing';
import { columns, dataGrid, rows, type Person } from '../../../../test/data-grid.js';
import { sinkTexts } from '../../../../test/announcements.js';
import { DataGridClipboardController, DataGridSelectionBridge } from './data-grid-io.js';
import type { GridHost, GridServices } from './data-grid-projection.js';

const microtasks = async (): Promise<void> => { for (let step = 0; step < 10; step += 1) await Promise.resolve(); };

const plain = () => dataGrid<Person>(html`<lr-data-grid label="People" row-key="id" .columns=${columns} .data=${rows}></lr-data-grid>`);

interface Loads {
  bodyView: {
    loadErrorState: () => Promise<typeof import('./data-grid-error-state.js')>;
    loadGrouping: () => Promise<typeof import('./data-grid-grouping.js')>;
  };
  selection: { loadSelection: () => Promise<typeof import('./data-grid-selection.js')> };
  headerView: { loadPanels: () => Promise<typeof import('./data-grid-header-panels.js')> };
}
const loads = (element: Element) => element as unknown as Loads;
/** A load that starts only when `arrive()` is called. */
function later<T>(module: () => Promise<T>): { load: () => Promise<T>; arrive: () => void } {
  let arrive!: () => void;
  const arrived = new Promise<void>((resolve) => { arrive = resolve; });
  return { load: () => arrived.then(module), arrive };
}

describe('data-grid before an on-demand module arrives', () => {
  it('shows the error text at once and the full error state afterwards', async () => {
    const element = await plain();
    const { load, arrive } = later(() => import('./data-grid-error-state.js'));
    loads(element).bodyView.loadErrorState = load;
    element.error = true;
    await nextFrame();
    const row = () => element.shadowRoot!.querySelector<HTMLElement>('[part="error-row"]');
    expect(row()?.textContent?.trim()).to.equal('Could not load data');
    expect(row()!.querySelector('button') === null).to.equal(true);
    arrive();
    await waitUntil(() => row()?.querySelector('button'), 'the full error state');
    expect(element.shadowRoot!.querySelectorAll('[part="error-row"]').length).to.equal(1);
  });

  it('shows the group names at once', async () => {
    const element = await plain();
    const { load, arrive } = later(() => import('./data-grid-grouping.js'));
    loads(element).bodyView.loadGrouping = load;
    element.groupBy = ['name'];
    await nextFrame();
    const groups = () => [...element.shadowRoot!.querySelectorAll('[part="group-row"]')];
    expect(groups().map((group) => group.textContent!.trim())).to.have.members(rows.map((row) => row.name));
    arrive();
    await waitUntil(() => groups()[0]?.querySelector('[part="expand-button"]'), 'the full group rows');
    expect(groups().length).to.equal(rows.length);
  });

  it('applies a row checkbox change made before the selection module arrived', async () => {
    const element = await plain();
    let arrive!: () => void;
    const arrived = new Promise<void>((resolve) => { arrive = resolve; });
    loads(element).selection.loadSelection = () => arrived.then(() => import('./data-grid-selection.js'));
    let selections = 0;
    element.addEventListener('lr-row-select', () => { selections += 1; });
    element.selectionMode = 'multiple';
    await nextFrame();
    element.shadowRoot!.querySelector<HTMLInputElement>('[part="body"] input[type="checkbox"]')!.click();
    expect(selections).to.equal(0);
    arrive();
    await waitUntil(() => selections === 1, 'the change applies');
    expect(element.selectedKeys.length).to.equal(1);
  });

  describe('column gestures', () => {
    type Tracks = { tracks: { pendingGesturesLoad?: Promise<void>; ensureGestures(): void } };
    const pointer = (type: string, clientX: number, extra: PointerEventInit = {}) => new PointerEvent(type, {
      bubbles: true, composed: true, cancelable: true, button: 0, pointerId: 7, clientX, ...extra,
    });
    const handleOf = (element: Element) => element.shadowRoot!.querySelector<HTMLElement>('[data-column-id="name"] [part="resize-handle"]')!;

    /** A grid whose handles are on screen while the code of the gestures still loads. */
    async function early() {
      const element = await plain();
      const tracks = (element as unknown as Tracks).tracks;
      const load = tracks.ensureGestures;
      tracks.ensureGestures = () => {};
      const widths: Array<readonly [number, boolean]> = [];
      element.addEventListener('lr-column-resize', (event) => {
        const { width, finished } = (event as CustomEvent<{ width: number; finished: boolean }>).detail;
        widths.push([width, finished]);
      });
      element.reorderable = true;
      element.resizable = true;
      await waitUntil(() => handleOf(element) !== null);
      const width = handleOf(element).closest('[data-column-id]')!.getBoundingClientRect().width;
      const arrive = async (): Promise<void> => {
        await tracks.pendingGesturesLoad;
        await element.updateComplete;
      };
      tracks.ensureGestures = load;
      // Starts the import; nothing of it can arrive within this task.
      tracks.ensureGestures();
      return { element, widths, width, arrive };
    }

    it('applies a resize pressed, moved and released before', async () => {
      const { element, widths, width, arrive } = await early();
      const handle = handleOf(element);
      handle.dispatchEvent(pointer('pointerdown', 100));
      handle.dispatchEvent(pointer('pointermove', 140));
      handle.dispatchEvent(pointer('pointermove', 900, { pointerId: 8 }));
      handle.dispatchEvent(pointer('pointerup', 140));
      expect(widths.length).to.equal(0);
      await arrive();
      const last = widths[widths.length - 1]!;
      expect(last[0]).to.be.closeTo(width + 40, 1);
      expect(last[1]).to.equal(true);
      handle.dispatchEvent(pointer('pointermove', 300));
      expect(widths[widths.length - 1]).to.equal(last);
    });

    it('goes on with a resize that is still held', async () => {
      const { element, widths, width, arrive } = await early();
      const handle = handleOf(element);
      handle.dispatchEvent(pointer('pointerdown', 100));
      await arrive();
      handle.dispatchEvent(pointer('pointermove', 130));
      handle.dispatchEvent(pointer('pointerup', 130));
      expect(widths[widths.length - 1]![0]).to.be.closeTo(width + 30, 1);
    });

    it('drops a resize that is cancelled or whose grid leaves', async () => {
      const { element, widths, arrive } = await early();
      const handle = handleOf(element);
      handle.dispatchEvent(pointer('pointerdown', 100));
      handle.dispatchEvent(pointer('pointermove', 140));
      handle.dispatchEvent(pointer('pointercancel', 140));
      await arrive();
      expect(widths.length).to.equal(0);
      const second = await early();
      handleOf(second.element).dispatchEvent(pointer('pointerdown', 100));
      handleOf(second.element).dispatchEvent(pointer('pointermove', 140));
      second.element.remove();
      await second.arrive();
      expect(second.widths.length).to.equal(0);
    });

    const press = (key: string, init: KeyboardEventInit = {}) =>
      new KeyboardEvent('keydown', { key, bubbles: true, composed: true, cancelable: true, ...init });

    it('claims the resize keys it holds, and leaves the others to the page', async () => {
      const { element, widths, width, arrive } = await early();
      const keys = [press('ArrowRight'), press('Home'), press('Enter'), press('End'), press('ArrowRight', { ctrlKey: true }), press('a')];
      for (const key of keys) handleOf(element).dispatchEvent(key);
      expect(keys.map((key) => key.defaultPrevented)).to.deep.equal([true, true, true, false, false, false]);
      await arrive();
      expect(widths[0]![0]).to.be.greaterThan(width);
      const last = widths.length;
      const second = await early();
      const handled = press('ArrowRight');
      handled.preventDefault();
      handleOf(second.element).dispatchEvent(handled);
      await second.arrive();
      expect([second.widths.length, widths.length]).to.deep.equal([0, last]);
    });

    it('drops the held keys of a grid that leaves, also when it comes back before the code', async () => {
      const { element, widths, arrive } = await early();
      handleOf(element).dispatchEvent(press('ArrowRight'));
      const parent = element.parentElement!;
      element.remove();
      parent.append(element);
      await arrive();
      expect(widths).to.deep.equal([]);
      handleOf(element).dispatchEvent(press('ArrowRight'));
      expect(widths.length).to.equal(1);
    });

    it('drops the other held keys when a listener of the first takes the grid out and back', async () => {
      const { element, widths, arrive } = await early();
      const parent = element.parentElement!;
      element.addEventListener('lr-column-resize', () => { element.remove(); parent.append(element); }, { once: true });
      handleOf(element).dispatchEvent(press('ArrowRight'));
      handleOf(element).dispatchEvent(press('ArrowRight'));
      await arrive();
      expect(widths.length).to.equal(1);
    });

    it('restores the width when a listener of the first move takes the grid out and back', async () => {
      const { element, arrive } = await early();
      await arrive();
      const handle = handleOf(element);
      const parent = element.parentElement!;
      const stored = () => (element as unknown as { columnWidths: Map<string, number> }).columnWidths.size;
      element.addEventListener('lr-column-resize', () => { element.remove(); parent.append(element); }, { once: true });
      handle.dispatchEvent(pointer('pointerdown', 100));
      handle.dispatchEvent(pointer('pointermove', 140));
      expect(stored()).to.equal(0);
      let requests = 0;
      element.addEventListener('lr-column-resize-request', () => { requests += 1; });
      handle.dispatchEvent(pointer('pointermove', 160));
      handle.dispatchEvent(pointer('pointerup', 160));
      expect([stored(), requests]).to.deep.equal([0, 0]);
    });

    it('applies a resize key and offers the column drag only when both can work', async () => {
      const { element, widths, width, arrive } = await early();
      const header = () => element.shadowRoot!.querySelector<HTMLElement>('[data-column-id="name"]')!;
      expect(header().draggable, 'a native drag cannot wait for code').to.equal(false);
      handleOf(element).dispatchEvent(new KeyboardEvent('keydown', { key: 'ArrowRight', bubbles: true, composed: true, cancelable: true }));
      await arrive();
      expect(widths[0]![0]).to.be.greaterThan(width);
      expect(header().draggable).to.equal(true);
    });
  });
});

describe('data-grid when an on-demand module fails', () => {
  const unavailable = 'This component could not be loaded.';
  const filterButton = (element: Element) => element.shadowRoot!.querySelector<HTMLButtonElement>('[part="filter-button"]')!;
  const filterPanel = (element: Element) => element.shadowRoot!.querySelector<HTMLElement>('[part="filter-panel"]');

  it('unchecks a windowed row whose selection could not be applied, and selects it on the next click', async () => {
    const many: Person[] = Array.from({ length: 300 }, (_, index) => ({ id: index, name: `P${index}`, team: 'T', score: index }));
    const element = await dataGrid<Person>(html`<lr-data-grid label="People" row-key="id" style="block-size:300px" .columns=${columns} .data=${many}></lr-data-grid>`);
    let online = false;
    let attempts = 0;
    loads(element).selection.loadSelection = () => {
      attempts += 1;
      return online ? import('./data-grid-selection.js') : Promise.reject(new Error('chunk failed'));
    };
    element.selectionMode = 'multiple';
    await waitUntil(() => attempts > 0 && element.shadowRoot!.querySelector('[data-virtual-pooled] input') !== null);
    const box = () => element.shadowRoot!.querySelector<HTMLInputElement>('[data-virtual-pooled][data-visible-index="0"] input')!;
    box().click();
    await waitUntil(() => !box().checked, 'the checkbox shows the real selection');
    expect(element.selectedKeys).to.deep.equal([]);
    online = true;
    box().click();
    await waitUntil(() => element.selectedKeys.length === 1, 'the next click selects');
    expect(box().checked).to.equal(true);
  });

  it('closes a filter panel that cannot be loaded, says so, and opens it on the next click', async () => {
    const element = document.createElement('lr-data-grid') as unknown as Awaited<ReturnType<typeof plain>>;
    let online = false;
    let settle: Array<() => void> = [];
    loads(element).headerView.loadPanels = () => online ? import('./data-grid-header-panels.js')
      : new Promise((_, reject) => { settle.push(() => reject(new Error('chunk failed'))); });
    element.setAttribute('label', 'People');
    element.columns = columns;
    element.data = rows;
    await fixture(html`<div>${element}</div>`);
    await nextFrame();
    filterButton(element).click();
    await nextFrame();
    expect(filterButton(element).getAttribute('aria-expanded'), 'no panel exists yet').to.equal('false');
    expect(filterButton(element).hasAttribute('aria-controls')).to.equal(false);
    for (const reject of settle) reject();
    await waitUntil(() => sinkTexts().includes(unavailable), 'the failure is announced');
    online = true;
    for (const reject of settle) reject();
    settle = [];
    await nextFrame();
    filterButton(element).click();
    await waitUntil(() => filterPanel(element) !== null, 'the panel opens');
    expect(filterButton(element).getAttribute('aria-expanded')).to.equal('true');
    expect(element.shadowRoot!.getElementById(filterButton(element).getAttribute('aria-controls')!) === filterPanel(element)).to.equal(true);
  });

  it('closes a filter panel that Escape could not close, and returns focus to its button', async () => {
    const element = document.createElement('lr-data-grid') as unknown as Awaited<ReturnType<typeof plain>>;
    let fail!: () => void;
    loads(element).headerView.loadPanels = async () => {
      const panels = await import('./data-grid-header-panels.js');
      class Unmanaged<Row> extends panels.HeaderOverlayController<Row> {
        constructor(owner: ConstructorParameters<typeof panels.HeaderOverlayController<Row>>[0]) {
          super(owner, () => new Promise((_, reject) => { fail = () => reject(new Error('chunk failed')); }));
        }
      }
      return { ...panels, HeaderOverlayController: Unmanaged };
    };
    element.setAttribute('label', 'People');
    element.columns = columns;
    element.data = rows;
    await fixture(html`<div>${element}</div>`);
    await element.updateComplete;
    filterButton(element).click();
    await waitUntil(() => filterPanel(element) !== null && fail !== undefined, 'the panel opens');
    filterPanel(element)!.querySelector('input')!.focus();
    fail();
    await waitUntil(() => filterPanel(element) === null, 'the panel closes');
    expect(element.shadowRoot!.activeElement === filterButton(element)).to.equal(true);
    await waitUntil(() => sinkTexts().includes(unavailable), 'the failure is announced');
  });

  describe('and keeps failing', () => {
    type Loader = 'selection' | 'panels' | 'gestures';
    type Seam = Loads & { tracks: { loadGestures: () => Promise<typeof import('./data-grid-column-gestures.js')> } };
    /** A grid that needs three modules, none of which arrives until `online` is set. */
    async function offline(attributes: (grid: Awaited<ReturnType<typeof plain>>) => void = (grid) => {
      grid.selectionMode = 'multiple';
      grid.resizable = true;
    }) {
      const grid = document.createElement('lr-data-grid') as unknown as Awaited<ReturnType<typeof plain>>;
      const state = { online: false };
      const attempts: Record<Loader, number> = { selection: 0, panels: 0, gestures: 0 };
      const load = <T>(name: Loader, module: () => Promise<T>) => () => {
        attempts[name] += 1;
        return state.online ? module() : Promise.reject(new Error('chunk failed'));
      };
      const seam = grid as unknown as Seam;
      seam.selection.loadSelection = load('selection', () => import('./data-grid-selection.js'));
      seam.headerView.loadPanels = load('panels', () => import('./data-grid-header-panels.js'));
      seam.tracks.loadGestures = load('gestures', () => import('./data-grid-column-gestures.js'));
      grid.setAttribute('label', 'People');
      grid.rowKey = 'id';
      grid.columns = columns;
      grid.data = rows;
      attributes(grid);
      const parent = await fixture<HTMLElement>(html`<div>${grid}</div>`);
      const settled = async (): Promise<void> => { await grid.updateComplete; await nextFrame(); await grid.updateComplete; };
      await settled();
      return { grid, parent, state, attempts, settled };
    }
    const part = (grid: Element, name: string) => grid.shadowRoot!.querySelector<HTMLElement>(`[part="${name}"]`);

    it('does not ask for the code again when only its data changes', async () => {
      const { grid, attempts, settled } = await offline();
      expect(attempts).to.deep.equal({ selection: 1, panels: 1, gestures: 1 });
      for (let step = 0; step < 5; step += 1) {
        grid.data = rows.map((row) => ({ ...row }));
        await settled();
      }
      expect(attempts).to.deep.equal({ selection: 1, panels: 1, gestures: 1 });
    });

    it('asks once for each use of a control', async () => {
      const { grid, attempts, settled } = await offline();
      grid.shadowRoot!.querySelector<HTMLInputElement>('[part="body"] input[type="checkbox"]')!.click();
      await settled();
      expect(attempts).to.deep.equal({ selection: 2, panels: 1, gestures: 1 });
      filterButton(grid).click();
      await settled();
      expect(attempts).to.deep.equal({ selection: 2, panels: 2, gestures: 1 });
      part(grid, 'resize-handle')!.dispatchEvent(new KeyboardEvent('keydown', { key: 'ArrowRight', bubbles: true, composed: true, cancelable: true }));
      await settled();
      expect(attempts).to.deep.equal({ selection: 2, panels: 2, gestures: 2 });
    });

    it('asks once more after a reconnect, and after the feature was off', async () => {
      const { grid, parent, attempts, settled } = await offline();
      grid.remove();
      parent.append(grid);
      await settled();
      expect(attempts).to.deep.equal({ selection: 2, panels: 2, gestures: 2 });
      grid.resizable = false;
      grid.selectionMode = 'none';
      await settled();
      grid.resizable = true;
      grid.selectionMode = 'multiple';
      await settled();
      expect(attempts).to.deep.equal({ selection: 3, panels: 2, gestures: 3 });
    });

    it('asks again for the columns menu when only the filters needed the code before', async () => {
      const { grid, state, attempts, settled } = await offline(() => {});
      expect(attempts.panels).to.equal(1);
      state.online = true;
      grid.withColumnsMenu = true;
      await settled();
      expect(attempts.panels).to.equal(2);
      await waitUntil(() => part(grid, 'columns-menu') !== null, 'the columns menu');
    });

    for (const [how, events] of [
      ['a key', () => [new KeyboardEvent('keydown', { key: 'ArrowRight', bubbles: true, composed: true, cancelable: true })]],
      ['a drag', () => [['pointerdown', 100], ['pointermove', 140], ['pointerup', 140]].map(([type, clientX]) => new PointerEvent(type as string, {
        bubbles: true, composed: true, cancelable: true, button: 0, pointerId: 7, clientX: clientX as number,
      }))],
    ] as Array<[string, () => Event[]]>) {
      it(`resizes with ${how} once the code can be loaded, without another render`, async () => {
        const { grid, state, settled } = await offline();
        const widths: number[] = [];
        grid.addEventListener('lr-column-resize', (event) => widths.push(event.detail.width));
        state.online = true;
        const handle = part(grid, 'resize-handle')!;
        const width = handle.closest('[data-column-id]')!.getBoundingClientRect().width;
        for (const event of events()) handle.dispatchEvent(event);
        await waitUntil(() => widths.length > 0, 'the column is resized');
        await settled();
        expect(widths.at(-1)!).to.be.greaterThan(width);
      });
    }

    it('offers the column drag and the column menus again when a header gets focus', async () => {
      const { grid, state, attempts, settled } = await offline((element) => {
        element.reorderable = true;
        element.withColumnMenu = true;
      });
      const header = part(grid, 'header-cell')!;
      expect([header.draggable, part(grid, 'column-menu-button') === null]).to.deep.equal([false, true]);
      header.dispatchEvent(new FocusEvent('focus'));
      await settled();
      expect(attempts).to.deep.equal({ selection: 0, panels: 2, gestures: 2 });
      state.online = true;
      header.dispatchEvent(new FocusEvent('focus'));
      await waitUntil(() => header.draggable && part(grid, 'column-menu-button') !== null, 'both controls work');
      header.dispatchEvent(new FocusEvent('focus'));
      await settled();
      expect(attempts).to.deep.equal({ selection: 0, panels: 3, gestures: 3 });
    });
  });

  describe('and its feature or its grid changes', () => {
    type Grid = Awaited<ReturnType<typeof plain>>;
    interface Part {
      readonly seam: (grid: Grid) => Record<string, () => Promise<unknown>>;
      readonly loader: string;
      readonly module: () => Promise<unknown>;
      readonly toggle: (grid: Grid, on: boolean) => void;
      readonly works: (grid: Grid) => boolean;
    }
    const at = (grid: Grid, owner: string) => (grid as unknown as Record<string, Record<string, () => Promise<unknown>>>)[owner]!;
    const found = (grid: Grid, selector: string) => grid.shadowRoot!.querySelector<HTMLElement>(selector);
    const parts: Record<string, Part> = {
      selection: {
        seam: (grid) => at(grid, 'selection'), loader: 'loadSelection', module: () => import('./data-grid-selection.js'),
        toggle: (grid, on) => { grid.selectionMode = on ? 'multiple' : 'none'; },
        works: (grid) => {
          if (grid.selectedKeys.length === 0) found(grid, '[part="body"] input[type="checkbox"]')?.click();
          return grid.selectedKeys.length === 1;
        },
      },
      'columns menu': {
        seam: (grid) => at(grid, 'headerView'), loader: 'loadPanels', module: () => import('./data-grid-header-panels.js'),
        toggle: (grid, on) => { grid.withColumnsMenu = on; },
        works: (grid) => found(grid, '[part="columns-menu"]') !== null,
      },
      'column menu': {
        seam: (grid) => at(grid, 'headerView'), loader: 'loadPanels', module: () => import('./data-grid-header-panels.js'),
        toggle: (grid, on) => { grid.withColumnMenu = on; },
        works: (grid) => found(grid, '[part="column-menu-button"]') !== null,
      },
      'column drag': {
        seam: (grid) => at(grid, 'tracks'), loader: 'loadGestures', module: () => import('./data-grid-column-gestures.js'),
        toggle: (grid, on) => { grid.reorderable = on; },
        works: (grid) => found(grid, '[part="header-cell"]')!.draggable,
      },
      grouping: {
        seam: (grid) => at(grid, 'bodyView'), loader: 'loadGrouping', module: () => import('./data-grid-grouping.js'),
        toggle: (grid, on) => { grid.groupBy = on ? ['name'] : []; },
        works: (grid) => found(grid, '[part="group-row"] [part="expand-button"]') !== null,
      },
      'error row': {
        seam: (grid) => at(grid, 'bodyView'), loader: 'loadErrorState', module: () => import('./data-grid-error-state.js'),
        toggle: (grid, on) => { grid.error = on; },
        works: (grid) => found(grid, '[part="error-row"] button') !== null,
      },
      editing: {
        seam: (grid) => grid as unknown as Record<string, () => Promise<unknown>>, loader: 'loadEditing', module: () => import('./data-grid-editing.js'),
        toggle: (grid, on) => { grid.editable = on; },
        works: (grid) => grid.startEditing(rows[0]!.id, 'name'),
      },
    };
    interface Steps {
      readonly fail: () => Promise<void>;
      readonly off: () => Promise<void>;
      readonly on: () => Promise<void>;
      readonly remove: () => Promise<void>;
      readonly append: () => Promise<void>;
    }
    const sequences: Record<string, (steps: Steps) => Promise<void>> = {
      'a failure, off, on': async ({ fail, off, on }) => { await fail(); await off(); await on(); },
      'off, a failure, on': async ({ fail, off, on }) => { await off(); await fail(); await on(); },
      'off, on, a failure': async ({ fail, off, on }) => { await off(); await on(); await fail(); },
      'a failure, a reconnect': async ({ fail, remove, append }) => { await fail(); await remove(); await append(); },
      'out, a failure, back': async ({ fail, remove, append }) => { await remove(); await fail(); await append(); },
      'a reconnect, a failure': async ({ fail, remove, append }) => { await remove(); await append(); await fail(); },
    };
    for (const [name, part] of Object.entries(parts)) {
      for (const when of ['from the first render', 'from a later one'] as const) {
        for (const [sequence, run] of Object.entries(sequences)) {
          it(`${name} needed ${when}: loads once more after ${sequence}`, async () => {
            const grid = document.createElement('lr-data-grid') as unknown as Grid;
            let attempts = 0;
            let online = false;
            let reject!: (error: Error) => void;
            part.seam(grid)[part.loader] = () => {
              attempts += 1;
              return attempts === 1 ? new Promise((_, no) => { reject = no; })
                : online ? part.module() : Promise.reject(new Error('chunk failed'));
            };
            grid.setAttribute('label', 'People');
            grid.rowKey = 'id';
            grid.columns = columns.map((column) => ({ ...column, filterable: false }));
            grid.data = rows;
            if (when === 'from the first render') part.toggle(grid, true);
            const parent = await fixture<HTMLElement>(html`<div>${grid}</div>`);
            // `updateComplete` waits for the held load, so the frames let the updates run.
            const settled = async (): Promise<void> => { await nextFrame(); await nextFrame(); };
            await settled();
            if (when === 'from a later one') part.toggle(grid, true);
            await settled();
            expect(attempts).to.equal(1);
            await run({
              fail: async () => { reject(new Error('chunk failed')); await settled(); },
              off: async () => { part.toggle(grid, false); await settled(); },
              on: async () => { part.toggle(grid, true); await settled(); },
              remove: async () => { grid.remove(); await settled(); },
              append: async () => { parent.append(grid); await settled(); },
            });
            expect(attempts, 'one more request').to.equal(2);
            for (let step = 0; step < 3; step += 1) { grid.data = rows.map((row) => ({ ...row })); await settled(); }
            expect(attempts, 'none for a change of the rows').to.equal(2);
            online = true;
            grid.remove();
            parent.append(grid);
            await waitUntil(() => part.works(grid), 'the part works once its code can be loaded');
            expect(attempts).to.equal(3);
          });
        }
      }
    }
  });

  function clipboard(writeText: () => Promise<void>) {
    const calls: Array<readonly [string, unknown]> = [];
    const said: string[] = [];
    const host = {
      isConnected: true,
      ownerDocument: { defaultView: { navigator: { clipboard: { writeText } } } },
    } as unknown as GridHost<Person>;
    const services = {
      emit: (name: string, detail: unknown) => { calls.push([name, detail]); },
      localize: (key: string) => key,
    } as unknown as GridServices<Person>;
    const controller = new DataGridClipboardController<Person>(host, services, () => false, (text) => said.push(text),
      () => Promise.reject(new Error('chunk failed')));
    return { calls, said, controller };
  }

  it('reports a copy the browser accepted', async () => {
    const { calls, said, controller } = clipboard(() => Promise.resolve());
    expect(await controller.copyAndReport('text')).to.equal(true);
    expect(calls).to.deep.equal([['lr-copy', { ok: true, text: 'text' }]]);
    expect(said).to.deep.equal(['copied']);
  });

  it('reports a refused copy instead of rejecting', async () => {
    const refused = new DOMException('no', 'NotAllowedError');
    const { calls, said, controller } = clipboard(() => Promise.reject(refused));
    expect(await controller.copyAndReport('text')).to.equal(false);
    expect(calls.length).to.equal(1);
    expect(calls[0]![0]).to.equal('lr-copy-error');
    expect((calls[0]![1] as { reason: string }).reason).to.equal('denied');
    expect(said).to.deep.equal(['copyFailed']);
  });

  it('renders again to restore a checkbox whose change could not be applied', async () => {
    let renders = 0;
    const host = { isConnected: true, childRows: null, rowDetail: null, groupBy: [] } as unknown as GridHost<Person>;
    const model = { selectionEnabled: true, displayVersion: {} } as never;
    const bridge = new DataGridSelectionBridge<Person>(host, { requestRender: () => { renders += 1; } } as unknown as GridServices<Person>, model,
      () => Promise.reject(new Error('chunk failed')));
    bridge.selectCurrentPage(true);
    await bridge.pendingLoad;
    await microtasks();
    expect(renders).to.equal(1);
  });
});
