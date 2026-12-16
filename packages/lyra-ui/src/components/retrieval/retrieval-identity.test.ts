import { expect } from '@open-wc/testing';
import { canonicalIdentityList, isValidRetrievalChunk } from './retrieval-identity.js';

const chunk = () => ({ id: 'c1', text: 'Text', score: 0.5, source: { id: 'd1', name: 'Doc' } });

describe('retrieval identity helpers', () => {
  it('shares one empty projection for every non-array input, including a revoked proxy', () => {
    const { proxy, revoke } = Proxy.revocable([] as unknown[], {});
    revoke();
    const empty = canonicalIdentityList(null as unknown as readonly unknown[]);
    expect(empty).to.deep.equal([]);
    expect(Object.isFrozen(empty)).to.equal(true);
    expect(canonicalIdentityList(undefined as unknown as readonly unknown[]) === empty).to.equal(true);
    expect(canonicalIdentityList(proxy) === empty).to.equal(true);
    expect(canonicalIdentityList(['a', ' ', 'a', 'b'])).to.deep.equal(['a', 'b']);
  });

  it('validates chunks from own data only, never running or throwing from accessors', () => {
    expect(isValidRetrievalChunk(chunk())).to.equal(true);
    let reads = 0;
    const getterRow = Object.defineProperty(chunk(), 'text', { get: () => { reads += 1; return 'Text'; } });
    expect(isValidRetrievalChunk(getterRow)).to.equal(false);
    const throwingSource = { ...chunk(), source: Object.defineProperty({ id: 'd1' }, 'name', { get: () => { throw new Error('denied'); } }) };
    expect(isValidRetrievalChunk(throwingSource)).to.equal(false);
    const hostile = new Proxy(chunk(), { getOwnPropertyDescriptor() { throw new Error('denied'); }, get() { throw new Error('denied'); } });
    expect(isValidRetrievalChunk(hostile)).to.equal(false);
    expect(reads).to.equal(0);
  });
});
