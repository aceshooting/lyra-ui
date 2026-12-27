import { expect, fixture, html, nextFrame, waitUntil } from '@open-wc/testing';
import { sendKeys } from '@web/test-runner-commands';
import { fakeDocument, installFakeLoader, stubFetch } from '../../test/pdf-viewer-fixtures.js';
import type { LyraHierarchyQuery, LyraHierarchySource } from '../data-sources.js';
import '../components/lr-comment-thread.js';
import '../components/lr-dialog.js';
import '../components/lr-file-tree.js';
import '../components/lr-flow-canvas.js';
import '../components/lr-input.js';
import '../components/lr-org-chart.js';
import '../components/lr-pdf-viewer.js';
import '../components/lr-sheet.js';
import '../components/lr-transfer-manager.js';
import type { FileTreeNode, LyraFileTree } from '../components/lr-file-tree.js';
import type { LyraFlowCanvas } from '../components/lr-flow-canvas.js';
import type { LyraOrgChart } from '../components/lr-org-chart.js';
import type { LyraPdfViewer } from '../components/lr-pdf-viewer.js';
import { deepActiveElementIn } from './active-element.js';
import { scheduleDeferredFocusReturn } from './deferred-focus-return.js';

/** Runs a component inside an application's shadow root and says where the focus is afterwards. */
interface Page {
  readonly root: ShadowRoot;
  readonly outside: HTMLButtonElement;
  mount<K extends keyof HTMLElementTagNameMap>(tag: K, properties: Partial<HTMLElementTagNameMap[K]>, style?: string): Promise<HTMLElementTagNameMap[K]>;
}
const settle = async (el: Element): Promise<void> => {
  for (let index = 0; index < 6; index += 1) {
    await (el as { updateComplete?: Promise<unknown> }).updateComplete;
    await nextFrame();
  }
};
const part = <T extends HTMLElement = HTMLElement>(el: Element, selector: string): T => el.shadowRoot!.querySelector<T>(selector)!;
const press = (key: string): Promise<void> => sendKeys({ press: key });

const team = (disabled: boolean) => [{ id: 'r', name: 'Root', children: [{ id: 'a', name: 'Person a', disabled }, { id: 'b', name: 'Person b' }] }];
const comments = ['c1', 'c2'].map((id) => ({ id, author: 'Ada', body: id, editable: true, deletable: true }));
const transfer = (id: string) => ({ id, name: id, status: 'active' as const, bytesDone: 0, bytesTotal: 10 });
const files: readonly FileTreeNode[] = [{ path: 'src', kind: 'directory', children: [
  { path: 'src/deep', kind: 'directory', children: [{ path: 'src/deep/file.ts' }] },
] }];
const hierarchy: LyraHierarchySource<FileTreeNode, LyraHierarchyQuery> = { revision: 1, project: () => Promise.resolve({ state: 's', total: 3, rows: {
  count: 3, keyAt: (index: number) => `n${index}`, indexOfKey: (key: string | number) => Number(String(key).slice(1)),
  itemAt: (index: number) => ({ key: `n${index}`, value: { path: `n${index}`, kind: 'file' as const }, parentKey: null,
    level: 1, position: index + 1, setSize: 3, childCount: 0, expanded: false, selected: false }),
} }) };
const records = {
  revision: 1,
  scene: () => Promise.resolve({ nodes: [], edges: [], coverage: 'aggregate', total: { nodes: 6, edges: 0 }, worldBounds: { x: 0, y: 0, width: 100, height: 100 } }),
  records: { revision: 1, query: ({ pageNumber, pageSize }: { pageNumber: number; pageSize: number }) => Promise.resolve({
    rows: Array.from({ length: 6 }, (_, index) => ({ key: `node:${index}`, order: index, value: { kind: 'node', value: { id: String(index) } } }))
      .slice((pageNumber - 1) * pageSize, pageNumber * pageSize),
    total: 6, summary: { nodes: 6, edges: 0 },
  }), lookup: () => Promise.resolve([]), locate: () => Promise.resolve(null) },
} as unknown as NonNullable<LyraFlowCanvas['graphSource']>;

const pdf = async ({ mount }: Page): Promise<LyraPdfViewer> => {
  const restore = stubFetch();
  try {
    const el = await mount('lr-pdf-viewer', { annotate: true, annotations: ['first', 'second'].map((id, index) => ({ id, kind: 'note' as const, page: 1, point: [40, 60 + index * 100] as const, text: 'Note' })) });
    installFakeLoader(el, fakeDocument(1));
    el.src = 'https://example.test/focus.pdf';
    await waitUntil(() => part(el, 'lr-virtual-list')?.shadowRoot?.querySelector('[part~="annotation"]'), 'page mounted');
    await waitUntil(() => el.shadowRoot!.querySelectorAll('[part~="annotation-tool"]')[1]?.getAttribute('aria-disabled') === 'false', 'tools ready');
    return el;
  } finally { restore(); }
};

/** Every row ends with the focus somewhere that an open root and the document already gave. */
const CASES: Record<string, readonly [expected: string, run: (page: Page) => Promise<Element>]> = {
  'lr-comment-thread returns to Edit when editing is cancelled': ['edit', async ({ mount }) => {
    const el = await mount('lr-comment-thread', { comments });
    part(el, '[data-comment-id="c1"] [data-action="edit"]').focus();
    await press('Enter');
    await settle(el);
    await press('Escape');
    return el;
  }],
  'lr-file-tree reveals a path after the focus moved within the tree': ['src/deep/file.ts', async ({ mount, outside }) => {
    const el = await mount('lr-file-tree', { nodes: files });
    outside.focus();
    const reveal = el.revealPath('src/deep/file.ts');
    part<LyraFileTree>(el, 'lr-tree').querySelector<HTMLElement>('lr-tree-item')!.focus();
    await reveal;
    return el;
  }],
  'lr-file-tree moves down in rows of a source': ['n1', async ({ mount }) => {
    const el = await mount('lr-file-tree', { treeSource: hierarchy }, 'height:300px');
    await waitUntil(() => part(el, '[data-source-key="n0"]'), 'source row');
    part(el, '[data-source-key="n0"]').focus();
    await press('ArrowDown');
    return el;
  }],
  'lr-file-tree keeps the focused row when its source is replaced': ['n1', async ({ mount }) => {
    const el = await mount('lr-file-tree', { treeSource: hierarchy }, 'height:300px');
    await waitUntil(() => part(el, '[data-source-key="n0"]'), 'source row');
    part(el, '[data-source-key="n0"]').focus();
    await press('ArrowDown');
    await settle(el);
    el.treeSource = { ...hierarchy };
    return el;
  }],
  'lr-flow-canvas moves down in the records of a source': ['node:1', async ({ mount }) => {
    const el = await mount('lr-flow-canvas', { graphSource: records });
    await waitUntil(() => part(el, '[data-source-key="node:0"]'), 'record');
    part(el, '[data-source-key="node:0"]').focus();
    await press('ArrowDown');
    return el;
  }],
  'lr-flow-canvas keeps focus in the pager on the last page': ['usable', async ({ mount }) => {
    const el = await mount('lr-flow-canvas', { graphSource: records, sourcePageSize: 3 });
    const next = () => el.shadowRoot!.querySelectorAll<HTMLButtonElement>('[part="source-controls"] button')[1];
    await waitUntil(() => next() && !next()!.disabled, 'pager');
    next()!.focus();
    await press('Enter');
    return el;
  }],
  'lr-flow-canvas keeps a card with focus mounted when the view moves away': ['card in view', async ({ mount }) => {
    const el = await mount('lr-flow-canvas', { nodes: Array.from({ length: 1000 }, (_, index) => ({ id: `n${index}`, position: { x: index * 1000, y: 0 } })) }, 'width:400px;height:300px');
    const card = document.createElement('div');
    card.setAttribute('node-id', 'n1');
    card.innerHTML = '<button data-action="card">Card</button>';
    el.append(card);
    el.setViewport({ x: -1000, y: 0, zoom: 1 });
    await settle(el);
    card.querySelector('button')!.focus();
    await settle(el);
    (el as unknown as { activeItemIndex: number }).activeItemIndex = 0;
    el.setViewport({ x: -500_000, y: 0, zoom: 1 });
    await settle(el);
    card.querySelector('button')!.dataset['action'] = part(el, '[data-node-id="n1"]') ? 'card in view' : 'card unmounted';
    return el;
  }],
  'lr-org-chart leaves a card that becomes disabled': ['r', async ({ mount }) => {
    const el: LyraOrgChart = await mount('lr-org-chart', { label: 'Team', nodes: team(false) });
    part(el, '[role="treeitem"][data-node-id="a"]').focus();
    await settle(el);
    el.nodes = team(true);
    return el;
  }],
  'lr-transfer-manager moves on from an action that is disabled': ['b', async ({ mount }) => {
    let disabled = false;
    const el = await mount('lr-transfer-manager', { transfers: [transfer('a'), transfer('b')],
      renderContent: (item) => item.id === 'b' ? html`<button id="save" ?disabled=${disabled}>Save</button>` : html`` });
    part(el, '#save').focus();
    disabled = true;
    el.requestUpdate();
    return el;
  }],
  'lr-pdf-viewer returns from the comment editor': ['first', async (page) => {
    const el = await pdf(page);
    const marker = part(el, 'lr-virtual-list').shadowRoot!.querySelector<HTMLElement>('[part~="annotation"]')!;
    marker.focus();
    await press('Enter');
    await settle(el);
    if (!part(el, '[part="comment-editor"] textarea')) (el as unknown as { openCommentEditor(target: { id: string }): void }).openCommentEditor({ id: 'first' });
    await settle(el);
    await press('Escape');
    return el;
  }],
  'lr-pdf-viewer moves from a deleted note to the next one': ['second', async (page) => {
    const el = await pdf(page);
    part(el, 'lr-virtual-list').shadowRoot!.querySelector<HTMLElement>('[data-annotation-id="first"]')!.focus();
    await press('Delete');
    return el;
  }],
  'lr-pdf-viewer returns from the signature dialog': ['tool', async (page) => {
    const el = await pdf(page);
    part(el, '[part~="annotation-tool"]').focus();
    (el as unknown as { openSignatureDialog(page: number, rect: readonly number[]): void }).openSignatureDialog(1, [10, 10, 60, 30]);
    await settle(el);
    await press('Escape');
    await new Promise((resolve) => setTimeout(resolve, 500));
    return el;
  }],
  'a removed host returns the focus from a fallback target': ['opener', async ({ root, outside }) => {
    const host = Object.assign(document.createElement('div'), { updateComplete: Promise.resolve(true) });
    const opener = document.createElement('button');
    opener.dataset['action'] = 'opener';
    root.append(opener, host);
    outside.focus();
    scheduleDeferredFocusReturn({ host, candidates: () => [opener], landedIsFallback: true, surviveDisconnect: true });
    host.remove();
    return opener;
  }],
  'lr-input leaves focus on a control chosen before its first render': ['outside', async ({ root, outside }) => {
    const before = document.createElement('button');
    const el = document.createElement('lr-input');
    root.append(before);
    before.focus();
    root.append(el);
    el.focus();
    outside.focus();
    return el;
  }],
  'lr-dialog returns to the control that opened it': ['outside', async ({ mount, outside }) => {
    const el = await mount('lr-dialog', { label: 'Dialog' });
    outside.focus();
    el.open = true;
    await settle(el);
    await press('Escape');
    await new Promise((resolve) => setTimeout(resolve, 500));
    return el;
  }],
  'lr-sheet returns to the control that opened it': ['outside', async ({ mount, outside }) => {
    const el = await mount('lr-sheet', { label: 'Sheet' });
    outside.focus();
    el.open = true;
    await settle(el);
    await press('Escape');
    await new Promise((resolve) => setTimeout(resolve, 500));
    return el;
  }],
};

const describeFocus = (root: ShadowRoot, outside: Element): string => {
  const active = deepActiveElementIn(root) as HTMLElement | null;
  if (!active) return 'nothing';
  if (active === outside) return 'outside';
  if (active.closest('[part="source-controls"]')) return (active as HTMLButtonElement).disabled ? 'disabled' : 'usable';
  const item = (active as HTMLElement & { item?: { id: string } }).item;
  if (active.part.contains('annotation-tool')) return 'tool';
  return active.dataset['annotationId'] ?? active.dataset['action'] ?? active.dataset['sourceKey'] ?? active.dataset['nodeId'] ?? item?.id
    ?? active.closest<HTMLElement>('[part="item"]')?.dataset['id'] ?? active.getAttribute('part')?.split(' ')[0] ?? active.localName;
};

for (const [name, [expected, run]] of Object.entries(CASES)) for (const mode of ['open', 'closed'] as const) {
  it(`${name} (${mode} root)`, async () => {
    const host = await fixture<HTMLElement>(html`<div></div>`);
    const root = host.attachShadow({ mode });
    const outside = document.createElement('button');
    outside.textContent = 'Outside';
    root.append(outside);
    const el = await run({ root, outside, mount: async (tag, properties, style = '') => {
      const node = document.createElement(tag);
      node.style.cssText = style;
      Object.assign(node, properties);
      root.append(node);
      await settle(node);
      return node;
    } });
    await settle(el);
    expect(describeFocus(root, outside)).to.equal(expected);
  });
}
