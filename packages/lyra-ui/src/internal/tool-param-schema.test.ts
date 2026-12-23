import { expect } from '@open-wc/testing';
import { isSupportedFlatToolParamSchema } from './tool-param-schema.js';

it('admits only flat object schemas whose fields and array items are records', () => {
  const schema = (field: unknown) => ({ type: 'object', properties: { field } });
  expect(isSupportedFlatToolParamSchema(schema({ type: 'string' }))).to.equal(true);
  expect(isSupportedFlatToolParamSchema(schema({ type: 'array', items: { type: 'string', enum: ['a'] } }))).to.equal(true);
  for (const unsupported of [null, 'object', [], schema(null), schema('string'), schema({ type: 'array', items: 'string' }), schema({ type: 'array' })]) {
    expect(isSupportedFlatToolParamSchema(unsupported), JSON.stringify(unsupported)).to.equal(false);
  }
});
