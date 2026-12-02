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
