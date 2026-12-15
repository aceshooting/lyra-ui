import { expect, fixture, html } from '@open-wc/testing';
import {
  createForcedColorPattern,
  FORCED_COLOR_ENCODINGS,
  forcedColorEncoding,
  renderForcedColorPattern,
} from './forced-color-chart.js';

function patternPixels(index: number): number[] {
  const pattern = createForcedColorPattern(document, index, 'rgb(255, 255, 255)', 'rgb(0, 0, 0)');
  const canvas = document.createElement('canvas');
  canvas.width = 8;
  canvas.height = 8;
  const ctx = canvas.getContext('2d')!;
  ctx.fillStyle = pattern;
  ctx.fillRect(0, 0, 8, 8);
  return Array.from(ctx.getImageData(0, 0, 8, 8).data);
}

describe('forced-color chart encodings and patterns', () => {
  it('truncates non-integer indices and wraps negative indices consistently in forcedColorEncoding()', () => {
    const count = FORCED_COLOR_ENCODINGS.length;
    expect(forcedColorEncoding(0.9).name).to.equal('solid');
    expect(forcedColorEncoding(1.9).name).to.equal('horizontal');
    expect(forcedColorEncoding(7.9).name).to.equal('checker');
    expect(forcedColorEncoding(count + 2.7).name).to.equal('vertical');
    expect(forcedColorEncoding(-0.5).name).to.equal('solid');
    expect(forcedColorEncoding(-1).name).to.equal('checker');
    expect(forcedColorEncoding(-1.9).name).to.equal('checker');
    expect(forcedColorEncoding(-2.4).name).to.equal('dots');
    expect(forcedColorEncoding(-count - 3.8).name).to.equal(FORCED_COLOR_ENCODINGS[count - 3]!.name);
    for (const nonFinite of [Number.NaN, Number.POSITIVE_INFINITY, Number.NEGATIVE_INFINITY]) {
      expect(forcedColorEncoding(nonFinite).name, String(nonFinite)).to.equal('solid');
    }
  });

  it('draws matching canvas patterns for negative and non-integer indices', () => {
    const solid = patternPixels(0);
    const horizontal = patternPixels(1);
    const vertical = patternPixels(2);
    const diagonal = patternPixels(3);
    const checker = patternPixels(7);

    expect(checker, 'checker pattern differs from solid').not.to.deep.equal(solid);
    expect(patternPixels(-1), '-1 wraps to checker').to.deep.equal(checker);
    expect(patternPixels(-9), '-9 wraps to checker').to.deep.equal(checker);
    expect(patternPixels(-1.9), '-1.9 truncates and wraps to checker').to.deep.equal(checker);
    expect(patternPixels(-6.9), '-6.9 truncates and wraps to vertical').to.deep.equal(vertical);
    expect(patternPixels(1.9), '1.9 truncates to horizontal').to.deep.equal(horizontal);
    expect(patternPixels(3.7), '3.7 truncates to diagonal').to.deep.equal(diagonal);
    expect(patternPixels(-0.5), '-0.5 truncates to solid').to.deep.equal(solid);
    expect(patternPixels(Number.NaN), 'NaN falls back to solid').to.deep.equal(solid);
  });

  it('renders matching SVG patterns for negative and non-integer indices', async () => {
    const host = await fixture<SVGSVGElement>(html`<svg><defs>
      ${renderForcedColorPattern('p-pos', 7, '#fff', '#000')}
      ${renderForcedColorPattern('p-neg', -1.9, '#fff', '#000')}
      ${renderForcedColorPattern('p-frac', 1.9, '#fff', '#000')}
      ${renderForcedColorPattern('p-one', 1, '#fff', '#000')}
    </defs></svg>`);
    const shapeMarkup = (id: string) =>
      Array.from(host.querySelector(`#${id}`)!.children)
        .slice(1)
        .map((node) => node.outerHTML)
        .join('');
    expect(shapeMarkup('p-neg')).to.equal(shapeMarkup('p-pos'));
    expect(shapeMarkup('p-frac')).to.equal(shapeMarkup('p-one'));
    expect(shapeMarkup('p-neg')).not.to.equal('');
  });
});
