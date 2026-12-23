import { expect, fixture, html, nextFrame, waitUntil } from '@open-wc/testing';
import '../../lr-pdf-viewer.js';
import type { LyraPdfViewer } from '../../lr-pdf-viewer.js';

const originalFetch = window.fetch;
beforeEach(() => { window.fetch = () => Promise.resolve(new Response(new ArrayBuffer(8))); });
afterEach(() => { window.fetch = originalFetch; });

async function open(getAnnotations: () => unknown, numPages = 1): Promise<LyraPdfViewer> {
  const el = await fixture<LyraPdfViewer>(html`<lr-pdf-viewer links="event"></lr-pdf-viewer>`);
  const page = {
    getViewport: ({ scale = 1 }: { scale?: number } = {}) => ({ width: 200 * scale, height: 300 * scale, scale, transform: [scale, 0, 0, -scale, 0, 300 * scale] }),
    render: () => ({ promise: Promise.resolve(), cancel: () => {} }),
    getTextContent: () => Promise.resolve({ items: [] }),
    getAnnotations,
  };
  (el as unknown as { loadLibrary: () => Promise<unknown> }).loadLibrary = () => Promise.resolve({
    getDocument: () => ({ promise: Promise.resolve({ numPages, getPage: () => Promise.resolve(page) }) }),
    GlobalWorkerOptions: { workerSrc: '' },
  });
  el.src = 'https://example.test/links.pdf';
  return el;
}
const links = (el: LyraPdfViewer): HTMLElement[] =>
  [...el.shadowRoot!.querySelector('lr-virtual-list')?.shadowRoot?.querySelectorAll<HTMLElement>('[part="pdf-link"]') ?? []];

it('lays out only well-formed web link annotations and labels each from its own data', async () => {
  const rect = [10, 10, 60, 30];
  const link = (url: unknown, extra: object = {}) => ({ subtype: 'Link', url, rect, ...extra });
  const el = await open(() => Promise.resolve([
    null, 'text', { subtype: 'Text', url: 'https://example.test/a', rect },
    link(7), link('//evil.test/x'), link('   '), link('relative/path'), link('javascript:alert(1)'),
    link('https://user:pw@example.test/'), link('https://example.test/empty', { rect: [1, 1, 1, 9] }),
    link('https://example.test/flat', { rect: 'none' }),
    link('https://example.test/title', { title: 'Titled' }),
    link('https://example.test/contents', { contents: ' Contents ' }),
    link('https://example.test/object', { contentsObj: { str: 'From object' } }),
    link('https://example.test/plain', { contentsObj: { str: ' ' } }),
    { annotationType: 2, unsafeUrl: 'https://example.test/unsafe', rect },
  ]));
  await waitUntil(() => links(el).length > 0, 'links mounted');
  expect(links(el).map((node) => node.getAttribute('aria-label') ?? node.textContent?.trim())).to.have.lengthOf(5);
  const activated: string[] = [];
  el.addEventListener('lr-link-activate', (event) => {
    activated.push(event.detail.href);
    links(el)[1]!.click();
  });
  links(el)[0]!.dispatchEvent(new MouseEvent('click', { button: 2, cancelable: true }));
  links(el)[0]!.click();
  expect(activated).to.deep.equal(['https://example.test/title']);
});

it('shows no links when the page returns no annotation array or rejects', async () => {
  for (const read of [() => Promise.resolve('nothing'), () => Promise.reject(new Error('no annotations'))]) {
    let reads = 0;
    const el = await open(() => { reads += 1; return read(); });
    await waitUntil(() => reads > 0, 'annotations read');
    await el.updateComplete;
    expect(links(el)).to.have.lengthOf(0);
  }
});

it('loads links for pages already mounted when links are switched on', async () => {
  let reads = 0;
  const el = await open(() => { reads += 1; return Promise.resolve([{ subtype: 'Link', url: 'https://example.test/late', rect: [10, 10, 60, 30] }]); });
  el.links = 'off';
  await waitUntil(() => el.shadowRoot!.querySelector('lr-virtual-list')?.shadowRoot?.querySelector('canvas'), 'page mounted');
  el.links = 'event';
  await waitUntil(() => links(el).length === 1, 'link mounted');
  expect(reads).to.be.greaterThan(0);
});

it('restores the requested page after the viewer was hidden and shown again', async () => {
  const el = await open(() => Promise.resolve([]), 6);
  const canvas = () => el.shadowRoot!.querySelector('lr-virtual-list')?.shadowRoot?.querySelector('canvas');
  await waitUntil(() => canvas(), 'page mounted');
  const settle = async () => { for (let i = 0; i < 4; i += 1) await nextFrame(); };
  el.style.display = 'none';
  await settle();
  el.page = 4;
  await el.updateComplete;
  el.goToPage(4);
  el.style.display = '';
  await settle();
  await waitUntil(() => canvas(), 'page shown again');
  expect(el.page).to.equal(4);
  el.style.display = 'none';
  await settle();
  el.style.display = '';
  el.goToPage(4);
  el.style.display = 'none';
  await settle();
  el.style.display = '';
  await nextFrame();
  el.style.display = 'none';
  await settle();
  el.style.display = '';
  await settle();
  expect(el.page).to.equal(4);
});
