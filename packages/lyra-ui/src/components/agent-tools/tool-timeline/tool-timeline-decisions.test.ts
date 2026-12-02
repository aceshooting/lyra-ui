import { expect, fixture, html } from '@open-wc/testing';
import '../../lr-tool-timeline.js';
import '../../lr-tool-approval-dialog.js';
import type { LyraToolTimeline, ToolTimelineEntry } from '../../lr-tool-timeline.js';
import type { LyraToolCallChip } from '../tool-call-chip/tool-call-chip.class.js';
import type { LyraToolApprovalDialog } from '../tool-approval-dialog/tool-approval-dialog.class.js';

const dialog = (el: LyraToolTimeline) => el.shadowRoot!.querySelector<LyraToolApprovalDialog>('lr-tool-approval-dialog')!;
const request = (type: 'lr-approve-request' | 'lr-deny-request') =>
  new CustomEvent(type, { bubbles: true, composed: true, cancelable: true, detail: type === 'lr-approve-request' ? { args: {} } : null });

async function openReview(el: LyraToolTimeline): Promise<void> {
  el.shadowRoot!.querySelector<LyraToolCallChip>('lr-tool-call-chip')!.shadowRoot!.querySelector<HTMLButtonElement>('[part="base"]')!.click();
  await el.updateComplete;
}

it('emits one decision when a decide listener re-enters the shared approval dialog', async () => {
  const entries: ToolTimelineEntry[] = [{ id: 'call-1', name: 'write_file', status: 'pending', needsApproval: true, args: { path: 'a.md' } }];
  const el = await fixture<LyraToolTimeline>(html`<lr-tool-timeline .entries=${entries}></lr-tool-timeline>`);
  await openReview(el);
  expect(dialog(el).open).to.equal(true);
  const decisions: boolean[] = [];
  el.addEventListener('lr-tool-approval-decide-request', (event) => {
    decisions.push((event as CustomEvent<{ approved: boolean }>).detail.approved);
    dialog(el).dispatchEvent(request('lr-deny-request'));
    dialog(el).dispatchEvent(request('lr-approve-request'));
    event.preventDefault();
  });
  dialog(el).dispatchEvent(request('lr-approve-request'));
  expect(decisions).to.deep.equal([true]);
  expect(el.pendingApproval).to.equal('approve');
  decisions.length = 0;
  el.finalizePendingApproval();
  await el.updateComplete;
  await openReview(el);
  dialog(el).dispatchEvent(request('lr-deny-request'));
  expect(decisions).to.deep.equal([false]);
});

it('ignores dialog decisions while no entry is under review', async () => {
  const entries: ToolTimelineEntry[] = [{ id: 'call-1', name: 'write_file', status: 'pending', needsApproval: true, args: {} }];
  const el = await fixture<LyraToolTimeline>(html`<lr-tool-timeline .entries=${entries}></lr-tool-timeline>`);
  const decisions: Event[] = [];
  el.addEventListener('lr-tool-approval-decide-request', (event) => decisions.push(event));
  dialog(el).dispatchEvent(request('lr-approve-request'));
  dialog(el).dispatchEvent(request('lr-deny-request'));
  expect(decisions.length).to.equal(0);
});

it('keeps the closed approval dialog idle when entries change', async () => {
  const el = await fixture<LyraToolTimeline>(html`<lr-tool-timeline></lr-tool-timeline>`);
  const approval = dialog(el);
  await approval.updateComplete;
  const emptyArgs = approval.args;
  const settledUpdate = approval.updateComplete;

  el.entries = [{ id: 'call-1', name: 'search', status: 'success', args: { query: 'draft' } }];
  await el.updateComplete;
  expect(approval.open).to.equal(false);
  expect(approval.args === emptyArgs, 'argument identity').to.equal(true);
  expect(approval.updateComplete === settledUpdate, 'child update').to.equal(true);
});

it('omits a timestamp and duration that cannot be represented', async () => {
  const entries = [
    { id: 'far', name: 'scan', status: 'success', startedAt: 9e15, endedAt: 9e15 + 5 },
    { id: 'wide', name: 'scan', status: 'success', startedAt: -Number.MAX_VALUE, endedAt: Number.MAX_VALUE },
    { id: 'nameless', name: 42, status: 'success' },
  ] as unknown as ToolTimelineEntry[];
  const el = await fixture<LyraToolTimeline>(html`<lr-tool-timeline .entries=${entries}></lr-tool-timeline>`);
  const rows = [...el.shadowRoot!.querySelectorAll<HTMLElement>('[part="entry"]')];
  expect(rows.length).to.equal(3);
  expect(el.shadowRoot!.querySelectorAll('[part="entry-timestamp"]').length).to.equal(0);
  const chips = [...el.shadowRoot!.querySelectorAll<LyraToolCallChip>('lr-tool-call-chip')];
  expect(chips.map((chip) => chip.durationMs)).to.deep.equal([undefined, 5, undefined]);
  expect(chips[2]!.name).to.equal('');
  expect(el.shadowRoot!.textContent).not.to.include('Infinity').and.not.include('Invalid');
});

it('fails closed on an entry whose redaction list hides a field behind an accessor', async () => {
  let reads = 0;
  const redactedFields = Object.defineProperty([] as string[], '0', { enumerable: true, get() { reads++; return 'apiKey'; } });
  const entries = [
    { id: 'secret', name: 'call_api', status: 'success', args: { apiKey: 'sk-live' }, redactedFields },
    { id: 'plain', name: 'search', status: 'success' },
  ] as ToolTimelineEntry[];
  const el = await fixture<LyraToolTimeline>(html`<lr-tool-timeline .entries=${entries}></lr-tool-timeline>`);
  const chips = [...el.shadowRoot!.querySelectorAll<LyraToolCallChip>('lr-tool-call-chip')];
  expect(chips.map((chip) => chip.name)).to.deep.equal(['search']);
  expect(reads).to.equal(0);
  expect(el.shadowRoot!.textContent).not.to.include('sk-live');
});

it('contains the nested dialog decision-settled notification', async () => {
  const entries: ToolTimelineEntry[] = [{ id: 'call-1', name: 'write_file', status: 'pending', needsApproval: true, args: {} }];
  const el = await fixture<LyraToolTimeline>(html`<lr-tool-timeline .entries=${entries}></lr-tool-timeline>`);
  const seen: string[] = [];
  el.addEventListener('lr-decision-settled', () => seen.push('host'));
  document.addEventListener('lr-decision-settled', () => seen.push('document'), { once: true });
  dialog(el).dispatchEvent(new CustomEvent('lr-decision-settled', { bubbles: true, composed: true, detail: { decision: 'approved' } }));
  expect(seen).to.deep.equal([]);
  document.dispatchEvent(new CustomEvent('lr-decision-settled'));
});

it('isolates an unreadable entry while admitting the next approval and its decision', async () => {
  const opaque = Proxy.revocable<ToolTimelineEntry>({ id: 'obsolete', name: 'Hidden', status: 'pending', needsApproval: true, args: {} }, {});
  const entries: ToolTimelineEntry[] = [
    opaque.proxy, { id: 'current', name: 'Search', status: 'pending', needsApproval: true, args: { query: 'docs' } },
  ];
  opaque.revoke();
  const el = await fixture<LyraToolTimeline>(html`<lr-tool-timeline .entries=${entries}></lr-tool-timeline>`);
  const chips = [...el.shadowRoot!.querySelectorAll('lr-tool-call-chip')];
  expect(chips.map(chip => chip.name)).to.deep.equal(['Search']);
  await openReview(el);
  expect(dialog(el).open).to.equal(true);
  const decisions: boolean[] = [];
  el.addEventListener('lr-tool-approval-decide-request', event => decisions.push(event.detail.approved));
  dialog(el).dispatchEvent(request('lr-deny-request'));
  expect(decisions).to.deep.equal([false]);
});

it('can deny an approval whose arguments cannot be serialized', async () => {
  const args: { label: string; related?: unknown } = { label: 'Report' };
  args.related = args;
  const entries: ToolTimelineEntry[] = [{ id: 'report', name: 'Report', status: 'pending', needsApproval: true, args }];
  const el = await fixture<LyraToolTimeline>(html`<lr-tool-timeline .entries=${entries}></lr-tool-timeline>`);
  await openReview(el);
  const review = dialog(el);
  expect(review.open).to.equal(true);
  expect(review.args === args).to.equal(true);
  const seen: string[] = [];
  el.addEventListener('lr-tool-approval-decide-request', event => {
    if (!event.detail.approved) seen.push(event.detail.invocationId);
  });
  await review.updateComplete;
  review.shadowRoot!.querySelector<HTMLButtonElement>('[part="deny-button"]')!.click();
  await el.updateComplete;
  expect(seen).to.deep.equal(['report']);
  expect(review.open).to.equal(false);
});
