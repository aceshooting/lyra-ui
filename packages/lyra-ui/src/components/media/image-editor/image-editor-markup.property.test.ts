import { expect } from '@open-wc/testing';
import * as fc from 'fast-check';
import { propertyRuns } from '../../../../test/property-options.js';
import { normalizeEditorTools, sameEditorAnnotations, snapshotEditorAnnotations } from './image-editor-markup.js';

it('snapshots arbitrary annotation data into frozen, finite, idempotent markup', async () => {
  const coordinate = fc.oneof(fc.double(), fc.constant(Number.NaN), fc.string());
  const shape = fc.record({
    tool: fc.constantFrom('pen', 'rect', 'arrow', 'redact', 'laser', 3),
    points: fc.array(fc.oneof(fc.tuple(coordinate, coordinate), fc.constant(null)), { maxLength: 6 }),
  });
  await fc.assert(fc.property(fc.array(shape, { maxLength: 8 }), input => {
    const annotations = snapshotEditorAnnotations(input);
    expect(sameEditorAnnotations(annotations, snapshotEditorAnnotations(JSON.parse(JSON.stringify(annotations))))).to.equal(true);
    expect(Object.isFrozen(annotations)).to.equal(true);
    for (const annotation of annotations) {
      expect(['pen', 'rect', 'arrow', 'redact']).to.include(annotation.tool);
      expect(annotation.tool === 'pen' ? annotation.points.length >= 1 : annotation.points.length === 2).to.equal(true);
      expect(annotation.points.every(([x, y]) => Number.isFinite(x) && Number.isFinite(y))).to.equal(true);
    }
  }), propertyRuns());
});

it('keeps distinct known tools in caller order', async () => {
  await fc.assert(fc.property(fc.array(fc.constantFrom('pen', 'rect', 'arrow', 'redact', 'eraser', '')), tokens => {
    const tools = normalizeEditorTools(tokens.join(' '));
    expect(new Set(tools).size).to.equal(tools.length);
    expect(tools).to.deep.equal([...new Set(tokens)].filter(token => ['pen', 'rect', 'arrow', 'redact'].includes(token)));
  }), propertyRuns());
});
