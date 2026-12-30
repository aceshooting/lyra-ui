import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import fs, { mkdirSync, mkdtempSync, readdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { syncBuiltinESMExports } from 'node:module';
import { tmpdir } from 'node:os';
import { dirname, join } from 'node:path';
import { test } from 'node:test';
import { fileURLToPath } from 'node:url';
import { stageScripts } from '../../../scripts/lib/coverage/staged-script.mjs';
import { IDE_DATA_FILES, omitPrivateModules, omitSharedAttributeDescriptions, shareMaturityNotes, syncIdeData } from './sync.mjs';

const packageDir = dirname(dirname(fileURLToPath(import.meta.url)));

function fixture(webTypesVersion) {
  const root = mkdtempSync(join(tmpdir(), 'lyra-ide-'));
  const from = join(root, 'ui');
  const to = join(root, 'ide');
  mkdirSync(from);
  mkdirSync(to);
  writeFileSync(join(to, 'package.json'), JSON.stringify({ version: '27.0.0' }));
  writeFileSync(join(from, 'package.json'), JSON.stringify({ exports: { '.': './dist/ui.js' } }));
  for (const file of IDE_DATA_FILES) writeFileSync(join(from, file), JSON.stringify({ file, version: webTypesVersion, modules: [{ path: 'src/ui.ts' }], tags: [], properties: [] }));
  for (const name of ['lyra-docs', 'lyra-gen', 'lyra-live']) {
    mkdirSync(join(root, name));
    writeFileSync(join(root, name, 'custom-elements.json'), JSON.stringify({ modules: [{ path: `src/${name}.ts` }] }));
  }
  return { root, from, to };
}

test('copies every data file when web-types matches the package version', () => {
  const { root, from, to } = fixture('27.0.0');
  try {
    assert.equal(syncIdeData({ from, to }), IDE_DATA_FILES.length);
    for (const file of IDE_DATA_FILES.filter((name) => name !== 'custom-elements.json')) {
      assert.equal(readFileSync(join(to, file), 'utf8'), readFileSync(join(from, file), 'utf8'));
    }
    const manifest = JSON.parse(readFileSync(join(to, 'custom-elements.json'), 'utf8'));
    assert.deepEqual(manifest.modules.map((module) => module.path),
      ['src/ui.ts', 'lyra-docs/src/lyra-docs.ts', 'lyra-gen/src/lyra-gen.ts', 'lyra-live/src/lyra-live.ts'], 'companion elements join the manifest');
  } finally {
    rmSync(root, { recursive: true, force: true });
  }
});

test('copies the same bytes it validated when editor data is regenerated during sync', (context) => {
  const { root, from, to } = fixture('27.0.0');
  const source = join(from, 'web-types.json');
  const validated = '{ "version": "27.0.0" }\r\n';
  const read = readFileSync;
  writeFileSync(source, validated);
  const mock = context.mock.method(fs, 'readFileSync', (file, options) => {
    const bytes = read(file, options);
    if (file === source) writeFileSync(source, '{ "version": "26.0.0" }');
    return bytes;
  });
  syncBuiltinESMExports();
  try {
    syncIdeData({ from, to });
    assert.equal(read(join(to, 'web-types.json'), 'utf8'), validated);
  } finally {
    mock.mock.restore();
    syncBuiltinESMExports();
    rmSync(root, { recursive: true, force: true });
  }
});

test('a rename that fails midway names the files already replaced', () => {
  const { root, from, to } = fixture('27.0.0');
  try {
    mkdirSync(join(to, 'vscode-html-data.json'));
    writeFileSync(join(to, 'vscode-html-data.json', 'keep'), '');
    assert.throws(() => syncIdeData({ from, to }), /Could not replace vscode-html-data\.json; already replaced: custom-elements\.json, web-types\.json\./u);
    assert.deepEqual(readdirSync(to).filter((name) => name.endsWith('.tmp')), [], 'staged files are cleaned up');
  } finally {
    rmSync(root, { recursive: true, force: true });
  }
});

test('companion references to their own modules carry the package directory', () => {
  const { root, from, to } = fixture('27.0.0');
  try {
    const lyraElement = { name: 'LyraElement', package: '@aceshooting/lyra-ui' };
    writeFileSync(join(root, 'lyra-docs', 'custom-elements.json'), JSON.stringify({ modules: [
      {
        path: 'src/editor.ts',
        declarations: [{ kind: 'class', name: 'Editor', superclass: { name: 'Base', module: 'src/base.ts' }, mixins: [lyraElement] }],
        exports: [
          { kind: 'js', name: 'Editor', declaration: { name: 'Editor', module: 'src/editor.ts' } },
          { kind: 'custom-element-definition', name: 'lr-editor', declaration: { name: 'Editor', module: '/src/editor.ts' } },
          { kind: 'js', name: 'Other', declaration: { name: 'Other', module: 'src/elsewhere.ts' } },
        ],
      },
      { path: 'src/base.ts', declarations: [{ kind: 'class', name: 'Base' }] },
    ] }));
    syncIdeData({ from, to });
    const manifest = JSON.parse(readFileSync(join(to, 'custom-elements.json'), 'utf8'));
    const editor = manifest.modules.find((module) => module.path === 'lyra-docs/src/editor.ts');
    assert.deepEqual(editor.exports.map((entry) => entry.declaration.module),
      ['lyra-docs/src/editor.ts', 'lyra-docs/src/editor.ts', 'src/elsewhere.ts']);
    assert.equal(editor.declarations[0].superclass.module, 'lyra-docs/src/base.ts');
    assert.deepEqual(editor.declarations[0].mixins, [lyraElement], 'package references stay as written');
  } finally {
    rmSync(root, { recursive: true, force: true });
  }
});

test('writes nothing when a companion manifest is malformed', () => {
  const { root, from, to } = fixture('27.0.0');
  try {
    writeFileSync(join(root, 'lyra-gen', 'custom-elements.json'), '{"modules": [');
    assert.throws(() => syncIdeData({ from, to }), /lyra-gen[\\/]custom-elements\.json is not valid JSON/u);
    for (const file of IDE_DATA_FILES) assert.throws(() => readFileSync(join(to, file)), { code: 'ENOENT' });
  } finally {
    rmSync(root, { recursive: true, force: true });
  }
});

test('refuses stale editor data and missing files', () => {
  const { root, from, to } = fixture('26.0.0');
  try {
    assert.throws(() => syncIdeData({ from, to }), /describes lyra-ui 26\.0\.0/u);
    rmSync(join(from, 'vscode-css-data.json'));
    assert.throws(() => syncIdeData({ from, to }), /vscode-css-data\.json is missing/u);
  } finally {
    rmSync(root, { recursive: true, force: true });
  }
});

test('refuses a missing companion manifest', () => {
  const { root, from, to } = fixture('27.0.0');
  try {
    rmSync(join(root, 'lyra-gen', 'custom-elements.json'));
    assert.throws(() => syncIdeData({ from, to }), /lyra-gen[\\/]custom-elements\.json is missing/u);
  } finally {
    rmSync(root, { recursive: true, force: true });
  }
});

test('names exactly the four editor data files and cannot be edited', () => {
  assert.deepEqual([...IDE_DATA_FILES],
    ['custom-elements.json', 'web-types.json', 'vscode-html-data.json', 'vscode-css-data.json']);
  assert.throws(() => IDE_DATA_FILES.push('stray.json'), TypeError);
});

test('refuses before copying anything when one source file is missing', () => {
  const { root, from, to } = fixture('27.0.0');
  try {
    // A refusal happens before any copy: the destination stays empty when one source file is absent.
    rmSync(join(from, 'web-types.json'));
    assert.throws(() => syncIdeData({ from, to }), /web-types\.json is missing/u);
    for (const file of IDE_DATA_FILES) assert.throws(() => readFileSync(join(to, file)), { code: 'ENOENT' });
  } finally {
    rmSync(root, { recursive: true, force: true });
  }
});

/** The sync script staged inside `packages/lyra-ide`, beside a sibling `packages/lyra-ui`. */
function stagedRepository(context, { uiVersion }) {
  const root = mkdtempSync(join(tmpdir(), 'lyra-ide-cli-'));
  context.after(() => rmSync(root, { recursive: true, force: true }));
  const ide = join(root, 'packages', 'lyra-ide');
  const ui = join(root, 'packages', 'lyra-ui');
  mkdirSync(ui, { recursive: true });
  const [script] = stageScripts({ from: packageDir, to: ide, files: ['scripts/sync.mjs'] });
  stageScripts({ from: join(packageDir, '..', 'lyra-ui'), to: ui, files: ['scripts/is-main-module.mjs', 'scripts/companion-manifests.mjs'] });
  writeFileSync(join(ide, 'package.json'), JSON.stringify({ version: '27.0.0' }));
  writeFileSync(join(ui, 'package.json'), JSON.stringify({ exports: {} }));
  for (const file of IDE_DATA_FILES) writeFileSync(join(ui, file), JSON.stringify({ file, version: uiVersion, modules: [], tags: [], properties: [] }));
  for (const name of ['lyra-docs', 'lyra-gen', 'lyra-live']) {
    mkdirSync(join(root, 'packages', name), { recursive: true });
    writeFileSync(join(root, 'packages', name, 'custom-elements.json'), JSON.stringify({ modules: [] }));
  }
  return { ide, ui, script };
}

test('the CLI copies editor data from the sibling lyra-ui using its default package paths', context => {
  const { ide, ui, script } = stagedRepository(context, { uiVersion: '27.0.0' });
  const result = spawnSync(process.execPath, [script], { encoding: 'utf8' });
  assert.equal(result.status, 0, result.stderr);
  assert.equal(result.stdout, `Editor data copied from lyra-ui: ${IDE_DATA_FILES.length} files.\n`);
  for (const file of IDE_DATA_FILES.filter((name) => name !== 'custom-elements.json')) {
    assert.equal(readFileSync(join(ide, file), 'utf8'), readFileSync(join(ui, file), 'utf8'));
  }
  assert.deepEqual(JSON.parse(readFileSync(join(ide, 'custom-elements.json'), 'utf8')).modules, []);
});

test('the CLI exits non-zero with the reason when the editor data is stale', context => {
  const { ide, script } = stagedRepository(context, { uiVersion: '26.0.0' });
  const result = spawnSync(process.execPath, [script], { encoding: 'utf8' });
  assert.notEqual(result.status, 0);
  assert.equal(result.stdout, '');
  assert.match(result.stderr, /web-types\.json describes lyra-ui 26\.0\.0, but this package is 27\.0\.0/u);
  for (const file of IDE_DATA_FILES) assert.throws(() => readFileSync(join(ide, file)), { code: 'ENOENT' });
});

test('ships an attribute description once when it repeats its backing field', () => {
  const shared = 'Visual treatment applied to the group and its direct items.';
  const manifest = omitSharedAttributeDescriptions({
    modules: [{ declarations: [{
      members: [{ name: 'appearance', description: shared }, { name: 'mode', description: 'Mode.' }, { name: 'size', description: shared }],
      attributes: [
        { name: 'appearance', fieldName: 'appearance', description: shared },
        { name: 'mode', fieldName: 'mode', description: 'Mode.' },
        { name: 'sz', fieldName: 'size', description: `${shared} Differs.` },
        { name: 'orphan', fieldName: 'missing', description: shared },
      ],
    }] }],
  });
  const [appearance, mode, size, orphan] = manifest.modules[0].declarations[0].attributes;
  assert.equal(appearance.description, undefined, 'identical to the field: resolved through fieldName');
  assert.equal(mode.description, 'Mode.', 'short text stays');
  assert.equal(size.description, `${shared} Differs.`, 'different text stays');
  assert.equal(orphan.description, shared, 'no backing member: stays');
});

test('resolves an attribute through its instance field, never a static member of the same name', () => {
  const shared = 'Visual treatment applied to the group and its direct items.';
  const manifest = omitSharedAttributeDescriptions({
    modules: [{ declarations: [{
      members: [
        { kind: 'field', name: 'appearance', description: 'The field.' },
        { kind: 'field', name: 'appearance', static: true, description: shared },
        { kind: 'method', name: 'size', description: shared },
      ],
      attributes: [
        { name: 'appearance', fieldName: 'appearance', description: shared },
        { name: 'size', fieldName: 'size', description: shared },
      ],
    }] }],
  });
  assert.deepEqual(manifest.modules[0].declarations[0].attributes.map((attribute) => attribute.description), [shared, shared]);
});

test('stores the maturity notes of a profile once', () => {
  const notes = { rationale: 'Published before.', graduationCriteria: 'Already stable.' };
  const declaration = (tagName, maturity) => ({ tagName, maturity });
  const manifest = shareMaturityNotes({ modules: [{ declarations: [
    declaration('lr-a', { status: 'stable', profile: 'published', since: '1.0.0', ...notes }),
    declaration('lr-b', { status: 'stable', profile: 'published', ...notes }),
    declaration('lr-c', { status: 'experimental', profile: 'mixed', ...notes }),
    declaration('lr-d', { status: 'experimental', profile: 'mixed', ...notes, rationale: 'Another reason.' }),
    declaration('lr-e', { status: 'stable', ...notes }),
    { name: 'helper' },
  ] }, { path: 'src/empty.ts' }] });
  assert.deepEqual(manifest.maturityProfiles, { published: notes });
  assert.deepEqual(manifest.modules[0].declarations.map(({ maturity }) => maturity), [
    { status: 'stable', profile: 'published', since: '1.0.0' },
    { status: 'stable', profile: 'published' },
    { status: 'experimental', profile: 'mixed', ...notes },
    { status: 'experimental', profile: 'mixed', ...notes, rationale: 'Another reason.' },
    { status: 'stable', ...notes },
    undefined,
  ], 'notes that differ inside a profile, or have no profile, stay on the element');
});

test('the published manifest keeps every tag with its whole API and every maturity note', (context) => {
  const to = mkdtempSync(join(tmpdir(), 'lyra-ide-real-'));
  context.after(() => rmSync(to, { recursive: true, force: true }));
  const packages = dirname(packageDir);
  const read = (file) => JSON.parse(readFileSync(file, 'utf8'));
  writeFileSync(join(to, 'package.json'), readFileSync(join(packageDir, 'package.json')));
  syncIdeData({ from: join(packages, 'lyra-ui'), to });
  const elements = (manifest) => new Map(manifest.modules.flatMap((module) => module.declarations ?? [])
    .filter((entry) => entry.tagName).map((entry) => [entry.tagName, entry]));
  const published = read(join(to, 'custom-elements.json'));
  const actual = elements(published);
  const sources = ['lyra-ui', 'lyra-docs', 'lyra-gen', 'lyra-live']
    .flatMap((name) => [...elements(read(join(packages, name, 'custom-elements.json')))]);
  assert.ok(sources.length > 300);
  assert.deepEqual([...actual.keys()].sort(), sources.map(([tag]) => tag).sort());
  for (const [tag, source] of sources) {
    const element = actual.get(tag);
    const fields = new Map((element.members ?? []).filter((member) => (member.kind ?? 'field') === 'field' && !member.static)
      .map((member) => [member.name, member]));
    const attributes = element.attributes?.map((attribute) =>
      ({ ...attribute, description: attribute.description ?? fields.get(attribute.fieldName)?.description }));
    assert.deepEqual(attributes, source.attributes?.map((attribute) => ({ ...attribute, description: attribute.description })), `${tag}: attributes`);
    for (const kind of ['members', 'events', 'slots', 'cssParts', 'cssProperties', 'cssStates', 'deprecations', 'description', 'deprecated']) {
      assert.deepEqual(element[kind], source[kind], `${tag}: ${kind}`);
    }
    const maturity = element.maturity && { ...published.maturityProfiles[element.maturity.profile], ...element.maturity };
    assert.deepEqual(maturity, source.maturity, `${tag}: maturity`);
  }
});

test('resolves the relative specifiers real companion manifests carry', () => {
  const { root, from, to } = fixture('27.0.0');
  try {
    for (const [name, entry, target] of [['lyra-docs', 'src/docx/editor.ts', './docx-editor.class'], ['lyra-gen', 'src/gen-view.ts', './gen-view.class']]) {
      writeFileSync(join(root, name, 'custom-elements.json'), JSON.stringify({ modules: [
        { path: `/${entry}`, exports: [{ kind: 'js', name: '*', declaration: { name: '*', module: `${target}.js` } }] },
        { path: join(dirname(entry), `${target}.ts`).replaceAll('\\', '/') },
      ] }));
    }
    syncIdeData({ from, to });
    const { modules } = JSON.parse(readFileSync(join(to, 'custom-elements.json'), 'utf8'));
    const paths = new Set(modules.map((module) => module.path));
    const references = modules.flatMap((module) => (module.exports ?? []).map((entry) => entry.declaration.module));
    assert.deepEqual(references, ['lyra-docs/src/docx/docx-editor.class.ts', 'lyra-gen/src/gen-view.class.ts']);
    assert.ok(references.every((reference) => paths.has(reference)), 'every reference names a listed module');
  } finally {
    rmSync(root, { recursive: true, force: true });
  }
});

for (const [file, text, expected] of [
  ['vscode-html-data.json', '{"tags": [', /vscode-html-data\.json is not valid JSON/u],
  ['vscode-css-data.json', '', /vscode-css-data\.json is not valid JSON/u],
  ['vscode-html-data.json', '{}', /vscode-html-data\.json must hold a "tags" array/u],
  ['vscode-css-data.json', '[]', /vscode-css-data\.json must hold a JSON object/u],
  ['custom-elements.json', '{}', /custom-elements\.json must hold a "modules" array/u],
]) {
  test(`keeps the previous data when ${file} is ${text || 'empty'}`, () => {
    const { root, from, to } = fixture('27.0.0');
    try {
      syncIdeData({ from, to });
      const before = IDE_DATA_FILES.map((name) => readFileSync(join(to, name), 'utf8'));
      writeFileSync(join(from, 'web-types.json'), JSON.stringify({ version: '27.0.0', changed: true }));
      writeFileSync(join(from, file), text);
      assert.throws(() => syncIdeData({ from, to }), expected);
      assert.deepEqual(IDE_DATA_FILES.map((name) => readFileSync(join(to, name), 'utf8')), before);
    } finally {
      rmSync(root, { recursive: true, force: true });
    }
  });
}

test('a failed write leaves no partial file and no temporary file', () => {
  const { root, from, to } = fixture('27.0.0');
  try {
    // The last staged file cannot be written, so nothing is renamed into place.
    mkdirSync(join(to, `.vscode-css-data.json.${process.pid}.tmp`));
    assert.throws(() => syncIdeData({ from, to }), { code: 'EISDIR' });
    assert.deepEqual(readdirSync(to).filter((name) => !name.endsWith('.tmp')), ['package.json']);
    assert.equal(readdirSync(to).some((name) => name.startsWith('.web-types')), false);
  } finally {
    rmSync(root, { recursive: true, force: true });
  }
});

test('drops only the helper modules a consumer cannot reach', () => {
  const helper = (name) => ({ path: `src/${name}.ts`, declarations: [{ kind: 'function', name }], exports: [] });
  const reexport = (path, module) => ({ path, exports: [{ kind: 'js', name: '*', declaration: { name: '*', module } }] });
  const { modules } = omitPrivateModules({ modules: [
    helper('private'),
    helper('public'),
    helper('referenced'),
    reexport('src/chain.ts', '/src/referenced.js'),
    reexport('src/entry.ts', 'src/chain.js'),
    { path: 'src/element.class.ts', declarations: [{ kind: 'class', name: 'LyraElement' }] },
  ] }, { '.': { types: './dist/entry.d.ts', default: './dist/entry.js' }, './public.js': './dist/public.js' });
  assert.deepEqual(modules.map((module) => module.path),
    ['src/public.ts', 'src/referenced.ts', 'src/chain.ts', 'src/entry.ts', 'src/element.class.ts']);
});

function classModule(path, ...names) {
  return {
    path,
    declarations: names.map((name) => ({ kind: 'class', name, description: `Documentation for ${name}.` })),
    exports: names.map((name) => ({ kind: 'js', name, declaration: { name, module: path } })),
  };
}

test('a local class export is private unless reachable through a package entry or an element', () => {
  const helper = classModule('src/controller.ts', 'Controller');
  const direct = classModule('src/api.ts', 'Controller');
  const element = classModule('src/widget.ts', 'Widget');
  Object.assign(element.declarations[0], { tagName: 'lr-widget', customElement: true, events: [{ name: 'lr-change' }] });
  const registration = {
    path: 'src/define.ts',
    exports: [{ kind: 'custom-element-definition', name: 'lr-box', declaration: { name: 'Box', module: './box.js' } }],
  };
  const box = classModule('src/box.ts', 'Box');
  const manifest = { schemaVersion: '1.0.0', modules: [helper, direct, element, registration, box] };
  const expected = structuredClone({ ...manifest, modules: [direct, element, registration, box] });
  assert.deepEqual(omitPrivateModules(manifest, { './api': { types: './dist/api.d.ts' } }), expected);
});

test('named re-exports retain their declarations through aliases and cycles, without exposing adjacent helpers', () => {
  const entry = {
    path: 'src/api.ts',
    exports: [{ kind: 'js', name: 'Public', declaration: { name: 'Alias', module: './lib/index.js' } }],
  };
  const barrel = {
    path: 'src/lib/index.ts',
    exports: [{ kind: 'js', name: 'Alias', declaration: { name: 'Original', module: '../model.js' } }],
  };
  const model = classModule('src/model.ts', 'Original', 'Internal');
  model.declarations[0].superclass = { name: 'Base', module: '/src/base.js' };
  const base = classModule('src/base.ts', 'Base');
  base.declarations[0].members = [{ name: 'value', type: { text: 'Original', references: [{ name: 'Alias', module: './lib/index.js' }] } }];
  const manifest = { modules: [entry, barrel, model, base] };
  const expected = structuredClone(manifest);
  expected.modules[2].declarations.pop();
  expected.modules[2].exports.pop();
  assert.deepEqual(omitPrivateModules(manifest, { '.': './dist/api.js' }), expected);
  assert.equal(model.declarations.length, 2, 'the source manifest stays intact');
});

test('inheritance, mixins and type references keep local declarations and ignore external packages', () => {
  const widget = classModule('src/widget.ts', 'Widget');
  const helpers = classModule('src/mixins.ts', 'Mixin', 'Parent', 'Detail', 'Hidden');
  Object.assign(widget.declarations[0], {
    tagName: 'lr-widget',
    mixins: [{ name: 'Mixin', module: './mixins.js' }, { name: 'Hidden', package: 'external', module: 'src/mixins.ts' }],
    members: [{
      name: 'value', inheritedFrom: { name: 'Parent', module: 'src/mixins.ts' },
      type: { text: 'Detail', references: [{ name: 'Detail', module: './mixins.js' }] },
    }],
  });
  const { modules } = omitPrivateModules({ modules: [widget, helpers] }, {});
  assert.deepEqual(modules, [widget, classModule('src/mixins.ts', 'Mixin', 'Parent', 'Detail')]);
});

test('references without a module resolve inside their own file and retain only local names', () => {
  const entry = {
    path: 'src/ui.ts',
    exports: [{ kind: 'js', name: 'Widget', declaration: { name: 'Alias', module: './src/widget.js' } }],
  };
  const widget = classModule('src/widget.ts', 'Widget', 'Parent', 'Mixin', 'Detail', 'Hidden');
  widget.exports = [{ kind: 'js', name: 'Alias', declaration: { name: 'Widget' } }];
  Object.assign(widget.declarations[0], {
    superclass: { name: 'Parent' }, mixins: [{ name: 'Mixin' }],
    members: [{ name: 'Hidden', type: { text: 'Detail', references: [{ name: 'Detail' }] } }],
  });
  const { modules } = omitPrivateModules({ modules: [entry, widget] }, { '.': './dist/ui.js' });
  assert.deepEqual(modules, [entry, { ...widget, declarations: widget.declarations.slice(0, -1) }]);
});

test('a private copy of a public registration cannot shadow the public import path', () => {
  const widget = classModule('src/widget.ts', 'Widget');
  const entry = {
    path: 'src/define.ts',
    exports: [{ kind: 'custom-element-definition', name: 'lr-widget', declaration: { name: 'Widget', module: 'src/widget.ts' } }],
  };
  const internal = { ...structuredClone(entry), path: 'src/internal/define.ts' };
  const { modules } = omitPrivateModules({ modules: [internal, widget, entry] }, { './define': './dist/define.js' });
  assert.deepEqual(modules, [widget, entry]);
});
