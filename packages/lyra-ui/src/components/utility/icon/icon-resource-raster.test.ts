import { expect } from '@open-wc/testing';
import { __clearIconResourceCacheForTesting, acquireSanitizedIconResource, acquireSanitizedInlineIconResource } from './icon-resource.js';

const PIXEL = 'data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mNkYAAAAAYAAjCB0C8AAAAASUVORK5CYII=';

// Passive SVG documents may keep an inline raster image, but an icon is a single resource: the
// embedded raster loses every source attribute, while same-document fragment references stay.
const SVG = `<svg xmlns="http://www.w3.org/2000/svg" xmlns:xlink="http://www.w3.org/1999/xlink" viewBox="0 0 4 4">
  <defs><path id="dot" d="M0 0h1v1H0z"/></defs>
  <image href="${PIXEL}" width="4" height="4"/>
  <image xlink:href="${PIXEL}" src="${PIXEL}" width="4" height="4"/>
  <use href="#dot"/>
</svg>`;

describe('icon resource raster sinks', () => {
  beforeEach(() => __clearIconResourceCacheForTesting());
  after(() => __clearIconResourceCacheForTesting());

  const sinks = (node: SVGSVGElement) => [...node.querySelectorAll('image')].map(image => [
    image.getAttribute('href'), image.getAttributeNS('http://www.w3.org/1999/xlink', 'href'), image.getAttribute('src'),
  ]);

  it('drops inline raster sources from a fetched icon but keeps local use references', async () => {
    const view = { document, fetch: () => Promise.resolve(new Response(SVG)) } as unknown as Window & typeof globalThis;
    const lease = acquireSanitizedIconResource({ url: '/raster.svg', view });
    const node = (await lease.promise)!;
    expect(sinks(node)).to.deep.equal([[null, null, null], [null, null, null]]);
    expect(node.querySelector('use')!.getAttribute('href')).to.equal('#dot');
    lease.release();
  });

  it('applies the same rule to a bundled icon document', async () => {
    const lease = acquireSanitizedInlineIconResource(SVG);
    const node = (await lease.promise)!;
    expect(sinks(node)).to.deep.equal([[null, null, null], [null, null, null]]);
    lease.release();
  });
});
