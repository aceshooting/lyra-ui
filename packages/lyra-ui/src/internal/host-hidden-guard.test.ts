import { expect, fixture, html, waitUntil } from '@open-wc/testing';
import { hostTokens } from './host-tokens.styles.js';
import '../components/lr-select.js';
import '../components/lr-option.js';
import '../components/lr-popover.js';
import '../components/lr-tool-call-chip.js';
import '../components/lr-menu.js';
import '../components/lr-menu-item.js';
import '../components/lr-tree-item.js';
import '../components/lr-trace-tree.js';
import '../components/lr-json-viewer.js';
import type { LyraSelect } from '../components/lr-select.js';
import type { LyraPopover } from '../components/lr-popover.js';
import type { LyraToolCallChip } from '../components/lr-tool-call-chip.js';
import type { LyraMenu } from '../components/lr-menu.js';
import type { LyraTreeItem } from '../components/lr-tree-item.js';
import type { LyraTraceTree } from '../components/lr-trace-tree.js';
import type { LyraJsonViewer } from '../components/lr-json-viewer.js';

describe('hostTokens systemic [hidden] guard', () => {
  it('prevents outer ::part() display rules from re-exposing closed [hidden] overlay, popup, listbox, and tooltip parts', async () => {
    const container = await fixture<HTMLDivElement>(html`
      <div>
        <style>
          lr-select::part(listbox),
          lr-popover::part(popup),
          lr-tool-call-chip::part(tooltip) {
            display: flex;
          }
        </style>
        <lr-select data-lr-theme-scope id="sel" label="Choice" style="--lr-transition-fast: 0s">
          <lr-option value="a">Alpha</lr-option>
        </lr-select>
        <lr-popover data-lr-theme-scope id="pop" style="--lr-transition-fast: 0s">
          <button slot="anchor" type="button">Open</button>
          <div>Popover body</div>
        </lr-popover>
        <lr-tool-call-chip id="chip" name="search" status="success">
          Detailed tooltip preview
        </lr-tool-call-chip>
        <lr-menu label="Actions">
          <lr-menu-item value="share">
            Share
            <lr-menu data-lr-theme-scope id="sub" slot="submenu" style="--lr-transition-fast: 0s">
              <lr-menu-item value="mail">Email</lr-menu-item>
            </lr-menu>
          </lr-menu-item>
        </lr-menu>
      </div>
    `);

    const select = container.querySelector<LyraSelect>('#sel')!;
    const popover = container.querySelector<LyraPopover>('#pop')!;
    const chip = container.querySelector<LyraToolCallChip>('#chip')!;
    const submenu = container.querySelector<LyraMenu>('#sub')!;
    await Promise.all([
      select.updateComplete,
      popover.updateComplete,
      chip.updateComplete,
      submenu.updateComplete,
    ]);

    const listbox = select.shadowRoot!.querySelector<HTMLElement>('[part="listbox"]')!;
    const popup = popover.shadowRoot!.querySelector<HTMLElement>('[part~="popup"]')!;
    const tooltip = chip.shadowRoot!.querySelector<HTMLElement>('[part="tooltip"]')!;
    const submenuSurface = submenu.shadowRoot!.querySelector<HTMLElement>('.submenu-surface')!;

    expect(listbox.hidden).to.equal(true);
    expect(getComputedStyle(listbox).display).to.equal('none');
    expect(listbox.getBoundingClientRect().height).to.equal(0);

    expect(popup.hidden).to.equal(true);
    expect(getComputedStyle(popup).display).to.equal('none');
    expect(popup.getBoundingClientRect().height).to.equal(0);

    expect(tooltip.hidden).to.equal(true);
    expect(getComputedStyle(tooltip).display).to.equal('none');
    expect(tooltip.getBoundingClientRect().height).to.equal(0);

    expect(submenuSurface.hidden).to.equal(true);
    expect(getComputedStyle(submenuSurface).display).to.equal('none');

    // Opening removes [hidden] and allows the author/component display to take effect,
    // and closing returns the settled-closed surface back to display: none.
    select.open = true;
    await select.updateComplete;
    expect(listbox.hidden).to.equal(false);
    expect(getComputedStyle(listbox).display).to.not.equal('none');

    select.open = false;
    await select.updateComplete;
    await waitUntil(() => listbox.hidden, 'closed select listbox did not re-apply [hidden]');
    expect(getComputedStyle(listbox).display).to.equal('none');
  });

  it('keeps [hidden="until-found"] (case-insensitive) and [hidden][data-auto] exempt from display: none !important', async () => {
    const wrapper = await fixture<HTMLDivElement>(html`<div></div>`);
    const host = document.createElement('div');
    const shadow = host.attachShadow({ mode: 'open' });
    const styleEl = document.createElement('style');
    styleEl.textContent = `
      ${hostTokens.cssText}
      .probe { display: flex; }
    `;
    const plain = document.createElement('div');
    plain.className = 'probe';
    plain.setAttribute('hidden', '');

    const untilFound = document.createElement('div');
    untilFound.className = 'probe';
    untilFound.setAttribute('hidden', 'until-found');

    const untilFoundUpper = document.createElement('div');
    untilFoundUpper.className = 'probe';
    untilFoundUpper.setAttribute('hidden', 'UNTIL-FOUND');

    const autoProbe = document.createElement('div');
    autoProbe.className = 'probe';
    autoProbe.setAttribute('hidden', '');
    autoProbe.setAttribute('data-auto', '');

    shadow.append(styleEl, plain, untilFound, untilFoundUpper, autoProbe);
    wrapper.append(host);

    expect(getComputedStyle(plain).display).to.equal('none');
    expect(getComputedStyle(untilFound).display).to.equal('flex');
    expect(getComputedStyle(untilFoundUpper).display).to.equal('flex');
    expect(getComputedStyle(autoProbe).display).to.equal('flex');
  });

  it('preserves layout-keeping visibility: hidden placeholders on leaf tree, trace-tree, and json-viewer toggles', async () => {
    const container = await fixture<HTMLDivElement>(html`
      <div>
        <lr-tree-item id="ti" .item=${{ id: 'leaf', label: 'Leaf' }}></lr-tree-item>
        <lr-trace-tree
          id="tt"
          .spans=${[{ id: 's1', name: 'Root', startMs: 0, durationMs: 10, status: 'ok' }]}
        ></lr-trace-tree>
        <lr-json-viewer id="jv" .data=${{ count: 1 }}></lr-json-viewer>
      </div>
    `);

    const treeItem = container.querySelector<LyraTreeItem>('#ti')!;
    const traceTree = container.querySelector<LyraTraceTree>('#tt')!;
    const jsonViewer = container.querySelector<LyraJsonViewer>('#jv')!;
    await Promise.all([treeItem.updateComplete, traceTree.updateComplete, jsonViewer.updateComplete]);

    const treeToggle = treeItem.shadowRoot!.querySelector<HTMLElement>('[part="toggle"][hidden]')!;
    expect(getComputedStyle(treeToggle).display).to.not.equal('none');
    expect(getComputedStyle(treeToggle).visibility).to.equal('hidden');
    expect(treeToggle.getBoundingClientRect().width).to.be.greaterThan(0);

    const traceToggle = traceTree.shadowRoot!.querySelector<HTMLElement>('[part="toggle"][hidden]')!;
    expect(getComputedStyle(traceToggle).display).to.not.equal('none');
    expect(getComputedStyle(traceToggle).visibility).to.equal('hidden');
    expect(traceToggle.getBoundingClientRect().width).to.be.greaterThan(0);

    await waitUntil(
      () => jsonViewer.shadowRoot!.querySelector('[part="toggle"][hidden]') !== null,
      'json-viewer leaf toggle did not render',
    );
    const jsonToggle = jsonViewer.shadowRoot!.querySelector<HTMLElement>('[part="toggle"][hidden]')!;
    expect(getComputedStyle(jsonToggle).display).to.not.equal('none');
    expect(getComputedStyle(jsonToggle).visibility).to.equal('hidden');
    expect(jsonToggle.getBoundingClientRect().width).to.be.greaterThan(0);
  });
});
