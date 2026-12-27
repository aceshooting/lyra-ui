import { expect, fixture, html, oneEvent, waitUntil } from '@open-wc/testing';
import { dashboardCatalog } from '../../src/catalog.js';
import { LyraGenViewElement } from '../../src/gen-view.js';
import type { LyraGenErrorDetail, LyraGenStateChange } from '../../src/gen-view.class.js';
import type { JsonValue, LyraGenNode, LyraGenView } from '../../src/types.js';
import { captureDeprecationWarnings } from '../../../lyra-ui/test/expected-deprecations.js';

void LyraGenViewElement;
interface Updating extends HTMLElement { readonly updateComplete: Promise<boolean> }
const catalog = dashboardCatalog();
const view = (root: LyraGenNode): LyraGenView => ({ version: '1', surfaceId: 'selection', revision: 0, catalog: { id: catalog.id, version: catalog.version }, root });
const echo: LyraGenNode = { id: 'echo', type: 'text', text: 'Picked', visible: { source: 'state', pointer: '/picked', op: 'truthy' } };

async function mounted(picker: LyraGenNode, ...others: LyraGenNode[]): Promise<LyraGenViewElement> {
  const element = await fixture<LyraGenViewElement>(html`<lr-gen-view .catalog=${catalog} .document=${view({ id: 'root', type: 'stack', children: [picker, ...others] })}></lr-gen-view>`);
  await waitUntil(() => element.shadowRoot!.querySelectorAll('[part="loading"]').length === 0 && element.status === 'ready', 'Generated modules loaded', { timeout: 10000 });
  return element;
}
const node = <T extends HTMLElement = Updating>(element: LyraGenViewElement, id: string): T => element.shadowRoot!.querySelector<T>(`[data-gen-id="${id}"]`)!;
async function picked(element: LyraGenViewElement, dispatch: () => void): Promise<JsonValue> {
  const pending = oneEvent(element, 'lr-gen-state-change');
  dispatch();
  const detail = (await pending as CustomEvent<LyraGenStateChange>).detail;
  await element.updateComplete;
  return (detail.values as { picked?: JsonValue }).picked ?? null;
}
const fire = (target: HTMLElement, name: string, detail: unknown): void => { target.dispatchEvent(new CustomEvent(name, { detail, bubbles: true, composed: true })); };

describe('generated selection bindings', () => {
  it('writes a bar-list pick to owned state that another node shows by', async () => {
    const element = await mounted({ id: 'bars', type: 'bar-list', props: { label: 'Regions', selectable: true, items: [{ key: 'eu', label: 'Europe', value: 3 }, { key: 'us', label: 'Americas', value: 2 }] }, bindings: { selected: '/picked' } }, echo);
    expect(node(element, 'echo').hidden).to.equal(true);
    const bars = node<Updating & { selectedKey: string }>(element, 'bars');
    bars.selectedKey = 'eu';
    expect(await picked(element, () => fire(bars, 'lr-selection-change', { selectedKey: 'eu' }))).to.equal('eu');
    expect(node(element, 'echo').hidden).to.equal(false);
  });

  it('keeps every selected value when a mounted tree-select becomes multiple', async () => {
    const nodes = [{ id: 'a', label: 'A' }, { id: 'b', label: 'B' }];
    for (const selection of ['value', 'values']) {
      const element = await mounted({ id: 'tree', type: 'tree-select', props: { label: 'Team', nodes, value: 'a' } });
      const tree = node<Updating & { values: readonly string[] }>(element, 'tree');
      const root = (props: LyraGenNode['props']): LyraGenNode => ({ id: 'root', type: 'stack', children: [{ id: 'tree', type: 'tree-select', props: { label: 'Team', nodes, ...props } }] });
      element.document = { ...view(root({ [selection]: ['a', 'b'], multiple: true })), revision: 1 };
      await element.whenSettled(1);
      expect(node(element, 'tree') === tree, 'the element is kept').to.equal(true);
      expect([...tree.values], selection).to.deep.equal(['a', 'b']);
      element.document = { ...view(root({ value: 'b' })), revision: 2 };
      await element.whenSettled(2);
      expect([...tree.values], 'single again').to.deep.equal(['b']);
    }
  });

  it('drives renamed element properties by their current names, without deprecation warnings', async () => {
    const renamed = [['lr-bar-list', 'selected'], ['lr-chat-composer', 'readOnly'], ['lr-chat-composer', 'maxLength']] as const;
    const warnings = await captureDeprecationWarnings(renamed.map(([tag, name]) => ({ tag, kind: 'property', name })), async () => {
      const picker: LyraGenNode = { id: 'bars', type: 'bar-list', props: { label: 'Regions', selectable: true, selected: 'us', items: [{ key: 'eu', label: 'Europe', value: 3 }, { key: 'us', label: 'Americas', value: 2 }] }, bindings: { selected: '/picked' } };
      const composer = (props: Record<string, JsonValue>): LyraGenNode => ({ id: 'ask', type: 'chat-composer', props: { accessibleLabel: 'Ask', ...props } });
      const shown = (props: Record<string, JsonValue>): LyraGenNode => ({ id: 'root', type: 'stack', children: [picker, echo, composer(props)] });
      const element = await mounted({ id: 'inner', type: 'stack', children: [picker, composer({ readOnly: true, maxLength: 80 })] });
      const bars = node<Updating & { selectedKey: string }>(element, 'bars');
      const ask = node<Updating & { readonly: boolean; maxlength?: number }>(element, 'ask');
      expect(bars.selectedKey).to.equal('us');
      expect(ask.readonly).to.equal(true);
      expect(ask.maxlength).to.equal(80);
      await bars.updateComplete;
      expect(await picked(element, () => bars.shadowRoot!.querySelector<HTMLButtonElement>('[part="toggle"]')!.click())).to.equal('eu');
      expect(bars.selectedKey).to.equal('eu');
      element.document = { ...view(shown({})), revision: 1 };
      await element.whenSettled();
      const later = node<Updating & { readonly: boolean; maxlength?: number }>(element, 'ask');
      expect(later.readonly, 'a dropped property returns to its default').to.equal(false);
      expect(later.maxlength).to.equal(undefined);
    });
    expect(warnings.map(({ message }) => message)).to.deep.equal([]);
  });

  it('drives the renamed properties of the extended dashboard roles without deprecation warnings', async () => {
    const renamed = [['lr-waterfall-chart', 'selectedId'], ['lr-diagram-viewer', 'showSource'], ['lr-key-value-input', 'allowReorder'], ['lr-transfer-list', 'allowReorder'], ['lr-gauge', 'showThresholds'], ['lr-sparkline', 'appearance']] as const;
    const warnings = await captureDeprecationWarnings(renamed.map(([tag, name]) => ({ tag, kind: 'property', name })), async () => {
      const element = await mounted({ id: 'inner', type: 'stack', children: [
        { id: 'bars', type: 'bar-list', props: { label: 'Regions', selectable: true, items: [{ key: 'eu', label: 'Europe', value: 3 }] }, bindings: { selected: '/picked' } },
        { id: 'bridge', type: 'waterfall-chart', props: { label: 'Bridge', steps: [{ id: 'open', label: 'Opening', value: 3, kind: 'total' }], selectedId: 'open' } },
        { id: 'flow', type: 'diagram-viewer', props: { label: 'Flow', format: 'flowchart', code: 'flowchart TD\n  A --> B', showSource: true } },
        { id: 'pairs', type: 'key-value-input', props: { label: 'Pairs', entries: [{ id: 'p', key: 'a', value: 'b' }], allowReorder: true } },
        { id: 'columns', type: 'transfer-list', props: { label: 'Columns', items: [{ value: 'a', label: 'A' }], allowReorder: true } },
        { id: 'load', type: 'gauge', props: { label: 'Load', value: 70, thresholds: [{ at: 0, variant: 'success' }], showThresholds: true } },
        { id: 'trend', type: 'sparkline', props: { label: 'Trend', values: [1, 2, 3], appearance: 'solid' } },
      ] });
      const read = (id: string, name: string): unknown => (node(element, id) as unknown as Record<string, unknown>)[name];
      expect(read('bridge', 'selectedKey')).to.equal('open');
      expect(read('flow', 'withSource')).to.equal(true);
      expect(read('load', 'withThresholds')).to.equal(true);
      expect(read('trend', 'fillStyle')).to.equal('solid');
      expect(read('pairs', 'reorderable')).to.equal(true);
      expect(read('columns', 'reorderable')).to.equal(true);
    });
    expect(warnings.map(({ message }) => message)).to.deep.equal([]);
  });

  it('accepts the edits of a bound key-value-input, and still refuses a secret entry', async () => {
    const element = await mounted({ id: 'pairs', type: 'key-value-input', props: { label: 'Headers', entries: [{ id: 'p', key: 'region', value: 'eu' }] }, bindings: { entries: '/picked' } });
    const pairs = node<Updating & { entries: readonly Readonly<Record<string, unknown>>[] }>(element, 'pairs');
    const errors: string[] = [];
    element.addEventListener('lr-gen-error', event => errors.push(...(event as CustomEvent<LyraGenErrorDetail>).detail.diagnostics.map(({ code }) => code)));
    await pairs.updateComplete;
    const entries = await picked(element, () => pairs.shadowRoot!.querySelector<HTMLElement>('[part~="add-button"]')!.click()) as readonly Readonly<Record<string, JsonValue>>[];
    expect(errors).to.deep.equal([]);
    expect(entries.length).to.equal(2);
    expect(entries[0]).to.deep.equal({ id: 'p', key: 'region', value: 'eu', enabled: true });
    expect(pairs.entries.length).to.equal(2);
    let changes = 0;
    element.addEventListener('lr-gen-state-change', () => changes++);
    pairs.entries = [{ id: 'p', key: 'token', value: 'x', secret: true }];
    fire(pairs, 'lr-change', {});
    expect([errors, changes]).to.deep.equal([['state.schema'], 0]);
  });

  it('turns a controlled heatmap cell activation into its selected cell, toggling it off again', async () => {
    const element = await mounted({ id: 'heat', type: 'heatmap', props: { label: 'Load', data: { kind: 'matrix', rowLabels: ['Mon', 'Tue'], colLabels: ['Day', 'Night'], values: [[1, 2], [3, 4]] } }, bindings: { selectedCell: '/picked' } }, echo);
    const heat = node<Updating & { selectedCell: unknown }>(element, 'heat');
    expect(await picked(element, () => fire(heat, 'lr-cell-activate', { row: 1, col: 0, value: 3 }))).to.deep.equal({ row: 1, col: 0 });
    expect(heat.selectedCell).to.deep.equal({ row: 1, col: 0 });
    expect(node(element, 'echo').hidden).to.equal(false);
    expect(await picked(element, () => fire(heat, 'lr-cell-activate', { row: 1, col: 0, value: 3 }))).to.equal(null);
    expect(heat.selectedCell).to.equal(null);
  });

  it('selects a scatter point by its own id', async () => {
    const scatter = await mounted({ id: 'points', type: 'scatter-chart', props: { label: 'Cost', datasets: [{ label: 'All', points: [{ x: 1, y: 2, id: 'a' }, { x: 3, y: 4, id: 'b' }] }] }, bindings: { selectedPoints: '/picked' } });
    const points = node<Updating & { selectedPoints: readonly unknown[] }>(scatter, 'points');
    expect(await picked(scatter, () => fire(points, 'lr-datum-activate', { kind: 'point', datasetIndex: 0, index: 1, label: undefined, value: { x: 3, y: 4 } }))).to.deep.equal(['b']);
    expect([...points.selectedPoints]).to.deep.equal(['b']);
  });

  it('reads data-grid row keys after a row selection', async () => {
    const element = await mounted({ id: 'grid', type: 'data-grid', props: { label: 'Hosts', rowKey: 'c0', selectable: 'single', columns: [{ field: 'c0', label: 'Host' }], data: [{ c0: 'web-1' }, { c0: 'web-2' }] }, bindings: { selectedKeys: '/picked' } });
    const grid = node<Updating & { selectedKeys: readonly unknown[] }>(element, 'grid');
    grid.selectedKeys = ['web-2'];
    await grid.updateComplete;
    expect(await picked(element, () => fire(grid, 'lr-row-select', { selectedRowKeys: ['web-2'], selectedKeys: ['web-2'], selectedRows: [] }))).to.deep.equal(['web-2']);
  });
});
