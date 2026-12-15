import { expect } from '@open-wc/testing';
import { claimIconOnly, releaseIconOnly } from './icon-only-ownership.js';

describe('icon-only ownership', () => {
  it('lets only the current owner release the attribute', () => {
    const node = document.createElement('span');
    const first = document.createElement('div');
    const second = document.createElement('div');
    claimIconOnly(node, first, true);
    claimIconOnly(node, second, true);
    releaseIconOnly(node, first);
    expect(node.hasAttribute('icon-only')).to.equal(true);
    releaseIconOnly(node, second);
    expect(node.hasAttribute('icon-only')).to.equal(false);
    claimIconOnly(node, first, false);
    expect(node.hasAttribute('icon-only')).to.equal(false);
  });

  it('leaves an attribute it never claimed alone', () => {
    const node = document.createElement('span');
    node.setAttribute('icon-only', '');
    releaseIconOnly(node, document.createElement('div'));
    expect(node.hasAttribute('icon-only')).to.equal(true);
  });
});
