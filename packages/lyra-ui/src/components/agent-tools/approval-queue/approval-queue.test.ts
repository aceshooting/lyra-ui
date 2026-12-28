import { expectLabelInName, reviewComponentLabels } from '../../../../test/reviewed-labels.js';
import { expectLocaleFallback } from '../../../../test/expected-locale-fallbacks.js';
import { fixture, expect, html, oneEvent, waitUntil } from '@open-wc/testing';
import { hoverUntilMatched, resetMouse, sendMouse, settlePointer } from '../../../../test/wtr-mouse.js';
import '../../lr-approval-queue.js';
import type { LyraApprovalQueue, ToolApprovalRequest } from './approval-queue.class.js';
import type { LyraToolApprovalDialog } from '../tool-approval-dialog/tool-approval-dialog.class.js';
import { ANNOUNCEMENT_SINK_ATTRIBUTE } from '../../../internal/announcer.js';
import { collectionTruncationWarningKey } from '../../../internal/collection-snapshot.js';
import { expectDevWarning } from '../../../../test/expected-dev-warnings.js';

function politeAnnouncements(): string[] {
  return Array.from(
    document.querySelectorAll<HTMLElement>(`[${ANNOUNCEMENT_SINK_ATTRIBUTE}="polite"] > div`),
    (node) => node.textContent ?? '',
  );
}

function rowFor(el: LyraApprovalQueue, id: string): HTMLButtonElement {
  return [...el.shadowRoot!.querySelectorAll<HTMLButtonElement>('[part="request"]')].find(
    (row) => row.querySelector('[part="request-id"]')?.textContent === id,
  )!;
}

const requests: ToolApprovalRequest[] = [{ id: 'call-1', toolName: 'web_search', args: { query: 'Lyra UI' } }];

// These locale-formatting fixtures intentionally retain English messages.
expectLocaleFallback('ar-EG', [
  'approvalQueueLabel',
  'approvalQueueOpen',
  'approvalQueuePending',
]);
describe('lr-approval-queue', () => {
  it('renders the request queue and opens the reusable approval dialog', async () => {
    const el = (await fixture(html`<lr-approval-queue .strings=${{ approvalQueueLabel: 'Approvals' }} .requests=${requests}></lr-approval-queue>`)) as LyraApprovalQueue;
    await el.updateComplete;
    (el.shadowRoot!.querySelector('[part="request"]') as HTMLButtonElement).click();
    await el.updateComplete;
    expect(el.open).to.be.true;
    expect(el.shadowRoot!.querySelector('lr-tool-approval-dialog')).to.exist;
  });

  it('emits a correlated selection', async () => {
    const el = (await fixture(html`<lr-approval-queue .requests=${requests}></lr-approval-queue>`)) as LyraApprovalQueue;
    await el.updateComplete;
    const event = new Promise<CustomEvent>((resolve) => el.addEventListener('lr-approval-select', resolve, { once: true }));
    (el.shadowRoot!.querySelector('[part="request"]') as HTMLButtonElement).click();
    expect((await event).detail.invocationId).to.equal('call-1');
  });

  it('is accessible in empty and populated states', async () => {
    const empty = (await fixture(html`<lr-approval-queue></lr-approval-queue>`)) as LyraApprovalQueue;
    await expect(empty).to.be.accessible({ ignoredRules: ['label-content-name-mismatch'] });
    await expectLabelInName(empty, reviewComponentLabels(
      empty, 'lr-approval-queue', '[part="request"]', '[part="tool-name"]',
      'The tool name labels the review action; request identity and status are descriptive metadata.',
    ));
    const populated = (await fixture(html`<lr-approval-queue .requests=${requests}></lr-approval-queue>`)) as LyraApprovalQueue;
    await expect(populated).to.be.accessible({ ignoredRules: ['label-content-name-mismatch'] });
    await expectLabelInName(populated, reviewComponentLabels(
      populated, 'lr-approval-queue', '[part="request"]', '[part="tool-name"]',
      'The tool name labels the review action; request identity and status are descriptive metadata.',
    ));
  });

  it('honors readonly and forwards it to the reused dialog', async () => {
    const el = (await fixture(html`
      <lr-approval-queue readonly .requests=${requests}></lr-approval-queue>
    `)) as LyraApprovalQueue;
    (el.shadowRoot!.querySelector('[part="request"]') as HTMLButtonElement).click();
    await el.updateComplete;
    const dialog = el.shadowRoot!.querySelector('lr-tool-approval-dialog') as HTMLElement & { readonly: boolean };
    expect(el.readonly).to.be.true;
    expect(dialog.readonly).to.be.true;
    el.readonly = false;
    await el.updateComplete;
    expect(el.hasAttribute('readonly')).to.equal(false);
    expect(dialog.readonly).to.equal(false);
    el.readonly = true;
    await el.updateComplete;
    expect(el.hasAttribute('readonly')).to.equal(true);
    expect(dialog.readonly).to.equal(true);
  });



  it('keeps parent and reused-dialog open state synchronized after child close', async () => {
    const el = (await fixture(html`<lr-approval-queue .requests=${requests}></lr-approval-queue>`)) as LyraApprovalQueue;
    (el.shadowRoot!.querySelector('[part="request"]') as HTMLButtonElement).click();
    await el.updateComplete;
    const dialog = el.shadowRoot!.querySelector('lr-tool-approval-dialog') as HTMLElement & {
      close(reason?: string): void;
      open: boolean;
    };
    dialog.close('api');
    await el.updateComplete;
    expect(el.open).to.be.false;
    (el.shadowRoot!.querySelector('[part="request"]') as HTMLButtonElement).click();
    await el.updateComplete;
    expect(dialog.open).to.be.true;
  });

  it('starts with a clean dialog draft and pending state when selection changes while open', async () => {
    const twoRequests: ToolApprovalRequest[] = [
      { id: 'call-1', toolName: 'web_search', args: { query: 'first' } },
      { id: 'call-2', toolName: 'read_file', args: { path: 'second.md' } },
    ];
    const el = (await fixture(html`
      <lr-approval-queue .requests=${twoRequests}></lr-approval-queue>
    `)) as LyraApprovalQueue;
    const rows = [...el.shadowRoot!.querySelectorAll<HTMLButtonElement>('[part="request"]')];
    rows[0]!.click();
    await el.updateComplete;
    let dialog = el.shadowRoot!.querySelector('lr-tool-approval-dialog') as LyraToolApprovalDialog;
    await dialog.updateComplete;
    const edit = dialog.shadowRoot!.querySelector('[part="edit-button"]') as HTMLButtonElement;
    await (edit as unknown as { updateComplete: Promise<unknown> }).updateComplete;
    edit.click();
    await dialog.updateComplete;
    expect(dialog.shadowRoot!.querySelector('[part="args-editor"]')).to.exist;

    dialog.addEventListener('lr-deny-request', (event) => event.preventDefault(), { once: true });
    (dialog.shadowRoot!.querySelector('[part="deny-button"]') as HTMLElement).click();
    await dialog.updateComplete;
    expect(dialog.pendingAction).to.equal('deny');

    rows[1]!.click();
    await el.updateComplete;
    dialog = el.shadowRoot!.querySelector('lr-tool-approval-dialog') as LyraToolApprovalDialog;
    await dialog.updateComplete;
    expect(dialog.toolName).to.equal('read_file');
    expect(dialog.pendingAction).to.equal(null);
    expect((dialog.shadowRoot!.querySelector('[part="args-editor"]')) == null).to.be.true;
    expect(dialog.shadowRoot!.querySelector('[part="args-view"]')).to.exist;
  });

  it('keeps the open request draft and pending decision when the host appends another request', async () => {
    const el = await fixture<LyraApprovalQueue>(html`<lr-approval-queue .requests=${requests}></lr-approval-queue>`);
    el.shadowRoot!.querySelector<HTMLButtonElement>('[part="request"]')!.click();
    await el.updateComplete;
    const dialog = el.shadowRoot!.querySelector('lr-tool-approval-dialog') as LyraToolApprovalDialog;
    await dialog.updateComplete;
    dialog.shadowRoot!.querySelector<HTMLButtonElement>('[part="edit-button"]')!.click();
    await dialog.updateComplete;
    const editor = dialog.shadowRoot!.querySelector<HTMLTextAreaElement>('[part="args-editor"]')!;
    editor.value = '{"query":"corrected"}';
    editor.dispatchEvent(new Event('input', { bubbles: true }));
    await dialog.updateComplete;

    el.requests = [...el.requests, { id: 'call-2', toolName: 'read_file', args: { path: 'second.md' } }];
    await el.updateComplete;
    await dialog.updateComplete;
    expect(el.shadowRoot!.querySelector('lr-tool-approval-dialog') === dialog).to.be.true;
    expect(dialog.shadowRoot!.querySelector<HTMLTextAreaElement>('[part="args-editor"]')?.value).to.equal('{"query":"corrected"}');

    el.addEventListener('lr-approval-decision-request', (event) => event.preventDefault(), { once: true });
    dialog.shadowRoot!.querySelector<HTMLElement>('[part="approve-button"]')!.click();
    await dialog.updateComplete;
    expect(dialog.pendingAction).to.equal('approve');
    el.requests = [...el.requests, { id: 'call-3', toolName: 'list_files', args: {} }];
    await el.updateComplete;
    await dialog.updateComplete;
    expect(dialog.pendingAction).to.equal('approve');

    // A structurally different proposal for the same request is still a new proposal.
    el.requests = el.requests.map((request) => (request.id === 'call-1' ? { ...request, args: { query: 'replaced' } } : request));
    await el.updateComplete;
    await dialog.updateComplete;
    expect(dialog.pendingAction).to.equal(null);
    expect(dialog.shadowRoot!.querySelector('[part="args-editor"]') == null).to.be.true;
  });

  it('keeps edits across reordered JSON record keys and retires them when array order changes', async () => {
    const call = { id: 'call', toolName: 'tool', args: { values: [1, 2], options: { a: 1, b: 2 } } };
    const queue = await fixture<LyraApprovalQueue>(html`<lr-approval-queue selected-invocation-id="call" open .requests=${[call]}></lr-approval-queue>`);
    const dialog = queue.shadowRoot!.querySelector<LyraToolApprovalDialog>('lr-tool-approval-dialog')!;
    await dialog.updateComplete;
    dialog.shadowRoot!.querySelector<HTMLElement>('[part="edit-button"]')!.click();
    await dialog.updateComplete;
    const editor = dialog.shadowRoot!.querySelector<HTMLTextAreaElement>('textarea')!;
    editor.value = '{"draft":true}';
    editor.dispatchEvent(new Event('input', { bubbles: true }));
    queue.requests = [{ ...call, args: { options: { b: 2, a: 1 }, values: [1, 2] } }];
    await queue.updateComplete;
    await dialog.updateComplete;
    expect(dialog.shadowRoot!.querySelector('textarea')?.value).to.equal('{"draft":true}');
    queue.requests = [{ ...call, args: { ...call.args, values: [2, 1] } }];
    await queue.updateComplete;
    await dialog.updateComplete;
    expect(dialog.shadowRoot!.querySelector('textarea') === null).to.equal(true);
  });

  it('moves focus to the next pending row and announces the outcome once a decided request resolves', async () => {
    const queue: ToolApprovalRequest[] = [
      { id: 'call-1', toolName: 'web_search', args: { query: 'first' } },
      { id: 'call-2', toolName: 'read_file', args: { path: 'second.md' } },
    ];
    const el = await fixture<LyraApprovalQueue>(html`<lr-approval-queue .requests=${queue}></lr-approval-queue>`);
    rowFor(el, 'call-1').click();
    await el.updateComplete;
    const dialog = el.shadowRoot!.querySelector('lr-tool-approval-dialog') as LyraToolApprovalDialog;
    await dialog.updateComplete;
    expect(el.shadowRoot!.activeElement === dialog, 'focus starts inside the open dialog').to.be.true;
    const before = politeAnnouncements().length;
    el.addEventListener('lr-approval-decision-request', (event) => {
      const { invocationId } = (event as CustomEvent<{ invocationId: string }>).detail;
      el.requests = el.requests.map((request) => (request.id === invocationId ? { ...request, status: 'approved' as const } : request));
    }, { once: true });
    dialog.shadowRoot!.querySelector<HTMLElement>('[part="approve-button"]')!.click();
    await el.updateComplete;
    await dialog.updateComplete;
    await el.updateComplete;
    expect(el.shadowRoot!.activeElement === rowFor(el, 'call-2')).to.be.true;
    expect(politeAnnouncements().slice(before)).to.deep.equal(['Approved']);

    // Deciding the last pending request lands on the pending count.
    rowFor(el, 'call-2').click();
    await el.updateComplete;
    const second = el.shadowRoot!.querySelector('lr-tool-approval-dialog') as LyraToolApprovalDialog;
    await second.updateComplete;
    el.addEventListener('lr-approval-decision-request', (event) => {
      const { invocationId } = (event as CustomEvent<{ invocationId: string }>).detail;
      el.requests = el.requests.map((request) => (request.id === invocationId ? { ...request, status: 'denied' as const } : request));
    }, { once: true });
    second.shadowRoot!.querySelector<HTMLElement>('[part="deny-button"]')!.click();
    await el.updateComplete;
    await second.updateComplete;
    await el.updateComplete;
    expect(el.shadowRoot!.activeElement === el.shadowRoot!.querySelector('[part="count"]')).to.be.true;
    expect(politeAnnouncements().slice(before)).to.deep.equal(['Approved', 'Denied']);
  });

  it('announces newly arriving pending requests, but not the initial queue or a status-only change', async () => {
    const first: ToolApprovalRequest = { id: 'call-1', toolName: 'web_search', args: { query: 'first' } };
    const el = await fixture<LyraApprovalQueue>(html`<lr-approval-queue .requests=${[first]}></lr-approval-queue>`);
    const before = politeAnnouncements().length;
    el.requests = [{ ...first, status: 'approved' }];
    await el.updateComplete;
    expect(politeAnnouncements().slice(before)).to.deep.equal([]);
    el.requests = [
      { ...first, status: 'approved' },
      { id: 'call-2', toolName: 'read_file', args: { path: 'a.md' } },
      { id: 'call-3', toolName: 'read_file', args: { path: 'b.md' } },
    ];
    await el.updateComplete;
    expect(politeAnnouncements().slice(before)).to.deep.equal(['Pending approvals: 2']);
  });

  it('lets a host finalize or revert a vetoed decision through the queue', async () => {
    const el = await fixture<LyraApprovalQueue>(html`<lr-approval-queue .requests=${requests}></lr-approval-queue>`);
    rowFor(el, 'call-1').click();
    await el.updateComplete;
    const dialog = el.shadowRoot!.querySelector('lr-tool-approval-dialog') as LyraToolApprovalDialog;
    await dialog.updateComplete;
    expect(el.pendingApproval).to.equal(null);
    el.revertPendingApproval();
    el.finalizePendingApproval();
    expect(dialog.open).to.be.true;

    el.addEventListener('lr-approval-decision-request', (event) => event.preventDefault());
    dialog.shadowRoot!.querySelector<HTMLElement>('[part="approve-button"]')!.click();
    await dialog.updateComplete;
    expect(el.pendingApproval).to.equal('approve');
    el.revertPendingApproval();
    await dialog.updateComplete;
    expect(el.pendingApproval).to.equal(null);
    expect(dialog.open).to.be.true;

    dialog.shadowRoot!.querySelector<HTMLElement>('[part="deny-button"]')!.click();
    await dialog.updateComplete;
    expect(el.pendingApproval).to.equal('deny');
    const closed = oneEvent(el, 'lr-approval-close');
    el.finalizePendingApproval();
    expect((await closed).detail).to.deep.equal({ invocationId: 'call-1', reason: 'deny' });
    await el.updateComplete;
    expect(el.open).to.be.false;
  });

  it('translates nested approve and deny requests into correlated queue decisions', async () => {
    const el = (await fixture(html`
      <lr-approval-queue selected-invocation-id="call-1" open .requests=${requests}></lr-approval-queue>
    `)) as LyraApprovalQueue;
    const dialog = el.shadowRoot!.querySelector('lr-tool-approval-dialog')!;

    const approved = oneEvent(el, 'lr-approval-decision-request');
    dialog.dispatchEvent(new CustomEvent('lr-approve-request', {
      bubbles: true,
      composed: true,
      cancelable: true,
      detail: { args: { query: 'confirmed' } },
    }));
    expect((await approved).detail).to.deep.equal({
      invocationId: 'call-1',
      approved: true,
      args: { query: 'confirmed' },
    });

    const denied = oneEvent(el, 'lr-approval-decision-request');
    dialog.dispatchEvent(new CustomEvent('lr-deny-request', {
      bubbles: true,
      composed: true,
      cancelable: true,
    }));
    expect((await denied).detail).to.deep.equal({
      invocationId: 'call-1',
      approved: false,
    });
  });

  it('propagates a canceled queue decision back to the nested dialog event', async () => {
    const el = (await fixture(html`
      <lr-approval-queue selected-invocation-id="call-1" open .requests=${requests}></lr-approval-queue>
    `)) as LyraApprovalQueue;
    const dialog = el.shadowRoot!.querySelector('lr-tool-approval-dialog')!;
    el.addEventListener('lr-approval-decision-request', (event) => event.preventDefault());

    const approve = new CustomEvent('lr-approve-request', {
      bubbles: true,
      composed: true,
      cancelable: true,
      detail: { args: requests[0]!.args },
    });
    dialog.dispatchEvent(approve);
    expect(approve.defaultPrevented).to.be.true;

    const deny = new CustomEvent('lr-deny-request', {
      bubbles: true,
      composed: true,
      cancelable: true,
    });
    dialog.dispatchEvent(deny);
    expect(deny.defaultPrevented).to.be.true;
  });

  it('keeps a resolved row decision badge at full strength and isolates caller text', async () => {
    const el = await fixture<LyraApprovalQueue>(html`<lr-approval-queue dir="rtl" .requests=${[
      { id: 'call-9', toolName: 'web_search', args: {}, status: 'approved' },
    ]}></lr-approval-queue>`);
    const row = el.shadowRoot!.querySelector<HTMLElement>('[part="request"]')!;
    expect(row.matches(':disabled')).to.equal(true);
    expect(getComputedStyle(row).opacity).to.equal('1');
    expect(Number(getComputedStyle(row.querySelector('[part="request-info"]')!).opacity)).to.be.lessThan(1);
    expect(getComputedStyle(row.querySelector('lr-badge')!).opacity).to.equal('1');
    expect(getComputedStyle(row.querySelector('[part="request-id"]')!).direction).to.equal('ltr');
    expect(row.querySelector('[part="tool-name"]')!.getAttribute('dir')).to.equal('auto');
  });

  it('contains the nested dialog decision-settled notification', async () => {
    const el = await fixture<LyraApprovalQueue>(html`
      <lr-approval-queue selected-invocation-id="call-1" open .requests=${requests}></lr-approval-queue>
    `);
    const dialog = el.shadowRoot!.querySelector('lr-tool-approval-dialog')!;
    let leaked = 0;
    el.addEventListener('lr-decision-settled', () => { leaked++; });
    document.addEventListener('lr-decision-settled', () => { leaked++; }, { once: true });
    dialog.dispatchEvent(new CustomEvent('lr-decision-settled', { bubbles: true, composed: true, detail: { decision: 'approved' } }));
    expect(leaked).to.equal(0);
    document.dispatchEvent(new CustomEvent('lr-decision-settled'));
  });

  it('preserves the selected identity for close when a decision listener removes the request synchronously', async () => {
    const el = await fixture<LyraApprovalQueue>(html`
      <lr-approval-queue selected-invocation-id="call-1" open .requests=${requests}></lr-approval-queue>
    `);
    const dialog = el.shadowRoot!.querySelector('lr-tool-approval-dialog')!;
    const closes: Array<{ invocationId: string; reason: string }> = [];
    el.addEventListener('lr-approval-close', (event) => {
      closes.push((event as CustomEvent<{ invocationId: string; reason: string }>).detail);
    });
    el.addEventListener('lr-approval-decision-request', () => {
      el.requests = [];
    });
    dialog.dispatchEvent(new CustomEvent('lr-approve-request', {
      bubbles: true,
      composed: true,
      cancelable: true,
      detail: { args: requests[0]!.args },
    }));
    dialog.dispatchEvent(new CustomEvent('lr-close', {
      bubbles: true,
      composed: true,
      detail: { reason: 'approve' },
    }));
    await el.updateComplete;
    expect(closes).to.deep.equal([{ invocationId: 'call-1', reason: 'approve' }]);
  });

  it('does not let a stale child close close a replacement selected during its decision event', async () => {
    const replacement: ToolApprovalRequest = {
      id: 'call-2',
      toolName: 'read_file',
      args: { path: 'replacement.md' },
    };
    const el = await fixture<LyraApprovalQueue>(html`
      <lr-approval-queue selected-invocation-id="call-1" open .requests=${requests}></lr-approval-queue>
    `);
    const dialog = el.shadowRoot!.querySelector('lr-tool-approval-dialog')!;
    el.addEventListener('lr-approval-decision-request', () => {
      el.requests = [replacement];
      el.selectedInvocationId = replacement.id;
      el.open = true;
    });

    dialog.dispatchEvent(new CustomEvent('lr-approve-request', {
      bubbles: true,
      composed: true,
      cancelable: true,
      detail: { args: requests[0]!.args },
    }));
    dialog.dispatchEvent(new CustomEvent('lr-close', {
      bubbles: true,
      composed: true,
      detail: { reason: 'approve' },
    }));
    await el.updateComplete;

    expect(el.selectedInvocationId).to.equal('call-2');
    expect(el.open).to.be.true;
    const replacementDialog = el.shadowRoot!.querySelector<LyraToolApprovalDialog>('lr-tool-approval-dialog')!;
    expect(replacementDialog.open).to.be.true;
    expect(replacementDialog.toolName).to.equal('read_file');
  });

  it('clears an invalidated selection before emitting one noncancelable close', async () => {
    const el = await fixture<LyraApprovalQueue>(html`
      <lr-approval-queue selected-invocation-id="call-1" open .requests=${requests}></lr-approval-queue>
    `);
    const closes: Array<{
      detail: { invocationId: string; reason: string };
      selectedInvocationId: string | null;
      open: boolean;
      cancelable: boolean;
      defaultPrevented: boolean;
    }> = [];
    el.addEventListener('lr-approval-close', (event) => {
      event.preventDefault();
      closes.push({
        detail: (event as CustomEvent<{ invocationId: string; reason: string }>).detail,
        selectedInvocationId: el.selectedInvocationId,
        open: el.open,
        cancelable: event.cancelable,
        defaultPrevented: event.defaultPrevented,
      });
    });
    el.requests = [];
    await el.updateComplete;
    expect(el.selectedInvocationId).to.equal(null);
    expect(el.open).to.be.false;
    expect(el.shadowRoot!.querySelector('lr-tool-approval-dialog') === null).to.be.true;
    expect(closes).to.deep.equal([{
      detail: { invocationId: 'call-1', reason: 'request-invalidated' },
      selectedInvocationId: null,
      open: false,
      cancelable: false,
      defaultPrevented: false,
    }]);

    el.requests = [];
    await el.updateComplete;
    expect(closes).to.have.lengthOf(1);
  });

  it('reports a resolved replacement for a previously pending selection even when already closed', async () => {
    const el = await fixture<LyraApprovalQueue>(html`
      <lr-approval-queue selected-invocation-id="call-1" .open=${false} .requests=${requests}></lr-approval-queue>
    `);
    const closes: Array<{ invocationId: string; reason: string }> = [];
    el.addEventListener('lr-approval-close', (event) => {
      closes.push((event as CustomEvent<{ invocationId: string; reason: string }>).detail);
    });

    el.requests = [{ ...requests[0]!, status: 'approved' }];
    await el.updateComplete;

    expect(el.selectedInvocationId).to.equal(null);
    expect(el.open).to.be.false;
    expect(closes).to.deep.equal([{ invocationId: 'call-1', reason: 'request-invalidated' }]);
  });

  it('does not add an invalidation close when an already-closed child closes in its request replacement turn', async () => {
    const el = await fixture<LyraApprovalQueue>(html`
      <lr-approval-queue selected-invocation-id="call-1" .open=${false} .requests=${requests}></lr-approval-queue>
    `);
    const dialog = el.shadowRoot!.querySelector('lr-tool-approval-dialog')!;
    const closes: Array<{ invocationId: string; reason: string }> = [];
    el.addEventListener('lr-approval-close', (event) => {
      const detail = (event as CustomEvent<{ invocationId: string; reason: string }>).detail;
      closes.push(detail);
      if (detail.reason === 'api') el.requests = [];
    });

    dialog.dispatchEvent(new CustomEvent('lr-close', {
      bubbles: true,
      composed: true,
      detail: { reason: 'api' },
    }));
    await el.updateComplete;

    expect(el.selectedInvocationId).to.equal(null);
    expect(el.open).to.be.false;
    expect(closes).to.deep.equal([{ invocationId: 'call-1', reason: 'api' }]);

    el.requests = requests;
    el.selectedInvocationId = 'call-1';
    await el.updateComplete;
    el.requests = [];
    await el.updateComplete;

    expect(closes).to.deep.equal([
      { invocationId: 'call-1', reason: 'api' },
      { invocationId: 'call-1', reason: 'request-invalidated' },
    ]);
  });

  it('keeps initial/direct invalid selections and no-op controlled updates silent', async () => {
    const el = document.createElement('lr-approval-queue') as LyraApprovalQueue;
    const closes: Array<{ invocationId: string; reason: string }> = [];
    el.selectedInvocationId = 'missing';
    el.open = true;
    el.requests = requests;
    el.addEventListener('lr-approval-close', (event) => {
      closes.push((event as CustomEvent<{ invocationId: string; reason: string }>).detail);
    });
    document.body.append(el);
    try {
      await el.updateComplete;
      expect(el.selectedInvocationId).to.equal(null);
      expect(el.open).to.be.false;
      expect(closes).to.have.lengthOf(0);

      el.selectedInvocationId = 'missing';
      el.open = true;
      await el.updateComplete;
      expect(el.selectedInvocationId).to.equal(null);
      expect(el.open).to.be.false;
      expect(closes).to.have.lengthOf(0);

      el.selectedInvocationId = 'call-1';
      el.open = true;
      await el.updateComplete;
      el.requests = [...requests];
      await el.updateComplete;
      expect(el.selectedInvocationId).to.equal('call-1');
      expect(el.open).to.be.true;
      expect(closes).to.have.lengthOf(0);

      el.open = false;
      await el.updateComplete;
      expect(closes).to.have.lengthOf(0);
    } finally {
      el.remove();
    }
  });

  it('keeps resolved requests visible but non-actionable', async () => {
    const resolved: ToolApprovalRequest[] = [
      { ...requests[0]!, status: 'approved' },
      { id: 'call-2', toolName: 'delete_file', args: {}, status: 'denied' },
    ];
    const el = await fixture<LyraApprovalQueue>(html`
      <lr-approval-queue selected-invocation-id="call-1" open .requests=${resolved}></lr-approval-queue>
    `);
    let selections = 0;
    el.addEventListener('lr-approval-select', () => selections += 1);
    const rows = [...el.shadowRoot!.querySelectorAll<HTMLButtonElement>('[part="request"]')];
    const row = rows[0]!;
    expect(row.disabled).to.be.true;
    expect(
      rows.map((candidate) => candidate.querySelector('lr-badge')?.textContent?.trim()),
    ).to.deep.equal(['Approved', 'Denied']);
    row.click();
    await el.updateComplete;
    expect(selections).to.equal(0);
    expect(el.selectedInvocationId).to.equal(null);
    expect(el.open).to.be.false;
  });

  it('fails a non-array runtime request collection closed', async () => {
    const el = await fixture<LyraApprovalQueue>(html`<lr-approval-queue></lr-approval-queue>`);
    el.requests = { 0: requests[0], length: 1 } as unknown as ToolApprovalRequest[];
    await el.updateComplete;

    expect(el.shadowRoot!.querySelectorAll('[part="request"]')).to.have.lengthOf(0);
    expect(el.shadowRoot!.querySelectorAll('[part="empty"]')).to.have.lengthOf(1);
  });

  it('paints the pressed row from --lr-approval-queue-row-active-bg', async () => {
    const el = await fixture<LyraApprovalQueue>(html`<lr-approval-queue data-lr-theme-scope style="--lr-transition-fast: 0s; --lr-approval-queue-row-active-bg: rgb(1, 2, 3)" .requests=${[{ id: 'call-1', toolName: 'pending_tool', args: {} }]}></lr-approval-queue>`);
    const target = el.shadowRoot!.querySelector<HTMLElement>('[part="request"]')!;
    try {
      await hoverUntilMatched(target, 'pressed target never reached hover');
      await sendMouse({ type: 'down' });
      await waitUntil(() => getComputedStyle(target).backgroundColor === 'rgb(1, 2, 3)', 'the active token never painted');
    } finally {
      await resetMouse();
    }
  });

  it('paints and de-affords a resolved row while a pending sibling keeps its hover and press feedback', async () => {
    const mixed: ToolApprovalRequest[] = [
      { id: 'call-1', toolName: 'pending_tool', args: {} },
      { id: 'call-2', toolName: 'approved_tool', args: {}, status: 'approved' },
    ];
    // --lr-transition-fast is zeroed because [part='request'] eases background-color: the resolved
    // row's "must not move" reads below would otherwise sample the resting colour mid-transition
    // and report a row that DOES light up as inert.
    const el = await fixture<LyraApprovalQueue>(html`
      <lr-approval-queue data-lr-theme-scope style="--lr-transition-fast: 0s" .requests=${mixed}></lr-approval-queue>
    `);
    await el.updateComplete;
    const buttons = [...el.shadowRoot!.querySelectorAll<HTMLButtonElement>('[part="request"]')];
    const pending = buttons[0];
    const resolved = buttons[1];
    if (!pending || !resolved) throw new Error('Expected one pending and one resolved approval row.');
    // The IDL flag was already true while the row looked and felt exactly like a pending one, so
    // everything below asserts the rendered result instead.
    expect(pending.disabled).to.be.false;
    expect(resolved.disabled).to.be.true;

    expect(getComputedStyle(pending).cursor).to.equal('pointer');
    expect(getComputedStyle(resolved).cursor).to.equal('not-allowed');
    expect(Number(getComputedStyle(pending).opacity)).to.equal(1);
    expect(Number(getComputedStyle(resolved.querySelector('[part="request-info"]')!).opacity), 'the request description recedes').to.be.lessThan(1);
    expect(getComputedStyle(resolved.querySelector('lr-badge')!).opacity, 'the decision badge stays at full strength').to.equal('1');

    const pendingResting = getComputedStyle(pending).backgroundColor;
    const resolvedResting = getComputedStyle(resolved).backgroundColor;
    try {
      // The RESOLVED row is probed first, and both rows are landed with hoverUntilMatched(). Two
      // separate races made the original order prove nothing about the resolved row: a bare `move`
      // to a rect measured earlier resolves when the synthesized command completes -- not when the
      // browser has processed the resulting pointer event, and not necessarily over the row after a
      // late layout settle -- and, worse, pressing the pending row first OPENS the approval dialog,
      // whose overlay then covers the whole viewport at z-index 1000. Every "the resolved row did
      // not react" read was therefore taken with the pointer parked on that overlay, which is
      // vacuously true however the row behaves -- with the pending row pressed first, the resolved
      // row never reports :hover at all.
      await hoverUntilMatched(resolved, 'a resolved row never took the pointer hover state');
      // A resolved row must not react, so these two reads cannot poll for a change -- an
      // unprocessed pointer event and a correctly inert row look identical. settlePointer() gives
      // the browser two frames to apply whatever it was going to apply first.
      await settlePointer();
      expect(
        getComputedStyle(resolved).backgroundColor,
        'a resolved row must not light up under the pointer',
      ).to.equal(resolvedResting);
      await sendMouse({ type: 'down' });
      await settlePointer();
      expect(
        getComputedStyle(resolved).backgroundColor,
        'a resolved row must not react to a press either',
      ).to.equal(resolvedResting);
      await sendMouse({ type: 'up' });

      await hoverUntilMatched(pending, 'a pending row never took the pointer hover state');
      await waitUntil(
        () => getComputedStyle(pending).backgroundColor !== pendingResting,
        'a pending row must still light up under the pointer',
      );
      expect(
        getComputedStyle(resolved).backgroundColor,
        'the resolved row must stay at rest while its pending sibling lights up',
      ).to.equal(resolvedResting);
      const pendingHover = getComputedStyle(pending).backgroundColor;
      await sendMouse({ type: 'down' });
      await waitUntil(
        () => getComputedStyle(pending).backgroundColor !== pendingHover,
        'a pending row must still darken under a press',
      );
      await sendMouse({ type: 'up' });
    } finally {
      await resetMouse();
    }
  });

  it('omits requests with empty or blank identities before counts, selection, and rendering', async () => {
    const emptyIdRequest: ToolApprovalRequest = { id: '', toolName: 'empty_id_tool', args: {} };
    const blankIdRequest: ToolApprovalRequest = { id: '   ', toolName: 'blank_id_tool', args: {} };
    const el = await fixture<LyraApprovalQueue>(html`
      <lr-approval-queue .requests=${[emptyIdRequest, blankIdRequest]}></lr-approval-queue>
    `);
    expect(el.selectedInvocationId).to.equal(null);
    expect(el.shadowRoot!.querySelectorAll('[part="request"]')).to.have.length(0);
    expect(el.shadowRoot!.querySelector('[part="empty"]')).to.exist;
    expect(Boolean(el.shadowRoot!.querySelector('lr-tool-approval-dialog'))).to.equal(false);
  });

  it('keeps a non-empty host name on the host and preserves explicit-empty section semantics', async () => {
    const el = (await fixture(html`
      <lr-approval-queue aria-label="Author approvals" label="Visible approvals"></lr-approval-queue>
    `)) as LyraApprovalQueue;
    expect(el.getAttribute('aria-label')).to.equal('Author approvals');
    expect(el.shadowRoot!.querySelector('section')!.hasAttribute('aria-label')).to.equal(false);

    el.setAttribute('aria-label', '');
    await el.updateComplete;
    expect(el.shadowRoot!.querySelector('section')!.getAttribute('aria-label')).to.equal('');
  });

  it('distinguishes an omitted label from an explicit empty override on the heading', async () => {
    const omitted = (await fixture(html`<lr-approval-queue></lr-approval-queue>`)) as LyraApprovalQueue;
    expect(omitted.shadowRoot!.querySelector('[part="heading"]')!.textContent).to.equal('Tool approval queue');

    const explicitEmpty = (await fixture(html`<lr-approval-queue label=""></lr-approval-queue>`)) as LyraApprovalQueue;
    expect(explicitEmpty.shadowRoot!.querySelector('[part="heading"]')!.textContent).to.equal('');

    const explicitOverride = (await fixture(
      html`<lr-approval-queue label="Custom heading"></lr-approval-queue>`
    )) as LyraApprovalQueue;
    expect(explicitOverride.shadowRoot!.querySelector('[part="heading"]')!.textContent).to.equal('Custom heading');
  });

  it('renders a strings override in the DOM', async () => {
    const el = (await fixture(html`
      <lr-approval-queue .strings=${{ approvalQueueEmpty: 'Nothing requires review' }}></lr-approval-queue>
    `)) as LyraApprovalQueue;
    expect(el.shadowRoot!.querySelector('[part="empty"]')!.textContent).to.equal('Nothing requires review');
  });

  it('formats the pending count for the effective locale inside a localized label', async () => {
    const count = 12;
    const pendingRequests: ToolApprovalRequest[] = Array.from({ length: count }, (_, index) => ({
      id: `call-${index}`,
      toolName: 'web_search',
      args: {},
    }));
    const el = (await fixture(html`
      <lr-approval-queue
        lang="ar-EG"
        .requests=${pendingRequests}
        .strings=${{ approvalQueuePendingCount: 'Pending: {count}' }}
      ></lr-approval-queue>
    `)) as LyraApprovalQueue;
    expect(el.shadowRoot!.querySelector('[part="count"]')!.textContent!.trim()).to.equal(
      `Pending: ${new Intl.NumberFormat('ar-EG').format(count)}`,
    );
  });

  it('marks the selected request row with aria-current, not just data-selected', async () => {
    const el = (await fixture(html`
      <lr-approval-queue selected-invocation-id="call-1" .requests=${requests}></lr-approval-queue>
    `)) as LyraApprovalQueue;
    const request = el.shadowRoot!.querySelector('[part="request"]') as HTMLElement;
    expect(request.getAttribute('aria-current')).to.equal('true');

    const unselected = (await fixture(html`<lr-approval-queue .requests=${requests}></lr-approval-queue>`)) as LyraApprovalQueue;
    const unselectedRequest = unselected.shadowRoot!.querySelector('[part="request"]') as HTMLElement;
    expect(unselectedRequest.getAttribute('aria-current')).to.equal('false');
  });

  it('allows the selected request border to be rethemed independently', async () => {
    const el = (await fixture(html`
      <lr-approval-queue
        style="--lr-approval-queue-selected-border-color: rgb(1, 2, 3)"
        selected-invocation-id="call-1"
        .requests=${requests}
      ></lr-approval-queue>
    `)) as LyraApprovalQueue;
    const selected = el.shadowRoot!.querySelector('[part="request"][data-selected="true"]') as HTMLElement;
    expect(getComputedStyle(selected).borderTopColor).to.equal('rgb(1, 2, 3)');
  });

  it('contains long queue labels, tool names, and request ids at 320px', async () => {
    const token = 'unbroken'.repeat(80);
    const wrapper = (await fixture(html`
      <div style="inline-size: 320px; max-inline-size: 320px;">
        <lr-approval-queue
          label=${token}
          .requests=${[{ id: token, toolName: token, args: {} }]}
        ></lr-approval-queue>
      </div>
    `)) as HTMLElement;
    const el = wrapper.querySelector('lr-approval-queue') as LyraApprovalQueue;
    await el.updateComplete;
    const base = el.shadowRoot!.querySelector('[part="base"]') as HTMLElement;
    const heading = el.shadowRoot!.querySelector('[part="heading"]') as HTMLElement;
    const request = el.shadowRoot!.querySelector('[part="request"]') as HTMLElement;
    const toolName = el.shadowRoot!.querySelector('[part="tool-name"]') as HTMLElement;
    const requestId = el.shadowRoot!.querySelector('[part="request-id"]') as HTMLElement;
    expect(base.scrollWidth).to.be.at.most(Math.ceil(base.getBoundingClientRect().width) + 1);
    expect(heading.scrollWidth).to.be.at.most(Math.ceil(heading.getBoundingClientRect().width) + 1);
    expect(request.scrollWidth).to.be.at.most(Math.ceil(request.getBoundingClientRect().width) + 1);
    expect(toolName.scrollWidth).to.be.at.most(Math.ceil(toolName.getBoundingClientRect().width) + 1);
    expect(requestId.scrollWidth).to.be.at.most(Math.ceil(requestId.getBoundingClientRect().width) + 1);
  });
});

it('normalizes duplicate request ids first-wins before selection and dialog lookup', async () => {
  const el = await fixture<LyraApprovalQueue>(html`
    <lr-approval-queue .requests=${[
      { id: 'same', toolName: 'first_tool', args: { first: true } },
      { id: 'same', toolName: 'later_tool', args: { later: true } },
    ]}></lr-approval-queue>
  `);
  const rows = el.shadowRoot!.querySelectorAll('[part="request"]');
  expect(rows).to.have.length(1);
  expect(rows[0]!.textContent).to.contain('first_tool');
  expect(rows[0]!.textContent).not.to.contain('later_tool');
});

it('describes each resolved request with its own status when caller IDs contain whitespace', async () => {
  const el = await fixture<LyraApprovalQueue>(html`
    <lr-approval-queue .requests=${[
      { id: 'call Alpha', toolName: 'web_search', args: {}, status: 'approved' },
      { id: 'call', toolName: 'read_file', args: {}, status: 'denied' },
    ]}></lr-approval-queue>
  `);
  const rows = el.shadowRoot!.querySelectorAll('[part="request"]');
  const descriptions = [...rows].map(row => {
    const id = row.getAttribute('aria-describedby')!;
    expect(id).to.match(/^\S+$/);
    return el.shadowRoot!.getElementById(id)?.textContent;
  });
  expect(descriptions).to.deep.equal(['Approved', 'Denied']);
});

it('caps rendered request rows at the render ceiling and shows a localized limit notice', async () => {
  const many: ToolApprovalRequest[] = Array.from({ length: 600 }, (_, index) => ({
    id: `call-${index}`,
    toolName: 'web_search',
    args: { query: `q${index}` },
  }));
  const el = (await fixture(html`<lr-approval-queue .requests=${many}></lr-approval-queue>`)) as LyraApprovalQueue;
  const rows = el.shadowRoot!.querySelectorAll('[part="request"]');
  expect(rows).to.have.lengthOf(500);
  expect(el.shadowRoot!.querySelector('[part="limit"]')?.textContent).to.equal(
    'Only the first 500 requests are shown.',
  );
  // The pending count in the heading row still counts every request, not just the rendered subset.
  expect(el.shadowRoot!.querySelector('[part="count"]')?.textContent).to.equal('Pending approvals: 600');
});

it('renders no limit notice when requests stays within the render ceiling', async () => {
  const el = (await fixture(html`<lr-approval-queue .requests=${requests}></lr-approval-queue>`)) as LyraApprovalQueue;
  expect((el.shadowRoot!.querySelector('[part="limit"]')) == null).to.be.true;
});

it('forwards strings overrides to the nested approval dialog', async () => {
  const el = await fixture<LyraApprovalQueue>(html`
    <lr-approval-queue
      .requests=${requests}
      .strings=${{
        approve: 'Allow',
        deny: 'Block',
        toolApprovalHeading: 'Run {tool}?',
      }}
    ></lr-approval-queue>
  `);
  rowFor(el, 'call-1').click();
  await el.updateComplete;
  const dialog = el.shadowRoot!.querySelector<LyraToolApprovalDialog>('lr-tool-approval-dialog')!;
  await dialog.updateComplete;
  expect(dialog.shadowRoot!.querySelector('[part="header"]')!.textContent!.trim()).to.equal('Run web_search?');
  expect(dialog.shadowRoot!.querySelector('[part="approve-button"]')!.textContent!.trim()).to.equal('Allow');
  expect(dialog.shadowRoot!.querySelector('[part="deny-button"]')!.textContent!.trim()).to.equal('Block');
});

it('contains lr-close-request from the nested approval dialog while still translating its close', async () => {
  const el = await fixture<LyraApprovalQueue>(html`<lr-approval-queue .requests=${requests}></lr-approval-queue>`);
  rowFor(el, 'call-1').click();
  await el.updateComplete;
  const dialog = el.shadowRoot!.querySelector<LyraToolApprovalDialog>('lr-tool-approval-dialog')!;
  await dialog.updateComplete;

  let leaked = 0;
  const onRequestClose = (): void => { leaked += 1; };
  el.addEventListener('lr-close-request', onRequestClose);
  document.addEventListener('lr-close-request', onRequestClose);
  try {
    const closed = oneEvent(el, 'lr-approval-close');
    document.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', bubbles: true, cancelable: true }));
    expect((await closed).detail).to.deep.equal({ invocationId: 'call-1', reason: 'escape' });
    await el.updateComplete;
    expect(el.open).to.equal(false);
    expect(leaked).to.equal(0);
  } finally {
    el.removeEventListener('lr-close-request', onRequestClose);
    document.removeEventListener('lr-close-request', onRequestClose);
  }
});

it('clears tracked decision announcements after reverting or canceling a pending approval', async () => {
  const el = await fixture<LyraApprovalQueue>(html`<lr-approval-queue .requests=${requests}></lr-approval-queue>`);
  rowFor(el, 'call-1').click();
  await el.updateComplete;
  let dialog = el.shadowRoot!.querySelector<LyraToolApprovalDialog>('lr-tool-approval-dialog')!;
  await dialog.updateComplete;

  el.addEventListener('lr-approval-decision-request', (event) => event.preventDefault(), { once: true });
  dialog.shadowRoot!.querySelector<HTMLElement>('[part="approve-button"]')!.click();
  await dialog.updateComplete;
  expect(el.pendingApproval).to.equal('approve');

  el.revertPendingApproval();
  await dialog.updateComplete;
  const afterRevert = politeAnnouncements().length;
  el.requests = [{ ...requests[0]!, status: 'approved' }];
  await el.updateComplete;
  expect(politeAnnouncements().slice(afterRevert)).to.deep.equal([]);

  const second: ToolApprovalRequest = { id: 'call-2', toolName: 'read_file', args: { path: 'a.md' } };
  el.requests = [second];
  await el.updateComplete;
  rowFor(el, 'call-2').click();
  await el.updateComplete;
  dialog = el.shadowRoot!.querySelector<LyraToolApprovalDialog>('lr-tool-approval-dialog')!;
  await dialog.updateComplete;

  el.addEventListener('lr-approval-decision-request', (event) => event.preventDefault(), { once: true });
  dialog.shadowRoot!.querySelector<HTMLElement>('[part="deny-button"]')!.click();
  await dialog.updateComplete;
  dialog.close('api');
  await el.updateComplete;

  const afterCancel = politeAnnouncements().length;
  el.requests = [{ ...second, status: 'denied' }];
  await el.updateComplete;
  expect(politeAnnouncements().slice(afterCancel)).to.deep.equal([]);
});

it('keeps repaired focus on the next pending row after invalidation unmounts an open dialog', async () => {
  const twoRequests: ToolApprovalRequest[] = [
    { id: 'call-1', toolName: 'web_search', args: { query: 'first' } },
    { id: 'call-2', toolName: 'read_file', args: { path: 'second.md' } },
  ];
  const wrapper = await fixture<HTMLElement>(html`
    <div>
      <button type="button" id="outside">Outside</button>
      <lr-approval-queue .requests=${twoRequests}></lr-approval-queue>
    </div>
  `);
  const outside = wrapper.querySelector<HTMLButtonElement>('#outside')!;
  const el = wrapper.querySelector<LyraApprovalQueue>('lr-approval-queue')!;
  outside.focus();
  el.selectedInvocationId = 'call-1';
  el.open = true;
  await el.updateComplete;
  const dialog = el.shadowRoot!.querySelector<LyraToolApprovalDialog>('lr-tool-approval-dialog')!;
  await dialog.updateComplete;
  expect(el.shadowRoot!.activeElement === dialog).to.equal(true);

  el.requests = [twoRequests[1]!];
  await el.updateComplete;
  await Promise.resolve();
  await Promise.resolve();
  expect(el.shadowRoot!.activeElement === rowFor(el, 'call-2')).to.equal(true);
});

describe('outcome announcements of a held decision', () => {
  /** Opens `id`'s review and presses Approve, leaving the request pending. */
  async function approve(el: LyraApprovalQueue, id: string): Promise<LyraToolApprovalDialog> {
    rowFor(el, id).click();
    await el.updateComplete;
    const dialog = el.shadowRoot!.querySelector<LyraToolApprovalDialog>('lr-tool-approval-dialog')!;
    await dialog.updateComplete;
    dialog.shadowRoot!.querySelector<HTMLElement>('[part="approve-button"]')!.click();
    await dialog.updateComplete;
    return dialog;
  }

  async function resolveExternally(el: LyraApprovalQueue): Promise<string[]> {
    const before = politeAnnouncements().length;
    el.requests = [{ ...requests[0]!, status: 'approved' }];
    await el.updateComplete;
    return politeAnnouncements().slice(before);
  }

  it('stays silent after the deferred decision was rejected', async () => {
    const el = await fixture<LyraApprovalQueue>(html`<lr-approval-queue .requests=${requests}></lr-approval-queue>`);
    let reject!: (reason: Error) => void;
    el.addEventListener('lr-approval-decision-request', (event) => {
      event.detail.waitUntil!(new Promise((_resolve, fail) => { reject = fail; }));
    }, { once: true });
    await approve(el, 'call-1');
    expect(el.pendingApproval).to.equal('approve');
    reject(new Error('save failed'));
    await waitUntil(() => el.pendingApproval === null, 'the rejected decision bounces back');
    expect(el.open).to.equal(true);
    expect(await resolveExternally(el)).to.deep.equal([]);
  });

  for (const [name, abandon] of [
    ['closes', (el: LyraApprovalQueue): void => { el.open = false; }],
    ['deselects', (el: LyraApprovalQueue): void => { el.selectedInvocationId = null; }],
  ] as const) {
    it(`stays silent once the host ${name} the held review`, async () => {
      const el = await fixture<LyraApprovalQueue>(html`<lr-approval-queue .requests=${requests}></lr-approval-queue>`);
      el.addEventListener('lr-approval-decision-request', (event) => event.preventDefault(), { once: true });
      await approve(el, 'call-1');
      expect(el.pendingApproval).to.equal('approve');
      abandon(el);
      await el.updateComplete;
      expect(await resolveExternally(el)).to.deep.equal([]);
    });
  }

  it('announces once when the host resolves and closes a held decision together', async () => {
    const el = await fixture<LyraApprovalQueue>(html`<lr-approval-queue .requests=${requests}></lr-approval-queue>`);
    el.addEventListener('lr-approval-decision-request', (event) => event.preventDefault(), { once: true });
    await approve(el, 'call-1');
    el.open = false;
    expect(await resolveExternally(el)).to.deep.equal(['Approved']);
    expect(await resolveExternally(el)).to.deep.equal([]);
  });

  for (const order of ['before', 'after'] as const) {
    it(`announces once when the request resolves ${order} its deferred decision settles`, async () => {
      const el = await fixture<LyraApprovalQueue>(html`<lr-approval-queue .requests=${requests}></lr-approval-queue>`);
      let settle!: () => void;
      el.addEventListener('lr-approval-decision-request', (event) => {
        event.detail.waitUntil!(new Promise<void>((resolve) => { settle = resolve; }));
      }, { once: true });
      const dialog = await approve(el, 'call-1');
      const spoken: string[] = [];
      if (order === 'before') spoken.push(...await resolveExternally(el));
      settle();
      await waitUntil(() => !dialog.open, 'the settled decision closes the dialog');
      await el.updateComplete;
      spoken.push(...await resolveExternally(el), ...await resolveExternally(el));
      expect(spoken).to.deep.equal(['Approved']);
    });
  }
});

it('names the shown requests, not an empty queue, when the collection limits left requests out', async () => {
  expectDevWarning(collectionTruncationWarningKey('lr-approval-queue', 'requests'));
  const huge: ToolApprovalRequest = { id: 'huge', toolName: 'import', args: { ids: Array.from({ length: 60_000 }, (_, id) => id) } };
  const el = await fixture<LyraApprovalQueue>(html`<lr-approval-queue lang="en" .requests=${[...requests, huge]}></lr-approval-queue>`);
  const text = (name: string): string | undefined => el.shadowRoot!.querySelector(`[part="${name}"]`)?.textContent ?? undefined;
  expect([text('limit'), text('count')]).to.deep.equal(['Only the first 1 requests are shown.', 'Pending approvals: 1']);
  el.requests = [huge];
  await el.updateComplete;
  expect([text('limit'), text('count'), text('empty')]).to.deep.equal(['Only the first 0 requests are shown.', '', undefined]);
  expect(politeAnnouncements()).to.include('Only the first 0 requests are shown.');
  el.requests = [];
  await el.updateComplete;
  expect([text('limit'), text('count')]).to.deep.equal([undefined, 'Pending approvals: 0']);
  expect(text('empty')).to.be.a('string');
});
