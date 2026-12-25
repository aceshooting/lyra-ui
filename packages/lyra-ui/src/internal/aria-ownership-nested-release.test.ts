import { expect, fixture, html } from '@open-wc/testing';
import { acquireAriaOwnership, type AriaOwnershipContribution, type AriaOwnershipLease } from './aria-ownership.js';

class AriaReleasingTarget extends HTMLElement {
  static observedAttributes = ['aria-controls', 'aria-labelledby', 'aria-describedby'];
  onRelation?: () => void;
  attributeChangedCallback(): void { this.onRelation?.(); }
}
if (!customElements.get('aria-releasing-target')) customElements.define('aria-releasing-target', AriaReleasingTarget);

describe('aria ownership released from a relationship callback', () => {
  const cases: ReadonlyArray<readonly [string, string, (peer: HTMLElement) => AriaOwnershipContribution]> = [
    ['controls', 'aria-controls', (peer) => ({ controls: [peer] })],
    ['labels', 'aria-labelledby', (peer) => ({ labels: [peer] })],
    ['descriptions', 'aria-describedby', (peer) => ({ descriptions: [peer] })],
  ];
  for (const [name, attribute, contribution] of cases) {
    it(`gives back ${name} acquired after the nested release`, async () => {
      const root = await fixture<HTMLElement>(html`<div><aria-releasing-target></aria-releasing-target><p id="peer">Peer</p></div>`);
      const target = root.querySelector<AriaReleasingTarget>('aria-releasing-target')!;
      const lease: AriaOwnershipLease = acquireAriaOwnership(null, {});
      let calls = 0;
      target.onRelation = () => { calls++; lease.release(); };
      lease.update(target, contribution(root.querySelector<HTMLElement>('#peer')!));
      expect(calls).to.be.greaterThan(0);
      expect(target.getAttribute(attribute) || null).to.equal(null);
      expect(lease.target === null).to.equal(true);
    });
  }

  it('keeps applying values when a realm observer cannot be disconnected', () => {
    const frame = document.body.appendChild(document.createElement('iframe'));
    try {
      const target = frame.contentDocument!.body.appendChild(frame.contentDocument!.createElement('button'));
      let broken = false;
      Object.defineProperty(frame.contentWindow!, 'MutationObserver', { configurable: true, value: class {
        observe(): void {}
        disconnect(): void { if (broken) throw new Error('blocked'); }
        takeRecords(): MutationRecord[] { return []; }
      } });
      const lease = acquireAriaOwnership(target, { attributes: { 'aria-expanded': 'false' } });
      broken = true;
      lease.update(target, { attributes: { 'aria-expanded': 'true' } });
      expect(target.getAttribute('aria-expanded')).to.equal('true');
      lease.release();
      expect(target.hasAttribute('aria-expanded')).to.equal(false);
    } finally {
      frame.remove();
    }
  });
});
