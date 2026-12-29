import { aTimeout, expect, fixture, html, waitUntil } from '@open-wc/testing';
import { BUFFER, useLibrary } from '../../../test/docx-viewer-fixtures.js';
import { fakeBookWithFeatures, response as bookResponse } from '../../../test/ebook-viewer-fixtures.js';
import { fakeDocumentWithText, installFakeLoader } from '../../../test/pdf-viewer-fixtures.js';
import { fakeModule, zipWithDeclaredSize } from '../../../test/pptx-viewer-fixtures.js';
import { wav } from '../../../test/wav-fixture.js';
import '../lr-archive-viewer.js';
import '../lr-av-player.js';
import '../lr-docx-viewer.js';
import '../lr-ebook-viewer.js';
import '../lr-email-viewer.js';
import '../lr-geojson-viewer.js';
import '../lr-image-viewer.js';
import '../lr-notebook-viewer.js';
import '../lr-pdf-viewer.js';
import '../lr-pptx-viewer.js';
import '../lr-xml-viewer.js';
import type { LyraAnchorTarget } from '../../internal/anchor-target.js';
import type { LyraAnchor } from '../../internal/document-anchors.js';
import { assembleZip, zipEntry } from './archive-viewer/fixtures/zip-builder.js';
import { __setEpubJsForTesting } from './ebook-viewer/ebook-loader.js';

interface Viewer extends LyraAnchorTarget, HTMLElement {
  readonly updateComplete: Promise<boolean>;
  src: string;
}
interface Subject {
  /** The file with these texts. */
  file(texts: string[]): BodyInit | Promise<BodyInit>;
  /** Replaces the optional reader by one that finds these texts. */
  read?(el: never, texts: string[]): void;
  /** Names a place that only the second document has. */
  there: LyraAnchor;
  properties?: Record<string, unknown>;
  shown?: string;
}

const there: LyraAnchor = { kind: 'text-quote', quote: 'there' };
const paragraphs = (texts: string[]): string => texts.map((text) => `<p>${text}</p>`).join('');
const subjects: Record<string, Subject> = {
  'lr-pdf-viewer': { there, file: () => new ArrayBuffer(8), read: (el, texts) => { installFakeLoader(el, fakeDocumentWithText(texts) as never); } },
  'lr-pptx-viewer': {
    there: { kind: 'page', page: 3 }, file: () => zipWithDeclaredSize(),
    read: (el: { loadRenderer: unknown }, texts) => { el.loadRenderer = async () => fakeModule(texts.length).module; },
  },
  'lr-docx-viewer': {
    there, file: () => BUFFER, shown: '[part="content"]',
    read: (el, texts) => {
      useLibrary(el, {
        mammoth: { convertToHtml: async () => ({ value: paragraphs(texts), messages: [] }) }, DOMPurify: { sanitize: (value: string) => value },
      });
    },
  },
  'lr-email-viewer': { there, file: (texts) => ['Subject: Hello', 'Content-Type: text/html; charset=utf-8', '', paragraphs(texts), ''].join('\r\n') },
  'lr-xml-viewer': { there: { kind: 'node-path', path: [2] }, file: (texts) => `<a>${texts.map((text) => `<b>${text}</b>`).join('')}</a>` },
  'lr-notebook-viewer': {
    there: { kind: 'fragment', id: 'there' },
    file: (texts) => JSON.stringify({ nbformat: 4, nbformat_minor: 5, metadata: {}, cells: texts.map((id) => ({ cell_type: 'raw', id, metadata: {}, source: id })) }),
  },
  'lr-geojson-viewer': {
    there, properties: { forceMissingMaplibreForTesting: true },
    file: (texts) => JSON.stringify({ type: 'Feature', geometry: { type: 'Point', coordinates: [1, 2] }, properties: { texts } }),
  },
  'lr-archive-viewer': {
    there: { kind: 'fragment', id: 'there' },
    file: async (texts) => assembleZip(await Promise.all(texts.map((name) => zipEntry(name, 'text')))),
  },
  'lr-ebook-viewer': {
    there, file: () => bookResponse().arrayBuffer(), shown: '[part="base"][aria-busy="false"]',
    read: (_el, texts) => { __setEpubJsForTesting(fakeBookWithFeatures(Object.fromEntries(texts.map((text, index) => [`ch${index}`, text]))).factory as never); },
  },
  'lr-image-viewer': {
    there: { kind: 'region', rect: { x: 10, y: 10, width: 20, height: 20 } },
    file: (texts) => new Blob([`<svg xmlns="http://www.w3.org/2000/svg" width="${texts.length * 10}" height="10"></svg>`], { type: 'image/svg+xml' }),
  },
  'lr-av-player': { there: { kind: 'time-range', start: 2 }, properties: { kind: 'audio' }, file: (texts) => wav(texts.length) },
};

describe('a jump and a new document in one task', () => {
  const urls: string[] = [];
  const original = window.fetch;
  afterEach(() => {
    window.fetch = original;
    __setEpubJsForTesting(undefined);
    for (const url of urls.splice(0)) URL.revokeObjectURL(url);
  });

  for (const [tag, subject] of Object.entries(subjects)) {
    /** Shows a document and returns what puts the second one, which has the place, in its stead. */
    async function start(): Promise<{ el: Viewer; replace(): void; results: boolean[] }> {
      const files = new Map<string, BodyInit>();
      const add = async (texts: string[]): Promise<string> => {
        const file = await subject.file(texts);
        if (file instanceof Blob) urls.push(URL.createObjectURL(file));
        else files.set(`https://example.test/${files.size}`, file);
        return file instanceof Blob ? urls.at(-1)! : [...files.keys()].at(-1)!;
      };
      window.fetch = async (input, init) => {
        const file = files.get(String(input));
        return file === undefined ? original(input, init) : new Response(file);
      };
      const second = ['alpha', 'beta', 'there'];
      const [from, to] = [await add(['alpha']), await add(second)];
      const el = document.createElement(tag) as Viewer;
      Object.assign(el, subject.properties);
      (await fixture(html`<div style="inline-size: 400px"></div>`)).append(el);
      let loaded = false;
      el.addEventListener('lr-load', () => { loaded = true; });
      subject.read?.(el as never, ['alpha']);
      el.src = from;
      await waitUntil(() => (subject.shown ? el.shadowRoot!.querySelector(subject.shown) : loaded), 'the first document', { timeout: 5000 });
      await el.updateComplete;
      const results: boolean[] = [];
      el.addEventListener('lr-anchor-result', (event) => { results.push((event as CustomEvent<{ found: boolean }>).detail.found); });
      return { el, results, replace: () => { subject.read?.(el as never, second); el.src = to; } };
    }

    it(`${tag} jumps in the document that was set before the call`, async () => {
      const { el, replace, results } = await start();
      replace();
      expect(await el.scrollToAnchor(subject.there)).to.equal(true);
      expect(results).to.deep.equal([true]);
    });

    it(`${tag} does not jump in a document that was set after the call`, async () => {
      const { el, replace, results } = await start();
      const jump = el.scrollToAnchor(subject.there);
      replace();
      expect(await jump).to.equal(false);
      await aTimeout(300); // wait-reason: a jump that is still looking would try again and report a result
      expect(results).to.deep.equal([]);
    });
  }
});
