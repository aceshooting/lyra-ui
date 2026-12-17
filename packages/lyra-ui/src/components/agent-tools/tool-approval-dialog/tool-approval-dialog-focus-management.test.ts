import { fixture, expect, oneEvent, html, waitUntil } from '@open-wc/testing';
import '../../lr-tool-approval-dialog.js';
import '../../lr-dialog.js';
import { expectFocusReturnsToReshownOpener } from '../../../../test/hidden-opener.js';
import type { LyraToolApprovalDialog } from '../../lr-tool-approval-dialog.js';
import { ARGS, denyButton, editButton, approveButton, textarea, setTextareaValue } from '../../../../test/tool-approval-dialog-fixtures.js';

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
