#!/usr/bin/env node

import assert from 'node:assert/strict';
import { execFileSync, spawnSync } from 'node:child_process';
import { copyFileSync, mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join } from 'node:path';
import test from 'node:test';
import { fileURLToPath } from 'node:url';

import {
  assertCleanWorktree,
  normalizeReleaseChangelog,
  PACKAGE_GENERATORS,
  releaseCommitSubject,
  releaseNextSteps,
  releasedPackages,
  releasePreparationSteps,
  stepHasScript,
} from './release-prepare.mjs';
import { validateCompanionPeerBumps, validateUnreleasedSources } from './changeset-release-plan.mjs';

const repoRoot = dirname(dirname(fileURLToPath(import.meta.url)));
const source = readFileSync(join(repoRoot, 'scripts/release-prepare.mjs'), 'utf8');
const render = (steps) => steps.map(([command, args]) => [command, ...args].join(' '));

for (const { scenario, bumps, mapVersion, uiVersion, docsVersion, mapPeer } of [
  {
    scenario: 'a joint UI, Docs, and compatible Map release',
    bumps: { 'lyra-ui': 'patch', 'lyra-docs': 'patch', 'lyra-map': 'minor' },
    mapVersion: '1.6.0',
    uiVersion: '31.2.1',
    docsVersion: '0.8.1',
    mapPeer: 'workspace:^1.5.2',
  },
  {
    scenario: 'a compatible Map-only release',
    bumps: { 'lyra-map': 'minor' },
    mapVersion: '1.6.0',
    uiVersion: '31.2.0',
    docsVersion: '0.8.0',
    mapPeer: 'workspace:^1.5.2',
  },
  {
    scenario: 'a Map release outside the UI peer range',
    bumps: { 'lyra-map': 'major' },
    mapVersion: '2.0.0',
    uiVersion: '31.2.1',
    docsVersion: '0.8.0',
    mapPeer: 'workspace:^2.0.0',
  },
]) {
  test(`Changesets honors the Map peer range for ${scenario}`, () => {
    const root = mkdtempSync(join(tmpdir(), 'lyra-release-peer-range-'));
    const writeJSON = (file, value) => writeFileSync(join(root, file), JSON.stringify(value));
    const readJSON = (file) => JSON.parse(readFileSync(join(root, file), 'utf8'));
    const mapName = '@aceshooting/lyra-map';
    const uiName = '@aceshooting/lyra-ui';
    const mapPeerMeta = { [mapName]: { optional: true } };
    try {
      writeJSON('package.json', { name: 'release-fixture', private: true });
      writeFileSync(join(root, 'pnpm-workspace.yaml'), 'packages:\n  - packages/*\n');
      mkdirSync(join(root, '.changeset'));
      const config = JSON.parse(readFileSync(join(repoRoot, '.changeset/config.json'), 'utf8'));
      // Version the fixture without needing its own installed changelog generator.
      writeJSON('.changeset/config.json', { ...config, changelog: false });
      const packages = {
        'lyra-ui': {
          version: '31.2.0',
          peerDependencies: { [mapName]: 'workspace:^1.5.2', '@aceshooting/lyra-translations': 'workspace:^' },
          peerDependenciesMeta: mapPeerMeta,
          devDependencies: { [mapName]: 'workspace:*' },
        },
        'lyra-ide': { version: '31.2.0', peerDependencies: { [uiName]: 'workspace:^' } },
        'lyra-translations': { version: '31.2.0', peerDependencies: { [uiName]: 'workspace:^' } },
        'lyra-map': { version: '1.5.2' },
        'lyra-docs': { version: '0.8.0', peerDependencies: { [uiName]: 'workspace:^' } },
      };
      for (const [name, manifest] of Object.entries(packages)) {
        const directory = `packages/${name}`;
        mkdirSync(join(root, directory), { recursive: true });
        writeJSON(`${directory}/package.json`, { name: `@aceshooting/${name}`, ...manifest });
      }
      const releases = Object.entries(bumps).map(([name, bump]) => `'@aceshooting/${name}': ${bump}`);
      writeFileSync(join(root, '.changeset/release.md'), ['---', ...releases, '---', '', 'Release fixture.', ''].join('\n'));

      const cli = fileURLToPath(import.meta.resolve('@changesets/cli/bin.js'));
      const result = spawnSync(process.execPath, [cli, 'version'], { cwd: root, encoding: 'utf8' });
      assert.equal(result.status, 0, `${result.stdout}\n${result.stderr}`);
      const manifests = Object.keys(packages).map(name => readJSON(`packages/${name}/package.json`));
      assert.deepEqual(Object.fromEntries(manifests.map(({ name, version }) => [name, version])), {
        [uiName]: uiVersion,
        '@aceshooting/lyra-ide': uiVersion,
        '@aceshooting/lyra-translations': uiVersion,
        [mapName]: mapVersion,
        '@aceshooting/lyra-docs': docsVersion,
      });
      const ui = manifests.find(({ name }) => name === uiName);
      assert.equal(ui.peerDependencies[mapName], mapPeer);
      assert.deepEqual(ui.peerDependenciesMeta, mapPeerMeta);
      assert.equal(ui.devDependencies[mapName], 'workspace:*');
    } finally {
      rmSync(root, { recursive: true, force: true });
    }
  });
}

test('independent generated-UI release builds public declaration prerequisites without bumping them', () => {
  const steps = render(releasePreparationSteps(['@aceshooting/lyra-gen']));
  assert.deepEqual(steps.slice(0, 2), [
    'pnpm --filter @aceshooting/lyra-map run build',
    'pnpm --filter @aceshooting/lyra-ui run build',
  ]);
  assert.ok(steps.includes('pnpm --filter @aceshooting/lyra-gen --if-present run build'));
  assert.ok(steps.includes('pnpm --filter @aceshooting/lyra-ui --if-present run manifest:companions'));
  assert.ok(!steps.some(step => step.includes('--filter @aceshooting/lyra-ui --if-present') && !step.endsWith('run manifest:companions')));
  assert.ok(!steps.some(step => step.includes('sync-plugin-version')));
});

test('live-chat release builds its UI and Gen declarations first and prepares after both', () => {
  const live = 'pnpm --filter @aceshooting/lyra-live --if-present run build';
  const steps = render(releasePreparationSteps(['@aceshooting/lyra-live']));
  assert.deepEqual(steps.slice(0, 3), [
    'pnpm --filter @aceshooting/lyra-map run build',
    'pnpm --filter @aceshooting/lyra-ui run build',
    'pnpm --filter @aceshooting/lyra-gen run build',
  ]);
  assert.ok(steps.includes(live));
  assert.ok(!steps.some(step => step.includes('sync-plugin-version')));
  for (const released of [
    ['@aceshooting/lyra-live', '@aceshooting/lyra-ui', '@aceshooting/lyra-gen'],
    ['@aceshooting/lyra-ui', '@aceshooting/lyra-live'],
  ]) {
    const lines = render(releasePreparationSteps(released));
    assert.equal(lines.filter(line => line === live).length, 1);
    for (const before of ['./package.sh', 'node packages/lyra-gen/scripts/measure-bundles.mjs --refresh-versions']) {
      assert.ok(lines.indexOf(before) >= 0 && lines.indexOf(before) < lines.indexOf(live), `${before} precedes lyra-live`);
    }
  }
});

function indexAfter(lines, line, after = -1) {
  const index = lines.indexOf(line, after + 1);
  assert.ok(index > after, `${line} must follow its required predecessor`);
  return index;
}

for (const released of [
  ['@aceshooting/lyra-docs', '@aceshooting/lyra-ui'],
  ['@aceshooting/lyra-ui', '@aceshooting/lyra-docs'],
  ['@aceshooting/lyra-docs'],
  ['@aceshooting/lyra-map', '@aceshooting/lyra-ui', '@aceshooting/lyra-docs'],
  ['@aceshooting/lyra-docs', '@aceshooting/lyra-map', '@aceshooting/lyra-ui'],
  ['@aceshooting/lyra-ui'],
  ['@aceshooting/lyra-gen'],
  ['@aceshooting/lyra-ui', '@aceshooting/lyra-gen'],
  ['@aceshooting/lyra-gen', '@aceshooting/lyra-ui'],
  ['@aceshooting/lyra-map'],
]) {
  test(`release preparation builds clean prerequisites for ${released.join(', ')}`, () => {
    const root = mkdtempSync(join(tmpdir(), 'lyra-release-build-order-'));
    try {
      const ui = join(root, 'packages/lyra-ui');
      const docs = join(root, 'packages/lyra-docs');
      const map = join(root, 'packages/lyra-map');
      const gen = join(root, 'packages/lyra-gen');
      const uiReleased = released.includes('@aceshooting/lyra-ui');
      const genReleased = released.includes('@aceshooting/lyra-gen');
      const refreshGen = uiReleased || genReleased;
      const needsUI = refreshGen || released.includes('@aceshooting/lyra-docs');
      mkdirSync(map, { recursive: true });
      writeFileSync(join(map, 'package.json'), JSON.stringify({
        name: '@aceshooting/lyra-map', version: '1.0.0',
        scripts: { build: 'node ../../fixture.mjs map' },
      }));
      mkdirSync(ui, { recursive: true });
      mkdirSync(docs, { recursive: true });
      mkdirSync(join(gen, 'scripts'), { recursive: true });
      writeFileSync(join(gen, 'metadata.json'), '"current"');
      // Source metadata starts at the unchanged version; the released UI generator updates it.
      writeFileSync(join(ui, 'metadata.json'), '"current"');
      writeFileSync(join(root, 'package.json'), JSON.stringify({
        private: true,
        packageManager: JSON.parse(readFileSync(join(repoRoot, 'package.json'), 'utf8')).packageManager,
      }));
      writeFileSync(join(root, 'pnpm-workspace.yaml'), "packages:\n  - 'packages/*'\n");
      writeFileSync(join(ui, 'package.json'), JSON.stringify({
        name: '@aceshooting/lyra-ui', version: '1.0.0',
        scripts: {
          'package-metadata': 'node ../../fixture.mjs metadata',
          build: 'node ../../fixture.mjs ui',
          'component-quality': 'node ../../fixture.mjs quality',
        },
      }));
      writeFileSync(join(docs, 'package.json'), JSON.stringify({
        name: '@aceshooting/lyra-docs', version: '1.0.0',
        scripts: { build: 'node ../../fixture.mjs docs' },
      }));
      writeFileSync(join(gen, 'package.json'), JSON.stringify({
        name: '@aceshooting/lyra-gen', version: '1.0.0',
        scripts: { 'package-metadata': 'node ../../fixture.mjs gen-metadata', build: 'node ../../fixture.mjs gen' },
      }));
      writeFileSync(join(gen, 'scripts/measure-bundles.mjs'), "import '../../../fixture.mjs';\n");
      const packageVersions = [map, ui, docs, gen].map(directory => readFileSync(join(directory, 'package.json'), 'utf8'));
      writeFileSync(join(root, 'fixture.mjs'), `
import assert from 'node:assert/strict';
import { appendFileSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs';
const root = new URL('./', import.meta.url);
const ui = new URL('packages/lyra-ui/', root);
const metadata = new URL('metadata.json', ui);
const declaration = new URL('dist/localization.d.ts', ui);
const gen = new URL('packages/lyra-gen/', root);
const quality = new URL('component-integration.json', ui);
const task = process.argv[2];
if (task === 'metadata') writeFileSync(metadata, '"released"');
if (task === 'gen-metadata') writeFileSync(new URL('metadata.json', gen), '"released"');
if (task === 'map') {
  mkdirSync(new URL('packages/lyra-map/dist/', root), { recursive: true });
  writeFileSync(new URL('packages/lyra-map/dist/index.d.ts', root), 'map declarations');
}
if (task === 'ui') {
  assert.equal(readFileSync(new URL('packages/lyra-map/dist/index.d.ts', root), 'utf8'), 'map declarations');
  mkdirSync(new URL('dist/', ui), { recursive: true });
  writeFileSync(declaration, JSON.stringify({ metadata: JSON.parse(readFileSync(metadata)) }));
}
if (task === 'docs' || task === 'quality') {
  assert.equal(JSON.parse(readFileSync(declaration)).metadata, process.env.EXPECTED_METADATA);
}
if (task === 'quality') writeFileSync(quality, readFileSync(declaration));
if (task === 'packaged') {
  assert.deepEqual(JSON.parse(readFileSync(quality)), JSON.parse(readFileSync(declaration)));
}
if (task === 'gen') {
  mkdirSync(new URL('dist/', gen), { recursive: true });
  writeFileSync(new URL('dist/ui-input.json', gen), readFileSync(declaration));
}
if (task === '--refresh-versions') {
  assert.equal(process.argv.length, 3);
  const built = JSON.parse(readFileSync(new URL('dist/ui-input.json', gen)));
  assert.deepEqual(built, JSON.parse(readFileSync(declaration)));
  assert.equal(built.metadata, process.env.EXPECTED_METADATA);
  assert.equal(JSON.parse(readFileSync(new URL('metadata.json', gen))), process.env.EXPECTED_GEN_METADATA);
}
appendFileSync(new URL('steps.log', root), task + '\\n');
`);
      for (const script of [
        'update-framework-recipe-versions', 'sync-plugin-version', 'update-readme-status',
      ]) {
        mkdirSync(join(root, 'scripts'), { recursive: true });
        writeFileSync(join(root, 'scripts', `${script}.mjs`), '');
      }
      writeFileSync(join(root, 'package.sh'), '#!/bin/sh\nexec node fixture.mjs packaged\n', { mode: 0o755 });
      for (const [command, args] of releasePreparationSteps(released)) {
        const result = spawnSync(command === 'node' ? process.execPath : command, args, {
          cwd: root,
          env: {
            ...process.env,
            EXPECTED_METADATA: uiReleased ? 'released' : 'current',
            EXPECTED_GEN_METADATA: genReleased ? 'released' : 'current',
          },
          encoding: 'utf8',
        });
        assert.equal(result.status, 0,
          `${[command, ...args].join(' ')} failed:\n${result.stdout}\n${result.stderr}`);
      }
      const tasks = readFileSync(join(root, 'steps.log'), 'utf8').trim().split('\n');
      assert.equal(tasks.filter(task => task === 'map').length, 1);
      if (needsUI) assert.ok(tasks.indexOf('map') < tasks.indexOf('ui'), 'map declarations exist before UI builds');
      assert.equal(tasks.filter(task => task === 'docs').length, released.includes('@aceshooting/lyra-docs') ? 1 : 0);
      if (released.includes('@aceshooting/lyra-docs')) {
        assert.ok(tasks.indexOf('ui') < tasks.indexOf('docs'), 'UI declarations exist before docs builds');
      }
      assert.equal(tasks.filter(task => task === 'ui').length, needsUI ? 1 : 0,
        'each build prerequisite is prepared once');
      assert.equal(tasks.filter(task => task === 'quality').length, uiReleased ? 1 : 0);
      assert.equal(tasks.filter(task => task === 'packaged').length, uiReleased ? 1 : 0);
      assert.equal(tasks.filter(task => task === 'metadata').length, uiReleased ? 1 : 0,
        'an unchanged prerequisite is built without regenerating its release metadata');
      assert.equal(tasks.filter(task => task === 'gen').length, refreshGen ? 1 : 0,
        'Gen builds once after final UI, only when either package releases');
      assert.equal(tasks.filter(task => task === '--refresh-versions').length, refreshGen ? 1 : 0);
      if (refreshGen) {
        assert.ok(tasks.indexOf('gen') > tasks.lastIndexOf('ui'));
        assert.ok(tasks.indexOf('--refresh-versions') > tasks.indexOf('gen'));
      }
      assert.equal(tasks.filter(task => task === 'gen-metadata').length, genReleased ? 1 : 0);
      assert.equal(JSON.parse(readFileSync(join(gen, 'metadata.json'))), genReleased ? 'released' : 'current');
      assert.equal(JSON.parse(readFileSync(join(ui, 'metadata.json'))), uiReleased ? 'released' : 'current');
      assert.deepEqual([map, ui, docs, gen].map(directory => readFileSync(join(directory, 'package.json'), 'utf8')), packageVersions,
        'preparation preserves package versions after the separate version bump');
    } finally {
      rmSync(root, { recursive: true, force: true });
    }
  });
}

test('CDN preparation builds each bundled companion before packaging the CDN', () => {
  const cdn = '@aceshooting/lyra-cdn';
  const companions = ['lyra-map', 'lyra-ui', 'lyra-translations', 'lyra-3d', 'lyra-gen', 'lyra-docs', 'lyra-live'];
  for (const released of [[cdn], [cdn, ...companions.map(name => `@aceshooting/${name}`)]]) {
    const steps = render(releasePreparationSteps(released));
    const build = name => {
      const pkg = `@aceshooting/${name}`;
      const step = `pnpm --filter ${pkg}${released.includes(pkg) ? ' --if-present' : ''} run build`;
      assert.equal(steps.filter(command => command === step).length, 1, step);
      return steps.indexOf(step);
    };
    const cdnBuild = build('lyra-cdn');
    for (const name of companions) assert.ok(build(name) < cdnBuild, name);
    assert.ok(build('lyra-map') < build('lyra-ui'));
    for (const name of ['lyra-translations', 'lyra-gen', 'lyra-docs', 'lyra-live']) {
      assert.ok(build('lyra-ui') < build(name), `lyra-ui precedes ${name}`);
    }
    assert.ok(build('lyra-gen') < build('lyra-live'));
  }
});

test('fixed-group release orders lyra-ui before lyra-translations and builds lyra-live before lyra-cdn', () => {
  const fixedGroup = [
    '@aceshooting/lyra-cdn',
    '@aceshooting/lyra-ide',
    '@aceshooting/lyra-translations',
    '@aceshooting/lyra-ui',
  ];
  const steps = render(releasePreparationSteps(fixedGroup));
  const uiBuild = steps.indexOf('pnpm --filter @aceshooting/lyra-ui --if-present run build');
  const translationsBuild = steps.indexOf('pnpm --filter @aceshooting/lyra-translations --if-present run build');
  const liveBuild = steps.indexOf('pnpm --filter @aceshooting/lyra-live run build');
  const cdnBuild = steps.indexOf('pnpm --filter @aceshooting/lyra-cdn --if-present run build');
  assert.ok(uiBuild >= 0 && translationsBuild > uiBuild, 'lyra-ui builds before lyra-translations');
  assert.ok(liveBuild >= 0 && cdnBuild > liveBuild, 'lyra-live builds before lyra-cdn');
  assert.ok(translationsBuild < cdnBuild, 'lyra-translations builds before lyra-cdn');
  const cdnManifest = JSON.parse(readFileSync(join(repoRoot, 'packages/lyra-cdn/package.json'), 'utf8'));
  for (const dep of [
    '@aceshooting/lyra-ui',
    '@aceshooting/lyra-translations',
    '@aceshooting/lyra-gen',
    '@aceshooting/lyra-docs',
    '@aceshooting/lyra-live',
    '@aceshooting/lyra-map',
    '@aceshooting/lyra-3d',
    '@aceshooting/lyra-flags',
  ]) {
    assert.equal(cdnManifest.devDependencies?.[dep], 'workspace:*', `lyra-cdn devDependencies must declare ${dep}`);
  }
});

test('companion workspace:^ peer jumps fail closed on non-breaking companion bumps', () => {
  const workspace = [
    { name: '@aceshooting/lyra-ui', version: '38.4.0' },
    { name: '@aceshooting/lyra-gen', version: '2.5.0', peerDependencies: { '@aceshooting/lyra-ui': 'workspace:^' } },
    { name: '@aceshooting/lyra-live', version: '0.3.0', peerDependencies: { '@aceshooting/lyra-ui': 'workspace:^', '@aceshooting/lyra-gen': 'workspace:^' } },
    { name: '@aceshooting/lyra-docs', version: '0.11.0', peerDependencies: { '@aceshooting/lyra-ui': 'workspace:^' } },
  ];
  assert.throws(
    () => validateCompanionPeerBumps({
      releases: [
        { name: '@aceshooting/lyra-ui', type: 'major', oldVersion: '38.4.0', newVersion: '39.0.0' },
        { name: '@aceshooting/lyra-gen', type: 'minor', oldVersion: '2.5.0', newVersion: '2.6.0' },
        { name: '@aceshooting/lyra-live', type: 'patch', oldVersion: '0.3.0', newVersion: '0.3.1' },
        { name: '@aceshooting/lyra-docs', type: 'minor', oldVersion: '0.11.0', newVersion: '0.12.0' },
      ],
    }, workspace),
    /@aceshooting\/lyra-gen[\s\S]*bump @aceshooting\/lyra-gen as major[\s\S]*@aceshooting\/lyra-live[\s\S]*bump @aceshooting\/lyra-live as minor/u,
  );
  assert.doesNotThrow(() => validateCompanionPeerBumps({
    releases: [
      { name: '@aceshooting/lyra-ui', type: 'major', oldVersion: '38.4.0', newVersion: '39.0.0' },
      { name: '@aceshooting/lyra-gen', type: 'major', oldVersion: '2.5.0', newVersion: '3.0.0' },
      { name: '@aceshooting/lyra-live', type: 'minor', oldVersion: '0.3.0', newVersion: '0.4.0' },
      { name: '@aceshooting/lyra-docs', type: 'minor', oldVersion: '0.11.0', newVersion: '0.12.0' },
    ],
  }, workspace));
});

test('a package whose shipped source changed since its last tag needs a planned release', () => {
  const workspace = [
    { name: '@aceshooting/lyra-ui', version: '38.4.0' },
    { name: '@aceshooting/lyra-map', version: '2.3.2' },
    { name: 'root-tooling', version: '1.0.0', private: true },
  ];
  const plan = (...names) => ({ releases: names.map((name) => ({ name, type: 'patch' })) });
  const changed = (files) => (tag, directories) => {
    assert.equal(tag, 'lyra-map@2.3.2');
    assert.ok(directories.includes('packages/lyra-map/src'));
    return files;
  };
  const check = (status, files) => () => validateUnreleasedSources(status, workspace, changed(files));
  assert.throws(check(plan('@aceshooting/lyra-ui'), ['packages/lyra-map/src/pmtiles.mjs']), /lyra-map: 1 shipped source file/u);
  assert.throws(
    check({ releases: [...plan('@aceshooting/lyra-ui').releases, { name: '@aceshooting/lyra-map', type: 'none' }] }, ['packages/lyra-map/src/pmtiles.mjs']),
    /need a changeset/u,
  );
  assert.throws(check(plan('@aceshooting/lyra-ui'), null), /release tag lyra-map@2\.3\.2 is missing/u);
  assert.doesNotThrow(check(plan('@aceshooting/lyra-ui'), ['packages/lyra-map/src/scene/bridge.test.mjs']));
  assert.doesNotThrow(check(plan('@aceshooting/lyra-ui', '@aceshooting/lyra-map'), ['packages/lyra-map/src/pmtiles.mjs']));
});

test('build inputs outside src count as shipped source', () => {
  const root = fileURLToPath(new URL('..', import.meta.url));
  for (const [name, file, other] of [
    ['lyra-map', 'scripts/worker-transform.mjs', 'scripts/browser-test.mjs'],
    ['lyra-cdn', 'scripts/lyra-ui.loader.mjs', 'scripts/smoke.mjs'],
    ['lyra-docs', 'scripts/engine/source.mjs', 'scripts/engine/source.test.mjs'],
    ['lyra-flags', 'index.js', 'scripts/generate-index.test.mjs'],
    ['lyra-translations', 'scripts/package-exports.mjs', 'scripts/coverage.mjs'],
  ]) {
    const check = (candidate) => () => validateUnreleasedSources({ releases: [] }, [{ name: `@aceshooting/${name}`, version: '1.0.0' }],
      (_tag, pathspecs) => execFileSync('git', ['ls-files', '-z', '--', ...pathspecs], { cwd: root, encoding: 'utf8' })
        .split('\0').filter((path) => path === `packages/${name}/${candidate}`));
    assert.throws(check(file), /1 shipped source file/u, file);
    assert.doesNotThrow(check(other), other);
  }
});

test('release preparation runs every per-package generator in dependency order', () => {
  const lines = render(releasePreparationSteps(['@aceshooting/lyra-ui']));
  let cursor = -1;
  for (const script of PACKAGE_GENERATORS) {
    cursor = indexAfter(lines, `pnpm --filter @aceshooting/lyra-ui --if-present run ${script}`, cursor);
  }
  assert.deepEqual(PACKAGE_GENERATORS, [
    'archive-changelog',
    'package-metadata',
    'manifest',
    'component-inventory',
    'tag-aliases',
    'manifest',
    'component-metadata:history',
    'registrations',
    'manifest',
    'component-inventory',
    'visual-manifest',
    'autoloader-manifest',
    'registration-graph',
    'scoped-definitions',
    'events',
    'testing-event-registry',
    'default-string-slices',
    'translation-slices',
    'locale-manifest',
    'framework-types',
    'design-tokens',
    'manifest:companions',
    'generate-editor-data',
    'build',
    'component-quality',
  ]);
});

test('release preparation skips only optional scripts that the package does not declare', () => {
  const packages = [{ name: '@aceshooting/lyra-ide', scripts: { build: 'x' } }];
  const optional = (name, script) => stepHasScript(['--filter', name, '--if-present', 'run', script], packages);
  assert.equal(optional('@aceshooting/lyra-ide', 'build'), true);
  assert.equal(optional('@aceshooting/lyra-ide', 'manifest'), false);
  assert.throws(() => optional('@aceshooting/typo', 'build'), /unknown package/u);
  assert.equal(stepHasScript(['--filter', '@aceshooting/lyra-ide', 'run', 'manifest'], packages), true, 'a required script still fails in pnpm');
  assert.equal(stepHasScript(['scripts/update-readme-status.mjs'], packages), true);
  const ui = releasePreparationSteps(['@aceshooting/lyra-ui']).filter(([, args]) => args.includes('@aceshooting/lyra-ui') && args.includes('--if-present'));
  assert.deepEqual(ui.filter(([, args]) => !stepHasScript(args)), [], 'lyra-ui declares every generator');
});

test('release preparation regenerates the component inventory after the bump stamps deprecation versions', () => {
  const metadata = PACKAGE_GENERATORS.indexOf('component-metadata:history');
  const manifest = PACKAGE_GENERATORS.indexOf('manifest', metadata + 1);
  const inventory = PACKAGE_GENERATORS.indexOf('component-inventory', manifest + 1);
  assert.ok(metadata > 0 && manifest > metadata, 'component metadata precedes the manifest refresh');
  assert.ok(inventory > manifest, 'the inventory follows the stamped metadata and manifest');
});

test('release preparation refreshes immutable release history between manifest generations', () => {
  const lines = render(releasePreparationSteps(['@aceshooting/lyra-ui']));
  const manifest = indexAfter(lines, 'pnpm --filter @aceshooting/lyra-ui --if-present run manifest');
  const inventory = indexAfter(lines, 'pnpm --filter @aceshooting/lyra-ui --if-present run component-inventory', manifest);
  const aliases = indexAfter(lines, 'pnpm --filter @aceshooting/lyra-ui --if-present run tag-aliases', inventory);
  const aliasManifest = indexAfter(lines, 'pnpm --filter @aceshooting/lyra-ui --if-present run manifest', aliases);
  const history = indexAfter(lines, 'pnpm --filter @aceshooting/lyra-ui --if-present run component-metadata:history', aliasManifest);
  const registrations = indexAfter(lines, 'pnpm --filter @aceshooting/lyra-ui --if-present run registrations', history);
  const refreshedManifest = indexAfter(lines, 'pnpm --filter @aceshooting/lyra-ui --if-present run manifest', registrations);
  indexAfter(lines, 'pnpm --filter @aceshooting/lyra-ui --if-present run component-inventory', refreshedManifest);
});

test('hosted source preparation reconciles release history inside a single regen pass', () => {
  const lines = readFileSync(join(repoRoot, '.github/workflows/prepare-artifacts.yml'), 'utf8')
    .split('\n').map(line => line.trim());
  const sourceStep = indexAfter(lines, '- name: Reconcile release history and generate source');
  const nextStep = indexAfter(lines, '- name: Apply explicitly reviewed source-contract enrollment', sourceStep);
  const stepLines = lines.slice(sourceStep, nextStep);
  assert.ok(stepLines.includes('run: ./scripts/regen.sh --with-history'));
  assert.ok(
    !stepLines.some((line) => line === 'pnpm manifest' || line.includes('component-metadata:history')),
    'prepare-artifacts.yml must not duplicate manifest/history passes ahead of regen.sh --with-history',
  );
  const regenLines = readFileSync(join(repoRoot, 'scripts/regen.sh'), 'utf8')
    .split('\n').map((line) => line.trim());
  const manifest = indexAfter(regenLines, 'pnpm manifest');
  const inventory = indexAfter(regenLines, 'pnpm --filter @aceshooting/lyra-ui component-inventory', manifest);
  const aliasManifest = indexAfter(regenLines, 'pnpm manifest', inventory);
  const history = indexAfter(regenLines, 'pnpm --filter @aceshooting/lyra-ui component-metadata:history', aliasManifest);
  indexAfter(regenLines, 'pnpm registrations', history);
});

test('release preparation fetches published tags before bumping and refuses conflicting local tags', () => {
  const root = mkdtempSync(join(tmpdir(), 'lyra-release-tags-'));
  const remote = join(root, 'remote');
  const checkout = join(root, 'checkout');
  const bin = join(root, 'bin');
  const git = (cwd, args) => execFileSync('git', args, { cwd, encoding: 'utf8', stdio: ['ignore', 'pipe', 'pipe'] });
  try {
    mkdirSync(remote);
    mkdirSync(bin);
    for (const directory of ['scripts', 'packages/lyra-ui/scripts/lib', '.github', '.changeset']) {
      mkdirSync(join(remote, directory), { recursive: true });
    }
    for (const file of [
      'scripts/release-prepare.mjs',
      'scripts/release-integrity.mjs',
      'scripts/release-artifacts.mjs',
      'scripts/check-node-version.mjs',
      'packages/lyra-ui/scripts/is-main-module.mjs',
      'packages/lyra-ui/scripts/check-companion-peer-floors.mjs',
      'packages/lyra-ui/scripts/lib/package-exports.mjs',
      'packages/lyra-ui/scripts/companion-manifests.mjs',
      'packages/lyra-ui/scripts/packed-manifest.mjs',
      '.github/release-qualification.json',
      '.nvmrc',
    ]) {
      copyFileSync(join(repoRoot, file), join(remote, file));
    }
    writeFileSync(join(remote, 'scripts/changeset-release-plan.mjs'), '');
    writeFileSync(join(remote, '.changeset/release.md'), "---\n'@aceshooting/lyra-ui': patch\n---\n\nRelease fixture.\n");
    writeFileSync(join(remote, 'packages/lyra-ui/package.json'), JSON.stringify({
      name: '@aceshooting/lyra-ui', version: '24.0.0', private: false,
    }));
    git(remote, ['init', '--initial-branch=main']);
    git(remote, ['config', 'user.name', 'Release fixture']);
    git(remote, ['config', 'user.email', 'release@example.invalid']);
    git(remote, ['add', '.']);
    git(remote, ['commit', '-m', 'Release fixture']);
    git(root, ['clone', '--no-tags', remote, checkout]);
    git(remote, ['tag', '-a', 'lyra-ui@24.0.0', '-m', 'Published release']);
    assert.equal(git(checkout, ['tag', '--list', 'lyra-ui@24.0.0']).trim(), '');
    writeFileSync(join(bin, 'pnpm'), `#!/bin/sh
if git rev-parse --verify --quiet refs/tags/lyra-ui@24.0.0 >/dev/null; then
  echo TAG_VISIBLE_BEFORE_BUMP
else
  echo TAG_MISSING_BEFORE_BUMP
fi
exit 73
`, { mode: 0o755 });
    const result = spawnSync(process.execPath, ['scripts/release-prepare.mjs'], {
      cwd: checkout,
      env: { ...process.env, PATH: `${bin}:${process.env.PATH}` },
      encoding: 'utf8',
    });
    assert.equal(result.status, 1, 'the fixture intentionally stops before a real version bump');
    assert.match(result.stdout, /TAG_VISIBLE_BEFORE_BUMP/u, result.stderr);
    assert.doesNotMatch(result.stdout, /TAG_MISSING_BEFORE_BUMP/u);
    assert.equal(git(checkout, ['rev-parse', 'lyra-ui@24.0.0^{}']).trim(), git(remote, ['rev-parse', 'HEAD']).trim());
    assert.equal(git(checkout, ['status', '--porcelain']).trim(), '');
    git(checkout, ['config', 'user.name', 'Release fixture']);
    git(checkout, ['config', 'user.email', 'release@example.invalid']);
    git(checkout, ['tag', '--force', '-a', 'lyra-ui@24.0.0', '-m', 'Conflicting local annotation']);
    const localTag = git(checkout, ['rev-parse', 'refs/tags/lyra-ui@24.0.0']).trim();
    const conflict = spawnSync(process.execPath, ['scripts/release-prepare.mjs'], {
      cwd: checkout,
      env: { ...process.env, PATH: `${bin}:${process.env.PATH}` },
      encoding: 'utf8',
    });
    assert.equal(conflict.status, 1);
    assert.match(conflict.stderr, /Command failed: git fetch/u);
    assert.doesNotMatch(conflict.stdout, /pnpm changeset version/u);
    assert.equal(git(checkout, ['rev-parse', 'refs/tags/lyra-ui@24.0.0']).trim(), localTag);
    assert.equal(git(checkout, ['status', '--porcelain']).trim(), '');
  } finally {
    rmSync(root, { recursive: true, force: true });
  }
});

test('a lyra-ui release packages references after measuring component quality and syncing the plugin', () => {
  const lines = render(releasePreparationSteps(['@aceshooting/lyra-ui', '@aceshooting/lyra-flags']));
  const lastQuality = lines.lastIndexOf('pnpm --filter @aceshooting/lyra-flags --if-present run component-quality');
  const recipes = indexAfter(lines, 'node scripts/update-framework-recipe-versions.mjs', lastQuality);
  const sync = indexAfter(lines, 'node scripts/sync-plugin-version.mjs', recipes);
  const build = indexAfter(lines, 'pnpm --filter @aceshooting/lyra-ui --if-present run build');
  const measure = indexAfter(lines, 'pnpm --filter @aceshooting/lyra-ui --if-present run component-quality', build);
  const pack = indexAfter(lines, './package.sh', Math.max(sync, measure));
  const readme = indexAfter(lines, 'node scripts/update-readme-status.mjs', pack);
  assert.equal(readme, lines.length - 1, 'the README status update is the final step');
});

test('a companion-only release leaves the lyra-ui plugin untouched', () => {
  for (const name of ['@aceshooting/lyra-flags', '@aceshooting/lyra-docs']) {
    const lines = render(releasePreparationSteps([name]));
    assert.ok(!lines.includes('node scripts/update-framework-recipe-versions.mjs'));
    assert.ok(!lines.includes('node scripts/sync-plugin-version.mjs'));
    assert.ok(!lines.includes('./package.sh'));
    assert.equal(lines.at(-1), 'node scripts/update-readme-status.mjs');
  }
});

test('release preparation never lints, tests, packs, commits, tags, or pushes', () => {
  const lines = render(releasePreparationSteps(['@aceshooting/lyra-ui', '@aceshooting/lyra-flags']));
  for (const line of lines) {
    assert.doesNotMatch(line, /\brun (?:lint(?:\b|:)|test(?:\b|:)|check:)|\bpack\b|publish/u, line);
  }
  const executable = source.replace(/^\s*(\/\/|\*|\/\*\*).*$/gmu, '');
  assert.doesNotMatch(executable, /\['(commit|tag|push|add)'/u);
  assert.doesNotMatch(executable, /'gh'/u);
  assert.doesNotMatch(executable, /'(lint|test|pack)'\]/u);
});

test('release preparation checks the exact Node patch and a clean tree before bumping', () => {
  const nodeCheck = source.indexOf('await checkNodeVersionAtRoot(repoRoot)');
  const cleanTree = source.indexOf("assertCleanWorktree(git(['status', '--porcelain']))");
  const bump = source.indexOf("run('pnpm', ['changeset', 'version'])");
  const normalize = source.indexOf('normalizeReleaseChangelog(changelog, version)');
  const install = source.indexOf("run('pnpm', ['install'])");
  const floors = source.indexOf('await raiseCompanionPeerFloors(repoRoot,');
  const generators = source.indexOf('releasePreparationSteps(released.map');
  assert.ok(normalize < floors && floors < install,
    'companion peer floors are raised after the bump and before the lockfile refresh');
  assert.ok(nodeCheck > 0 && nodeCheck < cleanTree, 'the exact Node patch is checked first');
  assert.ok(cleanTree < bump, 'a dirty tree is refused before the bump');
  assert.ok(bump < normalize && normalize < install && install < generators,
    'new release notes are normalized after the bump and before archival and packaging');

  assert.doesNotThrow(() => assertCleanWorktree(''));
  assert.throws(() => assertCleanWorktree(' M README.md\n'), /Working tree is not clean[\s\S]*README\.md/u);
});

test('new release notes normalize blank indentation without changing Markdown or published history', () => {
  for (const eol of ['\n', '\r\n']) {
    const preamble = ['# Changelog', '  ', ''].join(eol);
    const current = [
      '## 25.5.0', '', '### Minor Changes', '',
      '- abc123: First paragraph.', '  ', '  Second paragraph.  ', '\t',
      '    nestedExample();', ' \t ', '  Final paragraph.', '', '',
    ].join(eol);
    const expected = [
      '## 25.5.0', '', '### Minor Changes', '',
      '- abc123: First paragraph.', '', '  Second paragraph.  ', '',
      '    nestedExample();', '', '  Final paragraph.', '', '',
    ].join(eol);
    const published = ['## 25.4.0', '', '- Published paragraph.', '  ', '  Prior continuation.', ''].join(eol);
    const normalized = normalizeReleaseChangelog(preamble + current + published, '25.5.0');
    assert.equal(normalized, preamble + expected + published);
    assert.equal(normalizeReleaseChangelog(normalized, '25.5.0'), normalized);
    assert.equal(normalizeReleaseChangelog(preamble + current, '25.5.0'), preamble + expected);
  }
});

test('release changelog normalization rejects missing and duplicate exact release headings', () => {
  assert.throws(() => normalizeReleaseChangelog('# Changelog\n\n## 25.5.01\n', '25.5.0'),
    /Expected exactly one changelog heading for 25\.5\.0; found 0/u);
  assert.throws(() => normalizeReleaseChangelog('## 25.5.0\n\n## 25.5.0\n', '25.5.0'),
    /Expected exactly one changelog heading for 25\.5\.0; found 2/u);
});

test('the released set is the publishable version delta, with stable release tags', () => {
  const before = new Map([
    ['packages/lyra-ui', '21.2.0'],
    ['packages/lyra-flags', '2.3.0'],
    ['packages/private-tool', '1.0.0'],
  ]);
  const after = [
    { directory: 'packages/lyra-ui', name: '@aceshooting/lyra-ui', version: '22.0.0', private: false },
    { directory: 'packages/lyra-flags', name: '@aceshooting/lyra-flags', version: '2.3.0', private: false },
    { directory: 'packages/private-tool', name: 'private-tool', version: '1.1.0', private: true },
  ];
  const released = releasedPackages(before, after);
  assert.deepEqual(
    released.map(({ name, previousVersion, version, tag }) => ({ name, previousVersion, version, tag })),
    [{ name: '@aceshooting/lyra-ui', previousVersion: '21.2.0', version: '22.0.0', tag: 'lyra-ui@22.0.0' }],
  );
  assert.equal(releaseCommitSubject(released), 'chore(release): @aceshooting/lyra-ui@22.0.0');
  assert.throws(
    () => releasedPackages(before, [{ ...after[0], version: '22.0.0-next.0' }]),
    /Unsupported release tag/u,
  );
});

test('the closing guidance names every qualification workflow to dispatch on the release commit', () => {
  const text = releaseNextSteps([{ name: '@aceshooting/lyra-ui', version: '22.0.0' }]);
  assert.match(text, /pnpm release:budgets/u);
  assert.match(text, /git commit -m "chore\(release\): @aceshooting\/lyra-ui@22\.0\.0"/u);
  for (const workflow of ['test-all-browsers.yml', 'full-engine.yml', 'quality-tools.yml']) {
    assert.match(text, new RegExp(`gh workflow run ${workflow.replace('.', '\\.')} --ref main`, 'u'), `${workflow} is dispatched on the release commit`);
  }
  assert.match(text, /Quality tools/u);
  assert.ok(text.indexOf('quality-tools.yml') < text.indexOf('gh workflow run release.yml --ref main'), 'Release runs after every gate');
  // The workflow inputs stay at their defaults: a Quality tools run without the benchmark cannot qualify.
  assert.doesNotMatch(text, /ab_benchmark=false|-f ab_benchmark/u);
});


test('release budgets check generated bundles before archive and installed-consumer checks', () => {
  const script = JSON.parse(readFileSync(join(repoRoot, 'package.json'), 'utf8')).scripts['release:budgets'];
  const commands = script.split(' && ');
  const build = indexAfter(commands, 'pnpm --filter @aceshooting/lyra-gen run build');
  const bundles = indexAfter(commands, 'pnpm --filter @aceshooting/lyra-gen run check:bundles', build);
  const liveBundles = indexAfter(commands, 'pnpm --filter @aceshooting/lyra-live run check:bundles', indexAfter(commands, 'pnpm --filter @aceshooting/lyra-live run build', bundles));
  const archives = indexAfter(commands, 'node scripts/check-companion-package-sizes.mjs --include-ui', liveBundles);
  indexAfter(commands, 'node scripts/check-packed-consumer.mjs --skip-attw', archives);
  assert.equal(commands.filter(command => command.includes('@aceshooting/lyra-gen')).length, 2);
  assert.doesNotMatch(script, /--(?:write-budgets|refresh-versions)/u);
});
