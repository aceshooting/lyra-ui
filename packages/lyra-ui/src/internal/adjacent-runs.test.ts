import { expect, waitUntil } from '@open-wc/testing';
import { AdjacentRunScheduler, measureAdjacentRuns } from './adjacent-runs.js';

// Pure geometry: every rect is stubbed, so these cases never depend on layout, fonts or engine
// rounding. Each item is a detached element whose getBoundingClientRect() returns a fixed box.
function box(left: number, top: number, width = 40, height = 32): Element {
  const element = document.createElement('div');
  element.getBoundingClientRect = () =>
    ({
      left,
      top,
      width,
      height,
      right: left + width,
      bottom: top + height,
      x: left,
      y: top,
      toJSON: () => ({}),
    }) as DOMRect;
  return element;
}

const always = (): boolean => true;

describe('measureAdjacentRuns()', () => {
  it('joins touching items on one row into start/middle/end', () => {
    const items = [box(0, 0), box(40, 0), box(80, 0)];
    expect(measureAdjacentRuns(items, { direction: 'ltr', joinable: always })).to.deep.equal([
      'start',
      'middle',
      'end',
    ]);
  });

  it('keeps a lone item standalone and returns an empty list for no items', () => {
    expect(measureAdjacentRuns([box(0, 0)], { direction: 'ltr', joinable: always })).to.deep.equal([
      'standalone',
    ]);
    expect(measureAdjacentRuns([], { direction: 'ltr', joinable: always })).to.deep.equal([]);
  });

  it('tolerates a collapsed shared border but splits a real gap', () => {
    // -1px (one collapsed border) and +1px (sub-pixel rounding) still join; 2px does not.
    expect(
      measureAdjacentRuns([box(0, 0), box(39, 0), box(80, 0)], { direction: 'ltr', joinable: always }),
    ).to.deep.equal(['start', 'middle', 'end']);
    expect(
      measureAdjacentRuns([box(0, 0), box(42, 0)], { direction: 'ltr', joinable: always }),
    ).to.deep.equal(['standalone', 'standalone']);
  });

  it('splits items on different rows even when their inline edges align', () => {
    expect(
      measureAdjacentRuns([box(0, 0), box(40, 0), box(80, 40)], { direction: 'ltr', joinable: always }),
    ).to.deep.equal(['start', 'end', 'standalone']);
  });

  it('never joins a zero-size (hidden) item', () => {
    expect(
      measureAdjacentRuns([box(0, 0), box(40, 0, 0, 0), box(40, 0)], {
        direction: 'ltr',
        joinable: always,
      }),
    ).to.deep.equal(['standalone', 'standalone', 'standalone']);
  });

  it('mirrors the gap under RTL, where later items sit further left', () => {
    const rtl = [box(80, 0), box(40, 0), box(0, 0)];
    expect(measureAdjacentRuns(rtl, { direction: 'rtl', joinable: always })).to.deep.equal([
      'start',
      'middle',
      'end',
    ]);
    // The same geometry read as LTR is three separated items.
    expect(measureAdjacentRuns(rtl, { direction: 'ltr', joinable: always })).to.deep.equal([
      'standalone',
      'standalone',
      'standalone',
    ]);
  });

  it('breaks the run wherever joinable() refuses an item', () => {
    const items = [box(0, 0), box(40, 0), box(80, 0), box(120, 0)];
    const refused = items[2]!;
    const calls: number[] = [];
    const positions = measureAdjacentRuns(items, {
      direction: 'ltr',
      joinable: (item, index) => {
        calls.push(index);
        return item !== refused;
      },
    });
    expect(positions).to.deep.equal(['start', 'end', 'standalone', 'standalone']);
    expect(calls.every((index) => index >= 0 && index < items.length)).to.equal(true);
  });
});

describe('AdjacentRunScheduler', () => {
  it('cancels a scheduled frame on the scheduling window in dispose() and re-observes on adopted()', async () => {
    const iframe = document.createElement('iframe');
    document.body.append(iframe);
    await new Promise<void>((resolve) => {
      if (iframe.contentDocument?.readyState === 'complete') resolve();
      else iframe.addEventListener('load', () => resolve(), { once: true });
    });
    const host = document.createElement('div');
    const child = document.createElement('span');
    host.append(child);
    document.body.append(host);
    const frameDoc = iframe.contentDocument!;
    const frameWin = iframe.contentWindow!;
    const canceled: number[] = [];
    const originalCancel = window.cancelAnimationFrame;
    const originalRaf = window.requestAnimationFrame;
    let nextId = 9001;
    let frameMeasures = 0;
    window.requestAnimationFrame = () => nextId++;
    window.cancelAnimationFrame = (id: number) => {
      canceled.push(id);
    };
    const scheduler = new AdjacentRunScheduler(host, () => {
      if (host.ownerDocument === frameDoc) frameMeasures += 1;
    });
    try {
      scheduler.observe([child]);
      scheduler.schedule();
      // Adopt into the iframe document while the previous window's frame is still pending.
      frameDoc.body.append(frameDoc.adoptNode(host));
      scheduler.adopted();
      expect(canceled).to.deep.equal([9001]);
      await waitUntil(() => frameMeasures >= 1, 'adopted scheduler never measured on the destination window');
      // Clear any ResizeObserver-scheduled frame before installing the spy rAF on the iframe window.
      scheduler.dispose();

      // Schedule on the iframe window, move back to the main document, and dispose() cancels on the iframe window.
      const frameCanceled: number[] = [];
      const origFrameRaf = frameWin.requestAnimationFrame;
      const origFrameCancel = frameWin.cancelAnimationFrame;
      frameWin.requestAnimationFrame = () => 777;
      frameWin.cancelAnimationFrame = (id: number) => {
        frameCanceled.push(id);
      };
      try {
        scheduler.schedule();
        document.body.append(document.adoptNode(host));
        scheduler.dispose();
        expect(frameCanceled).to.deep.equal([777]);
      } finally {
        frameWin.requestAnimationFrame = origFrameRaf;
        frameWin.cancelAnimationFrame = origFrameCancel;
      }
    } finally {
      window.requestAnimationFrame = originalRaf;
      window.cancelAnimationFrame = originalCancel;
      scheduler.dispose();
      host.remove();
      iframe.remove();
    }
  });
});
