import { expect, fixture, html, waitUntil } from '@open-wc/testing';
import { sendKeys } from '@web/test-runner-commands';
import { focusByKeyboard } from '../../../../test/wtr-focus.js';
import { hoverUntilMatched, resetMouse, sendMouse } from '../../../../test/wtr-mouse.js';
import { sinkTexts } from '../../../../test/announcements.js';
import { expectDevWarning } from '../../../../test/expected-dev-warnings.js';
import { collectionTruncationWarningKey } from '../../../internal/collection-snapshot.js';
import '../../lr-test-results.js';
import type { LyraTestResults, TestResultsSource, TestStatus } from './test-results.class.js';

describe('lr-test-results remediation', () => {
  it('roves across legacy suites and keeps a tab stop when a filter removes the active name', async () => {
    const suites = [
      { id: 'a', name: 'Suite A', tests: [{ id: 'first', name: 'Pass', status: 'passed' }] },
      { id: 'b', name: 'Suite B', tests: [{ id: 'second', name: 'Fail', status: 'failed' }] },
    ] as const;
    const el = await fixture<LyraTestResults>(html`<lr-test-results .suites=${suites}></lr-test-results>`);
    const root = el.shadowRoot!;
    const buttons = () => [...root.querySelectorAll<HTMLButtonElement>('[part="test-name"]')];
    await waitUntil(() => buttons().length === 2, 'both suite rows rendered');
    expect(buttons().map(button => button.tabIndex)).to.deep.equal([0, -1]);

    await focusByKeyboard(buttons()[0]!);
    await sendKeys({ press: 'ArrowDown' });
    expect(root.activeElement === buttons()[1]).to.equal(true);
    expect(buttons().map(button => button.tabIndex)).to.deep.equal([-1, 0]);
    expect(root.querySelector<HTMLButtonElement>('[part="test-expand-toggle"]')?.tabIndex).to.equal(0);

    el.statusFilter = ['passed'];
    await el.updateComplete;
    expect(buttons().map(button => [button.textContent?.trim(), button.tabIndex])).to.deep.equal([['Pass', 0]]);
  });

  it('groups consecutive provider rows of one suite into a single named list', async () => {
    const rows = ['a', 'a', 'b', 'unnamed'].map((suiteId, index) => ({ key: JSON.stringify([suiteId, String(index)]), order: index,
      value: { suiteId, suiteName: suiteId === 'unnamed' ? '' : `Suite ${suiteId}`, test: { id: String(index), name: `test ${index}`, status: 'passed' as const } } }));
    const source: TestResultsSource = { revision: 1, lookup: async () => [], locate: async () => null,
      query: async () => ({ total: 4, rows, summary: { total: 4, passed: 4, failed: 0, skipped: 0, running: 0 } }) };
    const el = await fixture<LyraTestResults>(html`<lr-test-results .dataSource=${source}></lr-test-results>`);
    await waitUntil(() => el.sourceTotal === 4, 'provider total must settle');
    await el.updateComplete;
    const lists = [...el.shadowRoot!.querySelectorAll('[role="list"]')];
    expect(lists.map((list) => [list.getAttribute('aria-label'), list.querySelectorAll('[role="listitem"]').length]))
      .to.deep.equal([['Suite a', 2], ['Suite b', 1], [null, 1]]);
    expect(el.shadowRoot!.querySelectorAll('[part="suite"]').length).to.equal(3);
    expect(el.shadowRoot!.querySelectorAll('[part="suite-header"]').length).to.equal(3);
    const buttons = [...el.shadowRoot!.querySelectorAll<HTMLButtonElement>('[part="test-name"]')];
    expect(buttons.map(button => button.tabIndex)).to.deep.equal([0, -1, -1, -1]);
    await focusByKeyboard(buttons[0]!);
    await sendKeys({ press: 'End' });
    expect(el.shadowRoot!.activeElement === buttons[3]).to.equal(true);
    expect(buttons.map(button => button.tabIndex)).to.deep.equal([-1, -1, -1, 0]);
  });

  it('deduplicates repeated statusFilter entries in legacy announcements and settles viewless documents', async () => {
    const el = await fixture<LyraTestResults>(html`<lr-test-results .suites=${[
      { id: 's', name: 'Suite', tests: [
        { id: 'a', name: 'Pass', status: 'passed' },
        { id: 'b', name: 'Fail', status: 'failed' },
      ] },
    ]}></lr-test-results>`);
    el.statusFilter = ['failed', 'failed'];
    await el.updateComplete;
    await waitUntil(() => sinkTexts('polite').includes('Showing 1 of 2 tests.'), 'deduplicated count announced');

    const viewless = document.implementation.createHTMLDocument('');
    const detached = document.createElement('lr-test-results') as LyraTestResults;
    detached.suites = [{
      id: 'big',
      name: 'Big',
      tests: Array.from({ length: 505 }, (_, i) => ({ id: `t-${i}`, name: `Test ${i}`, status: 'passed' as const })),
    }];
    viewless.body.append(viewless.adoptNode(detached));
    await detached.updateComplete;
    expect(detached.isConnected).to.equal(true);
    detached.remove();
  });

  it('keeps the existing statusFilter and emits no lr-filter-change when a request listener re-assigns the same reference or snapshot', async () => {
    const suites = [
      { id: 's', name: 'Suite', tests: [
        { id: 'a', name: 'Pass', status: 'passed' as const },
        { id: 'b', name: 'Fail', status: 'failed' as const },
      ] },
    ];
    const currentFilter: TestStatus[] = ['passed'];
    const el = await fixture<LyraTestResults>(html`<lr-test-results .suites=${suites}></lr-test-results>`);
    el.statusFilter = currentFilter;
    await el.updateComplete;

    let changes = 0;
    el.addEventListener('lr-filter-change', () => { changes += 1; });

    // Re-assigning the exact caller array reference inside lr-filter-request vetoes the commit.
    el.addEventListener('lr-filter-request', () => { el.statusFilter = currentFilter; }, { once: true });
    el.shadowRoot!.querySelector<HTMLButtonElement>('[part="filter-toggle"][data-status="failed"]')!.click();
    await el.updateComplete;
    expect(changes).to.equal(0);
    expect(el.statusFilter).to.deep.equal(['passed']);

    // Re-assigning the round-tripped snapshot reference inside lr-filter-request also vetoes the commit.
    el.addEventListener('lr-filter-request', () => { el.statusFilter = el.statusFilter; }, { once: true });
    el.shadowRoot!.querySelector<HTMLButtonElement>('[part="filter-toggle"][data-status="failed"]')!.click();
    await el.updateComplete;
    expect(changes).to.equal(0);
    expect(el.statusFilter).to.deep.equal(['passed']);

    // Same round-trip veto on the initial default empty snapshot before any explicit assignment.
    const fresh = await fixture<LyraTestResults>(html`<lr-test-results .suites=${suites}></lr-test-results>`);
    let freshChanges = 0;
    fresh.addEventListener('lr-filter-change', () => { freshChanges += 1; });
    fresh.addEventListener('lr-filter-request', () => { fresh.statusFilter = fresh.statusFilter; }, { once: true });
    fresh.shadowRoot!.querySelector<HTMLButtonElement>('[part="filter-toggle"][data-status="failed"]')!.click();
    await fresh.updateComplete;
    expect(freshChanges).to.equal(0);
    expect(fresh.statusFilter).to.deep.equal([]);
  });

  it('resets status counts and truncation on oversized legacy input so later filter changes announce no limit', async () => {
    const el = await fixture<LyraTestResults>(html`
      <lr-test-results
        .strings=${{ testResultsLimit: 'OVERSIZED-LIMIT-MARKER-{count}' }}
        .suites=${[{ id: 's', name: 'Suite', tests: [{ id: 'p', name: 'Pass', status: 'passed' }] }]}
      ></lr-test-results>
    `);
    await el.updateComplete;

    el.suites = [{
      id: 'oversized',
      name: 'Oversized',
      tests: [{ id: 't1', name: 'Too large', status: 'failed', message: 'x'.repeat(70_000) }],
    }];
    await el.updateComplete;
    expect(el.shadowRoot!.querySelector('[part="input-error"]') !== null).to.equal(true);

    el.statusFilter = ['passed'];
    await el.updateComplete;
    el.statusFilter = ['failed'];
    await el.updateComplete;

    expect(el.shadowRoot!.querySelector('[part="limit"]') === null).to.equal(true);
    expect(sinkTexts('polite').some((text) => text.includes('OVERSIZED-LIMIT-MARKER'))).to.equal(false);
  });

  it('surfaces the limit notice when suites truncate at the collection snapshot boundary with at most 1,000 tests', async () => {
    const el = await fixture<LyraTestResults>(html`<lr-test-results></lr-test-results>`);
    expectDevWarning(collectionTruncationWarningKey(el.localName, 'suites'));

    el.suites = Array.from({ length: 10_001 }, (_, index) => ({
      id: `suite-${index}`,
      name: `Suite ${index}`,
      tests: index === 0 ? [{ id: 't0', name: 'First test', status: 'passed' as const }] : [],
    }));
    await el.updateComplete;

    expect(el.shadowRoot!.querySelectorAll('[part="test"]').length).to.equal(1);
    const limit = el.shadowRoot!.querySelector('[part="limit"]');
    expect(limit?.getAttribute('role')).to.equal('note');
    expect(limit?.textContent).to.include('1,000');

    // Boundary truncation still surfaces [part="limit"] even when all retained suites are empty.
    el.suites = Array.from({ length: 10_001 }, (_, index) => ({
      id: `empty-suite-${index}`,
      name: `Empty ${index}`,
      tests: [],
    }));
    await el.updateComplete;

    expect(el.shadowRoot!.querySelector('[part="empty"]') !== null).to.equal(true);
    expect(el.shadowRoot!.querySelector('[part="limit"]')?.getAttribute('role')).to.equal('note');
  });

  it('mixes active filter-toggle hover and press backgrounds from --lr-test-results-filter-active-bg', async () => {
    const el = await fixture<LyraTestResults>(html`
      <lr-test-results
        .suites=${[{ id: 's', name: 'Suite', tests: [{ id: 'a', name: 'Pass', status: 'passed' }] }]}
        .statusFilter=${['passed']}
      ></lr-test-results>
    `);
    el.style.setProperty('--lr-test-results-filter-active-bg', 'rgb(10, 120, 210)');
    el.style.setProperty('--lr-transition-interactive', 'none');

    const pressed = el.shadowRoot!.querySelector<HTMLButtonElement>('[part="filter-toggle"][aria-pressed="true"]')!;
    const pressedStyle = getComputedStyle(pressed);
    expect(pressedStyle.backgroundColor).to.equal('rgb(10, 120, 210)');

    const mixPartner = pressedStyle.getPropertyValue('--lr-color-mix-partner').trim();
    const mixHover = pressedStyle.getPropertyValue('--lr-color-mix-hover').trim();
    const mixActive = pressedStyle.getPropertyValue('--lr-color-mix-active').trim();
    const probe = document.createElement('div');
    document.body.append(probe);
    probe.style.backgroundColor = `color-mix(in oklab, rgb(10, 120, 210), ${mixPartner} ${mixHover})`;
    const expectedHover = getComputedStyle(probe).backgroundColor;
    probe.style.backgroundColor = `color-mix(in oklab, rgb(10, 120, 210), ${mixPartner} ${mixActive})`;
    const expectedActive = getComputedStyle(probe).backgroundColor;
    probe.remove();

    expect(expectedHover).not.to.equal('rgb(10, 120, 210)');
    expect(expectedActive).not.to.equal(expectedHover);

    try {
      await hoverUntilMatched(pressed, 'active filter toggle hover');
      await waitUntil(() => getComputedStyle(pressed).backgroundColor === expectedHover, 'active hover should mix from --lr-test-results-filter-active-bg');
      await sendMouse({ type: 'down' });
      await waitUntil(() => getComputedStyle(pressed).backgroundColor === expectedActive, 'active press should mix from --lr-test-results-filter-active-bg');
    } finally {
      await sendMouse({ type: 'up' });
      await resetMouse();
    }
  });

  it('preserves provider state across a same-task DOM move and replays once without aborting on genuine reconnect', async () => {
    const signals: AbortSignal[] = [];
    let deferNext = false;
    let releaseDeferred: (() => void) | undefined;
    const page = () => ({
      total: 1,
      rows: [{
        key: JSON.stringify(['s1', 'f1']),
        order: 0,
        value: {
          suiteId: 's1',
          suiteName: 'Suite 1',
          test: { id: 'f1', name: 'Failing test', status: 'failed' as const, message: 'boom' },
        },
      }],
      summary: { total: 1, passed: 0, failed: 1, skipped: 0, running: 0 },
    });
    const source: TestResultsSource = {
      revision: 1,
      lookup: async () => [],
      locate: async () => null,
      query: async ({ signal }) => {
        signals.push(signal);
        if (deferNext) {
          deferNext = false;
          await new Promise<void>((resolve) => { releaseDeferred = resolve; });
        }
        return page();
      },
    };

    const el = await fixture<LyraTestResults>(html`<lr-test-results .dataSource=${source}></lr-test-results>`);
    await waitUntil(() => el.sourceTotal === 1, 'initial provider page settled');
    await el.updateComplete;
    expect(signals.length).to.equal(1);

    // Collapse the auto-expanded failure so sourceExpanded records an explicit user override.
    const toggle = () => el.shadowRoot!.querySelector<HTMLButtonElement>('[part="test-expand-toggle"]')!;
    expect(toggle().getAttribute('aria-expanded')).to.equal('true');
    toggle().click();
    await el.updateComplete;
    expect(toggle().getAttribute('aria-expanded')).to.equal('false');

    // Same-task DOM move plus an unrelated property update keeps the query count and sourceExpanded intact.
    const parent = el.parentNode!;
    el.remove();
    parent.appendChild(el);
    el.runId = 'moved-run';
    await el.updateComplete;
    await Promise.resolve();
    await el.updateComplete;
    expect(signals.length).to.equal(1);
    expect(signals[0]!.aborted).to.equal(false);
    expect(toggle().getAttribute('aria-expanded')).to.equal('false');

    // Genuine disconnect across a microtask boundary resets sourceExpanded and replays exactly one query without aborting it.
    deferNext = true;
    el.remove();
    await Promise.resolve();
    parent.appendChild(el);
    await waitUntil(() => signals.length === 2, 'reconnect replay query started');
    await el.updateComplete;
    expect(signals.length).to.equal(2);
    expect(signals[1]!.aborted).to.equal(false);

    releaseDeferred!();
    await waitUntil(() => el.sourceTotal === 1, 'replayed provider page settled');
    await el.updateComplete;
    expect(signals.length).to.equal(2);
    expect(signals[1]!.aborted).to.equal(false);
    expect(toggle().getAttribute('aria-expanded')).to.equal('true');
  });
});
