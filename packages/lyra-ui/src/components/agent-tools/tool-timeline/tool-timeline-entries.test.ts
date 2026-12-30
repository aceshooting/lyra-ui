import { fixture, expect, html, oneEvent } from '@open-wc/testing';
import '../../lr-tool-timeline.js';
import '../../lr-tool-approval-dialog.js';
import type { LyraToolTimeline, ToolTimelineEntry } from '../../lr-tool-timeline.js';
import { expectDevWarning } from '../../../../test/expected-dev-warnings.js';
import { sinkTexts } from '../../../../test/announcements.js';
import { collectionTruncationWarningKey } from '../../../internal/collection-snapshot.js';
import { entriesEl, entryAt, chipIn, resultViewIn, openEntry, dialog, makeEntry } from '../../../../test/tool-timeline-fixtures.js';

it('projects accepted entries once, omits accessors, and retains opaque args, result, and source identities', async () => {
  let unsafeReads = 0;
  const accessorBacked = Object.create(null) as ToolTimelineEntry;
  Object.defineProperties(accessorBacked, {
    id: {
      configurable: true,
      enumerable: true,
      get: () => {
        unsafeReads += 1;
        throw new Error('tool timeline projection must not invoke source accessors');
      },
    },
    name: { configurable: true, enumerable: true, value: 'Unsafe' },
    args: { configurable: true, enumerable: true, value: {} },
    status: { configurable: true, enumerable: true, value: 'success' },
  });
  const args = { query: 'opaque' };
  const result = { rows: ['opaque'] };
  const source = makeEntry({ id: 'safe', name: 'Safe', args, result });
  const reads = new Map<string, number>();
  const originalGetOwnPropertyDescriptor = Object.getOwnPropertyDescriptor;
  Object.getOwnPropertyDescriptor = ((target: object, key: PropertyKey) => {
    if (target === source && typeof key === 'string') {
      reads.set(key, (reads.get(key) ?? 0) + 1);
    }
    return originalGetOwnPropertyDescriptor.call(Object, target, key);
  }) as typeof Object.getOwnPropertyDescriptor;
  let el: LyraToolTimeline;
  try {
    el = await fixture<LyraToolTimeline>(html`
      <lr-tool-timeline .entries=${[accessorBacked, source]}></lr-tool-timeline>
    `);
  } finally {
    Object.getOwnPropertyDescriptor = originalGetOwnPropertyDescriptor;
  }
  await el!.updateComplete;
  expect(unsafeReads).to.equal(0);
  expect(entriesEl(el!).map((row) => chipIn(row).callId)).to.deep.equal(['safe']);
  expect(el!.entries[1] === source).to.equal(true);
  const view = resultViewIn(await openEntry(el!));
  expect(view.args === args).to.equal(true);
  expect(view.result === result).to.equal(true);

  let sourceReads = 0;
  Object.defineProperty(source, 'name', {
    configurable: true,
    get: () => {
      sourceReads += 1;
      throw new Error('admitted entries must stay opaque after projection');
    },
  });
  el!.approvalReadonly = true;
  await el!.updateComplete;
  expect(sourceReads).to.equal(0);
  expect(chipIn(entriesEl(el!)[0]).name).to.equal('Safe');
  for (const field of [
    'id',
    'name',
    'args',
    'status',
    'result',
    'error',
    'sourceKey',
    'icon',
    'startedAt',
    'endedAt',
    'retryCount',
    'redactedFields',
    'needsApproval',
    'approved',
  ]) {
    expect(reads.get(field), field).to.equal(1);
  }
});

it('sorts non-finite timestamps with untimed entries after valid chronology', async () => {
  const el = (await fixture(html`
    <lr-tool-timeline
      .entries=${[
        makeEntry({ id: 'nan', startedAt: Number.NaN }),
        makeEntry({ id: 'later', startedAt: 200 }),
        makeEntry({ id: 'earlier', startedAt: 100 }),
      ]}
    ></lr-tool-timeline>
  `)) as LyraToolTimeline;
  expect(entriesEl(el).map((row) => chipIn(row).callId)).to.deep.equal(['earlier', 'later', 'nan']);
});

it('normalizes a foreign provider status once to pending for both timeline row and child chip', async () => {
  const el = await fixture<LyraToolTimeline>(html`
    <lr-tool-timeline .entries=${[makeEntry({ status: 'foreign' as never })]}></lr-tool-timeline>
  `);
  const row = entriesEl(el)[0]!;
  expect(row.dataset['status']).to.equal('pending');
  expect(chipIn(row).status).to.equal('pending');
});

it('keeps an incomplete entry status for both the timeline row and its child chip', async () => {
  const el = await fixture<LyraToolTimeline>(html`
    <lr-tool-timeline .entries=${[makeEntry({ status: 'incomplete' })]}></lr-tool-timeline>
  `);
  const row = entriesEl(el)[0]!;
  expect(el.entries[0]!.status).to.equal('incomplete');
  expect(row.dataset['status']).to.equal('incomplete');
  const chip = chipIn(row);
  await chip.updateComplete;
  expect(chip.status).to.equal('incomplete');
  expect(chip.shadowRoot!.querySelector('[part="status-text"]')!.textContent).to.equal('Incomplete');
});

it('renders one [part="entry"] per input entry, sorted chronologically by startedAt regardless of input order', async () => {
  const entries: ToolTimelineEntry[] = [
    makeEntry({ id: 'c-third', name: 'third', startedAt: 3000 }),
    makeEntry({ id: 'c-first', name: 'first', startedAt: 1000 }),
    makeEntry({ id: 'c-second', name: 'second', startedAt: 2000 }),
  ];
  const el = (await fixture(html`<lr-tool-timeline .entries=${entries}></lr-tool-timeline>`)) as LyraToolTimeline;
  const rows = entriesEl(el);
  expect(rows.length).to.equal(3);
  expect(rows.map((r) => chipIn(r).name)).to.deep.equal(['first', 'second', 'third']);
});

it('refreshes canonical fields and chronological order after a new array is assigned', async () => {
  const entries: ToolTimelineEntry[] = [
    makeEntry({ id: 'first', name: 'Before', startedAt: 1000 }),
    makeEntry({ id: 'second', name: 'Second', startedAt: 2000 }),
  ];
  const el = await fixture<LyraToolTimeline>(html`<lr-tool-timeline .entries=${entries}></lr-tool-timeline>`);
  expect(entriesEl(el).map((row) => chipIn(row).name)).to.deep.equal(['Before', 'Second']);

  entries[0]!.name = 'After';
  entries[0]!.startedAt = 3000;
  el.entries = entries;
  await el.updateComplete;
  expect(entriesEl(el).map((row) => chipIn(row).name)).to.deep.equal(['Before', 'Second']);
  el.entries = [...entries];
  await el.updateComplete;
  expect(entriesEl(el).map((row) => chipIn(row).name)).to.deep.equal(['Second', 'After']);
});

it('sorts entries with no startedAt after every timed entry, preserving their relative input order', async () => {
  const entries: ToolTimelineEntry[] = [
    makeEntry({ id: 'c-untimed-a', name: 'untimed-a' }),
    makeEntry({ id: 'c-timed', name: 'timed', startedAt: 500 }),
    makeEntry({ id: 'c-untimed-b', name: 'untimed-b' }),
  ];
  const el = (await fixture(html`<lr-tool-timeline .entries=${entries}></lr-tool-timeline>`)) as LyraToolTimeline;
  const rows = entriesEl(el);
  expect(rows.map((r) => chipIn(r).name)).to.deep.equal(['timed', 'untimed-a', 'untimed-b']);
});

it('uses deterministic first-wins duplicate identities and accepts duplicate ids with distinct source keys', async () => {
  const ambiguous = await fixture<LyraToolTimeline>(html`
    <lr-tool-timeline .entries=${[
      makeEntry({ id: 'reused', name: 'first' }),
      makeEntry({ id: 'reused', name: 'second' }),
    ]}></lr-tool-timeline>
  `);
  expect(entriesEl(ambiguous)).to.have.length(1);
  expect(chipIn(entriesEl(ambiguous)[0]!).name).to.equal('first');
  expect(dialog(ambiguous).open).to.be.false;

  const distinct = await fixture<LyraToolTimeline>(html`
    <lr-tool-timeline .entries=${[
      makeEntry({ id: 'reused', sourceKey: 'run-a', name: 'first' }),
      makeEntry({ id: 'reused', sourceKey: 'run-b', name: 'second' }),
    ]}></lr-tool-timeline>
  `);
  expect(entriesEl(distinct)).to.have.length(2);
  const activated = oneEvent(distinct, 'lr-tool-activate');
  chipIn(entriesEl(distinct)[1]).shadowRoot!.querySelector<HTMLButtonElement>('[part="base"]')!.click();
  expect((await activated).detail).to.deep.equal({ invocationId: 'reused', sourceKey: 'run-b' });
});

it('omits blank invocation identities and treats a blank source key as the absent scope', async () => {
  const el = await fixture<LyraToolTimeline>(html`
    <lr-tool-timeline .entries=${[
      makeEntry({ id: '', name: 'empty' }),
      makeEntry({ id: '   ', name: 'blank' }),
      makeEntry({ id: 'kept', sourceKey: '', name: 'first unscoped' }),
      makeEntry({ id: 'kept', name: 'later unscoped duplicate' }),
    ]}></lr-tool-timeline>
  `);

  expect(entriesEl(el)).to.have.length(1);
  expect(chipIn(entriesEl(el)[0]!).name).to.equal('first unscoped');
  const activated = oneEvent(el, 'lr-tool-activate');
  chipIn(entriesEl(el)[0]).shadowRoot!.querySelector<HTMLButtonElement>('[part="base"]')!.click();
  expect((await activated).detail).to.deep.equal({ invocationId: 'kept' });
});

it('drops malformed invocation identities while retaining a valid neighboring entry', async () => {
  const el = await fixture<LyraToolTimeline>(html`
    <lr-tool-timeline .entries=${[
      null,
      { name: 'missing-id', status: 'success' },
      { id: 42, name: 'numeric-id', status: 'success' },
      makeEntry({ id: 'kept', name: 'kept' }),
    ] as unknown as ToolTimelineEntry[]}></lr-tool-timeline>
  `);

  expect(entriesEl(el)).to.have.length(1);
  expect(chipIn(entriesEl(el)[0]!).callId).to.equal('kept');
});

it('prunes disclosure state when an identity disappears so later reuse starts collapsed', async () => {
  const entry = makeEntry({ id: 'reused', sourceKey: 'run-a' });
  const el = await fixture<LyraToolTimeline>(html`<lr-tool-timeline .entries=${[entry]}></lr-tool-timeline>`);
  await openEntry(el);
  expect((entriesEl(el)[0]!.querySelector('lr-details') as HTMLElement & { open: boolean }).open).to.be.true;

  el.entries = [];
  await el.updateComplete;
  el.entries = [{ ...entry }];
  await el.updateComplete;

  expect((entriesEl(el)[0]!.querySelector('lr-details') as HTMLElement & { open: boolean }).open).to.be.false;
});

it('bounds mounted history and exposes a localized truncation notice', async () => {
  const entries = Array.from({ length: 501 }, (_, index) => makeEntry({ id: `call-${index}` }));
  const el = await fixture<LyraToolTimeline>(html`
    <lr-tool-timeline
      .entries=${entries}
      .strings=${{ toolTimelineLimit: 'At most {count} calls shown' }}
    ></lr-tool-timeline>
  `);
  expect(entriesEl(el)).to.have.length(500);
  expect(el.shadowRoot!.querySelector('[part="limit"]')!.textContent).to.equal('At most 500 calls shown');
});

it('keeps an open row and the row under approval review mounted when history pushes them past the cap', async () => {
  const openTarget = makeEntry({ id: 'open-target' });
  const reviewTarget = makeEntry({ id: 'review-target', needsApproval: true });
  const el = await fixture<LyraToolTimeline>(html`
    <lr-tool-timeline .entries=${[openTarget, reviewTarget]}></lr-tool-timeline>
  `);
  await openEntry(el, 0);
  chipIn(entriesEl(el)[1]!).shadowRoot!.querySelector<HTMLButtonElement>('[part="base"]')!.click();
  await el.updateComplete;
  expect(dialog(el).open).to.be.true;

  const newer = Array.from({ length: 500 }, (_, index) => makeEntry({ id: `new-${index}` }));
  el.entries = [openTarget, reviewTarget, ...newer];
  await el.updateComplete;

  const rows = entriesEl(el);
  expect(rows).to.have.length(500);
  const openRow = rows.find((row) => chipIn(row).callId === 'open-target');
  const reviewRow = rows.find((row) => chipIn(row).callId === 'review-target');
  expect(openRow).to.exist;
  expect((openRow!.querySelector('lr-details') as HTMLElement & { open: boolean }).open).to.be.true;
  expect(reviewRow).to.exist;
  expect(dialog(el).open).to.be.true;
  expect(dialog(el).toolName).to.equal(reviewTarget.name);

  openRow!.querySelector('lr-details')!.dispatchEvent(new CustomEvent('lr-toggle', { detail: { expanded: false } }));
  await el.updateComplete;
  const firstIds = () => entriesEl(el).slice(0, 2).map((row) => chipIn(row).callId);
  expect(firstIds()).to.deep.equal(['review-target', 'new-1']);

  dialog(el).close('escape');
  await el.updateComplete;
  expect(firstIds()).to.deep.equal(['new-0', 'new-1']);
});

it('releases a resolved review before choosing the newest 500 calls', async () => {
  const request = makeEntry({ id: 'review', needsApproval: true });
  const el = await fixture<LyraToolTimeline>(html`<lr-tool-timeline .entries=${[request]}></lr-tool-timeline>`);
  chipIn(entryAt(el)).shadowRoot!.querySelector<HTMLButtonElement>('[part="base"]')!.click();
  await el.updateComplete;
  expect(dialog(el).open).to.be.true;

  const newer = Array.from({ length: 500 }, (_, index) => makeEntry({ id: `new-${index}` }));
  el.entries = [{ ...request, approved: true }, ...newer];
  await el.updateComplete;
  expect(dialog(el).open).to.be.false;
  expect(chipIn(entryAt(el)).callId).to.equal('new-0');
});

it('retains multiple displaced opened entries without overwriting one another past the 500-entry ceiling', async () => {
  const initial = Array.from({ length: 10 }, (_, index) =>
    makeEntry({ id: `old-${index}`, name: `tool_${index}`, startedAt: index + 1 }),
  );
  const el = await fixture<LyraToolTimeline>(html`<lr-tool-timeline .entries=${initial}></lr-tool-timeline>`);
  for (const index of [0, 1, 2]) {
    const details = entryAt(el, index).querySelector('lr-details')!;
    details.dispatchEvent(new CustomEvent('lr-toggle', { detail: { expanded: true } }));
  }
  await el.updateComplete;

  const grown = [
    ...initial,
    ...Array.from({ length: 505 }, (_, index) =>
      makeEntry({ id: `new-${index}`, name: `new_tool_${index}`, startedAt: 100 + index }),
    ),
  ];
  el.entries = grown;
  await el.updateComplete;

  expect(entriesEl(el).length).to.equal(500);
  const renderedIds = new Set(
    entriesEl(el).map((item) => item.querySelector('lr-tool-call-chip')!.getAttribute('call-id')),
  );
  expect(renderedIds.has('old-0')).to.equal(true);
  expect(renderedIds.has('old-1')).to.equal(true);
  expect(renderedIds.has('old-2')).to.equal(true);
  const limit = el.shadowRoot!.querySelector<HTMLElement>('[part="limit"]')!;
  expect(getComputedStyle(limit).overflowWrap).to.equal('anywhere');
});

it('restores opened result surfaces and syncs input truncation tracking across detach and reconnect', async () => {
  expectDevWarning(collectionTruncationWarningKey('lr-tool-timeline', 'entries'));
  const wrapper = await fixture<HTMLDivElement>(html`
    <div>
      <lr-tool-timeline
        .entries=${[makeEntry({ id: 'kept', name: 'search', startedAt: 10_001 })]}
        .strings=${{ toolTimelineInputLimit: 'Retained {count} of {total}' }}
      ></lr-tool-timeline>
    </div>
  `);
  const el = wrapper.querySelector<LyraToolTimeline>('lr-tool-timeline')!;
  const internals = el as unknown as {
    loadSurface(kind: 'result' | 'approval'): Promise<unknown>;
    loadingSurfaces: Map<'result' | 'approval', 'loading' | 'ready' | 'failed'>;
  };
  let resultLoads = 0;
  internals.loadingSurfaces.delete('result');
  internals.loadSurface = (kind) => {
    if (kind === 'result') resultLoads += 1;
    return kind === 'result' ? import('../../lr-tool-result-view.js') : import('../../lr-tool-approval-dialog.js');
  };

  el.remove();
  entryAt(el, 0).querySelector('lr-details')!.dispatchEvent(
    new CustomEvent('lr-toggle', { detail: { expanded: true }, bubbles: true, composed: true }),
  );
  expect(resultLoads).to.equal(0);

  const overflow = Array.from({ length: 10_000 }, (_, index) =>
    makeEntry({ id: `old-${index}`, name: 'tool', startedAt: index }),
  );
  overflow.push(makeEntry({ id: 'kept', name: 'search', startedAt: 10_001 }));
  el.entries = overflow;

  const before = sinkTexts('polite').length;
  wrapper.append(el);
  await el.updateComplete;

  expect(resultLoads).to.equal(1);
  expect(sinkTexts('polite').slice(before)).not.to.include('Retained 10,000 of 10,001');
});

it('returns to an earlier entries list without losing or repeating rows', async () => {
  const el = await fixture<LyraToolTimeline>(html`<lr-tool-timeline></lr-tool-timeline>`);
  el.entries = [makeEntry({ id: 'a', name: 'First' })];
  const first = el.entries;
  await el.updateComplete;
  el.entries = [makeEntry({ id: 'b', name: 'Second' }), makeEntry({ id: 'c', name: 'Third' })];
  await el.updateComplete;
  expect(entriesEl(el).length).to.equal(2);
  el.entries = first;
  await el.updateComplete;
  expect(entriesEl(el).length).to.equal(1);
});

it('masks a field added to a shared path list before the record reached this timeline', async () => {
  const redactedFields: string[] = [];
  const record = makeEntry({ result: { amount: 42 }, redactedFields });
  await fixture(html`<lr-tool-timeline .entries=${[record]}></lr-tool-timeline>`);
  redactedFields.push('result.amount');
  const el = await fixture<LyraToolTimeline>(html`<lr-tool-timeline .entries=${[record]}></lr-tool-timeline>`);
  const { result } = resultViewIn(await openEntry(el));
  expect((result as { amount: unknown }).amount === 42).to.equal(false);
});

it('keeps the input order of opened entries without a timestamp, however they were opened', async () => {
  const old = ['a', 'b', 'c'].map((id) => makeEntry({ id }));
  const el = await fixture<LyraToolTimeline>(html`<lr-tool-timeline .entries=${old}></lr-tool-timeline>`);
  await openEntry(el, 1);
  await openEntry(el, 0);
  el.entries = [...old, ...Array.from({ length: 500 }, (_, index) => makeEntry({ id: `new-${index}` }))];
  await el.updateComplete;
  const ids = entriesEl(el).map((row) => chipIn(row).callId);
  expect([ids.length, ids.slice(0, 3)]).to.deep.equal([500, ['a', 'b', 'new-2']]);
});
