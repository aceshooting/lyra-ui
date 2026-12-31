import assert from 'node:assert/strict';
import { test } from 'node:test';
import { LIVE_ERROR_KEYS, LYRA_LIVE_STRINGS } from './localization.js';
import type { LiveErrorCode } from './types.js';

const ERROR_CODES: readonly LiveErrorCode[] = [
  'aborted', 'provider-auth', 'provider-rate-limit', 'provider-rejected', 'provider-unavailable',
  'provider-stream', 'too-many-rounds', 'too-long', 'context-full', 'refusal', 'tool-failed',
  'unauthorized', 'forbidden', 'rate-limited', 'request', 'too-large', 'timeout', 'network', 'conversation-full',
  'search-limit', 'token-limit', 'failed', 'context-too-large', 'conflict',
];

test('every error code maps to its own error message', () => {
  assert.deepEqual(Object.keys(LIVE_ERROR_KEYS).sort(), [...ERROR_CODES].sort());
  const keys = Object.values(LIVE_ERROR_KEYS);
  assert.equal(new Set(keys).size, ERROR_CODES.length);
  for (const key of keys) assert.ok(key in LYRA_LIVE_STRINGS, key);
  const errorMessages = Object.keys(LYRA_LIVE_STRINGS).filter(key => key.startsWith('liveError'));
  assert.deepEqual(errorMessages.sort(), [...keys].sort());
  assert.equal(Object.getPrototypeOf(LIVE_ERROR_KEYS), null);
  assert.equal('constructor' in LIVE_ERROR_KEYS, false);
  assert.equal('toString' in LIVE_ERROR_KEYS, false);
});

test('messages are prefixed, bounded, non-empty and use named placeholders only', () => {
  const entries = Object.entries(LYRA_LIVE_STRINGS);
  assert.ok(entries.length <= 104, `${entries.length} keys`);
  for (const [key, text] of entries) {
    assert.match(key, /^live[A-Z][A-Za-z]*$/u);
    assert.ok(text.trim().length > 0, key);
    assert.doesNotMatch(text.replace(/\{[a-z]+\}/gu, ''), /[{}]/u, key);
  }
  assert.equal(LYRA_LIVE_STRINGS.liveKeyNotice.includes('{provider}'), true);
  assert.equal(LYRA_LIVE_STRINGS.liveUsage.includes('{input}') && LYRA_LIVE_STRINGS.liveUsage.includes('{output}'), true);
  assert.equal(LYRA_LIVE_STRINGS.liveToolSteps.includes('{tools}') && LYRA_LIVE_STRINGS.liveMetrics.includes('{ms}'), true);
  assert.equal(LYRA_LIVE_STRINGS.liveTurnsLeft.includes('{count}'), true);
  assert.equal(typeof (LYRA_LIVE_STRINGS as Record<string, unknown>)['liveReplyComplete'], 'string');
  assert.equal(String((LYRA_LIVE_STRINGS as Record<string, unknown>)['liveReplyWithNotice'] ?? '').includes('{reply}'), true);
  assert.equal(String((LYRA_LIVE_STRINGS as Record<string, unknown>)['liveReplyWithNotice'] ?? '').includes('{notice}'), true);
  assert.equal(Object.isFrozen(LYRA_LIVE_STRINGS) && Object.isFrozen(LIVE_ERROR_KEYS), true);
});
