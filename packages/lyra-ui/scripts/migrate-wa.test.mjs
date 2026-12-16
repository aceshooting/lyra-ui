#!/usr/bin/env node

import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { isBuiltin } from 'node:module';
import test from 'node:test';
import { fileURLToPath } from 'node:url';
import { blankComments } from './migration-lexer.mjs';

import {
  MIGRATION_REPORT_SCHEMA_VERSION,
  MIGRATION_RUNTIME_SCHEMA_VERSION,
  buildMigrationContract,
  collectFiles,
  createMigrationRuntimeInventory,
  migrateFiles,
  migrateRuleFiles,
  migrateText,
  migrateThemeScopes,
  parseArgs,
  readExportDeprecations,
  readRenameLedger,
  runCli,
  scanUnrewrittenUpstreamReferences,
} from './migrate-wa.mjs';
import { emptyRenameLedger } from './lyra-rename-ledger.mjs';
import {
  IMMUTABLE_COLLECTION_PAIRS,
  migrateImmutableCollections,
} from './migration-immutable-collections.mjs';
import { readCurrentCompatibilityContextSync } from './check-published-compatibility.mjs';
import { buildMigrationRuntime } from './build-migration-runtime.mjs';
import { MIGRATION_CONTRACT_FILE, encodeMigrationContract } from './packed-migration-contract.mjs';
import { migrationContractText } from './migration-contract-projection.mjs';
import {
  analyzeMigrationCoverage,
  formatMigrationCoverageSummary,
} from './check-migration-coverage.mjs';

const scriptDir = path.dirname(fileURLToPath(import.meta.url));
const migratePath = path.join(scriptDir, 'migrate-wa.mjs');
const fixtureDir = path.join(scriptDir, 'fixtures', 'migrate-wa');
const inventory = JSON.parse(fs.readFileSync(path.join(fixtureDir, 'inventory.json'), 'utf8'));
const contract = buildMigrationContract(inventory);
const checkedInventory = JSON.parse(
  fs.readFileSync(path.join(scriptDir, 'fixtures', 'component-inventory.json'), 'utf8'),
);
const checkedCompatibilityContext = readCurrentCompatibilityContextSync(path.dirname(scriptDir), checkedInventory);
const checkedMigrationContract = migrationContractText(path.dirname(scriptDir), {
  componentInventory: checkedInventory,
  compatibilityContext: checkedCompatibilityContext,
});

// CLI-contract cases spawn the packaged runtime the build ships; only one case spawns the contributor CLI.
let packagedCliDirectory;
function packagedCli(directory) {
  if (directory) {
    buildMigrationRuntime(scriptDir, directory);
    fs.writeFileSync(path.join(directory, MIGRATION_CONTRACT_FILE), encodeMigrationContract(checkedMigrationContract));
    return path.join(directory, 'migrate-wa.mjs');
  }
  if (!packagedCliDirectory) {
    packagedCliDirectory = fs.mkdtempSync(path.join(os.tmpdir(), 'lyra-migrate-packaged-cli-'));
    process.once('exit', () => fs.rmSync(packagedCliDirectory, { recursive: true, force: true }));
    packagedCli(packagedCliDirectory);
  }
  return path.join(packagedCliDirectory, 'migrate-wa.mjs');
}
const checkedUpstreamTags = JSON.parse(
  fs.readFileSync(path.join(scriptDir, 'fixtures', 'upstream-tags.json'), 'utf8'),
);
const extensions = ['html', 'js', 'ts', 'jsx', 'vue', 'svelte'];

function fixture(name) {
  return fs.readFileSync(path.join(fixtureDir, name), 'utf8');
}

test('contributor CLI loads compatibility history only for origin migrations', async (context) => {
  context.mock.method(console, 'log', () => {});
  context.mock.method(console, 'error', () => {});
  const directory = fs.mkdtempSync(path.join(os.tmpdir(), 'lyra-migrate-cli-context-'));
  context.after(() => fs.rmSync(directory, { recursive: true, force: true }));
  const file = path.join(directory, 'plain.html');
  fs.writeFileSync(file, '<div>Content</div>');
  let preparations = 0;
  const prepareContext = async () => {
    preparations += 1;
    return { compatibilityContext: checkedCompatibilityContext, currentExportDeprecations: readExportDeprecations() };
  };
  for (const [argv, code] of [
    [['--rule=immutable-collections', '--check', file], 0],
    [['--rule=theme-scopes', '--check', file], 0],
    [['--rule=immutable-collections', '--origin=lyra-v26', file], 1],
    [['--rule=unknown', file], 1],
    [['--unknown', file], 1],
    [['--help'], 0],
    [['-h'], 0],
    [[], 1],
  ]) {
    assert.equal(await runCli(argv, { prepareContext }), code, argv.join(' '));
    assert.equal(preparations, 0, 'standalone rules, usage and invalid arguments do not read history');
  }
  assert.equal(await runCli(['--check', file], { prepareContext }), 0);
  assert.equal(preparations, 1, 'ordinary migration still validates current compatibility history');
  assert.equal(fs.readFileSync(file, 'utf8'), '<div>Content</div>');
});

function migrationCoverageFixture() {
  const coverageInventory = structuredClone(inventory);
  coverageInventory.upstreams.webawesome.version = '8.0.0-test';
  coverageInventory.upstreams.webawesome.commit = 'wa-test';
  coverageInventory.upstreams.shoelace.version = '2.0.0-test';
  coverageInventory.upstreams.shoelace.commit = 'sl-test';
  // A preserved (non-inverted) polarity-bearing attribute, so this fixture's own polarity-check
  // coverage is never zero (the exact vacuous shape check-migration-coverage.mjs now fails
  // closed on): `analyzeMigrationCoverage` must have at least one real pair to examine, the same
  // way the checked-in production inventory always does.
  coverageInventory.upstreams.webawesome.components
    .find((component) => component.tag === 'wa-widget')
    .surface.attributes.push({ name: 'with-icon', property: 'withIcon' });
  const upstreamTags = {
    webawesome: {
      version: '8.0.0-test',
      commit: 'wa-test',
      free: ['wa-widget', 'wa-data-grid', 'wa-include', 'wa-deferred'],
      pro: [],
    },
    shoelace: {
      version: '2.0.0-test',
      commit: 'sl-test',
      tags: ['sl-resize-observer', 'sl-static'],
    },
    noCounterpart: {
      'wa-deferred': 'The target has not shipped.',
    },
    unaliasedEvents: {},
    attributeRenames: [
      { component: 'lr-dialog', from: 'light-dismiss', to: 'light-dismiss' },
    ],
  };
  const lyraManifest = {
    modules: [
      {
        path: 'synthetic.ts',
        // Events are part of the synthetic manifest because the coverage gate measures every
        // upstream event against the events the Lyra target actually dispatches.
        declarations: coverageInventory.components.map((component) => ({
          customElement: true,
          tagName: component.tag,
          events: (component.surface.events ?? []).map((event) => ({ name: event.name })),
        })),
      },
    ],
  };
  const readme = [
    '| Component | Mirrors | Notes |',
    '|---|---|---|',
    '| `<lr-widget>` | `wa-widget` | rewritten |',
    '| `<lr-table>` | `wa-data-grid` | conceptual |',
    '| `<lr-include>` | `wa-include` | warning |',
    '| `<lr-resize-observer>` | `sl-resize-observer` | rewritten |',
    '| `<lr-static>` | `sl-static` | exact |',
    '',
  ].join('\n');
  return { inventory: coverageInventory, upstreamTags, lyraManifest, readme };
}

test('the migration contract validates every reserved rewrite rule array', () => {
  assert.equal(contract.mappings.size, 6);
  assert.equal(contract.mappings.get('sl-static').classification, 'exact');
  assert.equal(contract.mappings.get('sl-resize-observer').classification, 'rewritten');
  assert.equal(contract.mappings.get('wa-widget').classification, 'rewritten');

  for (const mutate of [
    (copy) => {
      copy.schemaVersion = 2;
    },
    (copy) => {
      delete copy.mappings[0].rewrites.methods;
    },
    (copy) => {
      copy.mappings[1].rewrites.attributes.push({ from: 'unknown', to: 'new-attribute' });
    },
    (copy) => {
      copy.mappings[1].rewrites.defaults.push({
        memberKind: 'attribute',
        member: 'mode',
        action: 'replace-value',
        from: 'compact',
      });
    },
    (copy) => {
      copy.mappings.find((mapping) => mapping.upstreamTag === 'wa-widget').rewrites.attributes[0].guess = true;
    },
    (copy) => {
      copy.mappings.find((mapping) => mapping.upstreamTag === 'wa-widget').rewrites.defaults[0].to = 'extra';
    },
    (copy) => {
      copy.mappings.find((mapping) => mapping.upstreamTag === 'wa-widget').rewrites.defaults[0].value = {
        unsafe: true,
      };
    },
    (copy) => {
      copy.mappings.find((mapping) => mapping.upstreamTag === 'sl-static').rewrites.events.push({
        from: 'sl-change',
        to: 'lr-change',
      });
    },
    (copy) => {
      copy.mappings.find((mapping) => mapping.upstreamTag === 'sl-static').classification = 'rewritten';
    },
    (copy) => {
      copy.mappings.find((mapping) => mapping.upstreamTag === 'sl-static').normalizations = {
        defaultEquivalences: [
          { memberKind: 'attribute', member: 'missing', upstream: 'medium', target: 'm' },
        ],
        inferredAttributeSuppressions: [],
      };
    },
    (copy) => {
      copy.mappings.find((mapping) => mapping.upstreamTag === 'sl-static').drift.push({
        code: 'missing-attribute',
        section: 'attributes',
        member: 'fabricated',
      });
    },
    (copy) => {
      delete copy.mappings.find((mapping) => mapping.upstreamTag === 'sl-static').parity.staticApi;
    },
    (copy) => {
      copy.mappings.find((mapping) => mapping.upstreamTag === 'sl-static').parity.runtime.registration = 'granular';
    },
    (copy) => {
      copy.upstreams.webawesome.packages[1].name = '@awesome.me/webawesome';
    },
  ]) {
    const copy = structuredClone(inventory);
    mutate(copy);
    assert.throws(() => buildMigrationContract(copy));
  }
});

test('the migration contract fails closed on accessibility profile drift', () => {
  const missingReview = structuredClone(inventory);
  delete missingReview.mappings[0].parity.accessibility;
  assert.throws(() => buildMigrationContract(missingReview), /missing accessibility parity review/);

  const unknownBehavior = structuredClone(inventory);
  unknownBehavior.accessibilityProfiles.synthetic.keyboard.push('invented-key-contract');
  assert.throws(() => buildMigrationContract(unknownBehavior), /unknown keyboard behavior invented-key-contract/);

  const staleComparison = structuredClone(inventory);
  staleComparison.mappings[0].parity.accessibility.comparison.status = 'target-additive';
  assert.throws(() => buildMigrationContract(staleComparison), /stored accessibility comparison is stale/);

  const runtime = createMigrationRuntimeInventory(inventory, { renameLedger: emptyRenameLedger() });
  assert.deepEqual(runtime.accessibilityProfiles, inventory.accessibilityProfiles);
  assert.deepEqual(
    runtime.mappings.map((mapping) => mapping.parity.accessibility),
    inventory.mappings.map((mapping) => mapping.parity.accessibility),
  );
  assert.equal(buildMigrationContract(runtime).mappings.size, inventory.mappings.length);
});

test('C-576 packaged migration preserves and validates method-edge warning evidence', () => {
  const runtime = createMigrationRuntimeInventory(inventory, { renameLedger: emptyRenameLedger() });
  const mapping = runtime.mappings.find(
    (entry) => entry.upstreamTag === 'wa-include',
  );
  mapping.rationale =
    'The reviewed null edge returns a finite 0 instead of null.';
  mapping.parity.behaviorReviewFlags.push(
    'method-edge-return-sentinel-divergence',
  );
  mapping.parity.methodEdges = [
    {
      method: 'syntheticEdge',
      evidence: {
        upstream: 'pinned-package-black-box',
        target: 'lyra-authored-contract-and-automated-tests',
      },
      cases: [
        {
          case: 'null-argument',
          arguments: ['null'],
          upstream: { kind: 'sentinel', value: null },
          target: { kind: 'sentinel', value: 0 },
          status: 'different',
        },
      ],
      rationale: 'The reviewed null edge returns a finite 0 instead of null.',
    },
  ];

  const contract = buildMigrationContract(runtime);
  assert.deepEqual(
    contract.mappings.get('wa-include').parity.methodEdges,
    mapping.parity.methodEdges,
  );
  const report = migrateText('<wa-include></wa-include>\n', contract, {
    file: 'method-edge.html',
  });
  assert.equal(report.content, '<wa-include></wa-include>\n');
  assert.deepEqual(
    report.warnings[0].behaviorReviewFlags,
    mapping.parity.behaviorReviewFlags,
  );
  assert.match(report.warnings[0].message, /finite 0 instead of null/u);

  const falselyExact = structuredClone(runtime);
  const falselyExactMapping = falselyExact.mappings.find(
    (entry) => entry.upstreamTag === 'wa-include',
  );
  falselyExactMapping.classification = 'exact';
  falselyExactMapping.rationale = null;
  assert.throws(
    () => buildMigrationContract(falselyExact),
    /method-edge divergence requires warning-required classification/u,
  );

  const malformed = structuredClone(runtime);
  delete malformed.mappings.find(
    (entry) => entry.upstreamTag === 'wa-include',
  ).parity.methodEdges[0].cases[0].arguments;
  assert.throws(
    () => buildMigrationContract(malformed),
    /malformed method-edge parity case/u,
  );
});

test('free and Pro package identities share the Web Awesome ecosystem without conflating tiers', () => {
  assert.deepEqual(
    contract.packageIdentities.get('@awesome.me/webawesome'),
    { ecosystem: 'webawesome', tiers: new Set(['free']) },
  );
  assert.deepEqual(
    contract.packageIdentities.get('@awesome.me/webawesome-pro'),
    { ecosystem: 'webawesome', tiers: new Set(['free', 'pro']) },
  );
  assert.deepEqual(
    contract.packageIdentities.get('@shoelace-style/shoelace'),
    { ecosystem: 'shoelace', tiers: new Set(['free']) },
  );
});

test('the packaged runtime projection stays narrow, complete, and fail-closed', () => {
  const runtimeInventory = createMigrationRuntimeInventory(checkedInventory, { renameLedger: readRenameLedger(), exportDeprecations: readExportDeprecations(), compatibilityContext: checkedCompatibilityContext });
  const runtimeContract = buildMigrationContract(runtimeInventory);
  const accordionItem = runtimeInventory.components.find((component) => component.tag === 'lr-accordion-item');
  const checkedPackageJson = JSON.parse(fs.readFileSync(path.join(scriptDir, '..', 'package.json'), 'utf8'));
  assert.equal(checkedCompatibilityContext.packageVersion, checkedPackageJson.version);
  assert.equal(
    checkedCompatibilityContext.componentRegistrationRoutes['lr-accordion-item'],
    './components/lr-accordion-item.js',
    'registration alias must be established from the checked current package version and exports',
  );
  assert.equal(accordionItem?.registrationRoute, './components/lr-accordion-item.js');
  assert.equal(runtimeInventory.migrationRuntimeSchemaVersion, MIGRATION_RUNTIME_SCHEMA_VERSION);
  assert.deepEqual(
    runtimeInventory.lyraRenames.profiles.map((profile) => profile.origin),
    ['lyra-v21', 'lyra-v22', 'lyra-v25', 'lyra-v26', 'lyra-v31', 'lyra-v32'],
    'the packaged CLI must carry every reviewed rename profile, projected from the authored ledger',
  );
  assert.throws(
    () => createMigrationRuntimeInventory(checkedInventory),
    /needs the rename ledger/,
    'a build that forgets the ledger must fail instead of publishing empty rename profiles',
  );
  assert.equal(runtimeContract.mappings.size, checkedInventory.mappings.length);
  for (const component of runtimeInventory.components) {
    const needed = new Set(checkedInventory.localMigrations.filter((profile) => profile.tag === component.tag)
      .flatMap((profile) => profile.defaults.map((rule) => rule.member)));
    assert.deepEqual(component.surface.attributes.map((attribute) => attribute.name).sort(), [...needed].sort());
    for (const attribute of component.surface.attributes)
      assert.deepEqual(Object.keys(attribute).sort(), ['name', 'type']);
  }

  assert.deepEqual(
    runtimeContract.packageIdentities.get('@awesome.me/webawesome-pro'),
    { ecosystem: 'webawesome', tiers: new Set(['free', 'pro']) },
  );
  // A ceiling on the PROJECTION, not a byte budget: the checked-in inventory is ~6 MB, so this
  // proves the CLI still ships a narrow slice of it rather than the whole public surface. Raise it
  // only while that ratio stays overwhelming -- a jump toward the full inventory is the regression.
  // The lyra-v21 profile's ~500 rename entries (about 95 KB) and the aliases they name moved the
  // projection to about 530 KB, still under a sixth of the inventory.
  assert.ok(
    JSON.stringify(runtimeInventory).length < 560_000,
    'the CLI must not republish the multi-megabyte public-surface inventory',
  );

  const malformed = structuredClone(runtimeInventory);
  malformed.mappings[0].rewrites.attributes.push({ from: 'old', to: 'new', guess: true });
  assert.throws(() => buildMigrationContract(malformed), /unknown key/);

});

test('the packaged runtime executes from its adjacent projected contract with no package dependencies', () => {
  const scratch = fs.mkdtempSync(path.join(os.tmpdir(), 'lyra-migrate-packaged-runtime-v8-'));
  try {
    const cliDir = path.join(scratch, 'cli');
    const sourceDir = path.join(scratch, 'consumer');
    fs.mkdirSync(cliDir);
    fs.mkdirSync(sourceDir);
    const { outputs } = buildMigrationRuntime(scriptDir, cliDir);
    const cliOutput = Object.entries(outputs).find(([file]) => path.basename(file) === 'migrate-wa.mjs')[1];
    assert.deepEqual(Object.keys(cliOutput.inputs).filter((file) => file.split(/[\\/]/u).includes('node_modules')), []);
    assert.deepEqual(cliOutput.imports.filter(({ external, path: specifier }) => external && !isBuiltin(specifier)), []);
    fs.writeFileSync(path.join(cliDir, MIGRATION_CONTRACT_FILE), encodeMigrationContract(checkedMigrationContract));

    const source = path.join(sourceDir, 'component.ts');
    fs.writeFileSync(
      source,
      [
        "import '@awesome.me/webawesome/dist/components/accordion-item/accordion-item.js';",
        "document.body.innerHTML = '<wa-accordion-item>Panel</wa-accordion-item>';",
        '',
      ].join('\n'),
    );
    const result = spawnSync(process.execPath, [path.join(cliDir, 'migrate-wa.mjs'), sourceDir], {
      cwd: scratch,
      encoding: 'utf8',
    });
    assert.equal(result.status, 0, result.stderr);
    assert.equal(
      fs.readFileSync(source, 'utf8'),
      [
        "import '@aceshooting/lyra-ui/components/lr-accordion-item.js';",
        "document.body.innerHTML = '<lr-accordion-item>Panel</lr-accordion-item>';",
        '',
      ].join('\n'),
    );
  } finally {
    fs.rmSync(scratch, { recursive: true, force: true });
  }
});

test('inventory-v1 migration coverage classifies every pinned tag without claiming blanket renames', () => {
  const inputs = migrationCoverageFixture();
  const result = analyzeMigrationCoverage(inputs);
  assert.deepEqual(result.errors, []);
  assert.deepEqual(result.summary.classifications, {
    exact: 1,
    rewritten: 2,
    'warning-required': 1,
    'conceptual-only': 1,
    unsupported: 1,
  });
  assert.equal(result.summary.automatic, 3);
  assert.equal(result.summary.manual, 3);
  assert.equal(result.summary.relationships, 5);
  assert.equal(result.summary.polarityCheckable, 1);
  assert.match(
    formatMigrationCoverageSummary(result.summary, inputs.upstreamTags),
    /3 automatic, 3 manual, 5 README relationships, 1 polarity-checkable pair\(s\) examined\./,
  );
});

test('migration coverage reads inherited events from a compact Lyra manifest', () => {
  const inputs = migrationCoverageFixture();
  const widget = inputs.lyraManifest.modules[0].declarations.find(
    (declaration) => declaration.tagName === 'lr-widget',
  );
  const inheritedEvents = widget.events;
  widget.name = 'LyraWidget';
  widget.superclass = { name: 'LyraWidgetBase', module: '/synthetic-base.js' };
  delete widget.events;
  inputs.lyraManifest.modules.unshift({
    path: 'synthetic-base.ts',
    declarations: [{ kind: 'class', name: 'LyraWidgetBase', events: inheritedEvents }],
  });

  assert.deepEqual(
    analyzeMigrationCoverage(inputs).errors,
    [],
    'a migrated listener remains covered when its event is declared on a resolvable base class',
  );
});

test('migration coverage fails closed on relationship, fiction, dangling, polarity, and schema drift', () => {
  const cases = [
    {
      expected: 'no inventory migration classification',
      mutate(inputs) {
        inputs.inventory.mappings = inputs.inventory.mappings.filter(
          (mapping) => mapping.upstreamTag !== 'sl-static',
        );
      },
    },
    {
      expected: 'fictional upstream inventory mapping',
      mutate(inputs) {
        inputs.inventory.mappings.push({
          ...structuredClone(inputs.inventory.mappings[0]),
          upstreamTag: 'wa-fictional',
        });
      },
    },
    {
      expected: 'README relationship targets lr-table, inventory targets lr-widget',
      mutate(inputs) {
        inputs.readme = inputs.readme.replace(
          '| `<lr-widget>` | `wa-widget` |',
          '| `<lr-table>` | `wa-widget` |',
        );
      },
    },
    {
      expected: 'README relationship target is not a registered Lyra tag',
      mutate(inputs) {
        inputs.readme = inputs.readme.replace(
          '| `<lr-widget>` | `wa-widget` |',
          '| `<lr-missing>` | `wa-widget` |',
        );
      },
    },
    {
      expected: 'named in README but no pinned upstream release ships it',
      mutate(inputs) {
        inputs.readme += '\n`wa-fictional`\n';
      },
    },
    {
      expected: 'ambiguous README mirror entry',
      mutate(inputs) {
        inputs.readme = inputs.readme.replace(
          '| `<lr-table>` | `wa-data-grid` | conceptual |',
          '| `<lr-table>` | `wa-data-grid` | conceptual |\n| `<lr-table>` | `wa-widget` | duplicate |',
        );
      },
    },
    {
      expected: 'inverts attribute polarity',
      mutate(inputs) {
        inputs.upstreamTags.attributeRenames[0] = {
          component: 'lr-dialog',
          from: 'light-dismiss',
          to: 'no-light-dismiss',
        };
      },
    },
    {
      expected: 'inverts attribute polarity',
      mutate(inputs) {
        const mapping = inputs.inventory.mappings.find(
          (entry) => entry.upstreamTag === 'wa-widget',
        );
        mapping.rewrites.attributes[0].to = 'no-new-attribute';
      },
    },
    {
      expected: 'rewrites.methods must be an array',
      mutate(inputs) {
        delete inputs.inventory.mappings[0].rewrites.methods;
      },
    },
    {
      // A mirrored event that survives under a different name is the quietest parity break
      // there is: the migrated markup parses and the listener silently never fires again.
      expected: 'wa-old-event migrates to lr-new-event, which lr-widget does not dispatch',
      mutate(inputs) {
        const widget = inputs.lyraManifest.modules[0].declarations.find(
          (declaration) => declaration.tagName === 'lr-widget',
        );
        widget.events = [];
      },
    },
    {
      // Dropping the explicit rewrite falls back to the mechanical prefix swap, which lands on a
      // name nothing dispatches -- the gate must not accept the codemod's own guess as coverage.
      expected: 'wa-old-event migrates to lr-old-event, which lr-widget does not dispatch',
      mutate(inputs) {
        inputs.inventory.mappings.find(
          (mapping) => mapping.upstreamTag === 'wa-widget',
        ).rewrites.events = [];
      },
    },
    {
      expected: 'unaliasedEvents exemption is stale',
      mutate(inputs) {
        inputs.upstreamTags.unaliasedEvents['wa-widget wa-old-event'] = 'Synthetic exemption.';
      },
    },
    {
      expected: 'unaliasedEvents exemption no longer applies to any pinned upstream event',
      mutate(inputs) {
        inputs.upstreamTags.unaliasedEvents['wa-widget wa-fictional'] = 'Synthetic exemption.';
      },
    },
    {
      expected: 'noCounterpart may exempt only an unsupported inventory mapping',
      mutate(inputs) {
        inputs.readme = inputs.readme.replace('| `<lr-static>` | `sl-static` | exact |\n', '');
        inputs.upstreamTags.noCounterpart['sl-static'] = 'Synthetic exemption.';
      },
    },
  ];

  for (const { expected, mutate } of cases) {
    const inputs = migrationCoverageFixture();
    mutate(inputs);
    const result = analyzeMigrationCoverage(inputs);
    assert.ok(
      result.errors.some((error) => error.includes(expected)),
      `${expected}:\n${result.errors.join('\n')}`,
    );
  }
});

test('a documented unaliasedEvents reason is the only way an unmirrored upstream event passes', () => {
  const inputs = migrationCoverageFixture();
  inputs.lyraManifest.modules[0].declarations.find(
    (declaration) => declaration.tagName === 'lr-widget',
  ).events = [];

  const undocumented = analyzeMigrationCoverage(structuredClone(inputs));
  assert.ok(undocumented.errors.some((error) => error.includes('lr-widget does not dispatch')));

  const blank = structuredClone(inputs);
  blank.upstreamTags.unaliasedEvents['wa-widget wa-old-event'] = '   ';
  assert.ok(
    analyzeMigrationCoverage(blank).errors.some((error) => error.includes('lr-widget does not dispatch')),
    'a whitespace-only reason is not a reason',
  );

  const documented = structuredClone(inputs);
  documented.upstreamTags.unaliasedEvents['wa-widget wa-old-event'] =
    'Synthetic: the widget deliberately has no equivalent notification.';
  assert.deepEqual(analyzeMigrationCoverage(documented).errors, []);
});

test('the checked-in inventory is executable and carries its explicit event-prefix rewrite', () => {
  const checkedContract = buildMigrationContract(checkedInventory, {
    compatibilityContext: checkedCompatibilityContext,
  });
  const input = [
    `import '@shoelace-style/shoelace/dist/components/animation/animation.js';`,
    '<sl-animation @sl-start="onStart"></sl-animation>',
    '',
  ].join('\n');
  const result = migrateText(input, checkedContract, {
    file: 'real.html',
    rewriteBarePackages: new Set(['shoelace']),
  });
  assert.equal(
    result.content,
    [
      `import '@aceshooting/lyra-ui/components/lr-animation.js';`,
      '<lr-animation @lr-start="onStart"></lr-animation>',
      '',
    ].join('\n'),
  );
  assert.equal(result.warnings.length, 1);
  assert.equal(result.warnings[0].warningCode, 'BEHAVIOR_REVIEW_REQUIRED');
  assert.equal(result.warnings[0].upstreamTag, 'sl-animation');
  assert.deepEqual(result.warnings[0].behaviorReviewFlags, ['reduced-motion-default']);
  assert.match(result.warnings[0].message, /prefers-reduced-motion/u);
});

test('declarative data-dialog and data-drawer actions survive migration untouched and unflagged', () => {
  const checkedContract = buildMigrationContract(checkedInventory, {
    compatibilityContext: checkedCompatibilityContext,
  });
  const input = [
    '<wa-button data-dialog="open edit-user">Edit</wa-button>',
    '<wa-dialog id="edit-user" label="Edit user">',
    '  <wa-button slot="footer" data-dialog="close">Cancel</wa-button>',
    '</wa-dialog>',
    '<button data-drawer="open filters">Filters</button>',
    '<wa-drawer id="filters" label="Filters">',
    '  <button data-drawer="close">Done</button>',
    '</wa-drawer>',
    '',
  ].join('\n');
  const result = migrateText(input, checkedContract, { file: 'declarative.html' });
  for (const kept of [
    '<lr-button data-dialog="open edit-user">',
    'data-dialog="close"',
    '<button data-drawer="open filters">',
    'data-drawer="close"',
  ]) {
    assert.ok(result.content.includes(kept), `${kept} is preserved`);
  }
  assert.match(result.content, /<lr-dialog\b[^>]*\bid="edit-user"/u);
  assert.match(result.content, /<lr-drawer\b[^>]*\bid="filters"/u);
  assert.equal(result.content.includes('wa-'), false);
  const flagged = result.warnings.filter((entry) => /data-(?:dialog|drawer)/u.test(JSON.stringify(entry)));
  assert.deepEqual(flagged, []);
});

test('imperative construction requiring unassigned inserted defaults is blocked at the tag literal', () => {
  const checkedContract = buildMigrationContract(checkedInventory);
  const input = [
    "const badge = document.createElement('wa-badge');",
    "const shoelaceBadge = createElement('sl-badge');",
    '',
  ].join('\n');
  const result = migrateText(input, checkedContract, { file: 'imperative.ts' });

  assert.equal(result.content, input);
  assert.deepEqual(
    result.warnings.filter((entry) => entry.warningCode === 'IMPERATIVE_DEFAULT_REVIEW')
      .map(({ upstreamTag, line, column }) => ({ upstreamTag, line, column })),
    [
      { upstreamTag: 'wa-badge', line: 1, column: 39 },
      { upstreamTag: 'sl-badge', line: 2, column: 38 },
    ],
  );
});

test('pure custom-element registry lookups still rewrite tags whose constructors need defaults', () => {
  const checkedContract = buildMigrationContract(checkedInventory);
  const input = [
    "const Badge = customElements.get('wa-badge');",
    "await customElements.whenDefined('sl-badge');",
    '',
  ].join('\n');
  const result = migrateText(input, checkedContract, { file: 'lookups.ts' });

  assert.equal(
    result.content,
    [
      "const Badge = customElements.get('lr-badge');",
      "await customElements.whenDefined('lr-badge');",
      '',
    ].join('\n'),
  );
  assert.deepEqual(result.warnings, []);
});

test('direct, aliased, destructured, and bound document factories all require default proof', () => {
  const checkedContract = buildMigrationContract(checkedInventory);
  const lines = [
    "const direct = document.createElement('wa-badge');",
    'const factory = document.createElement;',
    "const aliased = factory.call(document, 'wa-badge');",
    'const { createElement: destructuredFactory } = document;',
    "const destructured = destructuredFactory('sl-badge');",
    'const boundFactory = document.createElement.bind(document);',
    "const bound = boundFactory('wa-badge');",
    "const immediateBound = document.createElement.bind(document)('sl-badge');",
    'const wrapper = (tag) => document.createElement(tag);',
    "const wrapped = wrapper('wa-badge');",
    '',
  ];
  const input = lines.join('\n');
  const result = migrateText(input, checkedContract, { file: 'factory-aliases.ts' });
  const expectedLocations = [1, 3, 5, 7, 8, 10].map((line) => ({
    line,
    column: lines[line - 1].indexOf([5, 8].includes(line) ? 'sl-badge' : 'wa-badge') + 1,
  }));

  assert.equal(result.content, input);
  assert.deepEqual(
    result.warnings.filter((entry) => entry.warningCode === 'IMPERATIVE_DEFAULT_REVIEW')
      .map(({ line, column }) => ({ line, column })),
    expectedLocations,
  );
});

test('optional, computed, parenthesized, and static-template DOM construction all fail closed', () => {
  const lines = [
    "const optionalBoth = document?.createElement?.('wa-widget');",
    "const optionalCall = document.createElement?.('wa-widget');",
    "const optionalMember = document?.createElement('wa-widget');",
    "const computed = document['createElement']('wa-widget');",
    "const optionalComputed = document?.['createElement']?.('wa-widget');",
    'const templateComputed = document[`createElement`](`wa-widget`);',
    "const parenthesized = (document.createElement)('wa-widget');",
    "const assertedDocument = (document as Document).createElement('wa-widget');",
    "const genericAssertedDocument = (document as Pick<Document, 'createElement'>).createElement('wa-widget');",
    "const nonNullDocument = document!.createElement('wa-widget');",
    'const staticTemplate = document.createElement(`wa-widget`);',
    "const windowOptional = window?.document?.createElement?.('wa-widget');",
    '',
  ];
  const input = lines.join('\n');
  const result = migrateText(input, contract, { file: 'factory-syntax.ts' });

  assert.equal(result.content, input);
  assert.deepEqual(
    result.warnings
      .filter((entry) => entry.warningCode === 'IMPERATIVE_DEFAULT_REVIEW')
      .map(({ upstreamTag, line, column, action }) => ({ upstreamTag, line, column, action })),
    lines.slice(0, -1).map((lineText, index) => ({
      upstreamTag: 'wa-widget',
      line: index + 1,
      column: lineText.indexOf('wa-widget') + 1,
      action: 'manual-review',
    })),
  );
});

test('static registry access through templates and TypeScript wrappers remains a lookup', () => {
  const lines = [
    "const templateGet = customElements[`get`]('sl-static');",
    "const optionalTemplateGet = customElements?.[`get`]?.('sl-static');",
    "const assertedGet = (customElements as CustomElementRegistry).get('sl-static');",
    "const genericAssertedGet = (customElements as Pick<CustomElementRegistry, 'get'>).get('sl-static');",
    "const nonNullGet = customElements!.get('sl-static');",
    "const templateWhenDefined = customElements[`whenDefined`]('sl-static');",
    "const optionalTemplateWhenDefined = customElements?.[`whenDefined`]?.('sl-static');",
    "const assertedWhenDefined = (customElements as CustomElementRegistry).whenDefined('sl-static');",
    "const nonNullWhenDefined = customElements!.whenDefined('sl-static');",
    '',
  ];
  const input = lines.join('\n');
  const result = migrateText(input, contract, { file: 'registry-syntax.ts' });

  assert.equal(result.content, input.replaceAll('sl-static', 'lr-static'));
  assert.deepEqual(result.warnings, []);
  assert.equal(result.changes.filter((entry) => entry.action === 'rewrite-tag').length, 9);
});

test('TypeScript-wrapped DOM globals still respect lexical shadows', () => {
  const input = [
    'function render(document: Document, customElements: CustomElementRegistry) {',
    "  const a = document[`createElement`]('wa-widget');",
    "  const b = (document as Document).createElement('wa-widget');",
    "  const c = document!.createElement('wa-widget');",
    "  const A = customElements[`get`]('sl-static');",
    "  const B = (customElements as CustomElementRegistry).get('sl-static');",
    "  const C = customElements!.whenDefined('sl-static');",
    '  return [a, b, c, A, B, C];',
    '}',
    '',
  ].join('\n');
  const result = migrateText(input, contract, { file: 'wrapped-shadows.ts' });

  assert.equal(result.content, input);
  assert.deepEqual(result.changes, []);
  assert.deepEqual(result.warnings, []);
});

test('every shipped insert-if-absent mapping blocks imperative construction', () => {
  const checkedContract = buildMigrationContract(checkedInventory);
  const mappings = checkedInventory.mappings.filter((mapping) =>
    mapping.rewrites.defaults.some((rule) => rule.action === 'insert-if-absent'));
  assert.ok(mappings.length > 0);
  const lines = mappings.map(
    (mapping, index) => `const element${index} = document.createElement('${mapping.upstreamTag}');`,
  );
  const input = `${lines.join('\n')}\n`;
  const result = migrateText(input, checkedContract, { file: 'all-imperative-defaults.ts' });

  assert.equal(result.content, input);
  assert.deepEqual(
    result.warnings
      .filter((entry) => entry.warningCode === 'IMPERATIVE_DEFAULT_REVIEW')
      .map(({ upstreamTag, line, column, action }) => ({ upstreamTag, line, column, action })),
    mappings.map((mapping, index) => ({
      upstreamTag: mapping.upstreamTag,
      line: index + 1,
      column: lines[index].indexOf(mapping.upstreamTag) + 1,
      action: 'manual-review',
    })),
  );
  assert.deepEqual(
    result.changes.filter((entry) => entry.action === 'rewrite-tag'),
    [],
  );
});

test('destructured rest parameters and generator methods keep DOM-global shadows local', () => {
  const lines = [
    'function restArray(...[document]) {',
    "  return document.createElement('wa-widget');",
    '}',
    'function restObject(...{ customElements }) {',
    "  return customElements.get('sl-static');",
    '}',
    'function registryRestArray(...[customElements]) {',
    "  return customElements.get('sl-static');",
    '}',
    'function documentRestObject(...{ document }) {',
    "  return document.createElement('wa-widget');",
    '}',
    'const objectView = {',
    '  *render(document) {',
    "    return document.createElement('wa-widget');",
    '  },',
    '  async *find(customElements) {',
    "    return customElements.get('sl-static');",
    '  },',
    '  *renderGeneric<T extends Record<string, unknown>>(document: Document) {',
    "    return document.createElement('wa-widget');",
    '  },',
    '};',
    'class View {',
    '  *render(document: Document) {',
    "    return document.createElement('wa-widget');",
    '  }',
    '  async *find(customElements: CustomElementRegistry) {',
    "    return customElements.get('sl-static');",
    '  }',
    '  async *findGeneric<T extends Record<string, unknown>>(customElements: CustomElementRegistry) {',
    "    return customElements.get('sl-static');",
    '  }',
    '}',
    "const globalWidget = document.createElement('wa-widget');",
    "const GlobalStatic = customElements.get('sl-static');",
    '',
  ];
  const input = lines.join('\n');
  const result = migrateText(input, contract, { file: 'generator-shadows.ts' });

  assert.equal(
    result.content,
    input.replace(
      "const GlobalStatic = customElements.get('sl-static');",
      "const GlobalStatic = customElements.get('lr-static');",
    ),
  );
  assert.deepEqual(
    result.warnings
      .filter((entry) => entry.warningCode === 'IMPERATIVE_DEFAULT_REVIEW')
      .map(({ upstreamTag, line, column }) => ({ upstreamTag, line, column })),
    [{
      upstreamTag: 'wa-widget',
      line: lines.indexOf("const globalWidget = document.createElement('wa-widget');") + 1,
      column: lines.at(-3).indexOf('wa-widget') + 1,
    }],
  );
  assert.equal(result.changes.filter((entry) => entry.action === 'rewrite-tag').length, 1);
});

test('unconditional immediate attribute and property writes prove inserted defaults unnecessary', () => {
  const checkedContract = buildMigrationContract(checkedInventory);
  const input = [
    'const factory = document.createElement.bind(document);',
    "const badge = factory('wa-badge');",
    "badge.setAttribute('appearance', appearance);",
    "badge.variant = 'neutral';",
    "const qr = document.createElement('sl-qr-code');",
    'qr.background = background;',
    "qr.setAttribute('fill', fill);",
    '',
  ].join('\n');
  const result = migrateText(input, checkedContract, { file: 'proved-defaults.ts' });

  assert.equal(
    result.content,
    input.replace("factory('wa-badge')", "factory('lr-badge')")
      .replace("document.createElement('sl-qr-code')", "document.createElement('lr-qr-code')"),
  );
  assert.deepEqual(
    result.warnings.map((entry) => entry.warningCode),
    ['OPTIONAL_PEER_REQUIRED'],
  );
});

test('partial, conditional, and post-escape default writes remain manual', () => {
  const checkedContract = buildMigrationContract(checkedInventory);
  const lines = [
    "const partial = document.createElement('wa-badge');",
    "partial.appearance = 'accent';",
    '',
    "const conditional = document.createElement('sl-badge');",
    "if (enabled) conditional.variant = 'primary';",
    '',
    "const escaped = document.createElement('sl-badge');",
    'mount(escaped);',
    "escaped.variant = 'primary';",
    '',
  ];
  const input = lines.join('\n');
  const result = migrateText(input, checkedContract, { file: 'unsafe-defaults.ts' });

  assert.equal(result.content, input);
  assert.deepEqual(
    result.warnings.filter((entry) => entry.warningCode === 'IMPERATIVE_DEFAULT_REVIEW')
      .map(({ line, column }) => ({ line, column })),
    [1, 4, 7].map((line) => ({
      line,
      column: lines[line - 1].indexOf(line === 1 ? 'wa-badge' : 'sl-badge') + 1,
    })),
  );
});

test('short aliases, literal examples, and expressions containing alias text do not fool proof', () => {
  const checkedContract = buildMigrationContract(checkedInventory);
  const safe = [
    "const x = document.createElement('wa-badge');",
    "x.appearance = 'accent';",
    "x.variant = 'neutral';",
    '',
  ].join('\n');
  const safeResult = migrateText(safe, checkedContract, { file: 'short-alias.ts' });
  assert.equal(safeResult.content, safe.replace('wa-badge', 'lr-badge'));
  assert.deepEqual(safeResult.warnings, []);

  const stringExample = [
    "const example = \"document.createElement('wa-badge')\";",
    "const template = `document.createElement('sl-badge')`;",
    "const expression = /document\\.createElement\\('wa-badge'\\)/;",
    '',
  ].join('\n');
  const stringResult = migrateText(stringExample, checkedContract, { file: 'examples.ts' });
  assert.equal(stringResult.content, stringExample);
  assert.deepEqual(stringResult.changes, []);
  assert.deepEqual(stringResult.warnings, []);

  const interpolated = [
    "const badge = `${document.createElement('wa-badge')}`;",
    '',
  ].join('\n');
  const interpolatedResult = migrateText(interpolated, checkedContract, { file: 'interpolated.ts' });
  assert.equal(interpolatedResult.content, interpolated);
  assert.equal(
    interpolatedResult.warnings.filter(
      (entry) => entry.warningCode === 'IMPERATIVE_DEFAULT_REVIEW' && entry.line === 1,
    ).length,
    1,
  );

  const escapingAssignment = [
    "const badge = document.createElement('wa-badge');",
    "badge.setAttribute('appearance', chooseAppearance(badge));",
    "badge.variant = 'neutral';",
    '',
  ].join('\n');
  const escapingResult = migrateText(escapingAssignment, checkedContract, { file: 'escaping.ts' });
  assert.equal(escapingResult.content, escapingAssignment);
  assert.equal(
    escapingResult.warnings.filter((entry) => entry.warningCode === 'IMPERATIVE_DEFAULT_REVIEW').length,
    1,
  );
});

test('reassigned and shadowed factory-shaped identifiers are never treated as proven DOM factories', () => {
  const checkedContract = buildMigrationContract(checkedInventory);
  const input = [
    'let reassigned = document.createElement.bind(document);',
    'reassigned = otherFactory;',
    "const first = reassigned('wa-badge');",
    "first.appearance = 'accent';",
    "first.variant = 'neutral';",
    '',
    'const outer = document.createElement.bind(document);',
    'function render(outer) {',
    "  const second = outer('sl-badge');",
    "  second.variant = 'primary';",
    '}',
    '',
    'const document = fakeDocument;',
    "const third = document.createElement('wa-badge');",
    "third.appearance = 'accent';",
    "third.variant = 'neutral';",
    '',
  ].join('\n');
  const result = migrateText(input, checkedContract, { file: 'shadowed.ts' });

  assert.equal(result.content, input);
  assert.deepEqual(result.changes, []);
  assert.deepEqual(result.warnings, []);
});

test('unrelated nested DOM-global parameters do not suppress module-scope construction or lookup', () => {
  const constructionInput = [
    'function unrelated(document) { return document; }',
    "const widget = document.createElement('wa-widget');",
    '',
  ].join('\n');
  const construction = migrateText(constructionInput, contract, {
    file: 'mixed-document-shadow.ts',
  });

  assert.equal(construction.content, constructionInput);
  assert.deepEqual(
    construction.warnings
      .filter((entry) => entry.warningCode === 'IMPERATIVE_DEFAULT_REVIEW')
      .map(({ upstreamTag, line, column }) => ({ upstreamTag, line, column })),
    [{ upstreamTag: 'wa-widget', line: 2, column: 40 }],
  );

  const lookupInput = [
    'function unrelated(customElements) { return customElements; }',
    "const Widget = customElements.get('wa-widget');",
    '',
  ].join('\n');
  const lookup = migrateText(lookupInput, contract, {
    file: 'mixed-registry-shadow.ts',
  });

  assert.equal(lookup.content, lookupInput.replace('wa-widget', 'lr-widget'));
  assert.deepEqual(lookup.warnings, []);

  const genuinelyShadowed = [
    'function render(document, customElements) {',
    "  const widget = document.createElement('wa-widget');",
    "  const Widget = customElements.get('wa-widget');",
    '  return [widget, Widget];',
    '}',
    '',
  ].join('\n');
  const shadowed = migrateText(genuinelyShadowed, contract, {
    file: 'genuinely-shadowed.ts',
  });
  assert.equal(shadowed.content, genuinelyShadowed);
  assert.deepEqual(shadowed.changes, []);
  assert.deepEqual(shadowed.warnings, []);
});

test('block var declarations shadow DOM globals throughout their containing function', () => {
  const input = [
    'function render(flag) {',
    '  if (flag) { var document = fakeDocument; }',
    "  return document.createElement('sl-static');",
    '}',
    'function find(flag) {',
    '  if (flag) { var customElements = fakeRegistry; }',
    "  return customElements.get('sl-static');",
    '}',
    '',
  ].join('\n');
  const result = migrateText(input, contract, { file: 'function-scoped-var.ts' });

  assert.equal(result.content, input);
  assert.deepEqual(result.changes, []);
  assert.deepEqual(result.warnings, []);
});

test('block function declarations conservatively shadow DOM globals for the containing function', () => {
  const input = [
    'function render(flag) {',
    '  if (flag) { function document() {} }',
    "  return document.createElement('sl-static');",
    '}',
    'function find(flag) {',
    '  if (flag) { function customElements() {} }',
    "  return customElements.get('sl-static');",
    '}',
    '',
  ].join('\n');
  const result = migrateText(input, contract, { file: 'annex-b-functions.js' });

  assert.equal(result.content, input);
  assert.deepEqual(result.changes, []);
  assert.deepEqual(result.warnings, []);
});

test('callable default parameters shadow DOM globals in functions, methods, and arrows', () => {
  const input = [
    'function render(document = getDocument()) {',
    "  return document.createElement('sl-static');",
    '}',
    'function find(customElements = getRegistry()) {',
    "  return customElements.get('sl-static');",
    '}',
    'class View {',
    '  render(document = getDocument()) {',
    "    return document.createElement('sl-static');",
    '  }',
    '  find(customElements = getRegistry()) {',
    "    return customElements.get('sl-static');",
    '  }',
    '}',
    "const renderArrow = (document = getDocument()) => document.createElement('sl-static');",
    "const findArrow = (customElements = getRegistry()) => customElements.get('sl-static');",
    "function selfDefault(document = document.createElement('sl-static')) {}",
    "function registryDefault(customElements = customElements.get('sl-static')) {}",
    '',
  ].join('\n');
  const result = migrateText(input, contract, { file: 'default-parameters.ts' });

  assert.equal(result.content, input);
  assert.deepEqual(result.changes, []);
  assert.deepEqual(result.warnings, []);
});

test('generic and computed callables keep their DOM-global parameters lexically shadowed', () => {
  const input = [
    'function render<T>(document = getDocument()) {',
    "  return document.createElement('sl-static');",
    '}',
    'async function find<T extends Record<string, Array<Promise<number>>>>(customElements: CustomElementRegistry) {',
    "  return customElements.get('sl-static');",
    '}',
    'class View {',
    '  render<T extends Promise<Record<string, Array<number>>>>(document: Document) {',
    "    return document.createElement('sl-static');",
    '  }',
    "  ['find']<T extends Record<string, Array<Promise<number>>>>(customElements: CustomElementRegistry) {",
    "    return customElements.get('sl-static');",
    '  }',
    '}',
    '',
  ].join('\n');
  const result = migrateText(input, contract, { file: 'generic-callables.ts' });

  assert.equal(result.content, input);
  assert.deepEqual(result.changes, []);
  assert.deepEqual(result.warnings, []);
});

test('factory aliases remain inside their lexical declaration scope', () => {
  const input = [
    'const globalMake = document.createElement.bind(document);',
    'function shadowed(globalMake = getFactory()) {',
    "  return globalMake('sl-static');",
    '}',
    "const globalUse = globalMake('sl-static');",
    'function first() {',
    '  const make = document.createElement.bind(document);',
    "  const local = make('sl-static');",
    '  function nested() {',
    "    return make('sl-static');",
    '  }',
    '  return [local, nested()];',
    '}',
    'function sibling() {',
    "  return make('sl-static');",
    '}',
    "const escaped = make('sl-static');",
    '',
  ].join('\n');
  const result = migrateText(input, contract, { file: 'factory-scope.ts' });
  const expected = input
    .replace("const globalUse = globalMake('sl-static');", "const globalUse = globalMake('lr-static');")
    .replace("const local = make('sl-static');", "const local = make('lr-static');")
    .replace("return make('sl-static');", "return make('lr-static');");

  assert.equal(result.content, expected);
  assert.deepEqual(result.warnings, []);
  assert.equal(result.changes.filter((entry) => entry.action === 'rewrite-tag').length, 3);
});

test('query-selector lookups require an unshadowed document or bare lookup binding', () => {
  const input = [
    'function fromDocument(document) {',
    "  return document.querySelector('sl-static');",
    '}',
    'function fromBare(querySelector) {',
    "  return querySelector('sl-static');",
    '}',
    'function fromLocal() {',
    '  const document = fakeDocument;',
    "  return document.querySelectorAll('sl-static');",
    '}',
    'function fromWindow(window) {',
    "  return window.document.querySelector('sl-static');",
    '}',
    'function fromGlobalThis(globalThis) {',
    "  return globalThis.document.querySelector('sl-static');",
    '}',
    'try {} catch ({ document }) {',
    "  document.querySelector('sl-static');",
    '}',
    'try {} catch (customElements) {',
    "  customElements.get('sl-static');",
    '}',
    '',
  ].join('\n');
  const result = migrateText(input, contract, { file: 'shadowed-lookups.ts' });

  assert.equal(result.content, input);
  assert.deepEqual(result.changes, []);
  assert.deepEqual(result.warnings, []);
});

test('imported factory aliases and re-exports preserve the same proof across split files', () => {
  const scratch = fs.mkdtempSync(path.join(os.tmpdir(), 'lyra-migrate-factory-files-v8-'));
  try {
    const factory = path.join(scratch, 'factory.ts');
    const barrel = path.join(scratch, 'barrel.ts');
    const consumer = path.join(scratch, 'consumer.ts');
    const registration = path.join(scratch, 'registration.ts');
    fs.writeFileSync(factory, 'export const makeElement = document.createElement.bind(document);\n');
    fs.writeFileSync(barrel, "export { makeElement as make } from './factory.js';\n");
    const safeInput = [
      "import { make as createWidget } from './barrel.js';",
      "const widget = createWidget('wa-widget');",
      "widget.setAttribute('placement', placement);",
      '',
    ].join('\n');
    fs.writeFileSync(consumer, safeInput);
    fs.writeFileSync(
      registration,
      "import '@awesome.me/webawesome/dist/components/widget/widget.js';\n",
    );

    const safe = migrateFiles({ files: [consumer, barrel, factory, registration], inventory, cwd: scratch });
    assert.equal(safe.filesChanged, 2);
    assert.equal(
      fs.readFileSync(consumer, 'utf8'),
      safeInput.replace("createWidget('wa-widget')", "createWidget('lr-widget')"),
    );
    assert.equal(
      fs.readFileSync(registration, 'utf8'),
      "import '@aceshooting/lyra-ui/components/lr-widget.js';\n",
    );
    assert.deepEqual(safe.warnings, []);

    const unsafeInput = [
      "import { make as createWidget } from './barrel.js';",
      "const widget = createWidget('wa-widget');",
      'mount(widget);',
      "widget.setAttribute('placement', placement);",
      '',
    ].join('\n');
    fs.writeFileSync(consumer, unsafeInput);
    fs.writeFileSync(
      registration,
      "import '@awesome.me/webawesome/dist/components/widget/widget.js';\n",
    );

    const unsafe = migrateFiles({ files: [consumer, barrel, factory, registration], inventory, cwd: scratch });
    assert.equal(unsafe.filesChanged, 0);
    assert.equal(fs.readFileSync(consumer, 'utf8'), unsafeInput);
    assert.equal(
      unsafe.warnings.filter((entry) => entry.warningCode === 'IMPERATIVE_DEFAULT_REVIEW').length,
      1,
    );
    assert.ok(
      unsafe.warnings.some(
        (entry) => entry.warningCode === 'IMPERATIVE_DEFAULT_REVIEW'
          && entry.file === 'consumer.ts'
          && entry.line === 2
          && entry.column === 30,
      ),
    );
  } finally {
    fs.rmSync(scratch, { recursive: true, force: true });
  }
});

test('shipped Page and Video mappings retain reviewed parity classifications', () => {
  const page = checkedInventory.mappings.find((entry) => entry.upstreamTag === 'wa-page');
  assert.equal(page?.classification, 'exact');
  assert.deepEqual(page?.drift, []);

  const video = checkedInventory.mappings.find((entry) => entry.upstreamTag === 'wa-video');
  assert.equal(video?.classification, 'warning-required');
  assert.deepEqual(
    video?.drift.map(({ code, member }) => [code, member]),
    [['missing-attribute', 'playing'], ['readonly-mismatch', 'playing']],
  );

  for (const upstreamTag of ['wa-page', 'wa-video']) {
    assert.ok(!Object.hasOwn(checkedUpstreamTags.noCounterpart, upstreamTag));
  }
});

for (const extension of extensions) {
  test(`${extension} fixture applies only inventory-declared transforms`, () => {
    const input = fixture(`component.input.${extension}`);
    const expected = fixture(`component.expected.${extension}`);
    const result = migrateText(input, contract, {
      file: `component.${extension}`,
      rewriteBarePackages: new Set(['webawesome', 'shoelace']),
    });

    assert.equal(result.content, expected);
    assert.ok(result.changes.length > 0);
    assert.deepEqual(result.warnings, []);

    const rerun = migrateText(result.content, contract, {
      file: `component.${extension}`,
      rewriteBarePackages: new Set(['webawesome', 'shoelace']),
    });
    assert.equal(rerun.content, expected, 'migration must be byte-idempotent');
    assert.deepEqual(rerun.changes, []);
    assert.deepEqual(rerun.warnings, []);
  });
}

test('the full rewrite vocabulary is represented in fixture findings', () => {
  const result = migrateText(fixture('component.input.html'), contract, {
    file: 'component.html',
    rewriteBarePackages: new Set(['webawesome']),
  });
  const actions = new Set(result.changes.map((entry) => entry.action));
  for (const action of [
    'rewrite-tag',
    'rewrite-attribute',
    'rewrite-event',
    'rewrite-slot',
    'rewrite-part',
    'rewrite-css-property',
    'insert-default',
    'replace-default',
  ]) {
    assert.ok(actions.has(action), `missing ${action} fixture coverage`);
  }

  const scriptResult = migrateText(fixture('component.input.js'), contract, {
    file: 'component.js',
    rewriteBarePackages: new Set(['webawesome']),
  });
  assert.ok(scriptResult.changes.some((entry) => entry.action === 'rewrite-method'));
  assert.ok(scriptResult.changes.some((entry) => entry.action === 'rewrite-property'));
  assert.ok(scriptResult.changes.some((entry) => entry.action === 'rewrite-import'));
});

test('conceptual, warning-required, unsupported, and unknown tags remain unchanged with precise warnings', () => {
  const input = fixture('mixed.input.html');
  const result = migrateText(input, contract, {
    file: 'mixed.html',
    rewriteBarePackages: new Set(),
  });

  assert.equal(result.content, input);
  assert.deepEqual(
    new Set(result.warnings.map((entry) => entry.warningCode)),
    new Set([
      'CONCEPTUAL_MAPPING',
      'WARNING_REQUIRED',
      'UNSUPPORTED_MAPPING',
      'UNKNOWN_UPSTREAM_TAG',
      'PACKAGE_IMPORT_BLOCKED',
    ]),
  );
  for (const warning of result.warnings) {
    assert.equal(warning.file, 'mixed.html');
    assert.ok(warning.line >= 1);
    assert.ok(warning.column >= 1);
    assert.equal(warning.action, 'manual-review');
  }
});

test('supported registration deep imports follow inventory modules; bindings and unknown subpaths warn', () => {
  const input = [
    "import '@awesome.me/webawesome/dist/components/widget/widget.js';",
    "import { WaDataGrid } from '@awesome.me/webawesome/dist/components/data-grid/data-grid.js';",
    "import '@awesome.me/webawesome/dist/components/mystery/mystery.js';",
    '',
  ].join('\n');
  const result = migrateText(input, contract, {
    file: 'imports.ts',
    rewriteBarePackages: new Set(['webawesome']),
  });

  assert.match(result.content, /@aceshooting\/lyra-ui\/components\/lr-widget\.js/);
  assert.match(result.content, /import \{ WaDataGrid \} from '@awesome\.me\/webawesome/);
  assert.deepEqual(
    result.warnings.map((entry) => entry.warningCode),
    ['IMPORT_BINDING_REVIEW_REQUIRED', 'UNRESOLVED_DEEP_IMPORT'],
  );
});

test('Web Awesome Pro deep imports use the same proven granular registration mapping', () => {
  const input = "import '@awesome.me/webawesome-pro/dist/components/widget/widget.js';\n";
  const result = migrateText(input, contract, { file: 'pro-registration.ts' });

  assert.equal(
    result.content,
    "import '@aceshooting/lyra-ui/components/lr-widget.js';\n",
  );
  assert.deepEqual(result.warnings, []);
});

test('multiline and commented import syntax cannot bypass binding-import safety', () => {
  const bindingInput = [
    'import {',
    '  WaWidget,',
    '} from',
    "  '@awesome.me/webawesome/dist/components/widget/widget.js';",
    '<wa-widget></wa-widget>',
    '',
  ].join('\n');
  const bindingResult = migrateText(bindingInput, contract, { file: 'binding.ts' });
  assert.equal(bindingResult.content, bindingInput);
  assert.deepEqual(
    new Set(bindingResult.warnings.map((entry) => entry.warningCode)),
    new Set(['IMPORT_BINDING_REVIEW_REQUIRED', 'MAPPING_REVIEW_BLOCKED']),
  );

  const sideEffectInput =
    "import /* registration metadata */ '@awesome.me/webawesome/dist/components/widget/widget.js';\n";
  const sideEffectResult = migrateText(sideEffectInput, contract, { file: 'registration.ts' });
  assert.equal(
    sideEffectResult.content,
    "import /* registration metadata */ '@aceshooting/lyra-ui/components/lr-widget.js';\n",
  );
  assert.deepEqual(sideEffectResult.warnings, []);

  const dynamicInput = [
    'const registration = import(',
    '  /* chunk metadata */',
    "  '@awesome.me/webawesome/dist/components/widget/widget.js',",
    ');',
    '',
  ].join('\n');
  const dynamicResult = migrateText(dynamicInput, contract, { file: 'dynamic.ts' });
  assert.equal(dynamicResult.content, dynamicInput);
  assert.deepEqual(
    dynamicResult.warnings.map((entry) => entry.warningCode),
    ['IMPORT_BINDING_REVIEW_REQUIRED'],
  );
});

test('aliased member rewrites block their mapping across the scanned target set with persistent warnings', () => {
  const scratch = fs.mkdtempSync(path.join(os.tmpdir(), 'lyra-migrate-alias-v8-'));
  try {
    const script = path.join(scratch, 'alias.ts');
    const markup = path.join(scratch, 'view.html');
    const scriptInput = [
      "const widget = document.querySelector<HTMLElement>('wa-widget');",
      "widget?.addEventListener('wa-old-event', onChange);",
      '',
    ].join('\n');
    const markupInput = [
      "import '@awesome.me/webawesome/dist/components/widget/widget.js';",
      '<wa-widget></wa-widget>',
      '',
    ].join('\n');
    fs.writeFileSync(script, scriptInput);
    fs.writeFileSync(markup, markupInput);

    const first = migrateFiles({ files: [script, markup], inventory, cwd: scratch });
    assert.equal(first.filesChanged, 0);
    assert.equal(fs.readFileSync(script, 'utf8'), scriptInput);
    assert.equal(fs.readFileSync(markup, 'utf8'), markupInput);
    assert.ok(first.warnings.length >= 4);
    assert.deepEqual(
      new Set(first.warnings.map((entry) => entry.warningCode)),
      new Set(['ALIASED_MEMBER_REVIEW', 'MAPPING_REVIEW_BLOCKED']),
    );
    assert.ok(
      first.warnings.some(
        (entry) => entry.upstreamMember === 'wa-old-event' && entry.target === 'lr-new-event',
      ),
    );

    const rerun = migrateFiles({ files: [script, markup], inventory, cwd: scratch });
    assert.deepEqual(rerun, first);
  } finally {
    fs.rmSync(scratch, { recursive: true, force: true });
  }
});

test('dynamic default values block partial tag and import rewrites across the scanned target set', () => {
  const scratch = fs.mkdtempSync(path.join(os.tmpdir(), 'lyra-migrate-dynamic-v8-'));
  try {
    const dynamic = path.join(scratch, 'dynamic.vue');
    const registration = path.join(scratch, 'registration.ts');
    const dynamicInput = '<wa-widget :mode="mode"></wa-widget>\n';
    const registrationInput =
      "import '@awesome.me/webawesome/dist/components/widget/widget.js';\n";
    fs.writeFileSync(dynamic, dynamicInput);
    fs.writeFileSync(registration, registrationInput);

    const report = migrateFiles({ files: [dynamic, registration], inventory, cwd: scratch });
    assert.equal(report.filesChanged, 0);
    assert.equal(fs.readFileSync(dynamic, 'utf8'), dynamicInput);
    assert.equal(fs.readFileSync(registration, 'utf8'), registrationInput);
    assert.ok(
      report.warnings.some(
        (entry) => entry.warningCode === 'DYNAMIC_VALUE_REVIEW' && entry.upstreamMember === 'mode',
      ),
    );
    assert.ok(report.warnings.some((entry) => entry.warningCode === 'MAPPING_REVIEW_BLOCKED'));
  } finally {
    fs.rmSync(scratch, { recursive: true, force: true });
  }
});

test('a retained root registration import blocks automatic mappings in a mixed-safe ecosystem', () => {
  const scratch = fs.mkdtempSync(path.join(os.tmpdir(), 'lyra-migrate-root-v8-'));
  try {
    const source = path.join(scratch, 'mixed.html');
    const input = [
      "import '@awesome.me/webawesome';",
      '<wa-widget></wa-widget>',
      '<wa-data-grid></wa-data-grid>',
      '',
    ].join('\n');
    fs.writeFileSync(source, input);

    const report = migrateFiles({ files: [source], inventory, cwd: scratch });
    assert.equal(report.filesChanged, 0);
    assert.equal(fs.readFileSync(source, 'utf8'), input);
    assert.deepEqual(
      new Set(report.warnings.map((entry) => entry.warningCode)),
      new Set(['REGISTRATION_CLOSURE_REQUIRED', 'CONCEPTUAL_MAPPING', 'PACKAGE_IMPORT_BLOCKED']),
    );
  } finally {
    fs.rmSync(scratch, { recursive: true, force: true });
  }
});

test('a root registration import rewrites to the explicit all-components entry when every target is root-included', () => {
  const scratch = fs.mkdtempSync(path.join(os.tmpdir(), 'lyra-migrate-root-safe-v8-'));
  try {
    const source = path.join(scratch, 'safe.html');
    const input = [
      "import '@awesome.me/webawesome';",
      '<wa-widget></wa-widget>',
      '',
    ].join('\n');
    fs.writeFileSync(source, input);

    const report = migrateFiles({ files: [source], inventory, cwd: scratch });
    assert.equal(report.filesChanged, 1);
    assert.equal(
      fs.readFileSync(source, 'utf8'),
      [
        "import '@aceshooting/lyra-ui/all.js';",
        '<lr-widget placement="start"></lr-widget>',
        '',
      ].join('\n'),
    );
    assert.deepEqual(report.warnings, []);
  } finally {
    fs.rmSync(scratch, { recursive: true, force: true });
  }
});

test('a root package import receives granular registration for root-excluded targets and peer requirements', () => {
  const scratch = fs.mkdtempSync(path.join(os.tmpdir(), 'lyra-migrate-root-closure-v8-'));
  try {
    const source = path.join(scratch, 'safe.ts');
    const input = [
      "import '@awesome.me/webawesome-pro';",
      "document.body.innerHTML = '<wa-widget></wa-widget><wa-data-grid></wa-data-grid>';",
      '',
    ].join('\n');
    fs.writeFileSync(source, input);

    const rootExcludedInventory = structuredClone(inventory);
    const widget = rootExcludedInventory.components.find((component) => component.tag === 'lr-widget');
    widget.rootIncluded = false;
    widget.optionalPeers = ['widget-runtime'];
    const widgetMapping = rootExcludedInventory.mappings.find((mapping) => mapping.upstreamTag === 'wa-widget');
    widgetMapping.parity.runtime = {
      registration: 'granular',
      optionalPeers: ['widget-runtime'],
    };
    const dataGrid = rootExcludedInventory.mappings.find((mapping) => mapping.upstreamTag === 'wa-data-grid');
    dataGrid.classification = 'exact';
    dataGrid.rationale = null;
    dataGrid.parity.lightDom = 'surface-only';
    dataGrid.parity.behaviorReviewFlags = [];

    const report = migrateFiles({ files: [source], inventory: rootExcludedInventory, cwd: scratch });
    assert.equal(report.filesChanged, 1);
    assert.equal(
      fs.readFileSync(source, 'utf8'),
      [
        "import '@aceshooting/lyra-ui/all.js';",
        "import '@aceshooting/lyra-ui/components/lr-widget.js';",
        "document.body.innerHTML = '<lr-widget placement=\"start\"></lr-widget><lr-table></lr-table>';",
        '',
      ].join('\n'),
    );
    assert.deepEqual(
      report.warnings.map((entry) => [entry.warningCode, entry.target]),
      [['OPTIONAL_PEER_REQUIRED', 'widget-runtime']],
    );
    assert.ok(report.changes.some((entry) => entry.action === 'insert-registration'));
  } finally {
    fs.rmSync(scratch, { recursive: true, force: true });
  }
});

test('automatic markup stays unchanged until the scanned target set proves registration closure', () => {
  const scratch = fs.mkdtempSync(path.join(os.tmpdir(), 'lyra-migrate-registration-proof-v8-'));
  try {
    const importFree = path.join(scratch, 'import-free.html');
    const cdnOnly = path.join(scratch, 'cdn-only.html');
    const importFreeInput = '<wa-widget></wa-widget>\n';
    const cdnOnlyInput = [
      '<script type="module" src="https://cdn.example.test/webawesome.js"></script>',
      '<wa-widget></wa-widget>',
      '',
    ].join('\n');
    fs.writeFileSync(importFree, importFreeInput);
    fs.writeFileSync(cdnOnly, cdnOnlyInput);

    const report = migrateFiles({ files: [importFree, cdnOnly], inventory, cwd: scratch });
    assert.equal(report.filesChanged, 0);
    assert.equal(fs.readFileSync(importFree, 'utf8'), importFreeInput);
    assert.equal(fs.readFileSync(cdnOnly, 'utf8'), cdnOnlyInput);
    assert.equal(
      report.warnings.filter((entry) => entry.warningCode === 'REGISTRATION_CLOSURE_REQUIRED').length,
      2,
    );
    assert.ok(
      report.warnings.every(
        (entry) =>
          entry.warningCode !== 'REGISTRATION_CLOSURE_REQUIRED' ||
          entry.message.includes('@aceshooting/lyra-ui/components/lr-widget.js'),
      ),
    );
  } finally {
    fs.rmSync(scratch, { recursive: true, force: true });
  }
});

test('a free package root cannot authorize a Pro-only tag rewrite', () => {
  const scratch = fs.mkdtempSync(path.join(os.tmpdir(), 'lyra-migrate-tier-proof-v8-'));
  try {
    const source = path.join(scratch, 'pro.ts');
    const input = [
      "import '@awesome.me/webawesome';",
      "document.body.innerHTML = '<wa-data-grid></wa-data-grid>';",
      '',
    ].join('\n');
    fs.writeFileSync(source, input);

    const proInventory = structuredClone(inventory);
    const dataGrid = proInventory.mappings.find((mapping) => mapping.upstreamTag === 'wa-data-grid');
    dataGrid.classification = 'exact';
    dataGrid.rationale = null;
    dataGrid.parity.lightDom = 'surface-only';
    dataGrid.parity.behaviorReviewFlags = [];

    const report = migrateFiles({ files: [source], inventory: proInventory, cwd: scratch });
    assert.equal(report.filesChanged, 0);
    assert.equal(fs.readFileSync(source, 'utf8'), input);
    assert.deepEqual(
      new Set(report.warnings.map((entry) => entry.warningCode)),
      new Set(['PACKAGE_IMPORT_BLOCKED', 'REGISTRATION_CLOSURE_REQUIRED']),
    );
  } finally {
    fs.rmSync(scratch, { recursive: true, force: true });
  }
});

test('a free package deep import cannot masquerade as a Pro registration entry', () => {
  const scratch = fs.mkdtempSync(path.join(os.tmpdir(), 'lyra-migrate-deep-tier-proof-v8-'));
  try {
    const source = path.join(scratch, 'pro.ts');
    const input = [
      "import '@awesome.me/webawesome/dist/components/data-grid/data-grid.js';",
      "document.body.innerHTML = '<wa-data-grid></wa-data-grid>';",
      '',
    ].join('\n');
    fs.writeFileSync(source, input);

    const proInventory = structuredClone(inventory);
    const dataGrid = proInventory.mappings.find((mapping) => mapping.upstreamTag === 'wa-data-grid');
    dataGrid.classification = 'exact';
    dataGrid.rationale = null;
    dataGrid.parity.lightDom = 'surface-only';
    dataGrid.parity.behaviorReviewFlags = [];

    const report = migrateFiles({ files: [source], inventory: proInventory, cwd: scratch });
    assert.equal(report.filesChanged, 0);
    assert.equal(fs.readFileSync(source, 'utf8'), input);
    assert.deepEqual(
      new Set(report.warnings.map((entry) => entry.warningCode)),
      new Set(['PACKAGE_TIER_MISMATCH', 'REGISTRATION_CLOSURE_REQUIRED']),
    );
  } finally {
    fs.rmSync(scratch, { recursive: true, force: true });
  }
});

test('a different component deep import does not prove registration for a rewritten tag', () => {
  const scratch = fs.mkdtempSync(path.join(os.tmpdir(), 'lyra-migrate-mismatched-registration-v8-'));
  try {
    const source = path.join(scratch, 'mismatch.ts');
    const input = [
      "import '@awesome.me/webawesome/dist/components/widget/widget.js';",
      "document.body.innerHTML = '<wa-data-grid></wa-data-grid>';",
      '',
    ].join('\n');
    fs.writeFileSync(source, input);

    const proInventory = structuredClone(inventory);
    const dataGrid = proInventory.mappings.find((mapping) => mapping.upstreamTag === 'wa-data-grid');
    dataGrid.classification = 'exact';
    dataGrid.rationale = null;
    dataGrid.parity.lightDom = 'surface-only';
    dataGrid.parity.behaviorReviewFlags = [];

    const report = migrateFiles({ files: [source], inventory: proInventory, cwd: scratch });
    assert.equal(report.filesChanged, 1, 'the independently safe widget registration still migrates');
    assert.equal(
      fs.readFileSync(source, 'utf8'),
      [
        "import '@aceshooting/lyra-ui/components/lr-widget.js';",
        "document.body.innerHTML = '<wa-data-grid></wa-data-grid>';",
        '',
      ].join('\n'),
    );
    assert.ok(report.warnings.some((entry) => entry.warningCode === 'REGISTRATION_CLOSURE_REQUIRED'));
  } finally {
    fs.rmSync(scratch, { recursive: true, force: true });
  }
});

test('comments, prose, class names, unrelated packages, and partial strings are false-positive safe', () => {
  const input = fixture('no-false-positives.input.ts');
  const result = migrateText(input, contract, {
    file: 'no-false-positives.ts',
    rewriteBarePackages: new Set(['webawesome', 'shoelace']),
  });
  assert.equal(result.content, input);
  assert.deepEqual(result.changes, []);
  assert.deepEqual(result.warnings, []);
});

test('a longer tag name does not close a script, and unclosed markup stays linear', () => {
  const text = '<script>a(); </script-card> /* <wa-a> */</script><wa-b></wa-b>';
  const blanked = blankComments(text, 'html');
  assert.equal(blanked.includes('<wa-a>'), false);
  assert.equal(blanked.includes('<wa-b>'), true);
  const card = '<script-card>/* <wa-c> */</script-card><wa-d></wa-d>';
  assert.equal(blankComments(card, 'html'), card, 'a custom element named script-card holds no script');
  const titled = '<script>x()</script title="<script>">/* <wa-e> */<wa-f></wa-f>';
  const titledBlanked = blankComments(titled, 'html');
  assert.equal(titledBlanked.includes('<wa-e>'), true, 'text after the closing tag is markup, not script');
  assert.equal(titledBlanked.includes('<wa-f>'), true);
  for (const unclosed of ['<script ', '<script>', '<script></script ']) {
    const started = process.hrtime.bigint();
    blankComments(unclosed.repeat(60_000), 'html');
    assert.ok(Number(process.hrtime.bigint() - started) < 5e9, unclosed);
  }
});

test('script comments are blanked whatever follows the closing tag name', () => {
  for (const close of ['</script>', '</script >', '</script/>', '</script\t\n bar>']) {
    const text = `<script>/* <wa-a> */ run()${close}<wa-b></wa-b>`;
    const blanked = blankComments(text, 'html');
    assert.equal(blanked.length, text.length, close);
    assert.equal(blanked.includes('<wa-a>'), false, close);
    assert.equal(blanked.includes('run()'), true, close);
    assert.equal(blanked.includes('<wa-b>'), true, close);
  }
});

test('HTML comment endings do not hide following live migration sites', () => {
  for (const comment of ['<!-- hidden -->', '<!-- hidden --!>', '<!-->', '<!--->']) {
    const input = comment + '<wa-widget></wa-widget>';
    const result = migrateText(input, contract, { file: 'comments.html' });
    assert.equal(result.content, comment + '<lr-widget placement="start"></lr-widget>', comment);
  }
});

test('CSS rewrites never alter comments inside an otherwise migrated component rule', () => {
  const input = [
    'wa-widget {',
    '  /* Keep --wa-old-color in this migration note. */',
    '  color: var(--wa-old-color);',
    '}',
    '',
  ].join('\n');
  const result = migrateText(input, contract, { file: 'comments.css' });
  assert.equal(
    result.content,
    [
      'lr-widget {',
      '  /* Keep --wa-old-color in this migration note. */',
      '  color: var(--lr-new-color);',
      '}',
      '',
    ].join('\n'),
  );

  const commentOnlySelector = [
    '.unrelated /* wa-widget */ {',
    '  color: var(--wa-old-color);',
    '}',
    '',
  ].join('\n');
  const untouched = migrateText(commentOnlySelector, contract, { file: 'selector-comment.css' });
  assert.equal(untouched.content, commentOnlySelector);
  assert.deepEqual(untouched.changes, []);
});

test('directory targets include standalone CSS in the default scan set', () => {
  const scratch = fs.mkdtempSync(path.join(os.tmpdir(), 'lyra-migrate-css-directory-v8-'));
  try {
    const stylesheet = path.join(scratch, 'component.css');
    const source = path.join(scratch, 'registration.ts');
    fs.writeFileSync(stylesheet, 'wa-widget { color: var(--wa-old-color); }\n');
    fs.writeFileSync(source, "import '@awesome.me/webawesome/dist/components/widget/widget.js';\n");
    fs.writeFileSync(path.join(scratch, 'ignored.txt'), 'wa-widget {}\n');

    const files = collectFiles([scratch], parseArgs([scratch]).extensions);
    assert.deepEqual(files, [stylesheet, source].sort());
    const report = migrateFiles({ files, inventory, cwd: scratch });
    assert.equal(report.filesChanged, 2);
    assert.equal(fs.readFileSync(stylesheet, 'utf8'), 'lr-widget { color: var(--lr-new-color); }\n');
  } finally {
    fs.rmSync(scratch, { recursive: true, force: true });
  }
});

test('accordion migration stays manual when event details require an immutable snapshot review', () => {
  const input = '<wa-accordion></wa-accordion>\n';
  const result = migrateText(
    input,
    buildMigrationContract(checkedInventory),
    { file: 'accordion.html' },
  );
  assert.equal(result.content, input);
  assert.deepEqual(result.changes, []);
  assert.equal(result.warnings.length, 1);
  assert.equal(result.warnings[0].warningCode, 'WARNING_REQUIRED');
  assert.match(result.warnings[0].message, /frozen readonly value/u);
});

test('page migrates as an exact mapping once upstream no longer documents its method edge', () => {
  const input = '<wa-page></wa-page>\n';
  const result = migrateText(input, buildMigrationContract(checkedInventory), {
    file: 'page.html',
  });
  assert.equal(result.content, '<lr-page></lr-page>\n');
  assert.equal(result.warnings.length, 0);
});

test('manual mappings report one tag warning and every optional peer requirement', () => {
  const markdown = checkedInventory.mappings.find((mapping) => mapping.upstreamTag === 'wa-markdown');
  assert.ok(markdown?.parity.runtime.optionalPeers.length > 0);
  const result = migrateText('<wa-markdown></wa-markdown>\n', buildMigrationContract(checkedInventory), {
    file: 'manual.html',
  });
  assert.equal(
    result.warnings.filter((entry) => entry.warningCode === 'WARNING_REQUIRED').length,
    1,
  );
  assert.deepEqual(
    result.warnings
      .filter((entry) => entry.warningCode === 'OPTIONAL_PEER_REQUIRED')
      .map((entry) => entry.target)
      .sort(),
    [...markdown.parity.runtime.optionalPeers].sort(),
  );
});

test('Shoelace state-change lifecycle mappings remain unchanged with cancelability warnings', () => {
  const tags = ['sl-alert', 'sl-dialog', 'sl-drawer', 'sl-dropdown', 'sl-tooltip'];
  const input = `${tags.map((tag) => `<${tag}></${tag}>`).join('\n')}\n`;
  const result = migrateText(input, buildMigrationContract(checkedInventory), {
    file: 'shoelace-lifecycle.html',
  });

  assert.equal(result.content, input);
  assert.deepEqual(result.changes, []);
  assert.deepEqual(
    result.warnings
      .filter(({ warningCode }) => warningCode === 'WARNING_REQUIRED')
      .map(({ upstreamTag }) => upstreamTag),
    tags,
  );
  assert.ok(
    result.warnings.every(({ message }) => /non-cancelable.*pre-state veto/iu.test(message)),
  );
});

test('the checked-in inventory rewrites free-tier icon imports from both ecosystems with their dompurify peer requirement', () => {
  const checkedContract = buildMigrationContract(checkedInventory);

  const waInput = [
    "import '@awesome.me/webawesome/dist/components/icon/icon.js';",
    '<wa-icon></wa-icon>',
    '',
  ].join('\n');
  const waResult = migrateText(waInput, checkedContract, { file: 'wa-icon.html' });
  assert.equal(
    waResult.content,
    [
      "import '@aceshooting/lyra-ui/components/lr-icon.js';",
      '<lr-icon></lr-icon>',
      '',
    ].join('\n'),
  );
  assert.deepEqual(
    waResult.warnings.map((entry) => [entry.warningCode, entry.target]),
    [
      ['BEHAVIOR_REVIEW_REQUIRED', 'lr-icon'],
      ['OPTIONAL_PEER_REQUIRED', 'dompurify'],
    ],
  );

  const slInput = [
    "import '@shoelace-style/shoelace/dist/components/icon/icon.js';",
    '<sl-icon></sl-icon>',
    '',
  ].join('\n');
  const slResult = migrateText(slInput, checkedContract, { file: 'sl-icon.html' });
  assert.equal(
    slResult.content,
    [
      "import '@aceshooting/lyra-ui/components/lr-icon.js';",
      '<lr-icon></lr-icon>',
      '',
    ].join('\n'),
  );
  assert.deepEqual(
    slResult.warnings.map((entry) => [entry.warningCode, entry.target]),
    [
      ['BEHAVIOR_REVIEW_REQUIRED', 'lr-icon'],
      ['OPTIONAL_PEER_REQUIRED', 'dompurify'],
    ],
  );
});

test('the checked-in inventory rewrites the free-tier icon-button deep import with its peer requirement', () => {
  const checkedContract = buildMigrationContract(checkedInventory);
  const input = [
    "import '@shoelace-style/shoelace/dist/components/icon-button/icon-button.js';",
    '<sl-icon-button></sl-icon-button>',
    '',
  ].join('\n');
  const result = migrateText(input, checkedContract, { file: 'icon-button.html' });
  assert.equal(
    result.content,
    [
      "import '@aceshooting/lyra-ui/components/lr-icon-button.js';",
      '<lr-icon-button></lr-icon-button>',
      '',
    ].join('\n'),
  );
  assert.deepEqual(
    result.warnings.map((entry) => [entry.warningCode, entry.target]),
    [
      ['BEHAVIOR_REVIEW_REQUIRED', 'lr-icon-button'],
      ['OPTIONAL_PEER_REQUIRED', 'dompurify'],
    ],
  );
});

test('Shoelace content-only menus remain a structure-preserving inline migration', () => {
  const checkedContract = buildMigrationContract(checkedInventory);
  const mapping = checkedContract.mappings.get('sl-menu');
  assert.equal(mapping.targetTag, 'lr-menu');
  assert.equal(mapping.classification, 'rewritten');

  const input = [
    '<sl-menu>',
    '  <sl-menu-item value="open">Open</sl-menu-item>',
    '  <sl-menu-label>Recent</sl-menu-label>',
    '</sl-menu>',
    '',
  ].join('\n');
  const result = migrateText(input, checkedContract, { file: 'inline-menu.html' });

  assert.equal(
    result.content,
    [
      '<lr-menu>',
      '  <lr-menu-item value="open">Open</lr-menu-item>',
      '  <lr-menu-label>Recent</lr-menu-label>',
      '</lr-menu>',
      '',
    ].join('\n'),
  );
  assert.deepEqual(result.warnings, []);

  const readme = fs.readFileSync(path.join(scriptDir, '..', 'README.md'), 'utf8');
  const rows = readme.split('\n');
  const menuRow = rows.find((line) => /^\| `<lr-menu>`\s+\| `sl-menu`\s+\|/u.test(line));
  const itemRow = rows.find((line) => /^\| `<lr-menu-item>`\s+\| `sl-menu-item`\s+\|/u.test(line));
  assert.match(
    menuRow ?? '',
    /Inline semantic menu controller/u,
    'the executable mirror table must not present content-only sl-menu as an anchored overlay',
  );
  assert.doesNotMatch(menuRow ?? '', /Anchored dropdown/iu);
  assert.match(itemRow ?? '', /Focusable action row/u);
});

test('icon migrations require review of the intentionally smaller built-in name vocabulary', () => {
  const checkedContract = buildMigrationContract(checkedInventory);
  const input = [
    '<sl-icon name="gear" label="Settings"></sl-icon>',
    '<wa-icon name="user" family="classic" variant="solid"></wa-icon>',
    '<sl-icon-button name="gear" label="Settings"></sl-icon-button>',
    '',
  ].join('\n');

  const result = migrateText(input, checkedContract, { file: 'icon-names.html' });
  const reviews = result.warnings.filter(
    (entry) => entry.warningCode === 'BEHAVIOR_REVIEW_REQUIRED',
  );

  assert.deepEqual(
    reviews.map(({ upstreamTag, behaviorReviewFlags }) => ({
      upstreamTag,
      behaviorReviewFlags,
    })),
    [
      { upstreamTag: 'sl-icon', behaviorReviewFlags: ['icon-name-vocabulary'] },
      { upstreamTag: 'wa-icon', behaviorReviewFlags: ['icon-name-vocabulary'] },
      { upstreamTag: 'sl-icon-button', behaviorReviewFlags: ['icon-name-vocabulary'] },
    ],
  );
  assert.ok(reviews.every(({ message }) => /registerIconLibrary/u.test(message)));
  // Each review points at the opt-in preset that restores that upstream's default vocabulary.
  assert.deepEqual(
    reviews.map(({ message }) =>
      /icon-library-bootstrap\.js/u.test(message) ? 'bootstrap'
        : /icon-library-font-awesome\.js/u.test(message) ? 'font-awesome' : 'none'),
    ['bootstrap', 'font-awesome', 'bootstrap'],
  );
  assert.ok(reviews[0].message.includes("registerBootstrapIconLibrary({ name: 'default' })"));
  assert.ok(reviews[1].message.includes("registerFontAwesomeIconLibrary({ name: 'default' })"));
  assert.ok(
    reviews.every(({ message }) =>
      /only add, check, close, search, menu, chevron-left, chevron-right, chevron-down, calendar, command, and trash/u.test(
        message,
      ),
    ),
  );
});

test('the checked-in inventory rewrites the Pro-tier date-picker deep import with no peer requirement', () => {
  const checkedContract = buildMigrationContract(checkedInventory);
  const input = [
    "import '@awesome.me/webawesome-pro/dist/components/date-picker/date-picker.js';",
    '<wa-date-picker></wa-date-picker>',
    '',
  ].join('\n');
  const result = migrateText(input, checkedContract, { file: 'date-picker.html' });
  assert.equal(
    result.content,
    [
      "import '@aceshooting/lyra-ui/components/lr-date-picker.js';",
      '<lr-date-picker></lr-date-picker>',
      '',
    ].join('\n'),
  );
  assert.deepEqual(result.warnings, []);
});

test('the checked-in inventory rewrites free-tier QR code imports from both ecosystems with their qrcode peer requirement', () => {
  const checkedContract = buildMigrationContract(checkedInventory);

  const slInput = [
    "import '@shoelace-style/shoelace/dist/components/qr-code/qr-code.js';",
    '<sl-qr-code></sl-qr-code>',
    '',
  ].join('\n');
  const slResult = migrateText(slInput, checkedContract, { file: 'sl-qr-code.html' });
  assert.equal(
    slResult.content,
    [
      "import '@aceshooting/lyra-ui/components/lr-qr-code.js';",
      '<lr-qr-code background="white" fill="black"></lr-qr-code>',
      '',
    ].join('\n'),
  );
  assert.deepEqual(
    slResult.warnings.map((entry) => [entry.warningCode, entry.target]),
    [['OPTIONAL_PEER_REQUIRED', 'qrcode']],
  );

  const waInput = [
    "import '@awesome.me/webawesome/dist/components/qr-code/qr-code.js';",
    '<wa-qr-code></wa-qr-code>',
    '',
  ].join('\n');
  const waResult = migrateText(waInput, checkedContract, { file: 'wa-qr-code.html' });
  assert.equal(
    waResult.content,
    [
      "import '@aceshooting/lyra-ui/components/lr-qr-code.js';",
      '<lr-qr-code></lr-qr-code>',
      '',
    ].join('\n'),
  );
  assert.deepEqual(
    waResult.warnings.map((entry) => [entry.warningCode, entry.target]),
    [['OPTIONAL_PEER_REQUIRED', 'qrcode']],
  );
});

test('random-content rewrites known-equivalent uses and aggregates only exercised behavior reviews', () => {
  const conditionalInventory = structuredClone(checkedInventory);
  const randomContent = conditionalInventory.mappings.find(
    (mapping) => mapping.upstreamTag === 'wa-random-content',
  );
  const upstreamRandomContent = conditionalInventory.upstreams.webawesome.components.find(
    (component) => component.tag === 'wa-random-content',
  );
  const targetRandomContent = conditionalInventory.components.find(
    (component) => component.tag === 'lr-random-content',
  );
  const upstreamChangeEvent = upstreamRandomContent.surface.events.find(
    (event) => event.name === 'wa-content-change',
  );
  const targetChangeEvent = targetRandomContent.surface.events.find(
    (event) => event.name === 'lr-content-change',
  );
  targetChangeEvent.type = upstreamChangeEvent.type;
  const upstreamRandomize = upstreamRandomContent.surface.methods.find(
    (method) => method.name === 'randomize',
  );
  const targetRandomize = targetRandomContent.surface.methods.find(
    (method) => method.name === 'randomize',
  );
  targetRandomize.overloads = structuredClone(upstreamRandomize.overloads);
  randomContent.classification = 'rewritten';
  randomContent.drift = [];
  randomContent.rationale =
    'The member rewrite is deterministic and behavior-sensitive uses receive conditional review diagnostics.';
  randomContent.parity.lightDom = 'warning-required';
  randomContent.parity.behaviorReviewFlags = [
    'host-layout',
    'multi-item-layout',
    'unique-retry-bound',
    'forwarded-slot-candidates',
    'autoplay-semantics',
  ];
  const conditionalContract = buildMigrationContract(conditionalInventory);
  assert.deepEqual(randomContent.parity.runtime.optionalPeers, []);

  const empty = migrateText('<wa-random-content></wa-random-content>\n', conditionalContract, {
    file: 'empty-random-content.html',
  });
  assert.equal(empty.content, '<lr-random-content></lr-random-content>\n');
  assert.deepEqual(empty.warnings, []);

  const behaviorSensitive = migrateText(
    '<wa-random-content items="2" mode="unique" autoplay><div>One</div><slot></slot><div>Two</div></wa-random-content>\n',
    conditionalContract,
    { file: 'behavior-sensitive-random-content.html' },
  );
  assert.match(behaviorSensitive.content, /^<lr-random-content/);
  const behaviorWarnings = behaviorSensitive.warnings.filter(
    (entry) => entry.warningCode === 'BEHAVIOR_REVIEW_REQUIRED',
  );
  assert.equal(behaviorWarnings.length, 1);
  assert.deepEqual(behaviorWarnings[0].behaviorReviewFlags, [
    'host-layout',
    'multi-item-layout',
    'unique-retry-bound',
    'forwarded-slot-candidates',
    'autoplay-semantics',
  ]);
  for (const flag of behaviorWarnings[0].behaviorReviewFlags) {
    assert.match(behaviorWarnings[0].message, new RegExp(flag));
  }

  const dynamic = migrateText(
    '<wa-random-content .items=${count} .mode=${mode} ?autoplay=${enabled}>${children}</wa-random-content>\n',
    conditionalContract,
    { file: 'dynamic-random-content.ts' },
  );
  assert.deepEqual(
    dynamic.warnings.find((entry) => entry.warningCode === 'BEHAVIOR_REVIEW_REQUIRED')
      ?.behaviorReviewFlags,
    [
      'host-layout',
      'multi-item-layout',
      'unique-retry-bound',
      'forwarded-slot-candidates',
      'autoplay-semantics',
    ],
  );

  const svgAnimation = migrateText(
    '<wa-random-content items="1" mode="random" animation="fade"><svg></svg></wa-random-content>\n',
    conditionalContract,
    { file: 'equivalent-svg-animation.html' },
  );
  assert.equal(svgAnimation.warnings.length, 1, 'only the host-layout difference applies');
  assert.deepEqual(svgAnimation.warnings[0].behaviorReviewFlags, ['host-layout']);
  assert.doesNotMatch(svgAnimation.warnings[0].message, /svg|animation/iu);

  const stylesheet = migrateText(
    'wa-random-content { display: flex; gap: 1rem; }\n',
    conditionalContract,
    { file: 'random-content.css' },
  );
  assert.equal(stylesheet.content, 'lr-random-content { display: flex; gap: 1rem; }\n');
  assert.deepEqual(stylesheet.warnings[0].behaviorReviewFlags, [
    'host-layout',
    'multi-item-layout',
  ]);
  assert.deepEqual(
    behaviorSensitive.warnings.filter((entry) => entry.warningCode === 'OPTIONAL_PEER_REQUIRED'),
    [],
  );
});

test('the checked-in inventory warns before rewriting data-grid tags with named method option types', () => {
  const dataGrid = checkedInventory.mappings.find((mapping) => mapping.upstreamTag === 'wa-data-grid');
  assert.equal(dataGrid?.classification, 'warning-required');
  assert.ok((dataGrid?.drift.length ?? 0) > 0);

  const input = '<wa-data-grid></wa-data-grid>\n';
  const result = migrateText(input, buildMigrationContract(checkedInventory), {
    file: 'data-grid.html',
  });

  assert.equal(result.content, input);
  assert.deepEqual(result.changes, []);
  assert.ok(
    result.warnings.some(
      (entry) => entry.warningCode === 'WARNING_REQUIRED'
        && entry.upstreamTag === 'wa-data-grid'
        && entry.target === 'lr-data-grid',
    ),
  );
});

test('the checked-in inventory leaves reflection-sensitive Shoelace checkbox usage unchanged with a warning', () => {
  const input = [
    '<style>sl-checkbox[checked] { color: rebeccapurple; }</style>',
    '<sl-checkbox checked>Updates</sl-checkbox>',
    '<script>',
    "const checkbox = document.querySelector('sl-checkbox');",
    'checkbox.checked = false;',
    '</script>',
    '',
  ].join('\n');
  const result = migrateText(input, buildMigrationContract(checkedInventory), {
    file: 'checkbox.html',
  });

  assert.equal(result.content, input);
  assert.deepEqual(result.changes, []);
  assert.ok(result.warnings.length > 0);
  assert.ok(
    result.warnings.every(
      (entry) =>
        entry.warningCode === 'WARNING_REQUIRED' &&
        entry.upstreamTag === 'sl-checkbox' &&
        entry.target === 'lr-checkbox',
    ),
  );
});

test('the checked-in inventory warns for a reflection-sensitive Shoelace checkbox CSS selector', () => {
  const input = 'sl-checkbox[checked] { color: rebeccapurple; }\n';
  const result = migrateText(input, buildMigrationContract(checkedInventory), {
    file: 'checkbox.css',
  });

  assert.equal(result.content, input);
  assert.deepEqual(result.changes, []);
  assert.deepEqual(
    result.warnings.map(({ action, column, file, line, target, upstreamTag, warningCode }) => ({
      action,
      column,
      file,
      line,
      target,
      upstreamTag,
      warningCode,
    })),
    [
      {
        action: 'manual-review',
        column: 1,
        file: 'checkbox.css',
        line: 1,
        target: 'lr-checkbox',
        upstreamTag: 'sl-checkbox',
        warningCode: 'WARNING_REQUIRED',
      },
    ],
  );
});

test('the checked-in inventory leaves Web Awesome Zoomable Frame sandbox and URL policy unchanged with location-aware warnings', () => {
  const input = [
    "import '@awesome.me/webawesome/dist/components/zoomable-frame/zoomable-frame.js';",
    '<wa-zoomable-frame src="data:text/html,preview" sandbox="allow-scripts allow-same-origin"></wa-zoomable-frame>',
    '',
  ].join('\n');
  const result = migrateText(input, buildMigrationContract(checkedInventory), {
    file: 'zoomable-frame.html',
  });

  assert.equal(result.content, input);
  assert.deepEqual(result.changes, []);
  assert.deepEqual(
    result.warnings.map(({ action, column, file, line, target, upstreamMember, upstreamTag, warningCode }) => ({
      action,
      column,
      file,
      line,
      target,
      upstreamMember,
      upstreamTag,
      warningCode,
    })),
    [
      {
        action: 'manual-review',
        column: 9,
        file: 'zoomable-frame.html',
        line: 1,
        target: 'lr-zoomable-frame',
        upstreamMember: 'module',
        upstreamTag: 'wa-zoomable-frame',
        warningCode: 'WARNING_REQUIRED',
      },
      {
        action: 'manual-review',
        column: 2,
        file: 'zoomable-frame.html',
        line: 2,
        target: 'lr-zoomable-frame',
        upstreamMember: null,
        upstreamTag: 'wa-zoomable-frame',
        warningCode: 'WARNING_REQUIRED',
      },
    ],
  );
});

test('the checked-in inventory rewrites a Pro chart deep import with its granular registration and peer requirements', () => {
  const checkedContract = buildMigrationContract(checkedInventory);
  const input = [
    "import '@awesome.me/webawesome-pro/dist/components/line-chart/line-chart.js';",
    '<wa-line-chart></wa-line-chart>',
    '',
  ].join('\n');
  const result = migrateText(input, checkedContract, { file: 'line-chart.html' });
  assert.equal(
    result.content,
    [
      "import '@aceshooting/lyra-ui/components/lr-line-chart.js';",
      '<lr-line-chart></lr-line-chart>',
      '',
    ].join('\n'),
  );
  assert.deepEqual(
    new Set(result.warnings.map((entry) => `${entry.warningCode}|${entry.target}`)),
    new Set([
      'OPTIONAL_PEER_REQUIRED|chart.js',
      'OPTIONAL_PEER_REQUIRED|chartjs-plugin-annotation',
      'OPTIONAL_PEER_REQUIRED|chartjs-plugin-datalabels',
      'OPTIONAL_PEER_REQUIRED|chartjs-plugin-zoom',
    ]),
  );
});

test('the checked-in inventory grants a Pro chart target its granular registration closure alongside a rootIncluded free target', () => {
  const scratch = fs.mkdtempSync(path.join(os.tmpdir(), 'lyra-migrate-chart-closure-v8-'));
  try {
    const source = path.join(scratch, 'charts.ts');
    const input = [
      "import '@awesome.me/webawesome-pro';",
      "document.body.innerHTML = '<wa-icon></wa-icon><wa-bar-chart></wa-bar-chart>';",
      '',
    ].join('\n');
    fs.writeFileSync(source, input);

    const report = migrateFiles({ files: [source], inventory: checkedInventory, cwd: scratch });
    assert.equal(report.filesChanged, 1);
    assert.equal(
      fs.readFileSync(source, 'utf8'),
      [
        "import '@aceshooting/lyra-ui/all.js';",
        "import '@aceshooting/lyra-ui/components/lr-bar-chart.js';",
        "document.body.innerHTML = '<lr-icon></lr-icon><lr-bar-chart></lr-bar-chart>';",
        '',
      ].join('\n'),
    );
    assert.deepEqual(
      new Set(report.warnings.map((entry) => `${entry.warningCode}|${entry.target}`)),
      new Set([
        'BEHAVIOR_REVIEW_REQUIRED|lr-icon',
        'OPTIONAL_PEER_REQUIRED|dompurify',
        'OPTIONAL_PEER_REQUIRED|chart.js',
        'OPTIONAL_PEER_REQUIRED|chartjs-plugin-annotation',
        'OPTIONAL_PEER_REQUIRED|chartjs-plugin-datalabels',
        'OPTIONAL_PEER_REQUIRED|chartjs-plugin-zoom',
      ]),
    );
    assert.ok(report.changes.some((entry) => entry.action === 'insert-registration'));
  } finally {
    fs.rmSync(scratch, { recursive: true, force: true });
  }
});

test('the retired lyra-v7 profile is rejected', () => {
  assert.throws(() => parseArgs(['--origin=lyra-v7', 'src']), /Unknown migration origin/);
});

test('the default migration mode never scans or warns about existing lr-* markup', () => {
  const checkedContract = buildMigrationContract(checkedInventory);
  const input = [
    "import '@aceshooting/lyra-ui/components/lr-popup.js';",
    '<lr-popup></lr-popup>',
    '<lr-popover></lr-popover>',
    '<lr-tooltip></lr-tooltip>',
    '',
  ].join('\n');
  const result = migrateText(input, checkedContract, { file: 'already-lyra.html' });
  assert.equal(result.content, input);
  assert.deepEqual(result.changes, []);
  assert.deepEqual(result.warnings, []);
});

test('CLI argument parsing includes check mode, dry-run, and a stable report target', () => {
  assert.deepEqual(parseArgs(['--check', '--origin=lyra-v21', '--report=out/report.json', '--ext=.ts,vue', '--', 'src']), {
    check: true,
    diff: false,
    dryRun: true,
    help: false,
    extensions: new Set(['ts', 'vue']),
    lyraVersion: null,
    origin: 'lyra-v21',
    report: 'out/report.json',
    rule: null,
    targets: ['src'],
  });
  assert.throws(() => parseArgs(['--origin=lyra-v6', 'src']), /Unknown migration origin/);
});

test('CLI --check is non-mutating and exits nonzero until the migration is clean', () => {
  const scratch = fs.mkdtempSync(path.join(os.tmpdir(), 'lyra-migrate-check-v8-'));
  try {
    const source = path.join(scratch, 'component.ts');
    const input = [
      `import '@shoelace-style/shoelace/dist/components/animation/animation.js';`,
      `document.body.innerHTML = '<sl-animation></sl-animation>';`,
      '',
    ].join('\n');
    fs.writeFileSync(source, input);
    const invoke = (...args) =>
      spawnSync(process.execPath, [packagedCli(), ...args], { cwd: scratch, encoding: 'utf8' });

    const pending = invoke('--check', source);
    assert.equal(pending.status, 1, pending.stderr);
    assert.equal(fs.readFileSync(source, 'utf8'), input);
    assert.match(pending.stdout, /Migration check failed:/);

    const applied = invoke(source);
    assert.equal(applied.status, 0, applied.stderr);
    const clean = invoke('--check', source);
    assert.equal(clean.status, 0, clean.stderr);
    assert.match(clean.stdout, /Migration check passed:/);
  } finally {
    fs.rmSync(scratch, { recursive: true, force: true });
  }
});

test('CLI --check remains nonzero when registration closure is unresolved', () => {
  const scratch = fs.mkdtempSync(path.join(os.tmpdir(), 'lyra-migrate-check-registration-v8-'));
  try {
    const source = path.join(scratch, 'component.html');
    const input = '<wa-accordion-item>Panel</wa-accordion-item>\n';
    fs.writeFileSync(source, input);
    const result = spawnSync(process.execPath, [migratePath, '--check', source], {
      cwd: scratch,
      encoding: 'utf8',
    });
    assert.equal(result.status, 1, result.stderr);
    assert.equal(fs.readFileSync(source, 'utf8'), input);
    assert.match(result.stdout, /REGISTRATION_CLOSURE_REQUIRED/);
    assert.match(result.stdout, /Migration check failed:/);
  } finally {
    fs.rmSync(scratch, { recursive: true, force: true });
  }
});

test('migrateFiles writes a stable location-aware JSON report and honors dry-run', () => {
  const scratch = fs.mkdtempSync(path.join(os.tmpdir(), 'lyra-migrate-v8-'));
  try {
    const source = path.join(scratch, 'component.html');
    const registration = path.join(scratch, 'registration.ts');
    const reportPath = path.join(scratch, 'report.json');
    const input = fixture('component.input.html');
    const expected = fixture('component.expected.html');
    fs.writeFileSync(source, input);
    fs.writeFileSync(
      registration,
      "import '@awesome.me/webawesome/dist/components/widget/widget.js';\n",
    );

    const dryReport = migrateFiles({
      files: [source, registration],
      inventory,
      dryRun: true,
      reportPath,
      cwd: scratch,
    });
    assert.equal(fs.readFileSync(source, 'utf8'), input);
    assert.equal(dryReport.schemaVersion, MIGRATION_REPORT_SCHEMA_VERSION);
    assert.equal(dryReport.origin, null);
    assert.equal(dryReport.dryRun, true);
    assert.equal(dryReport.filesScanned, 2);
    assert.equal(dryReport.filesChanged, 2);
    assert.ok(dryReport.changes.length > 0);
    assert.equal(dryReport.warnings.length, 0);
    assert.deepEqual(Object.keys(dryReport.changes[0]), [
      'file',
      'line',
      'column',
      'origin',
      'upstreamTag',
      'upstreamMember',
      'action',
      'target',
      'warningCode',
      'message',
    ]);
    assert.deepEqual(JSON.parse(fs.readFileSync(reportPath, 'utf8')), dryReport);

    const applied = migrateFiles({ files: [source, registration], inventory, dryRun: false, cwd: scratch });
    assert.equal(fs.readFileSync(source, 'utf8'), expected);
    assert.equal(applied.filesChanged, 2);

    const rerun = migrateFiles({ files: [source, registration], inventory, dryRun: false, cwd: scratch });
    assert.equal(rerun.filesChanged, 0);
    assert.deepEqual(rerun.changes, []);
    assert.deepEqual(rerun.warnings, []);
  } finally {
    fs.rmSync(scratch, { recursive: true, force: true });
  }
});

test('the public CLI dry-runs, reports, applies, and remains idempotent', () => {
  const scratch = fs.mkdtempSync(path.join(os.tmpdir(), 'lyra-migrate-cli-v8-'));
  try {
    const source = path.join(scratch, 'component.ts');
    const reportPath = path.join(scratch, 'report.json');
    const input = [
      `import '@shoelace-style/shoelace/dist/components/animation/animation.js';`,
      `document.body.innerHTML = '<sl-animation></sl-animation>';`,
      '',
    ].join('\n');
    const expected = [
      `import '@aceshooting/lyra-ui/components/lr-animation.js';`,
      `document.body.innerHTML = '<lr-animation></lr-animation>';`,
      '',
    ].join('\n');
    fs.writeFileSync(source, input);

    const invoke = (...args) =>
      spawnSync(process.execPath, [packagedCli(), ...args], {
        cwd: scratch,
        encoding: 'utf8',
      });
    const dry = invoke('--dry-run', `--report=${reportPath}`, source);
    assert.equal(dry.status, 0, dry.stderr);
    assert.match(dry.stdout, /1 file\(s\) scanned, 1 changed, 3 rewrite\(s\), 1 warning\(s\)\./);
    assert.match(dry.stdout, /Dry run only -- no source files were written\./);
    assert.equal(fs.readFileSync(source, 'utf8'), input);
    const dryReport = JSON.parse(fs.readFileSync(reportPath, 'utf8'));
    assert.equal(dryReport.dryRun, true);
    assert.equal(dryReport.filesChanged, 1);

    const applied = invoke(source);
    assert.equal(applied.status, 0, applied.stderr);
    assert.equal(fs.readFileSync(source, 'utf8'), expected);

    const rerun = invoke(source);
    assert.equal(rerun.status, 0, rerun.stderr);
    assert.match(rerun.stdout, /1 file\(s\) scanned, 0 changed, 0 rewrite\(s\), 0 warning\(s\)\./);
  } finally {
    fs.rmSync(scratch, { recursive: true, force: true });
  }
});

test('the public CLI rejects the retired local-default profile without editing source', () => {
  const scratch = fs.mkdtempSync(path.join(os.tmpdir(), 'lyra-retired-profile-'));
  try {
    const source = path.join(scratch, 'local.html');
    const input = '<lr-tooltip></lr-tooltip>\n';
    fs.writeFileSync(source, input);
    const result = spawnSync(process.execPath, [packagedCli(), '--origin=lyra-v7', source], { cwd: scratch, encoding: 'utf8' });
    assert.equal(result.status, 1);
    assert.match(result.stderr, /Unknown migration origin: lyra-v7/);
    assert.equal(fs.readFileSync(source, 'utf8'), input);
  } finally {
    fs.rmSync(scratch, { recursive: true, force: true });
  }
});

// The published bin is reached through node_modules/.bin, and under pnpm the package directory is
// a symlink into the virtual store. The entry guard compared raw paths, so argv[1] (the symlinked
// path) never equalled import.meta.url (the realpath) and run() silently never executed: no output,
// no rewrites, no report -- and exit 0, which made the documented `--check` CI gate pass
// unconditionally. A gate that cannot fail is worse than no gate, so this asserts the guard is
// symlink-tolerant by invoking the CLI through a symlink that mimics that layout.
test('runs when invoked through a symlinked path, as a pnpm bin shim does', () => {
  const scratch = fs.mkdtempSync(path.join(os.tmpdir(), 'lyra-migrate-symlink-'));
  try {
    const store = path.join(scratch, 'store', 'lyra-ui', 'dist', 'cli');
    fs.mkdirSync(store, { recursive: true });
    packagedCli(store);

    const linkDir = path.join(scratch, 'linked');
    fs.symlinkSync(path.join(scratch, 'store', 'lyra-ui'), linkDir, 'dir');
    const throughLink = path.join(linkDir, 'dist', 'cli', 'migrate-wa.mjs');
    assert.notEqual(
      fs.realpathSync(throughLink),
      throughLink,
      'the fixture must actually go through a symlink, or it proves nothing',
    );

    const help = spawnSync(process.execPath, [throughLink, '--help'], { encoding: 'utf8' });
    assert.notEqual(
      help.stdout.trim(),
      '',
      'the CLI must produce output when reached through a symlink',
    );

    const target = path.join(scratch, 'app');
    fs.mkdirSync(target, { recursive: true });
    fs.writeFileSync(path.join(target, 'a.html'), '<wa-button>Go</wa-button>\n', 'utf8');
    const check = spawnSync(process.execPath, [throughLink, '--check', target], {
      encoding: 'utf8',
    });
    assert.equal(
      check.status,
      1,
      `--check must still fail through a symlink, or the CI gate is inert: ${check.stdout}${check.stderr}`,
    );
  } finally {
    fs.rmSync(scratch, { recursive: true, force: true });
  }
});

// Four reference classes were neither rewritten nor warned about, so `--check` -- documented as a
// CI gate -- certified a migration that had visibly broken the component's styling. Each one fails
// silently at runtime: a CSS rule keyed on a removed tag matches nothing, ::slotted() likewise,
// querySelector returns null, and a var() naming a removed token falls back to its second argument.
test('warns about upstream references it cannot rewrite', () => {
  const source = [
    "import { LitElement, html, css } from 'lit';",
    "import '@awesome.me/webawesome/dist/components/card/card.js';",
    'export class A extends LitElement {',
    '  static styles = css`',
    '    wa-card { padding: 1px; }',
    '    ::slotted(wa-option) { display: none; }',
    '    :host { gap: var(--wa-space-m); margin: var(--wa-space-2xl); }',
    '  `;',
    "  a() { return this.querySelectorAll('wa-option'); }",
    "  b() { return this.shadowRoot?.querySelector('wa-card'); }",
    '  render() { return html`<wa-card></wa-card>`; }',
    '}',
  ].join('\n');

  const result = migrateText(source, contract, {});
  const codes = new Set(result.warnings.map((warning) => warning.warningCode));

  assert.ok(codes.has('CSS_IN_JS_SELECTOR_REVIEW'), 'a css`` tag selector must be reported');
  assert.ok(codes.has('SLOTTED_SELECTOR_REVIEW'), '::slotted() must be reported');
  assert.ok(
    codes.has('SELECTOR_STRING_REVIEW'),
    'a selector string reached through this./shadowRoot?. must be reported',
  );
  assert.ok(codes.has('UPSTREAM_TOKEN_REVIEW'), 'an upstream --wa-* token with no Lyra step must be reported');

  // Tokens are rewritten only through the reviewed route table, by resolved value: the two spacing
  // scales are offset by one step, so --wa-space-m (1rem) is --lr-space-l, and 2.5rem has no step.
  assert.match(result.content, /var\(--lr-space-l\)/, 'a token with an exact Lyra step is rewritten by value');
  assert.match(result.content, /var\(--wa-space-2xl\)/, 'a token with no Lyra step stays verbatim, reported');
  assert.match(result.content, /wa-card \{ padding/, 'css`` selectors stay verbatim too');
});

test('rewrites upstream selectors inside style blocks in html tagged templates', () => {
  const source = [
    "import { LitElement, html } from 'lit';",
    "import '@awesome.me/webawesome/dist/components/widget/widget.js';",
    'export class A extends LitElement {',
    '  render() {',
    '    return html`<style>wa-widget { color: red; }</style><wa-widget></wa-widget>`;',
    '  }',
    '}',
  ].join('\n');

  const result = migrateText(source, contract, {});

  assert.match(result.content, /<style>lr-widget \{ color: red; \}<\/style>/);
  assert.match(result.content, /<lr-widget\b[^>]*><\/lr-widget>/);
  assert.ok(
    !result.warnings.some(
      (warning) =>
        warning.warningCode === 'CSS_IN_JS_SELECTOR_REVIEW' &&
        warning.upstreamMember === 'style-template',
    ),
    'a selector that was safely rewritten must not also be reported as left behind',
  );
});

test('stays quiet on a file with nothing left to migrate', () => {
  const clean = [
    "import { LitElement, html, css } from 'lit';",
    'export class A extends LitElement {',
    '  static styles = css`lr-card { padding: 1px; }`;',
    "  a() { return this.querySelectorAll('lr-option'); }",
    '}',
  ].join('\n');

  const result = migrateText(clean, contract, {});
  const noise = result.warnings.filter((warning) =>
    [
      'CSS_IN_JS_SELECTOR_REVIEW',
      'SLOTTED_SELECTOR_REVIEW',
      'SELECTOR_STRING_REVIEW',
      'UPSTREAM_TOKEN_REVIEW',
    ].includes(warning.warningCode),
  );
  assert.deepEqual(noise, [], 'an already-migrated file must not be warned at');
});

test('the immutable-collections rule reports in-place changes and same-array reassignments, and never edits', () => {
  const source = [
    "const feed = document.querySelector('lr-activity-feed');",
    'feed.entries.push(next);',
    'feed.entries = feed.entries;',
    'const rows = feed.entries;',
    'rows.splice(0, 1);',
    'feed.entries = rows;',
    'feed.entries = [...feed.entries, next];',
    'const copy = [...feed.entries];',
    'copy.push(next);',
    'feed.entries = copy;',
    'feed.entries = feed.entries.slice();',
  ].join('\n');
  const result = migrateImmutableCollections(source, { file: 'app.ts' });
  assert.equal(result.content, source);
  assert.deepEqual(result.changes, []);
  assert.deepEqual(result.warnings.map((warning) => [warning.line, warning.warningCode, warning.upstreamTag, warning.upstreamMember, warning.action]), [
    [2, 'IMMUTABLE_COLLECTION_REVIEW', 'lr-activity-feed', 'entries', 'manual-review'],
    [3, 'IMMUTABLE_COLLECTION_REVIEW', 'lr-activity-feed', 'entries', 'manual-review'],
    [6, 'IMMUTABLE_COLLECTION_REVIEW', 'lr-activity-feed', 'entries', 'manual-review'],
  ]);
  assert.match(result.warnings[0].message, /lyra-migrate-reviewed: IMMUTABLE_COLLECTION_REVIEW:entries/);
});

test('the immutable-collections rule covers every method and ignores files that name no owning component', () => {
  for (const method of ['push', 'splice', 'pop', 'shift', 'unshift', 'sort', 'reverse', 'fill', 'copyWithin']) {
    const result = migrateImmutableCollections(`const list = el.querySelector('lr-virtual-list');\nlist.items.${method}(1);\n`, { file: 'a.js' });
    assert.equal(result.warnings.length, 1, method);
    assert.equal(result.warnings[0].line, 2, method);
  }
  assert.deepEqual(migrateImmutableCollections('table.items.push(row);\nstate.items = state.items;\n', { file: 'a.ts' }).warnings, []);
  assert.deepEqual(migrateImmutableCollections("'lr-calendar'; x.events.push(1);", { file: 'a.css' }).warnings, []);
  assert.equal(migrateImmutableCollections('const t = LyraTaskList;\nel.items.sort();', { file: 'a.ts' }).warnings.length, 1, 'a class name counts as a mention');
  assert.equal(migrateImmutableCollections("html`<lr-trace-tree></lr-trace-tree>`;\nnode.spans?.push(span);", { file: 'a.ts' }).warnings.length, 1, 'optional chaining');
  assert.equal(migrateImmutableCollections('<lr-map></lr-map>\nmap.markers.push(m)', { file: 'a.html' }).warnings.length, 1);
  assert.equal(migrateImmutableCollections('<lr-virtual-list></lr-virtual-list>\nlist.source.push(1)', { file: 'a.html' }).warnings.length, 0, 'source is an opaque object source');
});

test('the immutable-collections rule honors lyra-migrate-reviewed acknowledgements', () => {
  const lines = [
    "const d = document.querySelector('lr-calendar');",
    'd.events.push(e); // lyra-migrate-reviewed: IMMUTABLE_COLLECTION_REVIEW:events',
    '// lyra-migrate-reviewed: IMMUTABLE_COLLECTION_REVIEW:events',
    'd.events.splice(0, 1);',
    '// lyra-migrate-reviewed: IMMUTABLE_COLLECTION_REVIEW:items',
    'd.events.pop();',
  ];
  const result = migrateImmutableCollections(lines.join('\n'), { file: 'a.ts' });
  assert.deepEqual(result.warnings.map((warning) => warning.line), [6]);
});

test('the immutable-collections rule asks for a review of lr-map center assignments, and only reports', () => {
  const source = [
    "const map = document.querySelector('lr-map');",
    'map.center = home;',
    'map.center = [10, 20];',
    'if (map.center === home) return;',
    '// lyra-migrate-reviewed: MAP_CENTER_REVIEW:center',
    'map.center = initial;',
    'map.jumpTo({ center: home });',
  ].join('\n');
  const result = migrateImmutableCollections(source, { file: 'app.ts' });
  assert.equal(result.content, source);
  assert.deepEqual(result.changes, []);
  assert.deepEqual(result.warnings.map((warning) => [warning.line, warning.warningCode, warning.upstreamTag, warning.upstreamMember, warning.action]), [
    [2, 'MAP_CENTER_REVIEW', 'lr-map', 'center', 'manual-review'],
    [3, 'MAP_CENTER_REVIEW', 'lr-map', 'center', 'manual-review'],
  ]);
  assert.match(result.warnings[0].message, /map\.jumpTo\(\{ center \}\)/);
  assert.match(result.warnings[0].message, /lyra-migrate-reviewed: MAP_CENTER_REVIEW:center/);
  assert.deepEqual(migrateImmutableCollections('view.center = home;\n', { file: 'app.ts' }).warnings, [], 'a file that names no lr-map is not scanned');
  assert.deepEqual(migrateImmutableCollections("'lr-map'; a.center = b;", { file: 'a.css' }).warnings, []);
  assert.equal(migrateImmutableCollections('<lr-map></lr-map>\nconst c = LyraMap; map.center = x;', { file: 'a.html' }).warnings.length, 1);
});

test('the immutable-collections table matches the identity collections the components enroll', () => {
  const componentsDir = path.join(path.dirname(scriptDir), 'src', 'components');
  const enrolled = new Map();
  const walk = (directory) => {
    for (const entry of fs.readdirSync(directory, { withFileTypes: true })) {
      const target = path.join(directory, entry.name);
      if (entry.isDirectory()) walk(target);
      else if (entry.name.endsWith('.class.ts')) {
        const text = fs.readFileSync(target, 'utf8');
        const tag = /@customElement (lr-[a-z0-9-]+)/.exec(text)?.[1];
        const list = /identityCollectionProperties\s*=\s*Object\.freeze\(\s*\[([^\]]*)\]/.exec(text);
        if (!tag || !list) continue;
        const objectList = /identityCollectionObjectProperties\s*=\s*Object\.freeze\(\s*\[([^\]]*)\]/.exec(text);
        const names = (match) => (match ? [...match[1].matchAll(/'([^']+)'/g)].map((name) => name[1]) : []);
        const objects = new Set(names(objectList));
        enrolled.set(tag, names(list).filter((name) => !objects.has(name)).sort());
      }
    }
  };
  walk(componentsDir);
  const tabled = new Map(IMMUTABLE_COLLECTION_PAIRS.map((pair) => [pair.tag, [...pair.properties].sort()]));
  for (const [tag, properties] of enrolled) {
    assert.deepEqual(tabled.get(tag), properties, `${tag} identity collection properties are listed by the immutable-collections rule`);
  }
});

test('lyra-ui-migrate --rule=immutable-collections reports, honors --check and never writes', () => {
  const scratch = fs.mkdtempSync(path.join(os.tmpdir(), 'lyra-migrate-immutable-'));
  try {
    const file = path.join(scratch, 'app.ts');
    const original = "const q = document.querySelector('lr-prompt-queue');\nq.items.push(item);\n";
    fs.writeFileSync(file, original);
    const report = path.join(scratch, 'report.json');
    const check = spawnSync(process.execPath, [migratePath, '--rule=immutable-collections', '--check', `--report=${report}`, file], { encoding: 'utf8' });
    assert.equal(check.status, 1, check.stderr);
    assert.match(check.stdout, /warning IMMUTABLE_COLLECTION_REVIEW/);
    assert.equal(fs.readFileSync(file, 'utf8'), original);
    const parsed = JSON.parse(fs.readFileSync(report, 'utf8'));
    assert.equal(parsed.rule, 'immutable-collections');
    assert.equal(parsed.summary.warnings, 1);
    fs.writeFileSync(file, original.replace('q.items.push', '// lyra-migrate-reviewed: IMMUTABLE_COLLECTION_REVIEW:items\nq.items.push'));
    assert.equal(spawnSync(process.execPath, [migratePath, '--rule=immutable-collections', '--check', file], { encoding: 'utf8' }).status, 0);
    assert.equal(spawnSync(process.execPath, [migratePath, '--rule=immutable-collections', '--origin=lyra-v26', file], { encoding: 'utf8' }).status, 1);
  } finally {
    fs.rmSync(scratch, { recursive: true, force: true });
  }
});


test('v30 retired upstream names migrate to renderable canonical fixture surfaces', () => {
  const current = buildMigrationContract(checkedInventory);
  const cases = JSON.parse(fixture('v30-retirements.json'));
  assert.equal(cases.length, 8);
  for (const item of cases) {
    const result = migrateText(item.input, current, { file: item.file });
    assert.equal(result.content, item.expected, item.input);
    if (item.warning) assert.ok(result.warnings.some(warning => warning.warningCode === item.warning));
    const repeat = migrateText(item.resolved ?? result.content, current, { file: item.file });
    assert.equal(repeat.content, item.resolved ?? item.expected);
    assert.deepEqual(repeat.changes, []);
  }
  for (const input of ['<wa-icon .autoWidth=${wide}></wa-icon>',
    '<wa-icon auto-width canvas="square"></wa-icon>']) {
    const result = migrateText(input, current, { file: 'migration.ts' });
    assert.equal(result.warnings.some(warning => warning.warningCode === 'DYNAMIC_VALUE_REVIEW'), true);
    assert.equal(result.content.includes('canvas="auto"'), false);
  }
});


test('valued member rewrites report direct and aliased script uses', () => {
  const current = buildMigrationContract(checkedInventory);
  for (const input of [
    `document.querySelector('wa-icon').autoWidth = wide;`,
    `document.querySelector('wa-icon').setAttribute('auto-width', '');`,
    `const icon = document.querySelector('wa-icon'); icon.autoWidth = wide;`,
    `const icon = document.querySelector('wa-icon'); icon.setAttribute('auto-width', '');`,
  ]) {
    const result = migrateText(input, current, { file: 'migration.ts' });
    assert.ok(result.warnings.some(warning => ['DYNAMIC_VALUE_REVIEW', 'ALIASED_MEMBER_REVIEW'].includes(warning.warningCode)), input);
    assert.equal(result.content.includes('.canvas = wide'), false, input);
  }
});

// ---------------------------------------------------------------------------------------------
// Utility/theme classes and asset specifiers
// ---------------------------------------------------------------------------------------------

import {
  APPROXIMATE_CLASS_MAP,
  EXACT_CLASS_MAP,
  LYRA_TRANSLATION_LOCALES,
  REVIEW_CLASS_MAP,
  UTILITY_SYMBOL_ROUTES,
  lookupUpstreamClass,
  scanClassTokens,
} from './migration-upstream-assets.mjs';

const classTokens = (text) => scanClassTokens(text).map((entry) => entry.token);
const migrateClasses = (input) => migrateText(input, contract, { file: 'classes.html' });

test('class tables never claim a name twice and every exact target is a real Lyra class', () => {
  const css = fs.readFileSync(path.join(path.dirname(scriptDir), 'src', 'styles', 'utilities.css'), 'utf8');
  const theme = fs.readFileSync(path.join(path.dirname(scriptDir), 'src', 'theme.css'), 'utf8');
  for (const table of [APPROXIMATE_CLASS_MAP, REVIEW_CLASS_MAP]) {
    for (const name of Object.keys(table)) assert.equal(Object.hasOwn(EXACT_CLASS_MAP, name), false, name);
  }
  for (const name of Object.keys(APPROXIMATE_CLASS_MAP)) assert.equal(Object.hasOwn(REVIEW_CLASS_MAP, name), false, name);
  for (const target of new Set([...Object.values(EXACT_CLASS_MAP), ...Object.values(APPROXIMATE_CLASS_MAP)])) {
    assert.ok(css.includes(`.${target}`) || theme.includes(`.${target}`), `${target} is not defined by a Lyra stylesheet`);
  }
});

test('layout, gap, alignment and distribution classes rewrite as whole tokens', () => {
  const input =
    '<div class="wa-stack wa-gap-m"><div class="wa-split:column wa-align-items-center"></div>' +
    '<div class="wa-flank:end wa-gap-3xs"></div><p class="wa-frame:landscape wa-justify-content-space-between"></p>' +
    '<div class="wa-grid wa-span-grid"></div></div>\n';
  const result = migrateClasses(input);
  assert.equal(
    result.content,
    '<div class="lr-stack lr-gap-l"><div class="lr-split-column lr-items-center"></div>' +
      '<div class="lr-flank-end lr-gap-2xs"></div><p class="lr-frame-landscape lr-justify-between"></p>' +
      '<div class="lr-grid-auto lr-span-grid"></div></div>\n',
  );
  assert.equal(result.warnings.length, 0);
  assert.ok(result.changes.every((entry) => entry.action === 'rewrite-class' && entry.origin === 'webawesome'));
});

test('text, helper, variant, size and theme-mode classes rewrite; shoelace theme classes rewrite', () => {
  const result = migrateClasses(
    '<body class="wa-dark wa-cloak"><h1 class="wa-text-center wa-font-weight-bold wa-text-truncate wa-visually-hidden"></h1>' +
      '<i class="wa-success wa-size-l wa-border-radius-pill wa-color-text-quiet"></i><html class="sl-theme-dark"></html></body>\n',
  );
  assert.equal(
    result.content,
    '<body class="lr-dark lr-cloak"><h1 class="lr-text-center lr-font-bold lr-truncate lr-visually-hidden"></h1>' +
      '<i class="lr-success lr-size-l lr-radius-pill lr-text-quiet"></i><html class="lr-dark"></html></body>\n',
  );
  assert.deepEqual(
    new Set(result.changes.map((entry) => entry.origin)),
    new Set(['webawesome', 'shoelace']),
  );
});

test('type-scale classes rewrite to the nearest class and warn; heading classes and gaps with no step only warn', () => {
  const result = migrateClasses('<p class="wa-font-size-s wa-heading-l wa-gap-2xl wa-body-3xs"></p>\n');
  assert.equal(result.content, '<p class="lr-text-sm wa-heading-l wa-gap-2xl wa-body-3xs"></p>\n');
  assert.deepEqual(
    result.warnings.map((entry) => [entry.upstreamMember, entry.warningCode]).sort(),
    [
      ['wa-body-3xs', 'UPSTREAM_CLASS_REVIEW'],
      ['wa-font-size-s', 'UPSTREAM_CLASS_APPROXIMATE_REVIEW'],
      ['wa-gap-2xl', 'UPSTREAM_CLASS_REVIEW'],
      ['wa-heading-l', 'UPSTREAM_CLASS_REVIEW'],
    ],
  );
});

test('native.css button opt-ins rewrite to the utilities.css lr-button look', () => {
  const result = migrateClasses(
    '<a class="wa-button wa-brand wa-outlined wa-size-s" href="/go"></a><button class="wa-button wa-accent wa-pill"></button>' +
      '<button class="wa-button wa-filled wa-plain"></button><input class="wa-valid">\n',
  );
  assert.equal(
    result.content,
    '<a class="lr-button lr-brand lr-outlined lr-size-s" href="/go"></a><button class="lr-button lr-accent lr-radius-pill"></button>' +
      '<button class="lr-button lr-filled lr-plain"></button><input class="wa-valid">\n',
  );
  assert.deepEqual(result.warnings.map((entry) => [entry.upstreamMember, entry.warningCode]), [['wa-valid', 'UPSTREAM_CLASS_REVIEW']]);
  assert.deepEqual(lookupUpstreamClass('wa-button'), { kind: 'exact', target: 'lr-button' });
});

test('palette pairs and native.css opt-ins are reported, never rewritten; unlisted names are left alone', () => {
  const input = '<div class="wa-brand-blue wa-invert wa-theme-default sl-mystery wa-mystery"></div>\n';
  const result = migrateClasses(input);
  assert.equal(result.content, input);
  assert.equal(result.warnings.length, 3);
  assert.ok(result.warnings.every((entry) => entry.warningCode === 'UPSTREAM_CLASS_REVIEW'));
  assert.equal(lookupUpstreamClass('my-wa-stack'), null);
  assert.equal(lookupUpstreamClass('stack'), null);
});

test('simple flex, text and table-row utilities rewrite exactly', () => {
  const result = migrateClasses(
    '<table class="wa-zebra-rows wa-hover-rows wa-tabular-nums"></table><p class="wa-text-justify wa-font-weight-light wa-align-self-baseline wa-justify-content-space-evenly wa-flex-wrap-reverse"></p>\n',
  );
  assert.equal(
    result.content,
    '<table class="lr-zebra-rows lr-hover-rows lr-tabular-nums"></table><p class="lr-text-justify lr-font-light lr-self-baseline lr-justify-evenly lr-wrap-reverse"></p>\n',
  );
  assert.equal(result.warnings.length, 0);
});

test('only whole class tokens in class positions are touched', () => {
  const input = [
    '<div class="wa-stackable my-wa-stack wa-stack-extra data-wa-stack"></div>',
    '<div data-class="wa-stack" title="wa-stack" aria-label="wa-cluster"></div>',
    "const label = 'wa-stack and wa-cluster';",
    "document.querySelector('.wa-stack');",
    '<!-- <div class="wa-stack"></div> -->',
    '<div class="a wa-stack${x} ${y}wa-cluster ${z ? \'wa-flank\' : \'\'}"></div>',
    '<div class="wa-stack"></div>',
    '',
  ].join('\n');
  const result = migrateClasses(input);
  const lines = result.content.split('\n');
  assert.equal(lines[0], '<div class="wa-stackable my-wa-stack wa-stack-extra data-wa-stack"></div>');
  assert.deepEqual(lines.slice(1, 5), input.split('\n').slice(1, 5));
  assert.equal(lines[5], input.split('\n')[5]);
  assert.equal(lines[6], '<div class="lr-stack"></div>');
  assert.equal(result.warnings.length, 0);
});

test('class positions: className, JSX expressions, bindings, classList, classMap and assignments', () => {
  assert.deepEqual(classTokens('<div className="wa-stack a"></div>'), ['wa-stack', 'a']);
  assert.deepEqual(classTokens("<div className={'wa-stack ' + (x ? \"wa-cluster\" : 'b')}></div>"), ['wa-stack', 'wa-cluster', 'b']);
  assert.deepEqual(classTokens(`<div :class="{ 'wa-stack': on, [dyn]: 1 }"></div>`), ['wa-stack']);
  assert.deepEqual(classTokens(`<div [ngClass]="{'wa-flank': on}"></div>`), ['wa-flank']);
  assert.deepEqual(classTokens(`<div :class="wa-stack"></div>`), []);
  assert.deepEqual(classTokens(`el.classList.add('wa-stack', "wa-gap-s", name); el.classList.toggle('wa-dark', force);`), ['wa-stack', 'wa-gap-s', 'wa-dark']);
  assert.deepEqual(classTokens(`el.classList.add(pick('wa-stack'));`), []);
  assert.deepEqual(classTokens("el.className = 'wa-cluster x'; el.className += ' wa-split';"), ['wa-cluster', 'x', 'wa-split']);
  assert.deepEqual(classTokens(`el.setAttribute('class', 'wa-stack'); el.setAttribute('id', 'wa-stack');`), ['wa-stack']);
  assert.deepEqual(classTokens("html`<div class=${classMap({ 'wa-stack': true, 'wa-gap-m': big })}></div>`"), ['wa-stack', 'wa-gap-m']);
  const migrated = migrateText(
    "el.classList.replace('wa-dark', 'wa-light'); el.className = 'wa-cluster';\n",
    contract,
    { file: 'classes.ts' },
  );
  assert.equal(migrated.content, "el.classList.replace('lr-dark', 'lr-light'); el.className = 'lr-cluster';\n");
});

test('class rewriting is independent of text direction and attribute quoting', () => {
  const rtl = migrateClasses('<div dir="rtl" class=\'wa-split wa-justify-content-start\'>مرحبا</div>\n');
  assert.equal(rtl.content, '<div dir="rtl" class=\'lr-split lr-justify-start\'>مرحبا</div>\n');
});

const migrateAsset = (input, options = {}) =>
  migrateText(input, contract, { file: 'assets.ts', ...options });

test('theme, native and utility stylesheet imports map to Lyra stylesheets', () => {
  const result = migrateAsset(
    [
      "import '@awesome.me/webawesome/dist/styles/webawesome.css';",
      "import '@awesome.me/webawesome/dist/styles/utilities.css';",
      "import '@awesome.me/webawesome/dist/styles/themes/default.css';",
      "import '@shoelace-style/shoelace/dist/themes/light.css';",
      '',
    ].join('\n'),
  );
  assert.equal(
    result.content,
    [
      "import '@aceshooting/lyra-ui/theme.css';",
      "import '@aceshooting/lyra-ui/native.css';",
      "import '@aceshooting/lyra-ui/utilities.css';",
      "import '@aceshooting/lyra-ui/utilities.css';",
      "import '@aceshooting/lyra-ui/theme.css';",
      "import '@aceshooting/lyra-ui/theme.css';",
      '',
    ].join('\n'),
  );
  assert.deepEqual(result.warnings.map((entry) => entry.warningCode), ['UPSTREAM_ASSET_REVIEW']);
  assert.match(result.warnings[0].message, /lr-native/);
});

test('CSS @import forms of the stylesheets are rewritten, with the same insertions', () => {
  const result = migrateText(
    "@import url('@awesome.me/webawesome/dist/styles/webawesome.css');\n@import '@awesome.me/webawesome/dist/styles/native.css';\n",
    contract,
    { file: 'app.css' },
  );
  assert.equal(
    result.content,
    "@import url('@aceshooting/lyra-ui/theme.css');\n@import url('@aceshooting/lyra-ui/native.css');\n@import url('@aceshooting/lyra-ui/utilities.css');\n@import '@aceshooting/lyra-ui/native.css';\n",
  );
});

test('stylesheets and utilities with no Lyra counterpart are reported and left in place', () => {
  const input = [
    "import '@awesome.me/webawesome/dist/styles/themes/awesome.css';",
    "import '@awesome.me/webawesome/dist/styles/color/palettes/bright.css';",
    "import '@awesome.me/webawesome/dist/styles/layers.css';",
    "import '@shoelace-style/shoelace/dist/themes/dark.css';",
    "import { setBasePath } from '@shoelace-style/shoelace/dist/utilities/base-path.js';",
    '',
  ].join('\n');
  const result = migrateAsset(input);
  assert.equal(result.content.split('\n').slice(0, 3).join('\n'), input.split('\n').slice(0, 3).join('\n'));
  assert.equal(result.content.split('\n')[3], "import '@aceshooting/lyra-ui/theme.css';");
  assert.equal(result.content.split('\n')[4], input.split('\n')[4]);
  assert.deepEqual(
    result.warnings.map((entry) => entry.warningCode),
    ['UPSTREAM_ASSET_REVIEW', 'UPSTREAM_ASSET_REVIEW', 'UPSTREAM_ASSET_REVIEW', 'UPSTREAM_ASSET_REVIEW', 'UPSTREAM_ASSET_REVIEW'],
  );
  assert.match(result.warnings[4].message, /setBasePath/);
});

test('loader and all-components entries follow the root registration rules', () => {
  const loader = "import '@awesome.me/webawesome/dist/webawesome.loader.js';\nimport '@shoelace-style/shoelace/dist/shoelace-autoloader.js';\n";
  assert.equal(
    migrateAsset(loader, { rewriteBarePackages: new Set(['webawesome', 'shoelace']) }).content,
    "import '@aceshooting/lyra-ui/autoloader-cdn.js';\nimport '@aceshooting/lyra-ui/autoloader-cdn.js';\n",
  );
  const blocked = migrateAsset(loader);
  assert.equal(blocked.content, loader);
  assert.deepEqual(blocked.warnings.map((entry) => entry.warningCode), ['PACKAGE_IMPORT_BLOCKED', 'PACKAGE_IMPORT_BLOCKED']);

  const everything = "import '@awesome.me/webawesome/dist/webawesome.js';\n";
  const kept = migrateAsset(everything);
  assert.equal(kept.content, everything);
  assert.deepEqual(kept.warnings.map((entry) => entry.warningCode), ['PACKAGE_IMPORT_BLOCKED']);
});

test('a binding import of an upstream stylesheet or an unrelated package is not rewritten', () => {
  const input = [
    "import sheet from '@awesome.me/webawesome/dist/styles/webawesome.css' with { type: 'css' };",
    "import '@other/pkg/dist/styles/webawesome.css';",
    "const note = '@awesome.me/webawesome/dist/styles/webawesome.css';",
    '',
  ].join('\n');
  const result = migrateAsset(input);
  assert.equal(result.content, input);
  assert.deepEqual(result.warnings.map((entry) => entry.warningCode), ['IMPORT_BINDING_REVIEW_REQUIRED']);
});

// ---------------------------------------------------------------------------------------------
// Translation imports, utility imports, CSS-in-JS and selector strings, validation states
// ---------------------------------------------------------------------------------------------

test('translation side-effect imports route to the shipped Lyra catalog, drop English, and report the rest', () => {
  const input = [
    "import '@shoelace-style/shoelace/dist/translations/de-ch.js';",
    "import '@awesome.me/webawesome/dist/translations/zh-tw.js';",
    "  import '@shoelace-style/shoelace/dist/translations/en.js';",
    "import \"@awesome.me/webawesome/dist/translations/pt.js\";",
    "import '@awesome.me/webawesome/dist/translations/xx.js';",
    "import translation from '@shoelace-style/shoelace/dist/translations/fr.js';",
    "const keep = 1;",
    '',
  ].join('\n');
  const result = migrateAsset(input);
  assert.equal(
    result.content,
    [
      "import '@aceshooting/lyra-translations/de-CH.js';",
      "import '@aceshooting/lyra-translations/zh-TW.js';",
      'import "@aceshooting/lyra-translations/pt-BR.js";',
      "import '@awesome.me/webawesome/dist/translations/xx.js';",
      "import translation from '@shoelace-style/shoelace/dist/translations/fr.js';",
      'const keep = 1;',
      '',
    ].join('\n'),
  );
  assert.deepEqual(
    result.changes.map((entry) => [entry.line, entry.action, entry.target]),
    [
      [1, 'rewrite-import', '@aceshooting/lyra-translations/de-CH.js'],
      [2, 'rewrite-import', '@aceshooting/lyra-translations/zh-TW.js'],
      [3, 'remove-import', null],
      [4, 'rewrite-import', '@aceshooting/lyra-translations/pt-BR.js'],
    ],
  );
  assert.match(result.changes[2].message, /English is built into Lyra UI/);
  assert.deepEqual(
    result.warnings.map((entry) => [entry.line, entry.warningCode]),
    [
      [1, 'OPTIONAL_PEER_REQUIRED'],
      [4, 'TRANSLATION_LOCALE_REVIEW'],
      [5, 'UPSTREAM_ASSET_REVIEW'],
      [6, 'IMPORT_BINDING_REVIEW_REQUIRED'],
    ],
  );
  assert.equal(result.warnings[0].target, '@aceshooting/lyra-translations');
  assert.match(result.warnings[1].message, /pt-PT/);
  assert.match(result.warnings[2].message, /no "xx" catalog/);

  // An English import that shares its line keeps the rest of that line.
  const shared = migrateAsset("import '@awesome.me/webawesome/dist/translations/en.js'; const after = 1;\n");
  assert.equal(shared.content, ' const after = 1;\n');
  // Idempotent: a second pass has nothing left to do.
  assert.equal(migrateAsset(result.content).changes.length, 0);
});

test('every translation route names a catalog @aceshooting/lyra-translations actually ships', () => {
  const directory = path.join(scriptDir, '..', 'src', 'translations');
  const shipped = fs.readdirSync(directory)
    .filter((name) => name.endsWith('.ts') && !name.includes('.test.'))
    .map((name) => name.slice(0, -'.ts'.length))
    .sort();
  assert.deepEqual([...LYRA_TRANSLATION_LOCALES].sort(), shipped);
  assert.ok(!shipped.includes('en'), 'English is built in and must stay a drop, not a route');
});

test('named utility imports are rewritten per symbol to granular Lyra subpaths', () => {
  const input = [
    "import { serialize } from '@shoelace-style/shoelace/dist/utilities/form.js';",
    "import { registerIconLibrary as register, unregisterIconLibrary, setDefaultIconFamily, getDefaultIconVariant } from '@awesome.me/webawesome/dist/utilities/icon-library.js'",
    "import { allDefined, getAnimationNames, getEasingNames } from '@awesome.me/webawesome/dist/utilities/defined.js';",
    "import { setDefaultAnimation, setAnimation, getAnimation } from '@shoelace-style/shoelace/dist/utilities/animation-registry.js';",
    "import { serialize as toObject, mystery } from '@shoelace-style/shoelace/dist/utilities/form.js';",
    "import type { IconLibrary } from '@shoelace-style/shoelace/dist/utilities/icon-library.js';",
    "export { serialize } from '@shoelace-style/shoelace/dist/utilities/form.js';",
    '',
  ].join('\n');
  const result = migrateAsset(input);
  const lines = result.content.split('\n');
  assert.deepEqual(lines.slice(0, 6), [
    "import { serialize } from '@aceshooting/lyra-ui/utilities/form.js';",
    "import { registerIconLibrary as register, unregisterIconLibrary, setDefaultIconFamily, getDefaultIconVariant } from '@aceshooting/lyra-ui/components/utility/icon/icon-library.js'",
    "import { allDefined } from '@aceshooting/lyra-ui/utilities/defined.js';",
    "import { getAnimationNames, getEasingNames } from '@aceshooting/lyra-ui/components/media/animation/animation.class.js';",
    "import { setDefaultAnimation, setAnimation, getAnimation } from '@aceshooting/lyra-ui/utilities/animation-registry.js';",
    "import { serialize as toObject, mystery } from '@shoelace-style/shoelace/dist/utilities/form.js';",
  ]);
  assert.deepEqual(lines.slice(6), input.split('\n').slice(5), 'type-only imports and re-exports stay manual');

  const reviews = result.warnings.filter((entry) => entry.warningCode === 'IMPORT_BINDING_REVIEW_REQUIRED');
  assert.equal(reviews.length, 3);
  assert.match(reviews[0].message, /mystery/);
  assert.doesNotMatch(reviews[0].message, /No Lyra counterpart is recorded for serialize/);
  assert.deepEqual(
    result.warnings.filter((entry) => entry.warningCode === 'UTILITY_BEHAVIOR_REVIEW').map((entry) => entry.upstreamMember),
    ['setDefaultAnimation', 'setAnimation', 'getAnimation'],
  );
  assert.equal(result.changes.filter((entry) => entry.action === 'rewrite-import').length, 11);
  assert.equal(migrateAsset(result.content).changes.length, 0, 'a second pass changes nothing');
});

test('every utility route targets an exported subpath whose module exports that name', () => {
  const packageJson = JSON.parse(fs.readFileSync(path.join(scriptDir, '..', 'package.json'), 'utf8'));
  for (const [name, { target }] of Object.entries(UTILITY_SYMBOL_ROUTES)) {
    const subpath = `./${target.slice('@aceshooting/lyra-ui/'.length)}`;
    const exported = packageJson.exports[subpath];
    assert.ok(exported, `${subpath} must be a package export`);
    assert.ok(!subpath.startsWith('./internal/'), `${subpath} must not reach into internal/`);
    const source = fs.readFileSync(
      path.join(scriptDir, '..', subpath.replace(/^\.\//, 'src/').replace(/\.js$/, '.ts')),
      'utf8',
    );
    assert.match(
      source,
      new RegExp(`export\\s+(?:async\\s+)?function\\s+${name}\\b|export\\s*\\{[^}]*\\b${name}\\b[^}]*\\}`),
      `${subpath} must export ${name}`,
    );
  }
});

test('mapped tags in css templates, ::slotted() and element-scoped selector strings are rewritten in place', () => {
  const source = [
    "import { LitElement, css } from 'lit';",
    'export class A extends LitElement {',
    '  static styles = css`',
    '    wa-widget { padding: 1px; }',
    '    ::slotted(wa-widget) { display: block; }',
    '    .wa-widget, #wa-widget { margin: 0; }',
    '    /* wa-widget in a comment */',
    '    wa-include { color: red; }',
    '  `;',
    "  a() { return this.querySelectorAll('wa-widget'); }",
    "  b(el) { return el?.closest('section > wa-widget.card'); }",
    "  c() { return this.shadowRoot?.querySelector('wa-include'); }",
    "  d(node) { return node.matches('wa-mystery'); }",
    '}',
  ].join('\n');
  const result = migrateText(source, contract, { file: 'a.ts' });
  assert.equal(
    result.content,
    source
      .replace('    wa-widget { padding', '    lr-widget { padding')
      .replace('::slotted(wa-widget)', '::slotted(lr-widget)')
      .replace("querySelectorAll('wa-widget')", "querySelectorAll('lr-widget')")
      .replace("'section > wa-widget.card'", "'section > lr-widget.card'"),
  );
  const leftBehind = ['CSS_IN_JS_SELECTOR_REVIEW', 'SLOTTED_SELECTOR_REVIEW', 'SELECTOR_STRING_REVIEW'];
  assert.deepEqual(
    result.warnings.filter((entry) => entry.upstreamTag === 'wa-widget').map((entry) => entry.warningCode),
    [],
    'a rewritten tag is never also reported as left behind',
  );
  // A manual mapping reports its own classification once, not a second generic warning.
  for (const line of [8, 12]) {
    const onLine = result.warnings.filter((entry) => entry.line === line);
    assert.equal(onLine.length, 1, `line ${line} has exactly one warning`);
    assert.equal(onLine[0].upstreamTag, 'wa-include');
    assert.ok(!leftBehind.includes(onLine[0].warningCode));
  }
  assert.ok(!result.warnings.some((entry) => entry.line === 7), 'comment text is not a selector');
  // An unknown tag has nothing to rename to; this-rooted queries keep their sweep warning.
  assert.equal(result.warnings.filter((entry) => entry.line === 13).length, 0);
  assert.equal(migrateText(result.content, contract, { file: 'a.ts' }).changes.length, 0);
});

test('Shoelace validation attribute selectors become the Lyra custom states the target documents', () => {
  const checkedContract = buildMigrationContract(checkedInventory);
  const states = (tag) => new Set(
    (checkedInventory.components.find((component) => component.tag === tag)?.surface.cssStates ?? []).map((state) => state.name),
  );
  assert.ok(states('lr-select').has('user-invalid'), 'lr-select documents its validity states');
  const undocumented = checkedInventory.mappings.find((mapping) =>
    mapping.upstream === 'shoelace' && ['exact', 'rewritten'].includes(mapping.classification) &&
    mapping.upstreamTag !== 'sl-select' && !states(mapping.targetTag).has('user-invalid'));
  assert.ok(undocumented, 'fixture needs a Shoelace target without a documented user-invalid state');

  const css = [
    'sl-select[data-user-invalid]::part(combobox) { border-color: red; }',
    'sl-select:not([data-valid]), sl-select[data-required][data-user-valid] { outline: 0; }',
    'sl-select [data-invalid] { color: red; }',
    `${undocumented.upstreamTag}[data-user-invalid] { color: red; }`,
    'wa-select[data-user-invalid] { color: red; }',
    '',
  ].join('\n');
  const result = migrateText(css, checkedContract, { file: 'app.css' });
  const lines = result.content.split('\n');
  assert.equal(lines[0], 'lr-select:state(user-invalid)::part(combobox) { border-color: red; }');
  assert.equal(lines[1], 'lr-select:not(:state(valid)), lr-select:state(required):state(user-valid) { outline: 0; }');
  assert.equal(lines[2], 'lr-select [data-invalid] { color: red; }', 'a descendant attribute is not the control state');
  assert.equal(lines[3], `${undocumented.targetTag}[data-user-invalid] { color: red; }`);
  assert.match(lines[4], /\[data-user-invalid\]/, 'Web Awesome selectors keep their attribute');
  const review = result.warnings.find((entry) => entry.warningCode === 'VALIDATION_STATE_REVIEW');
  assert.equal(review?.line, 4);
  assert.equal(review?.upstreamMember, 'data-user-invalid');
  assert.equal(result.changes.filter((entry) => entry.action === 'rewrite-validation-state').length, 4);

  const script = "const el = host.querySelector('form sl-select[data-user-invalid]');\n";
  assert.equal(
    migrateText(script, checkedContract, { file: 'a.ts' }).content,
    "const el = host.querySelector('form lr-select:state(user-invalid)');\n",
  );
});

test('the packaged runtime keeps the validity states the selector rewrite needs', () => {
  const runtimeInventory = createMigrationRuntimeInventory(checkedInventory, {
    renameLedger: readRenameLedger(),
    exportDeprecations: readExportDeprecations(),
    compatibilityContext: checkedCompatibilityContext,
  });
  const select = runtimeInventory.components.find((component) => component.tag === 'lr-select');
  assert.deepEqual(
    select.surface.cssStates.map((state) => state.name).sort(),
    ['invalid', 'optional', 'required', 'user-invalid', 'user-valid', 'valid'],
  );
  const runtimeContract = buildMigrationContract(runtimeInventory);
  assert.equal(
    migrateText('sl-select[data-user-invalid] { color: red; }\n', runtimeContract, { file: 'app.css' }).content,
    'lr-select:state(user-invalid) { color: red; }\n',
  );
});

test('a deliberately unmirrored upstream tag reports its documented reason', () => {
  const checkedContract = buildMigrationContract(checkedInventory);
  const reason = checkedUpstreamTags.noCounterpart['wa-rich-text-editor'];
  assert.ok(checkedUpstreamTags.webawesome.pro.includes('wa-rich-text-editor'));
  const input = '<wa-rich-text-editor></wa-rich-text-editor>\n';
  const result = migrateText(input, checkedContract, { file: 'page.html' });
  assert.equal(result.content, input);
  assert.equal(result.warnings[0]?.message, reason);
});


test('Shoelace text-field validation attribute selectors rewrite to the states the shared form base publishes', () => {
  const checkedContract = buildMigrationContract(checkedInventory);
  const css = [
    'sl-input[data-user-invalid] { border-color: red; }',
    'sl-textarea[data-required]:not([data-valid]) { outline: 0; }',
    '',
  ].join('\n');
  const result = migrateText(css, checkedContract, { file: 'app.css' });
  const lines = result.content.split('\n');
  assert.equal(lines[0], 'lr-input:state(user-invalid) { border-color: red; }');
  assert.equal(lines[1], 'lr-textarea:state(required):not(:state(valid)) { outline: 0; }');
  assert.ok(!result.warnings.some((entry) => entry.warningCode === 'VALIDATION_STATE_REVIEW'));
});

// ---------------------------------------------------------------------------------------------
// Stylesheet imports, nested templates, globs and structural rules
// ---------------------------------------------------------------------------------------------

test('a bare CSS @import stays a CSS statement, keeps its conditions and never registers elements', () => {
  const css = (input) => migrateText(input, contract, { file: 'app.css', rewriteBarePackages: new Set(['webawesome']) });
  assert.equal(
    css("@import '@awesome.me/webawesome/dist/styles/webawesome.css' layer(base) screen;\n").content,
    "@import '@aceshooting/lyra-ui/theme.css' layer(base) screen;\n" +
      "@import '@aceshooting/lyra-ui/native.css' layer(base) screen;\n" +
      "@import '@aceshooting/lyra-ui/utilities.css' layer(base) screen;\n",
  );
  assert.equal(
    css('@import url("@awesome.me/webawesome/dist/styles/webawesome.css") print;\n').content,
    '@import url("@aceshooting/lyra-ui/theme.css") print;\n' +
      '@import url("@aceshooting/lyra-ui/native.css") print;\n' +
      '@import url("@aceshooting/lyra-ui/utilities.css") print;\n',
  );
  // The conditions lose surrounding space and one semicolon, whatever space they contain, and a long
  // run of spaces costs no more than its length.
  for (const [tail, conditions] of [[' screen ;', ' screen '], ['   ;', '   '], ['', ''], [' screen', ' screen']]) {
    assert.equal(
      css(`@import '@awesome.me/webawesome/dist/styles/webawesome.css'${tail}`).content,
      `@import '@aceshooting/lyra-ui/theme.css'${tail}\n@import '@aceshooting/lyra-ui/native.css'${conditions};\n@import '@aceshooting/lyra-ui/utilities.css'${conditions};`,
      JSON.stringify(tail),
    );
  }
  const gap = ' '.repeat(200_000);
  const started = performance.now();
  const spaced = css(`@import '@awesome.me/webawesome/dist/styles/webawesome.css' layer(base)${gap}screen;\n`).content;
  assert.ok(performance.now() - started < 5_000, 'a long run of spaces stays linear');
  assert.ok(spaced.endsWith(`@import '@aceshooting/lyra-ui/utilities.css' layer(base)${gap}screen;\n`));
  const root = css("@import '@awesome.me/webawesome';\n");
  assert.equal(root.content, "@import '@awesome.me/webawesome';\n");
  assert.equal(root.warnings.length, 1);
});

test('a root registration import inserts its closure in order', () => {
  const ordered = structuredClone(inventory);
  const automatic = ordered.mappings.filter((mapping) => ['exact', 'rewritten'].includes(mapping.classification) && mapping.targetTag);
  const targets = [...new Set(automatic.map((mapping) => mapping.targetTag))];
  assert.ok(targets.length >= 2);
  for (const component of ordered.components) if (targets.includes(component.tag)) component.rootIncluded = false;
  for (const mapping of ordered.mappings) {
    if (targets.includes(mapping.targetTag) && mapping.parity?.runtime) mapping.parity.runtime.registration = 'granular';
  }
  const extra = structuredClone(ordered.components.find((component) => component.tag === targets[0]));
  const orderedContract = buildMigrationContract(ordered);
  for (const name of ['lr-zeta', 'lr-alpha']) {
    const source = orderedContract.mappings.get(automatic[0].upstreamTag);
    orderedContract.mappings.set(name, { ...source, targetTag: name, target: { ...extra, tag: name, subpath: `./components/${name}.js` } });
  }
  const { content } = migrateText("import '@awesome.me/webawesome';\n", orderedContract, {
    file: 'app.ts',
    rewriteBarePackages: new Set(['webawesome']),
    rootRegistrationMappings: new Map([['webawesome', new Set(['lr-zeta', 'lr-alpha', ...automatic.map((mapping) => mapping.upstreamTag)])]]),
  });
  const specifiers = [...content.matchAll(/import '([^']+)';/g)].map((match) => match[1]);
  assert.ok(specifiers.length >= 3, content);
  assert.deepEqual(specifiers, [...specifiers].sort());
});

test('nested template literals and interpolation comments do not desynchronize the scanners', () => {
  const nested = [
    'const view = html`<p>${on ? html`<a href="https://x.test">it\'s</a>` : ""}</p>`;',
    "const after = customElements.get('wa-badge');",
    '// <wa-badge></wa-badge>',
    'const list = html`${/* it`s } <wa-badge> */ 1}<wa-badge></wa-badge>`;',
    '',
  ].join('\n');
  const { content } = migrateText(nested, buildMigrationContract(checkedInventory), { file: 'view.ts' });
  assert.match(content, /customElements\.get\('lr-badge'\)/);
  assert.match(content, /\/\/ <wa-badge><\/wa-badge>/);
  assert.match(content, /it`s \} <wa-badge> \*\/ 1\}<lr-badge/);
});

test('the unrewritten-reference scan reads whole css templates and ignores comments and BEM modifiers', () => {
  const codes = (text) => scanUnrewrittenUpstreamReferences(text).map((entry) => [entry.code, entry.target]);
  assert.deepEqual(codes('css`${on ? css`a{}` : ""} wa-button { color: red }`'), [['CSS_IN_JS_SELECTOR_REVIEW', 'wa-button']]);
  assert.deepEqual(codes('/* ::slotted(wa-icon) var(--wa-unknown) */\n// this.querySelector("wa-tab")\n'), []);
  assert.deepEqual(codes('css`/* var(--wa-unknown) wa-tab */`'), []);
  assert.deepEqual(codes('<!-- ::slotted(wa-icon) -->'), []);
  assert.deepEqual(codes('.card--wa-large:hover { color: var(--wa-large) }'), [['UPSTREAM_TOKEN_REVIEW', '--wa-large']]);
  assert.deepEqual(codes('.x { background: url(https://x.test/a.png) var(--wa-unknown) }'), [['UPSTREAM_TOKEN_REVIEW', '--wa-unknown']]);
});

test('class tokens are found past comments, nested objects and nested templates', () => {
  const tokens = (text) => scanClassTokens(text).map(({ token }) => token);
  assert.deepEqual(tokens("classMap({ /* don't } */ 'wa-stack': on, 'wa-cluster': pick({ a: 1 }) })"), ['wa-stack', 'wa-cluster']);
  assert.deepEqual(tokens('<div class="a-${f({ b: 1 })} wa-stack">'), ['wa-stack']);
  assert.deepEqual(tokens('<div class="{{ { a: { b: 1 } } }} wa-stack">'), ['wa-stack']);
  assert.deepEqual(tokens("el.classList.add(/* it's */ 'wa-stack')"), ['wa-stack']);
});

test('trailing ** and root-anchored globs select files, and an empty --ext is an error', () => {
  const scratch = fs.realpathSync(fs.mkdtempSync(path.join(os.tmpdir(), 'lyra-migrate-globs-')));
  try {
    fs.mkdirSync(path.join(scratch, 'src', 'deep'), { recursive: true });
    for (const name of ['src/a.ts', 'src/deep/b.html', 'src/deep/logo.png']) fs.writeFileSync(path.join(scratch, name), '');
    const { extensions: defaults } = parseArgs(['x']);
    const relative = (pattern) => collectFiles([`${scratch}/${pattern}`], defaults).map((file) => path.relative(scratch, file));
    assert.deepEqual(relative('src/**'), ['src/a.ts', 'src/deep/b.html']);
    assert.deepEqual(relative('**/*.html'), ['src/deep/b.html']);
    assert.deepEqual(relative('src/**/*.ts'), ['src/a.ts']);
  } finally {
    fs.rmSync(scratch, { recursive: true, force: true });
  }
  const opened = [];
  const readdir = fs.readdirSync;
  fs.readdirSync = (directory) => { opened.push(directory); return []; };
  try {
    collectFiles(['/*.ts'], new Set(['ts']));
  } finally {
    fs.readdirSync = readdir;
  }
  assert.deepEqual(opened, [path.resolve('/')]);
  for (const value of ['--ext=', '--ext= , .']) assert.throws(() => parseArgs([value, 'src']), /--ext requires/);
  assert.deepEqual([...parseArgs(['--ext=.TS,css', 'src']).extensions], ['ts', 'css']);
});

test('--rule refuses --diff targets outside the working directory and sorts its report', () => {
  const scratch = fs.mkdtempSync(path.join(os.tmpdir(), 'lyra-migrate-rule-diff-'));
  try {
    const marked = '<div style="--lr-theme-space-m: 1rem"></div>\n';
    const files = ['b.html', 'a.html'].map((name) => path.join(scratch, name));
    for (const file of files) fs.writeFileSync(file, marked);
    const options = { files, rule: 'theme-scopes', dryRun: true, collectDiff: true };
    assert.throws(() => migrateRuleFiles({ ...options, cwd: path.join(scratch, 'app') }), /inside the working directory/);
    const report = migrateRuleFiles({ ...options, cwd: scratch });
    assert.deepEqual(report.changes.map((entry) => entry.file), ['a.html', 'b.html']);
    assert.match(report.diff, /a\/a\.html/);
  } finally {
    fs.rmSync(scratch, { recursive: true, force: true });
  }
});

test('the theme-scopes rule leaves comments alone and reads selectors, classes and bindings whole', () => {
  const style = 'style="--lr-theme-space-m: 1rem"';
  const marks = (text, file = 'a.html') => migrateThemeScopes(text, { file }).changes.length;
  const codes = (text, file = 'a.html') => migrateThemeScopes(text, { file }).warnings.map((entry) => entry.warningCode);
  const commented = `<!-- <div ${style}></div> --><p>Don't</p><!-- <b ${style}></b> -->`;
  assert.equal(migrateThemeScopes(commented, { file: 'a.html' }).content, commented);
  assert.equal(marks(`// html\`<div ${style}>\`\nhtml\`<!-- <div ${style}></div> -->\`;`, 'a.ts'), 0);
  assert.deepEqual(codes("// el.style.setProperty('--lr-theme-space-m', '1px');", 'a.ts'), []);

  for (const selector of ['.html-preview', '.lr-dark-header', '[data-lr-mode-toggle]', '.root:hover']) {
    assert.deepEqual(codes(`${selector} { --lr-theme-space-m: 1rem }`, 'a.css'), ['THEME_SCOPE_CSS_INPUT_REVIEW'], selector);
  }
  for (const selector of [':root', 'html', 'html.app', ':where(html)', '.lr-dark', "[data-lr-mode='dark']", '[ data-lr-theme-scope ]', '[data-lr-look] .light']) {
    assert.deepEqual(codes(`${selector} { --lr-theme-space-m: 1rem }`, 'a.css'), [], selector);
  }

  assert.equal(marks(`<div class="card" data-note="lr-dark" ${style}></div>`), 1);
  assert.equal(marks(`<div data-note="x data-lr-mode" ${style}></div>`), 1);
  assert.equal(marks(`<div class="card lr-dark" ${style}></div>`), 0);
  assert.equal(marks(`<div :data-lr-mode="mode" ${style}></div>`, 'a.vue'), 0);
  assert.equal(marks(`<div v-bind:style="{ '--lr-theme-space-m': size }"></div>`, 'a.vue'), 1);
  assert.equal(marks(`<div style={{ content: "}", "--lr-theme-space-m": "1rem" }} />`, 'a.tsx'), 1);
});

test('a theme-scope warning names the line and column of the authored file, whatever comments precede it', () => {
  const rule = '.card { --lr-theme-space-m: 1rem; }\n';
  const comment = '/* first\n   second\n*/ ';
  const position = (text, file) => {
    const [warning] = migrateThemeScopes(text, { file }).warnings;
    return [warning.line, warning.column];
  };
  for (const file of ['a.css', 'a.scss']) assert.deepEqual(position(comment + rule, file), [3, 12], file);
  assert.deepEqual(position((comment + rule).replaceAll('\n', '\r\n'), 'a.css'), [3, 12]);
  assert.deepEqual(position(`<style>\n${comment}${rule}</style>`, 'a.html'), [4, 12]);
  assert.deepEqual(position(`const sheet = css\`\n${comment}${rule}\`;`, 'a.ts'), [4, 12]);
  assert.deepEqual(position("\n/* a\n b */ @import '@aceshooting/lyra-ui/theme.css';\n@import '@aceshooting/lyra-ui/tokens-root.css';", 'a.css'), [4, 10]);
});

test('a theme scope is reported as repeated only while its loop is open', () => {
  const style = 'style="--lr-theme-space-m: 1rem"';
  const repeated = (text, file) =>
    migrateThemeScopes(text, { file }).warnings.some((entry) => entry.warningCode === 'THEME_SCOPE_REPEATED_REVIEW');
  const far = 'x'.repeat(700);
  assert.equal(repeated(`html\`\${rows.map((row) => html\`<li>\${row}</li>\`)}<div ${style}></div>\``, 'a.ts'), false);
  assert.equal(repeated(`html\`\${rows.map((row) => html\`<p>${far}</p><li ${style}></li>\`)}\``, 'a.ts'), true);
  assert.equal(repeated(`<ul><li v-for="row in rows">a</li></ul><div ${style}></div>`, 'a.vue'), false);
  assert.equal(repeated(`<ul><li v-for="row in rows"><b ${style}></b></li></ul>`, 'a.vue'), true);
  assert.equal(repeated(`<li v-for="row in rows" ${style}></li>`, 'a.vue'), true);
  assert.equal(repeated(`{#each rows as row}<b ${style}></b>{/each}`, 'a.svelte'), true);
  assert.equal(repeated(`{#each rows as row}<b></b>{/each}<div ${style}></div>`, 'a.svelte'), false);
});

test('the immutable-collections rule skips commented-out code and still reads its context from comments', () => {
  const codes = (text) => migrateImmutableCollections(text, { file: 'a.ts' }).warnings.map((entry) => entry.line);
  assert.deepEqual(codes("import 'lr-kanban';\n// board.cards.push(card);\n/* board.cards = board.cards; */\n"), []);
  assert.deepEqual(codes('/** @param {LyraKanban} board */\nboard.cards.push(card);\n'), [2]);
  assert.deepEqual(codes("import 'lr-map';\n// map.center = home;\nmap.center = home; // lyra-migrate-reviewed: MAP_CENTER_REVIEW:center\n"), []);
});
