import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { isBuiltin } from 'node:module';
import test from 'node:test';
import {
  MIGRATION_RUNTIME_SCHEMA_VERSION,
  buildMigrationContract,
  createMigrationRuntimeInventory,
  migrateText,
  readExportDeprecations,
  readRenameLedger,
  runCli,
} from './migrate-wa.mjs';
import { emptyRenameLedger } from './lyra-rename-ledger.mjs';
import { buildMigrationRuntime } from './build-migration-runtime.mjs';
import { MIGRATION_CONTRACT_FILE, encodeMigrationContract } from './packed-migration-contract.mjs';
import {
  analyzeMigrationCoverage,
  formatMigrationCoverageSummary,
} from './check-migration-coverage.mjs';
import {
  checkedCompatibilityContext,
  checkedInventory,
  checkedMigrationContract,
  contract,
  inventory,
  scriptDir,
} from './migrate-wa-test-fixtures.mjs';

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
    ['lyra-v21', 'lyra-v22', 'lyra-v25', 'lyra-v26', 'lyra-v31', 'lyra-v32', 'lyra-v38'],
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
  // projection to about 530 KB, and the expanded lyra-v38 profile (~250 entries) to about 610 KB.
  // Its later review notes, about 145 KB for the whole profile, bring it to about 702 KB: still around a seventh
  // of the inventory, which is about 4.7 MB in the same compact form.
  assert.ok(
    JSON.stringify(runtimeInventory).length < 750_000,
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
