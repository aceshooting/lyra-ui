import { aTimeout, expect, fixture, html, waitUntil } from '@open-wc/testing';
import { sendKeys } from '@web/test-runner-commands';
import { deepActiveElementIn } from '../../../internal/active-element.js';
import '../../lr-dropdown.js';
import '../../lr-menu.js';
import '../../lr-menu-item.js';
import '../../lr-style-panel.js';
import type { LyraPopover } from '../../overlays/overlay/popover.class.js';
import type { LyraStylePanel } from './style-panel.class.js';

const SELECTOR = { accent: '.accent-popover', design: '.design-popover' } as const;

const popoverOf = (panel: LyraStylePanel, kind: keyof typeof SELECTOR = 'accent'): LyraPopover =>
  panel.shadowRoot!.querySelector<LyraPopover>(SELECTOR[kind])!;

const pickerHasFocus = (): boolean => deepActiveElementIn(document)?.getAttribute('role') === 'radio';

async function toolbar(panelStyle: string, dir = 'ltr'): Promise<{ panel: LyraStylePanel; anchor: HTMLButtonElement }> {
  const bar = await fixture<HTMLElement>(html`<div dir=${dir} style="display: flex; gap: 200px; padding: 40px">
    <button type="button">More</button>
    <lr-style-panel layout="launcher" without-language axes="accent mode" style=${panelStyle}></lr-style-panel>
  </div>`);
  const panel = bar.querySelector<LyraStylePanel>('lr-style-panel')!;
  await panel.updateComplete;
  return { panel, anchor: bar.querySelector('button')! };
}

async function closeWithEscape(panel: LyraStylePanel): Promise<void> {
  await sendKeys({ press: 'Escape' });
  await waitUntil(() => !popoverOf(panel).open, 'Escape closes the popover');
}

describe('<lr-style-panel> openAccentPicker()', () => {
  for (const [name, style] of [['visible', ''], ['undisplayed', 'display: none'], ['invisible', 'visibility: hidden']] as const) {
    it(`opens at the given anchor and returns focus there with the panel ${name}`, async () => {
      const { panel, anchor } = await toolbar(style);
      const before = getComputedStyle(panel).display;
      anchor.focus();
      expect(await panel.openAccentPicker(anchor)).to.equal(true);
      const popup = popoverOf(panel).getPopupRect()!;
      const from = anchor.getBoundingClientRect();
      expect(popup.width).to.be.greaterThan(100);
      expect(popup.top).to.be.at.least(from.bottom - 1);
      expect(popup.top - from.bottom).to.be.lessThan(40);
      expect(popup.left).to.be.lessThan(from.right);
      expect(pickerHasFocus()).to.equal(true);
      expect(getComputedStyle(popoverOf(panel).shadowRoot!.querySelector('[part~="popup"]')!).visibility).to.equal('visible');
      const mode = panel.shadowRoot!.querySelector<HTMLElement>('#mode-trigger')!;
      expect(mode.getBoundingClientRect().width > 0).to.equal(name === 'visible');

      await closeWithEscape(panel);
      await waitUntil(() => document.activeElement === anchor, 'focus returns to the anchor');
      await waitUntil(() => !panel.hasAttribute('data-accent-only'));
      await waitUntil(() => popoverOf(panel).anchor === null);
      expect(getComputedStyle(panel).display).to.equal(before);
    });
  }

  it('opens at its own button without an anchor, also after an outside one was used', async () => {
    const { panel, anchor } = await toolbar('');
    await panel.openAccentPicker(anchor);
    await closeWithEscape(panel);
    await waitUntil(() => popoverOf(panel).anchor === null);
    expect(await panel.openAccentPicker()).to.equal(true);
    const own = panel.shadowRoot!.querySelector('#accent-trigger')!.getBoundingClientRect();
    const popup = popoverOf(panel).getPopupRect()!;
    // The wide popup keeps one edge at its button, whichever fits the window.
    expect(Math.min(Math.abs(popup.right - own.right), Math.abs(popup.left - own.left))).to.be.lessThan(20);
    expect(pickerHasFocus()).to.equal(true);
    await closeWithEscape(panel);
    await waitUntil(() => deepActiveElementIn(document)?.closest('button') !== null && !pickerHasFocus());
    expect(panel.shadowRoot!.activeElement?.id).to.equal('accent-trigger');
  });

  it('stays usable from an overflow menu whose own closing moves focus', async () => {
    const bar = await fixture<HTMLElement>(html`<div>
      <lr-dropdown><button slot="trigger" type="button">More</button><lr-menu label="More"><lr-menu-item value="accent">Accent</lr-menu-item></lr-menu></lr-dropdown>
      <lr-style-panel layout="launcher" without-language axes="accent" style="display: none"></lr-style-panel>
    </div>`);
    const panel = bar.querySelector<LyraStylePanel>('lr-style-panel')!;
    const dropdown = bar.querySelector<HTMLElement & { show(): Promise<void>; open: boolean }>('lr-dropdown')!;
    const trigger = bar.querySelector('button')!;
    let opened: Promise<boolean> | undefined;
    bar.querySelector('lr-menu')!.addEventListener('lr-select', () => { opened = panel.openAccentPicker(trigger); });
    trigger.focus();
    await dropdown.show();
    bar.querySelector<HTMLElement>('lr-menu-item')!.click();
    await waitUntil(() => opened !== undefined);
    expect(await opened).to.equal(true);
    await waitUntil(() => !dropdown.open);
    // wait-reason: negative assertion, a late focus return of the closed menu must not take the focus
    await aTimeout(300);
    expect(popoverOf(panel).open).to.equal(true);
    expect(pickerHasFocus()).to.equal(true);
    await closeWithEscape(panel);
    await waitUntil(() => document.activeElement === trigger);
  });

  it('opens the design dialog of a compact launcher', async () => {
    const { panel, anchor } = await toolbar('display: none');
    panel.launcherCollapse = 'compact';
    expect(await panel.openAccentPicker(anchor)).to.equal(true);
    expect(popoverOf(panel, 'design').open).to.equal(true);
    expect(pickerHasFocus()).to.equal(true);
  });

  it('resolves to false and changes nothing where there is no accent popover', async () => {
    const { panel, anchor } = await toolbar('display: none');
    panel.disabled = true;
    expect(await panel.openAccentPicker(anchor)).to.equal(false);
    panel.disabled = false;
    panel.axes = 'mode';
    expect(await panel.openAccentPicker(anchor)).to.equal(false);
    panel.axes = 'accent';
    panel.layout = 'panel';
    expect(await panel.openAccentPicker(anchor)).to.equal(false);
    expect(panel.hasAttribute('data-accent-only')).to.equal(false);
    expect(getComputedStyle(panel).display).to.equal('none');
  });

  it('gives the hidden panel back when its layout changes while the popover is open', async () => {
    const { panel, anchor } = await toolbar('display: none');
    await panel.openAccentPicker(anchor);
    panel.layout = 'panel';
    await waitUntil(() => !panel.hasAttribute('data-accent-only'));
    expect(getComputedStyle(panel).display).to.equal('none');
  });

  it('is accessible while open at an anchor in right-to-left text', async () => {
    const { panel, anchor } = await toolbar('display: none', 'rtl');
    await panel.openAccentPicker(anchor);
    await expect(panel).to.be.accessible();
    const popup = popoverOf(panel).getPopupRect()!;
    expect(popup.right).to.be.at.most(document.documentElement.clientWidth + 1);
    expect(popup.left).to.be.at.least(-1);
  });
});
