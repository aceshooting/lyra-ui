import { expect, fixture, html } from '@open-wc/testing';
import { focusByKeyboard } from '../../../../test/wtr-focus.js';
import { sinkTexts } from '../../../../test/announcements.js';
import '../../lr-approval-queue.js';
import type { LyraApprovalQueue, ToolApprovalRequest } from './approval-queue.class.js';
import type { LyraToolApprovalDialog } from '../tool-approval-dialog/tool-approval-dialog.class.js';

const request = (type: 'lr-approve-request' | 'lr-deny-request', args?: unknown) =>
  new CustomEvent(type, { bubbles: true, composed: true, cancelable: true, detail: type === 'lr-approve-request' ? { args } : null });

it('emits one decision when a decision listener re-enters the nested dialog', async () => {
  const requests: ToolApprovalRequest[] = [{ id: 'call-1', toolName: 'web_search', args: { query: 'Lyra' } }];
  const el = await fixture<LyraApprovalQueue>(html`<lr-approval-queue selected-invocation-id="call-1" open .requests=${requests}></lr-approval-queue>`);
  const dialog = el.shadowRoot!.querySelector('lr-tool-approval-dialog')!;
  const decisions: { approved: boolean }[] = [];
  el.addEventListener('lr-approval-decision-request', (event) => {
    decisions.push((event as CustomEvent<{ approved: boolean }>).detail);
    dialog.dispatchEvent(request('lr-deny-request'));
    dialog.dispatchEvent(request('lr-approve-request', { query: 'again' }));
  });
  dialog.dispatchEvent(request('lr-approve-request', { query: 'Lyra' }));
  dialog.dispatchEvent(request('lr-deny-request'));
  expect(decisions.map((detail) => detail.approved)).to.deep.equal([true, false]);
});

it('does not decide or open a request that is no longer pending', async () => {
  const requests: ToolApprovalRequest[] = [{ id: 'done', toolName: 'read_file', args: {}, status: 'approved' }];
  const el = await fixture<LyraApprovalQueue>(html`<lr-approval-queue .requests=${requests}></lr-approval-queue>`);
  const selections: Event[] = [];
  el.addEventListener('lr-approval-select', (event) => selections.push(event));
  el.shadowRoot!.querySelector<HTMLButtonElement>('[part="request"]')!.click();
  await el.updateComplete;
  expect(selections.length).to.equal(0);
  expect(el.open).to.equal(false);
});

it('hands arguments that cannot be serialized to the dialog unchanged', async () => {
  const args = { budget: 10n };
  const requests: ToolApprovalRequest[] = [{ id: 'call-big', toolName: 'spend', args }];
  const el = await fixture<LyraApprovalQueue>(html`<lr-approval-queue selected-invocation-id="call-big" open .requests=${requests}></lr-approval-queue>`);
  const dialog = el.shadowRoot!.querySelector<LyraToolApprovalDialog>('lr-tool-approval-dialog')!;
  expect((dialog.args as { budget: bigint }).budget).to.equal(10n);
  el.requestUpdate();
  await el.updateComplete;
  expect((dialog.args as { budget: bigint }).budget).to.equal(10n);
});

for (const action of ['approve', 'deny']) {
  it(`rejects the rendered ${action} control as soon as the host resolves the selected request`, async () => {
    const call = { id: 'call', toolName: 'read', args: {} };
    const queue = await fixture<LyraApprovalQueue>(html`<lr-approval-queue selected-invocation-id="call" open .requests=${[call]}></lr-approval-queue>`);
    const dialog = queue.shadowRoot!.querySelector<LyraToolApprovalDialog>('lr-tool-approval-dialog')!;
    await dialog.updateComplete;
    const decisions: boolean[] = [], closes: string[] = [];
    queue.addEventListener('lr-approval-decision-request', event => { decisions.push(event.detail.approved); });
    queue.addEventListener('lr-approval-close', event => { closes.push(event.detail.reason); });
    queue.requests = [{ ...call, status: 'denied' }];
    dialog.shadowRoot!.querySelector<HTMLElement>(`[part="${action}-button"]`)!.click();
    await queue.updateComplete;
    expect(decisions).to.deep.equal([]);
    expect(closes).to.deep.equal(['request-invalidated']);
  });
}

it('rejects selection through a retired row before the host update renders', async () => {
  const call = { id: 'call', toolName: 'read', args: {} };
  const queue = await fixture<LyraApprovalQueue>(html`<lr-approval-queue .requests=${[call]}></lr-approval-queue>`);
  let selections = 0;
  queue.addEventListener('lr-approval-select', () => { selections++; });
  queue.requests = [{ ...call, status: 'denied' }];
  queue.shadowRoot!.querySelector<HTMLButtonElement>('[part="request"]')!.click();
  expect(selections).to.equal(0);
  expect(queue.selectedInvocationId).to.equal(null);
});

it('handles an unrecognized runtime status consistently as disabled, neutral, and non-pending', async () => {
  const queue = await fixture<LyraApprovalQueue>(html`<lr-approval-queue
    .requests=${[{ id: 'odd', toolName: 'run_cmd', args: {}, status: 'expired' as 'pending' }]}
  ></lr-approval-queue>`);
  const row = queue.shadowRoot!.querySelector<HTMLButtonElement>('[part="request"]')!;
  const badge = row.querySelector<HTMLElement & { variant: string }>('lr-badge')!;
  expect(row.disabled).to.equal(true);
  expect(badge.variant).to.equal('neutral');
  expect(badge.textContent?.trim()).to.equal('Unknown');
  expect(queue.shadowRoot!.querySelector('[part="count"]')!.textContent).to.equal('Pending approvals: 0');
  let selections = 0;
  queue.addEventListener('lr-approval-select', () => { selections++; });
  row.click();
  expect(selections).to.equal(0);
});

it('moves focus to the adjacent row at the removed index instead of jumping to row zero', async () => {
  const calls: ToolApprovalRequest[] = [
    { id: 'c0', toolName: 't0', args: {} },
    { id: 'c1', toolName: 't1', args: {} },
    { id: 'c2', toolName: 't2', args: {} },
    { id: 'c3', toolName: 't3', args: {} },
  ];
  const queue = await fixture<LyraApprovalQueue>(html`<lr-approval-queue .requests=${calls}></lr-approval-queue>`);
  const row = (id: string) => queue.shadowRoot!.querySelector<HTMLButtonElement>(`[data-request-id="${id}"]`)!;
  await focusByKeyboard(row('c2'));
  queue.requests = [calls[0]!, calls[1]!, calls[3]!];
  await queue.updateComplete;
  expect(queue.shadowRoot!.activeElement === row('c3')).to.equal(true);

  queue.requests = [calls[0]!, calls[1]!];
  await queue.updateComplete;
  expect(queue.shadowRoot!.activeElement === row('c1')).to.equal(true);
});

it('retargets arrival announcements to the adopted document and clears cached dialogArgs on disconnect', async () => {
  const queue = await fixture<LyraApprovalQueue>(html`<lr-approval-queue
    selected-invocation-id="c1" open
    .requests=${[{ id: 'c1', toolName: 't1', args: { k: 1 } }]}
  ></lr-approval-queue>`);
  const frame = await fixture<HTMLIFrameElement>(html`<iframe></iframe>`);
  const owner = frame.contentDocument!;
  try {
    owner.body.append(owner.adoptNode(queue));
    await queue.updateComplete;
    queue.requests = [
      { id: 'c1', toolName: 't1', args: { k: 1 } },
      { id: 'c2', toolName: 't2', args: { k: 2 } },
    ];
    await queue.updateComplete;
    expect(sinkTexts('polite', owner)).to.deep.equal(['Pending approvals: 2']);
    expect(sinkTexts()).to.deep.equal([]);
  } finally {
    document.adoptNode(queue);
    queue.remove();
  }
});

it('selects the plural form of an own pending count text by the number, rendered and announced', async () => {
  const strings = { approvalQueuePendingCount: { one: '{count} open request', other: '{count} open requests' } };
  const call = (id: string): ToolApprovalRequest => ({ id, toolName: id, args: {} });
  const queue = await fixture<LyraApprovalQueue>(html`<lr-approval-queue .strings=${strings} .requests=${[]}></lr-approval-queue>`);
  const count = () => queue.shadowRoot!.querySelector('[part="count"]')!.textContent;
  expect(count()).to.equal('0 open requests');
  const announced = sinkTexts().length;
  queue.requests = [call('a')];
  await queue.updateComplete;
  expect(count()).to.equal('1 open request');
  expect(sinkTexts().slice(announced)).to.deep.equal(['1 open request']);
  queue.requests = [call('a'), call('b')];
  await queue.updateComplete;
  expect(count()).to.equal('2 open requests');
});
