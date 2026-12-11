import { expect, fixture, html, waitUntil } from '@open-wc/testing';
import '../../lr-style-panel.js';
import '../../lr-popover.js';
import '../../lr-icon-button.js';
import type { LyraStylePanel } from './style-panel.class.js';
import type { LyraPopover } from '../../overlays/overlay/popover.class.js';

const AXES = 'mode look surface density';
type ControlName = 'mode' | 'look' | 'surface' | 'density' | 'reset';

/** Mounts a launcher whose trigger sits at the inline end, so the dialog opens across the page. */
async function openDesign(style: string, actions = html``): Promise<{ panel: LyraStylePanel; dialog: LyraPopover }> {
  const holder = await fixture<HTMLElement>(html`<div style="display: flex; justify-content: flex-end">
    <lr-style-panel layout="launcher" axes=${AXES} without-language style=${style}>${actions}</lr-style-panel></div>`);
  const panel = holder.querySelector('lr-style-panel')!;
  await panel.updateComplete;
  const dialog = panel.shadowRoot!.querySelector<LyraPopover>('lr-popover:not(.accent-popover)')!;
  const trigger = dialog.querySelector<HTMLElement>('[slot="trigger"]')!;
  await waitUntil(() => trigger.matches(':defined') && dialog.matches(':defined'), 'the launcher registers');
  trigger.click();
  await waitUntil(() => dialog.open, 'the design dialog opens');
  await panel.updateComplete;
  await waitUntil(() => dialog.querySelector('[part="reset"]') !== null, 'the design controls build');
  // Until the positioner first measures the available space, the popup holds a 20rem fallback cap.
  const popup = dialog.shadowRoot!.querySelector<HTMLElement>('[part~="popup"]')!;
  await waitUntil(() => popup.style.getPropertyValue('--lr-positioner-available-inline-size') !== '',
    'the positioner measures the available space');
  await new Promise(resolve => requestAnimationFrame(() => requestAnimationFrame(resolve)));
  return { panel, dialog };
}

function boxes(dialog: LyraPopover): Partial<Record<ControlName, DOMRect>> {
  const result: Partial<Record<ControlName, DOMRect>> = {};
  for (const node of dialog.querySelectorAll<HTMLElement>('.controls > [part]')) {
    result[node.getAttribute('part') as ControlName] = node.getBoundingClientRect();
  }
  return result;
}

const popupWidth = (dialog: LyraPopover): number =>
  dialog.shadowRoot!.querySelector<HTMLElement>('[part~="popup"]')!.getBoundingClientRect().width;

const rem = (): number => parseFloat(getComputedStyle(document.documentElement).fontSize);

describe('<lr-style-panel> launcher design dialog columns', () => {
  it('keeps one stacked column when the column tokens are unset', async () => {
    const { dialog } = await openDesign('--lr-style-panel-dialog-max-inline-size: 40rem');
    const { mode, look, surface, reset } = boxes(dialog);
    expect(look!.top).to.be.greaterThan(mode!.bottom - 1);
    expect(surface!.top).to.be.greaterThan(look!.bottom - 1);
    expect(Math.round(look!.left)).to.equal(Math.round(mode!.left));
    expect(reset!.top).to.be.greaterThan(surface!.bottom - 1);
  });

  it('places the axes side by side with the panel column tokens and spans reset and actions', async () => {
    const { dialog } = await openDesign('--lr-style-panel-columns: 2; --lr-style-panel-dialog-max-inline-size: 40rem');
    const { mode, look, surface, density, reset } = boxes(dialog);
    expect(Math.round(look!.top)).to.equal(Math.round(mode!.top));
    expect(look!.left).to.be.greaterThan(mode!.right - 1);
    expect(Math.round(density!.top)).to.equal(Math.round(surface!.top));
    expect(surface!.top).to.be.greaterThan(mode!.top);
    expect(reset!.top).to.be.greaterThan(density!.bottom - 1);
    const controls = dialog.querySelector<HTMLElement>('.controls')!;
    const actions = dialog.querySelector<HTMLElement>('.design-actions')!;
    actions.hidden = false;
    expect(Math.round(actions.getBoundingClientRect().width)).to.equal(Math.round(controls.clientWidth));
    expect(controls.scrollWidth).to.be.at.most(controls.clientWidth + 1);
  });

  it('caps the dialog with its own inline-size token', async () => {
    const { dialog: narrow } = await openDesign('--lr-style-panel-dialog-max-inline-size: 10rem');
    expect(popupWidth(narrow)).to.be.at.most(10 * rem() + 1);

    const { dialog: wide } = await openDesign('--lr-style-panel-columns: 2; --lr-style-panel-dialog-max-inline-size: 40rem');
    expect(popupWidth(wide)).to.be.greaterThan(20 * rem() + 1);
    expect(popupWidth(wide)).to.be.at.most(40 * rem() + 1);
  });

  it('keeps the design dialog cap out of nested action popovers', async () => {
    const { panel } = await openDesign('--lr-style-panel-dialog-max-inline-size: 10rem', html`
      <lr-popover slot="design-actions">
        <button slot="trigger">Actions</button>
        <div>More actions</div>
      </lr-popover>`);
    const nested = panel.querySelector<LyraPopover>('lr-popover')!;
    await nested.updateComplete;
    const popup = nested.shadowRoot!.querySelector<HTMLElement>('[part~="popup"]')!;
    expect(parseFloat(getComputedStyle(popup).maxInlineSize)).to.be.closeTo(20 * rem(), 1);
  });

  it('keeps the default dialog cap when the width token is unset', async () => {
    const { dialog } = await openDesign('--lr-style-panel-columns: 2');
    expect(popupWidth(dialog)).to.be.at.most(20 * rem() + 1);
    const { mode, look } = boxes(dialog);
    expect(look!.top, 'two 12rem columns do not fit the default cap').to.be.greaterThan(mode!.bottom - 1);
  });
});
