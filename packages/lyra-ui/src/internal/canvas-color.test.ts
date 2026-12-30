import { expect } from '@open-wc/testing';
import { readCanvasRgba, resolveCanvasColor, resolveCanvasColors, toRgbaString } from './canvas-color.js';
import { setForcedColors } from '../../test/wtr-media.js';

/** Counts probe insertions, which is what makes a resolution expensive: each one forces a
 *  synchronous style recalculation. */
function countingScope(): { scope: HTMLElement; probes: () => number; dispose: () => void } {
  const scope = document.createElement('div');
  document.body.append(scope);
  let probes = 0;
  const original = scope.append.bind(scope);
  scope.append = ((...nodes: (Node | string)[]) => {
    probes += 1;
    original(...nodes);
  }) as HTMLElement['append'];
  return { scope, probes: () => probes, dispose: () => scope.remove() };
}

it('resolves a repeated color once per distinct string, preserving order', () => {
  const { scope, probes, dispose } = countingScope();
  try {
    const authored = Array.from({ length: 60 }, (_, i) => (i % 2 === 0 ? 'red' : 'lime'));
    const resolved = resolveCanvasColors(scope, authored, 'transparent');

    expect(resolved).to.have.length(60);
    // Two distinct colors -- not 60 -- however long the array is.
    expect(probes()).to.equal(2);
    expect(resolved[0]).to.equal(resolved[2]);
    expect(resolved[0]).to.not.equal(resolved[1]);
  } finally {
    dispose();
  }
});

it('resolves opaque hex and integer rgb() literals without a probe, exactly as the probe would', () => {
  const { scope, probes, dispose } = countingScope();
  const probe = document.createElement('span');
  document.body.append(probe);
  try {
    for (const color of ['#0a0', '#00AA00', ' #123456 ', 'rgb(1, 2, 3)', 'RGB(10 20 30)', 'rgb( 255 ,0, 7 )']) {
      probe.style.backgroundColor = color.trim();
      expect(resolveCanvasColor(scope, color, 'fallback'), color).to.equal(getComputedStyle(probe).backgroundColor);
    }
    expect(probes()).to.equal(0);
    for (const color of ['#0a08', 'rgb(256, 0, 0)', 'rgb(1.5, 2, 3)', 'rgb(1, 2, 3, 0.5)']) resolveCanvasColor(scope, color, 'fallback');
    expect(probes()).to.equal(4);
    // CSS rejects mixed separators, so these are invalid colours and resolve to the fallback.
    for (const color of ['rgb(10, 20 30)', 'rgb(10 20, 30)']) {
      expect(resolveCanvasColor(scope, color, 'fallback'), color).to.equal('fallback');
    }
  } finally {
    probe.remove();
    dispose();
  }
});

it('agrees with the scalar resolver for every entry', () => {
  const { scope, dispose } = countingScope();
  try {
    const authored = ['#ff0000', 'rebeccapurple', 'not-a-color', 'rgb(0, 128, 0)'];
    const batch = resolveCanvasColors(scope, authored, 'transparent');
    const scalar = authored.map((color) => resolveCanvasColor(scope, color, 'transparent'));
    expect(batch).to.deep.equal(scalar);
  } finally {
    dispose();
  }
});

it('falls back per entry without poisoning the entries around it', () => {
  const { scope, dispose } = countingScope();
  try {
    const resolved = resolveCanvasColors(scope, ['#ff0000', 'definitely-not-a-color'], 'transparent');
    expect(resolved[0]).to.not.equal('transparent');
    expect(resolved[1]).to.equal('transparent');
  } finally {
    dispose();
  }
});

it('returns an empty array for empty input without probing at all', () => {
  const { scope, probes, dispose } = countingScope();
  try {
    expect(resolveCanvasColors(scope, [], 'transparent')).to.deep.equal([]);
    expect(probes()).to.equal(0);
  } finally {
    dispose();
  }
});

it('resolves currentColor, inherit and unset to the scope\'s own computed color without probing', () => {
  const { scope, probes, dispose } = countingScope();
  try {
    scope.style.color = 'rgb(10, 20, 30)';
    for (const keyword of ['currentColor', ' INHERIT ', 'unset']) {
      expect(resolveCanvasColor(scope, keyword, 'transparent'), keyword).to.equal('rgb(10, 20, 30)');
    }
    expect(probes()).to.equal(0);
  } finally {
    dispose();
  }
});

it('uses the fallback for a color keyword when the scope has no computed style', () => {
  const detached = document.createElement('div');
  expect(resolveCanvasColor(detached, 'currentColor', '#123456')).to.equal('#123456');
});

it('resolves custom properties and color-mix expressions referencing currentColor against scope color', () => {
  const { scope, dispose } = countingScope();
  try {
    scope.style.color = 'rgb(200, 40, 20)';
    scope.style.setProperty('--custom-current-color', 'currentColor');

    expect(resolveCanvasColor(scope, 'var(--custom-current-color)', '#000000')).to.equal('rgb(200, 40, 20)');

    const mixed = resolveCanvasColor(scope, 'color-mix(in srgb, currentColor 50%, transparent)', '#000000');
    const rgba = readCanvasRgba(document, mixed);
    expect(rgba).to.not.equal(undefined);
    expect(rgba![0]).to.be.closeTo(200, 2);
    expect(rgba![1]).to.be.closeTo(40, 2);
    expect(rgba![2]).to.be.closeTo(20, 2);
    expect(rgba![3]).to.be.closeTo(0.5, 0.02);
  } finally {
    dispose();
  }
});

it('disambiguates true transparent colors from IACVT custom properties without false positives', () => {
  const { scope, dispose } = countingScope();
  try {
    scope.style.color = 'rgb(10, 20, 30)';
    scope.style.setProperty('--valid-transparent', 'transparent');
    scope.style.setProperty('--invalid-token', '12px');

    expect(resolveCanvasColor(scope, 'transparent', '#ff0000')).to.equal('rgba(0, 0, 0, 0)');
    expect(resolveCanvasColor(scope, 'rgba(0, 0, 0, 0)', '#ff0000')).to.equal('rgba(0, 0, 0, 0)');
    expect(resolveCanvasColor(scope, 'var(--valid-transparent)', '#ff0000')).to.equal('rgba(0, 0, 0, 0)');
    expect(resolveCanvasColor(scope, 'var(--missing)', '#ff0000')).to.equal('#ff0000');
    expect(resolveCanvasColor(scope, 'var(--invalid-token)', '#ff0000')).to.equal('#ff0000');
    expect(resolveCanvasColor(scope, 'rgb(1, 2, 3)', '#ff0000')).to.equal('rgb(1, 2, 3)');

    // A scope whose own color is genuinely transparent still resolves currentColor tokens as transparent.
    scope.style.color = 'rgba(0, 0, 0, 0)';
    scope.style.setProperty('--custom-current-color', 'currentColor');
    expect(resolveCanvasColor(scope, 'var(--custom-current-color)', '#ff0000')).to.equal('rgba(0, 0, 0, 0)');
  } finally {
    dispose();
  }
});

for (const typedStyles of [true, false]) {
  it(`stops a canvas color fallback chain at a defined empty custom property, ${typedStyles ? 'with' : 'without'} computedStyleMap()`, () => {
    const { scope, dispose } = countingScope();
    // An engine without typed styles is asked for the names in its computed style instead.
    if (!typedStyles) Object.defineProperty(scope, 'computedStyleMap', { configurable: true, value: undefined });
    try {
      scope.style.setProperty('--backup', '#f00');
      const resolve = () => resolveCanvasColor(scope, 'var(--primary, var(--backup))', '#123456');
      expect(resolve()).to.equal('rgb(255, 0, 0)');
      scope.style.setProperty('--primary', 'var(--missing,)');
      expect(resolve()).to.equal('#123456');
      scope.style.setProperty('--primary', 'var(--missing)');
      expect(resolve()).to.equal('rgb(255, 0, 0)');
      scope.style.setProperty('--primary', 'transparent');
      expect(resolve()).to.equal('rgba(0, 0, 0, 0)');
    } finally {
      dispose();
    }
  });
}

it('resolves a token color to its authored value while forced colors are active', async function () {
  await setForcedColors('active');
  const scope = document.createElement('div');
  scope.style.setProperty('--canvas-color-test-token', 'rgb(40, 50, 60)');
  document.body.append(scope);
  try {
    // Engines that only match the media query without forcing any color cannot exercise the
    // probe's opt-out; an independent background probe tells the two apart.
    const control = document.createElement('span');
    control.style.backgroundColor = 'rgb(40, 50, 60)';
    scope.append(control);
    const forced = getComputedStyle(control).backgroundColor !== 'rgb(40, 50, 60)';
    control.remove();
    if (!forced) this.skip();

    expect(resolveCanvasColor(scope, 'var(--canvas-color-test-token)', 'rgb(1, 1, 1)')).to.equal('rgb(40, 50, 60)');
    expect(resolveCanvasColor(scope, 'rgb(200, 10, 20)', 'rgb(1, 1, 1)')).to.equal('rgb(200, 10, 20)');
    expect(resolveCanvasColor(scope, 'var(--canvas-color-test-missing)', 'rgb(1, 1, 1)')).to.equal('rgb(1, 1, 1)');
  } finally {
    scope.remove();
    await setForcedColors('none');
  }
});

describe('readCanvasRgba', () => {
  it('reads hex, named, hsl and color-mix colors as sRGB', () => {
    expect(readCanvasRgba(document, '#ff0000')).to.deep.equal([255, 0, 0, 1]);
    expect(readCanvasRgba(document, 'rebeccapurple')).to.deep.equal([102, 51, 153, 1]);
    expect(readCanvasRgba(document, 'hsl(120 100% 50%)')).to.deep.equal([0, 255, 0, 1]);
    const mixed = readCanvasRgba(document, 'color-mix(in srgb, red 50%, blue 50%)')!;
    expect(mixed[0]).to.be.closeTo(128, 1);
    expect(mixed[2]).to.be.closeTo(128, 1);
  });
  it('keeps alpha', () => {
    expect(readCanvasRgba(document, 'rgb(0 0 0 / 0.5)')![3]).to.be.closeTo(0.5, 0.01);
    expect(readCanvasRgba(document, 'transparent')![3]).to.equal(0);
  });
  it('returns undefined for invalid values and unresolved variables', () => {
    expect(readCanvasRgba(document, 'not-a-color')).to.equal(undefined);
    expect(readCanvasRgba(document, 'var(--missing)')).to.equal(undefined);
    expect(readCanvasRgba(document, '')).to.equal(undefined);
  });
  it('does not mistake a color equal to a probe base for invalid', () => {
    expect(readCanvasRgba(document, '#010203')).to.deep.equal([1, 2, 3, 1]);
  });
  it('fails closed on an unreadable canvas and reads a short pixel buffer as zeros', () => {
    const originalGetImageData = CanvasRenderingContext2D.prototype.getImageData;
    try {
      CanvasRenderingContext2D.prototype.getImageData = () => {
        throw new DOMException('Canvas pixels are unavailable', 'SecurityError');
      };
      expect(readCanvasRgba(document, '#ff0000')).to.equal(undefined);
      CanvasRenderingContext2D.prototype.getImageData = () =>
        ({ colorSpace: 'srgb', data: new Uint8ClampedArray(0), height: 0, width: 0 }) as ImageData;
      expect(readCanvasRgba(document, '#ff0000')).to.deep.equal([0, 0, 0, 0]);
    } finally {
      CanvasRenderingContext2D.prototype.getImageData = originalGetImageData;
    }
  });
  it('reuses one readback canvas per document across colours', () => {
    const frame = document.createElement('iframe');
    document.body.append(frame);
    try {
      const doc = frame.contentDocument!;
      const original = doc.createElementNS;
      let created = 0;
      doc.createElementNS = function (this: Document, ...args: Parameters<Document['createElementNS']>) {
        created += 1;
        return original.apply(this, args);
      } as Document['createElementNS'];
      expect(readCanvasRgba(doc, '#ff0000')).to.deep.equal([255, 0, 0, 1]);
      expect(readCanvasRgba(doc, '#00ff00')).to.deep.equal([0, 255, 0, 1]);
      expect(readCanvasRgba(doc, 'blue')).to.deep.equal([0, 0, 255, 1]);
      expect(created).to.equal(1);
    } finally {
      frame.remove();
    }
  });
  it('replaces a failed document canvas and keeps its replacement when a supplied context fails', () => {
    const doc = document.implementation.createHTMLDocument();
    const unreadable = doc.createElement('canvas').getContext('2d')!;
    unreadable.getImageData = () => { throw new DOMException('Canvas pixels are unavailable', 'SecurityError'); };
    const createElementNS = doc.createElementNS.bind(doc);
    let created = 0;
    doc.createElementNS = ((...args: Parameters<Document['createElementNS']>) =>
      ++created === 1 ? unreadable.canvas : createElementNS(...args)) as Document['createElementNS'];

    expect(readCanvasRgba(doc, 'red')).to.equal(undefined);
    expect(readCanvasRgba(doc, 'blue')).to.deep.equal([0, 0, 255, 1]);
    expect(readCanvasRgba(doc, 'red', unreadable)).to.equal(undefined);
    expect(readCanvasRgba(doc, 'lime')).to.deep.equal([0, 255, 0, 1]);
    expect(created).to.equal(2);
  });
  it('reads through a supplied context and restores its drawing state', () => {
    const canvas = document.createElement('canvas');
    const ctx = canvas.getContext('2d', { willReadFrequently: true })!;
    ctx.globalAlpha = 0.25;
    ctx.globalCompositeOperation = 'multiply';
    ctx.setTransform(4, 0, 0, 4, 9, 9);
    ctx.fillStyle = '#123456';
    expect(readCanvasRgba(document, '#ff8000', ctx)).to.deep.equal([255, 128, 0, 1]);
    expect(ctx.globalAlpha).to.equal(0.25);
    expect(ctx.globalCompositeOperation).to.equal('multiply');
    expect(ctx.getTransform().a).to.equal(4);
    expect(ctx.fillStyle).to.equal('#123456');
  });
  it('returns undefined for a document whose canvas has no 2D context', () => {
    const frame = document.createElement('iframe');
    document.body.append(frame);
    try {
      const view = frame.contentWindow as unknown as { HTMLCanvasElement: typeof HTMLCanvasElement };
      view.HTMLCanvasElement.prototype.getContext = () => null;
      expect(readCanvasRgba(frame.contentDocument!, '#ff0000')).to.equal(undefined);
      expect(readCanvasRgba(frame.contentDocument!, '#ff0000')).to.equal(undefined);
    } finally {
      frame.remove();
    }
  });
  it('serializes to rgb/rgba strings', () => {
    expect(toRgbaString([1, 2, 3, 1])).to.equal('rgb(1, 2, 3)');
    expect(toRgbaString([1, 2, 3, 0.5])).to.equal('rgba(1, 2, 3, 0.5)');
    expect(toRgbaString([300, -4, NaN, 2])).to.equal('rgb(255, 0, 0)');
  });
});

it('treats a missing alpha as opaque and a missing canvas context as no colour', () => {
  expect(toRgbaString([1, 2, 3, Number.NaN])).to.equal('rgb(1, 2, 3)');
  const doc = document.implementation.createHTMLDocument('');
  const create = doc.createElementNS.bind(doc);
  doc.createElementNS = ((namespace: string, name: string) => {
    const element = create(namespace, name);
    if (name === 'canvas') (element as HTMLCanvasElement).getContext = () => null;
    return element;
  }) as typeof doc.createElementNS;
  expect(readCanvasRgba(doc, 'red')).to.equal(undefined);
});
