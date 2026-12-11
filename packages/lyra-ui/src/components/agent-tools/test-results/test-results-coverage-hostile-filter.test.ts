import { expect, fixture, html, waitUntil } from '@open-wc/testing';
import { sinkTexts } from '../../../../test/announcements.js';
import '../../lr-test-results.js';
import type { LyraTestResults, TestStatus, TestSuiteResult } from '../../lr-test-results.js';

const suites: TestSuiteResult[] = [
  { id: 'empty', name: 'pending.test.ts', tests: [] },
  {
    id: 'math',
    name: 'math.test.ts',
    tests: [
      { id: 'add', name: 'adds numbers', status: 'passed' },
      { id: 'sub', name: 'subtracts numbers', status: 'failed' },
    ],
  },
];

describe('<lr-test-results> sparse suites and unknown filter statuses', () => {
  it('omits a suite without tests and counts an unknown filtered status as zero', async () => {
    const el = await fixture<LyraTestResults>(html`<lr-test-results .suites=${suites}></lr-test-results>`);
    const headers = [...el.shadowRoot!.querySelectorAll('[part="suite-header"]')].map((header) => header.textContent?.trim());
    expect(headers).to.deep.equal(['math.test.ts']);

    el.statusFilter = ['passed', 'flaky' as TestStatus];
    await el.updateComplete;
    await waitUntil(() => sinkTexts('polite').includes('Showing 1 of 2 tests.'), 'unknown status counted as zero');

    el.statusFilter = [];
    await el.updateComplete;
    await waitUntil(() => sinkTexts('polite').includes('Showing 2 of 2 tests.'), 'cleared filter shows every test');
  });
});
