import { html, ssrFixture } from '../wtr-ssr-fixture.js';
import { expect } from '@open-wc/testing';
import type { LyraMap } from '../../src/components/lr-map.js';

const MAP_ENGINE_LOAD = 'the map engine loads asynchronously, so its busy state differs between two renders taken moments apart';

it('hydrates the anchor slot icon close action with its localized name and replaceable glyph', async () => {
  const map = await ssrFixture<LyraMap>(html`
    <lr-map label="Stations" anchor-closable anchor-close-appearance="icon"></lr-map>
  `, { skipClientRenderComparison: MAP_ENGINE_LOAD });
  const close = map.shadowRoot!.querySelector<HTMLButtonElement>('[part="anchor-close"]')!;
  expect(map.anchorCloseAppearance).to.equal('icon');
  expect(close.getAttribute('aria-label')).to.equal('Close');
  expect(close.getAttribute('data-appearance')).to.equal('icon');
  const icon = close.querySelector<HTMLElement>('[part="anchor-close-icon"]')!;
  expect(icon.getAttribute('aria-hidden')).to.equal('true');
  expect(icon.querySelector('slot[name="anchor-close-icon"] svg') !== null).to.equal(true);
});

it('hydrates the default text close action unchanged', async () => {
  const map = await ssrFixture<LyraMap>(html`<lr-map label="Stations" anchor-closable></lr-map>`, {
    skipClientRenderComparison: MAP_ENGINE_LOAD,
  });
  const close = map.shadowRoot!.querySelector<HTMLButtonElement>('[part="anchor-close"]')!;
  expect(map.anchorCloseAppearance).to.equal('text');
  expect(close.textContent!.trim()).to.equal('Close');
  expect(close.hasAttribute('aria-label')).to.equal(false);
});
