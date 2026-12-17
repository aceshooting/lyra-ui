import { fixture, expect, html, oneEvent } from '@open-wc/testing';
import '../../lr-tool-timeline.js';
import '../../lr-tool-approval-dialog.js';
import type { LyraToolTimeline, ToolTimelineEntry, ToolTimelineApprovalDetail } from '../../lr-tool-timeline.js';
import type { LyraJsonViewer } from '../../utility/json-viewer/json-viewer.class.js';
import { sinkTexts } from '../../../../test/announcements.js';
import { entriesEl, entryAt, chipIn, openEntry, dialog, makeEntry } from '../../../../test/tool-timeline-fixtures.js';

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

it('leaves timeline approval recovery methods inert when no approval is held', async () => {
  const el = (await fixture(html`<lr-tool-timeline></lr-tool-timeline>`)) as LyraToolTimeline;
  el.finalizePendingApproval();
  el.revertPendingApproval();
  await el.updateComplete;
  expect(el.pendingApproval).to.equal(null);
  expect(dialog(el).open).to.be.false;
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

it('accepts approval-readonly as a plain-HTML attribute and forwards it to the approval dialog', async () => {
  const el = (await fixture(html`<lr-tool-timeline approval-readonly></lr-tool-timeline>`)) as LyraToolTimeline;
  expect(el.approvalReadonly).to.be.true;
  expect(dialog(el).readonly).to.be.true;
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
