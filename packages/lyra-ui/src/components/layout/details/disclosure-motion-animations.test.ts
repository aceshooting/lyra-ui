import { expect } from '@open-wc/testing';
import { LitElement } from 'lit';
import { DisclosureMotionController } from './disclosure-motion.js';

class DisclosureMotionProbe extends LitElement {
  readonly internals = this.attachInternals();
}
customElements.define('disclosure-motion-probe', DisclosureMotionProbe);

it('waits for finite and unreadable animations, never for endless ones or a root without animations', async () => {
  const host = document.createElement('disclosure-motion-probe') as DisclosureMotionProbe;
  document.body.append(host);
  try {
    const waited: string[] = [];
    const animation = (name: string, timing: () => { iterations: number }): unknown => ({
      effect: { getComputedTiming: timing },
      get finished() { waited.push(name); return Promise.resolve(); },
    });
    const settle = (base: unknown): Promise<boolean> =>
      new DisclosureMotionController(host, host.internals, () => ({ querySelector: () => base }) as unknown as ParentNode, 'x').settle();
    expect(await settle({ getAnimations: () => [
      animation('finite', () => ({ iterations: 1 })), animation('endless', () => ({ iterations: Infinity })),
      animation('unreadable', () => { throw new Error('detached'); }),
    ] })).to.equal(true);
    expect(waited).to.deep.equal(['finite', 'unreadable']);
    expect(await settle({})).to.equal(true);
    expect(await settle(null)).to.equal(true);
    expect(waited.length).to.equal(2);
  } finally { host.remove(); }
});
