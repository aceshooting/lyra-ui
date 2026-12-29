import { expect, fixture, html, oneEvent, waitUntil } from '@open-wc/testing';
import { strToU8, zipSync } from 'fflate';
import '../../lr-docx-viewer.js';
import type { LyraDocxViewer } from '../../lr-docx-viewer.js';
import { boundedDocxConversion } from './docx-conversion-limits.js';
import { loadDocxDeps, type MammothApi } from './docx-loader.js';

const OFFICE = 'http://schemas.openxmlformats.org';
const RELATIONS = `${OFFICE}/officeDocument/2006/relationships`;
const NOTE = 'Text of the note.';
const LONG = 'a'.repeat(100);
const LINK = `https://example.test/${LONG}`;
const PICTURE_BYTES = 9_000;
const relation = (id: string, kind: string, target: string, mode = ''): string => `<Relationship Id="${id}" Type="${RELATIONS}/${kind}" Target="${target}"${mode}/>`;
const relations = (...entries: string[]): string => `<Relationships xmlns="${OFFICE}/package/2006/relationships">${entries.join('')}</Relationships>`;

const picture = (description = ''): string => `<w:r><w:drawing><wp:inline xmlns:wp="${OFFICE}/drawingml/2006/wordprocessingDrawing"><wp:docPr id="1" name="p" descr="${description}"/><a:graphic xmlns:a="${OFFICE}/drawingml/2006/main"><a:graphicData><pic:pic xmlns:pic="${OFFICE}/drawingml/2006/picture"><pic:blipFill><a:blip r:embed="picture"/></pic:blipFill></pic:pic></a:graphicData></a:graphic></wp:inline></w:drawing></w:r>`;
// Text after a link, because the converter joins neighbouring links to one address.
const link = (target: string): string => `<w:hyperlink ${target}><w:r><w:t>Link</w:t></w:r></w:hyperlink><w:r><w:t>.</w:t></w:r>`;
const RUNS = {
  note: '<w:r><w:footnoteReference w:id="2"/></w:r>',
  link: link('r:id="link"'),
  'link inside the document': link(`w:anchor="${LONG}"`),
  'alternative text': picture(LONG),
  'paragraph style': '</w:p><w:p><w:pPr><w:pStyle w:val="S"/></w:pPr><w:r><w:t>Styled</w:t></w:r>',
  'text style': '<w:r><w:rPr><w:rStyle w:val="T"/></w:rPr><w:t>Styled</w:t></w:r>',
  picture: picture(),
};

/** A document that uses its one note, address, style or picture `count` times. */
function docx(kind: keyof typeof RUNS, count: number, pictureBytes = PICTURE_BYTES): ArrayBuffer {
  const root = `xmlns:w="${OFFICE}/wordprocessingml/2006/main" xmlns:r="${RELATIONS}"`;
  const parts: Record<string, string | Uint8Array> = {
    '[Content_Types].xml': `<Types xmlns="${OFFICE}/package/2006/content-types"><Default Extension="xml" ContentType="application/xml"/><Default Extension="png" ContentType="image/png"/></Types>`,
    '_rels/.rels': relations(relation('d', 'officeDocument', 'word/document.xml')),
    'word/_rels/document.xml.rels': relations(relation('n', 'footnotes', 'footnotes.xml'), relation('s', 'styles', 'styles.xml'), relation('link', 'hyperlink', LINK, ' TargetMode="External"'), relation('picture', 'image', 'media/p.png')),
    'word/document.xml': `<w:document ${root}><w:body><w:p><w:r><w:t>Body</w:t></w:r>${RUNS[kind].repeat(count)}</w:p></w:body></w:document>`,
    'word/footnotes.xml': `<w:footnotes ${root}><w:footnote w:id="2"><w:p><w:r><w:t>${NOTE}</w:t></w:r></w:p></w:footnote></w:footnotes>`,
    'word/styles.xml': `<w:styles ${root}><w:style w:type="paragraph" w:styleId="S"><w:name w:val="${LONG}"/></w:style><w:style w:type="character" w:styleId="T"><w:name w:val="${LONG}"/></w:style></w:styles>`,
    'word/media/p.png': new Uint8Array(pictureBytes),
  };
  return zipSync(Object.fromEntries(Object.entries(parts).map(([name, part]) => [name, typeof part === 'string' ? strToU8(part) : part]))).slice().buffer;
}

const TOO_LARGE = 'The converted DOCX document is too large.';
const NODES = 250_000;

/** Everything that the converter returns, as one text. */
async function convert(source: ArrayBuffer, limits: { expanded: number; nodes: number }): Promise<string> {
  const mammoth = (await loadDocxDeps()).mammoth!;
  const conversion = boundedDocxConversion(mammoth.images, limits);
  const { value, messages } = await mammoth.convertToHtml({ arrayBuffer: source }, conversion.options);
  conversion.assertWithinLimits();
  return `${value}${JSON.stringify(messages)}`;
}
const refusal = (source: ArrayBuffer, limits: { expanded: number; nodes: number }): Promise<string | undefined> =>
  convert(source, limits).then(() => undefined, (error: Error) => error.message);

/** The smallest text limit that lets the document through. */
async function neededBytes(source: ArrayBuffer): Promise<number> {
  const mammoth = (await loadDocxDeps()).mammoth!;
  let fits = (_expanded: number): boolean => false;
  const { options } = boundedDocxConversion(mammoth.images);
  await mammoth.convertToHtml({ arrayBuffer: source }, { ...options, transformDocument: (document) => {
    fits = (expanded) => {
      try { boundedDocxConversion(undefined, { expanded, nodes: NODES }).options.transformDocument(document); return true; } catch { return false; }
    };
    return document;
  } });
  let [low, high] = [0, 100_000];
  while (low < high) {
    const middle = (low + high) >> 1;
    if (fits(middle)) high = middle;
    else low = middle + 1;
  }
  return low;
}

describe('limits of a converted Word document', () => {
  for (const [kind, repeated] of [
    ['note', NOTE], ['link', LINK], ['link inside the document', LONG], ['alternative text', LONG], ['paragraph style', LONG], ['text style', LONG],
  ] as const) {
    it(`counts the text of every ${kind} at each place that uses it`, async () => {
      // Only the texts are of interest here, so the picture itself is left out of the measurement.
      const source = (count: number): ArrayBuffer => docx(kind, count, 1);
      const [two, three] = [await neededBytes(source(2)), await neededBytes(source(3))];
      expect(three - two).to.be.at.least(2 * repeated.length);
      expect(await convert(source(2), { expanded: two, nodes: NODES })).to.contain(repeated);
      expect(await refusal(source(3), { expanded: two, nodes: NODES })).to.equal(TOO_LARGE);
    });
  }

  it('counts the elements of a note and the bytes of a picture at every place that uses them', async () => {
    // The body has three elements; each reference adds two and the four of its note.
    for (const [kind, limits, shown] of [
      ['note', { expanded: 1_000_000, nodes: 3 + 2 * 6 }, NOTE],
      ['picture', { expanded: 2 * PICTURE_BYTES, nodes: NODES }, 'data:image/png;base64,'],
    ] as const) {
      expect((await convert(docx(kind, 2), limits)).split(shown).length - 1, kind).to.equal(2);
      expect(await refusal(docx(kind, 3), limits), kind).to.equal(TOO_LARGE);
    }
  });

  it('counts a text under any name, and reads nothing else of an element', () => {
    let reads = 0;
    const element = { type: 'x', later: LONG, settings: { name: LONG }, read: () => { reads++; }, data: new Uint8Array(9), more: [null, { type: 'x' }] };
    const transform = (expanded: number, nodes: number) => () => boundedDocxConversion(undefined, { expanded, nodes }).options.transformDocument({ children: [element] });
    expect(transform(2 * (2 + 2 * LONG.length), 2)).not.to.throw();
    expect(transform(2 * (2 + 2 * LONG.length) - 1, 2)).to.throw(TOO_LARGE);
    expect(transform(1_000, 1)).to.throw(TOO_LARGE);
    expect(reads).to.equal(0);
  });

  it('opens an ordinary document with a note, and shows the size message for one that becomes too large', async () => {
    const half = 'x'.repeat(33_000_000);
    const note = { type: 'note', body: [{ type: 'text', value: half }] };
    const picture = { contentType: 'image/png', readAsBase64String: () => Promise.resolve(half) };
    const converters: Record<string, MammothApi['convertToHtml']> = {
      notes: async (_input, options) => {
        options?.transformDocument({ children: Array.from({ length: 3 }, () => ({ type: 'noteReference' })), notes: { resolve: () => note } });
        return { value: '<p>Shown</p>', messages: [] };
      },
      pictures: async (_input, options) => {
        for (let index = 0; index < 3; index++) await (options?.convertImage as ((image: typeof picture) => Promise<unknown>) | undefined)?.(picture);
        return { value: '<p>Shown</p>', messages: [] };
      },
    };
    const deps = await loadDocxDeps();
    for (const [name, convertToHtml] of [['ordinary', undefined], ...Object.entries(converters)] as const) {
      const el = await fixture<LyraDocxViewer>(html`<lr-docx-viewer></lr-docx-viewer>`);
      if (convertToHtml) {
        (el as unknown as { loadLibrary: () => Promise<unknown> }).loadLibrary = () => Promise.resolve({
          mammoth: { convertToHtml, images: { imgElement: (convertPicture: unknown) => convertPicture } }, DOMPurify: deps.DOMPurify,
        });
      }
      const failed = convertToHtml ? oneEvent(el, 'lr-render-error') : undefined;
      el.data = docx('note', 1);
      if (failed) {
        await Promise.race([failed, waitUntil(() => el.shadowRoot!.textContent!.includes('Shown'), name, { timeout: 5_000 })]);
        await el.updateComplete;
        expect(el.shadowRoot!.querySelector('[part="error"]')?.textContent?.trim(), name).to.equal('This document is too large to preview.');
      } else {
        await waitUntil(() => el.shadowRoot!.textContent!.includes(NOTE), name, { timeout: 5_000 });
      }
    }
  });
});
