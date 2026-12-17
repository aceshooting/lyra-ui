import { expect } from '@open-wc/testing';
import { acquireMapDrawingGesture } from './map-drawing-gesture.js';

// The lease itself is covered for both handlers in src/internal/map-handler-lease.test.ts.
describe('map drawing native gesture lease', () => {
  it('disables an initially enabled native handler and restores it exactly once', () => {
    const calls: string[] = [];
    const handler = (name: string) => {
      let enabled = true;
      return {
        isEnabled: () => enabled,
        disable() { enabled = false; calls.push(`disable ${name}`); },
        enable() { enabled = true; calls.push(`enable ${name}`); },
      };
    };
    const peer = { doubleClickZoom: handler('doubleClickZoom'), dragPan: handler('dragPan') };
    const lease = acquireMapDrawingGesture(peer, { current: () => true });
    expect(lease.accepted).to.equal(true);
    expect(peer.doubleClickZoom.isEnabled()).to.equal(false);
    expect(lease.release()).to.equal(true);
    expect(lease.release()).to.equal(true);
    expect(calls).to.deep.equal(['disable doubleClickZoom', 'enable doubleClickZoom']);
  });
});
