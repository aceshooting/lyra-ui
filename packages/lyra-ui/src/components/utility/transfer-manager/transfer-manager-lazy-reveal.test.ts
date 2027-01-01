import { expect, fixture, html, waitUntil } from '@open-wc/testing';
import '../../lr-transfer-manager.js';
import type { LyraTransferManager } from './transfer-manager.class.js';
import { defineLazyChildren } from '../../../internal/lazy-children.js';
import { oncePerPage } from '../../../../test/once-per-page.js';

// Its own file: lr-pagination registers once per page, and must start undefined here.
describe('lr-transfer-manager deferred panel reveal', () => {
  it('waits to expand the collapsed panel until lr-pagination is defined, and cancels if toggled again', async function () {
    oncePerPage(this);
    let releasePager!: () => void;
    let pagerRequests = 0;
    const heldPager = new Promise<void>((resolve) => { releasePager = resolve; });
    defineLazyChildren('transfer-manager', {
      icon: () => import('../../lr-icon.js'),
      pagination: () => {
        pagerRequests += 1;
        return heldPager.then(() => import('../../lr-pagination.js'));
      },
    });
    expect(customElements.get('lr-pagination') === undefined, 'lr-pagination starts undefined').to.equal(true);

    const transfers = [
      { id: 't1', name: 'One.bin', status: 'active' as const },
      { id: 't2', name: 'Two.bin', status: 'queued' as const },
      { id: 't3', name: 'Three.bin', status: 'queued' as const },
    ];
    const el = await fixture<LyraTransferManager>(html`<lr-transfer-manager
      placement="floating"
      collapsed
      with-pagination
      page-size="2"
      .transfers=${transfers}
    ></lr-transfer-manager>`);
    const disclosure = el.shadowRoot!.querySelector<HTMLButtonElement>('[part="disclosure"]')!;
    const panel = (): HTMLElement => el.shadowRoot!.querySelector<HTMLElement>('[part="panel"]')!;

    disclosure.click();
    await waitUntil(() => pagerRequests === 1, 'pagination import requested');
    // wait-reason: confirm the panel stays collapsed while lr-pagination is pending.
    await new Promise((resolve) => setTimeout(resolve, 60));
    expect(el.collapsed, 'stays collapsed while lr-pagination is pending').to.equal(true);
    expect(panel().hidden, 'panel stays hidden while lr-pagination is pending').to.equal(true);
    expect(el.shadowRoot!.querySelector('lr-pagination:not(:defined)') === null, 'no undefined lr-pagination mounted').to.equal(true);

    // Clicking disclosure again or disconnecting cancels the pending expand; clicking once more requests expand again.
    disclosure.click();
    const parent = el.parentElement!;
    disclosure.click();
    el.remove();
    parent.append(el);
    await el.updateComplete;
    expect(el.collapsed, 'disconnect cancelled pending expand').to.equal(true);
    disclosure.click();

    releasePager();
    await waitUntil(() => !el.collapsed, 'panel expands once lr-pagination resolves');
    await el.updateComplete;
    expect(panel().hidden, 'panel is visible once lr-pagination is defined').to.equal(false);
    expect(el.shadowRoot!.querySelector('lr-pagination')?.matches(':defined'), 'lr-pagination is defined').to.equal(true);
  });
});
