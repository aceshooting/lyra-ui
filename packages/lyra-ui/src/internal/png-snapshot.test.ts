import { expect } from '@open-wc/testing';
import { PngSnapshotController } from './png-snapshot.js';
import { encodeSnapshotPng } from './png-encode.js';

function makeImageCanvas(width = 16, height = 12): HTMLCanvasElement {
  const canvas = document.createElement('canvas');
  canvas.width = width;
  canvas.height = height;
  const ctx = canvas.getContext('2d')!;
  ctx.fillStyle = 'rgb(20, 40, 60)';
  ctx.fillRect(0, 0, width, height);
  return canvas;
}

describe('png-snapshot temporary canvas disposal', () => {
  it('releases the temporary background canvas in encodeSnapshotPng without modifying the caller canvas', () => {
    const source = makeImageCanvas(20, 10);
    const created: HTMLCanvasElement[] = [];
    const originalCreateElement = document.createElement.bind(document);
    document.createElement = ((tagName: string, options?: ElementCreationOptions) => {
      const el = originalCreateElement(tagName, options);
      if (tagName.toLowerCase() === 'canvas') created.push(el as HTMLCanvasElement);
      return el;
    }) as typeof document.createElement;

    try {
      const plain = encodeSnapshotPng(source);
      expect(plain.startsWith('data:image/png;base64,')).to.equal(true);
      expect(created).to.have.lengthOf(0);
      expect([source.width, source.height]).to.deep.equal([20, 10]);

      const withBg = encodeSnapshotPng(source, 'rgb(255, 255, 255)');
      expect(withBg.startsWith('data:image/png;base64,')).to.equal(true);
      expect(created).to.have.lengthOf(1);
      expect([created[0]!.width, created[0]!.height], 'temporary background canvas is released').to.deep.equal([0, 0]);
      expect([source.width, source.height], 'caller image canvas keeps its dimensions').to.deep.equal([20, 10]);
    } finally {
      document.createElement = originalCreateElement;
      source.width = 0;
      source.height = 0;
    }
  });

  it('releases the temporary background canvas when encoding fails', () => {
    const source = makeImageCanvas(16, 16);
    const created: HTMLCanvasElement[] = [];
    const originalCreateElement = document.createElement.bind(document);
    document.createElement = ((tagName: string, options?: ElementCreationOptions) => {
      const el = originalCreateElement(tagName, options);
      if (tagName.toLowerCase() === 'canvas') {
        const canvas = el as HTMLCanvasElement;
        canvas.toDataURL = () => 'data:,';
        created.push(canvas);
      }
      return el;
    }) as typeof document.createElement;

    try {
      expect(() => encodeSnapshotPng(source, 'rgb(0, 0, 0)')).to.throw(DOMException);
      expect(created).to.have.lengthOf(1);
      expect([created[0]!.width, created[0]!.height], 'failed temporary canvas is still released').to.deep.equal([0, 0]);
      expect([source.width, source.height]).to.deep.equal([16, 16]);
    } finally {
      document.createElement = originalCreateElement;
      source.width = 0;
      source.height = 0;
    }
  });

  it('releases both the render canvas and legend-composited canvas in PngSnapshotController.capture()', async () => {
    const host = document.createElement('div');
    document.body.append(host);
    const controller = new PngSnapshotController();
    let capturedCanvas: HTMLCanvasElement | undefined;
    let compositedCanvas: HTMLCanvasElement | undefined;

    try {
      const png = await controller.capture(host, { width: 24, height: 18, includeLegend: true, background: 'rgb(10, 20, 30)' }, {
        ready: async () => 'renderer',
        allocation: () => ({ width: 24, height: 18 }),
        legend: async () => (_h, plot) => {
          compositedCanvas = makeImageCanvas(plot.width, plot.height + 10);
          return compositedCanvas;
        },
        draw: (_renderer, canvas, encode) => {
          capturedCanvas = canvas;
          expect([canvas.width, canvas.height]).to.deep.equal([24, 18]);
          return encode();
        },
      });
      expect(png.startsWith('data:image/png;base64,')).to.equal(true);
      expect([capturedCanvas!.width, capturedCanvas!.height], 'render canvas released after capture').to.deep.equal([0, 0]);
      expect([compositedCanvas!.width, compositedCanvas!.height], 'composited canvas released after capture').to.deep.equal([0, 0]);

      // Error path inside draw/encode still releases both canvases.
      let failingCanvas: HTMLCanvasElement | undefined;
      let failingComposited: HTMLCanvasElement | undefined;
      let caught: unknown;
      try {
        await controller.capture(host, { width: 20, height: 14, includeLegend: true }, {
          ready: async () => 'renderer',
          allocation: () => ({ width: 20, height: 14 }),
          legend: async () => (_h, plot) => {
            failingComposited = makeImageCanvas(plot.width, plot.height + 8);
            failingComposited.toDataURL = () => 'data:,';
            return failingComposited;
          },
          draw: (_renderer, canvas, encode) => {
            failingCanvas = canvas;
            return encode();
          },
        });
      } catch (error) {
        caught = error;
      }
      expect(caught instanceof DOMException).to.equal(true);
      expect([failingCanvas!.width, failingCanvas!.height], 'render canvas released on failure').to.deep.equal([0, 0]);
      expect([failingComposited!.width, failingComposited!.height], 'composited canvas released on failure').to.deep.equal([0, 0]);
    } finally {
      controller.disconnect();
      host.remove();
    }
  });
});

it('refuses a background when the browser gives no drawing context', () => {
  const source = makeImageCanvas(8, 8);
  const original = HTMLCanvasElement.prototype.getContext;
  HTMLCanvasElement.prototype.getContext = (() => null) as typeof original;
  try {
    expect(() => encodeSnapshotPng(source, 'rgb(0, 0, 0)')).to.throw(DOMException, '2D context');
  } finally {
    HTMLCanvasElement.prototype.getContext = original;
  }
});
