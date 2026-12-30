import { aTimeout, expect, fixture, html, oneEvent, waitUntil } from '@open-wc/testing';
import { sendKeys, setViewport } from '@web/test-runner-commands';
import { ANNOUNCEMENT_SINK_ATTRIBUTE } from '../../../internal/announcer.js';
import { deepActiveElementIn } from '../../../internal/active-element.js';
import { activateOverlay } from '../../../internal/overlay-manager.js';
import { captureDeprecationWarnings } from '../../../../test/expected-deprecations.js';
import { renderedTemplateWhitespace } from '../../../../test/rendered-whitespace.js';
import { enterForcedColors, setForcedColors, setReducedMotion } from '../../../../test/wtr-media.js';
import { focusByKeyboard } from '../../../../test/wtr-focus.js';
import { hoverUntilMatched, resetMouse, sendMouse } from '../../../../test/wtr-mouse.js';
import type {
  ActionBarClearReason,
  ActionBarCloseReason,
  ActionBarPlacement,
  LyraActionBar,
  LyraActionBarClearDetail,
  LyraActionBarClearReason,
  LyraActionBarCloseReason,
  LyraActionBarPlacement,
} from './action-bar.class.js';
import '../../lr-action-bar.js';
import '../../lr-button.js';

/** The toolbar fades in, and a contrast check that samples a partly transparent frame fails. */
async function entranceSettled(el: LyraActionBar): Promise<void> {
  const toolbar = el.shadowRoot!.querySelector<HTMLElement>('[part="toolbar"]')!;
  await waitUntil(() => toolbar.getAnimations().length === 0, 'the entrance animation has finished');
}

function politeAnnouncements(doc: Document = document): string[] {
  const sink = doc.querySelector<HTMLElement>(`[${ANNOUNCEMENT_SINK_ATTRIBUTE}="polite"]`);
  if (!sink) return [];
  return Array.from(sink.children, (child) => child.textContent?.trim() ?? '').filter(Boolean);
}

async function flushMicrotasks(): Promise<void> {
  await Promise.resolve();
  await Promise.resolve();
  await Promise.resolve();
}

describe('<lr-action-bar>', () => {
  afterEach(async () => {
    await setReducedMotion('no-preference');
    await setForcedColors('none');
  });

  it('stays hidden by default when closed without rendering a toolbar or emitting mount events', async () => {
    const el = await fixture<LyraActionBar>(html`
      <lr-action-bar>
        <button type="button">Archive</button>
      </lr-action-bar>
    `);

    expect(el.open).to.equal(false);
    expect(el.count).to.equal(0);
    expect(el.placement).to.equal('bottom');
    expect(el.sticky).to.equal(false);
    expect(el.withoutEscapeClears).to.equal(false);
    expect(el.escapeClears).to.equal(true);
    expect(el.shadowRoot!.querySelector('[part="toolbar"]') === null).to.equal(true);
    expect(getComputedStyle(el).display).to.equal('none');
    expect(el.clear()).to.equal(false);
  });

  it('renders an accessible open toolbar with localized count, slotted actions, end slot, and clear button', async () => {
    let showCount = 0;
    const container = await fixture<HTMLDivElement>(html`
      <div>
        <lr-action-bar open count="3" @lr-show=${() => { showCount += 1; }}>
          <button type="button" id="archive">Archive</button>
          <button type="button" id="delete">Delete</button>
          <button type="button" slot="end" id="select-all">Select all</button>
        </lr-action-bar>
      </div>
    `);
    const el = container.querySelector<LyraActionBar>('lr-action-bar')!;
    await el.updateComplete;

    const toolbar = el.shadowRoot!.querySelector<HTMLElement>('[part="toolbar"]')!;
    const countEl = el.shadowRoot!.querySelector<HTMLElement>('[part="count"]')!;
    const endEl = el.shadowRoot!.querySelector<HTMLElement>('[part="end"]')!;
    const clearBtn = el.shadowRoot!.querySelector<HTMLButtonElement>('[part="clear-button"]')!;
    const clearIcon = el.shadowRoot!.querySelector<HTMLElement>('[part="clear-icon"]')!;

    expect(showCount).to.equal(0);
    expect(toolbar.getAttribute('role')).to.equal('toolbar');
    expect(toolbar.getAttribute('aria-label')).to.equal('Selection actions');
    expect(countEl.textContent?.trim()).to.equal('3 selected');
    expect(endEl.hidden).to.equal(false);
    expect(clearBtn.getAttribute('aria-label')).to.equal('Clear selection');
    expect(clearIcon.getAttribute('aria-hidden')).to.equal('true');
    expect(getComputedStyle(el).position).to.equal('fixed');
    expect(renderedTemplateWhitespace(el)).to.deep.equal([]);

    const rect = clearBtn.getBoundingClientRect();
    expect(rect.width).to.be.at.least(36);
    expect(rect.height).to.be.at.least(36);

    await entranceSettled(el);
    await expect(el).to.be.accessible();
  });

  it('hides the end wrapper when empty and supports custom count slot', async () => {
    const el = await fixture<LyraActionBar>(html`
      <lr-action-bar open count="5">
        <span slot="count">5 items picked</span>
        <button type="button">Move</button>
      </lr-action-bar>
    `);
    await el.updateComplete;

    const endEl = el.shadowRoot!.querySelector<HTMLElement>('[part="end"]')!;
    const countSlot = el.shadowRoot!.querySelector<HTMLSlotElement>('slot[name="count"]')!;
    expect(endEl.hidden).to.equal(true);
    expect(countSlot.assignedElements().length).to.equal(1);
    expect(countSlot.assignedElements()[0]?.textContent?.trim()).to.equal('5 items picked');
    await entranceSettled(el);
    await expect(el).to.be.accessible();
  });

  it('handles open transitions, lr-show/lr-hide events, and count normalization', async () => {
    const el = await fixture<LyraActionBar>(html`
      <lr-action-bar count="   ">
        <button type="button">Export</button>
      </lr-action-bar>
    `);
    expect(el.count).to.equal(0);

    const showPromise = oneEvent(el, 'lr-show');
    el.count = 1234.9;
    el.open = true;
    const showEvent = await showPromise;
    await el.updateComplete;
    expect(showEvent.cancelable).to.equal(true);
    expect(el.hasAttribute('open')).to.equal(true);
    expect(el.shadowRoot!.querySelector('[part="count"]')?.textContent?.trim()).to.match(/1.?234 selected/);

    // Non-finite and negative numbers normalize safely to 0.
    el.count = Number.NaN;
    await el.updateComplete;
    expect(el.shadowRoot!.querySelector('[part="count"]')?.textContent?.trim()).to.equal('0 selected');

    el.count = -7;
    await el.updateComplete;
    expect(el.shadowRoot!.querySelector('[part="count"]')?.textContent?.trim()).to.equal('0 selected');

    el.count = Number.POSITIVE_INFINITY;
    await el.updateComplete;
    expect(el.shadowRoot!.querySelector('[part="count"]')?.textContent?.trim()).to.equal('0 selected');

    el.setAttribute('count', '');
    await el.updateComplete;
    expect(el.count).to.equal(0);

    const hidePromise = oneEvent(el, 'lr-hide');
    el.open = false;
    const hideEvent = (await hidePromise) as CustomEvent<{ reason: string }>;
    await el.updateComplete;
    expect(hideEvent.cancelable).to.equal(false);
    expect(hideEvent.detail).to.deep.equal({ reason: 'api' });
    expect(el.hasAttribute('open')).to.equal(false);
  });

  it('normalizes placement, supports top/sticky positioning, and handles string attribute removal', async () => {
    const el = await fixture<LyraActionBar>(html`
      <lr-action-bar open count="2" placement="invalid" label="Bulk row actions" aria-label="Host toolbar name">
        <button type="button">Tag</button>
      </lr-action-bar>
    `);
    await el.updateComplete;

    expect(el.placement).to.equal('bottom');
    expect(el.getAttribute('placement')).to.equal('bottom');

    const toolbar = el.shadowRoot!.querySelector<HTMLElement>('[part="toolbar"]')!;
    // Host aria-label wins over label and default.
    expect(toolbar.getAttribute('aria-label')).to.equal('Host toolbar name');

    // Removing aria-label falls back cleanly to label without throwing.
    el.removeAttribute('aria-label');
    await el.updateComplete;
    expect(toolbar.getAttribute('aria-label')).to.equal('Bulk row actions');

    // Removing label falls back cleanly to localized default (null-guarded String converter!).
    el.removeAttribute('label');
    await el.updateComplete;
    expect(toolbar.getAttribute('aria-label')).to.equal('Selection actions');

    // Whitespace-only label falls back to default as well.
    el.label = '   ';
    await el.updateComplete;
    expect(toolbar.getAttribute('aria-label')).to.equal('Selection actions');

    // Same-value assignment is a clean no-op; valid 'top' and invalid JS write normalize cleanly.
    el.placement = 'bottom';
    el.placement = 'top';
    await el.updateComplete;
    expect(el.getAttribute('placement')).to.equal('top');
    expect(getComputedStyle(el).insetBlockStart).to.not.equal('auto');

    el.placement = 'sideways' as LyraActionBarPlacement;
    // Compile-time equivalence check for deprecated unprefixed type aliases.
    const _compatPlacement: ActionBarPlacement = 'bottom';
    const _compatClear: ActionBarClearReason = 'escape';
    const _compatClose: ActionBarCloseReason = 'api';
    const _canonicalPlacement: LyraActionBarPlacement = _compatPlacement;
    const _canonicalClear: LyraActionBarClearReason = _compatClear;
    const _canonicalClose: LyraActionBarCloseReason = _compatClose;
    expect([_canonicalPlacement, _canonicalClear, _canonicalClose]).to.deep.equal(['bottom', 'escape', 'api']);
    await el.updateComplete;
    expect(el.placement).to.equal('bottom');
    expect(el.getAttribute('placement')).to.equal('bottom');

    el.removeAttribute('placement');
    await el.updateComplete;
    expect(el.placement).to.equal('bottom');

    // Sticky positioning switch (bottom and top).
    el.sticky = true;
    await el.updateComplete;
    expect(getComputedStyle(el).position).to.equal('sticky');

    el.placement = 'top';
    await el.updateComplete;
    expect(getComputedStyle(el).position).to.equal('sticky');
  });

  it('forwards host aria-describedby to the inner role="toolbar"', async () => {
    const wrapper = await fixture<HTMLDivElement>(html`
      <div>
        <p id="bar-help">Applies to all selected rows</p>
        <lr-action-bar open count="2" aria-describedby="bar-help">
          <button type="button">Archive</button>
        </lr-action-bar>
      </div>
    `);
    const el = wrapper.querySelector<LyraActionBar>('lr-action-bar')!;
    await el.updateComplete;

    const toolbar = el.shadowRoot!.querySelector<HTMLElement>('[part="toolbar"]')!;
    const describedByAttr = toolbar.getAttribute('aria-describedby') ?? '';
    const describedByEls = (toolbar as HTMLElement & { ariaDescribedByElements?: Element[] | null })
      .ariaDescribedByElements;
    const hasLink =
      describedByAttr.includes('bar-help') ||
      Boolean(describedByEls?.some((node) => node.id === 'bar-help'));
    expect(hasLink).to.equal(true);
  });

  it('supports .strings overrides across label, count summary, clear button, and announcements', async () => {
    const el = await fixture<LyraActionBar>(html`
      <lr-action-bar count="0">
        <button type="button">Archive</button>
      </lr-action-bar>
    `);
    el.strings = {
      actionBarLabel: 'Bulk actions',
      actionBarSelectedCount: '{count} chosen',
      actionBarClearSelection: 'Deselect all',
      actionBarSelectionCleared: 'All deselected',
    } as typeof el.strings;
    el.count = 4;
    el.open = true;
    await el.updateComplete;

    const toolbar = el.shadowRoot!.querySelector<HTMLElement>('[part="toolbar"]')!;
    const countEl = el.shadowRoot!.querySelector<HTMLElement>('[part="count"]')!;
    const clearBtn = el.shadowRoot!.querySelector<HTMLButtonElement>('[part="clear-button"]')!;

    expect(toolbar.getAttribute('aria-label')).to.equal('Bulk actions');
    expect(countEl.textContent?.trim()).to.equal('4 chosen');
    expect(clearBtn.getAttribute('aria-label')).to.equal('Deselect all');
    expect(politeAnnouncements().includes('4 chosen')).to.equal(true);

    clearBtn.click();
    await el.updateComplete;
    expect(politeAnnouncements().includes('All deselected')).to.equal(true);

    // Blank override omits aria-label instead of rendering aria-label="".
    el.strings = { actionBarLabel: '   ' } as typeof el.strings;
    el.open = true;
    await el.updateComplete;
    const reopenedToolbar = el.shadowRoot!.querySelector<HTMLElement>('[part="toolbar"]')!;
    expect(reopenedToolbar.hasAttribute('aria-label')).to.equal(false);
  });

  it('emits cancelable lr-clear-request and non-cancelable lr-clear on clear button, Escape, and clear()', async () => {
    const wrapper = await fixture<HTMLDivElement>(html`
      <div>
        <button type="button" id="trigger">Row checkbox</button>
        <lr-action-bar count="2">
          <button type="button" id="act">Archive</button>
        </lr-action-bar>
      </div>
    `);
    const trigger = wrapper.querySelector<HTMLButtonElement>('#trigger')!;
    const el = wrapper.querySelector<LyraActionBar>('lr-action-bar')!;
    trigger.focus();

    el.open = true;
    await el.updateComplete;
    await flushMicrotasks();

    // 1. Veto clear button click on lr-clear-request (no lr-clear emitted).
    let committedClears = 0;
    const countCommitted = () => { committedClears += 1; };
    el.addEventListener('lr-clear', countCommitted);
    const vetoOnce = (event: CustomEvent<LyraActionBarClearDetail>) => {
      expect(event.cancelable).to.equal(true);
      expect(event.detail.reason).to.equal('clear-button');
      event.preventDefault();
    };
    el.addEventListener('lr-clear-request', vetoOnce, { once: true });
    const clearBtn = el.shadowRoot!.querySelector<HTMLButtonElement>('[part="clear-button"]')!;
    clearBtn.focus();
    clearBtn.click();
    await el.updateComplete;
    expect(el.open).to.equal(true);
    expect(committedClears).to.equal(0);
    el.removeEventListener('lr-clear', countCommitted);

    // 2. Allow clear button click: closes bar, emits non-cancelable lr-clear & lr-hide, restores focus to trigger.
    const clearPromise = oneEvent(el, 'lr-clear');
    const hidePromise = oneEvent(el, 'lr-hide');
    clearBtn.click();
    const clearEvent = (await clearPromise) as CustomEvent<LyraActionBarClearDetail>;
    expect(clearEvent.cancelable).to.equal(false);
    expect(clearEvent.detail.reason).to.equal('clear-button');
    expect(Object.isFrozen(clearEvent.detail)).to.equal(true);
    await hidePromise;
    await el.updateComplete;
    expect(el.open).to.equal(false);
    expect((deepActiveElementIn(document) as HTMLElement | null)?.id).to.equal('trigger');

    // 3. Reopen and dismiss via Escape through activateOverlay().
    el.open = true;
    await el.updateComplete;
    await flushMicrotasks();

    const escClearPromise = oneEvent(el, 'lr-clear');
    await sendKeys({ press: 'Escape' });
    const escEvent = (await escClearPromise) as CustomEvent<LyraActionBarClearDetail>;
    expect(escEvent.detail.reason).to.equal('escape');
    await el.updateComplete;
    expect(el.open).to.equal(false);

    // 4. Programmatic clear().
    el.open = true;
    await el.updateComplete;
    const progPromise = oneEvent(el, 'lr-clear');
    expect(el.clear()).to.equal(true);
    const progEvent = (await progPromise) as CustomEvent<LyraActionBarClearDetail>;
    expect(progEvent.detail.reason).to.equal('programmatic');
    await el.updateComplete;
    expect(el.open).to.equal(false);
  });

  it('respects without-escape-clears and yields Escape to a higher overlay on the stack', async () => {
    const wrapper = await fixture<HTMLDivElement>(html`
      <div>
        <button type="button" id="outside">Outside</button>
        <div id="upper-panel" tabindex="-1">Upper dialog</div>
        <lr-action-bar open count="2" without-escape-clears>
          <button type="button" id="act">Delete</button>
        </lr-action-bar>
      </div>
    `);
    const el = wrapper.querySelector<LyraActionBar>('lr-action-bar')!;
    const upperPanel = wrapper.querySelector<HTMLDivElement>('#upper-panel')!;
    await el.updateComplete;
    await flushMicrotasks();

    expect(el.withoutEscapeClears).to.equal(true);

    // Pressing Escape with without-escape-clears must NOT clear.
    let cleared = 0;
    el.addEventListener('lr-clear', () => { cleared += 1; });
    await sendKeys({ press: 'Escape' });
    await aTimeout(20);
    expect(cleared).to.equal(0);
    expect(el.open).to.equal(true);

    // Removing it activates overlay Escape ownership.
    el.removeAttribute('without-escape-clears');
    await el.updateComplete;
    expect(el.withoutEscapeClears).to.equal(false);

    // A higher overlay on the stack owns Escape first.
    let upperEscaped = 0;
    const upper = activateOverlay({
      host: upperPanel,
      panel: () => upperPanel,
      modal: false,
      trapFocus: false,
      onEscape: () => {
        upperEscaped += 1;
        upper.deactivate({ restoreFocus: false });
      },
    });
    await sendKeys({ press: 'Escape' });
    expect(upperEscaped).to.equal(1);
    expect(cleared).to.equal(0);
    expect(el.open).to.equal(true);

    // Now that the upper overlay is gone, Escape reaches the action bar.
    await sendKeys({ press: 'Escape' });
    await el.updateComplete;
    expect(cleared).to.equal(1);
    expect(el.open).to.equal(false);
  });

  it('keeps the deprecated escape-clears working as the opposite of without-escape-clears', async () => {
    const alias = { tag: 'lr-action-bar', kind: 'property', name: 'escapeClears' } as const;
    const warnings = await captureDeprecationWarnings([alias], async () => {
      const el = await fixture<LyraActionBar>(html`<lr-action-bar open escape-clears="false"></lr-action-bar>`);
      expect([el.withoutEscapeClears, el.escapeClears]).to.deep.equal([true, false]);
      await sendKeys({ press: 'Escape' });
      expect(el.open).to.equal(true);

      el.escapeClears = true;
      await el.updateComplete;
      expect(el.withoutEscapeClears).to.equal(false);
      await sendKeys({ press: 'Escape' });
      expect(el.open).to.equal(false);
    });
    expect(warnings.map((warning) => warning.key)).to.deep.equal([
      'lyra-deprecated:lr-action-bar:property:escapeClears',
    ]);
  });

  it('lets the later of without-escape-clears and escape-clears win, and never warns for the new name', async () => {
    const alias = { tag: 'lr-action-bar', kind: 'property', name: 'escapeClears' } as const;
    await captureDeprecationWarnings([alias], async () => {
      const host = await fixture<HTMLDivElement>(html`<div></div>`);
      host.innerHTML = '<lr-action-bar escape-clears="true" without-escape-clears></lr-action-bar><lr-action-bar without-escape-clears escape-clears="true"></lr-action-bar>';
      const [canonicalLast, aliasLast] = [...host.querySelectorAll<LyraActionBar>('lr-action-bar')];
      await Promise.all([canonicalLast!.updateComplete, aliasLast!.updateComplete]);
      expect(canonicalLast!.withoutEscapeClears).to.equal(true);
      expect(aliasLast!.withoutEscapeClears).to.equal(false);
    });
    const warnings = await captureDeprecationWarnings([alias], async () => {
      const el = await fixture<LyraActionBar>(html`<lr-action-bar without-escape-clears></lr-action-bar>`);
      expect(el.hasAttribute('without-escape-clears')).to.equal(true);
      expect(el.hasAttribute('escape-clears')).to.equal(false);
      el.withoutEscapeClears = false;
      await el.updateComplete;
      expect(el.escapeClears).to.equal(true);
      expect(el.hasAttribute('escape-clears')).to.equal(false);
      el.withoutEscapeClears = true;
      await el.updateComplete;
      expect(el.hasAttribute('without-escape-clears')).to.equal(true);
      expect(el.hasAttribute('escape-clears')).to.equal(false);
    });
    expect(warnings.length).to.equal(0);
  });

  it('repairs focus to an external control when closed programmatically without an overlay', async () => {
    const wrapper = await fixture<HTMLDivElement>(html`
      <div>
        <button type="button" id="before">Before</button>
        <lr-action-bar open count="1" without-escape-clears>
          <button type="button" id="inside">Archive</button>
        </lr-action-bar>
      </div>
    `);
    const el = wrapper.querySelector<LyraActionBar>('lr-action-bar')!;
    const inside = wrapper.querySelector<HTMLButtonElement>('#inside')!;
    await el.updateComplete;
    await flushMicrotasks();

    inside.focus();
    expect((deepActiveElementIn(document) as HTMLElement | null)?.id).to.equal('inside');

    el.open = false;
    await el.updateComplete;
    expect((deepActiveElementIn(document) as HTMLElement | null)?.id).to.equal('before');
  });

  it('implements roving toolbar focus in LTR and RTL, supporting Home/End and skipping disabled/composite/editable controls', async () => {
    const wrapper = await fixture<HTMLDivElement>(html`
      <div>
        <lr-action-bar open count="3">
          <button type="button" id="a1">Archive</button>
          <button type="button" id="a2" disabled>Disabled</button>
          <lr-button id="a3" size="s">Export</lr-button>
          <input id="filter" type="text" aria-label="Filter actions" />
          <div role="menu">
            <button type="button" role="menuitem" id="menu-item">Submenu item</button>
          </div>
          <span tabindex="0" id="custom-stop">Custom</span>
        </lr-action-bar>
      </div>
    `);
    const el = wrapper.querySelector<LyraActionBar>('lr-action-bar')!;
    const a1 = wrapper.querySelector<HTMLButtonElement>('#a1')!;
    const a3 = wrapper.querySelector<HTMLElement>('#a3')!;
    const filter = wrapper.querySelector<HTMLInputElement>('#filter')!;
    const customStop = wrapper.querySelector<HTMLElement>('#custom-stop')!;
    await el.updateComplete;
    await flushMicrotasks();

    const clearBtn = el.shadowRoot!.querySelector<HTMLButtonElement>('[part="clear-button"]')!;
    await waitUntil(() => a1.getAttribute('tabindex') === '0');
    expect(clearBtn.getAttribute('tabindex')).to.equal('-1');

    // Focus via public focus() lands on active stop (a1).
    el.focus();
    expect((deepActiveElementIn(document) as HTMLElement | null)?.id).to.equal('a1');

    // LTR ArrowRight moves forward past disabled button to lr-button's internal button.
    await sendKeys({ press: 'ArrowRight' });
    expect(a3.shadowRoot!.activeElement !== null).to.equal(true);

    // End moves to last stop (clear button).
    await sendKeys({ press: 'End' });
    expect(el.shadowRoot!.activeElement?.getAttribute('part')).to.equal('clear-button');

    // Home returns to first stop (a1).
    await sendKeys({ press: 'Home' });
    expect((deepActiveElementIn(document) as HTMLElement | null)?.id).to.equal('a1');

    // ArrowLeft wraps to last stop in LTR.
    await sendKeys({ press: 'ArrowLeft' });
    expect(el.shadowRoot!.activeElement?.getAttribute('part')).to.equal('clear-button');

    // Composite widget child (menuitem inside role="menu") keeps its own arrow keys.
    const menuItem = wrapper.querySelector<HTMLButtonElement>('#menu-item')!;
    menuItem.focus();
    await sendKeys({ press: 'ArrowRight' });
    expect((deepActiveElementIn(document) as HTMLElement | null)?.id).to.equal('menu-item');

    // Editable input inside toolbar keeps its own arrow keys.
    filter.focus();
    filter.value = 'abc';
    filter.setSelectionRange(1, 1);
    await sendKeys({ press: 'ArrowRight' });
    expect((deepActiveElementIn(document) as HTMLElement | null)?.id).to.equal('filter');

    // Authored tabindex stop is reachable and restores authored tabindex on close.
    customStop.focus();
    expect(customStop.getAttribute('tabindex')).to.equal('0');

    // Switch to RTL: ArrowLeft moves forward, ArrowRight moves backward.
    wrapper.setAttribute('dir', 'rtl');
    await el.updateComplete;
    a1.focus();
    await sendKeys({ press: 'ArrowLeft' });
    expect(a3.shadowRoot!.activeElement !== null).to.equal(true);
    await sendKeys({ press: 'ArrowRight' });
    expect((deepActiveElementIn(document) as HTMLElement | null)?.id).to.equal('a1');

    // Unrelated keydown (e.g. 'a') and defaultPrevented keydown are ignored.
    await sendKeys({ press: 'a' });
    expect((deepActiveElementIn(document) as HTMLElement | null)?.id).to.equal('a1');

    const vetoed = new KeyboardEvent('keydown', { key: 'ArrowLeft', bubbles: true, composed: true, cancelable: true });
    vetoed.preventDefault();
    a1.dispatchEvent(vetoed);
    expect((deepActiveElementIn(document) as HTMLElement | null)?.id).to.equal('a1');

    // Closing releases tabindex leases, restoring authored tabindex on customStop.
    el.open = false;
    await el.updateComplete;
    expect(customStop.getAttribute('tabindex')).to.equal('0');
    expect(a1.hasAttribute('tabindex')).to.equal(false);
  });

  it('repairs roving focus when a focused slotted action is removed or disabled', async () => {
    const el = await fixture<LyraActionBar>(html`
      <lr-action-bar open count="2">
        <button type="button" id="first">First</button>
        <button type="button" id="second">Second</button>
      </lr-action-bar>
    `);
    const first = el.querySelector<HTMLButtonElement>('#first')!;
    const second = el.querySelector<HTMLButtonElement>('#second')!;
    await el.updateComplete;
    await flushMicrotasks();

    second.focus();
    expect((deepActiveElementIn(document) as HTMLElement | null)?.id).to.equal('second');

    // Disabling focused stop moves focus to nearest surviving stop (clear-button).
    second.disabled = true;
    await waitUntil(() => el.shadowRoot!.activeElement?.getAttribute('part') === 'clear-button');

    // Removing a non-focused stop updates stops cleanly.
    first.remove();
    await flushMicrotasks();
    const clearBtn = el.shadowRoot!.querySelector<HTMLButtonElement>('[part="clear-button"]')!;
    expect(clearBtn.getAttribute('tabindex')).to.equal('0');

    // Disabling the last remaining stop repairs focus to the toolbar container itself and
    // leaves keydown and focus() gracefully landing on the toolbar.
    clearBtn.focus();
    clearBtn.disabled = true;
    await waitUntil(() => el.shadowRoot!.activeElement?.getAttribute('part') === 'toolbar');
    await sendKeys({ press: 'ArrowRight' });
    expect(el.shadowRoot!.activeElement?.getAttribute('part')).to.equal('toolbar');
    el.focus();
    expect(el.shadowRoot!.activeElement?.getAttribute('part')).to.equal('toolbar');
  });

  it('covers stale async sync, focus() before open render, activeStopIndex fallback, and synthetic focusin', async () => {
    const el = await fixture<LyraActionBar>(html`
      <lr-action-bar count="1">
        <button type="button" id="act1">One</button>
        <button type="button" id="act2">Two</button>
      </lr-action-bar>
    `);
    await el.updateComplete;

    // Calling focus() synchronously right after setting open=true before toolbar renders is safe.
    el.open = true;
    el.focus();
    await el.updateComplete;
    await flushMicrotasks();

    // Move activeStopIndex to last stop (clear-button, index 2), then synchronously remove slotted
    // stops and call focus() before MutationObserver runs so activeStopIndex falls back to stops[0].
    const clearBtn = el.shadowRoot!.querySelector<HTMLButtonElement>('[part="clear-button"]')!;
    clearBtn.focus();
    el.querySelector('#act1')?.remove();
    el.querySelector('#act2')?.remove();
    el.focus();
    expect(el.shadowRoot!.activeElement?.getAttribute('part')).to.equal('clear-button');

    // Synthetic focusin on a non-focused stop handles captureComposedFocusRepair returning null.
    const toolbar = el.shadowRoot!.querySelector<HTMLElement>('[part="toolbar"]')!;
    clearBtn.blur();
    clearBtn.dispatchEvent(new FocusEvent('focusin', { bubbles: true, composed: true }));
    expect(toolbar.getAttribute('role')).to.equal('toolbar');

    // Closing while a slotchange/mutation sync is in flight cancels the stale async continuation.
    const lateBtn = document.createElement('button');
    lateBtn.type = 'button';
    el.appendChild(lateBtn);
    el.open = false;
    await el.updateComplete;
    await flushMicrotasks();
    expect(el.open).to.equal(false);

    // Adopting an upgraded element into a viewless inert document stays safe without throwing.
    el.open = true;
    await el.updateComplete;
    const inertDoc = document.implementation.createHTMLDocument('inert');
    inertDoc.body.appendChild(inertDoc.adoptNode(el));
    await el.updateComplete;
    const inertClearBtn = el.shadowRoot!.querySelector<HTMLButtonElement>('[part="clear-button"]');
    inertClearBtn?.dispatchEvent(new FocusEvent('focusin', { bubbles: true, composed: true }));
    expect(el.open).to.equal(true);
  });

  it('handles focus() before first render, focusout outside host, and announcements on count changes', async () => {
    const el = document.createElement('lr-action-bar') as LyraActionBar;
    el.open = true;
    el.count = 2;
    const btn = document.createElement('button');
    btn.type = 'button';
    btn.id = 'deferred-btn';
    btn.textContent = 'Run';
    el.appendChild(btn);

    const hostWrap = await fixture<HTMLDivElement>(html`
      <div><button type="button" id="other">Other</button></div>
    `);
    hostWrap.appendChild(el);
    // Call focus() before first render completes — queued via deferFocusUntilRendered().
    el.focus();
    await el.updateComplete;
    await waitUntil(() => (deepActiveElementIn(document) as HTMLElement | null)?.id === 'deferred-btn');

    // Focusing toolbar itself (not a button stop) still lets ArrowRight move to active stop.
    const toolbar = el.shadowRoot!.querySelector<HTMLElement>('[part="toolbar"]')!;
    toolbar.focus();
    await sendKeys({ press: 'ArrowRight' });
    expect(el.shadowRoot!.activeElement?.getAttribute('part')).to.equal('clear-button');

    // Focus leaving the bar clears focusedStop tracking cleanly.
    const other = hostWrap.querySelector<HTMLButtonElement>('#other')!;
    other.focus();
    expect((deepActiveElementIn(document) as HTMLElement | null)?.id).to.equal('other');

    // Count change while open announces new count, then clearing count to 0 announces cleared.
    el.count = 7;
    await el.updateComplete;
    expect(politeAnnouncements().includes('7 selected')).to.equal(true);

    // Same count does not duplicate announcement.
    const beforeSame = politeAnnouncements().length;
    el.count = 7;
    await el.updateComplete;
    expect(politeAnnouncements().length).to.equal(beforeSame);

    el.count = 0;
    await el.updateComplete;
    expect(politeAnnouncements().includes('Selection cleared')).to.equal(true);

    // Calling focus() while closed is a safe no-op.
    el.open = false;
    await el.updateComplete;
    el.focus();
    expect((deepActiveElementIn(document) as HTMLElement | null)?.id).to.equal('other');
  });

  it('survives disconnect, reconnect, and document adoption cleanly', async () => {
    const container = await fixture<HTMLDivElement>(html`
      <div>
        <lr-action-bar open count="2">
          <button type="button" id="act">Archive</button>
        </lr-action-bar>
      </div>
    `);
    const el = container.querySelector<LyraActionBar>('lr-action-bar')!;
    await el.updateComplete;
    await flushMicrotasks();

    // Disconnect suspends overlay and tears down observers.
    el.remove();
    expect(el.clear()).to.equal(false);

    // Reconnect resumes overlay and roving stops.
    container.appendChild(el);
    await el.updateComplete;
    await flushMicrotasks();

    const clearPromise = oneEvent(el, 'lr-clear');
    await sendKeys({ press: 'Escape' });
    await clearPromise;
    await el.updateComplete;
    expect(el.open).to.equal(false);

    // Adoption into an iframe document cleans up cleanly without throwing.
    el.open = true;
    await el.updateComplete;
    const iframe = document.createElement('iframe');
    document.body.appendChild(iframe);
    try {
      const iframeDoc = iframe.contentDocument!;
      iframeDoc.body.appendChild(iframeDoc.adoptNode(el));
      await el.updateComplete;
      expect(el.isConnected).to.equal(true);
    } finally {
      iframe.remove();
    }
  });

  it('wraps cleanly without horizontal overflow at 320px viewport width', async () => {
    await setViewport({ width: 320, height: 640 });
    try {
      const el = await fixture<LyraActionBar>(html`
        <lr-action-bar open count="12">
          <button type="button">Archive selected</button>
          <button type="button">Move to folder</button>
          <button type="button">Export CSV</button>
          <button type="button">Delete permanently</button>
          <button type="button" slot="end">Select all</button>
        </lr-action-bar>
      `);
      await el.updateComplete;

      const toolbar = el.shadowRoot!.querySelector<HTMLElement>('[part="toolbar"]')!;
      const rect = toolbar.getBoundingClientRect();
      expect(rect.width).to.be.at.most(320);
      expect(toolbar.scrollWidth).to.be.at.most(Math.ceil(toolbar.clientWidth) + 1);
    } finally {
      await setViewport({ width: 800, height: 600 });
    }
  });

  it('disables entrance animation under prefers-reduced-motion and data-lr-motion="reduce"', async () => {
    const el = await fixture<LyraActionBar>(html`
      <lr-action-bar open count="2">
        <button type="button">Archive</button>
      </lr-action-bar>
    `);
    await el.updateComplete;
    const toolbar = el.shadowRoot!.querySelector<HTMLElement>('[part="toolbar"]')!;
    expect(getComputedStyle(toolbar).animationName).to.equal('lr-action-bar-enter');

    el.setAttribute('data-lr-motion', 'reduce');
    await el.updateComplete;
    expect(getComputedStyle(toolbar).animationName).to.equal('none');

    el.removeAttribute('data-lr-motion');
    await el.updateComplete;

    let reducedEmulated = false;
    try {
      await setReducedMotion('reduce');
      await waitUntil(() => matchMedia('(prefers-reduced-motion: reduce)').matches, '', { timeout: 1000 });
      reducedEmulated = true;
    } catch {
      // Engines without Playwright reduced-motion emulation still verify data-lr-motion above.
    }
    if (reducedEmulated) {
      expect(getComputedStyle(toolbar).animationName).to.equal('none');
    }
  });

  it('maintains visible border, contrast, and distinct hover/active outlines in forced-colors mode', async function () {
    if (!(await enterForcedColors())) this.skip();
    try {
      const host = await fixture<HTMLDivElement>(html`
        <div style="--lr-transition-interactive: none;">
          <span id="hl" style="forced-color-adjust: none; background-color: Highlight; color: HighlightText;"></span>
          <span id="canvas-outline" style="forced-color-adjust: none; outline: 1px solid CanvasText;"></span>
          <span id="hl-text-outline" style="forced-color-adjust: none; outline: 2px double HighlightText;"></span>
          <lr-action-bar open count="3" data-lr-motion="reduce">
            <button type="button">Archive</button>
          </lr-action-bar>
        </div>
      `);
      const el = host.querySelector<LyraActionBar>('lr-action-bar')!;
      await el.updateComplete;

      const toolbar = el.shadowRoot!.querySelector<HTMLElement>('[part="toolbar"]')!;
      expect(getComputedStyle(toolbar).borderTopStyle).to.equal('solid');
      expect(Number.parseFloat(getComputedStyle(toolbar).borderTopWidth)).to.be.at.least(1);
      await entranceSettled(el);
      await expect(el).to.be.accessible();

      const hl = getComputedStyle(host.querySelector('#hl')!);
      const canvasOutline = getComputedStyle(host.querySelector('#canvas-outline')!);
      const hlTextOutline = getComputedStyle(host.querySelector('#hl-text-outline')!);
      const clearBtn = el.shadowRoot!.querySelector<HTMLButtonElement>('[part="clear-button"]')!;

      await hoverUntilMatched(clearBtn, 'clear-button never hovered');
      await waitUntil(
        () =>
          getComputedStyle(clearBtn).backgroundColor === hl.backgroundColor &&
          getComputedStyle(clearBtn).color === hl.color &&
          getComputedStyle(clearBtn).outlineStyle === 'solid' &&
          getComputedStyle(clearBtn).outlineColor === canvasOutline.outlineColor,
        'clear-button forced-colors hover did not paint Highlight fill with CanvasText inset outline',
      );
      if (CSS.supports('forced-color-adjust', 'none')) {
        expect(getComputedStyle(clearBtn).getPropertyValue('forced-color-adjust')).to.equal('none');
      }

      await sendMouse({ type: 'down' });
      await waitUntil(
        () =>
          getComputedStyle(clearBtn).outlineStyle === 'double' &&
          getComputedStyle(clearBtn).outlineColor === hlTextOutline.outlineColor &&
          getComputedStyle(clearBtn).outlineColor !== hl.backgroundColor,
        'clear-button forced-colors press did not paint a contrasting double HighlightText outline',
      );
      await sendMouse({ type: 'move', position: [0, 0] });
      await sendMouse({ type: 'up' });
    } finally {
      await resetMouse();
    }
  });

  it('does not steal focus from an unrelated background control on close', async () => {
    const wrapper = await fixture<HTMLDivElement>(html`
      <div>
        <button type="button" id="opener">Opener</button>
        <button type="button" id="background">Background</button>
        <lr-action-bar count="2">
          <button type="button" id="inside">Archive</button>
        </lr-action-bar>
      </div>
    `);
    const opener = wrapper.querySelector<HTMLButtonElement>('#opener')!;
    const background = wrapper.querySelector<HTMLButtonElement>('#background')!;
    const el = wrapper.querySelector<LyraActionBar>('lr-action-bar')!;

    opener.focus();
    el.open = true;
    await el.updateComplete;
    await flushMicrotasks();

    background.focus();
    expect((deepActiveElementIn(document) as HTMLElement | null)?.id).to.equal('background');

    // Programmatic close leaves unrelated background focus intact.
    el.open = false;
    await el.updateComplete;
    expect((deepActiveElementIn(document) as HTMLElement | null)?.id).to.equal('background');

    // Reopen from opener, move focus to background, and close via clear(): background keeps focus.
    opener.focus();
    el.open = true;
    await el.updateComplete;
    await flushMicrotasks();
    background.focus();
    el.clear();
    await el.updateComplete;
    expect(el.open).to.equal(false);
    expect((deepActiveElementIn(document) as HTMLElement | null)?.id).to.equal('background');

    // Reopen from opener, move focus inside the bar, and close: opener regains focus.
    opener.focus();
    el.open = true;
    await el.updateComplete;
    await flushMicrotasks();
    wrapper.querySelector<HTMLButtonElement>('#inside')!.focus();
    el.open = false;
    await el.updateComplete;
    expect((deepActiveElementIn(document) as HTMLElement | null)?.id).to.equal('opener');
  });

  it('keeps hidden optional end part collapsed against consumer ::part() display overrides and disables ancestor reduced motion', async () => {
    const wrapper = await fixture<HTMLDivElement>(html`
      <div style="--_lr-motion-animation: none; --_lr-motion-duration: 0.001ms;">
        <style>
          lr-action-bar.part-override::part(end) {
            display: flex;
          }
        </style>
        <lr-action-bar class="part-override" open count="2" placement="top">
          <button type="button">Archive</button>
        </lr-action-bar>
      </div>
    `);
    const el = wrapper.querySelector<LyraActionBar>('lr-action-bar')!;
    await el.updateComplete;

    const endPart = el.shadowRoot!.querySelector<HTMLElement>('[part="end"]')!;
    const toolbar = el.shadowRoot!.querySelector<HTMLElement>('[part="toolbar"]')!;
    expect(endPart.hidden).to.equal(true);
    expect(getComputedStyle(endPart).display).to.equal('none');
    expect(getComputedStyle(toolbar).animationName).to.equal('none');

    el.placement = 'bottom';
    await el.updateComplete;
    expect(getComputedStyle(toolbar).animationName).to.equal('none');
  });
});

it('keeps one arrow-key tab stop where mutations cannot be observed', async () => {
  const native = window.MutationObserver;
  (window as { MutationObserver: unknown }).MutationObserver = undefined;
  try {
    const el = await fixture<LyraActionBar>(html`<lr-action-bar open count="2">
      <button type="button">Archive</button><button type="button">Move</button>
    </lr-action-bar>`);
    const [archive, move] = [...el.querySelectorAll('button')];
    await waitUntil(() => archive!.tabIndex === 0 && move!.tabIndex === -1, 'the first action holds the tab stop');
    archive!.focus();
    await sendKeys({ press: 'ArrowRight' });
    await waitUntil(() => document.activeElement === move, 'the arrow key moves to the next action');
    expect([archive!.tabIndex, move!.tabIndex]).to.deep.equal([-1, 0]);
  } finally { window.MutationObserver = native; }
});

it('exposes blur() matching focus(), emits lr-after-show/lr-after-hide, and guards requestClear() against reentrancy, reopen, and disconnect', async () => {
  const wrapper = await fixture<HTMLDivElement>(html`
    <div>
      <button type="button" id="outside">Outside</button>
      <lr-action-bar count="3" data-lr-motion="reduce">
        <button type="button" id="act-one">Archive</button>
      </lr-action-bar>
    </div>
  `);
  const outside = wrapper.querySelector<HTMLButtonElement>('#outside')!;
  const el = wrapper.querySelector<LyraActionBar>('lr-action-bar')!;
  const actOne = wrapper.querySelector<HTMLButtonElement>('#act-one')!;
  await el.updateComplete;

  // Show lifecycle emits lr-show then lr-after-show.
  const order: string[] = [];
  for (const name of ['lr-show', 'lr-after-show', 'lr-hide', 'lr-after-hide'] as const) {
    el.addEventListener(name, () => order.push(name));
  }
  const afterShow = oneEvent(el, 'lr-after-show');
  el.open = true;
  await afterShow;
  expect(order).to.deep.equal(['lr-show', 'lr-after-show']);

  // focus() enters the toolbar; blur() blurs active slotted or shadow controls without disturbing unrelated focus.
  el.focus();
  expect(deepActiveElementIn(document) === actOne).to.equal(true);
  el.blur();
  expect(deepActiveElementIn(document) === actOne).to.equal(false);

  const clearButton = el.shadowRoot!.querySelector<HTMLButtonElement>('[part="clear-button"]')!;
  clearButton.focus();
  expect(deepActiveElementIn(document) === clearButton).to.equal(true);
  el.blur();
  expect(deepActiveElementIn(document) === clearButton).to.equal(false);

  outside.focus();
  el.blur();
  expect(deepActiveElementIn(document) === outside).to.equal(true);

  // Reentrant clear() inside lr-clear-request emits once and does not double-clear.
  let clearEvents = 0;
  el.addEventListener('lr-clear-request', () => {
    clearEvents += 1;
    el.clear();
    el.open = true; // explicit reopen inside listener must not be clobbered to false
  }, { once: true });
  expect(el.clear()).to.equal(false);
  expect(clearEvents).to.equal(1);
  expect(el.open).to.equal(true);

  // Disconnect inside lr-clear-request aborts cleanly without closing or emitting lr-after-hide synchronously.
  const afterHidePromise = oneEvent(el, 'lr-after-hide');
  el.open = false;
  await afterHidePromise;
  expect(order).to.deep.equal(['lr-show', 'lr-after-show', 'lr-hide', 'lr-after-hide']);

  el.open = true;
  await oneEvent(el, 'lr-after-show');
  const unmountEvents: string[] = [];
  el.addEventListener('lr-hide', (event) => unmountEvents.push(`lr-hide:${(event as CustomEvent<{ reason: string }>).detail.reason}`));
  el.addEventListener('lr-close', (event) => unmountEvents.push(`lr-close:${(event as CustomEvent<{ reason: string }>).detail.reason}`));
  el.addEventListener('lr-after-hide', () => unmountEvents.push('lr-after-hide'));
  el.addEventListener('lr-clear-request', () => { el.remove(); }, { once: true });
  expect(el.clear()).to.equal(false);
  expect(el.open).to.equal(true);
  expect(unmountEvents).to.deep.equal([]);
  // Once the disconnect proves lasting, unmount teardown closes the bar non-cancelably.
  await flushMicrotasks();
  expect(el.open).to.equal(false);
  expect(unmountEvents).to.deep.equal(['lr-hide:unmount', 'lr-close:unmount', 'lr-after-hide']);
});

it('supports cancelable lr-show/lr-close-request and non-cancelable lr-hide/lr-close with detail.reason', async () => {
  const el = await fixture<LyraActionBar>(html`
    <lr-action-bar count="2" data-lr-motion="reduce">
      <button type="button">Archive</button>
    </lr-action-bar>
  `);
  el.addEventListener('lr-show', (event) => event.preventDefault(), { once: true });
  el.show();
  await el.updateComplete;
  expect(el.open).to.equal(false);
  expect(el.hasAttribute('open')).to.equal(false);

  const events: string[] = [];
  el.addEventListener('lr-close-request', (event) => {
    expect(event.cancelable).to.equal(true);
    events.push(`close-request:${event.detail.reason}`);
  });
  el.addEventListener('lr-hide', (event) => {
    expect(event.cancelable).to.equal(false);
    events.push(`hide:${event.detail.reason}`);
  });
  el.addEventListener('lr-close', (event) => {
    expect(event.cancelable).to.equal(false);
    events.push(`close:${event.detail.reason}`);
  });

  el.show();
  await oneEvent(el, 'lr-after-show');
  el.addEventListener('lr-close-request', (event) => event.preventDefault(), { once: true });
  el.close('custom');
  expect(el.open).to.equal(true);
  expect(events).to.deep.equal(['close-request:custom']);

  events.length = 0;
  const afterHide = oneEvent(el, 'lr-after-hide');
  el.close('custom');
  await afterHide;
  expect(el.open).to.equal(false);
  expect(events).to.deep.equal(['close-request:custom', 'hide:custom', 'close:custom']);
});

for (const action of ['close', 'clear'] as const) {
  it(`reports no close or clear when an lr-hide listener reopens the bar after ${action}()`, async () => {
    const el = await fixture<LyraActionBar>(html`<lr-action-bar open count="2"><button>Delete</button></lr-action-bar>`);
    const events: string[] = [];
    for (const name of ['lr-hide', 'lr-close', 'lr-clear'] as const) el.addEventListener(name, () => events.push(name));
    el.addEventListener('lr-hide', () => el.show(), { once: true });
    el[action]();
    await el.updateComplete;
    expect(el.open).to.equal(true);
    expect(events).to.deep.equal(['lr-hide']);
    el[action]();
    expect(events.slice(1)).to.deep.equal(action === 'clear' ? ['lr-hide', 'lr-close', 'lr-clear'] : ['lr-hide', 'lr-close']);
  });
}

it('leaves a text field its own Tab stop and hands focus on when the focused field is removed', async () => {
  const el = await fixture<LyraActionBar>(html`<lr-action-bar open count="1"><input aria-label="Filter"><button id="archive">Archive</button></lr-action-bar>`);
  const input = el.querySelector('input')!;
  const archive = el.querySelector<HTMLButtonElement>('#archive')!;
  await waitUntil(() => archive.getAttribute('tabindex') === '0');
  expect(input.hasAttribute('tabindex')).to.equal(false);
  await focusByKeyboard(input);
  await sendKeys({ press: 'Tab' });
  expect(document.activeElement?.id).to.equal('archive');
  await sendKeys({ press: 'ArrowRight' });
  expect(el.shadowRoot!.activeElement?.getAttribute('part')).to.equal('clear-button');
  input.focus();
  await flushMicrotasks();
  expect(document.activeElement === input).to.equal(true);
  input.remove();
  await waitUntil(() => document.activeElement === archive, 'focus moves to the action in its place');
});

for (const [when, expected] of [['lr-clear-request', ['lr-hide', 'lr-close']], ['lr-close', ['lr-hide', 'lr-close']]] as const) {
  it(`does not clear the selection that a ${when} listener opened the bar for`, async () => {
    const el = await fixture<LyraActionBar>(html`<lr-action-bar open count="2"><button>Delete</button></lr-action-bar>`);
    const events: string[] = [];
    for (const name of ['lr-hide', 'lr-close', 'lr-clear'] as const) el.addEventListener(name, () => events.push(name));
    el.addEventListener(when, () => { el.close(); el.show(); }, { once: true });
    expect(el.clear()).to.equal(false);
    expect(el.open).to.equal(true);
    expect(events).to.deep.equal(expected);
  });
}

it('reports no clear when an lr-close listener moved the bar to another document', async () => {
  const frame = await fixture<HTMLIFrameElement>(html`<iframe></iframe>`);
  const el = await fixture<LyraActionBar>(html`<lr-action-bar open count="2"><button>Delete</button></lr-action-bar>`);
  let clears = 0;
  el.addEventListener('lr-clear', () => { clears += 1; });
  el.addEventListener('lr-close', () => frame.contentDocument!.body.append(el), { once: true });
  expect([el.clear(), clears]).to.deep.equal([false, 0]);
});

it('emits lr-after-show while other animations decorate the action bar', async () => {
  for (const [part, decoration] of [
    ['toolbar', '1s linear infinite'],
    ['toolbar', '1s linear paused'],
    ['count', '30s linear'],
  ]) {
    const root = await fixture<HTMLElement>(html`<div>
      <style>
        lr-action-bar::part(${part}) { animation: lr-action-bar-test-loop ${decoration}; }
        @keyframes lr-action-bar-test-loop { to { opacity: 0.9; } }
      </style>
      <lr-action-bar count="1"><button type="button">Archive</button></lr-action-bar>
    </div>`);
    const el = root.querySelector<LyraActionBar>('lr-action-bar')!;
    let shown = false;
    el.addEventListener('lr-after-show', () => { shown = true; });
    el.open = true;
    await waitUntil(() => shown, `lr-after-show never came (${decoration})`);
    expect(el.shadowRoot!.querySelector(`[part="${part}"]`)!.getAnimations().length).to.equal(1);
  }
});
