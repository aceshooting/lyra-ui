import assert from 'node:assert/strict';
import { test } from 'node:test';
import * as fc from 'fast-check';
import { validateSchema } from '@aceshooting/lyra-gen/schema.js';
import { propertyRuns } from '../test/property-options.js';
import { defineTool, runTool, type JsonSchema } from './tools.js';

const schema: JsonSchema = {
  type: 'object',
  properties: {
    city: { type: 'string', minLength: 1, maxLength: 12 },
    days: { type: 'integer', minimum: 1, maximum: 7 },
    unit: { type: 'string', enum: ['c', 'f'] },
    tags: { type: 'array', items: { type: 'string', maxLength: 4 }, maxItems: 3 },
  },
  required: ['city'],
  additionalProperties: false,
};

const context = () => ({ signal: new AbortController().signal, conversation: [] });

const input = fc.oneof(
  fc.jsonValue({ maxDepth: 3 }),
  fc.record(
    {
      city: fc.oneof(fc.string({ maxLength: 14 }), fc.integer()),
      days: fc.oneof(fc.integer({ min: -2, max: 9 }), fc.double()),
      unit: fc.constantFrom('c', 'f', 'k'),
      tags: fc.array(fc.string({ maxLength: 6 }), { maxLength: 4 }),
      extra: fc.boolean(),
    },
    { requiredKeys: [] },
  ),
);

test('runTool runs exactly the inputs the schema admits and never rejects', async () => {
  await fc.assert(fc.asyncProperty(input, async value => {
    let ran = false;
    const tool = defineTool({ name: 'forecast', description: 'd', inputSchema: schema, run: async () => { ran = true; return 'ok'; } });
    const result = await runTool(tool, value, context(), 1000);
    const admitted = validateSchema(value, schema).ok;
    assert.equal(ran, admitted);
    assert.equal(result.isError, !admitted);
    assert.equal(result.isError ? typeof result.output === 'string' && result.output.startsWith('invalid input') : result.output === 'ok', true);
  }), propertyRuns());
});

test('error results never exceed 500 characters', async () => {
  await fc.assert(fc.asyncProperty(fc.string({ maxLength: 2000 }), async message => {
    const tool = defineTool({ name: 'fails', description: 'd', inputSchema: { type: 'object', properties: {} }, run: async () => { throw new Error(message); } });
    const result = await runTool(tool, {}, context(), 1000);
    assert.equal(result.isError, true);
    assert.equal(typeof result.output === 'string' && result.output.length <= 500 && result.output.length > 0, true);
  }), propertyRuns());
});
