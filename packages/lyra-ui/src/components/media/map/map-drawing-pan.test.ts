import { expect } from '@open-wc/testing';
import { acquireMapDrawingPan } from './map-drawing-pan.js';

// The lease itself is covered for both handlers in src/internal/map-handler-lease.test.ts.
describe('map drawing native pan lease', () => {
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
    const peer = { dragPan: handler('dragPan'), doubleClickZoom: handler('doubleClickZoom') };
    const lease = acquireMapDrawingPan(peer, { current: () => true });
    expect(lease.accepted).to.equal(true);
    expect(peer.dragPan.isEnabled()).to.equal(false);
    expect(lease.release()).to.equal(true);
    expect(lease.release()).to.equal(true);
    expect(calls).to.deep.equal(['disable dragPan', 'enable dragPan']);
  });
});
