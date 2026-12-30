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
      expect(mode.getBoundingClientRect().width > 0 && getComputedStyle(mode).visibility === 'visible').to.equal(name === 'visible');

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

  describe('leaves the bar around the panel alone', () => {
    const bars = {
      'flex row': 'display: flex; gap: 12px',
      'flex row at the end': 'display: flex; gap: 12px; justify-content: flex-end',
      'grid': 'display: grid; gap: 12px; grid-template-columns: auto auto auto 1fr',
    };
    const hidden = { undisplayed: 'display: none; margin: 5px', invisible: 'visibility: hidden' };
    for (const [bar, barStyle] of Object.entries(bars)) {
      for (const [how, panelStyle] of Object.entries(hidden)) {
        for (const position of [0, 1, 2]) {
          it(`${bar}, panel ${how}, at position ${position}`, async () => {
            const header = await fixture<HTMLElement>(html`<header style=${barStyle}>
              <button type="button">One</button><button type="button">Two</button>
            </header>`);
            const [anchor, second] = [...header.querySelectorAll('button')];
            const panel = Object.assign(document.createElement('lr-style-panel') as LyraStylePanel, {
              layout: 'launcher', axes: 'accent mode', withoutLanguage: true,
            });
            panel.style.cssText = panelStyle;
            header.insertBefore(panel, [anchor!, second!, null][position]!);
            await panel.updateComplete;
            const boxes = (): number[] => [header, anchor!, second!].flatMap((element) => {
              const { left, top, width, height } = element.getBoundingClientRect();
              return [left, top, width, height];
            });
            const before = boxes();
            expect(await panel.openAccentPicker(anchor)).to.equal(true);
            expect(popoverOf(panel).getPopupRect()!.width).to.be.greaterThan(100);
            expect(boxes()).to.deep.equal(before);
            await closeWithEscape(panel);
            await waitUntil(() => !panel.hasAttribute('data-accent-only'));
            expect(boxes()).to.deep.equal(before);
          });
        }
      }
    }
  });

  it('opens nothing at an anchor that is not rendered', async () => {
    const { panel, anchor } = await toolbar('display: none');
    expect(await panel.openAccentPicker(document.createElement('button'))).to.equal(false);
    anchor.style.display = 'none';
    expect(await panel.openAccentPicker(anchor)).to.equal(false);
    expect(await panel.openAccentPicker(), 'its own button is not displayed').to.equal(false);
    panel.style.cssText = 'visibility: hidden';
    expect(await panel.openAccentPicker(), 'its own button is invisible').to.equal(false);
    expect(popoverOf(panel).open).to.equal(false);
    expect(panel.hasAttribute('data-accent-only')).to.equal(false);
  });

  for (const style of ['', 'display: none']) {
    it(`closes where it is when its anchor is removed, with panel style "${style}"`, async () => {
      const { panel, anchor } = await toolbar(style);
      await panel.openAccentPicker(anchor);
      const popup = popoverOf(panel).shadowRoot!.querySelector('[part~="popup"]')!;
      const { left, top } = popup.getBoundingClientRect();
      const place = document.createElement('span');
      place.style.cssText = `flex: none; inline-size: ${anchor.offsetWidth}px`;
      anchor.replaceWith(place);
      let moved = 0;
      const sample = (): void => {
        const box = popup.getBoundingClientRect();
        if (box.width > 0) moved = Math.max(moved, Math.abs(box.left - left), Math.abs(box.top - top));
      };
      await waitUntil(() => {
        sample();
        return popoverOf(panel).anchor === null;
      }, 'the panel lets the popover go', { interval: 5 });
      expect(popoverOf(panel).open).to.equal(false);
      expect(panel.hasAttribute('data-accent-only')).to.equal(false);
      expect(moved, 'distance the closing popup moved').to.be.lessThan(20);
    });
  }

  it('closes without its anchor although the page keeps popovers open', async () => {
    const { panel, anchor } = await toolbar('display: none');
    await panel.openAccentPicker(anchor);
    let asked = 0;
    popoverOf(panel).addEventListener('lr-hide', (event) => {
      asked += 1;
      event.preventDefault();
    });
    anchor.remove();
    await waitUntil(() => !popoverOf(panel).open, 'nothing is left to stay open beside');
    await waitUntil(() => !panel.hasAttribute('data-accent-only'));
    expect([asked, popoverOf(panel).disabled]).to.deep.equal([1, false]);
  });

  it('moves from an outside anchor to its own button', async () => {
    const { panel, anchor } = await toolbar('');
    await panel.openAccentPicker(anchor);
    expect(await panel.openAccentPicker()).to.equal(true);
    expect(popoverOf(panel).anchor === null).to.equal(true);
    const own = panel.shadowRoot!.querySelector('#accent-trigger')!.getBoundingClientRect();
    await waitUntil(() => {
      const popup = popoverOf(panel).getPopupRect();
      return popup !== null && Math.min(Math.abs(popup.right - own.right), Math.abs(popup.left - own.left)) < 20;
    }, 'the popup is at the button of the panel');
    expect(pickerHasFocus()).to.equal(true);
    await closeWithEscape(panel);
    await waitUntil(() => panel.shadowRoot!.activeElement?.id === 'accent-trigger');
  });

  it('closes when the panel leaves the document and stays closed when it comes back', async () => {
    const { panel, anchor } = await toolbar('display: none');
    await panel.openAccentPicker(anchor);
    const bar = panel.parentElement!;
    panel.remove();
    expect(popoverOf(panel).open).to.equal(false);
    expect(panel.hasAttribute('data-accent-only')).to.equal(false);
    panel.style.display = '';
    bar.append(panel);
    await panel.updateComplete;
    await popoverOf(panel).updateComplete;
    expect(popoverOf(panel).open).to.equal(false);
    expect(popoverOf(panel).anchor === null).to.equal(true);
    expect(panel.shadowRoot!.querySelector('#mode-trigger')!.getBoundingClientRect().width).to.be.greaterThan(0);
    expect(await panel.openAccentPicker(anchor)).to.equal(true);
  });

  it('keeps the anchored picker open on unrelated sibling DOM mutations and cleans up when lr-show is cancelled', async () => {
    const { panel, anchor } = await toolbar('display: none');
    expect(await panel.openAccentPicker(anchor)).to.equal(true);
    const sibling = document.createElement('span');
    anchor.parentElement!.append(sibling);
    sibling.remove();
    await aTimeout(10);
    expect(popoverOf(panel).open).to.equal(true);
    expect(popoverOf(panel).anchor === anchor).to.equal(true);
    await closeWithEscape(panel);
    await waitUntil(() => !panel.hasAttribute('data-accent-only'));

    popoverOf(panel).addEventListener('lr-show', (event) => event.preventDefault(), { once: true });
    expect(await panel.openAccentPicker(anchor)).to.equal(false);
    expect(panel.hasAttribute('data-accent-only')).to.equal(false);
    expect(popoverOf(panel).anchor === null).to.equal(true);
    expect(getComputedStyle(panel).display).to.equal('none');
  });
});
