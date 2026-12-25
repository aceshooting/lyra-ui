import { expect, fixture, html } from '@open-wc/testing';
import '../../lr-json-schema-viewer.js';
import type { LyraJsonSchemaViewer } from '../../lr-json-schema-viewer.js';

const schema = (count: number) => ({ type: 'object', properties: { outer: { type: 'object',
  properties: Object.fromEntries(Array.from({ length: count }, (_, index) => [`field${index}`, { type: 'string' }])) } } });

it('names at most 100 children below the depth limit and marks the rest with an ellipsis', async () => {
  const el = await fixture<LyraJsonSchemaViewer>(html`<lr-json-schema-viewer max-depth="1" .schema=${schema(130)}></lr-json-schema-viewer>`);
  const text = el.shadowRoot!.textContent!;
  expect(text).to.match(/field99, …/);
  expect(text).to.not.contain('field100');
  el.schema = schema(100);
  await el.updateComplete;
  expect(el.shadowRoot!.textContent).to.contain('field99');
  expect(el.shadowRoot!.textContent).to.not.match(/field99, …/);
});
