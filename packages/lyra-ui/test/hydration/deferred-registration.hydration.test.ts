import { html, ssrFixture, ssrStaticDocument } from '../wtr-ssr-fixture.js';
import { expect } from '@open-wc/testing';

const gemstone = () => html`<lr-swatch-picker
  mode="gemstone"
  value="ruby"
  .items=${[{ value: 'ruby', color: '#b33', label: 'Ruby', gemstone: 'ruby' }]}
></lr-swatch-picker>`;

it('renders gemstone markup before scripts and hydrates the same glyph and selection style', async () => {
  const server = await ssrStaticDocument(gemstone());
  const serverRoot = server.querySelector('lr-swatch-picker')!.shadowRoot!;
  expect(serverRoot.querySelector('[data-lr-gemstone-selected] svg') !== null).to.be.true;
  const picker = await ssrFixture(gemstone());
  const glyph = picker.shadowRoot!.querySelector('[data-lr-gemstone-selected]')!;
  expect(glyph.querySelector('svg') !== null).to.be.true;
  expect(getComputedStyle(glyph).filter).to.include('drop-shadow');
});

it('hydrates a fully rendered tool result JSON fallback', async () => {
  const view = await ssrFixture(html`<lr-tool-result-view .result=${{ checked: true }}></lr-tool-result-view>`);
  const viewer = view.shadowRoot!.querySelector('lr-json-viewer');
  expect(viewer?.shadowRoot?.textContent).to.contain('checked');
});

it('hydrates a server-expanded tool call with its arguments and result already rendered', async () => {
  const block = await ssrFixture(html`<lr-tool-call-block expanded .args=${{ checked: true }} .result=${{ complete: true }}></lr-tool-call-block>`);
  const viewer = block.shadowRoot!.querySelector('lr-json-viewer');
  const result = block.shadowRoot!.querySelector('lr-tool-result-view');
  expect(viewer?.shadowRoot?.textContent).to.contain('checked');
  expect(result?.shadowRoot?.querySelector('lr-json-viewer')?.shadowRoot?.textContent).to.contain('complete');
});
