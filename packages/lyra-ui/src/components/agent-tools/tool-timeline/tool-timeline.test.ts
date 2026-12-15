import { fixture, expect, html, oneEvent, waitUntil } from '@open-wc/testing';
import { SLOT_PRESENCE_UNRESOLVED } from '../../../internal/lyra-element.js';
import '../../lr-tool-timeline.js';
import '../../lr-tool-approval-dialog.js';
import type { LyraToolTimeline, ToolTimelineEntry, ToolTimelineApprovalDetail } from '../../lr-tool-timeline.js';
import type { LyraToolCallChip } from '../tool-call-chip/tool-call-chip.class.js';
import type { LyraJsonViewer } from '../../utility/json-viewer/json-viewer.class.js';
import type { LyraToolResultView } from '../tool-result-view/tool-result-view.class.js';
import type { LyraToolApprovalDialog } from '../tool-approval-dialog/tool-approval-dialog.class.js';
import { expectLocaleFallback } from '../../../../test/expected-locale-fallbacks.js';
import { expectDevWarning } from '../../../../test/expected-dev-warnings.js';
import { sinkTexts } from '../../../../test/announcements.js';
import { collectionTruncationWarningKey } from '../../../internal/collection-snapshot.js';

// Locale formatting and RTL fixtures deliberately retain the unregistered English messages.
expectLocaleFallback('de-DE', [
  'accessibleLabelSeparator',
  'approve',
  'deny',
  'edit',
  'envListValueHidden',
  'jsonObject',
  'jsonViewerLabel',
  'statusSuccess',
  'toolApprovalGenericTool',
  'toolApprovalHeading',
  'toolTimelineDetailsFor',
]);

function entriesEl(el: LyraToolTimeline): HTMLElement[] {
  return [...el.shadowRoot!.querySelectorAll<HTMLElement>('[part="entry"]')];
}
function entryAt(el: LyraToolTimeline, index = 0): HTMLElement {
  const entry = entriesEl(el)[index];
  if (!entry) throw new Error(`Expected tool timeline entry ${index} to render.`);
  return entry;
}
function chipIn(entry: HTMLElement | undefined): LyraToolCallChip {
  if (!entry) throw new Error('Expected a tool timeline entry containing a chip.');
  const chip = entry.querySelector<LyraToolCallChip>('lr-tool-call-chip');
  if (!chip) throw new Error('Expected the tool call chip to render.');
  return chip;
}
function resultViewIn(entry: HTMLElement | undefined): LyraToolResultView {
  if (!entry) throw new Error('Expected a tool timeline entry containing a result view.');
  const resultView = entry.querySelector<LyraToolResultView>('lr-tool-result-view');
  if (!resultView) throw new Error('Expected the tool result view to render.');
  return resultView;
}
async function openEntry(el: LyraToolTimeline, index = 0): Promise<HTMLElement> {
  const row = entryAt(el, index);
  row.querySelector('lr-details')!.dispatchEvent(
    new CustomEvent('lr-toggle', { detail: { expanded: true }, bubbles: true, composed: true }),
  );
  await el.updateComplete;
  await customElements.whenDefined('lr-tool-result-view');
  return entryAt(el, index);
}
function dialog(el: LyraToolTimeline): LyraToolApprovalDialog {
  return el.shadowRoot!.querySelector('lr-tool-approval-dialog') as LyraToolApprovalDialog;
}

function makeEntry(overrides: Partial<ToolTimelineEntry> = {}): ToolTimelineEntry {
  return {
    id: 'call-1',
    name: 'web_search',
    args: { query: 'solar inverters' },
    status: 'success',
    ...overrides,
  };
}

it('registers lr-tool-result-view when an entry first opens, not at import', async () => {
  const el = (await fixture(html`<lr-tool-timeline .entries=${[{ id: 'a', name: 'search', status: 'success' }]}></lr-tool-timeline>`)) as LyraToolTimeline;
  expect(customElements.get('lr-tool-result-view') === undefined).to.equal(true);
  await openEntry(el);
  expect(customElements.get('lr-tool-result-view') !== undefined).to.equal(true);
});

it('suppresses the chip-selection event while opening a pending approval', async () => {
  const entry = makeEntry({ needsApproval: true, approved: undefined });
  const el = (await fixture(html`<lr-tool-timeline .entries=${[entry]}></lr-tool-timeline>`)) as LyraToolTimeline;
  let leaked = 0;
  el.addEventListener('lr-tool-call-chip-select', () => leaked++);
  const chip = chipIn(entriesEl(el)[0]);
  chip.dispatchEvent(new CustomEvent('lr-tool-call-chip-select', { bubbles: true, composed: true }));
  await el.updateComplete;
  expect(leaked).to.equal(0);
  expect(dialog(el).open).to.be.true;
});

it('owns one chip activation and emits one correlated timeline event', async () => {
  const el = (await fixture(
    html`<lr-tool-timeline .entries=${[makeEntry()]}></lr-tool-timeline>`,
  )) as LyraToolTimeline;
  let rawSelections = 0;
  el.addEventListener('lr-tool-call-chip-select', () => rawSelections++);
  const activation = oneEvent(el, 'lr-tool-activate');

  chipIn(entriesEl(el)[0]).shadowRoot!.querySelector<HTMLButtonElement>('[part="base"]')!.click();
  expect((await activation).detail).to.deep.equal({ invocationId: 'call-1' });
  expect(rawSelections).to.equal(0);
});

it('ignores a stray lr-tool-chip-select on a pending-approval entry', async () => {
  const entry = makeEntry({ needsApproval: true, approved: undefined });
  const el = (await fixture(html`<lr-tool-timeline .entries=${[entry]}></lr-tool-timeline>`)) as LyraToolTimeline;
  chipIn(entriesEl(el)[0]).dispatchEvent(
    new CustomEvent('lr-tool-chip-select', { bubbles: true, composed: true }),
  );
  await el.updateComplete;
  expect(dialog(el).open).to.be.false;
});

it('exposes a vetoed approval at the timeline boundary and lets a host revert it without losing edits', async () => {
  const entry = makeEntry({ needsApproval: true, approved: undefined, args: { path: '/workspace/draft.md' } });
  const el = (await fixture(html`<lr-tool-timeline .entries=${[entry]}></lr-tool-timeline>`)) as LyraToolTimeline;
  chipIn(entriesEl(el)[0]).dispatchEvent(
    new CustomEvent('lr-tool-call-chip-select', { bubbles: true, composed: true }),
  );
  await el.updateComplete;
  const approvalDialog = dialog(el);
  approvalDialog.shadowRoot!.querySelector<HTMLButtonElement>('[part="edit-button"]')!.click();
  await approvalDialog.updateComplete;
  const editor = approvalDialog.shadowRoot!.querySelector<HTMLTextAreaElement>('[part="args-editor"]')!;
  const editedArgs = '{\n  "path": "/workspace/retry.md"\n}';
  editor.value = editedArgs;
  editor.dispatchEvent(new Event('input', { bubbles: true, composed: true }));
  await approvalDialog.updateComplete;
  el.addEventListener('lr-tool-approval-decide-request', (event) => event.preventDefault(), { once: true });
  approvalDialog.shadowRoot!.querySelector<HTMLElement>('[part="approve-button"]')!.click();
  await el.updateComplete;
  await approvalDialog.updateComplete;
  expect(el.pendingApproval).to.equal('approve');
  expect(approvalDialog.open).to.be.true;
  expect(approvalDialog.pendingAction).to.equal('approve');

  el.revertPendingApproval();
  await el.updateComplete;
  await approvalDialog.updateComplete;
  expect(el.pendingApproval).to.equal(null);
  expect(approvalDialog.open).to.be.true;
  expect(approvalDialog.pendingAction).to.equal(null);
  expect(editor.value).to.equal(editedArgs);

  const retry = oneEvent(el, 'lr-tool-approval-decide-request');
  approvalDialog.shadowRoot!.querySelector<HTMLElement>('[part="approve-button"]')!.click();
  const event = (await retry) as CustomEvent<ToolTimelineApprovalDetail>;
  expect(typeof event.detail.waitUntil).to.equal('function');
  expect(event.detail).to.deep.equal({ invocationId: 'call-1', approved: true, args: { path: '/workspace/retry.md' }, waitUntil: event.detail.waitUntil });
  await el.updateComplete;
  expect(approvalDialog.open).to.be.false;
});

it('lets a host finalize a vetoed denial through the timeline boundary', async () => {
  const entry = makeEntry({ needsApproval: true, approved: undefined });
  const el = (await fixture(html`<lr-tool-timeline .entries=${[entry]}></lr-tool-timeline>`)) as LyraToolTimeline;
  chipIn(entriesEl(el)[0]).dispatchEvent(
    new CustomEvent('lr-tool-call-chip-select', { bubbles: true, composed: true }),
  );
  await el.updateComplete;
  const approvalDialog = dialog(el);
  el.addEventListener('lr-tool-approval-decide-request', (event) => event.preventDefault(), { once: true });
  approvalDialog.shadowRoot!.querySelector<HTMLElement>('[part="deny-button"]')!.click();
  await el.updateComplete;
  await approvalDialog.updateComplete;
  expect(el.pendingApproval).to.equal('deny');
  expect(approvalDialog.pendingAction).to.equal('deny');

  el.finalizePendingApproval();
  await el.updateComplete;
  await approvalDialog.updateComplete;
  expect(el.pendingApproval).to.equal(null);
  expect(approvalDialog.open).to.be.false;
});

it('a host that approves synchronously through entries (instead of finalizePendingApproval()) wins: the nested dialog stops showing pending', async () => {
  const entry = makeEntry({ needsApproval: true, approved: undefined });
  const el = (await fixture(html`<lr-tool-timeline .entries=${[entry]}></lr-tool-timeline>`)) as LyraToolTimeline;
  chipIn(entriesEl(el)[0]).dispatchEvent(
    new CustomEvent('lr-tool-call-chip-select', { bubbles: true, composed: true }),
  );
  await el.updateComplete;
  const approvalDialog = dialog(el);
  expect(approvalDialog.open).to.be.true;

  // A listener that calls preventDefault() and then resolves the decision itself synchronously, by
  // reassigning the public `entries` data rather than calling finalizePendingApproval(), must win --
  // the built-in "awaiting the host" pending bookkeeping must never land on an already-resolved entry.
  el.addEventListener(
    'lr-tool-approval-decide-request',
    (event) => {
      event.preventDefault();
      el.entries = [{ ...entry, approved: true }];
    },
    { once: true },
  );
  approvalDialog.shadowRoot!.querySelector<HTMLElement>('[part="approve-button"]')!.click();
  // Synchronous, before any awaited update lets willUpdate()'s separate stale-review reconciliation
  // (which also clears reviewingEntryKey/approvalPending once entries no longer names this entry as
  // pending) run and mask a defect in onDialogApprove's own immediate recheck. onDialogApprove must
  // itself notice -- inside the same synchronous emit() call -- that the host already resolved this
  // entry via `entries`, rather than relying on that later pass to clean up after it.
  expect(el.pendingApproval, 'synchronously, before the reconciling update pass').to.equal(null);
  await el.updateComplete;
  await approvalDialog.updateComplete;

  expect(el.pendingApproval).to.equal(null);
  expect(approvalDialog.open).to.be.false;
  expect(approvalDialog.pendingAction).to.equal(null);
});

it('a host that denies synchronously through entries (instead of finalizePendingApproval()) wins: the nested dialog stops showing pending', async () => {
  const entry = makeEntry({ needsApproval: true, approved: undefined });
  const el = (await fixture(html`<lr-tool-timeline .entries=${[entry]}></lr-tool-timeline>`)) as LyraToolTimeline;
  chipIn(entriesEl(el)[0]).dispatchEvent(
    new CustomEvent('lr-tool-call-chip-select', { bubbles: true, composed: true }),
  );
  await el.updateComplete;
  const approvalDialog = dialog(el);

  el.addEventListener(
    'lr-tool-approval-decide-request',
    (event) => {
      event.preventDefault();
      el.entries = [{ ...entry, approved: false }];
    },
    { once: true },
  );
  approvalDialog.shadowRoot!.querySelector<HTMLElement>('[part="deny-button"]')!.click();
  // Synchronous, for the same reason as the approve case above.
  expect(el.pendingApproval, 'synchronously, before the reconciling update pass').to.equal(null);
  await el.updateComplete;
  await approvalDialog.updateComplete;

  expect(el.pendingApproval).to.equal(null);
  expect(approvalDialog.open).to.be.false;
  expect(approvalDialog.pendingAction).to.equal(null);
});

it('uses prototype-safe redaction clones', async () => {
  const args = JSON.parse('{"safe":"yes","__proto__":{"secret":"value"}}') as Record<string, unknown>;
  const entry = makeEntry({ args, redactedFields: ['args.safe'] });
  const el = (await fixture(html`<lr-tool-timeline .entries=${[entry]}></lr-tool-timeline>`)) as LyraToolTimeline;
  const details = entryAt(el).querySelector('lr-details') as HTMLElement & { open: boolean };
  details.open = true;
  details.dispatchEvent(new CustomEvent('lr-toggle', { detail: { expanded: true }, bubbles: true, composed: true }));
  await el.updateComplete;
  const view = resultViewIn(entriesEl(el)[0]);
  expect(Object.getPrototypeOf(view.args)).to.equal(null);
  expect((view.args as Record<string, unknown>)['secret']).to.be.undefined;
});

it('does not mount heavy result views until an entry is disclosed', async () => {
  const entries = Array.from({ length: 100 }, (_, index) => makeEntry({ id: `call-${index}` }));
  const el = (await fixture(html`<lr-tool-timeline .entries=${entries}></lr-tool-timeline>`)) as LyraToolTimeline;
  expect(el.shadowRoot!.querySelectorAll('lr-tool-result-view')).to.have.lengthOf(0);
});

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

it('defers opaque payload traversal until disclosure and does not re-read it afterwards', async () => {
  let ownKeyReads = 0;
  const args = new Proxy({ secret: 'hidden', visible: 'ok' }, {
    ownKeys(target) {
      ownKeyReads++;
      return Reflect.ownKeys(target);
    },
  });
  const entry = makeEntry({ args, redactedFields: ['args.secret'] });
  const el = await fixture<LyraToolTimeline>(html`
    <lr-tool-timeline .entries=${[entry]}></lr-tool-timeline>
  `);

  expect(ownKeyReads).to.equal(0);
  expect(el.shadowRoot!.querySelector('lr-tool-result-view') === null).to.be.true;
  expect(resultViewIn(await openEntry(el)).args).to.deep.equal({ secret: 'Value hidden', visible: 'ok' });
  const readsAfterOpen = ownKeyReads;
  expect(readsAfterOpen).to.equal(1);

  el.approvalReadonly = true;
  await el.updateComplete;
  expect(ownKeyReads).to.equal(readsAfterOpen);
});

it('fails redaction closed at path, depth, and node ceilings without throwing', async () => {
  const tooManyPaths = Array.from({ length: 101 }, (_, index) => `args.field-${index}`);
  const deepPath = `args.${Array.from({ length: 65 }, () => 'child').join('.')}`;
  const wide = Object.fromEntries(Array.from({ length: 10_001 }, (_, index) => [`field-${index}`, index]));
  const el = await fixture<LyraToolTimeline>(html`
    <lr-tool-timeline .entries=${[
      makeEntry({ id: 'paths', args: { visible: 'sensitive' }, redactedFields: tooManyPaths }),
      makeEntry({ id: 'depth', args: { child: { visible: 'sensitive' } }, redactedFields: [deepPath] }),
      makeEntry({ id: 'nodes', args: wide, redactedFields: ['args.field-10000'] }),
    ]}></lr-tool-timeline>
  `);

  expect(resultViewIn(await openEntry(el, 0)).args).to.equal('Value hidden');
  expect(resultViewIn(await openEntry(el, 1)).args).to.equal('Value hidden');
  expect(resultViewIn(await openEntry(el, 2)).args).to.equal('Value hidden');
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

it('defaults to entries=[] and approvalReadonly=false, rendering an empty list with no dialog decision affordance', async () => {
  const el = (await fixture(html`<lr-tool-timeline></lr-tool-timeline>`)) as LyraToolTimeline;
  expect(el.entries).to.deep.equal([]);
  expect(el.approvalReadonly).to.be.false;
  expect(el.pendingApproval).to.equal(null);
  expect(entriesEl(el).length).to.equal(0);
  expect(el.shadowRoot!.querySelector('[part="empty"]')).to.exist;
  expect(dialog(el).open).to.be.false;
});

it('leaves timeline approval recovery methods inert when no approval is held', async () => {
  const el = (await fixture(html`<lr-tool-timeline></lr-tool-timeline>`)) as LyraToolTimeline;
  el.finalizePendingApproval();
  el.revertPendingApproval();
  await el.updateComplete;
  expect(el.pendingApproval).to.equal(null);
  expect(dialog(el).open).to.be.false;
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

it('composes lr-tool-call-chip per entry, wiring name/status/call-id and a duration derived from startedAt/endedAt', async () => {
  const entries: ToolTimelineEntry[] = [
    makeEntry({ id: 'call-a', name: 'search_web', status: 'success', startedAt: 1000, endedAt: 1820 }),
    makeEntry({ id: 'call-b', name: 'run_python', status: 'running', startedAt: 2000 }),
  ];
  const el = (await fixture(html`<lr-tool-timeline .entries=${entries}></lr-tool-timeline>`)) as LyraToolTimeline;
  const rows = entriesEl(el);
  const chipA = chipIn(rows[0]);
  expect(chipA.name).to.equal('search_web');
  expect(chipA.status).to.equal('success');
  expect(chipA.callId).to.equal('call-a');
  expect(chipA.durationMs).to.equal(820);

  const chipB = chipIn(rows[1]);
  expect(chipB.durationMs).to.be.undefined;
});

it('forwards an entry icon to the composed tool-call chip', async () => {
  const el = await fixture<LyraToolTimeline>(html`
    <lr-tool-timeline .entries=${[makeEntry({ icon: '🔎' })]}></lr-tool-timeline>
  `);
  expect(chipIn(entriesEl(el)[0]).icon).to.equal('🔎');
});

it('composes lr-tool-result-view per entry, wiring tool-name/args/result', async () => {
  const entries: ToolTimelineEntry[] = [
    makeEntry({ args: { query: 'x' }, result: { count: 3 } }),
  ];
  const el = (await fixture(html`<lr-tool-timeline .entries=${entries}></lr-tool-timeline>`)) as LyraToolTimeline;
  const view = resultViewIn(await openEntry(el));
  expect(view.toolName).to.equal('web_search');
  expect(view.args).to.deep.equal({ query: 'x' });
  expect(view.result).to.deep.equal({ count: 3 });
});

it('redacts top-level and nested fields named in redactedFields with the localized placeholder, leaving other fields intact', async () => {
  const entries: ToolTimelineEntry[] = [
    makeEntry({
      args: { apiKey: 'sk-secret', query: 'ok' },
      result: { rows: [{ ssn: '000-00-0000', name: 'ok' }] },
      redactedFields: ['args.apiKey', 'result.rows.0.ssn'],
    }),
  ];
  const el = (await fixture(html`<lr-tool-timeline .entries=${entries}></lr-tool-timeline>`)) as LyraToolTimeline;
  const view = resultViewIn(await openEntry(el));
  expect(view.args).to.deep.equal({ apiKey: 'Value hidden', query: 'ok' });
  expect(view.result).to.deep.equal({ rows: [{ ssn: 'Value hidden', name: 'ok' }] });
  expect(entryAt(el).querySelector('[part="entry-redacted-indicator"]')).to.exist;
});

it('exposes localized redaction state text while hiding only the decorative glyph', async () => {
  const el = await fixture<LyraToolTimeline>(html`
    <lr-tool-timeline
      .entries=${[makeEntry({ redactedFields: ['args.secret'] })]}
      .strings=${{ envListValueHidden: 'Sensitive fields hidden' }}
    ></lr-tool-timeline>
  `);
  const indicator = entriesEl(el)[0]!.querySelector<HTMLElement>('[part="entry-redacted-indicator"]')!;
  expect(indicator.hasAttribute('aria-hidden')).to.be.false;
  expect(indicator.querySelector('[aria-hidden="true"]')).to.exist;
  expect(indicator.textContent).to.contain('Sensitive fields hidden');
});

it('renders no redacted-indicator and leaves args/result untouched when redactedFields is unset', async () => {
  const entries: ToolTimelineEntry[] = [makeEntry({ args: { query: 'ok' }, result: { count: 1 } })];
  const el = (await fixture(html`<lr-tool-timeline .entries=${entries}></lr-tool-timeline>`)) as LyraToolTimeline;
  const row = await openEntry(el);
  expect((row.querySelector('[part="entry-redacted-indicator"]')) == null).to.be.true;
  expect(resultViewIn(row).args).to.deep.equal({ query: 'ok' });
});

it('a dangling redaction path is a no-op rather than throwing, and does not affect unrelated fields', async () => {
  const entries: ToolTimelineEntry[] = [
    makeEntry({ args: { query: 'ok' }, redactedFields: ['args.doesNotExist.deeper'] }),
  ];
  const el = (await fixture(html`<lr-tool-timeline .entries=${entries}></lr-tool-timeline>`)) as LyraToolTimeline;
  expect(resultViewIn(await openEntry(el)).args).to.deep.equal({ query: 'ok' });
});

it('never redacts the args handed to the approval dialog, even when redactedFields would mask them in the result view', async () => {
  const entries: ToolTimelineEntry[] = [
    makeEntry({
      id: 'call-secret',
      args: { apiKey: 'sk-secret' },
      needsApproval: true,
      redactedFields: ['args.apiKey'],
    }),
  ];
  const el = (await fixture(html`<lr-tool-timeline .entries=${entries}></lr-tool-timeline>`)) as LyraToolTimeline;
  chipIn(entriesEl(el)[0]).shadowRoot!.querySelector<HTMLButtonElement>('[part="base"]')!.click();
  await el.updateComplete;
  expect(dialog(el).args).to.deep.equal({ apiKey: 'sk-secret' });
});

it('opens the shared approval dialog for a pending-approval entry when its chip is activated', async () => {
  const entries: ToolTimelineEntry[] = [makeEntry({ id: 'call-approve', args: { path: '/tmp/x' }, needsApproval: true })];
  const el = (await fixture(html`<lr-tool-timeline .entries=${entries}></lr-tool-timeline>`)) as LyraToolTimeline;
  expect(dialog(el).open).to.be.false;

  chipIn(entriesEl(el)[0]).shadowRoot!.querySelector<HTMLButtonElement>('[part="base"]')!.click();
  await el.updateComplete;

  expect(dialog(el).open).to.be.true;
  expect(dialog(el).toolName).to.equal('web_search');
  expect(dialog(el).args).to.deep.equal({ path: '/tmp/x' });
});

it('emits lr-tool-approval-decide-request with approved:true and the dialog args on approve, then closes the dialog', async () => {
  const entries: ToolTimelineEntry[] = [makeEntry({ id: 'call-approve', args: { path: '/tmp/x' }, needsApproval: true })];
  const el = (await fixture(html`<lr-tool-timeline .entries=${entries}></lr-tool-timeline>`)) as LyraToolTimeline;
  chipIn(entriesEl(el)[0]).shadowRoot!.querySelector<HTMLButtonElement>('[part="base"]')!.click();
  await el.updateComplete;

  const listener = oneEvent(el, 'lr-tool-approval-decide-request');
  dialog(el).shadowRoot!.querySelector<HTMLButtonElement>('[part="approve-button"]')!.click();
  const event = (await listener) as CustomEvent<ToolTimelineApprovalDetail>;
  expect(typeof event.detail.waitUntil).to.equal('function');
  expect(event.detail).to.deep.equal({ invocationId: 'call-approve', approved: true, args: { path: '/tmp/x' }, waitUntil: event.detail.waitUntil });
  await el.updateComplete;
  expect(dialog(el).open).to.be.false;
});

it('emits lr-tool-approval-decide-request with approved:false (no args) on deny', async () => {
  const entries: ToolTimelineEntry[] = [makeEntry({ id: 'call-deny', needsApproval: true })];
  const el = (await fixture(html`<lr-tool-timeline .entries=${entries}></lr-tool-timeline>`)) as LyraToolTimeline;
  chipIn(entriesEl(el)[0]).shadowRoot!.querySelector<HTMLButtonElement>('[part="base"]')!.click();
  await el.updateComplete;

  const listener = oneEvent(el, 'lr-tool-approval-decide-request');
  dialog(el).shadowRoot!.querySelector<HTMLButtonElement>('[part="deny-button"]')!.click();
  const event = (await listener) as CustomEvent<ToolTimelineApprovalDetail>;
  expect(typeof event.detail.waitUntil).to.equal('function');
  expect(event.detail).to.deep.equal({ invocationId: 'call-deny', approved: false, waitUntil: event.detail.waitUntil });
});

it('lr-tool-approval-decide-request reports cancelable:true, and only a prevented listener keeps the dialog open', async () => {
  const approveEntries: ToolTimelineEntry[] = [makeEntry({ id: 'call-approve', needsApproval: true })];
  const approveEl = (await fixture(
    html`<lr-tool-timeline .entries=${approveEntries}></lr-tool-timeline>`,
  )) as LyraToolTimeline;
  chipIn(entriesEl(approveEl)[0]).shadowRoot!.querySelector<HTMLButtonElement>('[part="base"]')!.click();
  await approveEl.updateComplete;
  const approvePromise = oneEvent(approveEl, 'lr-tool-approval-decide-request');
  dialog(approveEl).shadowRoot!.querySelector<HTMLButtonElement>('[part="approve-button"]')!.click();
  const approveEvent = await approvePromise;
  expect(approveEvent.cancelable, 'lr-tool-approval-decide-request must be cancelable').to.equal(true);
  expect(approveEvent.defaultPrevented, 'not prevented here').to.equal(false);
  await approveEl.updateComplete;
  expect(dialog(approveEl).open, 'not-prevented path closes the dialog').to.be.false;
  expect(approveEl.pendingApproval).to.equal(null);

  const preventedApproveEntries: ToolTimelineEntry[] = [makeEntry({ id: 'call-approve', needsApproval: true })];
  const preventedApproveEl = (await fixture(
    html`<lr-tool-timeline .entries=${preventedApproveEntries}></lr-tool-timeline>`,
  )) as LyraToolTimeline;
  chipIn(entriesEl(preventedApproveEl)[0]).shadowRoot!.querySelector<HTMLButtonElement>('[part="base"]')!.click();
  await preventedApproveEl.updateComplete;
  const preventedApprovePromise = oneEvent(preventedApproveEl, 'lr-tool-approval-decide-request');
  preventedApproveEl.addEventListener('lr-tool-approval-decide-request', (e) => e.preventDefault(), { once: true });
  dialog(preventedApproveEl).shadowRoot!.querySelector<HTMLButtonElement>('[part="approve-button"]')!.click();
  const preventedApproveEvent = await preventedApprovePromise;
  expect(preventedApproveEvent.cancelable, 'lr-tool-approval-decide-request must be cancelable').to.equal(true);
  expect(preventedApproveEvent.defaultPrevented, 'prevented here').to.equal(true);
  await preventedApproveEl.updateComplete;
  expect(dialog(preventedApproveEl).open, 'prevented path keeps the dialog open').to.be.true;
  expect(preventedApproveEl.pendingApproval).to.equal('approve');

  const denyEntries: ToolTimelineEntry[] = [makeEntry({ id: 'call-deny', needsApproval: true })];
  const denyEl = (await fixture(html`<lr-tool-timeline .entries=${denyEntries}></lr-tool-timeline>`)) as LyraToolTimeline;
  chipIn(entriesEl(denyEl)[0]).shadowRoot!.querySelector<HTMLButtonElement>('[part="base"]')!.click();
  await denyEl.updateComplete;
  const denyPromise = oneEvent(denyEl, 'lr-tool-approval-decide-request');
  dialog(denyEl).shadowRoot!.querySelector<HTMLButtonElement>('[part="deny-button"]')!.click();
  const denyEvent = await denyPromise;
  expect(denyEvent.cancelable, 'lr-tool-approval-decide-request must be cancelable').to.equal(true);
  expect(denyEvent.defaultPrevented).to.equal(false);
  await denyEl.updateComplete;
  expect(dialog(denyEl).open).to.be.false;

  const preventedDenyEntries: ToolTimelineEntry[] = [makeEntry({ id: 'call-deny', needsApproval: true })];
  const preventedDenyEl = (await fixture(
    html`<lr-tool-timeline .entries=${preventedDenyEntries}></lr-tool-timeline>`,
  )) as LyraToolTimeline;
  chipIn(entriesEl(preventedDenyEl)[0]).shadowRoot!.querySelector<HTMLButtonElement>('[part="base"]')!.click();
  await preventedDenyEl.updateComplete;
  const preventedDenyPromise = oneEvent(preventedDenyEl, 'lr-tool-approval-decide-request');
  preventedDenyEl.addEventListener('lr-tool-approval-decide-request', (e) => e.preventDefault(), { once: true });
  dialog(preventedDenyEl).shadowRoot!.querySelector<HTMLButtonElement>('[part="deny-button"]')!.click();
  const preventedDenyEvent = await preventedDenyPromise;
  expect(preventedDenyEvent.cancelable, 'lr-tool-approval-decide-request must be cancelable').to.equal(true);
  expect(preventedDenyEvent.defaultPrevented).to.equal(true);
  await preventedDenyEl.updateComplete;
  expect(dialog(preventedDenyEl).open).to.be.true;
  expect(preventedDenyEl.pendingApproval).to.equal('deny');
});

it('dismissing the dialog via escape/backdrop closes it without emitting a decision', async () => {
  const entries: ToolTimelineEntry[] = [makeEntry({ id: 'call-x', needsApproval: true })];
  const el = (await fixture(html`<lr-tool-timeline .entries=${entries}></lr-tool-timeline>`)) as LyraToolTimeline;
  chipIn(entriesEl(el)[0]).shadowRoot!.querySelector<HTMLButtonElement>('[part="base"]')!.click();
  await el.updateComplete;

  let fired = false;
  el.addEventListener('lr-tool-approval-decide-request', () => (fired = true));
  dialog(el).close('escape');
  await el.updateComplete;
  expect(dialog(el).open).to.be.false;
  expect(fired).to.be.false;
});

it('does not open the dialog for an entry that does not need approval and emits its owned activation', async () => {
  const entries: ToolTimelineEntry[] = [makeEntry({ id: 'call-plain' })];
  const el = (await fixture(html`<lr-tool-timeline .entries=${entries}></lr-tool-timeline>`)) as LyraToolTimeline;
  const listener = oneEvent(el, 'lr-tool-activate');
  chipIn(entriesEl(el)[0]).shadowRoot!.querySelector<HTMLButtonElement>('[part="base"]')!.click();
  const event = (await listener) as CustomEvent<{ invocationId: string }>;
  expect(event.detail).to.deep.equal({ invocationId: 'call-plain' });
  expect(dialog(el).open).to.be.false;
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
  el.entries = [...newer, openTarget, reviewTarget];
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
});

it('resets review drafts and disclosure state across a source-generation replacement', async () => {
  const first = makeEntry({
    id: 'reused',
    sourceKey: 'run-a',
    name: 'web_search',
    args: { query: 'first' },
    needsApproval: true,
    status: 'pending',
  });
  const el = await fixture<LyraToolTimeline>(html`<lr-tool-timeline .entries=${[first]}></lr-tool-timeline>`);
  await openEntry(el);
  chipIn(entriesEl(el)[0]).shadowRoot!.querySelector<HTMLButtonElement>('[part="base"]')!.click();
  await el.updateComplete;
  const approval = dialog(el);
  approval.shadowRoot!.querySelector<HTMLButtonElement>('[part="edit-button"]')!.click();
  await approval.updateComplete;
  const editor = approval.shadowRoot!.querySelector<HTMLTextAreaElement>('[part="args-editor"]')!;
  editor.value = '{"query":"stale"}';
  editor.dispatchEvent(new Event('input'));

  el.entries = [{
    ...first,
    sourceKey: 'run-b',
    name: 'read_file',
    args: { path: 'replacement.md' },
  }];
  await el.updateComplete;
  await approval.updateComplete;

  expect(approval.open).to.be.false;
  expect(approval.shadowRoot!.querySelector('[part="args-editor"]') === null).to.be.true;
  expect((entryAt(el).querySelector('lr-details') as HTMLElement & { open: boolean }).open).to.be.false;
});

it('contains details lifecycle events and translates renderer failures with entry identity', async () => {
  const el = await fixture<LyraToolTimeline>(html`
    <lr-tool-timeline .entries=${[
      makeEntry({ id: 'first', sourceKey: 'run-a' }),
      makeEntry({ id: 'second', sourceKey: 'run-a' }),
    ]}></lr-tool-timeline>
  `);
  let rawShows = 0;
  let rawErrors = 0;
  el.addEventListener('lr-show', () => rawShows++);
  el.addEventListener('lr-render-error', () => rawErrors++);
  const second = await openEntry(el, 1);
  expect(rawShows).to.equal(0);

  const correlated = oneEvent(el, 'lr-tool-render-error');
  second.querySelector('lr-tool-result-view')!.dispatchEvent(new CustomEvent('lr-render-error', {
    bubbles: true,
    composed: true,
    detail: { toolName: 'web_search', error: 'failed' },
  }));
  expect((await correlated).detail).to.deep.equal({
    invocationId: 'second',
    sourceKey: 'run-a',
    toolName: 'web_search',
    error: 'failed',
  });
  expect(rawErrors).to.equal(0);
});

it('does not reopen the dialog for an already-decided entry, and shows the localized decision badge instead', async () => {
  const approved: ToolTimelineEntry[] = [makeEntry({ id: 'call-a', needsApproval: true, approved: true })];
  const elApproved = (await fixture(html`<lr-tool-timeline .entries=${approved}></lr-tool-timeline>`)) as LyraToolTimeline;
  expect(entryAt(elApproved).querySelector('[part="entry-approval-status"]')!.textContent!.trim()).to.equal('Approved');
  chipIn(entriesEl(elApproved)[0]).shadowRoot!.querySelector<HTMLButtonElement>('[part="base"]')!.click();
  await elApproved.updateComplete;
  expect(dialog(elApproved).open).to.be.false;

  const denied: ToolTimelineEntry[] = [makeEntry({ id: 'call-b', needsApproval: true, approved: false })];
  const elDenied = (await fixture(html`<lr-tool-timeline .entries=${denied}></lr-tool-timeline>`)) as LyraToolTimeline;
  expect(entryAt(elDenied).querySelector('[part="entry-approval-status"]')!.textContent!.trim()).to.equal('Denied');
});

it('clears a held approval and closes the review dialog if its entry disappears or resolves via a new entries assignment', async () => {
  const entries: ToolTimelineEntry[] = [makeEntry({ id: 'call-x', needsApproval: true })];
  const el = (await fixture(html`<lr-tool-timeline .entries=${entries}></lr-tool-timeline>`)) as LyraToolTimeline;
  chipIn(entriesEl(el)[0]).shadowRoot!.querySelector<HTMLButtonElement>('[part="base"]')!.click();
  await el.updateComplete;
  expect(dialog(el).open).to.be.true;

  el.addEventListener('lr-tool-approval-decide-request', (event) => event.preventDefault(), { once: true });
  dialog(el).shadowRoot!.querySelector<HTMLElement>('[part="approve-button"]')!.click();
  await el.updateComplete;
  expect(el.pendingApproval).to.equal('approve');

  el.entries = [];
  await el.updateComplete;
  expect(dialog(el).open).to.be.false;
  expect(el.pendingApproval).to.equal(null);
});

it('renders a retry badge with the localized "Retry" label and formatted count only when retryCount > 0', async () => {
  const entries: ToolTimelineEntry[] = [
    makeEntry({ id: 'call-a', retryCount: 2 }),
    makeEntry({ id: 'call-b', retryCount: 0 }),
    makeEntry({ id: 'call-c' }),
  ];
  const el = (await fixture(html`<lr-tool-timeline .entries=${entries}></lr-tool-timeline>`)) as LyraToolTimeline;
  const rows = entriesEl(el);
  const firstRow = rows[0];
  const secondRow = rows[1];
  const thirdRow = rows[2];
  if (!firstRow || !secondRow || !thirdRow) throw new Error('Expected three retry-state rows.');
  const badge = firstRow.querySelector('[part="entry-retries"]');
  expect((badge) != null).to.equal(true);
  expect(firstRow.querySelector('[part="entry-retries-label"]')!.textContent).to.equal('Retry');
  expect(firstRow.querySelector('[part="entry-retries-count"]')!.textContent).to.equal('2');
  expect((secondRow.querySelector('[part="entry-retries"]')) == null).to.be.true;
  expect((thirdRow.querySelector('[part="entry-retries"]')) == null).to.be.true;
});

it('formats timestamps with the component locale', async () => {
  const timestamp = new Date('2024-01-01T13:05:00Z');
  const el = (await fixture(html`
    <lr-tool-timeline locale="de-DE" .entries=${[
      makeEntry({ startedAt: timestamp.getTime() }),
    ]}></lr-tool-timeline>
  `)) as LyraToolTimeline;
  const expected = new Intl.DateTimeFormat('de-DE', {
    hour: 'numeric',
    minute: '2-digit',
  }).format(timestamp);
  expect(entryAt(el).querySelector('[part="entry-timestamp"]')!.textContent).to.equal(expected);
});

it('honors a `.strings` override for the reused "retry" key', async () => {
  const entries: ToolTimelineEntry[] = [makeEntry({ retryCount: 1 })];
  const el = (await fixture(
    html`<lr-tool-timeline .entries=${entries} .strings=${{ retry: 'Nouvelle tentative' }}></lr-tool-timeline>`,
  )) as LyraToolTimeline;
  expect(entryAt(el).querySelector('[part="entry-retries-label"]')!.textContent).to.equal('Nouvelle tentative');
});

it('honors a `.strings` override for the reused "envListValueHidden" redaction placeholder', async () => {
  const entries: ToolTimelineEntry[] = [
    makeEntry({ args: { apiKey: 'secret' }, redactedFields: ['args.apiKey'] }),
  ];
  const el = (await fixture(
    html`<lr-tool-timeline .entries=${entries} .strings=${{ envListValueHidden: 'Masqué' }}></lr-tool-timeline>`,
  )) as LyraToolTimeline;
  expect(resultViewIn(await openEntry(el)).args).to.deep.equal({ apiKey: 'Masqué' });
});

it('keeps a non-empty host name on the host and preserves an explicit-empty list name', async () => {
  const el = (await fixture(html`
    <lr-tool-timeline aria-label="Run timeline" .entries=${[makeEntry()]}></lr-tool-timeline>
  `)) as LyraToolTimeline;
  const list = el.shadowRoot!.querySelector('[part="base"]')!;
  expect(el.getAttribute('aria-label')).to.equal('Run timeline');
  expect(list.hasAttribute('aria-label')).to.equal(false);

  el.setAttribute('aria-label', '');
  await el.updateComplete;
  expect(list.getAttribute('aria-label')).to.equal('');
});

it('names each details disclosure with its entry name', async () => {
  const entries: ToolTimelineEntry[] = [
    makeEntry({ id: 'search', name: 'web_search' }),
    makeEntry({ id: 'code', name: 'run_code' }),
  ];
  const el = (await fixture(html`<lr-tool-timeline .entries=${entries}></lr-tool-timeline>`)) as LyraToolTimeline;
  await el.updateComplete;
  const details = [...el.shadowRoot!.querySelectorAll<HTMLElement>('lr-details')];
  expect(details.map((item) => (item as HTMLElement & { summary: string }).summary)).to.deep.equal([
    'Details for web_search',
    'Details for run_code',
  ]);
});

it('shows an entry display name on its chip and details disclosure while the renderer keeps the raw name', async () => {
  const entries: ToolTimelineEntry[] = [
    makeEntry({ id: 'read', name: 'read_file', displayName: 'Lecture d’un fichier' }),
    makeEntry({ id: 'code', name: 'run_code', displayName: '' }),
    makeEntry({ id: 'odd', name: 'odd_tool', displayName: 7 as unknown as string }),
  ];
  const el = (await fixture(html`<lr-tool-timeline .entries=${entries}></lr-tool-timeline>`)) as LyraToolTimeline;
  const chip = chipIn(entryAt(el, 0));
  await chip.updateComplete;
  expect(chip.name).to.equal('read_file');
  expect(chip.displayName).to.equal('Lecture d’un fichier');
  expect(chip.shadowRoot!.querySelector('[part="name"]')!.textContent).to.equal('Lecture d’un fichier');
  expect(chipIn(entryAt(el, 2)).displayName, 'a non-string display name is dropped').to.equal(undefined);

  const details = [...el.shadowRoot!.querySelectorAll<HTMLElement>('lr-details')];
  expect(details.map((item) => (item as HTMLElement & { summary: string }).summary)).to.deep.equal([
    'Details for Lecture d’un fichier',
    'Details for run_code',
    'Details for odd_tool',
  ]);

  const opened = await openEntry(el, 0);
  expect(resultViewIn(opened).toolName).to.equal('read_file');

  const gated = (await fixture(html`<lr-tool-timeline .entries=${[
    makeEntry({ name: 'read_file', displayName: 'Lecture d’un fichier', status: 'pending', needsApproval: true }),
  ]}></lr-tool-timeline>`)) as LyraToolTimeline;
  chipIn(entryAt(gated)).dispatchEvent(new CustomEvent('lr-tool-call-chip-select', { bubbles: true, composed: true }));
  await gated.updateComplete;
  expect(dialog(gated).open).to.equal(true);
  expect(dialog(gated).toolName, 'the approval dialog names the exact tool').to.equal('read_file');
});

it('accepts approval-readonly as a plain-HTML attribute and forwards it to the approval dialog', async () => {
  const el = (await fixture(html`<lr-tool-timeline approval-readonly></lr-tool-timeline>`)) as LyraToolTimeline;
  expect(el.approvalReadonly).to.be.true;
  expect(dialog(el).readonly).to.be.true;
});


it('renders correctly under dir="rtl" with no crash, preserving chronological order', async () => {
  const entries: ToolTimelineEntry[] = [
    makeEntry({ id: 'c-first', name: 'first', startedAt: 1000 }),
    makeEntry({ id: 'c-second', name: 'second', startedAt: 2000 }),
  ];
  const wrapper = document.createElement('div');
  wrapper.dir = 'rtl';
  const el = (await fixture(html`<lr-tool-timeline .entries=${entries}></lr-tool-timeline>`, {
    parentNode: wrapper,
  })) as LyraToolTimeline;
  const rows = entriesEl(el);
  expect(rows.map((r) => chipIn(r).name)).to.deep.equal(['first', 'second']);
});

it('stays within a 320px allocation without the host overflowing it', async () => {
  const container = document.createElement('div');
  container.style.inlineSize = '320px';
  const entries: ToolTimelineEntry[] = [
    makeEntry({ id: 'c-a', name: 'query_customer_database_readonly', startedAt: 1000, endedAt: 4200, retryCount: 3 }),
    makeEntry({ id: 'c-b', name: 'run_python', status: 'error', startedAt: 5000, error: 'Timed out after 30s' }),
  ];
  const el = (await fixture(html`<lr-tool-timeline .entries=${entries}></lr-tool-timeline>`, { parentNode: container })) as LyraToolTimeline;
  await el.updateComplete;
  expect((el as unknown as HTMLElement).getBoundingClientRect().width).to.be.at.most(320);
});

it('retints denied and pending rail-dots plus the pending-approval border through independent cssprops', async () => {
  const denied: ToolTimelineEntry[] = [
    makeEntry({ id: 'c-denied', status: 'denied', approved: false }),
    makeEntry({ id: 'c-pending', status: 'pending', needsApproval: true }),
  ];
  const el = (await fixture(
    html`<lr-tool-timeline
      .entries=${denied}
      style="
        --lr-tool-timeline-denied-marker-color: rgb(1, 2, 3);
        --lr-tool-timeline-pending-marker-color: rgb(4, 5, 6);
        --lr-tool-timeline-pending-approval-border-color: rgb(7, 8, 9);
      "
    ></lr-tool-timeline>`,
  )) as LyraToolTimeline;
  const rows = entriesEl(el);
  const deniedRow = rows[0];
  const pendingRow = rows[1];
  if (!deniedRow || !pendingRow) throw new Error('Expected denied and pending timeline rows.');
  const deniedMarker = deniedRow.querySelector('[part="entry-marker"]') as HTMLElement;
  const pendingMarker = pendingRow.querySelector('[part="entry-marker"]') as HTMLElement;
  const pendingBody = pendingRow.querySelector('[part="entry-body"]') as HTMLElement;

  expect(getComputedStyle(deniedMarker, '::before').backgroundColor).to.equal('rgb(1, 2, 3)');
  expect(getComputedStyle(pendingMarker, '::before').backgroundColor).to.equal('rgb(4, 5, 6)');
  expect(getComputedStyle(pendingBody).borderInlineStartColor).to.equal('rgb(7, 8, 9)');
});

it('falls back denied and pending marker colors plus the pending-approval border to their shared token defaults when unset', async () => {
  const entries: ToolTimelineEntry[] = [
    makeEntry({ id: 'c-denied', status: 'denied', approved: false }),
    makeEntry({ id: 'c-pending', status: 'pending', needsApproval: true }),
  ];
  const el = (await fixture(html`<lr-tool-timeline .entries=${entries}></lr-tool-timeline>`)) as LyraToolTimeline;
  const rows = entriesEl(el);
  const deniedRow = rows[0];
  const pendingRow = rows[1];
  if (!deniedRow || !pendingRow) throw new Error('Expected denied and pending timeline rows.');
  const deniedMarker = deniedRow.querySelector('[part="entry-marker"]') as HTMLElement;
  const pendingMarker = pendingRow.querySelector('[part="entry-marker"]') as HTMLElement;
  const pendingBody = pendingRow.querySelector('[part="entry-body"]') as HTMLElement;
  const probe = document.createElement('div');
  probe.style.color = 'var(--lr-color-warning)';
  const quietProbe = document.createElement('div');
  quietProbe.style.color = 'var(--lr-color-text-quiet)';
  el.shadowRoot!.append(probe, quietProbe);
  const warningColor = getComputedStyle(probe).color;
  const quietColor = getComputedStyle(quietProbe).color;
  probe.remove();
  quietProbe.remove();

  expect(getComputedStyle(deniedMarker, '::before').backgroundColor).to.equal(warningColor);
  expect(getComputedStyle(pendingMarker, '::before').backgroundColor).to.equal(quietColor);
  expect(getComputedStyle(pendingBody).borderInlineStartColor).to.equal(warningColor);
});

it('paints an incomplete rail-dot through its own cssprop, never the pending one', async () => {
  const entries: ToolTimelineEntry[] = [
    makeEntry({ id: 'c-incomplete', status: 'incomplete' }),
    makeEntry({ id: 'c-pending', status: 'pending' }),
  ];
  const el = (await fixture(html`<lr-tool-timeline
    .entries=${entries}
    style="--lr-tool-timeline-pending-marker-color: rgb(4, 5, 6);"
  ></lr-tool-timeline>`)) as LyraToolTimeline;
  const incompleteMarker = entryAt(el, 0).querySelector('[part="entry-marker"]') as HTMLElement;
  const pendingMarker = entryAt(el, 1).querySelector('[part="entry-marker"]') as HTMLElement;
  const quietProbe = document.createElement('div');
  quietProbe.style.color = 'var(--lr-color-text-quiet)';
  el.shadowRoot!.append(quietProbe);
  const quietColor = getComputedStyle(quietProbe).color;
  quietProbe.remove();

  expect(getComputedStyle(pendingMarker, '::before').backgroundColor).to.equal('rgb(4, 5, 6)');
  expect(getComputedStyle(incompleteMarker, '::before').backgroundColor).to.equal(quietColor);

  el.style.setProperty('--lr-tool-timeline-incomplete-marker-color', 'rgb(10, 11, 12)');
  expect(getComputedStyle(incompleteMarker, '::before').backgroundColor).to.equal('rgb(10, 11, 12)');
  expect(getComputedStyle(pendingMarker, '::before').backgroundColor).to.equal('rgb(4, 5, 6)');
});

it('retints success markers and approval badges through component-scoped state hooks', async () => {
  const entries: ToolTimelineEntry[] = [
    makeEntry({ id: 'c-approved', status: 'success', approved: true }),
  ];
  const el = (await fixture(html`
    <lr-tool-timeline
      style="
        --lr-tool-timeline-success-marker-color: rgb(1, 2, 3);
        --lr-tool-timeline-approved-color: rgb(4, 5, 6);
      "
      .entries=${entries}
    ></lr-tool-timeline>
  `)) as LyraToolTimeline;
  const row = entryAt(el);
  const marker = row.querySelector('[part="entry-marker"]') as HTMLElement;
  const approval = row.querySelector('[part="entry-approval-status"]') as HTMLElement;
  expect(getComputedStyle(marker, '::before').backgroundColor).to.equal('rgb(1, 2, 3)');
  expect(getComputedStyle(approval).color).to.equal('rgb(4, 5, 6)');
});

it('is accessible with a populated timeline and the approval dialog open', async () => {
  const entries: ToolTimelineEntry[] = [
    makeEntry({ id: 'c-a', status: 'success', startedAt: 1000, endedAt: 1500, retryCount: 1 }),
    makeEntry({ id: 'c-b', name: 'delete_file', status: 'pending', needsApproval: true, args: { path: '/tmp/x' } }),
    makeEntry({ id: 'c-c', name: 'send_email', status: 'denied', approved: false, error: 'Blocked by policy' }),
  ];
  const el = (await fixture(html`<lr-tool-timeline .entries=${entries}></lr-tool-timeline>`)) as LyraToolTimeline;
  chipIn(entriesEl(el)[1]).shadowRoot!.querySelector<HTMLButtonElement>('[part="base"]')!.click();
  await el.updateComplete;
  expect(dialog(el).open).to.be.true;
  await expect(el).to.be.accessible();
});

it('releases document-owned announcement state when adopted', async () => {
  const el = await fixture<LyraToolTimeline>(html`
    <lr-tool-timeline .entries=${[makeEntry()]}></lr-tool-timeline>
  `);
  const foreignDocument = document.implementation.createHTMLDocument('tool timeline owner');

  foreignDocument.adoptNode(el);

  expect(el.ownerDocument === foreignDocument).to.equal(true);
  expect(el.isConnected).to.equal(false);
  document.adoptNode(el);
});

it('forgets a closed details disclosure and keeps it closed after rerender', async () => {
  const el = await fixture<LyraToolTimeline>(html`
    <lr-tool-timeline .entries=${[makeEntry()]}></lr-tool-timeline>
  `);
  await openEntry(el);
  const details = entriesEl(el)[0]!.querySelector('lr-details') as HTMLElement & { open: boolean };
  expect(details.open).to.equal(true);

  details.dispatchEvent(new CustomEvent('lr-toggle', {
    detail: { expanded: false },
    bubbles: true,
    composed: true,
  }));
  await el.updateComplete;

  expect((entriesEl(el)[0]!.querySelector('lr-details') as HTMLElement & { open: boolean }).open)
    .to.equal(false);
});

it('redacts a top-level error before rendering expanded details', async () => {
  const el = await fixture<LyraToolTimeline>(html`
    <lr-tool-timeline
      .entries=${[makeEntry({ error: 'private failure', redactedFields: ['error'] })]}
    ></lr-tool-timeline>
  `);
  const row = await openEntry(el);

  expect(row.querySelector('[part="entry-error"]')!.textContent).to.equal('Value hidden');
});

describe('lr-tool-timeline grouped disclosure', () => {
  it('keeps the default chronology and folds a group behind one named disclosure', async () => {
    const entries = [
      makeEntry({ id: 'a', displayName: 'Search' }),
      makeEntry({ id: 'b', displayName: 'Search' }),
      makeEntry({ id: 'c', name: 'Read', status: 'running' }),
    ];
    const el = await fixture<LyraToolTimeline>(html`<lr-tool-timeline .entries=${entries}></lr-tool-timeline>`);
    expect(el.shadowRoot!.querySelector('[part="group"]') === null).to.equal(true);
    el.grouped = true;
    await el.updateComplete;
    const group = el.shadowRoot!.querySelector<HTMLElementTagNameMap['lr-details']>('lr-details[part="group"]')!;
    await group.updateComplete;
    expect(group.open).to.equal(false);
    const summary = group.querySelector('[slot="summary"]')!;
    expect(summary.textContent).to.include('Using Search and Read');
    const control = group.shadowRoot!.querySelector('summary')!;
    control.click();
    await group.updateComplete;
    expect(control.getAttribute('aria-expanded')).to.equal('true');
    expect(group.querySelectorAll('[part="entry"]').length).to.equal(3);
    el.entries = [makeEntry({ status: 'error' }), ...entries];
    el.strings = { toolCallBlockHeaderError: 'Tools failed ({name})' };
    await el.updateComplete;
    expect(summary.textContent).to.include('Tools failed (');
    expect(summary.getAttribute('data-status')).to.equal('error');
    expect(group.open).to.equal(true);
    el.groupSummary = 'Research';
    await el.updateComplete;
    expect(summary.textContent).to.include('Research');
    await expect(el).to.be.accessible();
  });

  it('words the group header by its worst status instead of always saying Used', async () => {
    const el = await fixture<LyraToolTimeline>(html`<lr-tool-timeline grouped
      .entries=${[makeEntry({ id: 'a', displayName: 'Search', status: 'error' }), makeEntry({ id: 'b', displayName: 'Read' })]}
    ></lr-tool-timeline>`);
    const summary = el.shadowRoot!.querySelector('[part="group-summary"]')!;
    expect(summary.textContent).to.include('Failed to use');
    expect(summary.textContent).to.not.include('Used ');
    expect(summary.querySelector('.sr-only') === null).to.equal(true);
  });

  it('preserves a slotted summary and its status when entries change', async () => {
    const el = await fixture<LyraToolTimeline>(html`<lr-tool-timeline grouped group-summary="Fallback"
      .entries=${[makeEntry({ status: 'pending' })]}
    ><span slot="summary">Research steps</span></lr-tool-timeline>`);
    const slot = el.shadowRoot!.querySelector<HTMLSlotElement>('slot[name="summary"]')!;
    expect(slot.assignedElements()[0]?.textContent).to.equal('Research steps');
    el.groupSummary = '';
    for (const status of ['denied', 'running', 'pending', 'incomplete', 'success'] as const) {
      el.entries = [makeEntry({ status }), makeEntry({ id: 'other' })];
      await el.updateComplete;
      expect(slot.parentElement?.dataset['status']).to.equal(status);
      expect(slot.parentElement?.querySelector('.sr-only')?.textContent?.trim()).to.equal(
        status === 'success' ? 'Success' : status[0]!.toUpperCase() + status.slice(1),
      );
    }
    el.entries = [];
    await el.updateComplete;
    expect(el.shadowRoot!.querySelectorAll('[part="group"]').length).to.equal(0);
    expect(el.shadowRoot!.querySelectorAll('[part="empty"]').length).to.equal(1);
  });
});

it('falls back to the default time when formatTimestamp throws', async () => {
  const timestamp = new Date('2024-01-01T13:05:00Z');
  const entries = [makeEntry({ startedAt: timestamp.getTime() })];
  const plain = (await fixture(html`<lr-tool-timeline .entries=${entries}></lr-tool-timeline>`)) as LyraToolTimeline;
  const expected = entryAt(plain).querySelector('[part="entry-timestamp"]')!.textContent;
  const el = (await fixture(html`
    <lr-tool-timeline .entries=${entries} .formatTimestamp=${() => { throw new Error('formatter failed'); }}></lr-tool-timeline>
  `)) as LyraToolTimeline;
  expect(entryAt(el).querySelector('[part="entry-timestamp"]')!.textContent).to.equal(expected);
  expect(expected!.length).to.be.greaterThan(0);
});

it('omits the duplicate screen-reader group status while slot presence is unresolved', async () => {
  const el = await fixture<LyraToolTimeline>(html`<lr-tool-timeline grouped
    .entries=${[makeEntry({ id: 'a', displayName: 'Search', status: 'error' })]}
  ></lr-tool-timeline>`);
  el[SLOT_PRESENCE_UNRESOLVED] = () => true;
  el.requestUpdate();
  await el.updateComplete;
  const summary = el.shadowRoot!.querySelector('[part="group-summary"]')!;
  expect(summary.querySelector('.sr-only') === null).to.equal(true);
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

it('keeps the group status icon non-shrinking and constrains entry tracks inside 320px', async () => {
  const wrapper = await fixture<HTMLDivElement>(html`
    <div style="inline-size:320px">
      <lr-tool-timeline
        grouped
        .entries=${[
          makeEntry({
            id: 'narrow-1',
            displayName: 'UnbrokenVeryLongToolNameForNarrowViewportVerification'.repeat(2),
            status: 'running',
          }),
        ]}
      ></lr-tool-timeline>
    </div>
  `);
  const el = wrapper.querySelector<LyraToolTimeline>('lr-tool-timeline')!;
  const svg = el.shadowRoot!.querySelector<SVGElement>('[part="group-summary"] svg')!;
  expect(getComputedStyle(svg).flexShrink).to.equal('0');
  const group = el.shadowRoot!.querySelector<HTMLElement & { open: boolean }>('[part="group"]')!;
  group.open = true;
  await el.updateComplete;
  const entry = entryAt(el);
  expect(entry.scrollWidth).to.be.at.most(321);
});

it('styles load-error with zero margin, error token color, and wrapping', async () => {
  const el = await fixture<LyraToolTimeline>(html`
    <lr-tool-timeline
      style="--lr-tool-timeline-error-color: rgb(180, 20, 30)"
      .entries=${[makeEntry({ id: 'a1', needsApproval: true })]}
    ></lr-tool-timeline>
  `);
  const internals = el as unknown as {
    loadSurface: () => Promise<never>;
    loadingSurfaces: Map<string, string>;
    ensureSurface: (kind: 'approval', retry: boolean) => void;
  };
  internals.loadingSurfaces.delete('approval');
  internals.loadSurface = () => Promise.reject(new Error('offline'));
  internals.ensureSurface('approval', true);
  await waitUntil(() => el.shadowRoot!.querySelector('[part="load-error"]') !== null);
  const errorEl = el.shadowRoot!.querySelector<HTMLElement>('[part="load-error"]')!;
  const cs = getComputedStyle(errorEl);
  expect(cs.marginTop).to.equal('0px');
  expect(cs.color).to.equal('rgb(180, 20, 30)');
  expect(cs.overflowWrap).to.equal('anywhere');
});

it('forwards .strings overrides to composed chips and the opened approval dialog', async () => {
  const el = await fixture<LyraToolTimeline>(html`
    <lr-tool-timeline
      .entries=${[
        makeEntry({ id: 'done', name: 'search', status: 'success' }),
        makeEntry({ id: 'gate', name: 'delete_file', status: 'pending', needsApproval: true, args: { path: 'a.txt' } }),
      ]}
    ></lr-tool-timeline>
  `);
  el.strings = { statusSuccess: 'OK!', approve: 'Valider', deny: 'Refuser' };
  await el.updateComplete;

  const doneChip = chipIn(entryAt(el, 0));
  await doneChip.updateComplete;
  expect(doneChip.shadowRoot!.querySelector('[part="status-text"]')!.textContent).to.equal('OK!');

  chipIn(entryAt(el, 1)).shadowRoot!.querySelector<HTMLButtonElement>('[part="base"]')!.click();
  await el.updateComplete;
  const approvalDialog = dialog(el);
  await approvalDialog.updateComplete;
  expect(approvalDialog.open).to.equal(true);
  expect(approvalDialog.shadowRoot!.querySelector('[part="approve-button"]')!.textContent!.trim()).to.equal('Valider');
  expect(approvalDialog.shadowRoot!.querySelector('[part="deny-button"]')!.textContent!.trim()).to.equal('Refuser');
});

it('reopens the shared approval dialog when an lr-tool-approval-close listener synchronously selects another pending entry', async () => {
  const el = await fixture<LyraToolTimeline>(html`
    <lr-tool-timeline
      .entries=${[
        makeEntry({ id: 'call-a', name: 'tool_a', status: 'pending', needsApproval: true, args: { step: 1 } }),
        makeEntry({ id: 'call-b', name: 'tool_b', status: 'pending', needsApproval: true, args: { step: 2 } }),
      ]}
    ></lr-tool-timeline>
  `);
  chipIn(entryAt(el, 0)).shadowRoot!.querySelector<HTMLButtonElement>('[part="base"]')!.click();
  await el.updateComplete;
  const approvalDialog = dialog(el);
  await approvalDialog.updateComplete;
  expect(approvalDialog.open).to.equal(true);
  expect(approvalDialog.proposalKey).to.equal(JSON.stringify([null, 'call-a']));

  el.addEventListener('lr-tool-approval-close', () => {
    chipIn(entryAt(el, 1)).shadowRoot!.querySelector<HTMLButtonElement>('[part="base"]')!.click();
  }, { once: true });

  approvalDialog.close('escape');
  await el.updateComplete;
  await approvalDialog.updateComplete;

  expect(approvalDialog.open).to.equal(true);
  expect(approvalDialog.proposalKey).to.equal(JSON.stringify([null, 'call-b']));
  expect(approvalDialog.toolName).to.equal('tool_b');
});

it('clears pending review state on approval surface load failure, suppresses detached error announcements, and retries cleanly', async () => {
  const el = await fixture<LyraToolTimeline>(html`
    <lr-tool-timeline
      .entries=${[makeEntry({ id: 'call-a', name: 'write_file', status: 'pending', needsApproval: true, args: {} })]}
    ></lr-tool-timeline>
  `);
  const internals = el as unknown as {
    loadSurface(kind: 'result' | 'approval'): Promise<unknown>;
    loadingSurfaces: Map<'result' | 'approval', 'loading' | 'ready' | 'failed'>;
    ensureSurface(kind: 'result' | 'approval', retry?: boolean): void;
  };
  let attempts = 0;
  internals.loadingSurfaces.delete('approval');
  internals.loadSurface = () => {
    attempts += 1;
    if (attempts === 1) return Promise.reject(new Error('offline'));
    return import('../../lr-tool-approval-dialog.js');
  };

  const events: string[] = [];
  el.addEventListener('lr-tool-approval-open', (event) => {
    events.push(`open:${event.detail.invocationId}`);
  });
  el.addEventListener('lr-tool-approval-close', (event) => {
    events.push(`close:${event.detail.invocationId}:${event.detail.reason}`);
  });

  chipIn(entryAt(el, 0)).shadowRoot!.querySelector<HTMLButtonElement>('[part="base"]')!.click();
  await el.updateComplete;
  expect(attempts).to.equal(1);
  expect(el.shadowRoot!.querySelector('[part="load-error"]') !== null).to.equal(true);
  expect(dialog(el).open).to.equal(false);
  expect(events).to.deep.equal(['open:call-a', 'close:call-a:load-error']);

  chipIn(entryAt(el, 0)).shadowRoot!.querySelector<HTMLButtonElement>('[part="base"]')!.click();
  await el.updateComplete;
  expect(attempts).to.equal(2);
  expect(el.shadowRoot!.querySelector('[part="load-error"]') === null).to.equal(true);
  expect(dialog(el).open).to.equal(true);
  expect(events).to.deep.equal(['open:call-a', 'close:call-a:load-error', 'open:call-a']);

  internals.loadingSurfaces.delete('approval');
  let rejectDetached!: (reason: Error) => void;
  internals.loadSurface = () => new Promise((_resolve, reject) => { rejectDetached = reject; });
  internals.ensureSurface('approval', true);
  el.remove();
  // Detaching releases the timeline's sink, which drops its still-pending nodes (the first
  // load-error message), so the baseline is taken after removal: the late rejection adds nothing.
  const assertiveBefore = sinkTexts('assertive').length;
  rejectDetached(new Error('detached offline'));
  await Promise.resolve();
  await Promise.resolve();
  expect(sinkTexts('assertive').length).to.equal(assertiveBefore);
});

it('emits balanced close and open events when switching directly between two pending approval entries', async () => {
  const el = await fixture<LyraToolTimeline>(html`
    <lr-tool-timeline
      .entries=${[
        makeEntry({ id: 'call-a', name: 'tool_a', status: 'pending', needsApproval: true, args: { step: 1 } }),
        makeEntry({ id: 'call-b', name: 'tool_b', status: 'pending', needsApproval: true, args: { step: 2 } }),
      ]}
    ></lr-tool-timeline>
  `);
  const events: Array<{ type: string; invocationId: string; reason?: string }> = [];
  el.addEventListener('lr-tool-approval-open', (event) => {
    events.push({ type: 'open', invocationId: event.detail.invocationId });
  });
  el.addEventListener('lr-tool-approval-close', (event) => {
    events.push({ type: 'close', invocationId: event.detail.invocationId, reason: event.detail.reason });
  });

  chipIn(entryAt(el, 0)).shadowRoot!.querySelector<HTMLButtonElement>('[part="base"]')!.click();
  await el.updateComplete;
  chipIn(entryAt(el, 1)).shadowRoot!.querySelector<HTMLButtonElement>('[part="base"]')!.click();
  await el.updateComplete;

  expect(events).to.deep.equal([
    { type: 'open', invocationId: 'call-a' },
    { type: 'close', invocationId: 'call-a', reason: 'superseded' },
    { type: 'open', invocationId: 'call-b' },
  ]);
  expect(dialog(el).open).to.equal(true);
  expect(dialog(el).proposalKey).to.equal(JSON.stringify([null, 'call-b']));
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

it('compares approval args without invoking getters or expanding shared DAGs, preserves drafts across key reordering, and clears retained args', async () => {
  let getterCalls = 0;
  const makeGetterArgs = (): Record<string, unknown> => {
    const obj: Record<string, unknown> = {};
    Object.defineProperty(obj, 'secret', {
      enumerable: true,
      configurable: true,
      get() {
        getterCalls += 1;
        return 'must-not-run';
      },
    });
    return obj;
  };
  const makeSharedDag = (): Record<string, unknown> => {
    let node: Record<string, unknown> = { leaf: 1 };
    for (let depth = 0; depth < 40; depth += 1) {
      node = { left: node, right: node };
    }
    return node;
  };

  const wrapper = await fixture<HTMLDivElement>(html`
    <div>
      <lr-tool-timeline
        .entries=${[makeEntry({ id: 'call-1', name: 'run_tool', status: 'pending', needsApproval: true, args: makeGetterArgs() })]}
      ></lr-tool-timeline>
    </div>
  `);
  const el = wrapper.querySelector<LyraToolTimeline>('lr-tool-timeline')!;
  const internals = el as unknown as { reviewedArgs?: { readonly key: string; readonly args: unknown } };

  chipIn(entryAt(el, 0)).shadowRoot!.querySelector<HTMLButtonElement>('[part="base"]')!.click();
  await el.updateComplete;
  expect(getterCalls).to.equal(0);
  expect(internals.reviewedArgs !== undefined).to.equal(true);

  el.entries = [makeEntry({ id: 'call-1', name: 'run_tool', status: 'pending', needsApproval: true, args: makeGetterArgs() })];
  await el.updateComplete;
  expect(getterCalls).to.equal(0);

  // The viewer expands the DAG to its default 5,000 nodes (about 58,000 elements), which takes
  // seconds on a loaded host and is not what this test covers, so it shows a short prefix instead.
  await customElements.whenDefined('lr-json-viewer');
  const argsView = (): LyraJsonViewer => dialog(el).shadowRoot!.querySelector<LyraJsonViewer>('[part="args-view"]')!;
  argsView().maxNodes = 50;
  el.entries = [makeEntry({ id: 'call-1', name: 'run_tool', status: 'pending', needsApproval: true, args: makeSharedDag() })];
  await el.updateComplete;
  const readDescriptor = Object.getOwnPropertyDescriptor;
  let descriptorReads = 0;
  Object.getOwnPropertyDescriptor = (target: object, key: PropertyKey) => {
    descriptorReads += 1;
    return readDescriptor(target, key);
  };
  try {
    el.entries = [makeEntry({ id: 'call-1', name: 'run_tool', status: 'pending', needsApproval: true, args: makeSharedDag() })];
    await el.updateComplete;
  } finally {
    Object.getOwnPropertyDescriptor = readDescriptor;
  }
  // Expanding both 40-level DAGs would take about 2^40 reads; the comparison budget is 50,000.
  expect(descriptorReads).to.be.greaterThan(0);
  expect(descriptorReads).to.be.at.most(200_000);
  expect(dialog(el).open).to.equal(true);
  await dialog(el).updateComplete;
  await argsView().updateComplete;
  expect(argsView().shadowRoot!.querySelectorAll('[part="row"]').length).to.be.within(1, 100);

  el.entries = [makeEntry({ id: 'call-1', name: 'run_tool', status: 'pending', needsApproval: true, args: { a: 1, b: 2 } })];
  await el.updateComplete;
  const approval = dialog(el);
  await approval.updateComplete;
  approval.shadowRoot!.querySelector<HTMLButtonElement>('[part="edit-button"]')!.click();
  await approval.updateComplete;
  const editor = approval.shadowRoot!.querySelector<HTMLTextAreaElement>('[part="args-editor"]')!;
  editor.value = '{"a": 99, "b": 2}';
  editor.dispatchEvent(new Event('input', { bubbles: true, composed: true }));
  await approval.updateComplete;

  el.entries = [makeEntry({ id: 'call-1', name: 'run_tool', status: 'pending', needsApproval: true, args: { b: 2, a: 1 } })];
  await el.updateComplete;
  await approval.updateComplete;
  expect(approval.shadowRoot!.querySelector<HTMLTextAreaElement>('[part="args-editor"]')?.value).to.equal('{"a": 99, "b": 2}');

  approval.close('escape');
  await el.updateComplete;
  expect(internals.reviewedArgs).to.equal(undefined);

  chipIn(entryAt(el, 0)).shadowRoot!.querySelector<HTMLButtonElement>('[part="base"]')!.click();
  await el.updateComplete;
  expect(internals.reviewedArgs !== undefined).to.equal(true);
  el.entries = [];
  await el.updateComplete;
  expect(internals.reviewedArgs).to.equal(undefined);

  el.entries = [makeEntry({ id: 'call-2', name: 'run_tool', status: 'pending', needsApproval: true, args: { a: 1 } })];
  await el.updateComplete;
  chipIn(entryAt(el, 0)).shadowRoot!.querySelector<HTMLButtonElement>('[part="base"]')!.click();
  await el.updateComplete;
  expect(internals.reviewedArgs !== undefined).to.equal(true);
  el.remove();
  expect(internals.reviewedArgs).to.equal(undefined);
});

it('normalizes whitespace displayName and empty name with the localized toolCall fallback across ungrouped and grouped views', async () => {
  const entries: ToolTimelineEntry[] = [
    makeEntry({ id: 'ws', name: 'search', displayName: '   ' }),
    makeEntry({ id: 'empty', name: '' }),
  ];
  const el = await fixture<LyraToolTimeline>(html`<lr-tool-timeline .entries=${entries}></lr-tool-timeline>`);

  const firstChip = chipIn(entryAt(el, 0));
  const secondChip = chipIn(entryAt(el, 1));
  await Promise.all([firstChip.updateComplete, secondChip.updateComplete]);
  const firstLabel = firstChip.shadowRoot!.querySelector('[part="name"]')!.textContent!.trim();
  const secondLabel = secondChip.shadowRoot!.querySelector('[part="name"]')!.textContent!.trim();
  expect(firstLabel).to.equal('search');
  expect(secondLabel).to.equal('Tool call');

  const details = [...el.shadowRoot!.querySelectorAll<HTMLElement & { summary: string }>('lr-details[part="entry-details"]')];
  expect(details.map((item) => item.summary)).to.deep.equal([
    `Details for ${firstLabel}`,
    `Details for ${secondLabel}`,
  ]);

  el.grouped = true;
  await el.updateComplete;
  expect(el.shadowRoot!.querySelector('[part="group-summary"]')!.textContent).to.include(`Used ${firstLabel} and ${secondLabel}`);

  el.strings = { toolCall: 'Appel outil' };
  await el.updateComplete;
  const groupedSecondChip = chipIn(entryAt(el, 1));
  await groupedSecondChip.updateComplete;
  expect(groupedSecondChip.shadowRoot!.querySelector('[part="name"]')!.textContent!.trim()).to.equal('Appel outil');
  const groupedDetails = [...el.shadowRoot!.querySelectorAll<HTMLElement & { summary: string }>('lr-details[part="entry-details"]')];
  expect(groupedDetails[1]!.summary).to.equal('Details for Appel outil');
  expect(el.shadowRoot!.querySelector('[part="group-summary"]')!.textContent).to.include('Used search and Appel outil');
});
