// Self-test for the attribute-polarity half of the migration-coverage gate.
//
// This exists because that gate was found to be structurally incapable of failing. It iterated
// `upstream-tags.json#attributeRenames`, which held ten entries: nine identity mappings
// (`from === to`, which `generate-component-inventory.mjs` already filters out downstream) and one
// case normalization with no polarity on either side. Zero polarity-bearing pairs ever reached
// `hasInvertedPolarity`, so the check reported success while being unable to reject anything.
//
// A green gate that cannot fail is worse than an absent one: it is counted as coverage. These
// cases pin the behaviour from both directions -- an inversion must be caught, and a clean mapping
// must stay silent -- so the gate cannot quietly regress into vacuity again.
//
// Run: node scripts/check-migration-coverage.test.mjs

import assert from 'node:assert/strict';
import {
  analyzeGlobalsSurface,
  analyzeMigrationCoverage,
  analyzeMirroredDeprecations,
  formatMigrationCoverageSummary,
  hasInvertedPolarity,
  invertedName,
  isPolarityCheckable,
} from './check-migration-coverage.mjs';

// --- unit level -------------------------------------------------------------------------------

assert.equal(hasInvertedPolarity('light-dismiss', 'no-light-dismiss'), true);
assert.equal(hasInvertedPolarity('with-legend', 'without-legend'), true);
assert.equal(hasInvertedPolarity('show-header', 'hide-header'), true);
assert.equal(hasInvertedPolarity('suppress-download', 'without-download'), false);
assert.equal(hasInvertedPolarity('suppress-download', 'with-download'), true);
assert.equal(hasInvertedPolarity('without-legend', 'without-legend'), false);
assert.equal(hasInvertedPolarity('size', 'scale'), false, 'two polarity-neutral names never invert');

assert.equal(invertedName('without-legend'), 'with-legend');
assert.equal(invertedName('with-legend'), 'without-legend');
assert.equal(invertedName('hide-header'), 'show-header');
assert.equal(invertedName('disable-x'), 'enable-x');
assert.equal(invertedName('suppress-download'), 'with-download');
assert.equal(invertedName('size'), null, 'a polarity-neutral name has no inverted twin');

// The regression that made the gate vacuous: identity entries and polarity-neutral renames are
// exactly what the fixture was full of, and neither can produce a verdict.
assert.equal(isPolarityCheckable({ from: 'with-clear', to: 'with-clear' }), false);
assert.equal(isPolarityCheckable({ from: 'submenuOpen', to: 'submenu-open' }), false);
assert.equal(isPolarityCheckable({ from: 'with-legend', to: 'without-legend' }), true);

// --- integration level ------------------------------------------------------------------------

/** Minimal synthetic inputs. Unrelated structural errors are expected and filtered out below. */
function inputs({ upstreamAttributes, lyraAttributes, rewrites = [] }) {
  return {
    inventory: {
      schemaVersion: 1,
      upstreams: {
        webawesome: {
          version: '3.11.0',
          commit: 'test',
          components: [
            {
              tag: 'wa-fixture',
              surface: { attributes: upstreamAttributes.map((name) => ({ name, property: name })) },
            },
          ],
        },
        shoelace: { version: '2.20.1', commit: 'test', components: [] },
      },
      mappings: [
        {
          upstreamTag: 'wa-fixture',
          targetTag: 'lr-fixture',
          classification: 'rewritten',
          rewrites: { attributes: rewrites },
        },
      ],
    },
    upstreamTags: {
      webawesome: { version: '3.11.0', commit: 'test', free: ['wa-fixture'], pro: [] },
      shoelace: { version: '2.20.1', commit: 'test', tags: [] },
      attributeRenames: [],
    },
    lyraManifest: {
      schemaVersion: '2.1.0',
      modules: [
        {
          kind: 'javascript-module',
          path: 'fixture.js',
          declarations: [
            {
              kind: 'class',
              name: 'LyraFixture',
              customElement: true,
              tagName: 'lr-fixture',
              attributes: lyraAttributes.map((name) => ({ name })),
            },
          ],
        },
      ],
    },
    readme: '| `<lr-fixture>` | `wa-fixture` | fixture |',
  };
}

// Matches only an INVERSION VERDICT on one examined pair -- never the separate, additive
// zero-examined-pairs error (case 6 below), which is a distinct failure mode with its own
// assertion and must not be swallowed by this filter.
const polarityErrors = (result) =>
  result.errors.filter((error) => /inverts attribute polarity|declare the inverted/.test(error));

// 1. An explicit rewrite that flips polarity is caught.
{
  const result = analyzeMigrationCoverage(
    inputs({
      upstreamAttributes: ['with-legend'],
      lyraAttributes: ['without-legend'],
      rewrites: [{ from: 'with-legend', to: 'without-legend' }],
    }),
  );
  const found = polarityErrors(result);
  assert.ok(
    found.some((error) => error.includes('with-legend') && error.includes('without-legend')),
    `an explicitly inverted rewrite must be reported, got: ${JSON.stringify(found)}`,
  );
}

// 2. An UNDECLARED inversion is caught: upstream declares `without-legend`, no rewrite claims a
//    rename, and the Lyra tag ships only the opposite-polarity `with-legend`. The codemod would
//    emit `without-legend`, which matches nothing, so the consumer silently gets the default.
{
  const result = analyzeMigrationCoverage(
    inputs({ upstreamAttributes: ['without-legend'], lyraAttributes: ['with-legend'] }),
  );
  const found = polarityErrors(result);
  assert.ok(
    found.some((error) => error.includes('without-legend') && error.includes('with-legend')),
    `an undeclared inversion must be reported, got: ${JSON.stringify(found)}`,
  );
}

// 3. Negative control: the same polarity-bearing attribute on both sides is clean.
{
  const result = analyzeMigrationCoverage(
    inputs({ upstreamAttributes: ['without-legend'], lyraAttributes: ['without-legend'] }),
  );
  assert.deepEqual(
    polarityErrors(result),
    [],
    'a preserved polarity must not be reported as an inversion',
  );
}

// 4. Negative control: a polarity-neutral attribute never produces a polarity verdict either way.
{
  const result = analyzeMigrationCoverage(
    inputs({ upstreamAttributes: ['size'], lyraAttributes: ['scale'] }),
  );
  assert.deepEqual(polarityErrors(result), [], 'polarity-neutral names produce no polarity verdict');
}

// 5. The examined-pair count is surfaced on the summary, not silently discarded: a run that
//    actually examines pairs reports how many, so `formatMigrationCoverageSummary` -- and any
//    future reader of `result.summary` -- can see the gate did real work rather than trusting a
//    bare pass/fail.
{
  const result = analyzeMigrationCoverage(
    inputs({ upstreamAttributes: ['with-legend'], lyraAttributes: ['with-legend'] }),
  );
  assert.equal(
    result.summary.polarityCheckable,
    1,
    'the one polarity-bearing pair examined above must be counted in the summary',
  );
  assert.match(
    formatMigrationCoverageSummary(result.summary, inputs({ upstreamAttributes: [], lyraAttributes: [] }).upstreamTags),
    /1 polarity-checkable pair/i,
    'the printed summary line must surface the examined-pair count',
  );
}

// 6. The exact regression this check exists to prevent: the polarity loops examine ZERO pairs (no
//    upstream attributes, no attributeRenames fixture entries) -- the gate must fail closed rather
//    than report success while checking nothing, the same way it silently did before this fix.
{
  const result = analyzeMigrationCoverage(
    inputs({ upstreamAttributes: [], lyraAttributes: [] }),
  );
  assert.equal(result.summary.polarityCheckable, 0);
  assert.ok(
    result.errors.some((error) => /polarity/i.test(error) && /zero|no pairs|0 pairs/i.test(error)),
    `a zero-examined-pair run must fail closed with a polarity-specific error, got: ${JSON.stringify(result.errors)}`,
  );
}

// --- profile globals against the public surface -------------------------------------------------

{
  const surface = {
    exports: { './translations/pseudo/en-XA.js': './x.js', './kept.js': './kept.js' },
    packages: { '@aceshooting/lyra-translations': { './*.js': './dist/*.js' }, '@aceshooting/lyra-ide': { './data.json': './data.json' } },
    rootBarrel: "export type { NewStatus } from './status.js';",
    barrels: { './components/viewers': "export * from '../lr-new-viewer.js';\nexport class NewViewer {}" },
    stringKeys: new Set(['newLabel']),
  };
  const entries = [
    { kind: 'module', from: '@aceshooting/lyra-ui/translations/', to: '@aceshooting/lyra-translations/', prefix: true, except: ['@aceshooting/lyra-ui/translations/pseudo/'] },
    { kind: 'module', from: '@aceshooting/lyra-ui/data.json', to: '@aceshooting/lyra-ide/data.json' },
    { kind: 'export', module: '.', from: 'OldStatus', to: 'NewStatus' },
    { kind: 'export', module: './components/viewers', from: 'OldViewer', to: 'NewViewer' },
    { kind: 'locale-key', from: 'oldLabel', to: 'newLabel' },
  ];
  const ledger = (list) => ({ profiles: [{ origin: 'lyra-v26', globals: list }] });
  assert.deepEqual(analyzeGlobalsSurface(ledger(entries), surface), [], 'a consistent set passes');
  const finding = (patch, pattern) => {
    const messages = analyzeGlobalsSurface(ledger(entries.map((entry) => ({ ...entry, ...patch(entry) }))), surface);
    assert.ok(messages.some((message) => pattern.test(message)), `${pattern}: ${messages.join('; ')}`);
  };
  const only = (kind, change) => (entry) => (entry.kind === kind ? change : {});
  finding(only('module', { from: '@aceshooting/lyra-ui/kept.js', prefix: undefined, except: undefined }), /is still exported by @aceshooting\/lyra-ui/);
  assert.deepEqual(
    analyzeGlobalsSurface(ledger([entries[1]]), { ...surface, exports: { './data.json': null, './*': './*' } }),
    [],
    'a null target blocks the old subpath',
  );
  finding(only('module', { to: '@aceshooting/lyra-ide/missing.json', prefix: undefined, except: undefined }), /does not export \.\/missing\.json/);
  finding((entry) => (entry.kind === 'module' && !entry.prefix ? { to: '@aceshooting/lyra-nope/data.json' } : {}), /is not a workspace package/);
  const listed = (exportsMap) => analyzeGlobalsSurface(ledger([entries[0]]),
    { ...surface, packages: { '@aceshooting/lyra-translations': exportsMap } });
  assert.deepEqual(listed({ './fr.js': './dist/fr.js' }), [], 'explicitly listed paths satisfy a prefix move');
  for (const exportsMap of [{}, { '.': './index.js' }, { './fr.js': null }]) {
    assert.match(listed(exportsMap).join('; '), /lyra-translations exports nothing under \.\/$/);
  }
  finding((entry) => (entry.except ? { except: ['@aceshooting/lyra-ui/translations/ghost/'] } : {}), /excepted prefix .* is not exported/);
  finding(only('export', { from: 'NewStatus' }), /is still exported by the package root/);
  finding(only('export', { to: 'MissingStatus' }), /MissingStatus is not exported by the package root/);
  const barrel = (change) => (entry) => (entry.module === './components/viewers' ? change : {});
  finding(barrel({ from: 'NewViewer' }), /NewViewer is still exported by \.\/components\/viewers/);
  finding(barrel({ to: 'MissingViewer' }), /MissingViewer is not exported by \.\/components\/viewers/);
  finding(barrel({ module: './components/ghost' }), /\.\/components\/ghost is not an exported barrel/);
  finding(only('locale-key', { from: 'newLabel' }), /the key still exists/);
  finding(only('locale-key', { to: 'missingLabel' }), /missingLabel is not a default string key/);
  const relaxed = [{ kind: 'locale-key', from: 'newLabel', to: 'newLabel2', tag: 'lr-x' }, { kind: 'locale-key', from: 'goneLabel' }];
  assert.deepEqual(analyzeGlobalsSurface(ledger(relaxed), { ...surface, stringKeys: new Set(['newLabel', 'newLabel2']) }), [],
    'a tag-scoped key may stay for other components, and a removed key may name no replacement');

  const members = (kind, baseElementSource) =>
    analyzeGlobalsSurface(ledger([{ kind, module: '.', from: 'oldLoad' }]), { ...surface, baseElementSource }).join('; ');
  const declared = [
    'export class LyraElement extends LitElement { protected oldLoad(): void {} }',
    'export abstract class LyraElement { protected get oldLoad(): string { return ""; } }',
    'class LyraElement { protected oldLoad = 1; }',
  ];
  const absent = [
    'export class LyraElement { /* Previously used oldLoad() */ protected load(): void {} }',
    'export class LyraElement { protected load(): void { this.oldLoad(); } }',
    'export class LyraElement { private oldLoad(): void {} }',
    'class Other { protected oldLoad(): void {} }\nexport class LyraElement {}',
  ];
  for (const source of declared) {
    assert.equal(members('deprecated-member', source), '', source);
    assert.match(members('retired-member', source), /still present on LyraElement/, source);
  }
  for (const source of absent) {
    assert.match(members('deprecated-member', source), /no longer present on LyraElement/, source);
    assert.equal(members('retired-member', source), '', source);
  }
  for (const source of [undefined, '', 'export class Other { protected oldLoad(): void {} }']) {
    assert.notEqual(members('deprecated-member', source), '', 'a source without the class is no evidence');
    assert.notEqual(members('retired-member', source), '', 'a source without the class is no evidence');
  }
}

console.log('migration-coverage tests passed.');

// --- deprecated names that are current upstream names -------------------------------------------

{
  const inventory = {
    upstreams: { webawesome: { components: [{ tag: 'wa-pager', surface: { properties: [{ name: 'hideSinglePage' }] } }] } },
    mappings: [{ upstreamTag: 'wa-pager', targetTag: 'lr-pager', classification: 'exact', rewrites: {} }],
    components: [{
      tag: 'lr-pager',
      maturity: { deprecations: [{ kind: 'property', name: 'hideSinglePage' }, { kind: 'property', name: 'ownName' }] },
    }],
  };
  const errors = analyzeMirroredDeprecations(inventory);
  assert.equal(errors.length, 1);
  assert.match(errors[0], /^lr-pager property hideSinglePage is a current wa-pager name/);
  assert.deepEqual(analyzeMirroredDeprecations(inventory, ['lr-pager property hideSinglePage']), []);
  assert.match(
    analyzeMirroredDeprecations(inventory, ['lr-pager property hideSinglePage', 'lr-pager property gone'])[0],
    /"lr-pager property gone" no longer matches/,
  );
}

{
  const inventory = {
    upstreams: { webawesome: { components: [{ tag: 'wa-pager', surface: {
      attributes: [{ name: 'hide-single-page' }],
    } }] } },
    mappings: [{ upstreamTag: 'wa-pager', targetTag: 'lr-pager', classification: 'exact', rewrites: {} }],
    components: [{
      tag: 'lr-pager',
      maturity: { deprecations: [{ kind: 'property', name: 'hideOnlyPage', attribute: 'hide-single-page' }] },
    }],
  };
  const errors = analyzeMirroredDeprecations(inventory);
  assert.equal(errors.length, 1);
  assert.match(errors[0], /^lr-pager attribute hide-single-page is a current wa-pager name/);
  assert.deepEqual(analyzeMirroredDeprecations(inventory, ['lr-pager attribute hide-single-page']), []);
  delete inventory.components[0].maturity.deprecations[0].attribute;
  assert.deepEqual(analyzeMirroredDeprecations(inventory), [],
    'deprecating a Lyra-only property while preserving its upstream attribute is allowed');
}
