import { expect, fixture, html } from '@open-wc/testing';
import type { LitElement } from 'lit';
import '../lr-attachment-chip.js';
import '../lr-av-player.js';
import '../lr-image-editor.js';
import '../lr-image-viewer.js';
import '../lr-lightbox.js';
import '../lr-lightbox-item.js';
import '../lr-pan-zoom.js';
import '../lr-video.js';
import '../lr-video-playlist.js';

const own = 'app://shell/media/one.png';
const foreign = 'app://other/media/one.png';

/** Presents `element` as living in a document served from `app://shell/`, which no test server can be. */
function adoptIntoShell(element: Element): void {
  let shellDocument!: Document;
  const bound = <T extends object>(target: T, replace: Record<string, () => unknown>): T => new Proxy(target, {
    get(source, key) {
      if (typeof key === 'string' && replace[key]) return replace[key]();
      const value: unknown = Reflect.get(source, key, source);
      return typeof value === 'function' && typeof key === 'string' && /^[a-z]/u.test(key) ? value.bind(source) : value;
    },
  });
  const shellWindow = bound(window, {
    location: () => ({ protocol: 'app:', host: 'shell', origin: 'app://shell', href: 'app://shell/' }),
    document: () => shellDocument,
  });
  shellDocument = bound(document, { defaultView: () => shellWindow });
  Object.defineProperty(element, 'ownerDocument', { configurable: true, value: shellDocument });
}

type Case = readonly [name: string, apply: (element: never, url: string) => void];
const cases: readonly Case[] = [
  ['lr-image-viewer', (element: { src: string }, url) => { element.src = url; }],
  ['lr-image-editor', (element: { src: string }, url) => { element.src = url; }],
  ['lr-pan-zoom', (element: { src: string }, url) => { element.src = url; }],
  ['lr-av-player', (element: { src: string }, url) => { element.src = url; }],
  ['lr-attachment-chip', (element: { thumbnailSrc: string; mimeType: string }, url) => { element.mimeType = 'image/png'; element.thumbnailSrc = url; }],
  ['lr-video', (element: { poster: string; src: string }, url) => { element.poster = url; }],
  ['lr-video-playlist', (element: { items: readonly object[] }, url) => {
    element.items = [{ id: 'one', title: 'One', src: 'https://media.test/one.mp4', poster: url }];
  }],
];

const media = (element: Element): string[] => [...element.shadowRoot!.querySelectorAll('[src], [poster], [href], [srcset]')]
  .flatMap((node) => ['src', 'poster', 'href'].map((name) => node.getAttribute(name)))
  .filter((value): value is string => !!value?.startsWith('app:'));

describe('media URLs are judged by the owner document', () => {
  for (const [name, apply] of cases) {
    it(`${name} admits only its own document's custom-scheme origin`, async () => {
      const element = await fixture<LitElement>(`<${name}></${name}>`);
      adoptIntoShell(element);
      try {
        apply(element as never, foreign);
        await element.updateComplete;
        expect(media(element), 'another origin').to.deep.equal([]);
        apply(element as never, own);
        await element.updateComplete;
        expect(media(element).length, 'its own origin').to.be.greaterThan(0);
      } finally {
        element.remove();
        Reflect.deleteProperty(element, 'ownerDocument');
      }
    });
  }

  it('lr-lightbox-item resolves its media and thumbnail against the owner document', async () => {
    const item = await fixture<HTMLElement & { src: string; thumbnail: string; readonly mediaSrc: string; readonly thumbnailSrc: string }>(
      html`<lr-lightbox-item></lr-lightbox-item>`);
    item.src = own;
    item.thumbnail = own;
    expect([item.mediaSrc, item.thumbnailSrc]).to.deep.equal(['', '']);
    adoptIntoShell(item);
    try {
      expect([item.mediaSrc, item.thumbnailSrc]).to.deep.equal([own, own]);
    } finally {
      item.remove();
      Reflect.deleteProperty(item, 'ownerDocument');
    }
  });
});
