import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import test from 'node:test';
import { buildMigrationContract, migrateFiles, migrateText } from './migrate-wa.mjs';
import { contract, inventory } from './migrate-wa-test-fixtures.mjs';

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
