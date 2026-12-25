import {
  buildDoc, buildEmf, buildPpt, buildVsdx, buildWmf, concat, docPicture, emfRecord, emfText, longs, pptShape, visioCells, wmfRecord, words,
} from '../legacy-office-fixtures.js';
import { buildDib, emfStretch, metafileBlip } from '../metafile-fixtures.js';

const dataUrl = (type: string, bytes: Uint8Array): string =>
  `data:${type};base64,${btoa(Array.from(bytes, (byte) => String.fromCharCode(byte)).join(''))}`;

/** A small color ramp, blue first. */
const RAMP = buildDib({
  width: 16, height: 8, depth: 24,
  bits: Uint8Array.from({ length: 16 * 8 * 3 }, (_value, at) => {
    const pixel = Math.floor(at / 3);
    return [200 - (pixel % 16) * 8, 90 + Math.floor(pixel / 16) * 16, 40 + (pixel % 16) * 12][at % 3]!;
  }),
});

const brush = (handle: number, color: number): Uint8Array =>
  concat(emfRecord(39, longs(handle, 0, color, 0)), emfRecord(37, longs(handle)));
const font = concat(emfRecord(82, concat(longs(3, -7, 0, 0, 0, 400), new Uint8Array(72))), emfRecord(37, longs(3)));

/** Two shapes, a caption and a bitmap. */
const EMF = buildEmf([
  brush(1, 0xc08040), emfRecord(43, longs(4, 4, 34, 24)), brush(2, 0x40a0f0), emfRecord(42, longs(38, 4, 62, 24)),
  emfStretch(RAMP, [66, 4, 30, 20], [0, 0, 16, 8]), font, emfText('Shapes and a bitmap', 4, 32),
]);
const WMF = buildWmf([
  wmfRecord(0x02fc, 0, 0x8040, 0x00c0, 0), wmfRecord(0x012d, 0), wmfRecord(0x041b, 90, 95, 10, 5), wmfRecord(0x0418, 80, 195, 20, 105),
]);

export const emfExample = (): string => dataUrl('image/x-emf', EMF);
export const wmfExample = (): string => dataUrl('image/x-wmf', WMF);

export function visioExample(): string {
  const box = (id: number, x: number, text: string): string =>
    `<Shape ID="${id}">${visioCells({ PinX: x, PinY: 1, Width: 1.2, Height: 0.6, LocPinX: 0.6, LocPinY: 0.3, FillForegnd: '#dbeafe', LineColor: '#1d4ed8' })}`
    + '<Section N="Geometry" IX="0"><Row T="RelMoveTo" IX="1"><Cell N="X" V="0"/><Cell N="Y" V="0"/></Row>'
    + [[1, 0], [1, 1], [0, 1], [0, 0]].map(([left, top], index) =>
      `<Row T="RelLineTo" IX="${index + 2}"><Cell N="X" V="${left}"/><Cell N="Y" V="${top}"/></Row>`).join('')
    + `</Section><Text>${text}</Text></Shape>`;
  return dataUrl('application/vnd.ms-visio.drawing', new Uint8Array(buildVsdx({ pages: [{ shapes: box(1, 1, 'Draft') + box(2, 3, 'Review') }] })));
}

/** A Word document with a heading, formatted text, a list and a metafile picture. */
export function docExample(): ArrayBuffer {
  const property = (opcode: number, ...operand: number[]): Uint8Array => concat(words(opcode), operand);
  const title = 'Quarterly notes\r';
  return buildDoc({
    paragraphs: [
      { text: title, style: 1 }, { text: 'Bold text and a drawing: \x01\r' },
      { text: 'First point\r', properties: [...property(0x260a, 0), ...property(0x460b, 1, 0)] },
      { text: 'Second point\r', properties: [...property(0x260a, 0), ...property(0x460b, 1, 0)] },
    ],
    runs: [
      { length: title.length, properties: [] }, { length: 'Bold'.length, properties: [...property(0x0835, 1)] },
      { length: ' text and a drawing: '.length, properties: [] },
      { length: 1, properties: [...concat(property(0x0855, 1), property(0x6a03, 0, 0, 0, 0))] },
    ],
    data: docPicture(undefined, metafileBlip(0xf01a, EMF)),
  });
}

/** Two slides: a title with bullets, and a metafile picture. */
export const pptExample = (): ArrayBuffer => buildPpt({
  pictures: [metafileBlip(0xf01a, EMF)],
  slides: [
    {
      outline: [{ type: 0, text: 'Status' }, { type: 1, text: 'Design finished\rReview next week' }],
      shapes: [pptShape([288, 173, 5_472, 893], { outline: 0 }), pptShape([288, 1_008, 5_472, 4_000], { outline: 1 })],
    },
    {
      outline: [{ type: 0, text: 'Drawing' }],
      shapes: [pptShape([288, 173, 5_472, 893], { outline: 0 }), pptShape([1_152, 1_440, 4_608, 3_168], { picture: 1 })],
    },
  ],
});
