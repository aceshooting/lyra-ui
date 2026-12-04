import { expect } from '@open-wc/testing';
import type { LyraChartAnnotation } from './chart-types.js';
import { planLiteChartAnnotationLabels } from './lite-chart-annotations.js';

const axis = { min: 0, max: 100, position: (value: number) => value };
const marker = (value: number, label: string): LyraChartAnnotation => ({ axis: 'x', value, label });

it('stacks overflowing labels into the row that ends earliest once maxRows are in use', () => {
  const annotations = [marker(40, 'First label'), marker(45, 'Second label'), marker(50, 'Third label')];
  const plan = planLiteChartAnnotationLabels(annotations, { x: axis, left: 0, width: 100, fontSize: 10 }, 2);
  expect(plan.rows).to.equal(2);
  const rows = annotations.map(annotation => plan.placements.get(annotation)!.row);
  // The third label overlaps both rows; it joins row 0, whose last label ends earliest.
  expect(rows).to.deep.equal([0, 1, 0]);
  const [first, , third] = annotations.map(annotation => plan.placements.get(annotation)!);
  // Row neighbours split the space between their centres instead of overlapping.
  expect(first!.right).to.be.at.most(third!.left);
  expect(first!.left).to.be.at.least(0);
  expect(third!.right).to.be.at.most(100);
});

it('sizes wide CJK glyphs at a full em and keeps a zero-width row inside its collapsed lane', () => {
  const wide = [marker(20, '東京'), marker(80, 'Tokyo')];
  const roomy = planLiteChartAnnotationLabels(wide, { x: axis, left: 0, width: 100, fontSize: 10 }, 1);
  const cjk = roomy.placements.get(wide[0]!)!;
  // 2 CJK glyphs estimate 20px, so the lane boundary sits 20 / (20 + 30) of the way to the next centre.
  expect(cjk.right).to.be.closeTo(20 + 60 * (20 / 50) - 2, 1e-9);
  // A plot too narrow for any label leaves every label zero-width.
  const narrow = planLiteChartAnnotationLabels(wide, { x: { min: 0, max: 100, position: value => value / 25 }, left: 0, width: 4, fontSize: 10 }, 1);
  expect(narrow.rows).to.equal(1);
  const [left, right] = wide.map(annotation => narrow.placements.get(annotation)!);
  expect([left!.row, right!.row]).to.deep.equal([0, 0]);
  // The collapsed lane clamps both neighbours to its single point instead of inverting.
  expect([left!.left, left!.right, right!.left, right!.right]).to.deep.equal([2, 2, 2, 2]);
});
