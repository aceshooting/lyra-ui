import { fixture, expect, oneEvent, html, waitUntil } from '@open-wc/testing';
import '../../lr-tool-approval-dialog.js';
import '../../lr-dialog.js';
import { expectFocusReturnsToReshownOpener } from '../../../../test/hidden-opener.js';
import type { LyraToolApprovalDialog } from '../../lr-tool-approval-dialog.js';
import type { LyraJsonViewer } from '../../lr-json-viewer.js';
import type { LyraButton } from '../../forms/button/button.class.js';
import { ANNOUNCEMENT_SINK_ATTRIBUTE } from '../../../internal/announcer.js';
import { hoverUntilMatched, resetMouse, sendMouse, settlePointer } from '../../../../test/wtr-mouse.js';
import { sendKeys } from '@web/test-runner-commands';

const ARGS = { query: 'solar inverters', max_results: 5 };

function denyButton(el: LyraToolApprovalDialog): LyraButton {
  return el.shadowRoot!.querySelector('[part="deny-button"]') as LyraButton;
}
function editButton(el: LyraToolApprovalDialog): HTMLButtonElement {
  return el.shadowRoot!.querySelector('[part="edit-button"]') as HTMLButtonElement;
}
function approveButton(el: LyraToolApprovalDialog): LyraButton {
  return el.shadowRoot!.querySelector('[part="approve-button"]') as LyraButton;
}
function textarea(el: LyraToolApprovalDialog): HTMLTextAreaElement {
  return el.shadowRoot!.querySelector('[part="args-editor"]') as HTMLTextAreaElement;
}
function setTextareaValue(el: LyraToolApprovalDialog, value: string): void {
  const ta = textarea(el);
  ta.value = value;
  ta.dispatchEvent(new Event('input'));
}
function assertiveSinkTexts(): string[] {
  return Array.from(
    document.querySelectorAll<HTMLElement>(`[${ANNOUNCEMENT_SINK_ATTRIBUTE}="assertive"] > div`),
    (node) => node.textContent ?? '',
  );
}

it('renders closed by default, with no role/aria-modal on the panel', async () => {
  const el = (await fixture(
    html`<lr-tool-approval-dialog tool-name="web_search"></lr-tool-approval-dialog>`,
  )) as LyraToolApprovalDialog;
  const panel = el.shadowRoot!.querySelector('[part="panel"]') as HTMLElement;
  expect(el.open).to.be.false;
  expect(el.hasAttribute('open')).to.be.false;
  expect(panel.hasAttribute('role')).to.be.false;
  expect(panel.hasAttribute('aria-modal')).to.be.false;
});

it('reflects open as an attribute and sets dialog semantics once open', async () => {
  const el = (await fixture(
    html`<lr-tool-approval-dialog tool-name="web_search"></lr-tool-approval-dialog>`,
  )) as LyraToolApprovalDialog;
  el.open = true;
  await el.updateComplete;

  expect(el.hasAttribute('open')).to.be.true;
  const panel = el.shadowRoot!.querySelector('[part="panel"]') as HTMLElement;
  expect(panel.getAttribute('role')).to.equal('dialog');
  expect(panel.getAttribute('aria-modal')).to.equal('true');
  expect(panel.getAttribute('aria-labelledby')).to.equal(el.shadowRoot!.querySelector('h2')!.id);
});

it('forwards authored host aria-label changes to the dialog panel', async () => {
  const el = (await fixture(
    html`<lr-tool-approval-dialog open tool-name="web_search"></lr-tool-approval-dialog>`,
  )) as LyraToolApprovalDialog;
  const panel = el.shadowRoot!.querySelector('[part="panel"]')!;

  el.setAttribute('aria-label', 'Custom approval name');
  await el.updateComplete;
  expect(el.getAttribute('aria-label')).to.equal('Custom approval name');
  expect(panel.getAttribute('aria-label')).to.equal('Custom approval name');
  expect(panel.hasAttribute('aria-labelledby')).to.equal(false);

  el.setAttribute('aria-label', 'Changed approval name');
  await el.updateComplete;
  expect(el.getAttribute('aria-label')).to.equal('Changed approval name');
  expect(panel.getAttribute('aria-label')).to.equal('Changed approval name');
  expect(panel.hasAttribute('aria-labelledby')).to.equal(false);

  el.setAttribute('aria-label', '');
  await el.updateComplete;
  expect(el.getAttribute('aria-label')).to.equal('');
  expect(panel.hasAttribute('aria-label')).to.equal(false);
  expect(panel.getAttribute('aria-labelledby')).to.equal(el.shadowRoot!.querySelector('h2')!.id);

  el.removeAttribute('aria-label');
  await el.updateComplete;
  expect(el.hasAttribute('aria-label')).to.equal(false);
  expect(panel.hasAttribute('aria-label')).to.equal(false);
  expect(panel.getAttribute('aria-labelledby')).to.equal(el.shadowRoot!.querySelector('h2')!.id);
});

it('falls back to aria-labelledby when no host aria-label is set', async () => {
  const el = (await fixture(
    html`<lr-tool-approval-dialog open tool-name="web_search"></lr-tool-approval-dialog>`,
  )) as LyraToolApprovalDialog;
  const panel = el.shadowRoot!.querySelector('[part="panel"]')!;

  expect(panel.hasAttribute('aria-label')).to.equal(false);
  expect(panel.getAttribute('aria-labelledby')).to.equal(el.shadowRoot!.querySelector('h2')!.id);
});

it('uses a direct accessibleLabel to name the dialog panel without reflecting a host aria-label', async () => {
  const el = document.createElement('lr-tool-approval-dialog') as LyraToolApprovalDialog;
  el.open = true;
  el.accessibleLabel = 'Review the proposed tool call';
  document.body.append(el);
  try {
    await el.updateComplete;
    const panel = el.shadowRoot!.querySelector<HTMLElement>('[part="panel"]')!;

    expect(el.hasAttribute('aria-label')).to.equal(false);
    expect(panel.getAttribute('aria-label')).to.equal('Review the proposed tool call');
    expect(panel.hasAttribute('aria-labelledby')).to.equal(false);
    await expect(el).to.be.accessible();

    el.accessibleLabel = null;
    await el.updateComplete;

    expect(panel.hasAttribute('aria-label')).to.equal(false);
    expect(panel.getAttribute('aria-labelledby')).to.equal(el.shadowRoot!.querySelector('h2')!.id);

    el.accessibleLabel = 'Changed after connection';
    await el.updateComplete;
    expect(el.hasAttribute('aria-label')).to.equal(false);
    expect(panel.getAttribute('aria-label')).to.equal('Changed after connection');
    expect(panel.hasAttribute('aria-labelledby')).to.equal(false);
  } finally {
    el.open = false;
    await el.updateComplete;
    el.remove();
  }
});

it('renders the tool name in the heading, defaulting to a generic "tool" when unset', async () => {
  const withName = (await fixture(
    html`<lr-tool-approval-dialog tool-name="web_search"></lr-tool-approval-dialog>`,
  )) as LyraToolApprovalDialog;
  expect(withName.shadowRoot!.querySelector('[part="tool-name"]')!.textContent).to.equal('web_search');
  expect(withName.shadowRoot!.querySelector('h2')!.textContent).to.equal('Approve web_search call?');
  // dir="auto" bidi-isolates only the arbitrary, consumer-supplied tool name (mirrors
  // file-input's [part="file-name"] and conversation-item's [part="label"] scoping this same
  // way) -- the heading element itself must NOT carry its own dir="auto", or its resolved
  // direction would be auto-detected from this locale's (English) chrome text and permanently
  // override the ambient RTL/LTR direction it should inherit; see the RTL test below.
  expect(withName.shadowRoot!.querySelector('h2')!.hasAttribute('dir')).to.be.false;
  expect(withName.shadowRoot!.querySelector('[part="tool-name"]')!.getAttribute('dir')).to.equal('auto');

  const withoutName = (await fixture(
    html`<lr-tool-approval-dialog></lr-tool-approval-dialog>`,
  )) as LyraToolApprovalDialog;
  expect(withoutName.shadowRoot!.querySelector('[part="tool-name"]')!.textContent).to.equal('tool');
});

it('mirrors the heading direction under RTL instead of freezing it to the auto-detected (English) content direction', async () => {
  const el = (await fixture(
    html`<lr-tool-approval-dialog dir="rtl" tool-name="web_search" open></lr-tool-approval-dialog>`,
  )) as LyraToolApprovalDialog;
  const heading = el.shadowRoot!.querySelector('h2') as HTMLElement;
  // The rest of the panel (footer/body) already mirrors correctly by inheriting `direction`
  // from the host's dir="rtl" -- the heading must do the same rather than resolving its own
  // direction from an unrelated dir="auto" scan of its (English) text content.
  expect(getComputedStyle(heading).direction).to.equal('rtl');
});

it('renders args read-only via lr-json-viewer by default', async () => {
  const el = (await fixture(
    html`<lr-tool-approval-dialog tool-name="web_search" .args=${ARGS}></lr-tool-approval-dialog>`,
  )) as LyraToolApprovalDialog;
  const viewer = el.shadowRoot!.querySelector('[part="args-view"]') as LyraJsonViewer;
  expect(viewer).to.exist;
  expect(viewer.data).to.deep.equal(ARGS);
  expect((el.shadowRoot!.querySelector('[part="args-editor"]')) == null).to.be.true;
});

it('renders slotted footer content alongside the built-in action buttons', async () => {
  const el = (await fixture(
    html`<lr-tool-approval-dialog><button slot="footer">Remember</button></lr-tool-approval-dialog>`,
  )) as LyraToolApprovalDialog;
  const slot = el.shadowRoot!.querySelector('slot[name="footer"]') as HTMLSlotElement;
  expect(slot.assignedElements().map((n) => n.textContent)).to.deep.equal(['Remember']);
});

describe('editing', () => {
  it('does not render an edit button when readonly is set', async () => {
    const el = (await fixture(
      html`<lr-tool-approval-dialog tool-name="delete_file" .readonly=${true}></lr-tool-approval-dialog>`,
    )) as LyraToolApprovalDialog;
    expect(el.shadowRoot!.querySelectorAll('[part="edit-button"]').length).to.equal(0);
  });

  it('honors the plain HTML attribute form readonly (not just a JS property binding)', async () => {
    const el = (await fixture(
      html`<lr-tool-approval-dialog tool-name="delete_file" readonly></lr-tool-approval-dialog>`,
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
      html`<lr-tool-approval-dialog tool-name="delete_file"></lr-tool-approval-dialog>`,
    )) as LyraToolApprovalDialog;
    expect(el.readonly).to.be.false;
    expect(editButton(el).localName).to.equal('lr-button');
  });

  it('swaps to a textarea pre-filled with pretty-printed JSON when Edit is clicked', async () => {
    const el = (await fixture(
      html`<lr-tool-approval-dialog tool-name="web_search" .args=${ARGS}></lr-tool-approval-dialog>`,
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
      <lr-tool-approval-dialog tool-name="unsafe_args" .args=${circular}></lr-tool-approval-dialog>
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
      html`<lr-tool-approval-dialog tool-name="web_search" .args=${ARGS}></lr-tool-approval-dialog>`,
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
      html`<lr-tool-approval-dialog open tool-name="web_search" .args=${ARGS}></lr-tool-approval-dialog>`,
    )) as LyraToolApprovalDialog;
    el.style.setProperty('--lr-tool-approval-dialog-invalid-border-color', 'rgb(10, 20, 30)');
    el.setAttribute('data-lr-theme-scope', '');
    el.style.setProperty('--lr-color-border', 'rgb(40, 50, 60)');
    editButton(el).click();
    await el.updateComplete;

    expect(getComputedStyle(textarea(el)).borderColor).to.equal('rgb(40, 50, 60)');

    setTextareaValue(el, '{ not valid json');
    await el.updateComplete;
    expect(getComputedStyle(textarea(el)).borderColor).to.equal('rgb(10, 20, 30)');

    setTextareaValue(el, '{"query":"fixed"}');
    await el.updateComplete;
    expect(getComputedStyle(textarea(el)).borderColor).to.equal('rgb(40, 50, 60)');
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
      html`<lr-tool-approval-dialog data-lr-theme-scope
        open
        tool-name="web_search"
        .args=${ARGS}
        style="--lr-tool-approval-dialog-hover-border-color: rgb(1, 2, 3); --lr-color-border: rgb(40, 50, 60)"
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
      expect(getComputedStyle(ta).borderTopColor).to.equal('rgb(40, 50, 60)');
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
      html`<lr-tool-approval-dialog tool-name="web_search" .args=${ARGS}></lr-tool-approval-dialog>`,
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
      html`<lr-tool-approval-dialog tool-name="web_search" .args=${ARGS}></lr-tool-approval-dialog>`,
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

    expect([el.spellcheck, el.autocapitalize, el.autoCorrect, el.autocomplete, el.wrap]).to.deep.equal([
      true,
      'sentences',
      'on',
      'on',
      'hard',
    ]);

    el.removeAttribute('spellcheck');
    el.removeAttribute('autocapitalize');
    el.removeAttribute('autocorrect');
    el.removeAttribute('autocomplete');
    el.removeAttribute('wrap');
    await el.updateComplete;

    expect([el.spellcheck, el.autocapitalize, el.autoCorrect, el.autocomplete, el.wrap]).to.deep.equal([
      false,
      'off',
      'off',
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

describe('focus management', () => {
  it('moves focus to the Deny button (not Approve) when opened', async () => {
    const el = (await fixture(
      html`<lr-tool-approval-dialog tool-name="web_search" .args=${ARGS}></lr-tool-approval-dialog>`,
    )) as LyraToolApprovalDialog;
    el.open = true;
    await el.updateComplete;

    expect((el.shadowRoot!.activeElement) === (denyButton(el))).to.equal(true);
  });

  it('moves focus into the textarea when Edit is clicked', async () => {
    const el = (await fixture(
      html`<lr-tool-approval-dialog tool-name="web_search" .args=${ARGS} open></lr-tool-approval-dialog>`,
    )) as LyraToolApprovalDialog;
    editButton(el).click();
    await el.updateComplete;

    expect((el.shadowRoot!.activeElement) === (textarea(el))).to.equal(true);
  });

  it('bridges editor focus and blur as bubbling, composed host events', async () => {
    const el = (await fixture(html`
      <lr-tool-approval-dialog open tool-name="web_search" .args=${ARGS}></lr-tool-approval-dialog>
    `)) as LyraToolApprovalDialog;
    editButton(el).click();
    await el.updateComplete;
    const editor = textarea(el);
    editor.blur();

    const focusPromise = oneEvent(el, 'focus');
    editor.focus();
    const focusEvent = await focusPromise;
    expect(focusEvent.bubbles).to.be.true;
    expect(focusEvent.composed).to.be.true;

    const blurPromise = oneEvent(el, 'blur');
    editor.blur();
    const blurEvent = await blurPromise;
    expect(blurEvent.bubbles).to.be.true;
    expect(blurEvent.composed).to.be.true;
  });

  it('refocuses the Deny button (keeping the trap engaged) when readonly is turned on while the textarea has focus', async () => {
    const el = (await fixture(
      html`<lr-tool-approval-dialog tool-name="web_search" .args=${ARGS} open></lr-tool-approval-dialog>`,
    )) as LyraToolApprovalDialog;
    editButton(el).click();
    await el.updateComplete;
    expect((el.shadowRoot!.activeElement) === (textarea(el))).to.equal(true);

    el.readonly = true;
    await el.updateComplete;

    // Focus lands back on Deny instead of falling through to <body> -- see
    // updated()'s editing-turned-off branch.
    expect((el.shadowRoot!.activeElement) === (denyButton(el))).to.equal(true);

    // And the trap as a whole is still fully engaged afterwards: Tab from
    // the last focusable element still wraps back to the first. That would
    // not hold if focus had silently fallen through to <body> instead --
    // <body> matches neither the trap's first nor last element, so the
    // keydown handler would never call preventDefault at all and a real Tab
    // press would escape the panel entirely.
    approveButton(el).focus();
    const tabForward = new KeyboardEvent('keydown', { key: 'Tab', bubbles: true, cancelable: true });
    document.dispatchEvent(tabForward);
    expect(tabForward.defaultPrevented).to.be.true;
  });

  it('returns focus to the element that was focused before the dialog opened', async () => {
    const trigger = document.createElement('button');
    trigger.textContent = 'open';
    document.body.appendChild(trigger);
    trigger.focus();

    const el = (await fixture(
      html`<lr-tool-approval-dialog tool-name="web_search" .args=${ARGS}></lr-tool-approval-dialog>`,
    )) as LyraToolApprovalDialog;
    el.open = true;
    await el.updateComplete;
    expect((el.shadowRoot!.activeElement) === (denyButton(el))).to.equal(true);

    el.close('api');
    await el.updateComplete;
    expect((document.activeElement) === (trigger)).to.equal(true);

    trigger.remove();
  });

  it('moves focus back to Deny and preserves the original opener on synchronous close-then-reopen', async () => {
    const trigger = document.createElement('button');
    trigger.type = 'button';
    trigger.textContent = 'open';
    document.body.appendChild(trigger);
    trigger.focus();

    const el = await fixture<LyraToolApprovalDialog>(
      html`<lr-tool-approval-dialog proposal-key="p1" tool-name="web_search" .args=${ARGS}></lr-tool-approval-dialog>`,
    );
    try {
      el.open = true;
      await el.updateComplete;
      expect(el.shadowRoot!.activeElement === denyButton(el)).to.equal(true);

      el.addEventListener(
        'lr-close',
        () => {
          el.proposalKey = 'p2';
          el.toolName = 'delete_file';
          el.args = { path: '/tmp/example' };
          el.open = true;
        },
        { once: true },
      );

      approveButton(el).focus();
      expect(el.shadowRoot!.activeElement === approveButton(el)).to.equal(true);
      approveButton(el).click();
      await el.updateComplete;

      expect(el.open).to.equal(true);
      expect(el.toolName).to.equal('delete_file');
      expect(el.shadowRoot!.activeElement === denyButton(el)).to.equal(true);

      el.close('deny');
      await el.updateComplete;
      expect(el.open).to.equal(false);
      expect(document.activeElement === trigger).to.equal(true);
    } finally {
      el.open = false;
      await el.updateComplete;
      trigger.remove();
    }
  });

  for (const route of ['waitUntil', 'preventDefault'] as const) {
    for (const reopenOn of ['lr-close', 'lr-decision-settled'] as const) {
      it(`focuses Deny, not Approve, when ${reopenOn} reopens after a pending approval (${route})`, async () => {
        const trigger = document.createElement('button');
        trigger.type = 'button';
        trigger.textContent = 'open';
        document.body.appendChild(trigger);
        trigger.focus();
        const el = await fixture<LyraToolApprovalDialog>(
          html`<lr-tool-approval-dialog proposal-key="p1" tool-name="web_search" .args=${ARGS}></lr-tool-approval-dialog>`,
        );
        try {
          el.open = true;
          await el.updateComplete;
          let finish!: () => void;
          el.addEventListener('lr-approve-request', (event) => {
            if (route === 'waitUntil') {
              event.detail.waitUntil(new Promise<void>((resolve) => { finish = resolve; }));
            } else {
              event.preventDefault();
              finish = () => el.close('approve');
            }
          }, { once: true });
          approveButton(el).focus();
          approveButton(el).click();
          await el.updateComplete;
          await Promise.all([denyButton(el).updateComplete, approveButton(el).updateComplete]);
          expect(el.pendingAction).to.equal('approve');
          expect(el.shadowRoot!.activeElement === approveButton(el), 'the pending button keeps focus').to.equal(true);

          let reopened = false;
          el.addEventListener(reopenOn, () => {
            reopened = true;
            el.proposalKey = 'p2';
            el.toolName = 'delete_file';
            el.open = true;
          }, { once: true });
          finish();
          await waitUntil(() => reopened, 'the second proposal opened');
          await el.updateComplete;
          await Promise.all([denyButton(el).updateComplete, approveButton(el).updateComplete]);
          await new Promise((resolve) => requestAnimationFrame(resolve));

          expect(el.open).to.equal(true);
          expect((el.shadowRoot!.activeElement as HTMLElement | null)?.getAttribute('part')).to.equal('deny-button');
          expect(denyButton(el).shadowRoot!.activeElement !== null, 'the native Deny button holds focus').to.equal(true);

          el.close('deny');
          await el.updateComplete;
          expect(document.activeElement === trigger).to.equal(true);
        } finally {
          el.open = false;
          await el.updateComplete;
          trigger.remove();
        }
      });
    }
  }

  it('returns focus to an opener the host re-shows only after lr-close', async () => {
    const el = (await fixture(
      html`<lr-tool-approval-dialog tool-name="web_search" .args=${ARGS}></lr-tool-approval-dialog>`,
    )) as LyraToolApprovalDialog;
    await expectFocusReturnsToReshownOpener({
      host: el,
      closeEvent: 'lr-close',
      open: async () => {
        el.open = true;
        await el.updateComplete;
      },
      close: async () => {
        el.close('api');
        await el.updateComplete;
      },
    });
  });

  it('traps Tab focus inside the panel, wrapping last->first and first->last, excluding a disabled Approve', async () => {
    const el = (await fixture(
      html`<lr-tool-approval-dialog tool-name="web_search" .args=${ARGS} open></lr-tool-approval-dialog>`,
    )) as LyraToolApprovalDialog;
    editButton(el).click();
    await el.updateComplete;
    setTextareaValue(el, '{ not valid json');
    await el.updateComplete;
    expect(approveButton(el).disabled).to.be.true;

    const last = editButton(el); // Approve is disabled and therefore excluded from the trap
    last.focus();
    const tabForward = new KeyboardEvent('keydown', { key: 'Tab', bubbles: true, cancelable: true });
    document.dispatchEvent(tabForward);
    expect(tabForward.defaultPrevented).to.be.true;
    expect((el.shadowRoot!.activeElement) === (textarea(el))).to.equal(true);

    const tabBackward = new KeyboardEvent('keydown', {
      key: 'Tab',
      shiftKey: true,
      bubbles: true,
      cancelable: true,
    });
    document.dispatchEvent(tabBackward);
    expect(tabBackward.defaultPrevented).to.be.true;
    expect((el.shadowRoot!.activeElement) === (last)).to.equal(true);
  });

  it('includes the Approve button in the trap once its content is valid JSON again', async () => {
    const el = (await fixture(
      html`<lr-tool-approval-dialog tool-name="web_search" .args=${ARGS} open></lr-tool-approval-dialog>`,
    )) as LyraToolApprovalDialog;
    editButton(el).click();
    await el.updateComplete;
    // The freshly-stringified original args are always valid JSON, so Approve starts enabled.
    expect(approveButton(el).disabled).to.be.false;

    approveButton(el).focus();
    const tabForward = new KeyboardEvent('keydown', { key: 'Tab', bubbles: true, cancelable: true });
    document.dispatchEvent(tabForward);
    expect(tabForward.defaultPrevented).to.be.true;
    // Approve is the last focusable element while editing, so forward-Tab from it wraps to the first (the textarea).
    expect((el.shadowRoot!.activeElement) === (textarea(el))).to.equal(true);
  });

  it('traps Tab/Shift+Tab at the json-viewer body content, whose real focusable target lives in its own shadow root', async () => {
    const el = (await fixture(
      html`<lr-tool-approval-dialog tool-name="web_search" .args=${ARGS} open></lr-tool-approval-dialog>`,
    )) as LyraToolApprovalDialog;
    const viewer = el.shadowRoot!.querySelector('[part="args-view"]') as HTMLElement;
    const rootToggle = viewer.shadowRoot!.querySelector('[part="toggle"]') as HTMLElement;

    rootToggle.focus();
    const tabBackward = new KeyboardEvent('keydown', { key: 'Tab', shiftKey: true, bubbles: true, cancelable: true });
    document.dispatchEvent(tabBackward);
    expect(tabBackward.defaultPrevented).to.be.true;
    // The json-viewer's own toggle button is the first focusable element in the panel, so Shift+Tab from it wraps to the last (Approve).
    expect((el.shadowRoot!.activeElement) === (approveButton(el))).to.equal(true);

    const tabForward = new KeyboardEvent('keydown', { key: 'Tab', bubbles: true, cancelable: true });
    document.dispatchEvent(tabForward);
    expect(tabForward.defaultPrevented).to.be.true;
    // `el.shadowRoot.activeElement` does not drill into a further-nested shadow
    // root -- per spec it reports the *host* of the nested tree containing the
    // real focus target (`viewer`), not `rootToggle` itself, even though the
    // component's own getActiveElement() (used for the actual Tab-trap logic)
    // does drill all the way down.
    expect((el.shadowRoot!.activeElement) === (viewer)).to.equal(true);
  });
});

describe('scroll lock', () => {
  it('locks document scroll while open and releases it on close', async () => {
    const el = (await fixture(
      html`<lr-tool-approval-dialog></lr-tool-approval-dialog>`,
    )) as LyraToolApprovalDialog;
    el.open = true;
    await el.updateComplete;
    expect(document.documentElement.style.overflow).to.equal('hidden');

    el.close('api');
    await el.updateComplete;
    expect(document.documentElement.style.overflow).to.equal('');
  });

  it('releases the scroll lock on disconnect while open', async () => {
    const el = (await fixture(
      html`<lr-tool-approval-dialog open></lr-tool-approval-dialog>`,
    )) as LyraToolApprovalDialog;
    await el.updateComplete;
    expect(document.documentElement.style.overflow).to.equal('hidden');

    el.remove();

    expect(document.documentElement.style.overflow).to.equal('');
  });

  it('restores the scroll lock and keydown trap when reparented while still open', async () => {
    const el = (await fixture(
      html`<lr-tool-approval-dialog open></lr-tool-approval-dialog>`,
    )) as LyraToolApprovalDialog;
    await el.updateComplete;
    expect(document.documentElement.style.overflow).to.equal('hidden');

    const otherContainer = document.createElement('div');
    document.body.appendChild(otherContainer);
    otherContainer.appendChild(el); // reparenting an already-connected node fires disconnectedCallback then connectedCallback synchronously
    expect(el.open).to.be.true;
    expect(document.documentElement.style.overflow).to.equal('hidden');

    document.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape' }));
    await el.updateComplete;

    expect(el.open).to.be.false;
    expect(document.documentElement.style.overflow).to.equal('');

    otherContainer.remove();
  });
});

describe('localization', () => {
  it('defaults the heading, generic tool-name fallback, and args-editor label to English', async () => {
    const el = (await fixture(
      html`<lr-tool-approval-dialog .args=${ARGS} open></lr-tool-approval-dialog>`,
    )) as LyraToolApprovalDialog;
    expect(el.shadowRoot!.querySelector('h2')!.textContent!.trim()).to.equal('Approve tool call?');

    editButton(el).click();
    await el.updateComplete;
    expect(textarea(el).getAttribute('aria-label')).to.equal('Tool call arguments (JSON)');
  });

  it('localizes the heading and generic tool-name fallback via this.localize()', async () => {
    const el = (await fixture(
      html`<lr-tool-approval-dialog
        .args=${ARGS}
        open
        .strings=${{ toolApprovalHeading: 'Approuver l’appel {tool} ?', toolApprovalGenericTool: 'outil' }}
      ></lr-tool-approval-dialog>`,
    )) as LyraToolApprovalDialog;
    const heading = el.shadowRoot!.querySelector('h2')!;
    expect(heading.textContent!.trim()).to.equal('Approuver l’appel outil ?');
    expect(heading.querySelector('[part="tool-name"]')!.textContent).to.equal('outil');
  });

  it('renders repeated heading placeholders and does not append a tool omitted by the translation', async () => {
    const repeated = (await fixture(html`
      <lr-tool-approval-dialog
        tool-name="search"
        .strings=${{ toolApprovalHeading: '{tool} then {tool}?' }}
      ></lr-tool-approval-dialog>
    `)) as LyraToolApprovalDialog;
    const repeatedHeading = repeated.shadowRoot!.querySelector('h2')!;
    expect(repeatedHeading.textContent!.trim()).to.equal('search then search?');
    expect(repeatedHeading.querySelectorAll('[part="tool-name"]')).to.have.length(2);

    const omitted = (await fixture(html`
      <lr-tool-approval-dialog
        tool-name="search"
        .strings=${{ toolApprovalHeading: 'Proceed?' }}
      ></lr-tool-approval-dialog>
    `)) as LyraToolApprovalDialog;
    const omittedHeading = omitted.shadowRoot!.querySelector('h2')!;
    expect(omittedHeading.textContent!.trim()).to.equal('Proceed?');
    expect(omittedHeading.querySelector('[part="tool-name"]') === null).to.be.true;
  });

  it('does not use the generic tool-name fallback once tool-name is set', async () => {
    const el = (await fixture(
      html`<lr-tool-approval-dialog
        tool-name="web_search"
        .args=${ARGS}
        open
        .strings=${{ toolApprovalGenericTool: 'outil' }}
      ></lr-tool-approval-dialog>`,
    )) as LyraToolApprovalDialog;
    expect(el.shadowRoot!.querySelector('[part="tool-name"]')!.textContent).to.equal('web_search');
  });

  it('localizes the args-editor aria-label via this.localize()', async () => {
    const el = (await fixture(
      html`<lr-tool-approval-dialog
        .args=${ARGS}
        open
        .strings=${{ toolApprovalArgsLabel: 'Arguments de l’appel (JSON)' }}
      ></lr-tool-approval-dialog>`,
    )) as LyraToolApprovalDialog;
    editButton(el).click();
    await el.updateComplete;
    expect(textarea(el).getAttribute('aria-label')).to.equal('Arguments de l’appel (JSON)');
  });

  it('defaults the Deny/Edit/Approve button labels to English', async () => {
    const el = (await fixture(
      html`<lr-tool-approval-dialog .args=${ARGS} open></lr-tool-approval-dialog>`,
    )) as LyraToolApprovalDialog;
    expect(denyButton(el).textContent!.trim()).to.equal('Deny');
    expect(editButton(el).textContent!.trim()).to.equal('Edit');
    expect(approveButton(el).textContent!.trim()).to.equal('Approve');
  });

  it('localizes the Deny/Approve button labels via this.localize()', async () => {
    const el = (await fixture(
      html`<lr-tool-approval-dialog
        .args=${ARGS}
        open
        .strings=${{ deny: 'Refuser', approve: 'Approuver' }}
      ></lr-tool-approval-dialog>`,
    )) as LyraToolApprovalDialog;
    expect(denyButton(el).textContent!.trim()).to.equal('Refuser');
    expect(approveButton(el).textContent!.trim()).to.equal('Approuver');
  });

  it('localizes the Edit/Cancel toggle button label via this.localize(), reusing the shared "cancel" key while editing', async () => {
    const el = (await fixture(
      html`<lr-tool-approval-dialog
        .args=${ARGS}
        open
        .strings=${{ edit: 'Modifier', cancel: 'Annuler' }}
      ></lr-tool-approval-dialog>`,
    )) as LyraToolApprovalDialog;
    expect(editButton(el).textContent!.trim()).to.equal('Modifier');

    editButton(el).click();
    await el.updateComplete;
    expect(editButton(el).textContent!.trim()).to.equal('Annuler');
  });

  it('localizes the invalid-JSON error message via this.localize() instead of rendering the raw engine SyntaxError', async () => {
    const el = (await fixture(
      html`<lr-tool-approval-dialog
        .args=${ARGS}
        open
        .strings=${{ invalidJson: 'JSON invalide.' }}
      ></lr-tool-approval-dialog>`,
    )) as LyraToolApprovalDialog;
    editButton(el).click();
    await el.updateComplete;

    // A real, ordinary invalid-JSON edit -- JSON.parse always throws a real
    // SyntaxError for this, and the browser-engine-specific raw message
    // (e.g. V8's "Unexpected token } in JSON at position 42") must never
    // reach the DOM; only the localized string should.
    setTextareaValue(el, '{ anything }');
    await el.updateComplete;

    const error = el.shadowRoot!.querySelector('[part="error"]') as HTMLElement;
    expect(error.textContent).to.equal('JSON invalide.');
    el.strings = { invalidJson: 'Correct the JSON draft.' };
    await el.updateComplete;
    expect(error.textContent).to.equal('Correct the JSON draft.');
  });

  it('shows the default English localized invalid-JSON message (not a raw engine SyntaxError) when no locale is registered', async () => {
    const el = (await fixture(
      html`<lr-tool-approval-dialog .args=${ARGS} open></lr-tool-approval-dialog>`,
    )) as LyraToolApprovalDialog;
    editButton(el).click();
    await el.updateComplete;

    setTextareaValue(el, '{ not valid json');
    await el.updateComplete;

    const error = el.shadowRoot!.querySelector('[part="error"]') as HTMLElement;
    expect(error.textContent).to.equal('Invalid JSON.');
  });
});

describe('deny/approve as lr-button', () => {
  it('renders Deny/Approve as lr-button with variant="neutral"/"brand" (no tone property on this component)', async () => {
    const el = (await fixture(
      html`<lr-tool-approval-dialog tool-name="web_search" .args=${ARGS} open></lr-tool-approval-dialog>`,
    )) as LyraToolApprovalDialog;
    const deny = denyButton(el);
    const approve = approveButton(el);
    expect(deny.tagName.toLowerCase()).to.equal('lr-button');
    expect(approve.tagName.toLowerCase()).to.equal('lr-button');
    expect(deny.variant).to.equal('neutral');
    expect(approve.variant).to.equal('brand');
  });

  it('matches the pre-swap Deny/Approve colors via lr-button computed styles (visual-parity regression guard)', async () => {
    const toRgb = (color: string) => {
      const probe = document.createElement('span');
      probe.style.color = color;
      document.body.appendChild(probe);
      const rgb = getComputedStyle(probe).color;
      probe.remove();
      return rgb;
    };
    const el = (await fixture(
      html`<lr-tool-approval-dialog tool-name="web_search" .args=${ARGS} open></lr-tool-approval-dialog>`,
    )) as LyraToolApprovalDialog;
    const resolve = (token: string) => getComputedStyle(el).getPropertyValue(token).trim();
    const denyBase = denyButton(el).shadowRoot!.querySelector('[part~="base"]') as HTMLElement;
    const approveBase = approveButton(el).shadowRoot!.querySelector('[part~="base"]') as HTMLElement;
    // Deny is variant="neutral" appearance="outlined": no fill, so it recedes against the dialog
    // panel, with --lr-color-text for the label. Declared on the button, not inherited -- when
    // lr-button's default appearance became "accent" in 8.0.0, inheriting it would have turned the
    // SAFE action into the loud one.
    expect(getComputedStyle(denyBase).backgroundColor).to.equal('rgba(0, 0, 0, 0)');
    expect(getComputedStyle(denyBase).color).to.equal(toRgb(resolve('--lr-color-text')));
    expect(getComputedStyle(approveBase).backgroundColor).to.equal(toRgb(resolve('--lr-color-brand')));
    expect(getComputedStyle(approveBase).color).to.equal(toRgb(resolve('--lr-color-on-brand')));
  });

  it('exposes the internal lr-button parts to a consumer through exportparts', async () => {
    const sheet = document.createElement('style');
    sheet.textContent = `
      lr-tool-approval-dialog.consumer-probe::part(deny-button-base) { letter-spacing: 3px; }
      lr-tool-approval-dialog.consumer-probe::part(approve-button-base) { letter-spacing: 5px; }
    `;
    document.head.append(sheet);
    try {
      const el = (await fixture(
        html`<lr-tool-approval-dialog class="consumer-probe" tool-name="web_search" .args=${ARGS} open></lr-tool-approval-dialog>`,
      )) as LyraToolApprovalDialog;
      const deny = denyButton(el);
      const approve = approveButton(el);
      expect(deny.getAttribute('exportparts')).to.include('button:deny-button-base');
      expect(approve.getAttribute('exportparts')).to.include('button:approve-button-base');
      deny.setAttribute('exportparts', 'button:deny-button-base');
      approve.setAttribute('exportparts', 'button:approve-button-base');
      const denyBase = deny.shadowRoot!.querySelector('[part~="button"]') as HTMLElement;
      const approveBase = approve.shadowRoot!.querySelector('[part~="button"]') as HTMLElement;
      expect(getComputedStyle(denyBase).letterSpacing).to.equal('3px');
      expect(getComputedStyle(approveBase).letterSpacing).to.equal('5px');
    } finally {
      sheet.remove();
    }
  });
});

describe('async pending decisions', () => {
  it('freezes the editor and Edit/Cancel affordance while a decision is pending', async () => {
    const el = (await fixture(
      html`<lr-tool-approval-dialog open tool-name="search" .args=${{ q: 'one' }}></lr-tool-approval-dialog>`,
    )) as LyraToolApprovalDialog;
    editButton(el).click();
    await el.updateComplete;
    el.addEventListener('lr-approve-request', (event) => event.preventDefault(), { once: true });
    approveButton(el).click();
    await el.updateComplete;
    expect(textarea(el).readOnly).to.be.true;
    expect(editButton(el).disabled).to.be.true;
  });
  it('lr-approve-request/lr-deny-request are cancelable; preventDefault() sets pendingAction instead of closing', async () => {
    const approveEl = (await fixture(
      html`<lr-tool-approval-dialog tool-name="web_search" .args=${ARGS} open></lr-tool-approval-dialog>`,
    )) as LyraToolApprovalDialog;
    approveEl.addEventListener('lr-approve-request', (e) => e.preventDefault());
    let approveClosed = false;
    approveEl.addEventListener('lr-close', () => (approveClosed = true));
    approveButton(approveEl).click();
    await approveEl.updateComplete;
    expect(approveEl.pendingAction).to.equal('approve');
    expect(approveEl.hasAttribute('pending-action')).to.be.true;
    expect(approveEl.open).to.be.true;
    expect(approveClosed).to.be.false;

    const denyEl = (await fixture(
      html`<lr-tool-approval-dialog tool-name="web_search" open light-dismiss></lr-tool-approval-dialog>`,
    )) as LyraToolApprovalDialog;
    denyEl.addEventListener('lr-deny-request', (e) => e.preventDefault());
    let denyClosed = false;
    denyEl.addEventListener('lr-close', () => (denyClosed = true));
    denyButton(denyEl).click();
    await denyEl.updateComplete;
    expect(denyEl.pendingAction).to.equal('deny');
    expect(denyEl.open).to.be.true;
    expect(denyClosed).to.be.false;
  });

  it('waitUntil() holds the dialog pending, then closes and settles on resolution', async () => {
    const el = (await fixture(
      html`<lr-tool-approval-dialog tool-name="web_search" .args=${ARGS} open></lr-tool-approval-dialog>`,
    )) as LyraToolApprovalDialog;
    let resolve!: () => void;
    el.addEventListener('lr-approve-request', (e) => {
      (e as CustomEvent).detail.waitUntil(new Promise<void>((r) => (resolve = r)));
    });
    const decisions: string[] = [];
    el.addEventListener('lr-decision-settled', (e) => decisions.push((e as CustomEvent).detail.decision));
    approveButton(el).click();
    await el.updateComplete;
    expect(el.pendingAction).to.equal('approve');
    expect(el.open).to.be.true;
    expect(decisions.length).to.equal(0);
    resolve();
    await waitUntil(() => !el.open);
    expect(decisions).to.deep.equal(['approved']);
  });

  it('a rejected waitUntil() promise bounces back to the undecided state', async () => {
    const el = (await fixture(
      html`<lr-tool-approval-dialog tool-name="web_search" open></lr-tool-approval-dialog>`,
    )) as LyraToolApprovalDialog;
    el.addEventListener('lr-deny-request', (e) => {
      (e as CustomEvent).detail.waitUntil(Promise.reject(new Error('nope')));
    });
    let settled = false;
    el.addEventListener('lr-decision-settled', () => (settled = true));
    denyButton(el).click();
    await waitUntil(() => el.pendingAction === null);
    await el.updateComplete;
    expect(el.open).to.be.true;
    expect(settled).to.be.false;
  });

  it('shows loading on the pending button and disables the other one', async () => {
    const el = (await fixture(
      html`<lr-tool-approval-dialog tool-name="web_search" .args=${ARGS} open></lr-tool-approval-dialog>`,
    )) as LyraToolApprovalDialog;
    el.addEventListener('lr-approve-request', (e) => e.preventDefault());
    approveButton(el).click();
    await el.updateComplete;
    expect(approveButton(el).loading).to.be.true;
    expect(approveButton(el).disabled).to.be.false;
    expect(denyButton(el).loading).to.be.false;
    expect(denyButton(el).disabled).to.be.true;
  });

  it('finalizes normally when the host calls close("approve") after preventDefault()', async () => {
    const el = (await fixture(
      html`<lr-tool-approval-dialog tool-name="web_search" .args=${ARGS} open></lr-tool-approval-dialog>`,
    )) as LyraToolApprovalDialog;
    el.addEventListener('lr-approve-request', (e) => e.preventDefault());
    approveButton(el).click();
    await el.updateComplete;
    expect(el.pendingAction).to.equal('approve');

    const closeListener = oneEvent(el, 'lr-close');
    el.close('approve');
    const { detail } = await closeListener;
    expect(detail).to.deep.equal({ reason: 'approve' });
    expect(el.open).to.be.false;
  });

  it('a listener that vetoes and clears pending itself synchronously wins over the built-in fallback', async () => {
    // Regression: onApprove()/onDeny() used to dispatch lr-approve-request/lr-deny-request synchronously, then
    // unconditionally overwrite `pending` with their own built-in value -- clobbering whatever a
    // synchronous listener had just set (e.g. a listener that resolves out of band and bounces
    // pending straight back to null instead of ever wanting the loading/disabled pending
    // presentation).
    const el = (await fixture(
      html`<lr-tool-approval-dialog tool-name="web_search" .args=${ARGS} open></lr-tool-approval-dialog>`,
    )) as LyraToolApprovalDialog;
    el.addEventListener('lr-approve-request', (e) => {
      e.preventDefault();
      el.pendingAction = null;
    });
    approveButton(el).click();
    await el.updateComplete;
    expect(el.pendingAction).to.equal(null);
    expect(el.open).to.be.true;
    // Both controls stay enabled and interactive -- the built-in pending presentation never landed.
    expect(denyButton(el).disabled).to.be.false;
    expect(approveButton(el).disabled).to.be.false;
    expect(approveButton(el).loading).to.be.false;
  });

  it('bounces back to the undecided, both-buttons-enabled state when pending is reset to null', async () => {
    const el = (await fixture(
      html`<lr-tool-approval-dialog tool-name="web_search" open></lr-tool-approval-dialog>`,
    )) as LyraToolApprovalDialog;
    el.addEventListener('lr-deny-request', (e) => e.preventDefault());
    denyButton(el).click();
    await el.updateComplete;
    expect(el.pendingAction).to.equal('deny');

    el.pendingAction = null;
    await el.updateComplete;
    expect(denyButton(el).loading).to.be.false;
    expect(denyButton(el).disabled).to.be.false;
    expect(approveButton(el).loading).to.be.false;
    expect(approveButton(el).disabled).to.be.false;
    expect(el.open).to.be.true;
  });

  it('suppresses Escape/backdrop dismissal while pending, and restores it once pending clears', async () => {
    const el = (await fixture(
      html`<lr-tool-approval-dialog tool-name="web_search" open></lr-tool-approval-dialog>`,
    )) as LyraToolApprovalDialog;
    el.addEventListener('lr-deny-request', (e) => e.preventDefault());
    denyButton(el).click();
    await el.updateComplete;
    expect(el.pendingAction).to.equal('deny');

    let closed = false;
    el.addEventListener('lr-close', () => (closed = true));
    document.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape' }));
    await el.updateComplete;
    expect(closed).to.be.false;
    expect(el.open).to.be.true;

    (el.shadowRoot!.querySelector('[part="backdrop"]') as HTMLElement).click();
    await el.updateComplete;
    expect(closed).to.be.false;
    expect(el.open).to.be.true;

    el.pendingAction = null;
    await el.updateComplete;
    document.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape' }));
    await el.updateComplete;
    expect(closed).to.be.true;
    expect(el.open).to.be.false;
  });

  it('resets a stuck pending state back to null every time the dialog re-opens', async () => {
    const el = (await fixture(
      html`<lr-tool-approval-dialog tool-name="web_search" open></lr-tool-approval-dialog>`,
    )) as LyraToolApprovalDialog;
    el.addEventListener('lr-deny-request', (e) => e.preventDefault());
    denyButton(el).click();
    await el.updateComplete;
    expect(el.pendingAction).to.equal('deny');

    el.close('api'); // host abandons without ever resolving the pending decision
    await el.updateComplete;
    el.open = true;
    await el.updateComplete;

    expect(el.pendingAction).to.equal(null);
    expect(denyButton(el).loading).to.be.false;
  });

  it('defaults pendingAction to null and leaves the synchronous approve/deny path unchanged when never touched', async () => {
    const el = (await fixture(
      html`<lr-tool-approval-dialog tool-name="web_search" .args=${ARGS} open></lr-tool-approval-dialog>`,
    )) as LyraToolApprovalDialog;
    expect(el.pendingAction).to.equal(null);
    expect(el.hasAttribute('pending-action')).to.be.false;
    const approveListener = oneEvent(el, 'lr-approve-request');
    const closeListener = oneEvent(el, 'lr-close');
    approveButton(el).click();
    await approveListener;
    const { detail } = await closeListener;
    expect(detail).to.deep.equal({ reason: 'approve' });
    expect(el.pendingAction).to.equal(null);
  });

  it('is accessible while a decision is pending (loading + disabled lr-button still expose a valid name/state)', async () => {
    const el = (await fixture(
      html`<lr-tool-approval-dialog tool-name="web_search" .args=${ARGS} open></lr-tool-approval-dialog>`,
    )) as LyraToolApprovalDialog;
    el.addEventListener('lr-approve-request', (e) => e.preventDefault());
    approveButton(el).click();
    await el.updateComplete;
    // Prove the pending state actually landed before checking accessibility -- otherwise this
    // would pass vacuously against the ordinary undecided render.
    expect(el.pendingAction).to.equal('approve');
    expect(approveButton(el).loading).to.be.true;
    await expect(el).to.be.accessible();
  });

  it('a listener that vetoes and sets its own out-of-band pending value synchronously wins over the built-in fallback', async () => {
    // Regression: onApprove/onDeny used to dispatch lr-approve-request/lr-deny-request synchronously, then
    // unconditionally overwrite `pending` with their own built-in value -- clobbering whatever a
    // synchronous listener had just set. Unlike lr-confirm-bar, nothing else in this component
    // reconciled it. `pending` is guaranteed `null` immediately before dispatch (the guard at the
    // top of onApprove/onDeny returns early otherwise), so a listener setting it to anything other
    // than `'approve'` here proves the built-in fallback below was skipped rather than having
    // harmlessly re-applied the same value.
    const el = (await fixture(
      html`<lr-tool-approval-dialog tool-name="web_search" .args=${ARGS} open></lr-tool-approval-dialog>`,
    )) as LyraToolApprovalDialog;
    el.addEventListener('lr-approve-request', (e) => {
      e.preventDefault();
      el.pendingAction = 'deny';
    });
    approveButton(el).click();
    await el.updateComplete;
    expect(el.pendingAction).to.equal('deny');
    expect(el.open).to.be.true;
  });

  it('a listener that vetoes and finalizes the decision itself synchronously (via close()) wins over the built-in fallback', async () => {
    const el = (await fixture(
      html`<lr-tool-approval-dialog tool-name="web_search" open></lr-tool-approval-dialog>`,
    )) as LyraToolApprovalDialog;
    let closeReason: string | undefined;
    el.addEventListener('lr-close', (e) => (closeReason = (e as CustomEvent<{ reason: string }>).detail.reason));
    el.addEventListener('lr-deny-request', (e) => {
      e.preventDefault();
      el.close('deny');
    });
    denyButton(el).click();
    await el.updateComplete;
    expect(el.open).to.be.false;
    expect(el.pendingAction).to.equal(null);
    expect(closeReason).to.equal('deny');
  });

  it('clears pendingAction, its reflected attribute, and draft state immediately on close or open = false', async () => {
    const viaWaitUntil = await fixture<LyraToolApprovalDialog>(
      html`<lr-tool-approval-dialog tool-name="web_search" .args=${ARGS} open></lr-tool-approval-dialog>`,
    );
    let resolve!: () => void;
    viaWaitUntil.addEventListener('lr-approve-request', (event) => {
      event.detail.waitUntil(new Promise<void>((done) => (resolve = done)));
    });
    approveButton(viaWaitUntil).click();
    await viaWaitUntil.updateComplete;
    expect(viaWaitUntil.pendingAction).to.equal('approve');
    expect(viaWaitUntil.hasAttribute('pending-action')).to.equal(true);
    resolve();
    await waitUntil(() => !viaWaitUntil.open);
    await viaWaitUntil.updateComplete;
    expect(viaWaitUntil.pendingAction).to.equal(null);
    expect(viaWaitUntil.hasAttribute('pending-action')).to.equal(false);

    const viaClose = await fixture<LyraToolApprovalDialog>(
      html`<lr-tool-approval-dialog tool-name="web_search" .args=${ARGS} open></lr-tool-approval-dialog>`,
    );
    editButton(viaClose).click();
    await viaClose.updateComplete;
    setTextareaValue(viaClose, '{"query": "edited"}');
    viaClose.addEventListener('lr-approve-request', (event) => event.preventDefault());
    let pendingDuringClose: LyraToolApprovalDialog['pendingAction'] = 'approve';
    let attrDuringClose = true;
    viaClose.addEventListener('lr-close', () => {
      pendingDuringClose = viaClose.pendingAction;
      attrDuringClose = viaClose.hasAttribute('pending-action');
    });
    approveButton(viaClose).click();
    await viaClose.updateComplete;
    expect(viaClose.pendingAction).to.equal('approve');
    expect(viaClose.hasAttribute('pending-action')).to.equal(true);
    viaClose.close('approve');
    expect(pendingDuringClose).to.equal(null);
    expect(attrDuringClose).to.equal(false);
    await viaClose.updateComplete;
    expect(viaClose.pendingAction).to.equal(null);
    expect(viaClose.hasAttribute('pending-action')).to.equal(false);
    expect(viaClose.shadowRoot!.querySelector('[part="args-editor"]') === null).to.equal(true);

    const viaOpenFalse = await fixture<LyraToolApprovalDialog>(
      html`<lr-tool-approval-dialog tool-name="web_search" .args=${ARGS} open></lr-tool-approval-dialog>`,
    );
    editButton(viaOpenFalse).click();
    await viaOpenFalse.updateComplete;
    setTextareaValue(viaOpenFalse, '{"query": "draft"}');
    viaOpenFalse.addEventListener('lr-deny-request', (event) => event.preventDefault());
    denyButton(viaOpenFalse).click();
    await viaOpenFalse.updateComplete;
    expect(viaOpenFalse.pendingAction).to.equal('deny');
    expect(viaOpenFalse.hasAttribute('pending-action')).to.equal(true);
    viaOpenFalse.open = false;
    await viaOpenFalse.updateComplete;
    expect(viaOpenFalse.pendingAction).to.equal(null);
    expect(viaOpenFalse.hasAttribute('pending-action')).to.equal(false);
    expect(viaOpenFalse.shadowRoot!.querySelector('[part="args-editor"]') === null).to.equal(true);
  });
});

it('is accessible while closed', async () => {
  const el = (await fixture(
    html`<lr-tool-approval-dialog tool-name="web_search" .args=${ARGS}></lr-tool-approval-dialog>`,
  )) as LyraToolApprovalDialog;
  await expect(el).to.be.accessible();
});

it('is accessible while open in the read-only view', async () => {
  const el = (await fixture(
    html`<lr-tool-approval-dialog tool-name="web_search" .args=${ARGS} open></lr-tool-approval-dialog>`,
  )) as LyraToolApprovalDialog;
  await el.updateComplete;
  await expect(el).to.be.accessible();
});

it('is accessible while open and editing, including with an invalid-JSON error shown', async () => {
  const el = (await fixture(
    html`<lr-tool-approval-dialog tool-name="web_search" .args=${ARGS} open></lr-tool-approval-dialog>`,
  )) as LyraToolApprovalDialog;
  editButton(el).click();
  await el.updateComplete;
  await expect(el).to.be.accessible();

  setTextareaValue(el, '{ not valid json');
  await el.updateComplete;
  await expect(el).to.be.accessible();
});

it('renders the disabled edit action with the shared disabled opacity token', async () => {
  const el = (await fixture(html`
    <lr-tool-approval-dialog tool-name="web_search" .args=${ARGS} open></lr-tool-approval-dialog>
  `)) as LyraToolApprovalDialog;
  const edit = editButton(el);
  edit.disabled = true;
  await el.updateComplete;
  await (edit as unknown as { updateComplete: Promise<unknown> }).updateComplete;
  const control = edit.shadowRoot!.querySelector<HTMLElement>('[part~="button"]')!;
  const expected = getComputedStyle(el).getPropertyValue('--lr-opacity-disabled').trim();
  expect(getComputedStyle(control).opacity).to.equal(expected);
  expect(getComputedStyle(control).opacity).not.to.equal('1');
});

it('reconciles a directly closed native carrier through one public API close', async () => {
  const wrapper = await fixture<HTMLDivElement>(html`<div>
    <dialog><button>Return</button></dialog>
    <lr-tool-approval-dialog tool-name="run_python" .args=${ARGS}></lr-tool-approval-dialog>
  </div>`);
  const native = wrapper.querySelector('dialog')!;
  const el = wrapper.querySelector('lr-tool-approval-dialog') as LyraToolApprovalDialog;
  const reasons: string[] = [];
  el.addEventListener('lr-close', (event) => reasons.push(event.detail.reason));
  try {
    native.showModal();
    el.show();
    await el.updateComplete;
    const carrier = el.shadowRoot!.querySelector('dialog')!;
    expect(carrier.open).to.equal(true);
    carrier.close();
    await waitUntil(() => !el.open);
    await el.updateComplete;
    expect(reasons).to.deep.equal(['api']);
    expect(carrier.open).to.equal(false);
    expect(el.hasAttribute('data-native-modal-active')).to.equal(false);
    expect(native.open).to.equal(true);
    await waitUntil(() => document.activeElement === native.querySelector('button'));
  } finally {
    el.close();
    await el.updateComplete;
    native.close();
  }
});

it('joins the top layer above an already open lr-dialog instead of opening beneath it', async () => {
  const wrapper = await fixture<HTMLDivElement>(html`<div>
    <lr-dialog open label="Settings"><p>Settings body</p></lr-dialog>
    <lr-tool-approval-dialog tool-name="run_shell" .args=${ARGS}></lr-tool-approval-dialog>
  </div>`);
  const settings = wrapper.querySelector('lr-dialog') as HTMLElement & { updateComplete: Promise<unknown> };
  await settings.updateComplete;
  const el = wrapper.querySelector('lr-tool-approval-dialog') as HTMLElement & { open: boolean; updateComplete: Promise<unknown> };
  el.open = true;
  await el.updateComplete;
  // A later top-layer entry paints above earlier ones (hit testing skips the inert dialog below).
  expect(settings.matches(':popover-open')).to.equal(true);
  expect(el.matches(':popover-open'), 'the newer modal joins the top layer above the open dialog').to.equal(true);
  el.open = false;
  await el.updateComplete;
  expect(el.matches(':popover-open'), 'closing leaves the top layer').to.equal(false);
});

it('keeps the JSON args editor left-to-right inside a right-to-left dialog', async () => {
  const el = (await fixture(
    html`<lr-tool-approval-dialog dir="rtl" open tool-name="web_search" .args=${{ query: 'x' }}></lr-tool-approval-dialog>`,
  )) as LyraToolApprovalDialog;
  editButton(el).click();
  await el.updateComplete;
  expect(getComputedStyle(textarea(el)).direction).to.equal('ltr');
});

it('keeps focus inside the dialog panel when leaving edit mode while disabled, and suppresses editor hover while disabled', async () => {
  const el = await fixture<LyraToolApprovalDialog>(html`
    <lr-tool-approval-dialog
      open
      data-lr-theme-scope
      tool-name="web_search"
      .args=${ARGS}
      style="--lr-tool-approval-dialog-hover-border-color: rgb(1, 2, 3); --lr-color-border: rgb(40, 50, 60)"
    ></lr-tool-approval-dialog>
  `);
  editButton(el).click();
  await el.updateComplete;
  el.disabled = true;
  await el.updateComplete;

  const ta = textarea(el);
  try {
    await hoverUntilMatched(ta, 'disabled editor hover check');
    expect(getComputedStyle(ta).borderTopColor).to.equal('rgb(40, 50, 60)');
  } finally {
    await resetMouse();
  }

  ta.focus();
  el.readonly = true;
  await el.updateComplete;
  expect(el.shadowRoot!.activeElement === el.shadowRoot!.querySelector('[part="panel"]')).to.equal(true);
});

it('paints a focus ring on an overflowing body when focused by keyboard', async () => {
  const manyArgs = Object.fromEntries(Array.from({ length: 120 }, (_, i) => [`k${i}`, 'value'.repeat(10)]));
  const el = await fixture<LyraToolApprovalDialog>(html`
    <lr-tool-approval-dialog open tool-name="write" .args=${manyArgs}></lr-tool-approval-dialog>
  `);
  const body = el.shadowRoot!.querySelector<HTMLElement>('[part="body"]')!;
  await waitUntil(() => body.getAttribute('tabindex') === '0', 'overflowing body becomes focusable');
  for (let step = 0; step < 6 && el.shadowRoot!.activeElement !== body; step++) {
    await sendKeys({ press: 'Tab' });
  }
  expect(el.shadowRoot!.activeElement === body).to.equal(true);
  expect(body.matches(':focus-visible')).to.equal(true);
  expect(getComputedStyle(body).outlineStyle).to.equal('solid');
});
