import test from 'node:test';
import assert from 'node:assert/strict';
import { mkdtemp, mkdir, writeFile, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join, resolve } from 'node:path';
import { runInNewContext } from 'node:vm';
import { buildContext } from '../../packages/lyra-gen/scripts/measure-bundles.mjs';
import { profileBrowserResolution, profileInputKey } from './profile-driver.mjs';

test('the production browser bundle records the pinned SDK version in workload K', async () => {
  const { esbuild, gen } = await buildContext();
  const { outputFiles } = await esbuild.build({
    ...profileBrowserResolution(gen.devDependencies.ai),
    bundle: true, write: false, platform: 'browser', format: 'iife', packages: 'external',
    stdin: { resolveDir: import.meta.dirname, contents: `
      import { fixtureDefinitions } from './profile-fixture/workloads/ai-sdk.js';
      globalThis.sdkVersion = fixtureDefinitions.K.identity.sdkVersion;
      globalThis.mode = process.env.NODE_ENV;
    ` },
  });
  const browser = { TextEncoder };
  runInNewContext(outputFiles[0].text, browser);
  assert.equal(browser.sdkVersion, gen.devDependencies.ai);
  assert.equal(browser.mode, 'production');
});

// A small synthetic package exercises resolution only; no product bundle or browser.
test('production profile uses package imports rather than contributor TypeScript source aliases', async () => {
  const scratch = await mkdtemp(join(tmpdir(), 'lyra-profile-resolution-'));
  try {
    const packageDirectory = join(scratch, 'packages/lyra-ui');
    await mkdir(join(packageDirectory, 'dist/internal'), { recursive: true });
    await mkdir(join(packageDirectory, 'src/internal'), { recursive: true });
    await writeFile(join(packageDirectory, 'package.json'), JSON.stringify({ name: 'synthetic-resolution-fixture', type: 'module', imports: {
      '#lyra-dev-attributes': { development: './dist/internal/development.js', default: './dist/internal/dev-mode-attribute-warning.production.js' },
    } }));
    await writeFile(join(packageDirectory, 'tsconfig.json'), JSON.stringify({ compilerOptions: { paths: {
      '#lyra-dev-attributes': ['./src/internal/dev-mode-attribute-warning.production.ts'],
    } } }));
    await writeFile(join(packageDirectory, 'dist/entry.js'), 'export { branch } from "#lyra-dev-attributes";');
    await writeFile(join(packageDirectory, 'dist/internal/dev-mode-attribute-warning.production.js'), 'export const branch = "published-production";');
    await writeFile(join(packageDirectory, 'dist/internal/development.js'), 'export const branch = "published-development";');
    await writeFile(join(packageDirectory, 'src/internal/dev-mode-attribute-warning.production.ts'), 'export const branch = "contributor-source";');
    const { esbuild, gen } = await buildContext();
    const options = { absWorkingDir: scratch, entryPoints: ['packages/lyra-ui/dist/entry.js'], bundle: true, write: false, format: 'esm', platform: 'browser', metafile: true, logLevel: 'silent' };
    const contributorResolution = await esbuild.build(options);
    assert.ok(Object.keys(contributorResolution.metafile.inputs).some(file => file.includes('/src/')));
    assert.throws(() => Object.keys(contributorResolution.metafile.inputs).forEach(file => profileInputKey(resolve(scratch, file), scratch, scratch)), /rejected packages\/lyra-ui\/src/u);
    const production = await esbuild.build({ ...options, ...profileBrowserResolution(gen.devDependencies.ai) });
    assert.ok(Object.keys(production.metafile.inputs).some(file => file.endsWith('/dist/internal/dev-mode-attribute-warning.production.js')));
    assert.doesNotThrow(() => Object.keys(production.metafile.inputs).forEach(file => profileInputKey(resolve(scratch, file), scratch, scratch)));
    assert.ok(production.outputFiles[0].text.includes('published-production'));
    assert.equal(production.outputFiles[0].text.includes('contributor-source'), false);
    assert.equal(production.outputFiles[0].text.includes('published-development'), false);
  } finally { await rm(scratch, { recursive: true, force: true }); }
});
