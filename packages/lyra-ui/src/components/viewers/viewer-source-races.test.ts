import { expect, fixture, waitUntil } from '@open-wc/testing';
import { html, unsafeStatic } from 'lit/static-html.js';
import { strToU8, zipSync } from 'fflate';
import '../lr-archive-viewer.js';
import '../lr-calendar-viewer.js';
import '../lr-contact-viewer.js';
import '../lr-csv-viewer.js';
import '../lr-dataset-viewer.js';
import '../lr-docx-viewer.js';
import '../lr-email-viewer.js';
import '../lr-html-viewer.js';
import '../lr-notebook-viewer.js';
import '../lr-openapi-viewer.js';
import '../lr-pptx-viewer.js';
import '../lr-spreadsheet-viewer.js';
import '../lr-svg-viewer.js';
import '../lr-xml-viewer.js';
import { buildCfbf, encodeUtf16Le } from '../../../test/cfbf-fixture.js';
import { BUFFER as DOCX } from '../../../test/docx-viewer-fixtures.js';
import { docExample, emfExample, pptExample, visioExample, wmfExample } from '../../../test/fixtures/legacy-office-examples.js';
import { buildDoc, buildPpt, pptShape } from '../../../test/legacy-office-fixtures.js';
import { fakeModule } from '../../../test/pptx-viewer-fixtures.js';
import { buffer as xlsx } from '../../../test/spreadsheet-viewer-fixtures.js';

/** `null` is a file the server does not have. */
type Body = string | ArrayBuffer | null;
interface SourceViewer extends HTMLElement {
  src: string;
  updateComplete: Promise<boolean>;
  search?(query: string): Promise<number>;
}
interface Race {
  readonly tag: string;
  /** File name and content that lose, then the ones that win. */
  readonly older: readonly [string, Body];
  readonly newer: readonly [string, Body];
  /** Search while the older file loads, so that its end replays the search. */
  readonly search?: boolean;
  readonly prepare?: (viewer: SourceViewer) => void;
}

const bytes = (url: string): ArrayBuffer => Uint8Array.from(atob(url.slice(url.indexOf(',') + 1)), (character) => character.charCodeAt(0)).buffer;
const message = (subject: string): ArrayBuffer => buildCfbf([
  { name: '__substg1.0_0037001F', type: 2, data: encodeUtf16Le(subject) },
  { name: '__substg1.0_1000001F', type: 2, data: encodeUtf16Le('Body') },
]);
const eml = (subject: string): string => `From: a@example.test\r\nTo: b@example.test\r\nSubject: ${subject}\r\n\r\nBody\r\n`;
const event = (summary: string): string => ['BEGIN:VCALENDAR', 'VERSION:2.0', 'BEGIN:VEVENT', `UID:${summary}`, 'DTSTART:20240115T100000Z', `SUMMARY:${summary}`, 'END:VEVENT', 'END:VCALENDAR'].join('\r\n');
const contact = (name: string): string => `BEGIN:VCARD\r\nVERSION:4.0\r\nFN:${name}\r\nEND:VCARD\r\n`;
const notebook = (text: string): string => JSON.stringify({ nbformat: 4, nbformat_minor: 5, metadata: {}, cells: [{ cell_type: 'markdown', metadata: {}, source: [text] }] });
const api = (title: string): string => JSON.stringify({ openapi: '3.1.0', info: { title, version: '1' }, paths: { '/a': { get: { summary: title } } } });
const archive = (name: string): ArrayBuffer => zipSync({ [name]: strToU8('x') }).slice().buffer;
const drawing: readonly [string, Body] = ['newer.svg', '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 9 9"><text>Newer</text></svg>'];
const letter: readonly [string, Body] = ['newer.doc', buildDoc({ paragraphs: [{ text: 'Newer\r' }] })];
const deck: readonly [string, Body] = ['newer.ppt', buildPpt({ slides: [{ outline: [{ type: 0, text: 'Newer' }], shapes: [pptShape([288, 173, 5_472, 893], { outline: 0 })] }] })];
const METAFILE_DECK = zipSync({
  'ppt/slides/slide1.xml': strToU8('<p:sld xmlns:p="p"/>'),
  'ppt/slides/_rels/slide1.xml.rels': strToU8('<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships"><Relationship Id="r1" Target="../media/a.emf"/></Relationships>'),
  'ppt/media/a.emf': new Uint8Array(bytes(emfExample())),
}).slice().buffer;

const races: readonly Race[] = [
  { tag: 'lr-docx-viewer', older: ['older.doc', docExample()], newer: letter },
  { tag: 'lr-docx-viewer', older: ['older.docx', DOCX], newer: letter },
  { tag: 'lr-pptx-viewer', older: ['older.ppt', pptExample()], newer: deck },
  { tag: 'lr-pptx-viewer', older: ['older', pptExample()], newer: deck },
  {
    tag: 'lr-pptx-viewer', older: ['older.PPT', METAFILE_DECK], newer: deck,
    prepare: (viewer) => { Object.assign(viewer, { loadRenderer: () => Promise.resolve(fakeModule().module) }); },
  },
  {
    tag: 'lr-pptx-viewer', older: ['older.pptx', METAFILE_DECK], newer: deck,
    prepare: (viewer) => { Object.assign(viewer, { loadRenderer: () => Promise.resolve(fakeModule().module) }); },
  },
  { tag: 'lr-svg-viewer', older: ['older.emf', bytes(emfExample())], newer: drawing },
  { tag: 'lr-svg-viewer', older: ['older', bytes(wmfExample())], newer: drawing },
  { tag: 'lr-svg-viewer', older: ['older.vsdx', bytes(visioExample())], newer: drawing },
  { tag: 'lr-email-viewer', older: ['older.msg', message('Older')], newer: ['newer.eml', eml('Newer')] },
  { tag: 'lr-email-viewer', older: ['older', message('Older')], newer: ['newer.eml', eml('Newer')] },
  { tag: 'lr-email-viewer', older: ['older.eml', eml('Older')], newer: ['newer.eml', eml('Newer')] },
  { tag: 'lr-csv-viewer', older: ['older.csv', 'a,b\nOlder,1\n'], newer: ['newer.csv', 'a,b\nNewer,1\n'], search: true },
  { tag: 'lr-dataset-viewer', older: ['older.csv', 'a,b\nOlder,1\n'], newer: ['newer.csv', 'a,b\nNewer,1\n'], search: true },
  { tag: 'lr-dataset-viewer', older: ['older.parquet', strToU8('PAR1damagedPAR1').slice().buffer], newer: ['newer.csv', 'a,b\nNewer,1\n'] },
  { tag: 'lr-spreadsheet-viewer', older: ['older.xlsx', xlsx({ One: [['Older']] })], newer: ['newer.xlsx', xlsx({ One: [['Newer']] })], search: true },
  { tag: 'lr-archive-viewer', older: ['older.zip', archive('Older.txt')], newer: ['newer.zip', archive('Newer.txt')], search: true },
  { tag: 'lr-html-viewer', older: ['older.html', '<p>Older</p>'], newer: ['newer.html', '<p>Newer</p>'] },
  { tag: 'lr-calendar-viewer', older: ['older.ics', event('Older')], newer: ['newer.ics', event('Newer')] },
  { tag: 'lr-contact-viewer', older: ['older.vcf', contact('Older')], newer: ['newer.vcf', contact('Newer')] },
  { tag: 'lr-xml-viewer', older: ['older.xml', '<a>Older</a>'], newer: ['newer.xml', '<a>Newer</a>'], search: true },
  { tag: 'lr-notebook-viewer', older: ['older.ipynb', notebook('Older')], newer: ['newer.ipynb', notebook('Newer')], search: true },
  { tag: 'lr-openapi-viewer', older: ['older.json', api('Older')], newer: ['newer.json', api('Newer')] },
  { tag: 'lr-html-viewer', older: ['gone.html', null], newer: ['newer.html', '<p>Newer</p>'] },
  { tag: 'lr-svg-viewer', older: ['gone.svg', null], newer: drawing },
  { tag: 'lr-calendar-viewer', older: ['gone.ics', null], newer: ['newer.ics', event('Newer')] },
  { tag: 'lr-contact-viewer', older: ['gone.vcf', null], newer: ['newer.vcf', contact('Newer')] },
];

/** The text of a tree with everything its shadow roots render. */
function shownText(node: Node): string {
  if (node.nodeType === Node.TEXT_NODE) return node.nodeValue ?? '';
  if (node instanceof HTMLStyleElement) return '';
  const inside = node instanceof Element && node.shadowRoot ? [...node.shadowRoot.childNodes] : [];
  return [...inside, ...node.childNodes].map(shownText).join('');
}

const response = (body: Body): Response => ({
  ok: body !== null, status: body === null ? 404 : 200, statusText: '', headers: new Headers(),
  arrayBuffer: () => Promise.resolve(typeof body === 'string' ? strToU8(body).slice().buffer : body!.slice(0)),
  text: () => Promise.resolve(body as string),
}) as Response;

describe('a newer source wins at every point of an older load', () => {
  let files: Map<string, Body>;
  let native: typeof window.fetch;
  beforeEach(() => {
    files = new Map();
    native = window.fetch;
    window.fetch = ((input: RequestInfo | URL) => Promise.resolve(response(files.get(String(input).split('/').at(-1)!)!))) as typeof window.fetch;
  });
  afterEach(() => { window.fetch = native; });

  for (const { tag, older, newer, search, prepare } of races) {
    it(`<${tag}> with ${older[0]}`, async function () {
      this.timeout(20_000);
      files.set(...older);
      files.set(...newer);
      const viewer = await fixture<SourceViewer>(html`<${unsafeStatic(tag)}></${unsafeStatic(tag)}>`);
      prepare?.(viewer);
      let errors = 0;
      viewer.addEventListener('lr-render-error', () => { errors += 1; });
      const shown = async (label: string): Promise<void> => {
        await waitUntil(() => shownText(viewer).includes('Newer'), label, { timeout: 5_000, interval: 5 });
      };
      viewer.src = `https://example.test/${newer[0]}`;
      await shown('first load, with its optional readers');
      // Microtasks first, then whole tasks for a reader that decodes pictures.
      for (let step = 0; step < 48; step += 1) {
        viewer.src = `https://example.test/${older[0]}`;
        await viewer.updateComplete;
        if (search) void viewer.search!('Older');
        for (let turn = 0; turn < Math.min(step, 40); turn += 1) await Promise.resolve();
        for (let turn = 40; turn < step; turn += 1) await new Promise((resolve) => { setTimeout(resolve); });
        const before = errors;
        viewer.src = `https://example.test/${newer[0]}`;
        await viewer.updateComplete;
        await shown(`newer file after step ${step}`);
        await viewer.updateComplete;
        expect(shownText(viewer), `step ${step}`).not.to.include('Older');
        expect(errors, `errors after step ${step}`).to.equal(before);
      }
    });
  }
});
