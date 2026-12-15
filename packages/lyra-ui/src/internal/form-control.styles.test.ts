import { fixture, expect, html } from '@open-wc/testing';
import '../components/lr-input.js';
import '../components/lr-number-input.js';
import '../components/lr-time-input.js';
import '../components/lr-color-picker.js';
import '../components/lr-radio-group.js';
import '../components/lr-select.js';
import '../components/lr-option.js';
import '../components/lr-code-editor.js';
import '../components/lr-emoji-picker.js';
import '../components/lr-otp-input.js';
import '../components/lr-checkbox-group.js';
import '../components/lr-token-input.js';
import '../components/lr-checkbox.js';
import '../components/lr-slider.js';
import '../components/lr-signature-pad.js';
import '../components/lr-file-input.js';
import '../components/lr-tool-param-form.js';
import '../components/lr-known-date.js';

// The required marker is one shared sheet (form-control.styles.ts) consumed by every labelled
// control, so it is asserted once, here, against the rendered ::after box -- never against
// stylesheet text, which stays green for a rule that silently matches nothing.
const markerFor = (host: Element, selector: string) =>
  getComputedStyle(host.shadowRoot!.querySelector(selector) as Element, '::after');

describe('the shared required marker', () => {
  it('renders on a standard labelled control', async () => {
    const el = await fixture(html`<lr-input label="Name" required></lr-input>`);
    expect(markerFor(el, '[part="form-control-label"]').content).to.contain('*');
  });

  it('renders nothing at all without `required`', async () => {
    const el = await fixture(html`<lr-input label="Name"></lr-input>`);
    expect(markerFor(el, '[part="form-control-label"]').content).to.not.contain('*');
  });

  it('renders on lr-file-input, which shipped no marker of any kind before', async () => {
    const el = await fixture(html`<lr-file-input label="Docs" required></lr-file-input>`);
    expect(markerFor(el, '[part~="form-control-label"]').content).to.contain('*');
  });

  it('renders on lr-known-date, which attaches it to the legend box', async () => {
    const el = await fixture(html`<lr-known-date label="Birth date" required></lr-known-date>`);
    expect(markerFor(el, '[part="legend"]').content).to.contain('*');
  });

  it('renders per required FIELD in lr-tool-param-form, which has no host-level `required`', async () => {
    const el = (await fixture(html`<lr-tool-param-form></lr-tool-param-form>`)) as HTMLElement & {
      schema: unknown;
      updateComplete: Promise<unknown>;
    };
    el.schema = { type: 'object', properties: { title: { type: 'string' } }, required: ['title'] };
    await el.updateComplete;
    const label = el.shadowRoot!.querySelector('[part="field"][data-required] [part="label"]');
    expect(label, 'the required field renders').to.exist;
    expect(getComputedStyle(label as Element, '::after').content).to.contain('*');
  });

  // lr-checkbox-group and lr-token-input still render an older hand-rolled glyph as a literal
  // <span> in their label template. Their stylesheets suppress it alongside adopting this sheet, so
  // the field must show exactly one marker, not two.
  for (const [tag, render] of [
    ['lr-checkbox-group', () => html`<lr-checkbox-group label="Pick" required></lr-checkbox-group>`],
    ['lr-token-input', () => html`<lr-token-input label="Tags" required></lr-token-input>`],
  ] as const) {
    it(`renders exactly one marker on ${tag}`, async () => {
      const el = await fixture(render());
      const label = el.shadowRoot!.querySelector('[part="form-control-label"]') as HTMLElement;
      expect(getComputedStyle(label, '::after').content).to.contain('*');
      const legacyGlyph = label.querySelector('span[aria-hidden="true"]');
      const legacyVisible =
        legacyGlyph !== null && getComputedStyle(legacyGlyph).display !== 'none';
      expect(legacyVisible, 'the older template glyph must not double up').to.be.false;
    });
  }

  it('lets a consumer replace the glyph and retune its colour independently of --lr-color-danger', async () => {
    const el = await fixture(html`
      <lr-input
        label="Name"
        required
        style="--lr-form-control-required-content:' (required)';--lr-form-control-required-color:rgb(0, 128, 0)"
      ></lr-input>
    `);
    const marker = markerFor(el, '[part="form-control-label"]');
    expect(marker.content).to.contain('required');
    expect(marker.color).to.equal('rgb(0, 128, 0)');
  });

  it('lets a consumer suppress the marker entirely', async () => {
    const el = await fixture(html`
      <lr-input label="Name" required style="--lr-form-control-required-content:''"></lr-input>
    `);
    expect(markerFor(el, '[part="form-control-label"]').content).to.not.contain('*');
  });

  it('offsets the marker when asked, without moving it by default', async () => {
    const plain = await fixture(html`<lr-input label="Name" required></lr-input>`);
    const offset = await fixture(html`
      <lr-input label="Name" required style="--lr-form-control-required-offset:1rem"></lr-input>
    `);
    // `rem` resolves against the root font size, which the harness does not pin -- read it live
    // rather than assuming the 16px default.
    const rootFontSize = parseFloat(getComputedStyle(document.documentElement).fontSize);
    expect(markerFor(plain, '[part="form-control-label"]').marginInlineStart).to.equal('0px');
    expect(
      parseFloat(markerFor(offset, '[part="form-control-label"]').marginInlineStart),
    ).to.be.closeTo(rootFontSize, 0.5);
  });
});

describe('field and group label typography', () => {
  it('preserves field and group defaults at every size and accepts ancestor overrides', async () => {
    const wrapper = await fixture<HTMLElement>(html`
      <div>
        <lr-input label="Name"></lr-input>
        <lr-checkbox-group label="Topics"></lr-checkbox-group>
        <lr-radio-group label="Priority"></lr-radio-group>
        <lr-select label="Country"></lr-select>
        <lr-number-input label="Count"></lr-number-input>
        <lr-code-editor label="Code"></lr-code-editor>
        <lr-otp-input label="Passcode"></lr-otp-input>
        <lr-time-input label="Time"></lr-time-input>
        <lr-color-picker label="Color"></lr-color-picker>
      </div>
    `);
    const controls = [...wrapper.children];
    const labels = controls.map(control => control.shadowRoot!.querySelector('[part~="form-control-label"]')!);
    const fontSizes: string[] = [];
    for (const size of ['2xs', 'xs', 's', 'm', 'l', 'xl']) {
      for (const control of controls) control.setAttribute('size', size);
      const sizes = labels.map(label => getComputedStyle(label).fontSize);
      expect(sizes[1], size).to.equal(sizes[2]);
      fontSizes.push(sizes[1]!);
      for (const index of [0, 3, 4, 6, 7, 8]) {
        controls[index]!.setAttribute('style', '--lr-font-size-md-sm: 13px');
        expect(getComputedStyle(labels[index]!).fontSize, controls[index]!.localName).to.equal('13px');
      }
      expect(sizes[5]).to.equal(getComputedStyle(labels[5]!.parentElement!).fontSize);
    }
    expect(fontSizes[0]).not.to.equal(fontSizes.at(-1));
    expect(getComputedStyle(labels[8]!).fontWeight).to.equal(getComputedStyle(labels[8]!.parentElement!).fontWeight);
    wrapper.style.cssText = '--lr-form-control-label-font-size: 19px; --lr-form-control-label-font-weight: 800; --lr-form-control-label-color: rgb(11, 22, 33)';
    for (const label of labels) {
      const style = getComputedStyle(label);
      expect(style.fontSize).to.equal('19px');
      expect(style.fontWeight).to.equal('800');
      expect(style.color).to.equal('rgb(11, 22, 33)');
    }
  });
});

describe('the shared supporting text', () => {
  it('lets a long unbroken hint wrap inside a narrow control instead of overflowing it', async () => {
    const el = await fixture<HTMLElement>(
      html`<div style="inline-size: 120px"><lr-input label="Name" hint="aaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaa"></lr-input></div>`,
    );
    const hint = (el.querySelector('lr-input') as Element).shadowRoot!.querySelector('[part~="hint"]') as HTMLElement;
    expect(hint.getBoundingClientRect().width <= 120).to.equal(true);
    expect(getComputedStyle(hint).overflowWrap).to.equal('anywhere');
  });

  it('paints the hint and error tone of every adopting control exactly like the text field', async () => {
    const host = await fixture<HTMLElement>(html`<div>
      <lr-input hint="Hint" error-text="Error"></lr-input>
      <lr-color-picker hint="Hint" error-text="Error"></lr-color-picker>
      <lr-radio-group hint="Hint" error-text="Error"></lr-radio-group>
      <lr-checkbox-group hint="Hint" error-text="Error"></lr-checkbox-group>
      <lr-token-input hint="Hint" error-text="Error"></lr-token-input>
      <lr-emoji-picker hint="Hint" error-text="Error"></lr-emoji-picker>
      <lr-checkbox hint="Hint" error-text="Error"></lr-checkbox>
      <lr-slider hint="Hint" error-text="Error"></lr-slider>
      <lr-signature-pad hint="Hint" error-text="Error"></lr-signature-pad>
    </div>`);
    const tone = (el: Element, part: string) => {
      const style = getComputedStyle(el.shadowRoot!.querySelector(`[part~="${part}"]`)!);
      return [style.color, style.fontSize];
    };
    const [reference] = Array.from(host.children);
    const referenceHint = tone(reference!, 'hint');
    const referenceError = tone(reference!, 'error');
    expect(referenceHint[0]).not.to.equal(referenceError[0]);
    for (const control of Array.from(host.children).slice(1)) {
      expect(tone(control, 'hint'), `${control.localName} hint`).to.deep.equal(referenceHint);
      expect(tone(control, 'error'), `${control.localName} error`).to.deep.equal(referenceError);
    }
  });
});

describe('shared listbox option sizing', () => {
  it('honors the coarse-pointer option min-height floor on default, m, and medium sizes', async () => {
    for (const size of ['', 'm', 'medium'] as const) {
      const el = await fixture<HTMLElement & { updateComplete: Promise<unknown> }>(html`
        <lr-select label="Fruit" open size=${size || 'm'}>
          <lr-option value="apple">Apple</lr-option>
        </lr-select>
      `);
      if (size === '') el.removeAttribute('size');
      await el.updateComplete;
      const option = el.shadowRoot!.querySelector<HTMLElement>('[part="option"]')!;
      expect(option, `${size || 'default'} renders an option`).to.exist;

      el.style.setProperty('--_lr-sized-option-min-height', '44px');
      expect(getComputedStyle(option).minBlockSize, `${size || 'default'} honors touch floor`).to.equal('44px');
      expect(option.getBoundingClientRect().height, `${size || 'default'} rendered height`).to.be.at.least(44);

      el.style.setProperty('--lr-select-option-min-block-size', '52px');
      expect(getComputedStyle(option).minBlockSize, `${size || 'default'} public override wins`).to.equal('52px');
    }
  });
});
