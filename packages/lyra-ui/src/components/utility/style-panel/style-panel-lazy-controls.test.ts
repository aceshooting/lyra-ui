import { expect, fixture, html, waitUntil } from '@open-wc/testing';
import { oncePerPage } from '../../../../test/once-per-page.js';
import '../../lr-style-panel.js';
import type { LyraStylePanel } from '../../lr-style-panel.js';

it('defers heavy panel controls and lr-icon until the launcher opens', async function () {
  oncePerPage(this);

  const deferredPanelTags = [
    'lr-button',
    'lr-segmented',
    'lr-select',
    'lr-option',
    'lr-slider',
    'lr-swatch-picker',
    'lr-color-picker',
    'lr-locale-picker',
    'lr-icon',
  ] as const;

  for (const tag of deferredPanelTags) {
    expect(customElements.get(tag), `${tag} should not be eagerly registered on import`).to.equal(undefined);
  }

  const panel = await fixture<LyraStylePanel>(html`<lr-style-panel layout="launcher" without-language></lr-style-panel>`);
  await panel.updateComplete;

  expect(customElements.get('lr-popover') !== undefined).to.equal(true);
  expect(customElements.get('lr-icon-button') !== undefined).to.equal(true);

  for (const tag of deferredPanelTags) {
    expect(customElements.get(tag), `${tag} should remain unregistered while launcher is closed`).to.equal(undefined);
  }

  const designPopover = panel.shadowRoot!.querySelector<HTMLElement & { open?: boolean }>('.design-popover')!;
  const trigger = panel.shadowRoot!.querySelector<HTMLElement>('#design-trigger')!;
  trigger.click();
  await waitUntil(() => Boolean(designPopover.open), 'launcher did not open');
  await panel.updateComplete;

  expect(customElements.get('lr-select') !== undefined).to.equal(true);
  expect(customElements.get('lr-option') !== undefined).to.equal(true);
  expect(customElements.get('lr-segmented') !== undefined).to.equal(true);
  expect(customElements.get('lr-button') !== undefined).to.equal(true);
  expect(customElements.get('lr-swatch-picker'), 'swatch-picker stays deferred until accent launcher opens').to.equal(undefined);

  const accentPopover = panel.shadowRoot!.querySelector<HTMLElement & { open?: boolean }>('.accent-popover')!;
  panel.shadowRoot!.querySelector<HTMLElement>('#accent-trigger')!.click();
  await waitUntil(() => Boolean(accentPopover.open), 'accent launcher did not open');
  await panel.updateComplete;

  expect(customElements.get('lr-swatch-picker') !== undefined).to.equal(true);
  expect(customElements.get('lr-icon'), 'launcher trigger uses inline SVG and does not load lr-icon').to.equal(undefined);
});
