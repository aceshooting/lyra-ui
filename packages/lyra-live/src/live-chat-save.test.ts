import assert from 'node:assert/strict';
import { test } from 'node:test';
import { dashboardFileName } from './live-chat-save.js';

test('dashboardFileName guards Windows reserved stems, trailing hyphens, and NFKC fullwidth characters', () => {
  for (const reserved of ['CON', 'prn', 'Aux', 'NUL', 'COM0', 'COM9', 'LPT1', 'lpt9']) {
    const file = dashboardFileName(reserved);
    assert.notEqual(file, `${reserved.toLowerCase()}.lyra-dashboard.json`);
    assert.match(file, new RegExp(`^${reserved.toLowerCase()}-dashboard\\.lyra-dashboard\\.json$`, 'u'));
  }
  const trailing = `${'a'.repeat(63)} bbb`;
  const truncated = dashboardFileName(trailing);
  assert.equal(truncated, `${'a'.repeat(63)}.lyra-dashboard.json`);
  assert.equal(truncated.includes('-.lyra-dashboard.json'), false);
  assert.equal(dashboardFileName('Ｓａｌｅｓ ２０２６'), 'sales-2026.lyra-dashboard.json');
  assert.equal(dashboardFileName('!!!'), 'dashboard.lyra-dashboard.json');
});
