import assert from 'node:assert/strict';
import { test } from 'node:test';
import { withoutTrailingSlashes } from './url-path.js';

test('withoutTrailingSlashes strips every trailing slash and nothing else', () => {
  assert.equal(withoutTrailingSlashes('https://a.example/v1///'), 'https://a.example/v1');
  assert.equal(withoutTrailingSlashes('/api'), '/api');
  assert.equal(withoutTrailingSlashes('///'), '');
  assert.equal(withoutTrailingSlashes(''), '');
});

test('withoutTrailingSlashes stays linear on a long slash run followed by another character', () => {
  const input = `${'/'.repeat(200_000)}x`;
  const started = performance.now();
  assert.equal(withoutTrailingSlashes(input), input);
  assert.ok(performance.now() - started < 1000);
});
