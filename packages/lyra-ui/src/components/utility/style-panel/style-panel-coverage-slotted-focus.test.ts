import { expect, fixture, html } from '@open-wc/testing';
import type { LyraStylePanel } from './style-panel.class.js';
import '../../lr-style-panel.js';
import '../../media/flag/flag-peer.js';

async function settled(el: LyraStylePanel): Promise<void> {
  await el.updateComplete;
  for (const child of el.shadowRoot!.querySelectorAll<HTMLElement & { updateComplete?: Promise<unknown> }>('*')) {
    await child.updateComplete;
  }
}

describe('<lr-style-panel> focus() with application controls', () => {
  it('lands on an application control in the language slot of a launcher panel', async () => {
    const panel = await fixture<LyraStylePanel>(html`<lr-style-panel layout="launcher" axes="mode">
      <button slot="language" type="button">Language</button>
    </lr-style-panel>`);
    await settled(panel);
    panel.focus();
    expect(document.activeElement?.textContent).to.equal('Language');
  });

  it('skips a hidden language control and its replaced fallback for the first launcher', async () => {
    const panel = await fixture<LyraStylePanel>(html`<lr-style-panel layout="launcher" axes="mode">
      <button slot="language" type="button" hidden>Language</button>
    </lr-style-panel>`);
    await settled(panel);
    panel.focus();
    expect(document.activeElement === panel).to.equal(true);
    expect(panel.shadowRoot!.activeElement?.localName ?? '').to.equal('lr-icon-button');
  });

  it('focuses the first control once a re-enabled panel has rendered its controls enabled', async () => {
    const panel = await fixture<LyraStylePanel>(html`<lr-style-panel axes="mode look" disabled></lr-style-panel>`);
    await settled(panel);
    panel.disabled = false;
    panel.focus();
    await settled(panel);
    expect(panel.shadowRoot!.activeElement?.getAttribute('part') ?? '').to.contain('mode');
  });
});

it('lands inside a slotted wrapper, past plain text and an inert application control', async () => {
  const panel = await fixture<LyraStylePanel>(html`<lr-style-panel layout="launcher" axes="mode">
    <span slot="language">Language:</span>
    <span slot="language" inert><button type="button">Inert</button></span>
    <span slot="language"><button type="button">Nested</button></span>
  </lr-style-panel>`);
  await settled(panel);
  panel.focus();
  expect(document.activeElement?.textContent).to.equal('Nested');
  (document.activeElement as HTMLElement).blur();
});
