import assert from 'node:assert/strict';
import path from 'node:path';
import test from 'node:test';
import { normalizeManifest } from '../../component-inventory.mjs';
import { expandLyraInventoryManifest } from '../../generate-component-inventory.mjs';
import cemConfig, { INTERNAL_ATTRIBUTE_CONTRACTS } from '../../../custom-elements-manifest.config.js';
import { htmlDataValues, readTypeAliases, webTypesValue } from '../../editor-type-values.mjs';
import { expandManifestInheritance } from '../../manifest-compact.mjs';
import { packageDir } from '../paths.mjs';
import { liveGeneratedManifest, readJson } from './manifest-fixtures.mjs';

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

test('the live manifest resolves to the exact 44 runtime FACE tags', () => {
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
    'lr-editable',
    'lr-emoji-picker',
    'lr-file-input',
    'lr-graph-query-builder',
    'lr-input',
    'lr-key-value-input',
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
    'lr-search-query-input',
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
    'lr-transfer-list',
    'lr-tree-select',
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
      'LyraCatalogPickerElement',
      'LyraInputShared',
      'lr-chat-composer',
      'lr-checkbox-group',
      'lr-code-editor',
      'lr-color-picker',
      'lr-combobox',
      'lr-date-input',
      'lr-date-time-input',
      'lr-duration-input',
      'lr-editable',
      'lr-emoji-picker',
      'lr-file-input',
      'lr-graph-query-builder',
      'lr-key-value-input',
      'lr-known-date',
      'lr-locale-picker',
      'lr-markdown-editor',
      'lr-otp-input',
      'lr-phone-input',
      'lr-radio-group',
      'lr-rating',
      'lr-rich-text-editor',
      'lr-rubric-form',
      'lr-search-query-input',
      'lr-select',
      'lr-signature-pad',
      'lr-slider',
      'lr-textarea',
      'lr-time-input',
      'lr-token-input',
      'lr-tool-param-form',
      'lr-transfer-list',
      'lr-tree-select',
    ],
    'every direct FormAssociated implementation owner is covered explicitly'
  );
  for (const tagName of ['lr-input', 'lr-number-input', 'lr-native-time-input']) {
    const declaration = liveManifest.modules.flatMap((module) => module.declarations ?? [])
      .find((entry) => entry.tagName === tagName);
    assert.ok(declaration, `${tagName} public declaration remains present`);
    controls.push(declaration);
    // The time bounds of the native field are strings only.
    if (tagName === 'lr-native-time-input') for (const entries of [declaration.members, declaration.attributes]) for (const name of ['min', 'max']) {
      assert.equal(entries.find((entry) => entry.name === name)?.type?.text, 'string | undefined', name);
    }
  }
  for (const control of controls) {
    const fields = new Map(
      control.members.map((candidate) => [candidate.name, candidate])
    );
    const attributes = new Map(
      control.attributes.map((candidate) => [candidate.name, candidate])
    );
    const defaultValueField = fields.get('defaultValue');
    assert.ok(
      defaultValueField,
      `${control.tagName ?? control.name} exposes defaultValue`
    );
    if (defaultValueField.type?.text === 'string') {
      assert.equal(
        defaultValueField.default,
        "''",
        `${control.tagName ?? control.name} defaultValue`
      );
      if (attributes.get('value')?.fieldName === 'defaultValue') {
        assert.equal(
          attributes.get('value')?.default,
          "''",
          `${control.tagName ?? control.name} value attribute`
        );
      }
    }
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
