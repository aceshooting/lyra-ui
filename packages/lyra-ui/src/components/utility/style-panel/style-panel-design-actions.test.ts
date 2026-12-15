import { expect, fixture, html, waitUntil } from '@open-wc/testing';
import '../../lr-style-panel.js';
import '../../lr-popover.js';
import '../../lr-icon-button.js';
import type { LyraStylePanel } from './style-panel.class.js';
import type { LyraPopover } from '../../overlays/overlay/popover.class.js';

/** The design dialog: the launcher popover that is not the accent popover. */
const designDialog = (panel: LyraStylePanel): LyraPopover =>
  panel.shadowRoot!.querySelector<LyraPopover>('lr-popover:not(.accent-popover)')!;

const actionsRegion = (panel: LyraStylePanel): HTMLElement =>
  designDialog(panel).querySelector<HTMLElement>('slot[name="design-actions"]')!.parentElement!;

async function openDesign(panel: LyraStylePanel): Promise<LyraPopover> {
  const dialog = designDialog(panel);
  dialog.querySelector<HTMLElement>('lr-icon-button[slot="trigger"]')!.click();
  await waitUntil(() => dialog.open, 'the design dialog opens');
  await panel.updateComplete;
  return dialog;
}

describe('<lr-style-panel> design dialog', () => {
  it('builds the design controls on first open and keeps them afterwards', async () => {
    const panel = await fixture<LyraStylePanel>(html`
      <lr-style-panel layout="launcher" axes="mode look density" without-language></lr-style-panel>`);
    await panel.updateComplete;
    const dialog = designDialog(panel);
    expect(dialog.querySelectorAll('[part]').length, 'nothing is built while the dialog has never opened').to.equal(0);

    await openDesign(panel);
    expect([...dialog.querySelectorAll('[part]')].map(node => node.getAttribute('part')))
      .to.deep.equal(['mode', 'look', 'density', 'reset']);
    dialog.open = false;
    await waitUntil(() => !dialog.open);
    await panel.updateComplete;
    expect(dialog.querySelectorAll('[part]').length, 'a closed dialog keeps the built controls').to.equal(4);
  });

  it('places the built controls inside the viewport under the trigger', async () => {
    const bar = await fixture<HTMLElement>(html`
      <div style="display: flex; justify-content: flex-end; inline-size: 100%">
        <lr-style-panel layout="launcher" axes="mode look surface surface-opacity density" without-language></lr-style-panel>
      </div>`);
    const panel = bar.querySelector('lr-style-panel')!;
    await panel.updateComplete;
    const dialog = await openDesign(panel);
    const trigger = dialog.querySelector('lr-icon-button')!.getBoundingClientRect();
    const controls = dialog.querySelector('.controls')!;
    await waitUntil(() => {
      const box = controls.getBoundingClientRect();
      return box.height > 100 && box.top >= trigger.bottom - 1 && box.left >= -1 && box.right <= innerWidth + 1;
    }, 'the grown dialog is repositioned below its trigger and inside the viewport');
  });

  it('renders no actions region when the design-actions slot is unused', async () => {
    const panel = await fixture<LyraStylePanel>(html`
      <lr-style-panel layout="launcher" axes="mode look" without-language></lr-style-panel>`);
    await openDesign(panel);
    const region = actionsRegion(panel);
    expect(region.hidden).to.equal(true);
    expect(region.getClientRects().length).to.equal(0);
    expect([...designDialog(panel).querySelectorAll('[part]')].map(node => node.getAttribute('part')))
      .to.deep.equal(['mode', 'look', 'reset']);
  });

  it('shows application actions at the end of the design dialog only', async () => {
    const panel = await fixture<LyraStylePanel>(html`
      <lr-style-panel layout="launcher" axes="accent mode look" without-language>
        <button slot="design-actions">Export</button><button slot="design-actions">Import</button>
      </lr-style-panel>`);
    await panel.updateComplete;
    const [exportButton, importButton] = [...panel.querySelectorAll('button')];
    expect(exportButton!.getClientRects().length, 'hidden while the dialog is closed').to.equal(0);
    const dialog = await openDesign(panel);
    const slot = dialog.querySelector<HTMLSlotElement>('slot[name="design-actions"]')!;
    expect(slot.assignedElements().map(element => element.textContent)).to.deep.equal(['Export', 'Import']);
    expect(actionsRegion(panel).hidden).to.equal(false);
    const reset = dialog.querySelector('[part="reset"]')!;
    expect(reset.compareDocumentPosition(slot) & Node.DOCUMENT_POSITION_FOLLOWING).to.be.greaterThan(0);
    expect(exportButton!.getBoundingClientRect().top).to.be.at.least(reset.getBoundingClientRect().bottom - 1);
    expect(exportButton!.getBoundingClientRect().right).to.be.at.most(importButton!.getBoundingClientRect().left + 1);
    expect(panel.shadowRoot!.querySelectorAll('slot[name="design-actions"]').length).to.equal(1);
    expect(panel.shadowRoot!.querySelectorAll('.accent-popover slot[name="design-actions"]').length).to.equal(0);
    // Axe blends the surface's opacity into every contrast ratio, and skips it at 0, so audit once it has faded in.
    const surface = dialog.shadowRoot!.querySelector('[part~="popup"]')!;
    await waitUntil(() => getComputedStyle(surface).opacity === '1', 'the design dialog has faded in');
    await expect(panel).to.be.accessible();
  });

  it('tracks actions added and removed later, and makes them inert while disabled', async () => {
    const panel = await fixture<LyraStylePanel>(html`
      <lr-style-panel layout="launcher" axes="mode look" without-language></lr-style-panel>`);
    await openDesign(panel);
    const button = document.createElement('button');
    button.slot = 'design-actions';
    button.textContent = 'Export';
    panel.append(button);
    await waitUntil(() => !actionsRegion(panel).hidden, 'a late action shows the region');
    expect(button.getClientRects().length).to.be.greaterThan(0);
    panel.disabled = true;
    await panel.updateComplete;
    expect(actionsRegion(panel).inert).to.equal(true);
    panel.disabled = false;
    await panel.updateComplete;
    expect(actionsRegion(panel).inert).to.equal(false);
    button.remove();
    await waitUntil(() => actionsRegion(panel).hidden, 'removing the last action hides the region');
  });

  it('has no design-actions slot in panel layout', async () => {
    const panel = await fixture<LyraStylePanel>(html`
      <lr-style-panel><button slot="design-actions">Export</button></lr-style-panel>`);
    await panel.updateComplete;
    expect(panel.shadowRoot!.querySelectorAll('slot[name="design-actions"]').length).to.equal(0);
    expect(panel.querySelector('button')!.getClientRects().length).to.equal(0);
  });
});
