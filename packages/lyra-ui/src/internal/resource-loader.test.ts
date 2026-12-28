import { aTimeout, expect, fixture, html } from '@open-wc/testing';
import {
  decodeText,
  assertTableDimensions,
  assertTableSize,
  isAbortError,
  isPdfRenderCancellation,
  LyraResourceLimitError,
  MAX_RESOURCE_STREAM_CHUNKS,
  readResponseArrayBuffer,
  readResponseText,
  resolveOwnerFetchTarget,
  yieldViewerTask,
} from './resource-loader.js';

function responseWithReader(
  read: () => Promise<ReadableStreamReadResult<Uint8Array>>,
  cancel: () => Promise<void> = async () => undefined,
): Response {
  return {
    headers: new Headers(),
    body: {
      getReader: () => ({ read, cancel, releaseLock() {} }),
    },
  } as unknown as Response;
}

it('decodes UTF-16 by its byte order mark and everything else as UTF-8', async () => {
  const units = [0xfeff, 0x61, 0xe9, 0xd83d, 0xde00];
  const utf16 = (littleEndian: boolean): Uint8Array<ArrayBuffer> => {
    const view = new DataView(new ArrayBuffer(units.length * 2));
    units.forEach((unit, index) => view.setUint16(index * 2, unit, littleEndian));
    return new Uint8Array(view.buffer);
  };
  for (const bytes of [utf16(true), utf16(false), new TextEncoder().encode('\ufeffaé😀'), new TextEncoder().encode('aé😀')]) {
    expect([decodeText(bytes), decodeText(bytes.buffer), await readResponseText(new Response(bytes))]).to.deep.equal(['aé😀', 'aé😀', 'aé😀']);
  }
  expect(decodeText(new Uint8Array())).to.equal('');
  expect(() => decodeText(new Uint8Array([0xc3, 0x28]), true)).to.throw(TypeError);
});

it('caps streamed response data even without a Content-Length header', async () => {
  const response = new Response('1234567890');
  let error: unknown;
  try {
    await readResponseText(response, 4);
  } catch (caught) {
    error = caught;
  }
  expect(error).to.be.instanceOf(LyraResourceLimitError);
});

it('rejects a response whose declared length exceeds the cap and drops its body', async () => {
  let dropped = false;
  const body = new ReadableStream({ cancel() { dropped = true; } }, { highWaterMark: 0 });
  const response = new Response(body, { headers: { 'content-length': '10' } });
  let error: unknown;
  try {
    await readResponseText(response, 4);
  } catch (caught) {
    error = caught;
  }
  expect(error).to.be.instanceOf(LyraResourceLimitError);
  expect(dropped).to.equal(true);
});

for (const limit of [64, 128]) {
  it(`returns only the streamed bytes and isolates mutable chunks with a ${limit}-byte capacity`, async () => {
    const expected = Uint8Array.from({ length: 64 }, (_, index) => index);
    let index = 0;
    let previous: Uint8Array | undefined;
    const response = responseWithReader(async () => {
      if (previous) previous[0] = 255;
      if (index >= expected.length) return { done: true, value: undefined };
      previous = Uint8Array.of(expected[index++]!);
      return { done: false, value: previous };
    });

    const actual = new Uint8Array(await readResponseArrayBuffer(response, limit));
    expect([...actual]).to.deep.equal([...expected]);
  });
}

it('rejects pathological tiny-chunk cardinality before exhausting the byte ceiling', async () => {
  let reads = 0;
  let cancellations = 0;
  const response = responseWithReader(
    async () => {
      reads += 1;
      return { done: false, value: Uint8Array.of(1) };
    },
    async () => {
      cancellations += 1;
    },
  );

  let error: unknown;
  try {
    await readResponseArrayBuffer(response, MAX_RESOURCE_STREAM_CHUNKS * 2);
  } catch (caught) {
    error = caught;
  }
  expect(error).to.be.instanceOf(LyraResourceLimitError);
  expect(reads).to.equal(MAX_RESOURCE_STREAM_CHUNKS + 1);
  expect(cancellations).to.equal(1);
});

it('keeps the resource-limit error authoritative when stream cancellation rejects', async () => {
  const response = responseWithReader(
    async () => ({ done: false, value: Uint8Array.of(1, 2) }),
    async () => {
      throw new Error('hostile cancellation');
    },
  );

  let error: unknown;
  try {
    await readResponseArrayBuffer(response, 1);
  } catch (caught) {
    error = caught;
  }
  expect(error).to.be.instanceOf(LyraResourceLimitError);
});

it('uses a bodyless response text fallback and normalizes an invalid byte cap', async () => {
  const response = {
    headers: new Headers(),
    body: null,
    text: async () => 'fallback text',
  } as unknown as Response;

  expect(await readResponseText(response, 0)).to.equal('fallback text');
});

it('rejects tabular data over the row or column budget', () => {
  expect(() => assertTableSize([['a'], ['b']], 1, 10)).to.throw(LyraResourceLimitError);
  expect(() => assertTableSize([['a', 'b']], 10, 1)).to.throw(LyraResourceLimitError);
});

it('accepts a table sitting exactly on the row and column budget', () => {
  expect(() => assertTableDimensions(2, 2, 2, 2)).to.not.throw();
  expect(() => assertTableSize([['a'], ['b']], 2, 1)).to.not.throw();
});

it('rejects dimensions over the row or column budget', () => {
  expect(() => assertTableDimensions(3, 1, 2, 2)).to.throw(LyraResourceLimitError);
  expect(() => assertTableDimensions(1, 3, 2, 2)).to.throw(LyraResourceLimitError);
});

it('resolves fetch targets against an adopted element owner document and retains its fetch realm', async () => {
  const iframe = await fixture<HTMLIFrameElement>(html`<iframe></iframe>`);
  const frameDocument = iframe.contentDocument!;
  const frameWindow = iframe.contentWindow!;
  const base = frameDocument.createElement('base');
  base.href = 'https://frame.example/application/nested/';
  frameDocument.head.append(base);
  const element = document.createElement('div');
  frameDocument.adoptNode(element);
  frameDocument.body.append(element);

  const target = resolveOwnerFetchTarget(element, '../fixtures/data.csv');
  expect(target?.url).to.equal('https://frame.example/application/fixtures/data.csv');
  expect(target?.view === frameWindow).to.equal(true);
});

it('fails owner fetch resolution closed without a browsing context or for unsafe sources', () => {
  const detachedDocument = document.implementation.createHTMLDocument('detached');
  const detachedElement = detachedDocument.createElement('div');
  expect(detachedDocument.defaultView === null).to.equal(true);
  expect(resolveOwnerFetchTarget(detachedElement, 'relative.json') === null).to.equal(true);
  expect(resolveOwnerFetchTarget(document.createElement('div'), 'relative.json') === null).to.equal(true);
  expect(resolveOwnerFetchTarget(document.body, 'javascript:alert(1)') === null).to.equal(true);
});

it('fails owner fetch resolution closed when the owner document base cannot be read', async () => {
  const iframe = await fixture<HTMLIFrameElement>(html`<iframe></iframe>`);
  const frameDocument = iframe.contentDocument!;
  const element = frameDocument.createElement('div');
  frameDocument.body.append(element);
  const descriptor = Object.getOwnPropertyDescriptor(frameDocument, 'baseURI');
  Object.defineProperty(frameDocument, 'baseURI', {
    configurable: true,
    get() {
      throw new Error('hostile base URI');
    },
  });
  try {
    expect(resolveOwnerFetchTarget(element, 'relative.json')).to.equal(null);
  } finally {
    if (descriptor) Object.defineProperty(frameDocument, 'baseURI', descriptor);
    else delete (frameDocument as unknown as { baseURI?: unknown }).baseURI;
  }
});

it('recognizes abort errors created in another browsing context', async () => {
  const iframe = await fixture<HTMLIFrameElement>(html`<iframe></iframe>`);
  const ownerError = new iframe.contentWindow!.DOMException('cancelled', 'AbortError');
  expect(isAbortError(ownerError)).to.equal(true);
});

it('treats a bodyless response that offers neither arrayBuffer() nor text() as empty', async () => {
  const response = { headers: new Headers(), body: null } as unknown as Response;
  expect((await readResponseArrayBuffer(response, 10)).byteLength).to.equal(0);
  expect(await readResponseText(response, 10)).to.equal('');
});

describe('yieldViewerTask', () => {
  it('prefers scheduler.yield, then requestIdleCallback, then a timer, then the ambient timer', async () => {
    const calls: string[] = [];
    const withScheduler = { scheduler: { yield: async () => { calls.push('yield'); } } } as unknown as Window;
    const withIdle = {
      requestIdleCallback: (callback: () => void) => { calls.push('idle'); callback(); },
    } as unknown as Window;
    const timerOnly = {
      setTimeout: (callback: () => void) => { calls.push('timer'); return window.setTimeout(callback, 0); },
    } as unknown as Window;
    for (const view of [withScheduler, withIdle, timerOnly, null]) await yieldViewerTask(view, () => true);
    expect(calls).to.deep.equal(['yield', 'idle', 'timer']);
  });

  it('rejects with an AbortError once the viewer source is no longer current', async () => {
    let error: unknown;
    try {
      await yieldViewerTask(null, () => false);
    } catch (caught) {
      error = caught;
    }
    expect(error instanceof DOMException && error.name).to.equal('AbortError');
  });
});

describe('declared Content-Length sizing', () => {
  const streamed = (bytes: number[], declared: string): Response =>
    new Response(new ReadableStream<Uint8Array>({
      start(controller) {
        controller.enqueue(Uint8Array.from(bytes));
        controller.close();
      },
    }), { headers: { 'content-length': declared } });

  it('returns exactly the streamed bytes whether the declared length is exact, high, low or garbage', async () => {
    for (const declared of ['4', '9', '2', 'abc', '-1']) {
      const buffer = await readResponseArrayBuffer(streamed([1, 2, 3, 4], declared), 64);
      expect([buffer.byteLength, ...new Uint8Array(buffer)].join(',')).to.equal('4,1,2,3,4');
    }
  });

  it('grows geometrically past 1 MiB without trusting an inflated Content-Length, snapping only when it fits', async () => {
    const oneMiB = 1024 * 1024;
    const chunkA = new Uint8Array(oneMiB);
    const chunkB = Uint8Array.of(42);
    const makeStreamed = (declared: number): Response =>
      new Response(new ReadableStream<Uint8Array>({
        start(controller) {
          controller.enqueue(chunkA);
          controller.enqueue(chunkB);
          controller.close();
        },
      }), { headers: { 'content-length': String(declared) } });

    const OriginalUint8Array = globalThis.Uint8Array;
    const allocations: number[] = [];
    globalThis.Uint8Array = new Proxy(OriginalUint8Array, {
      construct(target, args, newTarget) {
        if (typeof args[0] === 'number') allocations.push(args[0]);
        return Reflect.construct(target, args, newTarget);
      },
    });
    try {
      const inflated = await readResponseArrayBuffer(makeStreamed(250 * oneMiB), 250 * oneMiB);
      expect(inflated.byteLength).to.equal(oneMiB + 1);
      expect(Math.max(...allocations)).to.equal(2 * oneMiB);

      allocations.length = 0;
      const honest = await readResponseArrayBuffer(makeStreamed(oneMiB + 500_000), 250 * oneMiB);
      expect(honest.byteLength).to.equal(oneMiB + 1);
      expect(Math.max(...allocations)).to.equal(oneMiB + 500_000);
    } finally {
      globalThis.Uint8Array = OriginalUint8Array;
    }
  });
});

describe('isPdfRenderCancellation', () => {
  it('treats pdf.js cancellation and abort exceptions as cancellations, not failures', () => {
    const named = (name: string) => Object.assign(new Error('x'), { name });
    expect(isPdfRenderCancellation(named('RenderingCancelledException'))).to.equal(true);
    expect(isPdfRenderCancellation(named('AbortException'))).to.equal(true);
    expect(isPdfRenderCancellation(named('AbortError'))).to.equal(true);
    expect(isPdfRenderCancellation(named('TypeError'))).to.equal(false);
    expect(isPdfRenderCancellation(null)).to.equal(false);
  });
});

describe('resource read boundaries', () => {
  it('cancels the stream when a read fails after the first chunk', async () => {
    let reads = 0;
    let cancelled = 0;
    const response = responseWithReader(async () => {
      if (reads++ === 0) return { done: false, value: Uint8Array.of(1) };
      throw new TypeError('network dropped');
    }, async () => { cancelled++; });
    let error: unknown;
    await readResponseArrayBuffer(response, 64).catch((caught: unknown) => { error = caught; });
    expect(error instanceof TypeError).to.equal(true);
    expect(cancelled).to.equal(1);
  });

  it('treats a fractional ceiling as one byte and never exceeds the 250 MiB ceiling', async () => {
    expect(new Uint8Array(await readResponseArrayBuffer(new Response(Uint8Array.of(7)), 0.5))).to.deep.equal(Uint8Array.of(7));
    let error: unknown;
    const oversized = new Response(null, { headers: { 'content-length': String(250 * 1024 * 1024 + 1) } });
    await readResponseArrayBuffer(oversized, 300 * 1024 * 1024).catch((caught: unknown) => { error = caught; });
    expect(error).to.be.instanceOf(LyraResourceLimitError);
  });
});

describe('resolveOwnerFetchTarget owner location', () => {
  it('judges a custom-scheme source against the owning window, never the ambient one', () => {
    const element = document.createElement('div');
    document.body.append(element);
    try {
      const location = { protocol: 'app:', host: 'shell', origin: 'app://shell' };
      Object.defineProperty(element, 'ownerDocument', {
        configurable: true,
        value: { defaultView: { fetch: () => undefined, URL, location }, baseURI: 'app://shell/' },
      });
      expect(resolveOwnerFetchTarget(element, 'app://shell/data.json')?.url).to.equal('app://shell/data.json');
      expect(resolveOwnerFetchTarget(element, 'app://user:secret@shell/data.json')).to.equal(null);

      Object.defineProperty(element, 'ownerDocument', {
        configurable: true,
        value: { defaultView: { fetch: () => undefined, URL, location: undefined }, baseURI: 'https://example.test/' },
      });
      expect(resolveOwnerFetchTarget(element, 'https://example.test/data.json')?.url).to.equal('https://example.test/data.json');
    } finally {
      element.remove();
    }
  });
});

it('reports a passed limit while a clone of the response is still unread', async () => {
  const response = new Response(new ReadableStream<Uint8Array>({
    start(controller) { controller.enqueue(new Uint8Array(8)); },
  }));
  // Cancelling one branch waits for the other one.
  const kept = response.clone();
  const outcome = await Promise.race([
    readResponseArrayBuffer(response, 4).then(() => 'read', (error: unknown) => (error as Error).name),
    // wait-reason: only a stalled cancellation gets this far
    aTimeout(1_000).then(() => 'still waiting'),
  ]);
  await kept.body!.cancel();
  expect(outcome).to.equal('LyraResourceLimitError');
});
