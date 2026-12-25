import { expect, fixture, html, waitUntil } from '@open-wc/testing';
import '../../lr-ebook-viewer.js';
import type { LyraEbookViewer } from '../../lr-ebook-viewer.js';
import { enterForcedColors, setForcedColors } from '../../../../test/wtr-media.js';
import { __setEpubJsForTesting, type EpubBook } from './ebook-loader.js';
import { MINIMAL_EPUB_BASE64 } from './fixtures/minimal-epub-fixture.js';

const bytes = Uint8Array.from(atob(MINIMAL_EPUB_BASE64), character => character.charCodeAt(0));

/** A book whose rendition puts one chapter frame, and one frame it cannot read, into the viewer. */
function fakeBook() {
  const hooks: (() => void)[] = [];
  const painted: { cfi: string; styles: Record<string, string> }[] = [];
  let mount!: HTMLElement;
  const book = {
    ready: Promise.resolve(),
    spine: { spineItems: [], hooks: { content: { register() {} }, serialize: { register() {} } } },
    load: () => Promise.resolve(),
    renderTo: (element: HTMLElement) => {
      mount = element;
      return {
        display: () => Promise.resolve(), prev: () => Promise.resolve(), next: () => Promise.resolve(), on() {},
        hooks: { content: { register: (hook: () => void) => { hooks.push(hook); } } },
        annotations: {
          highlight: (cfi: string, _data: unknown, _callback: unknown, _name: unknown, styles: Record<string, string>) => { painted.push({ cfi, styles }); },
          remove() {},
        },
      };
    },
    destroy() {},
  };
  __setEpubJsForTesting(() => book as unknown as EpubBook);
  return { hooks, painted, mount: () => mount };
}

describe('lr-ebook-viewer chapter frames', () => {
  const nativeFetch = window.fetch;
  beforeEach(() => { window.fetch = () => Promise.resolve(new Response(bytes)); });
  afterEach(() => { window.fetch = nativeFetch; __setEpubJsForTesting(undefined); });

  async function open() {
    const fake = fakeBook();
    const el = await fixture<LyraEbookViewer>(html`<lr-ebook-viewer links="event" src="https://example.test/book.epub"></lr-ebook-viewer>`);
    await waitUntil(() => el.shadowRoot!.querySelector('[part="base"]')?.getAttribute('aria-busy') === 'false', 'book ready');
    return { el, fake };
  }

  it('binds the links of a chapter as soon as its content is ready, next to a frame it cannot read', async () => {
    const { el, fake } = await open();
    const locked = document.createElement('iframe');
    Object.defineProperty(locked, 'contentDocument', { get: () => { throw new DOMException('blocked', 'SecurityError'); } });
    const chapter = document.createElement('iframe');
    fake.mount().append(locked, chapter);
    const body = chapter.contentDocument!.body;
    body.innerHTML = '<a class="web" href="https://example.test/more"></a><a class="blank" href="">Blank</a><a class="mail" href="ftp://example.test/x">File</a>';
    expect(fake.hooks.length).to.equal(1);
    fake.hooks[0]!();
    const web = body.querySelector<HTMLAnchorElement>('.web')!;
    await waitUntil(() => web.getAttribute('role') === 'link', 'chapter link bound');
    expect(web.hasAttribute('href')).to.equal(false);
    expect(web.getAttribute('aria-label'), 'an empty link is named by its address').to.equal('https://example.test/more');
    for (const name of ['blank', 'mail']) expect(body.querySelector(`.${name}`)!.hasAttribute('role'), name).to.equal(false);
    expect(locked.title).to.equal(chapter.title);

    const hrefs: string[] = [];
    el.addEventListener('lr-link-activate', event => { hrefs.push((event as CustomEvent<{ href: string }>).detail.href); });
    web.click();
    expect(hrefs).to.deep.equal(['https://example.test/more']);

    el.links = 'off';
    await el.updateComplete;
    fake.hooks[0]!();
    await waitUntil(() => !web.hasAttribute('role'), 'link made passive');
    expect(web.hasAttribute('aria-label')).to.equal(false);
  });

  it('answers no chapter link once the viewer has left the page', async () => {
    const { el, fake } = await open();
    const chapter = document.createElement('iframe');
    fake.mount().append(chapter);
    const doc = chapter.contentDocument!;
    doc.body.innerHTML = '<a href="https://example.test/more">More</a>';
    fake.hooks[0]!();
    const link = doc.querySelector('a')!;
    await waitUntil(() => link.getAttribute('role') === 'link', 'chapter link bound');
    const hrefs: unknown[] = [];
    el.addEventListener('lr-link-activate', event => { hrefs.push(event); });
    el.remove();
    link.dispatchEvent(new MouseEvent('click', { bubbles: true, cancelable: true }));
    expect(hrefs.length).to.equal(0);
  });

  it('outlines the active highlight with a system color under forced colors', async function () {
    if (!(await enterForcedColors())) return;
    try {
      const { el, fake } = await open();
      el.highlights = [{ id: 'h', anchor: { kind: 'cfi', cfi: 'epubcfi(/6/2!/4/2)' } }];
      el.activeHighlightId = 'h';
      await waitUntil(() => fake.painted.at(-1)?.styles['stroke'], 'active highlight painted');
      expect(fake.painted.at(-1)!.styles['stroke']).to.equal('CanvasText');
    } finally { await setForcedColors('none'); }
  });
});
