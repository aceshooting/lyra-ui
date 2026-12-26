import { expect } from '@open-wc/testing';
import JSZip from 'jszip';
import { readPptxSpeakerNotes, alignPptxSpeakerNotes, type PptxSpeakerNotes } from './pptx-notes.js';
import { expectResourceLimit } from '../../../../test/zip-fixtures.js';

const P = 'http://schemas.openxmlformats.org/presentationml/2006/main';
const A = 'http://schemas.openxmlformats.org/drawingml/2006/main';
const R = 'http://schemas.openxmlformats.org/officeDocument/2006/relationships';
const REL = 'http://schemas.openxmlformats.org/package/2006/relationships';

function rels(entries: Array<[id: string, type: string, target: string, external?: boolean]>): string {
  return `<?xml version="1.0" encoding="UTF-8"?><Relationships xmlns="${REL}">${entries
    .map(([id, type, target, external]) => `<Relationship Id="${id}" Type="${R}/${type}" Target="${target}"${external ? ' TargetMode="External"' : ''}/>`)
    .join('')}</Relationships>`;
}

function presentation(ids: string[]): string {
  return `<?xml version="1.0" encoding="UTF-8"?><p:presentation xmlns:p="${P}" xmlns:r="${R}"><p:sldIdLst>${ids
    .map((id, index) => `<p:sldId id="${256 + index}" r:id="${id}"/>`)
    .join('')}</p:sldIdLst></p:presentation>`;
}

function shape(type: string, paragraphs: string): string {
  return `<p:sp><p:nvSpPr><p:cNvPr id="2" name="s"/><p:cNvSpPr/><p:nvPr><p:ph type="${type}"/></p:nvPr></p:nvSpPr>`
    + `<p:txBody><a:bodyPr/>${paragraphs}</p:txBody></p:sp>`;
}

function notesSlide(body: string): string {
  return `<?xml version="1.0" encoding="UTF-8"?><p:notes xmlns:p="${P}" xmlns:a="${A}" xmlns:r="${R}"><p:cSld><p:spTree>`
    + `${shape('sldImg', '')}${body}${shape('sldNum', '<a:p><a:r><a:t>7</a:t></a:r></a:p>')}</p:spTree></p:cSld></p:notes>`;
}

async function deck(files: Record<string, string | Uint8Array>): Promise<ArrayBuffer> {
  const zip = new JSZip();
  for (const [name, text] of Object.entries(files)) zip.file(name, text);
  return zip.generateAsync({ type: 'arraybuffer', compression: 'DEFLATE' });
}

/** Three slides in sldIdLst order 3, 1, 2; slide 1 has no notes, slide 2 points at a missing part. */
async function sampleDeck(extra: Record<string, string> = {}): Promise<ArrayBuffer> {
  return deck({
    'ppt/presentation.xml': presentation(['rId3', 'rId1', 'rId2']),
    'ppt/_rels/presentation.xml.rels': rels([
      ['rId1', 'slide', 'slides/slide1.xml'],
      ['rId2', 'slide', 'slides/slide2.xml'],
      ['rId3', 'slide', '/ppt/slides/slide3.xml'],
      ['rId9', 'slideMaster', 'slideMasters/slideMaster1.xml'],
    ]),
    'ppt/slides/slide1.xml': '<p:sld xmlns:p="' + P + '"/>',
    'ppt/slides/slide2.xml': '<p:sld xmlns:p="' + P + '"/>',
    'ppt/slides/slide3.xml': '<p:sld xmlns:p="' + P + '"/>',
    'ppt/slides/_rels/slide2.xml.rels': rels([['rId1', 'notesSlide', '../notesSlides/missing.xml']]),
    'ppt/slides/_rels/slide3.xml.rels': rels([
      ['rId1', 'slideLayout', '../slideLayouts/slideLayout1.xml'],
      ['rId2', 'notesSlide', '../notesSlides/notesSlide9.xml'],
    ]),
    'ppt/notesSlides/notesSlide9.xml': notesSlide(shape('body',
      '<a:p><a:r><a:t>Open with </a:t></a:r><a:r><a:t>the &lt;b&gt;story</a:t></a:r></a:p>'
      + '<a:p><a:r><a:t>Line</a:t></a:r><a:br/><a:r><a:t>break</a:t></a:r><a:fld id="{1}" type="slidenum"><a:t>3</a:t></a:fld></a:p>',
    )),
    ...extra,
  });
}

describe('readPptxSpeakerNotes', () => {
  it('reads body-placeholder notes as plain text in presentation order', async () => {
    const notes = await readPptxSpeakerNotes(await sampleDeck());
    expect(notes.order).to.deep.equal(['ppt/slides/slide3.xml', 'ppt/slides/slide1.xml', 'ppt/slides/slide2.xml']);
    expect(notes.bySlidePath.get('ppt/slides/slide3.xml')).to.equal('Open with the <b>story\nLine\nbreak3');
    // A slide without a notes relationship has empty notes; a dangling one is unreadable.
    expect(notes.bySlidePath.get('ppt/slides/slide1.xml')).to.equal('');
    expect(notes.bySlidePath.get('ppt/slides/slide2.xml')).to.equal(null);
  });

  it('parses each shared notes part once while preserving slide order', async () => {
    const source = await sampleDeck({
      'ppt/presentation.xml': presentation(['rId3', 'rId1', 'rId3']),
      'ppt/slides/_rels/slide1.xml.rels': rels([['rId1', 'notesSlide', '../notesSlides/notesSlide9.xml']]),
    });
    const parsed: string[] = [];
    const Parser = globalThis.DOMParser;
    globalThis.DOMParser = class extends Parser {
      override parseFromString(input: string, type: DOMParserSupportedType): Document {
        parsed.push(input);
        return super.parseFromString(input, type);
      }
    };
    try {
      const notes = await readPptxSpeakerNotes(source);
      expect(notes.order).to.deep.equal(['ppt/slides/slide3.xml', 'ppt/slides/slide1.xml', 'ppt/slides/slide3.xml']);
      expect(notes.bySlidePath.get(notes.order[0]!)).to.equal(notes.bySlidePath.get(notes.order[1]!));
      expect(parsed.length).to.equal(new Set(parsed).size);
    } finally {
      globalThis.DOMParser = Parser;
    }
  });

  it('ignores slide-number, image and other placeholders and keeps empty body notes empty', async () => {
    const notes = await readPptxSpeakerNotes(await sampleDeck({
      'ppt/notesSlides/notesSlide9.xml': notesSlide(shape('body', '<a:p><a:r><a:t>   </a:t></a:r></a:p>')),
    }));
    expect(notes.bySlidePath.get('ppt/slides/slide3.xml')).to.equal('');
  });

  it('rejects a DOCTYPE and malformed XML as unreadable without throwing', async () => {
    const doctype = await readPptxSpeakerNotes(await sampleDeck({
      'ppt/notesSlides/notesSlide9.xml': '<!DOCTYPE p:notes [<!ENTITY x "y">]>' + notesSlide(shape('body', '<a:p><a:r><a:t>&x;</a:t></a:r></a:p>')),
    }));
    expect(doctype.bySlidePath.get('ppt/slides/slide3.xml')).to.equal(null);
    const malformed = await readPptxSpeakerNotes(await sampleDeck({ 'ppt/notesSlides/notesSlide9.xml': '<p:notes' }));
    expect(malformed.bySlidePath.get('ppt/slides/slide3.xml')).to.equal(null);
  });

  it('treats a notes part above the per-part byte ceiling as unreadable', async () => {
    const big = `<a:p><a:r><a:t>${'x'.repeat(1024 * 1024)}</a:t></a:r></a:p>`;
    const notes = await readPptxSpeakerNotes(await sampleDeck({ 'ppt/notesSlides/notesSlide9.xml': notesSlide(shape('body', big)) }));
    expect(notes.bySlidePath.get('ppt/slides/slide3.xml')).to.equal(null);
    expect(notes.bySlidePath.get('ppt/slides/slide1.xml')).to.equal('');
  });

  it('skips external notes targets and falls back to relationship order without a slide list', async () => {
    const notes = await readPptxSpeakerNotes(await deck({
      'ppt/presentation.xml': `<p:presentation xmlns:p="${P}"/>`,
      'ppt/_rels/presentation.xml.rels': rels([['rId10', 'slide', 'slides/b.xml'], ['rId2', 'slide', 'slides/a.xml']]),
      'ppt/slides/a.xml': '<x/>',
      'ppt/slides/b.xml': '<x/>',
      'ppt/slides/_rels/a.xml.rels': rels([['rId1', 'notesSlide', 'https://example.invalid/n.xml', true]]),
    }));
    expect(notes.order).to.deep.equal(['ppt/slides/a.xml', 'ppt/slides/b.xml']);
    expect(notes.bySlidePath.get('ppt/slides/a.xml')).to.equal('');
  });

  it('omits slide-list entries whose part is missing, as the renderer does', async () => {
    const notes = await readPptxSpeakerNotes(await deck({
      'ppt/presentation.xml': presentation(['rId1', 'rId2']),
      'ppt/_rels/presentation.xml.rels': rels([['rId1', 'slide', 'slides/gone.xml'], ['rId2', 'slide', 'slides/here.xml']]),
      'ppt/slides/here.xml': '<x/>',
    }));
    expect(notes.order).to.deep.equal(['ppt/slides/here.xml']);
  });

  it('resolves percent-encoded, backslashed and fragment-bearing relationship targets', async () => {
    const notes = await readPptxSpeakerNotes(await deck({
      'ppt/presentation.xml': presentation(['rId1']),
      'ppt/_rels/presentation.xml.rels': rels([['rId1', 'slide', 'slides/slide%201.xml']]),
      'ppt/slides/slide 1.xml': '<x/>',
      'ppt/slides/_rels/slide 1.xml.rels': rels([['rId1', 'notesSlide', '..\\notesSlides\\notes%20one.xml#frag']]),
      'ppt/notesSlides/notes one.xml': notesSlide(shape('body', '<a:p><a:r><a:t>Decoded</a:t></a:r></a:p>')),
    }));
    expect(notes.order).to.deep.equal(['ppt/slides/slide 1.xml']);
    expect(notes.bySlidePath.get('ppt/slides/slide 1.xml')).to.equal('Decoded');
  });

  it('reads both UTF-16 byte orders and root-level slide relationships', async () => {
    const text = notesSlide(shape('body', '<a:p><a:r><a:t>Résumé 東京</a:t></a:r></a:p>'))
      .replace('UTF-8', 'UTF-16');
    const files: Record<string, string | Uint8Array> = {
      'ppt/presentation.xml': presentation(['rId1', 'rId2']),
      'ppt/_rels/presentation.xml.rels': rels([['rId1', 'slide', '/left.xml'], ['rId2', 'slide', '/right.xml']]),
    };
    for (const [slide, littleEndian] of [['left', true], ['right', false]] as const) {
      const bytes = new Uint8Array(2 + text.length * 2);
      const view = new DataView(bytes.buffer);
      view.setUint16(0, 0xfeff, littleEndian);
      for (let index = 0; index < text.length; index++) view.setUint16(2 + index * 2, text.charCodeAt(index), littleEndian);
      files[`${slide}.xml`] = `<p:sld xmlns:p="${P}"/>`;
      files[`_rels/${slide}.xml.rels`] = rels([['rId1', 'notesSlide', `notes/${slide}.xml`]]);
      files[`notes/${slide}.xml`] = bytes;
    }
    const notes = await readPptxSpeakerNotes(await deck(files));
    expect(notes.order).to.deep.equal(['left.xml', 'right.xml']);
    expect([...notes.bySlidePath.values()]).to.deep.equal(['Résumé 東京', 'Résumé 東京']);
  });

  it('preserves slide order and distinguishes unreadable relationships from absent notes', async () => {
    const notes = await readPptxSpeakerNotes(await sampleDeck({
      'ppt/presentation.xml': presentation(['rId1', 'rId2', 'rId3']).replace('<p:sldIdLst>', '<p:sldIdLst><p:extLst/><p:sldId/>'),
      'ppt/slides/_rels/slide2.xml.rels': '<Relationships',
      'ppt/slides/_rels/slide3.xml.rels': rels([['rId1', 'notesSlide', '../notesSlides/100%.xml']]),
      'ppt/notesSlides/100%.xml': notesSlide(shape('body', '<a:p><a:r><a:t>Complete</a:t></a:r></a:p>')),
    }));
    expect(notes.order).to.deep.equal(['ppt/slides/slide1.xml', 'ppt/slides/slide2.xml', 'ppt/slides/slide3.xml']);
    expect(notes.order.map((path) => notes.bySlidePath.get(path))).to.deep.equal(['', null, 'Complete']);
  });

  it('omits incomplete package relationships without discarding readable slides', async () => {
    const notes = await readPptxSpeakerNotes(await sampleDeck({
      'ppt/presentation.xml': '<presentation/>',
      'ppt/_rels/presentation.xml.rels': rels([['rId3', 'slide', 'slides/slide3.xml']])
        .replace('</Relationships>', '<Relationship/><Relationship Id="unused"/></Relationships>'),
    }));
    expect(notes.order).to.deep.equal(['ppt/slides/slide3.xml']);
    expect(notes.bySlidePath.get('ppt/slides/slide3.xml')).to.include('Open with');
    const unresolved = await readPptxSpeakerNotes(await sampleDeck({ 'ppt/_rels/presentation.xml.rels': '<Relationships' }));
    expect(alignPptxSpeakerNotes(unresolved, null, 3)).to.equal(null);
  });

  it('stops reading notes once the 8 MiB total is spent and marks the rest unreadable', async () => {
    const count = 10;
    const files: Record<string, string> = {
      'ppt/presentation.xml': presentation(Array.from({ length: count }, (_x, index) => `rId${index + 1}`)),
      'ppt/_rels/presentation.xml.rels': rels(Array.from({ length: count }, (_x, index) => [`rId${index + 1}`, 'slide', `slides/s${index}.xml`] as [string, string, string])),
    };
    const body = shape('body', `<a:p><a:r><a:t>${'n'.repeat(1000 * 1000)}</a:t></a:r></a:p>`);
    for (let index = 0; index < count; index++) {
      files[`ppt/slides/s${index}.xml`] = '<x/>';
      files[`ppt/slides/_rels/s${index}.xml.rels`] = rels([['rId1', 'notesSlide', `../notesSlides/n${index}.xml`]]);
      files[`ppt/notesSlides/n${index}.xml`] = notesSlide(body);
    }
    const notes = await readPptxSpeakerNotes(await deck(files));
    const values = notes.order.map((path) => notes.bySlidePath.get(path));
    const read = values.filter((value) => typeof value === 'string' && value.length === 1000 * 1000).length;
    expect(read).to.be.within(1, 8);
    expect(values.filter((value) => value === null).length).to.equal(count - read);
  });

  it('rejects a part whose inflated bytes exceed its declared size', async () => {
    const zip = new JSZip();
    zip.file('ppt/presentation.xml', 'x'.repeat(2 * 1024 * 1024));
    const source = await zip.generateAsync({ type: 'arraybuffer', compression: 'DEFLATE' });
    const view = new DataView(source);
    for (let offset = 0; offset <= source.byteLength - 4; offset++) {
      if (view.getUint32(offset, true) !== 0x02014b50) continue;
      view.setUint32(view.getUint32(offset + 42, true) + 22, 1, true);
      view.setUint32(offset + 24, 1, true);
    }
    await expectResourceLimit(async () => {
      await readPptxSpeakerNotes(source);
    });
  });

  it('rejects when aborted', async () => {
    const controller = new AbortController();
    controller.abort();
    let name = '';
    try {
      await readPptxSpeakerNotes(await sampleDeck(), { signal: controller.signal });
    } catch (error) {
      name = (error as Error).name;
    }
    expect(name).to.equal('AbortError');
  });

  it('parses speaker notes with the supplied ownerDocument realm DOMParser', async () => {
    const frame = document.createElement('iframe');
    document.body.append(frame);
    try {
      const foreignDoc = frame.contentDocument!;
      const foreignWin = frame.contentWindow as unknown as { DOMParser: typeof DOMParser };
      const NativeParser = foreignWin.DOMParser;
      let parserConstructed = 0;
      foreignWin.DOMParser = class extends NativeParser {
        constructor() { super(); parserConstructed += 1; }
      };
      const notes = await readPptxSpeakerNotes(await sampleDeck(), { ownerDocument: foreignDoc });
      expect(parserConstructed).to.equal(1);
      expect(notes.bySlidePath.get('ppt/slides/slide3.xml')).to.include('Open with');
    } finally {
      frame.remove();
    }
  });
});

describe('alignPptxSpeakerNotes', () => {
  const notes: PptxSpeakerNotes = {
    order: ['ppt/slides/a.xml', 'ppt/slides/b.xml'],
    bySlidePath: new Map([['ppt/slides/a.xml', 'A'], ['ppt/slides/b.xml', null]]),
  };

  it('aligns by renderer slide paths when available', () => {
    expect(alignPptxSpeakerNotes(notes, ['ppt/slides/b.xml', 'ppt/slides/a.xml', 'ppt/slides/c.xml'], 3)).to.deep.equal([null, 'A', null]);
  });

  it('falls back to presentation order only when the counts agree', () => {
    expect(alignPptxSpeakerNotes(notes, null, 2)).to.deep.equal(['A', null]);
    expect(alignPptxSpeakerNotes(notes, null, 3)).to.equal(null);
  });
});

describe('readPptxSpeakerNotes hostile nesting', () => {
  it('reads notes whose paragraph nests 20,000 levels deep without overflowing the stack', async () => {
    const depth = 20_000;
    const deep = `${'<a:r>'.repeat(depth)}<a:t>lost</a:t>${'</a:r>'.repeat(depth)}`;
    const source = await sampleDeck({
      'ppt/notesSlides/notesSlide9.xml': notesSlide(shape('body', `<a:p><a:r><a:t>Kept</a:t></a:r>${deep}</a:p>`)),
    });
    let notes: PptxSpeakerNotes | undefined;
    let failure: unknown;
    try {
      notes = await readPptxSpeakerNotes(source);
    } catch (error) {
      failure = error;
    }
    expect(failure instanceof RangeError, String(failure)).to.equal(false);
    // Engines whose XML parser caps nesting reject the part; others read its shallow text.
    const text = notes?.bySlidePath.get('ppt/slides/slide3.xml');
    expect(text === null || text === undefined || text === 'Kept').to.equal(true);
  });
});

it('orders slides by relationship number and skips note bodies without text when the slide list is missing', async () => {
  const slide = `<p:sld xmlns:p="${P}"/>`;
  const bare = `<p:sp><p:nvSpPr><p:nvPr><p:ph type="body"/></p:nvPr></p:nvSpPr></p:sp>`;
  const notes = await readPptxSpeakerNotes(await deck({
    'ppt/_rels/presentation.xml.rels': rels([['rId10', 'slide', 'slides/ten.xml'], ['rId2', 'slide', 'slides/two.xml'], ['main', 'slide', 'slides/main.xml']]),
    'ppt/slides/ten.xml': slide, 'ppt/slides/two.xml': slide, 'ppt/slides/main.xml': slide,
    'ppt/slides/_rels/two.xml.rels': rels([['rId1', 'notesSlide', '../notesSlides/two.xml']]),
    'ppt/notesSlides/two.xml': notesSlide(bare + shape('body', '<a:p><a:r><a:t>Speak up</a:t></a:r></a:p>')),
  }));
  expect(notes.order).to.deep.equal(['ppt/slides/main.xml', 'ppt/slides/two.xml', 'ppt/slides/ten.xml']);
  expect(notes.bySlidePath.get('ppt/slides/two.xml')).to.equal('Speak up');
});

it('handles 100-slide decks without speaker notes by skipping unnecessary archive passes', async () => {
  const slideEntries: Record<string, string> = {};
  const slideRefs: Array<[string, string, string]> = [];
  const slideIds: string[] = [];
  for (let index = 1; index <= 100; index++) {
    slideRefs.push([`rId${index}`, 'slide', `slides/slide${index}.xml`]);
    slideIds.push(`<p:sldId id="${255 + index}" r:id="rId${index}"/>`);
    slideEntries[`ppt/slides/slide${index}.xml`] = `<p:sld xmlns:p="${P}"/>`;
  }
  slideEntries['ppt/presentation.xml'] = `<p:presentation xmlns:p="${P}" xmlns:r="${R}"><p:sldIdLst>${slideIds.join('')}</p:sldIdLst></p:presentation>`;
  slideEntries['ppt/_rels/presentation.xml.rels'] = rels(slideRefs);
  const notes = await readPptxSpeakerNotes(await deck(slideEntries));
  expect(notes.order).to.have.lengthOf(100);
  expect(notes.bySlidePath.get('ppt/slides/slide1.xml')).to.equal('');
  expect(notes.bySlidePath.get('ppt/slides/slide100.xml')).to.equal('');
  const aligned = alignPptxSpeakerNotes(notes, notes.order, 100);
  expect(aligned).to.have.lengthOf(100);
  expect(aligned!.every((text) => text === '')).to.equal(true);
});
