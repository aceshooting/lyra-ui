import { expect, fixture, html } from '@open-wc/testing';
import '../../lr-textarea.js';
import type { LyraTextarea } from '../../lr-textarea.js';

describe('lr-textarea length messages, reflected attrs, input-dir, and hint-display', () => {
  it('emits localized inputTooShort and inputTooLong validation messages and honors strings overrides', async () => {
    const el = await fixture<LyraTextarea>(html`
      <lr-textarea label="Bio" minlength="5" maxlength="10"></lr-textarea>
    `);
    el.value = 'abc';
    await el.updateComplete;
    expect(el.validity.tooShort).to.equal(true);
    expect(el.validationMessage).to.equal('Minimum length: 5.');

    el.value = '12345678901';
    await el.updateComplete;
    expect(el.validity.tooLong).to.equal(true);
    expect(el.validationMessage).to.equal('Maximum length: 10.');

    el.strings = {
      inputTooShort: 'Au moins {min} caractères.',
      inputTooLong: 'Au plus {max} caractères.',
    };
    el.value = '123456789012';
    await el.updateComplete;
    expect(el.validationMessage).to.equal('Au plus 10 caractères.');
    el.value = 'ab';
    await el.updateComplete;
    expect(el.validationMessage).to.equal('Au moins 5 caractères.');
  });

  it('restores defaults on removal and normalizes invalid reflected closed-set attributes', async () => {
    const el = await fixture<LyraTextarea>(html`
      <lr-textarea
        label="Notes"
        resize="bogus"
        size="bogus"
        appearance="bogus"
        label-display="bogus"
        label-placement="bogus"
        hint-display="bogus"
        input-dir="bogus"
      ></lr-textarea>
    `);
    await el.updateComplete;
    expect(el.resize).to.equal('vertical');
    expect(el.getAttribute('resize')).to.equal('vertical');
    expect(el.size).to.equal('m');
    expect(el.getAttribute('size')).to.equal('m');
    expect(el.appearance).to.equal('outlined');
    expect(el.getAttribute('appearance')).to.equal('outlined');
    expect(el.labelDisplay).to.equal('visible');
    expect(el.getAttribute('label-display')).to.equal('visible');
    expect(el.labelPlacement).to.equal('top');
    expect(el.getAttribute('label-placement')).to.equal('top');
    expect(el.hintDisplay).to.equal('visible');
    expect(el.getAttribute('hint-display')).to.not.equal('bogus');
    expect(el.inputDir).to.equal(undefined);
    expect(el.hasAttribute('input-dir')).to.equal(false);

    el.resize = 'none';
    el.size = 'l';
    el.appearance = 'filled';
    el.labelDisplay = 'hidden';
    el.labelPlacement = 'start';
    el.hintDisplay = 'hidden';
    await el.updateComplete;
    el.removeAttribute('resize');
    el.removeAttribute('size');
    el.removeAttribute('appearance');
    el.removeAttribute('label-display');
    el.removeAttribute('label-placement');
    el.removeAttribute('hint-display');
    await el.updateComplete;
    expect(el.resize).to.equal('vertical');
    expect(el.size).to.equal('m');
    expect(el.appearance).to.equal('outlined');
    expect(el.labelDisplay).to.equal('visible');
    expect(el.labelPlacement).to.equal('top');
    expect(el.hintDisplay).to.equal('visible');
  });

  it('supports input-dir modes while preserving unset default direction behavior', async () => {
    const unset = await fixture<LyraTextarea>(html`<lr-textarea label="Default"></lr-textarea>`);
    await unset.updateComplete;
    expect(unset.input!.hasAttribute('dir')).to.equal(false);
    unset.value = 'hello';
    await unset.updateComplete;
    expect(unset.input!.getAttribute('dir')).to.equal('auto');

    const ltr = await fixture<LyraTextarea>(
      html`<lr-textarea dir="rtl" input-dir="ltr" label="Code" value="const x = 1;"></lr-textarea>`,
    );
    await ltr.updateComplete;
    expect(ltr.input!.getAttribute('dir')).to.equal('ltr');
    expect(getComputedStyle(ltr.input!).direction).to.equal('ltr');

    const rtl = await fixture<LyraTextarea>(
      html`<lr-textarea dir="ltr" input-dir="rtl" label="Arabic" value="مرحبا"></lr-textarea>`,
    );
    await rtl.updateComplete;
    expect(rtl.input!.getAttribute('dir')).to.equal('rtl');
    expect(getComputedStyle(rtl.input!).direction).to.equal('rtl');

    const autoDir = await fixture<LyraTextarea>(
      html`<lr-textarea dir="rtl" input-dir="auto" label="Auto" value="Hello world"></lr-textarea>`,
    );
    await autoDir.updateComplete;
    expect(autoDir.input!.getAttribute('dir')).to.equal('auto');
    expect(getComputedStyle(autoDir.input!).direction).to.equal('ltr');

    const plaintext = await fixture<LyraTextarea>(
      html`<lr-textarea input-dir="plaintext" label="Mixed" value="Hello\nمرحبا"></lr-textarea>`,
    );
    await plaintext.updateComplete;
    expect(plaintext.input!.hasAttribute('dir')).to.equal(false);
    expect(getComputedStyle(plaintext.input!).unicodeBidi).to.equal('plaintext');
  });

  it('visually hides hint text under hint-display="hidden" while keeping aria-describedby wired', async () => {
    const el = await fixture<LyraTextarea>(html`
      <lr-textarea label="Bio" hint="Keep it short" hint-display="hidden"></lr-textarea>
    `);
    await el.updateComplete;
    const hint = el.shadowRoot!.querySelector<HTMLElement>('[part~="hint"]')!;
    expect(hint.hidden).to.equal(false);
    expect(el.input!.getAttribute('aria-describedby')).to.include(hint.id);
    const rect = hint.getBoundingClientRect();
    expect(rect.width).to.be.at.most(2);
    expect(rect.height).to.be.at.most(2);

    el.hintDisplay = 'visible';
    await el.updateComplete;
    expect(hint.getBoundingClientRect().width).to.be.greaterThan(10);
  });
});
