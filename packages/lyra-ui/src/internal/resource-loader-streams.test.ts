import { expect } from '@open-wc/testing';
import { MAX_RESOURCE_STREAM_CHUNKS, isResourceLimitError, readResponseArrayBuffer } from './resource-loader.js';

interface FakeReader { read(): Promise<{ done: boolean; value?: Uint8Array }>; cancel(): Promise<void>; releaseLock(): void }
const responseFrom = (reader: FakeReader): Response => ({ body: { getReader: () => reader } }) as unknown as Response;
const failure = async (work: Promise<unknown>): Promise<unknown> => work.then(() => undefined, (error: unknown) => error);

it('stops a stream that never ends in empty chunks and cancels it', async () => {
  let reads = 0;
  let cancelled = 0;
  const error = await failure(readResponseArrayBuffer(responseFrom({
    read: async () => { reads += 1; return { done: false, value: new Uint8Array(0) }; },
    cancel: async () => { cancelled += 1; }, releaseLock: () => {},
  })));
  expect(isResourceLimitError(error)).to.equal(true);
  expect((error as Error).message).to.contain('too many chunks');
  expect([reads, cancelled]).to.deep.equal([MAX_RESOURCE_STREAM_CHUNKS + 1, 1]);
});

it('reports the read failure even when cancelling throws, and releases the stream', async () => {
  let released = 0;
  const error = await failure(readResponseArrayBuffer(responseFrom({
    read: async () => { throw new Error('connection lost'); },
    cancel: () => { throw new Error('already gone'); }, releaseLock: () => { released += 1; },
  })));
  expect((error as Error).message).to.equal('connection lost');
  expect(released).to.equal(1);
});
