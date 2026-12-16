import { expect, fixture, html, waitUntil } from '@open-wc/testing';
import { focusByKeyboard } from '../../test/wtr-focus.js';
import { setForcedColors } from '../../test/wtr-media.js';
import { hoverUntilMatched, resetMouse, sendMouse, settlePointer } from '../../test/wtr-mouse.js';
import { iconAction, iconActionActive, iconActionHover, iconActionStyles, outlinedActionStyles } from './icon-action.styles.js';

const tokens = '--lr-line-height-none: 1; --lr-color-surface: rgb(255, 255, 255); --lr-color-mix-partner: rgb(0, 0, 0); --lr-color-mix-hover: 10%; --lr-color-mix-active: 20%; --lr-transition-fast: 0s;';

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
    const wrapper = await fixture<HTMLDivElement>(html`<div style="line-height: 1.6; --lr-line-height-none: 1; --lr-icon-button-size: 44px">
      <style>.sq { ${iconAction.cssText} min-inline-size: var(--lr-icon-button-size); min-block-size: var(--lr-icon-button-size); }</style>
      <button class="sq"><span><svg viewBox="0 0 24 24" width="20" height="20" aria-hidden="true"><path d="M2 2h8v8H2z"></path></svg></span></button>
    </div>`);
    const rect = wrapper.querySelector('button')!.getBoundingClientRect();
    expect([rect.width, rect.height]).to.deep.equal([44, 44]);
  } finally {
    root.style.fontSize = previous;
  }
});

it('threads private resting and hover defaults through hover and active states without dropping them', async () => {
  const root = await fixture<HTMLDivElement>(html`<div style=${`${tokens} color: rgb(200, 200, 200);`}>
    <style>
      .b { ${iconAction.cssText} }
      .b.hover { ${iconActionHover.cssText} }
      .b.active { ${iconActionActive.cssText} }
      .rest-defaults {
        --_lr-icon-button-color-default: rgb(10, 20, 30);
        --_lr-icon-button-border-default: 2px solid rgb(40, 50, 60);
        --_lr-icon-button-background-default: rgb(0, 128, 0);
      }
      .hover-defaults {
        --_lr-icon-button-color-default: rgb(10, 20, 30);
        --_lr-icon-button-color-hover-default: rgb(70, 80, 90);
        --_lr-icon-button-border-default: 2px solid rgb(40, 50, 60);
        --_lr-icon-button-border-hover-default: 3px solid rgb(100, 110, 120);
        --_lr-icon-button-background-hover-default: rgb(0, 0, 200);
      }
    </style>
    <button class="b hover" id="plain-hover"></button>
    <button class="b active" id="plain-active"></button>
    <button class="b rest-defaults hover" id="rest-hover"></button>
    <button class="b rest-defaults active" id="rest-active"></button>
    <button class="b hover-defaults hover" id="hdef-hover"></button>
    <button class="b hover-defaults active" id="hdef-active"></button>
    <button class="b hover-defaults active" id="public-override" style="--lr-icon-button-hover-color: rgb(1, 2, 3); --lr-icon-button-hover-border: 4px solid rgb(4, 5, 6); --lr-icon-button-hover-bg: rgb(200, 0, 0);"></button>
  </div>`);

  const style = (id: string) => getComputedStyle(root.querySelector(`#${id}`)!);

  // Resting private defaults survive hover and active instead of falling back to inherit / 0 / surface.
  expect(style('rest-hover').color).to.equal('rgb(10, 20, 30)');
  expect(style('rest-hover').borderTopWidth).to.equal('2px');
  expect(style('rest-hover').borderTopColor).to.equal('rgb(40, 50, 60)');
  expect(style('rest-hover').backgroundColor).not.to.equal(style('plain-hover').backgroundColor);
  expect(style('rest-hover').backgroundColor).not.to.equal('rgb(0, 128, 0)');

  expect(style('rest-active').color).to.equal('rgb(10, 20, 30)');
  expect(style('rest-active').borderTopWidth).to.equal('2px');
  expect(style('rest-active').borderTopColor).to.equal('rgb(40, 50, 60)');
  expect(style('rest-active').backgroundColor).not.to.equal(style('plain-active').backgroundColor);
  expect(style('rest-active').backgroundColor).not.to.equal(style('rest-hover').backgroundColor);

  // Hover private defaults survive active press and drive the active background mix.
  expect(style('hdef-hover').color).to.equal('rgb(70, 80, 90)');
  expect(style('hdef-hover').borderTopWidth).to.equal('3px');
  expect(style('hdef-hover').backgroundColor).to.equal('rgb(0, 0, 200)');

  expect(style('hdef-active').color).to.equal('rgb(70, 80, 90)');
  expect(style('hdef-active').borderTopWidth).to.equal('3px');
  expect(style('hdef-active').borderTopColor).to.equal('rgb(100, 110, 120)');
  expect(style('hdef-active').backgroundColor).not.to.equal(style('plain-active').backgroundColor);
  expect(style('hdef-active').backgroundColor).not.to.equal('rgb(0, 0, 200)');

  // Public tokens still beat private defaults on active press.
  expect(style('public-override').color).to.equal('rgb(1, 2, 3)');
  expect(style('public-override').borderTopWidth).to.equal('4px');
  expect(style('public-override').backgroundColor).not.to.equal(style('hdef-active').backgroundColor);
});

it('wraps iconActionStyles disabled exclusions in :where() so later hover/active rules override cleanly while disabled controls stay inert', async () => {
  const css = iconActionStyles('.act', {
    background: 'rgb(240, 240, 240)',
    hoverBackground: 'rgb(10, 20, 30)',
    activeBackground: 'rgb(40, 50, 60)',
  }).cssText;
  const root = await fixture<HTMLDivElement>(html`<div style=${`${tokens} --lr-icon-button-size: 40px; --lr-opacity-disabled: 0.5; --lr-transition-interactive: none;`}>
    <style>
      ${css}
      .act:hover { background: rgb(11, 22, 33); }
      .act:active { background: rgb(44, 55, 66); }
    </style>
    <button class="act" id="enabled">Go</button>
    <button class="act" id="aria-off" aria-disabled="true">Off</button>
  </div>`);
  const enabled = root.querySelector<HTMLButtonElement>('#enabled')!;
  const ariaOff = root.querySelector<HTMLButtonElement>('#aria-off')!;
  try {
    await hoverUntilMatched(enabled, 'enabled icon action should match :hover');
    await waitUntil(() => getComputedStyle(enabled).backgroundColor === 'rgb(11, 22, 33)');
    await sendMouse({ type: 'down' });
    await waitUntil(() => getComputedStyle(enabled).backgroundColor === 'rgb(44, 55, 66)');
    await sendMouse({ type: 'up' });
  } finally {
    await resetMouse();
  }

  // Verify disabled exclusions still keep hover/active inert when no custom override is present.
  const bareCss = iconActionStyles('.bare', {
    background: 'rgb(240, 240, 240)',
    hoverBackground: 'rgb(10, 20, 30)',
    activeBackground: 'rgb(40, 50, 60)',
  }).cssText;
  const bareRoot = await fixture<HTMLDivElement>(html`<div style=${`${tokens} --lr-icon-button-size: 40px; --lr-opacity-disabled: 0.5; --lr-transition-interactive: none;`}>
    <style>${bareCss}</style>
    <button class="bare" id="bare-off" aria-disabled="true">Off</button>
  </div>`);
  const bareOff = bareRoot.querySelector<HTMLButtonElement>('#bare-off')!;
  expect(getComputedStyle(ariaOff).cursor).to.equal('not-allowed');
  try {
    await hoverUntilMatched(bareOff, 'aria-disabled icon action receives pointer');
    await settlePointer();
    expect(getComputedStyle(bareOff).backgroundColor).to.equal('rgb(240, 240, 240)');
    await sendMouse({ type: 'down' });
    await settlePointer();
    expect(getComputedStyle(bareOff).backgroundColor).to.equal('rgb(240, 240, 240)');
    await sendMouse({ type: 'up' });
  } finally {
    await resetMouse();
  }
});

it('gives an outlined action system colours for hover, press and disabled under forced colors', async () => {
  const root = await fixture<HTMLDivElement>(html`<div data-lr-theme-scope style=${`${tokens} --lr-icon-button-size: 40px; --lr-border-width-thin: 1px; --lr-color-border: rgb(9, 9, 9); --lr-color-text: rgb(5, 5, 5); --lr-transition-interactive: none; --lr-focus-ring-width: 3px; --lr-focus-ring-color: rgb(1, 1, 1); --lr-focus-ring-offset: 2px;`}>
    <style>${outlinedActionStyles('.act').cssText} .sys { background: Highlight; color: HighlightText; border: 1px solid GrayText; }</style>
    <button class="act" id="on">On</button>
    <button class="act" id="off" disabled>Off</button>
    <span class="sys"></span>
  </div>`);
  try {
    await setForcedColors('active');
  } catch {
    return;
  }
  try {
    if (!matchMedia('(forced-colors: active)').matches) return;
    const on = root.querySelector<HTMLElement>('#on')!;
    const off = root.querySelector<HTMLElement>('#off')!;
    const system = getComputedStyle(root.querySelector('.sys')!);
    expect(getComputedStyle(off).borderTopColor).to.equal(system.borderTopColor);
    await hoverUntilMatched(off, 'the button did not match :hover');
    expect(getComputedStyle(off).backgroundColor).to.not.equal(system.backgroundColor);
    await hoverUntilMatched(on, 'the button did not match :hover');
    expect(getComputedStyle(on).backgroundColor).to.equal(system.backgroundColor);
    expect(getComputedStyle(on).color).to.equal(system.color);
    expect(getComputedStyle(on).borderTopColor).to.equal(system.backgroundColor);
    await sendMouse({ type: 'down' });
    await waitUntil(() => on.matches(':active'));
    expect(getComputedStyle(on).backgroundColor).to.equal(system.backgroundColor);
    expect(getComputedStyle(on).borderTopColor).to.equal(system.color);
    await sendMouse({ type: 'up' });
    await focusByKeyboard(on);
    expect(getComputedStyle(on).outlineWidth).to.equal('3px');
  } finally {
    await resetMouse();
    await setForcedColors('none');
  }
});
