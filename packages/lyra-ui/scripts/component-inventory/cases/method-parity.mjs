import assert from 'node:assert/strict';
import test from 'node:test';
import {
  applyRuntimeMethodEdgeSemanticsEvidence,
  compareMappedSurfaces,
  emptyNormalizations,
  emptyRewrites,
  validateMappingNormalizations,
  validateMethodEdgeParity,
} from '../../component-inventory.mjs';
import {
  migrationParityMetadata,
  reviewedMethodEdgeParity,
  reviewedMappingNormalizations,
} from '../../generate-component-inventory.mjs';
import { readJson } from './manifest-fixtures.mjs';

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
