import { sendKeys } from '@web/test-runner-commands';
import { pageOverflow } from "../../../../test/scroll-lock-state.js";
import { expectLocaleFallback } from '../../../../test/expected-locale-fallbacks.js';
import { fixture, expect, oneEvent, html, waitUntil } from '@open-wc/testing';
import '../../lr-tool-select-dialog.js';
import '../../lr-dialog.js';
import { expectFocusReturnsToReshownOpener } from '../../../../test/hidden-opener.js';
import type { LyraToolSelectDialog, ToolSelectionChangeDetail } from '../../lr-tool-select-dialog.js';
import type { LyraCheckbox } from '../../lr-checkbox.js';
import type { LyraSwitch } from '../../lr-switch.js';
import { resetMouse, sendMouse } from '../../../../test/wtr-mouse.js';
import { ToolSelectDialogTestShadowInput, TOOLS, checkboxFor, clickCheckbox, categoryHeadingName } from '../../../../test/tool-select-dialog-fixtures.js';

// These locale-formatting fixtures intentionally retain English messages.
expectLocaleFallback('ar-EG', [
  'selectTools',
  'searchToolsPlaceholder',
  'toolSelectSummary',
  'useDefaultTools',
  'toolCount',
  'otherCategory',
]);

expectLocaleFallback('tr', [
  'selectTools',
  'searchToolsPlaceholder',
  'toolSelectSummary',
  'useDefaultTools',
  'otherCategory',
  'toolCount',
  'clear',
  'viewerSearchMatchCount',
]);

customElements.define('tool-select-dialog-test-shadow-input', ToolSelectDialogTestShadowInput);

describe('search filtering', () => {
  it('filters case-insensitively against name and description', async () => {
    const el = (await fixture(
      html`<lr-tool-select-dialog open .tools=${TOOLS}></lr-tool-select-dialog>`,
    )) as LyraToolSelectDialog;
    const input = el.shadowRoot!.querySelector('[part="search-input"]') as HTMLInputElement;

    input.value = 'PYTHON';
    input.dispatchEvent(new Event('input'));
    await el.updateComplete;
    expect(el.shadowRoot!.querySelectorAll('[part="tool-row"]').length).to.equal(1);
    expect(checkboxFor(el, 'run_python')).to.exist;

    input.value = 'sandboxed';
    input.dispatchEvent(new Event('input'));
    await el.updateComplete;
    expect(el.shadowRoot!.querySelectorAll('[part="tool-row"]').length).to.equal(1);
    expect(checkboxFor(el, 'run_python')).to.exist;
  });

  it('contains native search input after committing query state without preventing the native event', async () => {
    const wrapper = await fixture<HTMLElement>(html`
      <div><lr-tool-select-dialog open .tools=${TOOLS}></lr-tool-select-dialog></div>
    `);
    const el = wrapper.querySelector('lr-tool-select-dialog') as LyraToolSelectDialog;
    const input = el.shadowRoot!.querySelector('[part="search-input"]') as HTMLInputElement;
    let hostInputs = 0;
    let ancestorInputs = 0;
    let queryDuringInput = '';
    el.addEventListener('input', () => hostInputs += 1);
    wrapper.addEventListener('input', () => ancestorInputs += 1);
    input.addEventListener('input', () => {
      queryDuringInput = (el as unknown as { query: string }).query;
    });

    input.value = 'python';
    const nativeInput = new Event('input', { bubbles: true, cancelable: true, composed: true });
    input.dispatchEvent(nativeInput);

    expect(queryDuringInput).to.equal('python');
    expect(nativeInput.defaultPrevented).to.equal(false);
    expect(hostInputs).to.equal(0);
    expect(ancestorInputs).to.equal(0);
    await el.updateComplete;
    expect(el.shadowRoot!.querySelectorAll('[part="tool-row"]').length).to.equal(1);
    expect(checkboxFor(el, 'run_python').value).to.equal('run_python');
  });

  it('hides a category entirely once it has zero matching tools, rather than an empty heading', async () => {
    const el = (await fixture(
      html`<lr-tool-select-dialog open .tools=${TOOLS}></lr-tool-select-dialog>`,
    )) as LyraToolSelectDialog;
    const input = el.shadowRoot!.querySelector('[part="search-input"]') as HTMLInputElement;

    input.value = 'python';
    input.dispatchEvent(new Event('input'));
    await el.updateComplete;

    const headings = [...el.shadowRoot!.querySelectorAll('[part="category-heading"]')].map(categoryHeadingName);
    expect(headings).to.deep.equal(['Code execution']);
  });

  it('shows an empty-state message with the query when nothing matches', async () => {
    const el = (await fixture(
      html`<lr-tool-select-dialog open .tools=${TOOLS}></lr-tool-select-dialog>`,
    )) as LyraToolSelectDialog;
    const input = el.shadowRoot!.querySelector('[part="search-input"]') as HTMLInputElement;

    input.value = 'nonexistent-tool';
    input.dispatchEvent(new Event('input'));
    await el.updateComplete;

    expect(el.shadowRoot!.querySelectorAll('[part="tool-row"]').length).to.equal(0);
    expect(el.shadowRoot!.querySelector('[part="empty"]')!.textContent).to.include('nonexistent-tool');
  });

  it('shows a generic empty message (not a query-specific one) when no tools were supplied at all', async () => {
    const el = (await fixture(
      html`<lr-tool-select-dialog open .tools=${[]}></lr-tool-select-dialog>`,
    )) as LyraToolSelectDialog;
    expect(el.shadowRoot!.querySelector('[part="empty"]')!.textContent!.trim()).to.equal('No tools available.');
  });

  it('localizes the no-tools-available message via .strings', async () => {
    const el = (await fixture(
      html`<lr-tool-select-dialog
        open
        .tools=${[]}
        .strings=${{ toolSelectNoneAvailable: 'Aucun outil disponible.' }}
      ></lr-tool-select-dialog>`,
    )) as LyraToolSelectDialog;
    expect(el.shadowRoot!.querySelector('[part="empty"]')!.textContent!.trim()).to.equal('Aucun outil disponible.');
  });

  it('honors a custom filter override in place of the default name/description match', async () => {
    const el = (await fixture(
      html`<lr-tool-select-dialog open .tools=${TOOLS}></lr-tool-select-dialog>`,
    )) as LyraToolSelectDialog;
    el.filter = (tool) => tool.id === 'send_email';
    const input = el.shadowRoot!.querySelector('[part="search-input"]') as HTMLInputElement;
    input.value = 'anything';
    input.dispatchEvent(new Event('input'));
    await el.updateComplete;

    expect(el.shadowRoot!.querySelectorAll('[part="tool-row"]').length).to.equal(1);
    expect(checkboxFor(el, 'send_email')).to.exist;
  });

  it('resets the search query (and the resulting grouping/empty-state) once the dialog closes, so reopening the same instance starts unfiltered', async () => {
    const el = (await fixture(
      html`<lr-tool-select-dialog open .tools=${TOOLS}></lr-tool-select-dialog>`,
    )) as LyraToolSelectDialog;
    const input = el.shadowRoot!.querySelector('[part="search-input"]') as HTMLInputElement;

    input.value = 'nonexistent-tool';
    input.dispatchEvent(new Event('input'));
    await el.updateComplete;
    expect(el.shadowRoot!.querySelectorAll('[part="tool-row"]').length).to.equal(0);

    el.close('api');
    await el.updateComplete;
    expect((el as unknown as { query: string }).query).to.equal('');

    el.open = true;
    await el.updateComplete;

    const reopenedInput = el.shadowRoot!.querySelector('[part="search-input"]') as HTMLInputElement;
    expect(reopenedInput.value).to.equal('');
    expect(el.shadowRoot!.querySelectorAll('[part="tool-row"]').length).to.equal(TOOLS.length);
    const headings = [...el.shadowRoot!.querySelectorAll('[part="category-heading"]')].map(categoryHeadingName);
    expect(headings).to.deep.equal(['Research', 'Code execution', 'Other']);
  });
});

describe('selection', () => {
  it('emits lr-change with the tool added to selected when its checkbox is checked', async () => {
    const el = (await fixture(
      html`<lr-tool-select-dialog open .tools=${TOOLS} .selectedToolIds=${['web_search']}></lr-tool-select-dialog>`,
    )) as LyraToolSelectDialog;
    const listener = oneEvent(el, 'lr-change');
    clickCheckbox(checkboxFor(el, 'run_python'));
    const { detail } = await listener;

    expect(detail.useDefaults).to.be.false;
    expect(detail.selectedToolIds).to.have.members(['web_search', 'run_python']);
    expect(el.selectedToolIds).to.have.members(['web_search', 'run_python']);
  });

  it('emits lr-change with the tool removed from selected when its checkbox is unchecked', async () => {
    const el = (await fixture(
      html`<lr-tool-select-dialog
        open
        .tools=${TOOLS}
        .selectedToolIds=${['web_search', 'run_python']}
      ></lr-tool-select-dialog>`,
    )) as LyraToolSelectDialog;
    const listener = oneEvent(el, 'lr-change');
    clickCheckbox(checkboxFor(el, 'web_search'));
    const { detail } = await listener;

    expect(detail.selectedToolIds).to.deep.equal(['run_python']);
    expect(el.selectedToolIds).to.deep.equal(['run_python']);
  });

  it('proposes a checkbox change before committing and never flips its checkbox when lr-change-request is canceled', async () => {
    const el = (await fixture(
      html`<lr-tool-select-dialog open .tools=${TOOLS} .selectedToolIds=${['web_search']}></lr-tool-select-dialog>`,
    )) as LyraToolSelectDialog;
    const checkbox = checkboxFor(el, 'web_search');
    let proposal: ToolSelectionChangeDetail | undefined;
    let selectedAtProposal: string[] | undefined;
    let useDefaultsAtProposal: boolean | undefined;
    let cancelable = false;
    el.addEventListener('lr-change-request', (event) => {
      const change = event as CustomEvent<ToolSelectionChangeDetail>;
      proposal = change.detail;
      selectedAtProposal = [...el.selectedToolIds];
      useDefaultsAtProposal = el.useDefaults;
      cancelable = change.cancelable;
      change.preventDefault();
    }, { once: true });

    clickCheckbox(checkbox);
    await checkbox.updateComplete;
    await el.updateComplete;

    expect(cancelable).to.be.true;
    expect(proposal).to.deep.equal({ selectedToolIds: [], useDefaults: false });
    expect(selectedAtProposal).to.deep.equal(['web_search']);
    expect(useDefaultsAtProposal).to.be.false;
    expect(el.selectedToolIds).to.deep.equal(['web_search']);
    expect(checkbox.checked).to.be.true;
  });

  it('emits one host lr-change for one bubbling tool-checkbox lr-change', async () => {
    const el = (await fixture(
      html`<lr-tool-select-dialog open .tools=${TOOLS} .selectedToolIds=${[]}></lr-tool-select-dialog>`,
    )) as LyraToolSelectDialog;
    let count = 0;
    el.addEventListener('lr-change', () => count++);

    clickCheckbox(checkboxFor(el, 'web_search'));
    await el.updateComplete;

    expect(count).to.equal(1);
  });

  it('contains the tool checkbox native and prefixed input/change events at the dialog boundary', async () => {
    const el = await fixture<LyraToolSelectDialog>(html`
      <lr-tool-select-dialog open .tools=${TOOLS}></lr-tool-select-dialog>
    `);
    const leaked = { input: 0, change: 0, lrInput: 0 };
    let aggregateChanges = 0;
    el.addEventListener('input', () => leaked.input++);
    el.addEventListener('change', () => leaked.change++);
    el.addEventListener('lr-input', () => leaked.lrInput++);
    el.addEventListener('lr-change', () => aggregateChanges++);

    clickCheckbox(checkboxFor(el, 'web_search'));
    await el.updateComplete;

    expect(leaked).to.deep.equal({ input: 0, change: 0, lrInput: 0 });
    expect(aggregateChanges).to.equal(1);
  });

  it('ignores clicks on a data-disabled tool row', async () => {
    const el = (await fixture(
      html`<lr-tool-select-dialog open .tools=${TOOLS} .selectedToolIds=${[]}></lr-tool-select-dialog>`,
    )) as LyraToolSelectDialog;
    let fired = false;
    el.addEventListener('lr-change', () => (fired = true));
    clickCheckbox(checkboxFor(el, 'run_shell'));
    await el.updateComplete;

    expect(fired).to.be.false;
    expect(el.selectedToolIds).to.deep.equal([]);
  });
});

describe('useDefaults', () => {
  it('defaults to false and leaves rows enabled', async () => {
    const el = (await fixture(
      html`<lr-tool-select-dialog open .tools=${TOOLS}></lr-tool-select-dialog>`,
    )) as LyraToolSelectDialog;
    expect(el.useDefaults).to.be.false;
    expect(checkboxFor(el, 'web_search').disabled).to.be.false;
    expect((el.shadowRoot!.querySelector('[part="defaults-hint"]')) == null).to.be.true;
  });

  it('disables every non-individually-disabled row and shows a hint while true', async () => {
    const el = (await fixture(
      html`<lr-tool-select-dialog open use-defaults .tools=${TOOLS} .selectedToolIds=${['web_search']}></lr-tool-select-dialog>`,
    )) as LyraToolSelectDialog;
    expect(checkboxFor(el, 'web_search').disabled).to.be.true;
    expect(checkboxFor(el, 'web_search').checked).to.be.true;
    expect(el.shadowRoot!.querySelector('[part="defaults-hint"]')).to.exist;
  });

  it('flips useDefaults false and emits lr-change when the switch is turned off', async () => {
    const el = (await fixture(
      html`<lr-tool-select-dialog open use-defaults .tools=${TOOLS} .selectedToolIds=${['web_search']}></lr-tool-select-dialog>`,
    )) as LyraToolSelectDialog;
    const toggle = el.shadowRoot!.querySelector('[part="defaults-toggle"]') as HTMLElement;
    const base = toggle.shadowRoot!.querySelector('[part~="base"]') as HTMLElement;

    const listener = oneEvent(el, 'lr-change');
    base.click();
    const { detail } = await listener;

    expect(el.useDefaults).to.be.false;
    expect(el.hasAttribute('use-defaults')).to.be.false;
    expect(detail.useDefaults).to.be.false;
    expect(detail.selectedToolIds).to.deep.equal(['web_search']);
    expect(checkboxFor(el, 'web_search').disabled).to.be.false;
  });

  it('proposes a defaults change before committing and never flips its switch when lr-change-request is canceled', async () => {
    const el = (await fixture(
      html`<lr-tool-select-dialog open use-defaults .tools=${TOOLS} .selectedToolIds=${['web_search']}></lr-tool-select-dialog>`,
    )) as LyraToolSelectDialog;
    const toggle = el.shadowRoot!.querySelector('[part="defaults-toggle"]') as LyraSwitch;
    const base = toggle.shadowRoot!.querySelector('[part~="base"]') as HTMLElement;
    let proposal: ToolSelectionChangeDetail | undefined;
    let selectedAtProposal: string[] | undefined;
    let useDefaultsAtProposal: boolean | undefined;
    let cancelable = false;
    el.addEventListener('lr-change-request', (event) => {
      const change = event as CustomEvent<ToolSelectionChangeDetail>;
      proposal = change.detail;
      selectedAtProposal = [...el.selectedToolIds];
      useDefaultsAtProposal = el.useDefaults;
      cancelable = change.cancelable;
      change.preventDefault();
    }, { once: true });

    base.click();
    await toggle.updateComplete;
    await el.updateComplete;

    expect(cancelable).to.be.true;
    expect(proposal).to.deep.equal({ selectedToolIds: ['web_search'], useDefaults: false });
    expect(selectedAtProposal).to.deep.equal(['web_search']);
    expect(useDefaultsAtProposal).to.be.true;
    expect(el.useDefaults).to.be.true;
    expect(el.hasAttribute('use-defaults')).to.be.true;
    expect(toggle.checked).to.be.true;
    expect(checkboxFor(el, 'web_search').disabled).to.be.true;
  });

  it('emits one host lr-change for one bubbling defaults-toggle lr-change', async () => {
    const el = (await fixture(
      html`<lr-tool-select-dialog open use-defaults .tools=${TOOLS}></lr-tool-select-dialog>`,
    )) as LyraToolSelectDialog;
    const toggle = el.shadowRoot!.querySelector('[part="defaults-toggle"]') as HTMLElement;
    const base = toggle.shadowRoot!.querySelector('[part~="base"]') as HTMLElement;
    let count = 0;
    el.addEventListener('lr-change', () => count++);

    base.click();
    await el.updateComplete;

    expect(count).to.equal(1);
  });

  it('contains the defaults switch native and prefixed input/change events at the dialog boundary', async () => {
    const el = await fixture<LyraToolSelectDialog>(html`
      <lr-tool-select-dialog open use-defaults .tools=${TOOLS}></lr-tool-select-dialog>
    `);
    const toggle = el.shadowRoot!.querySelector('[part="defaults-toggle"]') as LyraSwitch;
    const leaked = { input: 0, change: 0, lrInput: 0 };
    let aggregateChanges = 0;
    el.addEventListener('input', () => leaked.input++);
    el.addEventListener('change', () => leaked.change++);
    el.addEventListener('lr-input', () => leaked.lrInput++);
    el.addEventListener('lr-change', () => aggregateChanges++);

    (toggle.shadowRoot!.querySelector('[part~="base"]') as HTMLElement).click();
    await el.updateComplete;

    expect(leaked).to.deep.equal({ input: 0, change: 0, lrInput: 0 });
    expect(aggregateChanges).to.equal(1);
  });
});

describe('dismissal', () => {
  it('offers consistent show() and hide() lifecycle methods', async () => {
    const el = await fixture<LyraToolSelectDialog>(html`
      <lr-tool-select-dialog></lr-tool-select-dialog>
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
    const el = await fixture<LyraToolSelectDialog>(html`
      <lr-tool-select-dialog open></lr-tool-select-dialog>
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
    const el = await fixture<LyraToolSelectDialog>(html`
      <lr-tool-select-dialog open light-dismiss></lr-tool-select-dialog>
    `);
    const listener = oneEvent(el, 'lr-close');
    (el.shadowRoot!.querySelector('[part="backdrop"]') as HTMLElement).click();
    const { detail } = await listener;

    expect(el.open).to.be.false;
    expect(detail).to.deep.equal({ reason: 'backdrop' });
  });

  it('closes on Escape and emits lr-close with reason "escape"', async () => {
    const el = (await fixture(
      html`<lr-tool-select-dialog open></lr-tool-select-dialog>`,
    )) as LyraToolSelectDialog;
    const listener = oneEvent(el, 'lr-close');
    document.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape' }));
    const { detail } = await listener;

    expect(el.open).to.be.false;
    expect(detail).to.deep.equal({ reason: 'escape' });
  });

  it('does not respond to Escape while closed', async () => {
    const el = (await fixture(html`<lr-tool-select-dialog></lr-tool-select-dialog>`)) as LyraToolSelectDialog;
    let fired = false;
    el.addEventListener('lr-close', () => (fired = true));

    document.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape' }));
    await el.updateComplete;

    expect(fired).to.be.false;
  });

  it('close() is a no-op when already closed (no duplicate event, no error)', async () => {
    const el = (await fixture(html`<lr-tool-select-dialog></lr-tool-select-dialog>`)) as LyraToolSelectDialog;
    let count = 0;
    el.addEventListener('lr-close', () => count++);

    el.close('api');
    el.close('api');
    await el.updateComplete;

    expect(count).to.equal(0);
  });

  it('close() sets open false, emits with the given reason, and is idempotent once closed', async () => {
    const el = (await fixture(html`<lr-tool-select-dialog open></lr-tool-select-dialog>`)) as LyraToolSelectDialog;
    let count = 0;
    let detail: unknown;
    el.addEventListener('lr-close', (e) => {
      count++;
      detail = (e as CustomEvent).detail;
    });

    el.close('done');
    el.close('done');
    await el.updateComplete;

    expect(el.open).to.be.false;
    expect(count).to.equal(1);
    expect(detail).to.deep.equal({ reason: 'done' });
  });
});

describe('focus management', () => {
  it('moves focus to the search input when opened (the first focusable element, with no special-casing)', async () => {
    const el = (await fixture(
      html`<lr-tool-select-dialog .tools=${TOOLS}></lr-tool-select-dialog>`,
    )) as LyraToolSelectDialog;
    el.open = true;
    await el.updateComplete;

    expect((el.shadowRoot!.activeElement) === (el.shadowRoot!.querySelector('[part="search-input"]'))).to.equal(true);
  });

  it('returns focus to the element that was focused before the dialog opened', async () => {
    const trigger = document.createElement('button');
    trigger.textContent = 'open';
    document.body.appendChild(trigger);
    trigger.focus();

    const el = (await fixture(
      html`<lr-tool-select-dialog .tools=${TOOLS}></lr-tool-select-dialog>`,
    )) as LyraToolSelectDialog;
    el.open = true;
    await el.updateComplete;
    expect((el.shadowRoot!.activeElement) === (el.shadowRoot!.querySelector('[part="search-input"]'))).to.equal(true);

    el.close('api');
    await el.updateComplete;
    expect((document.activeElement) === (trigger)).to.equal(true);

    trigger.remove();
  });

  it('returns focus to an opener the host re-shows only after lr-close', async () => {
    const el = (await fixture(
      html`<lr-tool-select-dialog .tools=${TOOLS}></lr-tool-select-dialog>`,
    )) as LyraToolSelectDialog;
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

  it('re-dispatches bubbling, composed focus/blur events from the search input on the host', async () => {
    const el = (await fixture(
      html`<lr-tool-select-dialog open .tools=${TOOLS}></lr-tool-select-dialog>`,
    )) as LyraToolSelectDialog;
    await el.updateComplete;
    const searchInput = el.shadowRoot!.querySelector('[part="search-input"]') as HTMLInputElement;
    // Opening already moved focus to the search input (see the sibling test
    // above); blur it first so the subsequent .focus() actually fires a new
    // native focus event to bridge.
    searchInput.blur();
    await el.updateComplete;

    const focusPromise = oneEvent(el, 'focus');
    searchInput.focus();
    const focusEvent = await focusPromise;
    expect(focusEvent.bubbles).to.be.true;
    expect(focusEvent.composed).to.be.true;

    const blurPromise = oneEvent(el, 'blur');
    searchInput.blur();
    const blurEvent = await blurPromise;
    expect(blurEvent.bubbles).to.be.true;
    expect(blurEvent.composed).to.be.true;
  });

  it('traps Tab focus inside the panel, wrapping last->first and first->last', async () => {
    const el = (await fixture(
      html`<lr-tool-select-dialog open .tools=${TOOLS}
        ><div slot="footer"><button>last</button></div></lr-tool-select-dialog
      >`,
    )) as LyraToolSelectDialog;
    await el.updateComplete;
    const last = el.querySelector('[slot="footer"] button') as HTMLButtonElement;
    const searchInput = el.shadowRoot!.querySelector('[part="search-input"]') as HTMLInputElement;

    last.focus();
    const tabForward = new KeyboardEvent('keydown', { key: 'Tab', bubbles: true, cancelable: true });
    document.dispatchEvent(tabForward);
    expect(tabForward.defaultPrevented).to.be.true;
    expect((el.shadowRoot!.activeElement) === (searchInput)).to.equal(true);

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
    const el = (await fixture(
      html`<lr-tool-select-dialog open
        ><tool-select-dialog-test-shadow-input slot="footer"></tool-select-dialog-test-shadow-input
      ></lr-tool-select-dialog>`,
    )) as LyraToolSelectDialog;
    await el.updateComplete;
    const shadowHost = el.querySelector(
      'tool-select-dialog-test-shadow-input',
    ) as ToolSelectDialogTestShadowInput;
    const input = shadowHost.shadowRoot!.querySelector('input') as HTMLInputElement;
    const searchInput = el.shadowRoot!.querySelector('[part="search-input"]') as HTMLInputElement;

    input.focus();
    const tabForward = new KeyboardEvent('keydown', { key: 'Tab', bubbles: true, cancelable: true });
    document.dispatchEvent(tabForward);
    expect(tabForward.defaultPrevented).to.be.true;
    expect((el.shadowRoot!.activeElement) === (searchInput)).to.equal(true);

    const tabBackward = new KeyboardEvent('keydown', { key: 'Tab', shiftKey: true, bubbles: true, cancelable: true });
    document.dispatchEvent(tabBackward);
    expect(tabBackward.defaultPrevented).to.be.true;
    expect((shadowHost.shadowRoot!.activeElement) === (input)).to.equal(true);
  });
});

describe('scroll lock', () => {
  it('locks document scroll while open and releases it on close', async () => {
    const el = (await fixture(html`<lr-tool-select-dialog></lr-tool-select-dialog>`)) as LyraToolSelectDialog;
    el.open = true;
    await el.updateComplete;
    expect(pageOverflow()).to.equal('hidden');

    el.close('api');
    await el.updateComplete;
    expect(pageOverflow()).to.equal('');
  });

  it('releases the scroll lock on disconnect while open', async () => {
    const el = (await fixture(html`<lr-tool-select-dialog open></lr-tool-select-dialog>`)) as LyraToolSelectDialog;
    await el.updateComplete;
    expect(pageOverflow()).to.equal('hidden');

    el.remove();

    expect(pageOverflow()).to.equal('');
  });
});

describe('footer slot', () => {
  it('hides the footer wrapper when nothing is slotted into it, shows it once slotted', async () => {
    const el = (await fixture(html`<lr-tool-select-dialog open></lr-tool-select-dialog>`)) as LyraToolSelectDialog;
    const footer = el.shadowRoot!.querySelector('[part="footer"]') as HTMLElement;
    expect(footer.hasAttribute('hidden')).to.be.true;

    const button = document.createElement('button');
    button.slot = 'footer';
    el.appendChild(button);
    await waitUntil(() => !footer.hasAttribute('hidden'));

    expect(footer.hasAttribute('hidden')).to.be.false;
  });

  it('renders the footer wrapper visible on first paint when footer content is present before upgrade', async () => {
    const el = (await fixture(
      html`<lr-tool-select-dialog open><button slot="footer">Done</button></lr-tool-select-dialog>`,
    )) as LyraToolSelectDialog;
    const footer = el.shadowRoot!.querySelector('[part="footer"]') as HTMLElement;
    expect(footer.hasAttribute('hidden')).to.be.false;
  });

  it('keeps an unbroken slotted footer action reachable inside a 320px allocation', async () => {
    const wrapper = await fixture<HTMLDivElement>(html`
      <div style="inline-size:320px;block-size:480px">
        <lr-tool-select-dialog
          open
          style="position:relative;inset:auto;display:flex;inline-size:320px;block-size:480px;box-sizing:border-box"
          .tools=${TOOLS}
        >
          <button slot="footer">${'FinishSelectionWithoutNaturalBreaks'.repeat(10)}</button>
        </lr-tool-select-dialog>
      </div>
    `);
    const el = wrapper.querySelector('lr-tool-select-dialog') as LyraToolSelectDialog;
    const panel = el.shadowRoot!.querySelector<HTMLElement>('[part="panel"]')!;
    const footer = el.shadowRoot!.querySelector<HTMLElement>('[part="footer"]')!;
    const action = el.querySelector<HTMLButtonElement>('[slot="footer"]')!;

    expect(Math.ceil(el.getBoundingClientRect().width)).to.be.at.most(320);
    expect(footer.scrollWidth).to.be.at.most(footer.clientWidth + 1);
    expect(action.getBoundingClientRect().left).to.be.at.least(panel.getBoundingClientRect().left - 1);
    expect(action.getBoundingClientRect().right).to.be.at.most(panel.getBoundingClientRect().right + 1);
  });
});

/** Records every write that reaches `checked`'s own setter on one composed control, then restores
 *  the prototype accessor. A dialog that lets its child flip and writes it back does so inside the
 *  same task, so Lit coalesces both writes into one render and reading `checked` afterwards cannot
 *  tell "never flipped" from "flipped and snapped back". The write log can. */
function recordCheckedWrites(control: LyraCheckbox | LyraSwitch): {
  writes: boolean[];
  release: () => void;
} {
  // The accessor lives on a mixin prototype, so walk the chain to the class that defines it.
  let owner = Object.getPrototypeOf(control) as object;
  while (!Object.prototype.hasOwnProperty.call(owner, 'checked')) owner = Object.getPrototypeOf(owner) as object;
  const descriptor = Object.getOwnPropertyDescriptor(owner, 'checked')!;
  const writes: boolean[] = [];
  Object.defineProperty(control, 'checked', {
    configurable: true,
    get: () => descriptor.get!.call(control) as boolean,
    set: (next: boolean) => {
      writes.push(Boolean(next));
      descriptor.set!.call(control, next);
    },
  });
  return {
    writes,
    release: () => {
      delete (control as unknown as Record<string, unknown>)['checked'];
    },
  };
}

describe('vetoed toggles never flip the composed control', () => {
  it('leaves a tool checkbox untouched when the host cancels the proposed lr-change-request', async () => {
    const el = (await fixture(
      html`<lr-tool-select-dialog open .tools=${TOOLS} .selectedToolIds=${['web_search']}></lr-tool-select-dialog>`,
    )) as LyraToolSelectDialog;
    const checkbox = checkboxFor(el, 'web_search');
    const spy = recordCheckedWrites(checkbox);
    el.addEventListener('lr-change-request', (event) => event.preventDefault());

    try {
      clickCheckbox(checkbox);
      await checkbox.updateComplete;
      await el.updateComplete;

      expect(
        spy.writes,
        'the vetoed checkbox is never written at all, not written and written back',
      ).to.deep.equal([]);
      expect(checkbox.checked).to.be.true;
      expect(el.selectedToolIds).to.deep.equal(['web_search']);
    } finally {
      spy.release();
    }
  });

  it('leaves the defaults switch untouched when the host cancels the proposed lr-change-request', async () => {
    const el = (await fixture(
      html`<lr-tool-select-dialog open use-defaults .tools=${TOOLS} .selectedToolIds=${['web_search']}></lr-tool-select-dialog>`,
    )) as LyraToolSelectDialog;
    const toggle = el.shadowRoot!.querySelector('[part="defaults-toggle"]') as LyraSwitch;
    const spy = recordCheckedWrites(toggle);
    el.addEventListener('lr-change-request', (event) => event.preventDefault());

    try {
      (toggle.shadowRoot!.querySelector('[part~="base"]') as HTMLElement).click();
      await toggle.updateComplete;
      await el.updateComplete;

      expect(
        spy.writes,
        'the vetoed switch is never written at all, not written and written back',
      ).to.deep.equal([]);
      expect(toggle.checked).to.be.true;
      expect(el.useDefaults).to.be.true;
    } finally {
      spy.release();
    }
  });

  it('contains the composed controls own change requests at the dialog boundary', async () => {
    const el = (await fixture(
      html`<lr-tool-select-dialog open use-defaults .tools=${TOOLS}></lr-tool-select-dialog>`,
    )) as LyraToolSelectDialog;
    const toggle = el.shadowRoot!.querySelector('[part="defaults-toggle"]') as LyraSwitch;
    const requests: unknown[] = [];
    el.addEventListener('lr-change-request', (event) => requests.push(event.detail));

    (toggle.shadowRoot!.querySelector('[part~="base"]') as HTMLElement).click();
    await el.updateComplete;
    clickCheckbox(checkboxFor(el, 'web_search'));
    await el.updateComplete;

    expect(requests, 'one aggregate request for each toggle').to.deep.equal([
      { selectedToolIds: [], useDefaults: false },
      { selectedToolIds: ['web_search'], useDefaults: false },
    ]);
  });
});

describe('native modal interoperability', () => {
  it('reconciles a directly closed native carrier through one public API close', async () => {
    const wrapper = await fixture<HTMLDivElement>(html`<div>
      <dialog><button>Return</button></dialog>
      <lr-tool-select-dialog></lr-tool-select-dialog>
    </div>`);
    const native = wrapper.querySelector('dialog')!;
    const el = wrapper.querySelector('lr-tool-select-dialog') as LyraToolSelectDialog;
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
    const el = await fixture<LyraToolSelectDialog>(html`<lr-tool-select-dialog open></lr-tool-select-dialog>`);
    expect(el.shadowRoot!.querySelector('dialog') === null).to.equal(true);
    expect(el.shadowRoot!.querySelector('[part="panel"]')!.getAttribute('role')).to.equal('dialog');
  });

  it('accepts pointer input and focus above an existing native modal and Escape leaves its owner open', async () => {
    const wrapper = await fixture<HTMLDivElement>(html`<div>
      <dialog><button>Open tool dialog</button></dialog>
      <lr-tool-select-dialog></lr-tool-select-dialog>
    </div>`);
    const native = wrapper.querySelector('dialog')!;
    const el = wrapper.querySelector('lr-tool-select-dialog') as LyraToolSelectDialog;
    try {
      native.showModal();
      el.show();
      await el.updateComplete;
      expect(document.activeElement === el, 'initial focus enters the body-mounted tool dialog').to.equal(true);
      expect(el.parentElement === wrapper).to.equal(true);
      const carrier = el.shadowRoot!.querySelector('dialog')!;
      const carrierRect = carrier.getBoundingClientRect();
      expect(carrierRect.left).to.be.closeTo(0, 1);
      expect(carrierRect.top).to.be.closeTo(0, 1);
      expect(carrierRect.width).to.be.closeTo(window.innerWidth, 1);
      expect(carrierRect.height).to.be.closeTo(window.innerHeight, 1);
      expect(getComputedStyle(carrier).borderTopWidth).to.equal('0px');
      expect(getComputedStyle(carrier).backgroundColor).to.equal('rgba(0, 0, 0, 0)');
      expect(el.shadowRoot!.querySelectorAll('[role="dialog"]').length).to.equal(1);
      expect(el.shadowRoot!.querySelector('[role="dialog"]')!.hasAttribute('aria-labelledby')).to.equal(true);
      const target = el.shadowRoot!.querySelector<HTMLElement>('[part="search-input"]')!;
      const rect = target.getBoundingClientRect();
      await sendMouse({ type: 'click', position: [Math.round(rect.left + rect.width / 2), Math.round(rect.top + rect.height / 2)] });
      await el.updateComplete;
      await sendKeys({ type: 'search' });
      expect((target as HTMLInputElement).value).to.equal('search');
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
