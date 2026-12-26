import { expect } from '@open-wc/testing';
import {
  OverlayTransitionGate,
  isHovered,
  overlayRestoreFocusTarget,
  resolveOverlayTriggerById,
} from './overlay-shared.js';

describe('OverlayTransitionGate', () => {
  it('keeps an outer direction coalesced after an inner opposite-direction call completes', async () => {
    const gate = new OverlayTransitionGate();
    let showCalls = 0;
    let hideCalls = 0;
    let coalescedShow!: Promise<void>;
    let outerShow!: Promise<void>;

    outerShow = gate.request(true, () => {
      showCalls += 1;
      void gate.request(false, () => {
        hideCalls += 1;
      });
      coalescedShow = gate.request(true, () => {
        showCalls += 1;
      });
    });

    await outerShow;
    expect(showCalls, 'inner opposite call must not clear outer show coalescing').to.equal(1);
    expect(hideCalls).to.equal(1);
    expect(coalescedShow === outerShow, 'coalesced call receives the exact outer promise').to.equal(true);

    // Symmetrically for outer hide -> inner show -> inner hide.
    let outerHideCalls = 0;
    let innerShowCalls = 0;
    let coalescedHide!: Promise<void>;
    const outerHide = gate.request(false, () => {
      outerHideCalls += 1;
      void gate.request(true, () => {
        innerShowCalls += 1;
      });
      coalescedHide = gate.request(false, () => {
        outerHideCalls += 1;
      });
    });

    await outerHide;
    expect(outerHideCalls, 'inner opposite call must not clear outer hide coalescing').to.equal(1);
    expect(innerShowCalls).to.equal(1);
    expect(coalescedHide === outerHide).to.equal(true);
  });

  it('clears only the throwing direction slot so an outer opposite-direction guard stays intact', async () => {
    const gate = new OverlayTransitionGate();
    let showCalls = 0;
    let coalescedShow!: Promise<void>;
    let innerError: unknown;

    const outerShow = gate.request(true, () => {
      showCalls += 1;
      void gate.request(false, () => {
        throw new Error('inner hide failed');
      }).catch((error) => {
        innerError = error;
      });
      coalescedShow = gate.request(true, () => {
        showCalls += 1;
      });
    });

    await outerShow;
    await Promise.resolve();
    expect(innerError instanceof Error).to.equal(true);
    expect(showCalls).to.equal(1);
    expect(coalescedShow === outerShow).to.equal(true);

    // Subsequent requests in both directions run normally after the outer call finishes.
    let laterShow = 0;
    let laterHide = 0;
    await gate.request(true, () => { laterShow += 1; });
    await gate.request(false, () => { laterHide += 1; });
    expect([laterShow, laterHide]).to.deep.equal([1, 1]);
  });
});

describe('resolveOverlayTriggerById', () => {
  it('finds an HTML trigger in a document that has no window, and refuses an SVG one', () => {
    const inert = document.implementation.createHTMLDocument('');
    inert.body.innerHTML = '<button id="t">Open</button><svg><g id="g"></g></svg><div id="host"></div>';
    const host = inert.getElementById('host')!;
    expect(resolveOverlayTriggerById(host, 't') === inert.getElementById('t')).to.equal(true);
    expect(resolveOverlayTriggerById(host, 'g') === undefined).to.equal(true);
    expect(resolveOverlayTriggerById(host, '') === undefined).to.equal(true);
  });
});

it('reports no hover for a missing element or one the engine cannot match', () => {
  expect(isHovered(null)).to.equal(false);
  expect(isHovered({ matches() { throw new DOMException('no layout'); } } as unknown as Element)).to.equal(false);
});

describe('overlayRestoreFocusTarget', () => {
  it('defers evaluating the fallback resolver until focus restoration actually runs', () => {
    const primary = document.createElement('button');
    const secondary = document.createElement('button');
    document.body.append(primary, secondary);
    let fallbackCalls = 0;
    const fallback = (): HTMLElement => {
      fallbackCalls += 1;
      return secondary;
    };
    try {
      const noExplicit = overlayRestoreFocusTarget(undefined, document.body, fallback);
      expect(fallbackCalls, 'fallback is not invoked at open time').to.equal(0);
      expect(typeof noExplicit).to.equal('function');
      expect((noExplicit as () => HTMLElement | null)() === secondary).to.equal(true);
      expect(fallbackCalls).to.equal(1);

      fallbackCalls = 0;
      const withExplicit = overlayRestoreFocusTarget(primary, document.body, fallback);
      expect(fallbackCalls, 'fallback is not invoked when explicit target is configured').to.equal(0);
      expect((withExplicit as () => HTMLElement | null)() === primary).to.equal(true);
      expect(fallbackCalls, 'available explicit target avoids evaluating fallback').to.equal(0);

      primary.remove();
      expect((withExplicit as () => HTMLElement | null)() === secondary).to.equal(true);
      expect(fallbackCalls, 'fallback runs at close when explicit target is unavailable').to.equal(1);
    } finally {
      primary.remove();
      secondary.remove();
    }
  });
});
