import { expect, fixture, html, waitUntil } from '@open-wc/testing';
import { html as litHtml } from 'lit';
import '../components/lr-transfer-manager.js';
import type { LyraTransferManager } from '../components/lr-transfer-manager.js';
import type { LyraPagination } from '../components/lr-pagination.js';
import '../translations/de/data.js';
import '../translations/de/shared.js';
import '../translations/de/utility.js';
import '../translations/fr/data.js';
import '../translations/fr/shared.js';
import '../translations/fr/utility.js';
import { LyraElement } from './lyra-element.js';
import { defineElement } from './prefix.js';

const rows = ['a', 'b', 'c'].map((id) => ({ id, name: `Row ${id}`, status: 'queued' as const, bytesDone: 0 }));

class ShadowLangHost extends LyraElement {
  override render() {
    return litHtml`<div lang="en"><lr-pagination format="compact" with-summary page="1" page-size="2" total="3"></lr-pagination></div>`;
  }
}
defineElement('test-shadow-lang-host', ShadowLangHost);

class NestedInnerHost extends LyraElement {
  override render() {
    return litHtml`<lr-pagination format="compact" with-summary page="1" page-size="2" total="3"></lr-pagination>`;
  }
}
defineElement('test-nested-inner-host', NestedInnerHost);

class NestedOuterHost extends LyraElement {
  override render() {
    return litHtml`<lr-test-nested-inner-host></lr-test-nested-inner-host>`;
  }
}
defineElement('test-nested-outer-host', NestedOuterHost);

function summaryOf(pager: LyraPagination): string {
  return pager.shadowRoot!.querySelector('[part="summary"]')!.textContent!.trim();
}

async function flushContext(): Promise<void> {
  for (let i = 0; i < 4; i += 1) await Promise.resolve();
}

describe('shadow-composed inherited locale observation', () => {
  it('shares the document locale observer across registered Lyra shadow roots without observing each shadow root', async () => {
    const warm = await fixture<LyraTransferManager>(html`
      <lr-transfer-manager with-pagination page-size="2" .transfers=${rows}></lr-transfer-manager>
    `);
    await warm.updateComplete;
    await warm.shadowRoot!.querySelector<LyraPagination>('lr-pagination')!.updateComplete;
    warm.remove();

    const origObserve = MutationObserver.prototype.observe;
    let shadowRootObservations = 0;
    MutationObserver.prototype.observe = function (this: MutationObserver, target: Node, options?: MutationObserverInit) {
      if (target instanceof ShadowRoot) shadowRootObservations += 1;
      return origObserve.call(this, target, options);
    };

    const container = document.createElement('div');
    const hosts: LyraTransferManager[] = [];
    try {
      for (let i = 0; i < 10; i += 1) {
        const el = document.createElement('lr-transfer-manager') as LyraTransferManager;
        el.withPagination = true;
        el.pageSize = 2;
        el.transfers = rows;
        hosts.push(el);
        container.append(el);
      }
      document.body.append(container);
      await Promise.all(hosts.map((el) => el.updateComplete));
      await Promise.all(
        hosts.map((el) => el.shadowRoot!.querySelector<LyraPagination>('lr-pagination')!.updateComplete),
      );
      await flushContext();
      expect(shadowRootObservations, 'no per-shadow-root MutationObserver should be created for shadow-composed pagers').to.equal(0);
    } finally {
      MutationObserver.prototype.observe = origObserve;
      container.remove();
    }
  });

  it('propagates ancestor, shadow-host, and document locale changes while ignoring unrelated siblings', async () => {
    const previousDocLang = document.documentElement.getAttribute('lang');
    const wrapper = await fixture<HTMLDivElement>(html`
      <div>
        <div id="scope" lang="en">
          <lr-transfer-manager with-pagination page-size="2" .transfers=${rows}></lr-transfer-manager>
        </div>
        <div id="sibling" lang="en"></div>
      </div>
    `);
    const scope = wrapper.querySelector<HTMLDivElement>('#scope')!;
    const sibling = wrapper.querySelector<HTMLDivElement>('#sibling')!;
    const tm = wrapper.querySelector<LyraTransferManager>('lr-transfer-manager')!;
    await tm.updateComplete;
    const pager = tm.shadowRoot!.querySelector<LyraPagination>('lr-pagination')!;
    await pager.updateComplete;
    const enSummary = summaryOf(pager);
    expect(enSummary).to.include('items');

    try {
      scope.lang = 'fr';
      await waitUntil(() => summaryOf(pager) !== enSummary, 'ancestor lang updates shadow child');
      const frSummary = summaryOf(pager);
      expect(frSummary).to.not.equal(enSummary);

      tm.setAttribute('lang', 'de');
      await waitUntil(() => summaryOf(pager) !== frSummary, 'shadow host lang updates shadow child');
      const deSummary = summaryOf(pager);
      expect(deSummary).to.not.equal(frSummary);
      expect(deSummary).to.not.equal(enSummary);

      tm.locale = 'fr';
      await waitUntil(() => summaryOf(pager) === frSummary, 'shadow host locale property updates shadow child');

      tm.locale = '';
      tm.removeAttribute('lang');
      await waitUntil(() => summaryOf(pager) === frSummary, 'clearing host locale keeps ancestor lang');

      scope.removeAttribute('lang');
      document.documentElement.lang = 'de';
      await waitUntil(() => summaryOf(pager) === deSummary, 'documentElement lang propagates to shadow child');

      let pagerRequests = 0;
      const origReq = pager.requestUpdate.bind(pager);
      pager.requestUpdate = (...args: Parameters<LyraPagination['requestUpdate']>) => {
        pagerRequests += 1;
        return origReq(...args);
      };
      sibling.lang = 'fr';
      await flushContext();
      expect(pagerRequests, 'unrelated sibling lang mutation must not re-render shadow child').to.equal(0);
    } finally {
      if (previousDocLang === null) document.documentElement.removeAttribute('lang');
      else document.documentElement.lang = previousDocLang;
    }
  });

  it('falls back to observing the shadow root for consumer shadow hosts, internal lang wrappers, and nested Lyra shadow hosts', async () => {
    // 1. Consumer non-Lyra shadow host with internal wrapper changing lang dynamically.
    const consumer = document.createElement('div');
    const consumerShadow = consumer.attachShadow({ mode: 'open' });
    const consumerInner = document.createElement('div');
    const consumerPager = document.createElement('lr-pagination') as LyraPagination;
    consumerPager.format = 'compact';
    consumerPager.withSummary = true;
    consumerPager.pageSize = 2;
    consumerPager.total = 3;
    consumerInner.append(consumerPager);
    consumerShadow.append(consumerInner);
    document.body.append(consumer);

    // 2. Registered Lyra shadow host whose internal ancestor already sets lang="en".
    const langHost = document.createElement('lr-test-shadow-lang-host') as LyraElement;
    document.body.append(langHost);

    // 3. 2-level nested registered Lyra shadow hosts where the inner host gets lang dynamically.
    const outerHost = document.createElement('lr-test-nested-outer-host') as LyraElement;
    document.body.append(outerHost);

    try {
      await Promise.all([consumerPager.updateComplete, langHost.updateComplete, outerHost.updateComplete]);
      const langPager = langHost.shadowRoot!.querySelector<LyraPagination>('lr-pagination')!;
      const innerHost = outerHost.shadowRoot!.querySelector<LyraElement>('lr-test-nested-inner-host')!;
      await Promise.all([langPager.updateComplete, innerHost.updateComplete]);
      const nestedPager = innerHost.shadowRoot!.querySelector<LyraPagination>('lr-pagination')!;
      await nestedPager.updateComplete;

      const enSummary = summaryOf(consumerPager);
      expect(summaryOf(langPager)).to.equal(enSummary);
      expect(summaryOf(nestedPager)).to.equal(enSummary);

      consumerInner.lang = 'fr';
      langHost.shadowRoot!.querySelector('div')!.lang = 'fr';
      innerHost.lang = 'fr';

      await waitUntil(() => summaryOf(consumerPager) !== enSummary, 'consumer shadow root inner lang updates child');
      await waitUntil(() => summaryOf(langPager) !== enSummary, 'Lyra shadow root internal lang wrapper updates child');
      await waitUntil(() => summaryOf(nestedPager) !== enSummary, 'nested Lyra shadow host lang updates grandchild');
    } finally {
      consumer.remove();
      langHost.remove();
      outerHost.remove();
    }
  });
});
