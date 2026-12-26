import { expect, fixture, html } from '@open-wc/testing';
import { expectLocaleFallback } from '../../../../test/expected-locale-fallbacks.js';
import { renderedTemplateWhitespace } from '../../../../test/rendered-whitespace.js';
import { enterForcedColors, setForcedColors, setReducedMotion } from '../../../../test/wtr-media.js';
import type { LyraEditable } from './editable.class.js';
import '../../lr-editable.js';

describe('<lr-editable> accessibility, layout, and lifecycle', () => {
  it('is accessible across preview, editing, multiline, controls, readonly, disabled, and error states', async () => {
    const empty = await fixture<LyraEditable>(html`<lr-editable></lr-editable>`);
    await expect(empty).to.be.accessible();

    const labelled = await fixture<LyraEditable>(html`
      <lr-editable
        label="Document title"
        hint="Visible to team members."
        error-text="Title must be unique."
        value="Architecture notes"
        required
        with-controls
      ></lr-editable>
    `);
    await expect(labelled).to.be.accessible();

    labelled.edit();
    await labelled.updateComplete;
    await expect(labelled).to.be.accessible();

    labelled.multiline = true;
    await labelled.updateComplete;
    await expect(labelled).to.be.accessible();

    const emptyLabelled = await fixture<LyraEditable>(html`
      <lr-editable label="Untitled field"></lr-editable>
    `);
    const emptyGroup = emptyLabelled.shadowRoot!.querySelector<HTMLElement>('[part="base"]')!;
    expect(emptyGroup.getAttribute('role')).to.equal('group');
    expect(emptyGroup.getAttribute('aria-labelledby')).to.equal('editable-label');
    await expect(emptyLabelled).to.be.accessible();

    const readonlyEl = await fixture<LyraEditable>(html`
      <lr-editable label="Locked title" value="Immutable" readonly></lr-editable>
    `);
    await expect(readonlyEl).to.be.accessible();

    const disabledEl = await fixture<LyraEditable>(html`
      <lr-editable label="Disabled title" value="Inactive" disabled with-controls></lr-editable>
    `);
    await expect(disabledEl).to.be.accessible();
  });

  it('forwards host aria-label, aria-describedby, external <label>, and custom preview/icon slots', async () => {
    const wrapper = await fixture<HTMLDivElement>(html`
      <div>
        <label for="ext-editable">External field name</label>
        <p id="ext-desc">External help text</p>
        <lr-editable
          id="ext-editable"
          aria-describedby="ext-desc"
          value="Value"
          with-controls
        >
          <span slot="preview"><strong>Custom preview</strong></span>
          <span slot="edit-icon" aria-hidden="true">E</span>
          <span slot="submit-icon" aria-hidden="true">S</span>
          <span slot="cancel-icon" aria-hidden="true">C</span>
        </lr-editable>
      </div>
    `);
    const el = wrapper.querySelector<LyraEditable>('lr-editable')!;
    const extLabel = wrapper.querySelector<HTMLLabelElement>('label')!;
    await el.updateComplete;

    const base = el.shadowRoot!.querySelector<HTMLElement>('[part="base"]')!;
    const preview = el.shadowRoot!.querySelector<HTMLElement>('[part="preview"]')!;
    expect(base.getAttribute('aria-label')).to.equal('External field name');
    expect(preview.getAttribute('aria-describedby') !== null).to.equal(true);
    await expect(wrapper).to.be.accessible();

    // Clicking external label focuses the control.
    extLabel.click();
    await Promise.resolve();
    expect(el.shadowRoot!.activeElement === preview).to.equal(true);

    // Entering edit mode moves the external label directly onto the native input.
    el.edit();
    await el.updateComplete;
    const input = el.shadowRoot!.querySelector<HTMLInputElement>('[part="input"]')!;
    expect(input.getAttribute('aria-label')).to.equal('External field name');
    await expect(wrapper).to.be.accessible();

    // Explicit host aria-label wins over internal label/placeholder, and empty string is preserved.
    const explicit = await fixture<LyraEditable>(html`
      <lr-editable label="Ignored" aria-label="Explicit host name" value="Val"></lr-editable>
    `);
    expect(explicit.shadowRoot!.querySelector('[part="base"]')!.getAttribute('aria-label')).to.equal('Explicit host name');
    await expect(explicit).to.be.accessible();
    explicit.edit();
    await explicit.updateComplete;
    expect(explicit.shadowRoot!.querySelector('[part="input"]')!.getAttribute('aria-label')).to.equal('Explicit host name');

    explicit.setAttribute('aria-label', '');
    await explicit.updateComplete;
    expect(explicit.shadowRoot!.querySelector('[part="input"]')!.getAttribute('aria-label')).to.equal('');
  });

  it('renders zero template whitespace inside multiline white-space-preserving preview', async () => {
    const el = await fixture<LyraEditable>(html`
      <lr-editable multiline value="First line\nSecond line"></lr-editable>
    `);
    expect(renderedTemplateWhitespace(el)).to.deep.equal([]);
  });

  it('supports RTL layout and avoids horizontal overflow at 320px width', async () => {
    expectLocaleFallback('ar', ['fieldRequired', 'inputLabel', 'edit', 'confirm', 'cancel']);
    const container = await fixture<HTMLDivElement>(html`
      <div dir="rtl" lang="ar" style="inline-size: 320px; box-sizing: border-box;">
        <lr-editable
          dir="rtl"
          label="عنوان المشروع الطويل جداً لاختبار الالتفاف"
          hint="انقر للتعديل المباشر داخل مساحة ضيقة"
          error-text="يرجى تصحيح هذا العنوان قبل الحفظ"
          value="SupercalifragilisticexpialidociousUnbrokenTokenForNarrowContainerOverflowCheck1234567890"
          with-controls
          required
        ></lr-editable>
      </div>
    `);
    const el = container.querySelector<LyraEditable>('lr-editable')!;
    await el.updateComplete;

    const preview = el.shadowRoot!.querySelector<HTMLElement>('[part="preview"]')!;
    expect(getComputedStyle(preview).direction).to.equal('rtl');
    expect(el.scrollWidth <= container.clientWidth + 1).to.equal(true);

    // Edit mode also fits within 320px without horizontal overflow and honors dir="rtl".
    el.edit();
    await el.updateComplete;
    const input = el.shadowRoot!.querySelector<HTMLInputElement>('[part="input"]')!;
    expect(getComputedStyle(input).direction).to.equal('rtl');
    expect(el.scrollWidth <= container.clientWidth + 1).to.equal(true);
    await expect(container).to.be.accessible();
  });

  it('disables transitions under both prefers-reduced-motion: reduce and data-lr-motion="reduce"', async () => {
    const el = await fixture<LyraEditable>(html`
      <lr-editable value="Motion test" with-controls></lr-editable>
    `);
    const preview = el.shadowRoot!.querySelector<HTMLElement>('[part="preview"]')!;

    el.setAttribute('data-lr-motion', 'reduce');
    await el.updateComplete;
    expect(getComputedStyle(preview).transitionProperty).to.equal('none');

    el.removeAttribute('data-lr-motion');
    await setReducedMotion('reduce');
    try {
      await el.updateComplete;
      expect(getComputedStyle(preview).transitionProperty).to.equal('none');
    } finally {
      await setReducedMotion('no-preference');
    }
  });

  it('keeps forced-colors cues legible when forced-colors: active is emulated', async () => {
    const active = await enterForcedColors();
    if (!active) return;
    try {
      const el = await fixture<LyraEditable>(html`
        <lr-editable label="High contrast" value="Editable text" with-controls></lr-editable>
      `);
      const preview = el.shadowRoot!.querySelector<HTMLElement>('[part="preview"]')!;
      const editBtn = el.shadowRoot!.querySelector<HTMLElement>('[part="edit-button"]')!;
      expect(preview.getBoundingClientRect().height).to.be.at.least(36);
      expect(editBtn.getBoundingClientRect().width).to.be.at.least(36);
      expect(editBtn.getBoundingClientRect().height).to.be.at.least(36);
      await expect(el).to.be.accessible();
    } finally {
      await setForcedColors('none');
    }
  });

  it('handles disconnect, reconnect, and cross-document adoption cleanly', async () => {
    const el = await fixture<LyraEditable>(html`
      <lr-editable value="Portable" submit-mode="none" with-controls></lr-editable>
    `);
    el.edit();
    await el.updateComplete;
    expect(el.editing).to.equal(true);

    const parent = el.parentElement!;
    el.remove();
    parent.appendChild(el);
    await el.updateComplete;
    expect(el.editing).to.equal(true);

    const iframe = document.createElement('iframe');
    document.body.appendChild(iframe);
    try {
      const frameDoc = iframe.contentDocument!;
      frameDoc.body.appendChild(frameDoc.adoptNode(el));
      await el.updateComplete;
      expect(el.ownerDocument === frameDoc).to.equal(true);
      expect(el.value).to.equal('Portable');
      expect(el.editing).to.equal(true);
    } finally {
      iframe.remove();
    }
  });
});
