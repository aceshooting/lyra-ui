import { expect } from '@open-wc/testing';
import { buildVsdx, visioCells, type VsdxSpec } from '../../../../test/legacy-office-fixtures.js';
import { parseVsdx } from './vsdx-parser.js';

const BOX = visioCells({ PinX: 2, PinY: 1, Width: 2, Height: 1, LocPinX: 1, LocPinY: 0.5 });
const row = (index: number, type: string, cells: Record<string, number>): string =>
  `<Row T="${type}" IX="${index}">${visioCells(cells)}</Row>`;
const RECTANGLE = `<Section N="Geometry" IX="0">${[[0, 0], [1, 0], [1, 1], [0, 1], [0, 0]]
  .map(([X, Y], index) => row(index + 1, index === 0 ? 'RelMoveTo' : 'RelLineTo', { X: X!, Y: Y! })).join('')}</Section>`;
const shape = (content: string, attributes = 'ID="1"'): string => `<Shape ${attributes}>${content}</Shape>`;
const parse = (spec: VsdxSpec): Promise<SVGSVGElement> => parseVsdx(buildVsdx(spec), document);
const paths = (svg: SVGSVGElement): (string | null)[][] => [...svg.querySelectorAll('path')]
  .map((path) => ['d', 'fill', 'stroke'].map((name) => path.getAttribute(name)));
const failure = (spec: VsdxSpec): Promise<string | null> => parse(spec).then(() => null, (error: Error) => error.name);

describe('Visio drawings', () => {
  it('draws a shape in page coordinates with style colours and text', async () => {
    const svg = await parse({
      styles: `<StyleSheet ID="1" LineStyle="2">${visioCells({ FillForegnd: '#AABBCC' })}</StyleSheet><StyleSheet ID="2" LineStyle="2">${visioCells({ LineColor: '#112233' })}</StyleSheet>`,
      pages: [{ shapes: shape(`${BOX}${RECTANGLE}<Text>A &lt;b&gt;<cp IX="0"/> c</Text>`, 'ID="1" LineStyle="1" FillStyle="1"') }],
    });
    expect(svg.getAttribute('viewBox')).to.equal('0 0 384 192');
    expect(paths(svg)).to.deep.equal([['M96 144L288 144L288 48L96 48L96 144Z', '#aabbcc', '#112233']]);
    const text = svg.querySelector('text')!;
    expect([text.textContent, text.getAttribute('x'), text.getAttribute('y')]).to.deep.equal(['A <b> c', '192', '96']);
  });

  it('inherits master shapes, overrides single cells and expands group members', async () => {
    const child = shape(`${visioCells({ PinX: 0.5, PinY: 0.5, Width: 1, Height: 1, FillForegnd: '#00ff00' })}${RECTANGLE}`, 'ID="6"');
    const svg = await parse({
      masters: [shape(`${BOX}${visioCells({ FillForegnd: '#ff0000' })}${RECTANGLE}<Shapes>${child}</Shapes>`, 'ID="5"')],
      pages: [{ shapes: shape(visioCells({ PinX: 1 }), 'ID="1" Master="0"') }],
    });
    expect(paths(svg).map(([d, fill]) => [d, fill])).to.deep.equal([
      ['M0 144L192 144L192 48L0 48L0 144Z', '#ff0000'],
      ['M0 144L96 144L96 48L0 48L0 144Z', '#00ff00'],
    ]);
  });

  it('draws arcs and ellipses as curves and never fills an open line', async () => {
    const section = (index: number, ...rows: string[]): string => `<Section N="Geometry" IX="${index}">${rows.join('')}</Section>`;
    const svg = await parse({ pages: [{ shapes: shape(BOX
      + section(0, row(1, 'MoveTo', { X: 0, Y: 0 }), row(2, 'ArcTo', { X: 2, Y: 0, A: 1 }))
      + section(1, row(1, 'Ellipse', { X: 1, Y: 0.5, A: 2, B: 0.5, C: 1, D: 1 }))
      + section(2, row(1, 'MoveTo', { X: 0, Y: 0 }), row(2, 'EllipticalArcTo', { X: 2, Y: 0, A: 1, B: 0, C: 0, D: 1 }))) }] });
    const [arc, ellipse, flat] = paths(svg);
    expect([arc![0]!.split('C').length, arc![0]!.endsWith('288 144'), arc![1]]).to.deep.equal([3, true, 'none']);
    // The bow points down the page: the first quarter ends one inch below the chord.
    expect(arc![0]!.split('C')[1]!.endsWith('192 240')).to.equal(true);
    expect([ellipse![0]!.endsWith('Z'), ellipse![1]]).to.deep.equal([true, '#ffffff']);
    expect(flat![0]).to.equal('M96 144L288 144');
  });

  it('draws weighted splines through their control points, and a straight line when unreadable', async () => {
    const curve = (formula: string): string => `<Section N="Geometry" IX="0">${row(1, 'MoveTo', { X: 0, Y: 0 })}<Row T="NURBSTo" IX="2">${
      visioCells({ X: 2, Y: 0, A: 0, B: 1, C: 0, D: 1, E: formula })}</Row></Section>`;
    const draw = async (formula: string): Promise<string[]> =>
      paths(await parse({ pages: [{ shapes: shape(BOX + curve(formula)) }] }))[0]![0]!.split('L');
    const points = await draw('NURBS(1, 3, 0, 0, 0,1,0,1, 1,1,0,1)');
    // The middle of the curve lies three quarters of the way to its control points.
    expect([points[0], points[8], points[16]]).to.deep.equal(['M96 144', '192 72', '288 144']);
    for (const broken of ['NURBS(1,3,0,0,0,1)', 'NURBS(1,99,0,0,0,1,0,1)', 'x']) expect(await draw(broken)).to.deep.equal(['M96 144', '288 144']);
  });

  it('hides hidden text and aligns text to the top, middle or bottom of its box', async () => {
    const label = (cells: Record<string, number>): string => shape(`${BOX}${visioCells(cells)}<Section N="Character"><Row IX="0">${visioCells({ Size: 0.125 })}</Row></Section><Text>a</Text>`);
    const svg = await parse({ pages: [{ shapes: [label({ HideText: 1 }), label({ VerticalAlign: 0 }), label({}), label({ VerticalAlign: 2 })].join('') }] });
    expect([...svg.querySelectorAll('text')].map((text) => [text.getAttribute('y'), text.getAttribute('dy')]))
      .to.deep.equal([['48', '11.4'], ['96', '4.2'], ['144', '-3']]);
  });

  it('stacks pages and puts backgrounds behind them, even when they refer to each other', async () => {
    const page = (color: string): string => shape(`${BOX}${visioCells({ FillForegnd: color })}${RECTANGLE}`);
    const svg = await parse({ pages: [
      { shapes: page('#000001'), attributes: 'BackPage="1"' },
      { shapes: page('#000002'), attributes: 'Background="1" BackPage="0"' },
      { shapes: page('#000003') },
    ] });
    expect(svg.getAttribute('viewBox')).to.equal('0 0 384 408');
    expect(paths(svg).map(([, fill]) => fill)).to.deep.equal(['#000002', '#000001', '#000003']);
  });

  it('applies the drawing scale to geometry but not to letters and line weights', async () => {
    // A quarter inch on paper shows one foot.
    const pages = `<Pages xmlns:r="http://schemas.openxmlformats.org/officeDocument/2006/relationships"><Page ID="0"><PageSheet>${
      visioCells({ PageWidth: 3_072, PageHeight: 1_536, PageScale: 0.25, DrawingScale: 12 })}</PageSheet><Rel r:id="rId1"/></Page></Pages>`;
    const box = visioCells({ PinX: 96, PinY: 48, Width: 96, Height: 48, LineWeight: 0.02 });
    const svg = await parse({
      parts: { 'visio/pages/pages.xml': pages },
      pages: [{ shapes: shape(`${box}${RECTANGLE}<Section N="Character"><Row IX="0">${visioCells({ Size: 0.125 })}</Row></Section><Text>Two words here</Text>`) }],
    });
    expect(svg.getAttribute('viewBox')).to.equal('0 0 6144 3072');
    expect(paths(svg)[0]![0]).to.equal('M96 3024L288 3024L288 2928L96 2928L96 3024Z');
    expect(svg.querySelector('path')!.getAttribute('stroke-width')).to.equal('1.92');
    expect([...svg.querySelectorAll('text')].map((text) => [text.textContent, text.getAttribute('font-size')])).to.deep.equal([['Two words here', '12']]);
  });

  it('lets masters share one part', async () => {
    const parts = {
      'visio/masters/masters.xml': `<Masters xmlns:r="http://schemas.openxmlformats.org/officeDocument/2006/relationships">${
        ['0', '1'].map((id) => `<Master ID="${id}"><Rel r:id="rId1"/></Master>`).join('')}</Masters>`,
    };
    const svg = await parse({
      parts, masters: [shape(BOX + RECTANGLE, 'ID="5"')], pages: [{ shapes: shape('', 'ID="1" Master="0"') + shape('', 'ID="2" Master="1"') }],
    });
    expect(paths(svg).length).to.equal(2);
  });

  it('charges every use of a master for content that draws nothing', async () => {
    const uses = (count: number): VsdxSpec['pages'] => [{ shapes: shape('', 'ID="1" Master="0"').repeat(count) }];
    const blank = shape(`<Text>${' '.repeat(300_000)}</Text>`, 'ID="5"');
    expect(await failure({ masters: [blank], pages: uses(3) }), 'three blank texts').to.equal(null);
    expect(await failure({ masters: [blank], pages: uses(4) }), 'four blank texts').to.equal('LyraResourceLimitError');
    const hidden = Array.from({ length: 3_000 }, (_value, index) => `<Section N="Geometry" IX="${index}"><Cell N="NoShow" V="1"/></Section>`).join('');
    expect(await failure({ masters: [shape(hidden, 'ID="5"')], pages: uses(2_000) }), 'hidden sections').to.equal('LyraResourceLimitError');
  });

  it('refuses missing, malformed, recursive and oversized content', async () => {
    const pages = [{ shapes: shape(BOX + RECTANGLE) }];
    expect(await failure({ pages: [] }), 'no pages').to.equal('BinaryFormatError');
    expect(await failure({ pages, parts: { 'visio/pages/page1.xml': '<PageContents>' } }), 'malformed page')
      .to.be.oneOf(['BinaryFormatError', 'LyraResourceLimitError']);
    expect(await failure({ pages, parts: { 'visio/pages/page1.xml': '<!DOCTYPE a [<!ENTITY b "c">]><PageContents/>' } }), 'entities')
      .to.be.oneOf(['BinaryFormatError', 'LyraResourceLimitError']);
    // A master whose member is an instance of the same master.
    expect(await failure({
      masters: [shape(`<Shapes>${shape('', 'ID="6" Master="0"')}</Shapes>`, 'ID="5"')],
      pages: [{ shapes: shape('', 'ID="1" Master="0"') }],
    }), 'recursive master').to.equal('BinaryFormatError');
    expect(await failure({ pages: [{ shapes: shape('').repeat(20_001) }] }), 'too many shapes').to.equal('LyraResourceLimitError');
    const cut = buildVsdx({ pages });
    const error = await parseVsdx(cut.slice(0, cut.byteLength / 2), document).then(() => null, (reason: Error) => reason);
    expect(error instanceof Error).to.equal(true);
  });

  it('turns invalid numbers into defaults instead of invalid coordinates', async () => {
    const svg = await parse({ pages: [{ shapes: shape(visioCells({ PinX: 'NaN', PinY: '1e999', Width: 'x', Height: '-1', Angle: 'Infinity' }) + RECTANGLE) }] });
    expect(svg.outerHTML).to.not.match(/NaN|Infinity/);
  });
});
