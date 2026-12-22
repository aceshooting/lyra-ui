import { expect, fixture, html } from '@open-wc/testing';
import '../../lr-color-picker.js';
import type { LyraColorPicker } from './color-picker.class.js';

describe('lr-color-picker unparseable swatches, inline descriptions, and top-layer escape', () => {
  it('disables unparseable swatches and skips them during keyboard radiogroup navigation and initial tabbing', async () => {
    const el = await fixture<LyraColorPicker>(html`
      <lr-color-picker
        inline
        value="#ff0000"
        swatches="#ff0000;not-a-color;#0000ff"
      ></lr-color-picker>
    `);
    await el.updateComplete;

    const swatches = Array.from(el.shadowRoot!.querySelectorAll<HTMLButtonElement>('[part~="swatch"]'));
    expect(swatches).to.have.lengthOf(3);
    expect(swatches[0]!.disabled).to.equal(false);
    expect(swatches[1]!.disabled).to.equal(true);
    expect(swatches[2]!.disabled).to.equal(false);

    swatches[0]!.focus();
    swatches[0]!.dispatchEvent(new KeyboardEvent('keydown', { key: 'ArrowRight', bubbles: true, composed: true }));
    await el.updateComplete;

    expect(el.value).to.equal('#0000ff');
    expect(el.shadowRoot!.activeElement?.getAttribute('data-index')).to.equal('2');

    // When index 0 is unparseable and no swatch matches current color, the tab stop skips index 0.
    const leadingInvalid = await fixture<LyraColorPicker>(html`
      <lr-color-picker
        inline
        value="#123456"
        swatches="definitely-not-a-color;#00ff00"
      ></lr-color-picker>
    `);
    await leadingInvalid.updateComplete;
    const buttons = Array.from(leadingInvalid.shadowRoot!.querySelectorAll<HTMLButtonElement>('[part~="swatch"]'));
    expect(buttons[0]!.disabled).to.equal(true);
    expect(buttons[0]!.getAttribute('tabindex')).to.equal('-1');
    expect(buttons[1]!.disabled).to.equal(false);
    expect(buttons[1]!.getAttribute('tabindex')).to.equal('0');
  });

  it('forwards host aria-describedby to the panel in inline mode and switches cleanly back to trigger', async () => {
    const wrapper = await fixture<HTMLDivElement>(html`
      <div>
        <p id="brand-help">Use approved brand colors only.</p>
        <lr-color-picker inline label="Accent" aria-describedby="brand-help"></lr-color-picker>
      </div>
    `);
    const el = wrapper.querySelector('lr-color-picker') as LyraColorPicker;
    await el.updateComplete;

    const panel = el.shadowRoot!.querySelector<HTMLElement>('[part~="panel"]')!;
    const described = panel.getAttribute('aria-describedby') ?? '';
    const describedElements = (panel as HTMLElement & { ariaDescribedByElements?: Element[] | null }).ariaDescribedByElements;
    const hasHelpViaElements = Array.isArray(describedElements)
      && describedElements.some((node) => node.textContent?.includes('approved brand colors'));
    const hasHelpViaIds = described.split(/\s+/).some((id) => {
      const target = el.shadowRoot!.getElementById(id);
      return Boolean(target?.textContent?.includes('approved brand colors'));
    });
    expect(hasHelpViaElements || hasHelpViaIds).to.equal(true);

    // Switching back to popup mode re-attaches external description onto the trigger.
    el.inline = false;
    await el.updateComplete;
    const trigger = el.shadowRoot!.querySelector<HTMLElement>('[part~="trigger"]')!;
    const triggerDescribed = trigger.getAttribute('aria-describedby') ?? '';
    const triggerElements = (trigger as HTMLElement & { ariaDescribedByElements?: Element[] | null }).ariaDescribedByElements;
    const triggerHasViaElements = Array.isArray(triggerElements)
      && triggerElements.some((node) => node.textContent?.includes('approved brand colors'));
    const triggerHasViaIds = triggerDescribed.split(/\s+/).some((id) => {
      const target = el.shadowRoot!.getElementById(id);
      return Boolean(target?.textContent?.includes('approved brand colors'));
    });
    expect(triggerHasViaElements || triggerHasViaIds).to.equal(true);
  });

  it('promotes the popup panel into the top layer when top-layer is set inside a transformed clipping container', async () => {
    const container = await fixture<HTMLDivElement>(html`
      <div style="transform: translateZ(0); overflow: hidden; height: 48px;">
        <lr-color-picker label="Theme" top-layer></lr-color-picker>
      </div>
    `);
    const el = container.querySelector('lr-color-picker') as LyraColorPicker;
    await el.updateComplete;

    const shown = new Promise<void>((resolve) => el.addEventListener('lr-after-show', () => resolve(), { once: true }));
    el.show();
    await shown;
    await el.updateComplete;

    const panel = el.shadowRoot!.querySelector<HTMLElement>('[part~="panel"]')!;
    if ('showPopover' in HTMLElement.prototype) {
      expect(panel.matches(':popover-open')).to.equal(true);
    }
    expect(panel.hidden).to.equal(false);

    el.hide();
    await el.updateComplete;
  });
});
