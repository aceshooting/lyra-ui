import { expect } from '@open-wc/testing';
import { drawEditorMarkup, normalizeEditorTools, snapshotEditorAnnotations } from './image-editor-markup.js';

const unreadable = (): unknown => new Proxy([], { getOwnPropertyDescriptor: () => { throw new Error('unreadable'); } });

it('reads no tools or markup from lists that cannot be inspected', () => {
  expect(normalizeEditorTools(unreadable())).to.deep.equal([]);
  expect(normalizeEditorTools(['pen', 'lasso', 'rect'])).to.deep.equal(['pen', 'rect']);
  expect(snapshotEditorAnnotations(unreadable())).to.deep.equal([]);
  expect(snapshotEditorAnnotations([null, 4, { tool: 'pen', points: unreadable() }, { tool: 'pen', points: [[1, 2]] }, { tool: 'rect', points: [[0, 0], [3, 4]] }]))
    .to.deep.equal([{ tool: 'pen', points: [[1, 2]] }, { tool: 'rect', points: [[0, 0], [3, 4]] }]);
});

it('leaves the canvas untouched without markup and paints a redaction with it', () => {
  const context = Object.assign(document.createElement('canvas'), { width: 20, height: 20 }).getContext('2d')!;
  const paint = { stroke: 'rgb(255, 0, 0)', redact: 'rgb(0, 0, 0)' };
  const alpha = (): number => context.getImageData(10, 10, 1, 1).data[3]!;
  for (const annotations of [[], [], [{ tool: 'redact' as const, points: [[2, 2], [18, 18]] as [number, number][] }]]) {
    drawEditorMarkup(context, new DOMMatrix(), { annotations, paint }, 20, 20);
    expect(alpha()).to.equal(annotations.length ? 255 : 0);
  }
});
