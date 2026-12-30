import { expect } from '@open-wc/testing';
import {
  adaptDocumentRenderer,
  createDocumentRendererAdapter,
  createDocumentRendererRegistry,
  findDocumentRenderer,
  loadDocumentRenderer,
  snapshotLyraDocumentRendererPayload,
  type LyraDocumentFile,
} from './document-renderer-registry.js';
import { documentRendererRegistrySource } from './document-renderer-registry-ownership.js';

describe('document renderer lookup keys', () => {
  const definition = {
    render: () => document.createElement('div'),
    matches: (file: LyraDocumentFile) => file.name.endsWith('.demo'),
  };
  const registry = createDocumentRendererRegistry([['application/x-lookup-demo', definition]]);

  it('matches a registered MIME essence case-insensitively and ignores parameters and padding', () => {
    expect(registry.has(' Application/X-Lookup-Demo; charset=utf-8 ')).to.equal(true);
    expect(registry.get('application/x-lookup-demo')).to.not.equal(undefined);
  });

  it('treats a missing MIME type as no exact key and falls back to shape matching', () => {
    const untyped = { name: 'notes.demo', src: 'notes.demo' } as unknown as LyraDocumentFile;
    expect(registry.has(undefined as unknown as string)).to.equal(false);
    expect(registry.get(undefined as unknown as string)).to.equal(undefined);
    expect(findDocumentRenderer(untyped, registry)?.matches).to.equal(definition.matches);
    const other = { name: 'notes.txt', src: 'notes.txt' } as unknown as LyraDocumentFile;
    expect(findDocumentRenderer(other, registry)?.matches === definition.matches).to.equal(false);
  });
});

describe('document renderer payload and lazy-load boundaries', () => {
  it('reads each file field once and rejects a non-anchor anchor', () => {
    let reads = 0;
    const file = { mimeType: 'application/pdf', src: 'a.pdf', get name() { reads++; return reads === 1 ? 'a.pdf' : 7; } };
    const payload = snapshotLyraDocumentRendererPayload({ kind: 'document', file } as never);
    expect(payload.file.name).to.equal('a.pdf');
    expect(reads).to.equal(1);
    for (const anchor of [3, null, ['x']]) {
      expect(() => snapshotLyraDocumentRendererPayload({ kind: 'document', file: { name: 'a', mimeType: 'text/plain', src: 'a', anchor } } as never))
        .to.throw(TypeError);
    }
  });

  it('turns a synchronous load() throw into a retried rejection', async () => {
    let calls = 0;
    const definition = { load: () => { calls++; if (calls === 1) throw new Error('sync'); return Promise.resolve({ render: () => 'ok' }); } };
    const first = loadDocumentRenderer(definition as never);
    expect(first).to.be.instanceOf(Promise);
    let message = '';
    await first.catch((error: unknown) => { message = (error as Error).message; });
    expect(message).to.equal('sync');
    expect((await loadDocumentRenderer(definition as never)).render({} as never)).to.equal('ok');
    expect(calls).to.equal(2);
  });
});

describe('document renderer shared browser registries', () => {
  it('shares factoryAdapters and factorySources across duplicate module copies in one browsing context', async () => {
    const adapter = createDocumentRendererAdapter({
      kind: 'document',
      adapt: (file) => ({ kind: 'document', file }),
      capabilities: () => ({ search: true }),
      render: (payload) => payload.file.name,
    });
    const registry = createDocumentRendererRegistry([['application/x-shared-copy-demo', { adapter }]]);

    const registryCopyUrl = new URL('./document-renderer-registry.ts?shared-copy-test=1', import.meta.url).href;
    const ownershipCopyUrl = new URL('./document-renderer-registry-ownership.ts?shared-copy-test=1', import.meta.url).href;
    const registryCopy = await import(/* @vite-ignore */ registryCopyUrl) as typeof import('./document-renderer-registry.js');
    const ownershipCopy = await import(/* @vite-ignore */ ownershipCopyUrl) as typeof import('./document-renderer-registry-ownership.js');

    const file: LyraDocumentFile = { name: 'report.demo', mimeType: 'application/x-shared-copy-demo', src: 'report.demo' };
    const crossCopyRegistry = registryCopy.createDocumentRendererRegistry([['application/x-shared-copy-demo', { adapter }]]);
    const definition = crossCopyRegistry.get('application/x-shared-copy-demo');
    expect(definition).to.not.equal(undefined);
    const bound = registryCopy.adaptDocumentRenderer(definition as never, file);
    expect(bound.render()).to.equal('report.demo');
    expect(adaptDocumentRenderer(definition as never, file).capabilities?.search).to.equal(true);

    const unwrapped = ownershipCopy.documentRendererRegistrySource(registry);
    expect(unwrapped instanceof Map).to.equal(true);
    expect(unwrapped === documentRendererRegistrySource(registry)).to.equal(true);
  });

  it('initializes factoryAdapters lazily when an earlier shared registry state omitted it', async () => {
    const frame = document.createElement('iframe');
    document.body.append(frame);
    try {
      const view = frame.contentWindow!;
      const doc = frame.contentDocument!;
      const moduleUrl = new URL('./document-renderer-registry.ts', import.meta.url).href;
      const result = new Promise<{ hasWeakMap: boolean; rendered: unknown }>((resolve, reject) => {
        view.addEventListener('message', (event) => resolve(event.data), { once: true });
        setTimeout(() => reject(new Error('iframe shared registry test timed out')), 5000);
      });
      const script = doc.createElement('script');
      script.type = 'module';
      script.textContent = `
        const key = Symbol.for('@aceshooting/lyra-ui.document-renderer-registry.v1');
        window[key] = {
          builtInDefinitions: new Map(),
          loadCache: new WeakMap(),
          validatedDefinitionCache: new WeakMap(),
        };
        const mod = await import(${JSON.stringify(moduleUrl)});
        const adapter = mod.createDocumentRendererAdapter({
          kind: 'document',
          adapt: (file) => ({ kind: 'document', file }),
          capabilities: () => undefined,
          render: (payload) => payload.file.name,
        });
        const registry = mod.createDocumentRendererRegistry([['application/x-legacy-state', { adapter }]]);
        const bound = mod.adaptDocumentRenderer(
          registry.get('application/x-legacy-state'),
          { name: 'ok.txt', mimeType: 'application/x-legacy-state', src: 'ok.txt' },
        );
        window.postMessage({
          hasWeakMap: window[key].factoryAdapters instanceof WeakMap,
          rendered: bound.render(),
        });
      `;
      doc.head.append(script);
      expect(await result).to.deep.equal({ hasWeakMap: true, rendered: 'ok.txt' });
    } finally {
      frame.remove();
    }
  });
});

it('copies the built-in renderers once for each registry', () => {
  const NativeMap = window.Map;
  let copies = 0;
  window.Map = class<K, V> extends NativeMap<K, V> {
    constructor(entries?: Iterable<readonly [K, V]> | null) {
      super(entries);
      if (entries instanceof NativeMap) copies += 1;
    }
  } as MapConstructor;
  try {
    createDocumentRendererRegistry();
  } finally {
    window.Map = NativeMap;
  }
  expect(copies).to.equal(1);
});
