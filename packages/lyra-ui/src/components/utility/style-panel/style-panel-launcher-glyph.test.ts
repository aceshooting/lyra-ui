import { expect, fixture, html, waitUntil } from '@open-wc/testing';
// Only the panel's own registration: the design trigger must not rely on the page registering lr-icon.
import '../../lr-style-panel.js';
import type { LyraStylePanel } from './style-panel.class.js';

it('renders a visible design glyph in the launcher with only the panel registered', async () => {
  const panel = await fixture<LyraStylePanel>(html`<lr-style-panel layout="launcher" axes="mode look"
    without-language></lr-style-panel>`);
  await panel.updateComplete;
  const trigger = panel.shadowRoot!.querySelector<HTMLElement>('lr-popover:not(.accent-popover) [slot="trigger"]')!;
  await waitUntil(() => trigger.matches(':defined'), 'the design trigger registers');
  const glyph = trigger.querySelector('svg');
  expect(glyph, 'the trigger carries its own glyph').to.not.equal(null);
  const box = glyph!.getBoundingClientRect();
  expect(box.width).to.be.greaterThan(0);
  expect(box.height).to.be.greaterThan(0);
  expect(glyph!.querySelectorAll('path').length).to.be.greaterThan(0);
  expect(glyph!.getAttribute('aria-hidden')).to.equal('true');
});
