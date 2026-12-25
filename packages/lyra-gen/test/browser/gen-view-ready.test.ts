import { expect, fixture, html, oneEvent, waitUntil } from '@open-wc/testing';
import { createCatalog, dashboardCatalog, initialCatalog, preloadCatalog } from '../../src/catalog.js';
import { LyraGenFunctionRegistry } from '../../src/functions.js';
import { LyraGenViewElement } from '../../src/gen-view.js';
import type { LyraGenReady } from '../../src/gen-view.class.js';
import type { LyraGenCatalog, LyraGenNode, LyraGenView } from '../../src/types.js';

function view(root: LyraGenNode, catalog: LyraGenCatalog, revision = 0): LyraGenView {
  return { version: '1', surfaceId: 'readiness', revision, catalog: { id: catalog.id, version: catalog.version }, root };
}
function deferred() {
  let resolve!: () => void;
  let reject!: (reason: Error) => void;
  const promise = new Promise<void>((yes, no) => { resolve = yes; reject = no; });
  return { promise, resolve, reject };
}
const tick = async () => { await new Promise<void>(resolve => requestAnimationFrame(() => resolve())); await Promise.resolve(); };

class DelayedChild extends HTMLElement {
  readonly completion = deferred();
  get updateComplete() { return this.completion.promise.then(() => true); }
}
customElements.define('gen-readiness-child', DelayedChild);
customElements.define('gen-retry-child', class extends HTMLElement {});

/** A component whose first load fails, as after a network blip, and whose later loads succeed. */
function flakyCatalog(id: string) {
  let attempts = 0;
  const catalog = createCatalog({ id, version: '1', components: { flaky: { tag: 'gen-retry-child', properties: {},
    load: () => attempts++ === 0 ? Promise.reject(new Error('offline')) : Promise.resolve() } } });
  return { catalog, attempts: () => attempts };
}
const placeholder = (element: LyraGenViewElement) => element.shadowRoot!.querySelector('[data-gen-id="flaky"]')?.getAttribute('part');

describe('generated view public readiness', () => {
  it('waits for the trusted loader and generated child update before publishing readiness', async () => {
    const loaded = deferred();
    const catalog = createCatalog({ id: 'readiness', version: '1', components: { slow: { tag: 'gen-readiness-child', properties: {}, load: () => loaded.promise } } });
    const element = await fixture<LyraGenViewElement>(html`<lr-gen-view .catalog=${catalog} .document=${view({ id: 'slow', type: 'slow' }, catalog)}></lr-gen-view>`);
    const events: LyraGenReady[] = [];
    element.addEventListener('lr-gen-ready', event => events.push(event.detail));
    expect(element.status).to.equal('loading');
    expect(element.busy).to.equal(true);
    expect(element.getAttribute('aria-busy')).to.equal('true');
    loaded.resolve();
    await waitUntil(() => element.shadowRoot!.querySelector('gen-readiness-child') !== null);
    const child = element.shadowRoot!.querySelector<DelayedChild>('gen-readiness-child')!;
    expect(element.status).to.equal('loading');
    expect(events.length).to.equal(0);
    const ready = oneEvent(element, 'lr-gen-ready');
    child.completion.resolve();
    expect((await ready as CustomEvent<LyraGenReady>).detail).to.deep.equal({ surfaceId: 'readiness', revision: 0 });
    expect(element.status).to.equal('ready');
    expect(element.busy).to.equal(false);
    expect(element.getAttribute('aria-busy')).to.equal('false');
    expect(events.length).to.equal(1);
  });

  it('starts loading every component of a view at once, whatever its depth, and loads each one once', async () => {
    const pending: Record<string, ReturnType<typeof deferred>> = {};
    const started: string[] = [];
    const nested = (role: string, children: boolean) => ({ tag: 'section', properties: {}, ...(children ? { children: true as const } : {}), load: () => { started.push(role); return (pending[role] = deferred()).promise; } });
    const catalog = createCatalog({ id: 'nested', version: '1', components: { outer: nested('outer', true), middle: nested('middle', true), inner: nested('inner', false), row: nested('row', false) } });
    const element = await fixture<LyraGenViewElement>(html`<lr-gen-view .catalog=${catalog} .document=${view({ id: 'outer', type: 'outer', children: [
      { id: 'middle', type: 'middle', children: [{ id: 'inner', type: 'inner' }] },
      { id: 'list', type: 'middle', repeat: { from: 'live', items: '/rows', key: '/id' }, children: [{ id: 'row', type: 'row' }] },
    ] }, catalog)}></lr-gen-view>`);
    await waitUntil(() => started.length > 0, 'Loading starts');
    await tick();
    expect([...started].sort()).to.deep.equal(['inner', 'middle', 'outer', 'row']);
    // A component no row shows yet neither holds the view back nor fails it.
    pending['row']!.reject(new Error('offline'));
    for (const role of ['inner', 'outer', 'middle']) { pending[role]!.resolve(); await tick(); await tick(); }
    await waitUntil(() => element.status === 'ready', 'The nested view is ready');
    expect(element.elementForNode('inner') !== undefined).to.equal(true);
    expect(started.length).to.equal(4);
  });

  it('replaces loading panels inside the board grid and reconciles their keyed descendants', async () => {
    const loaded = deferred();
    const components = dashboardCatalog().components;
    const panel = components['panel']!;
    const catalog = createCatalog({ id: 'board-readiness', version: '1', components: {
      ...components,
      panel: { ...panel, load: async () => { await loaded.promise; await panel.load!(); } },
    } });
    const details: LyraGenNode = { id: 'details', type: 'panel', props: { label: 'Details' },
      children: [{ id: 'description', type: 'text', text: 'Ready' }] };
    const board = (children: readonly LyraGenNode[]): LyraGenNode => ({ id: 'board', type: 'board', children });
    const element = await fixture<LyraGenViewElement>(html`<lr-gen-view .catalog=${catalog}
      .document=${view(board([details, { id: 'summary', type: 'panel', props: { label: 'Summary' } }]), catalog)}></lr-gen-view>`);
    const root = element.shadowRoot!;
    expect(root.querySelectorAll('[part="loading"]').length).to.equal(2);
    const ready = oneEvent(element, 'lr-gen-ready');
    loaded.resolve();
    await ready;
    const ids = () => [...root.querySelectorAll<HTMLElement>('[data-gen-id]')].map(node => node.dataset['genId']);
    expect(ids()).to.deep.equal(['board', 'details', 'description', 'summary']);
    expect(root.querySelectorAll('[part="loading"]').length).to.equal(0);
    expect(root.querySelectorAll('[data-gen-board-grid] > lr-widget').length).to.equal(2);
    const retained = element.elementForNode('details');
    const revised = oneEvent(element, 'lr-gen-ready');
    element.document = view(board([details]), catalog, 1);
    expect((await revised as CustomEvent<LyraGenReady>).detail.revision).to.equal(1);
    expect(element.elementForNode('details') === retained).to.equal(true);
    expect(ids()).to.deep.equal(['board', 'details', 'description']);
  });

  it('keeps loader errors distinct from readiness and never exposes technical error text', async () => {
    const loaded = deferred();
    const catalog = createCatalog({ id: 'readiness', version: '1', components: { slow: { tag: 'div', properties: {}, load: () => loaded.promise } } });
    const element = await fixture<LyraGenViewElement>(html`<lr-gen-view .catalog=${catalog} .document=${view({ id: 'slow', type: 'slow' }, catalog)}></lr-gen-view>`);
    let ready = 0;
    element.addEventListener('lr-gen-ready', () => ready++);
    loaded.reject(new Error('Technical detail must remain private'));
    await waitUntil(() => element.status === 'error');
    expect(element.busy).to.equal(false);
    expect(element.getAttribute('aria-busy')).to.equal('false');
    expect(element.shadowRoot!.textContent).not.to.contain('Technical detail');
    expect(ready).to.equal(0);
  });

  it('keeps a rejected child update in error with a localized fallback and no ready event', async () => {
    const catalog = createCatalog({ id: 'readiness', version: '1', components: { slow: { tag: 'gen-readiness-child', properties: {} } } });
    const element = await fixture<LyraGenViewElement>(html`<lr-gen-view .catalog=${catalog} .document=${view({ id: 'slow', type: 'slow' }, catalog)}></lr-gen-view>`);
    const child = element.shadowRoot!.querySelector<DelayedChild>('gen-readiness-child')!;
    let ready = 0;
    element.addEventListener('lr-gen-ready', () => ready++);
    child.completion.reject(new Error('Private child failure'));
    await waitUntil(() => element.status === 'error' && element.shadowRoot!.querySelector('[part="error"]') !== null);
    expect(element.shadowRoot!.querySelector('[part="error"]')?.textContent).to.equal('This component could not be loaded.');
    expect(ready).to.equal(0);
    element.requestUpdate();
    await element.updateComplete;
    expect(element.status).to.equal('error');
    expect(ready).to.equal(0);
  });

  it('does not publish a superseded revision after its pending child finishes', async () => {
    const catalog = createCatalog({ id: 'readiness', version: '1', components: { slow: { tag: 'gen-readiness-child', properties: {} }, text: initialCatalog.components['text']! } });
    const element = await fixture<LyraGenViewElement>(html`<lr-gen-view .catalog=${catalog} .document=${view({ id: 'slow', type: 'slow' }, catalog)}></lr-gen-view>`);
    const child = element.shadowRoot!.querySelector<DelayedChild>('gen-readiness-child')!;
    const revisions: number[] = [];
    element.addEventListener('lr-gen-ready', event => revisions.push(event.detail.revision));
    element.document = view({ id: 'text', type: 'text', text: 'Replacement' }, catalog, 1);
    child.completion.resolve();
    const ready = oneEvent(element, 'lr-gen-ready');
    await ready;
    await tick();
    expect(revisions).to.deep.equal([1]);
    expect(element.status).to.equal('ready');
  });

  it('does not publish detached work and resumes the same unfinished revision on reconnect', async () => {
    const catalog = createCatalog({ id: 'readiness', version: '1', components: { slow: { tag: 'gen-readiness-child', properties: {} } } });
    const element = await fixture<LyraGenViewElement>(html`<lr-gen-view .catalog=${catalog} .document=${view({ id: 'slow', type: 'slow' }, catalog)}></lr-gen-view>`);
    const parent = element.parentNode!;
    const child = element.shadowRoot!.querySelector<DelayedChild>('gen-readiness-child')!;
    let count = 0;
    element.addEventListener('lr-gen-ready', () => count++);
    element.remove();
    child.completion.resolve();
    await tick();
    expect(element.status).to.equal('interrupted');
    expect(element.busy).to.equal(false);
    expect(count).to.equal(0);
    const ready = oneEvent(element, 'lr-gen-ready');
    parent.appendChild(element);
    await ready;
    expect(element.status).to.equal('ready');
    expect(count).to.equal(1);
    element.remove();
    parent.appendChild(element);
    await element.updateComplete;
    await tick();
    expect(count).to.equal(1);
  });

  it('emits once for each accepted rendered revision without duplicates from repeated bindings or local edits', async () => {
    const root: LyraGenNode = { id: 'field', type: 'input', props: { label: 'Field', value: '' }, bindings: { value: '/field' } };
    const element = await fixture<LyraGenViewElement>(html`<lr-gen-view .catalog=${initialCatalog}></lr-gen-view>`);
    const revisions: number[] = [];
    element.addEventListener('lr-gen-ready', event => revisions.push(event.detail.revision));
    const source = view(root, initialCatalog);
    let ready = oneEvent(element, 'lr-gen-ready');
    element.document = source;
    await ready;
    const input = element.shadowRoot!.querySelector<HTMLElement & { value: string }>('[data-gen-id="field"]')!;
    input.value = 'Edit';
    input.dispatchEvent(new CustomEvent('lr-input', { bubbles: true, composed: true }));
    await element.updateComplete;
    await tick();
    element.document = source;
    element.requestUpdate();
    await element.updateComplete;
    await tick();
    element.document = structuredClone(source);
    await element.updateComplete;
    await tick();
    expect(revisions).to.deep.equal([0]);
    ready = oneEvent(element, 'lr-gen-ready');
    element.document = view({ ...root, props: { ...root.props, hint: 'Updated' } }, initialCatalog, 1);
    await ready;
    expect(revisions).to.deep.equal([0, 1]);
    expect(input.value).to.equal('Edit');
  });
  it('retries a component that failed to load when the next document arrives', async () => {
    const { catalog, attempts } = flakyCatalog('retry-document');
    const element = await fixture<LyraGenViewElement>(html`<lr-gen-view .catalog=${catalog} .document=${view({ id: 'flaky', type: 'flaky' }, catalog)}></lr-gen-view>`);
    await waitUntil(() => element.status === 'error', 'the first load failed');
    await waitUntil(() => placeholder(element) === 'error', 'the placeholder shows the failure');
    element.document = view({ id: 'flaky', type: 'flaky' }, catalog, 1);
    await waitUntil(() => element.shadowRoot!.querySelector('gen-retry-child') !== null, 'the next document loads the component again');
    await waitUntil(() => element.status === 'ready', 'the retried view is ready');
    expect(attempts()).to.equal(2);
  });

  it('retries a component that failed to load when the view reconnects', async () => {
    const { catalog, attempts } = flakyCatalog('retry-reconnect');
    const element = await fixture<LyraGenViewElement>(html`<lr-gen-view .catalog=${catalog} .document=${view({ id: 'flaky', type: 'flaky' }, catalog)}></lr-gen-view>`);
    await waitUntil(() => element.status === 'error', 'the first load failed');
    const parent = element.parentNode!;
    element.remove();
    parent.appendChild(element);
    await waitUntil(() => element.shadowRoot!.querySelector('gen-retry-child') !== null, 'reconnecting loads the component again');
    expect(placeholder(element)).to.equal(null);
    expect(attempts()).to.equal(2);
  });

  it('renders from a module preloadCatalog warmed before any view connected, without loading it again', async () => {
    let calls = 0;
    const catalog = createCatalog({ id: 'preload-warm', version: '1', components: { warm: { tag: 'gen-retry-child', properties: {}, load: async () => { calls++; } } } });
    expect(await preloadCatalog(catalog)).to.deep.equal({ loaded: ['warm'], failed: [], unknown: [] });
    const element = await fixture<LyraGenViewElement>(html`<lr-gen-view .catalog=${catalog} .document=${view({ id: 'warm', type: 'warm' }, catalog)}></lr-gen-view>`);
    await waitUntil(() => element.status === 'ready', 'the warmed view is ready');
    expect(element.shadowRoot!.querySelector('gen-retry-child') !== null).to.equal(true);
    expect(calls).to.equal(1);
  });

  it('retries a module whose preload failed when a view first renders it', async () => {
    const { catalog, attempts } = flakyCatalog('preload-retry');
    const result = await preloadCatalog(catalog, ['flaky']);
    expect(result.failed.map(failure => failure.role)).to.deep.equal(['flaky']);
    const element = await fixture<LyraGenViewElement>(html`<lr-gen-view .catalog=${catalog} .document=${view({ id: 'flaky', type: 'flaky' }, catalog)}></lr-gen-view>`);
    await waitUntil(() => element.status === 'ready', 'the view loads the component again');
    expect(placeholder(element)).to.equal(null);
    expect(attempts()).to.equal(2);
  });

  it('keeps a component that failed to load as failed while the same document is re-rendered', async () => {
    const { catalog, attempts } = flakyCatalog('retry-same');
    const element = await fixture<LyraGenViewElement>(html`<lr-gen-view .catalog=${catalog} .document=${view({ id: 'flaky', type: 'flaky' }, catalog)}></lr-gen-view>`);
    await waitUntil(() => element.status === 'error', 'the first load failed');
    element.bindingState = {};
    await element.updateComplete;
    await tick();
    expect(element.status).to.equal('error');
    expect(attempts()).to.equal(1);
  });

  const readiness = (element: LyraGenViewElement): unknown[] => [element.status, element.busy, element.getAttribute('aria-busy')];
  const ready = ['ready', false, 'false'], loading = ['loading', true, 'true'];
  /** A view whose `figure` shows live data. Its adapter runs while an update renders, and notes what a host or a screen reader finds then. */
  function liveFigure(...children: LyraGenNode[]) {
    const element = document.createElement('lr-gen-view') as LyraGenViewElement;
    const rendering: unknown[][] = [];
    const catalog = (): LyraGenCatalog => createCatalog({ id: 'live', version: '1', components: {
      group: { tag: 'div', properties: {}, children: true },
      figure: { tag: 'gen-retry-child', properties: { title: { type: 'string' } }, prepareProperties: props => { if (props['title'] !== undefined) rendering.push(readiness(element)); if (props['title'] === 'bad') throw new Error('Bad data'); return props; } },
      field: { tag: 'input', properties: { value: { type: 'string' } }, fieldPurpose: 'general', bindings: { value: { event: 'input', property: 'value' } } },
    }, queries: { total: { params: { type: 'object', properties: {}, additionalProperties: false } } } });
    const root: LyraGenNode = { id: 'root', type: 'group', children: [{ id: 'figure', type: 'figure', liveReads: { title: '/load' } }, ...children] };
    element.catalog = catalog();
    element.document = view(root, element.catalog);
    let load = 0;
    const publish = async (value = String(++load)): Promise<unknown[][]> => {
      element.liveData = { load: value };
      await element.updateComplete;
      expect(element.elementForNode('figure')?.title).to.equal(value === 'bad' ? undefined : value);
      return rendering.splice(0);
    };
    return { element, catalog, root, publish };
  }

  it('stays ready while only live data changes, and reports loading when anything else changes with it', async () => {
    const { element, catalog, root, publish } = liveFigure({ id: 'field', type: 'field', props: { value: '' }, bindings: { value: '/name' } }, { id: 'total', type: 'group', dataQuery: { name: 'total' } });
    let events = 0;
    element.addEventListener('lr-gen-ready', () => events++);
    document.body.append(element);
    try {
      expect(await publish(), 'the first render').to.deep.equal([loading]);
      expect((await element.whenSettled()).outcome).to.equal('ready');
      for (const update of ['first', 'second']) {
        expect(await publish(), `the ${update} live update`).to.deep.equal([ready]);
        expect(readiness(element)).to.deep.equal(ready);
      }
      expect((await element.whenSettled(0)).outcome).to.equal('ready');

      expect(await publish('bad')).to.deep.equal([ready]);
      expect(readiness(element), 'a live update that fails').to.deep.equal(['error', false, 'false']);
      expect(await publish(), 'the update after it').to.deep.equal([loading]);

      const reply = deferred();
      const changes: Readonly<Record<string, () => void>> = {
        'an edit': () => { const field = element.elementForNode('field') as HTMLInputElement; field.value = 'Ada'; field.dispatchEvent(new Event('input')); },
        state: () => { element.bindingState = { name: 'Grace' }; },
        limits: () => { element.limits = { maxStringLength: 4096 }; },
        functions: () => { element.functions = new LyraGenFunctionRegistry(new Map()); },
        'the query provider': () => { element.queryProvider = () => reply.promise.then(() => null); },
        'a query result': () => { reply.resolve(); },
        catalog: () => { element.catalog = catalog(); },
        document: () => { element.document = view(root, element.catalog!, 1); },
        preview: () => { element.partial = { view: view(root, element.catalog!, 2), partialNodes: [], sequence: 1, receivedCodeUnits: 0 }; },
      };
      for (const [name, change] of Object.entries(changes)) {
        await waitUntil(() => element.status === 'ready', `Ready before ${name}`);
        change();
        expect(await publish(), name).to.deep.equal([loading]);
      }
      expect(readiness(element), 'a preview is never ready').to.deep.equal(loading);
      expect(events, 'only the new document is announced').to.equal(2);
    } finally { element.remove(); }
  });

  it('stays ready through a live update beside a component recovery="isolate" replaced', async () => {
    const { element, publish } = liveFigure({ id: 'broken', type: 'figure', props: { title: 'bad' } });
    element.recovery = 'isolate';
    document.body.append(element);
    try {
      expect((await element.whenSettled()).outcome).to.equal('ready');
      await publish();
      expect(await publish()).to.deep.equal([ready]);
      expect(element.elementForNode('broken')).to.equal(undefined);
    } finally { element.remove(); }
  });

  it('reports loading for a live update that shows a component that still loads', async () => {
    const loaded = deferred();
    const catalog = createCatalog({ id: 'live-rows', version: '1', components: { list: { tag: 'section', properties: {}, children: true }, row: { tag: 'gen-retry-child', properties: {}, load: () => loaded.promise } } });
    const element = await fixture<LyraGenViewElement>(html`<lr-gen-view .catalog=${catalog} .document=${view({ id: 'list', type: 'list', repeat: { items: '/rows', key: '' }, children: [{ id: 'row', type: 'row' }] }, catalog)}></lr-gen-view>`);
    await waitUntil(() => element.status === 'ready', 'The empty list is ready');
    element.liveData = { rows: ['a'] };
    await element.updateComplete;
    expect(readiness(element)).to.deep.equal(loading);
    loaded.resolve();
    await waitUntil(() => element.status === 'ready', 'The row loads');
    expect(element.elementForNode('row@sa') !== undefined).to.equal(true);
  });

  it('renders and publishes readiness in a page that delivers no animation frames', async () => {
    for (const visibility of ['hidden', 'visible'] as const) {
      const request = window.requestAnimationFrame, cancel = window.cancelAnimationFrame;
      window.requestAnimationFrame = () => 0;
      window.cancelAnimationFrame = () => {};
      Object.defineProperty(document, 'visibilityState', { configurable: true, get: () => visibility });
      try {
        const catalog = createCatalog({ id: `frameless-${visibility}`, version: '1', components: { plain: { tag: 'gen-retry-child', properties: {} } } });
        const element = document.createElement('lr-gen-view') as LyraGenViewElement;
        const ready = oneEvent(element, 'lr-gen-ready');
        element.catalog = catalog;
        element.document = view({ id: 'plain', type: 'plain' }, catalog);
        document.body.appendChild(element);
        try {
          expect((await ready as CustomEvent<LyraGenReady>).detail.revision, visibility).to.equal(0);
          expect(element.shadowRoot!.querySelector('gen-retry-child') !== null, visibility).to.equal(true);
        } finally { element.remove(); }
      } finally {
        window.requestAnimationFrame = request;
        window.cancelAnimationFrame = cancel;
        delete (document as unknown as Record<string, unknown>)['visibilityState'];
      }
    }
  });

  it('transitions a multi-frame document to ready while liveData updates every frame', async () => {
    const slowCatalog = createCatalog({
      id: 'stream-live',
      version: '1',
      components: {
        stack: { tag: 'div', properties: {}, children: true },
        item: {
          tag: 'span',
          properties: { title: { type: 'string' } },
          prepareProperties: props => {
            // Take ~1ms per node so 12 nodes span more than one 4ms render slice.
            const until = performance.now() + 1;
            while (performance.now() < until) { /* burn slice budget */ }
            return props;
          },
        },
      },
    });
    const children: LyraGenNode[] = Array.from({ length: 12 }, (_, index) => ({
      id: `item-${index}`,
      type: 'item',
      props: { title: 'init' },
      ...(index === 0 ? { liveReads: { title: '/tick' } } : {}),
    }));
    const element = await fixture<LyraGenViewElement>(html`<lr-gen-view .catalog=${slowCatalog}></lr-gen-view>`);
    let readyEvents = 0;
    element.addEventListener('lr-gen-ready', () => readyEvents++);
    let frame = 0;
    let running = true;
    const pump = (): void => {
      if (!running) return;
      element.liveData = { tick: `frame-${++frame}` };
      requestAnimationFrame(pump);
    };
    element.document = view({ id: 'root', type: 'stack', children }, slowCatalog);
    const settled = element.whenSettled(0);
    requestAnimationFrame(pump);
    try {
      await waitUntil(() => element.status === 'ready' && readyEvents === 1, 'document becomes ready despite per-frame live updates', { timeout: 5000 });
      expect((await settled).outcome).to.equal('ready');
      const seenFrame = frame;
      await waitUntil(() => frame > seenFrame + 2 && element.elementForNode('item-0')?.title === `frame-${frame}` || (element.elementForNode('item-0')?.title ?? '').startsWith('frame-'), 'live updates apply in place', { timeout: 5000 });
      expect(element.status).to.equal('ready');
      expect(readyEvents).to.equal(1);
    } finally {
      running = false;
    }
  });

  it('recovers status from error to ready after a throwing setter and retries live data that arrived mid-render', async () => {
    const tagName = 'gen-throwing-setter-child';
    if (!customElements.get(tagName)) {
      customElements.define(tagName, class extends HTMLElement {
        private _metric = '';
        constructor() {
          super();
          this.attachShadow({ mode: 'open' });
        }
        get metric(): string { return this._metric; }
        set metric(value: string) {
          if (value === 'boom') throw new Error('Setter rejected value');
          this._metric = value;
          this.shadowRoot!.textContent = value;
        }
      });
    }
    let sliceHook: (() => void) | undefined;
    const setterCatalog = createCatalog({
      id: 'setter-recover',
      version: '1',
      components: {
        stack: { tag: 'div', properties: {}, children: true },
        pad: {
          tag: 'span',
          properties: {},
          prepareProperties: props => {
            const until = performance.now() + 5;
            while (performance.now() < until) { /* exceed RENDER_SLICE_MS so preparation yields a frame */ }
            sliceHook?.();
            sliceHook = undefined;
            return props;
          },
        },
        gauge: { tag: tagName, properties: { metric: { type: 'string' } } },
      },
    });
    const doc = view({
      id: 'root',
      type: 'stack',
      children: [
        { id: 'pad-0', type: 'pad' },
        { id: 'pad-1', type: 'pad' },
        { id: 'pad-2', type: 'pad' },
        { id: 'g', type: 'gauge', props: { metric: 'initial' }, liveReads: { metric: '/metric' } },
      ],
    }, setterCatalog);
    const element = await fixture<LyraGenViewElement>(html`<lr-gen-view .catalog=${setterCatalog} .document=${doc} .liveData=${{ metric: 'ok-1' }}></lr-gen-view>`);
    await waitUntil(() => element.status === 'ready');
    expect(element.elementForNode('g')?.shadowRoot?.textContent).to.equal('ok-1');

    // A throwing live value puts status in error; a later valid live value recovers status back to ready.
    element.liveData = { metric: 'boom' };
    await element.updateComplete;
    expect(element.status).to.equal('error');

    element.liveData = { metric: 'ok-2' };
    await waitUntil(() => element.status === 'ready');
    expect(element.elementForNode('g')?.shadowRoot?.textContent).to.equal('ok-2');

    // Live data arriving while a failing render is still preparing is retried right away.
    const errors: string[] = [];
    element.addEventListener('lr-gen-error', event => {
      errors.push(...event.detail.diagnostics.map(d => d.code));
    });
    const freshDoc: LyraGenView = { ...view(doc.root, setterCatalog, 0), surfaceId: 'readiness-retry' };
    sliceHook = () => {
      queueMicrotask(() => { element.liveData = { metric: 'ok-3' }; });
    };
    element.liveData = { metric: 'boom' };
    element.document = freshDoc;
    await waitUntil(() => element.status === 'ready' && element.elementForNode('g')?.shadowRoot?.textContent === 'ok-3', 'mid-render liveData retried and recovered', { timeout: 5000 });
    expect(errors).to.include('component.properties');
  });

  it('deduplicates concurrent component loads across simultaneously mounted views', async () => {
    const gate = deferred();
    let calls = 0;
    const sharedCatalog = createCatalog({
      id: 'concurrent-load', version: '1',
      components: {
        box: { tag: 'gen-retry-child', properties: {}, load: () => { calls++; return gate.promise; } },
      },
    });
    const doc = view({ id: 'b', type: 'box' }, sharedCatalog);
    const wrapper = await fixture<HTMLElement>(html`<div>
      <lr-gen-view .catalog=${sharedCatalog} .document=${doc}></lr-gen-view>
      <lr-gen-view .catalog=${sharedCatalog} .document=${doc}></lr-gen-view>
    </div>`);
    const [first, second] = [...wrapper.querySelectorAll<LyraGenViewElement>('lr-gen-view')] as [LyraGenViewElement, LyraGenViewElement];
    await waitUntil(() => calls === 1);
    gate.resolve();
    await waitUntil(() => first.status === 'ready' && second.status === 'ready', 'Both views ready', { timeout: 5000 });
    expect(calls).to.equal(1);
    await preloadCatalog(sharedCatalog);
    expect(calls).to.equal(1);
  });

  it('does not emit contradictory lr-gen-error for an unexpanded repeat template load failure until an item expands', async () => {
    const rowLoad = deferred();
    const repeatCatalog = createCatalog({
      id: 'unexpanded-repeat-fail', version: '1',
      components: {
        list: { tag: 'section', properties: {}, children: true },
        row: { tag: 'gen-retry-child', properties: {}, load: () => rowLoad.promise },
      },
    });
    const doc = view({
      id: 'list', type: 'list', repeat: { from: 'live', items: '/rows', key: '/id' },
      children: [{ id: 'row', type: 'row' }],
    }, repeatCatalog);
    const errors: { rejected: boolean; codes: string[] }[] = [];
    const readies: number[] = [];
    const element = await fixture<LyraGenViewElement>(html`<lr-gen-view .catalog=${repeatCatalog} .document=${doc}
      @lr-gen-error=${(event: CustomEvent<{ rejected: boolean; diagnostics: readonly { code: string }[] }>) => {
        errors.push({ rejected: event.detail.rejected, codes: event.detail.diagnostics.map(d => d.code) });
      }}
      @lr-gen-ready=${(event: CustomEvent<LyraGenReady>) => readies.push(event.detail.revision)}></lr-gen-view>`);
    rowLoad.reject(new Error('offline row chunk'));
    await waitUntil(() => element.status === 'ready', 'Empty repeat becomes ready', { timeout: 5000 });
    expect(readies).to.deep.equal([0]);
    expect(errors).to.deep.equal([]);

    // Once liveData expands an item, the failed row definition now reports component.load and enters error.
    element.liveData = { rows: [{ id: 'r1' }] };
    await waitUntil(() => element.status === 'error', 'Expanded repeat fails with component.load', { timeout: 5000 });
    expect(errors.some(e => e.rejected === true && e.codes.includes('component.load'))).to.equal(true);
  });
});
