#!/usr/bin/env node
/**
 * Bundle budgets of lyra-live. Each profile is bundled from the built exports of lyra-live, lyra-gen
 * and lyra-ui (minified browser ESM, code splitting); eager is the static closure of the entry, lazy
 * every chunk behind a dynamic import. Gzip is summed per transferred file. `--report` prints the
 * totals, `--write-budgets` writes ceilings rounded up to the next 64 bytes, and the default checks
 * them. Measurement helpers come from lyra-gen's `measure-bundles.mjs`.
 */
import { realpathSync } from 'node:fs';
import { readFile, writeFile } from 'node:fs/promises';
import { join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { build, version as esbuildVersion } from 'esbuild';
import { builtExport, summarizeOutputs } from '../../lyra-gen/scripts/measure-bundles.mjs';

const packageDirectory = fileURLToPath(new URL('..', import.meta.url));
const root = resolve(packageDirectory, '../..');
const budgetsFile = join(packageDirectory, 'scripts/bundle-budgets.json');
const element = "import '@aceshooting/lyra-live/live-chat.js';";
export const PROFILES = Object.freeze({
  shell: element,
  scripted: `${element} export { scriptedTransport } from '@aceshooting/lyra-live/scripted-transport.js';`,
  server: `${element} export { serverTransport } from '@aceshooting/lyra-live/server-transport.js';`,
  // What a page without a catalog of its own has loaded once a dashboard is shown.
  dashboard: `${element} import '@aceshooting/lyra-gen/gen-view.js'; export { liveDashboardCatalog } from '@aceshooting/lyra-gen/catalog.js';`,
  browser: `${element} export { browserTransport } from '@aceshooting/lyra-live/browser-transport.js'; export { createKeyStorage } from '@aceshooting/lyra-live/key-storage.js';`,
});
const HEADROOM = { Js: 1.02, Css: 1.04 };
const round64 = bytes => Math.ceil(bytes / 64) * 64;
const headroom = metric => HEADROOM[Object.keys(HEADROOM).find(kind => metric.includes(kind))] ?? 1;
/** The largest ceiling the policy allows for a reviewed measurement. */
const allowed = (metric, bytes) => Math.max(round64(bytes), Math.floor(bytes * headroom(metric)));

async function packages() {
  return Promise.all(['lyra-live', 'lyra-gen', 'lyra-ui'].map(async name => {
    const directory = join(root, 'packages', name);
    return [JSON.parse(await readFile(join(directory, 'package.json'), 'utf8')), directory];
  }));
}

export async function measureBundles() {
  const pinned = (await readFile(join(root, '.nvmrc'), 'utf8')).trim();
  if (process.versions.node !== pinned) throw new Error('Use the pinned .nvmrc Node version for bundle measurements.');
  const workspace = await packages();
  const optional = workspace.flatMap(([metadata]) => Object.keys(metadata.peerDependencies ?? {}).filter(name => metadata.peerDependenciesMeta?.[name]?.optional));
  const plugin = {
    name: 'published-package-exports',
    setup(context) {
      context.onResolve({ filter: /^@aceshooting\/lyra-(?:live|gen|ui)(?:\/|$)/ }, args => {
        const found = workspace.find(([metadata]) => args.path === metadata.name || args.path.startsWith(`${metadata.name}/`));
        return found ? { path: resolve(found[1], builtExport(found[0], args.path)) } : undefined;
      });
    },
  };
  const profiles = [];
  for (const [name, contents] of Object.entries(PROFILES)) {
    const result = await build({
      absWorkingDir: packageDirectory,
      stdin: { contents, resolveDir: packageDirectory, sourcefile: '<stdin>' },
      bundle: true, format: 'esm', platform: 'browser', target: 'es2022', splitting: true,
      minify: true, sourcemap: false, write: false, metafile: true, outdir: join(packageDirectory, '.bundles', name),
      entryNames: 'entry', chunkNames: 'chunk-[hash]', assetNames: 'asset-[hash]',
      conditions: ['browser', 'production'], define: { 'process.env.NODE_ENV': '"production"' },
      external: [...new Set(optional)].flatMap(peer => [peer, `${peer}/*`]), plugins: [plugin], logLevel: 'silent',
    });
    const { totals, externalImports } = summarizeOutputs(result, packageDirectory);
    if (externalImports.some(edge => !edge.startsWith('dynamic-import:'))) throw new Error(`Unbundled eager dependency in ${name}.`);
    profiles.push({ name, totals, externalImports });
  }
  return { nodeVersion: process.versions.node, esbuildVersion, profiles };
}

export function deriveBudgets(report) {
  return {
    schemaVersion: 1, nodeVersion: report.nodeVersion, esbuildVersion: report.esbuildVersion,
    policy: 'Ceilings are measured bytes rounded up to the next 64; a reviewed ceiling may allow at most 2% JavaScript and 4% CSS over its measurement. Never raise one to pass.',
    profiles: Object.fromEntries(report.profiles.map(({ name, totals, externalImports }) => [name, {
      measured: totals,
      ceilings: Object.fromEntries(Object.entries(totals).map(([metric, bytes]) => [metric, round64(bytes)])),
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
