import assert from 'node:assert/strict';
import test from 'node:test';
import { create as analyzeExports, ts } from '@custom-elements-manifest/analyzer';
import {
  compareMappedSurfaces,
  deriveStaticApiReviewStatus,
  emptyNormalizations,
  emptyRewrites,
  normalizeManifest,
  validateMappingNormalizations,
  validatePinnedManifests,
} from '../../component-inventory.mjs';
import {
  migrationParityMetadata,
  reviewedMappingNormalizations,
} from '../../generate-component-inventory.mjs';
import cemConfig from '../../../custom-elements-manifest.config.js';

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
