import { expect } from '@open-wc/testing';
import { failureOf, TINY_PNG } from '../../../test/legacy-office-fixtures.js';
import { VectorDrawing, type Point } from './vector-drawing.js';

const at = (x: number, y: number): Point => [x, y];

it('starts a path at its first target and closes only what was drawn', () => {
  const drawing = new VectorDrawing(document);
  const [line, curve, bare] = [drawing.path(), drawing.path(), drawing.path()];
  line.line(at(1, 2));
  curve.curve(at(1, 1), at(2, 2), at(3, 3));
  curve.close();
  bare.move(at(4, 4));
  bare.close();
  expect([line, curve, bare].map((path) => [String(path), path.empty, path.closed])).to.deep.equal([
    ['M1 2L1 2', false, false], ['M1 1C1 1 2 2 3 3Z', false, true], ['M4 4', true, false],
  ]);
  drawing.draw(bare, { fill: '#000000', stroke: '#000000' });
  drawing.draw(line, { fill: null, stroke: null });
  expect(drawing.shapeCount, 'invisible shapes are left out').to.equal(0);
  drawing.draw(line, { fill: null, stroke: '#000000' });
  expect(drawing.finish(0, 0, 9, 9).querySelector('path')?.getAttribute('vector-effect')).to.equal('non-scaling-stroke');
});

it('refuses colours, numbers and sizes that are not plain values', () => {
  const draw = (run: (drawing: VectorDrawing) => unknown): string | null => failureOf(() => run(new VectorDrawing(document)));
  expect(draw((drawing) => drawing.text('a', at(0, 0), { size: 9, color: 'url(https://example.com)' }))).to.equal('BinaryFormatError');
  for (const value of [NaN, Infinity]) expect(draw((drawing) => drawing.path().line(at(value, 0)))).to.equal('BinaryFormatError');
  for (const [width, height] of [[0, 1], [1, -1], [1e9, 1], [1, 1e9], [NaN, 1]] as const) {
    expect(draw((drawing) => drawing.finish(0, 0, width, height)), `${width} by ${height}`).to.equal('BinaryFormatError');
  }
  expect(draw((drawing) => drawing.text('a'.repeat(1_000_001), at(0, 0), { size: 9, color: '#000000' }))).to.equal('LyraResourceLimitError');
});

it('clamps far coordinates and leaves out blank and sizeless text', () => {
  const drawing = new VectorDrawing(document);
  drawing.text('\x00 \x1f', at(0, 0), { size: 9, color: '#000000' });
  drawing.text('a', at(0, 0), { size: 0, color: '#000000' });
  drawing.text('kept', at(-1e12, 0), { size: 9, color: '#000000', anchor: 'start' });
  drawing.image({ mimeType: 'image/png', bytes: TINY_PNG }, [at(0, 0), at(0, 5), at(5, 0)]);
  const svg = drawing.finish(0, 0, 9, 9);
  expect([...svg.querySelectorAll('text')].map((text) => [text.textContent, text.getAttribute('x'), text.getAttribute('text-anchor')]))
    .to.deep.equal([['kept', '-10000000', null]]);
  expect(svg.querySelector('image')?.getAttribute('transform')).to.equal('matrix(0 5 5 0 0 0)');
});
