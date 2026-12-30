import { expect, fixture, html, oneEvent, waitUntil } from '@open-wc/testing';
import { strFromU8, strToU8, unzipSync, zipSync } from 'fflate';
import { TINY_PNG } from '../../../../test/legacy-office-fixtures.js';
import { resetMouse, sendMouse } from '../../../../test/wtr-mouse.js';
import '../../lr-pptx-viewer.js';
import type { LyraPptxViewer } from '../../lr-pptx-viewer.js';
import { preparePptxContent } from './pptx-content.js';
import { pptxMetafileEntries } from './pptx-resource-guard.js';

const OFFICE = 'http://schemas.openxmlformats.org';
const RELATIONS = `${OFFICE}/officeDocument/2006/relationships`;
const CHART = `${OFFICE}/drawingml/2006/chart`;
const LIMITS = { maxEntries: 4_000, maxEntryUncompressedBytes: 1_000_000, maxTotalUncompressedBytes: 2_000_000, maxMediaBytes: 1_000_000, maxConcurrency: 8 };
const relations = (...entries: [id: string, kind: string, target: string][]): string =>
  `<Relationships xmlns="${OFFICE}/package/2006/relationships">${entries.map(([id, kind, target]) =>
    `<Relationship Id="${id}" Type="${RELATIONS}/${kind}" Target="${target}"/>`).join('')}</Relationships>`;
const escapeXml = (text: string): string => text.replace(/&/g, '&amp;').replace(/</g, '&lt;');
const plain = (text: string | null | undefined): string => (text ?? '').replace(/\u2060/g, '');

function chart(names: readonly string[]): string {
  const values = (tag: string, value: number): string =>
    `<c:${tag}><c:numRef><c:numCache><c:ptCount val="1"/><c:pt idx="0"><c:v>${value}</c:v></c:pt></c:numCache></c:numRef></c:${tag}>`;
  return `<c:chartSpace xmlns:c="${CHART}" xmlns:a="${OFFICE}/drawingml/2006/main"><c:chart><c:plotArea><c:layout/><c:bubbleChart>${names.map((name, index) =>
    `<c:ser><c:idx val="${index}"/><c:order val="${index}"/><c:tx><c:strRef><c:strCache><c:ptCount val="1"/><c:pt idx="0"><c:v>${name}</c:v></c:pt></c:strCache></c:strRef></c:tx>${
      values('xVal', index + 1)}${values('yVal', 1)}${values('bubbleSize', 10)}</c:ser>`).join('')}<c:bubbleScale val="100"/><c:axId val="1"/><c:axId val="2"/></c:bubbleChart>${
    [1, 2].map(id => `<c:valAx><c:axId val="${id}"/><c:axPos val="${id === 1 ? 'b' : 'l'}"/><c:crossAx val="${3 - id}"/></c:valAx>`).join('')}</c:plotArea></c:chart></c:chartSpace>`;
}

const frame = (width: number): string => `<a:off x="0" y="0"/><a:ext cx="${width}" cy="5143500"/>`;
const pictures = (names: readonly string[]): string => names.map((_name, index) =>
  `<p:pic><p:nvPicPr><p:cNvPr id="${index + 3}" name="Picture"/><p:cNvPicPr/><p:nvPr/></p:nvPicPr><p:blipFill><a:blip r:embed="m${index}"/><a:stretch><a:fillRect/></a:stretch></p:blipFill><p:spPr><a:xfrm>${
    frame(914400)}</a:xfrm><a:prstGeom prst="rect"><a:avLst/></a:prstGeom></p:spPr></p:pic>`).join('');

/** One slide with a bubble chart of the given series names (as XML) and the given pictures. */
function deck(names: readonly string[], media: Record<string, string | Uint8Array> = {}): ArrayBuffer {
  const files = Object.keys(media);
  const parts: Record<string, string | Uint8Array> = {
    '[Content_Types].xml': `<Types xmlns="${OFFICE}/package/2006/content-types"><Default Extension="xml" ContentType="application/xml"/></Types>`,
    '_rels/.rels': relations(['r1', 'officeDocument', 'ppt/presentation.xml']),
    'ppt/presentation.xml': `<p:presentation xmlns:p="${OFFICE}/presentationml/2006/main" xmlns:r="${RELATIONS}"><p:sldIdLst><p:sldId id="256" r:id="s1"/></p:sldIdLst><p:sldSz cx="9144000" cy="5143500"/></p:presentation>`,
    'ppt/_rels/presentation.xml.rels': relations(['s1', 'slide', 'slides/slide1.xml']),
    'ppt/slides/_rels/slide1.xml.rels': relations(['chart', 'chart', '../charts/chart1.xml'], ...files.map((name, index): [string, string, string] => [`m${index}`, 'image', `../media/${name}`])),
    'ppt/slides/slide1.xml': `<p:sld xmlns:p="${OFFICE}/presentationml/2006/main" xmlns:a="${OFFICE}/drawingml/2006/main" xmlns:r="${RELATIONS}"><p:cSld><p:spTree><p:nvGrpSpPr><p:cNvPr id="1" name=""/><p:cNvGrpSpPr/><p:nvPr/></p:nvGrpSpPr><p:grpSpPr/>${
      names.length ? `<p:graphicFrame><p:nvGraphicFramePr><p:cNvPr id="2" name="Chart"/><p:cNvGraphicFramePr/><p:nvPr/></p:nvGraphicFramePr><p:xfrm>${frame(9144000)}</p:xfrm><a:graphic><a:graphicData uri="${CHART}"><c:chart xmlns:c="${CHART}" r:id="chart"/></a:graphicData></a:graphic></p:graphicFrame>` : ''
    }${pictures(files)}</p:spTree></p:cSld></p:sld>`,
    'ppt/charts/chart1.xml': chart(names),
    ...Object.fromEntries(files.map(name => [`ppt/media/${name}`, media[name]!])),
  };
  return zipSync(Object.fromEntries(Object.entries(parts).map(([name, part]) => [name, typeof part === 'string' ? strToU8(part) : part]))).slice().buffer;
}

async function show(source: ArrayBuffer): Promise<LyraPptxViewer> {
  const el = await fixture<LyraPptxViewer>(html`<lr-pptx-viewer style="inline-size: 700px; block-size: 460px"></lr-pptx-viewer>`);
  const loaded = oneEvent(el, 'lr-load');
  el.data = source;
  await loaded;
  return el;
}
const SVG = '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 9 9">';
const DRAWING = `<?xml version="1.0"?>${SVG}<script>1</script><a href="https://example.test/"><rect width="9" height="9" fill="#336699" onclick="1"/></a></svg>`;

describe('content of a presentation', () => {
  // The test server leaves the `process` of the chart library's development checks in place; bundlers replace it.
  const page = window as unknown as { process?: unknown };
  before(() => { page.process = { env: { NODE_ENV: 'production' } }; });
  after(() => { delete page.process; });
  afterEach(resetMouse);

  for (const name of ['Plan <b>bold</b>', 'Plan <img alt="picture">', 'A &lt;i&gt; reference', 'R&D < 5 & more']) {
    it(`shows the chart name "${name}" as text on hover`, async function () {
      this.timeout(30_000);
      const el = await show(deck([escapeXml(name)]));
      const root = el.shadowRoot!;
      await waitUntil(() => root.querySelector('canvas'), 'chart drawn', { timeout: 10_000 });
      const box = root.querySelector('canvas')!.getBoundingClientRect();
      const hoverBox = (): HTMLElement | undefined => [...root.querySelectorAll<HTMLElement>('div')].find(node =>
        node.textContent?.includes(', size: 10') && ![...node.children].some(child => child.textContent?.includes(', size: 10')));
      scan: for (let row = 1; row < 10; row++) for (let column = 1; column < 14; column++) {
        await sendMouse({ type: 'move', position: [Math.round(box.x + box.width * column / 14), Math.round(box.y + box.height * row / 10)] });
        if (hoverBox()) break scan;
      }
      await waitUntil(hoverBox, 'hover box');
      expect(plain(hoverBox()!.textContent)).to.equal(`${name}x: 1, y: 1, size: 10`);
      expect([...hoverBox()!.querySelectorAll('*')].map(node => node.localName)).to.deep.equal(['br']);
    });
  }

  it('shows SVG pictures without active content, and the placeholder for one that cannot be read', async function () {
    this.timeout(30_000);
    const el = await show(deck([], { 'a.svg': DRAWING, 'b.SVG': 'no drawing' }));
    const root = el.shadowRoot!;
    await waitUntil(() => root.querySelector('img')?.complete && root.textContent?.includes('Image not found'), 'pictures shown', { timeout: 10_000 });
    const images = [...root.querySelectorAll('img')];
    expect(images.length).to.equal(1);
    expect(images[0]!.naturalWidth > 0).to.equal(true);
    const markup = await (await fetch(images[0]!.src)).text();
    expect(markup).to.contain('fill="#336699"');
    expect(markup).not.to.match(/<script|<a[ >]|onclick|example\.test/);
  });

  it('leaves out SVG pictures under any stored name while the sanitizer is not installed', async () => {
    const parts = unzipSync(new Uint8Array(await preparePptxContent(
      deck([], { 'a.svg': DRAWING, 'b%2Esvg': DRAWING, '100%/d%2Esvg': DRAWING, '.svg': DRAWING, 'e\n.svg': DRAWING, 'c.png': TINY_PNG }), document, LIMITS, undefined, undefined, () => Promise.resolve(null),
    )));
    expect(Object.entries(parts).filter(([name, bytes]) => name.includes('media/') && bytes.length > 0).map(([name]) => name)).to.deep.equal(['ppt/media/c.png']);
    const nested = zipSync({ 'ppt\\media\\..\\f.svg': strToU8(DRAWING) }).slice().buffer;
    const prepared = unzipSync(new Uint8Array(await preparePptxContent(nested, document, LIMITS, undefined, undefined, () => Promise.resolve(null))));
    expect(Object.values(prepared).some(bytes => bytes.length > 0), 'a path with backslashes').to.equal(false);
  });

  it('leaves out a picture beside an entry that already has the name for it', async function () {
    this.timeout(30_000);
    const parts = unzipSync(new Uint8Array(deck([], { 'a.svg': 'no drawing' })));
    const own = Object.fromEntries(['left-out/ppt/media/a.svg', 'left-out/0', 'Left-Out/1'].map(name => [name, strToU8('own')]));
    const el = await show(zipSync({ ...parts, ...own }).slice().buffer);
    await waitUntil(() => el.shadowRoot!.textContent?.includes('Image not found'), 'placeholder shown', { timeout: 10_000 });
  });

  it('finds a free name whatever the left-out parts are called', async function () {
    this.timeout(5_000);
    const names = ['ppt/media/../../../../f.svg', 'ppt/media/../g.svg', `ppt/media/${'a'.repeat(65_520)}.svg`];
    const archive = zipSync(Object.fromEntries([...names, 'left-out/1'].map(name => [name, strToU8('no drawing')])));
    const prepared = unzipSync(new Uint8Array(await preparePptxContent(archive.slice().buffer, document, LIMITS)));
    expect(Object.keys(prepared).sort()).to.deep.equal(['left-out/0', 'left-out/1', 'left-out/2', 'left-out/3']);
  });

  it('knows every reference that HTML reads without a semicolon', async () => {
    const probe = document.createElement('div');
    const names = ['Aacute', 'aacute', 'Acirc', 'AElig', 'Agrave', 'AMP', 'Aring', 'Atilde', 'Auml', 'brvbar', 'Ccedil', 'cedil', 'cent', 'COPY', 'curren', 'deg', 'divide', 'ETH', 'frac12', 'frac14', 'frac34', 'GT', 'gt',
      'iexcl', 'iquest', 'laquo', 'LT', 'macr', 'micro', 'middot', 'nbsp', 'not', 'Ntilde', 'ordf', 'ordm', 'oslash', 'otilde', 'para', 'plusmn', 'pound', 'QUOT', 'raquo', 'REG', 'sect', 'shy', 'sup1', 'sup2', 'sup3',
      'szlig', 'THORN', 'times', 'uml', 'Yacute', 'yen', 'yuml', 'acute', 'D', 'T', 'x', 'alpha', 'hellip', 'sup4', 'frac13', '#', '#x', '#9', '#x9'];
    for (const name of names) {
      probe.innerHTML = `&${name} x`;
      const read = probe.textContent !== `&${name} x`;
      const source = deck([`&amp;${name} x`]);
      expect(await preparePptxContent(source, document, LIMITS) !== source, name).to.equal(read);
    }
  });

  it('changes only names that could be read as HTML', async () => {
    const usual = deck(['Costs', 'R&amp;D', 'x &lt; 5 &amp; more', '<!-- note -->Total'], { 'c.png': TINY_PNG });
    expect(await preparePptxContent(usual, document, LIMITS)).to.equal(usual);
    for (const [name, text] of [
      ['&lt;b>x', '<\u2060b>x'], ['<![CDATA[<b>x]]>', '<\u2060b>x'], ['&lt;<!-- -->b>', '<\u2060b>'], ['x &lt;', 'x <\u2060'], ['&amp;lt;', '&\u2060lt;'], ['&amp;#60;', '&\u2060#60;'],
      ['A &amp;copy B', 'A &\u2060copy B'], ['&amp;notes', '&\u2060notes'], ['&amp;#60b', '&\u2060#60b'], ['&amp;#x3cb', '&\u2060#x3cb'],
    ] as const) {
      const prepared = await preparePptxContent(deck([name]), document, LIMITS);
      expect(pptxMetafileEntries(prepared), 'readable by the next step').to.equal(null);
      const parts = unzipSync(new Uint8Array(prepared));
      const xml = new DOMParser().parseFromString(strFromU8(parts['ppt/charts/chart1.xml']!), 'application/xml');
      expect(xml.querySelector('tx v')!.textContent, name).to.equal(text);
    }
    const declared = deck(['Costs']);
    const files = unzipSync(new Uint8Array(declared));
    files['ppt/charts/chart1.xml'] = strToU8(`<!DOCTYPE c [<!ENTITY n "&#60;b>">]>${chart(['&n;'])}`);
    const prepared = unzipSync(new Uint8Array(await preparePptxContent(zipSync(files).slice().buffer, document, LIMITS)));
    expect(strFromU8(prepared['ppt/charts/chart1.xml']!)).to.equal('<chartSpace/>');
  });
});
