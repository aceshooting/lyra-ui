import { aTimeout, expect, fixture, html, waitUntil } from '@open-wc/testing';
import { BUFFER, useLibrary } from '../../../test/docx-viewer-fixtures.js';
import { fakeBookWithFeatures, response as bookResponse } from '../../../test/ebook-viewer-fixtures.js';
import { fakeDocumentWithText, installFakeLoader } from '../../../test/pdf-viewer-fixtures.js';
import { fakeModule, zipWithDeclaredSize } from '../../../test/pptx-viewer-fixtures.js';
import { buffer } from '../../../test/spreadsheet-viewer-fixtures.js';
import { wav } from '../../../test/wav-fixture.js';
import '../lr-archive-viewer.js';
import '../lr-av-player.js';
import '../lr-calendar-viewer.js';
import '../lr-contact-viewer.js';
import '../lr-csv-viewer.js';
import '../lr-dataset-viewer.js';
import '../lr-docx-viewer.js';
import '../lr-ebook-viewer.js';
import '../lr-email-viewer.js';
import '../lr-geojson-viewer.js';
import '../lr-html-viewer.js';
import '../lr-image-viewer.js';
import '../lr-notebook-viewer.js';
import '../lr-pdf-viewer.js';
import '../lr-pptx-viewer.js';
import '../lr-spreadsheet-viewer.js';
import '../lr-svg-viewer.js';
import '../lr-xml-viewer.js';
import type { LyraTabularSource } from '../../data-sources.js';
import type { LyraAnchorTarget } from '../../internal/anchor-target.js';
import type { LyraAnchor } from '../../internal/document-anchors.js';
import { assembleZip, zipEntry } from './archive-viewer/fixtures/zip-builder.js';
import { __setEpubJsForTesting } from './ebook-viewer/ebook-loader.js';

interface Viewer extends LyraAnchorTarget, HTMLElement {
  readonly updateComplete: Promise<boolean>;
  src: string;
  search?(query: string): Promise<number>;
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
  /** The texts themselves are in the document, where a jump and a search find them. */
  prose?: true;
}

const there: LyraAnchor = { kind: 'text-quote', quote: 'there' };
const region: LyraAnchor = { kind: 'region', rect: { x: 10, y: 10, width: 20, height: 20 } };
const cell: LyraAnchor = { kind: 'cell-range', range: 'A4' };
const paragraphs = (texts: string[]): string => texts.map((text) => `<p>${text}</p>`).join('');
const subjects: Record<string, Subject> = {
  'lr-pdf-viewer': { there, file: () => new ArrayBuffer(8), read: (el, texts) => { installFakeLoader(el, fakeDocumentWithText(texts) as never); } },
  'lr-pptx-viewer': {
    there: { kind: 'page', page: 3 }, file: () => zipWithDeclaredSize(),
    read: (el: { loadRenderer: unknown }, texts) => { el.loadRenderer = async () => fakeModule(texts.length).module; },
  },
  'lr-docx-viewer': {
    there, prose: true, file: () => BUFFER, shown: '[part="content"]',
    read: (el, texts) => {
      useLibrary(el, {
        mammoth: { convertToHtml: async () => ({ value: paragraphs(texts), messages: [] }) }, DOMPurify: { sanitize: (value: string) => value },
      });
    },
  },
  'lr-email-viewer': { there, prose: true, file: (texts) => ['Subject: Hello', 'Content-Type: text/html; charset=utf-8', '', paragraphs(texts), ''].join('\r\n') },
  'lr-html-viewer': { there, prose: true, file: paragraphs },
  'lr-contact-viewer': { there, prose: true, file: (texts) => texts.map((text) => `BEGIN:VCARD\r\nVERSION:4.0\r\nFN:${text}\r\nEND:VCARD\r\n`).join('') },
  'lr-calendar-viewer': {
    there, prose: true,
    file: (texts) => ['BEGIN:VCALENDAR', 'VERSION:2.0', ...texts.flatMap((text) => ['BEGIN:VEVENT', `UID:${text}`, 'DTSTART:20260714T140000Z', `SUMMARY:${text}`, 'END:VEVENT']), 'END:VCALENDAR', ''].join('\r\n'),
  },
  'lr-svg-viewer': {
    there: region, properties: { highlights: [{ id: 'there', anchor: region }] },
    file: (texts) => `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 90 90">${texts.map((text) => `<text>${text}</text>`).join('')}</svg>`,
  },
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
    there: region,
    file: (texts) => new Blob([`<svg xmlns="http://www.w3.org/2000/svg" width="${texts.length * 10}" height="10"></svg>`], { type: 'image/svg+xml' }),
  },
  'lr-csv-viewer': { there: cell, file: (texts) => ['name', ...texts].join('\n') },
  'lr-dataset-viewer': { there: cell, file: (texts) => ['name,size', ...texts.map((text) => `${text},1`)].join('\n') },
  'lr-spreadsheet-viewer': { there: cell, file: (texts) => buffer({ Sheet1: [['name'], ...texts.map((text) => [text])] }) },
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
    async function start(former = ['alpha']): Promise<{ el: Viewer; replace(): void; restore(): void; results: boolean[] }> {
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
      const [from, to] = [await add(former), await add(second)];
      const el = document.createElement(tag) as Viewer;
      Object.assign(el, subject.properties);
      (await fixture(html`<div style="inline-size: 400px"></div>`)).append(el);
      let loaded = false;
      el.addEventListener('lr-load', () => { loaded = true; });
      subject.read?.(el as never, former);
      el.src = from;
      await waitUntil(() => (subject.shown ? el.shadowRoot!.querySelector(subject.shown) : loaded), 'the first document', { timeout: 5000 });
      await el.updateComplete;
      const results: boolean[] = [];
      el.addEventListener('lr-anchor-result', (event) => { results.push((event as CustomEvent<{ found: boolean }>).detail.found); });
      return { el, results, replace: () => { subject.read?.(el as never, second); el.src = to; }, restore: () => { el.src = from; } };
    }

    for (const drawn of [false, true]) {
      it(`${tag} jumps in the document that was set before the call${drawn ? ' and its update' : ''}`, async () => {
        const { el, replace, results } = await start();
        replace();
        if (drawn) await el.updateComplete;
        expect(await el.scrollToAnchor(subject.there)).to.equal(true);
        expect(results).to.deep.equal([true]);
      });
    }

    for (const drawn of [false, true]) {
      for (const document of ['former', 'new']) {
        it(`${tag} keeps a jump for the ${document} document when it is asked ${drawn ? 'after' : 'before'} an update without one`, async () => {
          const { el, replace, restore, results } = await start(['alpha', 'beta', 'there']);
          el.src = '';
          if (drawn) await el.updateComplete;
          const jump = el.scrollToAnchor(subject.there);
          if (drawn) await aTimeout(20); // wait-reason: the jump has tried once, without a document
          if (document === 'new') replace();
          else restore();
          expect(await jump).to.equal(true);
          expect(results).to.deep.equal([true]);
        });
      }
    }

    it(`${tag} does not jump in a document that was set after the call`, async () => {
      const { el, replace, results } = await start();
      const jump = el.scrollToAnchor(subject.there);
      replace();
      expect(await jump).to.equal(false);
      await aTimeout(300); // wait-reason: a jump that is still looking would try again and report a result
      expect(results).to.deep.equal([]);
    });

    it(`${tag} does not jump in the former document when that comes back after the call`, async () => {
      const { el, replace, restore, results } = await start(['alpha', 'beta', 'there']);
      replace();
      const jump = el.scrollToAnchor(subject.there);
      restore();
      expect(await jump).to.equal(false);
      await aTimeout(300); // wait-reason: a jump that is still looking would try again and report a result
      expect(results).to.deep.equal([]);
    });

    it(`${tag} applies its anchor to a document that was set after a call`, async () => {
      const { el, replace, results } = await start();
      el.anchor = { ...subject.there };
      const jump = el.scrollToAnchor(subject.there);
      replace();
      expect(await jump).to.equal(false);
      await waitUntil(() => results.length > 0, 'the anchor', { timeout: 5000 });
      expect(results).to.deep.equal([true]);
    });

    for (const limit of subject.there === cell ? ['maxRows', 'maxColumns', 'maxBytes'] : []) {
      it(`${tag} keeps a jump in the same file when ${limit} changes`, async () => {
        const { el, results } = await start(['alpha', 'beta', 'there']);
        const jump = el.scrollToAnchor(subject.there);
        Object.assign(el, { [limit]: 50_000 });
        expect(await jump).to.equal(true);
        expect(results).to.deep.equal([true]);
      });
    }

    if (!subject.prose) continue;
    it(`${tag} does not jump to the same text in the document that was replaced before the call`, async () => {
      const { el, replace, results } = await start();
      replace();
      expect(await el.scrollToAnchor({ kind: 'text-quote', quote: 'alpha' })).to.equal(true);
      expect(el.shadowRoot!.textContent).to.include('beta');
      expect(results).to.deep.equal([true]);
    });

    it(`${tag} does not search the document that was replaced before the call`, async () => {
      const { el, replace } = await start(['gone']);
      const counts: number[] = [];
      el.addEventListener('lr-search-change', (event) => { counts.push((event as CustomEvent<{ matchCount: number }>).detail.matchCount); });
      replace();
      expect(await el.search!('gone')).to.equal(0);
      expect(counts.filter((count) => count > 0)).to.deep.equal([]);
    });
  }

  const events = (title: string): object => ({ events: [{ title, start: '2026-07-14' }] });
  const feature = (text: string): object => ({ data: { type: 'Feature', geometry: { type: 'Point', coordinates: [1, 2] }, properties: { text } } });
  async function show(tag: string, properties: object): Promise<{ el: Viewer; results: boolean[] }> {
    const el = Object.assign(document.createElement(tag) as Viewer, subjects[tag]!.properties, properties);
    (await fixture(html`<div></div>`)).append(el);
    await el.updateComplete;
    await aTimeout(50); // wait-reason: the first document is shown, or refused
    const results: boolean[] = [];
    el.addEventListener('lr-anchor-result', (event) => { results.push((event as CustomEvent<{ found: boolean }>).detail.found); });
    return { el, results };
  }

  for (const [tag, former, next, ignored] of [
    ['lr-calendar-viewer', events('alpha'), events('there'), { src: 'https://example.test/other' }],
    ['lr-geojson-viewer', feature('alpha'), feature('there'), { src: 'https://example.test/other' }],
    ['lr-av-player', { src: URL.createObjectURL(wav(1)) }, { src: URL.createObjectURL(wav(3)) }, { mimeType: 'video/mp4' }],
  ] as const) {
    it(`${tag} keeps a jump when a property is set that the document does not use`, async () => {
      const { el, results } = await show(tag, former);
      Object.assign(el, next);
      const jump = el.scrollToAnchor(subjects[tag]!.there);
      Object.assign(el, ignored);
      expect(await jump).to.equal(true);
      expect(results).to.deep.equal([true]);
    });
  }

  it('lr-image-viewer ends a jump when its anchor is set and cleared around it before another image', async () => {
    const image = (width: number): string => URL.createObjectURL(new Blob([`<svg xmlns="http://www.w3.org/2000/svg" width="${width}" height="10"></svg>`], { type: 'image/svg+xml' }));
    const { el, results } = await show('lr-image-viewer', { src: image(10) });
    el.anchor = 'first';
    const old = el.scrollToAnchor('missing');
    el.anchor = null;
    el.src = image(20);
    expect(await old).to.equal(false);
    await aTimeout(300); // wait-reason: a jump that is still looking would try again and report a result
    expect(results).to.deep.equal([]);
  });

  const names = ['alpha', 'beta', 'there', 'end'];
  const source = (): LyraTabularSource => ({
    revision: 1, rowCount: names.length, columnCount: 1, columnAt: () => ({ key: 'name', label: 'name' }), cellAt: (row) => names[row]!,
  });
  const grid = (): string[][] => [['name'], ...names.map((name) => [name])];
  for (const [tag, input, make] of [
    ['lr-csv-viewer', 'rows', grid],
    ['lr-csv-viewer', 'dataSource', source],
    ['lr-dataset-viewer', 'table', () => ({ fields: ['name'], rows: names.map((name) => ({ name })) })],
    ['lr-dataset-viewer', 'dataSource', source],
    ['lr-spreadsheet-viewer', 'workbook', () => ({ sheets: [{ name: 'One', rows: grid() }] })],
    ['lr-spreadsheet-viewer', 'dataSource', () => ({ revision: 1, sheets: [{ key: 'one', name: 'One', data: source() }] })],
  ] as const) {
    it(`${tag} makes a jump that was asked before the first ${input}`, async () => {
      const { el, results } = await show(tag, {});
      const jump = el.scrollToAnchor(cell);
      Object.assign(el, { [input]: make() });
      expect(await jump).to.equal(true);
      expect(results).to.deep.equal([true]);
    });

    it(`${tag} does not jump in another ${input} that was set after the call`, async () => {
      const { el, results } = await show(tag, { [input]: make() });
      const jump = el.scrollToAnchor(cell);
      Object.assign(el, { [input]: make() });
      expect(await jump).to.equal(false);
      await aTimeout(300); // wait-reason: a jump that is still looking would try again and report a result
      expect(results).to.deep.equal([]);
    });

    if (input !== 'dataSource') it(`${tag} keeps a jump in ${input} that a limit refused until the limit is raised`, async () => {
      const { el, results } = await show(tag, { maxRows: 1, [input]: make() });
      expect(el.shadowRoot!.querySelector('[role="table"]') === null, 'refused').to.equal(true);
      const jump = el.scrollToAnchor(cell);
      Object.assign(el, { maxRows: 50 });
      expect(await jump).to.equal(true);
      expect(results).to.deep.equal([true]);
    });

    for (const setting of [{ maxRows: 50 }, { maxColumns: 5 }, { maxBytes: 50_000 }, { lang: 'en-GB' }, ...(tag === 'lr-csv-viewer' ? [{ withoutHeaderRow: true }] : []), ...(input === 'dataSource' ? [] : [{ dataSource: undefined }])]) {
      it(`${tag} keeps a jump in the same ${input} when ${Object.keys(setting)[0]} changes`, async () => {
        const { el, results } = await show(tag, { [input]: make() });
        const jump = el.scrollToAnchor(cell);
        Object.assign(el, setting);
        expect(await jump).to.equal(true);
        expect(results).to.deep.equal([true]);
      });
    }
  }

  it('lr-csv-viewer jumps to the same row when the header setting changes on the way', async () => {
    for (const turns of [0, 1, 2, 3, 4]) {
      const { el } = await show('lr-csv-viewer', { rows: grid() });
      const jump = el.scrollToAnchor(cell);
      for (let turn = 0; turn < turns; turn++) await el.updateComplete;
      Object.assign(el, { withoutHeaderRow: true });
      expect(await jump).to.equal(true);
      expect(el.shadowRoot!.querySelector<HTMLElement & { activeItemId: unknown }>('lr-virtual-list')!.activeItemId, `after ${turns} updates`).to.equal(3);
    }
  });

  for (const setting of [{ lang: 'en-GB' }, { maxColumns: 5 }]) {
    it(`lr-spreadsheet-viewer keeps the open sheet and a jump in it when ${Object.keys(setting)[0]} changes`, async () => {
      let answer!: () => void;
      const answered = new Promise<void>((resolve) => { answer = resolve; });
      const asked: string[] = [];
      const sheet = (key: string): object => ({ key, name: key, data: {
        revision: 1, rowCount: 600, columnCount: 1, columnAt: () => ({ key: 'name', label: 'name' }),
        readCells: async ({ row, rowCount }: { row: number; rowCount: number }) => {
          asked.push(`${key}${row > 300 ? ' below' : ''}`);
          if (row > 300) await answered; // the source reads two blocks at a time
          return Array.from({ length: rowCount }, (_, index) => [`${key} ${row + index}`]);
        },
      } });
      const { el, results } = await show('lr-spreadsheet-viewer', { dataSource: { revision: 1, sheets: [sheet('First'), sheet('Second')] } });
      const tabs = el.shadowRoot!.querySelector<HTMLElement & { show(name: string): void; active: string }>('lr-tab-group')!;
      tabs.show('source-1');
      await waitUntil(() => asked.includes('Second'));
      const jump = el.scrollToAnchor({ kind: 'cell-range', range: 'A500' });
      await waitUntil(() => asked.includes('Second below'));
      Object.assign(el, setting);
      await el.updateComplete;
      answer();
      expect(await jump).to.equal(true);
      expect(results).to.deep.equal([true]);
      expect(tabs.active).to.equal('source-1');
      expect(el.shadowRoot!.querySelector('lr-virtual-list')!.shadowRoot!.textContent).to.include('Second 498');
    });
  }

  const xml = '<a><b/><b/><b/></a>';
  const notebook = JSON.stringify({ nbformat: 4, nbformat_minor: 5, metadata: {}, cells: [{ cell_type: 'raw', id: 'there', metadata: {}, source: 'there' }] });
  const address = (text: string): string => URL.createObjectURL(new Blob([text]));
  const [xmlAddress, notebookAddress] = [address(xml), address(notebook)];
  for (const [tag, name, former, next] of [
    ['lr-geojson-viewer', 'data', { data: { type: Number.NaN } }, feature('there')],
    ['lr-xml-viewer', 'empty text', { xml: '' }, { xml }],
    ['lr-xml-viewer', 'text that equals the address', { src: xmlAddress, xml: xmlAddress }, { xml: undefined }],
    ['lr-notebook-viewer', 'empty text', { notebook: '' }, { notebook }],
    ['lr-notebook-viewer', 'text that equals the address', { src: notebookAddress, notebook: notebookAddress }, { notebook: undefined }],
  ] as const) {
    it(`${tag} does not make a jump in the next document that was asked of refused ${name}`, async () => {
      const { el, results } = await show(tag, former);
      const jump = el.scrollToAnchor(subjects[tag]!.there);
      Object.assign(el, next);
      expect(await jump).to.equal(false);
      await aTimeout(300); // wait-reason: a jump that is still looking would try again and report a result
      expect(results).to.deep.equal([]);
    });
  }
});
