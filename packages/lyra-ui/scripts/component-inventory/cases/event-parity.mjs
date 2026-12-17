import assert from 'node:assert/strict';
import test from 'node:test';
import {
  applyRuntimeEventCancelabilityEvidence,
  compareMappedSurfaces,
  emptyNormalizations,
  emptyRewrites,
  normalizeDeclaration,
  validateMappingNormalizations,
} from '../../component-inventory.mjs';
import { liveGeneratedManifest } from './manifest-fixtures.mjs';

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
