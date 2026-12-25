import { expect } from '@open-wc/testing';
import { readAnswer } from './openapi-response.js';

const read = (response: Response, limit = 1000, signal = new AbortController().signal) =>
  readAnswer(response, 200, { limit, signal, onProgress: () => undefined });
const typed = (body: BodyInit, type: string, disposition?: string) =>
  new Response(body, { headers: { 'content-type': type, ...(disposition ? { 'content-disposition': disposition } : {}) } });

describe('OpenAPI response reading', () => {
  it('shows an unknown type as text only when its bytes are valid UTF-8 without NUL', async () => {
    const text = await read(typed('plain é', 'application/x-unknown'));
    expect(text.text).to.equal('plain é');
    expect(text.file === undefined).to.equal(true);
    for (const bytes of [[65, 0, 66], [0xff, 0xfe, 65]]) {
      const answer = await read(typed(new Uint8Array(bytes), 'application/x-unknown'));
      expect(answer.text).to.equal(undefined);
      expect(answer.file?.content.size).to.equal(3);
      expect(answer.file?.name).to.equal('response.bin');
    }
  });

  it('names a saved file from a quoted or bare disposition name without its path', async () => {
    const name = async (disposition: string) => (await read(typed('x', 'text/plain', disposition))).file?.name;
    expect(await name('attachment; filename="../a/report 1.txt"')).to.equal('report 1.txt');
    expect(await name('attachment; filename=C:\\tmp\\bare.txt')).to.equal('bare.txt');
    expect(await name('attachment; filename=""')).to.match(/^response\./);
    expect(await name('attachment')).to.match(/^response\./);
  });

  it('decodes a declared charset and falls back to UTF-8 for an unknown one', async () => {
    expect((await read(typed(new Uint8Array([0xe9]), 'text/plain; charset=iso-8859-1'))).text).to.equal('é');
    expect((await read(typed('é', 'text/plain; charset=no-such-charset'))).text).to.equal('é');
  });

  it('reads a fetcher result that offers only arrayBuffer(), only text() or neither', async () => {
    const answer = (shape: object) => read(shape as Response);
    expect((await answer({ arrayBuffer: async () => new TextEncoder().encode('bytes').buffer })).text).to.equal('bytes');
    expect((await answer({ text: async () => 'text' })).text).to.equal('text');
    const empty = await answer({});
    expect([empty.text, empty.size]).to.deep.equal(['', 0]);
  });

  it('cancels the body of a request that was already aborted', async () => {
    let cancelled = 0;
    const body = new ReadableStream<Uint8Array>({ cancel: () => { cancelled++; } });
    const abort = new AbortController();
    abort.abort();
    const answer = await read(new Response(body), 1000, abort.signal);
    expect(cancelled).to.equal(1);
    expect(answer.size).to.equal(0);
  });
});
