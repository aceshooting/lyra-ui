import { expect, fixture, html } from '@open-wc/testing';
import '../../lr-pagination.js';
import type { LyraPagination } from '../../lr-pagination.js';

describe('lr-pagination hostile page-size options', () => {
  it('drops the page-size selector when its options become a revoked proxy', async () => {
    const el = await fixture<LyraPagination>(html`<lr-pagination total="95" page-size="10" .pageSizeOptions=${[10, 25]}></lr-pagination>`);
    expect(el.shadowRoot!.querySelectorAll('[part="page-size"]').length).to.equal(1);
    const { proxy, revoke } = Proxy.revocable([25, 50], {});
    revoke();
    expect(() => { el.pageSizeOptions = proxy as unknown as number[]; }).not.to.throw();
    await el.updateComplete;
    expect([...el.pageSizeOptions]).to.deep.equal([]);
    expect(el.shadowRoot!.querySelectorAll('[part="page-size"]').length).to.equal(0);
  });
});
