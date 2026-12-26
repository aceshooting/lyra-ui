import { expectDevWarning } from '../../../../test/expected-dev-warnings.js';
import { sendMouse, resetMouse } from '../../../../test/wtr-mouse.js';
import { pageOverflow } from '../../../../test/scroll-lock-state.js';
import { sendKeys } from '@web/test-runner-commands';
import { fixture, expect, oneEvent, html, waitUntil } from '@open-wc/testing';
import '../../lr-tool-result-dialog.js';
import '../../lr-dialog.js';
import type { LyraToolResultDialog } from '../../lr-tool-result-dialog.js';
import { expectLocaleFallback } from '../../../../test/expected-locale-fallbacks.js';
import { expectFocusReturnsToReshownOpener } from '../../../../test/hidden-opener.js';

// The tests below listen for removed events to prove that they are not sent.
expectDevWarning('lyra-retired:lr-tool-result-dialog:event:lr-after-maximize-change');

// Locale formatting and RTL fixtures deliberately retain the unregistered English messages.
expectLocaleFallback('de-DE', [
  'close',
  'durationSeconds',
  'maximize',
  'statusPending',
  'toolCall',
]);

// A stand-in for a slotted component (e.g. lr-tab-group) whose real focusable
// target lives inside its own shadow root rather than the host tag's
// light-DOM subtree. Mirrors lr-dialog's/lr-widget's identical test
// fixture, under a distinct tag name so every test file can register its
// own copy in the same browser context.
class ToolResultDialogTestShadowInput extends HTMLElement {
  constructor() {
    super();
    const root = this.attachShadow({ mode: 'open' });
    const input = document.createElement('input');
    input.type = 'text';
    root.appendChild(input);
  }
}
customElements.define('tool-result-dialog-test-shadow-input', ToolResultDialogTestShadowInput);

it('formats fractional duration numbers with the effective locale', async () => {
  const el = (await fixture(
    html`<lr-tool-result-dialog lang="de-DE" open duration-ms="1500"></lr-tool-result-dialog>`,
  )) as LyraToolResultDialog;
  expect(el.shadowRoot!.querySelector('[part="duration"]')!.textContent!.trim()).to.equal('1,5s');
});

it('renders closed by default, deferring panel mount until first open and dropping role/aria-modal on close', async () => {
  const el = (await fixture(
    html`<lr-tool-result-dialog tool-name="run_python"></lr-tool-result-dialog>`,
  )) as LyraToolResultDialog;
  expect(el.open).to.be.false;
  expect(el.hasAttribute('open')).to.be.false;
  expect(el.shadowRoot!.querySelector('[part="panel"]') === null).to.be.true;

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
    html`<lr-tool-result-dialog tool-name="run_python"></lr-tool-result-dialog>`,
  )) as LyraToolResultDialog;
  el.open = true;
  await el.updateComplete;

  expect(el.hasAttribute('open')).to.be.true;
  const panel = el.shadowRoot!.querySelector('[part="panel"]') as HTMLElement;
  expect(panel.getAttribute('role')).to.equal('dialog');
  expect(panel.getAttribute('aria-modal')).to.equal('true');
  expect(panel.getAttribute('aria-labelledby')).to.equal(el.shadowRoot!.querySelector('[part="tool-name"]')!.id);
});

it('forwards a host aria-label to the dialog panel', async () => {
  const el = (await fixture(
    html`<lr-tool-result-dialog
      open
      tool-name="run_python"
      aria-label="Python execution details"
    ></lr-tool-result-dialog>`,
  )) as LyraToolResultDialog;
  const panel = el.shadowRoot!.querySelector('[part="panel"]')!;

  expect(el.getAttribute('aria-label')).to.equal('Python execution details');
  expect(panel.getAttribute('aria-label')).to.equal('Python execution details');
  expect(panel.hasAttribute('aria-labelledby')).to.equal(false);

  el.setAttribute('aria-label', '');
  await el.updateComplete;
  expect(panel.hasAttribute('aria-label')).to.equal(false);
  expect(panel.getAttribute('aria-labelledby')).to.equal(el.shadowRoot!.querySelector('[part="tool-name"]')!.id);
});

it('defaults to pending status and reflects status changes onto the host attribute', async () => {
  const el = (await fixture(
    html`<lr-tool-result-dialog tool-name="run_python"></lr-tool-result-dialog>`,
  )) as LyraToolResultDialog;
  expect(el.status).to.equal('pending');
  expect(el.getAttribute('status')).to.equal('pending');

  el.status = 'error';
  await el.updateComplete;
  expect(el.getAttribute('status')).to.equal('error');
});

it('renders the tool name, falling back to "Tool call" when unset', async () => {
  const withName = (await fixture(
    html`<lr-tool-result-dialog open tool-name="run_python"></lr-tool-result-dialog>`,
  )) as LyraToolResultDialog;
  expect(withName.shadowRoot!.querySelector('[part="tool-name"]')!.textContent).to.equal('run_python');
  withName.open = false;
  await withName.updateComplete;

  const withoutName = (await fixture(html`<lr-tool-result-dialog open></lr-tool-result-dialog>`)) as LyraToolResultDialog;
  expect(withoutName.shadowRoot!.querySelector('[part="tool-name"]')!.textContent).to.equal('Tool call');
});

it('shows a visible status label for every status value, not just a color', async () => {
  const el = (await fixture(
    html`<lr-tool-result-dialog open tool-name="run_python" status="denied"></lr-tool-result-dialog>`,
  )) as LyraToolResultDialog;
  expect(el.shadowRoot!.querySelector('[part="status"]')!.textContent).to.include('Denied');
});

it('keeps an incomplete status with its localized badge text and its own themeable colours', async () => {
  const el = (await fixture(
    html`<lr-tool-result-dialog open tool-name="read_file" status="incomplete"></lr-tool-result-dialog>`,
  )) as LyraToolResultDialog;
  const badge = el.shadowRoot!.querySelector('[part="status"]') as HTMLElement;
  expect(el.status).to.equal('incomplete');
  expect(el.getAttribute('status')).to.equal('incomplete');
  expect(badge.textContent).to.include('Incomplete');

  el.style.setProperty('--lr-tool-result-dialog-pending-color', 'rgb(7, 8, 9)');
  el.style.setProperty('--lr-tool-result-dialog-pending-bg', 'rgb(10, 11, 12)');
  el.style.setProperty('--lr-tool-result-dialog-incomplete-color', 'rgb(1, 2, 3)');
  el.style.setProperty('--lr-tool-result-dialog-incomplete-bg', 'rgb(4, 5, 6)');
  expect(getComputedStyle(badge).color).to.equal('rgb(1, 2, 3)');
  expect(getComputedStyle(badge).backgroundColor).to.equal('rgb(4, 5, 6)');

  el.strings = { statusIncomplete: 'Inachevé' };
  await el.updateComplete;
  expect(badge.textContent).to.include('Inachevé');
});

it('falls back to a pending badge instead of throwing for an out-of-union status attribute', async () => {
  const el = (await fixture(
    html`<lr-tool-result-dialog open tool-name="run_python" status="bogus"></lr-tool-result-dialog>`,
  )) as LyraToolResultDialog;
  expect(el.status).to.equal('pending');
  expect(el.shadowRoot!.querySelector('[part="status"]')!.textContent).to.include('Pending');
});

it('falls back to a pending badge instead of throwing when status is assigned an out-of-union value directly', async () => {
  const el = (await fixture(
    html`<lr-tool-result-dialog open tool-name="run_python"></lr-tool-result-dialog>`,
  )) as LyraToolResultDialog;
  el.status = 'bogus' as LyraToolResultDialog['status'];
  await el.updateComplete;
  expect(el.status).to.equal('pending');
  expect(el.getAttribute('status')).to.equal('pending');
  expect(el.shadowRoot!.querySelector('[part="status"]')!.textContent).to.include('Pending');
});

it('omits the duration part entirely when duration-ms is unset', async () => {
  const el = (await fixture(
    html`<lr-tool-result-dialog open tool-name="run_python"></lr-tool-result-dialog>`,
  )) as LyraToolResultDialog;
  expect((el.shadowRoot!.querySelector('[part="duration"]')) == null).to.be.true;
});

it('formats sub-second durations in milliseconds and second-plus durations in seconds', async () => {
  const el = (await fixture(
    html`<lr-tool-result-dialog open tool-name="run_python" duration-ms="820"></lr-tool-result-dialog>`,
  )) as LyraToolResultDialog;
  expect(el.shadowRoot!.querySelector('[part="duration"]')!.textContent).to.equal('820ms');

  el.durationMs = 1500;
  await el.updateComplete;
  expect(el.shadowRoot!.querySelector('[part="duration"]')!.textContent).to.equal('1.5s');

  el.durationMs = 2000;
  await el.updateComplete;
  expect(el.shadowRoot!.querySelector('[part="duration"]')!.textContent).to.equal('2s');
});

it('interpolates duration values through localized message templates', async () => {
  const el = (await fixture(html`
    <lr-tool-result-dialog
      open
      duration-ms="1500"
      .strings=${{
        durationMilliseconds: '{value} millisecondes',
        durationSeconds: '{value} secondes',
      }}
    ></lr-tool-result-dialog>
  `)) as LyraToolResultDialog;

  expect(el.shadowRoot!.querySelector('[part="duration"]')!.textContent).to.equal('1.5 secondes');
});

it('omits non-finite durations', async () => {
  const el = (await fixture(
    html`<lr-tool-result-dialog open tool-name="run_python"></lr-tool-result-dialog>`,
  )) as LyraToolResultDialog;
  el.durationMs = Number.NaN;
  await el.updateComplete;

  expect((el.shadowRoot!.querySelector('[part="duration"]')) == null).to.be.true;
});

it('clamps a negative duration to 0 instead of rendering a nonsensical negative duration', async () => {
  const el = (await fixture(
    html`<lr-tool-result-dialog open tool-name="run_python"></lr-tool-result-dialog>`,
  )) as LyraToolResultDialog;
  el.durationMs = -20;
  await el.updateComplete;

  expect(el.shadowRoot!.querySelector('[part="duration"]')!.textContent).to.equal('0ms');
});

it('uses themeable running motion and lets footer actions wrap', async () => {
  const el = (await fixture(html`
    <lr-tool-result-dialog
      open
      status="running"
      style="--lr-tool-result-dialog-spin: 2.5s linear"
    >
      <button slot="footer">Copy result</button>
      <button slot="footer">Run again</button>
    </lr-tool-result-dialog>
  `)) as LyraToolResultDialog;
  const glyph = el.shadowRoot!.querySelector('[part="status"] svg')!;
  expect(getComputedStyle(glyph).animationName).to.equal('lr-tool-status-spin');
  expect(getComputedStyle(glyph).animationDuration).to.equal('2.5s');
  const footer = el.shadowRoot!.querySelector<HTMLElement>('[part="footer"]')!;
  expect(footer.hidden).to.be.false;
  expect(getComputedStyle(footer).display).to.equal('flex');
  expect(getComputedStyle(footer).flexWrap).to.equal('wrap');
});

it('toggles maximized and emits lr-maximize-change-request when the maximize button is clicked', async () => {
  const el = (await fixture(
    html`<lr-tool-result-dialog tool-name="run_python" open></lr-tool-result-dialog>`,
  )) as LyraToolResultDialog;
  await el.updateComplete;
  expect(el.maximized).to.be.false;

  const listener = oneEvent(el, 'lr-maximize-change-request');
  (el.shadowRoot!.querySelector('[part="maximize-button"]') as HTMLElement).click();
  const { detail } = await listener;

  expect(detail).to.deep.equal({ maximized: true });
  expect(Object.isFrozen(detail)).to.be.true;
  expect(el.maximized).to.be.true;
  expect(el.hasAttribute('maximized')).to.be.true;

  const restoreListener = oneEvent(el, 'lr-maximize-change-request');
  (el.shadowRoot!.querySelector('[part="maximize-button"]') as HTMLElement).click();
  const restoreEvent = await restoreListener;

  expect(restoreEvent.detail).to.deep.equal({ maximized: false });
  expect(Object.isFrozen(restoreEvent.detail)).to.be.true;
  expect(el.maximized).to.be.false;
  expect(el.hasAttribute('maximized')).to.be.false;
});

for (const veto of [false, true]) {
  it(`coalesces a repeated maximize request when the listener ${veto ? 'vetoes' : 'accepts'} it`, async () => {
    const el = await fixture<LyraToolResultDialog>(html`<lr-tool-result-dialog open></lr-tool-result-dialog>`);
    const toggle = el.shadowRoot!.querySelector<HTMLButtonElement>('[part="maximize-button"]')!;
    const requests: boolean[] = [];
    el.addEventListener('lr-maximize-change-request', event => requests.push(event.detail.maximized));
    el.addEventListener('lr-maximize-change-request', event => {
      toggle.click();
      if (veto) event.preventDefault();
    }, { once: true });
    toggle.dispatchEvent(new MouseEvent('click', { bubbles: true, composed: true }));
    expect(requests).to.deep.equal([true]);
    expect(el.maximized).to.equal(!veto);
    toggle.click();
    expect(requests).to.deep.equal([true, veto]);
    expect(el.maximized).to.equal(veto);
  });
}

it('honors a newer restore requested during maximize preflight', async () => {
  const el = await fixture<LyraToolResultDialog>(html`<lr-tool-result-dialog open></lr-tool-result-dialog>`);
  const toggle = el.shadowRoot!.querySelector<HTMLButtonElement>('[part="maximize-button"]')!;
  const requests: boolean[] = [];
  el.addEventListener('lr-maximize-change-request', event => requests.push(event.detail.maximized));
  el.addEventListener('lr-maximize-change-request', () => {
    el.maximized = true;
    toggle.click();
  }, { once: true });
  toggle.dispatchEvent(new MouseEvent('click', { bubbles: true, composed: true }));
  expect(requests).to.deep.equal([true, false]);
  expect(el.maximized).to.equal(false);
});

it('lets a host veto the maximize toggle via preventDefault, leaving maximized unchanged', async () => {
  const el = (await fixture(
    html`<lr-tool-result-dialog tool-name="run_python" open></lr-tool-result-dialog>`,
  )) as LyraToolResultDialog;
  await el.updateComplete;
  expect(el.maximized).to.be.false;

  el.addEventListener('lr-maximize-change-request', (event) => event.preventDefault());
  const listener = oneEvent(el, 'lr-maximize-change-request');
  (el.shadowRoot!.querySelector('[part="maximize-button"]') as HTMLElement).click();
  const event = await listener;

  expect(event.cancelable).to.be.true;
  expect(event.defaultPrevented).to.be.true;
  expect(event.detail).to.deep.equal({ maximized: true });
  expect(el.maximized).to.be.false;
  expect(el.hasAttribute('maximized')).to.be.false;
});

it('does not light-dismiss on a backdrop click unless explicitly enabled', async () => {
  const el = await fixture<LyraToolResultDialog>(html`
    <lr-tool-result-dialog tool-name="run_python" open></lr-tool-result-dialog>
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
  const el = await fixture<LyraToolResultDialog>(html`
    <lr-tool-result-dialog tool-name="run_python" open light-dismiss></lr-tool-result-dialog>
  `);
  const listener = oneEvent(el, 'lr-close');
  (el.shadowRoot!.querySelector('[part="backdrop"]') as HTMLElement).click();
  const { detail } = await listener;

  expect(el.open).to.be.false;
  expect(detail).to.deep.equal({ reason: 'backdrop' });
});

it('closes on the built-in close button and emits lr-close with reason "close-button"', async () => {
  const el = (await fixture(
    html`<lr-tool-result-dialog tool-name="run_python" open></lr-tool-result-dialog>`,
  )) as LyraToolResultDialog;
  const listener = oneEvent(el, 'lr-close');
  (el.shadowRoot!.querySelector('[part="close-button"]') as HTMLElement).click();
  const { detail } = await listener;

  expect(el.open).to.be.false;
  expect(detail).to.deep.equal({ reason: 'close-button' });
});

it('closes on Escape and emits lr-close with reason "escape"', async () => {
  const el = (await fixture(
    html`<lr-tool-result-dialog tool-name="run_python" open></lr-tool-result-dialog>`,
  )) as LyraToolResultDialog;
  const listener = oneEvent(el, 'lr-close');
  document.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape' }));
  const { detail } = await listener;

  expect(el.open).to.be.false;
  expect(detail).to.deep.equal({ reason: 'escape' });
});

it('does not respond to Escape while closed', async () => {
  const el = (await fixture(
    html`<lr-tool-result-dialog tool-name="run_python"></lr-tool-result-dialog>`,
  )) as LyraToolResultDialog;
  let fired = false;
  el.addEventListener('lr-close', () => (fired = true));

  document.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape' }));
  await el.updateComplete;

  expect(fired).to.be.false;
});

it('close() is a no-op when already closed (no duplicate event, no error)', async () => {
  const el = (await fixture(
    html`<lr-tool-result-dialog tool-name="run_python"></lr-tool-result-dialog>`,
  )) as LyraToolResultDialog;
  let count = 0;
  el.addEventListener('lr-close', () => count++);

  el.close('api');
  el.close('api');
  await el.updateComplete;

  expect(count).to.equal(0);
});

it('offers consistent show() and hide() lifecycle methods', async () => {
  const el = await fixture<LyraToolResultDialog>(html`
    <lr-tool-result-dialog tool-name="run_python"></lr-tool-result-dialog>
  `);
  el.show();
  await el.updateComplete;
  expect(el.open).to.be.true;
  const closed = oneEvent(el, 'lr-close');
  el.hide();
  expect((await closed).detail).to.deep.equal({ reason: 'api' });
  expect(el.open).to.be.false;
});

it('close() sets open false, emits with the given reason, and is idempotent once closed', async () => {
  const el = (await fixture(
    html`<lr-tool-result-dialog tool-name="run_python" open></lr-tool-result-dialog>`,
  )) as LyraToolResultDialog;
  let count = 0;
  let detail: unknown;
  el.addEventListener('lr-close', (e) => {
    count++;
    detail = (e as CustomEvent).detail;
  });

  el.close('rerun');
  el.close('rerun');
  await el.updateComplete;

  expect(el.open).to.be.false;
  expect(count).to.equal(1);
  expect(detail).to.deep.equal({ reason: 'rerun' });
});

it('moves focus to the first focusable element (the maximize button) when opened with no slotted content', async () => {
  const el = (await fixture(
    html`<lr-tool-result-dialog tool-name="run_python"></lr-tool-result-dialog>`,
  )) as LyraToolResultDialog;
  el.open = true;
  await el.updateComplete;

  expect((el.shadowRoot!.activeElement) === (el.shadowRoot!.querySelector('[part="maximize-button"]'))).to.equal(true);
});

it('returns focus to the element that was focused before the dialog opened', async () => {
  const trigger = document.createElement('button');
  trigger.textContent = 'open';
  document.body.appendChild(trigger);
  trigger.focus();

  const el = (await fixture(
    html`<lr-tool-result-dialog tool-name="run_python"><button slot="body">inside</button></lr-tool-result-dialog>`,
  )) as LyraToolResultDialog;
  el.open = true;
  await el.updateComplete;
  expect((el.shadowRoot!.activeElement) === (el.shadowRoot!.querySelector('[part="maximize-button"]'))).to.equal(true);

  el.close('api');
  await el.updateComplete;
  expect((document.activeElement) === (trigger)).to.equal(true);

  trigger.remove();
});

it('restores focus to the trigger when open is set to false directly, not just via close()', async () => {
  const trigger = document.createElement('button');
  trigger.textContent = 'open';
  document.body.appendChild(trigger);
  trigger.focus();

  const el = (await fixture(
    html`<lr-tool-result-dialog tool-name="run_python"></lr-tool-result-dialog>`,
  )) as LyraToolResultDialog;
  el.open = true;
  await el.updateComplete;
  expect((el.shadowRoot!.activeElement) === (el.shadowRoot!.querySelector('[part="maximize-button"]'))).to.equal(true);

  el.open = false;
  await el.updateComplete;
  expect((document.activeElement) === (trigger)).to.equal(true);

  trigger.remove();
});

it('locks document scroll while open and releases it on close', async () => {
  const el = (await fixture(
    html`<lr-tool-result-dialog tool-name="run_python"></lr-tool-result-dialog>`,
  )) as LyraToolResultDialog;
  el.open = true;
  await el.updateComplete;
  expect(pageOverflow()).to.equal('hidden');

  el.close('api');
  await el.updateComplete;
  expect(pageOverflow()).to.equal('');
});

it('releases the scroll lock on disconnect while open', async () => {
  const el = (await fixture(
    html`<lr-tool-result-dialog tool-name="run_python" open></lr-tool-result-dialog>`,
  )) as LyraToolResultDialog;
  await el.updateComplete;
  expect(pageOverflow()).to.equal('hidden');

  el.remove();

  expect(pageOverflow()).to.equal('');
});

it('restores the scroll lock and keydown trap when reparented while still open', async () => {
  const el = (await fixture(
    html`<lr-tool-result-dialog tool-name="run_python" open></lr-tool-result-dialog>`,
  )) as LyraToolResultDialog;
  await el.updateComplete;
  expect(pageOverflow()).to.equal('hidden');

  const otherContainer = document.createElement('div');
  document.body.appendChild(otherContainer);
  otherContainer.appendChild(el); // reparenting an already-connected node fires disconnectedCallback then connectedCallback synchronously
  expect(el.open).to.be.true;
  expect(pageOverflow()).to.equal('hidden');

  document.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape' }));
  await el.updateComplete;

  expect(el.open).to.be.false;
  expect(pageOverflow()).to.equal('');

  otherContainer.remove();
});

it('activates the overlay when opened while detached and then reconnected', async () => {
  const el = await fixture<LyraToolResultDialog>(html`
    <lr-tool-result-dialog tool-name="run_python"></lr-tool-result-dialog>
  `);
  el.remove();
  el.open = true;
  const container = document.createElement('div');
  document.body.append(container);
  container.append(el);
  await el.updateComplete;

  expect(pageOverflow()).to.equal('hidden');
  document.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape' }));
  await el.updateComplete;
  expect(el.open).to.equal(false);
  expect(pageOverflow()).to.equal('');

  container.remove();
});

it('closes only the topmost dialog on Escape when two instances are open at once', async () => {
  const back = (await fixture(
    html`<lr-tool-result-dialog tool-name="first" open></lr-tool-result-dialog>`,
  )) as LyraToolResultDialog;
  await back.updateComplete;

  const front = (await fixture(
    html`<lr-tool-result-dialog tool-name="second" open></lr-tool-result-dialog>`,
  )) as LyraToolResultDialog;
  await front.updateComplete;

  const listener = oneEvent(front, 'lr-close');
  document.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape' }));
  const { detail } = await listener;

  expect(detail).to.deep.equal({ reason: 'escape' });
  expect(front.open).to.be.false;
  expect(back.open, 'the dialog beneath the topmost must stay open').to.be.true;

  back.close('api');
  await back.updateComplete;
});

it('traps Tab focus inside the panel, wrapping last->first and first->last', async () => {
  const el = (await fixture(
    html`<lr-tool-result-dialog tool-name="run_python" open
      ><button slot="body">body-button</button
      ><div slot="footer"><button>last</button></div></lr-tool-result-dialog
    >`,
  )) as LyraToolResultDialog;
  await el.updateComplete;
  const last = el.querySelector('[slot="footer"] button') as HTMLButtonElement;
  const maximizeButton = el.shadowRoot!.querySelector('[part="maximize-button"]') as HTMLButtonElement;

  last.focus();
  const tabForward = new KeyboardEvent('keydown', { key: 'Tab', bubbles: true, cancelable: true });
  document.dispatchEvent(tabForward);
  expect(tabForward.defaultPrevented).to.be.true;
  expect((el.shadowRoot!.activeElement) === (maximizeButton)).to.equal(true);

  const tabBackward = new KeyboardEvent('keydown', {
    key: 'Tab',
    shiftKey: true,
    bubbles: true,
    cancelable: true,
  });
  document.dispatchEvent(tabBackward);
  expect(tabBackward.defaultPrevented).to.be.true;
  expect((document.activeElement) === (last)).to.equal(true);
});

it('traps Tab/Shift+Tab at a slotted element whose focusable target lives in its own shadow root', async () => {
  // The shadow-input stand-in is slotted into `footer` (not `body`) so it
  // lands *last* in tab order -- this component's own header buttons always
  // precede the body slot (see getFocusableElements' ordering comment), so
  // unlike lr-dialog's equivalent test a slotted body element here is
  // never the *first* focusable.
  const el = (await fixture(
    html`<lr-tool-result-dialog tool-name="run_python" open
      ><p slot="body">body content</p
      ><tool-result-dialog-test-shadow-input slot="footer"></tool-result-dialog-test-shadow-input
    ></lr-tool-result-dialog>`,
  )) as LyraToolResultDialog;
  await el.updateComplete;
  const shadowHost = el.querySelector('tool-result-dialog-test-shadow-input') as ToolResultDialogTestShadowInput;
  const input = shadowHost.shadowRoot!.querySelector('input') as HTMLInputElement;
  const maximizeButton = el.shadowRoot!.querySelector('[part="maximize-button"]') as HTMLButtonElement;

  input.focus();
  const tabForward = new KeyboardEvent('keydown', { key: 'Tab', bubbles: true, cancelable: true });
  document.dispatchEvent(tabForward);
  expect(tabForward.defaultPrevented).to.be.true;
  expect((el.shadowRoot!.activeElement) === (maximizeButton)).to.equal(true);

  const tabBackward = new KeyboardEvent('keydown', { key: 'Tab', shiftKey: true, bubbles: true, cancelable: true });
  document.dispatchEvent(tabBackward);
  expect(tabBackward.defaultPrevented).to.be.true;
  expect((shadowHost.shadowRoot!.activeElement) === (input)).to.equal(true);
});

it('hides the footer wrapper when nothing is slotted into it, shows it once slotted', async () => {
  const el = (await fixture(
    html`<lr-tool-result-dialog open tool-name="run_python"></lr-tool-result-dialog>`,
  )) as LyraToolResultDialog;
  const footer = el.shadowRoot!.querySelector('[part="footer"]') as HTMLElement;
  expect(footer.hasAttribute('hidden')).to.be.true;

  const button = document.createElement('button');
  button.slot = 'footer';
  el.appendChild(button);
  el.shadowRoot!.querySelector('slot[name="footer"]')!.dispatchEvent(new Event('slotchange'));
  await el.updateComplete;

  expect(footer.hasAttribute('hidden')).to.be.false;
});

it('renders the footer wrapper visible on first paint when footer content is present before upgrade', async () => {
  const el = (await fixture(
    html`<lr-tool-result-dialog open tool-name="run_python"
      ><button slot="footer">OK</button></lr-tool-result-dialog
    >`,
  )) as LyraToolResultDialog;
  const footer = el.shadowRoot!.querySelector('[part="footer"]') as HTMLElement;
  expect(footer.hasAttribute('hidden')).to.be.false;
});

it('does not intercept lr-tab-show bubbling up from a slotted lr-tab-group', async () => {
  // This component listens for none of its own tab-related events -- a
  // slotted <lr-tab-group>'s lr-tab-show simply composes/bubbles through
  // the light DOM on its own, with no interception or re-firing needed.
  const el = (await fixture(
    html`<lr-tool-result-dialog tool-name="run_python" open
      ><div slot="body"><button id="inner-emitter"></button></div></lr-tool-result-dialog
    >`,
  )) as LyraToolResultDialog;
  await el.updateComplete;

  const listener = oneEvent(el, 'lr-tab-show');
  el.querySelector('#inner-emitter')!.dispatchEvent(
    new CustomEvent('lr-tab-show', { bubbles: true, composed: true, detail: { tabId: 'json' } }),
  );
  const { detail } = await listener;
  expect(detail).to.deep.equal({ tabId: 'json' });
});

it('is accessible while closed', async () => {
  const el = (await fixture(
    html`<lr-tool-result-dialog tool-name="run_python"></lr-tool-result-dialog>`,
  )) as LyraToolResultDialog;
  await expect(el).to.be.accessible();
});

it('is accessible while open with body and footer content', async () => {
  const el = (await fixture(
    html`<lr-tool-result-dialog tool-name="run_python" status="success" duration-ms="820" open
      ><p slot="body">Ran successfully.</p>
      <div slot="footer"><button>Close</button></div></lr-tool-result-dialog
    >`,
  )) as LyraToolResultDialog;
  await el.updateComplete;
  await expect(el).to.be.accessible();
});

it('inherits the host font size into both header icon controls and their 1em glyphs', async () => {
  const el = (await fixture(
    html`<lr-tool-result-dialog open style="font-size: 20px"></lr-tool-result-dialog>`,
  )) as LyraToolResultDialog;

  for (const part of ['maximize-button', 'close-button'] as const) {
    const control = el.shadowRoot!.querySelector<HTMLElement>(`[part="${part}"]`)!;
    const glyph = control.querySelector<SVGElement>('svg')!;

    expect(getComputedStyle(control).fontSize, part).to.equal('20px');
    expect(getComputedStyle(glyph).width, `${part} glyph width`).to.equal('20px');
    expect(getComputedStyle(glyph).height, `${part} glyph height`).to.equal('20px');
  }
});

it('localizes the tool-name fallback, status label, and maximize/restore button via this.localize()', async () => {
  const el = (await fixture(
    html`<lr-tool-result-dialog
      open
      status="running"
      .strings=${{
        toolCall: "Appel d'outil",
        statusRunning: 'En cours',
        maximize: 'Agrandir',
        restore: 'Restaurer',
      }}
    ></lr-tool-result-dialog>`,
  )) as LyraToolResultDialog;
  expect(el.shadowRoot!.querySelector('[part="tool-name"]')!.textContent).to.equal("Appel d'outil");
  expect(el.shadowRoot!.querySelector('[part="status"] span')!.textContent).to.equal('En cours');
  const maximizeButton = el.shadowRoot!.querySelector('[part="maximize-button"]') as HTMLButtonElement;
  expect(maximizeButton.getAttribute('aria-label')).to.equal('Agrandir');
  maximizeButton.click();
  await el.updateComplete;
  expect(maximizeButton.getAttribute('aria-label')).to.equal('Restaurer');
});

it('contains a long localized status and keeps both header actions reachable at 320px', async () => {
  const wrapper = await fixture<HTMLDivElement>(html`
    <div style="inline-size:320px">
      <lr-tool-result-dialog
        open
        tool-name="query_customer_database_readonly_with_a_long_identifier"
        status="running"
        style="position:relative; inset:auto; inline-size:320px; block-size:480px; padding:0"
        .strings=${{
          statusRunning:
            'ExecutionActuellementEnCoursDansLEnvironnementSecuriseExecutionActuellementEnCoursDansLEnvironnementSecurise',
        }}
      ></lr-tool-result-dialog>
    </div>
  `);
  const el = wrapper.querySelector('lr-tool-result-dialog') as LyraToolResultDialog;
  await el.updateComplete;

  const panel = el.shadowRoot!.querySelector('[part="panel"]') as HTMLElement;
  const header = el.shadowRoot!.querySelector('[part="header"]') as HTMLElement;
  const status = el.shadowRoot!.querySelector('[part="status"]') as HTMLElement;
  const statusText = status.querySelector('span') as HTMLElement;
  const actions = el.shadowRoot!.querySelector('[part="header-actions"]') as HTMLElement;
  const panelRect = panel.getBoundingClientRect();
  const actionsRect = actions.getBoundingClientRect();
  const statusRect = status.getBoundingClientRect();

  expect(panelRect.width).to.be.at.most(320);
  expect(header.scrollWidth).to.be.at.most(header.clientWidth + 1);
  expect(status.scrollWidth).to.be.at.most(status.clientWidth + 1);
  expect(statusRect.left).to.be.at.least(panelRect.left - 1);
  expect(statusRect.right).to.be.at.most(panelRect.right + 1);
  expect(actionsRect.left).to.be.at.least(panelRect.left - 1);
  expect(actionsRect.right).to.be.at.most(panelRect.right + 1);
  expect(statusText.getBoundingClientRect().height).to.be.greaterThan(
    Number.parseFloat(getComputedStyle(statusText).fontSize) * 1.5,
  );
});

it('defaults to English "Tool call"/"Running"/"Maximize" when no strings override is set', async () => {
  const el = (await fixture(
    html`<lr-tool-result-dialog open status="running"></lr-tool-result-dialog>`,
  )) as LyraToolResultDialog;
  expect(el.shadowRoot!.querySelector('[part="tool-name"]')!.textContent).to.equal('Tool call');
  expect(el.shadowRoot!.querySelector('[part="status"] span')!.textContent).to.equal('Running');
  expect((el.shadowRoot!.querySelector('[part="maximize-button"]') as HTMLElement).getAttribute('aria-label')).to.equal(
    'Maximize',
  );
});

it('retints status chrome through component-scoped state hooks', async () => {
  const el = (await fixture(html`
    <lr-tool-result-dialog
      open
      status="error"
      style="
        --lr-tool-result-dialog-error-color: rgb(1, 2, 3);
        --lr-tool-result-dialog-error-bg: rgb(4, 5, 6);
      "
    ></lr-tool-result-dialog>
  `)) as LyraToolResultDialog;
  const status = el.shadowRoot!.querySelector('[part="status"]') as HTMLElement;
  expect(getComputedStyle(status).color).to.equal('rgb(1, 2, 3)');
  expect(getComputedStyle(status).backgroundColor).to.equal('rgb(4, 5, 6)');
});

it('retints pending status chrome through dedicated component-scoped state hooks', async () => {
  const el = (await fixture(html`
    <lr-tool-result-dialog
      open
      status="pending"
      style="
        --lr-tool-result-dialog-pending-color: rgb(1, 2, 3);
        --lr-tool-result-dialog-pending-bg: rgb(4, 5, 6);
      "
    ></lr-tool-result-dialog>
  `)) as LyraToolResultDialog;
  const status = el.shadowRoot!.querySelector('[part="status"]') as HTMLElement;
  expect(getComputedStyle(status).color).to.equal('rgb(1, 2, 3)');
  expect(getComputedStyle(status).backgroundColor).to.equal('rgb(4, 5, 6)');
});

it('uses the quiet foreground and transparent background defaults for pending status chrome', async () => {
  const el = (await fixture(html`<lr-tool-result-dialog open status="pending"></lr-tool-result-dialog>`)) as LyraToolResultDialog;
  const status = el.shadowRoot!.querySelector('[part="status"]') as HTMLElement;
  const quietProbe = document.createElement('span');
  quietProbe.style.color = 'var(--lr-color-text-quiet)';
  const transparentProbe = document.createElement('span');
  transparentProbe.style.background = 'transparent';
  el.shadowRoot!.append(quietProbe, transparentProbe);
  const quietColor = getComputedStyle(quietProbe).color;
  const transparentBackground = getComputedStyle(transparentProbe).backgroundColor;
  quietProbe.remove();
  transparentProbe.remove();

  expect(getComputedStyle(status).color).to.equal(quietColor);
  expect(getComputedStyle(status).backgroundColor).to.equal(transparentBackground);
});

describe('lr-tool-result-dialog lr-maximize-change veto', () => {
  const clickMaximize = (el: LyraToolResultDialog): void =>
    (el.shadowRoot!.querySelector('[part="maximize-button"]') as HTMLElement).click();

  it('ignores preventDefault() on the notification while the request commits or vetoes maximization', async () => {
    const el = await fixture<LyraToolResultDialog>(html`<lr-tool-result-dialog tool-name="t" open></lr-tool-result-dialog>`);
    const requests: boolean[] = [];
    const changes: boolean[] = [];
    el.addEventListener('lr-maximize-change-request', (event) => requests.push(event.detail.maximized));
    el.addEventListener('lr-maximize-change', (event) => {
      changes.push(event.detail.maximized);
      event.preventDefault();
    });
    clickMaximize(el);
    await el.updateComplete;
    expect(requests).to.deep.equal([true]);
    expect(changes).to.deep.equal([true]);
    expect(el.maximized).to.equal(true);

    el.addEventListener('lr-maximize-change-request', (event) => event.preventDefault());
    clickMaximize(el);
    await el.updateComplete;
    expect(requests).to.deep.equal([true, false]);
    expect(changes).to.deep.equal([true]);
    expect(el.maximized).to.equal(true);
  });
});

describe('lr-tool-result-dialog maximize notifications', () => {
  const clickMaximize = (el: LyraToolResultDialog): void =>
    (el.shadowRoot!.querySelector('[part="maximize-button"]') as HTMLElement).click();

  it('notifies only after accepting a maximize request and lets the request veto restoring', async () => {
    const el = await fixture<LyraToolResultDialog>(html`<lr-tool-result-dialog tool-name="t" open></lr-tool-result-dialog>`);
    const requests: boolean[] = [];
    const changes: boolean[] = [];
    el.addEventListener('lr-maximize-change-request', (event) => requests.push(event.detail.maximized));
    el.addEventListener('lr-maximize-change', event => {
      expect(event.cancelable).to.equal(false);
      changes.push(event.detail.maximized);
      event.preventDefault();
    });
    el.addEventListener('lr-after-maximize-change', () => changes.push(false));
    clickMaximize(el);
    await el.updateComplete;
    expect(requests).to.deep.equal([true]);
    expect(changes).to.deep.equal([true]);
    expect(el.maximized).to.equal(true);

    el.addEventListener('lr-maximize-change-request', (event) => event.preventDefault());
    clickMaximize(el);
    await el.updateComplete;
    expect(requests).to.deep.equal([true, false]);
    expect(changes).to.deep.equal([true]);
    expect(el.maximized).to.equal(true);
  });
});

it('returns focus to an opener the host re-shows only after lr-close', async () => {
  const el = (await fixture(
    html`<lr-tool-result-dialog tool-name="run_python"></lr-tool-result-dialog>`,
  )) as LyraToolResultDialog;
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


describe('native modal interoperability', () => {
  it('reconciles a directly closed native carrier through one public API close', async () => {
    const wrapper = await fixture<HTMLDivElement>(html`<div>
      <dialog><button>Return</button></dialog>
      <lr-tool-result-dialog tool-name="run_python"></lr-tool-result-dialog>
    </div>`);
    const native = wrapper.querySelector('dialog')!;
    const el = wrapper.querySelector('lr-tool-result-dialog') as LyraToolResultDialog;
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

  it('keeps the ordinary modal path when no native modal is open', async () => {
    const el = await fixture<LyraToolResultDialog>(html`<lr-tool-result-dialog open></lr-tool-result-dialog>`);
    expect(el.shadowRoot!.querySelector('dialog') === null).to.equal(true);
    expect(el.shadowRoot!.querySelector('[part="panel"]')!.getAttribute('role')).to.equal('dialog');
  });

  it('accepts pointer input and focus above an existing native modal and Escape leaves its owner open', async () => {
    const wrapper = await fixture<HTMLDivElement>(html`<div>
      <dialog><button>Open tool dialog</button></dialog>
      <lr-tool-result-dialog></lr-tool-result-dialog>
    </div>`);
    const native = wrapper.querySelector('dialog')!;
    const el = wrapper.querySelector('lr-tool-result-dialog') as LyraToolResultDialog;
    try {
      native.showModal();
      el.show();
      await el.updateComplete;
      expect(document.activeElement === el, 'initial focus enters the body-mounted tool dialog').to.equal(true);
      expect(el.parentElement === wrapper).to.equal(true);
      expect(el.shadowRoot!.querySelectorAll('[role="dialog"]').length).to.equal(1);
      expect(el.shadowRoot!.querySelector('[role="dialog"]')!.hasAttribute('aria-labelledby')).to.equal(true);
      const target = el.shadowRoot!.querySelector<HTMLElement>('[part="maximize-button"]')!;
      const rect = target.getBoundingClientRect();
      await sendMouse({ type: 'click', position: [Math.round(rect.left + rect.width / 2), Math.round(rect.top + rect.height / 2)] });
      await el.updateComplete;
      expect(el.maximized).to.equal(true);
      let closeCount = 0;
      let reason = '';
      el.addEventListener('lr-close', event => { closeCount++; reason = event.detail.reason; });
      await sendKeys({ press: 'Escape' });
      await waitUntil(() => !el.open);
      expect(closeCount).to.equal(1);
      expect(reason).to.equal('escape');
      expect(native.open).to.equal(true);
      await waitUntil(() => document.activeElement === native.querySelector('button'));
      native.close();
      el.show();
      await el.updateComplete;
      expect(el.shadowRoot!.querySelector('dialog') === null, 'a later ordinary open drops the native carrier').to.equal(true);
    } finally {
      el.close();
      await el.updateComplete;
      native.close();
      await resetMouse();
    }
  });
});


for (const nativeContext of [false, true]) {
  it(`names the rendered dialog owner with host, property, and heading precedence (${nativeContext ? 'native' : 'ordinary'})`, async () => {
    const wrapper = await fixture<HTMLDivElement>(html`<div>
      <dialog><button>Open</button></dialog>
      <lr-tool-result-dialog aria-label="Authored dialog name"></lr-tool-result-dialog>
    </div>`);
    const native = wrapper.querySelector('dialog')!;
    const el = wrapper.querySelector('lr-tool-result-dialog') as LyraToolResultDialog;
    try {
      if (nativeContext) native.showModal();
      el.accessibleLabel = 'Programmatic dialog name';
      el.show();
      await el.updateComplete;
      const owner = el.shadowRoot!.querySelector('[role="dialog"]')!;
      expect(owner.getAttribute('aria-label')).to.equal('Authored dialog name');
      expect(owner.hasAttribute('aria-labelledby')).to.equal(false);
      el.setAttribute('aria-label', 'Updated host name');
      await el.updateComplete;
      expect(owner.getAttribute('aria-label')).to.equal('Updated host name');
      el.removeAttribute('aria-label');
      el.accessibleLabel = 'Programmatic dialog name';
      await el.updateComplete;
      expect(owner.getAttribute('aria-label')).to.equal('Programmatic dialog name');
      el.accessibleLabel = '';
      await el.updateComplete;
      expect(owner.hasAttribute('aria-label')).to.equal(false);
      const headingId = owner.getAttribute('aria-labelledby');
      expect(typeof headingId).to.equal('string');
      expect(el.shadowRoot!.getElementById(headingId!)!.textContent!.trim().length).to.be.greaterThan(0);
    } finally {
      el.close();
      await el.updateComplete;
      native.close();
    }
  });
}

it('joins the top layer above an already open lr-dialog instead of opening beneath it', async () => {
  const wrapper = await fixture<HTMLDivElement>(html`<div>
    <lr-dialog open label="Settings"><p>Settings body</p></lr-dialog>
    <lr-tool-result-dialog tool-name="search" status="success"></lr-tool-result-dialog>
  </div>`);
  const settings = wrapper.querySelector('lr-dialog') as HTMLElement & { updateComplete: Promise<unknown> };
  await settings.updateComplete;
  const el = wrapper.querySelector('lr-tool-result-dialog') as HTMLElement & { open: boolean; updateComplete: Promise<unknown> };
  el.open = true;
  await el.updateComplete;
  // A later top-layer entry paints above earlier ones (hit testing skips the inert dialog below).
  expect(settings.matches(':popover-open')).to.equal(true);
  expect(el.matches(':popover-open'), 'the newer modal joins the top layer above the open dialog').to.equal(true);
  el.open = false;
  await el.updateComplete;
  expect(el.matches(':popover-open'), 'closing leaves the top layer').to.equal(false);
});

it('names the maximize action by what it does without a contradictory pressed state', async () => {
  const el = await fixture<LyraToolResultDialog>(html`<lr-tool-result-dialog open tool-name="search"></lr-tool-result-dialog>`);
  const button = el.shadowRoot!.querySelector('[part="maximize-button"]') as HTMLButtonElement;
  expect(button.getAttribute('aria-label')).to.equal('Maximize');
  expect(button.hasAttribute('aria-pressed')).to.equal(false);
  button.click();
  await el.updateComplete;
  expect(button.getAttribute('aria-label')).to.equal('Restore');
  expect(button.hasAttribute('aria-pressed')).to.equal(false);
});

it('maps maximized safe-area inline insets logically under RTL and renders tabular duration numerals', async () => {
  const el = await fixture<LyraToolResultDialog>(html`
    <lr-tool-result-dialog
      dir="rtl"
      open
      maximized
      tool-name="search"
      duration-ms="1250"
      style="--lr-safe-area-inline-start: 40px; --lr-safe-area-inline-end: 12px; --lr-space-l: 16px;"
    ></lr-tool-result-dialog>
  `);
  await el.updateComplete;
  const panel = el.shadowRoot!.querySelector<HTMLElement>('[part="panel"]')!;
  const panelStyle = getComputedStyle(panel);
  expect(panelStyle.right).to.equal('40px');
  expect(panelStyle.left).to.equal('16px');
  expect(getComputedStyle(el.shadowRoot!.querySelector('[part="duration"]')!).fontVariantNumeric).to.contain('tabular-nums');

  el.style.setProperty('--lr-tool-result-dialog-maximized-inset', '10px 20px 30px 40px');
  const overridden = getComputedStyle(panel);
  expect([overridden.top, overridden.right, overridden.bottom, overridden.left]).to.deep.equal(['10px', '20px', '30px', '40px']);
});
