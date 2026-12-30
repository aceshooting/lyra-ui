import { expect } from '@open-wc/testing';
import {
  clearDompurifyCache,
  __setDompurifyImporterForTesting,
} from '../../../internal/dompurify-loader.js';
import {
  __clearIconResourceCacheForTesting,
  acquireSanitizedIconResource,
  acquireSanitizedInlineIconResource,
  IconResourceError,
} from './icon-resource.js';

type Handler = (url: string, init?: RequestInit) => Promise<Response>;

function target(url: string, handler: Handler) {
  const view = { document, fetch: handler } as unknown as Window & typeof globalThis;
  return { url, view };
}

async function reasonOf(promise: Promise<unknown>): Promise<unknown> {
  try { await promise; } catch (error) { return error instanceof IconResourceError ? error.reason : error; }
  return 'resolved';
}

describe('icon resource loading', () => {
  beforeEach(() => __clearIconResourceCacheForTesting());
  after(() => __clearIconResourceCacheForTesting());

  it('fails as a load error when the request rejects', async () => {
    const lease = acquireSanitizedIconResource(target('/a.svg', () => Promise.reject(new TypeError('offline'))));
    expect(await reasonOf(lease.promise)).to.equal('load');
    lease.release();
  });

  it('keeps an abort distinct from a load error', async () => {
    const abort = Object.assign(new Error('aborted'), { name: 'AbortError' });
    const lease = acquireSanitizedIconResource(target('/b.svg', () => Promise.reject(abort)));
    const error = await reasonOf(lease.promise);
    expect((error as Error).name).to.equal('AbortError');
    lease.release();
  });

  it('fails a non-ok response', async () => {
    let dropped = false;
    const body = new ReadableStream({ cancel() { dropped = true; } });
    const lease = acquireSanitizedIconResource(target('/c.svg', () => Promise.resolve(new Response(body, { status: 404, statusText: 'Not Found' }))));
    expect(await reasonOf(lease.promise)).to.equal('load');
    expect(dropped, 'the error page is not downloaded').to.equal(true);
    lease.release();
  });

  it('drops the answer of a request that nobody waits for any more', async () => {
    let answer!: (response: Response) => void;
    let dropped = false;
    const lease = acquireSanitizedIconResource(target('/late.svg', () => new Promise((resolve) => { answer = resolve; })));
    const settled = lease.promise.catch(() => undefined);
    await Promise.resolve();
    lease.release();
    answer(new Response(new ReadableStream({ cancel() { dropped = true; } }, { highWaterMark: 0 })));
    await settled;
    expect(dropped).to.equal(true);
  });

  it('fails an oversized body as too-large', async () => {
    const big = 'x'.repeat(1024 * 1024 + 10);
    const lease = acquireSanitizedIconResource(target('/d.svg', () => Promise.resolve(new Response(big, { status: 200 }))));
    expect(await reasonOf(lease.promise)).to.equal('too-large');
    lease.release();
  });

  it('fails a body that errors mid-read, and an abort while reading', async () => {
    const broken = new Response(new ReadableStream({ start(controller) { controller.error(new TypeError('reset')); } }));
    const lease = acquireSanitizedIconResource(target('/e.svg', () => Promise.resolve(broken)));
    expect(await reasonOf(lease.promise)).to.equal('load');
    lease.release();
    const aborted = new Response(new ReadableStream({ start(controller) { controller.error(Object.assign(new Error('x'), { name: 'AbortError' })); } }));
    const second = acquireSanitizedIconResource(target('/f.svg', () => Promise.resolve(aborted)));
    expect(((await reasonOf(second.promise)) as Error).name).to.equal('AbortError');
    second.release();
  });

  it('removes styles, media sources, outside references and remote paint from a hostile icon', async () => {
    const svg = `<svg xmlns="http://www.w3.org/2000/svg" style="background:url(https://evil.test/a)" fill="url(https://evil.test/b)">
      <path d="M0 0h1" style="fill:url(https://evil.test/c)" src="https://evil.test/d" poster="https://evil.test/e" filter="url(https://evil.test/f)"/>
      <use href="https://evil.test/g.svg#x"/><use href="#x"/><path id="x" d="M0 0" fill="red"/></svg>`;
    const lease = acquireSanitizedInlineIconResource(svg);
    const icon = (await lease.promise)!;
    expect(icon.outerHTML.includes('evil.test')).to.equal(false);
    expect(icon.querySelector('#x')?.getAttribute('fill')).to.equal('red');
    lease.release();
  });

  it('fails a document whose nested <use> references fan out past the clone limit as too-large', async () => {
    let defs = '<path id="l0" d="M0 0"/>';
    for (let level = 1; level <= 6; level++) defs += `<g id="l${level}">${`<use href="#l${level - 1}"/>`.repeat(10)}</g>`;
    const svg = `<svg xmlns="http://www.w3.org/2000/svg"><defs>${defs}</defs><use href="#l6"/></svg>`;
    const lease = acquireSanitizedIconResource(target('/fan-out.svg', () => Promise.resolve(new Response(svg))));
    expect(await reasonOf(lease.promise)).to.equal('too-large');
    lease.release();
  });

  it('resolves null for a blank body and rejects a non-SVG document', async () => {
    const blank = acquireSanitizedIconResource(target('/g.svg', () => Promise.resolve(new Response('  \n'))));
    expect((await blank.promise) === null).to.equal(true);
    blank.release();
    const html = acquireSanitizedIconResource(target('/h.svg', () => Promise.resolve(new Response('<p>hi</p>'))));
    expect(await reasonOf(html.promise)).to.equal('load');
    html.release();
  });

  it('shares one load per owner and url and strips active content', async () => {
    let calls = 0;
    const svg = '<svg xmlns="http://www.w3.org/2000/svg" style="fill:red"><style>a{}</style><use href="https://x.test/a.svg#i" /><use href="#local" /><path d="M0 0" fill="url(https://x.test/a)"/></svg>';
    const t = target('/i.svg', () => { calls++; return Promise.resolve(new Response(svg)); });
    const first = acquireSanitizedIconResource(t);
    const second = acquireSanitizedIconResource(t);
    const node = (await first.promise)!;
    expect((await second.promise) === node).to.equal(true);
    expect(calls).to.equal(1);
    expect(node.querySelector('style') === null).to.equal(true);
    expect(node.hasAttribute('style')).to.equal(false);
    const uses = [...node.querySelectorAll('use')];
    expect(uses.map(use => use.getAttribute('href'))).to.deep.equal([null, '#local']);
    first.release();
    second.release();
  });

  it('parses cached fetched and inline SVGs in one shared inert document without pinning a foreign iframe realm', async () => {
    const frame = document.createElement('iframe');
    document.body.append(frame);
    try {
      const frameDoc = frame.contentDocument!;
      const svg = '<svg xmlns="http://www.w3.org/2000/svg"><path d="M0 0"/></svg>';
      const foreignTarget = {
        url: '/foreign.svg',
        view: { document: frameDoc, fetch: () => Promise.resolve(new Response(svg)) } as unknown as Window & typeof globalThis,
      };
      const fetched = acquireSanitizedIconResource(foreignTarget);
      const inline = acquireSanitizedInlineIconResource(svg, frameDoc);
      const fetchedNode = (await fetched.promise)!;
      const inlineNode = (await inline.promise)!;
      expect(fetchedNode.localName).to.equal('svg');
      expect(fetchedNode.ownerDocument === frameDoc).to.equal(false);
      expect(fetchedNode.ownerDocument === frameDoc.createElement('template').content.ownerDocument).to.equal(false);
      expect(fetchedNode.ownerDocument === document).to.equal(false);
      expect(fetchedNode.ownerDocument === document.createElement('template').content.ownerDocument).to.equal(false);
      expect(fetchedNode.ownerDocument.defaultView === null).to.equal(true);
      expect(inlineNode.ownerDocument === fetchedNode.ownerDocument).to.equal(true);
      expect(frameDoc.importNode(fetchedNode, true).ownerDocument === frameDoc).to.equal(true);
      fetched.release();
      inline.release();
    } finally {
      frame.remove();
    }
  });

  it('falls back to the caller ownerDocument when createHTMLDocument is unavailable', async () => {
    const frame = document.createElement('iframe');
    document.body.append(frame);
    const impl = document.implementation as unknown as { createHTMLDocument?: unknown };
    Object.defineProperty(document.implementation, 'createHTMLDocument', {
      configurable: true,
      value: undefined,
    });
    try {
      const frameDoc = frame.contentDocument!;
      const svg = '<svg xmlns="http://www.w3.org/2000/svg"><circle r="4"/></svg>';
      const lease = acquireSanitizedInlineIconResource(svg, frameDoc);
      const node = (await lease.promise)!;
      expect(node.localName).to.equal('svg');
      expect(node.ownerDocument === frameDoc.createElement('template').content.ownerDocument).to.equal(true);
      lease.release();
    } finally {
      delete impl.createHTMLDocument;
      frame.remove();
    }
  });
});

describe('icon resource sinks and limits', () => {
  beforeEach(() => __clearIconResourceCacheForTesting());

  it('drops secondary request sinks and reports excessive <use> fan-out as too large', async () => {
    const lease = acquireSanitizedInlineIconResource(
      '<svg xmlns="http://www.w3.org/2000/svg"><style>*{}</style>' +
        '<path id="a" style="fill:red" fill="url(https://evil.test/a.svg#x)" src="a.png" poster="b.png" d="M0 0"/></svg>',
    );
    const svg = await lease.promise;
    const path = svg!.querySelector('path')!;
    expect(['style', 'fill', 'src', 'poster'].filter((name) => path.hasAttribute(name))).to.deep.equal([]);
    lease.release();

    const nested = [1, 2, 3, 4]
      .map((level) => `<g id="l${level}">${`<use href="#l${level - 1}"/>`.repeat(30)}</g>`)
      .join('');
    const bomb = acquireSanitizedInlineIconResource(
      `<svg xmlns="http://www.w3.org/2000/svg"><g id="l0"><path d="M0 0"/></g>${nested}</svg>`,
    );
    expect(await reasonOf(bomb.promise)).to.equal('too-large');
    bomb.release();
  });

  it('strips surviving image src sinks and rethrows unexpected sanitizer errors verbatim', async () => {
    try {
      __setDompurifyImporterForTesting(async () => ({ sanitize: (raw: string) => raw }));
      clearDompurifyCache();
      __clearIconResourceCacheForTesting();
      const lease = acquireSanitizedInlineIconResource(
        '<svg xmlns="http://www.w3.org/2000/svg"><image src="data:image/png;base64,iVBORw0KGgo=" width="4" height="4"/></svg>',
      );
      const svg = (await lease.promise)!;
      expect(svg.querySelector('image')!.hasAttribute('src')).to.equal(false);
      lease.release();

      const boom = new Error('sanitizer crashed');
      __setDompurifyImporterForTesting(async () => ({
        sanitize: () => { throw boom; },
      }));
      clearDompurifyCache();
      __clearIconResourceCacheForTesting();
      const failed = acquireSanitizedInlineIconResource('<svg xmlns="http://www.w3.org/2000/svg"><path d="M0 0"/></svg>');
      let caught: unknown;
      try {
        await failed.promise;
      } catch (error) {
        caught = error;
      }
      expect(caught === boom).to.equal(true);
      expect(caught instanceof IconResourceError).to.equal(false);
      failed.release();
    } finally {
      __setDompurifyImporterForTesting(undefined);
      clearDompurifyCache();
      __clearIconResourceCacheForTesting();
    }
  });
});
