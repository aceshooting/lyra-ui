import assert from 'node:assert/strict';
import test from 'node:test';
import { compareMappedSurfaces, normalizeManifest } from '../../component-inventory.mjs';
import {
  reviewedMigrationDecision,
  reviewedMappingNormalizations,
} from '../../generate-component-inventory.mjs';
import cemConfig, {
  ACCESSOR_RUNTIME_CONTRACTS,
  EVENT_RUNTIME_CONTRACTS,
  INHERITED_PUBLIC_MEMBER_CONTRACTS,
} from '../../../custom-elements-manifest.config.js';
import { webTypesElementContributions } from '../../editor-web-types.mjs';
import { compactManifest, expandManifestInheritance } from '../../manifest-compact.mjs';
import { sourceEventTypeContracts } from '../../check-event-contracts.mjs';
import { packageDir } from '../paths.mjs';
import { liveGeneratedManifest, readJson } from './manifest-fixtures.mjs';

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
      [
        'lr-native-time-input',
        {
          sourceTag: 'lr-input',
          members: ['min', 'max'],
          memberTypes: { min: 'string | undefined', max: 'string | undefined' },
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
        ...[['input', 'LyraInput', 'lr-input', 'A bound.'], ['native-time-input', 'LyraNativeTimeInput', 'lr-native-time-input', 'A time.']].map(([file, name, tagName, description]) => ({
          path: `${file}.class.ts`,
          declarations: [{
            kind: 'class',
            name,
            tagName,
            members: ['min', 'max'].map((bound) => ({ kind: 'field', name: bound, type: { text: 'number | string | undefined' }, description, attribute: bound })),
            attributes: ['min', 'max'].map((bound) => ({ name: bound, fieldName: bound, type: { text: 'number | string | undefined' }, description })),
          }],
        })),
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
    const time = synthetic.modules.find(({ path }) => path === 'native-time-input.class.ts').declarations[0];
    for (const { name, type, description } of [...time.members, ...time.attributes]) {
      assert.deepEqual([type.text, description], ['string | undefined', 'A time.'], name);
    }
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
