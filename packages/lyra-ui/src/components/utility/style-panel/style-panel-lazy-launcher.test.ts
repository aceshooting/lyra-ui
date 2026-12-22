import { expect, fixture, html, waitUntil } from '@open-wc/testing';
import { oncePerPage } from '../../../../test/once-per-page.js';
import '../../lr-style-panel.js';
import '../../media/flag/flag-peer.js';
import type { LyraStylePanel } from '../../lr-style-panel.js';

it('loads launcher controls when switching from an inline Style Panel', async function () {
  oncePerPage(this);
  const panel = await fixture<LyraStylePanel>(html`<lr-style-panel></lr-style-panel>`);
  expect(customElements.get('lr-locale-picker')).to.equal(undefined);
  expect(customElements.get('lr-popover')).to.equal(undefined);
  panel.withoutLanguage = true;
  panel.layout = 'launcher';
  await panel.updateComplete;
  const root = panel.shadowRoot!;
  const popover = root.querySelector('lr-popover')!;
  expect(root.querySelectorAll('lr-locale-picker').length).to.equal(0);
  expect(customElements.get('lr-locale-picker')).to.equal(undefined);
  panel.withoutLanguage = false;
  await panel.updateComplete;
  const language = root.querySelector('lr-locale-picker')!;
  expect(popover.matches(':defined')).to.equal(true);
  expect(language.matches(':defined')).to.equal(true);
  popover.querySelector('lr-icon-button')!.click();
  await waitUntil(() => popover.open, 'The newly registered launcher opens its controls');
});
