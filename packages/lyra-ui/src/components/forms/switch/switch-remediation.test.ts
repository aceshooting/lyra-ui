import { expect, fixture, html } from '@open-wc/testing';
import type { LyraSwitch } from '../../lr-switch.js';
import '../../lr-switch.js';
import { hoverUntilMatched, resetMouse, sendMouse, settlePointer } from '../../../../test/wtr-mouse.js';
import { setForcedColors } from '../../../../test/wtr-media.js';

for (const attribute of ['hint', 'help-text', 'error-text']) {
  it(`lr-switch safely removes ${attribute} with null readback and later recovery`, async () => {
    const el = await fixture<LyraSwitch>('<lr-switch></lr-switch>');
    const property = attribute === 'help-text' ? 'helpText' : attribute === 'error-text' ? 'errorText' : attribute;
    el.setAttribute(attribute, 'Guidance');
    await el.updateComplete;
    el.removeAttribute(attribute);
    await el.updateComplete;
    expect(Reflect.get(el, property)).to.equal(null);
    expect(el.shadowRoot!.textContent?.includes('Guidance')).to.equal(false);
    el.setAttribute(attribute, '');
    await el.updateComplete;
    expect(Reflect.get(el, property)).to.equal('');
    el.setAttribute(attribute, 'Recovered');
    await el.updateComplete;
    expect(el.shadowRoot!.textContent?.includes('Recovered')).to.equal(true);
  });
}

it('uses the checked track fill independently of the unchecked token in resting, hover, and active states', async () => {
  const style = '--lr-switch-track-fill: rgb(10, 20, 30); --lr-switch-checked-track-fill: rgb(100, 110, 120); --lr-transition-fast: 0s;';
  const checked = await fixture<LyraSwitch>(html`<lr-switch checked data-lr-theme-scope style=${style}></lr-switch>`);
  const unchecked = await fixture<LyraSwitch>(html`<lr-switch data-lr-theme-scope style=${style}></lr-switch>`);
  const checkedTrack = checked.shadowRoot!.querySelector<HTMLElement>('[part~="track"]')!;
  const uncheckedTrack = unchecked.shadowRoot!.querySelector<HTMLElement>('[part~="track"]')!;

  expect(getComputedStyle(checkedTrack).backgroundColor).to.equal('rgb(100, 110, 120)');
  await resetMouse();
  try {
    await hoverUntilMatched(checkedTrack, 'checked switch track should receive hover');
    await settlePointer();
    const checkedHover = getComputedStyle(checkedTrack).backgroundColor;
    await hoverUntilMatched(uncheckedTrack, 'unchecked switch track should receive hover');
    await settlePointer();
    expect(checkedHover).not.to.equal(getComputedStyle(uncheckedTrack).backgroundColor);

    await hoverUntilMatched(checkedTrack, 'checked switch track should receive active press');
    await sendMouse({ type: 'down' });
    await settlePointer();
    const checkedActive = getComputedStyle(checkedTrack).backgroundColor;
    await resetMouse();
    await hoverUntilMatched(uncheckedTrack, 'unchecked switch track should receive active press');
    await sendMouse({ type: 'down' });
    await settlePointer();
    expect(checkedActive).not.to.equal(getComputedStyle(uncheckedTrack).backgroundColor);
  } finally {
    await resetMouse();
  }
});

it('exposes visible error chrome as aria-invalid', async () => {
  const el = await fixture<LyraSwitch>('<lr-switch error-text="Required by policy">Enable</lr-switch>');
  expect(el.shadowRoot!.querySelector('[part~="base"]')!.getAttribute('aria-invalid')).to.equal('true');
});

it('exposes and paints invalidity as soon as a toggle leaves a required switch off', async () => {
  const el = await fixture<LyraSwitch>('<lr-switch required>Enable</lr-switch>');
  const base = el.shadowRoot!.querySelector<HTMLElement>('[part~="base"]')!;
  const track = el.shadowRoot!.querySelector<HTMLElement>('[part~="track"]')!;
  expect(getComputedStyle(track).outlineStyle).to.equal('none');
  base.click();
  base.click();
  await el.updateComplete;
  expect(base.getAttribute('aria-invalid')).to.equal('true');
  expect(getComputedStyle(track).outlineStyle).to.equal('solid');
});

it('drops aria-invalid while disabled keeps a retained custom error', async () => {
  const el = await fixture<LyraSwitch>('<lr-switch>Enable</lr-switch>');
  const base = el.shadowRoot!.querySelector<HTMLElement>('[part~="base"]')!;
  el.setCustomValidity('Rejected');
  base.click();
  await el.updateComplete;
  expect(base.getAttribute('aria-invalid')).to.equal('true');
  el.disabled = true;
  await el.updateComplete;
  expect(base.getAttribute('aria-invalid')).to.equal('false');
});

it('lets slotted error content replace the error-text copy', async () => {
  const el = await fixture<LyraSwitch>('<lr-switch error-text="Plain copy">Enable<span slot="error">Rich copy</span></lr-switch>');
  await el.updateComplete;
  const error = el.shadowRoot!.querySelector<HTMLElement>('[part="error"]')!;
  expect(error.hidden).to.equal(false);
  expect(error.textContent?.includes('Plain copy')).to.equal(false);
});

it('paints switch track borders and thumb fills with system colors under forced colors', async () => {
  let active = false;
  try {
    await setForcedColors('active');
    active = matchMedia('(forced-colors: active)').matches;
  } catch {
    active = false;
  }
  try {
    if (!active) return;
    const style = '--lr-switch-track-fill: rgb(10, 20, 30); --lr-switch-checked-track-fill: rgb(100, 110, 120); --lr-transition-interactive: none; --lr-transition-fast: 0s;';
    const wrapper = await fixture<HTMLDivElement>(html`<div style="padding: 16px">
      <span id="ButtonText" style="forced-color-adjust: none; background-color: ButtonText; border-color: ButtonText"></span>
      <span id="Highlight" style="forced-color-adjust: none; background-color: Highlight; border-color: Highlight"></span>
      <span id="HighlightText" style="forced-color-adjust: none; background-color: HighlightText"></span>
      <span id="GrayText" style="forced-color-adjust: none; background-color: GrayText; border-color: GrayText"></span>
      <lr-switch id="off" style=${style}>Off</lr-switch>
      <lr-switch id="on" checked style=${style}>On</lr-switch>
      <lr-switch id="disabled-off" disabled style=${style}>Disabled off</lr-switch>
      <lr-switch id="disabled-on" disabled checked style=${style}>Disabled on</lr-switch>
    </div>`);
    const color = (id: string) => getComputedStyle(wrapper.querySelector(`#${id}`)!).backgroundColor;
    const parts = (id: string) => {
      const el = wrapper.querySelector<LyraSwitch>(`#${id}`)!;
      return {
        track: el.shadowRoot!.querySelector<HTMLElement>('[part~="control"]')!,
        thumb: el.shadowRoot!.querySelector<HTMLElement>('[part="thumb"]')!,
      };
    };

    const off = parts('off');
    expect(getComputedStyle(off.track).borderTopStyle).to.equal('solid');
    expect(getComputedStyle(off.track).borderTopColor).to.equal(color('ButtonText'));
    expect(getComputedStyle(off.thumb).backgroundColor).to.equal(color('ButtonText'));

    const on = parts('on');
    expect(getComputedStyle(on.track).borderTopStyle).to.equal('solid');
    expect(getComputedStyle(on.track).borderTopColor).to.equal(color('Highlight'));
    expect(getComputedStyle(on.track).backgroundColor).to.equal(color('Highlight'));
    expect(getComputedStyle(on.thumb).backgroundColor).to.equal(color('HighlightText'));

    await resetMouse();
    await hoverUntilMatched(on.track, 'checked switch track should receive hover under forced colors');
    await settlePointer();
    expect(getComputedStyle(on.track).backgroundColor).to.equal(color('Highlight'));
    await sendMouse({ type: 'down' });
    await settlePointer();
    expect(getComputedStyle(on.track).backgroundColor).to.equal(color('Highlight'));
    await resetMouse();

    for (const id of ['disabled-off', 'disabled-on']) {
      const disabled = parts(id);
      expect(getComputedStyle(disabled.track).borderTopColor).to.equal(color('GrayText'));
      expect(getComputedStyle(disabled.thumb).backgroundColor).to.equal(color('GrayText'));
    }
  } finally {
    await resetMouse();
    await setForcedColors('none');
  }
});
