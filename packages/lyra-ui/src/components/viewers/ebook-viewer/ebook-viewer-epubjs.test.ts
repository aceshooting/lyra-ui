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
async function book(chapter: string, drawing: string, files: readonly [name: string, type: string, content: string][] = []): Promise<Blob> {
  const zip = new JSZip();
  zip.file('mimetype', 'application/epub+zip');
  zip.file('META-INF/container.xml', '<?xml version="1.0"?><container version="1.0" xmlns="urn:oasis:names:tc:opendocument:xmlns:container"><rootfiles><rootfile full-path="OEBPS/content.opf" media-type="application/oebps-package+xml"/></rootfiles></container>');
  zip.file('OEBPS/content.opf', '<?xml version="1.0"?><package xmlns="http://www.idpf.org/2007/opf" version="3.0" unique-identifier="id"><metadata xmlns:dc="http://purl.org/dc/elements/1.1/"><dc:identifier id="id">drawings</dc:identifier><dc:title>Drawings</dc:title><dc:language>en</dc:language></metadata>'
    + '<manifest><item id="nav" href="nav.xhtml" media-type="application/xhtml+xml" properties="nav"/><item id="chapter" href="chapter.xhtml" media-type="application/xhtml+xml"/><item id="drawing" href="drawing.svg" media-type="image/svg+xml"/>'
    + `${files.map(([name, type], index) => `<item id="file${index}" href="${name}" media-type="${type}"/>`).join('')}</manifest>`
    + '<spine><itemref idref="chapter"/></spine></package>');
  zip.file('OEBPS/nav.xhtml', '<html xmlns="http://www.w3.org/1999/xhtml" xmlns:epub="http://www.idpf.org/2007/ops"><head><title>N</title></head><body><nav epub:type="toc"><ol><li><a href="chapter.xhtml">One</a></li></ol></nav></body></html>');
  zip.file('OEBPS/chapter.xhtml', chapter);
  zip.file('OEBPS/drawing.svg', drawing);
  for (const [name, , content] of files) zip.file(`OEBPS/${name}`, content, { base64: name.endsWith('.png') });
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
  expect(chapter.querySelector('image')!.getAttribute('xlink:href'), 'epub.js replaced the address').to.match(/^data:image\/svg\+xml/);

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

it('shows the pictures and style sheets of a real book and gives every other file a neutral type', async () => {
  await loadRealEpubJs();
  const png = 'iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNk+M9QDwADhgGAWjR9awAAAABJRU5ErkJggg==';
  // 2^17 rectangles, more than a drawing may render.
  const steps = Array.from({ length: 17 }, (_, index) => `<g id="s${index + 1}"><use href="#s${index}"/><use href="#s${index}"/></g>`).join('');
  const file = await book('<html xmlns="http://www.w3.org/1999/xhtml"><head><title>T</title><link rel="stylesheet" type="text/css" href="style.css"/></head><body>'
    + '<p id="styled">Text</p><img id="photo" src="photo.png"/><img id="drawing" src="drawing.svg"/><img id="note" src="note.html"/></body></html>',
  '<svg xmlns="http://www.w3.org/2000/svg" width="40" height="30"><rect width="40" height="30" fill="red"/></svg>', [
    ['style.css', 'text/css', '#styled { color: rgb(1, 2, 3) }'],
    ['photo.png', 'image/png', png],
    ['note.html', 'application/octet-stream', '<p>note</p>'],
  ]);
  const heavy = await book(`<html xmlns="http://www.w3.org/1999/xhtml"><head><title>T</title></head><body><p id="text">Text</p>
    <svg xmlns="http://www.w3.org/2000/svg" id="heavy" width="10" height="10"><defs><rect id="s0" width="1" height="1"/>${steps}</defs><use href="#s17"/></svg></body></html>`, '<svg xmlns="http://www.w3.org/2000/svg"/>');
  window.fetch = ((input: RequestInfo | URL) => (String(input).startsWith('https://example.test/')
    ? Promise.resolve(new Response(String(input).endsWith('heavy.epub') ? heavy : file)) : originalFetch(input))) as typeof fetch;
  const el = await fixture<LyraEbookViewer>(html`<lr-ebook-viewer style="block-size: 500px; inline-size: 600px" src="https://example.test/files.epub"></lr-ebook-viewer>`);
  const chapter = (): Document | null | undefined => el.shadowRoot!.querySelector('iframe')?.contentDocument;
  const image = (id: string): HTMLImageElement => chapter()!.querySelector<HTMLImageElement>(`#${id}`)!;
  await waitUntil(() => chapter()?.querySelector('#note') && image('photo').naturalWidth > 0 && image('drawing').naturalWidth > 0, 'both pictures show', { timeout: 10_000 });
  expect([image('photo').naturalWidth, image('drawing').naturalWidth]).to.deep.equal([1, 40]);
  await waitUntil(() => chapter()!.defaultView!.getComputedStyle(chapter()!.querySelector('#styled')!).color === 'rgb(1, 2, 3)', 'the style sheet applies');
  const typeOf = async (url: string): Promise<string> => (await (await originalFetch(url)).blob()).type;
  expect(await Promise.all(['photo', 'note'].map((id) => typeOf(image(id).src)))).to.deep.equal(['image/png', 'application/octet-stream']);
  expect(image('drawing').src).to.match(/^data:image\/svg\+xml;base64,/);

  el.src = 'https://example.test/heavy.epub';
  await waitUntil(() => chapter()?.querySelector('#text'), 'the chapter shows', { timeout: 10_000 });
  expect(chapter()!.querySelector('#heavy')!.childElementCount, 'a drawing with too many copies is left out').to.equal(0);
}).timeout(30_000);
