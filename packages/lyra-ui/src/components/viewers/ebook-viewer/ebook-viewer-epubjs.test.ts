import { expect, fixture, html, oneEvent, waitUntil } from '@open-wc/testing';
import JSZip from 'jszip';
import '../../lr-ebook-viewer.js';
import { __setEpubJsForTesting } from './ebook-loader.js';
import type { LyraEbookViewer } from '../../lr-ebook-viewer.js';
import { resetMouse, sendMouse } from '../../../../test/wtr-mouse.js';

const originalFetch = window.fetch;

afterEach(async () => {
  await resetMouse();
  window.fetch = originalFetch;
  __setEpubJsForTesting(undefined);
});

/** The browser build of epub.js; the test server does not bundle its module build. */
async function loadRealEpubJs(): Promise<void> {
  const page = window as unknown as { JSZip?: unknown; ePub?: Parameters<typeof __setEpubJsForTesting>[0] };
  page.JSZip = JSZip;
  const script = document.createElement('script');
  script.src = new URL('../../../../node_modules/epubjs/dist/epub.js', import.meta.url).href;
  const loaded = oneEvent(script, 'load');
  document.head.append(script);
  await loaded;
  script.remove();
  expect(typeof page.ePub).to.equal('function');
  __setEpubJsForTesting(page.ePub);
  delete page.JSZip;
  delete page.ePub;
}

/** A book with one chapter and two drawings, so epub.js itself opens, rewrites and shows it. */
async function book(chapter: string, drawing: string): Promise<Blob> {
  const zip = new JSZip();
  zip.file('mimetype', 'application/epub+zip');
  zip.file('META-INF/container.xml', '<?xml version="1.0"?><container version="1.0" xmlns="urn:oasis:names:tc:opendocument:xmlns:container"><rootfiles><rootfile full-path="OEBPS/content.opf" media-type="application/oebps-package+xml"/></rootfiles></container>');
  zip.file('OEBPS/content.opf', '<?xml version="1.0"?><package xmlns="http://www.idpf.org/2007/opf" version="3.0" unique-identifier="id"><metadata xmlns:dc="http://purl.org/dc/elements/1.1/"><dc:identifier id="id">drawings</dc:identifier><dc:title>Drawings</dc:title><dc:language>en</dc:language></metadata>'
    + '<manifest><item id="nav" href="nav.xhtml" media-type="application/xhtml+xml" properties="nav"/><item id="chapter" href="chapter.xhtml" media-type="application/xhtml+xml"/><item id="drawing" href="drawing.svg" media-type="image/svg+xml"/></manifest><spine><itemref idref="chapter"/></spine></package>');
  zip.file('OEBPS/nav.xhtml', '<html xmlns="http://www.w3.org/1999/xhtml" xmlns:epub="http://www.idpf.org/2007/ops"><head><title>N</title></head><body><nav epub:type="toc"><ol><li><a href="chapter.xhtml">One</a></li></ol></nav></body></html>');
  zip.file('OEBPS/chapter.xhtml', chapter);
  zip.file('OEBPS/drawing.svg', drawing);
  return zip.generateAsync({ type: 'blob' });
}

it('shows no live drawing from another file of a real book, and keeps its pictures', async () => {
  await loadRealEpubJs();
  const outside = `${location.origin}/__ebook-outside-${Date.now()}`;
  const drawing = `<svg xmlns="http://www.w3.org/2000/svg" width="100" height="100"><g id="x"><a href="${outside}"><rect width="100" height="100" fill="red"/></a></g></svg>`;
  const svg = 'xmlns="http://www.w3.org/2000/svg" xmlns:xlink="http://www.w3.org/1999/xlink" width="100" height="100"';
  const file = await book('<html xmlns="http://www.w3.org/1999/xhtml"><head><title>T</title></head><body>'
    + `<svg id="live" ${svg}><use href="drawing.svg#x"/></svg><svg id="older" ${svg}><use xlink:href="drawing.svg#x"/></svg>`
    + `<svg id="own" ${svg}><defs><rect id="r" width="80" height="80"/></defs><use href="#r"/></svg><svg id="cover" ${svg}><image xlink:href="drawing.svg" width="100" height="100"/></svg></body></html>`, drawing);
  window.fetch = (() => Promise.resolve(new Response(file))) as typeof fetch;
  const el = await fixture<LyraEbookViewer>(html`<lr-ebook-viewer links="off" style="block-size: 500px; inline-size: 600px" src="https://example.test/book.epub"></lr-ebook-viewer>`);
  const frame = (): HTMLIFrameElement | null => el.shadowRoot!.querySelector('iframe');
  await waitUntil(() => frame()?.contentDocument?.querySelector('#cover'), 'chapter shown by epub.js', { timeout: 10_000 });
  // wait-reason: a reference to another file has no load event of its own.
  await new Promise((resolve) => setTimeout(resolve, 300));
  const chapter = frame()!.contentDocument!;
  const width = (id: string): number => chapter.querySelector<SVGGraphicsElement>(`#${id} > use`)!.getBBox().width;
  expect(['live', 'older', 'own'].map(width)).to.deep.equal([0, 0, 80]);
  expect(chapter.querySelector('image')!.getAttribute('xlink:href'), 'epub.js replaced the address').to.match(/^blob:/);

  let left = false;
  frame()!.addEventListener('load', () => { left = true; });
  for (const id of ['live', 'older', 'cover']) {
    const drawn = chapter.querySelector(`#${id}`)!;
    drawn.scrollIntoView();
    const box = drawn.getBoundingClientRect(), around = frame()!.getBoundingClientRect();
    await sendMouse({ type: 'click', position: [Math.round(around.x + box.x + 50), Math.round(around.y + box.y + 50)] });
    // wait-reason: nothing announces that a navigation does not happen.
    await new Promise((resolve) => setTimeout(resolve, 300));
    expect(left, id).to.equal(false);
    expect(frame()?.contentDocument === chapter, id).to.equal(true);
  }
}).timeout(30_000);
