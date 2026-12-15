import { expect } from '@open-wc/testing';
import { leaseTabIndex } from './tab-index-lease.js';

describe('leaseTabIndex', () => {
  it('tracks authored vs managed tabindex and restores or removes on release', () => {
    const el = document.createElement('button');
    const lease = leaseTabIndex();

    lease.set(el, -1);
    expect(el.getAttribute('tabindex')).to.equal('-1');
    expect(lease.hasAuthored(el)).to.equal(false);

    lease.release();
    expect(el.hasAttribute('tabindex')).to.equal(false);

    el.setAttribute('tabindex', '0');
    lease.set(el, -1);
    expect(el.getAttribute('tabindex')).to.equal('-1');
    expect(lease.hasAuthored(el)).to.equal(true);
    lease.release();
    expect(el.getAttribute('tabindex')).to.equal('0');
  });

  it('keeps reporting authored ownership after consumer takeover even if the consumer writes back the old managed value', () => {
    const el = document.createElement('div');
    const lease = leaseTabIndex();

    // Managed write on an element without an authored tabindex.
    lease.set(el, -1);
    expect(lease.hasAuthored(el)).to.equal(false);

    // Consumer overrides tabindex, and a later lease.set() yields ownership.
    el.setAttribute('tabindex', '0');
    lease.set(el, 0);
    expect(lease.hasAuthored(el)).to.equal(true);

    // Consumer later writes '-1' (matching the lease's old lastManaged value): still consumer-authored!
    el.setAttribute('tabindex', '-1');
    expect(lease.hasAuthored(el)).to.equal(true);

    // Releasing the lease must not strip the consumer-authored attribute.
    lease.release();
    expect(el.getAttribute('tabindex')).to.equal('-1');

    // Removing the attribute after takeover reports false.
    const second = document.createElement('div');
    lease.set(second, -1);
    second.setAttribute('tabindex', '0');
    lease.set(second, 0);
    second.removeAttribute('tabindex');
    expect(lease.hasAuthored(second)).to.equal(false);
    lease.release();
  });
});
