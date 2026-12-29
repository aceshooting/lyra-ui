import { aTimeout, expect, fixture, html, waitUntil } from '@open-wc/testing';
import { nodes } from '../test/flow-canvas-fixtures.js';
import { loadChartCanvasRuntime } from './components/charts/chart/chart-model.js';
import { defineLazyChildren } from './internal/lazy-children.js';
import type { LyraElement } from './internal/lyra-element.js';
import { getLyraStyle, setLyraStyle } from './theme/theme.js';
import './components/lr-attachment-trigger.js';
import './components/lr-chart.js';
import './components/lr-comment-thread.js';
import './components/lr-data-grid.js';
import './components/lr-document-compare.js';
import './components/lr-document-viewer.js';
import './components/lr-flow-canvas.js';
import './components/lr-graph.js';
import './components/lr-lite-chart.js';
import './components/lr-log-viewer.js';
import './components/lr-mention-popover.js';
import './components/lr-org-chart.js';
import './components/lr-style-panel.js';
import './components/lr-tab.js';
import './components/lr-tab-group.js';
import './components/lr-tool-param-form.js';
import './components/lr-tool-result-dialog.js';

// Requests that wait for an update or for code, and are overtaken before they run.

type Host<T = object> = LyraElement & T;
const lazy = (load: () => Promise<unknown>) => {
  let release!: () => void;
  const gate = new Promise<void>((resolve) => { release = resolve; });
  return { release, load: () => gate.then(load) };
};

async function mount<T = object>(tag: string, properties: object): Promise<{ el: Host<T>; other: HTMLInputElement; root: HTMLElement }> {
  const root = await fixture<HTMLElement>(html`<div><input aria-label="Other"></div>`);
  const el = Object.assign(document.createElement(tag), properties) as unknown as Host<T>;
  root.prepend(el);
  await el.updateComplete;
  return { el, root, other: root.querySelector(':scope > input')! };
}

const rows = Array.from({ length: 40 }, (_, index) => ({ id: `r${index}`, name: `Row ${index}` }));

describe('focus that is asked for before an update', () => {
  const cases: ReadonlyArray<readonly [tag: string, properties: object, request: (el: never, again?: boolean) => void]> = [
    ['lr-lite-chart', { type: 'line', labels: ['a', 'b'], datasets: [{ label: 'A', data: [1, 2] }], selectable: true },
      (el: { focusMark(index: number): void }) => { el.focusMark(1); }],
    ['lr-log-viewer', { entries: rows.map(({ id, name }) => ({ id, message: name, level: 'info' })) },
      (el: { moveFocusToRow(index: number): void }) => { el.moveFocusToRow(1); }],
    ['lr-flow-canvas', { nodes }, (el: { focusActiveItem(index: number): void }) => { el.focusActiveItem(1); }],
    ['lr-comment-thread', { comments: [{ id: 'c', author: 'Ada', timestamp: 0, body: 'Text' }] },
      (el: { onReplyClick(id: string): void }) => { el.onReplyClick('c'); }],
  ];
  for (const [tag, properties, request] of cases) {
    it(`reaches ${tag}, unless the user goes elsewhere first`, async () => {
      const { el, other } = await mount(tag, properties);
      await aTimeout(50);
      request(el as never);
      await waitUntil(() => document.activeElement === el, 'the request takes the focus');
      (document.activeElement as HTMLElement).blur();
      el.requestUpdate();
      request(el as never, true);
      other.focus();
      await aTimeout(50);
      expect(document.activeElement === other).to.equal(true);
    });
  }

  it('leaves the focus where an lr-change listener of a parameter form puts it', async () => {
    const { el, other } = await mount('lr-tool-param-form', {
      schema: { type: 'object', properties: { tags: { type: 'array', items: { type: 'string' } } } },
    });
    const add = el.shadowRoot!.querySelector<HTMLElement>('[part="array-add"]')!;
    el.addEventListener('lr-change', () => { other.focus(); });
    add.focus();
    add.click();
    await el.updateComplete;
    await aTimeout(20);
    expect(document.activeElement === other).to.equal(true);
  });
});

describe('focus that moves on because its control goes', () => {
  it('leaves the options of a single-line field the user has left while they are placed', async () => {
    type Popover = { focusActiveOption(): Promise<boolean>; restoreFocus(wait: boolean): Promise<void>; cleanup?: (() => void) & { ready?: Promise<boolean> } };
    const { el, root, other } = await mount<Popover>('lr-mention-popover', { items: [{ suggestionId: 'a', label: 'Alice' }] });
    const anchor = document.createElement('input');
    root.append(anchor);
    Object.assign(el, { anchor, open: true });
    await el.updateComplete;
    anchor.focus();
    expect(await el.focusActiveOption()).to.equal(true);
    let place!: () => void;
    const { cleanup } = el;
    const replacement = Object.assign(() => cleanup?.(), { ready: new Promise<boolean>((resolve) => { place = () => resolve(true); }) });
    el.cleanup = replacement;
    const restored = el.restoreFocus(true);
    other.focus();
    place();
    await restored;
    expect(document.activeElement === other).to.equal(true);
  });
});

describe('a style pick whose stylesheet arrives late', () => {
  const key = Symbol.for('@aceshooting/lyra-ui.optional-look-loader.v1');
  const page = document as unknown as Record<symbol, unknown>;
  let previousSheets: CSSStyleSheet[];
  before(async () => {
    previousSheets = document.adoptedStyleSheets;
    const sheets = await Promise.all(['theme.css', 'density.css', 'looks/shadcn.css'].map(async (path) => {
      const sheet = new CSSStyleSheet();
      return sheet.replace(await (await fetch(new URL(`./${path}`, import.meta.url))).text());
    }));
    document.adoptedStyleSheets = [...previousSheets, ...sheets];
  });
  after(() => { document.adoptedStyleSheets = previousSheets; });
  type Panel = { disabled: boolean; select(selection: object): void; selectLook(value: string): void; failures: Map<string, unknown> };
  /** Runs `body` while the stylesheets of a pick are held back until `settle()`. */
  async function whileHeld(loads: boolean, body: (settle: () => void) => Promise<void>): Promise<void> {
    const previous = page[key], record = localStorage.getItem('lyra-theme');
    let settle!: () => void;
    const gate = new Promise<boolean>((resolve) => { settle = () => resolve(loads); });
    setLyraStyle({ look: 'lyra', density: 'comfortable' });
    page[key] = { failed: '', pending: '', ensure: () => gate, ensureField: () => gate };
    try {
      await body(settle);
    } finally {
      if (previous === undefined) delete page[key];
      else page[key] = previous;
      setLyraStyle({ mode: 'unset', look: null, density: null });
      if (record === null) localStorage.removeItem('lyra-theme');
      else localStorage.setItem('lyra-theme', record);
    }
  }
  for (const loads of [true, false]) {
    for (const interruption of ['disabled', 'disabled for a moment', 'removed'] as const) {
      it(`${loads ? 'is applied by' : 'leaves no failure in'} a panel ${interruption} meanwhile${loads && interruption !== 'removed' ? ' only if it stayed enabled' : ''}`, () => whileHeld(loads, async (settle) => {
        const { el, root } = await mount<Panel>('lr-style-panel', {});
        const events: string[] = [];
        for (const type of ['lr-change', 'lr-style-error']) el.addEventListener(type, () => events.push(type));
        el.select({ choices: { density: 'compact' } });
        el.selectLook('shadcn');
        if (interruption === 'removed') el.remove();
        else el.disabled = true;
        if (interruption === 'disabled for a moment') {
          await el.updateComplete;
          el.disabled = false;
        }
        settle();
        await aTimeout(20);
        expect(events).to.deep.equal([]);
        expect(el.failures.size).to.equal(0);
        if (interruption !== 'removed') expect([getLyraStyle().density, getLyraStyle().look]).to.deep.equal(['comfortable', 'lyra']);
        root.prepend(el);
      }));
    }
  }

  it('is applied when it was made after the panel was disabled and enabled again in the same task', () => whileHeld(true, async (settle) => {
    const { el } = await mount<Panel>('lr-style-panel', {});
    el.selectLook('shadcn');
    el.disabled = true;
    el.disabled = false;
    el.select({ choices: { density: 'compact' } });
    settle();
    await aTimeout(20);
    expect([getLyraStyle().density, getLyraStyle().look]).to.deep.equal(['compact', 'lyra']);
  }));
});

describe('the glow of the selected accent in lr-style-panel', () => {
  type Glow = { accentGlow: boolean; gemstoneStyleDocument?: Document; gemstoneStylesLoading: boolean; ensureGemstoneGlowStyles(): void };
  const settle = async (el: Host<Glow>): Promise<void> => {
    await waitUntil(() => !el.gemstoneStylesLoading);
    await aTimeout(0);
  };

  it('is not styled when it was turned off before the styles arrived', async () => {
    const { el } = await mount<Glow>('lr-style-panel', {});
    el.accentGlow = true;
    el.ensureGemstoneGlowStyles();
    el.accentGlow = false;
    await settle(el);
    expect(el.gemstoneStyleDocument === undefined).to.equal(true);
  });

  it('is styled in the document that the panel moved to before the styles arrived', async () => {
    const { el, root } = await mount<Glow>('lr-style-panel', { accentGlow: false });
    const frame = document.createElement('iframe');
    root.append(frame);
    // No further update: only the arriving styles can serve the new document.
    el.accentGlow = true;
    await el.updateComplete;
    await settle(el);
    frame.contentDocument!.body.append(el);
    await el.updateComplete;
    await settle(el);
    expect(el.gemstoneStyleDocument === frame.contentDocument).to.equal(true);
    root.append(el);
    await settle(el);
    // The styles are requested in this document and arrive in the other one.
    el.gemstoneStyleDocument = undefined;
    el.ensureGemstoneGlowStyles();
    frame.contentDocument!.body.append(el);
    el.ensureGemstoneGlowStyles = () => undefined;
    await settle(el);
    expect(el.gemstoneStyleDocument === frame.contentDocument).to.equal(true);
  });
});

describe('a menu or drawer that waits for its code', () => {
  it('stays closed after a change of the trigger ended the request', async () => {
    const part = lazy(() => import('./components/lr-dropdown.js'));
    defineLazyChildren('attachment-trigger', { dropdown: part.load, 'menu-item': () => import('./components/lr-menu-item.js') });
    const both = { capabilities: ['files', 'camera'], disabled: false };
    const triggers = await Promise.all([{ capabilities: ['files'] }, { disabled: true }].map(async (change) => {
      const { el } = await mount('lr-attachment-trigger', both);
      el.shadowRoot!.querySelector<HTMLElement>('[part="menu-trigger"]')!.click();
      Object.assign(el, change);
      // `updateComplete` waits for the code as well.
      await aTimeout(20);
      Object.assign(el, both);
      return el;
    }));
    part.release();
    await customElements.whenDefined('lr-dropdown');
    await aTimeout(60);
    expect(triggers.map((el) => el.shadowRoot!.querySelector<HTMLElement & { open: boolean }>('lr-dropdown')?.open ?? false)).to.deep.equal([false, false]);
  });

  it('does not open the tab drawer after a click elsewhere or Escape', async () => {
    const part = lazy(() => import('./components/lr-drawer.js'));
    defineLazyChildren('tab-group', { drawer: part.load });
    const root = await fixture<HTMLElement>(html`<div style="inline-size: 300px">${[1, 2].map(() => html`<lr-tab-group overflow="drawer" without-panels
      mobile-breakpoint="400px"><lr-tab panel="one" href="#one">One</lr-tab><lr-tab panel="two" href="#two">Two</lr-tab></lr-tab-group>`)}</div>`);
    const groups = [...root.querySelectorAll('lr-tab-group')];
    const triggers = (): HTMLElement[] => groups.flatMap((group) => [...group.shadowRoot!.querySelectorAll<HTMLElement>('[data-drawer-trigger]')]);
    await waitUntil(() => triggers().length === 2);
    triggers()[0]!.click();
    document.body.dispatchEvent(new PointerEvent('pointerdown', { bubbles: true, composed: true }));
    triggers()[1]!.click();
    triggers()[1]!.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', bubbles: true, composed: true, cancelable: true }));
    part.release();
    await customElements.whenDefined('lr-drawer');
    await aTimeout(60);
    const open = (): boolean[] => groups.map((group) => group.shadowRoot!.querySelector('lr-drawer')!.open);
    expect(open()).to.deep.equal([false, false]);
    triggers()[0]!.click();
    await waitUntil(() => open()[0], 'the next click opens it');
  });
});

describe('an event or a move that waits for an update', () => {
  it('reports the maximized state only if it is still the current one', async () => {
    const { el } = await mount<{ maximized: boolean }>('lr-tool-result-dialog', { open: true, maximizable: true });
    const events: boolean[] = [];
    el.addEventListener('lr-maximize-change', (event) => { events.push((event as CustomEvent<{ maximized: boolean }>).detail.maximized); });
    const button = (): HTMLElement => el.shadowRoot!.querySelector<HTMLElement>('[part="maximize-button"]')!;
    button().click();
    el.maximized = false;
    await aTimeout(20);
    expect(events).to.deep.equal([]);
    button().click();
    await waitUntil(() => events.length === 1);
    expect(events).to.deep.equal([true]);
  });

  it('does not carry a focus request of an org chart over to its next connection', async () => {
    const { el, root } = await mount<{ focusNode(key: string): boolean; focusCardElement(key: string): void }>('lr-org-chart', {
      nodes: [{ id: 'a', name: 'A' }, { id: 'b', parentId: 'a', name: 'B' }, { id: 'c', parentId: 'b', name: 'C' }], defaultExpandedDepth: 0,
    });
    let focused = 0;
    el.focusCardElement = () => { focused += 1; };
    expect(el.focusNode('c')).to.equal(true);
    const updated = Object.getPrototypeOf(el) as { updated(changed: Map<string, unknown>): void };
    (el as unknown as typeof updated).updated = function (changed) { updated.updated.call(el, changed); el.remove(); };
    await waitUntil(() => !el.isConnected);
    delete (el as unknown as Partial<typeof updated>).updated;
    root.prepend(el);
    await aTimeout(40);
    expect(focused).to.equal(0);
  });
});

describe('a move or a result that waits for code or a document', () => {
  it('keeps the node that a graph was moved to after an older fit', async () => {
    const { el } = await mount<{ view: string; fit(): void; focusNode(id: string): Promise<boolean>; bridge: Bridge }>('lr-graph', {
      nodes: [{ id: 'a' }, { id: 'b' }], edges: [{ source: 'a', target: 'b' }],
    });
    type Spatial = { fit(padding?: number): void; focusNode(id: string, zoom?: number): boolean };
    type Bridge = { spatial?: Spatial; ensureSpatial(): Promise<void> };
    const bridge = Object.values(el).find((value): value is Bridge => typeof (value as Partial<Bridge> | null)?.ensureSpatial === 'function')!;
    const moves: string[] = [];
    const spatial = { fit: () => moves.push('fit'), focusNode: () => { moves.push('focus'); return true; } } as unknown as Spatial;
    const part = lazy(async () => { bridge.spatial = new Proxy(spatial, { get: (target, key) => Reflect.get(target, key) ?? (() => undefined) }); });
    bridge.ensureSpatial = part.load as () => Promise<void>;
    el.view = '3d';
    el.fit();
    const focus = el.focusNode('b');
    part.release();
    expect(await focus).to.equal(true);
    await aTimeout(20);
    expect(moves).to.deep.equal(['focus']);
  });

  it('refuses a chart snapshot that was interrupted by a removal', async () => {
    const { el, root } = await mount<{ snapshotPng(): Promise<string> }>('lr-chart', { type: 'line', labels: ['a'], datasets: [{ label: 'A', data: [1] }] });
    const loader = loadChartCanvasRuntime as unknown as { importer: () => Promise<unknown>; pending: unknown; loaded: unknown };
    const { importer, pending, loaded } = loader;
    const part = lazy(importer);
    Object.assign(loader, { importer: part.load, pending: undefined, loaded: undefined });
    try {
      const result = el.snapshotPng().then(() => 'a picture', (error: DOMException) => error.name);
      el.remove();
      root.prepend(el);
      part.release();
      expect(await result).to.equal('InvalidStateError');
    } finally {
      Object.assign(loader, { importer, pending, loaded });
    }
  });

  it('does not expand a grid row whose detail was taken away meanwhile', async () => {
    const { el } = await mount<{ rowDetail: unknown; expandedKeys: readonly string[]; selection: { loadSelection: () => Promise<unknown> } }>('lr-data-grid', {
      label: 'Rows', rowKey: 'id', columns: [{ id: 'name', header: 'Name', accessor: 'name' }], data: rows.slice(0, 3),
    });
    const part = lazy(() => import('./components/data/data-grid/data-grid-selection.js'));
    el.selection.loadSelection = part.load;
    el.rowDetail = () => 'Detail';
    let events = 0;
    for (const type of ['lr-row-expand-request', 'lr-row-expand']) el.addEventListener(type, () => { events += 1; });
    await waitUntil(() => el.shadowRoot!.querySelector('[part="body"] [part="expand-button"]'));
    el.shadowRoot!.querySelector<HTMLElement>('[part="body"] [part="expand-button"]')!.click();
    el.rowDetail = null;
    part.release();
    await aTimeout(60);
    expect(events).to.equal(0);
    expect(el.expandedKeys.length).to.equal(0);
  });

  it('reports no jump of a document comparison for versions that were replaced', async () => {
    const { el } = await mount<{ newVersion: object; scrollToAnchor(target: string): Promise<boolean>; previewNewEl: unknown }>('lr-document-compare', {
      view: 'side-by-side', oldVersion: { id: 'a', name: 'Old', text: 'a' }, newVersion: { id: 'b', name: 'New', text: 'b' },
    });
    let land!: (found: boolean) => void;
    let jumping = false;
    Object.defineProperty(el, 'previewNewEl', { get: () => ({ scrollToAnchor: () => new Promise<boolean>((resolve) => { jumping = true; land = resolve; }) }) });
    let results = 0;
    el.addEventListener('lr-anchor-result', (event) => { if (event.target === el) results += 1; });
    const jump = el.scrollToAnchor('x');
    await waitUntil(() => jumping);
    el.newVersion = { id: 'c', name: 'Newer', text: 'c' };
    land(true);
    expect(await jump).to.equal(false);
    expect(results).to.equal(0);
  });

  it('does not jump in the versions that replaced the compared ones', async () => {
    const { el } = await mount<{ newVersion: object; scrollToAnchor(target: string): Promise<boolean> }>('lr-document-compare', {
      view: 'side-by-side', oldVersion: { id: 'a', name: 'Old', text: 'a' }, newVersion: { id: 'b', name: 'New', text: 'b' },
    });
    let jumps = 0;
    Object.defineProperty(el, 'previewNewEl', { get: () => ({ scrollToAnchor: async () => { jumps += 1; return true; } }) });
    const jump = el.scrollToAnchor('x');
    el.newVersion = { id: 'c', name: 'Newer', text: 'c' };
    expect(await jump).to.equal(false);
    expect(jumps).to.equal(0);
  });

  for (const change of ['a newer jump', 'another text'] as const) {
    it(`does not call a jump in the differences found after ${change}`, async () => {
      const { el } = await mount<{ newVersion: object; scrollToAnchor(target: string): Promise<boolean> }>('lr-document-compare', {
        view: 'diff', oldVersion: { id: 'a', name: 'Old', text: 'a' }, newVersion: { id: 'b', name: 'New', text: 'b' },
      });
      const landings: Array<(found: boolean) => void> = [];
      Object.defineProperty(el, 'diffEl', { get: () => ({ scrollToAnchor: () => new Promise<boolean>((resolve) => { landings.push(resolve); }) }) });
      const jump = el.scrollToAnchor('x');
      await waitUntil(() => landings.length === 1);
      if (change === 'another text') el.newVersion = { id: 'b', name: 'New', text: 'c' };
      else void el.scrollToAnchor('y');
      landings[0]!(true);
      expect(await jump).to.equal(false);
    });
  }

  it('does not call a jump of a document renderer found after a newer one', async () => {
    const { el } = await mount<{ scrollToAnchor(target: string): Promise<boolean> }>('lr-document-viewer', {
      open: true, src: 'data:text/plain,hello', name: 'a.unknown',
    });
    const landings: Array<(found: boolean) => void> = [];
    const renderer = Object.assign(document.createElement('div'), { scrollToAnchor: () => new Promise<boolean>((resolve) => { landings.push(resolve); }) });
    for (const [name, value] of Object.entries({ renderState: { kind: 'rendered' }, renderedElement: (): object => renderer, isAnchorCapable: (): boolean => true })) {
      Object.defineProperty(el, name, { value, configurable: true, writable: true });
    }
    const first = el.scrollToAnchor('one');
    await waitUntil(() => landings.length === 1);
    const second = el.scrollToAnchor('two');
    await waitUntil(() => landings.length === 2);
    for (const land of landings) land(true);
    expect(await Promise.all([first, second])).to.deep.equal([false, true]);
  });

  for (const end of ['a newer jump', 'a removal'] as const) {
    it(`does not keep a jump of a document viewer waiting for a document after ${end}`, async () => {
      const { el } = await mount<{ scrollToAnchor(target: string): Promise<boolean> }>('lr-document-viewer', {
        open: true, src: 'data:text/plain,hello', name: 'a.unknown',
      });
      let load!: () => void;
      const resolution = new Promise<void>((resolve) => { load = resolve; });
      for (const [name, value] of Object.entries({ renderState: { kind: 'loading' }, resolution })) {
        Object.defineProperty(el, name, { value, configurable: true, writable: true });
      }
      const jump = el.scrollToAnchor('one');
      if (end === 'a removal') el.remove();
      else void el.scrollToAnchor('two');
      expect(await Promise.race([jump, aTimeout(50).then(() => 'waiting')])).to.equal(false);
      load();
    });
  }

  it('lets a newer jump of a document viewer replace an older one', async () => {
    const { el } = await mount<{ scrollToAnchor(target: string): Promise<boolean>; previewScrollToAnchor(target: string): Promise<boolean> }>('lr-document-viewer', {
      open: true, src: 'data:text/plain,hello', name: 'a.unknown',
    });
    const jumps: string[] = [];
    el.previewScrollToAnchor = (target) => { jumps.push(target); return Promise.resolve(true); };
    const found = await Promise.all([el.scrollToAnchor('one'), el.scrollToAnchor('two')]);
    expect(found[0]).to.equal(false);
    expect(jumps).to.not.include('one');
  });
});
