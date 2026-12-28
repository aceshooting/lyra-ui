import { expect, fixture, html, nextFrame, waitUntil } from '@open-wc/testing';
import { sendKeys } from '@web/test-runner-commands';
import type { LyraElement } from '../../internal/lyra-element.js';
import { centerOf } from '../../../test/geometry.js';
import { focusByKeyboard } from '../../../test/wtr-focus.js';
import { resetMouse, sendMouse } from '../../../test/wtr-mouse.js';
import '../lr-agent-question.js';
import '../lr-artifact-panel.js';
import '../lr-browser-frame.js';
import '../lr-change-review.js';
import '../lr-checkpoint.js';
import '../lr-compare-panel.js';
import '../lr-confirm-bar.js';
import '../lr-connector-manager.js';
import '../lr-permission-grant.js';
import '../lr-tool-approval-dialog.js';

interface Case {
  tag: string;
  /** The button that is pressed, and where the focus goes when its subject is replaced. */
  press: string;
  focus: string;
  type: string;
  props: Record<string, unknown>;
  next: Record<string, unknown>;
  note?: string;
}

const review = (after: string) => ({ files: [{ id: 'file', path: 'a.ts', hunks: [{ id: 'hunk', before: 'old', after }] }] });
const connector = (status: string) => ({ connectors: [{ id: 'mail', name: 'Mail', kind: 'mcp', status }] });

const cases: readonly Case[] = [
  { tag: 'lr-permission-grant', press: '[data-decision="allow-session"]', focus: '[data-decision="deny"]', type: 'lr-permission-decision',
    props: { requestId: 'a', label: 'Read', scope: 'one' }, next: { requestId: 'b', label: 'Send', scope: 'two' } },
  { tag: 'lr-agent-question', press: '[data-action="accept"]', focus: '[data-action="decline"]', type: 'lr-question-response',
    props: { requestId: 'a', message: 'One?' }, next: { requestId: 'b', message: 'Two?' } },
  { tag: 'lr-change-review', press: '[data-decision="keep"]', focus: '[part="file-header"]', type: 'lr-change-decision-request',
    props: review('new'), next: review('odd') },
  { tag: 'lr-change-review', press: '[data-decision="keep"]', focus: '[part="file-header"]', type: 'lr-change-decision-request',
    props: review('new'), next: { files: [{ ...review('new').files[0]!, id: 'other' }] }, note: 'another file' },
  { tag: 'lr-compare-panel', press: '[part="vote-button"]:nth-of-type(2)', focus: '[part="vote-button"]:nth-of-type(2)', type: 'lr-vote-request',
    props: { itemId: 'a' }, next: { itemId: 'b' } },
  { tag: 'lr-browser-frame', press: '[part="take-over-button"]', focus: '[part="take-over-button"]', type: 'lr-take-over',
    props: { controller: 'agent' }, next: { controller: 'user' } },
  { tag: 'lr-artifact-panel', press: '[part="restore-button"]', focus: '[part="restore-button"]', type: 'lr-restore',
    props: { versions: [{ id: 'v1' }, { id: 'v2' }, { id: 'v3' }], activeVersionId: 'v1' }, next: { activeVersionId: 'v2' } },
  { tag: 'lr-connector-manager', press: '[part="action"]', focus: '[part="action"]', type: 'lr-connector-action',
    props: connector('connected'), next: connector('disconnected') },
  { tag: 'lr-checkpoint', press: '[part="restore-button"]', focus: '[part="restore-button"]', type: 'lr-restore',
    props: { checkpointId: 'a', withoutRestoreConfirmation: true }, next: { checkpointId: 'b' } },
];
const approvals: readonly Case[] = ['lr-confirm-bar', 'lr-tool-approval-dialog'].map((tag) => ({
  tag, press: '[part="approve-button"]', focus: '[part="deny-button"]', type: 'lr-approve-request',
  props: { toolName: 'read', args: { path: 'a' }, open: true }, next: { toolName: 'delete', args: { path: 'b' } },
}));

async function mount({ tag, props }: Case): Promise<LyraElement> {
  const wrapper = await fixture<HTMLElement>(html`<div></div>`);
  const el = document.createElement(tag) as LyraElement;
  Object.assign(el, props);
  wrapper.append(el);
  await el.updateComplete;
  await nextFrame();
  await el.updateComplete;
  return el;
}
/** An open dialog renders no unslotted sentinel, so its button takes the focus directly. */
async function focusPress(el: LyraElement, { tag, press }: Case): Promise<void> {
  if (tag === 'lr-tool-approval-dialog') find(el, press).focus();
  else await focusByKeyboard(find(el, press));
}
const find = (el: Element, selector: string): HTMLElement => el.shadowRoot!.querySelector<HTMLElement>(selector)!;
const focused = (el: Element, selector: string): boolean => el.shadowRoot!.activeElement?.matches(selector) ?? false;

describe('a press on a subject the host replaces', () => {
  afterEach(async () => { await resetMouse(); });

  for (const row of [...cases, ...approvals]) {
    const name = row.note ? `${row.tag} (${row.note})` : row.tag;
    it(`${name}: a mouse press begun on the old subject decides nothing about the new one`, async () => {
      const el = await mount(row);
      let heard = 0;
      el.addEventListener(row.type, () => { heard += 1; });
      find(el, row.press).scrollIntoView({ block: 'center' });
      await sendMouse({ type: 'move', position: centerOf(find(el, row.press)) });
      await sendMouse({ type: 'down' });
      Object.assign(el, row.next);
      await el.updateComplete;
      await nextFrame();
      await sendMouse({ type: 'up' });
      await nextFrame();
      expect(heard, 'the old press').to.equal(0);
      find(el, row.press).click();
      expect(heard, 'a new press').to.equal(1);
    });

    it(`${name}: focus follows the replaced subject`, async () => {
      const el = await mount(row);
      await focusPress(el, row);
      Object.assign(el, row.next);
      await waitUntil(() => !el.isUpdatePending && focused(el, row.focus), 'the focus reaches the new control');
    });

    it(`${name}: a held Enter answers once when a listener assigns the next subject`, async () => {
      const el = await mount(row);
      const heard: Record<string, unknown>[] = [];
      for (const type of new Set([row.type, 'lr-deny-request'])) {
        el.addEventListener(type, (event) => {
          heard.push((event as CustomEvent<Record<string, unknown>>).detail);
          if (heard.length === 1) Object.assign(el, row.next);
        });
      }
      await focusPress(el, row);
      try {
        await sendKeys({ down: 'Enter' });
        await waitUntil(() => heard.length > 0 && !el.isUpdatePending && focused(el, row.focus), 'the next subject has the focus');
        await sendKeys({ down: 'Enter' });
        await sendKeys({ down: 'Enter' });
      } finally {
        await sendKeys({ up: 'Enter' });
      }
      await nextFrame();
      expect(heard.length, 'the held key').to.equal(1);
      if (row.tag !== 'lr-permission-grant' && row.tag !== 'lr-agent-question') return;
      await sendKeys({ press: 'Enter' });
      const { requestId, decision, action } = heard[1] ?? {};
      expect([requestId, decision ?? action], 'a second Enter gives the safe answer').to.deep.equal([
        'b', row.tag === 'lr-permission-grant' ? 'deny' : 'decline',
      ]);
    });
  }

  for (const row of cases.slice(0, 2)) {
    for (const replaced of [false, true]) {
      it(`${row.tag}: a held Space ${replaced ? 'released on the next subject answers nothing' : 'answers once on release'}`, async () => {
        const el = await mount(row);
        let heard = 0;
        el.addEventListener(row.type, () => { heard += 1; });
        await focusPress(el, row);
        try {
          await sendKeys({ down: 'Space' });
          await sendKeys({ down: 'Space' });
          if (replaced) {
            Object.assign(el, row.next);
            await waitUntil(() => !el.isUpdatePending && focused(el, row.focus), 'the next subject has the focus');
            await sendKeys({ down: 'Space' });
          }
        } finally {
          await sendKeys({ up: 'Space' });
        }
        await nextFrame();
        expect(heard).to.equal(replaced ? 0 : 1);
      });
    }
  }

  it('lr-permission-grant and lr-agent-question keep their buttons while the request stays the same', async () => {
    for (const row of cases.slice(0, 2)) {
      const el = await mount(row);
      const before = find(el, row.press);
      Object.assign(el, row.props, { disabled: true });
      await el.updateComplete;
      Object.assign(el, { disabled: false });
      await el.updateComplete;
      expect(find(el, row.press) === before, row.tag).to.equal(true);
    }
  });

  it('lr-confirm-bar: a held Escape denies only the proposal it was pressed on', async () => {
    const el = await mount({ ...approvals[0]!, props: { ...approvals[0]!.props, escapeDenies: true } });
    let denied = 0;
    el.addEventListener('lr-deny-request', () => {
      denied += 1;
      if (denied === 1) Object.assign(el, { decision: null, ...approvals[0]!.next });
    });
    await focusByKeyboard(find(el, '[part="deny-button"]'));
    try {
      await sendKeys({ down: 'Escape' });
      await waitUntil(() => denied === 1 && !el.isUpdatePending && focused(el, '[part="deny-button"]'), 'the next proposal has the focus');
      await sendKeys({ down: 'Escape' });
    } finally {
      await sendKeys({ up: 'Escape' });
    }
    expect(denied, 'the held key').to.equal(1);
    await sendKeys({ press: 'Escape' });
    expect(denied, 'a new press').to.equal(2);
  });

  it('lr-checkpoint: the held Enter that opens the question does not confirm it', async () => {
    const el = await mount({ ...cases.at(-1)!, props: { checkpointId: 'a' } });
    let restored = 0;
    el.addEventListener('lr-restore', () => { restored += 1; });
    await focusByKeyboard(find(el, '[part="restore-button"]'));
    try {
      await sendKeys({ down: 'Enter' });
      await waitUntil(() => focused(el, '[part="confirm-button"]'), 'the question has the focus');
      await sendKeys({ down: 'Enter' });
    } finally {
      await sendKeys({ up: 'Enter' });
    }
    expect(restored).to.equal(0);
    await sendKeys({ press: 'Enter' });
    expect(restored).to.equal(1);
  });
});
