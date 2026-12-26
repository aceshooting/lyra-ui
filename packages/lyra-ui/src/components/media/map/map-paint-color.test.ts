import { expect, fixture, html } from '@open-wc/testing';
import { DEFAULT_CANVAS_COLOR } from '../../../internal/canvas-color.js';
import { dataLayerColor, paintColorCache, resolvedMapPaintColor } from './map-paint-color.js';

describe('map paint colors', () => {
  it('reads tokens from the owner window and falls back where a document has none', async () => {
    const host = await fixture<HTMLElement>(html`<div data-lr-theme-scope style="--lr-color-danger: #123456; --area: #abcdef"></div>`);
    expect(dataLayerColor(host, 'danger')).to.equal('#123456');
    expect(resolvedMapPaintColor(host, 'var(--area)', true)).to.equal('#abcdef');
    const windowless = document.implementation.createHTMLDocument('').createElement('div');
    windowless.setAttribute('style', '--lr-color-danger: #123456; --area: #abcdef');
    expect(dataLayerColor(windowless, 'danger')).to.equal(DEFAULT_CANVAS_COLOR);
    expect(resolvedMapPaintColor(windowless, 'var(--area)', true)).to.not.equal('#abcdef');
  });

  it('evicts only the least recently used entry at the 512-entry cap instead of clearing the cache', async () => {
    const host = await fixture<HTMLElement>(html`<div></div>`);
    const hex = (index: number) => `#${index.toString(16).padStart(6, '0')}`;
    for (let index = 0; index < 512; index += 1) {
      expect(resolvedMapPaintColor(host, hex(index), true)).to.equal(hex(index));
    }
    const cache = paintColorCache.get(host)!;
    expect(cache.size).to.equal(512);

    // Refresh entry 0 so entry 1 becomes least recently used.
    expect(resolvedMapPaintColor(host, hex(0), true)).to.equal(hex(0));

    // Inserting entry 512 evicts only entry 1 and retains entry 0 plus the remaining 510 entries.
    expect(resolvedMapPaintColor(host, hex(512), true)).to.equal(hex(512));
    expect(cache.size).to.equal(512);
    expect(cache.has(`true:${hex(0)}`)).to.equal(true);
    expect(cache.has(`true:${hex(1)}`)).to.equal(false);
    expect(cache.has(`true:${hex(512)}`)).to.equal(true);
    expect(resolvedMapPaintColor(host, 'not-a-color', true)).to.equal(undefined);
  });
});
