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

  it('keeps options assigned while an earlier assignment was still being read', async () => {
    for (const newer of [[20, 40], [10, 25]]) {
      const el = await fixture<LyraPagination>(html`<lr-pagination total="95" page-size="10" .pageSizeOptions=${[10, 25]}></lr-pagination>`);
      let reenter = true;
      const source = new Proxy([50, 100], {
        get(target, key, receiver) {
          if (reenter) { reenter = false; el.pageSizeOptions = newer; }
          return Reflect.get(target, key, receiver) as unknown;
        },
        getOwnPropertyDescriptor(target, key) {
          if (reenter) { reenter = false; el.pageSizeOptions = newer; }
          return Reflect.getOwnPropertyDescriptor(target, key);
        },
      });
      el.pageSizeOptions = source;
      expect(reenter, 'the source was read').to.equal(false);
      expect([...el.pageSizeOptions]).to.deep.equal(newer);
      // The superseded source is accepted when it is assigned again.
      el.pageSizeOptions = source;
      expect([...el.pageSizeOptions]).to.deep.equal([50, 100]);
    }
  });
});
