import assert from 'node:assert/strict';
import test from 'node:test';
import Ajv2020 from 'ajv/dist/2020.js';
import { createCatalog } from '../dist/catalog.js';
import { exportCatalogJsonSchema } from '../dist/prompts.js';

test('exported JSON Schema gates minChildren and childLimits behind not repeat', () => {
  const catalog = createCatalog({
    id: 'repeat-bounds',
    version: '1',
    components: {
      board: { tag: 'div', properties: {}, children: ['panel', 'metrics'], minChildren: 1, maxChildren: 3, childLimits: { panel: { min: 1, max: 2 } } },
      panel: { tag: 'section', properties: {}, children: ['stat'], minChildren: 1, maxChildren: 1 },
      metrics: { tag: 'div', properties: {}, children: ['stat'], minChildren: 2, maxChildren: 4, childLimits: { stat: { min: 2, max: 4 } } },
      stat: { tag: 'p', properties: {}, text: true },
    },
  });
  const schema = exportCatalogJsonSchema(catalog, { inline: true });
  const ajv = new Ajv2020({ strict: false, validateFormats: false });
  const validate = ajv.compile(schema);
  const view = root => ({ version: '1', catalog: { id: 'repeat-bounds', version: '1' }, surfaceId: 's', revision: 0, root });

  // Repeat node with 1 template child passes even though metrics requires minChildren: 2 and childLimits.stat.min: 2.
  assert.equal(validate(view({
    id: 'b', type: 'board', children: [
      { id: 'p', type: 'panel', children: [{ id: 's1', type: 'stat', text: 'x' }] },
      { id: 'm', type: 'metrics', repeat: { items: '/rows', key: '/id' }, children: [{ id: 'tpl', type: 'stat', text: 'item' }] },
    ],
  })), true, JSON.stringify(validate.errors));

  // Repeat node with 2 children fails the else branch (exactly one template child).
  assert.equal(validate(view({
    id: 'b', type: 'board', children: [
      { id: 'p', type: 'panel', children: [{ id: 's1', type: 'stat', text: 'x' }] },
      { id: 'm', type: 'metrics', repeat: { items: '/rows', key: '/id' }, children: [{ id: 't1', type: 'stat', text: 'a' }, { id: 't2', type: 'stat', text: 'b' }] },
    ],
  })), false);

  // Without repeat, 1 child still fails minChildren: 2; 2 children pass.
  assert.equal(validate(view({
    id: 'b', type: 'board', children: [
      { id: 'p', type: 'panel', children: [{ id: 's1', type: 'stat', text: 'x' }] },
      { id: 'm', type: 'metrics', children: [{ id: 's2', type: 'stat', text: 'a' }] },
    ],
  })), false);
  assert.equal(validate(view({
    id: 'b', type: 'board', children: [
      { id: 'p', type: 'panel', children: [{ id: 's1', type: 'stat', text: 'x' }] },
      { id: 'm', type: 'metrics', children: [{ id: 's2', type: 'stat', text: 'a' }, { id: 's3', type: 'stat', text: 'b' }] },
    ],
  })), true, JSON.stringify(validate.errors));
});
