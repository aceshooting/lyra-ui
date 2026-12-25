import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { createHash } from 'node:crypto';
import { readFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { resolve } from 'node:path';
import test from 'node:test';
import {
  authorityFixture,
  packageManifestFixture,
  lockfileFixture,
  loadChecker,
} from './peer-test-fixtures.mjs';
import './peer-runner.test.mjs';
import './peer-profiles.test.mjs';
import './peer-tarball.test.mjs';
import './peer-command.test.mjs';
import './peer-authority.test.mjs';

test('keeps CI and upgrade command modes explicit and fail-closed', async () => {
  const { parsePeerCompatibilityArguments } = await loadChecker();
  const tarballPath = resolve(tmpdir(), 'lyra-ui.tgz');
  const beforeManifestPath = resolve(tmpdir(), 'before.json');
  assert.deepEqual(parsePeerCompatibilityArguments([]), {
    beforeManifest: undefined,
    mode: 'run',
    tarball: undefined,
  });
  assert.deepEqual(parsePeerCompatibilityArguments(['--tarball', tarballPath]), {
    beforeManifest: undefined,
    mode: 'run',
    tarball: tarballPath,
  });
  assert.equal(parsePeerCompatibilityArguments(['--check-authority']).mode, 'check');
  assert.equal(parsePeerCompatibilityArguments(['--write-current-versions']).mode, 'write-current');
  assert.deepEqual(
    parsePeerCompatibilityArguments(['--check-managed-peer-rewrites', beforeManifestPath]),
    {
      beforeManifest: beforeManifestPath,
      mode: 'check-rewrites',
      tarball: undefined,
    },
  );
  assert.throws(
    () => parsePeerCompatibilityArguments(['--check-authority', '--tarball', tarballPath]),
    /tarball.*actual profile run/u,
  );
  assert.throws(() => parsePeerCompatibilityArguments(['--unknown']), /Unknown/u);
});

test('embeds deterministic consumer-owned capability fixtures for both package managers', async () => {
  const { createConsumerFileMap, resolvePeerProfiles } = await loadChecker();
  const authority = authorityFixture();
  const profile = resolvePeerProfiles(authority)[0];
  const packageManifest = JSON.parse(
    await readFile(new URL('../packages/lyra-ui/package.json', import.meta.url), 'utf8'),
  );

  for (const packageManager of ['pnpm', 'npm']) {
    const options = {
      authority,
      packageManager,
      profile,
      tarballSpecifier: `http://127.0.0.1:43123/lyra-00000000-0000-4000-8000-000000000000-${'a'.repeat(64)}.tgz`,
    };
    const first = createConsumerFileMap(options);
    const second = createConsumerFileMap(options);
    assert.deepEqual(first, second);
    assert.ok(first.has('package.json'));
    assert.ok(first.has('.npmrc'));
    assert.match(first.get('src/type-contract.ts'), /LyraChartPreloadOptions/u);
    assert.match(first.get('src/type-contract.ts'), /annotations: true/u);
    for (const consumerSource of [
      first.get('src/type-contract.ts'),
      first.get('src/node-contract.mjs'),
      first.get('src/browser.ts'),
    ]) {
      assert.doesNotMatch(consumerSource, /loadBoxPlotAndRegister/u);
      assert.doesNotMatch(consumerSource, /-loader\.js/u, 'consumers have no route to the internal peer loaders');
    }
    assert.match(
      first.get('src/browser.ts'),
      /import \{ BoxPlotController, BoxAndWiskers \} from '@sgratzl\/chartjs-chart-boxplot'/u,
    );
    assert.match(first.get('src/node-contract.mjs'), /preloadCharts\(\{ boxPlot: true \}\)/u);
    assert.match(first.get('src/node-contract.mjs'), /convertToHtml/u);
    assert.match(first.get('src/browser.ts'), /\[part="math"\] math/u);
    assert.ok(first.get('src/browser.ts').includes("hostileSource = '# Safe\\n\\n<script>"));
    assert.match(first.get('src/browser.ts'), /lr-docx-viewer/u);
    const registrationRoutes = [
      ...first.get('src/browser.ts').matchAll(/^import '@aceshooting\/lyra-ui\/(.+)';$/gmu),
    ].map((match) => `./${match[1]}`);
    assert.equal(registrationRoutes.length, 2, 'both tested browser components need registration imports');
    for (const route of registrationRoutes) {
      assert.ok(Object.hasOwn(packageManifest.exports, route), `${route} must be a published route`);
    }
    assert.match(first.get('src/browser.ts'), /DOMPurify/u);
    assert.match(first.get('src/browser.ts'), /annotationPlugin\.id === 'annotation'/u);
    assert.match(first.get('src/browser.ts'), /dataLabelsPlugin\.id === 'datalabels'/u);
    assert.match(first.get('src/browser.ts'), /zoomPlugin\.id === 'zoom'/u);
    assert.match(first.get('src/browser.ts'), /core\.Chart\.registry\.getPlugin\(annotationPlugin\.id\) === annotationPlugin/u);
    assert.match(first.get('src/browser.ts'), /core\.Chart\.registry\.getPlugin\(zoomPlugin\.id\) === zoomPlugin/u);
    assert.match(first.get('src/browser.ts'), /chart\.config\.plugins\[0\] === dataLabelsPlugin/u);
    assert.match(first.get('src/browser.ts'), /chart\.isPluginEnabled\('datalabels'\)/u);
    assert.match(first.get('src/browser.ts'), /formatterCalls > 0/u);
    assert.match(first.get('src/browser.ts'), /labelDraws > 0/u);
    assert.match(first.get('src/browser.ts'), /annotations: true/u);
    assert.match(first.get('src/browser.ts'), /preload\.annotations/u);
    assert.match(
      first.get('src/browser.ts'),
      /if \(window\.__LYRA_PEER_COMPATIBILITY__\?\.status === 'running'\)[\s\S]*status: 'passed'/u,
      'a prior global error must remain sticky when the main capability run resolves',
    );
    assert.match(first.get('scripts/run-browser.mjs'), /pipeline\(createReadStream\(file\), response\)/u);
    assert.match(first.get('scripts/run-browser.mjs'), /chromium\.launchServer/u);
    assert.match(first.get('scripts/run-browser.mjs'), /chromium\.connect\(browserServer\.wsEndpoint\(\)/u);
    assert.match(first.get('scripts/run-browser.mjs'), /await browserServer\.kill\(\)/u);
    assert.doesNotMatch(first.get('scripts/run-browser.mjs'), /bounded\([^\n]+browserServer\.kill/u);
    assert.match(first.get('scripts/run-browser.mjs'), /server\.closeAllConnections/u);
    assert.match(first.get('scripts/run-browser.mjs'), /cleanupError/u);
    assert.match(first.get('src/browser.ts'), /type: 'boxplot'/u);
    assert.match(first.get('src/browser.ts'), /controller\.constructor === BoxPlotController/u);
    assert.match(first.get('src/browser.ts'), /element\.constructor === BoxAndWiskers/u);
    assert.match(first.get('src/browser.ts'), /element\.inRange\(element\.x, element\.y, true\)/u);
    assert.match(first.get('src/browser.ts'), /boxPlotDrawCalls > 0/u);
    assert.match(first.get('src/fixtures.mjs'), /MINIMAL_DOCX_BASE64/u);
    const encodedDocx = /MINIMAL_DOCX_BASE64 = ([^;]+);/u.exec(
      first.get('src/fixtures.mjs'),
    );
    assert.ok(encodedDocx);
    const docxBytes = Buffer.from(JSON.parse(encodedDocx[1]), 'base64');
    assert.equal(docxBytes.length, 2_643);
    assert.equal(
      createHash('sha256').update(docxBytes).digest('hex'),
      '5bddf727bb151a0b37e650537f3f8363684ef619568f8b3fd5aa48cb7be7858d',
    );
    assert.doesNotMatch(
      [...first.values()].join('\n'),
      /(?:src\/components\/.*\/fixtures|minimal-docx-fixture\.js)/u,
    );
    for (const [name, source] of first) {
      if (!name.endsWith('.mjs')) continue;
      const syntax = spawnSync(process.execPath, ['--input-type=module', '--check'], {
        encoding: 'utf8',
        input: source,
      });
      assert.equal(syntax.status, 0, `${name} must parse as an ES module: ${syntax.stderr}`);
    }
  }
});

test('every fixture toolchain pin is a version the workspace lockfile resolves', async () => {
  const { toolchain } = JSON.parse(
    await readFile(new URL('./peer-compatibility-profiles.json', import.meta.url), 'utf8'),
  );
  const lockfile = await readFile(new URL('../pnpm-lock.yaml', import.meta.url), 'utf8');
  for (const [name, version] of Object.entries(toolchain)) {
    const key = name.startsWith('@') ? `'${name}@${version}'` : `${name}@${version}`;
    assert.ok(lockfile.includes(`\n  ${key}:`), `${name} ${version} is resolved by pnpm-lock.yaml`);
  }
});

test('synchronizes the fixture toolchain from the workspace dev ranges', async () => {
  const { synchronizeAuthorityCurrentVersions } = await loadChecker();
  const authority = authorityFixture();
  const packageManifest = packageManifestFixture();
  packageManifest.devDependencies.typescript = '^7.1.0';
  const synchronized = synchronizeAuthorityCurrentVersions({
    authority,
    packageManifest,
    lockfileText: lockfileFixture(),
    rootManifest: { packageManager: 'pnpm@12.4.2', devDependencies: { playwright: '^1.70.0', vite: '~9.0.1' } },
  });
  assert.deepEqual(synchronized.toolchain, { ...authorityFixture().toolchain, playwright: '1.70.0', typescript: '7.1.0', vite: '9.0.1' });
  assert.deepEqual(authority.toolchain, authorityFixture().toolchain, 'the input authority remains immutable');
});
