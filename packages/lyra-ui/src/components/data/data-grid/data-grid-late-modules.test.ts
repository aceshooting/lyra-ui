import { expect, html, nextFrame, waitUntil } from '@open-wc/testing';
import { columns, dataGrid, rows, type Person } from '../../../../test/data-grid.js';
import { DataGridClipboardController, DataGridSelectionBridge } from './data-grid-io.js';
import type { GridHost, GridServices } from './data-grid-projection.js';

const microtasks = async (): Promise<void> => { for (let step = 0; step < 10; step += 1) await Promise.resolve(); };

const plain = () => dataGrid<Person>(html`<lr-data-grid label="People" row-key="id" .columns=${columns} .data=${rows}></lr-data-grid>`);

interface Loads {
  bodyView: { pendingErrorLoad?: Promise<void>; pendingGroupingLoad?: Promise<void> };
  selection: { loadSelection: () => Promise<typeof import('./data-grid-selection.js')> };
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
});

describe('data-grid when an on-demand module fails', () => {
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
