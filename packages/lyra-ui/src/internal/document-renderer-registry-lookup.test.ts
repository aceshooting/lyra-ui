import { expect } from '@open-wc/testing';
import {
  createDocumentRendererRegistry,
  findDocumentRenderer,
  loadDocumentRenderer,
  snapshotLyraDocumentRendererPayload,
  type LyraDocumentFile,
} from './document-renderer-registry.js';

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
