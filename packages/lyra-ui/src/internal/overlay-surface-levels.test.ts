import { expect, fixture, html } from '@open-wc/testing';
import '../components/lr-dialog.js';
import '../components/lr-sheet.js';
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

for (const tagName of ['lr-dialog', 'lr-sheet'] as const) {
  it(`paints a popup inside ${tagName} on its own surface level`, async () => {
    const wrapper = await fixture<HTMLElement>(html`<div data-lr-theme-scope style="
      --lr-theme-color-surface-container-high: rgb(10, 20, 30);
      --lr-theme-color-surface-container-highest: rgb(40, 50, 60)"></div>`);
    const overlay = document.createElement(tagName);
    overlay.setAttribute('label', 'Settings');
    const select = document.createElement('lr-select');
    select.label = 'Size';
    overlay.append(select);
    wrapper.append(overlay);
    overlay.open = true;
    await overlay.updateComplete;
    await select.updateComplete;
    const panel = overlay.shadowRoot!.querySelector('[part~="panel"]')!;
    const listbox = select.shadowRoot!.querySelector('[part~="listbox"]')!;
    expect([fill(panel), fill(listbox)]).to.deep.equal(['rgb(40, 50, 60)', 'rgb(10, 20, 30)']);
    wrapper.style.setProperty('--lr-overlay-surface', 'rgb(70, 80, 90)');
    expect([fill(panel), fill(listbox)]).to.deep.equal(['rgb(70, 80, 90)', 'rgb(70, 80, 90)']);
    overlay.open = false;
    await overlay.updateComplete;
  });
}
