import assert from 'node:assert/strict';
import test from 'node:test';
import {
  compareMappedSurfaces,
  emptyNormalizations,
  normalizeDeclaration,
  normalizeManifest,
  validateMappingNormalizations,
} from '../../component-inventory.mjs';
import {
  migrationParityMetadata,
  reviewedMigrationDecision,
  reviewedMappingNormalizations,
  expandLyraInventoryManifest,
} from '../../generate-component-inventory.mjs';
import { liveGeneratedManifest, readJson } from './manifest-fixtures.mjs';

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

test('Shoelace lifecycle cancelability differences require migration warnings', () => {
  const cases = [
    [
      'sl-alert',
      'lr-alert',
      [
        {
          code: 'default-mismatch',
          section: 'attributes',
          member: 'variant',
          expected: 'primary',
          actual: 'brand',
        },
        {
          code: 'cancelability-mismatch',
          section: 'events',
          member: 'sl-show',
          expected: 'never',
          actual: 'always',
        },
      ],
    ],
    [
      'sl-dialog',
      'lr-dialog',
      [
        { code: 'missing-event', section: 'events', member: 'sl-request-close' },
        {
          code: 'cancelability-mismatch',
          section: 'events',
          member: 'sl-show',
          expected: 'never',
          actual: 'always',
        },
      ],
    ],
    [
      'sl-drawer',
      'lr-drawer',
      [
        { code: 'missing-event', section: 'events', member: 'sl-request-close' },
        {
          code: 'cancelability-mismatch',
          section: 'events',
          member: 'sl-show',
          expected: 'never',
          actual: 'always',
        },
      ],
    ],
    [
      'sl-dropdown',
      'lr-dropdown',
      [
        {
          code: 'cancelability-mismatch',
          section: 'events',
          member: 'sl-hide',
          expected: 'never',
          actual: 'conditional',
        },
        {
          code: 'cancelability-mismatch',
          section: 'events',
          member: 'sl-show',
          expected: 'never',
          actual: 'always',
        },
      ],
    ],
    [
      'sl-tooltip',
      'lr-tooltip',
      [
        {
          code: 'cancelability-mismatch',
          section: 'events',
          member: 'sl-hide',
          expected: 'never',
          actual: 'conditional',
        },
        {
          code: 'cancelability-mismatch',
          section: 'events',
          member: 'sl-show',
          expected: 'never',
          actual: 'always',
        },
      ],
    ],
  ];

  for (const [upstreamTag, targetTag, expectedDrift] of cases) {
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

test('narrower values and event details are reported instead of passing as equivalent', () => {
  const inventory = readJson('scripts', 'fixtures', 'component-inventory.json');
  for (const [tag, memberKind, member, code, rationale] of [
    ['wa-tag-input', 'property', 'value', 'type-mismatch', /assign a new array/u],
    ['sl-mutation-observer', 'event', 'sl-mutation', 'event-type-mismatch', /own copy/u],
    ['wa-mutation-observer', 'event', 'wa-mutation', 'event-type-mismatch', /own copy/u],
    ['wa-video-playlist', 'event', 'wa-video-change', 'event-type-mismatch', /video null/u],
    ['wa-dialog', 'event', 'wa-hide', 'event-type-mismatch', /no source/u],
    ['wa-drawer', 'event', 'wa-hide', 'event-type-mismatch', /no source/u],
    ['wa-lightbox', 'event', 'wa-hide', 'event-type-mismatch', /no source/u],
  ]) {
    const decision = reviewedMigrationDecision(tag);
    assert.equal(decision?.classification, 'warning-required', tag);
    assert.match(decision.rationale, rationale, tag);
    assert.ok(decision.expectedDrift.some((entry) => entry.code === code && entry.member === member), tag);
    const { typeEquivalences } = reviewedMappingNormalizations(tag);
    assert.ok(!typeEquivalences.some((entry) => entry.memberKind === memberKind && entry.member === member), tag);
    const mapping = inventory.mappings.find(({ upstreamTag }) => upstreamTag === tag);
    assert.equal(mapping.classification, 'warning-required', tag);
    assert.deepEqual(mapping.drift, decision.expectedDrift, tag);
  }
});

test('a property without a documented attribute still has its type compared', () => {
  const inventory = readJson('scripts', 'fixtures', 'component-inventory.json');
  for (const [tag, members] of [
    ['wa-rating', ['getSymbol']],
    ['sl-rating', ['getSymbol']],
    ['sl-select', ['getTag']],
    ['wa-popup', ['autoSizeBoundary', 'flipBoundary', 'shiftBoundary']],
    ['sl-popup', ['autoSizeBoundary', 'flipBoundary', 'shiftBoundary']],
  ]) {
    const mapping = inventory.mappings.find(({ upstreamTag }) => upstreamTag === tag);
    const upstream = Object.values(inventory.upstreams)
      .flatMap(({ components }) => components)
      .find((component) => component.tag === tag);
    const target = structuredClone(inventory.components.find((component) => component.tag === mapping.targetTag));
    for (const member of members) target.surface.properties.find(({ name }) => name === member).type = 'number';
    const mismatches = compareMappedSurfaces(upstream.surface, target.surface, {
      upstreamPrefix: `${tag.slice(0, 2)}-`,
      rewrites: mapping.rewrites,
      normalizations: reviewedMappingNormalizations(tag),
    }).filter(({ code, section }) => code === 'type-mismatch' && section === 'properties');
    assert.deepEqual(mismatches.map(({ member }) => member), members, tag);
  }
});
