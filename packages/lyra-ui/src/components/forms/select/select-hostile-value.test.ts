import { expect, fixture, html } from '@open-wc/testing';
import '../../lr-select.js';
import '../../lr-option.js';
import type { LyraSelect } from '../../lr-select.js';

describe('lr-select hostile value assignments', () => {
  it('treats a revoked proxy value or default as a clear instead of throwing', async () => {
    const el = await fixture<LyraSelect>(html`<lr-select label="Size" value="b">
      <lr-option value="a">A</lr-option><lr-option value="b">B</lr-option></lr-select>`);
    expect(el.value).to.equal('b');
    const { proxy, revoke } = Proxy.revocable(['a'], {});
    revoke();
    expect(() => { el.value = proxy as unknown as string; }).not.to.throw();
    await el.updateComplete;
    expect(el.value).to.equal('');
    expect(el.selectedOptions.length).to.equal(0);
    expect(() => { el.defaultValue = proxy as unknown as string; }).not.to.throw();
    expect(el.defaultValue).to.equal('');
  });
});
