import assert from 'node:assert/strict';
import { test } from 'node:test';
import * as root from './index.js';
import * as transports from './transports.js';

test('the package root loads without a page and offers the runtime API, the transports included', () => {
  assert.equal(typeof globalThis.customElements, 'undefined', 'nothing is registered from the root');
  assert.deepEqual(Object.keys(transports).sort(), ['LiveTransportError', 'browserTransport', 'createKeyStorage', 'scriptedTransport', 'serverTransport']);
  for (const [name, value] of Object.entries(transports)) assert.equal((root as Record<string, unknown>)[name], value, name);
  for (const name of ['runAgentTurn', 'clampLimits'] as const) assert.equal(typeof root[name], 'function');
});
