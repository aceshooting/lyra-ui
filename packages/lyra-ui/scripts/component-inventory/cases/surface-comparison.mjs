import assert from 'node:assert/strict';
import test from 'node:test';
import {
  MIGRATION_ATTRIBUTE_EXCLUSIONS,
  compareMappedSurfaces,
  emptyNormalizations,
  emptyRewrites,
  validateMappingNormalizations,
} from '../../component-inventory.mjs';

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
