import { expect, fixture, html, oneEvent, waitUntil } from '@open-wc/testing';
import type { LyraSourceRecord } from '../../../data-sources.js';
import type { LyraChatThread, LyraThreadList, ThreadListSource } from './thread-list.class.js';
import '../../lr-thread-list.js';

const TOTAL = 5;
const entry = (order: number): LyraSourceRecord<LyraChatThread> => ({ key: `t${order}`, order, value: { id: `t${order}`, title: `Thread ${order}` } });

const pagedSource: ThreadListSource = {
  revision: 1,
  query: async ({ pageNumber, pageSize }) => ({
    total: TOTAL,
    rows: Array.from({ length: Math.max(0, Math.min(pageSize, TOTAL - (pageNumber - 1) * pageSize)) }, (_, offset) => entry((pageNumber - 1) * pageSize + offset)),
    groups: [],
  }),
  lookup: async keys => keys.map(key => entry(Number(key.slice(1)))),
  locate: async key => (/^t\d$/.test(key) ? Number(key.slice(1)) : null),
};

describe('lr-thread-list provider paging', () => {
  it('moves a page beyond the provider total back to the last page that has rows', async () => {
    const el = await fixture<LyraThreadList>(html`<lr-thread-list grouping="none" .sourcePageSize=${2} .sourcePageNumber=${41} .dataSource=${pagedSource}></lr-thread-list>`);
    await waitUntil(() => el.sourcePageNumber === 3 && el.sourceTotal === TOTAL, 'the page is clamped to the final page');
    await el.updateComplete;
    await waitUntil(() => el.itemElement('t4') !== null, 'the final thread is rendered');
    expect(el.itemElement('t0') === null).to.equal(true);
  });

  it('reports every component-owned sourcePageNumber write and lets the host veto pager requests', async () => {
    const pages: number[] = [];
    const el = await fixture<LyraThreadList>(html`<lr-thread-list grouping="none" .sourcePageSize=${2} .sourcePageNumber=${41} .dataSource=${pagedSource}
      @lr-source-page-change=${(event: CustomEvent<{ pageNumber: number }>) => pages.push(event.detail.pageNumber)}></lr-thread-list>`);
    await waitUntil(() => pages.length === 1, 'the provider correction is reported');
    expect(pages).to.deep.equal([3]);
    el.sourcePageNumber = 2;
    await waitUntil(() => el.itemElement('t2') !== null, 'the host-assigned page renders');
    expect(pages, 'a host assignment is silent').to.deep.equal([3]);
    const next = (): HTMLButtonElement => el.shadowRoot!.querySelector('[part~="source-pagination"]')!.shadowRoot!.querySelector<HTMLButtonElement>('[part~="next-button"]')!;
    const veto = (event: Event): void => event.preventDefault();
    el.addEventListener('lr-source-page-change-request', veto, { once: true });
    const vetoed = oneEvent(el, 'lr-source-page-change-request');
    next().click();
    expect((await vetoed).detail.pageNumber).to.equal(3);
    await el.updateComplete;
    expect([el.sourcePageNumber, pages.length]).to.deep.equal([2, 1]);
    next().click();
    expect([el.sourcePageNumber, ...pages]).to.deep.equal([3, 3, 3]);
    (el as unknown as { searchText: string }).searchText = 'Thread';
    await waitUntil(() => pages.length === 3, 'the query reset is reported');
    expect([el.sourcePageNumber, pages[2]]).to.deep.equal([1, 1]);
  });

  it('corrects a grouped provider that answers an out-of-range page with its last page', async () => {
    const requested: number[] = [];
    const clampingSource: ThreadListSource = {
      revision: 1,
      query: async ({ pageNumber, pageSize }) => {
        requested.push(pageNumber);
        const last = Math.floor((TOTAL - 1) / pageSize);
        const start = Math.min(pageNumber - 1, last) * pageSize;
        const rows = Array.from({ length: Math.min(pageSize, TOTAL - start) }, (_, offset) => entry(start + offset));
        return { total: TOTAL, rows, groups: [{ key: 'g-last', label: 'Last group', startIndex: start, itemCount: rows.length }] };
      },
      lookup: async keys => keys.map(key => entry(Number(key.slice(1)))),
      locate: async () => null,
    };
    const el = await fixture<LyraThreadList>(html`<lr-thread-list grouping="custom" .sourcePageSize=${2} .sourcePageNumber=${41} .dataSource=${clampingSource}></lr-thread-list>`);
    await waitUntil(() => el.sourcePageNumber === 3 && el.sourceTotal === TOTAL, 'the page is corrected to the last page');
    await waitUntil(() => el.itemElement('t4') !== null, 'the last-page rows render');
    expect(el.shadowRoot!.querySelector('[part="retry-button"]') === null).to.equal(true);
    expect(requested).to.deep.equal([41, 3]);
  });

  it('validates group coverage against the retried page index when total grows between clamp attempts', async () => {
    let validAttempt = 0;
    const growingValidSource: ThreadListSource = {
      revision: 1,
      query: async ({ pageNumber, pageSize }) => {
        validAttempt++;
        if (validAttempt === 1) return { total: 3, rows: [], groups: [] };
        const start = (pageNumber - 1) * pageSize;
        return {
          total: 8,
          rows: [entry(start), entry(start + 1)],
          groups: [{ key: 'g-valid', label: 'Retried group', startIndex: start, itemCount: pageSize }],
        };
      },
      lookup: async () => [],
      locate: async () => null,
    };

    const validEl = await fixture<LyraThreadList>(html`
      <lr-thread-list grouping="custom" .sourcePageSize=${2} .sourcePageNumber=${6} .dataSource=${growingValidSource}></lr-thread-list>
    `);
    await waitUntil(() => validEl.sourcePageNumber === 2 && validEl.sourceTotal === 8, 'the retried page is accepted');
    await waitUntil(() => validEl.itemElement('t2') !== null && validEl.itemElement('t3') !== null, 'retried rows render');
    expect(validEl.shadowRoot!.querySelector('[part="retry-button"]') === null).to.equal(true);

    let malformedAttempt = 0;
    const growingMalformedSource: ThreadListSource = {
      revision: 1,
      query: async ({ pageNumber, pageSize }) => {
        malformedAttempt++;
        if (malformedAttempt === 1) return { total: 3, rows: [], groups: [] };
        const start = (pageNumber - 1) * pageSize;
        return {
          total: 8,
          rows: [entry(start), entry(start + 1)],
          groups: [{ key: 'g-missing-lead', label: 'Missing lead', startIndex: start + 1, itemCount: 5 }],
        };
      },
      lookup: async () => [],
      locate: async () => null,
    };

    const malformedEl = await fixture<LyraThreadList>(html`
      <lr-thread-list grouping="custom" .sourcePageSize=${2} .sourcePageNumber=${6} .dataSource=${growingMalformedSource}></lr-thread-list>
    `);
    await waitUntil(() => malformedEl.shadowRoot!.querySelector('[part="retry-button"]') !== null, 'malformed retried groups fail closed');
    expect(malformedEl.sourceTotal).to.equal(null);
    expect(malformedEl.shadowRoot!.querySelector('lr-virtual-list') === null).to.equal(true);
  });
});

it('does not report a host page assignment that replaces a pending page reset', async () => {
  const wrapper = await fixture<HTMLDivElement>(html`<div><lr-thread-list grouping="none" .sourcePageSize=${2}
    .sourcePageNumber=${3} .dataSource=${pagedSource}></lr-thread-list></div>`);
  const el = wrapper.querySelector<LyraThreadList>('lr-thread-list')!;
  await waitUntil(() => el.itemElement('t4') !== null, 'the initial page renders');
  const pages: number[] = [];
  el.addEventListener('lr-source-page-change', (event: CustomEvent<{ pageNumber: number }>) => pages.push(event.detail.pageNumber));

  el.withArchived = true;
  expect(el.sourcePageNumber, 'the query change resets the page').to.equal(1);
  el.sourcePageNumber = 2;
  await waitUntil(() => el.itemElement('t2') !== null, 'the host page renders');
  await el.updateComplete;
  expect([el.sourcePageNumber, ...pages]).to.deep.equal([2]);

  el.remove();
  el.withArchived = false;
  await el.updateComplete;
  el.sourcePageNumber = 3;
  await el.updateComplete;
  wrapper.append(el);
  await waitUntil(() => el.itemElement('t4') !== null, 'the page assigned while detached renders');
  await el.updateComplete;
  expect([el.sourcePageNumber, ...pages]).to.deep.equal([3]);

  // A reset the host leaves alone is still reported.
  el.withArchived = true;
  await waitUntil(() => el.itemElement('t0') !== null, 'the reset page renders');
  await el.updateComplete;
  expect(pages).to.deep.equal([1]);
});
