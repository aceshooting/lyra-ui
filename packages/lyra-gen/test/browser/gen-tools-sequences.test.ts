/** Panel editing, the inspector and snapshot restoration when the view changes under them. */
import { expect, fixture, html, waitUntil } from '@open-wc/testing';
import { createCatalog, initialCatalog } from '../../src/catalog.js';
import { LyraGenDevtoolsElement } from '../../src/devtools.js';
import { LyraGenViewElement, type LyraGenPatchRequest } from '../../src/gen-view.js';
import { createSnapshot, createSurfaceState } from '../../src/runtime.js';
import { renderGenSnapshot, restoreGenSnapshotElement } from '../../src/ssr.js';
import type { LyraGenNode, LyraGenView } from '../../src/types.js';

void LyraGenDevtoolsElement;
const text = { type: 'string' } as const;
const catalog = createCatalog({ id: 'tools', version: '1', components: {
  stack: { tag: 'div', properties: {}, children: true },
  text: { tag: 'p', properties: {}, text: true },
  field: { tag: 'input', properties: { value: text }, fieldPurpose: 'general', bindings: { value: { event: 'input', property: 'value' } } },
  panel: { tag: 'section', properties: { label: text }, children: true },
  bare: { tag: 'lr-widget', properties: {}, children: true, load: () => import('@aceshooting/lyra-ui/components/lr-widget.js') },
} });
const view = (children: readonly LyraGenNode[], revision = 0): LyraGenView => ({ version: '1', surfaceId: 'tools', revision, catalog: { id: catalog.id, version: catalog.version }, root: { id: 'root', type: 'stack', children } });
const panel = (id: string, props?: Record<string, string>): LyraGenNode => ({ id, type: 'panel', ...(props ? { props } : {}) });
async function mounted(children: readonly LyraGenNode[], editable = false): Promise<LyraGenViewElement> {
  const element = await fixture<LyraGenViewElement>(html`<lr-gen-view .catalog=${catalog} .document=${view(children)} ?editable=${editable}></lr-gen-view>`);
  // The first view also loads its component; the test server sends that as many single files.
  expect((await element.whenSettled(0)).outcome).to.equal('ready');
  return element;
}

describe('panel editing while the board changes', () => {
  const bar = (element: LyraGenViewElement, id: string): HTMLElement | null => element.shadowRoot!.querySelector<HTMLElement>(`[part="edit-controls"][data-gen-edit-for="${id}"]`);
  const button = (element: LyraGenViewElement, id: string, part: string): HTMLButtonElement => bar(element, id)!.querySelector<HTMLButtonElement>(`[part~="${part}"]`)!;

  it('names untitled panels plainly, offers no title edit without a label, and sends nothing from a withdrawn toolbar', async () => {
    const element = await mounted([panel('a'), panel('b', { label: 'B' }), { id: 'c', type: 'bare' }], true);
    const patches: LyraGenPatchRequest[] = [];
    element.addEventListener('lr-gen-patch-request', event => patches.push((event as CustomEvent<LyraGenPatchRequest>).detail));
    await waitUntil(() => bar(element, 'c') !== null);
    expect(bar(element, 'b')!.getAttribute('aria-label')).to.equal(`${bar(element, 'a')!.getAttribute('aria-label')}: B`);
    expect(button(element, 'c', 'edit-title')).to.equal(null);
    expect(bar(element, 'c')!.slot).to.equal('actions');
    element.strings = { genViewEditRemove: 'Take away' } as never;
    await waitUntil(() => button(element, 'c', 'edit-remove').getAttribute('aria-label') === 'Take away');
    // A key pressed on the toolbar itself moves no focus.
    bar(element, 'b')!.dispatchEvent(new KeyboardEvent('keydown', { key: 'ArrowRight' }));
    const held = ['edit-move-earlier', 'edit-move-later', 'edit-remove'].map(part => button(element, 'b', part));
    held[1]!.click();
    expect(patches.map(request => request.patch.operations[0])).to.deep.equal([{ op: 'move', nodeId: 'b', parentId: 'root', after: 'c' }]);
    button(element, 'b', 'edit-title').click();
    const input = bar(element, 'b')!.querySelector('input')!, save = button(element, 'b', 'edit-title-save');
    input.value = 'Later';
    element.editable = false;
    await waitUntil(() => bar(element, 'b') === null);
    for (const control of [...held, save]) control.click();
    expect(patches.length).to.equal(1);
    element.editable = true;
    await waitUntil(() => bar(element, 'b') !== null);
    button(element, 'b', 'edit-title').click();
    element.document = view([panel('a')], 1);
    await waitUntil(() => element.status === 'ready' && bar(element, 'b') === null);
    expect(button(element, 'a', 'edit-title')).to.not.equal(null);
    element.document = { version: '1' } as never;
    await waitUntil(() => element.status === 'error');
    expect(element.shadowRoot!.querySelector('[part="edit-controls"]')).to.equal(null);
    expect(patches.length).to.equal(1);
  });
});

describe('the inspector while its view changes', () => {
  async function inspect(target: LyraGenViewElement | undefined): Promise<LyraGenDevtoolsElement> {
    const inspector = await fixture<LyraGenDevtoolsElement>(html`<lr-gen-devtools .target=${target}></lr-gen-devtools>`);
    await inspector.updateComplete;
    return inspector;
  }
  const panelText = (inspector: LyraGenDevtoolsElement): string => inspector.shadowRoot!.querySelector('[part="panel"]')!.textContent ?? '';

  it('shows an unknown tab as the tree, and leaves modified keys on tabs to the page', async () => {
    const inspector = await inspect(await mounted([]));
    inspector.tab = 'gone' as never;
    await inspector.updateComplete;
    expect(inspector.getAttribute('tab')).to.equal('tree');
    const tab = inspector.shadowRoot!.querySelector<HTMLElement>('#tab-tree')!;
    const key = new KeyboardEvent('keydown', { key: 'ArrowRight', ctrlKey: true, bubbles: true, cancelable: true });
    tab.dispatchEvent(key);
    expect([key.defaultPrevented, inspector.tab]).to.deep.equal([false, 'tree']);
    // The focus request of a tab key gives way to a tab the host chooses at once.
    tab.dispatchEvent(new KeyboardEvent('keydown', { key: 'End', bubbles: true }));
    inspector.tab = 'tree';
    await inspector.updateComplete;
    expect(inspector.shadowRoot!.querySelector('[role="tab"][aria-selected="true"]')!.id).to.equal('tab-tree');
    const row = inspector.shadowRoot!.querySelector<HTMLElement>('[role="treeitem"]')!;
    row.dispatchEvent(new KeyboardEvent('keydown', { key: 'End', bubbles: true }));
    inspector.remove();
    await inspector.updateComplete;
    expect(inspector.isConnected).to.equal(false);
  });

  it('logs only its own view, also when an event carries no readable values, and survives without a target', async () => {
    const target = await mounted([{ id: 'name', type: 'field', props: { value: 'Ada' }, bindings: { value: '/name' } }, { id: 't', type: 'text', text: 'T' }]);
    const inspector = await inspect(target);
    inspector.tab = 'events';
    await inspector.updateComplete;
    const entries = (): number => inspector.shadowRoot!.querySelectorAll('time').length;
    const before = entries();
    target.elementForNode('t')!.dispatchEvent(new CustomEvent('lr-gen-state-change', { bubbles: true, composed: true, detail: { values: {} } }));
    target.append(document.createElement('span'));
    target.firstElementChild!.dispatchEvent(new CustomEvent('lr-gen-ready', { bubbles: true, detail: {} }));
    await inspector.updateComplete;
    expect(entries()).to.equal(before + 1);
    for (const detail of [null, { values: () => 1, dirty: 'none', surfaceId: 'tools' }]) target.dispatchEvent(new CustomEvent('lr-gen-state-change', { detail }));
    await inspector.updateComplete;
    expect(entries()).to.equal(before + 3);
    for (const tab of ['state', 'revision'] as const) { inspector.tab = tab; await inspector.updateComplete; expect(panelText(inspector).trim()).to.not.equal(''); }
    inspector.target = undefined;
    target.dispatchEvent(new CustomEvent('lr-gen-ready', { detail: {} }));
    await inspector.updateComplete;
    expect(entries()).to.equal(0);
  });

  it('shows dashes for a view without a document, and a node whose role the catalog lost', async () => {
    const empty = await fixture<LyraGenViewElement>(html`<lr-gen-view .catalog=${catalog}></lr-gen-view>`);
    const inspector = await inspect(empty);
    inspector.tab = 'revision';
    await inspector.updateComplete;
    expect([...inspector.shadowRoot!.querySelectorAll('[part="panel"] dd')].filter(item => item.textContent === '—').length).to.be.greaterThan(1);
    empty.document = { ...view([{ id: 'gone', type: 'gone', bindings: { value: '/a' } }]) };
    inspector.tab = 'tree';
    inspector.selectedNodeId = 'gone';
    await waitUntil(() => empty.status === 'error');
    await inspector.updateComplete;
    expect(panelText(inspector)).to.contain('gone');
  });
});

describe('snapshot restoration under change', () => {
  const root: LyraGenNode = { id: 'root', type: 'stack', children: [{ id: 'note', type: 'text', text: 'Kept' }] };
  async function section(): Promise<HTMLElement> {
    const shown: LyraGenView = { version: '1', surfaceId: 'restore', revision: 0, catalog: { id: initialCatalog.id, version: initialCatalog.version }, root };
    const rendered = renderGenSnapshot(createSnapshot(shown, createSurfaceState(shown)), initialCatalog);
    if (!rendered.ok) throw new Error(JSON.stringify(rendered.diagnostics));
    const host = await fixture<HTMLElement>(html`<div>${rendered.value.template}</div>`);
    return host.firstElementChild as HTMLElement;
  }

  it('keeps the static content when the client view is taken out, or the container changes, before it is ready', async () => {
    const changes: readonly ((container: HTMLElement, element: LyraGenViewElement) => void)[] = [
      (_, element) => element.remove(), container => container.setAttribute('data-revision', '7'), container => container.setAttribute('data-surface-id', 'other'),
      container => container.setAttribute('lang', 'fr'), container => container.setAttribute('dir', 'rtl'), container => { container.querySelector('template')!.remove(); },
    ];
    for (const change of changes) {
      const container = await section();
      let changed = false;
      // The new element is placed right after the module import, so the change arrives during its first render.
      const insert = container.append.bind(container);
      container.append = (...nodes: (Node | string)[]) => { insert(...nodes); const element = nodes[0]; if (element instanceof LyraGenViewElement) { changed = true; change(container, element); } };
      const result = await restoreGenSnapshotElement(container, initialCatalog);
      expect([changed, result.ok]).to.deep.equal([true, false]);
      expect(result.diagnostics[0]!.code).to.equal('ssr.interrupted');
      expect(container.textContent).to.contain('Kept');
      expect(container.querySelector('lr-gen-view')).to.equal(null);
    }
  });

  it('reports a page that refuses the client element', async () => {
    const container = await section();
    container.append = () => { throw new Error('refused'); };
    const result = await restoreGenSnapshotElement(container, initialCatalog);
    expect(result.diagnostics.map(item => item.code)).to.deep.equal(['ssr.restore']);
    expect(container.textContent).to.contain('Kept');
  });
});
