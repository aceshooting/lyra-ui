import { elementUpdated, expect, fixture, html, oneEvent } from '@open-wc/testing';
import { expectDevWarning } from '../../../../test/expected-dev-warnings.js';
import { collectionTruncationWarningKey } from '../../../internal/collection-snapshot.js';
import { registerLyraLocale } from '../../../internal/localization.js';
import { setLyraLocale } from '../../../internal/localization-runtime.js';
import { restoreLyraLocaleAfterEach } from '../../../../test/active-locale.js';
import { sinkTexts } from '../../../../test/announcements.js';
import { expectLocaleFallback } from '../../../../test/expected-locale-fallbacks.js';
import type {
  LyraLogEntry,
  LyraLogFilterChangeDetail,
  LyraLogSelectDetail,
  LyraLogViewer,
} from './log-viewer.class.js';
import {
  compileLogMatcher,
  exportRecordsToJsonl,
  extractFieldRows,
  findTextMatches,
  formatLogTimestamp,
  getLogTimestampFormatter,
  isSafeRegexPattern,
  normalizeLogEntry,
  normalizeLogLevels,
  textMatchesQuery,
} from './log-viewer-model.js';
import '../../lr-log-viewer.js';
import '../../../translations/ar/data.js';
import '../../../translations/ar/shared.js';

restoreLyraLocaleAfterEach();

const BASE_ENTRIES: readonly LyraLogEntry[] = [
  {
    id: 'e1',
    timestamp: '2026-01-15T10:00:00.125Z',
    level: 'trace',
    source: 'net',
    message: 'Socket opened',
  },
  {
    id: 'e2',
    timestamp: 1768471201000,
    level: 'debug',
    source: 'auth',
    message: 'Token verified for user',
    fields: { userId: 'u_42', scopes: ['read', 'write'], meta: { region: 'eu-west' } },
  },
  {
    id: 'e3',
    timestamp: new Date('2026-01-15T10:00:02.500Z'),
    level: 'info',
    source: 'worker',
    message: 'Pipeline step completed',
  },
  {
    id: 'e4',
    timestamp: 'custom-ts-label',
    level: 'warn',
    source: 'gateway',
    message: 'Latency budget exceeded',
  },
  {
    id: 'e5',
    level: 'error',
    source: 'db',
    message: 'Query timeout on replica',
    fields: { queryId: 'q99', retries: 3, ok: false, note: null },
  },
  {
    id: 'e6',
    level: 'fatal',
    message: 'Supervisor halting process',
  },
];

describe('<lr-log-viewer>', () => {
  it('renders accessible empty state, custom emptyLabel, and empty slot', async () => {
    const el = await fixture<LyraLogViewer>(html`<lr-log-viewer></lr-log-viewer>`);
    expect(el.shadowRoot!.querySelector('[part="empty"]')?.textContent?.trim()).to.equal('No log entries');
    expect(el.exportJsonl()).to.equal('');
    await expect(el).to.be.accessible();

    el.emptyLabel = 'Waiting for events';
    await elementUpdated(el);
    expect(el.shadowRoot!.querySelector('[part="empty"]')?.textContent?.trim()).to.equal('Waiting for events');

    const slotted = await fixture<LyraLogViewer>(html`
      <lr-log-viewer><span slot="empty">Custom empty</span></lr-log-viewer>
    `);
    const slot = slotted.shadowRoot!.querySelector<HTMLSlotElement>('slot[name="empty"]')!;
    expect(slot.assignedElements().length).to.equal(1);
    await expect(slotted).to.be.accessible();
  });

  it('renders populated logs, respects host aria-label precedence, and passes axe', async () => {
    const el = await fixture<LyraLogViewer>(html`
      <lr-log-viewer label="Runtime logs" .entries=${BASE_ENTRIES}></lr-log-viewer>
    `);
    const base = el.shadowRoot!.querySelector<HTMLElement>('[part="base"]')!;
    expect(base.getAttribute('aria-label')).to.equal('Runtime logs');
    expect(el.shadowRoot!.querySelectorAll('[part~="entry"]').length).to.equal(6);
    expect(el.entries.length).to.equal(6);
    expect(Object.isFrozen(el.entries)).to.equal(true);
    await expect(el).to.be.accessible();

    el.setAttribute('aria-label', 'Host override logs');
    await elementUpdated(el);
    expect(base.getAttribute('aria-label')).to.equal('Host override logs');

    // Reassigning the same readback or same source is a safe no-op.
    const readback = el.entries;
    el.entries = readback;
    el.entries = BASE_ENTRIES;
    await elementUpdated(el);
    expect(el.entries.length).to.equal(6);
  });

  it('toggles timestamps, sources, wrap, and attribute removal / blank max-entries defaults', async () => {
    const el = await fixture<LyraLogViewer>(html`
      <lr-log-viewer
        .entries=${BASE_ENTRIES}
        without-timestamps
        without-sources
        wrap
        max-entries=""
      ></lr-log-viewer>
    `);
    expect(el.withoutTimestamps).to.equal(true);
    expect(el.withoutSources).to.equal(true);
    expect(el.wrap).to.equal(true);
    expect(el.maxEntries).to.equal(10_000);
    expect(el.shadowRoot!.querySelectorAll('[part="timestamp"]').length).to.equal(0);
    expect(el.shadowRoot!.querySelectorAll('[part="source"]').length).to.equal(0);

    el.removeAttribute('without-timestamps');
    el.removeAttribute('without-sources');
    el.removeAttribute('wrap');
    await elementUpdated(el);
    expect(el.withoutTimestamps).to.equal(false);
    expect(el.withoutSources).to.equal(false);
    expect(el.wrap).to.equal(false);
    expect(el.shadowRoot!.querySelectorAll('[part="timestamp"]').length).to.equal(4);
    expect(el.shadowRoot!.querySelectorAll('[part="source"]').length).to.equal(5);
  });

  it('discloses a cut append even when none of the newest entries can be copied', async () => {
    const el = await fixture<LyraLogViewer>(html`<lr-log-viewer max-entries="1"></lr-log-viewer>`);
    const batch = [{ message: 'valid' }, { message: 'uncopyable', extra: new WeakMap() }];
    const notice = () => el.shadowRoot!.querySelector('[part="limit"]')?.textContent ?? null;
    el.append(batch);
    await elementUpdated(el);
    expect(el.entries.length).to.equal(0);
    expect(notice()).to.equal('Showing the newest 0 of 2 log entries.');

    el.append({ message: 'kept' });
    await elementUpdated(el);
    const kept = el.entries;
    el.append(batch);
    await elementUpdated(el);
    expect(el.entries === kept).to.equal(true);
    expect(el.entries[0]!.message).to.equal('kept');
    expect(notice()).to.equal('Showing the newest 1 of 5 log entries.');
    el.clear();
    await elementUpdated(el);
    expect(notice()).to.equal(null);
  });

  it('supports incremental append(), bounded maxEntries retention, clear(), and exportJsonl()', async () => {
    const el = await fixture<LyraLogViewer>(html`
      <lr-log-viewer max-entries="4"></lr-log-viewer>
    `);
    el.append({ level: 'info', source: 'a', message: 'one' });
    el.append([
      { level: 'warn', source: 'b', message: 'two' },
      { level: 'error', source: 'c', message: 'three' },
      { level: 'info', source: 'd', message: 'four' },
      { level: 'fatal', source: 'e', message: 'five' },
    ]);
    await elementUpdated(el);

    expect(el.entries.length).to.equal(4);
    expect(el.entries[0]?.message).to.equal('two');
    expect(el.entries[3]?.message).to.equal('five');
    expect(el.shadowRoot!.querySelector('[part="limit"]')?.textContent).to.include('4');

    // Shrinking maxEntries trims oldest entries in place.
    el.maxEntries = 2;
    await elementUpdated(el);
    expect(el.entries.length).to.equal(2);
    expect(el.entries[0]?.message).to.equal('four');

    // Exporting JSONL emits one valid JSON record per filtered entry.
    el.levels = ['fatal'];
    await elementUpdated(el);
    const jsonl = el.exportJsonl();
    const lines = jsonl.split('\n');
    expect(lines.length).to.equal(1);
    const parsed = JSON.parse(lines[0]!) as { level: string; message: string };
    expect(parsed.level).to.equal('fatal');
    expect(parsed.message).to.equal('five');

    // Appending invalid or empty payloads is a safe no-op; DOM nodes fall back to Element.prototype.append.
    el.append([] as LyraLogEntry[]);
    el.append({ message: 123 } as unknown as LyraLogEntry);
    el.append();
    const lightSpan = document.createElement('span');
    lightSpan.slot = 'empty';
    lightSpan.textContent = 'Slotted via DOM append';
    el.append(lightSpan);
    expect(el.children.length).to.equal(1);
    expect(el.entries.length).to.equal(2);
    lightSpan.remove();

    // Appending a batch larger than maxEntries triggers truncation accounting and keeps the newest.
    el.append([
      { level: 'info', message: 'entry-a' },
      { level: 'info', message: 'entry-b' },
      { level: 'info', message: 'entry-c' },
      { level: 'info', message: 'entry-d' },
    ]);
    await elementUpdated(el);
    expect(el.entries.length).to.equal(2);
    expect(el.entries[1]?.message).to.equal('entry-d');

    // Ring buffer compacts head offset after >256 single-entry evictions.
    el.maxEntries = 10;
    for (let i = 0; i < 300; i += 1) {
      el.append({ level: 'info', message: `ring-${i}` });
    }
    await elementUpdated(el);
    expect(el.entries.length).to.equal(10);
    expect(el.entries[9]?.message).to.equal('ring-299');

    // Appending a match while search previously had zero matches and buffer has spare room activates match 1.
    el.levels = [];
    el.maxEntries = 20;
    el.query = 'fresh-hit';
    await elementUpdated(el);
    expect(el.shadowRoot!.querySelector('[part="match-count"]')?.textContent?.trim()).to.equal('No matches');
    el.append({ level: 'info', message: 'fresh-hit-1' });
    await elementUpdated(el);
    expect(el.shadowRoot!.querySelector('[part="match-count"]')?.textContent?.trim()).to.equal('Match 1 of 1');

    // Evicting while selectedIndex/activeMatchIndex are near the end clamps pointers cleanly.
    el.query = 'evict-me';
    el.maxEntries = 3;
    el.entries = [
      { level: 'info', message: 'evict-me 1' },
      { level: 'info', message: 'evict-me 2' },
      { level: 'info', message: 'evict-me 3' },
    ];
    await elementUpdated(el);
    const allRows = el.shadowRoot!.querySelectorAll<HTMLButtonElement>('[part~="row"]');
    allRows[2]!.click();
    el.shadowRoot!.querySelector<HTMLButtonElement>('[part="prev-match"]')!.click();
    await elementUpdated(el);
    el.append({ level: 'warn', message: 'other-entry-1' });
    el.append({ level: 'warn', message: 'other-entry-2' });
    await elementUpdated(el);
    expect(el.shadowRoot!.querySelectorAll('[part~="entry"]').length).to.equal(1);

    // clear() resets entries and UI.
    el.clear();
    await elementUpdated(el);
    expect(el.entries.length).to.equal(0);
    expect(el.shadowRoot!.querySelector('[part="empty"]') !== null).to.equal(true);
  });

  it('filters by level pills with live counts and emits lr-filter-change', async () => {
    const el = await fixture<LyraLogViewer>(html`
      <lr-log-viewer .entries=${BASE_ENTRIES}></lr-log-viewer>
    `);
    const errorPill = el.shadowRoot!.querySelector<HTMLButtonElement>('[part~="level-filter-error"]')!;
    expect(errorPill.querySelector('[part="level-count"]')?.textContent?.trim()).to.equal('1');

    const pending = oneEvent(el, 'lr-filter-change');
    errorPill.click();
    const event = (await pending) as CustomEvent<LyraLogFilterChangeDetail>;
    await elementUpdated(el);

    expect(event.detail.levels).to.deep.equal(['error']);
    expect(event.detail.filteredCount).to.equal(1);
    expect(el.shadowRoot!.querySelectorAll('[part~="entry"]').length).to.equal(1);
    expect(errorPill.getAttribute('aria-pressed')).to.equal('true');

    // Clicking again clears the level filter.
    errorPill.click();
    await elementUpdated(el);
    expect(el.levels).to.deep.equal([]);
    expect(el.shadowRoot!.querySelectorAll('[part~="entry"]').length).to.equal(6);

    // Invalid levels property values are normalized safely.
    el.levels = ['warn', 'unknown' as never, 'warn'];
    await elementUpdated(el);
    expect(el.shadowRoot!.querySelectorAll('[part~="entry"]').length).to.equal(1);
  });

  it('filters by substring and safe regex, and fails closed on invalid or ReDoS regex without throwing', async () => {
    const el = await fixture<LyraLogViewer>(html`
      <lr-log-viewer .entries=${BASE_ENTRIES}></lr-log-viewer>
    `);
    const input = el.shadowRoot!.querySelector<HTMLInputElement>('[part="search-input"]')!;
    const regexBtn = el.shadowRoot!.querySelector<HTMLButtonElement>('[part~="regex-toggle"]')!;

    // Substring match against message and source.
    input.value = 'gateway';
    input.dispatchEvent(new Event('input', { bubbles: true }));
    await elementUpdated(el);
    expect(el.shadowRoot!.querySelectorAll('[part~="entry"]').length).to.equal(1);
    expect(el.shadowRoot!.querySelectorAll('[part~="match"]').length).to.be.greaterThan(0);

    // Valid regex match.
    regexBtn.click();
    await elementUpdated(el);
    input.value = 'timeout|halting';
    input.dispatchEvent(new Event('input', { bubbles: true }));
    await elementUpdated(el);
    expect(el.regex).to.equal(true);
    expect(el.shadowRoot!.querySelectorAll('[part~="entry"]').length).to.equal(2);
    expect(el.shadowRoot!.querySelector('[part="regex-warning"]') === null).to.equal(true);

    // Syntax-invalid regex fails closed to literal matching + warning banner + announcement.
    el.append({ level: 'info', message: 'Literal [unclosed token' });
    input.value = '[unclosed';
    input.dispatchEvent(new Event('input', { bubbles: true }));
    await elementUpdated(el);
    expect(el.shadowRoot!.querySelector('[part="regex-warning"]') !== null).to.equal(true);
    expect(input.getAttribute('aria-invalid')).to.equal('true');
    expect(el.shadowRoot!.querySelectorAll('[part~="entry"]').length).to.equal(1);
    expect(sinkTexts('polite').some((text) => text.includes('literal text'))).to.equal(true);
    await expect(el).to.be.accessible();

    // ReDoS nested-quantifier regex also fails closed cleanly.
    el.append({ level: 'info', message: 'Pattern (a+)+$ appears literally' });
    input.value = '(a+)+$';
    input.dispatchEvent(new Event('input', { bubbles: true }));
    await elementUpdated(el);
    expect(el.shadowRoot!.querySelector('[part="regex-warning"]') !== null).to.equal(true);
    expect(el.shadowRoot!.querySelectorAll('[part~="entry"]').length).to.equal(1);

    // Clearing search removes warning and restores all entries.
    const clearBtn = el.shadowRoot!.querySelector<HTMLButtonElement>('[part="search-clear"]')!;
    clearBtn.click();
    await elementUpdated(el);
    expect(el.query).to.equal('');
    expect(el.shadowRoot!.querySelector('[part="regex-warning"]') === null).to.equal(true);
    expect(el.shadowRoot!.querySelectorAll('[part~="entry"]').length).to.equal(8);
  });

  it('expands inline structured fields inspector, handles cycles/depth/types, and passes axe', async () => {
    const cyclic: Record<string, unknown> = {
      name: 'job-1',
      count: 42,
      active: true,
      tags: ['alpha', 'beta'],
      emptyObj: {},
      emptyArr: [],
      missing: null,
      when: new Date('2026-01-15T12:00:00.000Z'),
      deep: { l1: { l2: { l3: { l4: { l5: { l6: { l7: ['too-deep'] } } } } } } },
    };
    cyclic['self'] = cyclic;

    const el = await fixture<LyraLogViewer>(html`
      <lr-log-viewer
        .entries=${[
          { id: 'c1', level: 'info', message: 'Structured entry', fields: cyclic },
          { id: 'c2', level: 'info', message: 'Plain entry' },
        ]}
      ></lr-log-viewer>
    `);

    const rows = el.shadowRoot!.querySelectorAll<HTMLButtonElement>('[part~="row"]');
    const selectPending = oneEvent(el, 'lr-log-select');
    rows[0]!.click();
    const selectEvent = (await selectPending) as CustomEvent<LyraLogSelectDetail>;
    await elementUpdated(el);

    expect(selectEvent.detail.expanded).to.equal(true);
    expect(selectEvent.detail.index).to.equal(0);
    expect(rows[0]!.querySelector('[aria-expanded]')!.getAttribute('aria-expanded')).to.equal('true');
    const detail = el.shadowRoot!.querySelector('[part="detail"]');
    expect(detail !== null).to.equal(true);
    expect(detail?.textContent).to.include('Circular reference');
    expect(detail?.textContent).to.include('alpha');
    expect(el.shadowRoot!.querySelector('[part="fields-truncated"]') !== null).to.equal(true);
    await expect(el).to.be.accessible();

    // JSONL export safely handles the cyclic fields without throwing.
    const jsonl = el.exportJsonl();
    expect(jsonl).to.include('[Circular]');
    expect(() => JSON.parse(jsonl.split('\n')[0]!)).to.not.throw();

    // Clicking a plain entry emits lr-log-select with expanded: false.
    const plainPending = oneEvent(el, 'lr-log-select');
    rows[1]!.click();
    const plainEvent = (await plainPending) as CustomEvent<LyraLogSelectDetail>;
    expect(plainEvent.detail.expanded).to.equal(false);
    expect(plainEvent.detail.index).to.equal(1);
  });

  it('virtualizes 10,000 log entries into a small DOM window', async () => {
    const big: LyraLogEntry[] = Array.from({ length: 10_000 }, (_, i) => ({
      id: `row-${i}`,
      level: i % 20 === 0 ? 'error' : 'info',
      source: 'svc',
      message: `Event number ${i}`,
    }));
    const el = await fixture<LyraLogViewer>(html`<lr-log-viewer .entries=${big}></lr-log-viewer>`);
    expect(el.entries.length).to.equal(10_000);
    const mountedCount = el.shadowRoot!.querySelectorAll('[part~="entry"]').length;
    expect(mountedCount).to.be.greaterThan(5);
    expect(mountedCount).to.be.lessThan(60);

    // Scrolling halfway down mounts entries around the middle.
    const viewport = el.shadowRoot!.querySelector<HTMLElement>('[part="viewport"]')!;
    viewport.scrollTop = viewport.scrollHeight / 2;
    viewport.dispatchEvent(new Event('scroll'));
    await elementUpdated(el);
    const visibleIndices = Array.from(
      el.shadowRoot!.querySelectorAll<HTMLElement>('[part~="entry"]'),
      (node) => Number(node.dataset['index']),
    );
    expect(visibleIndices.some((idx) => idx >= 4990 && idx <= 5020)).to.equal(true);
    expect(visibleIndices.length).to.be.lessThan(60);
  });

  it('survives hostile inputs: revoked proxy, throwing getter, sparse 1e7 array, cyclic object, and __proto__', async () => {
    const el = await fixture<LyraLogViewer>(html`<lr-log-viewer></lr-log-viewer>`);

    expectDevWarning(collectionTruncationWarningKey('lr-log-viewer', 'entries'));
    // Revoked proxy & null as entries root and in append().
    const { proxy: revokedRoot, revoke: revokeRoot } = Proxy.revocable<LyraLogEntry[]>([], {});
    revokeRoot();
    expect(() => {
      el.entries = null as unknown as LyraLogEntry[];
      el.entries = revokedRoot;
      el.append(revokedRoot);
    }).to.not.throw();
    await elementUpdated(el);
    expect(el.entries.length).to.equal(0);

    // Throwing getter inside an entry.
    const throwingEntry = {
      level: 'error',
      get message(): string {
        throw new Error('boom');
      },
    } as unknown as LyraLogEntry;
    expect(() => {
      el.entries = [throwingEntry, { level: 'info', message: 'Survivor' }];
    }).to.not.throw();
    await elementUpdated(el);
    expect(el.entries.length).to.equal(1);
    expect(el.entries[0]?.message).to.equal('Survivor');

    // Sparse Array(1e7) completes immediately and retains tail entry safely.
    const sparse = new Array<LyraLogEntry>(1e7);
    sparse[9_999_999] = { level: 'warn', message: 'Tail of sparse array' };
    expect(() => {
      el.entries = sparse;
    }).to.not.throw();
    await elementUpdated(el);
    expect(el.entries.length).to.equal(1);
    expect(el.entries[0]?.message).to.equal('Tail of sparse array');

    // __proto__ key inside fields does not pollute Object.prototype and renders safely.
    const protoFields: Record<string, unknown> = Object.create(null) as Record<string, unknown>;
    protoFields['__proto__'] = { polluted: true };
    protoFields['normal'] = 'ok';
    el.entries = [{ level: 'info', message: 'Proto payload', fields: protoFields }];
    await elementUpdated(el);
    expect(({} as Record<string, unknown>)['polluted']).to.equal(undefined);
    el.shadowRoot!.querySelector<HTMLButtonElement>('[part~="row"]')!.click();
    await elementUpdated(el);
    expect(el.shadowRoot!.querySelector('[part="detail"]')?.textContent).to.include('normal');
    expect(el.exportJsonl()).to.include('normal');
  });

  it('applies .strings overrides and registerLyraLocale() to rendered DOM copy', async () => {
    expectLocaleFallback('x-log-test', [
      'logViewerLabel',
      'logViewerToolbar',
      'logViewerEntries',
      'logViewerSearchPlaceholder',
      'logViewerRegex',
      'logViewerLevelFilters',
      'logViewerLevelTrace',
      'logViewerLevelDebug',
      'logViewerLevelInfo',
      'logViewerLevelWarn',
      'logViewerLevelError',
      'logViewerLevelFatal',
      'logViewerPreviousMatch',
      'logViewerNextMatch',
    ]);
    registerLyraLocale('x-log-test', {
      search: 'Rechercher journaux',
      clear: 'Effacer recherche',
      jumpToLatest: 'Aller au dernier',
      viewerSearchNoMatches: 'Aucun resultat',
    });
    setLyraLocale('x-log-test');

    const el = await fixture<LyraLogViewer>(html`
      <lr-log-viewer
        .entries=${BASE_ENTRIES}
        query="zzzz-nomatch"
        .strings=${{
          logViewerEmpty: 'Rien ici',
          logViewerNoMatches: 'Aucune ligne correspondante',
          logViewerWrap: 'Retour ligne',
          logViewerFollow: 'Suivre',
          logViewerExport: 'Exporter',
        }}
      ></lr-log-viewer>
    `);

    const searchInput = el.shadowRoot!.querySelector<HTMLInputElement>('[part="search-input"]')!;
    const clearBtn = el.shadowRoot!.querySelector<HTMLButtonElement>('[part="search-clear"]')!;
    const matchCount = el.shadowRoot!.querySelector('[part="match-count"]')!;
    const empty = el.shadowRoot!.querySelector('[part="empty"]')!;
    const wrapBtn = el.shadowRoot!.querySelector('[part~="wrap-toggle"]')!;
    const followBtn = el.shadowRoot!.querySelector('[part~="follow-toggle"]')!;

    expect(searchInput.getAttribute('aria-label')).to.equal('Rechercher journaux');
    expect(clearBtn.getAttribute('aria-label')).to.equal('Effacer recherche');
    expect(matchCount.textContent?.trim()).to.equal('Aucun resultat');
    expect(empty.textContent?.trim()).to.equal('Aucune ligne correspondante');
    expect(wrapBtn.textContent?.trim()).to.equal('Retour ligne');
    expect(followBtn.textContent?.trim()).to.equal('Suivre');
  });

  it('gives up a regular expression that takes too long and matches its text instead', async () => {
    const now = performance.now;
    const test = RegExp.prototype.test;
    let skew = 0;
    let tests = 0;
    performance.now = () => now.call(performance) + skew;
    RegExp.prototype.test = function (this: RegExp, text: string) {
      if (this.source === 'slow+') { tests += 1; skew += 400; }
      return test.call(this, text);
    };
    const shown = (el: LyraLogViewer) => [
      el.shadowRoot!.querySelector('[part="regex-warning"]') !== null, el.shadowRoot!.querySelectorAll('[part~="message"]').length];
    try {
      const entries = Array.from({ length: 50 }, (_, index) => ({ message: index === 40 ? 'slow+ text' : `slow ${index}` }));
      const el = await fixture<LyraLogViewer>(html`<lr-log-viewer regex query="slow+" .entries=${entries}></lr-log-viewer>`);
      expect(tests, 'lines tested before the search gave up').to.be.at.most(3);
      expect(shown(el)).to.deep.equal([true, 1]);

      el.query = 'slow';
      await el.updateComplete;
      expect(shown(el)[0]).to.equal(false);
      el.query = 'slow+';
      el.entries = [];
      await el.updateComplete;
      tests = 0;
      el.append(entries);
      await el.updateComplete;
      expect(tests).to.be.at.most(3);
      expect(shown(el)).to.deep.equal([true, 1]);
    } finally {
      performance.now = now;
      RegExp.prototype.test = test;
    }
  });

  it('stops highlighting with a regular expression whose lines take too long', () => {
    const now = performance.now;
    let skew = 0;
    performance.now = () => (skew += 200);
    try {
      const matcher = compileLogMatcher('a+', true);
      const highlighted = Array.from({ length: 20 }, () => findTextMatches('caat', matcher).length);
      expect(highlighted.filter(Boolean).length).to.equal(6);
      expect(highlighted.at(-1)).to.equal(0);
    } finally {
      performance.now = now;
    }
  });

  it('covers model edge cases for regex safety, field extraction, and timestamp formatting', () => {
    // Regex safety checks: backrefs, lookarounds, huge quantifiers, chained wildcards, char classes, trailing slash.
    expect(isSafeRegexPattern('')).to.equal(false);
    expect(isSafeRegexPattern('a'.repeat(300))).to.equal(false);
    expect(isSafeRegexPattern('foo\\')).to.equal(false);
    expect(isSafeRegexPattern('(a)\\1')).to.equal(false);
    expect(isSafeRegexPattern('(?<x>a)\\k<x>')).to.equal(false);
    expect(isSafeRegexPattern('(?=foo)')).to.equal(false);
    expect(isSafeRegexPattern('(?!foo)')).to.equal(false);
    expect(isSafeRegexPattern('(?<=foo)')).to.equal(false);
    expect(isSafeRegexPattern('(?<!foo)')).to.equal(false);
    expect(isSafeRegexPattern('(?:a+)+')).to.equal(false);
    expect(isSafeRegexPattern('((a|b))+')).to.equal(false);
    expect(isSafeRegexPattern('((ab))+')).to.equal(false);
    expect(isSafeRegexPattern('a{1,200}')).to.equal(false);
    expect(isSafeRegexPattern('a+b+c+d+')).to.equal(false);
    expect(isSafeRegexPattern('.*.*')).to.equal(false);
    expect(isSafeRegexPattern('a+a+!')).to.equal(false);
    expect(isSafeRegexPattern('a+a+a+!')).to.equal(false);
    expect(isSafeRegexPattern('\\w+\\w+\\w+!')).to.equal(false);
    expect(isSafeRegexPattern('[\\s\\S]*[\\s\\S]*[\\s\\S]*!')).to.equal(false);
    expect(isSafeRegexPattern('(a?)+')).to.equal(false);
    expect(isSafeRegexPattern('a?'.repeat(25))).to.equal(false);
    expect(isSafeRegexPattern('a{0,100}a{0,100}a{0,100}!')).to.equal(false);
    expect(isSafeRegexPattern('\\d{1,3}\\.\\d{1,3}\\.\\d{1,3}\\.\\d{1,3}')).to.equal(true);
    expect(isSafeRegexPattern('unmatched)')).to.equal(false);
    expect(isSafeRegexPattern('[unclosed')).to.equal(false);
    expect(isSafeRegexPattern('(unclosed')).to.equal(false);
    expect(isSafeRegexPattern('err(?:or|no)\\s+\\d{1,4}')).to.equal(true);
    expect(isSafeRegexPattern('[a-z0-9_]+?')).to.equal(true);
    expect(isSafeRegexPattern('a??')).to.equal(true);
    expect(isSafeRegexPattern('a{1,3}?')).to.equal(true);
    expect(isSafeRegexPattern('a{2,}')).to.equal(true);
    // The documented limit: one open-ended quantifier, the others bounded.
    expect(isSafeRegexPattern('user=\\w+ status=\\d+')).to.equal(false);
    expect(isSafeRegexPattern('user=\\w{1,40} status=\\d+')).to.equal(true);
    expect(isSafeRegexPattern('((a+)b)')).to.equal(true);
    // Many ways to split the same text: alternatives and bounded quantifiers are priced together.
    for (const slow of [
      '(\\w|a)'.repeat(42) + '!', '(\u00b5|\u03bc)'.repeat(42) + '!', '(a|ab)'.repeat(42) + '!',
      'a{0,99}a{0,99}a+!', 'a{0,99}a+!', 'a{0,99}(a{0,99})a{0,99}!', '[^\\d]{0,99}\\w{0,99}a+!',
      '\\x2e{0,99}\\.{0,99}\\.+!', '(\\d{1,40})?\\d{1,40}\\d+!', '.*\\w{0,99}!', '.*\\w{1,40}', 'a+a{0,90}!', '.*aaa\\w{0,60}!',
      // Searches ignore case, so a mixed-case run overlaps itself like `aaaa`.
      `${`a{0,25}a${'A'.repeat(24)}`.repeat(4)}!`, `${`a{0,25}a${'A'.repeat(24)}`.repeat(7)}!`, 'b{0,99}bBb{0,99}BbB{0,99}!',
    ]) expect(isSafeRegexPattern(slow), slow).to.equal(false);
    for (const search of [
      '\\d{1,3}\\.\\d{1,3}\\.\\d{1,3}\\.\\d{1,3}.*error', '(\\d{1,3})\\.(\\d{1,3})\\.(\\d{1,3})\\.(\\d{1,3}).*error',
      '\\d{1,3}.\\d{1,3}.\\d{1,3}.\\d{1,3}.*error', 'user=[^\\s]{1,40} id=\\w{1,40}\\t.*(timeout|refused|reset)',
      '(Jan|Feb|Mar|Apr|May|Jun|Jul|Aug|Sep|Oct|Nov|Dec) \\d{1,2} .*(error|warn|fatal|critical)', 'https?://.*(?:ab)?',
      'error.*user=\\w{1,40} status=\\d{1,3}', 'foo.{0,20}bar.*baz',
    ]) expect(isSafeRegexPattern(search), search).to.equal(true);
    expect(isSafeRegexPattern('(?<id>[a-f0-9]{4})')).to.equal(true);

    // Zero-length regex match terminates cleanly without emitting empty highlights.
    const anchorMatcher = compileLogMatcher('^|$', true);
    expect(anchorMatcher.regexError).to.equal(false);
    expect(findTextMatches('ab', anchorMatcher).length).to.equal(0);
    const optionalMatcher = compileLogMatcher('a?', true);
    expect(findTextMatches('ab', optionalMatcher)).to.deep.equal([{ start: 0, end: 1 }]);
    expect(findTextMatches('', optionalMatcher).length).to.equal(0);
    expect(textMatchesQuery('hello', compileLogMatcher('', false))).to.equal(true);
    expect(textMatchesQuery('', compileLogMatcher('x', false))).to.equal(false);
    // Plain text is searched to the end; a regular expression reads a bounded start of the line.
    expect(textMatchesQuery(`${'a'.repeat(5000)}needle`, compileLogMatcher('needle', false))).to.equal(true);
    expect(textMatchesQuery(`${'a'.repeat(5000)}needle`, compileLogMatcher('needle', true))).to.equal(false);

    // Long line truncation.
    const longLine = `${'x'.repeat(5000)}needle`;
    expect(findTextMatches(longLine, compileLogMatcher('x', false)).length).to.equal(64);

    // Non-array level normalization & undefined/BigInt/Date/wide/accessor/deep field extraction + JSONL.
    expect(normalizeLogLevels('not-an-array')).to.deep.equal([]);
    expect(normalizeLogEntry(null, 1)).to.equal(null);
    const wideFields: Record<string, unknown> = {
      big: 99n,
      undef: undefined,
      inf: Number.POSITIVE_INFINITY,
      longStr: 'z'.repeat(2500),
      badDate: new Date(Number.NaN),
      deepArr: [[[[[[['deep-leaf']]]]]]],
      sparseArr: [1, undefined, 3],
    };
    Object.defineProperty(wideFields, 'hiddenGetter', {
      enumerable: true,
      get() {
        return 'skip';
      },
    });
    for (let i = 0; i < 210; i += 1) wideFields[`k${i}`] = i;
    const extracted = extractFieldRows(wideFields, 'Circular');
    expect(extracted.truncated).to.equal(true);
    expect(extracted.rows.length).to.equal(200);
    expect(extractFieldRows(undefined, 'Circular').rows.length).to.equal(0);

    // Deep JSONL serialization handles rawTimestamp, BigInt, non-finite numbers, invalid Date, sparse arrays, getters, and MaxDepth.
    let nested: Record<string, unknown> = { leaf: 'end' };
    for (let d = 0; d < 15; d += 1) nested = { child: nested };
    const sparseJsonArr = new Array<unknown>(3);
    sparseJsonArr[0] = 1;
    sparseJsonArr[2] = 'x';
    const rawFields: Record<string, unknown> = {
      big: 7n,
      inf: Number.NaN,
      undef: undefined,
      badDate: new Date(Number.NaN),
      arr: sparseJsonArr,
      deep: nested,
    };
    Object.defineProperty(rawFields, 'getterProp', {
      enumerable: true,
      get() {
        return 'ignored';
      },
    });
    const deepEntry = normalizeLogEntry(
      {
        id: 'raw-1',
        timestamp: 'custom-label',
        level: 'warn',
        source: 'cli',
        message: 'Raw ts entry',
        fields: rawFields,
      },
      99,
    )!;
    const rawJsonl = exportRecordsToJsonl([deepEntry]);
    const parsedRaw = JSON.parse(rawJsonl) as Record<string, unknown>;
    expect(parsedRaw['timestamp']).to.equal('custom-label');
    expect(rawJsonl).to.include('[MaxDepth]');

    const noTs = normalizeLogEntry({ message: 'hi' }, 1)!;
    expect(formatLogTimestamp(noTs, getLogTimestampFormatter('en'))).to.equal('');
  });

  it('matches a regular expression, formats with the shared formatter and keeps unserializable array slots', () => {
    const matcher = compileLogMatcher('sock.t', true);
    expect(textMatchesQuery('Socket opened', matcher)).to.equal(true);
    expect(textMatchesQuery('Closed', matcher)).to.equal(false);
    const entry = normalizeLogEntry({ timestamp: 1768471201000, message: 'x', fields: { list: [undefined, 1] } }, 1)!;
    const expected = new Intl.DateTimeFormat('en', {
      hour: '2-digit', minute: '2-digit', second: '2-digit', fractionalSecondDigits: 3, hour12: false,
    }).format(1768471201000);
    expect(formatLogTimestamp(entry, getLogTimestampFormatter('en'))).to.equal(expected);
    expect(exportRecordsToJsonl([entry])).to.include('[null,1]');
  });

  it('marks every level pill active when its level is selected', async () => {
    const el = await fixture<LyraLogViewer>(html`<lr-log-viewer .entries=${BASE_ENTRIES}></lr-log-viewer>`);
    const activePills = (): number => el.shadowRoot!.querySelectorAll('[part~="level-filter-active"]').length;
    const parts = ['trace', 'debug', 'info', 'warn', 'error', 'fatal'] as const;
    el.levels = parts;
    await elementUpdated(el);
    expect(activePills()).to.equal(6);
    el.levels = ['info'];
    await elementUpdated(el);
    expect(activePills()).to.equal(1);
    expect(el.shadowRoot!.querySelector('[part~="level-filter-trace"]')!.part.contains('level-filter-active')).to.equal(false);
  });

  it('isolates regex glyphs, timestamps, and structured field keys left-to-right under RTL', async () => {
    const el = await fixture<LyraLogViewer>(html`
      <lr-log-viewer
        dir="rtl"
        .entries=${[
          {
            id: 'rtl-1',
            timestamp: 1768471201000,
            level: 'info',
            source: 'api.gateway',
            message: 'Request completed',
            fields: { http: { status_code: 200 } },
          },
        ]}
      ></lr-log-viewer>
    `);
    await elementUpdated(el);

    const regexToggle = el.shadowRoot!.querySelector<HTMLElement>('[part~="regex-toggle"]')!;
    const timestamp = el.shadowRoot!.querySelector<HTMLElement>('[part="timestamp"]')!;
    expect(getComputedStyle(regexToggle).direction).to.equal('ltr');
    expect(getComputedStyle(regexToggle).unicodeBidi).to.equal('isolate');
    // A time in digits reads left to right; a date with a right-to-left mark keeps that order.
    expect(getComputedStyle(timestamp).direction).to.equal('ltr');
    expect(getComputedStyle(timestamp).unicodeBidi).to.equal('isolate');
    const entries = el.entries;
    el.lang = 'ar-AE';
    el.timestampFormat = 'datetime';
    el.entries = [{ message: 'late', timestamp: '2026-03-01T21:15:00Z' }];
    await elementUpdated(el);
    const arabic = el.shadowRoot!.querySelector<HTMLElement>('[part="timestamp"]')!;
    expect(arabic.textContent).to.match(/[\u0600-\u06ff\u200f]/);
    expect(getComputedStyle(arabic).direction).to.equal('rtl');
    el.lang = '';
    el.timestampFormat = 'time';
    el.entries = entries;
    await elementUpdated(el);

    el.shadowRoot!.querySelector<HTMLButtonElement>('[part~="row"]')!.click();
    await elementUpdated(el);

    const fieldKeys = [...el.shadowRoot!.querySelectorAll<HTMLTableCellElement>('[part="field-key"]')];
    expect(fieldKeys.length).to.be.greaterThan(0);
    for (const th of fieldKeys) {
      expect(getComputedStyle(th).direction).to.equal('rtl');
      expect(th.querySelector('bdi')?.getAttribute('dir')).to.equal('ltr');
    }
  });
});
