import { fixture, expect, oneEvent, html, waitUntil } from '@open-wc/testing';
import '../../lr-tool-approval-dialog.js';
import '../../lr-dialog.js';
import type { LyraToolApprovalDialog } from '../../lr-tool-approval-dialog.js';
import type { LyraJsonViewer } from '../../lr-json-viewer.js';
import { toRgba } from '../../../../test/color-contrast.js';
import { hoverUntilMatched, resetMouse } from '../../../../test/wtr-mouse.js';
import { sendKeys } from '@web/test-runner-commands';
import { ARGS, denyButton, editButton, approveButton, textarea, setTextareaValue } from '../../../../test/tool-approval-dialog-fixtures.js';

it('renders closed by default, deferring panel mount until first open and dropping role/aria-modal on close', async () => {
  const el = (await fixture(
    html`<lr-tool-approval-dialog tool-name="web_search" .args=${ARGS}></lr-tool-approval-dialog>`,
  )) as LyraToolApprovalDialog;
  expect(el.open).to.be.false;
  expect(el.hasAttribute('open')).to.be.false;
  expect(el.shadowRoot!.querySelector('[part="panel"]') === null).to.be.true;
  expect(el.shadowRoot!.querySelector('lr-json-viewer') === null).to.be.true;
  expect(el.shadowRoot!.querySelector('lr-button') === null).to.be.true;

  el.open = true;
  await el.updateComplete;
  el.open = false;
  await el.updateComplete;

  const panel = el.shadowRoot!.querySelector('[part="panel"]') as HTMLElement;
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
    html`<lr-tool-approval-dialog open tool-name="web_search"></lr-tool-approval-dialog>`,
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
  withName.open = false;
  await withName.updateComplete;

  const withoutName = (await fixture(
    html`<lr-tool-approval-dialog open></lr-tool-approval-dialog>`,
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
    html`<lr-tool-approval-dialog open tool-name="web_search" .args=${ARGS}></lr-tool-approval-dialog>`,
  )) as LyraToolApprovalDialog;
  const viewer = el.shadowRoot!.querySelector('[part="args-view"]') as LyraJsonViewer;
  expect(viewer).to.exist;
  expect(viewer.data).to.deep.equal(ARGS);
  expect((el.shadowRoot!.querySelector('[part="args-editor"]')) == null).to.be.true;
});

it('renders slotted footer content alongside the built-in action buttons', async () => {
  const el = (await fixture(
    html`<lr-tool-approval-dialog open><button slot="footer">Remember</button></lr-tool-approval-dialog>`,
  )) as LyraToolApprovalDialog;
  const slot = el.shadowRoot!.querySelector('slot[name="footer"]') as HTMLSlotElement;
  expect(slot.assignedElements().map((n) => n.textContent)).to.deep.equal(['Remember']);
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
      data-lr-surface="solid"
      data-lr-theme-scope
      tool-name="web_search"
      .args=${ARGS}
      style="--lr-tool-approval-dialog-hover-border-color: rgb(1, 2, 3); --lr-theme-color-surface-border: rgb(40, 50, 60)"
    ></lr-tool-approval-dialog>
  `);
  editButton(el).click();
  await el.updateComplete;
  el.disabled = true;
  await el.updateComplete;

  const ta = textarea(el);
  try {
    await hoverUntilMatched(ta, 'disabled editor hover check');
    expect(toRgba(getComputedStyle(ta).borderTopColor)).to.deep.equal([40, 50, 60, 255]);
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
