import { expect, fixture, html } from '@open-wc/testing';
import { prepareMapImages } from './map-images.js';

it('rejects an SVG thumbnail whose aspect ratio overflows its size', async () => {
  const owner = await fixture<HTMLElement>(html`<div></div>`);
  const markup = '<svg xmlns="http://www.w3.org/2000/svg" height="100" viewBox="0 0 1e7 1e-310"><rect width="8" height="8"/></svg>';
  let decodes = 0;
  const result = await prepareMapImages(
    [{ id: 'sliver', width: 8, height: 8, pixelRatio: 1, source: { kind: 'svg', markup } }],
    { owner, signal: new AbortController().signal, isCurrent: () => true, thumbnail: { shape: 'circle' } },
    { loadSanitizer: async () => ({ sanitize: (value: string) => value }),
      rasterize: async input => { decodes += 1; return { image: new ImageData(input.width, input.height), dispose() {} }; } },
  );
  expect(result.ok).to.equal(false);
  if (!result.ok) expect(result.issue.code).to.equal('invalid-svg');
  expect(decodes).to.equal(0);
});
