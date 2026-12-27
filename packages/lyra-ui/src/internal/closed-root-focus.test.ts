import { expect, fixture, html, nextFrame, oneEvent, waitUntil } from '@open-wc/testing';
import { withClipboard } from '../../test/clipboard.js';
import { focusByKeyboard } from '../../test/wtr-focus.js';
import { sendKeys } from '@web/test-runner-commands';
import { fakeDocument, installFakeLoader, stubFetch } from '../../test/pdf-viewer-fixtures.js';
import type { LyraHierarchyQuery, LyraHierarchySource } from '../data-sources.js';
import '../components/lr-accordion-item.js';
import '../components/lr-accordion.js';
import '../components/lr-action-bar.js';
import '../components/lr-agent-question.js';
import '../components/lr-app-rail.js';
import '../components/lr-carousel.js';
import '../components/lr-chip-group.js';
import '../components/lr-chip.js';
import '../components/lr-claim-evidence.js';
import '../components/lr-color-picker.js';
import '../components/lr-comment-thread.js';
import '../components/lr-context-menu.js';
import '../components/lr-dashboard-grid.js';
import '../components/lr-data-grid.js';
import '../components/lr-data-view.js';
import '../components/lr-date-input.js';
import '../components/lr-dialog.js';
import '../components/lr-export-button.js';
import '../components/lr-file-tree.js';
import '../components/lr-flow-canvas.js';
import '../components/lr-ingestion-queue.js';
import '../components/lr-input.js';
import '../components/lr-lightbox.js';
import '../components/lr-menu-item.js';
import '../components/lr-menu.js';
import '../components/lr-menubar-item.js';
import '../components/lr-menubar.js';
import '../components/lr-multi-split.js';
import '../components/lr-navigation-menu-item.js';
import '../components/lr-navigation-menu.js';
import '../components/lr-notification-list.js';
import '../components/lr-org-chart.js';
import '../components/lr-pdf-viewer.js';
import '../components/lr-prompt-studio.js';
import '../components/lr-responsive-panel.js';
import '../components/lr-selection-toolbar.js';
import '../components/lr-sequence-strip.js';
import '../components/lr-sheet.js';
import '../components/lr-suggestion-chips.js';
import '../components/lr-time-input.js';
import '../components/lr-timeline-item.js';
import '../components/lr-timeline.js';
import '../components/lr-toast-item.js';
import '../components/lr-tour.js';
import '../components/lr-transfer-manager.js';
import '../components/lr-tree.js';
import '../components/lr-widget.js';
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
const all = (el: Element, selector: string): HTMLElement[] => [...el.shadowRoot!.querySelectorAll<HTMLElement>(selector)];
/** Adds `markup` to the page and returns its first element. Controls to find again have an `x-` id. */
const place = async <K extends keyof HTMLElementTagNameMap>({ root }: Page, _tag: K, markup: string): Promise<HTMLElementTagNameMap[K]> => {
  const box = document.createElement('div');
  box.innerHTML = markup;
  root.append(box);
  await settle(box);
  return box.firstElementChild as HTMLElementTagNameMap[K];
};
const press = (key: string): Promise<void> => sendKeys({ press: key });

/** Opens a submenu from the keyboard and waits until its first item has the focus. */
const submenu = async (page: Page, header = ''): Promise<Element> => {
  const el = await place(page, 'lr-menu', `<lr-menu label="Edit"><lr-menu-item id="x-parent">More<lr-menu slot="submenu">${header}<lr-menu-item id="x-sub">Sub</lr-menu-item></lr-menu></lr-menu-item></lr-menu>`);
  await focusByKeyboard(el.querySelector<HTMLElement>('#x-parent')!);
  await press('ArrowRight');
  await waitUntil(() => el.querySelector('#x-sub')!.matches(':focus'), 'submenu item');
  return el;
};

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
    // wait-reason: the focus returns once the closing animation has ended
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
    // wait-reason: the focus returns once the closing animation has ended
    await new Promise((resolve) => setTimeout(resolve, 500));
    return el;
  }],
  'lr-sheet returns to the control that opened it': ['outside', async ({ mount, outside }) => {
    const el = await mount('lr-sheet', { label: 'Sheet' });
    outside.focus();
    el.open = true;
    await settle(el);
    await press('Escape');
    // wait-reason: the focus returns once the closing animation has ended
    await new Promise((resolve) => setTimeout(resolve, 500));
    return el;
  }],
  'lr-accordion leaves an item that becomes disabled': ['x-two', async (page) => {
    const el = await place(page, 'lr-accordion', '<lr-accordion><lr-accordion-item id="x-one">One</lr-accordion-item><lr-accordion-item id="x-two">Two</lr-accordion-item></lr-accordion>');
    const item = el.querySelector('lr-accordion-item')!;
    item.focus();
    item.disabled = true;
    return el;
  }],
  'lr-action-bar gives up the focus on blur()': ['nothing', async (page) => {
    const el = await place(page, 'lr-action-bar', '<lr-action-bar open count="2"><button id="x-in">Archive</button></lr-action-bar>');
    el.querySelector('button')!.focus();
    el.blur();
    return el;
  }],
  'lr-agent-question moves to the submitted message': ['status', async ({ mount, root }) => {
    const el = await mount('lr-agent-question', { requestId: 'q' });
    el.remove();
    root.append(el);
    part(el, '[data-action="decline"]').focus();
    await press('Enter');
    return el;
  }],
  'lr-app-rail leaves a resizer that is removed': ['base', async ({ mount }) => {
    const el = await mount('lr-app-rail', { resizable: true, preferredMode: 'full' });
    part(el, '[part="resizer"]').focus();
    el.toggle();
    return el;
  }],
  'lr-carousel leaves a slide that moves away': ['scroll-container', async (page) => {
    const el = await place(page, 'lr-carousel', '<lr-carousel><div><button>Action</button></div><div>Second</div></lr-carousel>');
    el.querySelector('button')!.focus();
    el.next('instant');
    return el;
  }],
  'lr-chip-group moves on from a removed chip': ['x-three', async (page) => {
    const el = await place(page, 'lr-chip-group', '<lr-chip-group><lr-chip id="x-one" toggleable>1</lr-chip><lr-chip id="x-two" toggleable>2</lr-chip><lr-chip id="x-three" toggleable>3</lr-chip></lr-chip-group>');
    const chip = el.querySelector<HTMLElement>('#x-two')!;
    chip.focus();
    chip.remove();
    return el;
  }],
  'lr-claim-evidence moves on from a removed claim': ['claim-trigger', async ({ mount }) => {
    const claims = ['c1', 'c2'].map((id) => ({ id, text: id, status: 'supported' as const, citationIds: [] }));
    const el = await mount('lr-claim-evidence', { claims });
    all(el, '[part="claim-trigger"]')[1]!.focus();
    el.claims = claims.slice(0, 1);
    return el;
  }],
  'lr-color-picker returns from its panel': ['trigger', async ({ mount }) => {
    const el = await mount('lr-color-picker', { label: 'Accent' });
    part(el, '[part="trigger"]').focus();
    await press('Enter');
    await settle(el);
    await waitUntil(() => el.open, 'open');
    part(el, '[part~="panel"] input').focus();
    el.hide();
    return el;
  }],
  'lr-context-menu returns to the control in its context element': ['x-row', async (page) => {
    const row = await place(page, 'section', '<section><button id="x-row">Row</button></section>');
    const el = await place(page, 'lr-context-menu', '<lr-context-menu label="Actions"><lr-menu-item>Inspect</lr-menu-item></lr-context-menu>');
    row.querySelector('button')!.focus();
    el.showAt({ x: 20, y: 20, contextElement: row });
    await settle(el);
    await press('Escape');
    // wait-reason: the focus returns once the closing animation has ended
    await new Promise((resolve) => setTimeout(resolve, 500));
    return el;
  }],
  'lr-dashboard-grid moves on from a removed cell': ['cell', async ({ mount }) => {
    const cells = ['a', 'b'].map((cellId, index) => ({ cellId, x: index * 2, y: 0, w: 2, h: 1, label: cellId }));
    const el = await mount('lr-dashboard-grid', { layout: cells });
    part(el, '[data-cell-id="b"]').focus();
    el.layout = cells.slice(0, 1);
    return el;
  }],
  'lr-data-grid restores the cell after copying through a temporary textarea': ['cell', async ({ mount }) => {
    const el = await mount('lr-data-grid', {
      label: 'People', rowKey: 'id', columns: [{ field: 'id', label: 'Id' }], data: [{ id: 'a' }, { id: 'b' }],
    }, 'height:300px');
    await waitUntil(() => part(el, '[role="gridcell"]'), 'first grid cell');
    await focusByKeyboard(part(el, '[role="gridcell"]'));
    await withClipboard(undefined, async () => {
      const original = Object.getOwnPropertyDescriptor(document, 'execCommand');
      document.execCommand = (command) => command === 'copy';
      try {
        const copied = oneEvent(el, 'lr-copy');
        expect(el.copySelectedRows()).to.equal(2);
        await copied;
      } finally {
        if (original) Object.defineProperty(document, 'execCommand', original);
        else Reflect.deleteProperty(document, 'execCommand');
      }
    });
    return el;
  }],
  'lr-data-view moves on when its column picker disappears': ['view-toggle', async ({ mount }) => {
    const columns = ['region', 'sales', 'visits'].map((id) => ({ id, label: id }));
    const el = await mount('lr-data-view', { label: 'Sales', view: 'bar', columns, rows: [{ region: 'North', sales: 4, visits: 3 }, { region: 'South', sales: 3, visits: 1 }] });
    await waitUntil(() => part(el, '[part="column-picker"]')?.shadowRoot?.querySelector('[part="trigger"]'), 'picker');
    part(part(el, '[part="column-picker"]'), '[part="trigger"]').focus();
    el.columns = columns.slice(0, 2);
    return el;
  }],
  'lr-date-input returns from its calendar': ['expand-button', async ({ mount }) => {
    const el = await mount('lr-date-input', {}, '--show-duration:0s;--hide-duration:0s');
    part(el, '[part="expand-button"]').focus();
    await el.show();
    await settle(el);
    part(part(el, 'lr-date-picker'), '[part~="day"][tabindex="0"]').focus();
    el.open = false;
    return el;
  }],
  'lr-export-button returns to its trigger after loading': ['trigger', async (page) => {
    const el = await place(page, 'lr-export-button', '<lr-export-button tabindex="0"></lr-export-button>');
    part(el, '[part="trigger"]').focus();
    el.loading = true;
    await settle(el);
    el.loading = false;
    return el;
  }],
  'lr-ingestion-queue keeps the row when the list becomes virtual': ['retry-button', async ({ mount }) => {
    const items = ['a', 'b', 'c'].map((id) => ({ id, document: { id, name: id }, stage: 'failed' as const }));
    const el = await mount('lr-ingestion-queue', { virtualizeAt: 2, items: items.slice(0, 2) });
    part(el, '[part="retry-button"]').focus();
    el.items = items;
    return el;
  }],
  'lr-lightbox leaves zoom controls that are removed': ['close-button', async ({ mount }) => {
    const el = await mount('lr-lightbox', { images: [{ src: 'data:image/svg+xml,%3Csvg xmlns="http://www.w3.org/2000/svg" width="8" height="8"/%3E', alt: 'Square' }] });
    await el.show();
    await waitUntil(() => part(el, 'lr-pan-zoom')?.shadowRoot?.querySelector('[part="reset"]'), 'controls');
    part(part(el, 'lr-pan-zoom'), '[part="reset"]').focus();
    el.withoutZoom = true;
    return el;
  }],
  'lr-menu returns to the parent item on Escape': ['x-parent', async (page) => {
    const el = await submenu(page);
    await press('Escape');
    return el;
  }],
  'lr-menu returns to the parent item after a choice': ['x-parent', async (page) => {
    const el = await submenu(page);
    await press('Enter');
    return el;
  }],
  'lr-menu keeps a submenu open while Tab moves within its header': ['x-two', async (page) => {
    const el = await submenu(page, '<span slot="header"><input id="x-one" aria-label="One"><input id="x-two" aria-label="Two"></span>');
    el.querySelector<HTMLElement>('#x-one')!.focus();
    await press('Tab');
    return el;
  }],
  'lr-menu moves on from an item that becomes disabled': ['x-next', async (page) => {
    const el = await place(page, 'lr-menu', '<lr-menu label="Edit"><lr-menu-item id="x-first">First</lr-menu-item><lr-menu-item id="x-next">Next</lr-menu-item></lr-menu>');
    const first = el.querySelector('lr-menu-item')!;
    await focusByKeyboard(first);
    first.disabled = true;
    return el;
  }],
  'lr-menubar keeps a menu open while Tab moves to its header': ['x-filter', async (page) => {
    const el = await place(page, 'lr-menubar', '<lr-menubar label="App"><lr-menubar-item id="x-file">File<lr-menu slot="menu"><input id="x-filter" slot="header" aria-label="Filter"><lr-menu-item id="x-new">New</lr-menu-item></lr-menu></lr-menubar-item></lr-menubar>');
    el.querySelector<HTMLElement>('#x-file')!.focus();
    await press('ArrowDown');
    await waitUntil(() => el.querySelector('#x-new')!.matches(':focus'), 'first item');
    await press('Shift+Tab');
    return el;
  }],
  'lr-multi-split keeps the focus when its rail starts to float': ['divider', async (page) => {
    const el = await place(page, 'lr-multi-split', '<lr-multi-split collapse="start" style="inline-size:800px;block-size:120px"><div><button>Inside</button></div><div>Main</div></lr-multi-split>');
    el.collapseState = 'rail';
    await settle(el);
    el.querySelector('button')!.focus();
    el.collapseState = 'floating';
    return el;
  }],
  'lr-navigation-menu returns from a panel': ['x-products', async (page) => {
    const el = await place(page, 'lr-navigation-menu', '<lr-navigation-menu><lr-navigation-menu-item id="x-products">Products<a slot="panel" id="x-link" href="#a">A</a></lr-navigation-menu-item></lr-navigation-menu>');
    part(el.querySelector('#x-products')!, '[part~="base"]').click();
    await settle(el);
    // wait-reason: the link can take the focus once the panel has opened
    await new Promise((resolve) => setTimeout(resolve, 300));
    el.querySelector<HTMLElement>('#x-link')!.focus();
    await press('Escape');
    return el;
  }],
  'lr-notification-list moves from its empty state to the heading': ['label', async (page) => {
    const el = await place(page, 'lr-notification-list', '<lr-notification-list><button slot="empty">Reload</button></lr-notification-list>');
    el.querySelector('button')!.focus();
    el.items = [{ id: 'one', title: 'Ready', createdAt: '2025-01-02T03:04:05Z', read: true }];
    return el;
  }],
  'lr-prompt-studio moves on from the last message': ['add-message', async ({ mount }) => {
    const el = await mount('lr-prompt-studio', { messages: [{ id: 'm', role: 'user', content: 'Hello' }] });
    el.addEventListener('lr-change', (event) => { el.messages = event.detail.messages; });
    part(el, '[part="remove-message"]').focus();
    await press('Enter');
    return el;
  }],
  'lr-responsive-panel returns to the control that opened it': ['outside', async (page) => {
    const el = await place(page, 'lr-responsive-panel', '<lr-responsive-panel mode="inline" label="Inspector"><button>Inside</button></lr-responsive-panel>');
    page.outside.focus();
    el.open = true;
    await settle(el);
    el.querySelector('button')!.focus();
    el.open = false;
    return el;
  }],
  'lr-selection-toolbar returns to the control that opened it': ['outside', async ({ mount, outside }) => {
    outside.focus();
    const el = await mount('lr-selection-toolbar', { open: true, text: 'selected' });
    part(el, 'lr-button[data-action]').focus();
    await settle(el);
    el.open = false;
    return el;
  }],
  'lr-sequence-strip leaves the focus on a control chosen meanwhile': ['outside', async ({ mount, root, outside }) => {
    let release!: (item: { id: string; categoryId: string }) => void;
    const el = await mount('lr-sequence-strip', { source: { revision: 1, length: 3, findIndex: (id) => Number(id.slice(1)),
      getItem: () => new Promise((resolve) => { release = resolve; }),
      summarize: () => [{ startIndex: 0, endIndex: 3, categoryCounts: { a: 3 }, markerCount: 0, enabledCount: 3 }] } });
    const before = document.createElement('button');
    root.append(before);
    before.focus();
    const reveal = el.revealSourceItem(2);
    await waitUntil(() => release, 'request');
    outside.focus();
    release({ id: 'i2', categoryId: 'a' });
    await reveal;
    return el;
  }],
  'lr-suggestion-chips moves on from a removed suggestion': ['chip', async ({ mount }) => {
    const suggestions = ['a', 'b'].map((suggestionId) => ({ suggestionId, label: suggestionId }));
    const el = await mount('lr-suggestion-chips', { suggestions });
    all(el, '[part~="chip"]')[1]!.focus();
    el.suggestions = suggestions.slice(0, 1);
    return el;
  }],
  'lr-time-input returns from its picker': ['segment', async ({ mount, outside }) => {
    const el = await mount('lr-time-input', { hourFormat: '24', step: 30, value: '10:00' });
    part(el, '[data-segment="second"]').focus();
    outside.focus();
    el.step = 60;
    await settle(el);
    await el.show();
    part(el, '[data-column="minute"][aria-selected="true"]').focus();
    await el.hide();
    return el;
  }],
  'lr-timeline moves to the group that hides the focused item': ['x-a', async (page) => {
    const el = await place(page, 'lr-timeline', `<lr-timeline scale="time" collision="overlap">
      <lr-timeline-item id="x-a"><a id="x-link-a" href="#a">A</a></lr-timeline-item>
      <lr-timeline-item>B</lr-timeline-item>
      <lr-timeline-item>C</lr-timeline-item>
    </lr-timeline>`);
    const days = ['2000-01-01', '2000-01-02', '2100-01-01'];
    el.querySelectorAll('lr-timeline-item').forEach((item, index) => {
      item.timestamp = new Date(`${days[index]}T00:00:00Z`);
    });
    await settle(el);
    await focusByKeyboard(el.querySelector<HTMLElement>('#x-link-a')!);
    el.collision = 'cluster';
    await waitUntil(() => part(el.querySelector('#x-a')!, '[part="cluster"]'), 'group');
    return el;
  }],
  'lr-toast-item moves to the next notification': ['x-second', async (page) => {
    const el = await place(page, 'lr-toast-item', '<lr-toast-item id="x-first" duration="0">First</lr-toast-item><lr-toast-item id="x-second" duration="0">Second</lr-toast-item>');
    await waitUntil(() => el.nextElementSibling!.hasAttribute('data-visible'), 'visible');
    part(el, '[part="close-button"]').focus();
    await el.hide();
    return el;
  }],
  'lr-tour returns to the control that started it after a restart': ['outside', async (page) => {
    const target = await place(page, 'button', '<button>Target</button>');
    const el = await page.mount('lr-tour', { steps: [{ stepId: 's', target, heading: 'Step', content: 'Text' }] });
    page.outside.focus();
    el.start();
    await waitUntil(() => el.shadowRoot!.activeElement, 'step');
    el.addEventListener('lr-tour-end', () => el.start(), { once: true });
    el.end('api');
    await settle(el);
    el.end('api');
    return el;
  }],
  'lr-tree keeps the focused row when the list grows': ['a-1', async ({ mount }) => {
    const data = [{ id: 'a', label: 'A', expanded: true, children: ['a-0', 'a-1'].map((id) => ({ id, label: id })) }];
    const el = await mount('lr-tree', { data, label: 'Files' }, 'height:300px');
    el.querySelector('lr-tree-item')!.childItems()[1]!.focus();
    await settle(el);
    el.data = [...data, ...Array.from({ length: 600 }, (_, index) => ({ id: `n${index}`, label: `${index}` }))];
    return el;
  }],
  'lr-widget moves on when its view toggles are removed': ['collapse-button', async ({ mount }) => {
    const el = await mount('lr-widget', { label: 'Sales', collapsible: true, views: [{ viewId: 'chart', label: 'Chart' }, { viewId: 'table', label: 'Table' }] });
    part(el, '[part="view-toggle"]').focus();
    el.views = [];
    return el;
  }],
};

const describeFocus = (root: ShadowRoot, outside: Element): string => {
  const active = deepActiveElementIn(root) as HTMLElement | null;
  if (!active) return 'nothing';
  if (active === outside) return 'outside';
  for (let node: Element | undefined = active; node; node = (node.getRootNode() as ShadowRoot).host) if (node.id.startsWith('x-')) return node.id;
  if (active.closest('[part="source-controls"]')) return (active as HTMLButtonElement).disabled ? 'disabled' : 'usable';
  const item = (active as HTMLElement & { item?: { id: string } }).item;
  if (active.part.contains('annotation-tool')) return 'tool';
  return active.dataset['annotationId'] ?? active.dataset['action'] ?? active.dataset['sourceKey'] ?? active.dataset['nodeId'] ?? item?.id ?? (active as HTMLElement & { nodeId?: string }).nodeId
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
