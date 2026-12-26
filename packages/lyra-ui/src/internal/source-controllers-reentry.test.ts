import { expect, waitUntil } from '@open-wc/testing';
import type { ReactiveController, ReactiveControllerHost } from 'lit';
import type { LyraPageSource, LyraRangeSource } from '../data-sources.js';
import type { LyraSpatialPointSource } from '../utilities/data-spatial.js';
import { GraphSourceController, type GraphSceneIntent, type GraphSceneSource } from '../components/retrieval/graph/graph-source-controller.js';
import { SourcePageController, resolveSourceSelection } from './source-page-controller.js';
import { SourceWindowController } from './source-window-controller.js';
import { SpatialSourceController, type SpatialPoint } from './spatial-source-controller.js';

// A provider is application code: any property it exposes, any value it returns and any abort
// listener it registers can install another source while a controller is in the middle of its work.

type Host = HTMLElement & ReactiveControllerHost;
function connectedHost() {
  const controllers = new Set<ReactiveController>();
  const host = Object.assign(document.createElement('div'), {
    addController: (controller: ReactiveController) => controllers.add(controller),
    removeController: (controller: ReactiveController) => controllers.delete(controller),
    requestUpdate: () => {},
    updateComplete: Promise.resolve(true),
  }) satisfies Host;
  document.body.append(host);
  return { host, dispose: () => { host.remove(); controllers.forEach((entry) => entry.hostDisconnected?.()); } };
}

interface Session {
  /** Installs `provider(name)`, passed through `wrap`, and asks for its data. */
  readonly show: (name: string, wrap: <V extends object>(value: V) => V) => void;
  /** What an application reads back once loading ended: the provider's name, or nothing yet. */
  readonly shown: () => string | undefined;
  readonly pokes: readonly (() => unknown)[];
  readonly dispose: () => void;
}

const plain = <V extends object>(value: V): V => value;

const sessions: Record<string, () => Session> = {
  'source window': () => {
    const { host, dispose } = connectedHost();
    const control = new SourceWindowController<{ key: string }>(host, {
      pageSize: 2, maxRows: 4, maxPages: 2, maxConcurrent: 2, maxWeight: 8, weightOf: () => 1,
      normalize: (value) => ({ key: String((value as { key: unknown }).key) }), keyOf: (value) => value.key, onChange: () => {},
    });
    const view = (name: string): LyraRangeSource<{ key: string }> => ({
      count: 6,
      read: async ({ offset, limit }) => Array.from({ length: Math.min(limit, 6 - offset) }, (_, index) => ({ key: `${name}-${offset + index}` })),
      indexOfKey: async (key) => Number(key.split('-')[1]),
    });
    return {
      show: (name, wrap) => {
        control.bind(wrap({ owner: {}, revision: 1, epoch: 0, locale: 'en', view: view(name) }));
        control.requestRange(0, 2);
        void control.ensure(4);
        void control.resolveKey(`${name}-5`);
      },
      shown: () => {
        const slot = control.source.itemAt(0);
        return slot.state === 'ready' ? slot.value.key.split('-')[0] : undefined;
      },
      pokes: [() => control.requestRange(2, 4), () => control.ensure(5), () => control.bind(undefined), () => control.resolveKey('other-1')],
      dispose,
    };
  },
  'source page': () => {
    const { host, dispose } = connectedHost();
    const control = new SourcePageController<{ id: string }, { search: string }>(host, {
      normalizeRecord: (value) => ({ key: value.key, order: value.order, value: { id: String((value.value as { id: unknown }).id) } }),
      validateMetadata: () => {}, onChange: () => {},
    });
    const record = (name: string, index: number) => ({ key: `k${index}`, order: index, value: { id: name } });
    const source = (name: string): LyraPageSource<{ id: string }, { search: string }> => ({
      revision: 1,
      query: async ({ pageNumber, pageSize }) => ({ total: 3, rows: Array.from({ length: Math.min(pageSize, 3 - (pageNumber - 1) * pageSize) }, (_, index) => record(name, (pageNumber - 1) * pageSize + index)) }),
      lookup: async (keys) => keys.map((key) => record(name, Number(key.slice(1)))),
      locate: async (key) => Number(key.slice(1)),
    });
    return {
      show: (name, wrap) => {
        control.bind(wrap({ source: source(name), revision: 1, epoch: 0, locale: 'en' }));
        void control.request({ search: '' }, 5, 2);
        void control.locate('k1');
        void resolveSourceSelection(control, ['k0', 'k2']);
      },
      shown: () => control.state.result?.rows[0]?.value.id,
      pokes: [() => control.request({ search: 'x' }, 1, 2), () => control.locate('k2'), () => control.bind(undefined)],
      dispose,
    };
  },
  'graph scene': () => {
    const { host, dispose } = connectedHost();
    const control = new GraphSourceController(host, { onChange: () => {} });
    const intent: GraphSceneIntent = { mode: 'neighborhood', centerKey: null, bounds: null, includeKeys: [] };
    const source = (name: string): GraphSceneSource => ({
      revision: name,
      scene: async () => ({ nodes: [], edges: [], total: { nodes: name.length, edges: 0 }, coverage: 'neighborhood', worldBounds: null }),
      records: {
        revision: name, query: async () => { throw new Error('No catalog'); }, lookup: async () => [], locate: async () => null,
      },
    });
    return {
      show: (name, wrap) => {
        control.bind(wrap({ source: source(name), epoch: 0, locale: 'en' }));
        void control.request(intent);
      },
      shown: () => control.state.scene?.total.nodes === 'second'.length ? 'second' : undefined,
      pokes: [() => control.request(intent), () => control.bind(undefined)],
      dispose,
    };
  },
  'spatial source': () => {
    const { host, dispose } = connectedHost();
    const control = new SpatialSourceController(host, () => {}, () => 'en');
    const bounds = { minX: 0, maxX: 100, minY: 0, maxY: 100 };
    const source = (name: string): LyraSpatialPointSource<SpatialPoint> => ({
      revision: name, count: 3, bounds: { ...bounds },
      query: (request) => ({ matchedCount: 3, bins: [{ bounds: { ...request.bounds }, count: 3 }], points: [{ id: name, sourceIndex: 0, x: 20, y: 20 }] }),
      getPoint: (id) => ({ id, sourceIndex: 1, x: 30, y: 30 }),
    });
    return {
      show: (name, wrap) => {
        control.bind(wrap(source(name)), null, 20, 'chosen');
        void control.reveal('other');
      },
      shown: () => control.loading ? undefined : control.result?.points[0]?.id,
      pokes: [() => control.configure({ ...bounds, maxX: 50 }, 20), () => control.reveal('third'), () => control.reset()],
      dispose: () => { control.reset(); dispose(); },
    };
  },
};

/** Calls `act` on the `step`-th time anything reachable from the wrapped value is read. */
function actingOnRead(step: number, act: () => void) {
  let reads = 0;
  const seen = new WeakMap<object, object>();
  const note = (): void => { reads += 1; if (reads === step) act(); };
  const wrap = <V>(value: V): V => {
    if (value === null || (typeof value !== 'object' && typeof value !== 'function')) return value;
    if (value instanceof Promise) return value.then(wrap) as V;
    if (value instanceof AbortSignal || Object.isFrozen(value)) return value;
    const known = seen.get(value);
    if (known) return known as V;
    const proxy = new Proxy(value as object, {
      get(target, key) { note(); return wrap(Reflect.get(target, key) as unknown); },
      getOwnPropertyDescriptor(target, key) {
        note();
        const descriptor = Reflect.getOwnPropertyDescriptor(target, key);
        return descriptor?.configurable && 'value' in descriptor ? { ...descriptor, value: wrap(descriptor.value as unknown) } : descriptor;
      },
      apply(target, _self, args) { note(); return wrap(Reflect.apply(target as () => unknown, undefined, args)); },
    });
    seen.set(value as object, proxy);
    return proxy as V;
  };
  return { wrap, reached: () => reads >= step };
}

/** Requests that stay open until they are aborted, then call `act` before they fail. */
function actingOnAbort(act: () => void, opened: () => void) {
  const seen = new WeakMap<object, object>();
  // A controller compares the methods it reads, so each keeps one stand-in.
  const remember = (value: object, standIn: object): object => { seen.set(value, standIn); return standIn; };
  const member = (target: object, entry: unknown): unknown => {
    if (typeof entry === 'function') return seen.get(entry) ?? remember(entry, (...args: unknown[]) => {
      for (const arg of args) {
        const signal = (arg as { signal?: unknown } | null)?.signal;
        if (signal instanceof AbortSignal) {
          opened();
          return new Promise((_, reject) => {
            signal.addEventListener('abort', () => { act(); reject(new Error('Aborted')); }, { once: true });
          });
        }
      }
      return Reflect.apply(entry, target, args) as unknown;
    });
    return entry !== null && typeof entry === 'object' ? wrap(entry) : entry;
  };
  const wrap = <V extends object>(value: V): V => {
    return (seen.get(value) ?? remember(value, new Proxy(value, {
      get: (target, key) => member(target, Reflect.get(target, key)),
      getOwnPropertyDescriptor(target, key) {
        const descriptor = Reflect.getOwnPropertyDescriptor(target, key);
        return descriptor?.configurable && 'value' in descriptor ? { ...descriptor, value: member(target, descriptor.value) } : descriptor;
      },
    }))) as V;
  };
  return wrap;
}

const quietly = (act: () => unknown): void => {
  // A binding revoked from inside one of its own getters may reject its caller.
  try { void Promise.resolve(act()).catch(() => undefined); } catch { /* the newer source decides */ }
};

for (const [name, open] of Object.entries(sessions)) {
  it(`${name}: a source installed from any provider read replaces the one being read`, async () => {
    let reads = 0;
    for (let step = 1, reached = true; reached && step <= 200; step += 1) {
      const session = open();
      const reading = actingOnRead(step, () => quietly(() => session.show('second', plain)));
      try {
        quietly(() => session.show('first', reading.wrap as <V extends object>(value: V) => V));
        for (let turn = 0; turn < 60; turn += 1) await Promise.resolve();
        reached = reading.reached();
        if (reached) await waitUntil(() => session.shown() === 'second', `read ${step}: ${String(session.shown())}`);
        reads = step;
      } finally { session.dispose(); }
    }
    expect(reads).to.be.greaterThan(5);
  });

  it(`${name}: a source installed while its predecessor is aborted stays`, async () => {
    const count = open();
    const pokes = count.pokes.length;
    count.dispose();
    let aborts = 0;
    for (let poke = 0; poke < pokes; poke += 1) for (const limit of [1, 2]) {
      const session = open();
      let calls = 0, started = 0, poked = false;
      const wrap = actingOnAbort(() => { if (poked && ++calls <= limit) quietly(() => session.show('second', plain)); }, () => { started += 1; });
      try {
        quietly(() => session.show('first', wrap));
        await waitUntil(() => started > 0, 'a request is open');
        poked = true;
        quietly(session.pokes[poke]!);
        for (let turn = 0; turn < 20; turn += 1) await Promise.resolve();
        aborts += calls;
        if (calls > 0) await waitUntil(() => session.shown() === 'second', `request ${poke}: ${String(session.shown())}`);
      } finally { session.dispose(); }
    }
    expect(aborts, 'a request aborted its predecessor').to.be.greaterThan(0);
  });
}
