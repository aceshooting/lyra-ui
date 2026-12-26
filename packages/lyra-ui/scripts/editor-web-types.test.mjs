#!/usr/bin/env node
// Guards the web-types projection against the exact regression that shipped 284 attributes-only
// tags: `custom-elements.json` documented 1029 events, 3102 public fields and 445 slots that
// `web-types.json` never mentioned, so JetBrains completion covered only the minority (attribute)
// binding style while every `.property=` and `@event=` binding -- the idiomatic Lit spelling --
// resolved to nothing. The completeness assertions below run against the real manifest, so a new
// element (or a new member on an existing one) cannot silently ship without its projection.
import assert from 'node:assert/strict';
import { mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import {
  elementEvents,
  elementProperties,
  elementSlots,
  isEditorProperty,
  webTypesElementContributions,
} from './editor-web-types.mjs';
import { htmlDataValues, readTypeAliases, webTypesValue } from './editor-type-values.mjs';
import { editorDescription, editorMemberDescription, editorSummary, isCurrentEditorEntry } from './editor-descriptions.mjs';
import { expandManifestInheritance } from './manifest-compact.mjs';

const packageDir = dirname(dirname(fileURLToPath(import.meta.url)));

for (const name of ['vscode-html-data.json', 'vscode-css-data.json', 'web-types.json']) {
  const serialized = readFileSync(join(packageDir, name), 'utf8');
  assert.equal(
    serialized,
    `${JSON.stringify(JSON.parse(serialized))}\n`,
    `${name} remains deterministically compact in the published package`,
  );
}

// --- unit coverage over a synthetic declaration --------------------------------------------------

const synthetic = {
  kind: 'class',
  customElement: true,
  tagName: 'lr-example',
  members: [
    {
      kind: 'field',
      name: 'datasets',
      type: { text: 'readonly ExampleDataset[]' },
      default: '[]',
      description: 'Series rendered by the chart.\n\nSecond paragraph.',
    },
    {
      kind: 'field',
      name: 'labelText',
      type: { text: 'string' },
      default: "''",
      attribute: 'label-text',
      reflects: true,
      privacy: 'public',
      description: 'Accessible label.',
    },
    {
      kind: 'field',
      name: 'resolved',
      type: { text: 'number' },
      readonly: true,
      description: 'Resolved size.',
    },
    {
      kind: 'field',
      name: 'autoWidth',
      type: { text: 'boolean' },
      deprecated: 'Use `canvas="auto"` instead.',
      deprecation: {
        kind: 'property',
        name: 'autoWidth',
        since: '8.0.0',
        replacement: { kind: 'property', name: 'canvas', usage: 'canvas="auto"' },
        removalNotBefore: '10.0.0',
        rationale: 'Superseded by canvas.',
      },
      description: 'Legacy sizing switch.',
    },
    { kind: 'field', name: 'formAssociated', type: { text: 'boolean' }, static: true },
    { kind: 'field', name: 'internals', type: { text: 'ElementInternals' }, privacy: 'private' },
    { kind: 'method', name: 'focusCell', description: 'Focuses a cell.' },
  ],
  events: [
    {
      name: 'lr-cell-click',
      type: { text: 'CustomEvent<LyraExampleCellClickDetail>' },
      description: 'Fired on cell activation.',
    },
    { name: 'lr-change' },
  ],
  slots: [
    { name: '', description: 'Default content.' },
    { name: 'header', description: 'Header content.' },
  ],
};

const properties = elementProperties(synthetic);
assert.deepEqual(
  properties.map(({ name }) => name),
  ['datasets', 'labelText', 'resolved'],
  'deprecated, static, private and method members are not JS properties',
);

const datasets = properties[0];
assert.equal(datasets.type, 'readonly ExampleDataset[]');
assert.equal(datasets.default, '[]');
assert.equal(datasets.description, 'Series rendered by the chart.');
assert.ok(!Object.hasOwn(datasets, 'read-only'), 'a writable property carries no read-only flag');

const labelText = properties[1];
assert.match(labelText.description, /^Accessible label\./);
assert.match(labelText.description, /Attribute: `label-text`/);
assert.match(labelText.description, /Reflected to its attribute\./);

assert.equal(properties[2]['read-only'], true);

assert.ok(!properties.some(({ name }) => name === 'autoWidth'));
assert.ok(properties.every((property) => !Object.hasOwn(property, 'deprecated')));
assert.equal(editorSummary('First sentence. Second sentence.'), 'First sentence.');
assert.equal(editorSummary('x'.repeat(500)).length, 238);
assert.deepEqual(elementEvents(synthetic).map(({ name }) => name), ['lr-cell-click', 'lr-change']);
assert.equal(elementEvents(synthetic)[0].description, editorDescription('Fired on cell activation.', 'lr-example'));
assert.equal(elementEvents(synthetic)[1].description, editorDescription(undefined, 'lr-example'));
assert.equal(elementSlots(synthetic)[0].description, editorDescription('Default content.', 'lr-example'));
const authored = 'See the [configuration guide](https://example.test/configuration).';
assert.equal(editorMemberDescription(authored, 'lr-example'), authored);
assert.equal(editorMemberDescription('  ', 'lr-example'), editorDescription(undefined, 'lr-example'));
assert.deepEqual(elementSlots(synthetic).map(({ name }) => name), ['', 'header']);
assert.deepEqual(elementEvents({ events: [{ name: 'old', deprecated: true }] }), []);
assert.deepEqual(elementSlots({ slots: [{ name: 'old', deprecation: { since: '21.0.0' } }] }), []);

const contributions = webTypesElementContributions(synthetic);
assert.deepEqual(Object.keys(contributions), ['slots', 'js']);
assert.deepEqual(Object.keys(contributions.js), ['properties', 'events']);
assert.equal(contributions.js.properties.length, 3);

assert.deepEqual(
  webTypesElementContributions({ tagName: 'lr-bare' }),
  {},
  'an element with no members, events or slots contributes no empty containers',
);

assert.equal(isEditorProperty({ kind: 'field', name: 'value' }), true);
assert.equal(isEditorProperty({ kind: 'field', name: 'value', privacy: 'protected' }), false);
assert.equal(isEditorProperty({ kind: 'field', name: 'value', static: true }), false);
assert.equal(isEditorProperty({ kind: 'method', name: 'focus' }), false);

// --- completeness against the shipped manifest ---------------------------------------------------

const manifest = expandManifestInheritance(
  JSON.parse(readFileSync(join(packageDir, 'custom-elements.json'), 'utf8')),
);
const declarations = [];
for (const module of manifest.modules ?? []) {
  for (const declaration of module.declarations ?? []) {
    if (declaration.kind === 'class' && declaration.customElement === true && declaration.tagName) {
      declarations.push(declaration);
    }
  }
}
assert.ok(declarations.length > 250, 'the manifest still describes the full component inventory');

const webTypes = JSON.parse(readFileSync(join(packageDir, 'web-types.json'), 'utf8'));
const htmlData = JSON.parse(readFileSync(join(packageDir, 'vscode-html-data.json'), 'utf8'));
const jetBrainsModel = webTypes.contributions.html.elements.find(({ name }) => name === 'lr-model-select');
const vsCodeModel = htmlData.tags.find(({ name }) => name === 'lr-model-select');
const modelSelect = declarations.find(({ tagName }) => tagName === 'lr-model-select');
const attribute = modelSelect.attributes.find(({ name }) => name === 'allow-custom');
const jetBrainsAttribute = jetBrainsModel.attributes.find(({ name }) => name === attribute.name);
const vsCodeAttribute = vsCodeModel.attributes.find(({ name }) => name === attribute.name);
const link = editorDescription(undefined, modelSelect.tagName);
assert.ok(jetBrainsModel.description.includes(link), 'the JetBrains tag retains its documentation link');
assert.ok(vsCodeModel.description.value.includes(link), 'the VS Code tag retains its documentation link');
assert.ok(jetBrainsAttribute.description.startsWith(editorSummary(attribute.description)));
assert.ok(!jetBrainsAttribute.description.includes(link), 'documented JetBrains attributes omit the repeated tag link');
assert.ok(vsCodeAttribute.description.value.startsWith(editorSummary(attribute.description)));
assert.ok(!vsCodeAttribute.description.value.includes(link), 'documented VS Code attributes omit the repeated tag link');


let projectedProperties = 0;
let projectedEvents = 0;
let projectedSlots = 0;
let tagsWithProperties = 0;
let tagsWithEvents = 0;
let tagsWithSlots = 0;

for (const declaration of declarations) {
  const projection = webTypesElementContributions(declaration);
  const expectedProperties = (declaration.members ?? [])
    .filter((member) => member.kind === 'field' && !member.static && isCurrentEditorEntry(member) &&
      (member.privacy === undefined || member.privacy === 'public'))
    .map(({ name }) => name);
  const expectedEvents = (declaration.events ?? []).filter(isCurrentEditorEntry).map(({ name }) => name);
  const expectedSlots = (declaration.slots ?? []).filter(isCurrentEditorEntry).map(({ name }) => name);

  assert.deepEqual(
    projection.js?.properties?.map(({ name }) => name) ?? [],
    expectedProperties,
    `${declaration.tagName} projects every public instance field to js/properties`,
  );
  assert.deepEqual(
    projection.js?.events?.map(({ name }) => name) ?? [],
    expectedEvents,
    `${declaration.tagName} projects every declared event to js/events`,
  );
  assert.deepEqual(
    projection.slots?.map(({ name }) => name) ?? [],
    expectedSlots,
    `${declaration.tagName} projects every declared slot`,
  );

  for (const property of projection.js?.properties ?? []) {
    assert.equal(
      typeof property.type,
      'string',
      `${declaration.tagName}.${property.name} carries its manifest type text`,
    );
  }
  for (const member of declaration.members ?? []) {
    if (!isEditorProperty(member) || !member.description) continue;
    const property = projection.js.properties.find(({ name }) => name === member.name);
    assert.ok(
      property.description?.includes(editorSummary(member.description)),
      `${declaration.tagName}.${member.name} carries its manifest description`,
    );
  }
  for (const event of (declaration.events ?? []).filter(isCurrentEditorEntry)) {
    const projected = projection.js.events.find(({ name }) => name === event.name);
    assert.equal(projected.description, editorDescription(event.description, declaration.tagName));
    if (event.type?.text) assert.equal(projected.type, event.type.text);
  }
  for (const slot of (declaration.slots ?? []).filter(isCurrentEditorEntry)) {
    const projected = projection.slots.find(({ name }) => name === slot.name);
    assert.equal(projected.description, editorDescription(slot.description, declaration.tagName));
  }

  projectedProperties += projection.js?.properties?.length ?? 0;
  projectedEvents += projection.js?.events?.length ?? 0;
  projectedSlots += projection.slots?.length ?? 0;
  if (projection.js?.properties?.length) tagsWithProperties += 1;
  if (projection.js?.events?.length) tagsWithEvents += 1;
  if (projection.slots?.length) tagsWithSlots += 1;
}

assert.ok(projectedProperties > 2500, `expected the full field inventory, got ${projectedProperties}`);
assert.ok(projectedEvents > 1000, `expected the full event inventory, got ${projectedEvents}`);
assert.ok(projectedSlots > 400, `expected the full slot inventory, got ${projectedSlots}`);
assert.equal(tagsWithProperties, declarations.length, 'every element contributes JS properties');
assert.ok(tagsWithEvents > 200, `expected most elements to contribute events, got ${tagsWithEvents}`);
assert.ok(tagsWithSlots > 150, `expected most elements to contribute slots, got ${tagsWithSlots}`);

// The attribute-less fields are the ones the projection exists for: `lr-chart.datasets` and friends
// are the primary API of their components and have no attribute contribution to fall back on.
const attributeless = declarations.flatMap((declaration) =>
  (declaration.members ?? [])
    .filter((member) => isEditorProperty(member) && !member.attribute)
    .map((member) => `${declaration.tagName}.${member.name}`));
assert.ok(
  attributeless.length > 800,
  `expected the attribute-less field inventory, got ${attributeless.length}`,
);
for (const expected of ['lr-chart.datasets', 'lr-chart.labels', 'lr-heatmap.legendStops']) {
  assert.ok(attributeless.includes(expected), `${expected} is projected as a JS property`);
}

// --- closed-union resolution for re-exported and `as const` tuple aliases ------------------------

const typeRegistry = readTypeAliases(join(packageDir, 'src'));
assert.deepEqual(
  htmlDataValues('MarkdownStreamingRenderMode', typeRegistry),
  [{ name: 'plain' }, { name: 'progressive' }],
);
assert.deepEqual(
  webTypesValue('MarkdownStreamingRenderMode', typeRegistry),
  { type: ["'plain'", "'progressive'"] },
);
assert.deepEqual(
  htmlDataValues('BarcodeFormat', typeRegistry),
  ['code128', 'ean13', 'ean8', 'upca', 'code39', 'itf14', 'codabar'].map((name) => ({ name })),
);
assert.deepEqual(
  htmlDataValues('LyraDurationUnit', typeRegistry),
  ['day', 'hour', 'minute', 'second'].map((name) => ({ name })),
);
assert.deepEqual(
  htmlDataValues('LyraSiPrefix', typeRegistry),
  ['', 'k', 'M', 'G', 'T'].map((name) => ({ name })),
);

const tupleFixtureDir = mkdtempSync(join(tmpdir(), 'lyra-editor-tuple-'));
try {
  writeFileSync(join(tupleFixtureDir, 'a.ts'), "const LOCAL = ['alpha', 'beta'] as const;\nexport type LocalA = (typeof LOCAL)[number];\nexport const SHARED = ['one', 'two'] as const;\nexport const CONFLICT = ['x'] as const;\n");
  writeFileSync(join(tupleFixtureDir, 'b.ts'), "const LOCAL = ['gamma'] as const;\nexport type LocalB = typeof LOCAL[number];\nexport type CrossFile = (typeof SHARED)[number];\nexport const CONFLICT = ['y'] as const;\nexport type AmbiguousExport = (typeof CONFLICT)[number];\n");
  const syntheticRegistry = readTypeAliases(tupleFixtureDir);
  assert.deepEqual(htmlDataValues('LocalA', syntheticRegistry), [{ name: 'alpha' }, { name: 'beta' }]);
  assert.deepEqual(htmlDataValues('LocalB', syntheticRegistry), [{ name: 'gamma' }]);
  assert.deepEqual(htmlDataValues('CrossFile', syntheticRegistry), [{ name: 'one' }, { name: 'two' }]);
  // File-local substitution wins inside b.ts; cross-file lookup of ambiguous export stays opaque.
  assert.equal(htmlDataValues('(typeof CONFLICT)[number]', syntheticRegistry), undefined);
} finally {
  rmSync(tupleFixtureDir, { recursive: true, force: true });
}

console.log(
  `web-types projection tests passed: ${projectedProperties} properties, ${projectedEvents} events, ` +
    `${projectedSlots} slots across ${declarations.length} tags.`,
);
