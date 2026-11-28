import { expect, fixture, html } from '@open-wc/testing';
import { setForcedColors } from '../../test/wtr-media.js';
import { iconAction, iconActionActive, iconActionHover, iconActionStyles, outlinedActionStyles } from './icon-action.styles.js';

const tokens = '--lr-color-surface: rgb(255, 255, 255); --lr-color-mix-partner: rgb(0, 0, 0); --lr-color-mix-hover: 10%; --lr-color-mix-active: 20%; --lr-transition-fast: 0s;';

async function mount() {
  return fixture<HTMLDivElement>(html`<div style=${tokens}>
    <style>
      .b { ${iconAction.cssText} }
      .b.hover { ${iconActionHover.cssText} }
      .b.active { ${iconActionActive.cssText} }
    </style>
    <button class="b" id="plain"></button>
    <button class="b hover" id="hover"></button>
    <button class="b active" id="active"></button>
    <button class="b hover" id="themed-hover" style="--lr-icon-button-bg: rgb(0, 128, 0)"></button>
    <button class="b active" id="themed-active" style="--lr-icon-button-bg: rgb(0, 128, 0)"></button>
  </div>`);
}

const bg = (root: HTMLElement, id: string) => getComputedStyle(root.querySelector(`#${id}`)!).backgroundColor;

it('mixes hover and press from the resting fill a theme sets, not from the page surface', async () => {
  const root = await mount();
  expect(bg(root, 'themed-hover')).not.to.equal(bg(root, 'hover'));
  expect(bg(root, 'themed-hover')).not.to.equal('rgb(0, 128, 0)');
  expect(bg(root, 'themed-active')).not.to.equal(bg(root, 'themed-hover'));
  expect(bg(root, 'active')).not.to.equal(bg(root, 'hover'));
});

it('paints hover and press with system colours under forced colors', async () => {
  const root = await mount();
  try {
    await setForcedColors('active');
  } catch {
    return;
  }
  try {
    if (!matchMedia('(forced-colors: active)').matches) return;
    const resting = bg(root, 'plain');
    expect(bg(root, 'hover')).not.to.equal(resting);
    expect(bg(root, 'active')).not.to.equal(resting);
  } finally {
    await setForcedColors('none');
  }
});

it('composes a complete icon action with per-control fallbacks that yield to the public tokens', async () => {
  const css = iconActionStyles('.act', { background: 'rgb(1, 2, 3)', color: 'rgb(4, 5, 6)' }).cssText;
  const root = await fixture<HTMLDivElement>(html`<div style=${`${tokens} --lr-icon-button-size: 40px; --lr-opacity-disabled: 0.5;`}>
    <style>${css}</style>
    <button class="act" id="fallback"></button>
    <button class="act" id="themed" style="--lr-icon-button-bg: rgb(7, 8, 9)"></button>
    <button class="act" id="disabled" disabled></button>
    <button class="act" id="aria-disabled" aria-disabled="true"></button>
  </div>`);
  const style = (id: string) => getComputedStyle(root.querySelector(`#${id}`)!);
  expect(style('fallback').backgroundColor).to.equal('rgb(1, 2, 3)');
  expect(style('fallback').color).to.equal('rgb(4, 5, 6)');
  expect(style('fallback').minInlineSize).to.equal('40px');
  expect(style('themed').backgroundColor).to.equal('rgb(7, 8, 9)');
  expect(style('disabled').opacity).to.equal('0.5');
  expect(style('aria-disabled').cursor).to.equal('not-allowed');
  expect(iconActionStyles('.plain').cssText.includes('--_lr-icon-button-background-default:')).to.equal(false);
});

it('composes a bordered surface action that mixes hover and press and skips disabled controls', async () => {
  const css = outlinedActionStyles('.act', { padding: '3px 9px', extra: 'letter-spacing: 2px;' }).cssText;
  const root = await fixture<HTMLDivElement>(html`<div data-lr-theme-scope style=${`${tokens} --lr-icon-button-size: 40px; --lr-opacity-disabled: 0.5; --lr-color-border: rgb(9, 9, 9); --lr-color-text: rgb(5, 5, 5); --lr-border-width-thin: 1px; --lr-transition-interactive: none;`}>
    <style>${css}</style>
    <button class="act" id="rest"></button>
    <button class="act" id="off" disabled></button>
  </div>`);
  const style = (id: string) => getComputedStyle(root.querySelector(`#${id}`)!);
  expect(style('rest').backgroundColor).to.equal('rgb(255, 255, 255)');
  expect(style('rest').minInlineSize).to.equal('40px');
  expect(style('rest').paddingInlineStart).to.equal('9px');
  expect(style('rest').letterSpacing).to.equal('2px');
  expect(style('rest').borderTopStyle).to.equal('solid');
  expect(style('off').opacity).to.equal('0.5');
  expect(style('off').cursor).to.equal('not-allowed');
});

it('keeps a wrapped inline glyph inside the icon-button square under a tall inherited line-height at 200% root size', async () => {
  const root = document.documentElement;
  const previous = root.style.fontSize;
  root.style.fontSize = '200%';
  try {
    const wrapper = await fixture<HTMLDivElement>(html`<div style="line-height: 1.6; --lr-icon-button-size: 44px">
      <style>.sq { ${iconAction.cssText} min-inline-size: var(--lr-icon-button-size); min-block-size: var(--lr-icon-button-size); }</style>
      <button class="sq"><span><svg viewBox="0 0 24 24" width="20" height="20" aria-hidden="true"><path d="M2 2h8v8H2z"></path></svg></span></button>
    </div>`);
    const rect = wrapper.querySelector('button')!.getBoundingClientRect();
    expect([rect.width, rect.height]).to.deep.equal([44, 44]);
  } finally {
    root.style.fontSize = previous;
  }
});
