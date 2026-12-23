import { expect, fixture, html } from '@open-wc/testing';
import { focusByKeyboard } from '../../test/wtr-focus.js';
import { roundedCenterOf } from '../../test/geometry.js';
import { hoverUntilMatched, resetMouse, sendMouse } from '../../test/wtr-mouse.js';
import { enterForcedColors, setColorScheme, setForcedColors } from '../../test/wtr-media.js';
import {
  forcedColorsDataFill,
  forcedColorsDivider,
  forcedColorsHoverOutline,
  forcedColorsInsetFocus,
  forcedColorsInteractiveOutline,
  forcedColorsPart,
  forcedColorsSelected,
} from './forced-colors.styles.js';

async function mount() {
  return fixture<HTMLDivElement>(html`<div style="--lr-border-width-thin: 1px">
    <style>
      .tint { background-color: rgb(200, 220, 255); color: rgb(0, 0, 80); }
      .fill { background-color: rgb(255, 0, 0); }
      ${forcedColorsSelected.cssText}
      ${forcedColorsDataFill.cssText}
      ${forcedColorsPart('.custom').cssText}
      ${forcedColorsDivider('.rule', '.rule.engaged').cssText}
    </style>
    <div class="tint plain"></div>
    <div class="tint" aria-selected="true" id="selected"></div>
    <div class="tint" aria-current="page" id="current"></div>
    <div class="tint" data-active id="active"></div>
    <div class="tint custom" id="custom"></div>
    <div class="fill" data-fill id="fill"></div>
    <div style="background-color: Canvas" id="canvas"></div>
    <div class="tint rule" id="rule"></div>
    <div class="tint rule engaged" id="engaged"></div>
  </div>`);
}

const paint = (root: HTMLElement, selector: string) => getComputedStyle(root.querySelector(selector)!);

it('leaves authored paint alone while forced colors are off', async () => {
  const root = await mount();
  expect(paint(root, '#selected').backgroundColor).to.equal(paint(root, '.plain').backgroundColor);
  expect(paint(root, '#fill').backgroundColor).to.equal('rgb(255, 0, 0)');
});

it('gives selected, current, active and part-targeted states a distinguishable system paint', async function () {
  const root = await mount();
  if (!(await enterForcedColors())) return;
  try {
    const plain = paint(root, '.plain');
    for (const id of ['#selected', '#current', '#active', '#custom']) {
      const state = paint(root, id);
      expect(state.backgroundColor, `${id} fill`).not.to.equal(plain.backgroundColor);
      expect(state.outlineStyle, `${id} outline`).to.equal('solid');
    }
    expect(plain.outlineStyle).to.equal('none');
  } finally {
    await setForcedColors('none');
  }
});

it('keeps a data fill filled and edged under forced colors', async () => {
  const root = await mount();
  if (!(await enterForcedColors())) return;
  try {
    const fill = paint(root, '#fill');
    expect(fill.backgroundColor).not.to.equal('rgba(0, 0, 0, 0)');
    expect(fill.borderTopStyle).to.equal('solid');
  } finally {
    await setForcedColors('none');
  }
});

it('keeps divider hairlines visible and marks the engaged one under forced colors', async () => {
  const root = await mount();
  if (!(await enterForcedColors())) return;
  try {
    const canvas = paint(root, '#canvas').backgroundColor;
    const rule = paint(root, '#rule').backgroundColor;
    const engaged = paint(root, '#engaged').backgroundColor;
    expect(rule).not.to.equal(canvas);
    expect(engaged).not.to.equal(canvas);
    expect(engaged).not.to.equal(rule);
  } finally {
    await setForcedColors('none');
  }
});

it('emits no rule for an empty divider selector', () => {
  expect(forcedColorsDivider('', '.x').cssText).not.to.contain('CanvasText');
  expect(forcedColorsDivider('.x').cssText).not.to.contain('Highlight');
});

it('preserves focus-visible outlines on selected and part-targeted states under forced colors', async () => {
  const root = await fixture<HTMLDivElement>(html`<div style="--lr-border-width-thin: 1px">
    <style>
      .item { background-color: rgb(200, 220, 255); color: rgb(0, 0, 80); }
      .item:focus-visible { outline: 3px solid Highlight; outline-offset: 2px; }
      ${forcedColorsSelected.cssText}
      ${forcedColorsPart('.custom, .combo:is([data-a], [data-b])').cssText}
    </style>
    <div class="item plain"></div>
    <button type="button" class="item" aria-selected="true" id="sel">Selected</button>
    <button type="button" class="item custom" id="part">Custom</button>
    <button type="button" class="item combo" data-b id="combo">Combo</button>
  </div>`);
  if (!(await enterForcedColors())) return;
  try {
    const plain = paint(root, '.plain');
    for (const id of ['#sel', '#part', '#combo']) {
      const target = root.querySelector<HTMLElement>(id)!;
      expect(getComputedStyle(target).outlineWidth, `${id} unfocused outline`).to.equal('1px');
      expect(getComputedStyle(target).outlineOffset, `${id} unfocused offset`).to.equal('-1px');
      await focusByKeyboard(target);
      expect(target.matches(':focus-visible'), `${id} is focus-visible`).to.equal(true);
      const focused = getComputedStyle(target);
      expect(focused.backgroundColor, `${id} keeps Highlight fill`).not.to.equal(plain.backgroundColor);
      expect(focused.outlineWidth, `${id} keeps focus-visible outline width`).to.equal('3px');
      expect(focused.outlineOffset, `${id} keeps focus-visible outline offset`).to.equal('2px');
      target.blur();
    }
  } finally {
    await setForcedColors('none');
  }
});

it('keeps :host(...), ::part(...) and pre-guarded :not(:focus-visible) selectors valid in forcedColorsPart', async () => {
  const preGuarded = forcedColorsPart("[part='btn']:hover:not(:focus-visible)").cssText;
  expect(preGuarded).not.to.contain(':not(:focus-visible):not(:focus-visible)');

  const hostOnly = forcedColorsPart(':host([selected]), :host').cssText;
  expect(hostOnly).to.contain(':host([selected]:not(:focus-visible))');
  expect(hostOnly).to.contain(':host(:not(:focus-visible))');

  const container = await fixture<HTMLDivElement>(html`<div style="--lr-border-width-thin: 1px"></div>`);
  const hostEl = document.createElement('div');
  hostEl.setAttribute('selected', '');
  hostEl.tabIndex = 0;
  const hostShadow = hostEl.attachShadow({ mode: 'open' });
  const hostStyle = document.createElement('style');
  hostStyle.textContent = `
    :host(:focus-visible) { outline: 4px solid Highlight; outline-offset: 2px; }
    ${forcedColorsPart(':host([selected])').cssText}
  `;
  hostShadow.append(hostStyle);

  const outer = document.createElement('div');
  const outerShadow = outer.attachShadow({ mode: 'open' });
  const inner = document.createElement('div');
  const innerShadow = inner.attachShadow({ mode: 'open' });
  const partBtn = document.createElement('button');
  partBtn.type = 'button';
  partBtn.setAttribute('part', 'item');
  partBtn.textContent = 'Item';
  innerShadow.append(partBtn);
  const outerStyle = document.createElement('style');
  outerStyle.textContent = `
    div::part(item):focus-visible { outline: 4px solid Highlight; outline-offset: 2px; }
    ${forcedColorsPart('div::part(item)').cssText}
  `;
  outerShadow.append(outerStyle, inner);
  container.append(hostEl, outer);

  if (!(await enterForcedColors())) return;
  try {
    expect(getComputedStyle(hostEl).outlineWidth, 'unfocused :host outline').to.equal('1px');
    await focusByKeyboard(hostEl);
    expect(getComputedStyle(hostEl).outlineWidth, 'focused :host keeps focus ring').to.equal('4px');

    expect(getComputedStyle(partBtn).outlineWidth, 'unfocused ::part outline').to.equal('1px');
    await focusByKeyboard(partBtn);
    expect(getComputedStyle(partBtn).outlineWidth, 'focused ::part keeps focus ring').to.equal('4px');
  } finally {
    await setForcedColors('none');
  }
});

it('outlines a hovered part under forced colors but never replaces its focus ring', async () => {
  const root = await fixture<HTMLDivElement>(html`<div style="--lr-border-width-thin: 1px">
    <style>
      .hov { padding: 12px; }
      .hov:focus-visible { outline: 3px dashed CanvasText; outline-offset: 2px; }
      ${forcedColorsHoverOutline('.hov:not(:disabled), .other').cssText}
    </style>
    <button class="hov" id="on">On</button>
    <button class="hov" id="off" disabled>Off</button>
  </div>`);
  if (!(await enterForcedColors())) return;
  try {
    const on = root.querySelector<HTMLButtonElement>('#on')!;
    const off = root.querySelector<HTMLButtonElement>('#off')!;
    await hoverUntilMatched(on, 'the button did not match :hover');
    expect(getComputedStyle(on).outlineStyle).to.equal('solid');
    expect(getComputedStyle(on).outlineWidth).to.equal('1px');
    expect(getComputedStyle(on).outlineOffset).to.equal('-1px');
    await focusByKeyboard(on);
    expect(getComputedStyle(on).outlineStyle).to.equal('dashed');
    expect(getComputedStyle(on).outlineWidth).to.equal('3px');
    await hoverUntilMatched(off, 'the button did not match :hover');
    expect(getComputedStyle(off).outlineStyle).to.equal('none');
  } finally {
    await resetMouse();
    await setForcedColors('none');
  }
});

it('builds host and selector-list hover outlines', () => {
  const css = (selector: string, outset = false) => forcedColorsHoverOutline(selector, { outset }).cssText.replace(/\s+/g, ' ');
  expect(css(':host')).to.include(':host(:hover:not(:focus-visible)) {');
  expect(css(":host([clickable])")).to.include(':host([clickable]:hover:not(:focus-visible)) {');
  expect(css('.a, :is(.b, .c)')).to.include('.a:hover:not(:focus-visible), :is(.b, .c):hover:not(:focus-visible) {');
  expect(css('.a', true)).to.include('outline-offset: 0;');
});

it('switches inset focus rings to HighlightText on Highlight-filled selected items under forced colors', async () => {
  const root = await fixture<HTMLDivElement>(html`<div style="--lr-border-width-thin: 1px">
    <style>
      .probe { forced-color-adjust: none; background-color: Highlight; color: HighlightText; }
      .seg:focus-visible,
      .tab:focus-visible { outline: 2px solid Highlight; outline-offset: -2px; }
      ${forcedColorsPart('.seg[aria-checked="true"]', { insetFocus: true }).cssText}
      ${forcedColorsPart('.tab[aria-selected="true"]').cssText}
      ${forcedColorsInsetFocus('.tab[aria-selected="true"]').cssText}
    </style>
    <span class="probe"></span>
    <button type="button" class="seg" aria-checked="true" id="seg">Seg</button>
    <button type="button" class="tab" aria-selected="true" id="tab">Tab</button>
  </div>`);
  expect(forcedColorsInsetFocus('').cssText).to.equal('');
  if (!(await enterForcedColors())) return;
  try {
    const probe = paint(root, '.probe');
    for (const id of ['#seg', '#tab']) {
      const target = root.querySelector<HTMLElement>(id)!;
      await focusByKeyboard(target);
      const focused = getComputedStyle(target);
      expect(focused.backgroundColor, `${id} keeps Highlight fill`).to.equal(probe.backgroundColor);
      expect(focused.outlineColor, `${id} inset focus ring uses HighlightText`).to.equal(probe.color);
      target.blur();
    }
  } finally {
    await setForcedColors('none');
  }
});

it('paints paired hover solid and active double outlines with forcedColorsInteractiveOutline', async () => {
  const root = await fixture<HTMLDivElement>(html`<div style="--lr-border-width-thin: 1px; --lr-border-width-medium: 2px">
    <style>
      .btn { padding: 12px; }
      .btn:focus-visible { outline: 3px dashed CanvasText; outline-offset: 2px; }
      ${forcedColorsInteractiveOutline('.btn:not(:disabled)').cssText}
    </style>
    <button type="button" class="btn" id="btn">Act</button>
  </div>`);
  expect(forcedColorsInteractiveOutline('.x', { outset: true }).cssText).to.include('outline-offset: 0;');
  if (!(await enterForcedColors())) return;
  try {
    const btn = root.querySelector<HTMLButtonElement>('#btn')!;
    await hoverUntilMatched(btn, 'interactive button did not match :hover');
    expect(getComputedStyle(btn).outlineStyle).to.equal('solid');
    expect(getComputedStyle(btn).outlineWidth).to.equal('1px');

    await sendMouse({ type: 'move', position: roundedCenterOf(btn) });
    await sendMouse({ type: 'down' });
    expect(getComputedStyle(btn).outlineStyle).to.equal('double');
    expect(getComputedStyle(btn).outlineWidth).to.equal('2px');
  } finally {
    await resetMouse();
    await setForcedColors('none');
  }
});

it('opts Highlight-painted selected states and their text labels out of forced-color backplate adjustment', async () => {
  const root = await fixture<HTMLDivElement>(html`<div style="--lr-border-width-thin: 1px">
    <style>
      .probe { forced-color-adjust: none; background-color: Highlight; color: HighlightText; }
      ${forcedColorsSelected.cssText}
      ${forcedColorsPart('.custom').cssText}
    </style>
    <span class="probe"></span>
    <div id="plain"><span class="label">Plain</span></div>
    <div id="selected" aria-selected="true"><span class="label">Selected</span></div>
    <div id="custom" class="custom"><span class="label">Custom</span></div>
  </div>`);
  if (CSS.supports('forced-color-adjust', 'none')) {
    expect(paint(root, '#selected').forcedColorAdjust).to.equal('auto');
    expect(paint(root, '#custom').forcedColorAdjust).to.equal('auto');
  }
  if (!(await enterForcedColors())) return;
  try {
    await setColorScheme('dark');
    const probe = paint(root, '.probe');
    for (const id of ['#selected', '#custom']) {
      const state = paint(root, id);
      const label = paint(root, `${id} .label`);
      expect(state.backgroundColor, `${id} fill`).to.equal(probe.backgroundColor);
      expect(label.color, `${id} label color`).to.equal(probe.color);
      if (CSS.supports('forced-color-adjust', 'none')) {
        expect(state.forcedColorAdjust, `${id} adjust`).to.equal('none');
        expect(label.forcedColorAdjust, `${id} label adjust`).to.equal('none');
      }
    }
    if (CSS.supports('forced-color-adjust', 'none')) {
      expect(paint(root, '#plain').forcedColorAdjust).to.equal('auto');
      expect(paint(root, '#plain .label').forcedColorAdjust).to.equal('auto');
    }
  } finally {
    await setColorScheme('no-preference');
    await setForcedColors('none');
  }
});
