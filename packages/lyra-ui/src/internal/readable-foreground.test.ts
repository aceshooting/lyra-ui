import { expect } from '@open-wc/testing';
import { pickReadableForeground, ReadableForegroundResolver } from './readable-foreground.js';

describe('readable foreground selection', () => {
  it('uses the best available contrast when every supplied foreground falls below AA', () => {
    expect(pickReadableForeground([255, 255, 255], [
      ['white', [255, 255, 255]], ['silver', [192, 192, 192]], ['light', [220, 220, 220]],
    ])).to.equal('silver');
    expect(pickReadableForeground([0, 0, 0], [])).to.equal(undefined);
  });

  it('recomputes the contrast of transparent fills when the theme changes', () => {
    const host = document.createElement('div');
    const resolver = new ReadableForegroundResolver(host, ['#ffffff', '#000000']);
    expect(resolver.resolve('transparent')).to.equal(undefined);
    document.body.append(host);
    try {
      host.style.setProperty('--lr-color-surface', '#ffffff');
      expect(resolver.resolve('transparent')).to.equal('#000000');
      host.style.setProperty('--lr-color-surface', '#000000');
      expect(resolver.clear()).to.equal(true);
      expect(resolver.resolve('transparent')).to.equal('#ffffff');
      expect(resolver.clear()).to.equal(true);
      expect(resolver.clear()).to.equal(false);
    } finally { host.remove(); }
  });
});

it('skips unresolved theme colors and uses a white surface fallback for a translucent fill', () => {
  const scope = document.createElement('div');
  document.body.append(scope);
  try {
    scope.style.setProperty('--lr-color-surface', 'not-a-color');
    const resolver = new ReadableForegroundResolver(scope, ['var(--missing-text-color)', '#000000', '#ffffff']);
    expect(resolver.resolve('var(--missing-fill)')).to.equal(undefined);
    expect(resolver.resolve('rgba(255,255,255,0.2)')).to.equal('#000000');
    const empty = new ReadableForegroundResolver(scope, ['var(--missing-text-color)']);
    expect(empty.resolve('#ffffff')).to.equal(undefined);
  } finally { scope.remove(); }
});

it('composites translucent foreground candidates over the background fill before scoring contrast', () => {
  expect(
    pickReadableForeground([255, 255, 255], [
      ['transparent', [0, 0, 0, 0]],
      ['faint', [0, 0, 0, 0.2]],
      ['black', [0, 0, 0, 1]],
    ]),
  ).to.equal('black');
  expect(
    pickReadableForeground([255, 255, 255], [
      ['strong', [0, 0, 0, 0.8]],
      ['black', [0, 0, 0, 1]],
    ]),
  ).to.equal('strong');

  const scope = document.createElement('div');
  document.body.append(scope);
  try {
    const resolver = new ReadableForegroundResolver(scope, ['transparent', 'rgba(0, 0, 0, 0.2)', '#000000', '#ffffff']);
    expect(resolver.resolve('#ffffff')).to.equal('#000000');
    expect(resolver.resolve('#000000')).to.equal('#ffffff');
  } finally {
    scope.remove();
  }
});

it('bounds the per-fill resolution memo so unbounded dynamic fills cannot grow memory forever', () => {
  const scope = document.createElement('div');
  document.body.append(scope);
  // Every derivation paints the fill once to read it back (opaque literal fills skip the style
  // probe), so pixel reads count the resolutions the memo did not answer.
  const proto = CanvasRenderingContext2D.prototype;
  const origGetImageData = proto.getImageData;
  let pixelReads = 0;
  proto.getImageData = function (this: CanvasRenderingContext2D, ...args: Parameters<CanvasRenderingContext2D['getImageData']>) {
    pixelReads += 1;
    return origGetImageData.apply(this, args);
  } as CanvasRenderingContext2D['getImageData'];
  try {
    const resolver = new ReadableForegroundResolver(scope, ['#000000', '#ffffff']);
    for (let index = 0; index < 520; index += 1) {
      const r = (index >> 4) & 0xff;
      const g = index & 0x0f;
      expect(resolver.resolve(`rgb(${r}, ${g}, 0)`)).to.equal('#ffffff');
    }
    // The most recent entry is still cached (no read-back).
    pixelReads = 0;
    expect(resolver.resolve('rgb(32, 7, 0)')).to.equal('#ffffff');
    expect(pixelReads).to.equal(0);

    // The oldest entry was evicted once the 512-entry cap was exceeded, so resolving it recomputes.
    pixelReads = 0;
    expect(resolver.resolve('rgb(0, 0, 0)')).to.equal('#ffffff');
    expect(pixelReads).to.be.greaterThan(0);
  } finally {
    proto.getImageData = origGetImageData;
    scope.remove();
  }
});

it('composites a translucent surface over white before painting a translucent fill on it', () => {
  const scope = document.createElement('div');
  document.body.append(scope);
  const resolver = new ReadableForegroundResolver(scope, ['#ffffff', '#000000']);
  const pick = (surface: string, fill: string) => {
    scope.style.setProperty('--lr-color-surface', surface);
    resolver.clear();
    return resolver.resolve(fill);
  };
  try {
    for (const fill of ['transparent', 'rgba(255, 255, 255, 0.2)']) {
      expect(pick('transparent', fill), `${fill} on a transparent surface`).to.equal('#000000');
      expect(pick('rgba(0, 0, 0, 0.1)', fill), `${fill} on a faint surface`).to.equal('#000000');
    }
    expect(pick('rgba(0, 0, 0, 0.9)', 'transparent'), 'a nearly opaque dark surface stays dark').to.equal('#ffffff');
  } finally { scope.remove(); }
});
