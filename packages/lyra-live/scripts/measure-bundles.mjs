#!/usr/bin/env node
/**
 * Bundle budgets of lyra-live. Each profile is bundled from the built exports of lyra-live, lyra-gen
 * and lyra-ui (minified browser ESM, code splitting); eager is the static closure of the entry, lazy
 * every chunk behind a dynamic import. Gzip is summed per transferred file. `--report` prints the
 * totals, `--write-budgets` writes ceilings rounded up to the next 64 bytes (compressed sizes with a
 * small reserve), and the default checks them. Measurement helpers come from lyra-gen's `measure-bundles.mjs`.
 */
import { realpathSync } from 'node:fs';
import { readFile, writeFile } from 'node:fs/promises';
import { join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import * as esbuild from 'esbuild';
import {
  ceilingForMetric,
  measureCompanionBundles,
} from '../../../scripts/lib/companion/package-scripts.mjs';

const packageDirectory = fileURLToPath(new URL('..', import.meta.url));
const root = resolve(packageDirectory, '../..');
const budgetsFile = join(packageDirectory, 'scripts/bundle-budgets.json');
const element = "import '@aceshooting/lyra-live/live-chat.js';";
export const PROFILES = Object.freeze({
  shell: element,
  scripted: `${element} export { scriptedTransport } from '@aceshooting/lyra-live/scripted-transport.js';`,
  server: `${element} export { serverTransport } from '@aceshooting/lyra-live/server-transport.js';`,
  // What a page without a catalog of its own has loaded once a dashboard is shown.
  dashboard: `${element} import '@aceshooting/lyra-gen/gen-view.js'; export { liveDashboardCatalog } from '@aceshooting/lyra-gen/live-dashboard-catalog.js';`,
  browser: `${element} export { browserTransport } from '@aceshooting/lyra-live/browser-transport.js'; export { createKeyStorage } from '@aceshooting/lyra-live/key-storage.js';`,
});
const round64 = bytes => Math.ceil(bytes / 64) * 64;
/** The largest ceiling the policy allows for a reviewed measurement. */
const allowed = (metric, bytes) => ceilingForMetric(metric, bytes, { roundUpTo64: true });

export async function measureBundles() {
  const report = await measureCompanionBundles({
    repoRoot: root,
    packageDirectory,
    workspacePackageNames: ['lyra-live', 'lyra-gen', 'lyra-ui'],
    profiles: PROFILES,
    esbuild,
  });
  return {
    nodeVersion: report.nodeVersion,
    esbuildVersion: report.esbuildVersion,
    profiles: report.profiles.map(({ name, totals, externalImports }) => ({ name, totals, externalImports })),
  };
}

export function deriveBudgets(report) {
  return {
    schemaVersion: 1, nodeVersion: report.nodeVersion, esbuildVersion: report.esbuildVersion,
    policy: 'Ceilings are measured bytes rounded up to the next 64, compressed sizes with at least 32 bytes of reserve because they differ by a few bytes between machines; a reviewed ceiling may allow at most 2% JavaScript and 4% CSS over its measurement. Never raise one to pass.',
    profiles: Object.fromEntries(report.profiles.map(({ name, totals, externalImports }) => [name, {
      measured: totals,
      ceilings: Object.fromEntries(Object.entries(totals).map(([metric, bytes]) => [metric, round64(bytes && metric.endsWith('GzipBytes') ? bytes + 32 : bytes)])),
      externalImports,
    }])),
  };
}

export function checkBudgets(report, budgets) {
  if (budgets.schemaVersion !== 1 || budgets.nodeVersion !== report.nodeVersion || budgets.esbuildVersion !== report.esbuildVersion) throw new Error('Bundle budget toolchain differs; remeasure and review.');
  if (JSON.stringify(Object.keys(budgets.profiles).sort()) !== JSON.stringify(report.profiles.map(({ name }) => name).sort())) throw new Error('Bundle budget profile set differs.');
  for (const { name, totals, externalImports } of report.profiles) {
    const budget = budgets.profiles[name];
    if (JSON.stringify(externalImports) !== JSON.stringify(budget.externalImports)) throw new Error(`External dependency inventory changed: ${name}`);
    for (const [metric, bytes] of Object.entries(totals)) {
      const measured = budget.measured[metric];
      const ceiling = budget.ceilings[metric];
      if (!Number.isSafeInteger(measured) || !Number.isSafeInteger(ceiling) || ceiling < measured || ceiling > allowed(metric, measured)) throw new Error(`Bundle budget ceiling breaks the policy: ${name}/${metric}`);
      if (bytes > ceiling) throw new Error(`Bundle budget exceeded: ${name}/${metric} ${bytes} > ${ceiling}`);
    }
  }
}

const kB = bytes => `${(bytes / 1000).toFixed(1)} kB`;
const summary = report => report.profiles.map(({ name, totals: t }) =>
  `${name}: eager ${kB(t.eagerJsBytes)} / ${kB(t.eagerJsGzipBytes)} gzip, lazy ${kB(t.lazyJsBytes)} / ${kB(t.lazyJsGzipBytes)} gzip`).join('\n');

async function main() {
  const args = process.argv.slice(2);
  if (args.some(arg => arg !== '--report' && arg !== '--write-budgets')) throw new Error('Unknown bundle measurement argument.');
  const report = await measureBundles();
  if (args.includes('--write-budgets')) await writeFile(budgetsFile, `${JSON.stringify(deriveBudgets(report), null, 2)}\n`);
  else if (!args.includes('--report')) checkBudgets(report, JSON.parse(await readFile(budgetsFile, 'utf8')));
  console.log(summary(report));
}

if (process.argv[1] && realpathSync(process.argv[1]) === realpathSync(fileURLToPath(import.meta.url))) {
  await main().catch(error => {
    console.error(error instanceof Error && /^(Bundle|External|Unbundled|Use the pinned|Unknown)/u.test(error.message) ? error.message : 'Bundle measurement failed; build lyra-ui, lyra-gen and lyra-live first.');
    process.exitCode = 1;
  });
}
