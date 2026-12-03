import { html, ssrFixture, ssrStaticDocument } from '../wtr-ssr-fixture.js';
import { expect } from '@open-wc/testing';
import type { LyraWidget } from '../../src/components/lr-widget.js';

it('serves the widget heading before hydration and keeps it while fullscreen', async () => {
  const template = html`
    <lr-widget label="Energy production" heading-level="2" expandable>Monthly totals</lr-widget>
  `;
  const server = await ssrStaticDocument(template);
  const serverTitle = server.querySelector('lr-widget')!.shadowRoot!.querySelector('[part="label"]')!;
  expect([serverTitle.getAttribute('role'), serverTitle.getAttribute('aria-level')]).to.deep.equal(['heading', '2']);

  const widget = await ssrFixture<LyraWidget>(template);
  widget.fullscreen = true;
  await widget.updateComplete;
  const title = widget.shadowRoot!.querySelector('[part="label"]')!;
  const dialog = widget.shadowRoot!.querySelector('[role="dialog"]')!;
  expect([title.getAttribute('role'), title.getAttribute('aria-level')]).to.deep.equal(['heading', '2']);
  expect(dialog.getAttribute('aria-label')).to.equal('Energy production');
});
