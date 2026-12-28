#!/usr/bin/env node

import assert from 'node:assert/strict';
import { existsSync, readFileSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { readAuthoredDoc, readFamilyDocFiles } from './lib/family-docs.mjs';
import { headingAnchors } from './lib/heading-anchors.mjs';
import { buildSharedIndex } from './lib/shared-references.mjs';
import {
  build,
  buildComponentFile,
  buildExportDeprecationsSection,
  buildSharedReferences,
  buildPeers,
  COMPOUND_USAGE_REGISTRATIONS,
  FAMILIES,
  SHARED_TOPICS,
  findDanglingPositionalReferences,
  indexGzipLabel,
  partTokenGroups,
  primaryTagOfSection,
  readBuiltInIconNames,
  readTagFacts,
  relocateMarkdownLinks,
  rewriteSharedLinksForRoot,
  splitSections,
  splitSharedSections,
  summarize,
  TYPE_ONLY_DECLARATION_PEERS,
  truncatePurpose,
  validateCompoundUsageRegistrations,
} from './build-llms.mjs';
import {
  packageAllowlistProblems,
  unpublishedSourceReferenceProblems,
} from './check-llms-artifacts.mjs';
import { createManifestInheritanceFixture } from './fixtures/manifest-inheritance.mjs';
import { compactManifest } from './manifest-compact.mjs';

const inventory = JSON.parse(
  readFileSync(new URL('./fixtures/component-inventory.json', import.meta.url), 'utf8'),
);
const packageMetadata = JSON.parse(
  readFileSync(new URL('../package.json', import.meta.url), 'utf8'),
);
assert.deepEqual(packageAllowlistProblems(packageMetadata.files), []);
assert.ok(
  !packageMetadata.files.includes('llms-full.txt'),
  'the generated full aggregate remains available in the repository but is not part of the published package',
);
assert.deepEqual(
  packageAllowlistProblems(packageMetadata.files.filter((file) => file !== 'CHANGELOG.md')),
  ['package.json "files" is missing "CHANGELOG.md" — it would not reach consumers.'],
  'the published documentation links CHANGELOG.md, so the allowlist gate must require it',
);
const sharedReference = buildSharedReferences().compatibility;
const familyDoc = (family) => readAuthoredDoc(fileURLToPath(new URL('..', import.meta.url)), `llms/${family}.md`);
const layoutReference = familyDoc('layout');
const mediaReference = familyDoc('media');
const viewersReference = familyDoc('viewers');
const readmeReference = readFileSync(new URL('../README.md', import.meta.url), 'utf8');
const llmsIntroReference = readFileSync(
  new URL('../llms/00-llms-txt-intro.md', import.meta.url),
  'utf8',
);
for (const [topic, title, routeMode] of SHARED_TOPICS) {
  const route = `./llms/shared/${topic}.md`;
  assert.ok(llmsIntroReference.includes(route), `llms intro must route to ${route}`);
  const topicSource = readFileSync(new URL(`../llms/shared/${topic}.md`, import.meta.url), 'utf8');
  assert.ok(topicSource.startsWith(`# ${title}\n`), `${topic} must retain its indexed title`);
  if (routeMode === 'index-only') {
    const sectionHeadings = [...topicSource.matchAll(/^## (.+)$/gmu)].map((match) => match[1]);
    assert.ok(sectionHeadings.length > 0, `${topic} needs a substantive focused route`);
    for (const heading of sectionHeadings) {
      assert.ok(
        !sharedReference.includes(`## ${heading}\n`),
        `${topic} section ${heading} must stay off the stable shared compatibility route`,
      );
    }
  }
}
assert.deepEqual(
  unpublishedSourceReferenceProblems([['README.md', readmeReference]]),
  [],
  'the shipped package README must link published llms/components/<tag>.md pages, not authored family sources',
);
assert.deepEqual(
  unpublishedSourceReferenceProblems([
    ['README.md', '[Toggle group](llms/forms.md#lr-toggle-group) and [menu](./llms/components/lr-menu.md)'],
  ]),
  [
    'README.md references `llms/forms.md`, which is an authored build input and is not published. Point at `llms/components/<tag>.md` or `llms/index.md` instead.',
  ],
  'an authored family source is reported; a published per-tag page is not',
);
const externalFamilyReference =
  '[Forms history](https://github.com/aceshooting/lyra-ui/blob/main/packages/lyra-ui/llms/forms.md#breaking-changes)';
assert.deepEqual(
  unpublishedSourceReferenceProblems([['component.md', externalFamilyReference]]),
  [],
  'an absolute repository URL resolves outside the package and does not require publishing its target',
);
for (const localReference of ['[Forms](./llms/forms.md)', '`llms/forms.md`']) {
  assert.equal(
    unpublishedSourceReferenceProblems([
      ['component.md', `${externalFamilyReference}\n${localReference}`],
    ]).length,
    1,
    'an external URL must not hide a separate local link or bare unpublished path',
  );
}
assert.deepEqual(
  COMPOUND_USAGE_REGISTRATIONS,
  {
    'lr-checkbox-group': ['lr-checkbox'],
    'lr-radio-group': ['lr-radio', 'lr-radio-button'],
    'lr-tab-group': ['lr-tab', 'lr-tab-panel'],
  },
  'the compound usage policy must retain every authored group child registration',
);
const releaseNavigationFixture = buildComponentFile(
  'lr-fixture',
  {
    tags: ['lr-fixture'],
    text: '## `lr-fixture`\n\nFixture component.',
  },
  new Map([
    [
      'lr-fixture',
      {
        family: 'forms',
        className: 'LyraFixture',
        importPath: '@aceshooting/lyra-ui/components/lr-fixture.js',
        status: 'stable',
        since: '1.0.0',
        deprecations: [],
        cssParts: [],
        cssProperties: [],
      },
    ],
  ]),
  new Map(),
  { familyHasBreakingNotes: true },
);
assert.match(
  releaseNavigationFixture,
  /\[CHANGELOG\.md\]\(\.\.\/\.\.\/CHANGELOG\.md\)/u,
  'every narrow component reference must link the shipped chronological release history',
);
assert.match(
  releaseNavigationFixture,
  /family-wide breaking-change summaries: \[\w+\]\(https:\/\/github\.com\/aceshooting\/lyra-ui\/blob\/main\/packages\/lyra-ui\/llms\/\w+\.md\)/u,
  'a narrow component reference must link the linked family-wide breaking-change summaries when present',
);
assert.doesNotMatch(
  releaseNavigationFixture,
  /\[llms\/forms\.md\]/u,
  'a narrow component reference must not link its unpublished authored family input',
);

// A companion element registers from its own package; its page must never point at a lyra-ui alias
// the lyra-ui exports map does not carry.
const companionFixture = buildComponentFile(
  'lr-companion-fixture',
  { tags: ['lr-companion-fixture'], text: '## `lr-companion-fixture`\n\nCompanion fixture.' },
  new Map([
    [
      'lr-companion-fixture',
      {
        family: 'viewers',
        className: 'LyraCompanionFixture',
        importPath: '@aceshooting/lyra-example/fixture',
        classImportPath: '@aceshooting/lyra-example/fixture.class',
        companionPackage: '@aceshooting/lyra-example',
        companionDirectory: 'lyra-example',
        status: 'experimental',
        since: '0.1.0',
        deprecations: [],
        deprecatedMembers: [{ kind: 'attribute', name: 'old-name', deprecated: 'Use `new-name`.' }],
        cssParts: [{ name: 'surface' }],
        cssProperties: [],
      },
    ],
  ]),
  new Map(),
);
assert.match(companionFixture, /- \*\*Deprecated attribute\*\* `old-name` — Use `new-name`\./u);
assert.doesNotMatch(companionFixture, /\*\*Deprecations\*\* none/u);
{
  const member = { name: 'oldName', deprecated: 'Use `newName`.' };
  const facts = readTagFacts({ modules: [{ path: 'lyra-docs/src/docx/docx-editor.class.ts', declarations: [{
    kind: 'class', name: 'LyraDocxEditor', tagName: 'lr-docx-editor', customElement: true,
    attributes: [{ name: 'old-name', deprecated: 'Use `new-name`.' }, { name: 'new-name' }],
    members: [{ ...member, kind: 'field' }, { ...member, kind: 'field', name: 'hidden', privacy: 'private' }],
  }] }] }).get('lr-docx-editor');
  assert.deepEqual(facts.deprecatedMembers.map(({ kind, name }) => `${kind} ${name}`), ['attribute old-name', 'property oldName']);
}
assert.match(companionFixture, /- \*\*Import\*\* `import '@aceshooting\/lyra-example\/fixture';`/u);
assert.match(companionFixture, /unregistered from `@aceshooting\/lyra-example\/fixture\.class`/u);
assert.doesNotMatch(companionFixture, /@aceshooting\/lyra-ui\/components\/lr-companion-fixture/u);
assert.match(
  companionFixture,
  /- \*\*Release history\*\* `@aceshooting\/lyra-example` \[CHANGELOG\.md\]\(https:\/\/github\.com\/aceshooting\/lyra-ui\/blob\/main\/packages\/lyra-example\/CHANGELOG\.md\)/u,
  'a companion page links its own package changelog rather than lyra-ui CHANGELOG.md',
);
assert.doesNotMatch(companionFixture, /\[CHANGELOG\.md\]\(\.\.\/\.\.\/CHANGELOG\.md\)/u);
assert.match(
  companionFixture,
  /- \*\*Themeable via\*\* 1 part, 0 custom properties — see `packages\/lyra-example\/custom-elements\.json`/u,
  'a companion page points to its companion manifest rather than promising a missing list below',
);
assert.doesNotMatch(companionFixture, /list below/u);

// A section documenting several tags publishes its full body only once, in the primary tag's file
// (the first tag named in the section's own title) -- every sibling gets its own generated facts
// plus a one-line pointer instead of a duplicated copy of the shared prose.
const sharedSectionFixture = {
  tags: ['lr-primary-fixture', 'lr-secondary-fixture'],
  title: '`lr-primary-fixture` / `lr-secondary-fixture`',
  text: '## `lr-primary-fixture` / `lr-secondary-fixture`\n\nShared fixture prose that must not be duplicated.',
};
const sharedSectionFacts = new Map([
  [
    'lr-primary-fixture',
    {
      family: 'forms',
      className: 'LyraPrimaryFixture',
      importPath: '@aceshooting/lyra-ui/components/lr-primary-fixture.js',
      status: 'stable',
      since: '1.0.0',
      deprecations: [],
      cssParts: [],
      cssProperties: [],
    },
  ],
  [
    'lr-secondary-fixture',
    {
      family: 'forms',
      className: 'LyraSecondaryFixture',
      importPath: '@aceshooting/lyra-ui/components/lr-secondary-fixture.js',
      status: 'stable',
      since: '1.0.0',
      deprecations: [],
      cssParts: [{ name: 'base' }],
      cssProperties: [],
    },
  ],
]);
assert.equal(
  primaryTagOfSection(sharedSectionFixture),
  'lr-primary-fixture',
  'the first tag in the section title is the primary tag',
);
const primaryFixtureFile = buildComponentFile(
  'lr-primary-fixture',
  sharedSectionFixture,
  sharedSectionFacts,
  new Map(),
);
const secondaryFixtureFile = buildComponentFile(
  'lr-secondary-fixture',
  sharedSectionFixture,
  sharedSectionFacts,
  new Map(),
);
assert.match(
  primaryFixtureFile,
  /Shared fixture prose that must not be duplicated\./,
  'the primary tag file must publish the shared section body',
);
assert.match(
  primaryFixtureFile,
  /- \*\*Documented with\*\* `lr-secondary-fixture` \(same section below\)/,
  'the primary tag file must still point at its siblings',
);
assert.doesNotMatch(
  secondaryFixtureFile,
  /Shared fixture prose that must not be duplicated\./,
  'a secondary tag file must not duplicate the shared section body',
);
assert.match(
  secondaryFixtureFile,
  /- \*\*Documented with\*\* `lr-primary-fixture`: see \[lr-primary-fixture\.md\]\(\.\/lr-primary-fixture\.md\)\./,
  'a secondary tag file must point at the primary tag\'s published file',
);
assert.match(
  secondaryFixtureFile,
  /- \*\*Themeable via\*\* 1 part, 0 custom properties — see `lr-primary-fixture\.md`/,
  'a secondary tag file must keep its own themeable-surface facts',
);
assert.match(
  secondaryFixtureFile,
  /- \*\*Import\*\* `import '@aceshooting\/lyra-ui\/components\/lr-secondary-fixture\.js';`/,
  'a secondary tag file must keep its own generated header facts',
);
// A default-slot record has no name to quote, and a slot-content record covers content inside a
// slot that survives; both used to render as empty backticks.
const slotDeprecationFixture = buildComponentFile(
  'lr-fixture',
  { tags: ['lr-fixture'], text: '## `lr-fixture`\n\nFixture component.' },
  new Map([
    [
      'lr-fixture',
      {
        family: 'forms',
        className: 'LyraFixture',
        importPath: '@aceshooting/lyra-ui/components/lr-fixture.js',
        status: 'stable',
        since: '1.0.0',
        deprecations: [
          {
            kind: 'slot',
            name: '',
            since: '2.0.0',
            replacement: { kind: 'slot', name: 'start', usage: 'slot="start"' },
            removalNotBefore: '4.0.0',
            rationale: 'The start slot is the library-wide adornment slot.',
          },
          {
            kind: 'slot-content',
            name: '',
            permittedContent: ['hr', 'lr-menu-item'],
            since: 'unreleased',
            replacement: { kind: 'slot', name: 'header', usage: 'slot="header"' },
            removalNotBefore: '23.0.0',
            rationale: 'Other content renders inside the list without a role.',
          },
        ],
        cssParts: [],
        cssProperties: [],
      },
    ],
  ]),
  new Map(),
);
assert.doesNotMatch(slotDeprecationFixture, /``/u, 'a deprecation subject never renders empty backticks');
assert.match(
  slotDeprecationFixture,
  /- \*\*Deprecated slot\*\* default slot since `2\.0\.0`; use slot `slot="start"`/u,
);
assert.match(
  slotDeprecationFixture,
  /- \*\*Deprecated slot-content\*\* default-slot content other than `<hr>`, `<lr-menu-item>` since `unreleased`; use slot `slot="header"`; removal not before `23\.0\.0`/u,
);

// Package-level deprecations (entry points and exported types) have no component reference to
// live in, so the component index carries them.
assert.equal(buildExportDeprecationsSection([]), '', 'no records, no section');
const exportDeprecationSection = buildExportDeprecationsSection([
  {
    kind: 'entry-point',
    name: './components/lr-legacy.js',
    since: 'unreleased',
    replacement: {
      kind: 'entry-point',
      name: './components/lr-current.js',
      usage: "import '@aceshooting/lyra-ui/components/lr-current.js';",
    },
    removalNotBefore: '23.0.0',
    rationale: 'The legacy route registers the same element under its pre-rename name.',
  },
  {
    kind: 'type',
    module: './components/registry.js',
    name: 'File',
    since: '9.9.0',
    replacement: { kind: 'type', name: 'LyraFile' },
    removalNotBefore: '23.0.0',
    rationale: 'The Lyra-prefixed name is structurally identical.',
  },
]);
assert.match(exportDeprecationSection, /^## Deprecated package exports\n/u);
assert.match(
  exportDeprecationSection,
  /\n- \*\*Deprecated entry point\*\* `@aceshooting\/lyra-ui\/components\/lr-legacy\.js` since `unreleased`; use entry point `import '@aceshooting\/lyra-ui\/components\/lr-current\.js';`; removal not before `23\.0\.0` — The legacy route registers/u,
);
assert.match(
  exportDeprecationSection,
  /\n- \*\*Deprecated type\*\* `File` from `@aceshooting\/lyra-ui\/components\/registry\.js` since `9\.9\.0`; use type `LyraFile`; removal not before `23\.0\.0` — The Lyra-prefixed name/u,
);
const currentMetadata = JSON.parse(
  readFileSync(new URL('./fixtures/component-metadata.json', import.meta.url), 'utf8'),
);
// One generation serves every artifact assertion below.
const artifacts = build({ write: false });
const generatedIndex = [...artifacts].find(([file]) => file.endsWith('/llms/index.md'))?.[1];

const sharedForms = readFileSync(new URL('../llms/shared/forms-and-accessibility.md', import.meta.url), 'utf8');
for (const [heading, anchor, tags] of [
  ['Label beside the field: `label-placement`', 'label-beside-the-field-label-placement', ['lr-input', 'lr-select', 'lr-combobox', 'lr-model-select', 'lr-file-input']],
  ['Touch font floor', 'touch-font-floor', ['lr-input', 'lr-select', 'lr-combobox', 'lr-color-picker']],
]) {
  for (const guide of [sharedForms, sharedReference]) {
    assert.ok(guide.includes(`\n### ${heading}\n`), `shared form guide must include "${heading}"`);
  }
  for (const tag of tags) {
    const page = artifacts.get(fileURLToPath(new URL(`../llms/components/${tag}.md`, import.meta.url)));
    assert.ok(page?.includes(`](../shared/forms-and-accessibility.md#${anchor})`), `${tag} must link to ${heading}`);
  }
}
{
  const start = sharedForms.indexOf("The default is `'visible'` on");
  const listed = sharedForms.slice(start, sharedForms.indexOf('```', start));
  const manifest = JSON.parse(readFileSync(new URL('../custom-elements.json', import.meta.url), 'utf8'));
  const omitted = manifest.modules.flatMap((module) => module.declarations ?? [])
    .filter(({ tagName, attributes }) => tagName && attributes?.some(({ name }) => name === 'label-display'))
    .map(({ tagName }) => tagName)
    .filter((tag) => !listed.includes(`\`${tag}\``));
  assert.ok(start > 0);
  assert.deepEqual(omitted, [], 'the shared form guide must list every control with label-display');
}

assert.equal(
  relocateMarkdownLinks(
    'See [a](styles-and-tokens.md#x), [b](../components/lr-a.md), [c](https://x.dev), [d](#y), `[e](z.md)`.\n' +
      '```md\n[f](q.md)\n```\n[g](../../CHANGELOG.md)',
    'llms/shared',
    'llms',
  ),
  'See [a](./shared/styles-and-tokens.md#x), [b](./components/lr-a.md), [c](https://x.dev), [d](#y), `[e](z.md)`.\n' +
    '```md\n[f](q.md)\n```\n[g](../CHANGELOG.md)',
  'relocated links must re-resolve relative targets and leave code, anchors and URLs untouched',
);
assert.equal(
  relocateMarkdownLinks('[a](shared/s.md#k) [b](./components/lr-a.md)', 'llms', 'llms/components'),
  '[a](../shared/s.md#k) [b](./lr-a.md)',
  'family prose published as a per-tag file must keep its links resolving',
);
const artifactPaths = new Set(artifacts.keys());
const unresolvedArtifactLinks = [];
for (const [file, text] of artifacts) {
  const prose = text
    .replace(/^```[^\n]*\n[\s\S]*?^```[^\n]*$/gmu, '')
    .split(/\n[ \t]*\n/u)
    .map((paragraph) => paragraph.replace(/(`+)[\s\S]*?\1/gu, ''))
    .join('\n\n');
  for (const [, target] of prose.matchAll(/\]\(([^)\s]+)(?=[\s)])/gu)) {
    if (/^(?:[a-z][a-z0-9+.-]*:|#|\/)/iu.test(target)) continue;
    const resolved = path.resolve(path.dirname(file), decodeURI(target.split('#')[0]));
    if (!artifactPaths.has(resolved) && !existsSync(resolved)) {
      unresolvedArtifactLinks.push(`${path.basename(file)} -> ${target}`);
    }
  }
}
assert.deepEqual(unresolvedArtifactLinks, [], 'every relative link in a generated llms artifact must resolve');
assert.ok(generatedIndex, 'build({ write: false }) must produce llms/index.md');
assert.equal(
  generatedIndex.includes('\n## Deprecated package exports\n'),
  currentMetadata.exportDeprecations.length > 0,
  'the component index lists the ledger\'s package export deprecations exactly when there are any',
);
if (currentMetadata.exportDeprecations.length > 0) {
  assert.ok(generatedIndex.endsWith(`\n${buildExportDeprecationsSection(currentMetadata.exportDeprecations)}`));
}

const currentManifest = JSON.parse(
  readFileSync(new URL('../custom-elements.json', import.meta.url), 'utf8'),
);
const currentTagFacts = readTagFacts(currentManifest);

// Summary extraction preserves leading tags without dashes, strips ASCII `--` separators cleanly,
// and does not truncate mid-sentence at abbreviations like `e.g.` or inside parentheses.
assert.equal(
  summarize('`<lr-lite-chart>` renders grouped or stacked bars without Chart.js. Second sentence.'),
  '`<lr-lite-chart>` renders grouped or stacked bars without Chart.js.',
);
assert.equal(
  summarize('`<lr-histogram-core>` is the builtin-only variant of `<lr-histogram>`.'),
  '`<lr-histogram-core>` is the builtin-only variant of `<lr-histogram>`.',
);
assert.equal(
  summarize('<lr-tour> -- a spotlight onboarding tour. Next sentence.'),
  'a spotlight onboarding tour.',
);
assert.equal(
  summarize('<lr-slider> — a numeric range control (e.g. volume or price). Second sentence.'),
  'a numeric range control (e.g. volume or price).',
);
assert.equal(
  summarize('<lr-tool-call-chip> — a compact inline pill, e.g. tool status. Second sentence.'),
  'a compact inline pill, e.g. tool status.',
);

// One-line purposes are cut at a word boundary: never mid-word, never inside an inline-code span.
assert.equal(truncatePurpose('A short sentence.'), 'A short sentence.');
assert.equal(
  truncatePurpose(
    'a virtualized data grid for client or server data, with sorting, filtering, grouping, trees, ' +
      'paging, pinning, resizing, reordering, selection, editing and much more beyond that.',
  ),
  'a virtualized data grid for client or server data, with sorting, filtering, grouping, trees, ' +
    'paging, pinning, resizing, reordering...',
);
assert.equal(truncatePurpose('x'.repeat(200)).length, 140, 'one over-long token is still cut to the limit');
{
  const padding = 'word '.repeat(26).trimEnd();
  const inCodeSpan = truncatePurpose(`${padding} \`abc def ghi\` and a tail that pushes it over the limit.`);
  assert.equal(inCodeSpan, `${padding}...`, 'a cut inside an inline-code span drops the whole span');
}
for (const mod of currentManifest.modules ?? []) {
  for (const decl of mod.declarations ?? []) {
    const purpose = decl.tagName ? currentTagFacts.get(decl.tagName)?.purpose : undefined;
    if (!purpose?.endsWith('...')) continue;
    const lastWord = purpose.slice(0, -3).match(/([\p{L}\p{N}_-]+)\W*$/u)?.[1];
    assert.ok(
      lastWord && new RegExp(`(?<![\\p{L}\\p{N}_-])${lastWord.replace(/[.*+?^${}()|[\]\\]/gu, '\\$&')}(?![\\p{L}\\p{N}_-])`, 'u').test(decl.description),
      `${decl.tagName}: the shortened purpose must end on a whole word ("${lastWord}")`,
    );
    assert.equal((purpose.match(/`/gu) ?? []).length % 2, 0, `${decl.tagName}: unbalanced inline code in the purpose`);
  }
}
const focusedPeerTags = [
  'lr-video',
  'lr-video-playlist',
  'lr-phone-input',
  'lr-command-palette',
  'lr-condition-builder',
  'lr-flag',
  'lr-locale-picker',
];
const focusedPeerFacts = new Map(
  focusedPeerTags.map((tag) => {
    const facts = currentTagFacts.get(tag);
    assert.ok(facts, `${tag} must remain in the manifest peer-reachability fixture`);
    return [tag, facts];
  }),
);
const focusedPeersReference = buildPeers(focusedPeerFacts);
const parsedPeerTable = (await import('marked')).lexer(focusedPeersReference)
  .find((token) => token.type === 'table');
assert.equal(parsedPeerTable?.header.length, 3, 'peer guidance must render a three-column table');
for (const peer of ['katex', 'postal-mime']) {
  const row = parsedPeerTable.rows.find((cells) => cells[0].text === `\`${peer}\``);
  assert.ok(row, `${peer} must have a parsed peer table row`);
  assert.equal(
    row[1].text,
    `\`${packageMetadata.peerDependencies[peer]}\``,
    `${peer} version unions must remain intact inside the rendered Range column`,
  );
}
const dompurifyPeerRow = focusedPeersReference
  .split('\n')
  .find((line) => line.startsWith('| `dompurify` |'));
assert.match(
  dompurifyPeerRow ?? '',
  /`lr-video`, `lr-video-playlist`/u,
  'video registrations expose icon-library forwarding and therefore genuinely reach dompurify',
);
for (const tag of ['lr-command-palette', 'lr-condition-builder']) {
  assert.ok(
    !dompurifyPeerRow?.includes(`\`${tag}\``),
    `${tag} must not inherit dompurify from a composed child whose sanitizer capability it cannot reach`,
  );
}
const libphonenumberPeerRow = focusedPeersReference
  .split('\n')
  .find((line) => line.startsWith('| `libphonenumber-js` |'));
assert.doesNotMatch(
  libphonenumberPeerRow ?? '',
  /`lr-phone-input`/u,
  'phone-input documentation examples must not become runtime peer reachability',
);
const flagsSourceRange = packageMetadata.peerDependencies['@aceshooting/lyra-flags'];
const flagsPublishedRange = flagsSourceRange.replace(/^workspace:/u, '').replaceAll('|', '\\|');
const flagsPeerRow = focusedPeersReference
  .split('\n')
  .find((line) => line.startsWith('| `@aceshooting/lyra-flags` |'));
assert.ok(
  flagsPeerRow?.includes(`| \`${flagsPublishedRange}\` |`),
  'generated install guidance must publish the npm-resolvable flags range',
);
const flagsNeededBy = flagsPeerRow?.split(/(?<!\\)\|/u)[3]?.trim() ?? '';
assert.match(
  flagsNeededBy,
  /^opt-in `lr-flag` entries `\.\/components\/media\/flag\/flag-peer-bulk-compact\.js`, `\.\/components\/media\/flag\/flag-peer-bulk-standard\.js`, `\.\/components\/media\/flag\/flag-peer-bulk\.js`, `\.\/components\/media\/flag\/flag-peer\.js`$/u,
  'the flags row names the opt-in resolver entries and the tag they serve, never a base flag prerequisite',
);
assert.doesNotMatch(
  flagsNeededBy,
  /`lr-locale-picker`/u,
  'flag peer registration helpers must not become prerequisites of composing registrations',
);
assert.doesNotMatch(
  focusedPeersReference,
  /workspace:/u,
  'generated references shipped in the tarball must not retain pnpm-only workspace ranges',
);
assert.match(
  focusedPeersReference,
  /Loading and failure behavior is component-specific:[\s\S]*Consult the owning component section/u,
  'peer guidance must defer component-specific loading and failure signals to the owning contract',
);
assert.doesNotMatch(
  focusedPeersReference,
  /rendering an `<lr-skeleton>` placeholder[\s\S]*`console\.warn`/u,
  'peer guidance must not promise one loading and failure shape for every component',
);
assert.match(
  focusedPeersReference,
  /\*\*Lyra 3D \(`@aceshooting\/lyra-3d`\)\.\*\*[\s\S]*`three` \(`>=0\.188\.0 <1`\)[\s\S]*`@aceshooting\/lyra-3d\/graph-gl2`[\s\S]*`pnpm add @aceshooting\/lyra-3d three`/u,
  'peer guidance must document @aceshooting/lyra-3d optional three peer split',
);

const totalPeerCount = Object.keys(packageMetadata.peerDependencies ?? {}).length;
const componentPeerCount = totalPeerCount - Object.keys(TYPE_ONLY_DECLARATION_PEERS).length;
assert.match(
  sharedReference,
  new RegExp(
    `All ${totalPeerCount} peers are optional, in two groups\\. The ${componentPeerCount} component-facing peers`,
    'u',
  ),
  'the authored shared peer summary must agree with package metadata',
);

const componentCount = inventory.components.length;
assert.match(
  sharedReference,
  new RegExp(
    `registers all\\s+${componentCount} tags`,
    'u',
  ),
  'the authored shared all.js arithmetic must agree with the current inventory',
);
assert.match(
  readmeReference,
  new RegExp(
    `registers all ${componentCount} tags`,
    'u',
  ),
  'the package README all.js arithmetic must agree with the current inventory',
);
assert.match(
  sharedReference,
  /Before upgrading, read the\s+package's \[CHANGELOG\.md\]\(\.\.\/CHANGELOG\.md\)/u,
  'the shared status policy must route upgrades to the shipped changelog',
);
assert.throws(
  () => rewriteSharedLinksForRoot('No changelog link.'),
  /Expected exactly one/u,
  'the root-context rewrite must fail closed when the authored link disappears',
);
assert.throws(
  () => rewriteSharedLinksForRoot(
    '[CHANGELOG.md](../CHANGELOG.md) and [CHANGELOG.md](../CHANGELOG.md)',
  ),
  /found 2/u,
  'the root-context rewrite must fail closed when its exact source link becomes ambiguous',
);
assert.match(
  llmsIntroReference,
  /\[CHANGELOG\.md\]\(\.\/CHANGELOG\.md\): chronological release notes/u,
  'the short package reference index must expose the shipped changelog',
);
assert.match(
  layoutReference,
  /`renderItem:[^\n]*[\s\S]*returned value\s+is stamped inside `<lr-virtual-list>`'s own shadow root, not the caller's light\s+DOM[\s\S]*document-level selectors cannot style arbitrary returned descendants/u,
  'virtual-list renderItem guidance must disclose its shadow-root styling boundary',
);
const passiveTransclusionContract =
  /Its post-sanitization\s+transclusion\s+is\s+network-silent\s+and\s+non-interactive:[\s\S]*?controls\s+with\s+no\s+passive\s+content\s+are\s+removed\./u;
const readmePassiveTransclusion = readmeReference.match(passiveTransclusionContract)?.[0];
const sharedPassiveTransclusion = sharedReference.match(passiveTransclusionContract)?.[0];
assert.ok(readmePassiveTransclusion, 'the README must disclose the passive transclusion profile');
assert.equal(
  sharedPassiveTransclusion?.replace(/\s+/gu, ' '),
  readmePassiveTransclusion.replace(/\s+/gu, ' '),
  'README.md and the shared guides must retain identical passive transclusion security prose',
);
assert.match(
  layoutReference,
  /enumerates its interactive items by local tag\s+name \(`lr-menu-item` or `lr-dropdown-item`\), not `instanceof`/u,
  'menu-label guidance must describe the realm-neutral menu enrollment predicate',
);
assert.doesNotMatch(
  layoutReference,
  /enumerates its items by `instanceof LyraMenuItem`/u,
  'menu-label guidance must not reintroduce a realm-local enrollment claim',
);
assert.match(
  mediaReference,
  /`lr-video-change`[\s\S]*`video` is a fresh detached, recursively frozen plain-data snapshot/u,
  'video-playlist docs must match the recursively frozen event-detail boundary',
);
assert.doesNotMatch(
  mediaReference,
  /`lr-video-change`[\s\S]{0,500}mutable plain-data snapshot/u,
  'video-playlist docs must not promise a mutable event detail',
);
const viewerSection = (tag) => viewersReference
  .split(`## \`${tag}\``)[1]
  ?.split('\n## `')[0] ?? '';
for (const [tag, contract] of [
  ['lr-docx-viewer', /passive-document[\s\S]*form controls, custom elements and,\s+with `links="off"`, links are unwrapped[\s\S]*remote navigation\/resource\s+attributes\s+are removed, and a kept link has no `href`/u],
  ['lr-email-viewer', /passive-document[\s\S]*form controls, custom elements and,\s+with `links="off"`, links are\s+unwrapped[\s\S]*remote navigation\/resource attributes are removed,\s+and a kept link has no `href`/u],
  ['lr-html-viewer', /passive-document[\s\S]*form controls, custom elements and,\s+with `links="off"`, links\s+are unwrapped[\s\S]*remote navigation and resource\s+attributes are removed[\s\S]*a kept link has no `href`/u],
  ['lr-include', /network-silent and non-interactive[\s\S]*only resolvable same-document `#fragment` links[^.]{0,40}survive[\s\S]*Form controls and custom elements[\s\S]*unwrapped/u],
  ['lr-notebook-viewer', /passive-document[\s\S]*Form controls and custom\s+elements are unwrapped[\s\S]*removes remote navigation\/resource attributes[\s\S]*`image\/svg\+xml` output is network-silent[\s\S]*HTML and SVG anchors have no live `href`/u],
]) {
  assert.match(
    viewerSection(tag),
    contract,
    `${tag} docs must disclose the exact passive, network-silent sanitizer profile`,
  );
}
assert.match(
  viewerSection('lr-notebook-viewer'),
  /links: LyraViewerLinks = 'event'[\s\S]*cancelable `lr-link-activate` without opening anything/u,
  'notebook links must disclose the default activation policy',
);
const migration = [...artifacts].find(([file]) => file.endsWith('/llms/migration.md'))?.[1];
assert.ok(migration, 'build({ write: false }) must produce llms/migration.md');

const conversationReference = familyDoc('conversation');
const dataReference = familyDoc('data');
const markdownSharedSource = readFileSync(
  new URL('../src/components/conversation/markdown/markdown-shared.ts', import.meta.url),
  'utf8',
);
const headingItemBody = markdownSharedSource.match(
  /export interface MarkdownHeadingItem\s*{(?<body>[^}]*)}/,
)?.groups?.body;
assert.ok(headingItemBody, 'MarkdownHeadingItem must remain a declared public interface');
const headingItemKeys = [...headingItemBody.matchAll(/^\s*(?<key>[A-Za-z_$][\w$]*)\??:/gm)].map(
  ({ groups }) => groups.key,
);
const conversationLines = conversationReference.split('\n');
const headingTreeContractIndex = conversationLines.findIndex((line) =>
  line.startsWith('- `getHeadingTree()'),
);
assert.notEqual(
  headingTreeContractIndex,
  -1,
  'the authored Markdown reference must document getHeadingTree()',
);
const headingTreeContract = conversationLines
  .slice(headingTreeContractIndex, headingTreeContractIndex + 3)
  .join(' ');
assert.ok(
  headingTreeContract.includes('MarkdownHeadingItem[]') &&
    headingTreeContract.includes(`\`{ ${headingItemKeys.join(', ')} }[]\``),
  'getHeadingTree() prose must name its exported return type and exact object keys',
);

const flowCanvasSection = dataReference
  .split('## `lr-flow-canvas`')[1]
  ?.split('\n## `lr-')[0];
assert.ok(flowCanvasSection, 'the authored data reference must contain lr-flow-canvas');
const flowCanvasExample = flowCanvasSection.match(/```html\n(?<html>[\s\S]*?)\n```/)?.groups?.html;
assert.ok(flowCanvasExample, 'lr-flow-canvas must retain a canonical HTML example');
const flowCanvasElement = flowCanvasExample.match(/<lr-flow-canvas\b[\s\S]*?<\/lr-flow-canvas>/)?.[0];
assert.ok(flowCanvasElement, 'the canonical example must contain a complete lr-flow-canvas');
assert.match(
  flowCanvasElement,
  /<lr-flow-controls\b[^>]*slot="bottom-start"[^>]*><\/lr-flow-controls>/,
  'the canonical flow controls must be assigned inside the canvas bottom-start slot',
);
assert.match(
  flowCanvasElement,
  /<lr-flow-minimap\b[^>]*slot="bottom-end"[^>]*><\/lr-flow-minimap>/,
  'the canonical minimap must be assigned inside the canvas bottom-end slot',
);

const compactFacts = readTagFacts(compactManifest(createManifestInheritanceFixture()));
assert.deepEqual(
  compactFacts.get('lr-fixture-child').cssParts.map(({ name }) => name),
  ['base', 'control'],
  'generated component docs must count inherited CSS parts from the compact manifest',
);
assert.deepEqual(
  compactFacts.get('lr-fixture-child').cssProperties.map(({ name }) => name),
  ['--lr-fixture-base-color', '--lr-fixture-child-color'],
  'generated component docs must count inherited CSS properties from the compact manifest',
);

const compoundFixtureFacts = new Map([
  ['lr-owner', {}],
  ['lr-child', {}],
]);
const compoundFixtureSections = new Map([
  ['lr-owner', { text: '## `lr-owner`\n\nCompose `<lr-child>` inside it.' }],
]);
assert.deepEqual(
  validateCompoundUsageRegistrations(
    { 'lr-owner': ['lr-child'] },
    compoundFixtureFacts,
    compoundFixtureSections,
  ),
  [],
  'compound usage metadata accepts public child tags used by the owner section',
);
assert.deepEqual(
  validateCompoundUsageRegistrations(
    { 'lr-owner': ['lr-owner', 'lr-child', 'lr-child', 'lr-missing'] },
    compoundFixtureFacts,
    compoundFixtureSections,
  ),
  [
    'compound usage owner `lr-owner` cannot list itself as a related tag',
    'compound usage owner `lr-owner` does not use `lr-owner` in its authored section',
    'compound usage owner `lr-owner` lists `lr-child` more than once',
    'compound usage owner `lr-owner` refers to unknown tag `lr-missing`',
    'compound usage owner `lr-owner` does not use `lr-missing` in its authored section',
  ],
  'compound usage metadata fails closed on self, duplicate, fictional, and stale tags',
);

// A component's generated llms/components/<tag>.md is built from ONLY its own section text (see
// buildComponentFile) -- never the family preamble and never a different tag's own section -- so a
// positional "see the X note above/below" reference that reads fine in the authored llms/<family>.md
// can still dangle once split. findDanglingPositionalReferences() is the fail-closed generator lint
// against exactly that regression; build() itself must refuse to build when one survives.
const [resolvedTagReferenceSection] = splitSections(
  '## `lr-owner`\n\n' +
    'See `<lr-owner>`\'s own note above for the guard snippet.\n\n' +
    'Guard snippet: filter on `event.target`.\n',
);
assert.deepEqual(
  findDanglingPositionalReferences(resolvedTagReferenceSection),
  [],
  'a positional reference to the same tag\'s own section is never dangling',
);
const [danglingTagReferenceSection] = splitSections(
  '## `lr-widget`\n\n' +
    'See `<lr-other-widget>`\'s own note above for the guard snippet.\n',
);
assert.deepEqual(
  findDanglingPositionalReferences(danglingTagReferenceSection),
  [
    '`lr-widget`: "<lr-other-widget>`\'s own note above" points above at `lr-other-widget`\'s own ' +
      'section, which is a different section and will not be present in this component\'s ' +
      'generated llms/components/*.md file. Inline the referenced text or link to the published ' +
      'llms/components/lr-other-widget.md instead of a positional "above".',
  ],
  'a positional reference naming a different tag\'s own section is dangling once split',
);
// A third shape carries no "above"/"below" at all: "this file's `<lr-other>` ... section" reads
// fine while the whole authored llms/<family>.md is open, but is exactly as dangling once split --
// this is the exact rewording (dropping the literal word "above") that let one instance of shape 1
// slip past review once already.
const [resolvedSameFileSectionSection] = splitSections(
  '## `lr-owner`\n\n' +
    'The full semantics are in this file\'s `lr-owner` section\'s own **Properties** list.\n',
);
assert.deepEqual(
  findDanglingPositionalReferences(resolvedSameFileSectionSection),
  [],
  'a "this file\'s ... section" reference naming the same tag\'s own section is never dangling',
);
const [danglingSameFileSectionSection] = splitSections(
  '## `lr-widget`\n\n' +
    'The full semantics are in this file\'s `lr-other-widget` section\'s own **Properties** list.\n',
);
assert.deepEqual(
  findDanglingPositionalReferences(danglingSameFileSectionSection),
  [
    '`lr-widget`: "this file\'s `lr-other-widget` section" points at `lr-other-widget`\'s own ' +
      'section via "this file\'s ... section", which is a different section and will not be ' +
      'present in this component\'s generated llms/components/*.md file. Inline the referenced ' +
      'text or link to the published llms/components/lr-other-widget.md instead.',
  ],
  'a "this file\'s ... section" reference naming a different tag\'s own section is dangling once split',
);
const [resolvedNoteReferenceSection] = splitSections(
  '## `lr-widget`\n\n' +
    'The gizmo prop has an unusual default; see the gizmo-defaulting note below.\n\n' +
    'Gizmo defaulting: the default is derived from the ambient locale.\n',
);
assert.deepEqual(
  findDanglingPositionalReferences(resolvedNoteReferenceSection),
  [],
  'a positional note reference whose key word recurs later in the same section is resolved',
);
const [danglingNoteReferenceSection] = splitSections(
  '## `lr-widget`\n\n' +
    'The widget renders eagerly; see the torque-calibration note below.\n',
);
assert.deepEqual(
  findDanglingPositionalReferences(danglingNoteReferenceSection),
  [
    '`lr-widget`: "the torque-calibration note below" refers below to a note/section whose key ' +
      'word(s) [torque, calibration] appear nowhere else in this section -- inline the referenced ' +
      'text instead of a positional "below".',
  ],
  'a positional note reference whose key word appears nowhere else is dangling',
);
for (const [family] of FAMILIES) {
  for (const section of splitSections(familyDoc(family))) {
    assert.deepEqual(
      findDanglingPositionalReferences(section),
      [],
      `llms/${family}.md "${section.title}" must carry no positional reference that dangles once split`,
    );
  }
}

assert.match(
  migration,
  /^<!-- GENERATED from scripts\/fixtures\/component-inventory\.json/m,
);
assert.match(migration, /The codemod changes only `exact` and `rewritten`/);
assert.match(migration, /The JSON migration report records every rewrite and warning/);
assert.match(migration, /npx --package @aceshooting\/lyra-ui@<version> lyra-ui-migrate --check/);
assert.doesNotMatch(migration, /pnpm migrate-wa/, 'consumer migration docs must use the published CLI');
assert.match(migration, /`@aceshooting\/lyra-ui\/all\.js`/);
assert.match(migration, /root-excluded targets receive granular registration imports/);
assert.match(migration, /`OPTIONAL_PEER_REQUIRED`/);
assert.match(
  migration,
  /`BEHAVIOR_REVIEW_REQUIRED`[\s\S]*registerIconLibrary\('default', \{ resolver \}\)/u,
  'generated migration guidance must expose the icon-name vocabulary review and its remedy',
);
const builtInIconNames = readBuiltInIconNames();
assert.ok(builtInIconNames.length >= 21, 'BUILTIN_ICON_PATHS must expose all built-in icons');
for (const iconName of builtInIconNames) {
  assert.ok(
    migration.includes(`\`${iconName}\``),
    `generated migration guidance must list built-in icon \`${iconName}\``,
  );
}
assert.match(
  migration,
  /registerBootstrapIconLibrary\(\{ name: 'default' \}\)[\s\S]*icon-library-bootstrap\.js/u,
  'generated migration guidance must name the Bootstrap Icons preset for Shoelace icon names',
);
assert.match(migration, /`REGISTRATION_CLOSURE_REQUIRED`/);
assert.match(migration, /`@awesome\.me\/webawesome` and `@awesome\.me\/webawesome-pro`/);
assert.match(migration, /standalone CSS/);
assert.match(migration, /Shoelace relationships are classified independently/);
assert.doesNotMatch(migration, /review ledger|reviewed independently|reviewed and recorded/);
assert.doesNotMatch(migration, /lyra-v7|Migrating Lyra 7 defaults/);
const classifications = ['exact', 'rewritten', 'warning-required', 'conceptual-only', 'unsupported'];
for (const [label, upstream] of [
  ['Web Awesome', 'webawesome'],
  ['Shoelace', 'shoelace'],
]) {
  const mappings = inventory.mappings.filter((mapping) => mapping.upstream === upstream);
  const counts = Object.fromEntries(
    classifications.map((classification) => [
      classification,
      mappings.filter((mapping) => mapping.classification === classification).length,
    ]),
  );
  assert.ok(
    migration.includes(
      `| ${label} | ${counts.exact} | ${counts.rewritten} | ${counts['warning-required']} | ` +
        `${counts['conceptual-only']} | ${counts.unsupported} | ${counts.exact + counts.rewritten} | ` +
        `${counts['warning-required'] + counts['conceptual-only'] + counts.unsupported} |`,
    ),
  );
}
assert.match(
  migration,
  /\| `<sl-resize-observer>` \| `<lr-resize-observer>` \| `warning-required` \| Manual: Lyra freezes the entries array into an immutable snapshot at dispatch time; migrated code that mutates the array in place must create its own copy\. \|/,
);
for (const [tag, target, effect] of [
  ['wa-mutation-observer', 'lr-mutation-observer', 'Lyra freezes the mutationList array'],
  ['sl-mutation-observer', 'lr-mutation-observer', 'Lyra freezes the mutationList array'],
  ['wa-tag-input', 'lr-token-input', 'value reads back a frozen readonly list'],
  ['wa-video-playlist', 'lr-video-playlist', 'lr-video-change also reports that no video is selected'],
]) {
  assert.ok(migration.includes(`| \`<${tag}>\` | \`<${target}>\` | \`warning-required\` | Manual: ${effect}`), tag);
}
assert.match(
  migration,
  /\| `<wa-popover>`[^\n]*Automatic:[^\n]*Move virtual anchors to virtualElement/u,
  'the notes of an automatic mapping reach the guide',
);
assert.match(
  migration,
  /\| `<wa-data-grid>` \| `<lr-data-grid>` \| `warning-required` \| Manual: Lyra snapshots collection inputs and event details synchronously into frozen readonly values,/,
);
assert.match(
  migration,
  /\| `<wa-accordion>` \| `<lr-accordion>` \| `warning-required` \| Manual: Lyra snapshots each expand\/collapse event detail into a frozen readonly value at dispatch time/,
  'accordion migration guidance must expose the immutable event-detail contract',
);
assert.doesNotMatch(
  migration,
  /wa-accordion[^\n]*legacy direct <lr-details>/u,
);
// Web Awesome 3.16 stopped documenting `wa-page` `visiblePixelsInViewport()`, so its reviewed
// method-edge divergence no longer applies and the page migrates without that warning.
assert.doesNotMatch(
  migration,
  /\| `<wa-page>` \| `<lr-page>` \| `warning-required` \| Manual: Lyra returns a finite 0 for null/u,
  'the retired wa-page method-edge warning stays gone',
);
assert.match(
  migration,
  /\| `<wa-page>` \| `<lr-page>` \| `exact` \| Automatic: tag and supported side-effect registration import\./u,
  'page migrates automatically once the pinned upstream no longer documents the method edge',
);
assert.match(migration, /\| `<wa-include>` \| `<lr-include>` \| `warning-required` \| Manual:/);
assert.doesNotMatch(migration, /mechanical tag\/import rename|Documented 1:1 mirrors/);

const documentedSources = migration
  .split('\n')
  .map((line) => line.match(/^\| `<((?:wa|sl)-[a-z0-9-]+)>` \|/)?.[1])
  .filter(Boolean)
  .sort();
assert.deepEqual(
  documentedSources,
  inventory.mappings.map((mapping) => mapping.upstreamTag).sort(),
  'migration.md must document every inventory mapping exactly once',
);

assert.deepEqual(TYPE_ONLY_DECLARATION_PEERS, {
  react: '@aceshooting/lyra-ui/custom-elements-jsx',
  svelte: '@aceshooting/lyra-ui/svelte',
  vue: '@aceshooting/lyra-ui/vue',
});

const full = [...artifacts].find(([file]) => file.endsWith('/llms-full.txt'))?.[1];
const tokens = [...artifacts].find(([file]) => file.endsWith('/llms/tokens.md'))?.[1];
const peers = [...artifacts].find(([file]) => file.endsWith('/llms/peers.md'))?.[1];
const index = [...artifacts].find(([file]) => file.endsWith('/llms/index.md'))?.[1];
const table = [...artifacts].find(([file]) => file.endsWith('/llms/components/lr-table.md'))?.[1];
const streamingText = [...artifacts].find(([file]) => file.endsWith('/llms/components/lr-streaming-text.md'))?.[1];
const compoundReferences = Object.fromEntries(
  Object.keys(COMPOUND_USAGE_REGISTRATIONS).map((tag) => [
    tag,
    [...artifacts].find(([file]) => file.endsWith(`/llms/components/${tag}.md`))?.[1],
  ]),
);
assert.ok(tokens, 'build({ write: false }) must produce llms/tokens.md');
assert.ok(full, 'build({ write: false }) must produce llms-full.txt');
assert.match(
  full,
  /Before upgrading, read the\s+package's \[CHANGELOG\.md\]\(\.\/CHANGELOG\.md\)/u,
  'the package-root llms-full reference must resolve CHANGELOG.md beside itself',
);
assert.doesNotMatch(
  full,
  /\[CHANGELOG\.md\]\(\.\.\/CHANGELOG\.md\)/u,
  'llms-full must not retain shared.md\'s directory-relative changelog path',
);
assert.match(
  sharedReference,
  /\[CHANGELOG\.md\]\(\.\.\/CHANGELOG\.md\)/u,
  'the authored llms/shared.md link must remain correct in its own directory context',
);
assert.ok(peers, 'build({ write: false }) must produce llms/peers.md');
// A tag satisfied by any one peer group names the other groups in each of its peer rows and header.
assert.match(peers, /^\| `xlsx` \| [^|]+ \| `lr-data-view`, `lr-spreadsheet-viewer` \(or `fflate` \+ `saxes`\) \|$/mu);
assert.match(peers, /^\| `fflate` \| [^|]+ \| `lr-spreadsheet-viewer` \(or `xlsx`\) \|$/mu);
assert.match(peers, /^\| `saxes` \| [^|]+ \| `lr-spreadsheet-viewer` \(or `xlsx`\) \|$/mu);
assert.match(
  [...artifacts].find(([file]) => file.endsWith('/llms/components/lr-spreadsheet-viewer.md'))?.[1] ?? '',
  /^- \*\*Optional peers\*\* any one of `fflate` \+ `saxes`; `xlsx` — see `llms\/peers\.md`$/mu,
);
assert.ok(index, 'build({ write: false }) must produce llms/index.md');
assert.ok(headingAnchors(index).has('library-wide-topics'));
assert.ok(primaryFixtureFile.includes('](../index.md#library-wide-topics)'));
assert.ok(primaryFixtureFile.includes('](../shared/imports-and-registration.md)'));
const sharedArtifact = [...artifacts].find(([file]) => file.endsWith('/llms/shared.md'))?.[1];
const shortIndex = [...artifacts].find(([file]) => file.endsWith('/llms.txt'))?.[1];
{
  const guide = (name) => readFileSync(new URL(`../llms/shared/${name}.md`, import.meta.url), 'utf8');
  const published = JSON.parse(readFileSync(new URL('./fixtures/shared-guide-anchors.json', import.meta.url), 'utf8')).anchors;
  assert.deepEqual([...headingAnchors('### Catalogs: `<locale>/<family>.js`')], ['catalogs-localefamilyjs']);
  const links = [...sharedArtifact.matchAll(/^\[([a-z0-9-]+)\.md\]\(\.\/shared\/\1\.md#(\S+)\)$/gmu)];
  for (const [, name, anchor] of links) assert.ok(headingAnchors(guide(name)).has(anchor), `${name}.md has #${anchor}`);
  const anchors = new Set([...headingAnchors(sharedArtifact), ...[...sharedArtifact.matchAll(/<a id="([^"]+)">/gu)].map((match) => match[1])]);
  assert.deepEqual(published.filter((anchor) => !anchors.has(anchor)), [], 'llms/shared.md keeps every published anchor');
  assert.equal(links.length, headingAnchors(sharedArtifact).size - 1, 'every section heading has its link');
  assert.match(sharedArtifact, /^\[token-contracts\.md\]\(\.\/shared\/token-contracts\.md#elevation\)$/mu, 'the guide with the text, not one that points to it');
  assert.throws(() => buildSharedIndex(guide, [...published, 'a-lost-anchor']), /loses published anchors: a-lost-anchor/u);
  const packageDir = fileURLToPath(new URL('..', import.meta.url));
  assert.ok(readAuthoredDoc(packageDir, 'llms/shared.md').includes('Every public `lr-*` component records a status'), 'checks read the text, not the index');
}
for (const [topic] of SHARED_TOPICS) {
  assert.ok(shortIndex?.includes(`./llms/shared/${topic}.md`), `generated llms.txt must expose the ${topic} route`);
}
{
  // The headline and llms.txt family counts are lyra-ui's own tags, the number every other surface
  // states; companion-package tags are named with their package instead of inflating the total.
  const ownTags = JSON.parse(readFileSync(new URL('../custom-elements.json', import.meta.url), 'utf8')).modules
    .flatMap((mod) => mod.declarations ?? []).filter((decl) => decl.customElement && decl.tagName).length;
  assert.match(index, new RegExp(`^${ownTags} lyra-ui custom elements plus 5 companion-package elements \\(\`lr-docx-editor\` from \`@aceshooting/lyra-docs\`, \`lr-xlsx-editor\` from \`@aceshooting/lyra-docs\`, \`lr-gen-view\` from \`@aceshooting/lyra-gen\`, \`lr-gen-devtools\` from \`@aceshooting/lyra-gen\`, \`lr-live-chat\` from \`@aceshooting/lyra-live\`\\)`, 'mu'));
  const familyCounts = [...shortIndex.matchAll(/^- \*\*[^*]+\*\* \(`components\/[a-z-]+\/`, (\d+)\)/gmu)].map((match) => Number(match[1]));
  assert.equal(familyCounts.reduce((sum, count) => sum + count, 0), ownTags, 'llms.txt family counts must add up to the lyra-ui tag count');
  assert.match(shortIndex, /`lr-docx-editor` \(`@aceshooting\/lyra-docs`\)/u);
  // An exact custom-property rename is rewritten by lyra-ui-migrate, so the reference must not call it report-only.
  assert.match(migration, /\| css-property \| `--lr-callout-border` \| --lr-callout-border-color \| Rewritten; custom properties inherit/u);
  assert.match(migration, /\| locale-key \| `fileSizeUnitKb` \| No replacement \| Reported only\./u);
}
for (const oldHeading of [
  '## Component status, versioning, and deprecation',
  '## Importing and registering components',
  '## Theming and design tokens',
  '## Optional native styles and CSS utilities',
  '## Localization: `locale`, `strings`, and the locale runtime',
  '## When no component fits, file it',
  '## Exported TypeScript contracts',
  '### Host accessible names and compatibility properties',
]) {
  assert.equal(sharedReference.split(oldHeading).length - 1, 1, `${oldHeading} must remain in the combined text`);
}
const focusedStyles = readFileSync(new URL('../llms/shared/styles-and-tokens.md', import.meta.url), 'utf8');
const nativeStyles = readFileSync(new URL('../llms/shared/native-styles-and-utilities.md', import.meta.url), 'utf8');
assert.match(focusedStyles, /^### Optional native styles and CSS utilities$/mu,
  'the old focused style-guide anchor must route to the new native guide');
assert.match(focusedStyles, /\]\(\.\/native-styles-and-utilities\.md#optional-native-styles-and-css-utilities\)/u);
assert.match(nativeStyles, /^## Optional native styles and CSS utilities$/mu);
const focusedTesting = readFileSync(new URL('../llms/shared/testing-and-utilities.md', import.meta.url), 'utf8');
const focusedEvents = readFileSync(new URL('../llms/shared/events-and-types.md', import.meta.url), 'utf8');
for (const [guide, destination, heading, anchor] of [
  [focusedStyles, 'token-contracts', '### The colour ramp and the semantic grid', 'the-colour-ramp-and-the-semantic-grid'],
  [focusedStyles, 'theme-runtime', '### Style runtime — @aceshooting/lyra-ui/theme.js', 'style-runtime--aceshootinglyra-uithemejs'],
  [focusedTesting, 'utilities', '## Shared helpers: `utilities/`', 'shared-helpers-utilities'],
]) {
  assert.ok(guide.includes(`\n${heading}\n`), `retain the original #${anchor} anchor`);
  assert.ok(guide.includes(`](./${destination}.md#${anchor})`), `link to the focused ${destination} guide`);
  assert.equal(sharedReference.split(`\n${heading}\n`).length, 2, `keep exactly one ${heading} on the combined route`);
  assert.ok(!sharedReference.includes(`/${destination}.md#`), `keep ${destination} anchors local in the combined guide`);
}
assert.ok(focusedEvents.includes('\n## Exported TypeScript contracts\n'), 'retain the exported contracts heading on events-and-types.md');
for (const [destination, firstContract] of [
  ['data-and-ai-contracts', '- **`data-sources-contracts`**'],
  ['runtime-and-component-contracts', '- **`autoloader-contracts`**'],
]) {
  assert.ok(focusedEvents.includes(`](./${destination}.md)`), `events-and-types.md must link to ${destination}.md`);
  assert.ok(!focusedEvents.includes(firstContract), `events-and-types.md must not duplicate ${firstContract}`);
  assert.ok(sharedReference.includes(firstContract), `the combined text must retain ${firstContract}`);
  assert.ok(!sharedReference.includes(`./${destination}.md`), `the combined text must not leave ${destination}.md pointers`);
}
assert.doesNotMatch(sharedReference, /<!-- focused-[a-z-]+:(?:start|end) -->/u);
assert.ok(sharedReference.indexOf('## Theming and design tokens') <
  sharedReference.indexOf('## Optional native styles and CSS utilities'));
assert.ok(sharedReference.indexOf('## Optional native styles and CSS utilities') <
  sharedReference.indexOf('## Localization: `locale`, `strings`, and the locale runtime'));
assert.ok(sharedReference.includes('`native.css` places its rules in `lr-base`'),
  'the combined guide must retain the native stylesheet contract');
assert.ok(table, 'build({ write: false }) must produce per-tag component docs');
assert.ok(streamingText, 'build({ write: false }) must produce lr-streaming-text docs');
for (const [tag, reference] of Object.entries(compoundReferences)) {
  assert.ok(reference, `build({ write: false }) must produce ${tag} docs`);
  const generatedHeader = reference.split('\n---\n', 1)[0];
  const documentedRegistrationTags = [...generatedHeader.matchAll(
    /import '@aceshooting\/lyra-ui\/components\/(lr-[a-z0-9-]+)\.js';/gu,
  )].map((match) => match[1]);
  assert.deepEqual(
    documentedRegistrationTags,
    [tag, ...COMPOUND_USAGE_REGISTRATIONS[tag]],
    `${tag} docs must publish the complete owner + consumer-supplied child registration closure`,
  );
  assert.match(
    generatedHeader,
    /usage-only, not registration dependencies/,
    `${tag} docs must not misclassify consumer-supplied children as owner module dependencies`,
  );
}

// Real multi-tag sections deduplicate against the actual authored sources, not only the synthetic
// fixture above: `lr-combobox` / `lr-option` share one authored section (llms/forms.md), and
// `lr-app-rail` / `lr-app-rail-item` / `lr-app-rail-group` share another (llms/layout.md).
const combobox = [...artifacts].find(([file]) => file.endsWith('/llms/components/lr-combobox.md'))?.[1];
const option = [...artifacts].find(([file]) => file.endsWith('/llms/components/lr-option.md'))?.[1];
assert.ok(combobox && option, 'build({ write: false }) must produce both combobox docs');
assert.match(combobox, /^---$/m, 'the primary tag of a shared section keeps its full body');
assert.doesNotMatch(option, /^---$/m, 'a secondary tag of a shared section carries no body separator');
assert.match(
  option,
  /- \*\*Documented with\*\* `lr-combobox`: see \[lr-combobox\.md\]\(\.\/lr-combobox\.md\)\./,
  'a secondary tag file points at the primary tag\'s published file',
);
assert.ok(
  option.length < combobox.length,
  'a secondary tag file must be far smaller than the primary file carrying the shared prose',
);
const appRail = [...artifacts].find(([file]) => file.endsWith('/llms/components/lr-app-rail.md'))?.[1];
const appRailItem = [...artifacts].find(([file]) => file.endsWith('/llms/components/lr-app-rail-item.md'))?.[1];
const appRailGroup = [...artifacts].find(([file]) => file.endsWith('/llms/components/lr-app-rail-group.md'))?.[1];
assert.ok(appRail && appRailItem && appRailGroup, 'build({ write: false }) must produce every lr-app-rail tag');
assert.match(appRail, /^---$/m);
for (const secondary of [appRailItem, appRailGroup]) {
  assert.doesNotMatch(secondary, /^---$/m);
  assert.match(
    secondary,
    /- \*\*Documented with\*\* `lr-app-rail`: see \[lr-app-rail\.md\]\(\.\/lr-app-rail\.md\)\./,
  );
}
// The concatenated single-file reference is unaffected by the per-tag split: it still carries the
// shared section's full body exactly once (build() pushes section.text per family, not per tag).
assert.equal((full.match(/## `lr-combobox` \/ `lr-option`/g) ?? []).length, 1);

assert.match(index, /components\/lr-table\.js/);
assert.doesNotMatch(index, /path is NOT `components\/<tag>\/`/);
// Companion entries list their full companion package import path, never a fake lyra-ui alias.
for (const [tag, importPath] of [
  ['lr-docx-editor', '@aceshooting/lyra-docs/docx/editor'],
  ['lr-xlsx-editor', '@aceshooting/lyra-docs/xlsx/editor'],
  ['lr-gen-view', '@aceshooting/lyra-gen/gen-view.js'],
  ['lr-gen-devtools', '@aceshooting/lyra-gen/devtools.js'],
  ['lr-live-chat', '@aceshooting/lyra-live/live-chat.js'],
]) {
  assert.ok(index.includes(`- \`${tag}\` · ${importPath} ·`), `index must list ${tag} with ${importPath}`);
  assert.ok(!index.includes(`- \`${tag}\` · ${tag}.js`), `index must not emit fake ${tag}.js alias`);
}
assert.match(index, /^## Document & file viewers — `components\/viewers\/` \(\d+ \+ 2 companions\)$/mu);
assert.match(index, /^## Agent tooling, tool calls & evaluation — `components\/agent-tools\/` \(\d+ \+ 3 companions\)$/mu);
// No generated index summary may be corrupted by mid-tag strips, stray `--` hyphens, or `e.g.` cuts.
for (const line of index.split('\n').filter((entry) => entry.startsWith('- `lr-'))) {
  assert.doesNotMatch(line, / — (?:chart>|core>|- )/u, `corrupted summary prefix: ${line}`);
  assert.doesNotMatch(line, /\be\.g\.$/u, `truncated at e.g.: ${line}`);
}
assert.match(table, /import '@aceshooting\/lyra-ui\/components\/lr-table\.js';/);
assert.match(table, /components\/data\/table\/table\.class\.js/);
assert.match(
  table,
  /\[CHANGELOG\.md\]\(\.\.\/\.\.\/CHANGELOG\.md\)/u,
  'every generated component reference must link chronological release history',
);
// lr-table's family (data) currently carries no "Breaking changes" section; the charts family does.
const chartReference = [...artifacts].find(([file]) => file.endsWith('/llms/components/lr-chart.md'))?.[1];
assert.match(
  chartReference,
  /family-wide breaking-change summaries: \[\w+\]\(https:\/\/github\.com\/aceshooting\/lyra-ui\/blob\/main\/packages\/lyra-ui\/llms\/\w+\.md\)/u,
  'generated component references must expose their linked family-wide breaking-change summaries',
);
assert.match(
  streamingText,
  /- \*\*Optional peers\*\* `dompurify`, `marked`; `katex`, `shiki` only for extra features — see `llms\/peers\.md`/,
  'transitive peers must follow the double-quoted side-effect lr-streaming-text → lr-markdown registration edge',
);

assert.match(
  tokens,
  /^<!-- GENERATED from scripts\/fixtures\/token-docs\.generated\.json/m,
);
// Keep the complete shared token inventory visible in the generated reference.
assert.match(tokens, /## Direct theme-backed tokens \(289\)/);
assert.ok(tokens.includes('| `--lr-form-control-font-size` | `--lr-theme-form-control-font-size` | `var(--lr-font-size-m)` | — |'));
assert.match(tokens, /## Derived and fixed tokens \(82\)/);
assert.match(tokens, /\*\*Palette outputs\.\*\* `theme\.css` and `theme-core\.css` also declare the chart roles/);
// A --lr-theme-* hook that only a component custom property reads is still listed.
assert.match(tokens, /## Component theme inputs \(\d+\)/);
assert.ok(tokens.includes('`--lr-form-control-font-size`') && tokens.includes('outside the document token layer'),
  'llms/tokens.md must document that the eight --lr-form-control-* outputs resolve on hosts rather than :root');
const hostReadSection = tokens.slice(
  tokens.indexOf('## Inputs read on the host'),
  tokens.indexOf('## Component theme inputs'),
);
for (const hostInput of [
  '--lr-theme-font-weight-light',
  '--lr-theme-heading-letter-spacing',
  '--lr-theme-scroll-region-hover-outline-color',
  '--lr-theme-scroll-region-hover-outline-width',
  '--lr-theme-scrollbar-color',
  '--lr-theme-scrollbar-gutter',
  '--lr-theme-scrollbar-width',
  '--lr-theme-surface-blur',
  '--lr-theme-surface-glass-dark-share',
  '--lr-theme-surface-highlight',
  '--lr-theme-surface-opacity',
  '--lr-theme-surface-saturation',
]) {
  assert.ok(hostReadSection.includes(`\`${hostInput}\``), `Inputs read on the host must include ${hostInput}`);
}
assert.ok(tokens.includes('| `--lr-theme-icon-stroke-width` | `lr-icon` | `--lr-icon-stroke-width` |'));
assert.ok(tokens.includes('| `--lr-theme-progress-ring-track-width` | `lr-progress-ring` | `--lr-progress-ring-track-width` |'));
// The effective Shadcn defaults keep decorative edges separate from control borders.
assert.equal(
  tokens.split('\n').find(line => line.startsWith('| `--lr-color-border-subtle` |')),
  '| `--lr-color-border-subtle` | `--lr-theme-color-surface-border-subtle` | `color-mix(in srgb, #e5e5e5 var(--_lr-subtle-mix,100%), var(--lr-color-border))` | dark: `var(--_lr-preference-control-color, var(--lr-theme-color-surface-border-subtle, color-mix(in srgb, rgb(255 255 255 / 0.1) var(--_lr-subtle-mix,100%), var(--lr-color-border))))`<br>forcedColors: `ButtonText` |',
);
assert.match(tokens, /Aliases and computed values still follow/);
assert.match(tokens, /fixed contract constants are intentionally\nnot theme inputs/);
assert.doesNotMatch(tokens, /Each reads one `--lr-theme-\*` input/);
assert.match(tokens, /\| `--lr-color-brand` \| `var\(--lr-color-brand-fill-loud\)` \| forcedColors: `LinkText` \|/);
assert.match(tokens, /\| `--lr-mask-opaque` \| `#000` \| — \|/);
assert.equal(
  tokens.split('\n').find(line => line.startsWith('| `--lr-color-surface` |')),
  '| `--lr-color-surface` | `--lr-theme-color-surface-default` | `#ffffff` | dark: `var(--lr-theme-color-surface-default, #0a0a0a)`<br>forcedColors: `Canvas` |',
);

assert.ok(peers.includes(`All ${totalPeerCount} peers are **optional**`));

// lr-phone-input's only reachable mention of libphonenumber-js is a JSDoc @example
// (`import('libphonenumber-js/min')`) showing a consumer-built adapter -- it must not attribute
// the peer, matching the prose immediately above the table that says it never imports the peer.
assert.doesNotMatch(
  peers,
  /\| `libphonenumber-js` \|[^\n]*`lr-phone-input`/,
  'a JSDoc @example must never attribute an optional peer to the component that documents it',
);
assert.match(
  peers,
  /^\| `libphonenumber-js` \| [^|]+ \| consumer-supplied adapter passed to `loadLibphonenumberAdapter\(\)`/mu,
  'libphonenumber-js must describe its consumer-supplied adapter role instead of not-referenced',
);
assert.match(
  peers,
  /^\| `@aceshooting\/lyra-translations` \| [^|]+ \| opt-in non-English locale catalogs .*`loadLyraLocale\(\)`/mu,
  '@aceshooting/lyra-translations must describe its opt-in locale catalog role instead of not-referenced',
);
assert.doesNotMatch(
  peers,
  /_\(not referenced by any component\)_/u,
  'every optional peer in package.json must have a documented role in llms/peers.md',
);
assert.ok(peers.includes(`**Framework declaration peers (${Object.keys(TYPE_ONLY_DECLARATION_PEERS).length}).**`));
assert.ok(peers.includes(`**Component-loaded peers (${componentPeerCount}).**`));

for (const [peer, entry] of Object.entries(TYPE_ONLY_DECLARATION_PEERS)) {
  const row = peers
    .split('\n')
    .find((line) => line.startsWith(`| \`${peer}\` |`));
  assert.ok(row, `${peer} must have an optional-peer row`);
  assert.ok(row.includes(`type-only \`${entry}\` entry`));
  assert.doesNotMatch(row, /not referenced by any component/);
}

assert.match(
  peers,
  /Those entry points emit empty\nJavaScript, no component imports these frameworks, and Lyra ships no runtime wrapper\./,
);

console.log('LLM peer classification tests passed.');

// `lr-lite-chart` exists precisely to avoid the Chart.js peers -- its own prose says so -- yet the
// peers table listed it under all four, and the generated per-component header inherited that. The
// attribution walker follows a tag's real module graph, which is right, but its regex could not
// tell `import type { ... } from './chart.class.js'` from a value import. TypeScript erases the
// former entirely, so lite-chart never reaches chart.js at runtime. The effect inverted the very
// choice the component exists to offer: a bundle-conscious reader greps that header.
const liteChart = [...artifacts].find(
  ([file]) => file.endsWith('/llms/components/lr-lite-chart.md'),
)?.[1];
assert.ok(liteChart, 'build({ write: false }) must produce lr-lite-chart docs');

assert.match(
  liteChart,
  /- \*\*Optional peers\*\* none/,
  'lr-lite-chart reaches chart.js only through an erased `import type`, so it has no runtime peers',
);
for (const peer of ['chart.js', 'chartjs-plugin-zoom', 'chartjs-plugin-datalabels', 'chartjs-plugin-annotation']) {
  assert.ok(
    !new RegExp(`\\| \`${peer.replace('.', '\\.')}\` \\|[^\\n]*lr-lite-chart`).test(peers),
    `the peers table must not attribute ${peer} to lr-lite-chart`,
  );
}

// The control: lr-chart imports the loaders for real, so it must still be attributed.
assert.ok(
  /\| `chart\.js` \|[^\n]*`lr-chart`/.test(peers),
  'lr-chart genuinely imports chart.js and must stay attributed',
);

// A part's reference line points at the tokens whose descriptions name it, in any spelling.
assert.deepEqual(
  partTokenGroups({
    cssParts: [{ name: 'body' }, { name: 'header' }, { name: 'unused' }],
    cssProperties: [
      { name: '--lr-x-max-height', description: 'Scroll cap applied to `body`.' },
      { name: '--lr-x-badge-bg', description: 'Badge background in `[part="header"]`.' },
      { name: '--lr-x-header-color', description: 'Color of ::part(header) text.' },
      { name: '--lr-x-other', description: 'Mentions nobody, not even body.' },
    ],
  }),
  [
    { part: 'body', tokens: ['--lr-x-max-height'] },
    { part: 'header', tokens: ['--lr-x-badge-bg', '--lr-x-header-color'] },
  ],
);
assert.match(
  buildComponentFile(
    'lr-part-fixture',
    { tags: ['lr-part-fixture'], text: '## `lr-part-fixture`\n\nFixture.' },
    new Map([['lr-part-fixture', {
      family: 'forms', className: 'LyraPartFixture', importPath: '@aceshooting/lyra-ui/components/lr-part-fixture.js',
      status: 'stable', since: '1.0.0', deprecations: [],
      cssParts: [{ name: 'body' }], cssProperties: [{ name: '--lr-part-fixture-gap', description: 'Gap inside `body`.' }],
    }]]),
    new Map(),
  ),
  /^- \*\*Tokens by part\*\* \(prefer these over a `::part\(\)` rule\) `body`: `--lr-part-fixture-gap`$/mu,
);
assert.equal(indexGzipLabel({ gzip: { status: 'measured', bytes: 30469 } }), ' · ~30 KiB gzip');
assert.equal(indexGzipLabel({ gzip: { status: 'measured', bytes: 100 } }), ' · ~1 KiB gzip');
assert.equal(indexGzipLabel({ gzip: { status: 'skipped' } }), '');
assert.equal(indexGzipLabel(undefined), '');

// Headings and links inside a fence are code, whatever fence the author used.
for (const [open, close] of [['```md', '```'], ['~~~', '~~~'], ['````md\n```', '```\n````'], ['  ```', '  ```']]) {
  const fencedBlock = `${open}\n## Not a section\n[a](./x.md)\n${close}`;
  const document = `## First\n\n${fencedBlock}\n\n## Second\n\n[b](./x.md)\n`;
  assert.deepEqual(splitSections(document).map((section) => section.title), ['First', 'Second'], open);
  assert.deepEqual([...splitSharedSections(document, 'fixture.md').keys()], ['First', 'Second'], open);
  assert.equal(relocateMarkdownLinks(document, 'llms/shared', 'llms'), document.replace('[b](./x.md)', '[b](./shared/x.md)'), open);
}

// A closing code fence takes nothing after its backticks. A line such as "``` More text" inside a
// fence does not close it, so the rest of the document renders inside out.
{
  const llmsDir = path.join(path.dirname(fileURLToPath(import.meta.url)), '..', 'llms');
  const authored = [
    ...FAMILIES.flatMap(([family]) => readFamilyDocFiles(path.dirname(llmsDir), family)
      .map((file) => path.relative('llms', file.path))),
  ];
  const sharedDir = path.join(llmsDir, 'shared');
  for (const file of (await import('node:fs')).readdirSync(sharedDir)) if (file.endsWith('.md')) authored.push(`shared/${file}`);
  const unclosed = [];
  for (const file of authored) {
    const lines = readFileSync(path.join(llmsDir, file), 'utf8').split('\n');
    let fence = null;
    lines.forEach((line, index) => {
      const marker = /^ {0,3}(`{3,}|~{3,})(.*)$/u.exec(line);
      if (!marker) return;
      if (fence === null) {
        fence = marker[1];
      } else if (marker[1][0] === fence[0] && marker[1].length >= fence.length) {
        if (marker[2].trim() === '') fence = null;
        else unclosed.push(`${file}:${index + 1}`);
      }
    });
  }
  assert.deepEqual(unclosed, [], 'a closing code fence carries trailing text, so it never closes');
}
