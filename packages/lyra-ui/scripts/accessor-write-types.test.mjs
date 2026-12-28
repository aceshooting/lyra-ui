import assert from 'node:assert/strict';
import { mkdtempSync, mkdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import test from 'node:test';
import { fileURLToPath } from 'node:url';

import { create, ts } from '@custom-elements-manifest/analyzer';
import { litPlugin } from '@custom-elements-manifest/analyzer/src/features/framework-plugins/lit/lit.js';

import cemConfig, {
  ACCESSOR_RUNTIME_CONTRACTS,
  ACCESSOR_WRITE_TYPE_CONTRACTS,
  assertAccessorDefaults,
} from '../custom-elements-manifest.config.js';
import { formAssociatedMixinMembersPlugin } from './cem/surface-plugins.mjs';
import {
  expandTypeText,
  htmlDataValues,
  readTypeAliases,
  webTypesValue,
} from './editor-type-values.mjs';
import { generateManifest } from './generate-manifest.mjs';

const packageDir = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const plugin = cemConfig.plugins.find(({ name }) => name === 'lr-accessor-write-types');
const runtimePlugin = cemConfig.plugins.find(({ name }) => name === 'lr-accessor-runtime-contracts');

let cachedSourceTypeAliases;
function sourceTypeAliases() {
  cachedSourceTypeAliases ??= readTypeAliases(path.join(packageDir, 'src'));
  return cachedSourceTypeAliases;
}

let isolatedManifestPromise;
async function generateManifestFromIsolatedCaller() {
  isolatedManifestPromise ??= (async () => {
    const scratch = mkdtempSync(path.join(os.tmpdir(), 'lyra-manifest-caller-'));
    const callerPackage = path.join(scratch, 'package.json');
    const sentinel = `${JSON.stringify({
      private: true,
      customElements: 'sentinel/custom-elements.json',
    }, null, 2)}\n`;
    const originalCwd = process.cwd();
    writeFileSync(callerPackage, sentinel);
    try {
      process.chdir(scratch);
      const result = await generateManifest({ write: false });
      assert.equal(
        readFileSync(callerPackage, 'utf8'),
        sentinel,
        'no-write manifest generation must not rewrite the caller package.json',
      );
      return result;
    } finally {
      process.chdir(originalCwd);
      rmSync(scratch, { recursive: true, force: true });
    }
  })();
  const { manifest, text } = await isolatedManifestPromise;
  return { manifest: structuredClone(manifest), text };
}

function syntheticManifest() {
  return {
    modules: [{
      path: 'src/components/synthetic.ts',
      declarations: [...ACCESSOR_WRITE_TYPE_CONTRACTS].map(([tagName, contract]) => ({
        kind: 'class',
        name: `Synthetic${tagName}`,
        customElement: true,
        tagName,
        members: Object.entries(contract).map(([name, metadata]) => ({
          kind: 'field',
          name,
          attribute: name,
          type: { text: metadata.readType },
        })),
        attributes: Object.entries(contract).flatMap(([name, metadata]) =>
          metadata.attribute === false
            ? []
            : [{ name, fieldName: name, type: { text: metadata.readType } }],
        ),
      })),
    }],
  };
}

const EXPECTED_VALUES = {
  'lr-avatar-group': {},
  'lr-currency-picker': {},
  'lr-heatmap': {},
  'lr-image-editor': {},
  'lr-model-viewer': {},
  'lr-breadcrumb-item': { href: undefined },
  'lr-country-picker': {},
  'lr-document-viewer': { payload: undefined },
  'lr-icon': { name: undefined, src: undefined },
  'lr-icon-button': { name: undefined },
  'lr-filter-bar': {},
  'lr-input': {},
  'lr-split-panel': { snap: undefined },
  'lr-textarea': {},
  'lr-time-zone-picker': {},
  'lr-unit-picker': {},
};

const EXPECTED_BUCKET_B_WRITE_TYPES = {
  'lr-breadcrumb-item': { href: 'string | undefined' },
  'lr-icon': { name: 'string | undefined', src: 'string | undefined' },
  'lr-icon-button': { name: 'string | undefined' },
  'lr-split-panel': { snap: 'string | LyraSplitPanelSnapFunction | undefined' },
};

const EXPECTED_BUCKET_B_RUNTIME_DEFAULTS = {
  'lr-breadcrumb-item': { href: "''" },
  'lr-icon': { name: "''", src: "''" },
  'lr-icon-button': { name: "''" },
  'lr-random-content': { mode: "'unique'" },
  'lr-split-panel': { snap: "''" },
};

function syntheticRuntimeManifest() {
  return {
    modules: [{
      path: 'src/components/synthetic.ts',
      declarations: Object.keys(EXPECTED_BUCKET_B_RUNTIME_DEFAULTS).map((tagName) => {
        const contract = ACCESSOR_RUNTIME_CONTRACTS.get(tagName);
        return {
          kind: 'class',
          name: `Synthetic${tagName}`,
          customElement: true,
          tagName,
          members: Object.entries(contract).map(([name, metadata]) => ({
            kind: 'field',
            name,
            ...(metadata.attribute ? { attribute: metadata.attribute } : {}),
            type: { text: 'unknown' },
          })),
          attributes: Object.entries(contract).flatMap(([name, metadata]) =>
            metadata.attribute
              ? [{ name: metadata.attribute, fieldName: name, type: { text: 'unknown' } }]
              : [],
          ),
        };
      }),
    }],
  };
}

function unquote(member) {
  return /^(['"]).*\1$/.test(member) ? member.slice(1, -1) : member;
}

test('CEM projects exact asymmetric write unions and both editor formats expand every value', () => {
  assert.ok(plugin?.packageLinkPhase, 'the accessor write-type projection plugin is installed');
  const manifest = syntheticManifest();
  plugin.packageLinkPhase({ customElementsManifest: manifest });
  const once = structuredClone(manifest);
  plugin.packageLinkPhase({ customElementsManifest: manifest });
  assert.deepEqual(manifest, once, 'the projection is idempotent');

  const aliases = sourceTypeAliases();
  for (const declaration of manifest.modules[0].declarations) {
    for (const [name, expected] of Object.entries(EXPECTED_VALUES[declaration.tagName])) {
      const member = declaration.members.find((candidate) => candidate.name === name);
      const attribute = declaration.attributes.find((candidate) => candidate.name === name);
      const writeType = ACCESSOR_WRITE_TYPE_CONTRACTS.get(declaration.tagName)[name].writeType;
      assert.equal(member.type.text, writeType);
      assert.equal(member.lyraReadType.text, ACCESSOR_WRITE_TYPE_CONTRACTS.get(declaration.tagName)[name].readType);
      if (attribute) {
        assert.equal(attribute.type.text, writeType);
        assert.deepEqual(htmlDataValues(attribute.type.text, aliases)?.map(({ name: value }) => value), expected);
        assert.deepEqual(webTypesValue(attribute.type.text, aliases)?.type.map(unquote), expected);
      }
    }
  }
});

test('CEM projects property-only FilterBar write unions without inventing attributes', () => {
  const manifest = syntheticManifest();
  plugin.packageLinkPhase({ customElementsManifest: manifest });
  const declaration = manifest.modules[0].declarations.find(
    ({ tagName }) => tagName === 'lr-filter-bar',
  );

  assert.deepEqual(ACCESSOR_WRITE_TYPE_CONTRACTS.get('lr-filter-bar'), {
    filters: {
      readType: 'readonly LyraFilterBarFilterDefinition[]',
      writeType: 'readonly LyraFilterBarFilterDefinition[] | null | undefined',
      attribute: false,
    },
    value: {
      readType: 'LyraFilterBarValue',
      writeType: 'LyraFilterBarValue | null | undefined',
      attribute: false,
    },
  });
  assert.equal(declaration.attributes.length, 0);
  assert.equal(
    declaration.members.find(({ name }) => name === 'filters').lyraReadType.text,
    'readonly LyraFilterBarFilterDefinition[]',
  );
  assert.equal(
    declaration.members.find(({ name }) => name === 'value').lyraReadType.text,
    'LyraFilterBarValue',
  );
});

test('CEM projects the exact optional write surfaces for accessor-backed string and callback APIs', () => {
  const manifest = syntheticManifest();
  plugin.packageLinkPhase({ customElementsManifest: manifest });

  for (const [tagName, members] of Object.entries(EXPECTED_BUCKET_B_WRITE_TYPES)) {
    const declaration = manifest.modules[0].declarations.find((candidate) => candidate.tagName === tagName);
    for (const [name, expectedWriteType] of Object.entries(members)) {
      assert.equal(ACCESSOR_WRITE_TYPE_CONTRACTS.get(tagName)[name].writeType, expectedWriteType);
      assert.equal(declaration.members.find((candidate) => candidate.name === name).type.text, expectedWriteType);
      assert.equal(declaration.attributes.find((candidate) => candidate.name === name).type.text, expectedWriteType);
    }
  }
});

test('catalog picker metadata preserves nullable catalog and reset writes with narrow reads', () => {
  const manifest = syntheticManifest();
  plugin.packageLinkPhase({ customElementsManifest: manifest });

  for (const [tagName, name, catalogType] of [
    ['lr-country-picker', 'countries', 'LyraCountryCatalog'],
    ['lr-time-zone-picker', 'timeZones', 'LyraTimeZoneCatalog'],
    ['lr-unit-picker', 'units', 'LyraUnitCatalog'],
  ]) {
    assert.deepEqual(ACCESSOR_WRITE_TYPE_CONTRACTS.get(tagName), {
      [name]: {
        readType: `${catalogType} | undefined`,
        writeType: `${catalogType} | null | undefined`,
        attribute: false,
      },
      defaultValue: { readType: 'string', writeType: 'string | null' },
    });
    const declaration = manifest.modules[0].declarations.find((entry) => entry.tagName === tagName);
    const catalog = declaration.members.find((entry) => entry.name === name);
    assert.equal(catalog.type.text, `${catalogType} | null | undefined`);
    assert.equal(catalog.lyraReadType.text, `${catalogType} | undefined`);
    assert.equal(declaration.attributes.some((entry) => entry.name === name), false);
    const defaultValue = declaration.members.find((entry) => entry.name === 'defaultValue');
    assert.equal(defaultValue.type.text, 'string | null');
    assert.equal(defaultValue.lyraReadType.text, 'string');
  }
});

test('CEM projects exact runtime defaults for accessor-backed parity surfaces', () => {
  assert.ok(runtimePlugin?.packageLinkPhase, 'the accessor runtime projection plugin is installed');
  const manifest = syntheticRuntimeManifest();
  runtimePlugin.packageLinkPhase({ customElementsManifest: manifest });
  const once = structuredClone(manifest);
  runtimePlugin.packageLinkPhase({ customElementsManifest: manifest });
  assert.deepEqual(manifest, once, 'the runtime projection is idempotent');

  for (const [tagName, members] of Object.entries(EXPECTED_BUCKET_B_RUNTIME_DEFAULTS)) {
    const declaration = manifest.modules[0].declarations.find((candidate) => candidate.tagName === tagName);
    for (const [name, expectedDefault] of Object.entries(members)) {
      const contract = ACCESSOR_RUNTIME_CONTRACTS.get(tagName)[name];
      assert.equal(contract.default, expectedDefault);
      assert.equal(declaration.members.find((candidate) => candidate.name === name).default, expectedDefault);
      assert.equal(
        declaration.attributes.find((candidate) => candidate.name === contract.attribute).default,
        expectedDefault,
      );
    }
  }
});

test('CEM projects both upstream autocorrect write vocabularies without inventing enum suggestions', () => {
  const manifest = syntheticManifest();
  plugin.packageLinkPhase({ customElementsManifest: manifest });

  for (const [tagName, writeType] of [
    ['lr-input', "boolean | 'off' | 'on'"],
    ['lr-textarea', 'boolean | string'],
  ]) {
    const declaration = manifest.modules[0].declarations.find((candidate) => candidate.tagName === tagName);
    const member = declaration.members.find((candidate) => candidate.name === 'autocorrect');
    const attribute = declaration.attributes.find((candidate) => candidate.name === 'autocorrect');
    assert.equal(member.type.text, writeType);
    assert.equal(attribute.type.text, writeType);
    assert.equal(htmlDataValues(attribute.type.text, { aliases: new Map(), ambiguous: new Set() }), undefined);
    assert.equal(webTypesValue(attribute.type.text, { aliases: new Map(), ambiguous: new Set() }), undefined);
  }
});

test('CEM projection fails closed when a configured member, attribute, or canonical type drifts', () => {
  const missing = syntheticManifest();
  missing.modules[0].declarations.find(({ tagName }) => tagName === 'lr-breadcrumb-item').attributes = [];
  assert.throws(
    () => plugin.packageLinkPhase({ customElementsManifest: missing }),
    /requires member and attribute metadata/,
  );

  const drifted = syntheticManifest();
  drifted.modules[0].declarations.find(({ tagName }) => tagName === 'lr-breadcrumb-item').members[0].type.text = 'number';
  assert.throws(
    () => plugin.packageLinkPhase({ customElementsManifest: drifted }),
    /must be canonical string before write projection/,
  );
});

test('recursive alias resolution rejects cycles, ambiguity, unknown members, and opaque syntax', () => {
  const registry = {
    aliases: new Map([
      ['Base', "'a' | 'b'"],
      ['Middle', 'Base'],
      ['Top', "Middle | 'c'"],
      ['CycleA', 'CycleB'],
      ['CycleB', 'CycleA'],
      ['Unknown', "Missing | 'guess'"],
      ['Ambiguous', "'first'"],
    ]),
    ambiguous: new Set(['Ambiguous']),
  };
  assert.equal(expandTypeText("Top | 'd'", registry), "'a' | 'b' | 'c' | 'd'");
  assert.equal(expandTypeText('CycleA', registry), undefined);
  assert.equal(expandTypeText('Ambiguous', registry), undefined);
  assert.equal(expandTypeText('Unknown', registry), undefined);
  assert.equal(expandTypeText("Array<'invented'>", registry), undefined);
  assert.equal(expandTypeText("'trailing' |", registry), undefined);
  assert.equal(htmlDataValues('CycleA', registry), undefined);
  assert.equal(webTypesValue("Unknown | 'guess'", registry), undefined);
});

test('multiline Extract matches equivalent string literals without opening opaque operands', () => {
  const registry = {
    aliases: new Map([
      ['Appearance', "'accent' | 'filled' | 'outlined' | 'filled-outlined' | 'plain'"],
    ]),
    ambiguous: new Set(),
  };
  const multilineExtract = `Extract<
    Appearance,
    "filled" | "outlined" | "filled-outlined"
  >`;

  assert.equal(
    expandTypeText(multilineExtract, registry),
    "'filled' | 'outlined' | 'filled-outlined'",
  );
  assert.deepEqual(
    htmlDataValues(multilineExtract, registry)?.map(({ name }) => name),
    ['filled', 'outlined', 'filled-outlined'],
  );
  assert.deepEqual(webTypesValue(multilineExtract, registry), {
    type: ["'filled'", "'outlined'", "'filled-outlined'"],
  });
  assert.equal(expandTypeText('Extract<string, "filled">', registry), undefined);
  assert.equal(
    expandTypeText('Extract<Appearance | { custom: string }, "filled">', registry),
    undefined,
  );
});

test('source scanning marks conflicting or opaque duplicate alias declarations ambiguous', () => {
  const scratch = mkdtempSync(path.join(os.tmpdir(), 'lyra-editor-alias-'));
  try {
    mkdirSync(path.join(scratch, 'nested'));
    writeFileSync(
      path.join(scratch, 'a.ts'),
      [
        "export type Shared = 'a';",
        'export type Chain = Shared;',
        "export type SimpleFirst = 'suggested';",
        'export type OpaqueFirst = { actual: string };',
        '',
      ].join('\n'),
    );
    mkdirSync(path.join(scratch, 'companion'));
    writeFileSync(path.join(scratch, 'companion', 'c.ts'), "export type CompanionMode = 'edit' | 'view';\n");
    writeFileSync(
      path.join(scratch, 'nested', 'b.ts'),
      [
        "export type Shared = 'b';",
        'export type SimpleFirst = { actual: string };',
        "export type OpaqueFirst = 'suggested';",
        '',
      ].join('\n'),
    );
    assert.equal(expandTypeText('Shared', readTypeAliases(path.join(scratch, 'nested'))), "'b'");
    const split = readTypeAliases(path.join(scratch, 'nested'), path.join(scratch, 'companion'));
    assert.equal(expandTypeText('CompanionMode', split), "'edit' | 'view'");
    const registry = readTypeAliases(scratch);
    assert.equal(registry.aliases.has('Shared'), false);
    assert.equal(registry.ambiguous.has('Shared'), true);
    assert.equal(expandTypeText('Chain', registry), undefined);
    for (const name of ['SimpleFirst', 'OpaqueFirst']) {
      assert.equal(registry.aliases.has(name), false);
      assert.equal(registry.ambiguous.has(name), true);
      assert.equal(htmlDataValues(name, registry), undefined);
      assert.deepEqual(webTypesValue(name, registry), { type: [name] });
    }
  } finally {
    rmSync(scratch, { recursive: true, force: true });
  }
});

test('alias bodies are read past comments, escaped quotes and arrows', () => {
  const scratch = mkdtempSync(path.join(os.tmpdir(), 'lyra-editor-alias-text-'));
  try {
    writeFileSync(
      path.join(scratch, 'a.ts'),
      [
        "// export type Commented = 'x';",
        "export type Documented = 'a' /* don't; */ | 'b'; // it's",
        "export type Backslash = '\\\\' | 'c';",
        "export type After = 'd';",
        "export type Handlers = Map<string, () => void>;",
        "export type Last = Extract<'e' | 'f', 'e'>;",
        '',
      ].join('\n'),
    );
    const registry = readTypeAliases(scratch);
    assert.equal(registry.aliases.has('Commented'), false);
    assert.equal(expandTypeText('Documented', registry), "'a' | 'b'");
    assert.equal(expandTypeText('Backslash', registry), "'\\\\' | 'c'");
    assert.equal(expandTypeText('After', registry), "'d'");
    assert.equal(registry.aliases.get('Handlers'), 'Map<string, () => void>');
    assert.equal(expandTypeText('Last', registry), "'e'");
    assert.equal(expandTypeText("Extract<'a' | (() => void), 'a'>", registry), undefined);
  } finally {
    rmSync(scratch, { recursive: true, force: true });
  }
});

test('fresh no-write CEM retains reviewed runtime and public-document subclass contracts', async () => {
  const { manifest } = await generateManifestFromIsolatedCaller();
  const declarations = manifest.modules.flatMap((module) => module.declarations ?? []);
  const declaration = (tagName) => declarations.find((candidate) => candidate.tagName === tagName);
  const member = (tagName, name, kind = 'field') => declaration(tagName)?.members?.find(
    (candidate) => candidate.kind === kind && candidate.name === name,
  );
  const attribute = (tagName, name) => declaration(tagName)?.attributes?.find(
    (candidate) => candidate.name === name,
  );

  // Accessor defaults come from the backing-field initializer or the accessor's `@default` tag.
  for (const [tagName, name, attributeName, expected] of [
    ['lr-chat-composer', 'actionsLayout', 'actions-layout', "'inline'"],
    ['lr-chat-composer', 'autocorrect', 'autocorrect', 'true'],
    ['lr-audio-visualizer', 'mode', 'mode', "'bars'"],
    ['lr-realtime-session', 'state', 'state', "'disconnected'"],
    ['lr-model-settings-panel', 'layout', 'layout', "'vertical'"],
    ['lr-map', 'center', 'center', '[0, 0]'],
  ]) {
    assert.equal(member(tagName, name)?.default, expected, `${tagName}.${name} default`);
    assert.equal(attribute(tagName, attributeName)?.default, expected, `${tagName}[${attributeName}] default`);
  }
  for (const tagName of ['lr-checkbox', 'lr-radio-group', 'lr-select', 'lr-slider', 'lr-switch']) {
    assert.equal(member(tagName, 'form')?.reflects, true, `${tagName}.form reflects`);
  }
  const formOwners = declarations.filter((candidate) =>
    candidate.members?.some((entry) => entry.kind === 'field' && entry.name === 'form'),
  );
  assert.ok(formOwners.length > 0, 'the package has form-owner declarations to govern');
  for (const owner of formOwners) {
    const form = owner.members.find((entry) => entry.kind === 'field' && entry.name === 'form');
    const formAttribute = owner.attributes?.find((entry) => entry.name === 'form');
    assert.equal(form.type?.text, 'HTMLFormElement | string | null', `${owner.tagName}.form write type`);
    assert.equal(form.lyraReadType?.text, 'HTMLFormElement | null', `${owner.tagName}.form read type`);
    assert.equal(formAttribute?.type?.text, 'HTMLFormElement | string | null', `${owner.tagName}[form] type`);
    assert.equal(formAttribute?.fieldName, 'form', `${owner.tagName}[form] field link`);
  }
  for (const tagName of ['lr-checkbox', 'lr-switch']) {
    assert.equal(member(tagName, 'defaultChecked')?.default, 'false', `${tagName}.defaultChecked default`);
  }
  assert.equal(member('lr-radio-group', 'defaultValue')?.default, "''");
  assert.equal(attribute('lr-select', 'value')?.default, "''");

  for (const [tagName, name, catalogType] of [
    ['lr-country-picker', 'countries', 'LyraCountryCatalog'],
    ['lr-time-zone-picker', 'timeZones', 'LyraTimeZoneCatalog'],
    ['lr-unit-picker', 'units', 'LyraUnitCatalog'],
  ]) {
    assert.equal(member(tagName, name)?.type?.text, `${catalogType} | null | undefined`);
    assert.equal(member(tagName, name)?.lyraReadType?.text, `${catalogType} | undefined`);
    assert.equal(attribute(tagName, name), undefined, `${tagName}.${name} stays property-only`);
    assert.equal(member(tagName, 'defaultValue')?.type?.text, 'string | null');
    assert.equal(member(tagName, 'defaultValue')?.lyraReadType?.text, 'string');
    assert.equal(attribute(tagName, 'value')?.type?.text, 'string | null');
    assert.equal(attribute(tagName, 'value')?.fieldName, 'defaultValue');
  }

  for (const [tagName, name, readType, writeType] of [
    ['lr-heatmap', 'cellSize', 'number', 'number | null | undefined'],
    ['lr-heatmap', 'rowHeight', 'number | undefined', 'number | null | undefined'],
    ['lr-image-editor', 'cropBox', 'boolean', 'boolean | undefined'],
    ['lr-model-viewer', 'camera', 'LyraModelCamera | undefined', 'LyraModelCamera | null | undefined'],
    ['lr-avatar-group', 'max', 'number | undefined', 'number | null | undefined'],
    ['lr-currency-picker', 'currencies', 'LyraCurrencyCatalog | undefined', 'LyraCurrencyCatalog | null | undefined'],
  ]) {
    assert.equal(member(tagName, name)?.type?.text, writeType, `${tagName}.${name} write type`);
    assert.equal(member(tagName, name)?.lyraReadType?.text, readType, `${tagName}.${name} read type`);
  }

  assert.equal(member('lr-dropdown', 'placement')?.default, "'bottom-start'");
  assert.equal(member('lr-dropdown', 'distance')?.default, '0');
  for (const [tagName, type] of [
    ['lr-bar-chart', 'bar'],
    ['lr-bubble-chart', 'bubble'],
    ['lr-doughnut-chart', 'doughnut'],
    ['lr-line-chart', 'line'],
    ['lr-pie-chart', 'pie'],
    ['lr-polar-area-chart', 'polarArea'],
    ['lr-radar-chart', 'radar'],
    ['lr-scatter-chart', 'scatter'],
  ]) {
    assert.equal(member(tagName, 'type')?.default, `'${type}'`, `${tagName}.type default`);
  }
  assert.equal(member('lr-chart', 'plugins')?.default, '[]', 'lr-chart.plugins default');
  assert.equal(attribute('lr-chart', 'plugins')?.default, '[]', 'lr-chart[plugins] default');
  const aliases = sourceTypeAliases();
  for (const [tagName, name, type, expected] of [
    ['lr-badge', 'variant', 'BadgeVariant', ['neutral', 'brand', 'success', 'warning', 'danger', 'primary']],
    ['lr-badge', 'size', 'BadgeSize', ['2xs', 'xs', 's', 'm', 'l', 'xl', 'small', 'medium', 'large']],
    ['lr-tag', 'variant', 'TagVariant', ['neutral', 'brand', 'success', 'warning', 'danger', 'primary', 'text']],
    ['lr-rating', 'size', 'LyraRatingSize', ['2xs', 'xs', 's', 'm', 'l', 'xl', 'small', 'medium', 'large']],
    ['lr-toast-item', 'size', 'LyraToastSize', ['2xs', 'xs', 's', 'm', 'l', 'xl', 'small', 'medium', 'large']],
  ]) {
    assert.equal(member(tagName, name)?.type?.text, type, `${tagName}.${name} raw public type`);
    assert.equal(attribute(tagName, name)?.type?.text, type, `${tagName}[${name}] raw attribute type`);
    assert.deepEqual(
      htmlDataValues(type, aliases)?.map(({ name: value }) => value),
      expected,
      `${tagName}.${name} editor values`,
    );
  }
  assert.equal(member('lr-option', 'disabled')?.reflects, true);
  assert.equal(member('lr-dropdown-item', 'submenuOpen')?.reflects, true);
  assert.equal(member('lr-dropdown-item', 'submenuOpen')?.default, 'false');
  assert.equal(member('lr-number-input', 'inputMode')?.default, "'numeric'");
  assert.equal(member('lr-number-input', 'step')?.default, '1');

  const drawerCloseRequest = declaration('lr-drawer')?.events?.find(({ name }) => name === 'lr-close-request');
  assert.equal(drawerCloseRequest?.type?.text, 'CustomEvent<LyraDialogCloseDetail>');
  assert.match(drawerCloseRequest?.description ?? '', /\bcancelable\b/i);
  assert.doesNotMatch(drawerCloseRequest?.description ?? '', /non[- ]?cancelable/i);

  const drawerHide = declaration('lr-drawer')?.events?.find(({ name }) => name === 'lr-hide');
  assert.equal(drawerHide?.type?.text, 'CustomEvent<LyraDialogHideDetail>');
  assert.match(drawerHide?.description ?? '', /non[- ]?cancelable/i);
  assert.doesNotMatch(drawerHide?.description ?? '', /\bCancelable\b/);

  for (const tagName of ['lr-combobox', 'lr-file-input']) {
    const restore = member(tagName, 'formStateRestoreCallback', 'method');
    assert.equal(restore?.parameters?.[1]?.name, 'reason', `${tagName} restore reason name`);
    assert.equal(restore?.parameters?.[1]?.optional, undefined, `${tagName} restore reason is required`);
    assert.equal(
      restore?.parameters?.[1]?.type?.text.replaceAll('"', "'"),
      "'autocomplete' | 'restore'",
    );
  }
  for (const [tagName, name] of [['lr-data-grid', 'selectedRows']]) {
    const projectedMember = member(tagName, name);
    assert.ok(projectedMember, `${tagName}.${name} is public`);
    assert.notEqual(projectedMember.readonly, true, `${tagName}.${name} is writable`);
  }
  for (const [tagName, name] of [
    ['lr-file-input', 'dragging'],
    ['lr-file-input', 'fileCount'],
  ]) {
    const projectedMember = member(tagName, name);
    assert.ok(projectedMember, `${tagName}.${name} is public`);
    assert.equal(projectedMember.readonly, true, `${tagName}.${name} is readonly`);
  }
  assert.equal(member('lr-split-panel', 'snap')?.reflects, true);
  assert.ok(
    declaration('lr-image-comparer')?.events?.some(({ name }) => name === 'change'),
    'lr-image-comparer publishes native change',
  );
  assert.equal(attribute('lr-video', 'currentTime')?.fieldName, 'currentTime');
});

test('FormAssociated members back-fill through a superclass chain to a different-module subclass', async () => {
  // lr-number-input and lr-native-time-input do not themselves declare the FormAssociated mixin --
  // they extend LyraInput (a different module), which does. The `lr-form-associated-mixin-members`
  // plugin's superclass-chain walk discovers this and adds value/name/required/disabled onto their
  // manifest declarations, but compactManifest independently prunes any member/attribute carrying
  // an `inheritedFrom` that resolves to an identical entry on the superclass -- which is exactly
  // what an unmodified chain-walked back-fill produces, since it is byte-identical to LyraInput's
  // own copy. The two effects combine to silently erase the back-filled surface from the published
  // custom-elements.json for any multi-level (different-module) FormAssociated subclass.
  const { manifest } = await generateManifestFromIsolatedCaller();
  const declarations = manifest.modules.flatMap((module) => module.declarations ?? []);
  const declaration = (tagName) => declarations.find((candidate) => candidate.tagName === tagName);

  for (const tagName of ['lr-number-input', 'lr-native-time-input']) {
    const target = declaration(tagName);
    assert.ok(target, `${tagName} declaration exists`);
    for (const name of ['value', 'name', 'required', 'disabled']) {
      const member = target.members?.find(
        (candidate) => candidate.kind === 'field' && candidate.name === name,
      );
      assert.ok(member, `${tagName}.${name} is a declared member`);
      const attribute = target.attributes?.find((candidate) => candidate.name === name);
      assert.ok(attribute, `${tagName}[${name}] is a declared attribute`);
    }
  }
});

test('the accessor default gate names attribute-backed accessors left without a default', () => {
  const manifest = {
    modules: [{
      path: 'src/components/synthetic.ts',
      declarations: [{
        kind: 'class',
        name: 'SyntheticElement',
        tagName: 'lr-synthetic',
        members: [
          { kind: 'field', name: 'mode', attribute: 'mode' },
          { kind: 'field', name: 'size', attribute: 'size', default: "'m'" },
          { kind: 'field', name: 'label', attribute: 'label' },
        ],
        attributes: [
          { name: 'mode', fieldName: 'mode' },
          { name: 'size', fieldName: 'size', default: "'m'" },
          { name: 'label', fieldName: 'label' },
        ],
      }],
    }],
  };
  const accessors = new Map([['src/components/synthetic.ts#SyntheticElement', new Set(['mode', 'size'])]]);
  assert.throws(() => assertAccessorDefaults(manifest, accessors), /without a manifest default.*lr-synthetic\.mode$/u);
  manifest.modules[0].declarations[0].members[0].default = "'auto'";
  assert.doesNotThrow(() => assertAccessorDefaults(manifest, accessors), 'plain fields stay optional');
  manifest.modules[0].declarations[0].members.push({ kind: 'field', name: 'defaultValue' });
  assert.throws(() => assertAccessorDefaults(manifest, accessors), /lr-synthetic\.defaultValue$/u);
});

test('a reset default has the value type of its control', async () => {
  const { manifest } = await generateManifestFromIsolatedCaller();
  const declarations = manifest.modules.flatMap((module) => module.declarations ?? []);
  for (const [tagName, expected, attribute] of [
    ['lr-input', "''", 'value'],
    ['lr-select', "''", 'default-value'],
    ['lr-rubric-form', '{}'],
    ['lr-token-input', '[]', 'value'],
    ['lr-transfer-list', '[]', 'value'],
  ]) {
    const declaration = declarations.find((candidate) => candidate.tagName === tagName);
    assert.equal(declaration.members.find(({ name }) => name === 'defaultValue').default, expected, tagName);
    assert.equal(
      declaration.attributes.find(({ fieldName }) => fieldName === 'defaultValue')?.default,
      attribute && expected,
      `${tagName}[${attribute}]`,
    );
  }
});

test('the terminal sort plugin deterministically orders all manifest collections in one pass', () => {
  const sortPlugin = cemConfig.plugins.at(-1);
  assert.equal(sortPlugin?.name, 'lr-sort-manifest', 'sort plugin must run last');
  assert.ok(sortPlugin?.packageLinkPhase, 'sort plugin defines packageLinkPhase');

  const manifest = {
    modules: [
      {
        path: 'src/z.ts',
        exports: [
          { kind: 'js', name: 'z' },
          { kind: 'custom-element-definition', name: 'lr-z' },
        ],
        declarations: [
          {
            kind: 'class',
            name: 'ZElement',
            tagName: 'lr-z',
            members: [
              { kind: 'method', name: 'reset' },
              { kind: 'field', name: 'value', attribute: 'value' },
              { kind: 'field', name: 'alpha', attribute: 'alpha' },
            ],
            attributes: [
              { name: 'value', fieldName: 'value' },
              { name: 'alpha', fieldName: 'alpha' },
            ],
            events: [{ name: 'lr-show' }, { name: 'change' }],
            cssParts: [{ name: 'panel' }, { name: 'base' }],
            slots: [{ name: 'footer' }, { name: '' }],
          },
        ],
      },
      {
        path: 'src/a.ts',
        exports: [],
        declarations: [],
      },
    ],
  };

  sortPlugin.packageLinkPhase({ customElementsManifest: manifest });
  assert.deepEqual(manifest.modules.map(({ path: modulePath }) => modulePath), ['src/a.ts', 'src/z.ts']);
  const zMod = manifest.modules[1];
  assert.deepEqual(zMod.exports.map(({ name }) => name), ['lr-z', 'z']);
  const zDecl = zMod.declarations[0];
  assert.deepEqual(zDecl.members.map(({ name }) => name), ['alpha', 'value', 'reset']);
  assert.deepEqual(zDecl.attributes.map(({ name }) => name), ['alpha', 'value']);
  assert.deepEqual(zDecl.events.map(({ name }) => name), ['change', 'lr-show']);
  assert.deepEqual(zDecl.cssParts.map(({ name }) => name), ['base', 'panel']);
  assert.deepEqual(zDecl.slots.map(({ name }) => name), ['', 'footer']);

  const once = structuredClone(manifest);
  sortPlugin.packageLinkPhase({ customElementsManifest: manifest });
  assert.deepEqual(manifest, once, 'the terminal sort plugin is idempotent');
});

test('formAssociatedMixinMembersPlugin honors explicit reflect: false, attribute: false, and custom defaultValue attributes', () => {
  const manifest = create({
    modules: [
      ts.createSourceFile(
        'src/components/forms/synthetic-form-controls.ts',
        `
        const SelectLikeBase = FormAssociated(LyraElement);
        export class SelectLike extends SelectLikeBase {
          static override properties = {
            value: { noAccessor: true },
            defaultValue: { attribute: 'default-value', reflect: false, noAccessor: true },
          };
        }

        const ComboboxLikeBase = FormAssociated(LyraElement);
        export class ComboboxLike extends ComboboxLikeBase {
          static override properties = {
            value: { noAccessor: true },
            defaultValue: { attribute: 'default-value', noAccessor: true },
          };
        }

        export class SameAttrNoReflect extends FormAssociated(LyraElement) {
          static override properties = {
            defaultValue: { attribute: 'value', reflect: false, noAccessor: true },
          };
        }

        export class AttrFalse extends FormAssociated(LyraElement) {
          static override properties = {
            defaultValue: { attribute: false, noAccessor: true },
          };
        }

        export class PlainInput extends FormAssociated(LyraElement) {}

        export class Reflecting extends LyraElement {
          static override properties = { quiet: { type: Boolean, reflect: true } };
        }
        export class Quiet extends Reflecting {
          static override properties = { quiet: { type: Boolean, reflect: false } };
        }

        export class Omitting extends FormAssociated(LyraElement, adapter, ['value', 'defaultValue']) {}
        `,
        ts.ScriptTarget.Latest,
        true,
      ),
    ],
    plugins: [...litPlugin(), formAssociatedMixinMembersPlugin()],
  });

  const decls = new Map(
    manifest.modules[0].declarations.map((declaration) => [declaration.name, declaration]),
  );

  for (const name of ['SelectLike', 'ComboboxLike']) {
    const decl = decls.get(name);
    const defaultValue = decl.members.find((m) => m.kind === 'field' && m.name === 'defaultValue');
    assert.equal(defaultValue.attribute, 'default-value', `${name}.defaultValue keeps custom attribute`);
    assert.equal(defaultValue.reflects, undefined, `${name}.defaultValue must not claim reflects: true`);
    const valueAttr = decl.attributes.find((a) => a.name === 'value');
    assert.equal(valueAttr.fieldName, 'value', `${name}[value] stays bound to value`);
    assert.equal(valueAttr.default, undefined, `${name}[value] is not overwritten by defaultValue default`);
    const defaultAttr = decl.attributes.find((a) => a.name === 'default-value');
    assert.equal(defaultAttr.fieldName, 'defaultValue', `${name}[default-value] stays bound to defaultValue`);
  }

  const sameAttr = decls.get('SameAttrNoReflect');
  const sameAttrDefault = sameAttr.members.find((m) => m.kind === 'field' && m.name === 'defaultValue');
  assert.equal(sameAttrDefault.attribute, 'value');
  assert.equal(sameAttrDefault.reflects, undefined, 'explicit reflect: false suppresses mixin reflection even on value attribute');

  assert.deepEqual(
    ['Reflecting', 'Quiet'].map((name) => decls.get(name).members.find((m) => m.name === 'quiet').reflects),
    [true, undefined],
    'a redeclaration with reflect: false does not inherit the reflection of its superclass',
  );

  const attrFalse = decls.get('AttrFalse');
  const attrFalseDefault = attrFalse.members.find((m) => m.kind === 'field' && m.name === 'defaultValue');
  assert.equal(attrFalseDefault.attribute, undefined, 'attribute: false suppresses defaultValue attribute binding');
  assert.equal(attrFalseDefault.reflects, undefined, 'attribute: false suppresses defaultValue reflection');
  assert.equal(
    attrFalse.attributes.some((a) => a.name === 'value' && a.fieldName === 'defaultValue'),
    false,
    'attribute: false does not synthesize a value attribute',
  );

  const omitting = decls.get('Omitting');
  assert.deepEqual(
    ['value', 'defaultValue', 'required', 'disabled'].map((name) => omitting.members.some((m) => m.name === name)),
    [false, false, true, true],
    'members omitted from the mixin are not published',
  );
  assert.equal(omitting.attributes.some((a) => a.name === 'value'), false);

  const plain = decls.get('PlainInput');
  const plainDefault = plain.members.find((m) => m.kind === 'field' && m.name === 'defaultValue');
  assert.equal(plainDefault.attribute, 'value');
  assert.equal(plainDefault.reflects, true, 'plain FormAssociated subclasses keep reflected value default');
  assert.equal(plain.attributes.find((a) => a.name === 'value')?.fieldName, 'defaultValue');
});

test('formAssociatedMixinMembersPlugin unwraps cast const FormAssociated bases so superclass members such as LyraElement.strings are inherited', () => {
  const manifest = create({
    modules: [
      ts.createSourceFile(
        'src/internal/lyra-element.ts',
        `
        import { LitElement } from 'lit';
        export class LyraElement extends LitElement {
          strings?: Record<string, string>;
          locale = '';
        }
        `,
        ts.ScriptTarget.Latest,
        true,
      ),
      ts.createSourceFile(
        'src/components/forms/select/synthetic-select.ts',
        `
        import { LyraElement } from '../../../internal/lyra-element.js';
        import { FormAssociated, type FormAssociatedElementBase } from '../../../internal/form-associated.js';
        const SyntheticSelectBase = FormAssociated(
          LyraElement,
        ) as unknown as typeof FormAssociatedElementBase;
        export class SyntheticSelect extends SyntheticSelectBase {}
        `,
        ts.ScriptTarget.Latest,
        true,
      ),
      ts.createSourceFile(
        'src/components/forms/combobox/synthetic-combobox.ts',
        `
        import { LyraElement } from '../../../internal/lyra-element.js';
        import { FormAssociated, type FormAssociatedElementBase } from '../../../internal/form-associated.js';
        const adapter = { empty: '', toFormValue: () => null };
        const SyntheticComboboxBase = FormAssociated(
          LyraElement,
          adapter,
        ) as unknown as typeof FormAssociatedElementBase;
        export class SyntheticCombobox extends SyntheticComboboxBase {}
        `,
        ts.ScriptTarget.Latest,
        true,
      ),
    ],
    plugins: [...litPlugin(), formAssociatedMixinMembersPlugin()],
  });

  for (const [modulePath, className] of [
    ['src/components/forms/select/synthetic-select.ts', 'SyntheticSelect'],
    ['src/components/forms/combobox/synthetic-combobox.ts', 'SyntheticCombobox'],
  ]) {
    const mod = manifest.modules.find((entry) => entry.path === modulePath);
    const decl = mod?.declarations?.find((entry) => entry.name === className);
    assert.ok(decl, `${className} declaration exists`);
    assert.deepEqual(decl.superclass, {
      name: 'LyraElement',
      module: '/src/internal/lyra-element.js',
    });
    assert.deepEqual(decl.mixins, [
      { name: 'FormAssociated', module: '/src/internal/form-associated.js' },
    ]);
    assert.ok(
      decl.members.some((m) => m.kind === 'field' && m.name === 'strings'),
      `${className} inherits LyraElement.strings`,
    );
    assert.ok(
      decl.members.some((m) => m.kind === 'field' && m.name === 'disabled'),
      `${className} projects FormAssociated.disabled`,
    );
    const effective = decl.members.find((m) => m.kind === 'field' && m.name === 'effectiveDisabled');
    assert.deepEqual([effective?.readonly, effective?.type?.text], [true, 'boolean'], `${className} projects effectiveDisabled`);
  }
});

test('an optional member whose type names undefined prints it once', () => {
  const source = `export class Sample extends LitElement {
    @property({ type: Number, attribute: 'gap' }) gap?: number | undefined;
    @property({ attribute: false }) format?: ((value: number) => string)
      | undefined;
    @property() label?: string;
    @property() either: undefined | string;
  }`;
  const manifest = create({
    modules: [ts.createSourceFile('sample.ts', source, ts.ScriptTarget.Latest, true)],
    plugins: [...litPlugin(), cemConfig.plugins.find(({ name }) => name === 'lr-repeated-undefined')],
  });
  const [sample] = manifest.modules[0].declarations;
  const types = Object.fromEntries(sample.members.map(({ name, type }) => [name, type.text.replace(/\s+/g, ' ')]));
  assert.deepEqual(types, {
    gap: 'number | undefined',
    format: '((value: number) => string) | undefined',
    label: 'string | undefined',
    either: 'undefined | string',
  });
  assert.equal(sample.attributes.find(({ name }) => name === 'gap').type.text, 'number | undefined');
});
