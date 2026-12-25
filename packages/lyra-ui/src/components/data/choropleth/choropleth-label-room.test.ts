import { expect } from '@open-wc/testing';
import { fitChoroplethGeometry, projectChoropleth } from './choropleth-layout.js';
import type { ChoroplethRegion } from './choropleth-geometry.js';

const box = (id: string, west: number, south: number, east: number, north: number): ChoroplethRegion => ({
  id, label: id, value: 1,
  polygons: [[[[west, south], [east, south], [east, north], [west, north]]]],
}) as unknown as ChoroplethRegion;

it('draws a region too thin for any interior line, but leaves it without a label anchor', () => {
  const fit = fitChoroplethGeometry(projectChoropleth([
    box('thin', 0, 0, 1, Number.MIN_VALUE),
    box('tall', 2, 0, 4, 2),
  ]), 400, 200);
  const [thin, tall] = fit.regions;
  expect(fit.omitted.length).to.equal(0);
  expect(thin!.path).to.match(/^M.*Z$/);
  expect([thin!.labelX, thin!.labelY, thin!.labelWidth]).to.deep.equal([null, null, 0]);
  expect(tall!.labelWidth).to.be.closeTo(200, 0.001);
});
