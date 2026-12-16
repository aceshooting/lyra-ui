import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import test from 'node:test';
import { fileURLToPath } from 'node:url';
import { create as analyzeExports, ts } from '@custom-elements-manifest/analyzer';

import {
  MIGRATION_ATTRIBUTE_EXCLUSIONS,
  applyRuntimeEventCancelabilityEvidence,
  applyRuntimeMethodEdgeSemanticsEvidence,
  compareAccessibilityProfiles,
  compareMappedSurfaces,
  deriveStaticApiReviewStatus,
  emptyNormalizations,
  emptyRewrites,
  normalizeDeclaration,
  normalizeManifest,
  validateAccessibilityContract,
  validateInventory,
  validateLocalMigrations,
  validateMappingNormalizations,
  validateMethodEdgeParity,
  validatePinnedManifests,
} from './component-inventory.mjs';
import {
  assertAccessibilityProfilesReferenced,
  accessibilityProfileCatalog,
  migrationParityMetadata,
  optionalPeerAlternativesForComponent,
  optionalPeerEnhancementsForComponent,
  optionalPeersForComponent,
  runtimeModuleSpecifiers,
  sourceForwardsRemoteIconCapability,
  reviewedAccessibilityMetadata,
  reviewedMethodEdgeParity,
  reviewedMigrationDecision,
  reviewedMappingNormalizations,
  reviewedWebAwesomeVideo,
  reviewedWebAwesomeVideoPlaylist,
  rootRegistrationMetadata,
  rootRegistrationPredecessorTag,
  expandLyraInventoryManifest,
} from './generate-component-inventory.mjs';
import cemConfig, {
  ACCESSOR_RUNTIME_CONTRACTS,
  DOCUMENT_ANCHOR_TARGET_CONTRACT,
  DOCUMENT_ANCHOR_TARGET_TAGS,
  documentAnchorTargetClassNames,
  EVENT_RUNTIME_CONTRACTS,
  INHERITED_PUBLIC_MEMBER_CONTRACTS,
  INTERNAL_ATTRIBUTE_CONTRACTS,
} from '../custom-elements-manifest.config.js';
import {
  htmlDataValues,
  readTypeAliases,
  webTypesValue,
} from './editor-type-values.mjs';
import { cssPropertyDescription } from './editor-css-descriptions.mjs';
import { webTypesElementContributions } from './editor-web-types.mjs';
import { generateManifest } from './generate-manifest.mjs';
import {
  compactManifest,
  expandManifestInheritance,
} from './manifest-compact.mjs';
import { sourceEventTypeContracts } from './check-event-contracts.mjs';

// One analyzer run per file; each caller gets a deep copy because the expanders mutate it.
let liveManifestPromise;
async function liveGeneratedManifest() {
  liveManifestPromise ??= generateManifest({ write: false }).then(({ manifest }) => manifest);
  return structuredClone(await liveManifestPromise);
}

const packageDir = path.resolve(
  path.dirname(fileURLToPath(import.meta.url)),
  '..'
);
const readJson = (...segments) =>
  JSON.parse(fs.readFileSync(path.join(packageDir, ...segments), 'utf8'));

function analyzedFixtureExports(source) {
  const manifest = analyzeExports({
    modules: [ts.createSourceFile('src/entry.ts', source, ts.ScriptTarget.Latest, true)],
    plugins: cemConfig.plugins.map(({ name, analyzePhase }) => ({ name, analyzePhase })),
  });
  return manifest.modules[0].exports;
}

test('CEM empty named reexports introduce no exported names', () => {
  assert.deepEqual(analyzedFixtureExports(`
    export type {} from './fallback.js';
    export type {} from 'external-fallback';
    export {} from './fallback.js';
    export {};
  `), []);
});

for (const emptyFirst of [true, false]) {
  test(`CEM preserves real reexports beside same-target empty clauses (${emptyFirst ? 'before' : 'after'})`, () => {
    const empty = `export type {} from './fallback.js';`;
    const real = `
      export * from './fallback.js';
      export { value as renamed } from './fallback.js';
      export * as namespace from './fallback.js';
      export type { Value } from './fallback.js';
      export * from './component.class.js';
    `;
    const expected = analyzedFixtureExports(real);
    assert.equal(expected.length, 5);
    assert.deepEqual(
      analyzedFixtureExports(emptyFirst ? `${empty}\n${real}` : `${real}\n${empty}`),
      expected
    );
    assert.deepEqual(analyzedFixtureExports(`${real}\n/** @ignore */\n${empty}`), expected);
  });
}

function callableSurfaceManifest(prefix = 'wa') {
  const className = prefix === 'wa' ? 'WaExample' : 'LyraExample';
  return {
    schemaVersion: '1.0.0',
    modules: [
      {
        kind: 'javascript-module',
        path: `components/animation/animation.${prefix === 'wa' ? 'js' : 'ts'}`,
        declarations: [
          {
            kind: 'class',
            name: className,
            tagName: `${prefix}-animation`,
            customElement: true,
            members: [
              {
                kind: 'field',
                name: 'validators',
                static: true,
                type: {
                  text:
                    prefix === 'wa'
                      ? 'Validator[]'
                      : 'LyraFormValidator<LyraExample>[]',
                },
                description: 'Public validator catalog.',
              },
              {
                kind: 'field',
                name: 'formAssociated',
                static: true,
                type: { text: 'boolean' },
              },
              {
                kind: 'method',
                name: 'preload',
                static: true,
                description: 'Preloads the optional runtime.',
                parameters: [
                  { name: 'mode', type: { text: 'string' }, optional: true },
                ],
                return: { type: { text: 'Promise<boolean>' } },
              },
              {
                kind: 'method',
                name: 'privateStatic',
                static: true,
                privacy: 'private',
              },
            ],
          },
        ],
        exports: [
          {
            kind: 'js',
            name: 'default',
            declaration: {
              name: className,
              module: 'components/animation/animation.js',
            },
          },
        ],
      },
      {
        kind: 'javascript-module',
        path: `components/animation/animations.${
          prefix === 'wa' ? 'js' : 'ts'
        }`,
        declarations: [
          {
            kind: 'function',
            name: 'getNames',
            description: 'Returns every public catalog name.',
            parameters: [{ name: 'prefix', type: { text: 'string' } }],
            return: { type: { text: 'readonly string[]' } },
          },
          {
            kind: 'variable',
            name: 'names',
            type: { text: 'readonly string[]' },
            description: 'The public catalog.',
          },
        ],
        exports: [
          {
            kind: 'js',
            name: 'getNames',
            declaration: { name: 'getNames', module: './animations.js' },
          },
          {
            kind: 'js',
            name: 'names',
            declaration: { name: 'names', module: './animations.js' },
          },
          {
            kind: 'js',
            name: 'opaqueCatalog',
            declaration: { name: 'opaqueCatalog', module: './animations.js' },
          },
        ],
      },
    ],
  };
}

test('C-345 normalization retains public static and module callable identity and signatures', () => {
  const manifest = callableSurfaceManifest('wa');
  const [component] = normalizeManifest(manifest, { ecosystem: 'webawesome' });

  assert.deepEqual(component.surface.staticProperties, [
    {
      name: 'validators',
      type: 'Validator[]',
      readonly: false,
      deprecated: null,
    },
  ]);
  assert.deepEqual(component.surface.staticMethods, [
    {
      name: 'preload',
      overloads: [
        {
          parameters: [
            { name: 'mode', type: 'string', optional: true, hasDefault: false },
          ],
          returnType: 'Promise<boolean>',
        },
      ],
    },
  ]);
  assert.deepEqual(component.surface.moduleExports, [
    {
      module: 'components/animation/animations.js',
      name: 'getNames',
      kind: 'function',
      overloads: [
        {
          parameters: [
            {
              name: 'prefix',
              type: 'string',
              optional: false,
              hasDefault: false,
            },
          ],
          returnType: 'readonly string[]',
        },
      ],
    },
    {
      module: 'components/animation/animations.js',
      name: 'names',
      kind: 'variable',
      type: 'readonly string[]',
      readonly: false,
      deprecated: null,
    },
    {
      module: 'components/animation/animations.js',
      name: 'opaqueCatalog',
      kind: 'unknown',
      type: 'unspecified-public-documentation',
      deprecated: null,
    },
  ]);
});

test('C-345 comparison reports every omitted or signature-drifted callable surface', () => {
  const upstreamManifest = callableSurfaceManifest('wa');
  const targetManifest = callableSurfaceManifest('lr');
  targetManifest.modules[1].declarations.push({
    kind: 'variable',
    name: 'opaqueCatalog',
    type: { text: 'readonly string[]' },
  });
  targetManifest.modules[0].exports.push(...targetManifest.modules[1].exports);
  const [upstream] = normalizeManifest(upstreamManifest, {
    ecosystem: 'webawesome',
  });
  const [target] = normalizeManifest(targetManifest, { ecosystem: 'lyra' });
  assert.deepEqual(
    compareMappedSurfaces(upstream.surface, target.surface, {
      upstreamPrefix: 'wa-',
    }).map(({ code, section, member }) => ({ code, section, member })),
    [
      {
        code: 'static-property-type-mismatch',
        section: 'staticProperties',
        member: 'validators',
      },
    ]
  );
  const normalizations = emptyNormalizations();
  normalizations.typeEquivalences.push({
    memberKind: 'staticProperty',
    member: 'validators',
    upstream: 'Validator[]',
    target: 'LyraFormValidator<LyraExample>[]',
  });
  assert.deepEqual(
    compareMappedSurfaces(upstream.surface, target.surface, {
      upstreamPrefix: 'wa-',
      normalizations,
    }),
    []
  );
  assert.deepEqual(
    validateMappingNormalizations(
      {
        upstreamTag: 'wa-animation',
        rewrites: emptyRewrites(),
        normalizations,
      },
      { upstream: upstream.surface, target: target.surface }
    ),
    []
  );

  const missing = structuredClone(target.surface);
  missing.staticProperties = [];
  missing.staticMethods = [];
  missing.moduleExports = [];
  assert.deepEqual(
    compareMappedSurfaces(upstream.surface, missing, {
      upstreamPrefix: 'wa-',
      normalizations,
    }).map(({ code, section, member }) => ({ code, section, member })),
    [
      {
        code: 'missing-module-export',
        section: 'moduleExports',
        member: 'getNames',
      },
      {
        code: 'missing-module-export',
        section: 'moduleExports',
        member: 'names',
      },
      {
        code: 'missing-module-export',
        section: 'moduleExports',
        member: 'opaqueCatalog',
      },
      {
        code: 'missing-static-method',
        section: 'staticMethods',
        member: 'preload',
      },
      {
        code: 'missing-static-property',
        section: 'staticProperties',
        member: 'validators',
      },
    ]
  );

  const drifted = structuredClone(target.surface);
  drifted.staticMethods[0].overloads[0].returnType = 'Promise<void>';
  drifted.moduleExports.find(
    ({ name }) => name === 'getNames'
  ).overloads[0].returnType = 'string';
  assert.deepEqual(
    compareMappedSurfaces(upstream.surface, drifted, {
      upstreamPrefix: 'wa-',
      normalizations,
    }).map(({ code, section, member }) => ({ code, section, member })),
    [
      {
        code: 'module-export-signature-mismatch',
        section: 'moduleExports',
        member: 'getNames',
      },
      {
        code: 'static-method-signature-mismatch',
        section: 'staticMethods',
        member: 'preload',
      },
    ]
  );
});

test('C-345 pinned-manifest governance rejects a vacuously complete stored snapshot', () => {
  const manifest = callableSurfaceManifest('wa');
  const [snapshot] = normalizeManifest(manifest, { ecosystem: 'webawesome' });
  snapshot.surface.staticProperties = [];
  snapshot.surface.staticMethods = [];
  snapshot.surface.moduleExports = [];
  snapshot.review.status = 'complete';

  assert.deepEqual(
    validatePinnedManifests(
      {
        upstreams: {
          webawesome: { version: '3.11.0', components: [snapshot] },
          shoelace: { version: '2.20.1', components: [] },
        },
      },
      { webawesomeManifest: manifest, shoelaceManifest: { modules: [] } }
    ),
    ['wa-animation: pinned public surface drifted']
  );
});

test('C-345 static API review status requires a real target comparison', () => {
  assert.equal(
    deriveStaticApiReviewStatus({
      upstreamReviewStatus: 'complete',
      targetPresent: true,
      comparisonPerformed: false,
    }),
    'unreviewed'
  );
  assert.equal(
    deriveStaticApiReviewStatus({
      upstreamReviewStatus: 'complete',
      targetPresent: true,
      comparisonPerformed: true,
    }),
    'reviewed'
  );
  assert.equal(
    deriveStaticApiReviewStatus({
      upstreamReviewStatus: 'tag-only',
      targetPresent: false,
      comparisonPerformed: false,
    }),
    'tag-only'
  );

  const upstream = {
    tag: 'wa-button',
    review: { status: 'complete' },
    surface: { slots: [] },
  };
  const target = { tag: 'lr-button', rootIncluded: true, optionalPeers: [] };
  assert.equal(
    migrationParityMetadata({ upstream, target, classification: 'exact' })
      .staticApi,
    'unreviewed'
  );
  assert.equal(
    migrationParityMetadata({
      upstream,
      target,
      classification: 'exact',
      comparisonPerformed: true,
    }).staticApi,
    'reviewed'
  );
});

test('C-345 validator constructor type reviews are explicit for every mapped tag that types them', () => {
  // Web Awesome 3.16 types the static `validators` only on these two; the rest publish it untyped.
  const targets = new Map([
    ['wa-slider', 'LyraFormValidator<LyraSlider>[]'],
    ['wa-tag-input', 'LyraFormValidator<LyraTokenInput>[]'],
  ]);

  for (const [tag, target] of targets) {
    const rules = reviewedMappingNormalizations(tag).typeEquivalences.filter(
      ({ memberKind, member }) =>
        memberKind === 'staticProperty' && member === 'validators'
    );
    assert.deepEqual(rules, [
      {
        memberKind: 'staticProperty',
        member: 'validators',
        upstream: 'Validator[]',
        target,
      },
    ]);
  }
  for (const tag of ['wa-combobox', 'wa-button', 'wa-radio']) {
    assert.equal(
      reviewedMappingNormalizations(tag).typeEquivalences.some(
        ({ memberKind }) => memberKind === 'staticProperty'
      ),
      false,
      `${tag} has no typed static validators to normalize`
    );
  }
});

test('document-anchor adopter discovery follows shared abstract bases transitively', () => {
  const adopters = documentAnchorTargetClassNames([
    'export abstract class SharedTarget extends DocumentAnchorTarget(Base) {}',
    'export class ConcreteTarget extends SharedTarget {}',
    'export class TextTarget extends TextViewerTarget(Base) {}',
    'const ComposedTargetBase = TextViewerTarget(Base); export class AliasedTarget extends ComposedTargetBase {}',
    'export class Unrelated extends Base {}',
  ]);
  assert.deepEqual([...adopters].sort(), [
    'AliasedTarget',
    'ComposedTargetBase',
    'ConcreteTarget',
    'SharedTarget',
    'TextTarget',
  ]);
});

test('accessibility profiles compare every structured behavior dimension', () => {
  const profiles = {
    source: {
      description: 'Synthetic source profile.',
      semantics: ['button'],
      naming: ['content-or-author-label'],
      keyboard: ['native-activation'],
      focus: ['native-focus'],
      states: ['disabled'],
      announcements: [],
      motion: [],
    },
    equivalent: {
      description: 'Synthetic equivalent profile.',
      semantics: ['button'],
      naming: ['content-or-author-label'],
      keyboard: ['native-activation'],
      focus: ['native-focus'],
      states: ['disabled'],
      announcements: [],
      motion: [],
    },
    additive: {
      description: 'Synthetic additive profile.',
      semantics: ['button'],
      naming: ['content-or-author-label'],
      keyboard: ['native-activation'],
      focus: ['focus-return', 'native-focus'],
      states: ['disabled'],
      announcements: [],
      motion: [],
    },
    missing: {
      description: 'Synthetic incomplete profile.',
      semantics: ['button'],
      naming: [],
      keyboard: ['native-activation'],
      focus: ['native-focus'],
      states: ['disabled'],
      announcements: [],
      motion: [],
    },
    inert: {
      description: 'Synthetic profile with no tag-owned behavior.',
      semantics: [],
      naming: [],
      keyboard: [],
      focus: [],
      states: [],
      announcements: [],
      motion: [],
    },
  };

  assert.deepEqual(
    compareAccessibilityProfiles(profiles, 'source', 'equivalent'),
    {
      status: 'equivalent',
      missing: [],
      additions: [],
    }
  );
  assert.deepEqual(
    compareAccessibilityProfiles(profiles, 'source', 'additive'),
    {
      status: 'target-additive',
      missing: [],
      additions: ['focus:focus-return'],
    }
  );
  assert.deepEqual(
    compareAccessibilityProfiles(profiles, 'source', 'missing'),
    {
      status: 'warning-required',
      missing: ['naming:content-or-author-label'],
      additions: [],
    }
  );
  assert.deepEqual(compareAccessibilityProfiles(profiles, 'inert', 'inert'), {
    status: 'not-applicable',
    missing: [],
    additions: [],
  });
  assert.throws(
    () => compareAccessibilityProfiles(profiles, 'source', 'absent'),
    /unknown target accessibility profile absent/
  );
});

test('spinner accessibility review records non-live indeterminate progress semantics', () => {
  const profiles = accessibilityProfileCatalog();

  assert.equal(
    profiles['busy-status'],
    undefined,
    'the superseded live-status spinner profile is not retained as dead review metadata'
  );

  assert.deepEqual(profiles['indeterminate-progress'], {
    description:
      'An indeterminate operation is exposed as progress without creating a live status announcement.',
    semantics: ['progressbar'],
    naming: [],
    keyboard: [],
    focus: [],
    states: ['busy'],
    announcements: [],
    motion: [],
  });
  assert.deepEqual(profiles['localized-indeterminate-progress'], {
    description:
      'A non-live indeterminate progressbar has a localized or authored name and suppresses ambient motion.',
    semantics: ['progressbar'],
    naming: ['content-or-author-label', 'control-labels-localized'],
    keyboard: [],
    focus: [],
    states: ['busy'],
    announcements: [],
    motion: ['respects-reduced-motion', 'suppresses-animation'],
  });

  for (const upstreamTag of ['sl-spinner', 'wa-spinner']) {
    const metadata = reviewedAccessibilityMetadata(upstreamTag, 'lr-spinner');
    assert.equal(metadata.upstreamProfile, 'indeterminate-progress');
    assert.equal(metadata.targetProfile, 'localized-indeterminate-progress');
    assert.deepEqual(metadata.comparison, {
      status: 'target-additive',
      missing: [],
      additions: [
        'motion:respects-reduced-motion',
        'motion:suppresses-animation',
        'naming:content-or-author-label',
        'naming:control-labels-localized',
      ],
    });
  }

  const metadata = reviewedAccessibilityMetadata('wa-spinner', 'lr-spinner');
  profiles['localized-indeterminate-progress'].semantics = ['status'];
  const findings = validateAccessibilityContract(profiles, [
    {
      upstreamTag: 'wa-spinner',
      classification: 'exact',
      parity: { accessibility: metadata },
    },
  ]);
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

test('accessibility profile assignments fail closed on unreferenced review profiles', () => {
  const profiles = {
    source: { description: 'Source profile.' },
    target: { description: 'Target profile.' },
  };
  const assignments = new Map([
    ['wa-example', { upstreamProfile: 'source', targetProfile: 'target' }],
  ]);

  assert.doesNotThrow(() =>
    assertAccessibilityProfilesReferenced(profiles, assignments)
  );
  assert.throws(
    () =>
      assertAccessibilityProfilesReferenced(
        {
          ...profiles,
          stale: { description: 'No assignment reaches this profile.' },
        },
        assignments
      ),
    /unreferenced accessibility profile stale/u
  );
});

test('callout accessibility review records optional grouping and post-mount announcements as additions', () => {
  const profiles = accessibilityProfileCatalog();

  assert.deepEqual(profiles.callout, {
    description:
      'A callout preserves the semantics and reading order of its authored content.',
    semantics: ['transparent-content'],
    naming: [],
    keyboard: [],
    focus: [],
    states: [],
    announcements: [],
    motion: [],
  });
  assert.deepEqual(profiles['reactive-callout'], {
    description:
      'Callout content remains readable, gains an optional authored group name, and announces only post-mount content changes.',
    semantics: ['group', 'transparent-content'],
    naming: ['content-or-author-label'],
    keyboard: [],
    focus: [],
    states: [],
    announcements: ['content-change', 'live-alert', 'live-status'],
    motion: [],
  });

  const metadata = reviewedAccessibilityMetadata('wa-callout', 'lr-callout');
  assert.equal(metadata.upstreamProfile, 'callout');
  assert.equal(metadata.targetProfile, 'reactive-callout');
  assert.deepEqual(metadata.comparison, {
    status: 'target-additive',
    missing: [],
    additions: [
      'announcements:content-change',
      'announcements:live-alert',
      'announcements:live-status',
      'naming:content-or-author-label',
      'semantics:group',
    ],
  });

  profiles['reactive-callout'].announcements = [];
  const findings = validateAccessibilityContract(profiles, [
    {
      upstreamTag: 'wa-callout',
      classification: 'exact',
      parity: { accessibility: metadata },
    },
  ]);
  assert.ok(
    findings.some((finding) =>
      finding.includes('stored accessibility comparison is stale')
    )
  );
});

test('checked-in accessibility profiles cover all 157 upstream mappings', () => {
  const inventory = readJson('scripts', 'fixtures', 'component-inventory.json');
  assert.equal(inventory.mappings.length, 157);
  assert.deepEqual(
    inventory.accessibilityProfiles,
    accessibilityProfileCatalog()
  );
  assert.deepEqual(
    validateAccessibilityContract(
      inventory.accessibilityProfiles,
      inventory.mappings
    ),
    []
  );
  assert.equal(
    inventory.mappings.filter(
      (mapping) => mapping.parity.accessibility.reviewStatus === 'complete'
    ).length,
    157
  );
});

test('compact Lyra manifests expand inherited public surfaces before inventory normalization', () => {
  const compact = {
    modules: [
      {
        path: 'src/base.ts',
        declarations: [
          {
            kind: 'class',
            name: 'Base',
            members: [
              { kind: 'field', name: 'locale', type: { text: 'string' } },
            ],
            attributes: [{ name: 'locale', type: { text: 'string' } }],
          },
        ],
      },
      {
        path: 'src/child.ts',
        declarations: [
          {
            kind: 'class',
            name: 'Child',
            tagName: 'lr-child',
            customElement: true,
            superclass: { name: 'Base', module: '/src/base.js' },
            members: [
              { kind: 'field', name: 'value', type: { text: 'string' } },
            ],
            attributes: [{ name: 'value', type: { text: 'string' } }],
          },
        ],
      },
    ],
  };
  const expanded = expandLyraInventoryManifest(compact);
  const child = expanded.modules[1].declarations[0];
  assert.deepEqual(
    child.members.map(({ name }) => name),
    ['locale', 'value']
  );
  assert.deepEqual(
    child.attributes.map(({ name }) => name),
    ['locale', 'value']
  );
});

test('form association comes only from static/mixin truth and follows superclass inheritance', () => {
  const manifest = {
    modules: [
      {
        path: 'src/synthetic.ts',
        declarations: [
          {
            kind: 'class',
            name: 'StaticFace',
            tagName: 'lr-static-face',
            customElement: true,
            members: [
              {
                kind: 'field',
                name: 'formAssociated',
                static: true,
                default: 'true',
              },
            ],
          },
          {
            kind: 'class',
            name: 'InheritedFace',
            tagName: 'lr-inherited-face',
            customElement: true,
            superclass: { name: 'StaticFace', module: '/src/synthetic.js' },
          },
          {
            kind: 'class',
            name: 'MixinFace',
            tagName: 'lr-mixin-face',
            customElement: true,
            mixins: [
              {
                name: 'FormAssociated',
                module: '/src/internal/form-associated.js',
              },
            ],
          },
          {
            kind: 'class',
            name: 'DisabledMixinFace',
            tagName: 'lr-disabled-mixin-face',
            customElement: true,
            mixins: [
              {
                name: 'FormAssociated',
                module: '/src/internal/form-associated.js',
              },
            ],
            members: [
              {
                kind: 'field',
                name: 'formAssociated',
                static: true,
                default: 'false',
              },
            ],
          },
          {
            kind: 'class',
            name: 'MemberNamesOnly',
            tagName: 'lr-member-names-only',
            customElement: true,
            members: [
              {
                kind: 'field',
                name: 'form',
                type: { text: 'HTMLFormElement | null' },
              },
              { kind: 'field', name: 'value', type: { text: 'string' } },
              { kind: 'method', name: 'setCustomValidity' },
            ],
          },
        ],
      },
    ],
  };

  const byTag = new Map(
    normalizeManifest(manifest, { ecosystem: 'lyra' }).map((component) => [
      component.tag,
      component,
    ])
  );
  assert.equal(byTag.get('lr-static-face').surface.form.associated, true);
  assert.equal(byTag.get('lr-inherited-face').surface.form.associated, true);
  assert.equal(byTag.get('lr-mixin-face').surface.form.associated, true);
  assert.equal(
    byTag.get('lr-disabled-mixin-face').surface.form.associated,
    false,
    'an own static false overrides inherited or mixin form association'
  );
  assert.equal(
    byTag.get('lr-member-names-only').surface.form.associated,
    false,
    'native-looking public member names do not make a custom element form-associated'
  );
});

test('the live manifest resolves to the exact 42 runtime FACE tags', () => {
  const associated = normalizeManifest(readJson('custom-elements.json'), {
    ecosystem: 'lyra',
  })
    .filter((component) => component.surface.form.associated)
    .map((component) => component.tag);
  assert.deepEqual(associated, [
    'lr-button',
    'lr-chat-composer',
    'lr-checkbox',
    'lr-checkbox-group',
    'lr-code-editor',
    'lr-color-picker',
    'lr-combobox',
    'lr-country-picker',
    'lr-currency-picker',
    'lr-date-input',
    'lr-date-time-input',
    'lr-duration-input',
    'lr-emoji-picker',
    'lr-file-input',
    'lr-graph-query-builder',
    'lr-input',
    'lr-known-date',
    'lr-locale-picker',
    'lr-markdown-editor',
    'lr-model-select',
    'lr-native-time-input',
    'lr-number-input',
    'lr-otp-input',
    'lr-phone-input',
    'lr-radio',
    'lr-radio-button',
    'lr-radio-group',
    'lr-rating',
    'lr-recurrence-input',
    'lr-rich-text-editor',
    'lr-rubric-form',
    'lr-select',
    'lr-signature-pad',
    'lr-slider',
    'lr-switch',
    'lr-textarea',
    'lr-time-input',
    'lr-time-range',
    'lr-time-zone-picker',
    'lr-token-input',
    'lr-tool-param-form',
    'lr-unit-picker',
    'lr-voice-picker',
  ]);
});

test('the generated lean code-block CEM preserves the full code-block CSS custom-property surface', async () => {
  const manifest = expandManifestInheritance(
    (await liveGeneratedManifest())
  );
  const cssPropertiesByTag = new Map(
    normalizeManifest(manifest, { ecosystem: 'lyra' })
      .filter(
        ({ tag }) => tag === 'lr-code-block' || tag === 'lr-code-block-core'
      )
      .map(({ tag, surface }) => [tag, surface.cssProperties])
  );

  assert.ok(
    cssPropertiesByTag.has('lr-code-block'),
    'the full code-block is present in the generated CEM'
  );
  assert.ok(
    cssPropertiesByTag.has('lr-code-block-core'),
    'the lean code-block is present in the generated CEM'
  );
  assert.deepEqual(
    cssPropertiesByTag.get('lr-code-block-core'),
    cssPropertiesByTag.get('lr-code-block'),
    'the lean variant shares the full stylesheet, so its normalized CEM CSS custom-property surface must match'
  );
});

test('the CEM FormAssociated projection is truthful, scoped, and idempotent', () => {
  const plugin = cemConfig.plugins.find(
    ({ name }) => name === 'lr-form-associated-mixin-members'
  );
  assert.ok(
    plugin?.packageLinkPhase,
    'the FormAssociated projection plugin is installed'
  );

  const synthetic = {
    modules: [
      {
        path: 'synthetic.ts',
        declarations: [
          {
            kind: 'class',
            name: 'FormControl',
            mixins: [{ name: 'FormAssociated' }],
          },
          {
            kind: 'class',
            name: 'DerivedFormControl',
            superclass: { name: 'FormControl', module: 'synthetic.ts' },
          },
          { kind: 'class', name: 'PlainElement' },
        ],
      },
    ],
  };
  plugin.packageLinkPhase({ customElementsManifest: synthetic });
  const projected = synthetic.modules[0].declarations.find(
    ({ name }) => name === 'FormControl'
  );
  const derived = synthetic.modules[0].declarations.find(
    ({ name }) => name === 'DerivedFormControl'
  );
  const plain = synthetic.modules[0].declarations.find(
    ({ name }) => name === 'PlainElement'
  );
  const member = (name) =>
    projected.members.find((candidate) => candidate.name === name);
  const attribute = (name) =>
    projected.attributes.find((candidate) => candidate.name === name);

  assert.equal(member('defaultValue').default, "''");
  assert.equal(member('defaultValue').attribute, 'value');
  assert.equal(attribute('value').default, "''");
  assert.equal(attribute('value').fieldName, 'defaultValue');
  assert.equal(member('form').type.text, 'HTMLFormElement | string | null');
  assert.equal(member('form').lyraReadType.text, 'HTMLFormElement | null');
  assert.equal(member('form').attribute, 'form');
  assert.equal(member('form').default, 'null');
  assert.equal(attribute('form').fieldName, 'form');
  assert.equal(attribute('form').type.text, 'HTMLFormElement | string | null');
  assert.equal(attribute('form').default, 'null');
  assert.match(
    member('customError').description,
    /consumer-supplied validation message/i
  );
  assert.match(
    attribute('custom-error').description,
    /consumer-supplied validation message/i
  );
  assert.match(member('getForm').description, /browser-resolved form owner/i);
  assert.match(
    member('setCustomValidity').description,
    /consumer-supplied validation message/i
  );
  // A subclass must RECEIVE the mixin surface that CEM inheritance ran too early to copy, and must
  // receive it UNTAGGED. `manifest-compact.mjs` prunes any member carrying an `inheritedFrom` that
  // resolves identically on the named superclass, so tagging these back-filled members would delete
  // them from the published manifest again -- the exact regression the chain-walk fix removed.
  const derivedDefaultValue = derived.members.find(
    ({ name }) => name === 'defaultValue'
  );
  assert.ok(
    derivedDefaultValue,
    'a subclass receives the mixin surface that CEM inheritance ran too early to copy'
  );
  assert.equal(
    derivedDefaultValue.inheritedFrom,
    undefined,
    'back-filled mixin members stay untagged so compaction cannot prune them'
  );
  assert.equal(
    derived.attributes.find(({ name }) => name === 'value')?.fieldName,
    'defaultValue'
  );
  assert.equal(
    plain.members,
    undefined,
    'a class without the mixin receives no fabricated members'
  );
  assert.equal(
    plain.attributes,
    undefined,
    'a class without the mixin receives no fabricated attributes'
  );

  const once = structuredClone(synthetic);
  plugin.packageLinkPhase({ customElementsManifest: synthetic });
  assert.deepEqual(synthetic, once, 'running the projection twice is a no-op');

  const liveManifest = readJson('custom-elements.json');
  plugin.packageLinkPhase({ customElementsManifest: liveManifest });
  const controls = liveManifest.modules.flatMap((module) =>
    (module.declarations ?? []).filter((declaration) =>
      (declaration.mixins ?? []).some(
        (mixin) => mixin.name === 'FormAssociated'
      )
    )
  );
  assert.deepEqual(
    controls.map(({ tagName, name }) => tagName ?? name).sort(),
    [
      'LyraCatalogPickerBase',
      'LyraInputShared',
      'lr-chat-composer',
      'lr-code-editor',
      'lr-color-picker',
      'lr-date-input',
      'lr-date-time-input',
      'lr-duration-input',
      'lr-emoji-picker',
      'lr-known-date',
      'lr-markdown-editor',
      'lr-otp-input',
      'lr-phone-input',
      'lr-rich-text-editor',
      'lr-textarea',
      'lr-time-input',
    ],
    'every direct FormAssociated implementation owner is covered explicitly'
  );
  for (const tagName of ['lr-input', 'lr-number-input', 'lr-native-time-input']) {
    const declaration = liveManifest.modules.flatMap((module) => module.declarations ?? [])
      .find((entry) => entry.tagName === tagName);
    assert.ok(declaration, `${tagName} public declaration remains present`);
    controls.push(declaration);
  }
  for (const control of controls) {
    const fields = new Map(
      control.members.map((candidate) => [candidate.name, candidate])
    );
    const attributes = new Map(
      control.attributes.map((candidate) => [candidate.name, candidate])
    );
    assert.equal(
      fields.get('defaultValue')?.default,
      "''",
      `${control.tagName ?? control.name} defaultValue`
    );
    assert.equal(
      attributes.get('value')?.default,
      "''",
      `${control.tagName ?? control.name} value attribute`
    );
    assert.equal(
      fields.get('form')?.attribute,
      'form',
      `${control.tagName ?? control.name} form field`
    );
    assert.equal(
      attributes.get('form')?.fieldName,
      'form',
      `${control.tagName ?? control.name} form attribute`
    );
  }
});

test('the CEM form-owner projection preserves narrow reads and broad writes for every owner', () => {
  const plugin = cemConfig.plugins.find(
    ({ name }) => name === 'lr-form-owner-write-types'
  );
  assert.ok(plugin?.packageLinkPhase, 'the form-owner write-type plugin is installed');
  const synthetic = {
    modules: [
      {
        path: 'synthetic.ts',
        declarations: [
          {
            kind: 'class',
            name: 'DirectFormControl',
            customElement: true,
            tagName: 'lr-direct-form-control',
            members: [
              {
                kind: 'field',
                name: 'form',
                type: { text: 'HTMLFormElement | null' },
              },
            ],
            attributes: [],
          },
        ],
      },
    ],
  };

  plugin.packageLinkPhase({ customElementsManifest: synthetic });
  const declaration = synthetic.modules[0].declarations[0];
  const member = declaration.members[0];
  const attribute = declaration.attributes[0];
  assert.equal(member.type.text, 'HTMLFormElement | string | null');
  assert.equal(member.lyraReadType.text, 'HTMLFormElement | null');
  assert.equal(member.attribute, 'form');
  assert.equal(member.reflects, true);
  assert.equal(attribute.type.text, 'HTMLFormElement | string | null');
  assert.equal(attribute.fieldName, 'form');

  const once = structuredClone(synthetic);
  plugin.packageLinkPhase({ customElementsManifest: synthetic });
  assert.deepEqual(synthetic, once, 'the form-owner projection is idempotent');
});

test('the CEM suppresses reviewed private transport attributes from the public surface', async () => {
  const plugin = cemConfig.plugins.find(
    ({ name }) => name === 'lr-internal-implementation-attributes'
  );
  assert.ok(
    plugin?.packageLinkPhase,
    'the internal-attribute projection plugin is installed'
  );
  assert.deepEqual(
    [...INTERNAL_ATTRIBUTE_CONTRACTS],
    [['lr-multi-split', { 'data-lr-panel-count': { fieldName: 'panelCount' } }]]
  );

  const synthetic = {
    modules: [
      {
        path: 'multi-split.class.ts',
        declarations: [
          {
            kind: 'class',
            name: 'LyraMultiSplit',
            tagName: 'lr-multi-split',
            members: [
              {
                kind: 'field',
                name: 'panelCount',
                privacy: 'private',
                attribute: 'data-lr-panel-count',
              },
              { kind: 'field', name: 'orientation', attribute: 'orientation' },
            ],
            attributes: [
              { name: 'data-lr-panel-count', fieldName: 'panelCount' },
              { name: 'orientation', fieldName: 'orientation' },
            ],
          },
        ],
      },
    ],
  };

  plugin.packageLinkPhase({ customElementsManifest: synthetic });
  const split = synthetic.modules[0].declarations[0];
  assert.deepEqual(
    split.attributes,
    [{ name: 'orientation', fieldName: 'orientation' }],
    'the private hydration seed is omitted while real public attributes remain'
  );

  const once = structuredClone(synthetic);
  plugin.packageLinkPhase({ customElementsManifest: synthetic });
  assert.deepEqual(
    synthetic,
    once,
    'running the internal-attribute projection twice is a no-op'
  );

  const malformed = structuredClone(synthetic);
  malformed.modules[0].declarations[0].members.find(
    ({ name }) => name === 'panelCount'
  ).privacy = 'public';
  assert.throws(
    () => plugin.packageLinkPhase({ customElementsManifest: malformed }),
    /lr-multi-split\[data-lr-panel-count\]: internal-attribute projection requires private field panelCount/,
    'a private transport becoming public requires an explicit contract decision'
  );

  const liveManifest = await liveGeneratedManifest();
  const liveSplit = liveManifest.modules
    .flatMap((module) => module.declarations ?? [])
    .find(({ tagName }) => tagName === 'lr-multi-split');
  assert.ok(liveSplit, 'the live split declaration exists');
  assert.equal(
    liveSplit.attributes?.some(({ name }) => name === 'data-lr-panel-count') ??
      false,
    false,
    'the private hydration seed does not enter the generated public CEM'
  );
});

test('the CEM default-value projection keeps the attribute public without publishing its reactive adapter', async () => {
  const plugin = cemConfig.plugins.find(
    ({ name }) => name === 'lr-default-value-attribute-alias'
  );
  assert.ok(
    plugin?.packageLinkPhase,
    'the default-value alias projection plugin is installed'
  );

  const aliasMember = {
    kind: 'field',
    name: 'defaultValueAlias',
    type: { text: 'string' },
    attribute: 'default-value',
  };
  const aliasAttribute = {
    name: 'default-value',
    fieldName: 'defaultValueAlias',
    type: { text: 'string' },
  };
  const synthetic = {
    modules: [
      {
        path: 'synthetic.ts',
        declarations: [
          {
            kind: 'class',
            name: 'InputLike',
            members: [
              {
                kind: 'field',
                name: 'defaultValue',
                type: { text: 'string' },
                default: "''",
              },
              structuredClone(aliasMember),
            ],
            attributes: [structuredClone(aliasAttribute)],
          },
          {
            kind: 'class',
            name: 'ColorPickerLike',
            tagName: 'lr-color-picker',
            members: [
              {
                kind: 'field',
                name: 'defaultValue',
                type: { text: 'string' },
                inheritedFrom: { name: 'InputLike' },
              },
              {
                ...structuredClone(aliasMember),
                inheritedFrom: { name: 'InputLike' },
              },
            ],
            attributes: [
              {
                ...structuredClone(aliasAttribute),
                inheritedFrom: { name: 'InputLike' },
              },
            ],
          },
          {
            kind: 'class',
            name: 'RatingLike',
            tagName: 'lr-rating',
            members: [
              {
                kind: 'field',
                name: 'defaultValue',
                type: { text: 'number' },
                default: '0',
              },
              { ...structuredClone(aliasMember), type: { text: 'number' } },
            ],
            attributes: [
              { ...structuredClone(aliasAttribute), type: { text: 'number' } },
            ],
          },
          {
            kind: 'class',
            name: 'Unrelated',
            attributes: [
              { name: 'default-value', fieldName: 'meaningfulPublicProperty' },
            ],
          },
        ],
      },
    ],
  };

  plugin.packageLinkPhase({ customElementsManifest: synthetic });
  for (const name of ['InputLike', 'ColorPickerLike']) {
    const declaration = synthetic.modules[0].declarations.find(
      (candidate) => candidate.name === name
    );
    const member = declaration.members.find(
      (candidate) => candidate.name === 'defaultValueAlias'
    );
    const attribute = declaration.attributes.find(
      (candidate) => candidate.name === 'default-value'
    );
    assert.equal(
      member.privacy,
      'private',
      `${name} adapter is not public API`
    );
    assert.equal(
      attribute.fieldName,
      'defaultValue',
      `${name} attribute maps to the supported IDL`
    );
    assert.equal(attribute.type.text, 'string');
    assert.equal(attribute.default, "''");
    assert.match(attribute.description, /reset value/i);
  }
  const rating = synthetic.modules[0].declarations.find(
    (candidate) => candidate.name === 'RatingLike'
  );
  const ratingMember = rating.members.find(
    (candidate) => candidate.name === 'defaultValueAlias'
  );
  const ratingAttribute = rating.attributes.find(
    (candidate) => candidate.name === 'default-value'
  );
  assert.equal(
    ratingMember.privacy,
    'private',
    'numeric adapter is not public API'
  );
  assert.equal(
    ratingAttribute.fieldName,
    'defaultValue',
    'numeric attribute maps to the supported IDL'
  );
  assert.equal(
    ratingAttribute.type.text,
    'number',
    'numeric canonical type is preserved'
  );
  assert.equal(
    ratingAttribute.default,
    '0',
    'numeric canonical default is preserved'
  );
  assert.match(ratingAttribute.description, /reset value/i);
  assert.equal(
    synthetic.modules[0].declarations.find(({ name }) => name === 'Unrelated')
      .attributes[0].fieldName,
    'meaningfulPublicProperty',
    'an unrelated default-value attribute is untouched'
  );

  const once = structuredClone(synthetic);
  plugin.packageLinkPhase({ customElementsManifest: synthetic });
  assert.deepEqual(
    synthetic,
    once,
    'running the alias projection twice is a no-op'
  );

  const liveManifest = expandManifestInheritance(
    (await liveGeneratedManifest())
  );
  for (const tagName of [
    'lr-input',
    'lr-native-time-input',
    'lr-number-input',
    'lr-textarea',
  ]) {
    const declaration = liveManifest.modules
      .flatMap((module) => module.declarations ?? [])
      .find((candidate) => candidate.tagName === tagName);
    const member = declaration.members.find(
      (candidate) => candidate.name === 'defaultValueAlias'
    );
    const attribute = declaration.attributes.find(
      (candidate) => candidate.name === 'default-value'
    );
    assert.equal(
      member,
      undefined,
      `${tagName} compact public manifest omits the private adapter`
    );
    assert.equal(
      attribute?.fieldName,
      'defaultValue',
      `${tagName} live attribute`
    );
  }
});

test('the CEM chart projection preserves writable chart vocabularies and narrows only the runtime-locked histogram', async () => {
  const plugin = cemConfig.plugins.find(
    ({ name }) => name === 'lr-locked-chart-type-defaults'
  );
  assert.ok(
    plugin?.packageLinkPhase,
    'the locked chart type projection plugin is installed'
  );

  const defaultTypes = new Map([
    ['lr-bar-chart', 'bar'],
    ['lr-bubble-chart', 'bubble'],
    ['lr-doughnut-chart', 'doughnut'],
    ['lr-line-chart', 'line'],
    ['lr-pie-chart', 'pie'],
    ['lr-polar-area-chart', 'polarArea'],
    ['lr-radar-chart', 'radar'],
    ['lr-scatter-chart', 'scatter'],
  ]);
  const chartTypeValues = [
    { name: 'line' },
    { name: 'bar' },
    { name: 'scatter' },
    { name: 'pie' },
    { name: 'doughnut' },
    { name: 'radar' },
    { name: 'polarArea' },
    { name: 'bubble' },
  ];
  const declaration = (tagName) => ({
    kind: 'class',
    name: tagName,
    tagName,
    customElement: true,
    members: [
      {
        kind: 'field',
        name: 'type',
        type: { text: 'LyraChartType' },
        default: "'bar'",
        inheritedFrom: { name: 'LyraChart' },
      },
    ],
    attributes: [
      {
        name: 'type',
        fieldName: 'type',
        type: { text: 'LyraChartType' },
        default: "'bar'",
      },
    ],
  });
  const synthetic = {
    modules: [
      {
        path: 'synthetic.ts',
        declarations: [
          ...[...defaultTypes.keys()].map(declaration),
          declaration('lr-histogram'),
          declaration('lr-chart'),
          declaration('lr-lite-chart'),
        ],
      },
    ],
  };

  plugin.packageLinkPhase({ customElementsManifest: synthetic });
  const aliases = readTypeAliases(path.join(packageDir, 'src'));
  for (const [tagName, type] of defaultTypes) {
    const projected = synthetic.modules[0].declarations.find(
      (candidate) => candidate.tagName === tagName
    );
    const member = projected.members.find(({ name }) => name === 'type');
    const attribute = projected.attributes.find(({ name }) => name === 'type');
    assert.equal(member.default, `'${type}'`, `${tagName} member default`);
    assert.equal(member.type.text, 'LyraChartType', `${tagName} member type`);
    assert.equal(
      attribute.default,
      `'${type}'`,
      `${tagName} attribute default`
    );
    assert.equal(attribute.type.text, 'LyraChartType', `${tagName} attribute type`);
    assert.deepEqual(
      htmlDataValues(attribute.type.text, aliases),
      chartTypeValues,
      `${tagName} HTML editor value`
    );
    assert.deepEqual(
      webTypesValue(attribute.type.text, aliases),
      {
        type: [
          "'line'",
          "'bar'",
          "'scatter'",
          "'pie'",
          "'doughnut'",
          "'radar'",
          "'polarArea'",
          "'bubble'",
        ],
      },
      `${tagName} web-types value`
    );
  }
  const histogram = synthetic.modules[0].declarations.find(
    (candidate) => candidate.tagName === 'lr-histogram'
  );
  assert.equal(
    histogram.members.find(({ name }) => name === 'type').type.text,
    "'bar'"
  );
  assert.equal(
    histogram.members.find(({ name }) => name === 'type').default,
    "'bar'"
  );
  assert.equal(
    histogram.attributes.find(({ name }) => name === 'type').type.text,
    "'bar'"
  );
  assert.deepEqual(
    htmlDataValues(
      histogram.attributes.find(({ name }) => name === 'type').type.text,
      aliases
    ),
    [{ name: 'bar' }]
  );
  assert.deepEqual(
    webTypesValue(
      histogram.attributes.find(({ name }) => name === 'type').type.text,
      aliases
    ),
    { type: ["'bar'"] }
  );
  for (const tagName of ['lr-chart', 'lr-lite-chart']) {
    const untouched = synthetic.modules[0].declarations.find(
      (candidate) => candidate.tagName === tagName
    );
    assert.equal(
      untouched.members.find(({ name }) => name === 'type').default,
      "'bar'"
    );
    assert.equal(
      untouched.members.find(({ name }) => name === 'type').type.text,
      'LyraChartType'
    );
    assert.equal(
      untouched.attributes.find(({ name }) => name === 'type').default,
      "'bar'"
    );
    assert.equal(
      untouched.attributes.find(({ name }) => name === 'type').type.text,
      'LyraChartType'
    );
  }

  const once = structuredClone(synthetic);
  plugin.packageLinkPhase({ customElementsManifest: synthetic });
  assert.deepEqual(synthetic, once, 'running the projection twice is a no-op');

  const liveManifest = await liveGeneratedManifest();
  for (const [tagName, type] of defaultTypes) {
    const projected = liveManifest.modules
      .flatMap((module) => module.declarations ?? [])
      .find((candidate) => candidate.tagName === tagName);
    const member = projected.members.find(({ name }) => name === 'type');
    const attribute = projected.attributes.find(({ name }) => name === 'type');
    assert.equal(member.default, `'${type}'`, `${tagName} live member default`);
    assert.equal(member.type.text, 'LyraChartType', `${tagName} live member type`);
    assert.equal(
      attribute.default,
      `'${type}'`,
      `${tagName} live attribute default`
    );
    assert.equal(
      attribute.type.text,
      'LyraChartType',
      `${tagName} live attribute type`
    );
    assert.deepEqual(
      htmlDataValues(attribute.type.text, aliases),
      chartTypeValues,
      `${tagName} live HTML editor values`
    );
  }
  const liveHistogram = liveManifest.modules
    .flatMap((module) => module.declarations ?? [])
    .find((candidate) => candidate.tagName === 'lr-histogram');
  assert.equal(
    liveHistogram.members.find(({ name }) => name === 'type').type.text,
    "'bar'",
    'lr-histogram live member type'
  );
  assert.equal(
    liveHistogram.members.find(({ name }) => name === 'type').default,
    "'bar'",
    'lr-histogram live member default'
  );
  assert.equal(
    liveHistogram.attributes.find(({ name }) => name === 'type').type.text,
    "'bar'",
    'lr-histogram live attribute type'
  );
  assert.deepEqual(
    htmlDataValues(
      liveHistogram.attributes.find(({ name }) => name === 'type').type.text,
      aliases
    ),
    [{ name: 'bar' }],
    'lr-histogram live HTML editor value'
  );
});

test('chart optional-peer attribution follows only reachable loader capabilities', () => {
  const packageJson = readJson('package.json');
  const peersFor = (registrationModule) =>
    optionalPeersForComponent({ registrationModule }, packageJson);

  assert.deepEqual(
    peersFor('src/components/lr-box-plot.ts'),
    ['@sgratzl/chartjs-chart-boxplot', 'chart.js'],
    'box plots load Chart.js core and their box-plot controller, not unrelated chart features'
  );
  assert.deepEqual(
    peersFor('src/components/lr-chart.ts'),
    ['chart.js', 'chartjs-plugin-annotation', 'chartjs-plugin-datalabels', 'chartjs-plugin-zoom'],
    'the configurable Chart.js wrapper retains its reachable feature peers'
  );
});

test('combobox option-html sanitizer reaches only composites that forward a source', () => {
  const packageJson = readJson('package.json');
  const peersFor = (registrationModule) =>
    optionalPeersForComponent({ registrationModule }, packageJson);

  assert.ok(
    peersFor('src/components/lr-combobox.ts').includes('dompurify'),
    'the combobox itself sanitizes source rows carrying html through the optional dompurify peer'
  );
  for (const tag of ['lr-condition-builder', 'lr-filter-bar', 'lr-country-picker']) {
    assert.ok(
      !peersFor(`src/components/${tag}.ts`).includes('dompurify'),
      `${tag} composes a combobox without forwarding a source, so it cannot reach its sanitizer`
    );
  }
});

test('interchangeable optional-peer groups cover exactly the peers a component loads', () => {
  const packageJson = readJson('package.json');
  const peers = optionalPeersForComponent({ registrationModule: 'src/components/lr-spreadsheet-viewer.ts' }, packageJson);
  assert.deepEqual(peers, ['fflate', 'saxes', 'xlsx'], 'the viewer loads SheetJS and both built-in reader peers');
  assert.deepEqual(
    optionalPeerAlternativesForComponent('lr-spreadsheet-viewer', peers),
    [['fflate', 'saxes'], ['xlsx']],
    'SheetJS alone, or fflate with saxes, satisfies the spreadsheet viewer'
  );
  assert.equal(optionalPeerAlternativesForComponent('lr-email-viewer', ['dompurify', 'postal-mime']), null);
  const table = { 'lr-x': [['a'], ['c', 'b']] };
  assert.deepEqual(optionalPeerAlternativesForComponent('lr-x', ['c', 'a', 'b'], table), [['a'], ['b', 'c']]);
  for (const [groups, discovered, reason] of [
    [[['a'], ['b']], ['a', 'b', 'c'], 'a discovered peer outside every group'],
    [[['a'], ['b', 'c']], ['a', 'b'], 'a group naming a peer the component no longer loads'],
    [[['a', 'b']], ['a', 'b'], 'a single group'],
    [[['a'], []], ['a'], 'an empty group'],
    [[['a', 'a'], ['b']], ['a', 'b'], 'a repeated peer'],
  ]) {
    assert.throws(() => optionalPeerAlternativesForComponent('lr-x', discovered, { 'lr-x': groups }), /lr-x/, reason);
  }
});

test('enhancement peers are a reviewed part of the peers a component loads', () => {
  const packageJson = readJson('package.json');
  const needs = (tag) => {
    const peers = optionalPeersForComponent({ registrationModule: `src/components/${tag}.ts` }, packageJson);
    const extras = optionalPeerEnhancementsForComponent(tag, peers) ?? [];
    return optionalPeerAlternativesForComponent(tag, peers) ?? peers.filter((peer) => !extras.includes(peer));
  };
  for (const tag of ['lr-icon', 'lr-icon-button', 'lr-combobox', 'lr-description-list', 'lr-help', 'lr-image-viewer',
    'lr-video', 'lr-video-playlist', 'lr-data-view', 'lr-code-block', 'lr-dashboard-grid', 'lr-chart-3d']) {
    assert.deepEqual(needs(tag), [], `${tag} works without any optional peer`);
  }
  assert.deepEqual(needs('lr-map'), [['@aceshooting/lyra-map'], ['maplibre-gl']]);
  assert.deepEqual(needs('lr-geojson-viewer'), ['maplibre-gl']);
  assert.deepEqual(needs('lr-line-chart'), ['chart.js']);
  assert.deepEqual(needs('lr-markdown-core'), ['dompurify', 'marked']);
  assert.deepEqual(needs('lr-graph'), ['d3-drag', 'd3-force', 'd3-selection', 'd3-zoom']);
  assert.deepEqual(needs('lr-model-viewer'), ['@aceshooting/lyra-3d']);
  assert.deepEqual(needs('lr-svg-viewer'), ['dompurify']);
  assert.equal(optionalPeerEnhancementsForComponent('lr-svg-viewer', ['dompurify']), null);
  assert.deepEqual(optionalPeerEnhancementsForComponent('lr-x', ['a', 'b', 'c'], { 'lr-x': ['c', 'a'] }), ['a', 'c']);
  for (const peers of [[], ['a', 'a'], ['gone']]) {
    assert.throws(() => optionalPeerEnhancementsForComponent('lr-x', ['a'], { 'lr-x': peers }), /lr-x/);
  }
  const groups = { 'lr-x': [['a'], ['b']] };
  assert.deepEqual(optionalPeerAlternativesForComponent('lr-x', ['a', 'b', 'c'], groups, { 'lr-x': ['c'] }), [['a'], ['b']]);
  assert.throws(() => optionalPeerAlternativesForComponent('lr-x', ['a', 'b', 'c'], groups, {}), /lr-x/);
});

test('the inventory contract accepts only alternatives that cover exactly the optional peers', () => {
  const inventory = readJson('scripts/fixtures/component-inventory.json');
  const viewer = inventory.components.find((component) => component.tag === 'lr-spreadsheet-viewer');
  const findingsFor = (patch) => {
    const copy = structuredClone(inventory);
    Object.assign(copy.components.find((component) => component.tag === 'lr-spreadsheet-viewer'), patch);
    return validateInventory(copy, {
      upstreamTags: readJson('scripts/fixtures/upstream-tags.json'),
      lyraManifest: expandLyraInventoryManifest(readJson('custom-elements.json')),
    }).filter((finding) => finding.includes('optionalPeerAlternatives'));
  };
  assert.ok(viewer, 'the inventory lists the spreadsheet viewer');
  assert.deepEqual(findingsFor({ optionalPeers: ['fflate', 'saxes', 'xlsx'], optionalPeerAlternatives: [['fflate', 'saxes'], ['xlsx']] }), []);
  assert.equal(findingsFor({ optionalPeers: ['fflate', 'saxes', 'xlsx'], optionalPeerAlternatives: [['xlsx']] }).length, 1);
  assert.equal(findingsFor({ optionalPeers: ['fflate', 'saxes', 'xlsx'], optionalPeerAlternatives: [['fflate'], ['xlsx']] }).length, 1);
  assert.equal(findingsFor({ optionalPeers: ['xlsx'], optionalPeerAlternatives: 'xlsx' }).length, 1);
  const extra = { optionalPeers: ['dompurify', 'fflate', 'saxes', 'xlsx'], optionalPeerAlternatives: [['fflate', 'saxes'], ['xlsx']] };
  assert.equal(findingsFor(extra).length, 1);
  assert.deepEqual(findingsFor({ ...extra, optionalPeerEnhancements: ['dompurify'] }), []);
});

test('comment examples do not create optional-peer prerequisites', () => {
  const packageJson = readJson('package.json');
  const peersFor = (registrationModule) =>
    optionalPeersForComponent({ registrationModule }, packageJson);

  assert.deepEqual(
    peersFor('src/components/lr-phone-input.ts'),
    [],
    'phone-input accepts a consumer-built adapter but imports no phone-number peer itself'
  );
  assert.deepEqual(
    peersFor('src/components/lr-flag.ts'),
    [],
    'flag-peer entry points, not the base flag registration, import the flags package'
  );
  assert.deepEqual(
    peersFor('src/components/lr-locale-picker.ts'),
    [],
    'locale-picker remains usable without the separately registered flags package'
  );
});

test('optional-peer parsing ignores imports written only in comments, examples, strings, and types', () => {
  assert.deepEqual(
    runtimeModuleSpecifiers(
      `
        /** @example import('comment-only-peer/example') */
        // import value from 'line-comment-peer';
        const prose = "import('string-only-peer')";
        import type { TypeOnly } from 'type-only-peer';
        export type { OtherType } from 'export-type-only-peer';
        import { runtime } from 'runtime-peer/subpath';
        const lazy = () => import('lazy-runtime-peer');
      `,
      'optional-peer-fixture.ts'
    ),
    ['runtime-peer/subpath', 'lazy-runtime-peer']
  );
});

test('HTML comment endings do not hide following composed-icon capabilities', () => {
  for (const comment of ['<!-- hidden -->', '<!-- hidden --!>', '<!-->', '<!--->']) {
    const source = 'class View { render() { return html`' + comment
      + '<lr-icon .src=${this.src}></lr-icon>`; } }';
    assert.equal(sourceForwardsRemoteIconCapability(source, new Set(['src']), 'icon.ts'), true, comment);
  }
});

test('composed-icon capability evidence requires an actual author-settable remote binding', () => {
  assert.equal(
    sourceForwardsRemoteIconCapability(
      `
        class SyntheticViewer {
          render() {
            return html\`<lr-icon .src=\${this.remoteArtwork}></lr-icon>\`;
          }
        }
      `,
      new Set(['remoteArtwork']),
      'synthetic-viewer.ts'
    ),
    true,
    'a differently named public property bound to the child src forwards remote capability'
  );
  assert.equal(
    sourceForwardsRemoteIconCapability(
      `
        class SyntheticToolbar {
          render() {
            return html\`<lr-icon-button library=\${this.brandGlyphs}></lr-icon-button>\`;
          }
        }
      `,
      new Set(['brandGlyphs']),
      'synthetic-toolbar.ts'
    ),
    true,
    'a differently named public property bound to the child library forwards remote capability'
  );
  assert.equal(
    sourceForwardsRemoteIconCapability(
      `
        class ProseBeforeIcon {
          render() {
            return html\`<p>Here's the icon</p><lr-icon .src=\${this.src}></lr-icon>\`;
          }
        }
      `,
      new Set(['src']),
      'prose-before-icon.ts'
    ),
    true,
    'an apostrophe in ordinary template text cannot hide a later live icon binding'
  );
  assert.equal(
    sourceForwardsRemoteIconCapability(
      `
        class QuotedAttributeBeforeIcon {
          render() {
            return html\`<p title="Here's \${this.copy}">Preview</p><lr-icon .src=\${this.src}></lr-icon>\`;
          }
        }
      `,
      new Set(['src']),
      'quoted-attribute-before-icon.ts'
    ),
    true,
    'quoted-attribute state survives an earlier interpolation and ends with its start tag'
  );
  assert.equal(
    sourceForwardsRemoteIconCapability(
      `
        class FixedGlyphWithUnrelatedSource {
          render() {
            void this.src;
            return html\`<lr-icon name="search"></lr-icon>\`;
          }
        }
      `,
      new Set(['src']),
      'fixed-glyph.ts'
    ),
    false,
    'merely declaring or reading a public src property is not forwarding evidence'
  );
  assert.equal(
    sourceForwardsRemoteIconCapability(
      `
        class NativeImage {
          render() {
            return html\`<img .src=\${this.remoteArtwork}>\`;
          }
        }
      `,
      new Set(['remoteArtwork']),
      'native-image.ts'
    ),
    false,
    'a remote binding on an unrelated element is not composed-icon forwarding evidence'
  );
  assert.equal(
    sourceForwardsRemoteIconCapability(
      `
        const internalLibrary = 'system';
        const render = () => html\`<lr-icon .library=\${internalLibrary}></lr-icon>\`;
      `,
      new Set(['brandGlyphs']),
      'internal-icon.ts'
    ),
    false,
    'an internal binding that reads no author-settable property does not expose the capability'
  );
  assert.equal(
    sourceForwardsRemoteIconCapability(
      `
        class CommentedOutIcon {
          render() {
            return html\`<!-- <lr-icon .src=\${this.src}></lr-icon> -->\`;
          }
        }
      `,
      new Set(['src']),
      'commented-out-icon.ts'
    ),
    false,
    'an icon-like binding inside an HTML comment is not a live composed capability'
  );
  assert.equal(
    sourceForwardsRemoteIconCapability(
      `
        class InterpolatedComment {
          render() {
            return html\`<!-- \${this.src}<lr-icon .src=\${this.src}></lr-icon> -->\`;
          }
        }
      `,
      new Set(['src']),
      'interpolated-comment.ts'
    ),
    false,
    'HTML-comment state survives earlier interpolations in the same template'
  );
  assert.equal(
    sourceForwardsRemoteIconCapability(
      `
        class TextareaExample {
          render() {
            return html\`<textarea><lr-icon .src=\${this.src}></lr-icon></textarea>\`;
          }
        }
      `,
      new Set(['src']),
      'textarea-example.ts'
    ),
    false,
    'icon-like source text inside a raw-text element is not a live start tag'
  );
  assert.equal(
    sourceForwardsRemoteIconCapability(
      `
        class LegacyRawTextExample {
          render() {
            return html\`<xmp/><lr-icon .src=\${this.src}></lr-icon>\`;
          }
        }
      `,
      new Set(['src']),
      'legacy-raw-text-example.ts'
    ),
    false,
    'a slash cannot self-close a legacy HTML raw-text container and expose hidden markup'
  );
});

test('composed registrations inherit optional peers only when the parent forwards their capability', () => {
  const packageJson = readJson('package.json');
  const peersFor = (registrationModule) =>
    optionalPeersForComponent({ registrationModule }, packageJson);

  // Positive case: video and video-playlist forward an author-settable `iconLibrary` straight
  // into their composed `<lr-icon library=${...}>`, which a registered resolver can route through
  // the same sanitized-fetch path a direct `src` uses -- so they DO inherit the icon's peer.
  // Video also owns the optional panorama renderer, so its own 3D companion peer is listed too.
  assert.deepEqual(
    peersFor('src/components/lr-video.ts'),
    ['@aceshooting/lyra-3d', 'dompurify'],
    'video forwards iconLibrary to every composed icon and therefore retains sanitizer capability'
  );
  assert.deepEqual(
    peersFor('src/components/lr-video-playlist.ts'),
    ['dompurify'],
    'video-playlist forwards iconLibrary but never a projection, so its video cannot load the 3D renderer'
  );
  assert.ok(
    peersFor(
      'src/components/lr-knowledge-graph-explorer.ts'
    ).includes('@aceshooting/lyra-3d'),
    'the knowledge-graph explorer forwards its engine preference into the composed graph'
  );
  assert.deepEqual(
    peersFor('src/components/lr-command-palette.ts'),
    [],
    'a fixed built-in search glyph does not expose the icon remote-source capability'
  );
  assert.deepEqual(
    peersFor('src/components/lr-condition-builder.ts'),
    [],
    'a fixed built-in remove glyph does not expose the icon-button remote-source capability'
  );
});

test('the CEM accessor projection publishes only reviewed runtime defaults and reflection', () => {
  const plugin = cemConfig.plugins.find(
    ({ name }) => name === 'lr-accessor-runtime-contracts'
  );
  assert.ok(
    plugin?.packageLinkPhase,
    'the accessor runtime projection plugin is installed'
  );

  const field = (name, type = 'string', readonly) => ({
    kind: 'field',
    name,
    type: { text: type },
    ...(readonly === undefined ? {} : { readonly }),
  });
  const attribute = (name, fieldName) => ({
    name,
    fieldName,
    type: { text: 'string' },
  });
  const synthetic = {
    modules: [
      {
        path: 'synthetic.ts',
        declarations: [
          ...[...ACCESSOR_RUNTIME_CONTRACTS].map(([tagName, contract]) => ({
            kind: 'class',
            name: tagName,
            tagName,
            members: Object.keys(contract).map((name) =>
              field(
                name,
                name === 'dragging' ? 'boolean' : 'string',
                name === 'dragging' ? true : undefined
              )
            ),
            attributes: Object.entries(contract)
              .filter(
                ([, metadata]) =>
                  metadata.attribute && !metadata.createAttribute
              )
              .map(([name, metadata]) => attribute(metadata.attribute, name)),
          })),
          {
            kind: 'class',
            name: 'Unrelated',
            tagName: 'lr-unrelated',
            members: [field('disabled', 'boolean')],
          },
        ],
      },
    ],
  };

  plugin.packageLinkPhase({ customElementsManifest: synthetic });
  const declaration = (tagName) =>
    synthetic.modules[0].declarations.find(
      (entry) => entry.tagName === tagName
    );
  const member = (tagName, name) =>
    declaration(tagName).members.find((entry) => entry.name === name);
  const projectedAttribute = (tagName, name) =>
    declaration(tagName).attributes.find((entry) => entry.name === name);

  for (const [tagName, contract] of ACCESSOR_RUNTIME_CONTRACTS) {
    for (const [name, metadata] of Object.entries(contract)) {
      assert.equal(
        member(tagName, name).default,
        metadata.default,
        `${tagName}.${name} default`
      );
      if (metadata.attribute) {
        assert.equal(
          projectedAttribute(tagName, metadata.attribute).default,
          metadata.default,
          `${tagName}[${metadata.attribute}] default`
        );
      }
    }
  }

  assert.equal(member('lr-combobox', 'inputValue').default, "''");
  assert.equal(member('lr-combobox', 'maxOptionsVisible').default, '3');
  assert.equal(member('lr-combobox', 'autocorrect').default, 'true');
  assert.equal(member('lr-input', 'autocorrect').default, 'true');
  assert.equal(member('lr-textarea', 'autocorrect').default, 'true');
  assert.equal(projectedAttribute('lr-date-input', 'mode').default, "'single'");
  assert.equal(member('lr-file-input', 'files').default, '[]');
  assert.equal(member('lr-file-input', 'name').default, 'null');
  assert.equal(projectedAttribute('lr-popover', 'for').default, "''");
  assert.equal(projectedAttribute('lr-tooltip', 'for').default, "''");
  assert.equal(member('lr-file-input', 'dragging').readonly, true);
  assert.equal(member('lr-file-input', 'dragging').reflects, undefined);
  assert.equal(member('lr-select', 'selectedOptions').readonly, false);
  assert.equal(projectedAttribute('lr-file-input', 'dragging'), undefined);
  assert.equal(
    member('lr-unrelated', 'disabled').default,
    undefined,
    'an unrelated accessor is untouched'
  );

  const once = structuredClone(synthetic);
  plugin.packageLinkPhase({ customElementsManifest: synthetic });
  assert.deepEqual(
    synthetic,
    once,
    'running the accessor projection twice is a no-op'
  );

  const malformed = structuredClone(synthetic);
  const malformedFile = malformed.modules[0].declarations.find(
    ({ tagName }) => tagName === 'lr-file-input'
  );
  malformedFile.members = malformedFile.members.filter(
    ({ name }) => name !== 'files'
  );
  assert.throws(
    () => plugin.packageLinkPhase({ customElementsManifest: malformed }),
    /lr-file-input: accessor projection requires public member files/,
    'a source rename cannot silently leave stale projected metadata behind'
  );
});

test('the live CEM records the pinned Shoelace caret reflection contract', () => {
  const declaration = readJson('custom-elements.json')
    .modules.flatMap((module) => module.declarations ?? [])
    .find(({ tagName }) => tagName === 'lr-button');
  const caret = declaration.members.find(({ name }) => name === 'caret');
  const attribute = declaration.attributes.find(({ name }) => name === 'caret');

  assert.equal(caret.reflects, true);
  assert.equal(attribute.fieldName, 'caret');
});

test('the raw CEM exposes lr-archive-viewer inherited localization inputs', async () => {
  const declaration = (await liveGeneratedManifest()).modules
    .flatMap((module) => module.declarations ?? [])
    .find(({ tagName }) => tagName === 'lr-archive-viewer');

  assert.ok(declaration, 'lr-archive-viewer is present in the generated manifest');
  assert.deepEqual(
    declaration.members
      .filter(({ name }) => name === 'locale' || name === 'strings')
      .map(({ name }) => name),
    ['locale', 'strings'],
    'JetBrains property completion includes both inherited localization inputs'
  );
  assert.equal(
    declaration.attributes.find(({ name }) => name === 'locale')?.fieldName,
    'locale',
    'HTML editor completion includes the inherited locale attribute'
  );
  assert.deepEqual(
    webTypesElementContributions(declaration).js.properties
      .filter(({ name }) => name === 'locale' || name === 'strings')
      .map(({ name }) => name),
    ['locale', 'strings'],
    'the web-types projection exposes both inherited localization properties'
  );
});

test('the CEM inherited-member projection repairs only reviewed runtime inheritance gaps', () => {
  const plugin = cemConfig.plugins.find(
    ({ name }) => name === 'lr-inherited-public-member-contracts'
  );
  assert.ok(
    plugin?.packageLinkPhase,
    'the inherited public-member projection plugin is installed'
  );
  assert.deepEqual(
    [...INHERITED_PUBLIC_MEMBER_CONTRACTS],
    [
      [
        'lr-archive-viewer',
        { sourceClass: 'LyraElement', members: ['locale', 'strings'] },
      ],
      ['lr-drawer', { sourceTag: 'lr-dialog', members: ['modal'] }],
      [
        'lr-tag',
        {
          sourceTag: 'lr-badge',
          members: ['size', 'variant'],
          memberTypes: { variant: 'TagVariant' },
        },
      ],
    ]
  );

  // Exercise event repair without keeping a retired production tag in the reviewed map.
  const targetTag = 'lr-test-event-target';
  assert.equal(INHERITED_PUBLIC_MEMBER_CONTRACTS.has(targetTag), false);
  INHERITED_PUBLIC_MEMBER_CONTRACTS.set(targetTag, {
    sourceTag: 'lr-test-event-source',
    events: ['lr-anchor-result'],
  });
  try {
    const synthetic = {
      modules: [
        {
          path: 'internal/lyra-element.ts',
          declarations: [
            {
              kind: 'class',
              name: 'LyraElement',
              members: [
                {
                  kind: 'field',
                  name: 'locale',
                  type: { text: 'string' },
                  attribute: 'locale',
                  reflects: true,
                },
                {
                  kind: 'field',
                  name: 'strings',
                  type: { text: 'LyraLocaleStrings' },
                },
              ],
              attributes: [
                {
                  name: 'locale',
                  fieldName: 'locale',
                  type: { text: 'string' },
                },
              ],
            },
          ],
        },
        {
          path: 'archive-viewer.class.ts',
          declarations: [
            {
              kind: 'class',
              name: 'LyraArchiveViewer',
              tagName: 'lr-archive-viewer',
              members: [],
              attributes: [],
            },
          ],
        },
        {
          path: 'dialog.class.ts',
          declarations: [
            {
              kind: 'class',
              name: 'LyraDialog',
              tagName: 'lr-dialog',
              members: [
                {
                  kind: 'field',
                  name: 'modal',
                  readonly: true,
                  type: { text: 'LyraDialogModalController' },
                },
              ],
            },
          ],
        },
        {
          path: 'drawer.class.ts',
          declarations: [
            {
              kind: 'class',
              name: 'LyraDrawer',
              tagName: 'lr-drawer',
              members: [],
            },
          ],
        },
        {
          path: 'badge.class.ts',
          declarations: [
            {
              kind: 'class',
              name: 'LyraBadge',
              tagName: 'lr-badge',
              members: [
                {
                  kind: 'field',
                  name: 'size',
                  type: { text: 'BadgeSize' },
                  attribute: 'size',
                },
                {
                  kind: 'field',
                  name: 'variant',
                  type: { text: 'BadgeVariant' },
                  attribute: 'variant',
                },
              ],
              attributes: [
                { name: 'size', fieldName: 'size', type: { text: 'BadgeSize' } },
                {
                  name: 'variant',
                  fieldName: 'variant',
                  type: { text: 'BadgeVariant' },
                },
              ],
            },
          ],
        },
        {
          path: 'tag.class.ts',
          declarations: [
            {
              kind: 'class',
              name: 'LyraTag',
              tagName: 'lr-tag',
              members: [],
              attributes: [],
            },
          ],
        },
        {
          path: 'event-source.class.ts',
          declarations: [
            {
              kind: 'class',
              name: 'SyntheticEventSource',
              tagName: 'lr-test-event-source',
              events: [
                {
                  name: 'lr-anchor-result',
                  type: { text: 'CustomEvent<AnchorResultDetail>' },
                  description: 'Reports whether the anchor was found.',
                },
              ],
            },
          ],
        },
        {
          path: 'event-target.class.ts',
          declarations: [
            {
              kind: 'class',
              name: 'SyntheticEventTarget',
              tagName: 'lr-test-event-target',
              superclass: {
                name: 'SyntheticEventSource',
                module: 'event-source.class.ts',
              },
              events: [
                {
                  name: 'lr-anchor-result',
                  inheritedFrom: {
                    name: 'SyntheticEventSource',
                    module: 'event-source.class.ts',
                  },
                },
              ],
            },
          ],
        },
        {
          path: 'unrelated.ts',
          declarations: [
            {
              kind: 'class',
              name: 'Unrelated',
              tagName: 'lr-unrelated',
              members: [],
            },
          ],
        },
      ],
    };

    plugin.packageLinkPhase({ customElementsManifest: synthetic });
    const archive = synthetic.modules.find(
      ({ path }) => path === 'archive-viewer.class.ts'
    ).declarations[0];
    assert.deepEqual(
      archive.members.map(({ name }) => name),
      ['locale', 'strings']
    );
    assert.deepEqual(archive.attributes, [
      {
        name: 'locale',
        fieldName: 'locale',
        type: { text: 'string' },
        inheritedFrom: {
          name: 'LyraElement',
          module: 'internal/lyra-element.ts',
        },
      },
    ]);
    const drawer = synthetic.modules.find(
      ({ path }) => path === 'drawer.class.ts'
    ).declarations[0];
    assert.deepEqual(drawer.members[0], {
      kind: 'field',
      name: 'modal',
      readonly: true,
      type: { text: 'LyraDialogModalController' },
      inheritedFrom: { name: 'LyraDialog', module: 'dialog.class.ts' },
    });
    const tag = synthetic.modules.find(({ path }) => path === 'tag.class.ts')
      .declarations[0];
    assert.equal(
      tag.members.find(({ name }) => name === 'size').type.text,
      'BadgeSize'
    );
    assert.equal(
      tag.members.find(({ name }) => name === 'variant').type.text,
      'TagVariant'
    );
    assert.equal(
      tag.attributes.find(({ name }) => name === 'size').type.text,
      'BadgeSize'
    );
    assert.equal(
      tag.attributes.find(({ name }) => name === 'variant').type.text,
      'TagVariant'
    );
    const eventTarget = synthetic.modules.find(
      ({ path }) => path === 'event-target.class.ts'
    ).declarations[0];
    assert.deepEqual(eventTarget.events, [
      {
        name: 'lr-anchor-result',
        type: { text: 'CustomEvent<AnchorResultDetail>' },
        description: 'Reports whether the anchor was found.',
      },
    ]);
    const compactEventTarget = compactManifest(synthetic).modules.find(
      ({ path }) => path === 'event-target.class.ts'
    ).declarations[0];
    assert.deepEqual(
      compactEventTarget.events,
      eventTarget.events,
      'the projected inherited event survives published-manifest compaction'
    );
    assert.deepEqual(
      synthetic.modules.find(({ path }) => path === 'unrelated.ts')
        .declarations[0].members,
      []
    );

    const once = structuredClone(synthetic);
    plugin.packageLinkPhase({ customElementsManifest: synthetic });
    assert.deepEqual(
      synthetic,
      once,
      'running the inherited-member projection twice is a no-op'
    );

    const malformed = structuredClone(synthetic);
    malformed.modules.find(
      ({ path }) => path === 'dialog.class.ts'
    ).declarations[0].members = [];
    malformed.modules.find(
      ({ path }) => path === 'drawer.class.ts'
    ).declarations[0].members = [];
    assert.throws(
      () => plugin.packageLinkPhase({ customElementsManifest: malformed }),
      /lr-drawer: inherited-member projection requires lr-dialog\.modal/
    );

    const malformedEvent = structuredClone(synthetic);
    malformedEvent.modules.find(
      ({ path }) => path === 'event-source.class.ts'
    ).declarations[0].events = [];
    assert.throws(
      () => plugin.packageLinkPhase({ customElementsManifest: malformedEvent }),
      /lr-test-event-target: inherited-member projection requires lr-test-event-source#lr-anchor-result/,
      'an event rename cannot silently leave stale alias metadata behind'
    );

    const malformedLocalization = structuredClone(synthetic);
    malformedLocalization.modules.find(
      ({ path }) => path === 'internal/lyra-element.ts'
    ).declarations[0].members = [];
    malformedLocalization.modules.find(
      ({ path }) => path === 'archive-viewer.class.ts'
    ).declarations[0].members = [];
    assert.throws(
      () =>
        plugin.packageLinkPhase({
          customElementsManifest: malformedLocalization,
        }),
      /lr-archive-viewer: inherited-member projection requires LyraElement\.locale/,
      'a shared localization rename cannot silently leave stale archive metadata behind'
    );
  } finally {
    INHERITED_PUBLIC_MEMBER_CONTRACTS.delete(targetTag);
  }

});

test('the CEM event projection preserves every concrete source EventMap schema', async () => {
  const plugin = cemConfig.plugins.find(
    ({ name }) => name === 'lr-event-runtime-contracts'
  );
  assert.ok(
    plugin?.packageLinkPhase,
    'the event runtime projection plugin is installed'
  );

  const synthetic = {
    modules: [
      {
        path: 'synthetic.ts',
        declarations: [
          ...[...EVENT_RUNTIME_CONTRACTS].map(([tagName, contract]) => ({
            kind: 'class',
            name: tagName,
            tagName,
            events: Object.keys(contract).map((name) => ({ name })),
          })),
          {
            kind: 'class',
            name: 'Unrelated',
            tagName: 'lr-unrelated',
            events: [{ name: 'change' }],
          },
        ],
      },
    ],
  };

  plugin.packageLinkPhase({ customElementsManifest: synthetic });
  for (const [tagName, contract] of EVENT_RUNTIME_CONTRACTS) {
    const declaration = synthetic.modules[0].declarations.find(
      (entry) => entry.tagName === tagName
    );
    for (const [name, type] of Object.entries(contract)) {
      assert.equal(
        declaration.events.find((event) => event.name === name).type.text,
        type,
        `${tagName}#${name}`
      );
    }
  }
  assert.equal(
    synthetic.modules[0].declarations.find(
      ({ tagName }) => tagName === 'lr-unrelated'
    ).events[0].type,
    undefined,
    'an unrelated event is untouched'
  );

  const once = structuredClone(synthetic);
  plugin.packageLinkPhase({ customElementsManifest: synthetic });
  assert.deepEqual(
    synthetic,
    once,
    'running the event projection twice is a no-op'
  );

  const malformed = structuredClone(synthetic);
  const malformedInput = malformed.modules[0].declarations.find(
    ({ tagName }) => tagName === 'lr-input'
  );
  malformedInput.events = malformedInput.events.filter(
    ({ name }) => name !== 'input'
  );
  assert.throws(
    () => plugin.packageLinkPhase({ customElementsManifest: malformed }),
    /lr-input: event projection requires public event input/,
    'a source event rename cannot silently leave stale projected metadata behind'
  );

  const missingDeclaration = structuredClone(synthetic);
  missingDeclaration.modules[0].declarations =
    missingDeclaration.modules[0].declarations.filter(
      ({ tagName }) => tagName !== 'lr-input'
    );
  assert.throws(
    () =>
      plugin.packageLinkPhase({ customElementsManifest: missingDeclaration }),
    /lr-input: event projection requires component declaration/,
    'a component rename or removal cannot silently leave stale projected metadata behind'
  );

  const liveManifest = expandManifestInheritance(
    (await liveGeneratedManifest())
  );
  const sourceContracts = sourceEventTypeContracts(liveManifest, packageDir);
  const declarations = new Map(
    liveManifest.modules
      .flatMap((module) => module.declarations ?? [])
      .filter(({ tagName }) => tagName)
      .map((declaration) => [declaration.tagName, declaration])
  );
  for (const [tagName, contract] of sourceContracts) {
    const declaration = declarations.get(tagName);
    for (const [name, type] of Object.entries(contract)) {
      assert.equal(
        declaration?.events?.find((event) => event.name === name)?.type?.text,
        type,
        `${tagName}#${name} live EventMap projection`
      );
    }
  }

  const inventory = readJson('scripts', 'fixtures', 'component-inventory.json');
  const upstreamComponents = new Map(
    Object.values(inventory.upstreams)
      .flatMap(({ components }) => components)
      .map((component) => [component.tag, component])
  );
  const liveTargets = new Map(
    normalizeManifest(liveManifest, { ecosystem: 'lyra' }).map((component) => [
      component.tag,
      component,
    ])
  );
  const eventDrift = [];
  const reviewedEventDrift = [];
  for (const mapping of inventory.mappings) {
    // A deliberately unmirrored tag has no target surface to compare.
    if (mapping.classification === 'unsupported' && mapping.targetTag === null) continue;
    const upstream = upstreamComponents.get(mapping.upstreamTag);
    const target = liveTargets.get(mapping.targetTag);
    assert.ok(
      upstream,
      `${mapping.upstreamTag} must have a pinned public surface`
    );
    assert.ok(
      target,
      `${mapping.upstreamTag} must resolve ${mapping.targetTag} in the live manifest`
    );
    const findings = compareMappedSurfaces(upstream.surface, target.surface, {
      upstreamPrefix: mapping.upstream === 'webawesome' ? 'wa-' : 'sl-',
      rewrites: mapping.rewrites,
      normalizations: reviewedMappingNormalizations(mapping.upstreamTag),
    }).filter(({ section }) => section === 'events');
    eventDrift.push(
      ...findings.map((finding) => ({
        upstreamTag: mapping.upstreamTag,
        ...finding,
      }))
    );
    reviewedEventDrift.push(
      ...(reviewedMigrationDecision(mapping.upstreamTag)?.expectedDrift ?? [])
        .filter(({ section }) => section === 'events')
        .map((finding) => ({ upstreamTag: mapping.upstreamTag, ...finding }))
    );
  }
  assert.deepEqual(
    eventDrift,
    reviewedEventDrift,
    'every live event schema must match its reviewed upstream mapping or exact warning-required drift'
  );
});

test('source EventMaps provide concrete event schemas for CEM and inventory projection', () => {
  const contracts = sourceEventTypeContracts(
    readJson('custom-elements.json'),
    packageDir
  );
  assert.equal(
    contracts.get('lr-accordion')?.['lr-collapse'],
    'CustomEvent<LyraEventDetailSnapshot<LyraAccordionEventDetail>>'
  );
  assert.equal(
    contracts.get('lr-menu')?.['lr-select'],
    'CustomEvent<LyraEventDetailSnapshot<MenuItemSelectDetail>>'
  );
  for (const [tagName, contract] of contracts) {
    for (const [event, type] of Object.entries(contract)) {
      assert.doesNotMatch(type, /\bany\b/u, `${tagName}#${event}`);
      assert.doesNotMatch(
        type,
        /^(?:unknown|CustomEvent\s*<\s*unknown\s*>)$/u,
        `${tagName}#${event}`
      );
    }
  }
});

test('root registration derives from reviewed peer policy without reading generated artifacts', () => {
  assert.equal(
    rootRegistrationPredecessorTag('lr-geojson-viewer'),
    'lr-geojson-view'
  );
  assert.equal(rootRegistrationPredecessorTag('lr-unrelated'), null);
  assert.deepEqual(
    rootRegistrationMetadata(
      { tag: 'lr-new', rootIncluded: false, rootExclusion: 'unreviewed' },
      [],
      'lr-new'
    ),
    { rootIncluded: true, rootExclusion: null },
    'a newly discovered peer-free component is enrolled automatically'
  );
  assert.deepEqual(
    rootRegistrationMetadata(
      { rootIncluded: true, rootExclusion: null },
      ['lazy-peer'],
      'lr-lazy'
    ),
    { rootIncluded: true, rootExclusion: null },
    'a reviewed lazy-peer component remains in the root barrel'
  );
  assert.deepEqual(
    rootRegistrationMetadata(
      { rootIncluded: false, rootExclusion: 'optional-peer-family' },
      ['eager-peer'],
      'lr-opt-in'
    ),
    { rootIncluded: false, rootExclusion: 'optional-peer-family' },
    'a reviewed opt-in peer family remains excluded'
  );
  assert.deepEqual(
    rootRegistrationMetadata(undefined, ['new-peer'], 'lr-unreviewed-peer'),
    { rootIncluded: false, rootExclusion: 'unreviewed' },
    'new peer-bearing components fail closed pending an explicit policy decision'
  );
  assert.throws(
    () =>
      rootRegistrationMetadata(
        { rootIncluded: false, rootExclusion: 'invented' },
        [],
        'lr-bad'
      ),
    /unsupported root exclusion invented/
  );
});

test('the manual wa-video review records the complete public contract independently of Lyra', () => {
  const reviewed = reviewedWebAwesomeVideo();
  assert.equal(reviewed.review.status, 'complete');
  assert.equal(reviewed.surface.properties.length, 16);
  assert.equal(reviewed.surface.slots.length, 10);
  assert.equal(reviewed.surface.methods.length, 11);
  assert.equal(reviewed.surface.events.length, 7);
  assert.equal(reviewed.surface.parts.length, 15);
  assert.equal(reviewed.surface.cssProperties.length, 3);
  assert.equal(
    reviewed.surface.methods.find(({ name }) => name === 'getState')
      ?.overloads[0]?.returnType,
    'unspecified-public-documentation',
    'the rendered public table does not invent an undocumented getState return type'
  );
  assert.deepEqual(
    reviewed.surface.properties
      .filter((property) => property.reflects)
      .map((property) => property.name),
    ['controls', 'muted', 'playing']
  );

  const compatibleLyra = structuredClone(reviewed.surface);
  compatibleLyra.attributes.push({
    name: 'locale',
    property: 'locale',
    type: 'string',
    reflects: true,
    inferred: false,
    deprecated: null,
    hasDefault: true,
    default: '',
  });
  compatibleLyra.properties.push({
    name: 'locale',
    attribute: 'locale',
    type: 'string',
    readonly: false,
    reflects: true,
    deprecated: null,
    hasDefault: true,
    default: '',
  });
  compatibleLyra.methods.push({
    name: 'load',
    overloads: [{ parameters: [], returnType: 'void' }],
  });
  compatibleLyra.native.delegatedMethods.push('load');
  assert.deepEqual(
    compareMappedSurfaces(reviewed.surface, compatibleLyra, {
      upstreamPrefix: 'wa-',
      rewrites: emptyRewrites(),
    }),
    [],
    'documented additive Lyra hardening does not fabricate a rewrite'
  );

  compatibleLyra.attributes.find(
    (attribute) => attribute.name === 'controls'
  ).default = 'full';
  assert.match(
    JSON.stringify(
      compareMappedSurfaces(reviewed.surface, compatibleLyra, {
        upstreamPrefix: 'wa-',
        rewrites: emptyRewrites(),
      })
    ),
    /default-mismatch/,
    'a later Lyra contract divergence still fails the public-doc comparison'
  );
});

test('the manual wa-video-playlist review is complete and comparison-driven', async () => {
  const reviewed = reviewedWebAwesomeVideoPlaylist();
  assert.equal(reviewed.review.status, 'complete');
  assert.deepEqual(
    reviewed.surface.properties.map(
      ({ name, default: defaultValue, reflects }) => ({
        name,
        default: defaultValue,
        reflects,
      })
    ),
    [
      { name: 'controls', default: 'full', reflects: true },
      { name: 'iconLibrary', default: 'system', reflects: false },
    ]
  );
  assert.deepEqual(
    reviewed.surface.slots.map((slot) => slot.name),
    ['']
  );
  assert.deepEqual(
    reviewed.surface.methods.map((method) => method.name),
    ['goTo', 'next', 'previous']
  );
  assert.deepEqual(reviewed.surface.parts.map((part) => part.name).sort(), [
    'base',
    'playlist',
    'playlist-duration',
    'playlist-item',
    'playlist-thumbnail',
    'playlist-title',
    'video-playlist',
  ]);
  assert.match(reviewed.surface.events[0].type, /previousIndex/);
  assert.match(reviewed.surface.events[0].type, /currentIndex/);
  assert.match(
    reviewed.surface.events[0].type,
    /title: string; poster: string; sources: unknown\[\]; tracks: unknown\[\]/
  );

  const liveManifest = expandLyraInventoryManifest(
    (await liveGeneratedManifest())
  );
  const target = normalizeManifest(liveManifest, { ecosystem: 'lyra' }).find(
    (component) => component.tag === 'lr-video-playlist'
  ).surface;
  const rewrites = emptyRewrites();
  rewrites.events.push({ from: 'wa-video-change', to: 'lr-video-change' });
  rewrites.parts.push({ from: 'base', to: 'video-playlist' });
  const normalizations = reviewedMappingNormalizations('wa-video-playlist');
  assert.deepEqual(
    compareMappedSurfaces(reviewed.surface, target, {
      upstreamPrefix: 'wa-',
      rewrites,
      normalizations,
    }),
    [],
    'the deterministic event-prefix rewrite covers the complete reviewed upstream surface'
  );

  const drifted = structuredClone(target);
  drifted.parts = drifted.parts.filter(
    (part) => part.name !== 'playlist-title'
  );
  assert.deepEqual(
    compareMappedSurfaces(reviewed.surface, drifted, {
      upstreamPrefix: 'wa-',
      rewrites,
      normalizations,
    }),
    [{ code: 'missing-part', section: 'parts', member: 'playlist-title' }],
    'a later source divergence fails comparison instead of preserving a forced classification'
  );
});

test('the reviewed QR base-part replacement closes the live generic-prose ambiguity exactly', async () => {
  const inventory = readJson('scripts', 'fixtures', 'component-inventory.json');
  const mapping = inventory.mappings.find(
    ({ upstreamTag }) => upstreamTag === 'wa-qr-code'
  );
  const upstream = inventory.upstreams.webawesome.components.find(
    ({ tag }) => tag === 'wa-qr-code'
  );
  assert.ok(mapping, 'wa-qr-code must have a pinned mapping');
  assert.ok(upstream, 'wa-qr-code must have a pinned public surface');

  const normalizations = reviewedMappingNormalizations('wa-qr-code');
  assert.deepEqual(normalizations.deprecationEquivalences, [
    {
      section: 'parts',
      member: 'base',
      upstreamDeprecated: true,
      upstreamReplacement: null,
      targetDeprecated: false,
      targetReplacement: null,
    },
    {
      section: 'attributes',
      member: 'background',
      upstreamDeprecated: true,
      upstreamReplacement: 'background',
      targetDeprecated: false,
      targetReplacement: null,
    },
    {
      section: 'attributes',
      member: 'fill',
      upstreamDeprecated: true,
      upstreamReplacement: 'color',
      targetDeprecated: false,
      targetReplacement: null,
    },
    {
      section: 'properties',
      member: 'background',
      upstreamDeprecated: true,
      upstreamReplacement: 'background',
      targetDeprecated: false,
      targetReplacement: null,
    },
    {
      section: 'properties',
      member: 'fill',
      upstreamDeprecated: true,
      upstreamReplacement: 'color',
      targetDeprecated: false,
      targetReplacement: null,
    },
  ]);

  const liveManifest = expandLyraInventoryManifest(
    (await liveGeneratedManifest())
  );
  const target = normalizeManifest(liveManifest, { ecosystem: 'lyra' }).find(
    ({ tag }) => tag === mapping.targetTag
  );
  assert.ok(target, `${mapping.targetTag} must exist in the live manifest`);
  assert.deepEqual(
    compareMappedSurfaces(upstream.surface, target.surface, {
      upstreamPrefix: 'wa-',
      rewrites: mapping.rewrites,
      normalizations,
    }).filter(
      ({ section, member }) => section === 'parts' && member === 'base'
    ),
    []
  );
  assert.deepEqual(
    validateMappingNormalizations(
      { ...mapping, normalizations },
      { upstream: upstream.surface, target: target.surface }
    ).filter((finding) =>
      finding.includes('deprecation normalization parts:base')
    ),
    []
  );
});

test('normalization keeps public contracts and rejects analyzer implementation detail', () => {
  const normalized = normalizeDeclaration(
    {
      tagName: 'wa-example',
      customElement: true,
      status: 'stable',
      since: '3.0',
      attributes: [
        {
          name: 'open',
          fieldName: 'open',
          type: { text: 'boolean' },
          default: 'false',
        },
      ],
      members: [
        {
          kind: 'field',
          name: 'open',
          attribute: 'open',
          type: { text: 'boolean' },
          default: 'false',
        },
        {
          kind: 'field',
          name: 'secret',
          privacy: 'private',
          type: { text: 'string' },
        },
        {
          kind: 'field',
          name: 'currentTime',
          type: { text: 'CSSNumberish' },
        },
        {
          kind: 'field',
          name: 'keyframes',
          type: { text: 'Keyframe[] | undefined' },
          default: 'undefined',
        },
        { kind: 'method', name: 'handleClick' },
        { kind: 'method', name: 'render' },
        {
          kind: 'method',
          name: 'addEventListener',
          inheritedFrom: {
            name: 'WebAwesomeElement',
            module: 'internal/webawesome-element.js',
          },
        },
        {
          kind: 'method',
          name: 'show',
          description: 'Shows the component.',
          return: { type: { text: 'Promise<void>' } },
        },
        {
          kind: 'method',
          name: 'hide',
          description:
            'Hides the component without publishing a return contract.',
        },
        {
          kind: 'method',
          name: 'openSubmenu',
          inheritedFrom: {
            name: 'LyraDropdownItem',
            module: 'dropdown-item.class.js',
          },
          return: { type: { text: 'void' } },
        },
        {
          kind: 'method',
          name: 'closeSubmenu',
          inheritedFrom: {
            name: 'LyraDropdownItem',
            module: 'dropdown-item.class.js',
          },
          return: { type: { text: 'void' } },
        },
        {
          kind: 'method',
          name: 'setCustomValidity',
          parameters: [{ name: 'message', default: "''" }],
        },
      ],
      events: [
        {
          name: 'wa-before-open',
          description: 'Cancelable; preventDefault() keeps it closed.',
        },
        { name: 'wa-after-open', description: 'Emitted after opening.' },
        {
          name: 'wa-request',
          description: 'Not cancelable; preventDefault() has no effect.',
        },
        {
          name: 'wa-mixed',
          description:
            'Cancelable for commits and non-cancelable for live feedback.',
        },
      ],
      slots: [{ name: '', description: 'Default content.' }],
      cssParts: [{ name: 'base' }],
      cssProperties: [{ name: '--duration', default: '200ms' }],
      cssStates: [{ name: 'open' }],
    },
    { ecosystem: 'webawesome' }
  );

  assert.deepEqual(
    normalized.attributes.map((entry) => entry.name),
    ['open']
  );
  assert.deepEqual(
    normalized.methods.map((entry) => entry.name),
    ['closeSubmenu', 'hide', 'openSubmenu', 'setCustomValidity', 'show'],
    'reviewed public submenu controls survive inheritedFrom metadata while unreviewed internals do not'
  );
  assert.deepEqual(
    normalized.properties.map((entry) => entry.name),
    ['currentTime', 'keyframes', 'open'],
    'reviewed Web Animations property-only fields remain public without inventing attributes'
  );
  assert.equal(
    normalized.methods.find(({ name }) => name === 'hide').overloads[0]
      .returnType,
    'unspecified-public-documentation',
    'an absent upstream return contract is a wildcard, not an invented unknown return type'
  );
  assert.equal(
    normalized.methods.find(({ name }) => name === 'show').overloads[0]
      .returnType,
    'Promise<void>',
    'an explicit published return type remains structural comparison data'
  );
  assert.equal(
    normalized.methods.find(({ name }) => name === 'setCustomValidity')
      .overloads[0].parameters[0].type,
    'unspecified-public-documentation',
    'an absent upstream parameter type stays an explicit wildcard rather than invented unknown'
  );
  assert.deepEqual(
    normalized.events.map(({ name, cancelable }) => ({ name, cancelable })),
    [
      { name: 'wa-after-open', cancelable: 'unspecified-public-documentation' },
      { name: 'wa-before-open', cancelable: 'always' },
      { name: 'wa-mixed', cancelable: 'conditional' },
      { name: 'wa-request', cancelable: 'never' },
    ]
  );
  assert.deepEqual(
    normalized.cssStates.map((entry) => entry.name),
    ['open']
  );
  assert.equal(normalized.maturity.status, 'stable');
  assert.equal(normalized.maturity.since, '3.0');

  assert.throws(
    () =>
      normalizeDeclaration(
        {
          customElement: true,
          tagName: 'lr-malformed-css',
          cssProperties: [{}],
        },
        { ecosystem: 'lyra' }
      ),
    /lr-malformed-css: malformed CSS custom-property manifest entry/,
    'a malformed CEM annotation fails with its tag instead of crashing during an anonymous sort'
  );
});

test('normalization retains the documented Markdown API after shared-base extraction', () => {
  const normalized = normalizeDeclaration(
    {
      tagName: 'lr-markdown',
      customElement: true,
      members: [
        {
          kind: 'field',
          name: 'languages',
          type: { text: 'Record<string, unknown> | undefined' },
          inheritedFrom: { name: 'MarkdownRuntimeBase' },
        },
        {
          kind: 'field',
          name: 'marked',
          type: { text: 'LyraMarkedParser | undefined' },
          readonly: true,
          inheritedFrom: { name: 'MarkdownRuntimeBase' },
        },
        {
          kind: 'method',
          name: 'getHeadingTree',
          return: { type: { text: 'MarkdownHeadingItem[]' } },
          inheritedFrom: { name: 'MarkdownRuntimeBase' },
        },
        {
          kind: 'method',
          name: 'renderMarkdown',
          return: { type: { text: 'void' } },
          inheritedFrom: { name: 'MarkdownRuntimeBase' },
        },
      ],
    },
    { ecosystem: 'lyra' }
  );

  assert.deepEqual(
    normalized.properties.map(({ name }) => name),
    ['languages', 'marked']
  );
  assert.deepEqual(
    normalized.methods.map(({ name }) => name),
    ['getHeadingTree', 'renderMarkdown']
  );
});

test('normalization retains the documented typed-chart API inherited from the generic chart', () => {
  const normalized = normalizeDeclaration(
    {
      tagName: 'lr-bar-chart',
      customElement: true,
      members: [
        {
          kind: 'field',
          name: 'chart',
          type: { text: 'LyraChartInstance | undefined' },
          readonly: true,
          inheritedFrom: { name: 'LyraChart' },
        },
        {
          kind: 'method',
          name: 'renderChart',
          return: { type: { text: 'void' } },
          inheritedFrom: { name: 'LyraChart' },
        },
      ],
    },
    { ecosystem: 'lyra' }
  );

  assert.deepEqual(normalized.properties.map(({ name }) => name), ['chart']);
  assert.deepEqual(normalized.methods.map(({ name }) => name), [
    'renderChart',
  ]);
});

test('normalization retains the canonical GeoJSON search API without the retired tag', () => {
  const components = new Map(
    normalizeManifest(
      expandLyraInventoryManifest(readJson('custom-elements.json')),
      { ecosystem: 'lyra' }
    ).map((component) => [component.tag, component])
  );
  const canonical = components.get('lr-geojson-viewer');
  assert.ok(canonical);
  assert.equal(components.has('lr-geojson-view'), false);
  for (const name of ['scrollToAnchor', 'search', 'searchNext', 'searchPrevious']) {
    assert.ok(canonical.surface.methods.some((method) => method.name === name), name);
  }
});

test('surface comparison catches member, default, cancelability, and polarity drift', () => {
  const upstream = {
    attributes: [
      {
        name: 'with-summary',
        property: 'withSummary',
        type: 'boolean',
        hasDefault: true,
        default: true,
      },
      {
        name: 'placement',
        property: 'placement',
        type: 'string',
        hasDefault: true,
        default: 'top',
      },
    ],
    properties: [],
    slots: [{ name: 'label' }],
    events: [{ name: 'wa-change', type: 'Event', cancelable: 'always' }],
    parts: [{ name: 'base' }],
    cssProperties: [{ name: '--duration', hasDefault: true, default: '200ms' }],
    cssStates: [{ name: 'open' }],
    methods: [{ name: 'show', overloads: [] }],
    native: { forwardedEvents: [], delegatedMethods: [] },
    form: { associated: false, properties: [], methods: [] },
  };
  const target = {
    attributes: [
      {
        name: 'hide-summary',
        property: 'hideSummary',
        type: 'boolean',
        hasDefault: true,
        default: true,
      },
      {
        name: 'placement',
        property: 'placement',
        type: 'string',
        hasDefault: true,
        default: 'bottom',
      },
    ],
    properties: [],
    slots: [],
    events: [{ name: 'lr-change', type: 'Event', cancelable: 'never' }],
    parts: [],
    cssProperties: [],
    cssStates: [],
    methods: [],
    native: { forwardedEvents: [], delegatedMethods: [] },
    form: { associated: false, properties: [], methods: [] },
  };

  const drift = compareMappedSurfaces(upstream, target, {
    upstreamPrefix: 'wa-',
  });
  assert.ok(drift.some((entry) => entry.code === 'polarity-mismatch'));
  assert.ok(drift.some((entry) => entry.code === 'default-mismatch'));
  assert.ok(drift.some((entry) => entry.code === 'cancelability-mismatch'));
  assert.ok(drift.some((entry) => entry.code === 'missing-slot'));
  assert.ok(drift.some((entry) => entry.code === 'missing-method'));

  upstream.events[0].cancelable = 'unspecified-public-documentation';
  assert.ok(
    !compareMappedSurfaces(upstream, target, { upstreamPrefix: 'wa-' }).some(
      (entry) => entry.code === 'cancelability-mismatch'
    ),
    'silence in published upstream docs does not invent a non-cancelable contract'
  );
});

test('pin-bound runtime evidence fills only manifest-silent event cancelability', () => {
  const components = [
    {
      tag: 'sl-example',
      surface: {
        events: [
          {
            name: 'sl-show',
            type: 'CustomEvent<Record<PropertyKey, never>>',
            cancelable: 'unspecified-public-documentation',
          },
        ],
      },
    },
  ];
  const evidence = {
    source: {
      package: '@shoelace-style/shoelace',
      version: '2.20.1',
      tarballIntegrity: `sha512-${Buffer.alloc(64).toString('base64')}`,
    },
    coverage: 'all-public-transition-paths',
    events: [
      {
        tag: 'sl-example',
        event: 'sl-show',
        cancelable: 'never',
        paths: ['open attribute', 'open property', 'show()'],
      },
    ],
  };

  const augmented = applyRuntimeEventCancelabilityEvidence(
    components,
    evidence,
    {
      ecosystem: 'shoelace',
      version: '2.20.1',
    }
  );
  assert.equal(
    components[0].surface.events[0].cancelable,
    'unspecified-public-documentation',
    'the normalized manifest input remains immutable'
  );
  assert.deepEqual(augmented[0].surface.events[0], {
    name: 'sl-show',
    type: 'CustomEvent<Record<PropertyKey, never>>',
    cancelable: 'never',
    cancelabilityEvidence: 'pinned-runtime',
  });

  const staleVersion = structuredClone(evidence);
  staleVersion.source.version = '2.20.0';
  assert.throws(
    () =>
      applyRuntimeEventCancelabilityEvidence(components, staleVersion, {
        ecosystem: 'shoelace',
        version: '2.20.1',
      }),
    /runtime evidence version 2\.20\.0 does not match pin 2\.20\.1/u
  );

  const explicitManifest = structuredClone(components);
  explicitManifest[0].surface.events[0].cancelable = 'never';
  assert.throws(
    () =>
      applyRuntimeEventCancelabilityEvidence(explicitManifest, evidence, {
        ecosystem: 'shoelace',
        version: '2.20.1',
      }),
    /sl-example#sl-show: pinned runtime evidence is stale because the manifest now documents cancelability/u
  );

  const duplicate = structuredClone(evidence);
  duplicate.events.push(structuredClone(duplicate.events[0]));
  assert.throws(
    () =>
      applyRuntimeEventCancelabilityEvidence(components, duplicate, {
        ecosystem: 'shoelace',
        version: '2.20.1',
      }),
    /duplicate runtime cancelability evidence sl-example#sl-show/u
  );

  const dangling = structuredClone(evidence);
  dangling.events[0].event = 'sl-missing';
  assert.throws(
    () =>
      applyRuntimeEventCancelabilityEvidence(components, dangling, {
        ecosystem: 'shoelace',
        version: '2.20.1',
      }),
    /sl-example#sl-missing: runtime cancelability evidence targets an unknown event/u
  );

  const partial = structuredClone(evidence);
  partial.events[0].paths = [];
  assert.throws(
    () =>
      applyRuntimeEventCancelabilityEvidence(components, partial, {
        ecosystem: 'shoelace',
        version: '2.20.1',
      }),
    /sl-example#sl-show: runtime cancelability evidence needs reviewed public paths/u
  );
});

test('C-576 pin-bound runtime evidence records method edge outcomes only for manifest-silent returns', () => {
  const components = [
    {
      tag: 'wa-page',
      surface: {
        methods: [
          {
            name: 'visiblePixelsInViewport',
            overloads: [
              {
                parameters: [
                  {
                    name: 'element',
                    type: 'HTMLElement | null',
                    optional: false,
                    hasDefault: false,
                  },
                ],
                returnType: 'unspecified-public-documentation',
              },
            ],
          },
        ],
      },
    },
  ];
  const evidence = {
    source: {
      package: '@awesome.me/webawesome',
      version: '3.11.0',
      tarballIntegrity: `sha512-${Buffer.alloc(64).toString('base64')}`,
    },
    methods: [
      {
        tag: 'wa-page',
        method: 'visiblePixelsInViewport',
        cases: [
          {
            case: 'null-argument',
            arguments: ['null'],
            outcome: { kind: 'sentinel', value: null },
          },
          {
            case: 'detached-document-element',
            arguments: ['detached-document-element'],
            outcome: {
              kind: 'measurement',
              basis: 'ambient-page-viewport',
            },
          },
        ],
      },
    ],
  };

  const augmented = applyRuntimeMethodEdgeSemanticsEvidence(
    components,
    evidence,
    { ecosystem: 'webawesome', version: '3.11.0' }
  );
  assert.equal(
    components[0].surface.methods[0].edgeSemantics,
    undefined,
    'the normalized published manifest remains immutable'
  );
  assert.deepEqual(augmented[0].surface.methods[0].edgeSemantics, {
    evidence: 'pinned-runtime',
    cases: evidence.methods[0].cases,
  });

  const explicitReturn = structuredClone(components);
  explicitReturn[0].surface.methods[0].overloads[0].returnType =
    'number | null';
  assert.throws(
    () =>
      applyRuntimeMethodEdgeSemanticsEvidence(explicitReturn, evidence, {
        ecosystem: 'webawesome',
        version: '3.11.0',
      }),
    /wa-page#visiblePixelsInViewport: pinned method-edge evidence is stale because the manifest now documents its return/u
  );

  const duplicate = structuredClone(evidence);
  duplicate.methods.push(structuredClone(duplicate.methods[0]));
  assert.throws(
    () =>
      applyRuntimeMethodEdgeSemanticsEvidence(components, duplicate, {
        ecosystem: 'webawesome',
        version: '3.11.0',
      }),
    /duplicate runtime method-edge evidence wa-page#visiblePixelsInViewport/u
  );

  const partial = structuredClone(evidence);
  partial.methods[0].cases[1].case = 'null-argument';
  assert.throws(
    () =>
      applyRuntimeMethodEdgeSemanticsEvidence(components, partial, {
        ecosystem: 'webawesome',
        version: '3.11.0',
      }),
    /wa-page#visiblePixelsInViewport: runtime method-edge evidence must cover unique named cases/u
  );
});

test('reviewed cancelability normalizations neutralize widening only, never a lost veto', () => {
  const surface = {
    attributes: [],
    properties: [],
    slots: [],
    parts: [],
    cssProperties: [],
    cssStates: [],
    methods: [],
    native: { forwardedEvents: [], delegatedMethods: [] },
    form: { associated: false, properties: [], methods: [] },
  };
  const compare = (upstreamCancelable, targetCancelable, normalizations) =>
    compareMappedSurfaces(
      {
        ...surface,
        events: [
          { name: 'wa-invalid', type: 'Event', cancelable: upstreamCancelable },
        ],
      },
      {
        ...surface,
        events: [
          { name: 'lr-invalid', type: 'Event', cancelable: targetCancelable },
        ],
      },
      { upstreamPrefix: 'wa-', ...(normalizations ? { normalizations } : {}) }
    ).filter((entry) => entry.code === 'cancelability-mismatch');

  const widening = emptyNormalizations();
  widening.cancelabilityEquivalences.push({
    event: 'wa-invalid',
    upstream: 'never',
    target: 'always',
  });

  assert.deepEqual(
    compare('never', 'always', widening),
    [],
    'making a never-cancelable event cancelable is a superset no shipped consumer can depend against'
  );
  assert.deepEqual(
    compare('never', 'always').map(({ code, member }) => ({ code, member })),
    [{ code: 'cancelability-mismatch', member: 'wa-invalid' }],
    'the widening exception is never inferred without an explicit per-event reviewed rule'
  );
  assert.deepEqual(
    compare('never', 'conditional', widening).map(({ expected, actual }) => ({
      expected,
      actual,
    })),
    [{ expected: 'never', actual: 'conditional' }],
    'a reviewed rule pins both labels, so it stops applying the moment either side moves'
  );

  const narrowing = emptyNormalizations();
  narrowing.cancelabilityEquivalences.push({
    event: 'wa-invalid',
    upstream: 'always',
    target: 'never',
  });
  narrowing.cancelabilityPathAdditions.push({
    event: 'wa-invalid',
    upstream: 'always',
    target: 'never',
    addedPath: 'a veto that silently stopped vetoing',
  });
  assert.deepEqual(
    compare('always', 'never', narrowing).map(({ expected, actual }) => ({
      expected,
      actual,
    })),
    [{ expected: 'always', actual: 'never' }],
    'losing cancelability stays a mismatch no matter which section a rule is written into'
  );
  assert.deepEqual(
    compare('conditional', 'never', narrowing).map(({ expected, actual }) => ({
      expected,
      actual,
    })),
    [{ expected: 'conditional', actual: 'never' }]
  );

  const pathAddition = emptyNormalizations();
  pathAddition.cancelabilityPathAdditions.push({
    event: 'wa-invalid',
    upstream: 'always',
    target: 'conditional',
    addedPath: 'a Lyra-only emission on disconnect that no veto could undo',
  });
  assert.deepEqual(
    compare('always', 'conditional', pathAddition),
    [],
    'a reviewed Lyra-only non-cancelable path keeps every upstream-documented veto working'
  );
  assert.deepEqual(
    compare('always', 'conditional', widening).map(({ expected, actual }) => ({
      expected,
      actual,
    })),
    [{ expected: 'always', actual: 'conditional' }],
    'the widening section cannot be used to wave through a narrowing'
  );
  assert.deepEqual(
    compare('always', 'never', pathAddition).map(({ expected, actual }) => ({
      expected,
      actual,
    })),
    [{ expected: 'always', actual: 'never' }]
  );
});

test('cancelability normalization validation rejects narrowing, unnamed paths, and stale labels', () => {
  const surface = { attributes: [], properties: [], methods: [] };
  const upstream = {
    ...surface,
    events: [
      { name: 'wa-invalid', type: 'Event', cancelable: 'never' },
      { name: 'wa-hide', type: 'Event', cancelable: 'always' },
    ],
  };
  const target = {
    ...surface,
    events: [
      { name: 'lr-invalid', type: 'Event', cancelable: 'always' },
      { name: 'lr-hide', type: 'Event', cancelable: 'conditional' },
    ],
  };
  const normalizations = emptyNormalizations();
  normalizations.cancelabilityEquivalences.push({
    event: 'wa-invalid',
    upstream: 'never',
    target: 'always',
  });
  normalizations.cancelabilityPathAdditions.push({
    event: 'wa-hide',
    upstream: 'always',
    target: 'conditional',
    addedPath: 'an already-removed element closing on disconnect',
  });
  const mapping = {
    upstreamTag: 'wa-dialog',
    rewrites: {
      events: [
        { from: 'wa-invalid', to: 'lr-invalid' },
        { from: 'wa-hide', to: 'lr-hide' },
      ],
    },
    normalizations,
  };
  assert.deepEqual(
    validateMappingNormalizations(mapping, { upstream, target }),
    []
  );

  const narrowed = structuredClone(mapping);
  narrowed.normalizations.cancelabilityEquivalences[0] = {
    event: 'wa-hide',
    upstream: 'always',
    target: 'conditional',
  };
  assert.ok(
    validateMappingNormalizations(narrowed, { upstream, target }).some(
      (finding) =>
        finding.includes(
          'invalid normalizations.cancelabilityEquivalences rule'
        )
    ),
    'the widening section refuses any rule that hands listeners less veto power than upstream'
  );

  const lostVeto = structuredClone(mapping);
  lostVeto.normalizations.cancelabilityPathAdditions[0].target = 'never';
  assert.ok(
    validateMappingNormalizations(lostVeto, { upstream, target }).some(
      (finding) =>
        finding.includes(
          'invalid normalizations.cancelabilityPathAdditions rule'
        )
    ),
    'no review can authorize dropping an upstream-cancelable event to never'
  );

  const unnamedPath = structuredClone(mapping);
  unnamedPath.normalizations.cancelabilityPathAdditions[0].addedPath = '';
  assert.ok(
    validateMappingNormalizations(unnamedPath, { upstream, target }).some(
      (finding) =>
        finding.includes(
          'invalid normalizations.cancelabilityPathAdditions rule'
        )
    ),
    'the Lyra-only path has to be named, so the claim survives in the generated inventory'
  );

  const duplicate = structuredClone(mapping);
  duplicate.normalizations.cancelabilityEquivalences.push({
    event: 'wa-hide',
    upstream: 'never',
    target: 'always',
  });
  assert.ok(
    validateMappingNormalizations(duplicate, { upstream, target }).some(
      (finding) =>
        finding.includes('duplicate cancelability normalization wa-hide')
    ),
    'one event carries one reviewed cancelability decision, never one per section'
  );

  const stale = structuredClone(mapping);
  stale.normalizations.cancelabilityEquivalences[0].target = 'conditional';
  const staleFindings = validateMappingNormalizations(stale, {
    upstream,
    target,
  });
  assert.ok(
    staleFindings.some((finding) =>
      finding.includes('stale target cancelability normalization wa-invalid')
    )
  );

  const staleUpstream = structuredClone(mapping);
  staleUpstream.normalizations.cancelabilityPathAdditions[0].event =
    'wa-invalid';
  assert.ok(
    validateMappingNormalizations(staleUpstream, { upstream, target }).some(
      (finding) =>
        finding.includes(
          'stale upstream cancelability normalization wa-invalid'
        )
    )
  );

  const dangling = structuredClone(mapping);
  dangling.normalizations.cancelabilityEquivalences[0].event = 'wa-missing';
  const danglingFindings = validateMappingNormalizations(dangling, {
    upstream,
    target,
  });
  assert.ok(
    danglingFindings.some((finding) =>
      finding.includes(
        'dangling upstream cancelability normalization wa-missing'
      )
    )
  );
  assert.ok(
    danglingFindings.some((finding) =>
      finding.includes('dangling target cancelability normalization wa-missing')
    )
  );
});

test('surface comparison catches normalized attribute and property contract drift', () => {
  const common = {
    slots: [],
    events: [],
    parts: [],
    cssProperties: [],
    cssStates: [],
    methods: [],
    native: { forwardedEvents: [], delegatedMethods: [] },
    form: { associated: false, properties: [], methods: [] },
  };
  const upstream = {
    ...common,
    attributes: [
      {
        name: 'active',
        property: 'active',
        type: 'boolean',
        reflects: true,
        hasDefault: false,
      },
    ],
    properties: [
      {
        name: 'active',
        attribute: 'active',
        type: 'boolean',
        reflects: true,
        readonly: false,
        hasDefault: false,
      },
      {
        name: 'controller',
        attribute: null,
        type: 'WaController',
        reflects: true,
        readonly: false,
        hasDefault: false,
      },
    ],
  };
  const target = {
    ...common,
    attributes: [
      {
        name: 'active',
        property: 'active',
        type: 'string',
        reflects: false,
        hasDefault: false,
      },
    ],
    properties: [
      {
        name: 'active',
        attribute: 'active',
        type: 'string',
        reflects: false,
        readonly: false,
        hasDefault: false,
      },
      {
        name: 'controller',
        attribute: null,
        type: 'OtherController',
        reflects: false,
        readonly: true,
        hasDefault: false,
      },
    ],
  };

  const drift = compareMappedSurfaces(upstream, target, {
    upstreamPrefix: 'wa-',
  });
  assert.deepEqual(
    drift
      .filter(({ code }) =>
        ['type-mismatch', 'reflection-mismatch', 'readonly-mismatch'].includes(
          code
        )
      )
      .map(({ code, section, member }) => ({ code, section, member })),
    [
      { code: 'reflection-mismatch', section: 'attributes', member: 'active' },
      { code: 'type-mismatch', section: 'attributes', member: 'active' },
      {
        code: 'readonly-mismatch',
        section: 'properties',
        member: 'controller',
      },
      {
        code: 'reflection-mismatch',
        section: 'properties',
        member: 'controller',
      },
      { code: 'type-mismatch', section: 'properties', member: 'controller' },
    ]
  );

  const compatibleTarget = structuredClone(target);
  compatibleTarget.attributes[0].type = 'boolean | undefined';
  compatibleTarget.attributes[0].reflects = true;
  compatibleTarget.properties[0].type = 'boolean | undefined';
  compatibleTarget.properties[0].reflects = true;
  compatibleTarget.properties[1].type = 'LyraController | undefined';
  compatibleTarget.properties[1].reflects = true;
  compatibleTarget.properties[1].readonly = false;
  assert.deepEqual(
    compareMappedSurfaces(upstream, compatibleTarget, {
      upstreamPrefix: 'wa-',
    }).filter(({ code }) =>
      ['type-mismatch', 'reflection-mismatch', 'readonly-mismatch'].includes(
        code
      )
    ),
    [],
    'mapped names and a target-side union widening preserve the upstream contract'
  );

  const additiveTarget = structuredClone(upstream);
  additiveTarget.attributes[0].reflects = true;
  additiveTarget.properties[1].readonly = false;
  const additiveUpstream = structuredClone(upstream);
  additiveUpstream.attributes[0].reflects = false;
  additiveUpstream.properties[1].readonly = true;
  assert.deepEqual(
    compareMappedSurfaces(additiveUpstream, additiveTarget, {
      upstreamPrefix: 'wa-',
    })
      .filter(
        ({ code }) =>
          code === 'reflection-mismatch' || code === 'readonly-mismatch'
      )
      .map(({ code, section, member, expected, actual }) => ({
        code,
        section,
        member,
        expected,
        actual,
      })),
    [
      {
        code: 'reflection-mismatch',
        section: 'attributes',
        member: 'active',
        expected: false,
        actual: true,
      },
    ],
    'target-side writability is additive, but reflection remains observable serialization behavior'
  );

  const pairedReadonlyTarget = structuredClone(compatibleTarget);
  pairedReadonlyTarget.properties[0].readonly = true;
  assert.deepEqual(
    compareMappedSurfaces(upstream, pairedReadonlyTarget, {
      upstreamPrefix: 'wa-',
    })
      .filter(
        ({ code, member }) =>
          code === 'readonly-mismatch' && member === 'active'
      )
      .map(({ section, member, expected, actual }) => ({
        section,
        member,
        expected,
        actual,
      })),
    [
      {
        section: 'properties',
        member: 'active',
        expected: false,
        actual: true,
      },
    ],
    'an attribute-backed property retains its independent writable contract'
  );

  const reviewedTarget = structuredClone(target);
  const normalizations = emptyNormalizations();
  normalizations.typeEquivalences.push({
    memberKind: 'property',
    member: 'controller',
    upstream: 'WaController',
    target: 'OtherController',
  });
  assert.deepEqual(
    compareMappedSurfaces(upstream, reviewedTarget, {
      upstreamPrefix: 'wa-',
      normalizations,
    }).filter(
      ({ code, member }) => code === 'type-mismatch' && member === 'controller'
    ),
    [],
    'an exact reviewed opaque-type equivalence suppresses only that member pair'
  );
  reviewedTarget.properties[1].type = 'DifferentController';
  assert.deepEqual(
    compareMappedSurfaces(upstream, reviewedTarget, {
      upstreamPrefix: 'wa-',
      normalizations,
    })
      .filter(
        ({ code, member }) =>
          code === 'type-mismatch' && member === 'controller'
      )
      .map(({ expected, actual }) => ({ expected, actual })),
    [{ expected: 'LyraController', actual: 'DifferentController' }],
    'a changed target type invalidates the exact reviewed pair'
  );

  const undocumentedTarget = structuredClone(compatibleTarget);
  delete undocumentedTarget.attributes[0].type;
  assert.deepEqual(
    compareMappedSurfaces(upstream, undocumentedTarget, {
      upstreamPrefix: 'wa-',
    })
      .filter(
        ({ code, member }) => code === 'type-mismatch' && member === 'active'
      )
      .map(({ expected, actual }) => ({ expected, actual })),
    [{ expected: 'boolean', actual: undefined }],
    'a target member with no published type reports drift instead of crashing comparison'
  );

  const anyTarget = structuredClone(compatibleTarget);
  anyTarget.attributes[0].type = 'any';
  anyTarget.properties[1].type = 'any';
  assert.deepEqual(
    compareMappedSurfaces(upstream, anyTarget, { upstreamPrefix: 'wa-' })
      .filter(
        ({ code, member }) =>
          code === 'type-mismatch' && ['active', 'controller'].includes(member)
      )
      .map(({ section, member, expected, actual }) => ({
        section,
        member,
        expected,
        actual,
      })),
    [
      {
        section: 'attributes',
        member: 'active',
        expected: 'boolean',
        actual: 'any',
      },
      {
        section: 'properties',
        member: 'controller',
        expected: 'LyraController',
        actual: 'any',
      },
    ],
    '`any` is missing public type information, not a parity-compatible widening'
  );

  const anyUpstream = structuredClone(upstream);
  const sameAnyTarget = structuredClone(compatibleTarget);
  anyUpstream.attributes[0].type = 'any';
  sameAnyTarget.attributes[0].type = 'any';
  assert.deepEqual(
    compareMappedSurfaces(anyUpstream, sameAnyTarget, { upstreamPrefix: 'wa-' })
      .filter(
        ({ code, member }) => code === 'type-mismatch' && member === 'active'
      )
      .map(({ expected, actual }) => ({ expected, actual })),
    [{ expected: 'any', actual: 'any' }],
    'matching `any` labels still describe no compatible public contract'
  );

  const reviewedAny = emptyNormalizations();
  reviewedAny.typeEquivalences.push({
    memberKind: 'property',
    member: 'controller',
    upstream: 'WaController',
    target: 'any',
  });
  assert.deepEqual(
    compareMappedSurfaces(upstream, anyTarget, {
      upstreamPrefix: 'wa-',
      normalizations: reviewedAny,
    })
      .filter(
        ({ code, member }) =>
          code === 'type-mismatch' && member === 'controller'
      )
      .map(({ expected, actual }) => ({ expected, actual })),
    [{ expected: 'LyraController', actual: 'any' }],
    'an explicit reviewed equivalence cannot turn `any` into a public contract'
  );
});

test('surface comparison applies every reviewed member rewrite before reporting drift', () => {
  const emptySurface = {
    attributes: [],
    methods: [],
    cssStates: [],
    native: { forwardedEvents: [], delegatedMethods: [] },
    form: { associated: false, properties: [], methods: [] },
  };
  const upstream = {
    ...emptySurface,
    properties: [{ name: 'upstreamProperty', hasDefault: false }],
    events: [{ name: 'sl-upstream-event', type: 'Event', cancelable: 'never' }],
    slots: [{ name: 'upstream-slot' }],
    parts: [{ name: 'upstream-part' }],
    cssProperties: [{ name: '--upstream-token' }],
  };
  const target = {
    ...emptySurface,
    properties: [{ name: 'lyraProperty', hasDefault: false }],
    events: [{ name: 'lr-lyra-event', type: 'Event', cancelable: 'never' }],
    slots: [{ name: 'lyra-slot' }],
    parts: [{ name: 'lyra-part' }],
    cssProperties: [{ name: '--lyra-token' }],
  };
  const rewrites = emptyRewrites();
  rewrites.properties.push({ from: 'upstreamProperty', to: 'lyraProperty' });
  rewrites.events.push({ from: 'sl-upstream-event', to: 'lr-lyra-event' });
  rewrites.slots.push({ from: 'upstream-slot', to: 'lyra-slot' });
  rewrites.parts.push({ from: 'upstream-part', to: 'lyra-part' });
  rewrites.cssProperties.push({ from: '--upstream-token', to: '--lyra-token' });

  assert.deepEqual(
    compareMappedSurfaces(upstream, target, {
      upstreamPrefix: 'sl-',
      rewrites,
    }),
    []
  );
});

test('surface comparison validates complete rendered method overloads, including nested option keys', () => {
  const surface = {
    attributes: [],
    properties: [],
    slots: [],
    events: [],
    parts: [],
    cssProperties: [],
    cssStates: [],
    native: { forwardedEvents: [], delegatedMethods: [] },
    form: { associated: false, properties: [], methods: [] },
  };
  const parameter = (name, type, optional = false) => ({
    name,
    type,
    optional,
    hasDefault: false,
  });
  const upstream = {
    ...surface,
    methods: [
      {
        name: 'copySelectedRows',
        overloads: [
          {
            parameters: [
              parameter(
                'options',
                "{ columnIds?: string[]; includeHeaders?: boolean; format?: 'tsv' | 'csv'; escapeFormulas?: boolean; }",
                true
              ),
            ],
            returnType: 'unspecified-public-documentation',
          },
        ],
      },
      {
        name: 'pinColumn',
        overloads: [
          {
            parameters: [
              parameter('columnId', 'string'),
              parameter('side', "'left' | 'right' | false"),
            ],
            returnType: 'unspecified-public-documentation',
          },
        ],
      },
    ],
  };
  const target = {
    ...surface,
    methods: [
      {
        name: 'copySelectedRows',
        overloads: [
          {
            parameters: [
              parameter(
                'options',
                "{ columns?: string[]; includeHeaders?: boolean; format?: 'tsv' | 'csv'; escapeFormulas?: boolean; }",
                true
              ),
            ],
            returnType: 'number',
          },
        ],
      },
      {
        name: 'pinColumn',
        overloads: [
          {
            parameters: [
              parameter('columnId', 'string'),
              parameter('side', "'left' | 'right' | null"),
            ],
            returnType: 'void',
          },
        ],
      },
    ],
  };

  assert.deepEqual(
    compareMappedSurfaces(upstream, target, { upstreamPrefix: 'wa-' }).map(
      ({ code, member }) => ({ code, member })
    ),
    [
      { code: 'method-signature-mismatch', member: 'copySelectedRows' },
      { code: 'method-signature-mismatch', member: 'pinColumn' },
    ]
  );

  target.methods[0].overloads[0].parameters = structuredClone(
    upstream.methods[0].overloads[0].parameters
  );
  target.methods[1].overloads[0].parameters = structuredClone(
    upstream.methods[1].overloads[0].parameters
  );
  assert.deepEqual(
    compareMappedSurfaces(upstream, target, { upstreamPrefix: 'wa-' }),
    [],
    'an unspecified public return type ignores richer implementation return data after arguments match'
  );

  target.methods[0].overloads[0].parameters[0].optional = false;
  assert.deepEqual(
    compareMappedSurfaces(upstream, target, { upstreamPrefix: 'wa-' }).map(
      ({ code, member }) => ({ code, member })
    ),
    [{ code: 'method-signature-mismatch', member: 'copySelectedRows' }],
    'optional/default shape remains part of the rendered method signature'
  );

  target.methods[0].overloads[0].parameters = [
    structuredClone(upstream.methods[0].overloads[0].parameters[0]),
    parameter('mode', "'restore' | 'autocomplete'", true),
  ];
  assert.deepEqual(
    compareMappedSurfaces(upstream, target, { upstreamPrefix: 'wa-' }),
    [],
    'an additional optional target parameter preserves the reviewed call shape'
  );

  target.methods[0].overloads[0].parameters[1].optional = false;
  assert.deepEqual(
    compareMappedSurfaces(upstream, target, { upstreamPrefix: 'wa-' }).map(
      ({ code, member }) => ({ code, member })
    ),
    [{ code: 'method-signature-mismatch', member: 'copySelectedRows' }],
    'an additional required target parameter changes the reviewed call shape'
  );

  upstream.methods.push({
    name: 'getChildrenItems',
    overloads: [{ parameters: [], returnType: 'WaTreeItem[]' }],
  });
  target.methods.push({
    name: 'getChildrenItems',
    overloads: [{ parameters: [], returnType: 'LyraTreeItem[]' }],
  });
  target.methods[0].overloads[0].parameters.pop();
  assert.deepEqual(
    compareMappedSurfaces(upstream, target, { upstreamPrefix: 'wa-' }),
    [],
    'the deterministic package class prefix maps WaTreeItem to LyraTreeItem in method types'
  );

  target.methods.at(-1).overloads[0].returnType = 'OtherTreeItem[]';
  assert.ok(
    compareMappedSurfaces(upstream, target, { upstreamPrefix: 'wa-' }).some(
      ({ code, member }) =>
        code === 'method-signature-mismatch' && member === 'getChildrenItems'
    ),
    'an unrelated nominal return type still fails structural comparison'
  );

  target.methods.at(-1).overloads[0].returnType = 'LyraTreeItem[]';
  upstream.methods[0].overloads[0].parameters[0].type =
    'unspecified-public-documentation';
  target.methods[0].overloads[0].parameters[0].type = 'string';
  assert.deepEqual(
    compareMappedSurfaces(upstream, target, { upstreamPrefix: 'wa-' }),
    [],
    'a published parameter with no type annotation does not invent an unknown-type incompatibility'
  );
});

test('mapped event detail schemas are compared and unknown or any cannot satisfy parity', () => {
  const base = {
    attributes: [],
    properties: [],
    slots: [],
    parts: [],
    cssProperties: [],
    cssStates: [],
    methods: [],
    native: { forwardedEvents: [], delegatedMethods: [] },
    form: { associated: false, properties: [], methods: [] },
  };
  const upstream = {
    ...base,
    events: [
      {
        name: 'wa-select',
        type: '{ item: WaMenuItem; value: string | number }',
        cancelable: 'never',
      },
    ],
  };
  const compatibleTarget = {
    ...base,
    events: [
      {
        name: 'lr-select',
        type: 'CustomEvent<{ item: LyraMenuItem, value: string | number }>',
        cancelable: 'never',
      },
    ],
  };

  assert.deepEqual(
    compareMappedSurfaces(upstream, compatibleTarget, {
      upstreamPrefix: 'wa-',
    }),
    [],
    'an upstream detail-only schema matches the equivalent target CustomEvent detail schema'
  );

  for (const type of [
    'CustomEvent<{ item: LyraMenuItem; value: string }>',
    'CustomEvent<unknown>',
    'CustomEvent<any>',
    'unknown',
  ]) {
    const target = structuredClone(compatibleTarget);
    target.events[0].type = type;
    assert.deepEqual(
      compareMappedSurfaces(upstream, target, { upstreamPrefix: 'wa-' })
        .filter(({ code }) => code === 'event-type-mismatch')
        .map(({ member, expected, actual }) => ({ member, expected, actual })),
      [
        {
          member: 'wa-select',
          expected: '{ item: LyraMenuItem; value: string | number }',
          actual: type,
        },
      ],
      `${type} must not erase or narrow the published event detail schema`
    );
  }

  const unsafeUpstream = structuredClone(upstream);
  unsafeUpstream.events[0].type = 'CustomEvent<any>';
  const unsafeTarget = structuredClone(compatibleTarget);
  unsafeTarget.events[0].type = 'CustomEvent<any>';
  assert.equal(
    compareMappedSurfaces(unsafeUpstream, unsafeTarget, {
      upstreamPrefix: 'wa-',
    }).filter(({ code }) => code === 'event-type-mismatch').length,
    1,
    'matching any labels still do not constitute a reviewed event detail contract'
  );

  const reviewedAliasTarget = structuredClone(compatibleTarget);
  reviewedAliasTarget.events[0].type = 'CustomEvent<MenuSelectionDetail>';
  const reviewedAliasNormalizations = {
    ...emptyNormalizations(),
    typeEquivalences: [
      {
        memberKind: 'event',
        member: 'wa-select',
        upstream: '{ item: WaMenuItem; value: string | number }',
        target: 'CustomEvent<MenuSelectionDetail>',
      },
    ],
  };
  assert.deepEqual(
    compareMappedSurfaces(upstream, reviewedAliasTarget, {
      upstreamPrefix: 'wa-',
      normalizations: reviewedAliasNormalizations,
    }),
    [],
    'an exact per-event review can relate an otherwise opaque concrete detail alias'
  );
  assert.deepEqual(
    validateMappingNormalizations(
      {
        upstreamTag: 'wa-select',
        rewrites: emptyRewrites(),
        normalizations: reviewedAliasNormalizations,
      },
      { upstream, target: reviewedAliasTarget }
    ),
    [],
    'event type reviews are validated against the mapped target event name and both exact types'
  );

  const unknownAliasTarget = structuredClone(compatibleTarget);
  unknownAliasTarget.events[0].type = 'CustomEvent<unknown>';
  const unknownAliasNormalizations = {
    ...emptyNormalizations(),
    typeEquivalences: [
      {
        memberKind: 'event',
        member: 'wa-select',
        upstream: upstream.events[0].type,
        target: unknownAliasTarget.events[0].type,
      },
    ],
  };
  assert.equal(
    compareMappedSurfaces(upstream, unknownAliasTarget, {
      upstreamPrefix: 'wa-',
      normalizations: unknownAliasNormalizations,
    }).filter(({ code }) => code === 'event-type-mismatch').length,
    1,
    'an exact review cannot turn an unknown top-level event detail into a public schema'
  );
  assert.ok(
    validateMappingNormalizations(
      {
        upstreamTag: 'wa-select',
        rewrites: emptyRewrites(),
        normalizations: unknownAliasNormalizations,
      },
      { upstream, target: unknownAliasTarget }
    ).some((finding) =>
      finding.includes(
        'unsafe unknown event type normalization event:wa-select'
      )
    )
  );

  reviewedAliasTarget.events[0].type = 'CustomEvent<OtherSelectionDetail>';
  assert.ok(
    validateMappingNormalizations(
      {
        upstreamTag: 'wa-select',
        rewrites: emptyRewrites(),
        normalizations: reviewedAliasNormalizations,
      },
      { upstream, target: reviewedAliasTarget }
    ).some((finding) =>
      finding.includes('stale target type normalization event:wa-select')
    ),
    'a changed target alias invalidates the event-specific review'
  );
});

test('target event details reject top-level unknown and implicit-any without blocking upstream bare-event reviews', () => {
  const base = {
    attributes: [],
    properties: [],
    slots: [],
    parts: [],
    cssProperties: [],
    cssStates: [],
    methods: [],
    native: { forwardedEvents: [], delegatedMethods: [] },
    form: { associated: false, properties: [], methods: [] },
  };
  const upstream = {
    ...base,
    events: [
      {
        name: 'wa-select',
        type: '{ item: WaMenuItem; value: string }',
        cancelable: 'never',
      },
    ],
  };
  const target = {
    ...base,
    events: [
      {
        name: 'lr-select',
        type: 'CustomEvent<{ item: LyraMenuItem; value: string }>',
        cancelable: 'never',
      },
    ],
  };

  for (const [unsafeTargetType, expectedFinding] of [
    [
      'CustomEvent<unknown | { item: LyraMenuItem; value: string }>',
      'unsafe unknown event type normalization event:wa-select',
    ],
    ['CustomEvent', 'unsafe any type normalization event:wa-select'],
  ]) {
    const unsafeTarget = structuredClone(target);
    unsafeTarget.events[0].type = unsafeTargetType;
    const normalizations = {
      ...emptyNormalizations(),
      typeEquivalences: [
        {
          memberKind: 'event',
          member: 'wa-select',
          upstream: upstream.events[0].type,
          target: unsafeTargetType,
        },
      ],
    };
    assert.equal(
      compareMappedSurfaces(upstream, unsafeTarget, {
        upstreamPrefix: 'wa-',
        normalizations,
      }).filter(({ code }) => code === 'event-type-mismatch').length,
      1,
      `${unsafeTargetType} cannot become a target event schema through a reviewed equivalence`
    );
    assert.ok(
      validateMappingNormalizations(
        {
          upstreamTag: 'wa-select',
          rewrites: emptyRewrites(),
          normalizations,
        },
        { upstream, target: unsafeTarget }
      ).some((finding) => finding.includes(expectedFinding)),
      `${unsafeTargetType} is diagnosed as an unsafe target event type`
    );
  }

  const nestedUnknownUpstream = structuredClone(upstream);
  nestedUnknownUpstream.events[0].type = '{ error: unknown }';
  const nestedUnknownTarget = structuredClone(target);
  nestedUnknownTarget.events[0].type = 'CustomEvent<{ error: unknown }>';
  assert.deepEqual(
    compareMappedSurfaces(nestedUnknownUpstream, nestedUnknownTarget, {
      upstreamPrefix: 'wa-',
    }),
    [],
    'unknown nested in a named detail field remains a concrete event schema'
  );

  const bareUpstream = structuredClone(upstream);
  bareUpstream.events[0].type = 'CustomEvent';
  const bareTarget = structuredClone(target);
  bareTarget.events[0].type = 'CustomEvent';
  assert.equal(
    compareMappedSurfaces(bareUpstream, bareTarget, {
      upstreamPrefix: 'wa-',
    }).filter(({ code }) => code === 'event-type-mismatch').length,
    1,
    'a bare target CustomEvent is implicit any even when the upstream manifest is equally broad'
  );

  const reviewedBareUpstream = {
    ...emptyNormalizations(),
    typeEquivalences: [
      {
        memberKind: 'event',
        member: 'wa-select',
        upstream: 'CustomEvent',
        target: target.events[0].type,
      },
    ],
  };
  assert.deepEqual(
    compareMappedSurfaces(bareUpstream, target, {
      upstreamPrefix: 'wa-',
      normalizations: reviewedBareUpstream,
    }),
    [],
    'a pinned upstream bare CustomEvent remains reviewable against a concrete target detail'
  );
  assert.deepEqual(
    validateMappingNormalizations(
      {
        upstreamTag: 'wa-select',
        rewrites: emptyRewrites(),
        normalizations: reviewedBareUpstream,
      },
      { upstream: bareUpstream, target }
    ),
    []
  );

  const propertyNamedAnyUpstream = structuredClone(upstream);
  propertyNamedAnyUpstream.events[0].type = 'CustomEvent<{ any: string }>';
  const propertyNamedAnyTarget = structuredClone(target);
  propertyNamedAnyTarget.events[0].type = 'CustomEvent<{ any: string }>';
  assert.deepEqual(
    compareMappedSurfaces(propertyNamedAnyUpstream, propertyNamedAnyTarget, {
      upstreamPrefix: 'wa-',
    }),
    [],
    'an ordinary property named any is not mistaken for the any type keyword'
  );

  const actualAnyTarget = structuredClone(target);
  actualAnyTarget.events[0].type = 'CustomEvent<{ value: any }>';
  assert.equal(
    compareMappedSurfaces(upstream, actualAnyTarget, {
      upstreamPrefix: 'wa-',
    }).filter(({ code }) => code === 'event-type-mismatch').length,
    1,
    'any in an event detail type position still fails closed'
  );
});

test('C-567 exported structural aliases compare by their public shape and invalidate when no longer needed', () => {
  const surface = {
    attributes: [],
    properties: [],
    slots: [],
    parts: [],
    cssProperties: [],
    cssStates: [],
    methods: [],
    staticProperties: [],
    staticMethods: [],
    moduleExports: [],
    native: { forwardedEvents: [], delegatedMethods: [] },
    form: { associated: false, properties: [], methods: [] },
  };
  const upstream = {
    ...surface,
    events: [
      {
        name: 'wa-expand',
        type: '{ item: WaAccordionItem }',
        cancelable: 'always',
      },
    ],
  };
  const target = {
    ...surface,
    events: [
      {
        name: 'lr-expand',
        type: 'CustomEvent<LyraAccordionEventDetail>',
        cancelable: 'always',
      },
    ],
  };
  const normalizations = emptyNormalizations();
  normalizations.structuralTypeAliases.push({
    name: 'LyraAccordionEventDetail',
    target: '{ item: LyraAccordionItem }',
  });
  const mapping = {
    upstreamTag: 'wa-accordion',
    rewrites: {
      ...emptyRewrites(),
      events: [{ from: 'wa-expand', to: 'lr-expand' }],
    },
    normalizations,
  };

  assert.deepEqual(
    compareMappedSurfaces(upstream, target, {
      upstreamPrefix: 'wa-',
      rewrites: mapping.rewrites,
    }).map(({ code, member }) => ({ code, member })),
    [{ code: 'event-type-mismatch', member: 'wa-expand' }],
    'an opaque alias is not guessed equivalent from its name'
  );
  assert.deepEqual(
    compareMappedSurfaces(upstream, target, {
      upstreamPrefix: 'wa-',
      rewrites: mapping.rewrites,
      normalizations,
    }),
    [],
    'the source-derived exported shape makes the event detail structurally exact'
  );
  assert.deepEqual(
    validateMappingNormalizations(mapping, { upstream, target }),
    []
  );

  const convergedTarget = structuredClone(target);
  convergedTarget.events[0].type =
    'CustomEvent<{ item: LyraAccordionItem }>';
  assert.ok(
    validateMappingNormalizations(mapping, {
      upstream,
      target: convergedTarget,
    }).some((finding) =>
      finding.includes(
        'stale structural type alias LyraAccordionEventDetail'
      )
    ),
    'a direct structural type makes the former alias projection stale instead of preserving an exception forever'
  );

  const widened = structuredClone(normalizations);
  widened.structuralTypeAliases[0].target =
    '{ item: LyraAccordionItem | HTMLElement }';
  assert.equal(
    compareMappedSurfaces(upstream, target, {
      upstreamPrefix: 'wa-',
      rewrites: mapping.rewrites,
      normalizations: widened,
    }).filter(({ code }) => code === 'event-type-mismatch').length,
    1,
    'a changed exported shape immediately restores the migration-visible drift'
  );
});

test('method options permit explicit undefined only on already optional input properties', () => {
  const surface = (type, { defaultValue = '{}', returnType = 'WaTreeItem[]' } = {}) => ({
    attributes: [],
    properties: [],
    slots: [],
    events: [],
    parts: [],
    cssProperties: [],
    cssStates: [],
    methods: [{
      name: 'getChildrenItems',
      overloads: [{
        parameters: [{ name: 'options', type, optional: false, hasDefault: true, default: defaultValue }],
        returnType,
      }],
    }],
    native: { forwardedEvents: [], delegatedMethods: [] },
    form: { associated: false, properties: [], methods: [] },
  });
  const upstreamType = '{ includeDisabled?: boolean; depth?: number; label?: string | undefined }';
  const targetType = '{ includeDisabled?: boolean | undefined; depth?: number | undefined; label?: string | undefined }';
  const compare = (upstream, target) => compareMappedSurfaces(upstream, target, { upstreamPrefix: 'wa-' });
  const target = (type, options) => surface(type, { returnType: 'LyraTreeItem[]', ...options });

  assert.deepEqual(compare(surface(upstreamType), target(targetType)), []);
  assert.deepEqual(compare(
    surface('{ side?: Left | Right; nested?: { value: number } }'),
    target('{ side?: Left | undefined | Right; nested?: { value: number } }'),
  ), []);
  for (const [upstream, candidate] of [
    [surface(upstreamType), target(targetType.replace('depth?', 'depth'))],
    [surface(upstreamType), target(targetType.replace('number | undefined', 'string | undefined'))],
    [surface(upstreamType), target(targetType.replace('label?: string | undefined', 'label?: string'))],
    [surface('{ depth: number }'), target('{ depth: number | undefined }')],
    [surface('{ read?: () => number }'), target('{ read?: () => number | undefined }')],
    [surface('{ value?: T extends U ? A : B }'), target('{ value?: T extends U ? A : B | undefined }')],
    [surface('{ text?: "number" }'), target('{ text?: "number | undefined" }')],
    [surface(upstreamType), target(targetType, { defaultValue: '{ depth: 1 }' })],
    [surface(upstreamType), target(targetType, { returnType: 'LyraTreeItem[] | undefined' })],
  ]) {
    assert.deepEqual(compare(upstream, candidate).map(({ code }) => code), ['method-signature-mismatch']);
  }
});

test('reviewed unknown upstream method returns are comparison wildcards only for named methods', () => {
  const surface = {
    attributes: [],
    properties: [],
    slots: [],
    events: [],
    parts: [],
    cssProperties: [],
    cssStates: [],
    native: { forwardedEvents: [], delegatedMethods: [] },
    form: { associated: false, properties: [], methods: [] },
  };
  const upstream = {
    ...surface,
    methods: [
      {
        name: 'getFormattedValue',
        overloads: [{ parameters: [], returnType: 'unknown' }],
      },
      {
        name: 'checkValidity',
        overloads: [{ parameters: [], returnType: 'unknown' }],
      },
    ],
  };
  const target = {
    ...surface,
    methods: [
      {
        name: 'getFormattedValue',
        overloads: [{ parameters: [], returnType: 'string' }],
      },
      {
        name: 'checkValidity',
        overloads: [{ parameters: [], returnType: 'boolean' }],
      },
    ],
  };
  const normalizations = {
    unknownMethodReturnTypes: [{ method: 'getFormattedValue' }],
  };

  assert.deepEqual(
    compareMappedSurfaces(upstream, target, {
      upstreamPrefix: 'sl-',
      normalizations,
    }).map(({ code, member }) => ({ code, member })),
    [{ code: 'method-signature-mismatch', member: 'checkValidity' }],
    "the reviewed method accepts Lyra's concrete return while an unreviewed unknown stays drift"
  );
});

test('reviewed method-parameter aliases are exact and preserve every other signature check', () => {
  const surface = {
    attributes: [],
    properties: [],
    slots: [],
    events: [],
    parts: [],
    cssProperties: [],
    cssStates: [],
    native: { forwardedEvents: [], delegatedMethods: [] },
    form: { associated: false, properties: [], methods: [] },
  };
  const copyOptions =
    "{ columnIds?: string[]; includeHeaders?: boolean; format?: 'tsv' | 'csv'; escapeFormulas?: boolean; }";
  const exportOptions =
    '{ fileName?: string; columnIds?: string[]; includeHeaders?: boolean; delimiter?: string; escapeFormulas?: boolean; }';
  const csvOptions =
    '{ columnIds?: string[]; includeHeaders?: boolean; delimiter?: string; escapeFormulas?: boolean; }';
  const scrollOptions = "{ align?: 'start' | 'center' | 'end' }";
  const upstream = {
    ...surface,
    methods: [
      {
        name: 'copySelectedRows',
        overloads: [
          {
            parameters: [
              {
                name: 'options',
                type: copyOptions,
                optional: true,
                hasDefault: false,
              },
            ],
            returnType: 'unspecified-public-documentation',
          },
        ],
      },
      {
        name: 'exportDataAsCsv',
        overloads: [
          {
            parameters: [
              {
                name: 'options',
                type: exportOptions,
                optional: false,
                hasDefault: false,
              },
            ],
            returnType: 'unspecified-public-documentation',
          },
        ],
      },
      {
        name: 'getDataAsCsv',
        overloads: [
          {
            parameters: [
              {
                name: 'options',
                type: csvOptions,
                optional: false,
                hasDefault: false,
              },
            ],
            returnType: 'unspecified-public-documentation',
          },
        ],
      },
      {
        name: 'scrollToIndex',
        overloads: [
          {
            parameters: [
              {
                name: 'index',
                type: 'number',
                optional: false,
                hasDefault: false,
              },
              {
                name: 'options',
                type: scrollOptions,
                optional: false,
                hasDefault: false,
              },
            ],
            returnType: 'unspecified-public-documentation',
          },
        ],
      },
    ],
  };
  const target = {
    ...surface,
    methods: [
      {
        name: 'copySelectedRows',
        overloads: [
          {
            parameters: [
              {
                name: 'options',
                type: 'DataGridCopyOptions',
                optional: false,
                hasDefault: true,
                default: '{}',
              },
            ],
            returnType: 'number',
          },
        ],
      },
      {
        name: 'exportDataAsCsv',
        overloads: [
          {
            parameters: [
              {
                name: 'options',
                type: 'DataGridExportOptions',
                optional: false,
                hasDefault: true,
                default: '{}',
              },
            ],
            returnType: 'void',
          },
        ],
      },
      {
        name: 'getDataAsCsv',
        overloads: [
          {
            parameters: [
              {
                name: 'options',
                type: 'DataGridCsvOptions',
                optional: false,
                hasDefault: true,
                default: '{}',
              },
            ],
            returnType: 'string',
          },
        ],
      },
      {
        name: 'scrollToIndex',
        overloads: [
          {
            parameters: [
              {
                name: 'index',
                type: 'number',
                optional: false,
                hasDefault: false,
              },
              {
                name: 'options',
                type: 'DataGridScrollOptions',
                optional: false,
                hasDefault: true,
                default: '{}',
              },
            ],
            returnType: 'void',
          },
        ],
      },
    ],
  };
  const normalizations = {
    ...emptyNormalizations(),
    methodParameterTypeEquivalences: [
      {
        method: 'copySelectedRows',
        parameter: 'options',
        upstream: copyOptions,
        target: 'DataGridCopyOptions',
      },
      {
        method: 'exportDataAsCsv',
        parameter: 'options',
        upstream: exportOptions,
        target: 'DataGridExportOptions',
      },
      {
        method: 'getDataAsCsv',
        parameter: 'options',
        upstream: csvOptions,
        target: 'DataGridCsvOptions',
      },
      {
        method: 'scrollToIndex',
        parameter: 'options',
        upstream: scrollOptions,
        target: 'DataGridScrollOptions',
      },
    ],
  };
  const mapping = {
    upstreamTag: 'wa-data-grid',
    rewrites: emptyRewrites(),
    normalizations,
  };

  assert.deepEqual(
    compareMappedSurfaces(upstream, target, {
      upstreamPrefix: 'wa-',
      normalizations,
    }),
    []
  );
  assert.deepEqual(
    validateMappingNormalizations(mapping, { upstream, target }),
    []
  );

  const rewrittenTarget = structuredClone(target);
  rewrittenTarget.methods[0].name = 'copyRows';
  const rewrittenMapping = {
    ...mapping,
    rewrites: {
      ...emptyRewrites(),
      methods: [{ from: 'copySelectedRows', to: 'copyRows' }],
    },
  };
  assert.deepEqual(
    compareMappedSurfaces(upstream, rewrittenTarget, {
      upstreamPrefix: 'wa-',
      rewrites: rewrittenMapping.rewrites,
      normalizations,
    }),
    [],
    'an exact rule remains keyed to the upstream name when the method itself has a deterministic rewrite'
  );
  assert.deepEqual(
    validateMappingNormalizations(rewrittenMapping, {
      upstream,
      target: rewrittenTarget,
    }),
    []
  );

  const wrongType = structuredClone(target);
  wrongType.methods[0].overloads[0].parameters[0].type = 'OtherCopyOptions';
  assert.ok(
    compareMappedSurfaces(upstream, wrongType, {
      upstreamPrefix: 'wa-',
      normalizations,
    }).some(
      ({ code, member }) =>
        code === 'method-signature-mismatch' && member === 'copySelectedRows'
    ),
    'the exact target alias is required'
  );
  assert.ok(
    validateMappingNormalizations(mapping, {
      upstream,
      target: wrongType,
    }).some((finding) =>
      finding.includes(
        'stale target method-parameter type normalization copySelectedRows:options'
      )
    )
  );

  const wrongName = structuredClone(target);
  wrongName.methods[0].overloads[0].parameters[0].name = 'config';
  assert.ok(
    compareMappedSurfaces(upstream, wrongName, {
      upstreamPrefix: 'wa-',
      normalizations,
    }).some(
      ({ code, member }) =>
        code === 'method-signature-mismatch' && member === 'copySelectedRows'
    ),
    'an alias rule cannot hide a parameter rename'
  );
  assert.ok(
    validateMappingNormalizations(mapping, {
      upstream,
      target: wrongName,
    }).some((finding) =>
      finding.includes(
        'dangling target method parameter normalization copySelectedRows:options'
      )
    )
  );

  const staleUpstream = structuredClone(upstream);
  staleUpstream.methods[0].overloads[0].parameters[0].type =
    '{ columns?: string[] }';
  assert.ok(
    validateMappingNormalizations(mapping, {
      upstream: staleUpstream,
      target,
    }).some((finding) =>
      finding.includes(
        'stale upstream method-parameter type normalization copySelectedRows:options'
      )
    )
  );

  const dangling = structuredClone(normalizations);
  dangling.methodParameterTypeEquivalences[0].method = 'missingMethod';
  assert.ok(
    validateMappingNormalizations(
      { ...mapping, normalizations: dangling },
      { upstream, target }
    ).some((finding) =>
      finding.includes(
        'dangling upstream method-parameter type normalization missingMethod:options'
      )
    )
  );

  const duplicate = structuredClone(normalizations);
  duplicate.methodParameterTypeEquivalences.push(
    structuredClone(duplicate.methodParameterTypeEquivalences[0])
  );
  assert.ok(
    validateMappingNormalizations(
      { ...mapping, normalizations: duplicate },
      { upstream, target }
    ).some((finding) =>
      finding.includes(
        'duplicate normalizations.methodParameterTypeEquivalences rule copySelectedRows:options'
      )
    )
  );

  const missingDefault = structuredClone(target);
  delete missingDefault.methods[0].overloads[0].parameters[0].default;
  missingDefault.methods[0].overloads[0].parameters[0].hasDefault = false;
  assert.ok(
    compareMappedSurfaces(upstream, missingDefault, {
      upstreamPrefix: 'wa-',
      normalizations,
    }).some(
      ({ code, member }) =>
        code === 'method-signature-mismatch' && member === 'copySelectedRows'
    ),
    'an alias rule cannot hide the optional/default call contract'
  );

  const concreteReturnUpstream = structuredClone(upstream);
  concreteReturnUpstream.methods[3].overloads[0].returnType = 'void';
  const wrongReturn = structuredClone(target);
  wrongReturn.methods[3].overloads[0].returnType = 'Promise<void>';
  assert.ok(
    compareMappedSurfaces(concreteReturnUpstream, wrongReturn, {
      upstreamPrefix: 'wa-',
      normalizations,
    }).some(
      ({ code, member }) =>
        code === 'method-signature-mismatch' && member === 'scrollToIndex'
    ),
    'an alias rule cannot hide a concrete return mismatch'
  );

  const unsafe = structuredClone(normalizations);
  unsafe.methodParameterTypeEquivalences[0].target = 'any';
  const unsafeTarget = structuredClone(target);
  unsafeTarget.methods[0].overloads[0].parameters[0].type = 'any';
  assert.ok(
    validateMappingNormalizations(
      { ...mapping, normalizations: unsafe },
      { upstream, target: unsafeTarget }
    ).some((finding) =>
      finding.includes(
        'unsafe any method-parameter type normalization copySelectedRows:options'
      )
    ),
    'a reviewed alias cannot erase the method parameter contract with any'
  );

  for (const unsafeUnknownType of [
    'unknown | string',
    'Array<unknown>',
    '{ value: unknown }',
  ]) {
    const unknown = structuredClone(normalizations);
    unknown.methodParameterTypeEquivalences[0].upstream = unsafeUnknownType;
    unknown.methodParameterTypeEquivalences[0].target = 'NarrowValue';
    const unknownUpstream = structuredClone(upstream);
    unknownUpstream.methods[0].overloads[0].parameters[0].type =
      unsafeUnknownType;
    const unknownTarget = structuredClone(target);
    unknownTarget.methods[0].overloads[0].parameters[0].type = 'NarrowValue';
    assert.ok(
      compareMappedSurfaces(unknownUpstream, unknownTarget, {
        upstreamPrefix: 'wa-',
        normalizations: unknown,
      }).some(
        ({ code, member }) =>
          code === 'method-signature-mismatch' && member === 'copySelectedRows'
      ),
      'an unknown-containing source parameter never authorizes a narrowing alias'
    );
    assert.ok(
      validateMappingNormalizations(
        { ...mapping, normalizations: unknown },
        { upstream: unknownUpstream, target: unknownTarget }
      ).some((finding) =>
        finding.includes(
          'unsafe unknown method-parameter type normalization copySelectedRows:options'
        )
      )
    );
  }

  const unknownTargetRule = structuredClone(normalizations);
  unknownTargetRule.methodParameterTypeEquivalences[0].target =
    'Array<unknown>';
  const unknownTarget = structuredClone(target);
  unknownTarget.methods[0].overloads[0].parameters[0].type = 'Array<unknown>';
  assert.ok(
    compareMappedSurfaces(upstream, unknownTarget, {
      upstreamPrefix: 'wa-',
      normalizations: unknownTargetRule,
    }).some(
      ({ code, member }) =>
        code === 'method-signature-mismatch' && member === 'copySelectedRows'
    ),
    'an unknown-containing target parameter never authorizes an opaque alias'
  );
  assert.ok(
    validateMappingNormalizations(
      { ...mapping, normalizations: unknownTargetRule },
      { upstream, target: unknownTarget }
    ).some((finding) =>
      finding.includes(
        'unsafe unknown method-parameter type normalization copySelectedRows:options'
      )
    )
  );

  for (const [side, unsafeTemplateType] of [
    ['upstream', '`${any}`'],
    ['target', '`prefix-${unknown}`'],
  ]) {
    const templateRule = structuredClone(normalizations);
    const templateUpstream = structuredClone(upstream);
    const templateTarget = structuredClone(target);
    if (side === 'upstream') {
      templateRule.methodParameterTypeEquivalences[0].upstream =
        unsafeTemplateType;
      templateRule.methodParameterTypeEquivalences[0].target = 'NarrowValue';
      templateUpstream.methods[0].overloads[0].parameters[0].type =
        unsafeTemplateType;
      templateTarget.methods[0].overloads[0].parameters[0].type = 'NarrowValue';
    } else {
      templateRule.methodParameterTypeEquivalences[0].target =
        unsafeTemplateType;
      templateTarget.methods[0].overloads[0].parameters[0].type =
        unsafeTemplateType;
    }
    assert.ok(
      compareMappedSurfaces(templateUpstream, templateTarget, {
        upstreamPrefix: 'wa-',
        normalizations: templateRule,
      }).some(
        ({ code, member }) =>
          code === 'method-signature-mismatch' && member === 'copySelectedRows'
      ),
      'a template interpolation never authorizes an opaque method parameter alias'
    );
    assert.ok(
      validateMappingNormalizations(
        { ...mapping, normalizations: templateRule },
        { upstream: templateUpstream, target: templateTarget }
      ).some((finding) =>
        finding.includes(
          'unsafe template interpolation method-parameter type normalization copySelectedRows:options'
        )
      )
    );
  }

  const nonString = structuredClone(normalizations);
  nonString.methodParameterTypeEquivalences[0].upstream = 1;
  nonString.methodParameterTypeEquivalences[0].target = 2;
  const nonStringUpstream = structuredClone(upstream);
  nonStringUpstream.methods[0].overloads[0].parameters[0].type = 1;
  const nonStringTarget = structuredClone(target);
  nonStringTarget.methods[0].overloads[0].parameters[0].type = 2;
  assert.ok(
    compareMappedSurfaces(nonStringUpstream, nonStringTarget, {
      upstreamPrefix: 'wa-',
      normalizations: nonString,
    }).some(
      ({ code, member }) =>
        code === 'method-signature-mismatch' && member === 'copySelectedRows'
    ),
    'a non-string rule cannot authorize a synthetic parameter type mismatch'
  );
  assert.ok(
    validateMappingNormalizations(
      { ...mapping, normalizations: nonString },
      { upstream: nonStringUpstream, target: nonStringTarget }
    ).some((finding) =>
      finding.includes(
        'invalid normalizations.methodParameterTypeEquivalences rule'
      )
    )
  );

  for (const nameField of ['method', 'parameter']) {
    const whitespaceName = structuredClone(normalizations);
    whitespaceName.methodParameterTypeEquivalences[0][nameField] = '   ';
    assert.ok(
      validateMappingNormalizations(
        { ...mapping, normalizations: whitespaceName },
        { upstream, target }
      ).some((finding) =>
        finding.includes(
          'invalid normalizations.methodParameterTypeEquivalences rule'
        )
      ),
      `a whitespace-only ${nameField} cannot identify a reviewed method parameter alias`
    );
  }
});

test('wa-data-grid pins only its five reviewed public method-parameter aliases', () => {
  assert.deepEqual(
    reviewedMappingNormalizations('wa-data-grid')
      .methodParameterTypeEquivalences,
    [
      {
        // Parameter WIDENING, not an interface rename like the four below: `DataGridPinSide` is
        // `'left' | 'right' | 'start' | 'end' | false`, a strict superset of upstream's union, so
        // every call a `wa-data-grid` consumer can already write stays valid after the prefix
        // substitution. A narrowing here would not be reviewable this way.
        method: 'pinColumn',
        parameter: 'side',
        upstream: "'left' | 'right' | false",
        target: 'DataGridPinSide',
      },
      {
        method: 'copySelectedRows',
        parameter: 'options',
        upstream:
          "{ columnIds?: string[]; includeHeaders?: boolean; format?: 'tsv' | 'csv'; escapeFormulas?: boolean; }",
        target: 'DataGridCopyOptions',
      },
      {
        method: 'exportDataAsCsv',
        parameter: 'options',
        upstream:
          '{ fileName?: string; columnIds?: string[]; includeHeaders?: boolean; delimiter?: string; escapeFormulas?: boolean; }',
        target: 'DataGridExportOptions',
      },
      {
        method: 'getDataAsCsv',
        parameter: 'options',
        upstream:
          '{ columnIds?: string[]; includeHeaders?: boolean; delimiter?: string; escapeFormulas?: boolean; }',
        target: 'DataGridCsvOptions',
      },
      {
        method: 'scrollToIndex',
        parameter: 'options',
        upstream: "{ align?: 'start' | 'center' | 'end' }",
        target: 'DataGridScrollOptions',
      },
    ]
  );
  assert.deepEqual(
    reviewedMappingNormalizations('wa-option').methodParameterTypeEquivalences,
    [],
    'an unrelated mapping cannot inherit the data-grid alias review'
  );
});

test('reviewed derived defaults preserve a dynamic target value without inventing a static default', () => {
  const surface = {
    properties: [],
    slots: [],
    events: [],
    parts: [],
    cssProperties: [],
    cssStates: [],
    methods: [],
    native: { forwardedEvents: [], delegatedMethods: [] },
    form: { associated: false, properties: [], methods: [] },
  };
  const upstream = {
    ...surface,
    attributes: [
      {
        name: 'rel',
        property: 'rel',
        hasDefault: true,
        default: 'noreferrer noopener',
      },
    ],
  };
  const target = {
    ...surface,
    attributes: [{ name: 'rel', property: 'rel', hasDefault: false }],
  };
  const normalizations = {
    derivedDefaultEquivalences: [
      {
        memberKind: 'attribute',
        member: 'rel',
        upstream: 'noreferrer noopener',
        target: 'noopener noreferrer',
      },
    ],
  };

  assert.deepEqual(
    compareMappedSurfaces(upstream, target, {
      upstreamPrefix: 'sl-',
      normalizations,
    }),
    []
  );
  assert.ok(
    compareMappedSurfaces(upstream, target, { upstreamPrefix: 'sl-' }).some(
      ({ code, member }) => code === 'default-mismatch' && member === 'rel'
    ),
    'the dynamic-value exception is never inferred without an explicit reviewed rule'
  );

  const mappingNormalizations = {
    ...emptyNormalizations(),
    derivedDefaultEquivalences: normalizations.derivedDefaultEquivalences,
  };
  assert.deepEqual(
    validateMappingNormalizations(
      { upstreamTag: 'sl-button', normalizations: mappingNormalizations },
      { upstream, target }
    ),
    []
  );
  const staleTarget = structuredClone(target);
  staleTarget.attributes[0].hasDefault = true;
  staleTarget.attributes[0].default = 'noopener noreferrer';
  assert.ok(
    validateMappingNormalizations(
      { upstreamTag: 'sl-button', normalizations: mappingNormalizations },
      { upstream, target: staleTarget }
    ).some((finding) => finding.includes('stale derived target default'))
  );
});

test('native event review compares constructors and propagation flags, not names alone', () => {
  const normalized = normalizeDeclaration(
    {
      customElement: true,
      tagName: 'lr-native-events',
      events: [
        {
          name: 'input',
          type: { text: 'InputEvent' },
          description:
            'A bubbling, composed, non-cancelable native input event.',
        },
        {
          name: 'pause',
          type: { text: 'Event' },
          description: 'A non-bubbling and non-composed native media event.',
        },
        {
          name: 'change',
          type: { text: 'Event & { readonly detail: { value: string } }' },
          description:
            'A bubbling, composed native change event with compatibility detail.',
        },
      ],
    },
    { ecosystem: 'lyra' }
  );
  assert.deepEqual(normalized.events, [
    {
      name: 'change',
      type: 'Event & { readonly detail: { value: string } }',
      cancelable: 'never',
      constructor: 'Event',
      bubbles: true,
      composed: true,
    },
    {
      name: 'input',
      type: 'InputEvent',
      cancelable: 'never',
      constructor: 'InputEvent',
      bubbles: true,
      composed: true,
    },
    {
      name: 'pause',
      type: 'Event',
      cancelable: 'never',
      constructor: 'Event',
      bubbles: false,
      composed: false,
    },
  ]);

  const base = {
    attributes: [],
    properties: [],
    slots: [],
    parts: [],
    cssProperties: [],
    cssStates: [],
    methods: [],
    native: { forwardedEvents: ['input'], delegatedMethods: [] },
    form: { associated: false, properties: [], methods: [] },
  };
  const upstream = {
    ...base,
    events: [
      {
        name: 'input',
        type: 'InputEvent',
        cancelable: 'never',
        constructor: 'InputEvent',
        bubbles: true,
        composed: true,
      },
    ],
  };
  const target = {
    ...base,
    events: [
      {
        name: 'input',
        type: 'CustomEvent<undefined>',
        cancelable: 'never',
        constructor: 'CustomEvent<undefined>',
        bubbles: false,
        composed: false,
      },
    ],
  };
  assert.deepEqual(
    compareMappedSurfaces(upstream, target, { upstreamPrefix: 'wa-' }).map(
      ({ code }) => code
    ),
    [
      'event-bubbles-mismatch',
      'event-composed-mismatch',
      'event-constructor-mismatch',
      'event-type-mismatch',
    ]
  );

  const published = normalizeDeclaration(
    {
      customElement: true,
      tagName: 'wa-published-events',
      events: [
        {
          name: 'wa-detail',
          type: { text: '{ item: WaAccordionItem }' },
          description: 'Emitted with the affected item.',
        },
        {
          name: 'wa-input',
          type: { text: 'InputEvent' },
          description: 'A bubbling and composed input event.',
        },
        {
          name: 'wa-focus',
          type: { text: 'FocusEvent' },
          description: 'A bubbling and composed focus event.',
        },
        {
          name: 'wa-custom',
          type: { text: 'CustomEvent<{ value: string }>' },
          description: 'A cancelable custom event.',
        },
      ],
    },
    { ecosystem: 'webawesome' }
  );
  const publishedEvent = (name) =>
    published.events.find((event) => event.name === name);
  assert.equal(
    Object.hasOwn(publishedEvent('wa-detail'), 'constructor'),
    false,
    'an event detail payload is not misclassified as a DOM event constructor'
  );
  assert.equal(
    publishedEvent('wa-detail').cancelable,
    'unspecified-public-documentation'
  );
  assert.equal(publishedEvent('wa-input').constructor, 'InputEvent');
  assert.equal(publishedEvent('wa-focus').constructor, 'FocusEvent');
  assert.equal(publishedEvent('wa-custom').constructor, 'CustomEvent');
  assert.equal(publishedEvent('wa-custom').cancelable, 'always');
});

test('combobox native value events retain their propagation contract in the manifest', async () => {
  const manifest = await liveGeneratedManifest();
  const declaration = manifest.modules.flatMap((module) => module.declarations ?? [])
    .find((entry) => entry.tagName === 'lr-combobox');
  assert.ok(declaration);
  const events = normalizeDeclaration(declaration, { ecosystem: 'lyra' }).events;
  for (const name of ['input', 'change']) {
    const event = events.find((entry) => entry.name === name);
    assert.ok(event, `lr-combobox#${name}`);
    assert.equal(event.constructor, 'Event');
    assert.equal(event.bubbles, true);
    assert.equal(event.composed, true);
    assert.equal(event.cancelable, 'never');
  }
});

test('reviewed comparison normalizations cover only exact default pairs and inferred analyzer attributes', () => {
  const upstream = {
    attributes: [
      {
        name: 'get-tag',
        property: 'getTag',
        inferred: true,
        hasDefault: false,
      },
      {
        name: 'size',
        property: 'size',
        inferred: false,
        hasDefault: true,
        default: 'medium',
      },
    ],
    properties: [
      { name: 'filter', attribute: null, hasDefault: true, default: null },
      { name: 'getTag', attribute: 'get-tag', hasDefault: false },
      { name: 'size', attribute: 'size', hasDefault: true, default: 'medium' },
    ],
    slots: [],
    events: [],
    parts: [],
    cssProperties: [],
    cssStates: [],
    methods: [],
    native: { forwardedEvents: [], delegatedMethods: [] },
    form: { associated: false, properties: [], methods: [] },
  };
  const target = {
    attributes: [
      {
        name: 'size',
        property: 'size',
        inferred: false,
        hasDefault: true,
        default: 'm',
      },
    ],
    properties: [
      { name: 'filter', attribute: null, hasDefault: true, default: '' },
      { name: 'getTag', attribute: null, hasDefault: false },
      { name: 'size', attribute: 'size', hasDefault: true, default: 'm' },
    ],
    slots: [],
    events: [],
    parts: [],
    cssProperties: [],
    cssStates: [],
    methods: [],
    native: { forwardedEvents: [], delegatedMethods: [] },
    form: { associated: false, properties: [], methods: [] },
  };
  const normalizations = emptyNormalizations();
  normalizations.defaultEquivalences.push(
    {
      memberKind: 'attribute',
      member: 'size',
      upstream: 'medium',
      target: 'm',
    },
    { memberKind: 'property', member: 'filter', upstream: null, target: '' }
  );
  normalizations.inferredAttributeSuppressions.push({
    attribute: 'get-tag',
    property: 'getTag',
  });

  const unnormalized = compareMappedSurfaces(upstream, target, {
    upstreamPrefix: 'sl-',
  });
  assert.ok(
    unnormalized.some(
      ({ code, member }) => code === 'missing-attribute' && member === 'get-tag'
    )
  );
  assert.equal(
    unnormalized.filter(({ code }) => code === 'default-mismatch').length,
    2
  );
  assert.deepEqual(
    compareMappedSurfaces(upstream, target, {
      upstreamPrefix: 'sl-',
      normalizations,
    }),
    []
  );

  const missingProperty = structuredClone(target);
  missingProperty.properties = missingProperty.properties.filter(
    ({ name }) => name !== 'getTag'
  );
  assert.deepEqual(
    compareMappedSurfaces(upstream, missingProperty, {
      upstreamPrefix: 'sl-',
      normalizations,
    }),
    [{ code: 'missing-property', section: 'properties', member: 'getTag' }],
    'suppressing analyzer-only attribute noise still requires the public target property'
  );

  const explicitAttribute = structuredClone(upstream);
  explicitAttribute.attributes.find(
    ({ name }) => name === 'get-tag'
  ).inferred = false;
  assert.ok(
    compareMappedSurfaces(explicitAttribute, target, {
      upstreamPrefix: 'sl-',
      normalizations,
    }).some(
      ({ code, member }) => code === 'missing-attribute' && member === 'get-tag'
    ),
    'comparison never suppresses an explicit upstream attribute'
  );
});

test('reviewed form-owner normalizations stay explicit and modal remains a property-only controller', () => {
  for (const tag of ['sl-checkbox', 'sl-range', 'sl-switch']) {
    assert.ok(
      reviewedMappingNormalizations(tag).defaultEquivalences.some(
        (entry) =>
          entry.memberKind === 'attribute' &&
          entry.member === 'form' &&
          entry.upstream === '' &&
          entry.target === null
      ),
      `${tag} reviews the equivalent unresolved form-owner defaults`
    );
  }
  const shoelaceDialog = normalizeDeclaration(
    {
      customElement: true,
      tagName: 'sl-dialog',
      members: [
        {
          kind: 'field',
          name: 'modal',
          type: { text: 'Modal' },
          default: 'new Modal(this)',
        },
      ],
    },
    { ecosystem: 'shoelace' }
  );
  assert.deepEqual(shoelaceDialog.attributes, []);
  assert.equal(
    shoelaceDialog.properties.find(({ name }) => name === 'modal')?.type,
    'Modal'
  );
  for (const tag of ['sl-dialog', 'sl-drawer']) {
    const modal = reviewedMappingNormalizations(tag).defaultEquivalences.find(
      (entry) => entry.memberKind === 'property' && entry.member === 'modal'
    );
    assert.equal(modal?.upstream, 'new Modal(this)');
    assert.match(modal?.target ?? '', /^\{ activateExternal:/);
  }
});

test('reviewed type equivalences stay exact per upstream tag and public member', () => {
  const hasTypeRule = (tag, memberKind, member, upstream, target) =>
    reviewedMappingNormalizations(tag).typeEquivalences.some(
      (entry) =>
        entry.memberKind === memberKind &&
        entry.member === member &&
        entry.upstream === upstream &&
        entry.target === target
    );

  assert.equal(
    reviewedMappingNormalizations('sl-button').typeEquivalences.some(
      (entry) =>
        entry.memberKind === 'attribute' && entry.member === 'form'
    ),
    false,
    'the stale form-owner attribute/property type rewrite stays removed'
  );
  assert.ok(
    hasTypeRule(
      'wa-page',
      'attribute',
      'view',
      "'mobile' | 'desktop'",
      'PageView'
    ),
    'a local opaque alias is recorded as its exact manifest pair'
  );
  assert.ok(
    hasTypeRule('wa-chart', 'attribute', 'type', 'ChartType', 'LyraChartType'),
    'the pinned Chart.js registry alias review is limited to the mirrored chart tags'
  );
  for (const upstreamTag of [
    'wa-bar-chart',
    'wa-bubble-chart',
    'wa-doughnut-chart',
    'wa-line-chart',
    'wa-pie-chart',
    'wa-polar-area-chart',
    'wa-radar-chart',
    'wa-scatter-chart',
  ]) {
    assert.ok(
      hasTypeRule(upstreamTag, 'attribute', 'type', 'ChartType', 'LyraChartType'),
      `${upstreamTag} maps Chart.js's controller union to its writable Lyra equivalent`
    );
  }
  assert.ok(
    hasTypeRule(
      'wa-chart',
      'property',
      'config',
      "ChartJS['config']",
      'LyraChartConfiguration | undefined'
    ),
    'the owned chart configuration capability is pinned to its exact current manifest spelling'
  );
  assert.ok(
    hasTypeRule(
      'wa-markdown',
      'property',
      'marked',
      'Marked',
      'LyraMarkedParser | undefined'
    ),
    'the owned Markdown parser capability is pinned to its exact current manifest spelling'
  );
  assert.ok(
    hasTypeRule(
      'wa-video-playlist',
      'attribute',
      'controls',
      "'none' | 'standard' | 'full'",
      'LyraVideoControls'
    ),
    'manual upstream snapshots use the same exact type-normalization contract'
  );
  assert.equal(
    hasTypeRule(
      'wa-accordion',
      'event',
      'wa-expand',
      '{ item: WaAccordionItem }',
      'CustomEvent<LyraAccordionEventDetail>'
    ),
    false,
    'an event-detail widening is a migration warning, not a type equivalence'
  );
  for (const [tag, members] of [
    ['wa-button', ['name']],
    ['wa-checkbox', ['name', 'value']],
    ['wa-color-picker', ['name', 'value']],
    ['wa-combobox', ['name']],
    ['wa-date-input', ['name']],
    ['wa-input', ['name', 'value']],
    ['wa-known-date', ['name']],
    ['wa-number-input', ['name', 'value']],
    ['wa-otp-input', ['name', 'value']],
    ['wa-popover', ['for']],
    ['wa-radio', ['name']],
    ['wa-radio-group', ['name', 'value']],
    ['wa-rating', ['name']],
    ['wa-select', ['name']],
    ['wa-switch', ['name', 'value']],
    ['wa-textarea', ['name']],
    ['wa-time-input', ['name']],
    ['wa-tooltip', ['for']],
  ]) {
    for (const member of members) {
      assert.ok(
        hasTypeRule(tag, 'attribute', member, 'string | null', 'string'),
        `${tag}.${member} records its exact nullable-write/string-read representation`
      );
    }
  }
  for (const [tag, memberKind, member, upstream, target] of [
    [
      'sl-badge',
      'attribute',
      'variant',
      "'primary' | 'success' | 'neutral' | 'warning' | 'danger'",
      'BadgeVariant',
    ],
    [
      'sl-button',
      'attribute',
      'formenctype',
      "'application/x-www-form-urlencoded' | 'multipart/form-data' | 'text/plain'",
      'ButtonFormEnctype | undefined',
    ],
    [
      'sl-button',
      'attribute',
      'formmethod',
      "'post' | 'get'",
      'ButtonFormMethod | undefined',
    ],
    [
      'sl-button',
      'attribute',
      'variant',
      "'default' | 'primary' | 'success' | 'neutral' | 'warning' | 'danger' | 'text'",
      'ButtonVariant',
    ],
    [
      'sl-tag',
      'attribute',
      'size',
      "'small' | 'medium' | 'large'",
      'BadgeSize',
    ],
    [
      'sl-tag',
      'attribute',
      'variant',
      "'primary' | 'success' | 'neutral' | 'warning' | 'danger' | 'text'",
      'TagVariant',
    ],
    [
      'wa-badge',
      'attribute',
      'variant',
      "'brand' | 'neutral' | 'success' | 'warning' | 'danger'",
      'BadgeVariant',
    ],
    [
      'wa-button',
      'attribute',
      'variant',
      "'neutral' | 'brand' | 'success' | 'warning' | 'danger'",
      'ButtonVariant',
    ],
    [
      'wa-date-input',
      'property',
      'validators',
      'Validator[]',
      'LyraDateInputValidator[]',
    ],
    [
      'wa-rating',
      'attribute',
      'size',
      "'xs' | 's' | 'm' | 'l' | 'xl'",
      'LyraRatingSize',
    ],
    [
      'wa-tag',
      'attribute',
      'size',
      "'xs' | 's' | 'm' | 'l' | 'xl'",
      'BadgeSize',
    ],
    [
      'wa-tag',
      'attribute',
      'variant',
      "'brand' | 'neutral' | 'success' | 'warning' | 'danger'",
      'TagVariant',
    ],
    [
      'wa-toast-item',
      'attribute',
      'size',
      "'xs' | 's' | 'm' | 'l' | 'xl'",
      'LyraToastSize',
    ],
  ]) {
    assert.ok(
      hasTypeRule(tag, memberKind, member, upstream, target),
      `${tag}.${member} records its exact public alias representation`
    );
  }
  assert.equal(
    reviewedMappingNormalizations('sl-button').typeEquivalences.some(
      ({ member }) => member === 'form-enctype' || member === 'form-method'
    ),
    false,
    'sl-button type equivalences use the published native attribute spellings, not stale aliases'
  );
  assert.equal(
    reviewedMappingNormalizations('wa-option').typeEquivalences.length,
    0,
    'an unrelated tag never inherits a global type alias exception'
  );
});

test('raw-token preserving aliases keep the six affected mappings release-safe', async () => {
  const inventory = readJson('scripts', 'fixtures', 'component-inventory.json');
  const upstreams = new Map(
    Object.values(inventory.upstreams)
      .flatMap(({ components }) => components)
      .map((component) => [component.tag, component.surface])
  );
  const liveTargets = new Map(
    normalizeManifest(
      expandLyraInventoryManifest(
        (await liveGeneratedManifest())
      ),
      { ecosystem: 'lyra' }
    ).map((component) => [component.tag, component.surface])
  );
  const expectedTargetTypes = new Map([
    ['sl-badge', new Map([['variant', 'BadgeVariant']])],
    [
      'sl-tag',
      new Map([
        ['size', 'BadgeSize'],
        ['variant', 'TagVariant'],
      ]),
    ],
    ['wa-badge', new Map([['variant', 'BadgeVariant']])],
    ['wa-rating', new Map([['size', 'LyraRatingSize']])],
    [
      'wa-tag',
      new Map([
        ['size', 'BadgeSize'],
        ['variant', 'TagVariant'],
      ]),
    ],
    ['wa-toast-item', new Map([['size', 'LyraToastSize']])],
  ]);

  for (const [upstreamTag, memberTypes] of expectedTargetTypes) {
    const mapping = inventory.mappings.find(
      (entry) => entry.upstreamTag === upstreamTag
    );
    const upstream = upstreams.get(upstreamTag);
    const target = liveTargets.get(mapping?.targetTag);
    assert.ok(mapping, `${upstreamTag} must have a pinned mapping`);
    assert.ok(upstream, `${upstreamTag} must have a pinned public surface`);
    assert.ok(
      target,
      `${mapping.targetTag} must resolve in the fresh manifest`
    );
    assert.equal(
      mapping.decisionSource,
      'derived',
      `${upstreamTag} must not retain a manual release blocker`
    );

    const normalizations = reviewedMappingNormalizations(upstreamTag);
    for (const [member, expectedType] of memberTypes) {
      assert.equal(
        target.attributes.find((attribute) => attribute.name === member)?.type,
        expectedType,
        `${mapping.targetTag}.${member} keeps the current raw-token alias`
      );
      assert.equal(
        normalizations.typeEquivalences.find(
          (rule) => rule.memberKind === 'attribute' && rule.member === member
        )?.target,
        expectedType,
        `${upstreamTag}.${member} reviews that exact live alias instead of a stale expanded union`
      );
    }

    const currentMapping = { ...mapping, normalizations };
    assert.deepEqual(
      validateMappingNormalizations(currentMapping, { upstream, target }),
      [],
      `${upstreamTag} has no stale or dangling comparison normalization`
    );
    assert.deepEqual(
      compareMappedSurfaces(upstream, target, {
        upstreamPrefix: mapping.upstream === 'webawesome' ? 'wa-' : 'sl-',
        rewrites: mapping.rewrites,
        normalizations,
      }),
      [],
      `${upstreamTag} regenerates as a supported rewritten mapping`
    );
  }
});

test('combobox lifecycle cancelability reviews match the live connected and disconnect paths', () => {
  assert.deepEqual(
    reviewedMappingNormalizations('wa-combobox').cancelabilityEquivalences,
    [
      { event: 'wa-hide', upstream: 'never', target: 'conditional' },
      { event: 'wa-invalid', upstream: 'never', target: 'always' },
      { event: 'wa-show', upstream: 'never', target: 'always' },
    ]
  );
});

test('carousel event-detail widenings require explicit migration review', () => {
  const cases = [
    {
      upstreamTag: 'sl-carousel',
      targetTag: 'lr-carousel',
      event: 'sl-slide-change',
      flags: ['event-detail-slide-type-widening'],
      rationale: /arbitrary HTMLElement slides.*item-specific members/iu,
      drift: [
        {
          code: 'event-type-mismatch',
          section: 'events',
          member: 'sl-slide-change',
          expected: '{ index: number, slide: LyraCarouselItem }',
          actual: 'CustomEvent<{ index: number; slide: HTMLElement }>',
        },
      ],
    },
    {
      upstreamTag: 'wa-carousel',
      targetTag: 'lr-carousel',
      event: 'wa-slide-change',
      // Web Awesome 3.16 stopped documenting `slides`; Lyra keeps its read-only count.
      flags: ['event-detail-slide-type-widening'],
      rationale: /arbitrary HTMLElement slides/iu,
      drift: [
        {
          code: 'event-type-mismatch',
          section: 'events',
          member: 'wa-slide-change',
          expected: '{ index: number, slide: LyraCarouselItem }',
          actual: 'CustomEvent<{ index: number; slide: HTMLElement }>',
        },
      ],
    },
  ];

  for (const {
    upstreamTag,
    targetTag,
    event,
    flags,
    rationale,
    drift,
  } of cases) {
    assert.equal(
      reviewedMappingNormalizations(upstreamTag).typeEquivalences.some(
        (entry) => entry.memberKind === 'event' && entry.member === event
      ),
      false,
      `${upstreamTag} must not suppress the widened event detail as an equivalence`
    );
    const decision = reviewedMigrationDecision(upstreamTag);
    assert.equal(decision?.classification, 'warning-required');
    assert.deepEqual(decision?.expectedDrift, drift);
    assert.match(decision?.rationale ?? '', rationale);

    const parity = migrationParityMetadata({
      upstream: {
        tag: upstreamTag,
        review: { status: 'complete' },
        surface: { slots: [{ name: '' }] },
      },
      target: { tag: targetTag, rootIncluded: true, optionalPeers: [] },
      classification: 'warning-required',
      comparisonPerformed: true,
    });
    assert.deepEqual(parity.behaviorReviewFlags, flags);
  }
});

test('C-567 accordion readonly event-detail snapshot is reviewed warning-required drift', () => {
  const normalizations = reviewedMappingNormalizations('wa-accordion');
  assert.deepEqual(
    normalizations.structuralTypeAliases,
    [],
    'the readonly LyraEventDetailSnapshot wrapper is real drift, not an alias the comparison can see through'
  );

  const decision = reviewedMigrationDecision('wa-accordion');
  assert.equal(decision?.classification, 'warning-required');
  assert.deepEqual(
    decision?.expectedDrift,
    ['wa-after-collapse', 'wa-after-expand', 'wa-collapse', 'wa-expand']
      .map((member) => ({
        code: 'event-type-mismatch',
        section: 'events',
        member,
        expected: '{ item: LyraAccordionItem }',
        actual: 'CustomEvent<LyraEventDetailSnapshot<LyraAccordionEventDetail>>',
      }))
  );

  const inventory = readJson(
    'scripts',
    'fixtures',
    'component-inventory.json'
  );
  const storedMapping = inventory.mappings.find(
    (mapping) => mapping.upstreamTag === 'wa-accordion'
  );
  const upstream = inventory.upstreams.webawesome.components.find(
    (component) => component.tag === 'wa-accordion'
  );
  const target = inventory.components.find(
    (component) => component.tag === 'lr-accordion'
  );
  assert.deepEqual(
    compareMappedSurfaces(upstream.surface, target.surface, {
      upstreamPrefix: 'wa-',
      rewrites: storedMapping.rewrites,
      normalizations,
    })
      .filter(({ section }) => section === 'events')
      .map(({ code, section, member }) => ({ code, section, member })),
    ['wa-after-collapse', 'wa-after-expand', 'wa-collapse', 'wa-expand'].map(
      (member) => ({ code: 'event-type-mismatch', section: 'events', member })
    ),
    'the live comparison reproduces exactly the reviewed expected drift, not more and not less'
  );

  const parity = migrationParityMetadata({
    upstream: {
      tag: 'wa-accordion',
      review: { status: 'complete' },
      surface: { slots: [{ name: '' }] },
    },
    target: {
      tag: 'lr-accordion',
      rootIncluded: true,
      optionalPeers: [],
    },
    classification: 'warning-required',
    comparisonPerformed: true,
  });
  assert.deepEqual(
    parity.behaviorReviewFlags,
    ['warning-required-mapping'],
    'the readonly-snapshot behavior keeps the warning-required flag instead of silently clearing it'
  );
});

// The reviewed 3.15 `wa-page` adjudication, kept as test data for the method-edge machinery. Web
// Awesome 3.16 no longer documents the method, so the production table is empty.
const PAGE_EDGE_RATIONALE =
  'Lyra returns a finite 0 for null and for an element in a detached document with no viewport; Web Awesome 3.15 returns null for null and measures detached-document geometry against the ambient page viewport.';
const REVIEWED_PAGE_EDGES = new Map([['wa-page', [{
  method: 'visiblePixelsInViewport',
  cases: [
    { case: 'null-argument', arguments: ['null'], upstream: { kind: 'sentinel', value: null }, target: { kind: 'sentinel', value: 0 } },
    {
      case: 'detached-document-element', arguments: ['detached-document-element'],
      upstream: { kind: 'measurement', basis: 'ambient-page-viewport' }, target: { kind: 'sentinel', value: 0 },
    },
  ],
  rationale: PAGE_EDGE_RATIONALE,
}]]]);

test('C-576 a reviewed method-edge sentinel divergence is migration-visible behavior', () => {
  const upstream = {
    tag: 'wa-page',
    review: { status: 'complete' },
    surface: {
      slots: [{ name: '' }],
      methods: [
        {
          name: 'visiblePixelsInViewport',
          overloads: [
            {
              parameters: [
                {
                  name: 'element',
                  type: 'HTMLElement | null',
                  optional: false,
                  hasDefault: false,
                },
              ],
              returnType: 'unspecified-public-documentation',
            },
          ],
          edgeSemantics: {
            evidence: 'pinned-runtime',
            cases: [
              {
                case: 'null-argument',
                arguments: ['null'],
                outcome: { kind: 'sentinel', value: null },
              },
              {
                case: 'detached-document-element',
                arguments: ['detached-document-element'],
                outcome: {
                  kind: 'measurement',
                  basis: 'ambient-page-viewport',
                },
              },
            ],
          },
        },
      ],
    },
  };
  const target = {
    tag: 'lr-page',
    rootIncluded: true,
    optionalPeers: [],
    surface: {
      methods: [
        {
          name: 'visiblePixelsInViewport',
          overloads: [
            {
              parameters: [
                {
                  name: 'element',
                  type: 'HTMLElement | null',
                  optional: false,
                  hasDefault: false,
                },
              ],
              returnType: 'number',
            },
          ],
        },
      ],
    },
  };

  const review = reviewedMethodEdgeParity(upstream, target, REVIEWED_PAGE_EDGES);
  assert.equal(review.status, 'warning-required');
  assert.match(
    review.rationale,
    /finite 0.*null.*detached.*ambient page viewport/iu
  );
  assert.deepEqual(review.methods, [
    {
      method: 'visiblePixelsInViewport',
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
        {
          case: 'detached-document-element',
          arguments: ['detached-document-element'],
          upstream: {
            kind: 'measurement',
            basis: 'ambient-page-viewport',
          },
          target: { kind: 'sentinel', value: 0 },
          status: 'different',
        },
      ],
      rationale: PAGE_EDGE_RATIONALE,
    },
  ]);

  const parity = migrationParityMetadata({
    upstream,
    target,
    classification: 'warning-required',
    comparisonPerformed: true,
    methodEdges: review.methods,
  });
  assert.deepEqual(parity.methodEdges, review.methods);
  assert.deepEqual(parity.behaviorReviewFlags, [
    'method-edge-return-sentinel-divergence',
  ]);
  const mapping = {
    upstreamTag: 'wa-page',
    classification: 'warning-required',
    rationale: review.rationale,
    parity,
  };
  assert.deepEqual(
    validateMethodEdgeParity(mapping, {
      upstream: upstream.surface,
      target: target.surface,
    }),
    []
  );

  const falselyExact = structuredClone(mapping);
  falselyExact.classification = 'exact';
  falselyExact.rationale = null;
  falselyExact.parity.behaviorReviewFlags = [];
  const falseExactFindings = validateMethodEdgeParity(falselyExact, {
    upstream: upstream.surface,
    target: target.surface,
  });
  assert.ok(
    falseExactFindings.some((finding) =>
      finding.includes(
        'method-edge divergence requires warning-required classification'
      )
    )
  );
  assert.ok(
    falseExactFindings.some((finding) =>
      finding.includes(
        'missing method-edge-return-sentinel-divergence behavior flag'
      )
    )
  );

  const omittedReview = structuredClone(mapping);
  delete omittedReview.parity.methodEdges;
  assert.ok(
    validateMethodEdgeParity(omittedReview, {
      upstream: upstream.surface,
      target: target.surface,
    }).some((finding) =>
      finding.includes('missing method-edge parity review')
    )
  );

  const stale = structuredClone(upstream);
  stale.surface.methods[0].edgeSemantics.cases[0].outcome = {
    kind: 'sentinel',
    value: 0,
  };
  assert.throws(
    () => reviewedMethodEdgeParity(stale, target, REVIEWED_PAGE_EDGES),
    /wa-page#visiblePixelsInViewport: reviewed upstream method-edge evidence changed/u,
    'a package observation change invalidates the reviewed divergence instead of retaining stale guidance'
  );
});

test('C-576 the pinned Web Awesome artifact carries no method-edge evidence once the method is undocumented', () => {
  const upstreamTags = readJson('scripts', 'fixtures', 'upstream-tags.json');
  assert.equal(upstreamTags.webawesome.version, '3.16.0');
  assert.equal(upstreamTags.webawesome.runtimeMethodEdgeSemantics, undefined);
  const upstream = {
    tag: 'wa-page',
    surface: { methods: [{ name: 'visiblePixelsInViewport', edgeSemantics: { evidence: 'pinned-runtime', cases: [] } }] },
  };
  assert.throws(() => reviewedMethodEdgeParity(upstream, null), /pinned method-edge evidence has no reviewed migration adjudication/u);
  assert.equal(reviewedMethodEdgeParity({ tag: 'wa-page', surface: { methods: [] } }, null).status, 'not-applicable');
});

test('Shoelace lifecycle cancelability differences require migration warnings', () => {
  const cases = [
    ['sl-alert', 'lr-alert', 'always'],
    ['sl-dialog', 'lr-dialog', 'conditional'],
    ['sl-drawer', 'lr-drawer', 'always'],
    ['sl-dropdown', 'lr-dropdown', 'always'],
    ['sl-tooltip', 'lr-tooltip', 'always'],
  ];

  for (const [upstreamTag, targetTag, targetHide] of cases) {
    const expectedDrift = [
      {
        code: 'cancelability-mismatch',
        section: 'events',
        member: 'sl-hide',
        expected: 'never',
        actual: targetHide,
      },
      {
        code: 'cancelability-mismatch',
        section: 'events',
        member: 'sl-show',
        expected: 'never',
        actual: 'always',
      },
    ];
    const decision = reviewedMigrationDecision(upstreamTag);
    assert.equal(decision?.classification, 'warning-required');
    assert.deepEqual(decision?.expectedDrift, expectedDrift);
    assert.match(
      decision?.rationale ?? '',
      /pinned runtime.*non-cancelable.*pre-state veto/iu
    );
    assert.deepEqual(
      reviewedMappingNormalizations(upstreamTag).cancelabilityEquivalences,
      [],
      `${upstreamTag} must expose the lifecycle mismatch instead of suppressing it`
    );

    const parity = migrationParityMetadata({
      upstream: {
        tag: upstreamTag,
        review: { status: 'complete' },
        surface: { slots: [] },
      },
      target: { tag: targetTag, rootIncluded: true, optionalPeers: [] },
      classification: 'warning-required',
      comparisonPerformed: true,
    });
    assert.deepEqual(parity.behaviorReviewFlags, [
      'lifecycle-event-cancelability-and-phase',
    ]);
  }
});

test('the checked-in sl-alert mapping carries the complete normalization schema', () => {
  const inventory = readJson('scripts', 'fixtures', 'component-inventory.json');
  const mapping = inventory.mappings.find(
    ({ upstreamTag }) => upstreamTag === 'sl-alert'
  );
  const upstream = inventory.upstreams.shoelace.components.find(
    ({ tag }) => tag === 'sl-alert'
  );
  const target = inventory.components.find(({ tag }) => tag === 'lr-alert');

  assert.ok(mapping);
  assert.deepEqual(
    Object.keys(mapping.normalizations).sort(),
    Object.keys(emptyNormalizations()).sort(),
    'every comparison-only normalization section is explicit in the persisted mapping'
  );
  assert.deepEqual(
    validateMappingNormalizations(mapping, {
      upstream: upstream.surface,
      target: target.surface,
    }),
    []
  );
});

test('editor CSS descriptions keep differing defaults in separate component contexts', () => {
  assert.equal(
    cssPropertyDescription([
      {
        tag: 'lr-card',
        description: 'Corner radius.',
        default: 'var(--lr-radius)',
      },
      {
        tag: 'lr-panel',
        description: 'Corner radius.',
        default: 'var(--lr-radius)',
      },
      { tag: 'lr-skeleton', description: 'Corner radius.', default: '0' },
    ]),
    '**`<lr-card>`, `<lr-panel>`** (default: `var(--lr-radius)`) — Corner radius.\n\n' +
      '**`<lr-skeleton>`** (default: `0`) — Corner radius.'
  );

  const absentAndNull = [
    { tag: 'lr-absent', description: 'Shared paint.' },
    { tag: 'lr-null', description: 'Shared paint.', default: null },
  ];
  const expectedAbsentAndNull =
    '**`<lr-absent>`** — Shared paint.\n\n' +
    '**`<lr-null>`** (default: `null`) — Shared paint.';
  assert.equal(cssPropertyDescription(absentAndNull), expectedAbsentAndNull);
  assert.equal(
    cssPropertyDescription([...absentAndNull].reverse()),
    expectedAbsentAndNull.split('\n\n').reverse().join('\n\n'),
    'default presence remains distinct in either input order'
  );
});

test('editor closed-set resolution covers nested aliases, utilities, indexed access, and reviewed externals', () => {
  const registry = readTypeAliases(path.join(packageDir, 'src'));
  const values = (type) =>
    htmlDataValues(type, registry)?.map(({ name }) => name);

  assert.deepEqual(values('ConfirmBarVariant'), ['neutral', 'danger']);
  assert.deepEqual(values('DataGridSize'), [
    'xs',
    's',
    'm',
    'l',
    'xl',
    'small',
    'medium',
    'large',
  ]);
  assert.deepEqual(values("Extract<Placement, 'top' | 'bottom'>"), [
    'top',
    'bottom',
  ]);
  assert.deepEqual(values("Exclude<PlaybackDirection, 'alternate-reverse'>"), [
    'alternate',
    'normal',
    'reverse',
  ]);
  assert.deepEqual(values("LyraNeighborRow['direction']"), [
    'in',
    'out',
    'both',
  ]);
  assert.deepEqual(values('FillMode'), [
    'auto',
    'backwards',
    'both',
    'forwards',
    'none',
  ]);
  assert.deepEqual(values('Placement'), [
    'top',
    'top-start',
    'top-end',
    'right',
    'right-start',
    'right-end',
    'bottom',
    'bottom-start',
    'bottom-end',
    'left',
    'left-start',
    'left-end',
  ]);
  assert.equal(
    values('string'),
    undefined,
    'an open string vocabulary stays intentionally uncompleted'
  );
});

test('every known live editor closed-set gap emits VS Code and WebStorm values', async () => {
  const registry = readTypeAliases(path.join(packageDir, 'src'));
  const liveManifest = expandManifestInheritance(
    (await liveGeneratedManifest())
  );
  const declarations = new Map(
    liveManifest.modules
      .flatMap((module) => module.declarations ?? [])
      .filter(({ tagName }) => tagName)
      .map((declaration) => [declaration.tagName, declaration])
  );
  const closedAttributes = [
    ['lr-confirm-bar', 'variant'],
    ...[
      'lr-chart',
      'lr-bar-chart',
      'lr-bubble-chart',
      'lr-doughnut-chart',
      'lr-histogram',
      'lr-line-chart',
      'lr-pie-chart',
      'lr-polar-area-chart',
      'lr-radar-chart',
      'lr-scatter-chart',
    ].map((tag) => [tag, 'legend-position']),
    ['lr-data-grid', 'size'],
    ['lr-color-picker', 'placement'],
    ['lr-select', 'placement'],
    ['lr-dropdown', 'placement'],
    ['lr-popover', 'placement'],
    ['lr-tooltip', 'placement'],
    ['lr-popup', 'placement'],
    ['lr-tour', 'placement'],
    ['lr-combobox', 'appearance'],
    ['lr-date-input', 'appearance'],
    ['lr-otp-input', 'appearance'],
    ['lr-accordion-item', 'appearance'],
    ['lr-accordion', 'appearance'],
    ['lr-details', 'appearance'],
    ['lr-animation', 'direction'],
    ['lr-animation', 'fill'],
    ['lr-alert', 'variant'],
    ['lr-retrieval-search', 'mode'],
    ['lr-known-date', 'appearance'],
    ['lr-app-rail', 'preferred-mode'],
  ];

  for (const [tag, name] of closedAttributes) {
    const attribute = declarations
      .get(tag)
      ?.attributes?.find((entry) => entry.name === name);
    assert.ok(
      attribute,
      `${tag}[${name}] is present in the effective manifest`
    );
    const htmlValues = htmlDataValues(attribute.type?.text, registry);
    assert.ok(
      htmlValues?.length,
      `${tag}[${name}] emits VS Code values from ${attribute.type?.text}`
    );
    assert.deepEqual(
      webTypesValue(attribute.type?.text, registry),
      { type: htmlValues.map(({ name: value }) => `'${value}'`) },
      `${tag}[${name}] emits the same WebStorm values`
    );
  }

  for (const type of [
    'string',
    'number | "auto"',
    'string | number',
    'TimeZoneLike',
  ]) {
    assert.equal(
      htmlDataValues(type, registry),
      undefined,
      `${type} remains an open editor value`
    );
  }
});

test('effective CEM attributes use resolved field defaults and winning subclass contracts', async () => {
  const liveManifest = await liveGeneratedManifest();
  const declarations = liveManifest.modules.flatMap(
    (module) => module.declarations ?? []
  );
  const declaration = (tag) =>
    declarations.find((entry) => entry.tagName === tag);

  const settings = declaration('lr-model-settings-panel');
  assert.equal(
    settings.members.find(({ name }) => name === 'temperature').default,
    '1'
  );
  assert.equal(
    settings.attributes.find(({ name }) => name === 'temperature').default,
    '1'
  );

  const dropdown = declaration('lr-dropdown');
  assert.equal(
    dropdown.members.find(({ name }) => name === 'placement').default,
    "'bottom-start'"
  );
  assert.equal(
    dropdown.attributes.find(({ name }) => name === 'placement').default,
    "'bottom-start'"
  );
  assert.equal(dropdown.members.some(({ name }) => name === 'arrow'), false);
  assert.equal(dropdown.attributes.some(({ name }) => name === 'arrow'), false);
  assert.equal(
    dropdown.members.find(({ name }) => name === 'popupRole').default,
    "'menu'"
  );
  assert.equal(
    dropdown.attributes.find(({ name }) => name === 'popup-role').default,
    "'menu'"
  );

  for (const component of declarations.filter(({ tagName }) => tagName)) {
    for (const attribute of component.attributes ?? []) {
      const field = (component.members ?? []).find(
        (member) =>
          member.kind === 'field' && member.name === attribute.fieldName
      );
      if (!field) continue;
      assert.equal(
        attribute.fieldName,
        field.name,
        `${component.tagName}[${attribute.name}] field`
      );
      if (field.type?.text)
        assert.equal(
          attribute.type?.text,
          field.type.text,
          `${component.tagName}[${attribute.name}] type`
        );
      if (field.default !== undefined) {
        assert.equal(
          attribute.default,
          field.default,
          `${component.tagName}[${attribute.name}] default`
        );
      }
      assert.doesNotMatch(
        String(attribute.default ?? ''),
        /^[A-Z_$][A-Z0-9_$]*$/u,
        `${component.tagName}[${attribute.name}] must not publish an initializer identifier`
      );
    }
  }
});

test('the raw CEM resolves an imported shared resource size default', async () => {
  const liveManifest = await liveGeneratedManifest();
  const declarations = liveManifest.modules.flatMap((module) => module.declarations ?? []);
  for (const tag of ['lr-csv-viewer', 'lr-dataset-viewer', 'lr-spreadsheet-viewer', 'lr-xml-viewer']) {
    const component = declarations.find(({ tagName }) => tagName === tag);
    assert.equal(component?.members.find(({ name }) => name === 'maxBytes')?.default, '26214400', tag);
    assert.equal(component?.attributes.find(({ name }) => name === 'max-bytes')?.default, '26214400', tag);
  }
});

test('the raw CEM projects complete effective wrapper and source-only mixin surfaces', async () => {
  const liveManifest = await liveGeneratedManifest();
  const declarations = new Map(
    liveManifest.modules
      .flatMap((module) => module.declarations ?? [])
      .filter(({ tagName }) => tagName)
      .map((declaration) => [declaration.tagName, declaration])
  );

  for (const module of liveManifest.modules ?? []) {
    for (const declaration of module.declarations ?? []) {
      if (!declaration.tagName) continue;
      const surface = normalizeDeclaration(declaration, { ecosystem: 'lyra' });
      const propertyNames = new Set(surface.properties.map(({ name }) => name));
      const methodNames = new Set(surface.methods.map(({ name }) => name));
      for (const attribute of declaration.attributes ?? []) {
        assert.ok(
          attribute.type?.text,
          `${declaration.tagName}[${attribute.name}] public type`
        );
      }
      for (const member of declaration.members ?? []) {
        if (
          member.inheritedFrom ||
          member.static ||
          ['private', 'protected'].includes(member.privacy)
        )
          continue;
        if (member.kind === 'field') {
          assert.ok(
            propertyNames.has(member.name),
            `${declaration.tagName}.${member.name} remains governed`
          );
          assert.ok(
            member.type?.text,
            `${declaration.tagName}.${member.name} public type`
          );
        } else if (member.kind === 'method') {
          assert.ok(
            methodNames.has(member.name),
            `${declaration.tagName}.${member.name}() remains governed`
          );
          assert.ok(
            member.return?.type?.text,
            `${declaration.tagName}.${member.name}() return type`
          );
          for (const parameter of member.parameters ?? []) {
            assert.ok(
              parameter.type?.text,
              `${declaration.tagName}.${member.name}(${parameter.name}) parameter type`
            );
          }
        }
      }
    }
  }

  const effectiveManifest = expandManifestInheritance(liveManifest);
  for (const declaration of effectiveManifest.modules
    .flatMap((module) => module.declarations ?? [])
    .filter(({ tagName }) => tagName)) {
    for (const attribute of declaration.attributes ?? []) {
      assert.ok(
        attribute.type?.text,
        `${declaration.tagName}[${attribute.name}] effective public type`
      );
    }
    for (const member of declaration.members ?? []) {
      if (member.static || ['private', 'protected'].includes(member.privacy))
        continue;
      if (member.kind === 'field') {
        assert.ok(
          member.type?.text,
          `${declaration.tagName}.${member.name} effective public type`
        );
      } else if (member.kind === 'method') {
        assert.ok(
          member.return?.type?.text,
          `${declaration.tagName}.${member.name}() effective return type`
        );
        for (const parameter of member.parameters ?? []) {
          assert.ok(
            parameter.type?.text,
            `${declaration.tagName}.${member.name}(${parameter.name}) effective parameter type`
          );
        }
      }
    }
  }

  assert.equal(DOCUMENT_ANCHOR_TARGET_TAGS.length, 22);
  assert.equal(DOCUMENT_ANCHOR_TARGET_TAGS.includes('lr-geojson-view'), false);
  assert.equal(DOCUMENT_ANCHOR_TARGET_TAGS.includes('lr-geojson-viewer'), true);
  assert.deepEqual(DOCUMENT_ANCHOR_TARGET_CONTRACT.cssParts, [
    {
      name: 'anchor-live-region',
      description:
        'The aria-hidden, non-live shadow mirror of the latest anchor-jump message.',
    },
  ]);
  for (const tag of DOCUMENT_ANCHOR_TARGET_TAGS) {
    const declaration = declarations.get(tag);
    assert.ok(declaration, `${tag} is present`);
    for (const [name, contract] of Object.entries(
      DOCUMENT_ANCHOR_TARGET_CONTRACT.fields
    )) {
      const member = declaration.members?.find(
        (entry) => entry.kind === 'field' && entry.name === name
      );
      if (name === 'anchorKinds') {
        assert.match(
          member?.type?.text ?? '',
          /^(?:readonly LyraAnchorKind\[\]|(?:readonly )?\[[^\]]*\])$/u,
          `${tag}.${name} effective type`
        );
        assert.match(
          member?.default ?? '',
          /^\[[^\]]*\]$/u,
          `${tag}.${name} effective default`
        );
      } else {
        assert.equal(member?.type?.text, contract.type, `${tag}.${name} type`);
        assert.equal(
          member?.default,
          contract.default,
          `${tag}.${name} default`
        );
      }
      assert.ok(member?.description, `${tag}.${name} description`);
      if (contract.attribute) {
        const attribute = declaration.attributes?.find(
          (entry) => entry.name === contract.attribute
        );
        assert.equal(
          attribute?.fieldName,
          name,
          `${tag}[${contract.attribute}] association`
        );
      }
    }
    for (const [name, contract] of Object.entries(
      DOCUMENT_ANCHOR_TARGET_CONTRACT.methods
    )) {
      const method = declaration.members?.find(
        (entry) => entry.kind === 'method' && entry.name === name
      );
      assert.equal(
        method?.return?.type?.text,
        contract.returnType,
        `${tag}.${name} return`
      );
    }
    for (const contract of DOCUMENT_ANCHOR_TARGET_CONTRACT.cssParts) {
      const part = declaration.cssParts?.find(
        (entry) => entry.name === contract.name
      );
      assert.equal(
        part?.description,
        contract.description,
        `${tag}::part(${contract.name}) description`
      );
    }
    const eventNames = new Set(
      (declaration.events ?? []).map((entry) => entry.name)
    );
    assert.ok(eventNames.has('lr-anchor-result'), `${tag}#lr-anchor-result`);
  }

  for (const [tag, event] of [
    ['lr-archive-viewer', 'lr-highlight-activate'],
    ['lr-av-player', 'lr-text-select'],
    ['lr-calendar-viewer', 'lr-highlight-activate'],
    ['lr-contact-viewer', 'lr-highlight-activate'],
    ['lr-csv-viewer', 'lr-text-select'],
    ['lr-dataset-viewer', 'lr-text-select'],
    ['lr-email-viewer', 'lr-highlight-activate'],
    ['lr-geojson-viewer', 'lr-highlight-activate'],
    ['lr-html-viewer', 'lr-highlight-activate'],
    ['lr-image-viewer', 'lr-text-select'],
    ['lr-include', 'lr-highlight-activate'],
    ['lr-notebook-viewer', 'lr-highlight-activate'],
    ['lr-notebook-viewer', 'lr-text-select'],
    ['lr-pptx-viewer', 'lr-highlight-activate'],
    ['lr-spreadsheet-viewer', 'lr-text-select'],
    ['lr-svg-viewer', 'lr-text-select'],
    ['lr-xml-viewer', 'lr-text-select'],
  ]) {
    const declaration = declarations.get(tag);
    assert.ok(
      !(declaration.events ?? []).some((entry) => entry.name === event),
      `${tag} must not advertise non-emitted ${event}`
    );
  }

  for (const [tag, event] of [
    ['lr-docx-viewer', 'lr-highlight-activate'],
    ['lr-docx-viewer', 'lr-text-select'],
    ['lr-ebook-viewer', 'lr-highlight-activate'],
    ['lr-ebook-viewer', 'lr-text-select'],
    ['lr-markdown', 'lr-highlight-activate'],
    ['lr-markdown', 'lr-text-select'],
    ['lr-markdown-core', 'lr-highlight-activate'],
    ['lr-markdown-core', 'lr-text-select'],
    ['lr-pdf-viewer', 'lr-highlight-activate'],
    ['lr-pdf-viewer', 'lr-text-select'],
  ]) {
    const declaration = declarations.get(tag);
    assert.ok(
      (declaration.events ?? []).some((entry) => entry.name === event),
      `${tag} preserves emitted ${event}`
    );
  }

  const radio = declarations.get('lr-radio');
  const radioButton = declarations.get('lr-radio-button');
  for (const collection of ['members', 'attributes', 'events']) {
    const identity = (entry) =>
      collection === 'members' ? `${entry.kind}:${entry.name}` : entry.name;
    const buttonSurface = new Map(
      (radioButton[collection] ?? []).map((entry) => [identity(entry), entry])
    );
    const metadata = (entry) => {
      if (collection === 'members') {
        return {
          kind: entry.kind,
          type: entry.type?.text,
          hasDefault: Object.hasOwn(entry, 'default'),
          default: entry.default,
          hasAttribute: Object.hasOwn(entry, 'attribute'),
          attribute: entry.attribute,
          reflects: entry.reflects,
          readonly: entry.readonly,
          returnType: entry.return?.type?.text,
          parameters: entry.parameters?.map((parameter) => ({
            name: parameter.name,
            type: parameter.type?.text,
            default: parameter.default,
            rest: parameter.rest,
          })),
        };
      }
      if (collection === 'attributes') {
        return {
          type: entry.type?.text,
          hasDefault: Object.hasOwn(entry, 'default'),
          default: entry.default,
          fieldName: entry.fieldName,
        };
      }
      return { type: entry.type?.text };
    };
    for (const entry of radio[collection] ?? []) {
      const buttonEntry = buttonSurface.get(identity(entry));
      assert.ok(
        buttonEntry,
        `lr-radio-button ${collection} includes ${identity(entry)}`
      );
      assert.deepEqual(
        metadata(buttonEntry),
        metadata(entry),
        `lr-radio-button ${collection} preserves effective ${identity(
          entry
        )} metadata`
      );
    }
  }

  const contextInspector = declarations.get('lr-context-inspector');
  for (const name of [
    'lr-error',
    'lr-copy-error',
    'lr-export-error',
    'lr-show',
    'lr-hide',
  ]) {
    assert.ok(
      contextInspector.events?.some((event) => event.name === name),
      `lr-context-inspector#${name}`
    );
  }

  // `--lr-positioning-strategy` is a CASCADE INPUT, not a per-component value: it is deliberately
  // left unset on every one of the 18 tags that read it, so the component's own
  // `positioningStrategy` default ('fixed' or 'absolute', per component) is what applies when no
  // ancestor sets it. Documenting a default here would assert a value the property does not have.
  const contextualCssDefaults = new Set([
    'lr-source-picker:--lr-source-picker-checked-bg',
    'lr-citation-badge:--lr-positioning-strategy',
    'lr-entity-chip:--lr-positioning-strategy',
  ]);
  for (const module of (liveManifest.modules ?? []).filter(({ path }) =>
    path?.includes('/retrieval/')
  )) {
    for (const declaration of module.declarations ?? []) {
      if (!declaration.tagName) continue;
      for (const member of declaration.members ?? []) {
        if (
          member.inheritedFrom ||
          member.static ||
          ['private', 'protected'].includes(member.privacy)
        )
          continue;
        assert.ok(
          member.description?.trim(),
          `${declaration.tagName}.${member.name} source description`
        );
      }
      for (const property of declaration.cssProperties ?? []) {
        assert.ok(
          property.description?.trim(),
          `${declaration.tagName}.${property.name} CSS description`
        );
        if (
          !contextualCssDefaults.has(`${declaration.tagName}:${property.name}`)
        ) {
          assert.ok(
            Object.hasOwn(property, 'default'),
            `${declaration.tagName}.${property.name} CSS default`
          );
        }
      }
    }
  }

  for (const [tag, names] of [
    ['lr-chat-message', ['status']],
    [
      'lr-map',
      ['center', 'zoom', 'mapStyle', 'legend', 'choropleth', 'markers'],
    ],
    ['lr-qr-code', ['generate']],
  ]) {
    const declaration = declarations.get(tag);
    for (const name of names) {
      const member = declaration?.members?.find((entry) => entry.name === name);
      assert.ok(
        member?.description?.trim(),
        `${tag}.${name} source description`
      );
    }
  }
});

test('the raw CEM and normalization govern lr-terminal.anchorKinds exactly', async () => {
  const manifest = await liveGeneratedManifest();
  const declaration = manifest.modules
    .flatMap((module) => module.declarations ?? [])
    .find(({ tagName }) => tagName === 'lr-terminal');
  const raw = declaration?.members?.find(
    ({ kind, name }) => kind === 'field' && name === 'anchorKinds'
  );

  assert.equal(raw?.type?.text, "readonly LyraAnchor['kind'][]");
  assert.equal(raw?.readonly, true);
  assert.equal(raw?.default, "['line-range']");

  const normalized = normalizeDeclaration(declaration, {
    ecosystem: 'lyra',
  }).properties.find(({ name }) => name === 'anchorKinds');
  assert.equal(normalized?.type, "readonly LyraAnchor['kind'][]");
  assert.equal(normalized?.readonly, true);
  assert.equal(normalized?.default, "['line-range']");
});

test('authored docs enumerate the effective context-inspector and radio-button contracts', () => {
  const agentTools = fs.readFileSync(
    path.join(packageDir, 'llms', 'agent-tools.md'),
    'utf8'
  );
  const contextSection = agentTools.slice(
    agentTools.indexOf('## `lr-context-inspector`'),
    agentTools.indexOf('## `lr-eval-dataset`')
  );
  for (const event of [
    'lr-error',
    'lr-copy-error',
    'lr-export-error',
    'lr-show',
    'lr-hide',
  ]) {
    assert.match(
      contextSection,
      new RegExp(`\\b${event}\\b`, 'u'),
      `context-inspector docs include ${event}`
    );
  }

  const forms = fs.readFileSync(
    path.join(packageDir, 'llms', 'forms.md'),
    'utf8'
  );
  const radioButtonSection = forms.slice(
    forms.indexOf('## `lr-radio-button`'),
    forms.indexOf('## `lr-otp-input`')
  );
  for (const member of [
    'effectiveDisabled',
    'effectiveRequired',
    'form',
    'labels',
    'validity',
    'validationMessage',
    'willValidate',
    'getForm()',
    'checkValidity()',
    'reportValidity()',
    'setCustomValidity()',
    'resetValidity()',
  ]) {
    assert.ok(
      radioButtonSection.includes(member),
      `radio-button docs include ${member}`
    );
  }
});

test('direct Lyra nonprivate fields and methods remain normalized even when descriptions are blank', () => {
  const declaration = {
    kind: 'class',
    customElement: true,
    tagName: 'lr-example',
    members: [
      {
        kind: 'field',
        name: 'published',
        type: { text: 'string' },
        default: "''",
      },
      {
        kind: 'field',
        name: '_underscoredButPublic',
        type: { text: 'string' },
        default: "''",
      },
      {
        kind: 'field',
        name: 'privateState',
        privacy: 'private',
        type: { text: 'string' },
      },
      {
        kind: 'method',
        name: 'onActivate',
        return: { type: { text: 'void' } },
      },
      {
        kind: 'method',
        name: 'formResetCallback',
        return: { type: { text: 'void' } },
      },
      { kind: 'method', name: 'render', return: { type: { text: 'unknown' } } },
      {
        kind: 'method',
        name: 'privateHook',
        privacy: 'private',
        return: { type: { text: 'void' } },
      },
    ],
  };
  const surface = normalizeDeclaration(declaration, { ecosystem: 'lyra' });
  assert.deepEqual(
    surface.properties.map(({ name }) => name),
    ['_underscoredButPublic', 'published']
  );
  assert.ok(surface.properties.every(({ name }) => name !== 'privateState'));
  assert.deepEqual(
    surface.methods.map(({ name }) => name),
    ['formResetCallback', 'onActivate', 'render']
  );
});

test('mapped comparison gates attribute ownership, reflection, CSS defaults, and deprecations', () => {
  const base = {
    properties: [],
    slots: [],
    events: [],
    cssStates: [],
    methods: [],
    form: { associated: false, properties: [], methods: [] },
    native: { forwardedEvents: [], delegatedMethods: [] },
  };
  const upstream = {
    ...base,
    attributes: [
      {
        name: 'value',
        property: 'value',
        type: 'string',
        reflects: false,
        hasDefault: false,
      },
    ],
    parts: [
      { name: 'base', deprecated: 'Deprecated. Use the `control` part.' },
    ],
    cssProperties: [
      { name: '--gap', deprecated: null, hasDefault: true, default: '1rem' },
    ],
  };
  const target = {
    ...base,
    attributes: [
      {
        name: 'value',
        property: 'defaultValue',
        type: 'string',
        reflects: true,
        hasDefault: false,
      },
    ],
    parts: [{ name: 'base', deprecated: null }],
    cssProperties: [
      { name: '--gap', deprecated: null, hasDefault: true, default: '16px' },
    ],
  };
  const mismatch = compareMappedSurfaces(upstream, target, {
    upstreamPrefix: 'wa-',
  });
  assert.deepEqual(mismatch.map(({ code }) => code).sort(), [
    'attribute-property-mismatch',
    'css-default-mismatch',
    'deprecation-mismatch',
    'reflection-mismatch',
  ]);

  const normalizations = emptyNormalizations();
  normalizations.attributePropertyEquivalences.push({
    attribute: 'value',
    upstream: 'value',
    target: 'defaultValue',
  });
  normalizations.reflectionEquivalences.push({
    memberKind: 'attribute',
    member: 'value',
    upstream: false,
    target: true,
  });
  normalizations.cssDefaultEquivalences.push({
    member: '--gap',
    upstreamHasDefault: true,
    upstream: '1rem',
    targetHasDefault: true,
    target: '16px',
  });
  normalizations.deprecationEquivalences.push({
    section: 'parts',
    member: 'base',
    upstreamDeprecated: true,
    upstreamReplacement: 'control',
    targetDeprecated: false,
    targetReplacement: null,
  });
  assert.deepEqual(
    compareMappedSurfaces(upstream, target, {
      upstreamPrefix: 'wa-',
      normalizations,
    }),
    []
  );
  assert.deepEqual(
    validateMappingNormalizations(
      { upstreamTag: 'wa-example', rewrites: emptyRewrites(), normalizations },
      { upstream, target }
    ),
    []
  );

  const targetOnlyDefault = structuredClone(upstream);
  delete targetOnlyDefault.cssProperties[0].default;
  targetOnlyDefault.cssProperties[0].hasDefault = false;
  const additiveDefaultTarget = structuredClone(targetOnlyDefault);
  additiveDefaultTarget.cssProperties[0].hasDefault = true;
  additiveDefaultTarget.cssProperties[0].default = null;
  assert.deepEqual(
    compareMappedSurfaces(targetOnlyDefault, additiveDefaultTarget, {
      upstreamPrefix: 'wa-',
    }).filter(({ code }) => code === 'css-default-mismatch'),
    [
      {
        code: 'css-default-mismatch',
        section: 'cssProperties',
        member: '--gap',
        expectedHasDefault: false,
        expected: null,
        actualHasDefault: true,
        actual: null,
      },
    ],
    'an explicit null target default remains distinct from an absent upstream default'
  );
  const presenceNormalization = emptyNormalizations();
  presenceNormalization.cssDefaultEquivalences.push({
    member: '--gap',
    upstreamHasDefault: false,
    targetHasDefault: true,
    target: null,
  });
  assert.deepEqual(
    compareMappedSurfaces(targetOnlyDefault, additiveDefaultTarget, {
      upstreamPrefix: 'wa-',
      normalizations: presenceNormalization,
    }),
    []
  );
  assert.deepEqual(
    validateMappingNormalizations(
      {
        upstreamTag: 'wa-example',
        rewrites: emptyRewrites(),
        normalizations: presenceNormalization,
      },
      { upstream: targetOnlyDefault, target: additiveDefaultTarget }
    ),
    []
  );

  const generic = structuredClone(upstream);
  generic.parts[0].deprecated =
    'Deprecated. Use the part named after the component.';
  const genericDrift = compareMappedSurfaces(generic, target, {
    upstreamPrefix: 'wa-',
  });
  assert.equal(
    genericDrift.find(({ section }) => section === 'parts').expected,
    true
  );

  const inventedReplacement = structuredClone(generic);
  inventedReplacement.parts[0].deprecated = 'Deprecated. Use `other`.';
  assert.deepEqual(
    compareMappedSurfaces(generic, inventedReplacement, {
      upstreamPrefix: 'wa-',
    }).filter(({ section }) => section === 'parts'),
    [
      {
        code: 'deprecation-replacement-mismatch',
        section: 'parts',
        member: 'base',
        expected: true,
        actual: 'other',
      },
    ],
    'a target replacement cannot be invented when the upstream deprecation names none'
  );
});

test('default insertion rewrites preserve an omitted upstream attribute without hiding stale values', () => {
  const emptySurface = {
    properties: [],
    slots: [],
    events: [],
    parts: [],
    cssProperties: [],
    cssStates: [],
    methods: [],
    native: { forwardedEvents: [], delegatedMethods: [] },
    form: { associated: false, properties: [], methods: [] },
  };
  const upstream = {
    ...emptySurface,
    attributes: [
      {
        name: 'variant',
        property: 'variant',
        hasDefault: true,
        default: 'brand',
      },
    ],
  };
  const target = {
    ...emptySurface,
    attributes: [
      {
        name: 'variant',
        property: 'variant',
        hasDefault: true,
        default: 'neutral',
      },
    ],
  };
  const rewrites = emptyRewrites();
  rewrites.defaults.push({
    memberKind: 'attribute',
    member: 'variant',
    action: 'insert-if-absent',
    value: 'brand',
  });

  assert.deepEqual(
    compareMappedSurfaces(upstream, target, {
      upstreamPrefix: 'wa-',
      rewrites,
    }),
    []
  );
  rewrites.defaults[0].value = 'accent';
  assert.deepEqual(
    compareMappedSurfaces(upstream, target, {
      upstreamPrefix: 'wa-',
      rewrites,
    }),
    [
      {
        code: 'default-mismatch',
        section: 'attributes',
        member: 'variant',
        expected: 'brand',
        actual: 'neutral',
      },
    ]
  );
});

test('normalization validation rejects dangling, duplicate, stale, and explicit-attribute rules', () => {
  const upstream = {
    attributes: [
      {
        name: 'get-tag',
        property: 'getTag',
        inferred: true,
        hasDefault: false,
      },
      {
        name: 'size',
        property: 'size',
        inferred: false,
        type: "'small' | 'medium' | 'large'",
        hasDefault: true,
        default: 'medium',
      },
    ],
    properties: [
      { name: 'getTag', attribute: 'get-tag', hasDefault: false },
      {
        name: 'size',
        attribute: 'size',
        type: "'small' | 'medium' | 'large'",
        hasDefault: true,
        default: 'medium',
      },
    ],
    methods: [
      {
        name: 'format',
        overloads: [{ parameters: [], returnType: 'unknown' }],
      },
    ],
  };
  const target = {
    attributes: [
      {
        name: 'size',
        property: 'size',
        inferred: false,
        type: 'LyraSize',
        hasDefault: true,
        default: 'm',
      },
    ],
    properties: [
      { name: 'getTag', attribute: null, hasDefault: false },
      {
        name: 'size',
        attribute: 'size',
        type: 'LyraSize',
        hasDefault: true,
        default: 'm',
      },
    ],
    methods: [
      { name: 'format', overloads: [{ parameters: [], returnType: 'string' }] },
    ],
  };
  const mapping = {
    upstreamTag: 'sl-select',
    normalizations: {
      ...emptyNormalizations(),
      typeEquivalences: [
        {
          memberKind: 'attribute',
          member: 'size',
          upstream: "'small' | 'medium' | 'large'",
          target: 'LyraSize',
        },
      ],
      defaultEquivalences: [
        {
          memberKind: 'attribute',
          member: 'size',
          upstream: 'medium',
          target: 'm',
        },
      ],
      inferredAttributeSuppressions: [
        { attribute: 'get-tag', property: 'getTag' },
      ],
      unknownMethodReturnTypes: [{ method: 'format' }],
    },
  };
  assert.deepEqual(
    validateMappingNormalizations(mapping, { upstream, target }),
    []
  );

  const duplicateType = structuredClone(mapping);
  duplicateType.normalizations.typeEquivalences.push(
    structuredClone(duplicateType.normalizations.typeEquivalences[0])
  );
  assert.ok(
    validateMappingNormalizations(duplicateType, { upstream, target }).some(
      (finding) => finding.includes('duplicate normalizations.typeEquivalences')
    )
  );

  const staleType = structuredClone(mapping);
  staleType.normalizations.typeEquivalences[0].target = 'OtherSize';
  assert.ok(
    validateMappingNormalizations(staleType, { upstream, target }).some(
      (finding) => finding.includes('stale target type normalization')
    )
  );

  const unsafeAnyType = structuredClone(mapping);
  unsafeAnyType.normalizations.typeEquivalences[0].target = 'any';
  const unsafeAnyTarget = structuredClone(target);
  unsafeAnyTarget.attributes[0].type = 'any';
  assert.ok(
    validateMappingNormalizations(unsafeAnyType, {
      upstream,
      target: unsafeAnyTarget,
    }).some((finding) =>
      finding.includes('unsafe any type normalization attribute:size')
    ),
    'a reviewed equivalence cannot name the TypeScript any keyword on either side'
  );

  const literalAnyType = structuredClone(mapping);
  const literalAnyUpstream = structuredClone(upstream);
  literalAnyUpstream.attributes[0].type = "'any' | 'small'";
  literalAnyType.normalizations.typeEquivalences[0].upstream =
    literalAnyUpstream.attributes[0].type;
  assert.ok(
    validateMappingNormalizations(literalAnyType, {
      upstream: literalAnyUpstream,
      target,
    }).every((finding) => !finding.includes('unsafe any type normalization')),
    'the string-literal member `any` is not the TypeScript any keyword'
  );

  const unreachableType = structuredClone(mapping);
  unreachableType.normalizations.typeEquivalences[0].memberKind = 'property';
  assert.ok(
    validateMappingNormalizations(unreachableType, { upstream, target }).some(
      (finding) =>
        finding.includes(
          'unreachable property type normalization property:size'
        )
    ),
    'a property rule cannot hide behind the attribute comparison that already owns that member'
  );

  const redundantType = structuredClone(mapping);
  const widenedTarget = structuredClone(target);
  widenedTarget.attributes[0].type = "'small' | 'medium' | 'large' | undefined";
  redundantType.normalizations.typeEquivalences[0].target =
    widenedTarget.attributes[0].type;
  assert.ok(
    validateMappingNormalizations(redundantType, {
      upstream,
      target: widenedTarget,
    }).some((finding) =>
      finding.includes('stale compatible type normalization')
    ),
    'a generic union widening must not retain an unnecessary reviewed exception'
  );

  const duplicate = structuredClone(mapping);
  duplicate.normalizations.defaultEquivalences.push(
    structuredClone(duplicate.normalizations.defaultEquivalences[0])
  );
  assert.ok(
    validateMappingNormalizations(duplicate, { upstream, target }).some(
      (finding) =>
        finding.includes('duplicate normalizations.defaultEquivalences')
    )
  );

  const dangling = structuredClone(mapping);
  dangling.normalizations.defaultEquivalences[0].member = 'missing';
  const danglingFindings = validateMappingNormalizations(dangling, {
    upstream,
    target,
  });
  assert.ok(
    danglingFindings.some((finding) =>
      finding.includes('dangling upstream normalization member')
    )
  );
  assert.ok(
    danglingFindings.some((finding) =>
      finding.includes('dangling target normalization member')
    )
  );

  const stale = structuredClone(mapping);
  stale.normalizations.defaultEquivalences[0].upstream = 'small';
  stale.normalizations.defaultEquivalences[0].target = 'large';
  const staleFindings = validateMappingNormalizations(stale, {
    upstream,
    target,
  });
  assert.ok(
    staleFindings.some((finding) =>
      finding.includes('stale upstream default normalization')
    )
  );
  assert.ok(
    staleFindings.some((finding) =>
      finding.includes('stale target default normalization')
    )
  );

  const explicit = structuredClone(upstream);
  explicit.attributes.find(({ name }) => name === 'get-tag').inferred = false;
  assert.ok(
    validateMappingNormalizations(mapping, { upstream: explicit, target }).some(
      (finding) =>
        finding.includes('cannot suppress explicit upstream attribute')
    )
  );

  const missingProperty = structuredClone(target);
  missingProperty.properties = missingProperty.properties.filter(
    ({ name }) => name !== 'getTag'
  );
  assert.ok(
    validateMappingNormalizations(mapping, {
      upstream,
      target: missingProperty,
    }).some((finding) => finding.includes('dangling inferred target property'))
  );

  const staleSuppression = structuredClone(target);
  staleSuppression.attributes.push({
    name: 'get-tag',
    property: 'getTag',
    inferred: false,
    hasDefault: false,
  });
  assert.ok(
    validateMappingNormalizations(mapping, {
      upstream,
      target: staleSuppression,
    }).some((finding) =>
      finding.includes('stale inferred attribute suppression')
    )
  );

  const duplicateMethod = structuredClone(mapping);
  duplicateMethod.normalizations.unknownMethodReturnTypes.push({
    method: 'format',
  });
  assert.ok(
    validateMappingNormalizations(duplicateMethod, { upstream, target }).some(
      (finding) =>
        finding.includes('duplicate normalizations.unknownMethodReturnTypes')
    )
  );

  const staleMethod = structuredClone(upstream);
  staleMethod.methods[0].overloads[0].returnType = 'string';
  assert.ok(
    validateMappingNormalizations(mapping, {
      upstream: staleMethod,
      target,
    }).some((finding) => finding.includes('stale unknown-return normalization'))
  );

  const analyzerMissingReturn = structuredClone(upstream);
  analyzerMissingReturn.methods[0].overloads[0].returnType =
    'unspecified-public-documentation';
  assert.deepEqual(
    validateMappingNormalizations(mapping, {
      upstream: analyzerMissingReturn,
      target,
    }),
    [],
    'a manifest with no published return type is the already-normalized form of the same review'
  );

  const missingTargetMethod = structuredClone(target);
  missingTargetMethod.methods = [];
  assert.ok(
    validateMappingNormalizations(mapping, {
      upstream,
      target: missingTargetMethod,
    }).some((finding) =>
      finding.includes('dangling unknown-return target method')
    )
  );

  const undocumentedTargetReturn = structuredClone(target);
  undocumentedTargetReturn.methods[0].overloads[0].returnType =
    'unspecified-public-documentation';
  assert.ok(
    validateMappingNormalizations(mapping, {
      upstream,
      target: undocumentedTargetReturn,
    }).some((finding) =>
      finding.includes('stale concrete target return normalization')
    ),
    'the comparison-only exception must resolve an unknown upstream return to a concrete target API'
  );
});

test('surface comparison excludes only platform globals and the upstream hydration marker', () => {
  assert.deepEqual(MIGRATION_ATTRIBUTE_EXCLUSIONS, {
    dir: 'platform-global-passthrough',
    lang: 'platform-global-passthrough',
    role: 'platform-global-passthrough',
    tabindex: 'platform-global-passthrough',
    title: 'platform-global-passthrough',
    'did-ssr': 'upstream-hydration-marker',
  });
  const attributes = [
    { name: 'did-ssr', property: 'didSSR', hasDefault: false },
    { name: 'dir', property: 'dir', hasDefault: false },
    { name: 'lang', property: 'lang', hasDefault: false },
    { name: 'role', property: 'role', hasDefault: false },
    { name: 'tabindex', property: 'tabIndex', hasDefault: false },
    { name: 'title', property: 'title', hasDefault: false },
  ];
  const upstream = {
    attributes,
    properties: attributes.map((attribute) => ({
      name: attribute.property,
      hasDefault: false,
    })),
    slots: [],
    events: [],
    parts: [],
    cssProperties: [],
    cssStates: [],
    methods: [],
    native: { forwardedEvents: [], delegatedMethods: [] },
    form: { associated: false, properties: [], methods: [] },
  };
  const target = {
    attributes: [],
    properties: [],
    slots: [],
    events: [],
    parts: [],
    cssProperties: [],
    cssStates: [],
    methods: [],
    native: { forwardedEvents: [], delegatedMethods: [] },
    form: { associated: false, properties: [], methods: [] },
  };

  assert.deepEqual(
    compareMappedSurfaces(upstream, target, { upstreamPrefix: 'wa-' }),
    []
  );
});

test('Random Content migration metadata names every behavior that requires manual review', () => {
  const parity = migrationParityMetadata({
    upstream: {
      tag: 'wa-random-content',
      review: { status: 'complete' },
      surface: { slots: [{ name: '' }] },
    },
    target: {
      tag: 'lr-random-content',
      rootIncluded: true,
      optionalPeers: [],
    },
    classification: 'rewritten',
    comparisonPerformed: true,
  });

  assert.deepEqual(parity, {
    staticApi: 'reviewed',
    lightDom: 'warning-required',
    runtime: {
      registration: 'all',
      optionalPeers: [],
    },
    accessibility: reviewedAccessibilityMetadata(
      'wa-random-content',
      'lr-random-content'
    ),
    behaviorReviewFlags: [
      'immutable-selection-snapshots',
      'host-layout',
      'multi-item-layout',
      'unique-retry-bound',
      'forwarded-slot-candidates',
      'autoplay-semantics',
    ],
  });

  const decision = reviewedMigrationDecision('wa-random-content');
  assert.equal(decision.classification, 'warning-required');
  assert.match(decision.rationale, /frozen readonly selection snapshots/i);
  assert.match(decision.rationale, /multi-item layout/i);
  assert.match(decision.rationale, /autoplay semantics/i);
  assert.deepEqual(decision.expectedDrift, [
    {
      code: 'event-type-mismatch',
      section: 'events',
      member: 'wa-content-change',
      expected: '{ items: Element[] }',
      actual: 'CustomEvent<{ readonly items: readonly Element[] }>',
    },
    {
      code: 'method-signature-mismatch',
      section: 'methods',
      member: 'randomize',
      expected: [{ parameters: [], returnType: 'Element[]' }],
      actual: [{ parameters: [], returnType: 'readonly Element[]' }],
    },
  ]);
});

test('Zoomable Frame migration metadata requires review of sandbox and URL safety behavior', () => {
  const parity = migrationParityMetadata({
    upstream: {
      tag: 'wa-zoomable-frame',
      review: { status: 'complete' },
      surface: { slots: [{ name: '' }] },
    },
    target: {
      tag: 'lr-zoomable-frame',
      rootIncluded: true,
      optionalPeers: [],
    },
    classification: 'warning-required',
    comparisonPerformed: true,
  });

  assert.deepEqual(parity.behaviorReviewFlags, ['sandbox-and-url-safety']);

  assert.deepEqual(reviewedMigrationDecision('wa-zoomable-frame'), {
    classification: 'warning-required',
    rationale:
      'Lyra always renders a sandbox with an `allow-same-origin` default, rejects active and non-embeddable URL schemes, and drops `allow-same-origin` when paired with `allow-scripts`; migration leaves the use unchanged and reports the security-sensitive difference.',
    expectedDrift: [],
  });
});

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

test('Shoelace card radius normalization pins the optional container-radius default', () => {
  const upstream = normalizeDeclaration({
    tagName: 'sl-card', cssProperties: [{ name: '--border-radius' }],
  }, { ecosystem: 'shoelace' });
  const target = normalizeDeclaration({
    tagName: 'lr-card', cssProperties: [{ name: '--border-radius', default: 'var(--lr-radius-container)' }],
  }, { ecosystem: 'lyra' });
  const normalizations = reviewedMappingNormalizations('sl-card');
  assert.deepEqual(compareMappedSurfaces(upstream, target, { upstreamPrefix: 'sl-', normalizations }), []);
  target.cssProperties[0].default = 'var(--unreviewed-radius)';
  assert.deepEqual(
    compareMappedSurfaces(upstream, target, { upstreamPrefix: 'sl-', normalizations }).map(({ code }) => code),
    ['css-default-mismatch'],
    'the reviewed token alias must not authorize other default changes',
  );
});

test('an explicitly current attribute does not inherit its legacy property deprecation', () => {
  const surface = normalizeDeclaration({
    tagName: 'lr-sample',
    members: [{ kind: 'field', name: 'accessibleLabel', attribute: 'aria-label', deprecated: 'Use aria-label.', type: { text: 'string | null' } }],
    attributes: [
      { name: 'aria-label', fieldName: 'accessibleLabel', deprecated: false },
      { name: 'accessible-label', fieldName: 'accessibleLabel' },
    ],
  }, { ecosystem: 'lyra' });
  assert.equal(surface.attributes.find((entry) => entry.name === 'aria-label').deprecated, false);
  assert.equal(surface.attributes.find((entry) => entry.name === 'accessible-label').deprecated, 'Use aria-label.');
  assert.equal(surface.properties.find((entry) => entry.name === 'accessibleLabel').deprecated, 'Use aria-label.');
});

function renderedSubclassPartsFixture() {
  const part = (name) => ({ name, description: `Rendered ${name}` });
  const base = (tagName, name, parts) => ({
    kind: 'class', tagName, name, cssParts: parts.map(part),
    members: [{ kind: 'field', name: 'value', type: { text: 'string' } }],
    events: [{ name: 'lr-change', type: { text: 'CustomEvent' } }],
    slots: [{ name: 'content' }], cssProperties: [{ name: '--shared' }],
  });
  const popover = base('lr-popover', 'LyraPopover', ['popup', 'arrow', 'popup__popup', 'popup__arrow']);
  const item = base('lr-menu-item', 'LyraMenuItem', ['base', 'spinner', 'spinner__base']);
  const subclass = (tagName, name, parent, extra) => ({
    kind: 'class', tagName, name, superclass: { name: parent.name, module: 'parts.ts' },
    cssParts: [...parent.cssParts.map((entry) => ({ ...entry, inheritedFrom: { name: parent.name, module: 'parts.ts' } })), ...extra.map(part)],
  });
  return { schemaVersion: '1.0.0', modules: [{ kind: 'javascript-module', path: 'parts.ts', declarations: [
    popover, item,
    subclass('lr-dropdown', 'LyraDropdown', popover, ['popup-popup', 'popup-arrow']),
    subclass('lr-dropdown-item', 'LyraDropdownItem', item, ['spinner-base']),
  ] }] };
}

function projectRenderedSubclassParts(manifest) {
  cemConfig.plugins.find((plugin) => plugin.name === 'lr-rendered-subclass-css-parts')
    ?.packageLinkPhase({ customElementsManifest: manifest });
}

test('rendered subclass CSS parts preserve parent mirrors and survive compact inheritance expansion', () => {
  const manifest = renderedSubclassPartsFixture();
  const [popover, item, dropdown, dropdownItem] = manifest.modules[0].declarations;
  const parentsBefore = structuredClone([popover, item]);
  projectRenderedSubclassParts(manifest);
  assert.deepEqual(dropdown.cssParts.map(({ name }) => name), ['popup', 'arrow', 'popup-popup', 'popup-arrow']);
  assert.deepEqual(dropdownItem.cssParts.map(({ name }) => name), ['base', 'spinner', 'spinner-base']);
  assert.equal(dropdown.lyraCssPartsComplete, true);
  assert.equal(dropdownItem.lyraCssPartsComplete, true);
  assert.deepEqual([popover, item], parentsBefore);
  assert.equal(dropdown.superclass.name, 'LyraPopover');
  const expanded = expandManifestInheritance(compactManifest(manifest));
  for (const [tag, oldNames, parent] of [
    ['lr-dropdown', ['popup__popup', 'popup__arrow'], popover],
    ['lr-dropdown-item', ['spinner__base'], item],
  ]) {
    const declaration = expanded.modules[0].declarations.find((entry) => entry.tagName === tag);
    assert.equal(declaration.cssParts.some(({ name }) => oldNames.includes(name)), false);
    for (const category of ['members', 'events', 'slots', 'cssProperties']) {
      assert.deepEqual(declaration[category].map(({ name }) => name), parent[category].map(({ name }) => name));
    }
  }
});

test('rendered subclass CSS parts reject stale target, base and part contracts before any mutation', () => {
  const cases = [
    (declarations) => declarations.splice(3, 1),
    (declarations) => declarations.splice(1, 1),
    (declarations) => { declarations[3].superclass.name = 'DifferentItem'; },
    (declarations) => { declarations[3].name = 'DifferentItem'; },
    (declarations) => { declarations[3].cssParts = declarations[3].cssParts.filter(({ name }) => name !== 'spinner-base'); },
    (declarations) => { declarations[3].cssParts = declarations[3].cssParts.filter(({ name }) => name !== 'spinner__base'); },
    (declarations) => { declarations[1].cssParts = declarations[1].cssParts.filter(({ name }) => name !== 'spinner__base'); },
  ];
  for (const mutate of cases) {
    const manifest = renderedSubclassPartsFixture();
    mutate(manifest.modules[0].declarations);
    const before = structuredClone(manifest);
    assert.throws(() => projectRenderedSubclassParts(manifest), /rendered CSS parts/);
    assert.deepEqual(manifest, before);
  }
});

test('inherited property-only accessibleLabel survives inventory without reviving its retired attribute', () => {
  const declaration = {
    tagName: 'lr-naming-child',
    members: [{
      kind: 'field', name: 'accessibleLabel', attribute: false,
      inheritedFrom: { name: 'NamingParent', module: 'naming-parent.ts' },
      type: { text: 'string' }, deprecated: 'Use the host aria-label.',
    }],
    attributes: [],
  };
  const surface = normalizeDeclaration(declaration, { ecosystem: 'lyra' });
  assert.deepEqual(surface.properties.map(({ name }) => name), ['accessibleLabel']);
  assert.equal(surface.properties[0].deprecated, 'Use the host aria-label.');
  assert.deepEqual(surface.attributes, [], 'property preservation must not invent an attribute');
  for (const privacy of ['private', 'protected']) {
    const hidden = structuredClone(declaration);
    hidden.members[0].privacy = privacy;
    assert.deepEqual(normalizeDeclaration(hidden, { ecosystem: 'lyra' }).properties, []);
  }
});

test('number formatter mirrors accept exact inputs while requiring upstream number writes', () => {
  const surface = type => normalizeDeclaration({
    kind: 'class', name: 'FormatNumber', tagName: 'lr-format-number',
    attributes: [{ name: 'value', type: { text: type } }],
  }, { ecosystem: 'lyra' });
  for (const upstreamPrefix of ['wa-', 'sl-']) {
    const compare = type => compareMappedSurfaces(surface('number'), surface(type), {
      upstreamPrefix, normalizations: reviewedMappingNormalizations(upstreamPrefix + 'format-number'),
    });
    assert.deepEqual(compare('number | bigint | string'), []);
    assert.ok(compare('bigint | string').some(({ member }) => member === 'value'));
  }
});
