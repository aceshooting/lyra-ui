import { expect } from '@open-wc/testing';
import { readCanvasRgba } from '../../../internal/canvas-color.js';
import { createSeriesColorScale, seriesPalette, translucentAreaColor } from './chart-colors.js';

describe('chart theme color resolution', () => {
  it('reads the document theme when no scope is given and the fallback ramp for a null scope', () => {
    const root = document.documentElement;
    const previous = root.style.getPropertyValue('--lr-color-chart-1');
    root.style.setProperty('--lr-color-chart-1', 'rgb(18, 52, 86)');
    try {
      const themed = seriesPalette();
      expect(themed).to.have.length(8);
      expect(themed[0]).to.equal('rgb(18, 52, 86)');
      expect(themed).to.deep.equal(seriesPalette(root));
      const fallback = seriesPalette(null);
      expect(fallback).to.have.length(8);
      expect(fallback[0]).not.to.equal(themed[0]);
    } finally {
      if (previous) root.style.setProperty('--lr-color-chart-1', previous);
      else root.style.removeProperty('--lr-color-chart-1');
    }
  });

  it('returns the requested colors unchanged where no style computation exists', () => {
    const scope = document.createElement('div');
    document.body.append(scope);
    const original = Object.getOwnPropertyDescriptor(window, 'getComputedStyle');
    try {
      Object.defineProperty(window, 'getComputedStyle', { configurable: true, writable: true, value: undefined });
      expect(translucentAreaColor(scope, 'rgb(10, 20, 30)')).to.equal('rgb(10, 20, 30)');
      expect(seriesPalette(scope)).to.deep.equal(seriesPalette(null));
    } finally {
      if (original) Object.defineProperty(window, 'getComputedStyle', original);
    }
    try {
      expect(translucentAreaColor(scope, 'rgb(10, 20, 30)')).not.to.equal('rgb(10, 20, 30)');
    } finally {
      scope.remove();
    }
  });
});

it('shares a ranked color across filters and reads the current token in each theme scope', () => {
  const order = ['Search', 'Referral', 'Direct'];
  const scale = createSeriesColorScale(order, { maxNamed: 2 });
  order.reverse();
  expect(scale.fold('Search')).to.equal('Search');
  expect(scale.fold('Direct')).to.equal(scale.otherKey);
  expect(scale.fold('New')).to.equal(scale.otherKey);
  expect(scale.colorOf('Direct')).to.equal('var(--lr-color-text-quiet)');
  const swatch = document.createElement('span');
  document.body.append(swatch);
  try {
    swatch.style.color = scale.colorOf('Referral');
    for (const color of ['rgb(34, 48, 180)', 'rgb(184, 96, 142)']) {
      swatch.style.setProperty('--lr-color-chart-2', color);
      expect(getComputedStyle(swatch).color).to.equal(color);
    }
  } finally {
    swatch.remove();
  }
});

it('resolves seriesPalette and translucentAreaColor against the target element owner window across realms', () => {
  const frame = document.createElement('iframe');
  document.body.append(frame);
  try {
    const doc = frame.contentDocument!;
    const target = doc.createElement('div');
    target.setAttribute('data-lr-theme-scope', '');
    target.style.setProperty('--lr-color-chart-1', 'rgb(77, 88, 99)');
    doc.body.append(target);
    const palette = seriesPalette(target);
    expect(palette[0]).to.equal('rgb(77, 88, 99)');
    const area = translucentAreaColor(target, 'rgb(77, 88, 99)');
    expect(area).to.not.equal('rgb(77, 88, 99)');
    // Engines serialize the mixed fill as rgba() or color(srgb ...); compare the painted pixel.
    const [r, g, b, a] = readCanvasRgba(document, area) ?? [0, 0, 0, 0];
    expect([r, g, b].map((channel, index) => Math.abs(channel - [77, 88, 99][index]!) <= 3)).to.deep.equal([true, true, true]);
    expect(a).to.be.closeTo(0.28, 0.02);
  } finally {
    frame.remove();
  }
});
