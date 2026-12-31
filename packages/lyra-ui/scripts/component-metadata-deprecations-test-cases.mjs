import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import test from 'node:test';
import { parseSync } from 'oxc-parser';
import {
  applyComponentMetadataToManifest,
  formatDeprecationSubject,
  parseVersion,
  stampUnreleasedDeprecations,
  UNRELEASED_VERSION,
  validateComponentMetadata,
} from './component-metadata.mjs';
import { hasPendingMajorChangeset, nextWriteMetadata } from './generate-component-metadata.mjs';
import * as metadataContracts from './component-metadata.mjs';
import { componentMetadataPresentation } from '../../../.storybook/component-metadata.js';
import {
  autoWidthRecord,
  currentMajor,
  deprecationFixture,
  fixture,
  packageDir,
  putDeprecation,
  recordKey,
  validateEdited,
} from './component-metadata-test-fixtures.mjs';

test('export inspection distinguishes genuine absence from invalid current source and policy', () => {
  const source = `
/** @deprecated Use Current instead. */
export type Old = string;
export type Current = string;
export const live = 'lr-current-event';
// lr-comment-event and data-lr-comment are only prose.
export const attribute = 'data-lr-current';
`;
  const packageJson = { exports: {
    './old.js': './dist/old.js', './missing.js': './dist/missing.js',
    './broken.js': './dist/broken.js', './style.css': './dist/style.css',
    './patterns/*': './dist/*.js', './patterns/blocked': null,
    './invalid-target.js': 42, './unknown-conditions.js': { browser: './dist/old.js' },
    './array-target.js': ['./dist/old.js'], './node-target.js': { node: './dist/old.js' },
    './blocked-import.js': { import: null, default: './dist/old.js' },
    './default.js': { default: './dist/old.js' },
  } };
  const readSource = file => ({ 'src/old.ts': source, 'src/broken.ts': 'export const = ;', 'src/style.css': ':root {}' })[file] ?? null;
  const context = { packageJson, readSource, exportDeprecations: [{ kind: 'entry-point', name: './old.js' }] };
  const inspect = entry => metadataContracts.inspectExportContract(entry, context);
  assert.deepEqual(inspect({ kind: 'type', module: './old.js', name: 'Old' }), {
    status: 'present', sourcePath: 'src/old.ts', isType: true, deprecated: true, findings: [],
  });
  assert.equal(inspect({ kind: 'type', module: './old.js', name: 'Current' }).deprecated, false);
  assert.equal(inspect({ kind: 'constant', module: './old.js', name: 'live' }).isType, false);
  assert.equal(inspect({ kind: 'entry-point', name: './old.js' }).deprecated, true);
  assert.equal(inspect({ kind: 'stylesheet', name: './style.css' }).status, 'present');
  assert.equal(inspect({ kind: 'type', module: './old.js', name: 'Gone' }).status, 'absent');
  assert.equal(inspect({ kind: 'entry-point', name: './gone.js' }).status, 'absent');
  assert.equal(inspect({ kind: 'entry-point', name: './patterns/old' }).status, 'present');
  assert.equal(inspect({ kind: 'entry-point', name: './patterns/blocked' }).status, 'absent');
  assert.equal(inspect({ kind: 'entry-point', name: './blocked-import.js' }).status, 'absent');
  assert.equal(inspect({ kind: 'entry-point', name: './default.js' }).status, 'present');
  for (const name of ['./missing.js', './broken.js', '../old.js', './patterns/*', './invalid-target.js', './unknown-conditions.js', './array-target.js', './node-target.js']) {
    const result = inspect({ kind: 'entry-point', name });
    assert.equal(result.status, 'invalid', name);
    assert.ok(result.findings.length > 0, name);
  }
  for (const [kind, name, status] of [
    ['window-event', 'lr-current-event', 'present'], ['window-event', 'lr-comment-event', 'absent'],
    ['root-attribute', 'data-lr-current', 'present'], ['root-attribute', 'data-lr-comment', 'absent'],
  ]) assert.equal(inspect({ kind, module: './old.js', name }).status, status);
  assert.equal(inspect({ kind: 'window-event', module: './old.js', name: 'invalid' }).status, 'invalid');
});

/**
 * The deprecation checks below need `history.taggedCurrent`, which the checked-in fixture carries
 * for every commit between a release tag and the next version bump. A release-preparation run
 * nulls it transiently, so pin a synthetic snapshot instead of depending on that timing.
 * Tagging the current version publishes its new components.
 */
function withTaggedCurrent(metadata) {
  if (metadata.history.taggedCurrent) return metadata;
  metadata.history.taggedCurrent = {
    tag: `lyra-ui@${metadata.history.current.version}`,
    version: metadata.history.current.version,
    sourceCommit: '5'.repeat(40),
    manifestPresent: true,
    manifestBlob: '6'.repeat(40),
    manifestSha256: '7'.repeat(64),
    tags: [...metadata.history.current.tags],
  };
  const { assignments } = metadata;
  assignments['published-experimental'] = [
    ...assignments['published-experimental'],
    ...assignments['new-component-experimental'],
  ].sort();
  assignments['new-component-experimental'] = [];
  return metadata;
}

test('an unreleased deprecation is valid only while the current release is tagged', () => {
  const state = deprecationFixture();
  const metadata = withTaggedCurrent(structuredClone(state.metadata));
  const icon = autoWidthRecord(metadata);
  icon.since = UNRELEASED_VERSION;
  icon.removalNotBefore = `${currentMajor(state) + 2}.0.0`;
  assert.deepEqual(validateEdited(state, metadata), []);

  // The floor is measured from the current major: the earliest release that can ship the record.
  icon.removalNotBefore = `${currentMajor(state) + 1}.0.0`;
  assert.ok(
    validateEdited(state, metadata).includes(
      'lr-icon:property:autoWidth: removalNotBefore must preserve the API through 1 complete subsequent major release(s)'
    )
  );

  // Without a tagged current release there is no "after the tag" to be unreleased relative to.
  icon.removalNotBefore = `${currentMajor(state) + 2}.0.0`;
  metadata.history.taggedCurrent = null;
  assert.ok(
    validateEdited(state, metadata).includes(
      'lr-icon:property:autoWidth: an unreleased deprecation is only valid while history.taggedCurrent records the current release'
    )
  );
});

test('a version rollover stamps unreleased deprecations with the released version', () => {
  const metadata = {
    deprecations: [
      { tag: 'lr-a', kind: 'part', name: 'x', since: UNRELEASED_VERSION },
      { tag: 'lr-b', kind: 'part', name: 'y', since: '8.0.0' },
    ],
    exportDeprecations: [
      { kind: 'entry-point', name: './a.js', since: UNRELEASED_VERSION },
    ],
  };
  const stamped = stampUnreleasedDeprecations(metadata, '9.9.0');
  assert.deepEqual(stamped.deprecations.map((entry) => entry.since), ['9.9.0', '8.0.0']);
  assert.deepEqual(stamped.exportDeprecations.map((entry) => entry.since), ['9.9.0']);
  assert.equal(metadata.deprecations[0].since, UNRELEASED_VERSION, 'the input is not mutated');
  assert.equal(metadata.exportDeprecations[0].since, UNRELEASED_VERSION, 'the input is not mutated');
  assert.throws(() => stampUnreleasedDeprecations(metadata, UNRELEASED_VERSION), /released version/);
});

test('the metadata write stamps unreleased deprecations only on a version rollover', () => {
  const metadata = {
    deprecations: [{ tag: 'lr-a', kind: 'part', name: 'x', since: UNRELEASED_VERSION }],
    exportDeprecations: [{ kind: 'entry-point', name: './a.js', since: UNRELEASED_VERSION }],
    history: { source: 'git-release-manifests', releases: [], taggedCurrent: { tag: 'lyra-ui@9.8.0' } },
  };
  const history = {
    releases: [{ tag: 'lyra-ui@9.8.0' }],
    taggedCurrent: null,
    current: { version: '9.9.0' },
  };

  const rolled = nextWriteMetadata(metadata, { ...history, rolloverCurrent: true, packageVersion: '9.9.0' });
  assert.equal(rolled.deprecations[0].since, '9.9.0');
  assert.equal(rolled.exportDeprecations[0].since, '9.9.0');
  assert.deepEqual(rolled.history, { source: 'git-release-manifests', ...history });

  const same = nextWriteMetadata(metadata, {
    ...history,
    taggedCurrent: metadata.history.taggedCurrent,
    rolloverCurrent: false,
    packageVersion: '9.8.0',
  });
  assert.equal(same.deprecations[0].since, UNRELEASED_VERSION);
  assert.equal(same.exportDeprecations[0].since, UNRELEASED_VERSION);
});

test('a stamped rollover into a new major fails closed on a removal floor set before it', () => {
  const state = deprecationFixture();
  const metadata = withTaggedCurrent(structuredClone(state.metadata));
  const major = currentMajor(state);
  const icon = autoWidthRecord(metadata);
  icon.since = UNRELEASED_VERSION;
  icon.removalNotBefore = `${major + 2}.0.0`;

  const rollover = (version) => {
    const rolled = stampUnreleasedDeprecations(metadata, version);
    rolled.history = {
      ...rolled.history,
      releases: [...rolled.history.releases, rolled.history.taggedCurrent],
      taggedCurrent: null,
      current: { ...rolled.history.current, version },
    };
    const packageJson = { ...state.packageJson, version };
    return validateComponentMetadata(rolled, { ...state, packageJson }).filter((finding) =>
      finding.startsWith('lr-icon:property:autoWidth:'));
  };

  assert.deepEqual(rollover(`${major}.${parseVersion(state.packageJson.version).minor + 1}.0`), []);
  assert.deepEqual(rollover(`${major + 1}.0.0`), [
    'lr-icon:property:autoWidth: removalNotBefore must preserve the API through 1 complete subsequent major release(s)',
  ]);
});

test('a pending major changeset requires unreleased deprecations to clear currentMajor + 3 before rollover', (t) => {
  const state = deprecationFixture();
  const metadata = withTaggedCurrent(structuredClone(state.metadata));
  const major = currentMajor(state);
  const icon = autoWidthRecord(metadata);
  icon.since = UNRELEASED_VERSION;
  icon.removalNotBefore = `${major + 2}.0.0`;
  assert.deepEqual(validateEdited(state, metadata, { pendingMajorRelease: false }), []);
  assert.ok(
    validateEdited(state, metadata, { pendingMajorRelease: true }).includes(
      'lr-icon:property:autoWidth: removalNotBefore must preserve the API through 1 complete subsequent major release(s)',
    ),
  );
  icon.removalNotBefore = `${major + 3}.0.0`;
  assert.deepEqual(validateEdited(state, metadata, { pendingMajorRelease: true }), []);

  const exportMeta = withTaggedCurrent(structuredClone(state.metadata));
  exportMeta.exportDeprecations = [exportDeprecation(state, { ...LEGACY_ENTRY, removalNotBefore: `${major + 2}.0.0` })];
  const exportPackageJson = { ...state.packageJson, exports: EXPORTS_FIXTURE };
  assert.ok(
    validateEdited(state, exportMeta, {
      packageJson: exportPackageJson,
      readSource: readExportSource,
      pendingMajorRelease: true,
    }).includes(
      'exportDeprecations entry-point ./legacy.js: removalNotBefore must preserve the API through 1 complete subsequent major release(s)',
    ),
  );
  exportMeta.exportDeprecations[0].removalNotBefore = `${major + 3}.0.0`;
  assert.deepEqual(
    validateEdited(state, exportMeta, {
      packageJson: exportPackageJson,
      readSource: readExportSource,
      pendingMajorRelease: true,
    }),
    [],
  );

  const root = fs.mkdtempSync(path.join(os.tmpdir(), 'lyra-pending-major-'));
  t.after(() => fs.rmSync(root, { recursive: true, force: true }));
  assert.equal(hasPendingMajorChangeset(root), false);
  fs.mkdirSync(path.join(root, '.changeset'));
  fs.writeFileSync(path.join(root, '.changeset', 'minor.md'), "---\n'@aceshooting/lyra-ui': minor\n---\n\nMinor.\n");
  assert.equal(hasPendingMajorChangeset(root), false);
  fs.writeFileSync(path.join(root, '.changeset', 'major.md'), "---\n'@aceshooting/lyra-ui': major\n---\n\nMajor.\n");
  assert.equal(hasPendingMajorChangeset(root), true);
});

test('a host inline-size declaration is an accepted host CSS replacement', () => {
  const state = deprecationFixture();
  const metadata = structuredClone(state.metadata);
  const icon = autoWidthRecord(metadata);
  icon.replacement = {
    kind: 'host-css-property',
    name: 'inline-size',
    usage: 'lr-icon { inline-size: var(--lr-size-1-5em); }',
  };
  assert.deepEqual(validateEdited(state, metadata), []);

  icon.replacement.name = 'margin';
  assert.ok(
    validateEdited(state, metadata).includes(
      'lr-icon:property:autoWidth: unsupported host CSS replacement margin'
    )
  );
});

function menuSlotContentFixture(state, description) {
  const metadata = withTaggedCurrent(structuredClone(state.metadata));
  const record = {
    tag: 'lr-menu',
    kind: 'slot-content',
    name: '',
    permittedContent: ['hr', 'lr-divider', 'lr-menu-item', 'lr-menu-label'],
    since: UNRELEASED_VERSION,
    replacement: { kind: 'slot', name: 'header', usage: 'slot="header"' },
    removalNotBefore: `${currentMajor(state) + 2}.0.0`,
    rationale: 'Other content renders inside the menu list without a menu-item role.',
  };
  putDeprecation(metadata, record);
  const manifest = structuredClone(state.manifest);
  const menu = manifest.modules
    .flatMap((module) => module.declarations ?? [])
    .find((entry) => entry.tagName === 'lr-menu');
  menu.slots.find((entry) => entry.name === '').description = description;
  return { metadata, manifest, record };
}

const DOCUMENTED_MENU_SLOT =
  'Menu items, labels and separators. Any other content here is deprecated; use the header or footer slot.';

test('slot-content records deprecate usage of a surviving, documented slot', () => {
  const state = fixture();
  const { metadata, manifest } = menuSlotContentFixture(state, DOCUMENTED_MENU_SLOT);
  assert.deepEqual(validateEdited(state, metadata, { manifest }), []);

  const projected = structuredClone(manifest);
  applyComponentMetadataToManifest(metadata, projected, {
    packageVersion: state.packageJson.version,
  });
  const menu = projected.modules
    .flatMap((module) => module.declarations ?? [])
    .find((entry) => entry.tagName === 'lr-menu');
  assert.equal(
    menu.slots.find((entry) => entry.name === '').deprecation,
    undefined,
    'the slot itself survives, so it never carries a member deprecation'
  );
  assert.deepEqual(
    menu.deprecations.filter((entry) => entry.kind === 'slot-content').map((entry) => entry.name),
    ['']
  );
});

test('slot-content records reject an undocumented, deprecated, or missing slot', () => {
  const state = fixture();
  const findingsFor = (description, edit = () => {}) => {
    const { metadata, manifest, record } = menuSlotContentFixture(state, description);
    edit(record);
    putDeprecation(metadata, record);
    return validateComponentMetadata(metadata, { ...state, manifest }).filter((finding) =>
      finding.startsWith(`${recordKey(record)}:`));
  };

  assert.deepEqual(findingsFor('Menu items, labels and separators.'), [
    'lr-menu:slot-content:: the slot description must say which content is deprecated',
  ]);
  assert.deepEqual(findingsFor('Deprecated. Put this content in the header slot.'), [
    'lr-menu:slot-content:: the slot itself is deprecated; record a slot deprecation instead',
  ]);
  assert.ok(
    findingsFor(DOCUMENTED_MENU_SLOT, (record) => {
      record.name = 'missing';
    }).includes('lr-menu:slot-content:missing: slot missing does not exist')
  );
});

test('slot-content permitted content is a sorted list of known element names', () => {
  const state = fixture();
  const findingsFor = (permittedContent) => {
    const { metadata, manifest, record } = menuSlotContentFixture(state, DOCUMENTED_MENU_SLOT);
    if (permittedContent === undefined) delete record.permittedContent;
    else record.permittedContent = permittedContent;
    putDeprecation(metadata, record);
    return validateEdited(state, metadata, { manifest });
  };

  assert.deepEqual(findingsFor(undefined), [], 'permittedContent is optional');
  assert.deepEqual(findingsFor(['lr-menu-item', 'hr']), [
    'lr-menu:slot-content:: permittedContent must be sorted and unique',
  ]);
  assert.deepEqual(findingsFor([]), [
    'lr-menu:slot-content:: permittedContent must be a non-empty array when present',
  ]);
  // The ledger sorts with localeCompare, which orders case-insensitively first.
  assert.deepEqual(findingsFor(['lr-not-a-component', 'Not An Element']), [
    'lr-menu:slot-content:: permitted content lr-not-a-component is not a known component',
    'lr-menu:slot-content:: permitted content Not An Element is not an element name',
  ]);
});

test('deprecation subjects name the default slot and the content a slot-content record covers', () => {
  assert.equal(formatDeprecationSubject({ kind: 'component', name: 'lr-a' }, 'lr-a'), '`lr-a`');
  assert.equal(
    formatDeprecationSubject({ kind: 'property', name: 'fixedWidth', attribute: 'fixed-width' }, 'lr-a'),
    '`fixedWidth` / `fixed-width`'
  );
  assert.equal(formatDeprecationSubject({ kind: 'slot', name: '' }, 'lr-a'), 'default slot');
  assert.equal(formatDeprecationSubject({ kind: 'slot', name: 'icon' }, 'lr-a'), '`icon`');
  assert.equal(formatDeprecationSubject({ kind: 'slot-content', name: '' }, 'lr-a'), 'default-slot content');
  assert.equal(
    formatDeprecationSubject({ kind: 'slot-content', name: 'footer', permittedContent: ['hr', 'lr-divider'] }, 'lr-a'),
    '`footer`-slot content other than `<hr>`, `<lr-divider>`'
  );
});

test('Storybook presentation names the default slot and slot-content subjects', () => {
  const presentation = componentMetadataPresentation({
    tagName: 'lr-a',
    status: 'stable',
    since: '4.0.0',
    deprecations: [
      { kind: 'slot', name: '', since: '8.0.0', replacement: { kind: 'slot', name: 'start' } },
      {
        kind: 'slot-content',
        name: '',
        permittedContent: ['hr', 'lr-menu-item'],
        since: UNRELEASED_VERSION,
        replacement: { kind: 'slot', name: 'header' },
      },
    ],
  });
  assert.deepEqual(
    presentation.deprecations.map((entry) => entry.subject),
    ['default slot', 'default-slot content other than <hr>, <lr-menu-item>']
  );
});

const EXPORTS_FIXTURE = {
  '.': { types: './dist/lyra.d.ts', default: './dist/lyra.js' },
  './current.js': { types: './dist/current.d.ts', default: './dist/current.js' },
  './legacy.js': './dist/legacy.js',
  './theme/*': './dist/theme/*',
  './types.js': './dist/types.js',
  './functions.js': './dist/functions.js',
  './themes/*': './dist/themes/*',
  './theme/private/*': null,
  './utilities/*': null,
};

const EXPORT_SOURCES = {
  'src/functions.ts': [
    '/** @deprecated Use current. */',
    'export function legacy() {}',
    'export function current() {}',
    'export interface Options {}',
    '/** @deprecated Use currentValue. */',
    'export const oldValue = 1;',
    'export const currentValue = 2;',
    '/** @deprecated Import CurrentElement from its class module. */',
    'export class LegacyElement {}',
    'export class CurrentElement {}',
    'declare global { interface WindowEventMap { "lr-old": Event; "lr-current": Event; } }',
    'document.documentElement.setAttribute("data-lr-old", "");',
    'document.documentElement.setAttribute("data-lr-current", "");',
  ].join('\n'),
  'src/current.ts': "export { LyraThing } from './thing.js';\n",
  'src/legacy.ts': "export * from './current.js';\n",
  'src/theme/legacy.ts': 'export const value = 1;',
  'src/themes/legacy.css': ':root { color: inherit; }',
  'src/themes/current.css': ':root { color: inherit; }',
  'src/types.ts': [
    '/** A file. @deprecated Use LyraFile. */',
    'export interface File { readonly name: string }',
    '/** A file. */',
    'export interface LyraFile { readonly name: string }',
    '/** Same as LyraFile. */',
    'export type Alias = LyraFile;',
    '/** @deprecated Use LyraFile. */',
    'export const value = 1;',
    '',
  ].join('\n'),
};

function readExportSource(relativePath) {
  return EXPORT_SOURCES[relativePath] ?? null;
}

function exportDeprecation(state, fields) {
  return {
    since: UNRELEASED_VERSION,
    removalNotBefore: `${currentMajor(state) + 2}.0.0`,
    rationale: 'The replacement exposes the same bindings under the canonical name.',
    ...fields,
  };
}

function exportFindings(state, records, { readSource = readExportSource } = {}) {
  const metadata = withTaggedCurrent(structuredClone(state.metadata));
  metadata.exportDeprecations = records;
  const packageJson = { ...state.packageJson, exports: EXPORTS_FIXTURE };
  return validateEdited(state, metadata, { packageJson, readSource });
}

const LEGACY_ENTRY = {
  kind: 'entry-point',
  name: './legacy.js',
  replacement: { kind: 'entry-point', name: './current.js', usage: "import '@aceshooting/lyra-ui/current.js';" },
};

const FILE_TYPE = {
  kind: 'type',
  module: './types.js',
  name: 'File',
  replacement: {
    kind: 'type',
    name: 'LyraFile',
    usage: "import type { LyraFile } from '@aceshooting/lyra-ui/types.js';",
  },
};

test('named runtime exports have individual deprecation records without retiring their module', () => {
  const state = fixture();
  for (const [kind, name, replacement] of [
    ['function', 'legacy', 'current'],
    ['constant', 'oldValue', 'currentValue'],
    ['class', 'LegacyElement', 'CurrentElement'],
  ]) {
    const record = exportDeprecation(state, {
      kind, module: './functions.js', name,
      replacement: { kind, name: replacement },
    });
    assert.deepEqual(exportFindings(state, [record]), []);
    assert.ok(exportFindings(state, [{ ...record, name: 'current' }])
      .some(finding => finding.includes('has no @deprecated JSDoc')));
    assert.ok(exportFindings(state, [{ ...record, name: 'Options' }])
      .some(finding => finding.includes('not a runtime value export')));
    assert.ok(exportFindings(state, [{ ...record, replacement: { kind, name: 'Options' } }])
      .some(finding => finding.includes('not a runtime value export')));
    assert.ok(exportFindings(state, [{ ...record, replacement: { kind, name } }])
      .some(finding => finding.includes('is itself deprecated')));
  }
});

test('the metadata schema carries a top-level exportDeprecations ledger', () => {
  const state = fixture();
  assert.equal(state.metadata.schemaVersion, 2);
  assert.ok(Array.isArray(state.metadata.exportDeprecations));

  const metadata = structuredClone(state.metadata);
  delete metadata.exportDeprecations;
  metadata.schemaVersion = 1;
  const findings = validateComponentMetadata(metadata, { ...state, metadata });
  assert.ok(findings.includes('exportDeprecations must be an array'));
  assert.ok(findings.includes('schemaVersion must be 2'));
});

test('export deprecations validate entry points against package exports and sources', () => {
  const state = fixture();
  assert.deepEqual(
    exportFindings(state, [exportDeprecation(state, LEGACY_ENTRY), exportDeprecation(state, FILE_TYPE)]),
    []
  );

  assert.deepEqual(
    exportFindings(state, [exportDeprecation(state, { ...LEGACY_ENTRY, name: './missing.js' })]),
    ['exportDeprecations entry-point ./missing.js: ./missing.js is not a package export']
  );
  assert.deepEqual(
    exportFindings(state, [exportDeprecation(state, { ...LEGACY_ENTRY, name: './theme/*' })]),
    ['exportDeprecations entry-point ./theme/*: ./theme/* must name one exact export, not a pattern']
  );
  assert.deepEqual(
    exportFindings(state, [exportDeprecation(state, LEGACY_ENTRY)], {
      readSource: (relativePath) => (relativePath === 'src/legacy.ts' ? null : readExportSource(relativePath)),
    }),
    ['exportDeprecations entry-point ./legacy.js: ./legacy.js has no TypeScript source at src/legacy.ts']
  );
  assert.deepEqual(
    exportFindings(state, [
      exportDeprecation(state, {
        ...LEGACY_ENTRY,
        replacement: { ...LEGACY_ENTRY.replacement, name: './gone.js' },
      }),
    ]),
    ['exportDeprecations entry-point ./legacy.js: replacement entry point ./gone.js is not a package export']
  );
  assert.deepEqual(
    exportFindings(state, [
      exportDeprecation(state, {
        ...LEGACY_ENTRY,
        name: './current.js',
        replacement: { ...LEGACY_ENTRY.replacement, name: './legacy.js' },
      }),
      exportDeprecation(state, LEGACY_ENTRY),
    ]),
    [
      'exportDeprecations entry-point ./current.js: replacement ./legacy.js is itself deprecated',
      'exportDeprecations entry-point ./legacy.js: replacement ./current.js is itself deprecated',
    ]
  );
  assert.deepEqual(
    exportFindings(state, [
      exportDeprecation(state, { ...LEGACY_ENTRY, replacement: { kind: 'type', name: 'LyraFile' } }),
    ]),
    ['exportDeprecations entry-point ./legacy.js: replacement must be another entry point']
  );
});

test('export deprecations resolve concrete wildcard paths and stylesheet sources', () => {
  const state = fixture();
  const path = exportDeprecation(state, { ...LEGACY_ENTRY, name: './theme/legacy.js' });
  assert.deepEqual(exportFindings(state, [path]), []);
  assert.ok(exportFindings(state, [{ ...path, name: './theme/private/legacy.js' }])
    .some(finding => finding.includes('is not a package export')));
  assert.ok(exportFindings(state, [{ ...path, name: './theme/../legacy.js' }])
    .some(finding => finding.includes('is not a package export')));
  const stylesheet = exportDeprecation(state, {
    kind: 'stylesheet', name: './themes/legacy.css',
    replacement: { kind: 'stylesheet', name: './themes/current.css' },
  });
  assert.deepEqual(exportFindings(state, [stylesheet]), []);
  assert.ok(exportFindings(state, [{ ...stylesheet, name: './theme/legacy.js' }])
    .some(finding => finding.includes('does not resolve to a built CSS stylesheet')));
});

test('global DOM deprecations validate owner modules and actual syntax rather than comments', () => {
  const state = fixture();
  for (const [kind, name, replacement] of [
    ['window-event', 'lr-old', 'lr-current'],
    ['root-attribute', 'data-lr-old', 'data-lr-current'],
  ]) {
    const record = exportDeprecation(state, {
      kind, module: './functions.js', name,
      replacement: { kind, name: replacement },
    });
    assert.deepEqual(exportFindings(state, [record]), []);
    assert.ok(exportFindings(state, [record], { readSource: () => `// ${name}\n// ${replacement}` })
      .some(finding => finding.includes('is not declared or used')));
    assert.ok(exportFindings(state, [{ ...record, replacement: { kind, name } }])
      .some(finding => finding.includes('is itself deprecated')));
  }
});

test('export deprecations validate type records against the declaring source', () => {
  const state = fixture();
  const typeFindings = (fields) =>
    exportFindings(state, [exportDeprecation(state, { ...FILE_TYPE, ...fields })]);

  assert.deepEqual(typeFindings({ name: 'Alias' }), [
    'exportDeprecations type ./types.js#Alias: Alias has no @deprecated JSDoc directly above its export',
  ]);
  assert.deepEqual(typeFindings({ name: 'Missing' }), [
    'exportDeprecations type ./types.js#Missing: ./types.js does not export Missing',
  ]);
  assert.deepEqual(typeFindings({ name: 'value' }), [
    'exportDeprecations type ./types.js#value: value is not a type-only export',
  ]);
  assert.deepEqual(typeFindings({ replacement: { ...FILE_TYPE.replacement, name: 'Nope' } }), [
    'exportDeprecations type ./types.js#File: replacement type Nope is not exported by ./types.js',
  ]);
  assert.deepEqual(
    typeFindings({ name: 'LyraFile', replacement: { ...FILE_TYPE.replacement, name: 'File' } }),
    [
      'exportDeprecations type ./types.js#LyraFile: LyraFile has no @deprecated JSDoc directly above its export',
      'exportDeprecations type ./types.js#LyraFile: replacement type File is itself deprecated',
    ]
  );
  assert.deepEqual(typeFindings({ module: './missing.js' }), [
    'exportDeprecations type ./missing.js#File: ./missing.js is not a package export',
  ]);
});

/** Every exported name of one source module, with whether the export is type-only. */
function sourceExportKinds(relativePath, source = fs.readFileSync(path.join(packageDir, relativePath), 'utf8')) {
  const parsed = parseSync(relativePath, source);
  assert.deepEqual(parsed.errors, [], `${relativePath} parses`);
  const kinds = new Map();
  for (const statement of parsed.module.staticExports) {
    for (const entry of statement.entries) {
      if (entry.exportName?.name) kinds.set(entry.exportName.name, entry.isType === true);
    }
  }
  return kinds;
}

test('the retired localization route preserves its published replacement bindings', async () => {
  const { checkPublishedCompatibility } = await import('./check-published-compatibility.mjs');
  const { decodeEvidence, sha256 } = await import('./published-compatibility-io.mjs');
  const history = path.join(packageDir, 'scripts/fixtures/compatibility-history');
  const verified = await checkPublishedCompatibility(history);
  const { capture, facts } = verified.captures[0];
  const record = facts.records.find(entry => entry.key.scope === 'export' && entry.key.kind === 'entry-point' && entry.key.name === './utilities/localization.js');
  assert.equal(record.policy.replacement.kind, 'entry-point');
  assert.equal(record.policy.replacement.name, './localization.js');
  assert.match(record.policy.replacement.usage, /from '@aceshooting\/lyra-ui\/localization\.js'/);
  assert.equal(record.policy.removalNotBefore, '23.0.0');
  assert.ok(verified.retirements.some(entry => entry.key.scope === 'export' && entry.key.name === './utilities/localization.js' && entry.removedIn === '23.0.0'));
  const state = fixture();
  assert.ok(!state.metadata.exportDeprecations.some(entry => entry.kind === 'entry-point' && entry.name === './utilities/localization.js'));
  assert.equal(fs.existsSync(path.join(packageDir, 'src/utilities/localization.ts')), false);
  assert.equal(state.packageJson.exports['./utilities/localization.js'], undefined);

  const evidence = fs.readFileSync(path.join(history, '22.0.0/evidence.json.gz'));
  assert.equal(sha256(evidence), capture.evidenceArchiveSha256);
  const archive = decodeEvidence(evidence);
  const input = capture.inputs.find(entry => entry.origin === 'source-export' && entry.path === 'packages/lyra-ui/src/localization.ts');
  const source = Buffer.from(archive.payloads[input.sha256], 'base64');
  assert.equal(sha256(source), input.sha256);
  // Preserve all published canonical bindings, including the former utility re-exports.
  const published = sourceExportKinds('src/localization.ts', source.toString('utf8'));
  const replacement = sourceExportKinds('src/localization.ts');
  assert.ok(published.size > 0);
  for (const [name, isType] of published) {
    assert.ok(replacement.has(name), `src/localization.ts must still export ${name}`);
    assert.equal(replacement.get(name), isType, `${name} keeps its published value/type kind`);
  }
});

test('export deprecations share the ledger ordering, window, rationale, and replacement rules', () => {
  const state = fixture();
  const major = currentMajor(state);
  assert.deepEqual(
    exportFindings(state, [exportDeprecation(state, FILE_TYPE), exportDeprecation(state, LEGACY_ENTRY)]),
    ['exportDeprecations must be sorted by kind, module, and name']
  );
  assert.deepEqual(
    exportFindings(state, [exportDeprecation(state, LEGACY_ENTRY), exportDeprecation(state, LEGACY_ENTRY)]),
    ['exportDeprecations entry-point ./legacy.js: duplicate deprecation record']
  );
  assert.deepEqual(
    exportFindings(state, [
      exportDeprecation(state, {
        ...LEGACY_ENTRY,
        removalNotBefore: `${major + 1}.0.0`,
        rationale: 'short',
        replacement: undefined,
      }),
    ]),
    [
      'exportDeprecations entry-point ./legacy.js: deprecation must name a replacement',
      'exportDeprecations entry-point ./legacy.js: deprecation needs a rationale',
      'exportDeprecations entry-point ./legacy.js: removalNotBefore must preserve the API through 1 complete subsequent major release(s)',
    ]
  );
  assert.deepEqual(
    exportFindings(state, [exportDeprecation(state, { ...LEGACY_ENTRY, since: '999.0.0', removalNotBefore: '1001.0.0' })]),
    ['exportDeprecations entry-point ./legacy.js: deprecation cannot start after the current package version']
  );
  assert.deepEqual(
    exportFindings(state, [exportDeprecation(state, { ...LEGACY_ENTRY, kind: 'module' })]),
    ['exportDeprecations module ./legacy.js: kind must be entry-point, stylesheet, type, function, constant, class, window-event, root-attribute']
  );
});
