import assert from 'node:assert/strict';
import test from 'node:test';
import { checkBudgets, deriveBudgets } from './measure-bundles.mjs';

const report = (eagerJsBytes, esbuildVersion = '0.28.2') => ({
  nodeVersion: '22.0.0',
  esbuildVersion,
  profiles: [{ name: 'shell', totals: { eagerJsBytes, eagerJsGzipBytes: 10_100, lazyCssBytes: 0 }, externalImports: [] }],
});

test('ceilings round up to the next 64 bytes, keep 32 bytes of reserve for compressed sizes and fail above it', () => {
  const budgets = deriveBudgets(report(1000));
  assert.deepEqual(budgets.profiles.shell.ceilings, { eagerJsBytes: 1024, eagerJsGzipBytes: 10_176, lazyCssBytes: 0 });
  checkBudgets(report(1024), budgets);
  assert.throws(() => checkBudgets(report(1025), budgets), /^Error: Bundle budget exceeded: shell\/eagerJsBytes/u);
});

test('a ceiling beyond the headroom policy or another toolchain fails', () => {
  const budgets = deriveBudgets(report(10000));
  budgets.profiles.shell.ceilings.eagerJsBytes = 10200;
  checkBudgets(report(10000), budgets);
  budgets.profiles.shell.ceilings.eagerJsBytes = 10201;
  assert.throws(() => checkBudgets(report(10000), budgets), /breaks the policy: shell\/eagerJsBytes/u);
  assert.throws(() => checkBudgets(report(1000, '0.0.0'), deriveBudgets(report(1000))), /toolchain differs/u);
});
