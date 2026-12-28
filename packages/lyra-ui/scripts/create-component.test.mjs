import assert from 'node:assert/strict';
import { existsSync, mkdtempSync, mkdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join } from 'node:path';
import test from 'node:test';

import {
  parseCreateComponentArgs,
  scaffoldComponent,
} from './create-component.mjs';
import { normalizeManifest } from './component-inventory.mjs';
import { expandLyraInventoryManifest } from './generate-component-inventory.mjs';
import { generateTagAliases } from './generate-tag-aliases.mjs';
import {
  CURATED_ADMISSION_MODULES,
  CURATED_COMPONENT_HELPER_MODULES,
  CURATED_UTILITY_MODULES,
} from './generate-package-exports.mjs';
import {
  assembleComponentMetadata,
  commitComponentMetadataWritePlan,
  createComponentMetadataWritePlan,
  partitionComponentMetadata,
  readComponentMetadataSources,
} from './component-metadata-source.mjs';

const temporaryDirectories = [];

function write(file, source) {
  mkdirSync(dirname(file), { recursive: true });
  writeFileSync(file, source);
}

function fixturePackage() {
  const packageDir = mkdtempSync(join(tmpdir(), 'lyra-create-component-'));
  temporaryDirectories.push(packageDir);
  write(
    join(packageDir, 'scripts/component-families.json'),
    `${JSON.stringify(
      {
        families: [{ key: 'utility', label: 'Utility' }],
        directories: { existing: 'utility' },
      },
      null,
      2,
    )}\n`,
  );
  write(join(packageDir, 'src/components/utility/index.ts'), "export * from './existing/existing.js';\n");
  write(join(packageDir, 'llms/utility/lr-existing.md'), '## `lr-existing`\n\nExisting docs.\n');
  write(join(packageDir, 'llms/utility/order.json'), '[\n  "lr-existing"\n]\n');
  write(
    join(packageDir, 'scripts/fixtures/component-inventory.json'),
    `${JSON.stringify(
      {
        $comment: 'test fixture',
        schemaVersion: 1,
        pins: {},
        components: [],
        localMigrations: [],
        upstreams: {},
        mappings: [],
      },
      null,
      2,
    )}\n`,
  );
  write(
    join(packageDir, 'scripts/fixtures/component-metadata.json'),
    `${JSON.stringify(
      {
        schemaVersion: 2,
        policy: {},
        profiles: {
          'new-component-experimental': {
            status: 'experimental',
            rationale:
              'This newly scaffolded component is an unreleased public-surface candidate whose API is still under maintainer review.',
            graduationCriteria:
              'Graduate to stable only after its documented API, populated accessibility state, three-engine behavior, and compatibility contract pass review and a release qualification.',
          },
        },
        assignments: { 'new-component-experimental': [] },
        deprecations: [],
        exportDeprecations: [],
        history: {},
      },
      null,
      2,
    )}\n`,
  );
  write(join(packageDir, 'custom-elements.json'), '{\n  "schemaVersion": "1.0.0",\n  "modules": []\n}\n');
  write(join(packageDir, 'src/lyra.ts'), '// generated fixture\n');
  write(join(packageDir, 'src/internal/root-registration-allowlist.ts'), '// generated fixture\n');
  write(join(packageDir, 'package.json'), '{"name":"@aceshooting/lyra-ui","version":"8.0.0"}\n');
  const metadata = JSON.parse(readFileSync(join(packageDir, 'scripts/fixtures/component-metadata.json'), 'utf8'));
  for (const [file, source] of Object.entries(partitionComponentMetadata(metadata, { familyNames: ['utility'], familyByTag: {} }))) {
    write(join(packageDir, file), source);
  }
  return packageDir;
}

function manifestFor({ family, name, className }) {
  return {
    schemaVersion: '1.0.0',
    modules: [
      {
        kind: 'javascript-module',
        path: `src/components/${family}/${name}/${name}.class.ts`,
        declarations: [
          {
            kind: 'class',
            name: className,
            customElement: true,
            tagName: `lr-${name}`,
            slots: [{ name: '', description: 'Main content.' }],
            cssParts: [{ name: 'base', description: 'The content container.' }],
            members: [],
          },
        ],
      },
    ],
  };
}

// The generated manifest is compact: a subclass omits every member it inherits unchanged and
// names its base through `superclass`. This mirrors the real `LyraElement` base and its public
// `locale` attribute/property, which every Lyra component inherits.
function compactManifestWithBase({ family, name, className }) {
  const manifest = manifestFor({ family, name, className });
  manifest.modules[0].declarations[0].superclass = {
    name: 'LyraElement',
    module: '/src/internal/lyra-element.js',
  };
  manifest.modules.unshift({
    kind: 'javascript-module',
    path: 'src/internal/lyra-element.ts',
    declarations: [
      {
        kind: 'class',
        name: 'LyraElement',
        members: [
          { kind: 'field', name: 'locale', type: { text: 'string' }, attribute: 'locale', reflects: true },
        ],
        attributes: [{ name: 'locale', type: { text: 'string' }, fieldName: 'locale' }],
      },
    ],
  });
  return manifest;
}

function successfulRunner(packageDir, steps, { manifest, since = '8.0.0' } = {}) {
  return (step) => {
    steps.push(step);
    if (step.id === 'manifest') {
      writeFileSync(
        join(packageDir, 'custom-elements.json'),
        `${JSON.stringify(
          manifest ?? manifestFor({ family: 'utility', name: 'status-panel', className: 'LyraStatusPanel' }),
          null,
          2,
        )}\n`,
      );
    }
    if (step.id === 'component-metadata') {
      const sources = readComponentMetadataSources(packageDir);
      const path = join(packageDir, 'scripts/fixtures/component-inventory.json');
      const original = readFileSync(path, 'utf8');
      const inventory = JSON.parse(original);
      const entry = inventory.components.find((component) => component.tag === 'lr-status-panel');
      entry.maturity = {
        status: 'experimental',
        since,
        deprecated: null,
        profile: 'new-component-experimental',
        rationale:
          'This newly scaffolded component is an unreleased public-surface candidate whose API is still under maintainer review.',
        graduationCriteria:
          'Graduate to stable only after its documented API, populated accessibility state, three-engine behavior, and compatibility contract pass review and a release qualification.',
        deprecations: [],
      };
      const plan = createComponentMetadataWritePlan(sources, assembleComponentMetadata(sources), {
        extraWrites: [{ file: path, original, expected: `${JSON.stringify(inventory, null, 2)}\n` }],
      });
      commitComponentMetadataWritePlan(plan);
      return { metadataWrites: plan.entries.filter(entry => entry.original !== entry.expected) };
    }
  };
}

test.after(() => {
  for (const directory of temporaryDirectories) rmSync(directory, { recursive: true, force: true });
});

test('parses the documented --family/--name interface and rejects ambiguous arguments', () => {
  assert.deepEqual(parseCreateComponentArgs(['--family', 'utility', '--name=status-panel']), {
    family: 'utility',
    name: 'status-panel',
  });
  assert.throws(() => parseCreateComponentArgs(['--family', 'utility']), /--name/);
  assert.throws(
    () => parseCreateComponentArgs(['--family', 'utility', '--name', 'status-panel', '--wat']),
    /Unknown argument: --wat/,
  );
  assert.throws(
    () => parseCreateComponentArgs(['--family', 'utility', '--family', 'forms', '--name', 'status-panel']),
    /--family was provided more than once/,
  );
});

test('creates a complete populated component scaffold and runs focused three-engine verification', async () => {
  const packageDir = fixturePackage();
  const steps = [];

  const result = await scaffoldComponent({
    packageDir,
    family: 'utility',
    name: 'status-panel',
    runStep: successfulRunner(packageDir, steps),
  });

  assert.deepEqual(result, {
    tag: 'lr-status-panel',
    className: 'LyraStatusPanel',
    componentDirectory: join(packageDir, 'src/components/utility/status-panel'),
  });

  const componentDir = result.componentDirectory;
  const expectedFiles = [
    'status-panel.class.ts',
    'status-panel.styles.ts',
    'status-panel.test.ts',
    'status-panel.stories.ts',
  ];
  for (const file of expectedFiles) assert.ok(existsSync(join(componentDir, file)), `${file} was created`);

  const classSource = readFileSync(join(componentDir, 'status-panel.class.ts'), 'utf8');
  assert.match(classSource, /export class LyraStatusPanel extends LyraElement/);
  assert.match(classSource, /@customElement lr-status-panel/);
  assert.match(classSource, /part="base"/);
  assert.equal(existsSync(join(componentDir, 'status-panel.ts')), false, 'registration lives in the tag-shaped entry');
  const registrationSource = readFileSync(join(packageDir, 'src/components/lr-status-panel.ts'), 'utf8');
  assert.match(registrationSource, /defineElement\('status-panel', LyraStatusPanel\)/);
  assert.match(registrationSource, /from '\.\/utility\/status-panel\/status-panel\.class\.js'/);

  const testSource = readFileSync(join(componentDir, 'status-panel.test.ts'), 'utf8');
  assert.match(testSource, /Populated Status Panel content/);
  assert.match(testSource, /assignedElements/);
  assert.match(testSource, /to\.be\.accessible/);
  const storySource = readFileSync(join(componentDir, 'status-panel.stories.ts'), 'utf8');
  assert.match(storySource, /<lr-status-panel>/);
  assert.match(storySource, /Populated Status Panel content/);

  assert.match(
    readFileSync(join(packageDir, 'src/components/utility/index.ts'), 'utf8'),
    /'\.\.\/lr-status-panel\.js'/,
  );
  const docs = readFileSync(join(packageDir, 'llms/utility/lr-status-panel.md'), 'utf8');
  assert.deepEqual(JSON.parse(readFileSync(join(packageDir, 'llms/utility/order.json'), 'utf8')), ['lr-existing', 'lr-status-panel']);
  assert.match(docs, /## `lr-status-panel`/);
  // The documentation example must import through the stable tag alias, the registration route the exports map lists.
  assert.match(docs, /import '@aceshooting\/lyra-ui\/components\/lr-status-panel\.js';/);
  assert.doesNotMatch(docs, /components\/utility\/status-panel\/status-panel\.js/);
  const families = JSON.parse(readFileSync(join(packageDir, 'scripts/component-families.json'), 'utf8'));
  assert.equal(families.directories['status-panel'], 'utility');

  const inventory = JSON.parse(
    readFileSync(join(packageDir, 'scripts/fixtures/component-inventory.json'), 'utf8'),
  );
  const entry = inventory.components.find((component) => component.tag === 'lr-status-panel');
  assert.deepEqual(entry.maturity, {
    status: 'experimental',
    since: '8.0.0',
    deprecated: null,
    profile: 'new-component-experimental',
    rationale:
      'This newly scaffolded component is an unreleased public-surface candidate whose API is still under maintainer review.',
    graduationCriteria:
      'Graduate to stable only after its documented API, populated accessibility state, three-engine behavior, and compatibility contract pass review and a release qualification.',
    deprecations: [],
  });
  assert.equal(entry.family, 'utility');
  assert.equal(entry.rootIncluded, true);
  assert.deepEqual(entry.surface.slots, [{ name: '', deprecated: null }]);
  assert.deepEqual(entry.surface.parts, [{ name: 'base', deprecated: null }]);

  assert.deepEqual(
    steps.map((step) => step.id),
    [
      'manifest',
      'tag-aliases',
      'manifest',
      'component-metadata',
      'registrations',
      'manifest',
      'component-families',
      'component-inventory',
      'registration-check',
      'coverage-check',
      'test-chromium',
      'test-firefox',
      'test-webkit',
    ],
  );
  assert.deepEqual(
    steps.filter((step) => step.id.startsWith('test-')).map((step) => step.env.WTR_BROWSER),
    ['chromium', 'firefox', 'webkit'],
  );
});

test('records the inheritance-expanded surface that the strict inventory check validates', async () => {
  const packageDir = fixturePackage();
  const manifest = compactManifestWithBase({
    family: 'utility',
    name: 'status-panel',
    className: 'LyraStatusPanel',
  });

  await scaffoldComponent({
    packageDir,
    family: 'utility',
    name: 'status-panel',
    runStep: successfulRunner(packageDir, [], { manifest }),
  });

  const inventory = JSON.parse(
    readFileSync(join(packageDir, 'scripts/fixtures/component-inventory.json'), 'utf8'),
  );
  const entry = inventory.components.find((component) => component.tag === 'lr-status-panel');
  // `check:component-inventory` compares the stored surface against the expanded manifest, so a
  // surface recorded from the compact manifest alone drops every inherited member and fails.
  const expected = normalizeManifest(expandLyraInventoryManifest(manifest), { ecosystem: 'lyra' }).find(
    (component) => component.tag === 'lr-status-panel',
  );
  assert.deepEqual(
    entry.surface.attributes.map((attribute) => attribute.name),
    ['locale'],
  );
  assert.deepEqual(
    entry.surface.properties.map((property) => property.name),
    ['locale'],
  );
  assert.deepEqual(entry.surface, expected.surface);
});

test('rejects invalid, traversal, and already-prefixed names before writing', async () => {
  const invalidRequests = [
    { family: '../utility', name: 'status-panel', pattern: /Invalid family/ },
    { family: 'unknown', name: 'status-panel', pattern: /Unknown component family/ },
    { family: 'utility', name: '../status-panel', pattern: /Invalid component name/ },
    { family: 'utility', name: 'StatusPanel', pattern: /Invalid component name/ },
    { family: 'utility', name: 'status_panel', pattern: /Invalid component name/ },
    { family: 'utility', name: 'lr-video', pattern: /unprefixed component name/ },
    { family: 'utility', name: 'wa-video', pattern: /unprefixed component name/ },
    { family: 'utility', name: 'sl-video', pattern: /unprefixed component name/ },
  ];

  for (const request of invalidRequests) {
    const packageDir = fixturePackage();
    await assert.rejects(
      scaffoldComponent({ packageDir, ...request, runStep: () => assert.fail('runner must not execute') }),
      request.pattern,
    );
    assert.equal(existsSync(join(packageDir, 'src/components/utility/status-panel')), false);
  }
});

test('accepts a digit-leading suffix segment such as chart-3d and still rejects a leading digit or empty segments', async () => {
  const packageDir = fixturePackage();
  let classSource = '';
  await assert.rejects(
    scaffoldComponent({
      packageDir, family: 'utility', name: 'chart-3d',
      runStep(step) {
        classSource = readFileSync(join(packageDir, 'src/components/utility/chart-3d/chart-3d.class.ts'), 'utf8');
        throw new Error(`stopped at ${step.id}`);
      },
    }),
    /stopped at manifest/,
  );
  assert.match(classSource, /export class LyraChart3d extends LyraElement/);
  assert.match(classSource, /@customElement lr-chart-3d/);
  assert.equal(existsSync(join(packageDir, 'src/components/utility/chart-3d')), false);
  for (const name of ['3d-chart', 'chart--3d', 'chart-', '-3d']) {
    await assert.rejects(
      scaffoldComponent({ packageDir: fixturePackage(), family: 'utility', name, runStep: () => assert.fail('runner must not execute') }),
      /Invalid component name/,
    );
  }
});

test('scaffold refreshes its manifest after generating the new tag alias', async () => {
  const packageDir = fixturePackage();
  const inner = successfulRunner(packageDir, []);
  const aliasFile = join(packageDir, 'src/components/lr-status-panel.ts');
  let manifestAfterAliases = false;
  await scaffoldComponent({
    packageDir, family: 'utility', name: 'status-panel',
    runStep(step) {
      const result = inner(step);
      if (step.id === 'tag-aliases' || step.id === 'registrations') generateTagAliases({ packageDir });
      if (step.id === 'manifest' && existsSync(aliasFile)) manifestAfterAliases = true;
      if (step.id === 'component-metadata' || step.id === 'component-inventory') {
        assert.equal(manifestAfterAliases, true, 'metadata and inventory consume the manifest including the new alias');
      }
      return result;
    },
  });
  assert.equal(manifestAfterAliases, true);
  assert.match(readFileSync(aliasFile, 'utf8'), /export \* from '\.\/utility\/status-panel\/status-panel\.class\.js'/u);
});

test('detects directory, inventory, catalog, barrel, docs, and manifest collisions', async (t) => {
  const cases = [
    {
      name: 'directory',
      mutate(packageDir) {
        mkdirSync(join(packageDir, 'src/components/utility/status-panel'));
      },
    },
    {
      name: 'inventory',
      mutate(packageDir) {
        const path = join(packageDir, 'scripts/fixtures/component-inventory.json');
        const inventory = JSON.parse(readFileSync(path, 'utf8'));
        inventory.components.push({ tag: 'lr-status-panel' });
        writeFileSync(path, `${JSON.stringify(inventory, null, 2)}\n`);
      },
    },
    {
      name: 'catalog',
      mutate(packageDir) {
        const path = join(packageDir, 'scripts/component-families.json');
        const catalog = JSON.parse(readFileSync(path, 'utf8'));
        catalog.directories['status-panel'] = 'utility';
        writeFileSync(path, `${JSON.stringify(catalog, null, 2)}\n`);
      },
    },
    {
      name: 'barrel',
      mutate(packageDir) {
        writeFileSync(
          join(packageDir, 'src/components/utility/index.ts'),
          "export * from '../lr-status-panel.js';\n",
        );
      },
    },
    {
      name: 'docs',
      mutate(packageDir) {
        writeFileSync(join(packageDir, 'llms/utility/lr-existing.md'), '## `lr-existing`\n\nSee `lr-status-panel`.\n');
      },
    },
    {
      name: 'manifest',
      mutate(packageDir) {
        writeFileSync(
          join(packageDir, 'custom-elements.json'),
          `${JSON.stringify(
            manifestFor({ family: 'utility', name: 'status-panel', className: 'LyraStatusPanel' }),
            null,
            2,
          )}\n`,
        );
      },
    },
  ];

  for (const collision of cases) {
    await t.test(collision.name, async () => {
      const packageDir = fixturePackage();
      collision.mutate(packageDir);
      await assert.rejects(
        scaffoldComponent({
          packageDir,
          family: 'utility',
          name: 'status-panel',
          runStep: () => assert.fail('runner must not execute'),
        }),
        /collision/i,
      );
    });
  }
});

test('rolls back every authored file when focused regeneration fails', async () => {
  const packageDir = fixturePackage();
  const before = {
    index: readFileSync(join(packageDir, 'src/components/utility/index.ts'), 'utf8'),
    docs: readFileSync(join(packageDir, 'llms/utility/order.json'), 'utf8'),
    families: readFileSync(join(packageDir, 'scripts/component-families.json'), 'utf8'),
    inventory: readFileSync(join(packageDir, 'scripts/fixtures/component-inventory.json'), 'utf8'),
    metadata: readFileSync(join(packageDir, 'scripts/fixtures/component-metadata.json'), 'utf8'),
    manifest: readFileSync(join(packageDir, 'custom-elements.json'), 'utf8'),
    metadataSources: readComponentMetadataSources(packageDir).snapshots,
  };

  await assert.rejects(
    scaffoldComponent({
      packageDir,
      family: 'utility',
      name: 'status-panel',
      runStep(step) {
        if (step.id === 'manifest') {
          writeFileSync(
            join(packageDir, 'custom-elements.json'),
            `${JSON.stringify(
              manifestFor({ family: 'utility', name: 'status-panel', className: 'LyraStatusPanel' }),
              null,
              2,
            )}\n`,
          );
          return;
        }
        throw new Error('simulated registration failure');
      },
    }),
    /simulated registration failure/,
  );

  assert.equal(existsSync(join(packageDir, 'src/components/utility/status-panel')), false);
  assert.equal(readFileSync(join(packageDir, 'src/components/utility/index.ts'), 'utf8'), before.index);
  assert.equal(existsSync(join(packageDir, 'llms/utility/lr-status-panel.md')), false);
  assert.equal(readFileSync(join(packageDir, 'llms/utility/order.json'), 'utf8'), before.docs);
  assert.equal(readFileSync(join(packageDir, 'scripts/component-families.json'), 'utf8'), before.families);
  assert.equal(
    readFileSync(join(packageDir, 'scripts/fixtures/component-inventory.json'), 'utf8'),
    before.inventory,
  );
  assert.equal(
    readFileSync(join(packageDir, 'scripts/fixtures/component-metadata.json'), 'utf8'),
    before.metadata,
  );
  assert.equal(readFileSync(join(packageDir, 'custom-elements.json'), 'utf8'), before.manifest);
  for (const { file, original } of before.metadataSources) assert.equal(readFileSync(file, 'utf8'), original);
});

test('removes the tag-shaped registration entry when a later verification fails', async () => {
  const packageDir = fixturePackage();
  const existingAlias = join(packageDir, 'src/components/lr-existing.ts');
  write(existingAlias, '// existing generated alias\n');
  const newAlias = join(packageDir, 'src/components/lr-status-panel.ts');
  const inner = successfulRunner(packageDir, []);

  await assert.rejects(
    scaffoldComponent({
      packageDir,
      family: 'utility',
      name: 'status-panel',
      runStep(step) {
        const result = inner(step);
        assert.equal(existsSync(newAlias), true);
        if (step.id === 'component-inventory') throw new Error('simulated inventory failure');
        return result;
      },
    }),
    /simulated inventory failure/,
  );

  assert.equal(existsSync(join(packageDir, 'src/components/utility/status-panel')), false);
  assert.equal(existsSync(newAlias), false, 'the new tag alias was removed on rollback');
  assert.equal(readFileSync(existingAlias, 'utf8'), '// existing generated alias\n');
});

test('expects an unreleased since once the current package version is already tagged', async () => {
  const packageDir = fixturePackage();
  const metadataPath = join(packageDir, 'scripts/fixtures/component-metadata.json');
  const metadata = JSON.parse(readFileSync(metadataPath, 'utf8'));
  // After a release the package version stays at the tagged version until the next bump, so the
  // metadata generator derives `since: 'unreleased'` for a tag that no release has shipped yet.
  metadata.history = {
    current: { version: '8.0.0', tags: [] },
    taggedCurrent: { version: '8.0.0', tag: 'lyra-ui@8.0.0', tags: [] },
    releases: [],
  };
  commitComponentMetadataWritePlan(createComponentMetadataWritePlan(readComponentMetadataSources(packageDir), metadata));

  await scaffoldComponent({
    packageDir,
    family: 'utility',
    name: 'status-panel',
    runStep: successfulRunner(packageDir, [], { since: 'unreleased' }),
  });

  const inventory = JSON.parse(
    readFileSync(join(packageDir, 'scripts/fixtures/component-inventory.json'), 'utf8'),
  );
  const entry = inventory.components.find((component) => component.tag === 'lr-status-panel');
  assert.equal(entry.maturity.since, 'unreleased');
});

test('scaffold enrolls its family source before manifest without writing the generated aggregate', async () => {
  const packageDir = fixturePackage();
  const aggregatePath = join(packageDir, 'scripts/fixtures/component-metadata.json');
  const original = readFileSync(aggregatePath, 'utf8');
  const inner = successfulRunner(packageDir, []);
  let firstManifest = true;
  await scaffoldComponent({
    packageDir, family: 'utility', name: 'status-panel',
    runStep(step) {
      if (step.id === 'manifest' && firstManifest) {
        firstManifest = false;
        const sources = readComponentMetadataSources(packageDir);
        assert.deepEqual(assembleComponentMetadata(sources).assignments['new-component-experimental'], ['lr-status-panel']);
        assert.equal(readFileSync(aggregatePath, 'utf8'), original);
      }
      return inner(step);
    },
  });
});

test('a late scaffold failure restores family and history writes made by metadata generation', async () => {
  const packageDir = fixturePackage();
  const before = readComponentMetadataSources(packageDir).snapshots;
  const inner = successfulRunner(packageDir, []);
  await assert.rejects(scaffoldComponent({
    packageDir, family: 'utility', name: 'status-panel',
    runStep(step) {
      const result = inner(step);
      if (step.id === 'component-metadata') {
        const sources = readComponentMetadataSources(packageDir);
        const metadata = assembleComponentMetadata(sources);
        metadata.history.current = { version: '8.0.0', tags: ['lr-status-panel'] };
        const plan = createComponentMetadataWritePlan(sources, metadata);
        commitComponentMetadataWritePlan(plan);
        return { metadataWrites: [...result.metadataWrites, ...plan.entries.filter(entry => entry.original !== entry.expected)] };
      }
      if (step.id === 'component-inventory') throw new Error('late inventory failure');
      return result;
    },
  }), /late inventory failure/);
  for (const { file, original } of before) assert.equal(readFileSync(file, 'utf8'), original);
});

test('an early scaffold failure preserves an unrelated family edit', async () => {
  const packageDir = fixturePackage();
  const catalogFile = join(packageDir, 'scripts/component-families.json');
  const catalog = JSON.parse(readFileSync(catalogFile, 'utf8'));
  catalog.families.push({ key: 'forms', label: 'Forms' });
  writeFileSync(catalogFile, JSON.stringify(catalog));
  const file = join(packageDir, 'scripts/fixtures/component-metadata/families/forms.json');
  write(file, JSON.stringify({ family: 'forms', assignments: { 'new-component-experimental': [] }, deprecations: [] }));
  const original = readFileSync(file, 'utf8');
  await assert.rejects(scaffoldComponent({
    packageDir, family: 'utility', name: 'status-panel',
    runStep() {
      writeFileSync(file, `${original}\n`);
      throw new Error('manifest failed after independent edit');
    },
  }), /manifest failed after independent edit/);
  assert.equal(readFileSync(file, 'utf8'), `${original}\n`);
});

test('a late independent edit to a written family survives scaffold rollback with a diagnostic', async () => {
  const packageDir = fixturePackage();
  const file = join(packageDir, 'scripts/fixtures/component-metadata/families/utility.json');
  const inner = successfulRunner(packageDir, []);
  let independent;
  await assert.rejects(scaffoldComponent({
    packageDir, family: 'utility', name: 'status-panel',
    runStep(step) {
      const result = inner(step);
      if (step.id === 'component-inventory') {
        independent = `${readFileSync(file, 'utf8')}\n`;
        writeFileSync(file, independent);
        throw new Error('late independent edit');
      }
      return result;
    },
  }), /late independent edit; rollback preserved concurrent changes/);
  assert.equal(readFileSync(file, 'utf8'), independent);
});

test('rollback restores the generator preimage including an earlier independent history edit', async () => {
  const packageDir = fixturePackage();
  const file = join(packageDir, 'scripts/fixtures/component-metadata/history.json');
  const independent = JSON.stringify({ history: { note: 'independent history context' } });
  const inner = successfulRunner(packageDir, []);
  let firstManifest = true;
  await assert.rejects(scaffoldComponent({
    packageDir, family: 'utility', name: 'status-panel',
    runStep(step) {
      const result = inner(step);
      if (step.id === 'manifest' && firstManifest) {
        firstManifest = false;
        writeFileSync(file, independent);
      }
      if (step.id === 'component-metadata') {
        const sources = readComponentMetadataSources(packageDir);
        const metadata = assembleComponentMetadata(sources);
        metadata.history.current = { version: '8.0.0', tags: ['lr-status-panel'] };
        const plan = createComponentMetadataWritePlan(sources, metadata);
        commitComponentMetadataWritePlan(plan);
        return { metadataWrites: [...result.metadataWrites, ...plan.entries.filter(entry => entry.original !== entry.expected)] };
      }
      if (step.id === 'component-inventory') throw new Error('inventory failed');
      return result;
    },
  }), /inventory failed/);
  assert.equal(readFileSync(file, 'utf8'), independent);
});

test('rollback preserves a conflicting family write chain across generator transactions', async () => {
  const packageDir = fixturePackage();
  const file = join(packageDir, 'scripts/fixtures/component-metadata/families/utility.json');
  const inner = successfulRunner(packageDir, []);
  let afterGenerator;
  let firstManifest = true;
  await assert.rejects(scaffoldComponent({
    packageDir, family: 'utility', name: 'status-panel',
    runStep(step) {
      const result = inner(step);
      if (step.id === 'manifest' && firstManifest) {
        firstManifest = false;
        writeFileSync(file, `${readFileSync(file, 'utf8')}\n`);
      }
      if (step.id === 'component-metadata') afterGenerator = readFileSync(file, 'utf8');
      if (step.id === 'component-inventory') throw new Error('inventory failed');
      return result;
    },
  }), /inventory failed; rollback preserved concurrent changes/);
  assert.equal(readFileSync(file, 'utf8'), afterGenerator);
});

test('rollback undoes generated package fields but keeps a script saved during registration', async () => {
  const packageDir = fixturePackage();
  const file = join(packageDir, 'package.json');
  const pkg = { ...JSON.parse(readFileSync(file, 'utf8')), exports: { '.': './dist/lyra.js' }, sideEffects: [] };
  write(file, JSON.stringify(pkg));
  for (const source of [...CURATED_COMPONENT_HELPER_MODULES, ...CURATED_UTILITY_MODULES]) {
    write(join(packageDir, source), 'export {};\n');
  }
  for (const { source } of CURATED_ADMISSION_MODULES) write(join(packageDir, source), 'export {};\n');
  const independent = JSON.stringify({ ...pkg, scripts: { preview: 'node preview.mjs' } });
  const sideEffects = ['./src/components/lr-status-panel.ts'];
  const inner = successfulRunner(packageDir, []);
  let generated;
  await assert.rejects(scaffoldComponent({
    packageDir, family: 'utility', name: 'status-panel',
    runStep(step) {
      if (step.id === 'registrations') {
        write(file, independent);
        return { sideEffects };
      }
      if (step.id === 'test-chromium') {
        generated = JSON.parse(readFileSync(file, 'utf8'));
        throw new Error('browser failure');
      }
      return inner(step);
    },
  }), /browser failure/);
  assert.equal(readFileSync(file, 'utf8'), independent);
  assert.ok(generated.exports['./components/lr-status-panel.js']);
  assert.deepEqual(generated.sideEffects, sideEffects);
  assert.equal(generated.scripts.preview, 'node preview.mjs');
});

test('rollback keeps work saved next to the scaffold while its steps ran', async () => {
  const packageDir = fixturePackage();
  const index = join(packageDir, 'src/components/utility/index.ts');
  const packageJson = join(packageDir, 'package.json');
  const added = join(packageDir, 'src/components/utility/status-panel/notes.ts');
  const generated = join(packageDir, 'src/components/utility/status-panel/status-panel.styles.ts');
  const inner = successfulRunner(packageDir, []);
  await assert.rejects(scaffoldComponent({
    packageDir, family: 'utility', name: 'status-panel',
    runStep(step) {
      if (step.id === 'test-chromium') {
        writeFileSync(added, 'export const kept = true;\n');
        writeFileSync(index, `${readFileSync(index, 'utf8')}// kept\n`);
        writeFileSync(packageJson, '{"name":"kept"}\n');
        throw new Error('browser failure');
      }
      const result = inner(step);
      if (step.id === 'registrations') writeFileSync(packageJson, '{"name":"generated"}\n');
      return result;
    },
  }), /browser failure; rollback preserved concurrent changes at .*status-panel/);
  assert.equal(readFileSync(added, 'utf8'), 'export const kept = true;\n');
  assert.match(readFileSync(index, 'utf8'), /\/\/ kept\n$/);
  assert.equal(readFileSync(packageJson, 'utf8'), '{"name":"kept"}\n');
  assert.equal(existsSync(generated), false, 'untouched scaffold files are still removed');
});

test('rollback keeps and reports a generated file that changed during the step that failed', async () => {
  const packageDir = fixturePackage();
  const manifest = join(packageDir, 'custom-elements.json');
  await assert.rejects(scaffoldComponent({
    packageDir, family: 'utility', name: 'status-panel',
    runStep() {
      writeFileSync(manifest, '{"modules":["concurrent"]}\n');
      throw new Error('manifest failed');
    },
  }), /manifest failed; rollback preserved concurrent changes at .*custom-elements\.json/);
  assert.equal(readFileSync(manifest, 'utf8'), '{"modules":["concurrent"]}\n');
  assert.equal(existsSync(join(packageDir, 'src/components/utility/status-panel')), false);
});

test('a tag that only starts another documented tag is free', async () => {
  const packageDir = fixturePackage();
  write(join(packageDir, 'llms/utility/lr-existing.md'), '## `lr-existing`\n\n<lr-status-panel-group></lr-status-panel-group>\n');
  await scaffoldComponent({ packageDir, family: 'utility', name: 'status-panel', runStep: successfulRunner(packageDir, []) });
});
