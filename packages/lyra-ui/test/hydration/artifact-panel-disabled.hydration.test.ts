import { html, ssrFixture, ssrStaticDocument } from '../wtr-ssr-fixture.js';
import { expect, oneEvent } from '@open-wc/testing';
import type { LyraArtifactPanel } from '../../src/components/lr-artifact-panel.js';

it('renders disabled artifact controls on the server and preserves slotted interaction after hydration', async () => {
  const template = html`
    <lr-artifact-panel disabled .versions=${[{ id: 'previous' }, { id: 'latest' }]} copy-text="Report">
      <button type="button">Show details</button>
    </lr-artifact-panel>`;
  const server = await ssrStaticDocument(template);
  const panel = await ssrFixture<LyraArtifactPanel>(template);
  for (const instance of [server.querySelector('lr-artifact-panel')!, panel]) {
    expect(instance.shadowRoot!.querySelector('[part="copy-button"]')!.hasAttribute('disabled')).to.equal(true);
    expect(instance.querySelector('button')!.disabled).to.equal(false);
  }
  panel.disabled = false;
  await panel.updateComplete;
  const change = oneEvent(panel, 'lr-version-change');
  panel.shadowRoot!.querySelector<HTMLButtonElement>('[part="version-previous"]')!.click();
  expect((await change).detail.versionId).to.equal('previous');
});
