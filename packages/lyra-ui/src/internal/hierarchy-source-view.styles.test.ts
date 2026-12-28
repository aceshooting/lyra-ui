import { expect, fixture, html, waitUntil } from '@open-wc/testing';
import { enterForcedColors, setForcedColors } from '../../test/wtr-media.js';
import { focusByKeyboard } from '../../test/wtr-focus.js';
import { hoverUntilMatched, resetMouse, sendMouse, settlePointer } from '../../test/wtr-mouse.js';
import { hierarchySourceStyles } from './hierarchy-source-view.styles.js';

const TOKENS = [
  '--lr-color-surface: rgb(255, 255, 255)',
  '--lr-color-text: rgb(20, 20, 20)',
  '--lr-color-brand-fill-quiet: rgb(220, 235, 255)',
  '--lr-color-neutral-fill-quiet: rgb(230, 230, 230)',
  '--lr-color-mix-partner: rgb(0, 0, 0)',
  '--lr-color-mix-hover: 10%',
  '--lr-color-mix-active: 20%',
  '--lr-icon-button-size: 36px',
  '--lr-space-xs: 4px',
  '--lr-space-m: 12px',
  '--lr-border-width-thin: 1px',
  '--lr-opacity-disabled: 0.5',
  '--lr-transition-interactive: none',
].join('; ');

async function mount() {
  return fixture<HTMLDivElement>(html`<div style=${TOKENS}>
    <style>${hierarchySourceStyles.cssText}</style>
    <div part="source-row" id="row-enabled" aria-selected="false" aria-disabled="false" style="--source-depth: 0">
      <button part="source-toggle" id="toggle-enabled" type="button">+</button>
      <span part="source-label">Enabled</span>
    </div>
    <div part="source-row" id="row-disabled" aria-selected="false" aria-disabled="true" style="--source-depth: 0">
      <button part="source-toggle" id="toggle-disabled" type="button" disabled>+</button>
      <span part="source-label">Disabled</span>
    </div>
    <div part="source-row" id="row-selected" aria-selected="true" aria-disabled="false" style="--source-depth: 0">
      <span part="source-label">Selected</span>
    </div>
  </div>`);
}

describe('hierarchySourceStyles', () => {
  it('paints hover and active only on enabled source rows', async () => {
    const root = await mount();
    const enabled = root.querySelector<HTMLElement>('#row-enabled')!;
    const disabled = root.querySelector<HTMLElement>('#row-disabled')!;
    const resting = getComputedStyle(enabled).backgroundColor;
    expect(resting).to.equal('rgb(255, 255, 255)');

    try {
      await hoverUntilMatched(enabled, 'enabled row should match :hover');
      await waitUntil(() => getComputedStyle(enabled).backgroundColor !== resting);
      const hovered = getComputedStyle(enabled).backgroundColor;
      await sendMouse({ type: 'down' });
      await waitUntil(() => getComputedStyle(enabled).backgroundColor !== hovered);
      await sendMouse({ type: 'up' });

      await hoverUntilMatched(disabled, 'disabled row receives pointer');
      await settlePointer();
      expect(getComputedStyle(disabled).backgroundColor).to.equal(resting);
      await sendMouse({ type: 'down' });
      await settlePointer();
      expect(getComputedStyle(disabled).backgroundColor).to.equal(resting);
      await sendMouse({ type: 'up' });
    } finally {
      await resetMouse();
    }
  });

  it('paints hover and active only on enabled source toggles', async () => {
    const root = await mount();
    const enabled = root.querySelector<HTMLButtonElement>('#toggle-enabled')!;
    const disabled = root.querySelector<HTMLButtonElement>('#toggle-disabled')!;
    const resting = getComputedStyle(enabled).backgroundColor;

    try {
      await hoverUntilMatched(enabled, 'enabled toggle should match :hover');
      await waitUntil(() => getComputedStyle(enabled).backgroundColor === 'rgb(230, 230, 230)');
      await sendMouse({ type: 'down' });
      await waitUntil(() => getComputedStyle(enabled).backgroundColor !== 'rgb(230, 230, 230)');
      await sendMouse({ type: 'up' });

      disabled.scrollIntoView({ block: 'center', inline: 'center' });
      const rect = disabled.getBoundingClientRect();
      await sendMouse({ type: 'move', position: [Math.round(rect.left + rect.width / 2), Math.round(rect.top + rect.height / 2)] });
      await settlePointer();
      expect(getComputedStyle(disabled).backgroundColor).to.equal(resting);
      await sendMouse({ type: 'down' });
      await settlePointer();
      expect(getComputedStyle(disabled).backgroundColor).to.equal(resting);
      await sendMouse({ type: 'up' });
    } finally {
      await resetMouse();
    }
  });

  it('gives current rows the selected fill, disabled ones gray text and every pointer state a visible outline in forced colors', async function () {
    const root = await fixture<HTMLDivElement>(html`<div data-lr-theme-scope style=${`${TOKENS}; --lr-border-width-medium: 2px; --lr-focus-ring-width: 3px; --lr-focus-ring-color: Highlight; --lr-focus-ring-offset: 0px`}>
      <style>${hierarchySourceStyles.cssText}</style>
      <div part="source-row" id="plain" aria-selected="false" aria-disabled="false" style="--source-depth: 0"><button part="source-toggle" type="button">+</button></div>
      <div part="source-row" id="current" data-active aria-selected="false" aria-disabled="false" style="--source-depth: 0"><button part="source-toggle" type="button">+</button></div>
      <div part="source-row" id="off" tabindex="-1" data-active aria-selected="false" aria-disabled="true" style="--source-depth: 0"></div>
      <span id="probe" style="forced-color-adjust: none; color: GrayText; background: Highlight"></span>
    </div>`);
    if (!(await enterForcedColors())) this.skip();
    const style = (selector: string) => getComputedStyle(root.querySelector(selector)!);
    try {
      const { color: gray, backgroundColor: fill } = style('#probe');
      expect(style('#current').backgroundColor).to.equal(fill);
      expect(style('#off').backgroundColor).to.not.equal(fill);
      expect([style('#off').color, style('#off').opacity, style('#off').outlineStyle]).to.deep.equal([gray, '1', 'solid']);
      for (const [selector, behind] of [['#plain [part="source-toggle"]', ''], ['#current [part="source-toggle"]', fill]] as const) {
        await hoverUntilMatched(root.querySelector<HTMLElement>(selector)!, selector);
        await waitUntil(() => style(selector).outlineStyle === 'solid', selector);
        expect(style(selector).outlineColor).to.not.equal(behind);
        await sendMouse({ type: 'down' });
        await waitUntil(() => style(selector).outlineStyle === 'double', selector);
        await sendMouse({ type: 'up' });
      }
      expect(style('#plain').outlineStyle).to.equal('none');
      await focusByKeyboard(root.querySelector<HTMLElement>('#off')!);
      expect([style('#off').outlineWidth, style('#off').outlineColor], 'a focused disabled row keeps its ring').to.deep.equal(['3px', fill]);
      const row = root.querySelector<HTMLElement>('#plain')!;
      await hoverUntilMatched(row, 'the row');
      await waitUntil(() => style('#plain').outlineStyle === 'solid', 'the row outline');
    } finally {
      await resetMouse();
      await setForcedColors('none');
    }
  });

  it('gives selected source rows a distinguishable forced-colors treatment', async () => {
    const root = await mount();
    try {
      await setForcedColors('active');
    } catch {
      return;
    }
    try {
      if (!matchMedia('(forced-colors: active)').matches) return;
      const unselected = getComputedStyle(root.querySelector('#row-enabled')!);
      const selected = getComputedStyle(root.querySelector('#row-selected')!);
      expect(selected.backgroundColor).not.to.equal(unselected.backgroundColor);
      expect(selected.outlineStyle).to.equal('solid');
      expect(unselected.outlineStyle).to.equal('none');
    } finally {
      await setForcedColors('none');
    }
  });
});
