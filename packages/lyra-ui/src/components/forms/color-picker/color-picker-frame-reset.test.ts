// Form reset discards a rejected text draft; the inline `frame` treatment of `[part="panel"]`.
import { expect, fixture, html, oneEvent } from '@open-wc/testing';
import { focusByKeyboard } from '../../../../test/wtr-focus.js';
import '../../lr-color-picker.js';
import type { LyraColorPicker } from '../../lr-color-picker.js';

const panel = (el: LyraColorPicker): HTMLElement => el.shadowRoot!.querySelector('[part~="panel"]') as HTMLElement;
const field = (el: LyraColorPicker): HTMLInputElement => el.shadowRoot!.querySelector('[part~="input"]') as HTMLInputElement;

describe('lr-color-picker form reset', () => {
  for (const commit of ['change', 'enter'] as const) {
    it(`clears a rejected draft committed by ${commit} when its form resets`, async () => {
      const form = await fixture<HTMLFormElement>(html`<form><lr-color-picker inline name="c" label="Color" value="#ff0000"></lr-color-picker></form>`);
      const el = form.querySelector('lr-color-picker') as LyraColorPicker;
      const input = field(el);
      input.value = 'zzz';
      input.dispatchEvent(new Event('input', { bubbles: true, composed: true }));
      if (commit === 'enter') input.dispatchEvent(new KeyboardEvent('keydown', { key: 'Enter', bubbles: true, cancelable: true }));
      else input.dispatchEvent(new Event('change', { bubbles: true }));
      await el.updateComplete;
      expect(input.hasAttribute('data-rejected')).to.equal(true);
      form.reset();
      await el.updateComplete;
      expect(el.value).to.equal('#ff0000');
      expect(input.value).to.equal('#ff0000');
      expect(input.hasAttribute('data-rejected')).to.equal(false);
      expect(input.getAttribute('aria-invalid')).to.equal('false');
    });
  }

  it('clears an uncommitted draft when its form resets', async () => {
    const form = await fixture<HTMLFormElement>(html`<form><lr-color-picker inline name="c" label="Color" value="#00ff00"></lr-color-picker></form>`);
    const el = form.querySelector('lr-color-picker') as LyraColorPicker;
    const input = field(el);
    input.value = '#123';
    input.dispatchEvent(new Event('input', { bubbles: true, composed: true }));
    form.reset();
    await el.updateComplete;
    expect(input.value).to.equal('#00ff00');
  });
});

describe('lr-color-picker inline frame', () => {
  it('defaults to frame="card" and keeps the filled, bordered, padded inline panel (unset regression)', async () => {
    const el = await fixture<LyraColorPicker>(html`<lr-color-picker inline label="Color"></lr-color-picker>`);
    expect(el.frame).to.equal('card');
    const style = getComputedStyle(panel(el));
    expect(style.borderTopStyle).to.equal('solid');
    expect(style.backgroundColor).not.to.equal('rgba(0, 0, 0, 0)');
    expect(style.paddingTop).not.to.equal('0px');
  });

  it('frame="plain" drops the inline panel fill, border and padding', async () => {
    const el = await fixture<LyraColorPicker>(html`<lr-color-picker inline frame="plain" label="Color"></lr-color-picker>`);
    const style = getComputedStyle(panel(el));
    expect(style.backgroundColor).to.equal('rgba(0, 0, 0, 0)');
    expect(style.borderTopStyle).to.equal('none');
    expect(style.paddingTop).to.equal('0px');
    expect(style.paddingInlineStart).to.equal('0px');
  });

  it('--lr-color-picker-padding sets the panel padding in both frames', async () => {
    for (const frame of ['card', 'plain'] as const) {
      const el = await fixture<LyraColorPicker>(html`<lr-color-picker inline frame=${frame} label="Color" style="--lr-color-picker-padding: 9px"></lr-color-picker>`);
      expect(getComputedStyle(panel(el)).paddingTop, frame).to.equal('9px');
    }
  });

  it('frame="plain" leaves the popup panel framed', async () => {
    const el = await fixture<LyraColorPicker>(html`<lr-color-picker frame="plain" label="Color" open></lr-color-picker>`);
    await el.updateComplete;
    const style = getComputedStyle(panel(el));
    expect(style.borderTopStyle).to.equal('solid');
    expect(style.paddingTop).not.to.equal('0px');
  });

  it('a plain inline picker passes axe', async () => {
    const host = await fixture<HTMLElement>(html`<div><lr-color-picker inline frame="plain" label="Color"></lr-color-picker></div>`);
    await (host.querySelector('lr-color-picker') as LyraColorPicker).updateComplete;
    await expect(host).to.be.accessible();
  });

  it('keeps the keyboard focus ring inside the popup along the top of the grid', async () => {
    const el = await fixture<LyraColorPicker>(html`<lr-color-picker label="Accent" value="#4f8ff7"></lr-color-picker>`);
    await focusByKeyboard(el.shadowRoot!.querySelector<HTMLElement>('[part~="trigger"]')!);
    const shown = oneEvent(el, 'lr-after-show');
    el.show();
    await shown;
    const handle = el.shadowRoot!.querySelector<HTMLElement>('[part~="grid-handle"]')!;
    const popup = panel(el);
    for (const color of ['#4f8ff7', '#ffffff', '#ff0000']) {
      el.value = color;
      await el.updateComplete;
      const style = getComputedStyle(handle);
      expect(handle.matches(':focus-visible'), color).to.equal(true);
      expect(parseFloat(style.outlineWidth)).to.be.greaterThan(0);
      const out = parseFloat(style.outlineOffset) + parseFloat(style.outlineWidth);
      const box = handle.getBoundingClientRect();
      const clip = popup.getBoundingClientRect();
      expect(box.top - out, color).to.be.at.least(clip.top + popup.clientTop);
      expect(box.left - out, color).to.be.at.least(clip.left + popup.clientLeft);
      expect(box.right + out, color).to.be.at.most(clip.left + popup.clientLeft + popup.clientWidth);
    }
  });

  it('keeps the keyboard focus ring of the slider handles inside the popup at both ends', async () => {
    const el = await fixture<LyraColorPicker>(html`<lr-color-picker label="Accent" opacity value="#ff0000"></lr-color-picker>`);
    await focusByKeyboard(el.shadowRoot!.querySelector<HTMLElement>('[part~="trigger"]')!);
    const shown = oneEvent(el, 'lr-after-show');
    el.show();
    await shown;
    const clip = panel(el);
    for (const name of ['hue-slider-handle', 'opacity-slider-handle']) {
      const handle = el.shadowRoot!.querySelector<HTMLElement>(`[part~="${name}"]`)!;
      await focusByKeyboard(handle);
      for (const key of ['Home', 'End']) {
        handle.dispatchEvent(new KeyboardEvent('keydown', { key, bubbles: true, composed: true }));
        await el.updateComplete;
        const style = getComputedStyle(handle);
        expect(parseFloat(style.outlineWidth), name).to.be.greaterThan(0);
        const out = parseFloat(style.outlineOffset) + parseFloat(style.outlineWidth);
        const box = handle.getBoundingClientRect();
        const left = clip.getBoundingClientRect().left + clip.clientLeft;
        expect(box.left - out, `${name} ${key}`).to.be.at.least(left - 0.1);
        expect(box.right + out, `${name} ${key}`).to.be.at.most(left + clip.clientWidth + 0.1);
      }
    }
  });

  it('fills the panel inner width with the saturation/brightness grid in open and inline modes and outlines handles', async () => {
    for (const [label, template] of [
      ['open popup LTR', html`<lr-color-picker label="Accent" value="#4f8ff7" open></lr-color-picker>`],
      ['open popup RTL', html`<div dir="rtl"><lr-color-picker label="Accent" value="#4f8ff7" open></lr-color-picker></div>`],
      [
        'inline with long hint and custom grid width',
        html`<lr-color-picker
          inline
          value="#4f8ff7"
          label="Inline accent colour"
          hint="Uses the upstream geometry aliases and a long hint that exceeds the grid width."
          style="--grid-width: 20rem;"
        ></lr-color-picker>`,
      ],
    ] as const) {
      const root = await fixture<HTMLElement>(template);
      const el = (root.localName === 'lr-color-picker' ? root : root.querySelector('lr-color-picker')) as LyraColorPicker;
      await el.updateComplete;
      const panelEl = panel(el);
      const gridEl = el.shadowRoot!.querySelector<HTMLElement>('[part~="grid"]')!;
      const panelStyle = getComputedStyle(panelEl);
      const innerWidth =
        panelEl.clientWidth -
        parseFloat(panelStyle.paddingInlineStart) -
        parseFloat(panelStyle.paddingInlineEnd);
      expect(gridEl.getBoundingClientRect().width, label).to.be.closeTo(innerWidth, 1);

      const handle = el.shadowRoot!.querySelector<HTMLElement>('[part~="grid-handle"]')!;
      expect(getComputedStyle(handle).boxShadow, `${label} handle ring`).to.include('0px 0px 0px 1px');
    }
  });
});
