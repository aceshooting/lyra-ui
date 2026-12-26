import { fixture, expect, oneEvent, html, waitUntil } from '@open-wc/testing';
import '../../lr-tool-approval-dialog.js';
import '../../lr-dialog.js';
import type { LyraToolApprovalDialog } from '../../lr-tool-approval-dialog.js';
import type { LyraJsonViewer } from '../../lr-json-viewer.js';
import { toRgba } from '../../../../test/color-contrast.js';
import { ANNOUNCEMENT_SINK_ATTRIBUTE } from '../../../internal/announcer.js';
import { captureDeprecationWarnings } from '../../../../test/expected-deprecations.js';
import { hoverUntilMatched, resetMouse, sendMouse, settlePointer } from '../../../../test/wtr-mouse.js';
import { ARGS, denyButton, editButton, approveButton, textarea, setTextareaValue } from '../../../../test/tool-approval-dialog-fixtures.js';

function assertiveSinkTexts(): string[] {
  return Array.from(
    document.querySelectorAll<HTMLElement>(`[${ANNOUNCEMENT_SINK_ATTRIBUTE}="assertive"] > div`),
    (node) => node.textContent ?? '',
  );
}

describe('editing', () => {
  it('does not render an edit button when readonly is set', async () => {
    const el = (await fixture(
      html`<lr-tool-approval-dialog open tool-name="delete_file" .readonly=${true}></lr-tool-approval-dialog>`,
    )) as LyraToolApprovalDialog;
    expect(el.shadowRoot!.querySelectorAll('[part="edit-button"]').length).to.equal(0);
  });

  it('honors the plain HTML attribute form readonly (not just a JS property binding)', async () => {
    const el = (await fixture(
      html`<lr-tool-approval-dialog open tool-name="delete_file" readonly></lr-tool-approval-dialog>`,
    )) as LyraToolApprovalDialog;
    expect(el.readonly).to.be.true;
    expect(el.shadowRoot!.querySelectorAll('[part="edit-button"]').length).to.equal(0);
  });

  it('reads an unknown pending-action as unset, keeping both actions and Escape working', async () => {
    const el = await fixture<LyraToolApprovalDialog>(html`<lr-tool-approval-dialog open tool-name="web_search" pending-action="approving"></lr-tool-approval-dialog>`);
    expect(el.pendingAction).to.equal(null);
    expect(el.hasAttribute('pending-action')).to.be.false;
    el.pendingAction = '' as unknown as 'approve';
    expect(el.pendingAction).to.equal(null);
    await el.updateComplete;
    const approved = oneEvent(el, 'lr-approve-request');
    approveButton(el).click();
    await approved;
    await el.updateComplete;
    expect(el.open).to.be.false;
  });

  it('defaults readonly to false when the attribute is entirely absent', async () => {
    const el = (await fixture(
      html`<lr-tool-approval-dialog open tool-name="delete_file"></lr-tool-approval-dialog>`,
    )) as LyraToolApprovalDialog;
    expect(el.readonly).to.be.false;
    expect(editButton(el).localName).to.equal('lr-button');
  });

  it('swaps to a textarea pre-filled with pretty-printed JSON when Edit is clicked', async () => {
    const el = (await fixture(
      html`<lr-tool-approval-dialog open tool-name="web_search" .args=${ARGS}></lr-tool-approval-dialog>`,
    )) as LyraToolApprovalDialog;
    editButton(el).click();
    await el.updateComplete;

    expect((el.shadowRoot!.querySelector('[part="args-view"]')) == null).to.be.true;
    expect(textarea(el).value).to.equal(JSON.stringify(ARGS, null, 2));
    expect(editButton(el).textContent!.trim()).to.equal('Cancel');
  });

  it('contains native editor input after committing draft state without preventing the native event', async () => {
    const wrapper = await fixture<HTMLElement>(html`
      <div><lr-tool-approval-dialog open .args=${ARGS}></lr-tool-approval-dialog></div>
    `);
    const el = wrapper.querySelector('lr-tool-approval-dialog') as LyraToolApprovalDialog;
    editButton(el).click();
    await el.updateComplete;
    const editor = textarea(el);
    let hostInputs = 0;
    let ancestorInputs = 0;
    let draftDuringInput = '';
    el.addEventListener('input', () => hostInputs += 1);
    wrapper.addEventListener('input', () => ancestorInputs += 1);
    editor.addEventListener('input', () => {
      draftDuringInput = (el as unknown as { draftText: string }).draftText;
    });

    editor.value = '{ invalid JSON';
    const input = new Event('input', { bubbles: true, cancelable: true, composed: true });
    editor.dispatchEvent(input);

    expect(draftDuringInput).to.equal('{ invalid JSON');
    expect(input.defaultPrevented).to.equal(false);
    expect(hostInputs).to.equal(0);
    expect(ancestorInputs).to.equal(0);
    await el.updateComplete;
    expect(editor.getAttribute('aria-invalid')).to.equal('true');
    expect(el.shadowRoot!.querySelector('[part="error"]')!.textContent).to.equal('Invalid JSON.');
  });

  it('contains native editor input while a decision is pending', async () => {
    const wrapper = await fixture<HTMLElement>(html`
      <div><lr-tool-approval-dialog open .args=${ARGS}></lr-tool-approval-dialog></div>
    `);
    const el = wrapper.querySelector('lr-tool-approval-dialog') as LyraToolApprovalDialog;
    editButton(el).click();
    await el.updateComplete;
    const editor = textarea(el);
    let hostInputs = 0;
    let ancestorInputs = 0;
    el.addEventListener('input', () => hostInputs += 1);
    wrapper.addEventListener('input', () => ancestorInputs += 1);
    el.pendingAction = 'approve';
    await el.updateComplete;

    editor.dispatchEvent(new Event('input', { bubbles: true, composed: true }));

    expect(hostInputs).to.equal(0);
    expect(ancestorInputs).to.equal(0);
  });

  it('falls back to editable JSON null when the proposed args are circular', async () => {
    const circular: Record<string, unknown> = {};
    circular['self'] = circular;
    const el = await fixture<LyraToolApprovalDialog>(html`
      <lr-tool-approval-dialog open tool-name="unsafe_args" .args=${circular}></lr-tool-approval-dialog>
    `);

    expect(() => editButton(el).click()).to.not.throw();
    await el.updateComplete;
    expect(textarea(el).value).to.equal('null');

    const approved = oneEvent(el, 'lr-approve-request');
    approveButton(el).click();
    const approvedDetail = (await approved).detail;
    expect(typeof approvedDetail.waitUntil).to.equal('function');
    expect({ args: approvedDetail.args }).to.deep.equal({ args: null });
  });

  it('shows an inline error and disables Approve when the textarea content is invalid JSON', async () => {
    const el = (await fixture(
      html`<lr-tool-approval-dialog open tool-name="web_search" .args=${ARGS}></lr-tool-approval-dialog>`,
    )) as LyraToolApprovalDialog;
    editButton(el).click();
    await el.updateComplete;

    setTextareaValue(el, '{ not valid json');
    await el.updateComplete;

    const error = el.shadowRoot!.querySelector('[part="error"]') as HTMLElement;
    expect(error.hasAttribute('hidden')).to.be.false;
    expect(error.textContent!.length).to.be.greaterThan(0);
    expect(error.getAttribute('role')).to.equal(null);
    expect(approveButton(el).disabled).to.be.true;
    expect(textarea(el).getAttribute('aria-invalid')).to.equal('true');
  });

  it('retints only the invalid raw-JSON editor border through its component CSS property and restores the resting border', async () => {
    const el = (await fixture(
      html`<lr-tool-approval-dialog open data-lr-surface="solid" tool-name="web_search" .args=${ARGS}></lr-tool-approval-dialog>`,
    )) as LyraToolApprovalDialog;
    el.style.setProperty('--lr-tool-approval-dialog-invalid-border-color', 'rgb(10, 20, 30)');
    el.setAttribute('data-lr-theme-scope', '');
    el.style.setProperty('--lr-theme-color-surface-border', 'rgb(40, 50, 60)');
    editButton(el).click();
    await el.updateComplete;

    expect(toRgba(getComputedStyle(textarea(el)).borderTopColor)).to.deep.equal([40, 50, 60, 255]);

    setTextareaValue(el, '{ not valid json');
    await el.updateComplete;
    expect(toRgba(getComputedStyle(textarea(el)).borderTopColor)).to.deep.equal([10, 20, 30, 255]);

    setTextareaValue(el, '{"query":"fixed"}');
    await el.updateComplete;
    expect(toRgba(getComputedStyle(textarea(el)).borderTopColor)).to.deep.equal([40, 50, 60, 255]);
  });

  it('themes the args-editor hover border through a component hook when no decision is pending', async () => {
    const el = (await fixture(
      html`<lr-tool-approval-dialog
        open
        tool-name="web_search"
        .args=${ARGS}
        style="--lr-tool-approval-dialog-hover-border-color: rgb(1, 2, 3)"
      ></lr-tool-approval-dialog>`,
    )) as LyraToolApprovalDialog;
    editButton(el).click();
    await el.updateComplete;
    const ta = textarea(el);
    const rect = ta.getBoundingClientRect();
    try {
      await sendMouse({
        type: 'move',
        position: [Math.round(rect.left + rect.width / 2), Math.round(rect.top + rect.height / 2)],
      });
      await waitUntil(
        () => ta.matches(':hover') && getComputedStyle(ta).borderTopColor === 'rgb(1, 2, 3)',
        'the args editor never painted its hovered border',
      );
      expect(getComputedStyle(ta).borderTopColor).to.equal('rgb(1, 2, 3)');
    } finally {
      await resetMouse();
    }
  });

  it('keeps the invalid editor border semantic tone while the real pointer hovers it', async () => {
    const el = (await fixture(html`
      <lr-tool-approval-dialog
        open
        tool-name="web_search"
        .args=${ARGS}
        style="
          --lr-tool-approval-dialog-hover-border-color: rgb(1, 2, 3);
          --lr-tool-approval-dialog-invalid-border-color: rgb(10, 20, 30);
        "
      ></lr-tool-approval-dialog>
    `)) as LyraToolApprovalDialog;
    editButton(el).click();
    await el.updateComplete;
    setTextareaValue(el, '{ not valid json');
    await el.updateComplete;

    const ta = textarea(el);
    const rect = ta.getBoundingClientRect();
    try {
      await sendMouse({
        type: 'move',
        position: [Math.round(rect.left + rect.width / 2), Math.round(rect.top + rect.height / 2)],
      });
      await waitUntil(
        () => ta.matches(':hover') && getComputedStyle(ta).borderTopColor === 'rgb(10, 20, 30)',
        'the hovered invalid editor never retained its semantic border',
      );
      expect(getComputedStyle(ta).borderTopColor).to.equal('rgb(10, 20, 30)');
    } finally {
      await resetMouse();
    }
  });

  it('keeps the disabled Edit button visually disabled during pending hover and active pointer states', async () => {
    const el = (await fixture(html`
      <lr-tool-approval-dialog data-lr-theme-scope
        open
        tool-name="web_search"
        .args=${ARGS}
        style="--lr-color-surface: rgb(40, 50, 60); --lr-color-brand-quiet: rgb(1, 2, 3)"
      ></lr-tool-approval-dialog>
    `)) as LyraToolApprovalDialog;
    el.addEventListener('lr-approve-request', (event) => event.preventDefault(), { once: true });
    approveButton(el).click();
    await el.updateComplete;
    const edit = editButton(el);
    expect(edit.disabled).to.be.true;
    await (edit as unknown as { updateComplete: Promise<unknown> }).updateComplete;
    const control = edit.shadowRoot!.querySelector<HTMLElement>('[part~="button"]')!;
    const resting = getComputedStyle(control).backgroundColor;

    try {
      // A disabled control must not tint, so there is nothing to poll for: land the pointer, then
      // give each repaint two frames before asserting nothing changed.
      await hoverUntilMatched(edit, 'the pointer never hovered the disabled edit button');
      await settlePointer();
      expect(getComputedStyle(control).backgroundColor).to.equal(resting);
      await sendMouse({ type: 'down' });
      await settlePointer();
      expect(getComputedStyle(control).backgroundColor).to.equal(resting);
      await sendMouse({ type: 'up' });
    } finally {
      await resetMouse();
    }
  });

  it('does not apply the args-editor hover border tint while a decision is pending (gated on pending, not disabled)', async () => {
    const el = (await fixture(
      html`<lr-tool-approval-dialog data-lr-surface="solid" data-lr-theme-scope
        open
        tool-name="web_search"
        .args=${ARGS}
        style="--lr-tool-approval-dialog-hover-border-color: rgb(1, 2, 3); --lr-theme-color-surface-border: rgb(40, 50, 60)"
      ></lr-tool-approval-dialog>`,
    )) as LyraToolApprovalDialog;
    editButton(el).click();
    await el.updateComplete;
    el.addEventListener('lr-approve-request', (event) => event.preventDefault(), { once: true });
    approveButton(el).click();
    await el.updateComplete;
    expect(el.pendingAction).to.equal('approve');

    const ta = textarea(el);
    const rect = ta.getBoundingClientRect();
    try {
      await sendMouse({
        type: 'move',
        position: [Math.round(rect.left + rect.width / 2), Math.round(rect.top + rect.height / 2)],
      });
      expect(toRgba(getComputedStyle(ta).borderTopColor)).to.deep.equal([40, 50, 60, 255]);
    } finally {
      await resetMouse();
    }
  });

  it('announces each newly invalid edit once through the shared assertive light-DOM sink', async () => {
    const el = (await fixture(
      html`<lr-tool-approval-dialog open tool-name="web_search" .args=${ARGS}></lr-tool-approval-dialog>`,
    )) as LyraToolApprovalDialog;
    expect(assertiveSinkTexts(), 'mounting does not announce an error').to.deep.equal([]);
    editButton(el).click();
    await el.updateComplete;

    setTextareaValue(el, '{ not valid json');
    await el.updateComplete;
    expect(assertiveSinkTexts()).to.deep.equal(['Invalid JSON.']);

    setTextareaValue(el, '{ still invalid');
    await el.updateComplete;
    expect(assertiveSinkTexts(), 'typing within one invalid spell stays quiet').to.deep.equal(['Invalid JSON.']);

    setTextareaValue(el, '{"valid":true}');
    await el.updateComplete;
    setTextareaValue(el, '{ invalid again');
    await el.updateComplete;
    expect(assertiveSinkTexts()).to.deep.equal(['Invalid JSON.', 'Invalid JSON.']);

    el.remove();
    expect(document.querySelectorAll(`[${ANNOUNCEMENT_SINK_ATTRIBUTE}="assertive"]`).length).to.equal(0);
  });

  it('treats an invalid edit queued while detached as a silent reconnect baseline', async () => {
    const el = (await fixture(
      html`<lr-tool-approval-dialog open tool-name="web_search" .args=${ARGS}></lr-tool-approval-dialog>`,
    )) as LyraToolApprovalDialog;
    editButton(el).click();
    await el.updateComplete;
    const parent = el.parentNode!;

    el.remove();
    setTextareaValue(el, '{ invalid while detached');
    parent.appendChild(el);
    await el.updateComplete;
    expect(assertiveSinkTexts(), 'the detached error is resting content on reconnect').to.deep.equal([]);

    setTextareaValue(el, '{"valid":true}');
    await el.updateComplete;
    setTextareaValue(el, '{ invalid after reconnect');
    await el.updateComplete;
    expect(assertiveSinkTexts(), 'the next connected invalid transition still announces').to.deep.equal([
      'Invalid JSON.',
    ]);
  });

  it('clears the error and re-enables Approve once the textarea content becomes valid JSON again', async () => {
    const el = (await fixture(
      html`<lr-tool-approval-dialog open tool-name="web_search" .args=${ARGS}></lr-tool-approval-dialog>`,
    )) as LyraToolApprovalDialog;
    editButton(el).click();
    await el.updateComplete;

    setTextareaValue(el, '{ not valid json');
    await el.updateComplete;
    expect(approveButton(el).disabled).to.be.true;

    setTextareaValue(el, '{"query": "fixed"}');
    await el.updateComplete;

    expect(approveButton(el).disabled).to.be.false;
    expect((el.shadowRoot!.querySelector('[part="error"]') as HTMLElement).hasAttribute('hidden')).to.be.true;
  });

  it('reverts to the original args and the read-only view when Cancel is clicked', async () => {
    const el = (await fixture(
      html`<lr-tool-approval-dialog open tool-name="web_search" .args=${ARGS}></lr-tool-approval-dialog>`,
    )) as LyraToolApprovalDialog;
    editButton(el).click();
    await el.updateComplete;
    setTextareaValue(el, '{"query": "changed", "max_results": 1}');
    await el.updateComplete;

    editButton(el).click();
    await el.updateComplete;

    expect((el.shadowRoot!.querySelector('[part="args-editor"]')) == null).to.be.true;
    const viewer = el.shadowRoot!.querySelector('[part="args-view"]') as LyraJsonViewer;
    expect(viewer.data).to.deep.equal(ARGS);
    expect(editButton(el).textContent!.trim()).to.equal('Edit');
  });

  it('disables spellcheck, autocapitalize, and autocorrect on the raw-JSON textarea (JSON is never prose)', async () => {
    const el = (await fixture(
      html`<lr-tool-approval-dialog tool-name="web_search" .args=${ARGS} open></lr-tool-approval-dialog>`,
    )) as LyraToolApprovalDialog;
    editButton(el).click();
    await el.updateComplete;

    const ta = textarea(el);
    expect(ta.getAttribute('spellcheck')).to.equal('false');
    expect(ta.getAttribute('autocapitalize')).to.equal('off');
    expect(ta.getAttribute('autocorrect')).to.equal('off');
  });

  it('forwards configurable native editing properties to the raw-JSON textarea', async () => {
    const el = (await fixture(
      html`<lr-tool-approval-dialog
        open
        .args=${ARGS}
        .spellcheck=${true}
        autocapitalize="sentences"
        autocorrect="on"
        autocomplete="off"
        wrap="hard"
        inputmode="text"
        enterkeyhint="done"
      ></lr-tool-approval-dialog>`,
    )) as LyraToolApprovalDialog;
    editButton(el).click();
    await el.updateComplete;

    const ta = textarea(el);
    expect(ta.getAttribute('spellcheck')).to.equal('true');
    expect(ta.getAttribute('autocapitalize')).to.equal('sentences');
    expect(ta.getAttribute('autocorrect')).to.equal('on');
    expect(ta.getAttribute('autocomplete')).to.equal('off');
    expect(ta.getAttribute('wrap')).to.equal('hard');
    expect(ta.getAttribute('inputmode')).to.equal('text');
    expect(ta.getAttribute('enterkeyhint')).to.equal('done');
  });

  it('defaults autocorrect to off, accepts an unset hint, and keeps the deprecated autoCorrect string in step', async () => {
    const el = await fixture<LyraToolApprovalDialog>(html`<lr-tool-approval-dialog open .args=${ARGS}></lr-tool-approval-dialog>`);
    editButton(el).click();
    await el.updateComplete;
    const state = async (): Promise<unknown[]> => {
      await el.updateComplete;
      return [el.autocorrect, el.autoCorrect, textarea(el).getAttribute('autocorrect')];
    };
    expect(await state()).to.deep.equal([false, 'off', 'off']);
    el.autocorrect = true;
    expect(await state()).to.deep.equal([true, 'on', 'on']);
    el.autocorrect = null;
    expect(await state()).to.deep.equal([true, '', null]);
    el.autocorrect = false;
    expect(await state()).to.deep.equal([false, 'off', 'off']);
    const warnings = await captureDeprecationWarnings(
      [{ tag: 'lr-tool-approval-dialog', kind: 'property', name: 'autoCorrect' }],
      async () => {
        el.autoCorrect = 'on';
        expect(await state()).to.deep.equal([true, 'on', 'on']);
        el.autoCorrect = '';
        expect(await state()).to.deep.equal([true, '', null]);
      },
    );
    expect(warnings.length).to.equal(1);
  });

  it('restores false, off, and soft defaults when native editing attributes are removed', async () => {
    const el = await fixture<LyraToolApprovalDialog>(html`
      <lr-tool-approval-dialog
        open
        tool-name="web_search"
        .args=${ARGS}
        spellcheck="true"
        autocapitalize="sentences"
        autocorrect="on"
        autocomplete="on"
        wrap="hard"
      ></lr-tool-approval-dialog>
    `);
    editButton(el).click();
    await el.updateComplete;

    expect([el.spellcheck, el.autocapitalize, el.autocorrect, el.autocomplete, el.wrap]).to.deep.equal([
      true,
      'sentences',
      true,
      'on',
      'hard',
    ]);

    el.removeAttribute('spellcheck');
    el.removeAttribute('autocapitalize');
    el.removeAttribute('autocorrect');
    el.removeAttribute('autocomplete');
    el.removeAttribute('wrap');
    await el.updateComplete;

    expect([el.spellcheck, el.autocapitalize, el.autocorrect, el.autocomplete, el.wrap]).to.deep.equal([
      false,
      'off',
      false,
      'off',
      'soft',
    ]);
    const ta = textarea(el);
    expect([
      ta.getAttribute('spellcheck'),
      ta.getAttribute('autocapitalize'),
      ta.getAttribute('autocorrect'),
      ta.getAttribute('autocomplete'),
      ta.getAttribute('wrap'),
    ]).to.deep.equal(['false', 'off', 'off', 'off', 'soft']);

    el.setAttribute('spellcheck', 'FALSE');
    await el.updateComplete;
    expect(el.spellcheck).to.equal(false);
    expect(ta.getAttribute('spellcheck')).to.equal('false');

    el.setAttribute('spellcheck', '');
    await el.updateComplete;
    expect(el.spellcheck).to.equal(true);
    expect(ta.getAttribute('spellcheck')).to.equal('true');
  });

  it('resets an in-progress edit back to the read-only view every time the dialog re-opens', async () => {
    const el = (await fixture(
      html`<lr-tool-approval-dialog tool-name="web_search" .args=${ARGS} open></lr-tool-approval-dialog>`,
    )) as LyraToolApprovalDialog;
    editButton(el).click();
    await el.updateComplete;
    setTextareaValue(el, '{ still typing');
    await el.updateComplete;

    el.close('api');
    await el.updateComplete;
    el.open = true;
    await el.updateComplete;

    expect((el.shadowRoot!.querySelector('[part="args-editor"]')) == null).to.be.true;
    expect(el.shadowRoot!.querySelector('[part="args-view"]')).to.exist;
    expect(approveButton(el).disabled).to.be.false;
  });

  it('resets a stale draft and pending action when an open proposal is replaced', async () => {
    const el = await fixture<LyraToolApprovalDialog>(html`
      <lr-tool-approval-dialog
        open
        proposal-key="run-a:call-1"
        tool-name="web_search"
        .args=${ARGS}
      ></lr-tool-approval-dialog>
    `);
    editButton(el).click();
    await el.updateComplete;
    setTextareaValue(el, '{"query":"stale edit"}');
    el.addEventListener('lr-approve-request', (event) => event.preventDefault(), { once: true });
    approveButton(el).click();
    await el.updateComplete;
    expect(el.pendingAction).to.equal('approve');

    el.toolName = 'read_file';
    el.args = { path: 'replacement.md' };
    await el.updateComplete;

    expect(el.pendingAction).to.equal(null);
    expect(el.shadowRoot!.querySelector('[part="args-editor"]') === null).to.be.true;
    expect((el.shadowRoot!.querySelector('[part="args-view"]') as LyraJsonViewer).data).to.deep.equal({
      path: 'replacement.md',
    });
  });

  it('uses proposal-key to reset open state even when the visible proposal fields are reused', async () => {
    const el = await fixture<LyraToolApprovalDialog>(html`
      <lr-tool-approval-dialog
        open
        proposal-key="run-a:call-1"
        tool-name="web_search"
        .args=${ARGS}
      ></lr-tool-approval-dialog>
    `);
    editButton(el).click();
    await el.updateComplete;
    setTextareaValue(el, '{"query":"stale edit"}');

    el.proposalKey = 'run-b:call-1';
    await el.updateComplete;

    expect(el.shadowRoot!.querySelector('[part="args-editor"]') === null).to.be.true;
    expect(el.pendingAction).to.equal(null);
  });
});

describe('approve/deny', () => {
  it('emits lr-approve-request with the original args, then lr-close with reason "approve", when not editing', async () => {
    const el = (await fixture(
      html`<lr-tool-approval-dialog tool-name="web_search" .args=${ARGS} open></lr-tool-approval-dialog>`,
    )) as LyraToolApprovalDialog;
    const approveListener = oneEvent(el, 'lr-approve-request');
    const closeListener = oneEvent(el, 'lr-close');
    approveButton(el).click();

    const approveEvent = await approveListener;
    const closeEvent = await closeListener;

    expect(typeof approveEvent.detail.waitUntil).to.equal('function');
    expect({ args: approveEvent.detail.args }).to.deep.equal({ args: ARGS });
    expect(closeEvent.detail).to.deep.equal({ reason: 'approve' });
    expect(el.open).to.be.false;
  });

  it('emits lr-approve-request with the parsed, edited args when approved mid-edit', async () => {
    const el = (await fixture(
      html`<lr-tool-approval-dialog tool-name="web_search" .args=${ARGS} open></lr-tool-approval-dialog>`,
    )) as LyraToolApprovalDialog;
    editButton(el).click();
    await el.updateComplete;
    setTextareaValue(el, '{"query": "edited", "max_results": 1}');
    await el.updateComplete;

    const listener = oneEvent(el, 'lr-approve-request');
    approveButton(el).click();
    const { detail } = await listener;

    expect(typeof detail.waitUntil).to.equal('function');
    expect({ args: detail.args }).to.deep.equal({ args: { query: 'edited', max_results: 1 } });
  });

  it('emits lr-deny-request, then lr-close with reason "deny"', async () => {
    const el = (await fixture(
      html`<lr-tool-approval-dialog tool-name="web_search" .args=${ARGS} open></lr-tool-approval-dialog>`,
    )) as LyraToolApprovalDialog;
    const denyListener = oneEvent(el, 'lr-deny-request');
    const closeListener = oneEvent(el, 'lr-close');
    denyButton(el).click();

    const denyEvent = await denyListener;
    const closeEvent = await closeListener;

    // The denial carries no data of its own, only the `waitUntil()` resolver.
    expect(Object.keys(denyEvent.detail)).to.deep.equal(['waitUntil']);
    expect(typeof denyEvent.detail.waitUntil).to.equal('function');
    expect(closeEvent.detail).to.deep.equal({ reason: 'deny' });
    expect(el.open).to.be.false;
  });

  it('lr-approve-request/lr-deny-request report cancelable:true, and only a prevented listener stops the default close', async () => {
    const approveEl = (await fixture(
      html`<lr-tool-approval-dialog tool-name="web_search" .args=${ARGS} open></lr-tool-approval-dialog>`,
    )) as LyraToolApprovalDialog;
    const approvePromise = oneEvent(approveEl, 'lr-approve-request');
    approveButton(approveEl).click();
    const approveEvent = await approvePromise;
    expect(approveEvent.cancelable, 'lr-approve-request must be cancelable').to.equal(true);
    expect(approveEvent.defaultPrevented, 'not prevented here').to.equal(false);
    await approveEl.updateComplete;
    expect(approveEl.open, 'not-prevented path closes normally').to.be.false;
    expect(approveEl.pendingAction).to.equal(null);

    const preventedApproveEl = (await fixture(
      html`<lr-tool-approval-dialog tool-name="web_search" .args=${ARGS} open></lr-tool-approval-dialog>`,
    )) as LyraToolApprovalDialog;
    const preventedApprovePromise = oneEvent(preventedApproveEl, 'lr-approve-request');
    preventedApproveEl.addEventListener('lr-approve-request', (e) => e.preventDefault(), { once: true });
    approveButton(preventedApproveEl).click();
    const preventedApproveEvent = await preventedApprovePromise;
    expect(preventedApproveEvent.cancelable, 'lr-approve-request must be cancelable').to.equal(true);
    expect(preventedApproveEvent.defaultPrevented, 'prevented here').to.equal(true);
    await preventedApproveEl.updateComplete;
    expect(preventedApproveEl.open, 'prevented path never closes').to.be.true;
    expect(preventedApproveEl.pendingAction).to.equal('approve');

    const denyEl = (await fixture(
      html`<lr-tool-approval-dialog tool-name="web_search" open></lr-tool-approval-dialog>`,
    )) as LyraToolApprovalDialog;
    const denyPromise = oneEvent(denyEl, 'lr-deny-request');
    denyButton(denyEl).click();
    const denyEvent = await denyPromise;
    expect(denyEvent.cancelable, 'lr-deny-request must be cancelable').to.equal(true);
    expect(denyEvent.defaultPrevented).to.equal(false);
    await denyEl.updateComplete;
    expect(denyEl.open).to.be.false;

    const preventedDenyEl = (await fixture(
      html`<lr-tool-approval-dialog tool-name="web_search" open></lr-tool-approval-dialog>`,
    )) as LyraToolApprovalDialog;
    const preventedDenyPromise = oneEvent(preventedDenyEl, 'lr-deny-request');
    preventedDenyEl.addEventListener('lr-deny-request', (e) => e.preventDefault(), { once: true });
    denyButton(preventedDenyEl).click();
    const preventedDenyEvent = await preventedDenyPromise;
    expect(preventedDenyEvent.cancelable, 'lr-deny-request must be cancelable').to.equal(true);
    expect(preventedDenyEvent.defaultPrevented).to.equal(true);
    await preventedDenyEl.updateComplete;
    expect(preventedDenyEl.open).to.be.true;
    expect(preventedDenyEl.pendingAction).to.equal('deny');
  });
});

describe('dismissal', () => {
  it('offers consistent show() and hide() lifecycle methods', async () => {
    const el = await fixture<LyraToolApprovalDialog>(html`
      <lr-tool-approval-dialog></lr-tool-approval-dialog>
    `);
    el.show();
    await el.updateComplete;
    expect(el.open).to.be.true;

    const closed = oneEvent(el, 'lr-close');
    el.hide();
    expect((await closed).detail).to.deep.equal({ reason: 'api' });
    expect(el.open).to.be.false;
  });

  it('does not light-dismiss on a backdrop click unless explicitly enabled', async () => {
    const el = await fixture<LyraToolApprovalDialog>(html`
      <lr-tool-approval-dialog open></lr-tool-approval-dialog>
    `);
    const reasons: string[] = [];
    el.addEventListener('lr-close', (event) => reasons.push(event.detail.reason));
    (el.shadowRoot!.querySelector('[part="backdrop"]') as HTMLElement).click();
    await el.updateComplete;

    expect(el.lightDismiss).to.be.false;
    expect(el.open).to.be.true;
    expect(reasons).to.deep.equal([]);
  });

  it('closes on backdrop click with reason "backdrop" when light dismissal is enabled', async () => {
    const el = await fixture<LyraToolApprovalDialog>(html`
      <lr-tool-approval-dialog open light-dismiss></lr-tool-approval-dialog>
    `);
    const listener = oneEvent(el, 'lr-close');
    (el.shadowRoot!.querySelector('[part="backdrop"]') as HTMLElement).click();
    const { detail } = await listener;

    expect(el.open).to.be.false;
    expect(detail).to.deep.equal({ reason: 'backdrop' });
  });

  it('closes on Escape and emits lr-close with reason "escape"', async () => {
    const el = (await fixture(
      html`<lr-tool-approval-dialog open></lr-tool-approval-dialog>`,
    )) as LyraToolApprovalDialog;
    const listener = oneEvent(el, 'lr-close');
    document.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape' }));
    const { detail } = await listener;

    expect(el.open).to.be.false;
    expect(detail).to.deep.equal({ reason: 'escape' });
  });

  it('does not respond to Escape while closed', async () => {
    const el = (await fixture(
      html`<lr-tool-approval-dialog></lr-tool-approval-dialog>`,
    )) as LyraToolApprovalDialog;
    let fired = false;
    el.addEventListener('lr-close', () => (fired = true));

    document.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape' }));
    await el.updateComplete;

    expect(fired).to.be.false;
  });

  it('close() is a no-op when already closed (no duplicate event, no error)', async () => {
    const el = (await fixture(
      html`<lr-tool-approval-dialog></lr-tool-approval-dialog>`,
    )) as LyraToolApprovalDialog;
    let count = 0;
    el.addEventListener('lr-close', () => count++);

    el.close('api');
    el.close('api');
    await el.updateComplete;

    expect(count).to.equal(0);
  });
});
