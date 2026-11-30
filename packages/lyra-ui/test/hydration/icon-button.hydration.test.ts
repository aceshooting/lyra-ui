import { html, ssrFixture, ssrStaticDocument } from '../wtr-ssr-fixture.js';
import { expect, waitUntil } from '@open-wc/testing';
import type { LyraIconButton } from '../../src/components/lr-icon-button.js';

it('serves the custom glyph and button name, then updates the path after hydration', async () => {
  const path = 'M3 12h18';
  const template = html`<lr-icon-button path=${path} label="Minimize"></lr-icon-button>`;
  const served = await ssrStaticDocument(template);
  const root = served.querySelector('lr-icon-button')!.shadowRoot!;
  expect(root.querySelector('button')?.getAttribute('aria-label')).to.equal('Minimize');
  expect(root.querySelector('lr-icon')?.shadowRoot?.querySelector('path')?.getAttribute('d')).to.equal(path);

  const button = await ssrFixture<LyraIconButton>(template);
  const nextPath = 'M3 3l18 18';
  button.path = nextPath;
  await waitUntil(() => button.shadowRoot?.querySelector('lr-icon')?.shadowRoot
    ?.querySelector('path')?.getAttribute('d') === nextPath);
});
