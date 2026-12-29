import { expect } from '@open-wc/testing';
import { buildEmf, buildWmf, emfRecord, emfText, longs, wmfRecord } from '../../../test/legacy-office-fixtures.js';
import { COLOR_DIB, emfStretch, metafileBlip, pngRows } from '../../../test/metafile-fixtures.js';
import { BinaryReader } from '../binary-reader.js';
import { officeRecordAt, pictureDataUrl, readFileBlock, shownPicture, type StoredPicture } from '../office-art.js';
import { MetafileBudget } from './metafile-budget.js';
import { drawStoredPictures } from './office-pictures.js';

const EMF = buildEmf([emfRecord(43, longs(0, 0, 50, 25)), emfText('a\uffff<b>', 5, 5), emfStretch(COLOR_DIB, [0, 0, 9, 9], [0, 0, 2, 2])]);
const WMF = buildWmf([wmfRecord(0x041b, 20, 30, 10, 5)]);
const live = (): boolean => false;
const stored = (entry: Uint8Array): StoredPicture => {
  const reader = new BinaryReader(entry);
  const picture = readFileBlock(reader, officeRecordAt(reader, 0), null);
  if (!picture || !('format' in picture)) throw new Error('not a stored picture');
  return picture;
};
const svgOf = (picture: StoredPicture): Document => {
  expect(picture.drawn?.mimeType).to.equal('image/svg+xml');
  return new DOMParser().parseFromString(new TextDecoder().decode(picture.drawn!.bytes), 'image/svg+xml');
};

it('draws compressed metafiles as stand-alone SVG files that fill their box', async () => {
  const pictures = [stored(metafileBlip(0xf01a, EMF)), stored(metafileBlip(0xf01b, WMF))];
  expect(pictures.map(shownPicture)).to.deep.equal([null, null]);
  await drawStoredPictures(pictures, document, live);
  const [emf, wmf] = pictures.map(svgOf);
  expect(emf!.documentElement.getAttribute('preserveAspectRatio')).to.equal('none');
  expect(emf!.querySelector('text')?.textContent).to.equal('a <b>');
  expect(await pngRows(emf!.querySelector('image')?.getAttribute('href'))).to.deep.equal(['ff0000 00ff00', '0000ff ffffff']);
  expect(wmf!.querySelectorAll('path').length).to.equal(1);
  expect(pictureDataUrl(shownPicture(pictures[0]!)!).startsWith('data:image/svg+xml;base64,')).to.equal(true);
});

it('loses only the damaged picture, and never inflates past the declared length', async () => {
  const short = stored(metafileBlip(0xf01a, EMF, EMF.length - 40));
  const long = stored(metafileBlip(0xf01a, EMF, EMF.length + 40));
  const plain: StoredPicture = { format: 'emf', bytes: EMF, size: 0, drawn: null };
  const garbage: StoredPicture = { format: 'emf', bytes: new Uint8Array(50), size: 5_000, drawn: null };
  const dib: StoredPicture = { format: 'dib', bytes: COLOR_DIB, size: 0, drawn: null };
  await drawStoredPictures([short, long, garbage, plain, dib], document, live);
  expect([short, long, garbage, plain, dib].map(({ drawn }) => drawn?.mimeType ?? null))
    .to.deep.equal([null, null, null, 'image/svg+xml', 'image/png']);
  const reader = new BinaryReader(metafileBlip(0xf01a, EMF, 0x7fffffff));
  expect(readFileBlock(reader, officeRecordAt(reader, 0), null), 'huge length').to.equal(null);
});

it('draws in a document without a window', async () => {
  const picture: StoredPicture = { format: 'emf', bytes: EMF, size: 0, drawn: null };
  await drawStoredPictures([picture], document.implementation.createHTMLDocument(''), live);
  expect(svgOf(picture).querySelector('text')?.textContent).to.equal('a <b>');
});

it('shares one budget between the pictures and stops when nobody waits', async () => {
  const pictures = (): StoredPicture[] => Array.from({ length: 3 }, () => ({ format: 'emf', bytes: EMF, size: 0, drawn: null }));
  const drawn = async (budget: MetafileBudget, stale = live): Promise<number> => {
    const list = pictures();
    await drawStoredPictures(list, document, stale, budget);
    return list.filter((picture) => picture.drawn).length;
  };
  const pixels = new MetafileBudget();
  pixels.pixels.spend(64 * 1024 * 1024 - 9);
  expect(await drawn(pixels), 'pixels').to.equal(2);
  const output = new MetafileBudget();
  output.output.spend(64 * 1024 * 1024 - 100);
  expect(await drawn(output), 'output').to.equal(0);
  expect(await drawn(new MetafileBudget(-1)), 'time').to.equal(0);
  expect(await drawn(new MetafileBudget(), () => true), 'stale').to.equal(0);
});

it('gives the page a turn between slow pictures', async () => {
  const pictures = Array.from({ length: 2 }, (): StoredPicture => ({ format: 'emf', bytes: EMF, size: 0, drawn: null }));
  const order: string[] = [];
  setTimeout(() => { order.push('page'); });
  await drawStoredPictures(pictures, document, () => {
    order.push('picture');
    const until = performance.now() + 40;
    while (performance.now() < until) { /* A slow picture. */ }
    return false;
  });
  expect(order).to.deep.equal(['picture', 'page', 'picture']);
  expect(pictures.every((picture) => picture.drawn)).to.equal(true);
});

it('avoids huge upfront allocations on untrusted inflated sizes and stops when stale during inflate', async () => {
  const forged: StoredPicture = { format: 'emf', bytes: new Uint8Array(50), size: 64 * 1024 * 1024, drawn: null };
  const multiSliceEmf = buildEmf(Array.from({ length: 1_200 }, (_, i) => emfRecord(43, longs(i % 40, 0, (i % 40) + 10, 10))));
  const large = stored(metafileBlip(0xf01a, multiSliceEmf));
  await drawStoredPictures([forged, large], document, live);
  expect(forged.drawn).to.equal(null);
  expect(large.drawn?.mimeType).to.equal('image/svg+xml');

  const cancelled = stored(metafileBlip(0xf01a, multiSliceEmf));
  let calls = 0;
  await drawStoredPictures([cancelled], document, () => {
    calls += 1;
    // Flip stale once inflate has started awaiting chunks.
    return calls >= 3;
  });
  expect(cancelled.drawn).to.equal(null);
});

it('serializes SVGs via the document realm XMLSerializer and isolates cross-realm errors per picture', async () => {
  const frame = document.createElement('iframe');
  document.body.append(frame);
  try {
    const foreignDoc = frame.contentDocument!;
    const foreignWin = frame.contentWindow as unknown as {
      XMLSerializer: typeof XMLSerializer;
      Error: ErrorConstructor;
    };
    const NativeSerializer = foreignWin.XMLSerializer;
    let calls = 0;
    foreignWin.XMLSerializer = class extends NativeSerializer {
      override serializeToString(root: Node): string {
        calls += 1;
        if (calls === 1) throw new foreignWin.Error('cross-realm serializer failure');
        return super.serializeToString(root);
      }
    };

    const first: StoredPicture = { format: 'emf', bytes: EMF, size: 0, drawn: null };
    const second: StoredPicture = { format: 'emf', bytes: EMF, size: 0, drawn: null };
    await drawStoredPictures([first, second], foreignDoc, live);
    expect(calls).to.equal(2);
    expect(first.drawn).to.equal(null);
    expect(second.drawn?.mimeType).to.equal('image/svg+xml');
  } finally {
    frame.remove();
  }
});
