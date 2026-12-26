import { expect, fixture, html, waitUntil } from '@open-wc/testing';
import '../lr-approval-queue.js';
import '../lr-confirm-bar.js';
import '../lr-tool-approval-dialog.js';
import type { LyraApprovalQueue } from '../lr-approval-queue.js';
import type { LyraConfirmBar } from '../lr-confirm-bar.js';
import type { LyraToolApprovalDialog } from '../lr-tool-approval-dialog.js';
import { defineLazyChildren } from '../../internal/lazy-children.js';
import { captureConsoleWarnings } from '../../../test/expected-dev-warnings.js';
import { sinkTexts } from '../../../test/announcements.js';

type Surface = LyraToolApprovalDialog | LyraConfirmBar;
const MESSAGE = 'Could not load the tool view.';
const offline = (): Promise<never> => Promise.reject(new Error('chunk unavailable'));
const part = (el: Element, name: string): HTMLElement | null => el.shadowRoot!.querySelector(`[part~="${name}"]`);
const approve = (el: Surface): HTMLElement & { disabled: boolean } => part(el, 'approve-button') as HTMLElement & { disabled: boolean };
const text = (el: Surface): string | undefined => el.shadowRoot!.querySelector('.arguments-text')?.textContent ?? undefined;

/** Lets the last retry fail inside the captured warnings, and stops further ones. */
async function settle(owner: string, el: Surface): Promise<void> {
  await el.updateComplete;
  defineLazyChildren(owner, {});
  await el.updateComplete;
}

const surfaces = [
  ['tool-approval-dialog', 'lr-approve-request', (args: unknown) =>
    html`<lr-tool-approval-dialog open tool-name="delete" .args=${args}></lr-tool-approval-dialog>`],
  ['confirm-bar', 'lr-approve-request', (args: unknown) =>
    html`<lr-confirm-bar .args=${args}></lr-confirm-bar>`],
] as const;

describe('approving a tool call whose arguments cannot be shown', () => {
  for (const [owner, request, template] of surfaces) {
    it(`${owner} keeps Approve disabled while the viewer loads, then shows the arguments as text`, async () => {
      let fail!: () => void;
      const held = new Promise<never>((_resolve, reject) => { fail = () => reject(new Error('chunk unavailable')); });
      defineLazyChildren(owner, { details: () => import('../lr-details.js'), 'json-viewer': () => held });
      await captureConsoleWarnings(async () => {
        const wrapper = document.createElement('div');
        document.body.append(wrapper);
        try {
          const { render } = await import('lit');
          render(template({ path: '/data', size: 5n, note: undefined, mode: { force: true, toJSON: () => 'safe' } }), wrapper);
          const el = wrapper.firstElementChild as Surface;
          await waitUntil(() => approve(el)?.disabled === true, 'Approve waits for the viewer');
          let requests = 0;
          el.addEventListener(request, () => { requests += 1; });
          approve(el).click();
          expect(requests).to.equal(0);
          expect(text(el)).to.equal(undefined);
          fail();
          await waitUntil(() => text(el) !== undefined, 'the plain text');
          expect(text(el)!.startsWith('{\n  "path": "/data",\n  "size": "5",\n  "note": "undefined",\n')).to.equal(true);
          expect(text(el), 'a toJSON() never hides the value').to.contain('"force": true');
          await waitUntil(() => !approve(el).disabled, 'visible arguments can be approved');
          // Every update retries the viewer; the text and the button stay as they are meanwhile.
          el.requestUpdate();
          await el.updateComplete;
          expect([text(el) !== undefined, approve(el).disabled]).to.deep.equal([true, false]);
          approve(el).click();
          expect(requests).to.equal(1);
          await settle(owner, el);
        } finally {
          wrapper.remove();
        }
      });
    });

    it(`${owner} never approves arguments without a text form, and still denies`, async () => {
      defineLazyChildren(owner, { details: () => import('../lr-details.js'), 'json-viewer': offline });
      const args: Record<string, unknown> = { path: '/data' };
      args['self'] = args;
      await captureConsoleWarnings(async () => {
        const el = await fixture<Surface>(template(args));
        await waitUntil(() => el.shadowRoot!.querySelector('.arguments-error') !== null, 'the notice');
        expect(el.shadowRoot!.querySelector('.arguments-error')!.textContent).to.equal(MESSAGE);
        const events: string[] = [];
        for (const name of ['lr-approve-request', 'lr-deny-request']) el.addEventListener(name, () => events.push(name));
        await waitUntil(() => approve(el).disabled);
        approve(el).click();
        (part(el, 'deny-button') as HTMLElement).click();
        expect(events).to.deep.equal(['lr-deny-request']);
        await settle(owner, el);
      });
    });
  }

  it('lets a confirm bar without arguments be approved', async () => {
    const el = await fixture<LyraConfirmBar>(html`<lr-confirm-bar></lr-confirm-bar>`);
    expect(approve(el).disabled).to.equal(false);
  });

  it('approval-queue closes a review whose dialog cannot be loaded, and opens it on the next activation', async () => {
    const { LyraToolApprovalDialog: Dialog } = await import('./tool-approval-dialog/tool-approval-dialog.class.js');
    expect(Dialog !== undefined).to.equal(true);
    // The dialog is registered in this file, so an undefined child stands in for its failed load.
    let attempts = 0;
    defineLazyChildren('approval-queue', {});
    const el = await fixture<LyraApprovalQueue>(html`<lr-approval-queue .requests=${[{ id: 'a', toolName: 'delete', args: {} }]}></lr-approval-queue>`);
    const reasons: string[] = [];
    el.addEventListener('lr-approval-close', (event) => reasons.push(event.detail.reason));
    const probe = document.createElement('lr-approval-probe');
    el.shadowRoot!.append(probe);
    defineLazyChildren('approval-queue', { 'approval-probe': () => {
      attempts += 1;
      if (attempts === 1) return offline();
      customElements.define('lr-approval-probe', class extends HTMLElement {});
      return Promise.resolve();
    } });
    const row = (): HTMLElement => part(el, 'request')!.querySelector<HTMLElement>('button, lr-button') ?? part(el, 'request')!;
    await captureConsoleWarnings(async () => {
      row().click();
      await waitUntil(() => part(el, 'load-error') !== null, 'the notice');
      await waitUntil(() => sinkTexts('assertive').includes(MESSAGE), 'the announcement');
    });
    expect([el.open, attempts]).to.deep.equal([false, 1]);
    expect(reasons).to.deep.equal(['load-failed']);
    row().click();
    await waitUntil(() => attempts === 2 && part(el, 'load-error') === null, 'the retry succeeds');
    expect(el.open).to.equal(true);
  });

  it('shows the viewer alone once it arrives', async () => {
    for (const [owner, , template] of surfaces) {
      defineLazyChildren(owner, { details: () => import('../lr-details.js'), 'json-viewer': () => import('../lr-json-viewer.js') });
      const el = await fixture<Surface>(template({ path: '/data' }));
      await el.updateComplete;
      expect([text(el), approve(el).disabled], owner).to.deep.equal([undefined, false]);
    }
  });
});
