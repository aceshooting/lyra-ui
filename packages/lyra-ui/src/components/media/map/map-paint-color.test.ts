import { expect, fixture, html } from '@open-wc/testing';
import { DEFAULT_CANVAS_COLOR } from '../../../internal/canvas-color.js';
import { dataLayerColor, resolvedMapPaintColor } from './map-paint-color.js';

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

  it('keeps resolving colors correctly after many distinct ones', async () => {
    const host = await fixture<HTMLElement>(html`<div></div>`);
    const hex = (index: number) => `#${index.toString(16).padStart(6, '0')}`;
    for (let index = 0; index < 520; index += 1) expect(resolvedMapPaintColor(host, hex(index), true)).to.equal(hex(index));
    expect(resolvedMapPaintColor(host, hex(0), true)).to.equal(hex(0));
    expect(resolvedMapPaintColor(host, 'not-a-color', true)).to.equal(undefined);
  });
});
