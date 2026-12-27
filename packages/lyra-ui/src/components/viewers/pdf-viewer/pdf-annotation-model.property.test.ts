import { expect } from '@open-wc/testing';
import * as fc from 'fast-check';
import { propertyRuns } from '../../../../test/property-options.js';
import {
  PDF_ANNOTATION_LIMITS,
  pdfAnnotationBounds,
  pdfToViewportPoint,
  pdfViewportTransform,
  snapshotPdfAnnotations,
  snapshotPdfFormValues,
  viewportBoxToPdfRect,
  viewportToPdfPoint,
  type PdfTransform,
} from './pdf-annotation-model.js';

const finite = fc.double({ min: -2000, max: 2000, noNaN: true, noDefaultInfinity: true });

/** pdf.js viewport transforms for the four page rotations at a given scale. */
function rotationTransform(rotation: 0 | 90 | 180 | 270, scale: number, width: number, height: number): PdfTransform {
  switch (rotation) {
    case 0: return [scale, 0, 0, -scale, 0, height * scale];
    case 90: return [0, scale, scale, 0, 0, 0];
    case 180: return [-scale, 0, 0, scale, width * scale, 0];
    case 270: return [0, -scale, -scale, 0, height * scale, width * scale];
  }
}

it('round-trips user-space points through every rotation and zoom', async () => {
  await fc.assert(fc.property(
    fc.constantFrom(0, 90, 180, 270), fc.double({ min: 0.25, max: 4, noNaN: true }), finite, finite,
    (rotation, scale, x, y) => {
      const transform = rotationTransform(rotation as 0 | 90 | 180 | 270, scale, 612, 792);
      const [rx, ry] = viewportToPdfPoint(transform, pdfToViewportPoint(transform, [x, y]));
      expect(Math.abs(rx - x) < 1e-6 && Math.abs(ry - y) < 1e-6, `${rotation} ${scale}`).to.equal(true);
    },
  ), propertyRuns());
});

it('maps a viewport box back to a normalized user-space rect independent of zoom', async () => {
  await fc.assert(fc.property(
    fc.constantFrom(0, 90, 180, 270), fc.double({ min: 0.25, max: 4, noNaN: true }), finite, finite, finite, finite,
    (rotation, scale, x1, y1, x2, y2) => {
      const unit = rotationTransform(rotation as 0 | 90 | 180 | 270, 1, 612, 792);
      const scaled = rotationTransform(rotation as 0 | 90 | 180 | 270, scale, 612, 792);
      const a = viewportBoxToPdfRect(unit, [x1, y1], [x2, y2]);
      const b = viewportBoxToPdfRect(scaled, [x1 * scale, y1 * scale], [x2 * scale, y2 * scale]);
      expect(a[0] <= a[2] && a[1] <= a[3]).to.equal(true);
      expect(a.every((value, index) => Math.abs(value - b[index]!) < 1e-6)).to.equal(true);
    },
  ), propertyRuns());
});

it('falls back to the unrotated transform for a viewport without a usable one', () => {
  expect(pdfViewportTransform({ width: 400, height: 600, scale: 2 })).to.deep.equal([2, 0, 0, -2, 0, 600]);
  expect(pdfViewportTransform({ width: 400, height: 600, scale: 2, transform: [0, 0, 0, 0, 0, 0] })).to.deep.equal([2, 0, 0, -2, 0, 600]);
});

it('snapshots arbitrary annotation data into frozen, finite, unique, idempotent records', async () => {
  const coordinate = fc.oneof(finite, fc.constant(Number.NaN), fc.constant(Infinity), fc.string());
  const point = fc.oneof(fc.tuple(coordinate, coordinate), fc.constant(null));
  const record = fc.record({
    id: fc.oneof(fc.constantFrom('a', 'b', 'c'), fc.constant(''), fc.integer()),
    kind: fc.constantFrom('highlight', 'ink', 'rect', 'note', 'signature', 'circle', 1),
    page: fc.oneof(fc.integer({ min: -1, max: 5 }), fc.constant(1.5), fc.constant('1')),
    text: fc.option(fc.string(), { nil: undefined }),
    rect: fc.oneof(fc.tuple(coordinate, coordinate, coordinate, coordinate), fc.constant(null)),
    rects: fc.array(fc.tuple(coordinate, coordinate, coordinate, coordinate), { maxLength: 3 }),
    point,
    strokes: fc.array(fc.array(point, { maxLength: 4 }), { maxLength: 3 }),
  }, { requiredKeys: ['id', 'kind', 'page'] });
  await fc.assert(fc.property(fc.array(record, { maxLength: 8 }), (input) => {
    const { annotations, dropped } = snapshotPdfAnnotations(input);
    expect(annotations.length + dropped).to.equal(input.length);
    expect(new Set(annotations.map((annotation) => annotation.id)).size).to.equal(annotations.length);
    expect(Object.isFrozen(annotations)).to.equal(true);
    for (const annotation of annotations) {
      expect(Object.isFrozen(annotation)).to.equal(true);
      expect(Number.isSafeInteger(annotation.page) && annotation.page >= 1).to.equal(true);
      const numbers = [annotation.rect ?? [], ...(annotation.rects ?? []), annotation.point ?? [], ...(annotation.strokes ?? []).flat()].flat();
      expect(numbers.every((value) => Number.isFinite(value))).to.equal(true);
      if (annotation.kind === 'signature') expect(numbers.slice(4).every((value) => value >= 0 && value <= 1)).to.equal(true);
    }
    const again = snapshotPdfAnnotations(JSON.parse(JSON.stringify(annotations)));
    expect(again.annotations).to.deep.equal(annotations);
  }), propertyRuns());
});

it('caps admission and keeps form values in a null-prototype record of own string keys', async () => {
  const many = Array.from({ length: PDF_ANNOTATION_LIMITS.annotations + 5 }, (_, index) => ({ id: `n${index}`, kind: 'note', page: 1, point: [1, 1] }));
  const snapshot = snapshotPdfAnnotations(many);
  expect([snapshot.annotations.length, snapshot.dropped]).to.deep.equal([PDF_ANNOTATION_LIMITS.annotations, 5]);
  await fc.assert(fc.property(fc.dictionary(fc.string(), fc.oneof(fc.string(), fc.boolean(), fc.array(fc.oneof(fc.string(), fc.integer())), fc.integer())), (input) => {
    const values = snapshotPdfFormValues(input);
    expect(Object.getPrototypeOf(values)).to.equal(null);
    for (const [key, value] of Object.entries(values)) {
      expect(Object.hasOwn(input, key)).to.equal(true);
      expect(typeof value === 'string' || typeof value === 'boolean' || (Array.isArray(value) && value.every((item) => typeof item === 'string'))).to.equal(true);
    }
  }), propertyRuns());
});

it('keeps middle-sized admitted strokes renderable', () => {
  const points = Array.from({ length: 2048 }, (_, i) => [i % 200, i % 300] as const);
  const strokes = Array.from({ length: 100 }, () => points);
  expect(pdfAnnotationBounds({ id: 'ink', page: 1, kind: 'ink', strokes })).to.deep.equal([0, 0, 199, 299]);
});
