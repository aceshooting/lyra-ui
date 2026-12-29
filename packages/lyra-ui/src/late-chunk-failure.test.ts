import { aTimeout, expect, fixture, html, waitUntil } from '@open-wc/testing';
import { sinkTexts } from '../test/announcements.js';
import { nodes } from '../test/flow-canvas-fixtures.js';
import { ControlMapEngine, installMapTestEnv } from '../test/map-test-harness.js';
import { setFlowLazyBridgeLoadersForTest } from './components/data/flow-canvas/flow-lazy-bridges.js';
import { setMarkdownRuntimeLoadersForTest } from './components/conversation/markdown/markdown-lazy-modules.js';
import { LYRA_MAP_EMPTY_STYLE } from './components/lr-map.js';
import { loadMapDrawingRuntime } from './components/media/map/map-feature-loader.js';
import type { LyraElement } from './internal/lyra-element.js';
import './components/lr-flow-canvas.js';
import './components/lr-markdown.js';
import './components/lr-message-parts.js';
import './components/lr-sequence-strip.js';
import './components/lr-tool-timeline.js';

/** Hands out one loader whose attempts the test settles. */
function chunk() {
  const attempts: Array<() => void> = [];
  return {
    attempts,
    load: (): Promise<never> => new Promise((_, reject) => { attempts.push(() => reject(new Error('offline'))); }),
  };
}
type Chunk = ReturnType<typeof chunk>;
type Host<T> = LyraElement & T;

let restore: Array<() => void> = [];
afterEach(() => {
  for (const undo of restore.splice(0)) undo();
  setFlowLazyBridgeLoadersForTest();
  setMarkdownRuntimeLoadersForTest();
});

async function append<T>(tag: string, properties: object): Promise<Host<T>> {
  const el = Object.assign(document.createElement(tag), properties) as unknown as Host<T>;
  (await fixture<HTMLElement>(html`<div></div>`)).append(el);
  // `updateComplete` waits for the code that a test holds back.
  await waitUntil(() => el.hasUpdated);
  return el;
}

async function mountMap(code: Chunk, properties: object): Promise<LyraElement> {
  const undo = installMapTestEnv();
  const loader = loadMapDrawingRuntime as unknown as { importer: unknown; pending: unknown; loaded: unknown };
  const { importer, pending, loaded } = loader;
  Object.assign(loader, { importer: code.load, pending: undefined, loaded: undefined });
  restore.push(() => { Object.assign(loader, { importer, pending, loaded }); undo(); });
  const el = await append<{ map?: ControlMapEngine; whenStyleReady(): Promise<unknown> }>('lr-map', {
    engine: 'maplibre', mapStyle: LYRA_MAP_EMPTY_STYLE, controls: { attribution: false },
    loadLibrary: async () => ({ Map: ControlMapEngine }),
  });
  el.style.cssText = 'inline-size: 480px; block-size: 320px';
  await waitUntil(() => el.map !== undefined);
  el.map!.ready = true;
  el.map!.fire('load');
  await el.whenStyleReady();
  return Object.assign(el, properties);
}

interface Row {
  readonly name: string;
  /** Renders the component with the optional part on; its code goes through `code.load`. */
  mount(code: Chunk): Promise<LyraElement>;
  off(el: LyraElement): void;
  on(el: LyraElement): void;
}

const set = (values: object) => (el: LyraElement): void => { Object.assign(el, values); };
const fence = { fenceRenderers: { note: () => 'Note' } };
const approval = { entries: [{ id: 'a', name: 'Read', args: {}, status: 'pending', needsApproval: true }] };

const rows: readonly Row[] = [
  {
    name: 'map drawing',
    mount: (code) => mountMap(code, { drawMode: 'line' }),
    off: set({ drawMode: 'none' }),
    on: set({ drawMode: 'line' }),
  },
  {
    name: 'Markdown fences',
    mount: (code) => {
      setMarkdownRuntimeLoadersForTest({ fenceController: code.load });
      return append('lr-markdown', { content: '```note\nx\n```', ...fence });
    },
    off: set({ fenceRenderers: undefined }),
    on: set(fence),
  },
  {
    name: 'progressive Markdown',
    mount: (code) => {
      setMarkdownRuntimeLoadersForTest({ progressive: code.load });
      return append('lr-markdown', { content: '# H', streaming: true, streamingRender: 'progressive' });
    },
    off: set({ streaming: false }),
    on: set({ streaming: true }),
  },
  {
    name: 'tool approval',
    mount: (code) => append('lr-tool-timeline', { loadSurface: code.load, ...approval }),
    off: set({ entries: [] }),
    on: set(approval),
  },
];

for (const { name, mount, off, on } of rows) for (const when of ['after', 'before'] as const) {
  it(`says nothing about code for ${name} that fails ${when} the update that ends its use, and asks again`, async () => {
    const code = chunk();
    const el = await mount(code);
    let errors = 0;
    el.addEventListener('lr-render-error', () => { errors += 1; });
    await waitUntil(() => code.attempts.length === 1);
    const said = sinkTexts('assertive').length;
    let update!: () => void;
    const held = new Promise<void>((resolve) => { update = resolve; });
    const host = el as unknown as { scheduleUpdate?: () => unknown };
    const { scheduleUpdate } = Object.getPrototypeOf(el) as Required<typeof host>;
    if (when === 'before') host.scheduleUpdate = () => held.then(() => scheduleUpdate.call(el));
    off(el);
    await aTimeout(20);
    code.attempts[0]!();
    await aTimeout(60);
    update();
    delete host.scheduleUpdate;
    await el.updateComplete;
    expect(errors).to.equal(0);
    expect(el.shadowRoot!.querySelectorAll('[part="configuration-error"], [part="annotation-error"], [part="load-error"], [part="error"]').length).to.equal(0);
    // wait-reason: the notice of a missing part is announced 100 ms after its region mounts.
    await aTimeout(120);
    expect(sinkTexts('assertive').length).to.equal(said);
    on(el);
    await waitUntil(() => code.attempts.length === 2, 'the next use asks for the code again');
  });
}

it('reports a missing approval dialog beside an entry that cannot be read, and asks again for the next approval', async () => {
  const code = chunk();
  const unreadable = { id: 'x', name: 'Bad', args: {}, status: 'pending', get needsApproval(): boolean { throw new Error('unreadable'); } };
  const el = await append<{ entries: unknown }>('lr-tool-timeline', { loadSurface: code.load, entries: [unreadable, ...approval.entries] });
  await waitUntil(() => code.attempts.length === 1);
  code.attempts[0]!();
  await waitUntil(() => el.shadowRoot!.querySelector('[part="load-error"]'), 'the failure is shown');
  el.entries = [];
  await el.updateComplete;
  el.entries = approval.entries;
  await waitUntil(() => code.attempts.length === 2, 'the next approval asks for the code again');
  code.attempts[1]!();
  await el.updateComplete;
});

it('asks again for the list of a flow canvas that failed while the canvas was shown, also before an update', async () => {
  const code = chunk();
  setFlowLazyBridgeLoadersForTest({ list: code.load });
  const el = await append<{ presentation: string }>('lr-flow-canvas', { presentation: 'list', nodes });
  await waitUntil(() => code.attempts.length === 1);
  let update!: () => void;
  const held = new Promise<void>((resolve) => { update = resolve; });
  const host = el as unknown as { scheduleUpdate?: () => unknown };
  const { scheduleUpdate } = Object.getPrototypeOf(el) as Required<typeof host>;
  host.scheduleUpdate = () => held.then(() => scheduleUpdate.call(el));
  el.presentation = 'canvas';
  await aTimeout(20);
  code.attempts[0]!();
  await aTimeout(20);
  el.presentation = 'list';
  update();
  delete host.scheduleUpdate;
  await waitUntil(() => code.attempts.length === 2, 'the list asks for its code again');
  code.attempts[1]!();
  await el.updateComplete;
});

for (const end of ['cancelled', 'ended by the pick mode'] as const) it(`reports code that is missing for the edit of a finished shape, unless the edit was ${end}`, async () => {
  const code = chunk();
  const el = await mountMap(code, {}) as Host<{ editDrawing(shape: object): boolean; cancelDrawing(): boolean; pickMode: boolean }>;
  const said = sinkTexts('assertive').length;
  el.editDrawing({});
  await waitUntil(() => code.attempts.length === 1);
  if (end === 'cancelled') el.cancelDrawing();
  else {
    el.pickMode = true;
    el.pickMode = false;
  }
  code.attempts[0]!();
  // wait-reason: the notice of a missing part is announced 100 ms after its region mounts.
  await aTimeout(150);
  expect(sinkTexts('assertive').length).to.equal(said);
  el.editDrawing({});
  await waitUntil(() => code.attempts.length === 2);
  code.attempts[1]!();
  await waitUntil(() => sinkTexts('assertive').length > said, 'the failure is announced');
});

it('says nothing about the renderer of a message part that is gone', async () => {
  const define = customElements.define;
  customElements.define = function (name, ...rest) {
    if (name === 'lr-citation-badge') throw new Error('offline');
    define.call(this, name, ...rest);
  };
  restore.push(() => { customElements.define = define; });
  const cite = [{ id: 'c', type: 'citation', citation: { sourceId: 'one', label: 'One' } }];
  const el = await append<{ parts: unknown; rendererLoads: Map<string, unknown> }>('lr-message-parts', { contentMode: 'plain' });
  let errors = 0;
  el.addEventListener('lr-render-error', () => { errors += 1; });
  el.parts = cite;
  // The load can end between two polls of waitUntil(), so follow the update itself.
  for (let turn = 0; turn < 100 && el.rendererLoads.size === 0; turn += 1) await Promise.resolve();
  expect(el.rendererLoads.size).to.equal(1);
  el.parts = [];
  await waitUntil(() => el.rendererLoads.size === 0);
  await el.updateComplete;
  expect(errors).to.equal(0);
  el.parts = cite;
  await waitUntil(() => errors === 1);
});

const reconnected: ReadonlyArray<readonly [name: string, mount: (code: Chunk) => Promise<LyraElement>]> = [
  ['a sequence source', (code) => append('lr-sequence-strip', { loadSourceController: code.load, source: { revision: 1 } })],
  ['flow editing', (code) => {
    setFlowLazyBridgeLoadersForTest({ editing: code.load });
    return append('lr-flow-canvas', { nodesDraggable: true, nodes });
  }],
  ['the flow list', (code) => {
    setFlowLazyBridgeLoadersForTest({ list: code.load });
    return append('lr-flow-canvas', { presentation: 'list', nodes });
  }],
];

for (const [name, mount] of reconnected) {
  it(`asks again for the code of ${name} that failed while the element was out of the page`, async () => {
    const code = chunk();
    const pending = mount(code);
    await waitUntil(() => code.attempts.length === 1);
    const find = (): LyraElement | null => document.querySelector('lr-sequence-strip, lr-flow-canvas');
    await waitUntil(() => find()?.isConnected);
    const el = find()!, wrapper = el.parentElement!;
    el.remove();
    code.attempts[0]!();
    await pending;
    await aTimeout(20);
    wrapper.append(el);
    await waitUntil(() => code.attempts.length === 2, 'the code is asked for again');
    code.attempts[1]!();
    await el.updateComplete;
  });
}
