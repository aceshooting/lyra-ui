import assert from 'node:assert/strict';
import test from 'node:test';
import {
  compareMappedSurfaces,
  emptyRewrites,
  normalizeManifest,
  validateMappingNormalizations,
} from '../../component-inventory.mjs';
import {
  migrationParityMetadata,
  reviewedAccessibilityMetadata,
  reviewedMigrationDecision,
  reviewedMappingNormalizations,
  reviewedWebAwesomeVideo,
  reviewedWebAwesomeVideoPlaylist,
  expandLyraInventoryManifest,
} from '../../generate-component-inventory.mjs';
import { liveGeneratedManifest, readJson } from './manifest-fixtures.mjs';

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
  const { expectedDrift } = reviewedMigrationDecision('wa-video-playlist');
  assert.deepEqual(
    compareMappedSurfaces(reviewed.surface, target, {
      upstreamPrefix: 'wa-',
      rewrites,
      normalizations,
    }),
    expectedDrift,
    'only the event that can report an empty selection differs'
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
    [...expectedDrift, { code: 'missing-part', section: 'parts', member: 'playlist-title' }],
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
