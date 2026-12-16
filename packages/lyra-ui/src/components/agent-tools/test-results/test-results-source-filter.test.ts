import { expect, fixture, html, waitUntil } from '@open-wc/testing';
import '../../lr-test-results.js';
import type { LyraTestResults, TestResultsSource, TestStatus, TestSuiteResult } from './test-results.class.js';

const summary = { total: 3, passed: 1, failed: 2, skipped: 0, running: 0 };
const row = (order: number, test: Record<string, unknown>) => ({
  key: JSON.stringify(['suite', test['id']]), order, value: { suiteId: 'suite', suiteName: 'Suite', test },
});
const tests = [
  { id: 'a', name: 'Fast', status: 'passed', durationMs: 12 },
  { id: 'b', name: 'Slow', status: 'failed' },
  { id: 'c', name: 'Broken', status: 'failed', message: 'Expected 1' },
];
type Page = Awaited<ReturnType<TestResultsSource['query']>>;

/** A source that filters by the requested statuses and reports the unfiltered summary. */
const source = (change: (page: Page) => Page = (page) => page): TestResultsSource => ({
  revision: 1,
  query: async ({ query }) => {
    const rows = tests.filter((test) => !query.statuses.length || query.statuses.includes(test.status as TestStatus));
    return change({ total: rows.length, rows: rows.map((test, index) => row(index, test)), summary } as unknown as Page);
  },
  lookup: async () => [], locate: async () => null,
});
const mount = (dataSource: TestResultsSource, statusFilter: readonly TestStatus[] = []): Promise<LyraTestResults> =>
  fixture<LyraTestResults>(html`<lr-test-results .statusFilter=${statusFilter} .dataSource=${dataSource}></lr-test-results>`);
const names = (el: LyraTestResults): string[] =>
  [...el.shadowRoot!.querySelectorAll('[part="test-name"]')].map((node) => node.textContent!.trim());
const emptyHeading = (el: LyraTestResults): string | null | undefined =>
  el.shadowRoot!.querySelector('[part="empty"]')?.getAttribute('heading');

describe('test-results status filter', () => {
  it('checks a filtered page against the filtered part of the summary', async () => {
    const el = await mount(source());
    await waitUntil(() => names(el).length === 3);
    el.statusFilter = ['failed'];
    await waitUntil(() => names(el).length === 2);
    expect(names(el)).to.deep.equal(['Slow', 'Broken']);
    expect(el.sourceTotal).to.equal(2);
    // A total that counts every test contradicts the filter, so the page is refused.
    el.dataSource = source((page) => ({ ...page, total: 3 }));
    await waitUntil(() => el.shadowRoot!.querySelector('[part="source-retry"]') !== null);
    expect(el.sourceTotal).to.equal(null);
  });

  it('tells a filter without matches from a run without tests', async () => {
    const filtered = await mount(source(), ['skipped']);
    await waitUntil(() => emptyHeading(filtered) !== undefined);
    const none = { total: 0, passed: 0, failed: 0, skipped: 0, running: 0 };
    const blank = await mount(source((page) => ({ ...page, total: 0, rows: [], summary: none })));
    await waitUntil(() => emptyHeading(blank) !== undefined);
    expect(emptyHeading(filtered)).to.equal('No matches');
    expect(emptyHeading(blank)).to.equal('No data');
  });

  it('refuses a row whose text is not a string', async () => {
    for (const field of ['name', 'message']) {
      const el = await mount(source((page) => ({ ...page, rows: page.rows.map((entry) => ({
        ...entry, value: { ...entry.value, test: { ...entry.value.test, [field]: 12 } } })) } as unknown as Page)));
      await waitUntil(() => el.shadowRoot!.querySelector('[part="source-retry"]') !== null);
      expect(names(el), field).to.deep.equal([]);
    }
  });

  it('ignores a repeated assignment, also of an empty string, which shows every test', async () => {
    const suites = [{ id: 'suite', name: 'Suite', tests }] as unknown as TestSuiteResult[];
    const el = await fixture<LyraTestResults>(html`<lr-test-results .suites=${suites}></lr-test-results>`);
    await waitUntil(() => names(el).length === 3);
    const filter: readonly TestStatus[] = ['failed'];
    el.statusFilter = filter;
    await waitUntil(() => names(el).length === 2);
    const retained = el.statusFilter;
    el.statusFilter = filter;
    expect(el.statusFilter === retained).to.equal(true);
    expect(el.isUpdatePending).to.equal(false);
    const unset = '' as unknown as readonly TestStatus[];
    el.statusFilter = unset;
    await waitUntil(() => names(el).length === 3);
    const cleared = el.statusFilter;
    expect([...cleared]).to.deep.equal([]);
    el.statusFilter = unset;
    expect(el.statusFilter === cleared).to.equal(true);
    expect(el.isUpdatePending).to.equal(false);
    el.statusFilter = filter;
    await waitUntil(() => names(el).length === 2);
  });
});
