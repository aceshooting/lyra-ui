import { expect, fixture, html } from '@open-wc/testing';
import '../components/lr-dialog.js';
import '../components/lr-sheet.js';
import '../components/lr-tour.js';
import '../components/lr-command-palette.js';
import '../components/lr-select.js';
import '../components/lr-option.js';

/** The painted level without the translucency of the glass treatment. */
const fill = (element: Element): string => {
  const probe = document.createElement('i');
  probe.style.backgroundColor = 'var(--_lr-glass-surface-fill)';
  element.append(probe);
  const color = getComputedStyle(probe).backgroundColor;
  probe.remove();
  return color;
};

const panelParts = { 'lr-dialog': 'panel', 'lr-sheet': 'panel', 'lr-tour': 'popover', 'lr-command-palette': 'dialog' } as const;

for (const tagName of Object.keys(panelParts) as (keyof typeof panelParts)[]) {
  it(`paints a popup inside ${tagName} on its own surface level`, async () => {
    const wrapper = await fixture<HTMLElement>(html`<div data-lr-theme-scope style="
      --lr-theme-color-surface-container-high: rgb(10, 20, 30);
      --lr-theme-color-surface-container-highest: rgb(40, 50, 60)"></div>`);
    const overlay = document.createElement(tagName);
    const select = document.createElement('lr-select');
    select.label = 'Size';
    if (overlay.localName === 'lr-tour') Object.assign(overlay, { steps: [{ stepId: 'size', target: wrapper, heading: 'Size' }] });
    else if (overlay.localName !== 'lr-command-palette') overlay.setAttribute('label', 'Settings');
    overlay.append(select);
    wrapper.append(overlay);
    overlay.open = true;
    await overlay.updateComplete;
    const panel = overlay.shadowRoot!.querySelector(`[part~="${panelParts[tagName]}"]`)!;
    // The palette has no slot, so the popup is put where its own content is.
    if (tagName === 'lr-command-palette') panel.append(select);
    await select.updateComplete;
    const listbox = select.shadowRoot!.querySelector('[part~="listbox"]')!;
    expect([fill(panel), fill(listbox)]).to.deep.equal(['rgb(40, 50, 60)', 'rgb(10, 20, 30)']);
    wrapper.style.setProperty('--lr-overlay-surface', 'rgb(70, 80, 90)');
    expect([fill(panel), fill(listbox)]).to.deep.equal(['rgb(70, 80, 90)', 'rgb(70, 80, 90)']);
    overlay.open = false;
    await overlay.updateComplete;
  });
}
