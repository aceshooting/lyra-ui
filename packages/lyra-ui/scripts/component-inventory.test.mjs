import assert from 'node:assert/strict';
import test from 'node:test';
import {
  compareAccessibilityProfiles,
  emptyRewrites,
  normalizeManifest,
  validateInventory,
  validateLocalMigrations,
  validatePinnedManifests,
} from './component-inventory.mjs';
import {
  accessibilityProfileCatalog,
  expandLyraInventoryManifest,
} from './generate-component-inventory.mjs';
import { readJson } from './component-inventory/cases/manifest-fixtures.mjs';

import './component-inventory/cases/callable-surfaces.mjs';
import './component-inventory/cases/accessibility.mjs';
import './component-inventory/cases/manifest-projections.mjs';
import './component-inventory/cases/peer-capabilities.mjs';
import './component-inventory/cases/member-contracts.mjs';
import './component-inventory/cases/manual-reviews.mjs';
import './component-inventory/cases/manifest-normalization.mjs';
import './component-inventory/cases/surface-comparison.mjs';
import './component-inventory/cases/event-parity.mjs';
import './component-inventory/cases/method-parity.mjs';
import './component-inventory/cases/mapping-normalizations.mjs';
import './component-inventory/cases/editor-contracts.mjs';

test('checked-in inventory covers every pinned tag and every Lyra declaration', () => {
  const inventory = readJson('scripts', 'fixtures', 'component-inventory.json');
  const upstreamTags = readJson('scripts', 'fixtures', 'upstream-tags.json');
  const manifest = expandLyraInventoryManifest(
    readJson('custom-elements.json')
  );
  const findings = validateInventory(inventory, {
    upstreamTags,
    lyraManifest: manifest,
  });

  assert.deepEqual(findings, []);
  const declaredTags = manifest.modules
    .flatMap((module) => module.declarations ?? [])
    .filter((declaration) => declaration.customElement && declaration.tagName);
  assert.equal(inventory.components.length, declaredTags.length);
  assert.equal(inventory.upstreams.webawesome.components.length, 99);
  assert.equal(inventory.upstreams.shoelace.components.length, 58);
  assert.equal(inventory.mappings.length, 157);
  assert.deepEqual(
    inventory.accessibilityProfiles,
    accessibilityProfileCatalog()
  );

  for (const mapping of inventory.mappings) {
    assert.match(
      mapping.classification,
      /^(exact|rewritten|warning-required|conceptual-only|unsupported)$/
    );
    if (mapping.classification === 'exact')
      assert.equal(mapping.rationale, null);
    else
      assert.ok(
        mapping.rationale?.trim(),
        `${mapping.upstreamTag} must explain its non-exact classification`
      );
    assert.equal(mapping.parity.accessibility.reviewStatus, 'complete');
    assert.match(mapping.parity.accessibility.rationale, /\S/);
    assert.ok(
      inventory.accessibilityProfiles[
        mapping.parity.accessibility.upstreamProfile
      ]
    );
    assert.ok(
      inventory.accessibilityProfiles[
        mapping.parity.accessibility.targetProfile
      ]
    );
    assert.deepEqual(
      mapping.parity.accessibility.comparison,
      compareAccessibilityProfiles(
        inventory.accessibilityProfiles,
        mapping.parity.accessibility.upstreamProfile,
        mapping.parity.accessibility.targetProfile
      ),
      `${mapping.upstreamTag} must store a current accessibility comparison`
    );
  }
  // `sl-include`/`wa-include` keep their warning permanently: Lyra sanitizes the fetched document,
  // never grants `allow-scripts`, and defaults `mode` to `same-origin` rather than `cors`. Those are
  // deliberate refusals to migrate a use that would lose a security guarantee, not unfinished work.
  for (const tag of ['sl-include', 'wa-include']) {
    assert.equal(
      inventory.mappings.find(({ upstreamTag }) => upstreamTag === tag)
        ?.classification,
      'warning-required',
      `${tag} must keep its explicit security warning`
    );
  }
  // The button/breadcrumb-item pair used to sit alongside them, because Lyra exposed `rel` as a
  // read-only `target`-derived getter and so silently dropped an authored `nofollow`/`me`/`license`.
  // 9.0.0 made `rel` settable while keeping the guarantee non-negotiable -- author tokens are merged,
  // `opener` is always stripped, and `noopener noreferrer` is force-added whenever `target` is set --
  // so there is no longer a difference to warn about. The security floor is asserted directly on the
  // components (button.test.ts, breadcrumb-item.test.ts); what is pinned here is that the mapping
  // stopped needing a warning, since the whole point was unblocking the codemod for the library's
  // most-used tag.
  for (const tag of [
    'sl-breadcrumb-item',
    'wa-breadcrumb-item',
    'sl-button',
    'wa-button',
  ]) {
    const classification = inventory.mappings.find(
      ({ upstreamTag }) => upstreamTag === tag
    )?.classification;
    assert.ok(
      classification === 'exact' || classification === 'rewritten',
      `${tag} must migrate mechanically now that rel is settable-but-guarded (got ${classification})`
    );
  }
});

test('inventory accessibility validation fails closed on missing reviews, unknown behavior, and stale comparison', () => {
  const inventory = structuredClone(
    readJson('scripts', 'fixtures', 'component-inventory.json')
  );
  const upstreamTags = readJson('scripts', 'fixtures', 'upstream-tags.json');
  const manifest = expandLyraInventoryManifest(
    readJson('custom-elements.json')
  );
  const [missingReview, unknownBehavior, staleComparison, automaticGap] =
    inventory.mappings;

  delete missingReview.parity.accessibility;
  inventory.accessibilityProfiles[
    unknownBehavior.parity.accessibility.targetProfile
  ].keyboard.push('invented-key-contract');
  staleComparison.parity.accessibility.comparison.status = 'target-additive';
  automaticGap.parity.accessibility.targetProfile = 'no-tag-owned-behavior';
  automaticGap.parity.accessibility.comparison = compareAccessibilityProfiles(
    inventory.accessibilityProfiles,
    automaticGap.parity.accessibility.upstreamProfile,
    automaticGap.parity.accessibility.targetProfile
  );

  const findings = validateInventory(inventory, {
    upstreamTags,
    lyraManifest: manifest,
  });
  assert.ok(
    findings.some((finding) =>
      finding.includes('missing accessibility parity review')
    )
  );
  assert.ok(
    findings.some((finding) =>
      finding.includes('unknown keyboard behavior invented-key-contract')
    )
  );
  assert.ok(
    findings.some((finding) =>
      finding.includes('stored accessibility comparison is stale')
    )
  );
  assert.ok(
    findings.some((finding) =>
      finding.includes('automatic mapping has missing accessibility behavior')
    )
  );
});

test('inventory validation fails closed on fictional, dangling, default, polarity, and review drift', () => {
  const inventory = structuredClone(
    readJson('scripts', 'fixtures', 'component-inventory.json')
  );
  const upstreamTags = readJson('scripts', 'fixtures', 'upstream-tags.json');
  const manifest = readJson('custom-elements.json');

  inventory.mappings.push({
    upstream: 'webawesome',
    upstreamTag: 'wa-fictional',
    upstreamTier: 'free',
    targetTag: 'lr-fictional',
    classification: 'exact',
    rationale: null,
    decisionSource: 'derived',
    rewrites: emptyRewrites(),
    drift: [],
  });
  inventory.mappings[0].targetTag = 'lr-fictional';
  inventory.mappings[0].classification = 'rewritten';
  inventory.mappings[0].rationale = 'Synthetic dangling-target regression.';
  inventory.mappings[0].rewrites.attributes = [
    { from: 'with-label', to: 'no-label', guess: true },
  ];
  inventory.mappings[0].rewrites.defaults.push({
    memberKind: 'attribute',
    member: 'placement',
    action: 'insert-if-absent',
  });
  const exactMapping = inventory.mappings.find(
    (mapping) => mapping.classification === 'exact'
  );
  assert.ok(exactMapping, 'fixture must contain an exact mapping');
  exactMapping.rewrites.events.push({
    from: 'sl-synthetic',
    to: 'lr-synthetic',
  });

  const componentWithDefault = inventory.components.find((component) =>
    component.surface.attributes.some((attribute) => attribute.hasDefault)
  );
  assert.ok(componentWithDefault, 'fixture must contain a defaulted attribute');
  const defaultedAttribute = componentWithDefault.surface.attributes.find(
    (attribute) => attribute.hasDefault
  );
  defaultedAttribute.default = '__drifted__';

  const reviewedUpstream = inventory.upstreams.webawesome.components.find(
    (component) => component.review.status === 'complete'
  );
  assert.ok(
    reviewedUpstream,
    'fixture must contain a reviewed upstream surface'
  );
  reviewedUpstream.review = {
    status: 'tag-only',
    source: 'synthetic-test',
    unreviewedSections: ['methods'],
  };
  inventory.localMigrations = [{
    origin: 'lyra-v6', tag: 'lr-tooltip', unexpected: true,
    defaults: [{ memberKind: 'attribute', member: 'without-arrow', action: 'insert-if-absent', value: false }],
  }];

  const findings = validateInventory(inventory, {
    upstreamTags,
    lyraManifest: manifest,
    strict: true,
  });
  assert.ok(
    findings.some((finding) => finding.includes('fictional upstream mapping'))
  );
  assert.ok(findings.some((finding) => finding.includes('dangling target')));
  assert.ok(findings.some((finding) => finding.includes('inverts polarity')));
  assert.ok(
    findings.some((finding) =>
      finding.includes('invalid rewrites.attributes rule')
    )
  );
  assert.ok(
    findings.some((finding) =>
      finding.includes('invalid rewrites.defaults rule')
    )
  );
  assert.ok(
    findings.some((finding) =>
      finding.includes('exact mappings cannot declare rewrite rules')
    )
  );
  assert.ok(
    findings.some((finding) =>
      finding.includes('normalized public surface drifted')
    )
  );
  assert.ok(
    findings.some((finding) =>
      finding.includes('public surface review is incomplete')
    )
  );
  assert.ok(
    findings.some((finding) => finding.includes('unknown origin lyra-v6'))
  );
  assert.ok(
    findings.some((finding) =>
      finding.includes(
        'false boolean insertion requires explicit converter evidence'
      )
    )
  );
  assert.ok(
    findings.some((finding) => finding.includes('unknown key(s) unexpected'))
  );
});

test('local migration profiles reject duplicate, dangling, and non-insertion contracts', () => {
  const inventory = structuredClone(
    readJson('scripts', 'fixtures', 'component-inventory.json')
  );
  const invalidProfile = {
    origin: 'lyra-v7', tag: 'lr-missing',
    defaults: [{ memberKind: 'property', member: 'distance', action: 'replace-value', value: 6 }],
  };
  inventory.localMigrations = [invalidProfile, structuredClone(invalidProfile)];
  const findings = validateLocalMigrations(inventory);
  assert.ok(
    findings.some((finding) => finding.includes('duplicate local migration'))
  );
  assert.ok(
    findings.some((finding) => finding.includes('target tag is not registered'))
  );
  assert.ok(
    findings.some((finding) => finding.includes('only insert-if-absent'))
  );
  assert.ok(
    findings.some((finding) => finding.includes('only attribute members'))
  );
});

test('release completeness mode exposes staged reviews and unsupported mappings after maturity review', () => {
  const inventory = structuredClone(
    readJson('scripts', 'fixtures', 'component-inventory.json')
  );
  const upstreamTags = readJson('scripts', 'fixtures', 'upstream-tags.json');
  const manifest = readJson('custom-elements.json');
  const stagedReview = inventory.upstreams.webawesome.components.find(
    (component) => component.review.status === 'complete'
  );
  assert.ok(
    stagedReview,
    'fixture must contain a complete upstream review to stage synthetically'
  );
  stagedReview.review = {
    status: 'tag-only',
    source: 'synthetic-test',
    unreviewedSections: ['methods'],
  };
  const blockedMapping = inventory.mappings.find(
    (mapping) => mapping.upstreamTag === stagedReview.tag
  );
  assert.ok(
    blockedMapping,
    'the synthetically staged review must have a mapping'
  );
  blockedMapping.classification = 'unsupported';
  blockedMapping.rationale = 'Synthetic release-blocker regression.';
  const findings = validateInventory(inventory, {
    upstreamTags,
    lyraManifest: manifest,
    strict: true,
  });

  assert.ok(
    !findings.some((finding) =>
      finding.includes('maturity remains unclassified')
    )
  );
  assert.ok(
    inventory.components.every((component) =>
      /^(stable|experimental)$/.test(component.maturity.status)
    )
  );
  assert.ok(
    findings.some((finding) =>
      finding.includes('public surface review is incomplete')
    )
  );
  assert.ok(
    findings.some((finding) =>
      finding.includes('unsupported release blocker remains')
    )
  );
});

test('release completeness mode exempts a deliberately unmirrored tag only while its noCounterpart reason stands', () => {
  const inventory = readJson('scripts', 'fixtures', 'component-inventory.json');
  const upstreamTags = structuredClone(readJson('scripts', 'fixtures', 'upstream-tags.json'));
  const manifest = readJson('custom-elements.json');
  const tag = 'wa-rich-text-editor';
  const blockers = () =>
    validateInventory(inventory, { upstreamTags, lyraManifest: manifest, strict: true })
      .filter((finding) => finding.startsWith(`${tag}:`));

  assert.ok(upstreamTags.webawesome.pro.includes(tag));
  const mapping = inventory.mappings.find((entry) => entry.upstreamTag === tag);
  assert.equal(mapping?.classification, 'unsupported');
  assert.equal(mapping?.targetTag, null);
  assert.equal(mapping?.rationale, upstreamTags.noCounterpart[tag]);
  assert.deepEqual(blockers(), []);

  upstreamTags.noCounterpart[tag] = '   ';
  const findings = blockers();
  assert.ok(findings.some((finding) => finding.includes('public surface review is incomplete')));
  assert.ok(findings.some((finding) => finding.includes('unsupported release blocker remains')));
});

test('pinned-manifest drift validation compares normalized public data, not raw analyzer output', () => {
  const declaration = {
    tagName: 'wa-example',
    customElement: true,
    members: [
      {
        kind: 'field',
        name: 'value',
        attribute: 'value',
        default: "'one'",
        type: { text: 'string' },
      },
      { kind: 'method', name: 'render' },
    ],
    attributes: [
      {
        name: 'value',
        fieldName: 'value',
        default: "'one'",
        type: { text: 'string' },
      },
    ],
  };
  const webawesomeManifest = {
    modules: [{ path: 'example.js', declarations: [declaration] }],
  };
  const normalized = normalizeManifest(webawesomeManifest, {
    ecosystem: 'webawesome',
  })[0];
  const inventory = {
    upstreams: {
      webawesome: {
        components: [structuredClone(normalized)],
      },
      shoelace: { components: [] },
    },
  };
  const shoelaceManifest = { modules: [] };

  assert.deepEqual(
    validatePinnedManifests(inventory, {
      webawesomeManifest,
      shoelaceManifest,
    }),
    []
  );
  inventory.upstreams.webawesome.components[0].surface.attributes[0].default =
    'two';
  assert.deepEqual(
    validatePinnedManifests(inventory, {
      webawesomeManifest,
      shoelaceManifest,
    }),
    ['wa-example: pinned public surface drifted']
  );
});

test('inventory generator facade preserves responsibility module identities', async () => {
  const facade = await import('./generate-component-inventory.mjs');
  const responsibilities = [
    ['source-analysis', ['runtimeModuleSpecifiers', 'optionalPeersForComponent', 'optionalPeerAlternativesForComponent', 'optionalPeerEnhancementsForComponent', 'rootRegistrationMetadata', 'rootRegistrationPredecessorTag', 'retainedComponentQualityMetadata', 'sourceForwardsRemoteIconCapability']],
    ['upstream-definitions', ['reviewedWebAwesomeChart', 'reviewedWebAwesomeSparkline', 'reviewedWebAwesomeCombobox', 'reviewedWebAwesomeFileInput', 'reviewedWebAwesomeDateInput', 'reviewedWebAwesomeDatePicker', 'reviewedWebAwesomeDataGrid', 'reviewedWebAwesomeVideo', 'reviewedWebAwesomeVideoPlaylist']],
    ['accessibility', ['accessibilityProfileCatalog', 'assertAccessibilityProfilesReferenced', 'reviewedAccessibilityMetadata']],
    ['migration-mappings', ['reviewedMigrationDecision', 'reviewedMethodEdgeParity', 'migrationParityMetadata']],
    ['mapping-normalizations', ['reviewedMappingNormalizations']],
  ];
  assert.deepEqual(Object.keys(facade).sort(), [
    'expandLyraInventoryManifest', 'generateInventory',
    ...responsibilities.flatMap(([, names]) => names),
  ].sort(), 'the generator facade keeps its exact export surface');
  for (const [module, names] of responsibilities) {
    const implementation = await import(`./component-inventory/${module}.mjs`);
    for (const name of names) {
      assert.equal(typeof implementation[name], 'function', `${name} remains callable`);
      assert.equal(facade[name], implementation[name], `${name} keeps its facade identity`);
    }
  }
});
