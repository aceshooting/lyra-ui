import { expect, fixture, html, nextFrame } from '@open-wc/testing';
import '../lr-confirm-bar.js';
import '../lr-tool-approval-dialog.js';
import '../lr-tool-timeline.js';
import '../lr-agent-question.js';
import '../lr-compare-panel.js';
import '../lr-permission-grant.js';
import '../lr-browser-frame.js';
import type { LyraConfirmBar } from '../lr-confirm-bar.js';
import type { LyraToolApprovalDialog } from '../lr-tool-approval-dialog.js';
import type { LyraToolTimeline } from '../lr-tool-timeline.js';
import type { LyraAgentQuestion } from '../lr-agent-question.js';

type Approval = LyraConfirmBar | LyraToolApprovalDialog;
const detailOf = (event: Event) => (event as CustomEvent<{ waitUntil(promise: Promise<unknown>): void }>).detail;
const button = (el: Element, part: string): HTMLElement => el.shadowRoot!.querySelector<HTMLElement>(`[part="${part}"]`)!;
const focusedPart = (el: Element): string | null => el.shadowRoot!.activeElement?.getAttribute('part') ?? null;

const mounts: readonly [string, () => Promise<Approval>, (el: Approval) => boolean][] = [
  ['lr-confirm-bar', () => fixture<LyraConfirmBar>(html`<lr-confirm-bar tool-name="read" .args=${{ path: 'a' }}></lr-confirm-bar>`),
    (el) => (el as LyraConfirmBar).decision === null],
  ['lr-tool-approval-dialog', () => fixture<LyraToolApprovalDialog>(
    html`<lr-tool-approval-dialog open tool-name="read" .args=${{ path: 'a' }}></lr-tool-approval-dialog>`),
    (el) => (el as LyraToolApprovalDialog).open],
];

for (const [name, mount, undecided] of mounts) {
  describe(`${name} and a replaced proposal`, () => {
    const swaps: readonly [string, (el: Approval) => void][] = [
      ['tool name', (el) => { el.toolName = 'delete'; }],
      ['arguments', (el) => { el.args = { path: 'b' }; }],
    ];
    for (const [what, swap] of swaps) {
      it(`takes no answer for another ${what} until it is on screen`, async () => {
        const el = await mount();
        await el.updateComplete;
        const requests: string[] = [];
        el.addEventListener('lr-approve-request', () => requests.push('approve'));
        el.addEventListener('lr-deny-request', () => requests.push('deny'));
        const approve = button(el, 'approve-button');
        const deny = button(el, 'deny-button');
        swap(el);
        approve.click();
        deny.click();
        expect(requests).to.deep.equal([]);
        await el.updateComplete;
        expect(button(el, 'approve-button') === approve, 'the question starts over with new buttons').to.equal(false);
        button(el, 'approve-button').click();
        expect(requests).to.deep.equal(['approve']);
        expect(undecided(el)).to.equal(false);
      });
    }

    it('keeps the buttons and accepts an answer for equal arguments in a new object', async () => {
      const el = await mount();
      await el.updateComplete;
      const approve = button(el, 'approve-button');
      el.args = { path: 'a' };
      await el.updateComplete;
      expect(button(el, 'approve-button') === approve).to.equal(true);
      el.args = { path: 'a' };
      approve.click();
      expect(undecided(el)).to.equal(false);
    });

    it('leaves a proposal undecided that a request listener put in place', async () => {
      for (const defer of [false, true]) {
        const el = await mount();
        await el.updateComplete;
        el.addEventListener('lr-approve-request', (event) => {
          if (defer) detailOf(event).waitUntil(Promise.resolve());
          el.args = { path: 'b' };
        }, { once: true });
        button(el, 'approve-button').click();
        await nextFrame();
        await el.updateComplete;
        expect([undecided(el), el.pendingAction], `deferred: ${defer}`).to.deep.equal([true, null]);
      }
    });

    it('drops a deferral that settles after the proposal changed', async () => {
      const el = await mount();
      await el.updateComplete;
      let settle!: () => void;
      el.addEventListener('lr-approve-request', (event) => detailOf(event).waitUntil(new Promise<void>((resolve) => { settle = resolve; })));
      button(el, 'approve-button').click();
      expect(el.pendingAction).to.equal('approve');
      settle();
      el.args = { path: 'b' };
      await nextFrame();
      await el.updateComplete;
      expect([undecided(el), el.pendingAction]).to.deep.equal([true, null]);
    });

    it('moves focus from the old Approve to the new Deny', async () => {
      const el = await mount();
      await el.updateComplete;
      await nextFrame();
      button(el, 'approve-button').focus();
      expect(focusedPart(el)).to.equal('approve-button');
      el.args = { path: 'b' };
      await el.updateComplete;
      await nextFrame();
      expect(focusedPart(el)).to.equal('deny-button');
    });
  });
}

it('lr-tool-timeline refuses an answer for an entry that changed under its open dialog', async () => {
  const entry = { id: 'call', name: 'read', status: 'pending' as const, needsApproval: true, args: { path: 'a' } };
  const el = await fixture<LyraToolTimeline>(html`<lr-tool-timeline .entries=${[entry]}></lr-tool-timeline>`);
  el.shadowRoot!.querySelector('lr-tool-call-chip')!
    .dispatchEvent(new CustomEvent('lr-tool-call-chip-select', { bubbles: true, composed: true }));
  await el.updateComplete;
  const dialog = el.shadowRoot!.querySelector<LyraToolApprovalDialog>('lr-tool-approval-dialog')!;
  await dialog.updateComplete;
  const answers: unknown[] = [];
  el.addEventListener('lr-approval-decision-request', (event) => answers.push(event.detail.args));
  el.entries = [{ ...entry, args: { path: 'b' } }];
  button(dialog, 'approve-button').click();
  expect(answers).to.deep.equal([]);
  await el.updateComplete;
  await dialog.updateComplete;
  expect([dialog.open, dialog.pendingAction]).to.deep.equal([true, null]);
  button(dialog, 'approve-button').click();
  expect(answers).to.deep.equal([{ path: 'b' }]);
});

it('sibling controls ignore a press on a question the host has already replaced', async () => {
  const cases: readonly [string, string, string, Record<string, unknown>][] = [
    ['lr-agent-question', '[data-action="decline"]', 'lr-question-response', { requestId: 'q', requester: 'Server', message: 'Old?' }],
    ['lr-compare-panel', '[part="vote-button"]', 'lr-vote-request', { itemId: 'old' }],
    ['lr-permission-grant', '[part="decision"]', 'lr-permission-decision', { requestId: 'r', label: 'Old', description: 'Old' }],
    ['lr-browser-frame', '[part="take-over-button"]', 'lr-take-over', { controller: 'agent' }],
  ];
  const next: Record<string, unknown> = { controller: 'user' };
  for (const [tagName, selector, type, props] of cases) {
    for (const key of Object.keys(props)) {
      const el = document.createElement(tagName) as LyraAgentQuestion;
      Object.assign(el, props);
      document.body.append(el);
      try {
        await el.updateComplete;
        let heard = 0;
        el.addEventListener(type, () => { heard += 1; });
        Object.assign(el, { [key]: next[key] ?? 'new' });
        el.shadowRoot!.querySelector<HTMLElement>(selector)!.click();
        expect(heard, `${tagName} ${key} before the render`).to.equal(0);
        await el.updateComplete;
        el.shadowRoot!.querySelector<HTMLElement>(selector)!.click();
        expect(heard, `${tagName} ${key} after the render`).to.equal(1);
      } finally {
        el.remove();
      }
    }
  }
});

describe('lr-tool-approval-dialog with an edited draft', () => {
  const swaps: readonly [string, (el: LyraToolApprovalDialog) => void][] = [
    ['another proposal takes over', (el) => { Object.assign(el, { proposalKey: 'b', toolName: 'delete', args: { path: 'b' } }); }],
    ['editing is withdrawn', (el) => { el.readonly = true; }],
    ['the dialog closes', (el) => { el.open = false; }],
  ];
  for (const [what, swap] of swaps) {
    it(`does not send the draft once ${what}`, async () => {
      const el = await fixture<LyraToolApprovalDialog>(
        html`<lr-tool-approval-dialog open proposal-key="a" tool-name="read" .args=${{ path: 'a' }}></lr-tool-approval-dialog>`);
      await el.updateComplete;
      button(el, 'edit-button').click();
      await el.updateComplete;
      const editor = button(el, 'args-editor') as HTMLTextAreaElement;
      editor.value = '{"path":"draft"}';
      editor.dispatchEvent(new InputEvent('input', { bubbles: true }));
      await el.updateComplete;
      const sent: unknown[] = [];
      el.addEventListener('lr-approve-request', (event) => sent.push(event.detail.args));
      el.addEventListener('click', () => swap(el), { capture: true, once: true });
      button(el, 'approve-button').click();
      expect(sent).to.deep.equal([]);
    });
  }
});
