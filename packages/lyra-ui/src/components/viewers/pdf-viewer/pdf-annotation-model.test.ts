import { expect } from '@open-wc/testing';
import {
  createPdfAnnotationId,
  pdfViewportTransform,
  snapshotPdfAnnotation,
  snapshotPdfAnnotations,
  snapshotPdfFormValues,
} from './pdf-annotation-model.js';

describe('pdf annotation model', () => {
  it('drops annotations that are not records or lack their drawing, and keeps the usable strokes', () => {
    for (const unusable of [null, 'note', { id: 'a', kind: 'ink', page: 1, strokes: 'none' },
      { id: 'a', kind: 'signature', page: 1, rect: [0, 0, 10, 10] }]) {
      expect(snapshotPdfAnnotation(unusable) === undefined).to.equal(true);
    }
    const ink = snapshotPdfAnnotation({ id: 'a', kind: 'ink', page: 1, strokes: ['no', [[1, 2], [3], [4, 5]]] });
    expect(ink?.strokes).to.deep.equal([[[1, 2], [4, 5]]]);
    expect(snapshotPdfAnnotations({ length: 1 })).to.deep.equal({ annotations: [], dropped: 0 });
  });

  it('reads nothing from a list whose length is unreadable', () => {
    const unreadable = <T>(values: T[]): T[] => new Proxy(values, {
      getOwnPropertyDescriptor(target, key) {
        if (key === 'length') throw new Error('Unreadable');
        return Reflect.getOwnPropertyDescriptor(target, key);
      },
    });
    const note = { id: 'a', kind: 'note', page: 1, point: [1, 2] };
    expect(snapshotPdfAnnotations(unreadable([note]))).to.deep.equal({ annotations: [], dropped: 0 });
    expect(snapshotPdfFormValues({ choice: unreadable(['x']) })).to.deep.equal(
      Object.assign(Object.create(null), { choice: [] }));
  });

  it('has no form values for a record whose keys cannot be listed', () => {
    const hostile = new Proxy({ name: 'x' }, { ownKeys() { throw new Error('Unreadable'); } });
    expect(Object.keys(snapshotPdfFormValues(hostile))).to.deep.equal([]);
  });

  it('falls back to an upright page at scale 1 for a degenerate transform or scale', () => {
    const page = { width: 100, height: 200 };
    expect(pdfViewportTransform({ ...page, scale: 2, transform: [0, 0, 0, 0, 0, 0] })).to.deep.equal([2, 0, 0, -2, 0, 200]);
    for (const scale of [0, Infinity, NaN]) {
      expect(pdfViewportTransform({ ...page, scale })).to.deep.equal([1, 0, 0, -1, 0, 200]);
    }
    expect(pdfViewportTransform({ ...page, height: NaN })).to.deep.equal([1, 0, 0, -1, 0, 0]);
  });

  it('creates distinct ids where randomUUID is unavailable', () => {
    const original = Object.getOwnPropertyDescriptor(crypto, 'randomUUID');
    Object.defineProperty(crypto, 'randomUUID', { configurable: true, value: undefined });
    try {
      const ids = [createPdfAnnotationId(), createPdfAnnotationId()];
      expect(ids.every((id) => id.startsWith('pdf-annotation-'))).to.equal(true);
      expect(ids[0]).not.to.equal(ids[1]);
    } finally {
      if (original) Object.defineProperty(crypto, 'randomUUID', original);
      else Reflect.deleteProperty(crypto, 'randomUUID');
    }
  });
});
