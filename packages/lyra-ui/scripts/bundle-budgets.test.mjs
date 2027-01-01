import assert from 'node:assert/strict';
import { mkdtemp, mkdir, rm, writeFile } from 'node:fs/promises';
import { existsSync, readFileSync, readdirSync } from 'node:fs';
import { createRequire } from 'node:module';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import test from 'node:test';
import {
  bundleBudgetSlackFinding,
  budgetKilobytesToBytes,
  createBundleBudgetReview,
  maximumReviewedBudgetBytes,
  validateBundleBudgetPolicy,
} from './bundle-budget-policy.mjs';
import { positiveInitialMarginalGzipBytes } from './bundle-metrics.mjs';
import { bundleCssMeasurement } from './bundle-css-entry.mjs';
import { cssBudgetFinding, validateCssBundleConfig } from './bundle-css-policy.mjs';
import { parseProgram } from './lib/ast.mjs';
import './bundle-initial-entry.test.mjs';

const scriptsDir = path.dirname(fileURLToPath(import.meta.url));
const packageDir = path.join(scriptsDir, '..');
const requireFromPackage = createRequire(path.join(packageDir, 'package.json'));
const requireFromLoaderHost = createRequire(
  requireFromPackage.resolve('@web/dev-server-esbuild'),
);
const esbuild = requireFromLoaderHost('esbuild');
const budgets = JSON.parse(
  readFileSync(path.join(scriptsDir, 'bundle-budgets.json'), 'utf8'),
);
const exclusions = JSON.parse(
  readFileSync(path.join(scriptsDir, 'bundle-exclusion-claims.json'), 'utf8'),
);
const initialBudgets = JSON.parse(
  readFileSync(path.join(scriptsDir, 'bundle-initial-budgets.json'), 'utf8'),
);
const checker = readFileSync(
  path.join(scriptsDir, 'check-bundle-size.mjs'),
  'utf8',
);
const initialEntry = readFileSync(path.join(scriptsDir, 'bundle-initial-entry.mjs'), 'utf8');
const cssBudgets = JSON.parse(
  readFileSync(path.join(scriptsDir, 'bundle-css-budgets.json'), 'utf8'),
);
const packageJson = JSON.parse(
  readFileSync(path.join(packageDir, 'package.json'), 'utf8'),
);
const policyFixture = {
  $maximumHeadroomPercent: 4,
  $reviewedGzipBytes: {
    $componentP95GzipKb: 1_000,
    $componentMaxGzipKb: 2_000,
    'dist/example.js': 3_000,
  },
  $componentP95GzipKb: maximumReviewedBudgetBytes(1_000) / 1024,
  $componentMaxGzipKb: maximumReviewedBudgetBytes(2_000) / 1024,
  'dist/example.js': maximumReviewedBudgetBytes(3_000) / 1024,
};

// Initial-route ceilings use whole bytes expressed in KiB, so a small component can retain a
// tight measured limit without requiring the next complete KiB of headroom.
assert.equal(budgetKilobytesToBytes(3328 / 1024, 'initial route fixture'), 3328);
for (const invalidCeiling of [NaN, Infinity, -Infinity, 0, -1, 0.5 / 1024, 2 ** 53 / 1024]) {
  assert.throws(
    () => budgetKilobytesToBytes(invalidCeiling, 'initial route fixture'),
    TypeError,
    'initial-route ceilings must reject non-finite, non-positive, fractional-byte, and unsafe-byte values',
  );
}
assert.match(
  checker,
  /for \(const \[entry, budget\] of Object\.entries\(initialMarginalBudgets\)\) \{\s*budgetKilobytesToBytes\(budget, `\$\{entry\}: initial marginal budget`\);\s*\}/u,
  'every live initial-route ceiling must use the same whole-byte validator as total budgets',
);

assert.doesNotThrow(() => validateBundleBudgetPolicy(policyFixture));
assert.deepEqual(createBundleBudgetReview({ 'dist/example.js': 3_000 }), {
  $maximumHeadroomPercent: 4,
  $reviewedGzipBytes: { 'dist/example.js': 3_000 },
  $maximumAllowedGzipKb: {
    'dist/example.js': maximumReviewedBudgetBytes(3_000) / 1024,
  },
});
assert.throws(
  () => validateBundleBudgetPolicy({ ...policyFixture, $maximumHeadroomPercent: 4.1 }),
  /must remain exactly 4%/u,
);
assert.throws(
  () => validateBundleBudgetPolicy({
    ...policyFixture,
    'dist/example.js': (maximumReviewedBudgetBytes(3_000) + 1) / 1024,
  }),
  /exceeds the reviewed 4% headroom policy/u,
);
assert.throws(
  () => validateBundleBudgetPolicy({
    ...policyFixture,
    'dist/example.js': 2_999 / 1024,
  }),
  /is below its reviewed measurement/u,
);
assert.throws(
  () => validateBundleBudgetPolicy({
    ...policyFixture,
    $reviewedGzipBytes: {
      ...policyFixture.$reviewedGzipBytes,
      'dist/stale.js': 1_000,
    },
  }),
  /reviewed measurement has no matching hard ceiling/u,
);
assert.equal(
  bundleBudgetSlackFinding(
    'dist/example.js',
    3_000,
    maximumReviewedBudgetBytes(3_000) / 1024,
  ),
  null,
);
assert.match(
  bundleBudgetSlackFinding(
    'dist/example.js',
    3_000,
    (maximumReviewedBudgetBytes(3_000) + 1) / 1024,
  ),
  /exceeds 4% above the live gzip measurement/u,
);
assert.doesNotThrow(
  () => validateBundleBudgetPolicy(budgets),
  'the checked-in budget schema must pin every hard ceiling to an exact reviewed measurement',
);

test('CSS budget config covers every shipped look and surface stylesheet without changing JS entries', () => {
  const standalone = cssBudgets.measurements
    .filter((measurement) => measurement.kind === 'standalone')
    .map((measurement) => measurement.imports[0])
    .sort();
  const expected = Object.entries(packageJson.exports)
    .filter(([subpath]) =>
      subpath === './theme.css' ||
      subpath === './theme-core.css' ||
      subpath === './native.css' ||
      subpath === './density.css' ||
      subpath === './accents.css' ||
      subpath === './accent-roles.css' ||
      subpath.startsWith('./looks/') && subpath.endsWith('.css') ||
      subpath.startsWith('./surfaces/') && subpath.endsWith('.css'),
    )
    .map(([, target]) => target.default.replace(/^\.\//u, ''))
    .sort();
  assert.deepEqual(standalone, expected);
  assert.doesNotThrow(
    () => validateCssBundleConfig(cssBudgets, packageJson.exports, { allowUnreviewed: true }),
  );
  assert.doesNotThrow(
    () => validateCssBundleConfig(cssBudgets, packageJson.exports),
    'the ordinary check accepts only the closed, reviewed CSS measurement set',
  );
  const duplicateStandalone = structuredClone(cssBudgets);
  duplicateStandalone.measurements.push({
    id: 'theme-copy',
    kind: 'standalone',
    imports: ['dist/theme.css'],
  });
  assert.throws(
    () => validateCssBundleConfig(duplicateStandalone, packageJson.exports, { allowUnreviewed: true }),
    /cover each supported asset exactly once/u,
  );
  const unsafeImport = structuredClone(cssBudgets);
  unsafeImport.measurements[0].imports[0] = 'dist/../src/internal/private.css';
  assert.throws(
    () => validateCssBundleConfig(unsafeImport, packageJson.exports, { allowUnreviewed: true }),
    /unsafe CSS dist path/u,
  );
  assert.ok(
    cssBudgets.measurements.some((measurement) =>
      measurement.kind === 'composition' &&
      measurement.imports.includes('dist/styles/native.css') &&
      measurement.imports.some((entry) => entry.startsWith('dist/looks/')),
    ),
    'at least one composition must measure native styling with an explicit look',
  );
  assert.match(checker, /const entries = Object\.keys\(budgets\)/u);
  assert.match(checker, /const cssBudgets = JSON\.parse\(readFileSync\(cssBudgetsPath/u);
});

test('CSS entry bundling uses one minified esbuild output and returns raw plus gzip bytes', async () => {
  const root = await mkdtemp(path.join(tmpdir(), 'lyra-css-entry-'));
  try {
    await mkdir(path.join(root, 'dist', 'looks'), { recursive: true });
    await mkdir(path.join(root, 'dist', 'styles'), { recursive: true });
    await writeFile(path.join(root, 'dist', 'theme.css'), '@layer lr-theme { :root { --one: red; } }');
    await writeFile(path.join(root, 'dist', 'looks', 'shadcn.css'), '@layer lr-theme-preset.look { :root { --two: blue; } }');
    await writeFile(path.join(root, 'dist', 'styles', 'native.css'), '.lr-native button { appearance: none; }');
    const measurement = {
      id: 'fixture-composition',
      kind: 'composition',
      imports: ['dist/theme.css', 'dist/looks/shadcn.css', 'dist/styles/native.css'],
    };
    const result = await bundleCssMeasurement({
      build: (options) => {
        assert.match(options.outfile, /lyra-css-fixture-composition\.css$/u,
          'a CSS outfile must make the write:false esbuild output path deterministic');
        return esbuild.build(options);
      },
    }, root, measurement);
    assert.equal(result.id, measurement.id);
    assert.equal(result.kind, measurement.kind);
    assert.deepEqual(result.imports, measurement.imports);
    assert.ok(result.minBytes > 0);
    assert.ok(result.gzipBytes > 0);
  } finally {
    await rm(root, { recursive: true, force: true });
  }

  await assert.rejects(
    () => bundleCssMeasurement({
      build: async () => ({
        outputFiles: [
          { path: '/fixture/output.css', contents: new Uint8Array([1]) },
          { path: '/fixture/extra.css', contents: new Uint8Array([2]) },
        ],
      }),
    }, path.resolve('.'), { id: 'bad-output', kind: 'standalone', imports: ['dist/theme.css'] }),
    /must produce exactly one CSS output/u,
  );
});

test('CSS hard ceiling findings use the shared whole-byte budget validator', () => {
  assert.equal(cssBudgetFinding('theme', 1, { theme: 1 / 1024 }), null);
  assert.match(cssBudgetFinding('theme', 2, { theme: 1 / 1024 }), /exceeds budget/u);
  assert.throws(() => cssBudgetFinding('theme', 2, { theme: 0 }), /positive finite KiB/u);
});

function sourceFiles(directory) {
  return readdirSync(directory, { withFileTypes: true }).flatMap((entry) => {
    const file = path.join(directory, entry.name);
    if (entry.isDirectory()) return sourceFiles(file);
    return entry.isFile() && file.endsWith('.ts') ? [file] : [];
  });
}

function runtimePositionerImports(source) {
  const imports = [
    ...source.matchAll(
      /(?:^|\n)import\s+([^;]+?)\s+from\s+['"][^'"]*\/internal\/positioner\.js['"]/gu,
    ),
  ];
  return imports.filter(([, clause]) => {
    const bindings = clause.trim();
    if (bindings.startsWith('type ')) return false;
    if (!bindings.startsWith('{')) return true;
    return bindings
      .slice(1, -1)
      .split(',')
      .some((binding) => !binding.trim().startsWith('type '));
  });
}

const deferredPositionerConsumers = {
  'dist/components/lr-tool-call-chip.js':
    'src/components/agent-tools/tool-call-chip/tool-call-chip.class.ts',
  'dist/components/lr-usage-badge.js':
    'src/components/conversation/usage-badge/usage-badge-overlay-runtime.ts',
  'dist/components/lr-color-picker.js':
    'src/components/forms/color-picker/color-picker.class.ts',
  'dist/components/lr-date-input.js':
    'src/components/forms/date-picker/date-input-popup-controller.ts',
  'dist/components/lr-time-input.js':
    'src/components/forms/input/time-input.class.ts',
  'dist/components/lr-locale-picker.js':
    'src/components/forms/locale-picker/locale-picker.class.ts',
  'dist/components/lr-select.js':
    'src/components/forms/select/select.class.ts',
  'dist/components/lr-app-rail-item.js':
    'src/components/layout/app-rail/app-rail-item.class.ts',
  'dist/components/lr-menu.js':
    'src/components/layout/menu/menu.class.ts',
  'dist/components/lr-tooltip.js':
    'src/components/overlays/overlay/tooltip.class.ts',
  'dist/components/lr-popup.js':
    'src/components/overlays/popup/popup.class.ts',
  'dist/components/lr-export-button.js':
    'src/components/utility/export-button/export-button.class.ts',
  'dist/components/lr-mention-popover.js':
    'src/components/utility/mention-popover/mention-popover.class.ts',
  'dist/components/lr-tour.js':
    'src/components/utility/tour/tour.class.ts',
};

const deferredPositionerControllerConsumers = {
  'dist/components/lr-citation-badge.js':
    'src/components/retrieval/citation-badge/citation-badge.class.ts',
  'dist/components/lr-entity-chip.js':
    'src/components/retrieval/entity-chip/entity-chip.class.ts',
};

const deferredCatalogPickerConsumers = {
  'dist/components/lr-model-select.js':
    'src/components/conversation/model-select/model-select.class.ts',
  'dist/components/lr-voice-picker.js':
    'src/components/conversation/voice-picker/voice-picker.class.ts',
};

// Lean builtin-only entries whose point is a smaller first load than their full sibling: each
// keeps a marginal initial-route ceiling, and its class may reach the full chart class only for types.
const leanEntryRoutes = {
  'dist/components/lr-histogram-core.js':
    'src/components/charts/chart/histogram-core.class.ts',
};

assert.equal(typeof budgets.$comment, 'string');
assert.equal(typeof initialBudgets.$comment, 'string');
assert.deepEqual(initialBudgets.$baseline, [
  'dist/components/lr-stat.js',
  'dist/components/lr-callout.js',
  'dist/components/lr-card.js',
  'dist/components/lr-skeleton.js',
  'dist/components/lr-icon.js',
]);
assert.deepEqual(
  Object.keys(initialBudgets.$marginalGzipKb).sort(),
  [
    'dist/components/lr-combobox.js',
    'dist/components/lr-popover.js',
    ...Object.keys(deferredPositionerConsumers),
    ...Object.keys(deferredPositionerControllerConsumers),
    ...Object.keys(deferredCatalogPickerConsumers),
    ...Object.keys(leanEntryRoutes),
  ].sort(),
  'every anchored component route and lean entry needs a splitting-aware initial budget',
);
for (const [entry, sourcePath] of Object.entries(leanEntryRoutes)) {
  assert.doesNotThrow(
    () => budgetKilobytesToBytes(initialBudgets.$marginalGzipKb[entry], entry),
    `${entry} needs a positive reviewed whole-byte initial-route ceiling`,
  );
  const source = readFileSync(path.join(scriptsDir, '..', sourcePath), 'utf8');
  assert.doesNotMatch(
    source,
    /^import\s+(?!type\b)[^;]*from\s+['"][^'"]*\/chart\.class\.js['"]/mu,
    `${sourcePath} must not load the full chart class at runtime`,
  );
}
for (const [entry, sourcePath] of Object.entries(deferredPositionerConsumers)) {
  assert.doesNotThrow(
    () => budgetKilobytesToBytes(initialBudgets.$marginalGzipKb[entry], entry),
    `${entry} needs a positive reviewed whole-byte initial-route ceiling`,
  );
  const source = readFileSync(path.join(scriptsDir, '..', sourcePath), 'utf8');
  assert.match(
    source,
    /from\s+['"][^'"]*\/internal\/anchored-overlay-runtime\.js['"]/u,
    `${sourcePath} must keep its positioning behavior through the deferred runtime`,
  );
  assert.equal(
    runtimePositionerImports(source).length,
    0,
    `${sourcePath} must defer the Floating UI-backed positioning runtime`,
  );
}
for (const [entry, sourcePath] of Object.entries(deferredCatalogPickerConsumers)) {
  assert.doesNotThrow(
    () => budgetKilobytesToBytes(initialBudgets.$marginalGzipKb[entry], entry),
    `${entry} needs a positive reviewed whole-byte initial-route ceiling`,
  );
  const source = readFileSync(path.join(scriptsDir, '..', sourcePath), 'utf8');
  assert.match(
    source,
    /from\s+['"][^'"]*\/internal\/catalog-picker\.js['"]/u,
    `${sourcePath} must keep its popup positioning on the shared catalog-picker controller`,
  );
}
for (const [entry, sourcePath] of Object.entries(deferredPositionerControllerConsumers)) {
  assert.doesNotThrow(
    () => budgetKilobytesToBytes(initialBudgets.$marginalGzipKb[entry], entry),
    `${entry} needs a positive reviewed whole-byte initial-route ceiling`,
  );
  const source = readFileSync(path.join(scriptsDir, '..', sourcePath), 'utf8');
  assert.match(
    source,
    /from\s+['"][^'"]*\/internal\/preview-disclosure-controller\.js['"]/u,
    `${sourcePath} must use the shared preview disclosure controller`,
  );
  assert.equal(
    runtimePositionerImports(source).length,
    0,
    `${sourcePath} must defer the Floating UI-backed positioning runtime`,
  );
}

const previewDisclosureControllerSource = readFileSync(
  path.join(scriptsDir, '..', 'src', 'internal', 'preview-disclosure-controller.ts'),
  'utf8',
);
const anchoredOverlayRuntimeSource = readFileSync(
  path.join(scriptsDir, '..', 'src', 'internal', 'anchored-overlay-runtime.ts'),
  'utf8',
);
assert.match(
  previewDisclosureControllerSource,
  /from\s+['"]\.\/anchored-overlay-runtime\.js['"]/u,
  'preview disclosure controllers must retain deferred positioning through the shared runtime',
);
assert.equal(
  runtimePositionerImports(previewDisclosureControllerSource).length,
  0,
  'preview disclosure controllers must not eagerly import the Floating UI-backed positioner',
);
assert.match(
  anchoredOverlayRuntimeSource,
  /import\(['"]\.\/positioner\.js['"]\)/u,
  'the shared anchored runtime must dynamically load the Floating UI-backed positioner',
);
assert.equal(
  runtimePositionerImports(anchoredOverlayRuntimeSource).length,
  0,
  'the shared anchored runtime must not statically import the Floating UI-backed positioner',
);
const catalogPickerSource = readFileSync(
  path.join(scriptsDir, '..', 'src', 'internal', 'catalog-picker.ts'),
  'utf8',
);
const anchoredPopoverControllerSource = readFileSync(
  path.join(scriptsDir, '..', 'src', 'internal', 'anchored-popover-controller.ts'),
  'utf8',
);
assert.match(
  catalogPickerSource,
  /from\s+['"]\.\/anchored-popover-controller\.js['"]/u,
  'catalog-picker must retain the shared anchored-popover controller',
);
assert.match(
  catalogPickerSource,
  /from\s+['"]\.\/nonmodal-overlay-manager\.js['"]/u,
  'catalog-picker must use the lean nonmodal overlay lifecycle',
);
assert.doesNotMatch(
  catalogPickerSource,
  /from\s+['"]\.\/overlay-manager\.js['"]/u,
  'catalog-picker must not load modal inerting or scroll-lock machinery eagerly',
);
assert.match(
  catalogPickerSource,
  /new AnchoredPopoverController\(\([^)]*\)\s*=>\s*deferredPlace\(/u,
  'catalog-picker routes must retain deferred positioning through their anchored controller',
);
assert.equal(
  runtimePositionerImports(catalogPickerSource).length,
  0,
  'catalog-picker must not eagerly import the Floating UI-backed positioner',
);
assert.doesNotMatch(
  anchoredPopoverControllerSource,
  /from\s+['"]\.\/positioner\.js['"]/u,
  'catalog-picker routes must not make the Floating UI-backed positioner eager again',
);
const componentsDir = path.join(scriptsDir, '..', 'src', 'components');
const eagerPositionerConsumers = sourceFiles(componentsDir)
  .filter((file) => runtimePositionerImports(readFileSync(file, 'utf8')).length > 0)
  .map((file) => path.relative(path.join(scriptsDir, '..'), file).replaceAll('\\', '/'));
assert.deepEqual(
  eagerPositionerConsumers,
  [],
  'no component may add a static runtime import of the Floating UI-backed positioner',
);
assert.equal(positiveInitialMarginalGzipBytes(2048, 1024, 'fixture'), 1024);
assert.throws(
  () => positiveInitialMarginalGzipBytes(1024, 1024, 'fixture'),
  /fixture: initial-route gzip must exceed its baseline/,
);
assert.throws(
  () => positiveInitialMarginalGzipBytes(1023, 1024, 'fixture'),
  /measured 1023 - 1024 = -1 bytes/,
);
const reviewedCeilingKeys = Object.keys(budgets)
  .filter((key) => key.startsWith('dist/') || key === '$componentP95GzipKb' || key === '$componentMaxGzipKb')
  .sort();
test('the small-form kit and one button keep their first-load ceilings', () => {
  assert.deepEqual(
    initialBudgets.$kits['kit/small-form'].map((entry) => path.basename(entry, '.js')),
    ['lr-button', 'lr-input', 'lr-dialog', 'lr-checkbox', 'lr-badge'],
  );
  // Reviewed first-load sizes; a raise needs a reason, not a rounding step.
  // The five form elements also carry: the first Escape and focus return of a dialog (overlay-stack-core);
  // limits and visitor input of fields the server rendered (native-input-probe, server-control-gate);
  // masks of lr-input from the first key on (input-mask); descriptions that survive hydration
  // (host-description); and a visible notice when a later part fails to load (load-notice).
  // Every element also paints its first frame with the rules for reduced motion, more contrast and forced
  // colors (host-preference-tokens).
  assert.ok(budgetKilobytesToBytes(initialBudgets.$routeGzipKb['kit/small-form'], 'kit') <= 108.25 * 1024);
  assert.ok(budgetKilobytesToBytes(initialBudgets.$routeGzipKb['kit/button'], 'button') <= 40.5 * 1024);
  // Every element also carries: properties a page sets before the element is defined, focus inside a closed
  // shadow root (active-element), and working on when a later part fails to load (lyra-element-chunk-fallback).
  assert.ok(
    budgetKilobytesToBytes(initialBudgets.$routeGzipKb['dist/utilities/lyra-element.js'], 'lyra-element') <= 22.8125 * 1024,
    'bare LyraElement initial route must remain bounded by its reviewed floor ceiling',
  );
  assert.match(
    checker,
    /"dist\/utilities\/lyra-element\.js"/u,
    'check-bundle-size.mjs must require the bare LyraElement initial-route floor budget',
  );
});

// Marginal initial routes over the same five-component shell, measured with code splitting.
for (const [component, measurement, reviewedCeiling] of [
  ['combobox', 63_196, 63_232],
  ['popover', 29_327, 29_376],
  ['select', 52_230, 52_288],
]) {
  test(`${component} retains its reviewed initial-route ceiling`, () => {
    const entry = `dist/components/lr-${component}.js`;
    const ceiling = budgetKilobytesToBytes(initialBudgets.$marginalGzipKb[entry], entry);
    assert.equal(ceiling, reviewedCeiling);
    assert.equal(ceiling, Math.ceil(measurement / 64) * 64,
      'the initial-route ceiling sits at the next 64-byte boundary above its reviewed measurement');
  });
}

// The core form controls (button, select, input) keep dedicated standalone canaries at the next
// 64-byte boundary above their reviewed measurements; growth needs a reviewed measurement change.
for (const [entry, measurement, reviewedCeiling] of [
  ['dist/components/lr-button.js', 56_848, 56_896],
  ['dist/components/lr-select.js', 127_746, 127_808],
  ['dist/components/lr-input.js', 82_349, 82_368],
]) {
  test(`${entry} retains its reviewed gzip measurement and tight core-control canary`, () => {
    const ceiling = budgetKilobytesToBytes(budgets[entry], entry);
    assert.equal(budgets.$reviewedGzipBytes[entry], measurement);
    assert.equal(ceiling, reviewedCeiling);
    assert.equal(ceiling, Math.ceil(measurement / 64) * 64,
      'a core-control ceiling advances only to the next 64-byte boundary');
  });
}
assert.deepEqual(reviewedCeilingKeys, [
  '$componentMaxGzipKb',
  '$componentP95GzipKb',
  'dist/all.js',
  'dist/autoloader-cdn.js',
  'dist/autoloader.js',
  'dist/components/agent-tools/index.js',
  'dist/components/charts/index.js',
  'dist/components/conversation/index.js',
  'dist/components/data/index.js',
  'dist/components/forms/index.js',
  'dist/components/layout/index.js',
  'dist/components/lr-button.js',
  'dist/components/lr-combobox.js',
  'dist/components/lr-flow-canvas.js',
  'dist/components/lr-gauge.js',
  'dist/components/lr-input.js',
  'dist/components/lr-pdf-viewer.js',
  'dist/components/lr-popover.js',
  'dist/components/lr-select.js',
  'dist/components/media/index.js',
  'dist/components/overlays/index.js',
  'dist/components/retrieval/index.js',
  'dist/components/utility/index.js',
  'dist/components/viewers/index.js',
  'dist/hydration.js',
  'dist/localization.js',
  'dist/lyra.js',
  'dist/ssr.js',
  'dist/ssr/all.js',
  'dist/theme/theme.js',
]);
// Both entries reach every component. all.js also re-exports the package root and registers the
// archive and e-book renderers, so the autoloader is not larger; if it is, it carries code of its own
// that nobody reviewed. That no component is missing from it is proved by check:autoloader-manifest.
assert.ok(
  budgets['dist/autoloader.js'] <= budgets['dist/all.js'],
  'the autoloader carries the components of all.js and no more',
);
// The wrapper adds so little that compression noise can make it the smaller one, so its import counts.
assert.match(
  readFileSync(path.join(packageDir, 'src/autoloader-cdn.ts'), 'utf8'),
  /^import \{ start\b[^}]*\} from '\.\/autoloader\.js';$/mu,
  'the CDN startup wrapper includes the complete manual-autoloader graph',
);
assert.ok(
  budgets['dist/ssr/all.js'] >= budgets['dist/all.js'],
  'the complete SSR inventory is a superset of the browser compatibility inventory',
);
for (const entry of [
  'dist/hydration.js',
  'dist/ssr.js',
  'dist/ssr/all.js',
  'dist/autoloader.js',
  'dist/autoloader-cdn.js',
  ...[
    'agent-tools',
    'charts',
    'conversation',
    'data',
    'forms',
    'layout',
    'media',
    'overlays',
    'retrieval',
    'utility',
    'viewers',
  ].map((family) => `dist/components/${family}/index.js`),
]) {
  assert.ok(
    Number.isFinite(budgets[entry]),
    `${entry} needs a hard gzip budget`,
  );
}
assert.doesNotMatch(
  checker,
  /--write-budgets/,
  'the release checker must not offer a rebaseline switch',
);
assert.match(
  checker,
  /validateBundleBudgetPolicy\(budgets\)/u,
  'the live bundle gate must fail closed on stale or over-slack reviewed ceilings',
);
assert.match(
  checker,
  /bundleBudgetSlackFinding\(/u,
  'a source-size reduction must not leave a formerly tight ceiling silently over-slack',
);
assert.match(
  checker,
  /--print-budget-review/u,
  'the exact read-only review proposal must be available for deliberate remeasurement',
);
assert.match(
  checker,
  /Unknown argument/,
  'unknown bundle-checker arguments must fail closed',
);
assert.match(
  checker,
  /bundle-exclusion-claims\.json/,
  'documented lean-entry exclusions need a peer-inclusive metafile gate',
);
assert.match(
  checker,
  /metafile:\s*true/,
  'bundle exclusion claims must inspect a real esbuild dependency graph',
);
assert.match(
  initialEntry,
  /splitting:\s*true/,
  'initial-route budgets must measure a splitting-aware production graph',
);
assert.match(
  initialEntry,
  /dynamic-import/,
  'initial-route traversal must exclude first-open dynamic chunks',
);
assert.match(
  checker,
  /bundle-initial-budgets\.json/,
  'initial marginal budgets must have a dedicated reviewed authority',
);
assert.match(
  checker,
  /measurement\.marginalGzipBytes\}\s+bytes/u,
  'sub-KiB initial-route failures must report their exact byte measurement',
);
assert.match(
  checker,
  /zlib patch releases can\s*\/\/ vary these live counts/,
  'live gzip ceilings must document why they are not exact cross-zlib evidence',
);
assert.match(
  checker,
  /recorded \* 0\.05/,
  'published aggregate gzip claims need a portability-tolerant drift band',
);
const widgetRendererLean =
  exclusions['dist/components/conversation/widget-renderer/widget-renderer.class.js'];
assert.ok(
  widgetRendererLean,
  'the documented lean widget-renderer route needs an inventoried graph claim',
);
assert.ok(
  !widgetRendererLean.forbiddenInputs.includes(
    'components/conversation/widget-renderer/default-registry.js',
  ),
  'default-registry.js is a pure data module the lean route always legitimately bundles, not an exclusion claim',
);
assert.equal(
  widgetRendererLean.forbiddenInputs.length,
  8,
  'the lean route excludes all eight mapped widget-type class modules',
);
const toolParamFormLean =
  exclusions['dist/components/lr-tool-param-form.js'];
assert.ok(
  toolParamFormLean,
  'the granular tool-param-form registration needs an inventoried checkbox exclusion claim',
);
assert.deepEqual(
  toolParamFormLean,
  {
    includedOptionalPeers: [],
    forbiddenInputs: ['components/forms/checkbox/'],
  },
  'the real bundle graph must reject every checkbox module from the granular registration route',
);
const localePickerNonmodalOverlay =
  exclusions['dist/components/lr-locale-picker.js'];
assert.deepEqual(
  localePickerNonmodalOverlay,
  {
    includedOptionalPeers: [],
    forbiddenInputs: [
      'internal/overlay-manager.js',
      'internal/rendered-state.js',
      'internal/scroll-lock.js',
    ],
  },
  'the granular locale-picker route must retain the lean nonmodal overlay graph',
);
const exportButtonNonmodalOverlay =
  exclusions['dist/components/lr-export-button.js'];
assert.deepEqual(
  exportButtonNonmodalOverlay,
  {
    includedOptionalPeers: [],
    forbiddenInputs: [
      'internal/overlay-manager.js',
      'internal/rendered-state.js',
      'internal/scroll-lock.js',
    ],
  },
  'the granular export-button route must retain the lean nonmodal overlay graph',
);

async function probeToolParamFormRegistrationGraph() {
  const registrationsKey = '__lyraTask3ToolParamFormRegistrations';
  const previous = Object.getOwnPropertyDescriptor(globalThis, registrationsKey);
  const registrations = [];
  Object.defineProperty(globalThis, registrationsKey, {
    configurable: true,
    value: registrations,
  });

  const registrationStubs = {
    name: 'registration-stubs',
    setup(build) {
      build.onResolve({ filter: /\/internal\/prefix\.js$/ }, () => ({
        namespace: 'registration-stubs',
        path: 'prefix',
      }));
      build.onResolve(
        { filter: /\/(?:tool-param-form|select|option)\.class\.js$/ },
        (args) => ({
          namespace: 'registration-stubs',
          path: path.basename(args.path),
        }),
      );
      build.onLoad(
        { filter: /.*/, namespace: 'registration-stubs' },
        (args) => {
          if (args.path === 'prefix') {
            return {
              contents:
                `export function defineElement(name, ctor) { ` +
                `globalThis[${JSON.stringify(registrationsKey)}].push([name, ctor.name]); } ` +
                `export const tag = (name) => 'lr-' + name;`,
              loader: 'js',
            };
          }
          const classNames = {
            'option.class.js': 'LyraOption',
            'select.class.js': 'LyraSelect',
            'tool-param-form.class.js': 'LyraToolParamForm',
          };
          const className = classNames[args.path];
          assert.ok(className, `unexpected registration class stub ${args.path}`);
          return {
            contents: `export class ${className} {}`,
            loader: 'js',
          };
        },
      );
    },
  };

  try {
    const result = await esbuild.build({
      absWorkingDir: packageDir,
      bundle: true,
      entryPoints: [
        'src/components/lr-tool-param-form.ts',
      ],
      format: 'esm',
      logLevel: 'silent',
      metafile: true,
      platform: 'node',
      plugins: [registrationStubs],
      // This probe bundles source before dist exists; keep the package's production condition.
      alias: {
        '#lyra-dev-warning': path.join(packageDir, 'src/internal/dev-warning.production.ts'),
        '#lyra-dev-attributes': path.join(packageDir, 'src/internal/dev-mode-attribute-warning.production.ts'),
      },
      write: false,
    });
    assert.equal(result.outputFiles.length, 1);
    await import(
      `data:text/javascript;base64,${Buffer.from(result.outputFiles[0].text).toString('base64')}`
    );
    return {
      inputs: Object.keys(result.metafile.inputs).map((input) =>
        input.replaceAll('\\', '/')
      ),
      registrations,
    };
  } finally {
    if (previous) Object.defineProperty(globalThis, registrationsKey, previous);
    else delete globalThis[registrationsKey];
  }
}

test('granular tool-param-form executes only its declared control registration graph', async () => {
  const toolParamRegistrationProbe = await probeToolParamFormRegistrationGraph();
  assert.equal(
    toolParamRegistrationProbe.registrations.length,
    1,
    'only tool-param-form registers eagerly; schema-gated select/number-input stay lazy',
  );
  assert.deepEqual(
    toolParamRegistrationProbe.registrations,
    [['tool-param-form', 'LyraToolParamForm']],
    'the eager granular module graph must register only tool-param-form while deferring select, option, and number-input via defineLazyChildren',
  );
  for (const input of [
    'src/components/lr-tool-param-form.ts',
    'src/components/lr-option.ts',
    'src/components/lr-select.ts',
    'src/components/lr-number-input.ts',
  ]) {
    assert.ok(
      toolParamRegistrationProbe.inputs.includes(input),
      `the declared lazy registration graph must include ${input}`,
    );
  }
  const eagerClosure = staticValueImportClosure(
    path.join(packageDir, 'src/components/lr-tool-param-form.ts'),
  );
  for (const lazyChild of [
    'src/components/lr-select.ts',
    'src/components/lr-option.ts',
    'src/components/lr-number-input.ts',
  ]) {
    assert.ok(
      !eagerClosure.has(path.join(packageDir, lazyChild)),
      `${lazyChild} must stay out of lr-tool-param-form static value imports`,
    );
  }
  assert.ok(
    toolParamRegistrationProbe.inputs.every(
      (input) => !input.includes('src/components/forms/checkbox/')
    ),
    'the actual registration metafile must exclude the checkbox family',
  );
});

/** Relative modules a source file's static value imports and re-exports reach, transitively. */
function staticValueImportClosure(entry) {
  const reachable = new Set();
  const pending = [entry];
  while (pending.length > 0) {
    const file = pending.pop();
    if (reachable.has(file)) continue;
    reachable.add(file);
    for (const node of parseProgram(file, readFileSync(file, 'utf8')).body) {
      const source = node.source?.value;
      if (typeof source !== 'string' || !source.startsWith('.')) continue;
      const typeOnly = node.importKind === 'type' || node.exportKind === 'type' ||
        (node.specifiers?.length > 0 && node.specifiers.every((specifier) => specifier.importKind === 'type' || specifier.exportKind === 'type'));
      const target = path.resolve(path.dirname(file), source.replace(/\.js$/u, '.ts'));
      if (!typeOnly && existsSync(target)) pending.push(target);
    }
  }
  return reachable;
}

test('lr-message-feedback stays independent of the overlay stack', () => {
  const reachable = staticValueImportClosure(path.join(packageDir, 'src/components/lr-message-feedback.ts'));
  assert.ok(!reachable.has(path.join(packageDir, 'src/internal/overlay-stack.ts')));
});

test('lr-bar-list keeps opt-in tooltips out of its static module graph', () => {
  const reachable = staticValueImportClosure(path.join(packageDir, 'src/components/lr-bar-list.ts'));
  const tooltipModules = [
    'src/components/data/bar-list/bar-list-hints.ts',
    'src/components/lr-tooltip.ts',
    'src/components/overlays/overlay/tooltip.class.ts',
    'src/internal/aria-controls.ts',
    'src/internal/focus-navigation.ts',
    'src/internal/positioner.ts',
  ];
  assert.deepEqual(
    tooltipModules.filter((file) => reachable.has(path.join(packageDir, file))),
    [],
    'the default disclosure route must defer tooltip and positioning code',
  );
});

test('the package root exposes the map export error without loading image capture', () => {
  const reachable = staticValueImportClosure(path.join(packageDir, 'src/lyra.ts'));
  const mapDir = path.join(packageDir, 'src/components/media/map');
  assert.ok(reachable.has(path.join(mapDir, 'map-image-export-error.ts')));
  assert.ok(!reachable.has(path.join(mapDir, 'map-image-export.ts')));
});

test('lr-map keeps every on-demand feature runtime out of its static module graph', () => {
  const mapDir = path.join(packageDir, 'src', 'components', 'media', 'map');
  const internalDir = path.join(packageDir, 'src', 'internal');
  const loaderModules = staticValueImportClosure(path.join(mapDir, 'map-feature-loader.ts'));
  const runtimes = [...loaderModules].flatMap((file) =>
    [...readFileSync(file, 'utf8').matchAll(/import\(['"]\.\/([^'"]+)\.js['"]\)/gu)]
      .map(([, name]) => `${name}.ts`),
  );
  assert.deepEqual(runtimes.sort(), [
    'map-anchor-controller.ts', 'map-controls-lifecycle.ts', 'map-data-layer-runtime.ts', 'map-drawing-controller.ts', 'map-feature-state-routes.ts',
    'map-hash-owner.ts', 'map-image-export-controller.ts', 'map-images.ts', 'map-owned-features.ts', 'map-scene-render-controller.ts', 'map-style-overrides.ts',
  ], 'the shared loaders must import each optional runtime through a literal specifier bundlers can split');
  // Implementation modules only those runtimes need; the class may still import their types.
  const onDemand = [
    ...runtimes, 'map-anchor-options.ts', 'map-drawing.ts', 'map-drawing-gesture.ts', 'map-drawing-pan.ts', 'map-drawing-pointer.ts',
    'map-export-attribution.ts', 'map-external-layer-builder.ts', 'map-feature-state.ts', 'map-hash.ts', 'map-image-admission.ts', 'map-image-export.ts',
    'map-image-metadata.ts', 'map-layer-order.ts', 'map-overlay-admission.ts', 'map-owned-feature-input.ts', 'map-owned-resources.ts',
    'map-source-updates.ts', 'map-style-override-admission.ts', 'map-vector-style-compiler.ts',
    'map-data-layer-model.ts', 'map-label-layer.ts', 'map-vector-style.ts',
  ].map((name) => path.join(mapDir, name));
  const sharedOverlayInternals = ['anchored-overlay-runtime.ts', 'overlay-manager.ts', 'overlay-stack.ts', 'overlay-stack-core.ts', 'positioner-geometry.ts']
    .map((name) => path.join(internalDir, name));
  for (const file of [...onDemand, ...sharedOverlayInternals]) assert.ok(existsSync(file), `${path.relative(packageDir, file)} must exist`);
  const reachable = staticValueImportClosure(path.join(mapDir, 'map.class.ts'));
  assert.ok(reachable.has(path.join(mapDir, 'map-feature-loader.ts')), 'the class must reach its runtimes through the shared loader');
  assert.deepEqual(
    [...onDemand, ...sharedOverlayInternals].filter((file) => reachable.has(file)).map((file) => path.relative(packageDir, file)),
    [],
    'lr-map must load data-layer, drawing, export, URL, resource, image, override, anchor, control and feature-state runtimes on first use',
  );
});

test('lr-map-anchor reaches its map through the seam and leaves placement to the shared lazy anchor runtime', () => {
  const mapDir = path.join(packageDir, 'src', 'components', 'media', 'map');
  const internalDir = path.join(packageDir, 'src', 'internal');
  const reachable = staticValueImportClosure(path.join(mapDir, 'map-anchor.class.ts'));
  assert.ok(reachable.has(path.join(mapDir, 'map-anchor-seam.ts')), 'the element must attach through the shared seam module');
  assert.ok(staticValueImportClosure(path.join(mapDir, 'map.class.ts')).has(path.join(mapDir, 'map-anchor-seam.ts')),
    'lr-map must expose its child-anchor registry through the same seam');
  const lazy = [
    ...['map.class.ts', 'map-feature-loader.ts', 'map-anchor-controller.ts', 'map-anchor-options.ts'].map((name) => path.join(mapDir, name)),
    ...['anchored-overlay-runtime.ts', 'focus-navigation.ts', 'nonmodal-overlay-manager.ts', 'overlay-manager.ts', 'overlay-stack.ts', 'overlay-stack-core.ts',
      'positioner.ts', 'positioner-geometry.ts'].map((name) => path.join(internalDir, name)),
  ];
  for (const file of lazy) assert.ok(existsSync(file), `${path.relative(packageDir, file)} must exist`);
  assert.deepEqual(
    lazy.filter((file) => reachable.has(file)).map((file) => path.relative(packageDir, file)),
    [],
    'lr-map-anchor must not statically import the map, its anchor runtime or the overlay and positioner internals',
  );
});

test('badges and chips with a text preview leave out the overlay code that moves, traps and returns the focus', () => {
  const internalDir = path.join(packageDir, 'src', 'internal');
  const focusCode = ['overlay-stack.ts', 'deferred-focus-return.ts'].map((name) => path.join(internalDir, name));
  for (const file of focusCode) assert.ok(existsSync(file), `${path.relative(packageDir, file)} must exist`);
  for (const entry of ['retrieval/citation-badge/citation-badge', 'retrieval/entity-chip/entity-chip',
    'agent-tools/tool-call-chip/tool-call-chip', 'layout/app-rail/app-rail-item']) {
    const reachable = staticValueImportClosure(path.join(packageDir, 'src', 'components', `${entry}.class.ts`));
    assert.ok(reachable.has(path.join(internalDir, 'overlay-stack-core.ts')), `${entry} must join the shared overlay stack`);
    assert.deepEqual(focusCode.filter((file) => reachable.has(file)), [], `${entry} must open its preview with activatePassiveOverlay()`);
  }
});

test('shared accessibility utilities keep composed focus traversal out of their static graph', () => {
  const internalDir = path.join(packageDir, 'src', 'internal');
  const focusNavigation = path.join(internalDir, 'focus-navigation.ts');
  const utilities = staticValueImportClosure(path.join(internalDir, 'a11y.ts'));
  assert.ok(!utilities.has(focusNavigation), 'IDs, hidden styles and host names must not import focus traversal');
});

test('lr-map admits a scene synchronously without loading the scene session used by peers', () => {
  const entry = path.join(packageDir, 'src/components/media/map/map.class.ts');
  const reachable = staticValueImportClosure(entry);
  assert.ok(reachable.has(path.join(packageDir, 'src/components/media/map/map-scene-admission.ts')));
  assert.ok(!reachable.has(path.join(packageDir, 'src/internal/fixtures/map-scene-session.ts')));
  assert.ok(!reachable.has(path.join(packageDir, 'src/internal/fixtures/map-camera-follow-scene.ts')),
    'the map uses accepted ground targets without the visual follow adapter');
  const camera = staticValueImportClosure(path.join(packageDir, 'src/internal/map-camera-session-controller.ts'));
  assert.ok(!camera.has(path.join(packageDir, 'src/internal/fixtures/map-scene-session.ts')),
    'ground camera follow reads accepted geography without loading the frame facade');
});

test('bare LyraElement keeps deferred context, hydration, cross-document style, and opt-in modality modules out of its static graph', () => {
  const internalDir = path.join(packageDir, 'src', 'internal');
  const reachable = staticValueImportClosure(path.join(packageDir, 'src/utilities/lyra-element.ts'));
  const deferredOrOptIn = [
    'inherited-context-observer.ts',
    'inherited-attribute-hub.ts',
    'lyra-element-hydration.ts',
    'lyra-cross-document-styles.ts',
    'focus-modality.ts',
    'server-control-edits.ts',
  ].map((name) => path.join(internalDir, name));
  for (const file of deferredOrOptIn) {
    assert.ok(existsSync(file), `${path.relative(packageDir, file)} must exist`);
  }
  assert.deepEqual(
    deferredOrOptIn.filter((file) => reachable.has(file)).map((file) => path.relative(packageDir, file)),
    [],
    'bare LyraElement must defer inherited-context, hydration, cross-document style, focus-modality, and server-control modules',
  );
});

test('server-control edits load on demand for every component', () => {
  const internalDir = path.join(packageDir, 'src', 'internal');
  const edits = path.join(internalDir, 'server-control-edits.ts');
  assert.ok(existsSync(edits));
  const everyComponent = staticValueImportClosure(path.join(packageDir, 'src/all.ts'));
  assert.ok(everyComponent.has(path.join(internalDir, 'server-control-gate.ts')));
  assert.ok(!everyComponent.has(edits), 'client-only pages must not load the edit support');
  assert.ok(!staticValueImportClosure(path.join(internalDir, 'lyra-element-hydration.ts')).has(edits),
    'components without native fields must not pay for the edit support while hydrating');
});

test('lr-button keeps server-control edits and focus-navigation actionability out of its static module graph', () => {
  const internalDir = path.join(packageDir, 'src', 'internal');
  const reachable = staticValueImportClosure(path.join(packageDir, 'src/components/lr-button.ts'));
  const excluded = [
    'server-control-edits.ts',
    'focus-navigation.ts',
    'actionable-element.ts',
    'inherited-context-observer.ts',
    'inherited-attribute-hub.ts',
    'lyra-element-hydration.ts',
    'lyra-cross-document-styles.ts',
    'focus-modality.ts',
  ].map((name) => path.join(internalDir, name));
  for (const file of excluded) {
    assert.ok(existsSync(file), `${path.relative(packageDir, file)} must exist`);
  }
  assert.deepEqual(
    excluded.filter((file) => reachable.has(file)).map((file) => path.relative(packageDir, file)),
    [],
    'lr-button must not statically pull server-control edits, focus traversal, or deferred base-layer modules',
  );
});

test('single-caller lazy internal chunks stay decoupled so esbuild --splitting does not fracture static entries', () => {
  const internalDir = path.join(packageDir, 'src', 'internal');
  const zeroImportChunks = [
    'document-tokens-fallback.ts',
    'external-label-association.ts',
    'server-control-edits.ts',
    'lyra-element-hydration.ts',
  ];
  for (const name of zeroImportChunks) {
    const file = path.join(internalDir, name);
    const deps = [...staticValueImportClosure(file)]
      .filter((dep) => dep !== file)
      .map((dep) => path.relative(packageDir, dep));
    assert.deepEqual(
      deps,
      [],
      `${name} must receive shared static helpers from its single caller rather than slicing shared chunks`,
    );
  }
  const observerFile = path.join(internalDir, 'inherited-context-observer.ts');
  const observerDeps = [...staticValueImportClosure(observerFile)]
    .filter((dep) => dep !== observerFile)
    .map((dep) => path.relative(packageDir, dep));
  assert.deepEqual(
    observerDeps,
    ['src/internal/inherited-attribute-hub.ts'],
    'inherited-context-observer must only statically import inherited-attribute-hub.ts',
  );
  const positionerFile = path.join(internalDir, 'positioner.ts');
  const positionerDeps = staticValueImportClosure(positionerFile);
  assert.ok(
    !positionerDeps.has(path.join(internalDir, 'converters.ts')),
    'positioner.ts must not pull converters.ts into a shared chunk',
  );
  const topLayerStyles = readFileSync(path.join(internalDir, 'top-layer.styles.ts'), 'utf8');
  assert.doesNotMatch(
    topLayerStyles,
    /from\s+['"]lit['"]/u,
    'top-layer.styles.ts must export plain CSS text so positioner.ts does not split lit out of entries',
  );
});
