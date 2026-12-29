import { expect, fixture, html, waitUntil } from '@open-wc/testing';
import '../../lr-pdf-viewer.js';
import type { PdfJsApi } from './pdf-loader.js';
import type { LyraPdfViewer } from '../../lr-pdf-viewer.js';

/** One 200 x 260 page with a single run of text away from the centre. */
function textPdf(pageEntries: string, tagged: boolean): Blob {
  const text = 'BT /F1 24 Tf 30 180 Td (HHHH) Tj ET';
  const content = tagged ? `/P << /MCID 0 >> BDC ${text} EMC` : text;
  const objects = [
    `<< /Type /Catalog /Pages 2 0 R${tagged ? ' /MarkInfo << /Marked true >> /StructTreeRoot 6 0 R' : ''} >>`,
    '<< /Type /Pages /Kids [3 0 R] /Count 1 >>',
    `<< /Type /Page /Parent 2 0 R /MediaBox [0 0 200 260] /Resources << /Font << /F1 4 0 R >> >> /Contents 5 0 R /StructParents 0 ${pageEntries} >>`,
    '<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica >>',
    `<< /Length ${content.length} >>\nstream\n${content}\nendstream`,
    '<< /Type /StructTreeRoot /K 7 0 R /ParentTree << /Nums [0 [7 0 R]] >> >>',
    '<< /Type /StructElem /S /P /P 6 0 R /Pg 3 0 R /K 0 >>',
  ];
  let pdf = '%PDF-1.7\n';
  const offsets = objects.map((object, index) => {
    const offset = pdf.length;
    pdf += `${index + 1} 0 obj\n${object}\nendobj\n`;
    return `${String(offset).padStart(10, '0')} 00000 n \n`;
  });
  const start = pdf.length;
  pdf += `xref\n0 ${objects.length + 1}\n0000000000 65535 f \n${offsets.join('')}`;
  pdf += `trailer\n<< /Size ${objects.length + 1} /Root 1 0 R >>\nstartxref\n${start}\n%%EOF\n`;
  return new Blob([pdf], { type: 'application/pdf' });
}

type Box = Pick<DOMRect, 'left' | 'top' | 'right' | 'bottom'>;
const EDGES = ['left', 'top', 'right', 'bottom'] as const;

/** The painted glyphs in page coordinates of the browser window. */
function inkBox(canvas: HTMLCanvasElement): Box | undefined {
  const { width, height } = canvas;
  if (!width || !height) return undefined;
  const { data } = canvas.getContext('2d')!.getImageData(0, 0, width, height);
  let left = width, top = height, right = 0, bottom = 0;
  for (let y = 0; y < height; y++) {
    for (let x = 0; x < width; x++) {
      const at = (y * width + x) * 4;
      if (data[at + 3]! < 128 || data[at]! > 128) continue;
      left = Math.min(left, x); right = Math.max(right, x + 1);
      top = Math.min(top, y); bottom = Math.max(bottom, y + 1);
    }
  }
  if (!right) return undefined;
  const box = canvas.getBoundingClientRect();
  const scale = box.width / width;
  return { left: box.left + left * scale, top: box.top + top * scale, right: box.left + right * scale, bottom: box.top + bottom * scale };
}

/** Lets PDF.js report the tags of the page, which wrap their text in an element of their own. */
function withMarkedContent(viewer: LyraPdfViewer): void {
  const host = viewer as unknown as { loadLibrary: (...args: unknown[]) => Promise<PdfJsApi> };
  const load = host.loadLibrary.bind(viewer);
  host.loadLibrary = async (...args) => {
    const library = await load(...args);
    return {
      GlobalWorkerOptions: library.GlobalWorkerOptions,
      TextLayer: library.TextLayer!,
      getDocument: (options) => {
        const task = library.getDocument(options);
        void task.promise.then((pdf) => {
          const getPage = pdf.getPage.bind(pdf);
          pdf.getPage = async (number) => {
            const page = await getPage(number);
            const stream = page.streamTextContent!.bind(page) as (options: object) => unknown;
            page.streamTextContent = () => stream({ includeMarkedContent: true });
            return page;
          };
        });
        return task;
      },
    };
  };
}

describe('PDF text over its painted glyphs', () => {
  let url: string | undefined;
  afterEach(() => {
    if (url) URL.revokeObjectURL(url);
    url = undefined;
  });

  for (const [name, pageEntries, tagged, dir] of [
    ['a plain page', '', false, 'ltr'],
    ['a tagged page', '', true, 'ltr'],
    ['a page turned by 90 degrees', '/Rotate 90', false, 'ltr'],
    ['a page turned by 180 degrees', '/Rotate 180', false, 'ltr'],
    ['a page turned by 270 degrees', '/Rotate 270', false, 'ltr'],
    ['a turned page in a right-to-left viewer', '/Rotate 90', false, 'rtl'],
    ['a page with a larger unit', '/UserUnit 1.5', false, 'ltr'],
  ] as const) {
    it(`lies on the glyphs of ${name} and can be reached there`, async () => {
      url = URL.createObjectURL(textPdf(pageEntries, tagged));
      const viewer = await fixture<LyraPdfViewer>(html`<lr-pdf-viewer
        dir=${dir}
        style="inline-size: 600px"
        .workerSrc=${new URL('../../../../node_modules/pdfjs-dist/build/pdf.worker.min.mjs', import.meta.url).href}
      ></lr-pdf-viewer>`);
      if (tagged) withMarkedContent(viewer);
      viewer.src = url;
      const rows = () => viewer.shadowRoot!.querySelector('lr-virtual-list')?.shadowRoot;
      const find = <T extends Element>(part: string) => rows()?.querySelector<T>(`[part="${part}"]`) ?? undefined;
      let ink: Box | undefined;
      await waitUntil(() => {
        const canvas = find<HTMLCanvasElement>('page-canvas');
        ink = canvas && inkBox(canvas);
        return ink && find('text-span');
      }, 'the page is painted and has its text');

      const canvas = find('page-canvas')!.getBoundingClientRect();
      const layer = find<HTMLElement>('text-layer')!;
      const layerBox = layer.getBoundingClientRect();
      for (const edge of EDGES) expect(layerBox[edge], `layer ${edge}`).to.be.closeTo(canvas[edge], 1.5);

      const run = [...layer.querySelectorAll('span')].find((span) => span.textContent === 'HHHH' && !span.childElementCount)!;
      expect(run.parentElement!.classList.contains('markedContent'), 'inside the element of its tag').to.equal(tagged);
      const box = run.getBoundingClientRect();
      const unit = name.endsWith('unit') ? 1.5 : 1;
      // The run is as long as the text and as high as the font, so the glyphs fill all of its length
      // and most of its height.
      for (const edge of EDGES) expect(box[edge], `run ${edge}`).to.be.closeTo(ink![edge], 9 * unit);
      const [length, height] = pageEntries.includes('90') || pageEntries.includes('270') ? [box.height, box.width] : [box.width, box.height];
      expect(length, 'run length').to.be.closeTo(4 * 0.722 * 24 * unit, 2);
      expect(height, 'run height').to.be.closeTo(24 * unit, 2);
      const hit = rows()!.elementFromPoint((ink!.left + ink!.right) / 2, (ink!.top + ink!.bottom) / 2);
      expect(hit === run, 'the pointer reaches the text').to.equal(true);

      layer.style.setProperty('--min-font-size', '4');
      const enlarged = run.getBoundingClientRect();
      for (const edge of EDGES) expect(enlarged[edge], `${edge} with a minimum font size`).to.be.closeTo(box[edge], 1);
    });
  }

  for (const [rotation, width, height] of [[0, 200, 260], [90, 260, 200], [180, 200, 260], [270, 260, 200], [-90, 260, 200], [450, 260, 200]] as const) {
    it(`covers just the page when it is turned by ${rotation} degrees and has no text`, async () => {
      url = URL.createObjectURL(new Blob(['%PDF']));
      const viewer = await fixture<LyraPdfViewer>(html`<lr-pdf-viewer style="inline-size: 600px"></lr-pdf-viewer>`);
      const page = {
        getViewport: ({ scale = 1 }: { scale?: number } = {}) => ({ width: width * scale, height: height * scale, scale, rotation }),
        render: () => ({ promise: Promise.resolve(), cancel() {} }),
        getTextContent: () => Promise.resolve({ items: [] }),
      };
      (viewer as unknown as { loadLibrary: () => Promise<unknown> }).loadLibrary = () => Promise.resolve({
        getDocument: () => ({ promise: Promise.resolve({ numPages: 1, getPage: () => Promise.resolve(page) }) }),
        GlobalWorkerOptions: { workerSrc: '' },
      });
      viewer.src = url;
      const box = (part: string) => viewer.shadowRoot!.querySelector('lr-virtual-list')?.shadowRoot
        ?.querySelector(`[part="${part}"]`)?.getBoundingClientRect();
      await waitUntil(() => Math.abs((box('page-canvas')?.width ?? 0) - width) < 1 && box('text-layer')?.width, 'the page has its size');
      const canvas = box('page-canvas')!, layer = box('text-layer')!;
      for (const edge of EDGES) expect(layer[edge], `layer ${edge}`).to.be.closeTo(canvas[edge], 1);
    });
  }
});
