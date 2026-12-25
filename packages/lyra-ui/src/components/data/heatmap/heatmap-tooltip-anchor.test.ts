import { expect } from '@open-wc/testing';
import { heatmapTooltipAnchor } from './heatmap-scrollport.js';

const rect = { x: 40, y: 30, w: 20, h: 10 };
const size = { inline: 60, block: 24 };

it('centers the tooltip above its cell while no frame is rendered to clamp it to', () => {
  expect(heatmapTooltipAnchor(rect, null, null, size, { inline: 0, block: 0 }))
    .to.deep.equal({ style: { left: '50px', top: '30px' }, below: false });
});

it('flips below a cell at the top of its frame when there is room for it', () => {
  const base = document.createElement('div');
  base.style.cssText = 'inline-size:200px;block-size:200px;';
  document.body.append(base);
  try {
    const anchor = heatmapTooltipAnchor({ ...rect, y: 0 }, null, base, size, { inline: 0, block: 0 });
    expect(anchor.below).to.equal(true);
  } finally { base.remove(); }
});
