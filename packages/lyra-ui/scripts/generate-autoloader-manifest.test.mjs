import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import { mkdtempSync, mkdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

const scriptDir = dirname(fileURLToPath(import.meta.url));
const fixtureRoot = mkdtempSync(join(tmpdir(), 'lyra-autoloader-manifest-'));

function writeInventory(components, schemaVersion = 1) {
  writeFileSync(
    join(fixtureRoot, 'scripts', 'fixtures', 'component-inventory.json'),
    `${JSON.stringify({ schemaVersion, components }, null, 2)}\n`,
  );
}

const alpha = {
  tag: 'lr-alpha',
  classModule: 'src/components/utility/alpha/alpha.class.ts',
  registrationModule: 'src/components/utility/alpha/alpha.ts',
  optionalPeers: [],
};
const beta = {
  tag: 'lr-beta',
  classModule: 'src/components/viewers/beta/beta.class.ts',
  registrationModule: 'src/components/viewers/beta/beta.ts',
  optionalPeers: ['peer-z', 'peer-a'],
};
const gamma = {
  tag: 'lr-gamma',
  classModule: 'src/components/viewers/gamma/gamma.class.ts',
  registrationModule: 'src/components/viewers/gamma/gamma.ts',
  optionalPeers: ['peer-x', 'peer-b', 'peer-c'],
  optionalPeerAlternatives: [['peer-x'], ['peer-c', 'peer-b']],
};
// One enhancement beside a required peer, and a tag whose only peer is an enhancement.
const delta = {
  tag: 'lr-delta',
  classModule: 'src/components/viewers/delta/delta.class.ts',
  registrationModule: 'src/components/viewers/delta/delta.ts',
  optionalPeers: ['peer-d', 'peer-a'],
  optionalPeerEnhancements: ['peer-d'],
};
const epsilon = {
  tag: 'lr-epsilon',
  classModule: 'src/components/viewers/epsilon/epsilon.class.ts',
  registrationModule: 'src/components/viewers/epsilon/epsilon.ts',
  optionalPeers: ['peer-e'],
  optionalPeerEnhancements: ['peer-e'],
};

try {
  mkdirSync(join(fixtureRoot, 'scripts', 'fixtures'), { recursive: true });
  mkdirSync(join(fixtureRoot, 'src', 'internal'), { recursive: true });
  for (const [component, className] of [[alpha, 'LyraAlpha'], [beta, 'LyraBeta'], [gamma, 'LyraGamma'], [delta, 'LyraDelta'], [epsilon, 'LyraEpsilon']]) {
    const directory = dirname(join(fixtureRoot, component.classModule));
    mkdirSync(directory, { recursive: true });
    writeFileSync(join(fixtureRoot, component.classModule), `export class ${className} extends HTMLElement {}\n`);
    writeFileSync(
      join(fixtureRoot, component.registrationModule),
      `import { ${className} } from './${component.tag.slice(3)}.class.js';\ndefineElement('${component.tag.slice(3)}', ${className});\n`,
    );
  }
  writeFileSync(
    join(fixtureRoot, 'scripts', 'generate-autoloader-manifest.mjs'),
    readFileSync(join(scriptDir, 'generate-autoloader-manifest.mjs'), 'utf8'),
  );
  writeFileSync(
    join(fixtureRoot, 'scripts', 'is-main-module.mjs'),
    readFileSync(join(scriptDir, 'is-main-module.mjs'), 'utf8'),
  );
  mkdirSync(join(fixtureRoot, 'scripts', 'lib'));
  writeFileSync(
    join(fixtureRoot, 'scripts', 'lib', 'compare-code-units.mjs'),
    readFileSync(join(scriptDir, 'lib', 'compare-code-units.mjs'), 'utf8'),
  );
  writeInventory([gamma, epsilon, beta, delta, alpha]);

  const script = join(fixtureRoot, 'scripts', 'generate-autoloader-manifest.mjs');
  execFileSync(process.execPath, [script], { cwd: fixtureRoot, stdio: 'pipe' });
  const tags = readFileSync(join(fixtureRoot, 'src', 'internal', 'autoloader-tags.ts'), 'utf8');
  const manifest = readFileSync(join(fixtureRoot, 'src', 'internal', 'autoloader-manifest.ts'), 'utf8');
  const loaders = readFileSync(join(fixtureRoot, 'src', 'internal', 'component-loaders.generated.ts'), 'utf8');
  assert.ok(tags.indexOf("'lr-alpha'") < tags.indexOf("'lr-beta'"), 'tags must sort deterministically');
  assert.match(loaders, /import\('\.\.\/components\/utility\/alpha\/alpha\.class\.js'\)/);
  assert.match(loaders, /module\.LyraAlpha/);
  assert.match(manifest, /'lr-beta': \['peer-a', 'peer-z'\]/);
  assert.doesNotMatch(manifest, /lr-alpha/, 'a tag without optional peers has no manifest row');
  assert.match(manifest, /'lr-gamma': \['peer-b', 'peer-c', 'peer-x'\]/, 'the full peer list still names every peer');
  const alternativesTable = manifest.slice(manifest.indexOf('AUTOLOADER_MINIMUM_PEERS'));
  assert.match(manifest, /'lr-delta': \['peer-a', 'peer-d'\]/, 'the full list keeps an enhancement peer');
  assert.match(alternativesTable, /'lr-delta': \[\['peer-a'\]\],/, 'the minimum leaves the enhancement out');
  assert.match(alternativesTable, /'lr-epsilon': \[\[\]\],/, 'a tag with only enhancements needs nothing');
  assert.match(alternativesTable, /'lr-gamma': \[\['peer-b', 'peer-c'\], \['peer-x'\]\],/, 'groups are sorted and canonical');
  assert.doesNotMatch(alternativesTable, /lr-beta/, 'a tag that needs every peer has no minimum row');
  assert.doesNotMatch(manifest, /import\('/, 'the manifest shares the loader table instead of repeating it');
  assert.doesNotMatch(loaders, /alpha\.ts/);

  execFileSync(process.execPath, [script, '--check'], { cwd: fixtureRoot, stdio: 'pipe' });
  const firstTags = tags;
  const firstManifest = manifest;
  const firstLoaders = loaders;
  execFileSync(process.execPath, [script], { cwd: fixtureRoot, stdio: 'pipe' });
  assert.equal(readFileSync(join(fixtureRoot, 'src', 'internal', 'autoloader-tags.ts'), 'utf8'), firstTags);
  assert.equal(readFileSync(join(fixtureRoot, 'src', 'internal', 'autoloader-manifest.ts'), 'utf8'), firstManifest);
  assert.equal(readFileSync(join(fixtureRoot, 'src', 'internal', 'component-loaders.generated.ts'), 'utf8'), firstLoaders);

  writeFileSync(join(fixtureRoot, 'src', 'internal', 'autoloader-tags.ts'), '// stale\n');
  assert.throws(
    () => execFileSync(process.execPath, [script, '--check'], { cwd: fixtureRoot, stdio: 'pipe' }),
    /Command failed/,
    'check mode must reject stale generated output',
  );

  writeInventory([alpha, { ...alpha }]);
  assert.throws(
    () => execFileSync(process.execPath, [script], { cwd: fixtureRoot, stdio: 'pipe' }),
    /Command failed/,
    'duplicate tags and modules must fail closed',
  );

  writeInventory([alpha], 999);
  assert.throws(
    () => execFileSync(process.execPath, [script], { cwd: fixtureRoot, stdio: 'pipe' }),
    /Command failed/,
    'unknown inventory schemas must fail closed',
  );

  writeInventory([{ ...alpha, optionalPeers: [''] }]);
  assert.throws(
    () => execFileSync(process.execPath, [script], { cwd: fixtureRoot, stdio: 'pipe' }),
    /Command failed/,
    'invalid optional-peer metadata must fail closed',
  );

  for (const [optionalPeerAlternatives, reason] of [
    [[['peer-x', 'peer-b', 'peer-c']], 'a single group'],
    [[['peer-x'], ['peer-b']], 'groups that miss a peer'],
    [[['peer-x'], ['peer-b', 'peer-c', 'peer-unknown']], 'a group naming an undeclared peer'],
    [[['peer-x'], []], 'an empty group'],
  ]) {
    writeInventory([{ ...gamma, optionalPeerAlternatives }]);
    assert.throws(
      () => execFileSync(process.execPath, [script], { cwd: fixtureRoot, stdio: 'pipe' }),
      /Command failed/,
      `${reason} must fail closed`,
    );
  }

  for (const optionalPeerEnhancements of [['peer-unknown'], ['peer-d', 'peer-d'], 'peer-d']) {
    writeInventory([{ ...delta, optionalPeerEnhancements }]);
    assert.throws(() => execFileSync(process.execPath, [script], { cwd: fixtureRoot, stdio: 'pipe' }), /Command failed/);
  }

  writeInventory([{ ...alpha, tag: 'lr-wrong' }]);
  assert.throws(
    () => execFileSync(process.execPath, [script], { cwd: fixtureRoot, stdio: 'pipe' }),
    /Command failed/,
    'registration drift must fail closed',
  );
} finally {
  rmSync(fixtureRoot, { recursive: true, force: true });
}

console.log('autoloader manifest generation, freshness, and validation tests passed.');
