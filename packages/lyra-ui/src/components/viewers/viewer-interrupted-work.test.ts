import { expect, fixture, waitUntil } from '@open-wc/testing';
import { html, unsafeStatic } from 'lit/static-html.js';
import '../lr-csv-viewer.js';
import '../lr-dataset-viewer.js';
import '../lr-docx-viewer.js';
import '../lr-html-viewer.js';
import '../lr-notebook-viewer.js';
import '../lr-pdf-viewer.js';
import '../lr-pptx-viewer.js';
import '../lr-spreadsheet-viewer.js';
import '../lr-svg-viewer.js';
import '../lr-xml-viewer.js';
import type { LyraAnchor, LyraHighlight } from '../../internal/document-anchors.js';
import { buildDoc, buildPpt, pptShape } from '../../../test/legacy-office-fixtures.js';
import { fakeDocumentWithText, installFakeLoader } from '../../../test/pdf-viewer-fixtures.js';
import { buffer as xlsx } from '../../../test/spreadsheet-viewer-fixtures.js';

interface WorkingViewer extends HTMLElement {
  src: string;
  highlights: readonly LyraHighlight[];
  updateComplete: Promise<boolean>;
  search(query: string): Promise<number>;
  searchNext(): Promise<boolean>;
  scrollToAnchor(anchor: LyraAnchor): Promise<boolean>;
}
type File = (text: string) => string | ArrayBuffer;
interface Work {
  readonly tag: string;
  readonly name: string;
  readonly file: File;
  readonly anchor: LyraAnchor;
  readonly prepare?: (viewer: WorkingViewer) => void;
  /** Text a newer search finds once. */
  readonly unique?: string;
  readonly steps?: number;
}

const rows = (text: string): string[] => Array.from({ length: 30 }, (_, index) => `${text} ${index}`);
const quote = (text: string): LyraAnchor => ({ kind: 'text-quote', quote: text });
const work: readonly Work[] = [
  { tag: 'lr-csv-viewer', name: 'a.csv', file: (text) => `a,b\n${rows(text).map((row) => `${row},x`).join('\n')}`, anchor: { kind: 'cell-range', range: 'B20' } },
  { tag: 'lr-dataset-viewer', name: 'a.csv', file: (text) => `a,b\n${rows(text).map((row) => `${row},x`).join('\n')}`, anchor: { kind: 'cell-range', range: 'B20' } },
  { tag: 'lr-spreadsheet-viewer', name: 'a.xlsx', file: (text) => xlsx({ One: rows(text).map((row) => [row, 'x']) }), anchor: { kind: 'cell-range', range: 'B20' } },
  { tag: 'lr-xml-viewer', name: 'a.xml', file: (text) => `<a>${rows(text).map((row) => `<b>${row}</b>`).join('')}</a>`, anchor: { kind: 'node-path', path: [19] } },
  { tag: 'lr-xml-viewer', name: 'large.xml', file: (text) => `<a>${Array.from({ length: 1_200 }, (_, index) => `<b>${text} ${index}</b>`).join('')}</a>`, anchor: { kind: 'node-path', path: [900] }, unique: 'Older 1199' },
  { tag: 'lr-html-viewer', name: 'a.html', file: (text) => rows(text).map((row) => `<p>${row}</p>`).join(''), anchor: quote('Older 19') },
  { tag: 'lr-docx-viewer', name: 'a.doc', file: (text) => buildDoc({ paragraphs: rows(text).slice(0, 20).map((row) => ({ text: `${row}\r` })) }), anchor: quote('Older 19') },
  {
    tag: 'lr-pptx-viewer', name: 'a.ppt', anchor: quote('Older 1 19'), unique: 'Older 1 18',
    file: (text) => buildPpt({ slides: rows(`${text} 1`).slice(0, 20).map((row) => ({ outline: [{ type: 0, text: row }], shapes: [pptShape([288, 173, 5_472, 893], { outline: 0 })] })) }),
  },
  {
    tag: 'lr-notebook-viewer', name: 'a.ipynb', anchor: { kind: 'node-path', path: [19] },
    file: (text) => JSON.stringify({ nbformat: 4, nbformat_minor: 5, metadata: {}, cells: rows(text).map((row) => ({ cell_type: 'markdown', metadata: {}, source: [row] })) }),
  },
  {
    tag: 'lr-svg-viewer', name: 'a.svg', anchor: { kind: 'region', rect: { x: 1, y: 1, width: 5, height: 5 } },
    file: (text) => `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 9 9"><text>${text} 1</text></svg>`,
    prepare: (viewer) => { viewer.highlights = [{ id: 'one', anchor: { kind: 'region', rect: { x: 1, y: 1, width: 5, height: 5 } } }]; },
  },
  { tag: 'lr-pdf-viewer', name: 'a.pdf', file: (text) => text, anchor: quote('Older 19'), steps: 8 },
  { tag: 'lr-pdf-viewer', name: 'region.pdf', file: (text) => text, anchor: { kind: 'region', page: 19, rect: { x: 1, y: 1, width: 5, height: 5 } }, steps: 8 },
];

function shownText(node: Node): string {
  if (node.nodeType === Node.TEXT_NODE) return node.nodeValue ?? '';
  if (node instanceof HTMLStyleElement) return '';
  const inside = node instanceof Element && node.shadowRoot ? [...node.shadowRoot.childNodes] : [];
  return [...inside, ...node.childNodes].map(shownText).join('');
}

describe('a jump or a search that a newer request overtakes', () => {
  let native: typeof window.fetch;
  let file: File;
  beforeEach(() => {
    native = window.fetch;
    window.fetch = ((input: RequestInfo | URL) => {
      const body = file(String(input).includes('newer') ? 'Newer' : 'Older');
      return Promise.resolve(new Response(typeof body === 'string' ? body : body.slice(0)));
    }) as typeof window.fetch;
  });
  afterEach(() => { window.fetch = native; });

  for (const item of work) {
    const { tag, name, anchor, steps = 24, unique = 'Older 18' } = item;
    it(`<${tag}> with ${name}`, async function () {
      this.timeout(30_000);
      file = item.file;
      const viewer = await fixture<WorkingViewer>(html`<${unsafeStatic(tag)} style="display: block; block-size: 300px"></${unsafeStatic(tag)}>`);
      let errors = 0;
      viewer.addEventListener('lr-render-error', () => { errors += 1; });
      const open = async (version: 'Older' | 'Newer'): Promise<void> => {
        if (tag === 'lr-pdf-viewer') installFakeLoader(viewer as never, fakeDocumentWithText(rows(version)) as never);
        viewer.src = `https://example.test/${version.toLowerCase()}/${name}`;
        await viewer.updateComplete;
        // Text can show while the viewer is still opening, when it does not search yet.
        const ready = (): boolean => viewer.shadowRoot!.querySelector('[part="base"][aria-busy="true"]') === null;
        await waitUntil(() => ready() && shownText(viewer).includes(`${version} `), `${version} shown`, { timeout: 8_000, interval: 5 });
        item.prepare?.(viewer);
        await viewer.updateComplete;
      };
      const searches = typeof viewer.search === 'function';
      const jumps = [
        () => viewer.scrollToAnchor(anchor),
        ...(searches ? [() => viewer.search('Older 1'), async () => { await viewer.search('Older'); return viewer.searchNext(); }] : []),
      ];
      for (const [index, start] of jumps.entries()) {
        for (let step = 0; step < steps; step += 1) {
          await open('Older');
          const running = start();
          for (let turn = 0; turn < step; turn += 1) await Promise.resolve();
          // A newer search or jump first, then a newer document.
          if (step % 2 === 1 && searches) {
            const count = await viewer.search(unique);
            // Stepping on from the older search moves within the newer one, so only the others report.
            if (tag !== 'lr-svg-viewer' && index < 2) expect(count, `request ${index}, step ${step}`).to.equal(1);
          }
          await open('Newer');
          await running;
          await viewer.updateComplete;
          expect(shownText(viewer), `request ${index}, step ${step}`).not.to.include('Older ');
        }
      }
      expect(errors).to.equal(0);
    });
  }
});
