import { expect, fixture, html, oneEvent, waitUntil } from '@open-wc/testing';
import { strToU8, unzipSync, zipSync } from 'fflate';
import { COMPOSITE, eot, fontBlock, pack, TRIANGLE, u16, type Token } from '../../../../test/embedded-font-fixture.js';
import '../../lr-pptx-viewer.js';
import type { LyraPptxViewer } from '../../lr-pptx-viewer.js';
import { preparePptxContent } from './pptx-content.js';
import { EmbeddedFontAdmission } from './pptx-embedded-fonts.js';

const isAdmitted = (font: Uint8Array): boolean => new EmbeddedFontAdmission().admits(font);

/** Whether the renderer hands the unpacked font to the browser when a slide uses it. */
async function isLoaded(font: Uint8Array): Promise<boolean> {
  const office = 'http://schemas.openxmlformats.org';
  const relation = `${office}/officeDocument/2006/relationships`;
  const names = `xmlns:p="${office}/presentationml/2006/main" xmlns:a="${office}/drawingml/2006/main" xmlns:r="${relation}"`;
  const relations = (...entries: [id: string, kind: string, target: string][]): string => `<Relationships xmlns="${office}/package/2006/relationships">${
    entries.map(([id, kind, target]) => `<Relationship Id="${id}" Type="${relation}/${kind}" Target="${target}"/>`).join('')}</Relationships>`;
  const source = zipSync({
    '[Content_Types].xml': strToU8(`<Types xmlns="${office}/package/2006/content-types"><Default Extension="xml" ContentType="application/xml"/></Types>`),
    '_rels/.rels': strToU8(relations(['r1', 'officeDocument', 'ppt/presentation.xml'])),
    'ppt/presentation.xml': strToU8(`<p:presentation ${names}><p:sldIdLst><p:sldId id="256" r:id="s1"/></p:sldIdLst><p:sldSz cx="9144000" cy="5143500"/><p:embeddedFontLst><p:embeddedFont><p:font typeface="Sample"/><p:regular r:id="f1"/></p:embeddedFont></p:embeddedFontLst></p:presentation>`),
    'ppt/_rels/presentation.xml.rels': strToU8(relations(['s1', 'slide', 'slides/slide1.xml'], ['f1', 'font', 'fonts/font1.fntdata'])),
    'ppt/slides/slide1.xml': strToU8(`<p:sld ${names}><p:cSld><p:spTree><p:nvGrpSpPr><p:cNvPr id="1" name=""/><p:cNvGrpSpPr/><p:nvPr/></p:nvGrpSpPr><p:grpSpPr/><p:sp><p:nvSpPr><p:cNvPr id="2" name="Text"/><p:cNvSpPr/><p:nvPr/></p:nvSpPr><p:spPr><a:xfrm><a:off x="0" y="0"/><a:ext cx="9144000" cy="914400"/></a:xfrm><a:prstGeom prst="rect"><a:avLst/></a:prstGeom></p:spPr><p:txBody><a:bodyPr/><a:p><a:r><a:rPr><a:latin typeface="Sample"/></a:rPr><a:t>Quarter</a:t></a:r></a:p></p:txBody></p:sp></p:spTree></p:cSld></p:sld>`),
    'ppt/fonts/font1.fntdata': font,
  }).slice().buffer;
  const original = window.FontFace;
  let loaded = false;
  window.FontFace = class extends original {
    constructor(...args: ConstructorParameters<typeof FontFace>) { super(...args); loaded ||= args[0].startsWith('__pptx'); }
  };
  try {
    const el = await fixture<LyraPptxViewer>(html`<lr-pptx-viewer></lr-pptx-viewer>`);
    const failed = oneEvent(el, 'lr-render-error').then((event) => { throw (event as CustomEvent<{ error: unknown }>).detail.error; });
    const ready = Promise.race([oneEvent(el, 'lr-load'), failed]);
    el.data = source;
    await ready;
    await waitUntil(() => el.shadowRoot!.textContent?.includes('Quarter'), 'slide shown');
    return loaded;
  } finally {
    window.FontFace = original;
  }
}

describe('embedded fonts of a presentation', function () {
  // The first cases load the real renderer.
  this.timeout(60_000);
  const plain = fontBlock();
  // The second half of the table of forty equal bytes as a copy, and the table as a run after the marker 200.
  const at = 12 + 16 * 4 + 54 + 6;
  const copied: Token[] = [...plain.slice(0, at + 20), [1, 20], ...plain.slice(at + 40)];
  const runs = [200, ...plain.slice(0, at), 200, 40, 7, ...plain.slice(at + 40)];
  const wide = fontBlock({ data: [...TRIANGLE, ...Array.from({ length: 600 }, (_, index) => index % 251)] });
  const far: Token[] = [...wide, [600, 50], [2, 3], [4, 2]];

  for (const [name, font] of [
    ['bytes', eot(pack(plain))],
    ['copies', eot(pack(copied))],
    ['distant copies', eot(pack(far))],
    ['runs', eot(pack(runs, { runs: true }))],
    ['a masked font', eot(pack(plain), { flags: 0x10000004 })],
    ['an older header', eot(pack(plain), { version: 0x10000 })],
    ['a header with a root text', eot(pack(plain), { version: 0x20001 })],
    ['composite and empty outlines', eot(pack(fontBlock({ glyphs: 3, data: [...COMPOSITE, 0, 0, ...TRIANGLE] })))],
    ['an outline with its own box', eot(pack(fontBlock({ data: [...u16(0x7fff, 1, 0, 0, 9, 9), ...TRIANGLE.slice(2)] })))],
  ] as const) {
    it(`loads a compressed font that holds what it declares: ${name}`, async () => {
      expect(isAdmitted(font)).to.equal(true);
      expect(await isLoaded(font)).to.equal(true);
    });
  }

  it('leaves out a compressed font that declares more than it holds, and shows its text', async () => {
    const packed = pack(plain);
    for (const [name, font] of [
      ['large table', eot(pack(fontBlock({ size: 17 * 1024 * 1024 })))],
      ['many tables', eot(pack(fontBlock({ tables: 65 })))],
      ['table listed twice', eot(pack(fontBlock({ twice: true })))],
      ['outline index without outlines', eot(pack(fontBlock({ outlines: 'loca' })))],
      ['many points', eot(pack(fontBlock({ data: [...u16(3), 253, 255, 255, 253, 255, 255, 253, 255, 255] })))],
      ['malformed outline', eot(pack(fontBlock({ data: [...u16(0x7fff, 0xffff, 0, 0, 9, 9), ...TRIANGLE] })))],
      ['more outlines than data', eot(pack(fontBlock({ glyphs: 9 })))],
      ['long block', eot(pack(plain, { size: 2 * 1024 * 1024 }))],
      ['block that ends early', eot(packed.slice(0, 40))],
      ['copy from before the start', eot(pack([1, 2, [8_000, 3], ...Array<number>(8_000).fill(0)]))],
      ['short file', new Uint8Array(9)],
    ] as const) expect(isAdmitted(font), name).to.equal(false);
    expect(isAdmitted(eot([], { flags: 0 })), 'uncompressed').to.equal(true);
    expect(await isLoaded(eot(pack(fontBlock({ size: 17 * 1024 * 1024 }))))).to.equal(false);
  });

  /** One presentation part for each font, and the names of those that the renderer still finds. */
  const fontsLeft = async (fonts: readonly Uint8Array[], signal?: AbortSignal, isStale?: () => boolean): Promise<string[]> => {
    const source = zipSync({ 'ppt/presentation.xml': strToU8('<p/>'), ...Object.fromEntries(fonts.map((font, index) => [`ppt/fonts/${index}.fntdata`, font])) });
    const limits = { maxEntries: 4_000, maxEntryUncompressedBytes: 20_000_000, maxTotalUncompressedBytes: 80_000_000, maxMediaBytes: 1_000_000, maxConcurrency: 8 };
    const prepared = await preparePptxContent(source.slice().buffer, document, limits, isStale, signal);
    return Object.keys(unzipSync(new Uint8Array(prepared))).filter(name => name.startsWith('ppt/fonts/'));
  };

  it('leaves out the fonts past the budget of a presentation', async () => {
    const small = eot(pack(plain));
    const mebibyte = 1024 * 1024;
    const doubled: Token[] = [...plain];
    for (let size = plain.length; size < mebibyte; size *= 2) doubled.push([1, Math.min(size, mebibyte - size)]);
    const large = eot(pack(doubled));
    expect(large.length).to.be.lessThan(1_000);
    const plainFont = new Uint8Array(6 * mebibyte);
    for (const [name, fonts, left] of [
      ['number', Array<Uint8Array>(66).fill(small), 64],
      ['file size', Array<Uint8Array>(3).fill(plainFont), 2],
      ['unpacked size', Array<Uint8Array>(18).fill(large), 15],
    ] as const) expect((await fontsLeft(fonts)).length, name).to.equal(left);
  });

  it('stops between two fonts when the load is cancelled or replaced', async () => {
    const { admits } = EmbeddedFontAdmission.prototype;
    const cancel = new AbortController();
    let checked = 0;
    let stale = false;
    try {
      for (const [stop, signal, isStale] of [
        [() => cancel.abort(), cancel.signal, undefined],
        [() => { stale = true; }, undefined, () => stale],
      ] as const) {
        checked = 0;
        EmbeddedFontAdmission.prototype.admits = function (bytes) { if (++checked === 2) stop(); return admits.call(this, bytes); };
        const error = await fontsLeft(Array<Uint8Array>(5).fill(eot(pack(plain))), signal, isStale).then(() => undefined, (reason: unknown) => reason);
        expect([(error as Error | undefined)?.name, checked]).to.deep.equal(['AbortError', 2]);
      }
    } finally {
      EmbeddedFontAdmission.prototype.admits = admits;
    }
  });
});
