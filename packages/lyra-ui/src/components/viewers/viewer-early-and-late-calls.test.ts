import { expect, fixture, waitUntil } from '@open-wc/testing';
import { html, unsafeStatic } from 'lit/static-html.js';
import { strToU8, zipSync } from 'fflate';
import '../lr-archive-viewer.js';
import '../lr-calendar-viewer.js';
import '../lr-contact-viewer.js';
import '../lr-csv-viewer.js';
import '../lr-dataset-viewer.js';
import '../lr-diagram-viewer.js';
import '../lr-document-preview.js';
import '../lr-document-viewer.js';
import '../lr-docx-viewer.js';
import '../lr-ebook-viewer.js';
import '../lr-email-viewer.js';
import '../lr-geojson-viewer.js';
import '../lr-html-viewer.js';
import '../lr-include.js';
import '../lr-notebook-viewer.js';
import '../lr-openapi-viewer.js';
import '../lr-pdf-viewer.js';
import '../lr-pptx-viewer.js';
import '../lr-spreadsheet-viewer.js';
import '../lr-svg-viewer.js';
import '../lr-xml-viewer.js';
import { fakeBookWithFeatures, response as epub } from '../../../test/ebook-viewer-fixtures.js';
import { buildDoc, buildPpt, pptShape } from '../../../test/legacy-office-fixtures.js';
import { fakeDocumentWithText, installFakeLoader } from '../../../test/pdf-viewer-fixtures.js';
import { __setEpubJsForTesting } from './ebook-viewer/ebook-loader.js';
import { buffer as xlsx } from '../../../test/spreadsheet-viewer-fixtures.js';

interface Viewer extends HTMLElement { src: string; updateComplete: Promise<boolean> }
interface Kind {
  readonly tag: string;
  readonly name: string;
  readonly body: () => string | ArrayBuffer;
  readonly prepare?: (viewer: Viewer) => void;
  /** Text that shows the file is open; `Word` when the file is shown as text. */
  readonly shown?: (viewer: Viewer) => boolean;
}

const rows = Array.from({ length: 30 }, (_, index) => `Word ${index}`);
const epubBody = (): Promise<ArrayBuffer> => epub().arrayBuffer();
let book: ArrayBuffer;
before(async () => { book = await epubBody(); });

const kinds: readonly Kind[] = [
  { tag: 'lr-archive-viewer', name: 'a.zip', body: () => zipSync({ 'Word 1.txt': strToU8('x'), 'Word 2.txt': strToU8('x') }).slice().buffer },
  { tag: 'lr-calendar-viewer', name: 'a.ics', body: () => ['BEGIN:VCALENDAR', 'VERSION:2.0', 'BEGIN:VEVENT', 'UID:1', 'DTSTART:20240115T100000Z', 'SUMMARY:Word 1', 'END:VEVENT', 'END:VCALENDAR'].join('\r\n') },
  { tag: 'lr-contact-viewer', name: 'a.vcf', body: () => 'BEGIN:VCARD\r\nVERSION:4.0\r\nFN:Word 1\r\nEND:VCARD\r\n' },
  { tag: 'lr-csv-viewer', name: 'a.csv', body: () => `a,b\n${rows.map((row) => `${row},x`).join('\n')}` },
  { tag: 'lr-dataset-viewer', name: 'a.csv', body: () => `a,b\n${rows.map((row) => `${row},x`).join('\n')}` },
  { tag: 'lr-docx-viewer', name: 'a.doc', body: () => buildDoc({ paragraphs: rows.slice(0, 20).map((row) => ({ text: `${row}\r` })) }) },
  {
    tag: 'lr-ebook-viewer', name: 'a.epub', body: () => book.slice(0),
    prepare: () => { __setEpubJsForTesting(fakeBookWithFeatures({ 'ch1.xhtml': 'Word 1' }).factory as never); },
    shown: (viewer) => viewer.shadowRoot!.querySelector('[part="next-button"]') !== null,
  },
  { tag: 'lr-email-viewer', name: 'a.eml', body: () => 'From: a@example.test\r\nTo: b@example.test\r\nSubject: Word 1\r\n\r\nWord 2\r\n' },
  { tag: 'lr-geojson-viewer', name: 'a.geojson', body: () => JSON.stringify({ type: 'Feature', geometry: { type: 'Point', coordinates: [1, 2] }, properties: { name: 'Word 1' } }) },
  { tag: 'lr-html-viewer', name: 'a.html', body: () => rows.map((row) => `<p>${row}</p>`).join('') },
  { tag: 'lr-include', name: 'a.html', body: () => rows.map((row) => `<p>${row}</p>`).join('') },
  { tag: 'lr-notebook-viewer', name: 'a.ipynb', body: () => JSON.stringify({ nbformat: 4, nbformat_minor: 5, metadata: {}, cells: rows.map((row) => ({ cell_type: 'markdown', metadata: {}, source: [row] })) }) },
  { tag: 'lr-openapi-viewer', name: 'a.json', body: () => JSON.stringify({ openapi: '3.1.0', info: { title: 'Word 1', version: '1' }, paths: { '/a': { get: { summary: 'Word 2' } } } }) },
  { tag: 'lr-pdf-viewer', name: 'a.pdf', body: () => 'pdf', prepare: (viewer) => { installFakeLoader(viewer as never, fakeDocumentWithText(rows) as never); } },
  { tag: 'lr-pptx-viewer', name: 'a.ppt', body: () => buildPpt({ slides: rows.slice(0, 8).map((row) => ({ outline: [{ type: 0, text: row }], shapes: [pptShape([288, 173, 5_472, 893], { outline: 0 })] })) }) },
  { tag: 'lr-spreadsheet-viewer', name: 'a.xlsx', body: () => xlsx({ One: rows.map((row) => [row, 'x']), Two: [['Word 1']] }) },
  { tag: 'lr-svg-viewer', name: 'a.svg', body: () => '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 9 9"><text>Word 1</text></svg>' },
  { tag: 'lr-xml-viewer', name: 'a.xml', body: () => `<a>${rows.map((row) => `<b>${row}</b>`).join('')}</a>` },
  { tag: 'lr-xml-viewer', name: 'large.xml', body: () => `<a>${Array.from({ length: 1_200 }, (_, index) => `<b>Word ${index}</b>`).join('')}</a>` },
];

const anchors = [
  { kind: 'text-quote', quote: 'Word 1' }, { kind: 'page', page: 2 }, { kind: 'fragment', id: 'none' }, { kind: 'cell-range', range: 'B2' },
  { kind: 'node-path', path: [1] }, { kind: 'region', page: 1, rect: { x: 1, y: 1, width: 5, height: 5 } }, { kind: 'cfi', cfi: 'epubcfi(/6/2!/4/2)' }, 'none',
] as const;
/** Every public command of the viewers, with ordinary arguments. */
const commands: readonly (readonly [name: string, ...values: unknown[]])[] = [
  ['search', 'Word 1'], ['searchNext'], ['searchPrevious'], ['clearSearch'], ...anchors.map((anchor) => ['scrollToAnchor', anchor] as const),
  ['goToPage', 2], ['nextPage'], ['previousPage'], ['getPageText', 1], ['getOutline'], ['getToc'], ['getHeadingTree'], ['zoomIn'], ['zoomOut'], ['undo'], ['redo'],
  ['deleteAnnotation', 'none'], ['goToSlide', 1], ['getSlideNotes', 0], ['reload'],
];
/** Starts each command; a page text that is not there is the only answer that may be a rejection. */
const callable = (viewer: Viewer): (() => Promise<unknown>)[] => commands
  .filter(([name]) => typeof (viewer as unknown as Record<string, unknown>)[name] === 'function')
  .map(([name, ...values]) => () => {
    const answer = Promise.resolve((viewer as unknown as Record<string, (...args: unknown[]) => unknown>)[name]!(...values));
    return name === 'getPageText' ? answer.catch(() => '') : answer;
  });

function shownText(node: Node): string {
  if (node.nodeType === Node.TEXT_NODE) return node.nodeValue ?? '';
  if (node instanceof HTMLStyleElement) return '';
  const inside = node instanceof Element && node.shadowRoot ? [...node.shadowRoot.childNodes] : [];
  return [...inside, ...node.childNodes].map(shownText).join('');
}

const moves: Readonly<Record<string, (viewer: Viewer) => void>> = {
  'taken out of the page': (viewer) => { viewer.remove(); },
  'moved to a document without a window': (viewer) => {
    const owner = document.implementation.createHTMLDocument('');
    owner.body.append(owner.adoptNode(viewer));
  },
};

describe('viewers used before they are ready and after they left the page', () => {
  let native: typeof window.fetch;
  let body: Kind['body'];
  beforeEach(() => {
    native = window.fetch;
    window.fetch = (() => Promise.resolve(new Response(body()))) as typeof window.fetch;
  });
  afterEach(() => { window.fetch = native; __setEpubJsForTesting(undefined); });

  for (const kind of kinds) {
    const { tag, name, prepare, shown = (viewer) => shownText(viewer).includes('Word') } = kind;
    const ready = (viewer: Viewer, label: string): Promise<void> => waitUntil(() => shown(viewer), label, { timeout: 2_000, interval: 5 });
    const open = async (): Promise<{ viewer: Viewer; home: HTMLElement; errors: () => number }> => {
      body = kind.body;
      const home = await fixture<HTMLElement>(html`<div><${unsafeStatic(tag)} style="display: block; block-size: 300px"></${unsafeStatic(tag)}></div>`);
      const viewer = home.firstElementChild as Viewer;
      let count = 0;
      viewer.addEventListener('lr-render-error', () => { count += 1; });
      prepare?.(viewer);
      viewer.src = `https://example.test/${name}`;
      return { viewer, home, errors: () => count };
    };

    it(`<${tag}> with ${name} answers before its first render`, async () => {
      body = kind.body;
      const viewer = document.createElement(tag) as Viewer;
      const answers: Promise<unknown>[] = [];
      const ask = (): void => { answers.push(...callable(viewer).map((call) => call())); };
      ask();
      document.body.append(viewer);
      try {
        ask();
        prepare?.(viewer);
        viewer.src = `https://example.test/${name}`;
        await ready(viewer, 'opens afterwards');
      } finally { viewer.remove(); }
      // Leaving the page ends a wait for an anchor the file does not have.
      for (const answer of await Promise.all(answers)) {
        expect(answer === true || (typeof answer === 'number' && answer > 0), String(answer)).to.equal(false);
      }
    });

    for (const [label, move] of Object.entries(moves)) {
      it(`<${tag}> with ${name} ${label}`, async function () {
        this.timeout(20_000);
        const { viewer, home, errors } = await open();
        await ready(viewer, 'opens');
        await viewer.updateComplete;
        // Commands in the task that moves it, then ones already running when it moves.
        const count = callable(viewer).length;
        const answers: Promise<unknown>[] = [];
        for (let index = 0; index < count; index += 1) {
          for (const turns of [0, 2]) {
            if (turns) answers.push(callable(viewer)[index]!());
            for (let turn = 0; turn < turns; turn += 1) await Promise.resolve();
            move(viewer);
            answers.push(callable(viewer)[index]!());
            await viewer.updateComplete;
            home.append(document.adoptNode(viewer));
            await viewer.updateComplete;
            await ready(viewer, `shows its file again after command ${index}, ${turns}`);
          }
        }
        await Promise.all(answers);
        // A document without a window cannot load anything, so a file asked for there is refused.
        if (label === 'taken out of the page') expect(errors()).to.equal(0);
      });

      it(`<${tag}> with ${name} ${label} while it loads`, async function () {
        this.timeout(20_000);
        const { viewer, home, errors } = await open();
        await ready(viewer, 'opens');
        for (let step = 0; step < 40; step += 3) {
          viewer.src = `https://example.test/${step}/${name}`;
          await viewer.updateComplete;
          for (let turn = 0; turn < Math.min(step, 32); turn += 1) await Promise.resolve();
          for (let turn = 32; turn < step; turn += 1) await new Promise((resolve) => { setTimeout(resolve); });
          move(viewer);
          await viewer.updateComplete;
          home.append(document.adoptNode(viewer));
          await viewer.updateComplete;
          await ready(viewer, `opens after step ${step}`);
        }
        if (label === 'taken out of the page') expect(errors()).to.equal(0);
      });
    }
  }
});
