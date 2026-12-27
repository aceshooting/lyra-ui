import { expect, fixture, html, nextFrame, waitUntil } from '@open-wc/testing';
import { columns, dataGrid, rows, type Person } from '../../../../test/data-grid.js';
import { sinkTexts } from '../../../../test/announcements.js';
import { DataGridClipboardController, DataGridSelectionBridge } from './data-grid-io.js';
import type { GridHost, GridServices } from './data-grid-projection.js';

const microtasks = async (): Promise<void> => { for (let step = 0; step < 10; step += 1) await Promise.resolve(); };

const plain = () => dataGrid<Person>(html`<lr-data-grid label="People" row-key="id" .columns=${columns} .data=${rows}></lr-data-grid>`);

interface Loads {
  bodyView: { pendingErrorLoad?: Promise<void>; pendingGroupingLoad?: Promise<void> };
  selection: { loadSelection: () => Promise<typeof import('./data-grid-selection.js')> };
  headerView: { loadPanels: () => Promise<typeof import('./data-grid-header-panels.js')> };
}
const loads = (element: Element) => element as unknown as Loads;
const never = new Promise<void>(() => {});

describe('data-grid before an on-demand module arrives', () => {
  it('shows the error text at once and the full error state afterwards', async () => {
    const element = await plain();
    loads(element).bodyView.pendingErrorLoad = never;
    element.error = true;
    await nextFrame();
    const row = () => element.shadowRoot!.querySelector<HTMLElement>('[part="error-row"]');
    expect(row()?.textContent?.trim()).to.equal('Could not load data');
    expect(row()!.querySelector('button') === null).to.equal(true);
    loads(element).bodyView.pendingErrorLoad = undefined;
    element.requestUpdate();
    await waitUntil(() => row()?.querySelector('button'), 'the full error state');
    expect(element.shadowRoot!.querySelectorAll('[part="error-row"]').length).to.equal(1);
  });

  it('shows the group names at once', async () => {
    const element = await plain();
    loads(element).bodyView.pendingGroupingLoad = never;
    element.groupBy = ['name'];
    await nextFrame();
    const groups = () => [...element.shadowRoot!.querySelectorAll('[part="group-row"]')];
    expect(groups().map((group) => group.textContent!.trim())).to.have.members(rows.map((row) => row.name));
    loads(element).bodyView.pendingGroupingLoad = undefined;
    element.requestUpdate();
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
