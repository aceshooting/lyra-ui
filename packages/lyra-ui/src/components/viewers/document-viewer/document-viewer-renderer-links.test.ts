import { expect, fixture, html, oneEvent, waitUntil } from '@open-wc/testing';
import JSZip from 'jszip';
// The test server sends this library as hundreds of single files; loading them is not part of a test's time.
import '@aiden0z/pptx-renderer';
import * as XLSX from 'xlsx';
import { buildZip } from '../../../../test/archive-viewer-fixtures.js';
import { buildCfbf, encodeUtf16Le } from '../../../../test/cfbf-fixture.js';
import { buildDoc, buildEmf, buildPpt, buildVsdx, buildWmf, emfText, pptShape, visioCells, wmfRecord } from '../../../../test/legacy-office-fixtures.js';
import { wav } from '../../../../test/wav-fixture.js';
import '../../../all.js';
import type { LyraDocumentViewer } from '../../lr-document-viewer.js';
import { __setEpubJsForTesting } from '../ebook-viewer/ebook-loader.js';
import { MODEL_MIME_FORMATS } from '../model-viewer/model-viewer-source.js';
import './document-viewer-kinds.js';
import { createDocumentRendererRegistry, getDefaultDocumentRendererRegistry } from './registry.js';

const URL_TEXT = 'https://links.example.test/target';
const LINK = `<a href="${URL_TEXT}">Linked text</a>`;
const LINKS = `<p>${LINK}</p><svg xmlns="http://www.w3.org/2000/svg" xmlns:xlink="http://www.w3.org/1999/xlink" width="90" height="30"><a href="${URL_TEXT}"><text y="20">New form</text></a><a xlink:href="${URL_TEXT}"><text y="9">Old form</text></a></svg>
  <map name="m"><area shape="rect" coords="0,0,9,9" href="${URL_TEXT}" alt="Area" /></map><img usemap="#m" width="9" height="9" alt="" src="data:image/gif;base64,R0lGODlhAQABAAAAACwAAAAAAQABAAA=" />`;
const OFFICE = 'http://schemas.openxmlformats.org';
const RELATIONS = `${OFFICE}/officeDocument/2006/relationships`;
const relations = (...entries: [id: string, kind: string, target: string][]): string =>
  `<Relationships xmlns="${OFFICE}/package/2006/relationships">${entries.map(([id, kind, target]) =>
    `<Relationship Id="${id}" Type="${RELATIONS}/${kind}" Target="${target}"${kind === 'hyperlink' ? ' TargetMode="External"' : ''}/>`).join('')}</Relationships>`;
const contentTypes = (parts: Record<string, string>): string =>
  `<Types xmlns="${OFFICE}/package/2006/content-types"><Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/><Default Extension="xml" ContentType="application/xml"/>${
    Object.entries(parts).map(([name, type]) => `<Override PartName="${name}" ContentType="application/vnd.openxmlformats-officedocument.${type}+xml"/>`).join('')}</Types>`;

const docx = (): Promise<ArrayBuffer> => buildZip({
  '[Content_Types].xml': contentTypes({ '/word/document.xml': 'wordprocessingml.document.main' }),
  '_rels/.rels': relations(['r1', 'officeDocument', 'word/document.xml']),
  'word/_rels/document.xml.rels': relations(['link', 'hyperlink', URL_TEXT]),
  'word/document.xml': `<w:document xmlns:w="${OFFICE}/wordprocessingml/2006/main" xmlns:r="${RELATIONS}"><w:body><w:p><w:hyperlink r:id="link"><w:r><w:t>Linked text</w:t></w:r></w:hyperlink></w:p></w:body></w:document>`,
}, false);

const pptx = (): Promise<ArrayBuffer> => buildZip({
  '[Content_Types].xml': contentTypes({ '/ppt/presentation.xml': 'presentationml.presentation.main', '/ppt/slides/slide1.xml': 'presentationml.slide' }),
  '_rels/.rels': relations(['r1', 'officeDocument', 'ppt/presentation.xml']),
  'ppt/presentation.xml': `<p:presentation xmlns:p="${OFFICE}/presentationml/2006/main" xmlns:r="${RELATIONS}"><p:sldIdLst><p:sldId id="256" r:id="s1"/></p:sldIdLst><p:sldSz cx="9144000" cy="6858000"/></p:presentation>`,
  'ppt/_rels/presentation.xml.rels': relations(['s1', 'slide', 'slides/slide1.xml']),
  'ppt/slides/_rels/slide1.xml.rels': relations(['link', 'hyperlink', URL_TEXT]),
  'ppt/slides/slide1.xml': `<p:sld xmlns:p="${OFFICE}/presentationml/2006/main" xmlns:a="${OFFICE}/drawingml/2006/main" xmlns:r="${RELATIONS}"><p:cSld><p:spTree><p:nvGrpSpPr><p:cNvPr id="1" name=""/><p:cNvGrpSpPr/><p:nvPr/></p:nvGrpSpPr><p:grpSpPr/><p:sp><p:nvSpPr><p:cNvPr id="2" name="Text"/><p:cNvSpPr/><p:nvPr/></p:nvSpPr><p:spPr><a:xfrm><a:off x="914400" y="914400"/><a:ext cx="5000000" cy="914400"/></a:xfrm><a:prstGeom prst="rect"><a:avLst/></a:prstGeom></p:spPr><p:txBody><a:bodyPr/><a:lstStyle/><a:p><a:r><a:rPr sz="1800"><a:hlinkClick r:id="link"/></a:rPr><a:t>Linked text</a:t></a:r></a:p></p:txBody></p:sp></p:spTree></p:cSld></p:sld>`,
}, false);

const epub = (): Promise<ArrayBuffer> => buildZip({
  mimetype: 'application/epub+zip',
  'META-INF/container.xml': '<?xml version="1.0"?><container version="1.0" xmlns="urn:oasis:names:tc:opendocument:xmlns:container"><rootfiles><rootfile full-path="content.opf" media-type="application/oebps-package+xml"/></rootfiles></container>',
  'content.opf': '<?xml version="1.0"?><package xmlns="http://www.idpf.org/2007/opf" version="3.0" unique-identifier="id"><metadata xmlns:dc="http://purl.org/dc/elements/1.1/"><dc:identifier id="id">links</dc:identifier><dc:title>Links</dc:title><dc:language>en</dc:language></metadata><manifest><item id="c" href="c.xhtml" media-type="application/xhtml+xml"/><item id="nav" href="nav.xhtml" media-type="application/xhtml+xml" properties="nav"/></manifest><spine><itemref idref="c"/></spine></package>',
  'nav.xhtml': '<?xml version="1.0"?><html xmlns="http://www.w3.org/1999/xhtml" xmlns:epub="http://www.idpf.org/2007/ops"><head><title>Contents</title></head><body><nav epub:type="toc"><ol><li><a href="c.xhtml">Chapter</a></li></ol></nav></body></html>',
  'c.xhtml': `<?xml version="1.0"?><html xmlns="http://www.w3.org/1999/xhtml"><head><title>Chapter</title></head><body>${LINKS}</body></html>`,
}, false);

function pdf(): string {
  const text = 'BT /F1 18 Tf 20 100 Td (Linked text) Tj ET';
  const objects = [
    '<< /Type /Catalog /Pages 2 0 R >>',
    '<< /Type /Pages /Kids [3 0 R] /Count 1 >>',
    '<< /Type /Page /Parent 2 0 R /MediaBox [0 0 200 200] /Contents 4 0 R /Resources << /Font << /F1 5 0 R >> >> /Annots [6 0 R] >>',
    `<< /Length ${text.length} >>\nstream\n${text}\nendstream`,
    '<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica >>',
    `<< /Type /Annot /Subtype /Link /Rect [20 90 180 120] /Border [0 0 0] /A << /S /URI /URI (${URL_TEXT}) >> >>`,
  ];
  let source = '%PDF-1.4\n';
  const offsets = objects.map((object, index) => {
    const offset = source.length;
    source += `${index + 1} 0 obj\n${object}\nendobj\n`;
    return `${String(offset).padStart(10, '0')} 00000 n \n`;
  });
  return `${source}xref\n0 7\n0000000000 65535 f \n${offsets.join('')}trailer\n<< /Size 7 /Root 1 0 R >>\nstartxref\n${source.length}\n%%EOF\n`;
}

function workbook(bookType: XLSX.BookType): ArrayBuffer {
  const book = XLSX.utils.book_new();
  const sheet = XLSX.utils.aoa_to_sheet([['Linked text', URL_TEXT]]);
  (sheet['A1'] as XLSX.CellObject).l = { Target: URL_TEXT };
  XLSX.utils.book_append_sheet(book, sheet, 'Sheet1');
  return XLSX.write(book, { type: 'array', bookType }) as ArrayBuffer;
}

const eml = ['From: a@example.test', 'To: b@example.test', 'Subject: Links', 'MIME-Version: 1.0', 'Content-Type: text/html; charset=utf-8', '',
  LINKS].join('\r\n');
const notebook = JSON.stringify({ nbformat: 4, nbformat_minor: 5, metadata: {}, cells: [
  { cell_type: 'markdown', metadata: {}, source: `[Linked text](${URL_TEXT}) ${URL_TEXT}` },
  { cell_type: 'code', metadata: {}, source: '', execution_count: 1, outputs: [{ output_type: 'display_data', metadata: {}, data: { 'text/html': LINKS } }] },
] });
const geojson = JSON.stringify({ type: 'FeatureCollection', features: [
  { type: 'Feature', properties: { name: 'Linked text', website: URL_TEXT, html: LINK }, geometry: { type: 'Point', coordinates: [6, 49] } },
] });
const svg = `<svg xmlns="http://www.w3.org/2000/svg" xmlns:xlink="http://www.w3.org/1999/xlink" viewBox="0 0 90 30"><a xlink:href="${URL_TEXT}"><text y="20">Linked text</text></a></svg>`;
const glb = (): Uint8Array<ArrayBuffer> => {
  const json = new TextEncoder().encode('{"asset":{"version":"2.0"},"scenes":[{}],"scene":0}'.padEnd(52));
  const bytes = new Uint8Array(20 + json.length);
  new Uint32Array(bytes.buffer, 0, 5).set([0x46546c67, 2, bytes.length, json.length, 0x4e4f534a]);
  bytes.set(json, 20);
  return bytes;
};
const PNG = Uint8Array.from(atob('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNk+M9QDwADhgGAWjR9awAAAABJRU5ErkJggg=='), char => char.charCodeAt(0));

type Content = BlobPart | Promise<BlobPart>;
interface Sample {
  readonly types: readonly string[];
  readonly name: string;
  readonly content: () => Content;
  /** What the finished renderer shows, as a selector; without one, the words of the link. */
  readonly ready?: string;
  /** The link forms on the page: with "event" each one reports every activation, with "off" none does. */
  readonly links?: { readonly event: readonly string[]; readonly off: readonly string[] };
}
const WORD = 'application/vnd.openxmlformats-officedocument.wordprocessingml.document';
const SLIDES = 'application/vnd.openxmlformats-officedocument.presentationml.presentation';

/** One document with links for every MIME type that a built-in viewer registers. */
const samples: readonly Sample[] = [
  { types: ['text/html'], name: 'a.html', content: () => LINKS, links: { event: ['a', 'svg a', 'svg a'], off: [] } },
  { types: [WORD], name: 'a.docx', content: docx, links: { event: ['a'], off: [] } },
  { types: ['application/msword'], name: 'a.doc', content: () => buildDoc({ paragraphs: [{ text: `Linked text ${URL_TEXT}\r` }] }) },
  { types: [SLIDES], name: 'a.pptx', content: pptx, links: { event: ['a'], off: ['a inert'] } },
  { types: ['application/vnd.ms-powerpoint'], name: 'a.ppt',
    content: () => buildPpt({ slides: [{ shapes: [pptShape([288, 173, 5472, 893], { text: { type: 0, text: `Linked text ${URL_TEXT}` } })] }] }) },
  { types: ['application/pdf'], name: 'a.pdf', content: pdf, links: { event: ['button'], off: [] } },
  { types: ['application/epub+zip'], name: 'a.epub', content: epub, links: { event: ['a', 'svg a', 'svg a', 'area'], off: ['a inert', 'svg a inert', 'svg a inert', 'area inert'] } },
  { types: ['message/rfc822'], name: 'a.eml', content: () => eml, links: { event: ['a', 'svg a', 'svg a'], off: [] } },
  { types: ['application/vnd.ms-outlook'], name: 'a.msg', links: { event: ['a'], off: [] }, content: () => buildCfbf([
    { name: '__substg1.0_0037001F', type: 2, data: encodeUtf16Le('Links') }, { name: '__substg1.0_10130102', type: 2, data: new TextEncoder().encode(LINK) },
  ]) },
  { types: ['application/x-ipynb+json'], name: 'a.ipynb', content: () => notebook, links: { event: ['a', 'a', 'a', 'svg a', 'svg a'], off: ['a inert', 'a inert', 'a inert', 'svg a inert', 'svg a inert'] } },
  { types: ['text/calendar'], name: 'a.ics',
    content: () => `BEGIN:VCALENDAR\r\nVERSION:2.0\r\nBEGIN:VEVENT\r\nUID:1\r\nDTSTART:20260101T100000Z\r\nSUMMARY:Linked text\r\nURL:${URL_TEXT}\r\nLOCATION:${URL_TEXT}\r\nDESCRIPTION:${LINK}\r\nEND:VEVENT\r\nEND:VCALENDAR\r\n` },
  { types: ['text/vcard'], name: 'a.vcf',
    content: () => `BEGIN:VCARD\r\nVERSION:3.0\r\nFN:Linked text\r\nURL:${URL_TEXT}\r\nEMAIL:a@example.test\r\nTEL:+3520000\r\nNOTE:${LINK}\r\nEND:VCARD\r\n` },
  { types: ['text/csv'], name: 'a.csv', content: () => `Name,Url\nLinked text,${URL_TEXT}\n` },
  { types: ['lyra:dataset', 'application/vnd.apache.parquet'], name: 'a.tsv', content: () => `Name\tUrl\nLinked text\t${URL_TEXT}\n` },
  { types: ['application/xml', 'text/xml'], name: 'a.xml',
    content: () => `<doc xmlns:xlink="http://www.w3.org/1999/xlink"><a href="${URL_TEXT}" xlink:href="${URL_TEXT}">Linked text</a></doc>` },
  { types: ['application/zip', 'application/x-zip-compressed'], name: 'a.zip', content: () => buildZip({ 'Linked text.html': LINK }, false) },
  { types: ['application/geo+json'], name: 'a.geojson', content: () => geojson },
  { types: ['image/svg+xml'], name: 'a.svg', content: () => svg },
  { types: ['image/emf', 'image/x-emf', 'application/emf', 'application/x-emf'], name: 'a.emf', content: () => buildEmf([emfText('Linked text', 4, 32)]).slice() },
  { types: ['image/wmf', 'image/x-wmf', 'application/x-msmetafile'], name: 'a.wmf', ready: '[part="svg"] svg', content: () => buildWmf([wmfRecord(0x0418, 80, 195, 20, 105)]).slice() },
  { types: ['application/vnd.ms-visio.drawing', 'application/vnd.ms-visio.drawing.main+xml', 'application/vnd.ms-visio.drawing.macroenabled.main+xml'], name: 'a.vsdx',
    content: () => buildVsdx({ pages: [{ shapes: `<Shape ID="1">${visioCells({ PinX: 1, PinY: 1, Width: 1, Height: 1 })}<Section N="Hyperlink"><Row N="Row_1"><Cell N="Address" V="${URL_TEXT}"/></Row></Section><Text>Linked text</Text></Shape>` }] }) },
  { types: ['image/png', 'image/jpeg', 'image/webp', 'image/gif', 'image/avif', 'image/bmp'], name: 'a.png', ready: '[part="image"]', content: () => PNG },
  { types: ['application/vnd.openxmlformats-officedocument.spreadsheetml.sheet', 'application/vnd.ms-excel', 'application/vnd.ms-excel.sheet.macroenabled.12',
    'application/vnd.ms-excel.sheet.binary.macroenabled.12', 'application/vnd.oasis.opendocument.spreadsheet'], name: 'a.xlsx', content: () => workbook('xlsx') },
  { types: ['audio/mpeg', 'audio/mp4', 'audio/wav', 'audio/ogg', 'audio/webm', 'audio/flac', 'audio/aac', 'video/mp4', 'video/webm', 'video/ogg', 'video/quicktime'], name: 'a.wav', ready: '[part="media"]', content: () => wav(0.1) },
  { types: ['lyra:model', ...Object.keys(MODEL_MIME_FORMATS)], name: 'a.glb', ready: '[part="viewport"][aria-busy="false"]', content: glb },
];
/** Types without a registered viewer, which the built-in preview shows. */
const previews: readonly Sample[] = [
  { types: ['text/markdown'], name: 'a.md', content: () => `[Linked text](${URL_TEXT}) ${LINK}` },
  { types: ['text/plain'], name: 'a.txt', content: () => `Linked text ${URL_TEXT}` },
  { types: ['application/json'], name: 'a.json', content: () => JSON.stringify({ title: 'Linked text', url: URL_TEXT }) },
  { types: ['application/x-unknown'], name: 'a.bin', ready: 'lr-document-preview', content: () => URL_TEXT },
];

/** Every element in the open shadow trees and frames below `root`. */
function* elementsIn(root: ParentNode): Generator<Element> {
  for (const element of root.querySelectorAll('*')) {
    yield element;
    if (element.shadowRoot) yield* elementsIn(element.shadowRoot);
    const frame = element.localName === 'iframe' ? (element as HTMLIFrameElement).contentDocument : null;
    if (frame) yield* elementsIn(frame);
  }
}
const EVENT = { bubbles: true, composed: true, cancelable: true };
const isOffered = (element: Element): boolean => element.getAttribute('role') === 'link' || element.hasAttribute('data-href');
const isLink = (element: Element): boolean => ['a', 'area'].includes(element.localName) || isOffered(element);
/** The viewer's own download of the shown file, a `blob:` address, is no link of the document. */
const isTarget = (element: Element): boolean => isLink(element) && !element.getAttribute('href')?.startsWith('blob:');
const isPending = (element: Element): boolean => element.matches('[part="spinner"], [part="output-loading"], [aria-busy="true"]');
const formOf = (element: Element): string =>
  `${element.namespaceURI === 'http://www.w3.org/2000/svg' ? 'svg ' : ''}${element.localName}${isOffered(element) || element.hasAttribute('href') || element.hasAttribute('xlink:href') ? '' : ' inert'}`;
const isLive = (element: Element): boolean =>
  isLink(element) && /^https?:/i.test(element.getAttribute('href') ?? element.getAttribute('xlink:href') ?? '');

/** Each way to follow a link, as the event that the browser sends. */
const activations: Record<string, (link: Element) => Event> = {
  click: () => new MouseEvent('click', EVENT),
  'click with Ctrl': () => new MouseEvent('click', { ...EVENT, ctrlKey: true }),
  'click with Meta': () => new MouseEvent('click', { ...EVENT, metaKey: true }),
  'click with Shift': () => new MouseEvent('click', { ...EVENT, shiftKey: true }),
  'click with Alt': () => new MouseEvent('click', { ...EVENT, altKey: true }),
  'middle click': () => new MouseEvent('auxclick', { ...EVENT, button: 1 }),
  // The browser itself turns Enter on a button into a click.
  Enter: link => link.localName === 'button' ? new MouseEvent('click', EVENT) : new KeyboardEvent('keydown', { ...EVENT, key: 'Enter' }),
};

/** Follows `target` in each way; the names of those that the browser would still carry out itself. */
function follow(target: Element, opened: unknown[]): string[] {
  const view = target.ownerDocument.defaultView!;
  const { open } = view;
  view.open = ((href: unknown) => { opened.push(href); return null; }) as typeof view.open;
  try {
    return Object.entries(activations).filter(([, create]) => {
      let prevented: boolean | undefined;
      const event = create(target);
      const last = (): void => { prevented = event.defaultPrevented; event.preventDefault(); };
      view.addEventListener(event.type, last, { once: true });
      target.dispatchEvent(event);
      view.removeEventListener(event.type, last);
      // A listener that stops the event keeps it from `last`, but not from the browser.
      return !(prevented ?? event.defaultPrevented);
    }).map(([way]) => way);
  } finally {
    view.open = open;
  }
}
const WAYS = Object.keys(activations).length;

describe('links in every built-in renderer of lr-document-viewer', () => {
  before(async () => {
    // The browser build of epub.js; the test server does not bundle its module build.
    const page = window as unknown as { JSZip?: unknown; ePub?: Parameters<typeof __setEpubJsForTesting>[0] };
    page.JSZip = JSZip;
    const script = document.createElement('script');
    script.src = new URL('../../../../node_modules/epubjs/dist/epub.js', import.meta.url).href;
    const loaded = oneEvent(script, 'load');
    document.head.append(script);
    await loaded;
    script.remove();
    __setEpubJsForTesting(page.ePub);
    delete page.JSZip;
    delete page.ePub;
  });
  after(() => __setEpubJsForTesting(undefined));

  it('has a sample for every registered type', () => {
    const covered = new Set(samples.flatMap(sample => sample.types.map(type => type.toLowerCase())));
    expect([...getDefaultDocumentRendererRegistry().keys()].filter(type => !covered.has(type))).to.deep.equal([]);
  });

  for (const { types, name, content, ready, links: forms = { event: [], off: [] } } of [...samples, ...previews]) {
    for (const type of types) {
      it(`${type} follows links="event" and links="off"`, async function () {
        this.timeout(20_000);
        const src = URL.createObjectURL(new Blob([await content()]));
        const opened: unknown[] = [];
        const open = window.open;
        window.open = ((href: unknown) => { opened.push(href); return null; }) as typeof window.open;
        try {
          for (const links of ['event', 'off'] as const) {
            const activated: string[] = [];
            const viewer = await fixture<LyraDocumentViewer>(html`<lr-document-viewer inline .links=${links} name=${name} mime-type=${type} src=${src}
              worker-src=${new URL('../../../../node_modules/pdfjs-dist/build/pdf.worker.min.mjs', import.meta.url).href}
              @lr-link-activate=${(event: CustomEvent<{ href: string }>) => activated.push(event.detail.href)}></lr-document-viewer>`);
            const body = viewer.shadowRoot!.querySelector('[part="body"]')!;
            const shown = (): Element[] => [...elementsIn(body)];
            const targets = (): Element[] => shown().filter(isTarget);
            await waitUntil(() => {
              const elements = shown();
              return !elements.some(isPending) && elements.some(element => ready
                ? element.matches(ready) : element.childElementCount === 0 && element.textContent?.includes('Linked'));
            }, `${type} shown`, { timeout: 8_000 });
            await viewer.updateComplete;
            // Links of a PDF page follow the page; a wrong list is reported below.
            await waitUntil(() => targets().map(formOf).join() === forms[links].join(), '', { timeout: 3_000 }).catch(() => undefined);
            expect(targets().map(formOf), `forms with links="${links}"`).to.deep.equal(forms[links]);
            expect(shown().filter(isLive).map(formOf), `live addresses with links="${links}"`).to.deep.equal([]);
            for (const target of targets()) {
              activated.length = 0;
              const left = follow(target, opened);
              if (links === 'event') expect(left, `${formOf(target)} left to the browser`).to.deep.equal([]);
              expect(activated, `reports of ${formOf(target)} with links="${links}"`).to.deep.equal(links === 'event' ? Array(WAYS).fill(URL_TEXT) : []);
            }
            viewer.remove();
          }
          expect(opened).to.deep.equal([]);
        } finally {
          window.open = open;
          URL.revokeObjectURL(src);
        }
      });
    }
  }

  for (const [links, reports] of [['event', WAYS], ['off', 0]] as const) {
    it(`links="${links}" covers links that an own renderer draws in its shadow root, but not the download link`, async () => {
      const host = document.createElement('div');
      host.attachShadow({ mode: 'open' }).innerHTML = LINKS;
      const registry = createDocumentRendererRegistry([['text/x-own', { render: () => html`${host}` }]]);
      const src = URL.createObjectURL(new Blob(['text']));
      const activated: string[] = [];
      const opened: unknown[] = [];
      try {
        const viewer = await fixture<LyraDocumentViewer>(html`<lr-document-viewer inline .links=${links} name="a.own" mime-type="text/x-own" src=${src} .registry=${registry}
          @lr-link-activate=${(event: CustomEvent<{ href: string }>) => activated.push(event.detail.href)}></lr-document-viewer>`);
        await waitUntil(() => viewer.shadowRoot!.contains(host), 'shown');
        const found = [...host.shadowRoot!.querySelectorAll('a, area')].map(link => {
          activated.length = 0;
          return { form: formOf(link), left: follow(link, opened), reports: activated.filter(href => href === URL_TEXT).length };
        });
        expect(found).to.deep.equal(['a', 'svg a', 'svg a', 'area'].map(form => ({ form, left: [], reports })));
        activated.length = 0;
        expect(follow(viewer.shadowRoot!.querySelector('[part="download-link"]')!, opened)).to.deep.equal(Object.keys(activations));
        expect([activated, opened]).to.deep.equal([[], []]);
      } finally {
        URL.revokeObjectURL(src);
      }
    });
  }
});
