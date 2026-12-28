#!/usr/bin/env node
// Builds generated agent references from llms/00-preamble.md, llms/shared/*.md and the component
// sections listed in llms/<family>/order.json. A section's family must match its source directory.
// pnpm run llms writes these files.
//   llms-full.txt             single-file reference published since v1
//   llms/shared.md            index of the shared guides
//   llms/index.md             tags, imports and one-line purposes
//   llms/<family>.md          stable family routes linking to the component sections
//   llms/components/<tag>.md per-tag facts and prose, or a link to the primary sibling's prose
//   llms/tokens.md            direct theme mappings and derived/fixed tokens
//   llms/peers.md             optional peer map
//   llms/migration.md         wa-*/sl-* classifications, Lyra renames and codemod guidance
import { existsSync, mkdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import {
  NORMALIZATION_SECTIONS,
  validateLocalMigrations,
  validateMappingNormalizations,
  validateMethodEdgeParity,
} from './component-inventory.mjs';
import {
  optionalPeerAlternativesForComponent,
  optionalPeerEnhancementsForComponent,
  optionalPeersForComponent,
  runtimeModuleSpecifiers,
} from './generate-component-inventory.mjs';

/** `` `a` + `b` `` for one interchangeable peer group. */
const peerGroupText = (group) => group.map((peer) => `\`${peer}\``).join(' + ');
const peerListText = (peers) => peers.map((peer) => `\`${peer}\``).join(', ');

/** The peers `tag` needs (or its interchangeable groups), then the ones that only add to it. */
function optionalPeerLine(tag, peers) {
  if (peers.length === 0) return '- **Optional peers** none';
  const alternatives = optionalPeerAlternativesForComponent(tag, peers);
  const extras = optionalPeerEnhancementsForComponent(tag, peers) ?? [];
  const required = peers.filter((peer) => !extras.includes(peer));
  const needed = alternatives ? `any one of ${alternatives.map(peerGroupText).join('; ')}` : peerListText(required);
  const added = extras.length ? `${peerListText(extras)} only for extra features` : '';
  return `- **Optional peers** ${[needed, added].filter(Boolean).join('; ')} — see \`llms/peers.md\``;
}
import { formatDeprecationSubject } from './component-metadata.mjs';
import { expandManifestInheritance } from './manifest-compact.mjs';
import { COMPANION_MANIFESTS, mergeManifests, readCompanionManifests } from './companion-manifests.mjs';
import { isMainModule } from './is-main-module.mjs';
import { buildLyraRenameReference, escapeCell } from './lib/lyra-rename-reference.mjs';
import { readCurrentCompatibilityContextSync } from './check-published-compatibility.mjs';
import { readComponentMetadataSources, assembleComponentMetadata } from './component-metadata-source.mjs';
import { SHARED_TOPICS } from './shared-topics.mjs';
import { assembleSharedGuides, buildSharedIndex } from './lib/shared-references.mjs';
import { walk } from './lib/fs-walk.mjs';
import { createFenceTracker } from './lib/markdown-fences.mjs';
import { assembleFamilyDoc, hasFamilyDocs, readFamilyDocFiles } from './lib/family-docs.mjs';
import { THEME_SCOPE_VOCABULARY } from './theme-scope-vocabulary.generated.mjs';

export { buildLyraRenameReference, SHARED_TOPICS };
export { splitSharedSections } from './lib/shared-references.mjs';

const packageDir = path.dirname(path.dirname(fileURLToPath(import.meta.url)));
const llmsDir = path.join(packageDir, 'llms');
const read = (...p) => readFileSync(path.join(packageDir, ...p), 'utf8');

/** Human-readable family titles, in the order they appear in llms-full.txt. */
export const FAMILIES = [
  ['forms', 'Form controls & inputs'],
  ['data', 'Data display, dashboards & flow canvas'],
  ['layout', 'Layout, navigation & structure'],
  ['overlays', 'Overlays, status & feedback'],
  ['utility', 'Utilities, formatting & observers'],
  ['media', 'Media, files & maps'],
  ['charts', 'Charts'],
  ['viewers', 'Document & file viewers'],
  ['conversation', 'Conversation & chat UI'],
  ['agent-tools', 'Agent tooling, tool calls & evaluation'],
  ['retrieval', 'Retrieval, knowledge graph & grounding'],
];

// Every published page carries this line, so it names only the file to edit instead.
const GENERATED = (source) => `<!-- GENERATED from ${source} -->`;

/** Framework packages referenced only by the opt-in generated declaration entry points. */
export const TYPE_ONLY_DECLARATION_PEERS = Object.freeze({
  react: '@aceshooting/lyra-ui/custom-elements-jsx',
  svelte: '@aceshooting/lyra-ui/svelte',
  vue: '@aceshooting/lyra-ui/vue',
});

/** Optional peers consumed via opt-in utility or consumer-adapter entry points rather than direct component imports. */
export const OPT_IN_UTILITY_PEERS = Object.freeze({
  '@aceshooting/lyra-translations':
    'opt-in non-English locale catalogs (`@aceshooting/lyra-translations/<locale>.js`) or `loadLyraLocale()` (`@aceshooting/lyra-ui/locale-loader.js`)',
  'libphonenumber-js':
    'consumer-supplied adapter passed to `loadLibphonenumberAdapter()` (`@aceshooting/lyra-ui/components/forms/phone-input/phone-input.class.js`; never imported by components)',
});

/**
 * Consumer-supplied child registrations needed by the compound markup documented for an owner.
 * These are deliberately usage metadata, not component-dependency edges: importing a group stays
 * granular, while a consumer copying its authored compound example gets every tag it uses.
 */
export const COMPOUND_USAGE_REGISTRATIONS = Object.freeze({
  'lr-checkbox-group': Object.freeze(['lr-checkbox']),
  'lr-radio-group': Object.freeze(['lr-radio', 'lr-radio-button']),
  'lr-tab-group': Object.freeze(['lr-tab', 'lr-tab-panel']),
});

// ---------------------------------------------------------------------------------------------
// Manifest facts: tag -> family, declaring module, and the registration entry point to import.
// ---------------------------------------------------------------------------------------------

const PURPOSE_MAX_LENGTH = 140;

/**
 * Shorten `sentence` to at most `maxLength` characters, ending in "...". The cut lands on a word
 * boundary (a purpose never ends mid-word) and never inside an inline-code span, whose closing
 * backtick would otherwise be lost and swallow the rest of the line.
 */
export function truncatePurpose(sentence, maxLength = PURPOSE_MAX_LENGTH) {
  if (sentence.length <= maxLength) return sentence;
  const room = maxLength - 3;
  let head = sentence.slice(0, room);
  if (!/\s/u.test(sentence[room])) head = head.replace(/\s+\S*$/u, '');
  while ((head.match(/`/gu) ?? []).length % 2 === 1) head = head.slice(0, head.lastIndexOf('`'));
  return `${head.replace(/[\s,;:(\u2013\u2014-]+$/u, '')}...`;
}

const TRAILING_ABBREVIATION_RE =
  /(?:^|[\s(])(?:e\.g|i\.e|etc|vs|cf|approx|no|fig|dr|mr|ms|mrs|st|[a-z]\.[a-z])$/iu;

/**
 * First sentence of `body`, skipping periods inside inline code spans, parenthetical phrases, or
 * common abbreviations (`e.g.`, `i.e.`, `etc.`).
 */
function extractFirstSentence(body) {
  let parenDepth = 0;
  let index = 0;
  while (index < body.length) {
    const ch = body[index];
    if (ch === '`') {
      let ticks = 1;
      while (body[index + ticks] === '`') ticks += 1;
      const close = body.indexOf('`'.repeat(ticks), index + ticks);
      if (close === -1) break;
      index = close + ticks;
      continue;
    }
    if (ch === '(') parenDepth += 1;
    else if (ch === ')' && parenDepth > 0) parenDepth -= 1;
    else if (ch === '.' && parenDepth === 0) {
      const next = body[index + 1];
      if (next === undefined || /\s/u.test(next)) {
        const prefix = body.slice(0, index);
        if (!TRAILING_ABBREVIATION_RE.test(prefix)) return body.slice(0, index + 1);
      }
    }
    index += 1;
  }
  return body;
}

/**
 * One-line purpose from a class's JSDoc: drop the leading "`<lr-x>` — " restatement, unwrap the
 * source's hard line breaks, and keep the first sentence (or the first clause, when the JSDoc opens
 * with a long enumeration).
 */
export function summarize(description) {
  const flat = description.split('\n\n')[0].replace(/\s+/g, ' ').trim();
  const body = flat.replace(
    /^(?:`<lr-[a-z0-9-]+>`|<lr-[a-z0-9-]+>|`lr-[a-z0-9-]+`|lr-[a-z0-9-]+)(?:\s*[—–]\s*|\s+(?:--|-)\s+)/i,
    '',
  );
  return truncatePurpose(extractFirstSentence(body));
}

export function readTagFacts(manifest) {
  const expandedManifest = expandManifestInheritance(manifest);
  const tags = new Map();
  for (const mod of expandedManifest.modules ?? []) {
    const m = mod.path.match(/^src\/components\/([^/]+)\/([^/]+)\//);
    for (const decl of mod.declarations ?? []) {
      if (!decl.customElement || !decl.tagName) continue;
      const companion = COMPANION_MANIFESTS.find((candidate) => candidate.tags.includes(decl.tagName));
      if (companion && mod.path.startsWith(`${companion.directory}/`)) {
        // A companion element lives outside `src/components/<family>/`; its family and import path are declared once.
        tags.set(decl.tagName, {
          tag: decl.tagName,
          family: companion.family,
          className: decl.name,
          importPath: companion.tagImports?.[decl.tagName]?.importPath ?? companion.importPath,
          classImportPath: companion.tagImports?.[decl.tagName]?.classImportPath ?? companion.classImportPath,
          companionPackage: companion.package,
          companionDirectory: companion.directory,
          modulePath: mod.path,
          purpose: summarize(decl.description ?? decl.summary ?? ''),
          status: decl.status,
          since: decl.since,
          maturity: decl.maturity,
          deprecations: decl.deprecations ?? [],
          // The central deprecation records do not cover companion packages; their `@deprecated` members do.
          deprecatedMembers: [
            ...(decl.attributes ?? []).map((attribute) => ({ ...attribute, kind: 'attribute' })),
            ...(decl.members ?? []).filter((member) => member.privacy !== 'private' && member.privacy !== 'protected')
              .map((member) => ({ ...member, kind: member.kind === 'method' ? 'method' : 'property' })),
          ].filter((entry) => entry.deprecated),
          cssParts: decl.cssParts ?? [],
          cssProperties: decl.cssProperties ?? [],
        });
        continue;
      }
      if (!m) continue;
      // `foo.class.ts` declares the class; `components/lr-<tag>.ts` is the side-effect entry that
      // registers the tag — that is what a consumer imports.
      tags.set(decl.tagName, {
        tag: decl.tagName,
        family: m[1],
        className: decl.name,
        importPath: `@aceshooting/lyra-ui/components/${decl.tagName}.js`,
        classImportPath: `@aceshooting/lyra-ui/${mod.path.replace(/^src\//, '').replace(/\.ts$/, '.js')}`,
        modulePath: mod.path,
        purpose: summarize(decl.description ?? decl.summary ?? ''),
        status: decl.status,
        since: decl.since,
        maturity: decl.maturity,
        deprecations: decl.deprecations ?? [],
        cssParts: decl.cssParts ?? [],
        cssProperties: decl.cssProperties ?? [],
      });
    }
  }
  return tags;
}

// ---------------------------------------------------------------------------------------------
// Section parsing: a `## ` heading opens a section; `###` subheadings stay inside it.
// ---------------------------------------------------------------------------------------------

export function splitSections(text) {
  const lines = text.split('\n');
  const sections = [];
  const fence = createFenceTracker();
  let current = null;
  for (const line of lines) {
    const { fenced } = fence(line);
    if (!fenced && line.startsWith('## ')) {
      current = { title: line.slice(3).trim(), lines: [line], tags: [] };
      sections.push(current);
      continue;
    }
    if (!current) continue;
    current.lines.push(line);
    if (!fenced && /^#{3,} /.test(line)) current.tags.push(...(line.match(/lr-[a-z0-9-]+/g) ?? []));
  }
  for (const s of sections) {
    s.tags = [...new Set([...(s.title.match(/lr-[a-z0-9-]+/g) ?? []), ...s.tags])];
    s.text = s.lines.join('\n').replace(/\n+$/, '');
  }
  return sections;
}

// A positional "see the X note above/below" (or "<lr-other-tag>'s own ... above/below") reference
// only resolves while reading the whole assembled family reference. `buildComponentFile()` copies
// nothing but a single section's own `text` into `llms/components/<tag>.md` -- never the family
// preamble, and never a *different* section -- so a reference that reads fine in the family file
// can still dangle once split. Three shapes are checked, all deliberately narrow (a missed unusual
// phrasing is still fine prose; a false positive blocks every future `pnpm run llms`):
//   1. "<lr-other>'s own note/section/... above/below" naming a tag outside this section's own
//      `tags` -- that tag's content is never in this file, regardless of story order.
//   2. "<word(s)> note/section above/below" whose most distinctive word does not recur anywhere
//      else in this section's own text -- so there is nothing here for the reference to resolve to.
//   3. "this file's `<lr-other>` ... section" naming a tag outside this section's own `tags` --
//      unlike shapes 1-2, this phrasing carries no "above"/"below" at all (that is exactly how one
//      slipped past shapes 1-2 once already: reworded from "see the lr-graph section above" to
//      "this file's `lr-graph` section", which drops the literal word "above" while leaving the
//      same dangling cross-section reference intact). "This file" is true of the authored
//      family reference but false of the generated per-tag file the reader actually lands on.
const POSITIONAL_TAG_REFERENCE_RE =
  /<(lr-[a-z0-9-]+)>`?'s own (?:notes?|sections?|explanations?|write-?ups?|documentation|docs|discussions?|treatments?)\b[^.]{0,40}?\b(above|below)\b/gi;
const POSITIONAL_NOTE_REFERENCE_RE = /\b([\w-]+(?:[ \t]+[\w-]+)?)[ \t]+(notes?|sections?)[ \t]+(above|below)\b/gi;
const POSITIONAL_SAME_FILE_SECTION_RE = /\bthis file'?s\s+`?(lr-[a-z0-9-]+)`?'?s?\s+section\b/gi;
const POSITIONAL_REFERENCE_STOPWORDS = new Set([
  'the', 'a', 'an', 'of', 'for', 'its', 'own', 'this', 'that', 'note', 'notes', 'section',
  'sections', 'see', 'and', 'or', 'with', 'from', 'to', 'in', 'on', 'at', 'is', 'are', 'per',
  'under', 'over',
]);

function positionalReferenceCandidateWords(phrase) {
  return phrase
    .split(/[^a-z0-9]+/i)
    .filter((word) => word.length >= 3 && !POSITIONAL_REFERENCE_STOPWORDS.has(word.toLowerCase()));
}

/** @returns {string[]} human-readable problems, empty when every positional reference resolves. */
export function findDanglingPositionalReferences(section) {
  const problems = [];
  const { text } = section;
  const ownTags = new Set(section.tags);

  for (const match of text.matchAll(POSITIONAL_TAG_REFERENCE_RE)) {
    const [snippet, referencedTag, direction] = match;
    if (ownTags.has(referencedTag)) continue;
    problems.push(
      `${section.title}: "${snippet.replace(/\s+/g, ' ')}" points ${direction} at \`${referencedTag}\`'s ` +
        `own section, which is a different section and will not be present in this component's ` +
        `generated llms/components/*.md file. Inline the referenced text or link to the published ` +
        `llms/components/${referencedTag}.md instead of a positional "${direction}".`,
    );
  }

  for (const match of text.matchAll(POSITIONAL_NOTE_REFERENCE_RE)) {
    const [snippet, phraseRaw, , direction] = match;
    const words = positionalReferenceCandidateWords(phraseRaw);
    if (words.length === 0) continue;
    const resolved = words.some((word) => {
      const escaped = word.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
      const occurrences = text.match(new RegExp(`\\b${escaped}\\b`, 'gi')) ?? [];
      return occurrences.length >= 2;
    });
    if (!resolved) {
      problems.push(
        `${section.title}: "${snippet.replace(/\s+/g, ' ')}" refers ${direction} to a note/section ` +
          `whose key word(s) [${words.join(', ')}] appear nowhere else in this section -- inline the ` +
          `referenced text instead of a positional "${direction}".`,
      );
    }
  }

  for (const match of text.matchAll(POSITIONAL_SAME_FILE_SECTION_RE)) {
    const [snippet, referencedTag] = match;
    if (ownTags.has(referencedTag)) continue;
    problems.push(
      `${section.title}: "${snippet.replace(/\s+/g, ' ')}" points at \`${referencedTag}\`'s own ` +
        `section via "this file's ... section", which is a different section and will not be ` +
        `present in this component's generated llms/components/*.md file. Inline the referenced ` +
        `text or link to the published llms/components/${referencedTag}.md instead.`,
    );
  }
  return problems;
}

/** First sentence of a section's prose — used as the one-line purpose in the index. */
function firstSentence(section) {
  const body = section.text.split('\n').slice(1).join('\n');
  const prose = body
    .split(/\n\s*\n/)
    .map((p) => p.trim())
    .find((p) => p && !p.startsWith('#') && !p.startsWith('```') && !p.startsWith('|'));
  if (!prose) return '';
  const flat = prose.replace(/\n/g, ' ').replace(/\s+/g, ' ');
  const cut = flat.match(/^(.+?\.)(?:\s|$)/);
  return (cut ? cut[1] : flat).trim();
}

export function validateCompoundUsageRegistrations(
  registrations,
  tagFacts,
  sectionByTag,
) {
  const problems = [];
  for (const [owner, relatedTags] of Object.entries(registrations)) {
    if (!tagFacts.has(owner)) {
      problems.push(`compound usage owner \`${owner}\` is not a public custom element`);
      continue;
    }
    if (!Array.isArray(relatedTags) || relatedTags.length === 0) {
      problems.push(`compound usage owner \`${owner}\` needs at least one related tag`);
      continue;
    }
    const section = sectionByTag.get(owner);
    const seen = new Set();
    for (const relatedTag of relatedTags) {
      if (typeof relatedTag !== 'string' || !/^lr-[a-z0-9-]+$/.test(relatedTag)) {
        problems.push(`compound usage owner \`${owner}\` has an invalid related tag`);
        continue;
      }
      if (relatedTag === owner) {
        problems.push(`compound usage owner \`${owner}\` cannot list itself as a related tag`);
      }
      if (seen.has(relatedTag)) {
        problems.push(`compound usage owner \`${owner}\` lists \`${relatedTag}\` more than once`);
      }
      seen.add(relatedTag);
      if (!tagFacts.has(relatedTag)) {
        problems.push(`compound usage owner \`${owner}\` refers to unknown tag \`${relatedTag}\``);
      }
      if (section && !new RegExp(`<${relatedTag}(?:\\s|/?>)`, 'u').test(section.text)) {
        problems.push(
          `compound usage owner \`${owner}\` does not use \`${relatedTag}\` in its authored section`,
        );
      }
    }
  }
  return problems;
}

// ---------------------------------------------------------------------------------------------
// Generators
// ---------------------------------------------------------------------------------------------

export function buildTokens() {
  const input = JSON.parse(read('scripts', 'fixtures', 'token-docs.generated.json'));
  if (
    input.schemaVersion !== 1 ||
    input.authority !== 'tokens/canonical-tokens.json' ||
    !Array.isArray(input.tokens)
  ) {
    throw new Error(
      'Cannot build token reference: token-docs.generated.json must be a schema-version 1 canonical-token projection.',
    );
  }
  const shared = input.tokens.filter((token) => token.scope === 'shared');
  if (
    shared.some(
      (token) =>
        typeof token.name !== 'string' ||
        !token.name.startsWith('--lr-') ||
        typeof token.values?.light !== 'string',
    )
  ) {
    throw new Error('Cannot build token reference: every shared token needs a name and light value.');
  }
  const rows = shared.filter((token) => typeof token.themeInput === 'string');
  const plain = shared.filter((token) => token.themeInput === undefined);
  // The themeInput read does not have to be the OUTERMOST var(): a token may wrap it in a
  // narrower-scope input first, which is how --lr-icon-button-size reads
  // --lr-icon-button-size-scope ahead of --lr-theme-icon-button-size. What the contract actually
  // requires is that the declared themeInput is read SOMEWHERE in the chain and has a fallback, so
  // find it and take its balanced argument rather than string-stripping a fixed prefix.
  const fallback = (token) => {
    const marker = `var(${token.themeInput}, `;
    const start = token.values.light.indexOf(marker);
    if (start === -1) {
      throw new Error(`${token.name}: light value must read its declared themeInput with a fallback.`);
    }
    let depth = 1;
    let i = start + marker.length;
    for (; i < token.values.light.length && depth > 0; i += 1) {
      const ch = token.values.light[i];
      if (ch === '(') depth += 1;
      else if (ch === ')') depth -= 1;
    }
    if (depth !== 0) {
      throw new Error(`${token.name}: light value has an unbalanced themeInput fallback.`);
    }
    return token.values.light.slice(start + marker.length, i - 1);
  };
  const modeOverrides = (token) =>
    ['dark', 'forcedColors', 'reducedMotion']
      .filter((mode) => token.values[mode] !== undefined)
      .map((mode) => `${mode}: \`${token.values[mode]}\``)
      .join('<br>') || '—';
  const consumed = new Set(THEME_SCOPE_VOCABULARY.consumedInputs);
  // A --lr-theme-* hook no shared token reads, which only a component custom property falls back to.
  const known = new Set(input.tokens.flatMap((token) => [token.name, token.themeInput]));
  const componentInputs = new Map();
  const cemThemeInputs = new Set();
  for (const module of JSON.parse(read('custom-elements.json')).modules ?? []) {
    for (const declaration of module.declarations ?? []) {
      for (const property of declaration.cssProperties ?? []) {
        if (typeof property.name === 'string' && property.name.startsWith('--lr-theme-')) {
          cemThemeInputs.add(property.name);
        }
        for (const [, name] of String(property.default ?? '').matchAll(/var\(\s*(--lr-theme-[\w-]+)/g)) {
          if (!known.has(name)) componentInputs.set(`${name} ${declaration.tagName} ${property.name}`, [name, declaration.tagName, property.name]);
        }
      }
    }
  }
  const componentInputRows = [...componentInputs].sort(([a], [b]) => a.localeCompare(b)).map(([, row]) => row);
  const componentInputNames = new Set(componentInputRows.map(([name]) => name));
  const extraHostReadInputs = new Set([
    ...input.tokens
      .filter((token) => token.scope === 'theme-input' && typeof token.name === 'string' && token.name.startsWith('--lr-theme-'))
      .map((token) => token.name),
    ...cemThemeInputs,
  ]);
  for (const rel of ['src/internal/glass-surface.styles.ts', 'src/styles/utilities.css']) {
    for (const [, name] of read(rel).matchAll(/var\(\s*(--lr-theme-[a-z0-9-]+)/g)) {
      extraHostReadInputs.add(name);
    }
  }
  const hostReadInputs = [...new Set([
    ...rows.map((token) => token.themeInput),
    ...extraHostReadInputs,
  ])]
    .filter((name) => typeof name === 'string' && !consumed.has(name) && !componentInputNames.has(name))
    .sort();
  const body = [
    GENERATED('scripts/fixtures/token-docs.generated.json'),
    '',
    '# Design tokens',
    '',
    'Every `lr-*` component resolves its styling through this two-layer token system:',
    '',
    '1. **`--lr-theme-*` — the application input layer.** Set these on `:root` or on a **theme scope**',
    '   to retheme. This is the only supported theming mechanism; never hardcode a color, spacing, or',
    '   font value that fights it.',
    '2. **`--lr-*` — the internal layer.** Direct theme-backed tokens read a `--lr-theme-*` input',
    '   with a built-in fallback. Other tokens are aliases, computed or environment-backed values,',
    '   or fixed contract constants. Every component renders correctly with no theme configured.',
    '',
    'Since 28.0.0 the shared `--lr-*` outputs form the **document token layer**: one stylesheet that',
    'declares them on `:root` and re-derives them only at theme scopes (`:root`, `.lr-light`/`.lr-dark`,',
    '`[data-lr-theme]`, the style-axis boundaries, the design-token fixture scopes, and the',
    '`data-lr-theme-scope` marker). `theme.css` carries it; without `theme.css` the first registered',
    'Lyra element adopts it. Components inherit them; `@aceshooting/lyra-ui/tokens-root.css` is the',
    'same layer alone, for pages without `theme.css`. See',
    '[Styles and tokens](./shared/styles-and-tokens.md) for theme scopes, application shadow roots and',
    'server rendering.',
    '',
    'Import `@aceshooting/lyra-ui/theme.css` once for the built-in Shadcn, Glass and Emerald profile.',
    '`theme.css` already includes Shadcn; no separate Shadcn look import is required.',
    'Select `data-lr-look="shadcn"` on a scoped ancestor when needed. Choose light/dark mode with',
    '`class="lr-light"`/`class="lr-dark"`, `data-lr-theme`, or the independent `data-lr-mode` axis.',
    'Other stylesheet looks, such as Material, require their optional `looks/<look>.css` sheet.',
    'The separate `looks/shadcn.css` sheet remains optional for its scoped `.light`/`.dark`',
    'compatibility aliases; look and mode remain independent.',
    'Per-component `--lr-<component>-*` custom properties (listed in each component\'s own section)',
    'override a single element without touching the shared layer.',
    '',
    '**Where an input takes effect.** An input the document layer consumes re-derives the layer only',
    'where it is set on a theme scope; set it on a plain wrapper and mark that wrapper with',
    '`data-lr-theme-scope`. The inputs listed under *Inputs read on the host* below are read by each',
    'component itself and keep working on any element. An `--lr-*` output set on an ancestor reaches',
    'everything below it until the next theme scope; the outputs derived from it follow only on a scope.',
    '',
    '**The `--lr-*` names that resolve per element.** `--lr-icon-button-size` (it takes the',
    'coarse-pointer floor per element and reads the subtree input `--lr-icon-button-size-scope`),',
    '`--lr-radius-button` (it reads the form-control radius a control declares on itself) and the',
    'logical `--lr-safe-area-inline-*` aliases (mirrored under each element\'s own direction) are',
    're-declared on every host, so an ancestor value for them is replaced at the first component.',
    'The eight form-control outputs (`--lr-form-control-font-size`,',
    '`--lr-form-control-height-2xs`, `--lr-form-control-height-xs`, `--lr-form-control-height-s`,',
    '`--lr-form-control-height-m`, `--lr-form-control-height-l`, `--lr-form-control-height-xl`, and',
    '`--lr-form-control-radius`) are also outside the document token layer (`:root` / `tokens-root.css`):',
    'form controls resolve them on their own host from the matching `--lr-theme-form-control-*` inputs',
    '(or an ancestor `--lr-form-control-*` override), alongside per-size `--lr-form-control-height`.',
    'Every other shared output inherits from the document layer. The focus ring (`--lr-focus-ring` and its three parts) is',
    'part of the document layer: `outline: var(--lr-focus-ring)` works on any application element',
    'once the layer applies.',
    '',
    '**Palette outputs.** `theme.css` and `theme-core.css` also declare the chart roles',
    '(`--lr-color-chart-*`) at the theme, mode, look, accent and chart-palette scopes, with their',
    'dark and forced-colours values, so application CSS can read them from any element; each chart',
    'host still resolves its own copy.',
    'Without those stylesheets, and for the graph (`--lr-graph-*`) and terminal (`--lr-terminal-*`)',
    'palettes, the outputs resolve only inside the components; read their `--lr-theme-*` inputs.',
    '',
    `## Inputs read on the host (${hostReadInputs.length})`,
    '',
    'These work on any element, theme scope or not. Every other `--lr-theme-*` input needs a theme scope.',
    '',
    hostReadInputs.map((name) => `\`${name}\``).join(', '),
    '',
    `## Component theme inputs (${componentInputRows.length})`,
    '',
    'A component custom property falls back to each of these hooks, so a look or an application can set',
    'one once for every instance. Like the inputs above, they work on any element; the component',
    'custom property set on an element still wins.',
    '',
    '| `--lr-theme-*` input | Component | Custom property |',
    '|---|---|---|',
    ...componentInputRows.map(([name, tag, property]) => `| \`${name}\` | \`${tag}\` | \`${property}\` |`),
    '',
    `## Direct theme-backed tokens (${rows.length})`,
    '',
    '| Internal token | `--lr-theme-*` input | Light/default fallback | Mode overrides |',
    '|---|---|---|---|',
    ...rows.map(
      (token) =>
        `| \`${token.name}\` | \`${token.themeInput}\` | \`${fallback(token)}\` | ${modeOverrides(token)} |`,
    ),
  ];
  if (plain.length) {
    body.push(
      '',
      `## Derived and fixed tokens (${plain.length})`,
      '',
      'These do not directly read a `--lr-theme-*` input. Aliases and computed values still follow',
      'the tokens or environment values they reference; fixed contract constants are intentionally',
      'not theme inputs.',
      '`--lr-ramp-*` rows are numeric design-tool inputs retained in canonical token data; they are',
      'not CSS custom properties declared by component hosts. Use the semantic `--lr-color-*` grid.',
      '',
      '| Token | Light/default value | Mode overrides |',
      '|---|---|---|',
      ...plain.map(
        (token) => `| \`${token.name}\` | \`${token.values.light}\` | ${modeOverrides(token)} |`,
      ),
    );
  }
  return body.join('\n') + '\n';
}

function publishablePeerRange(peer, range) {
  if (typeof range !== 'string' || range.length === 0) {
    throw new TypeError(`${peer}: peer dependency needs a non-empty string range`);
  }
  if (!range.startsWith('workspace:')) return range;
  const publishable = range.slice('workspace:'.length);
  if (publishable === '^' || publishable === '~') {
    // pnpm publishes a bare `workspace:^` as `^<sibling version>`; read that sibling's version.
    const sibling = path.join(packageDir, '..', peer.split('/').at(-1), 'package.json');
    if (existsSync(sibling)) {
      const { version } = JSON.parse(readFileSync(sibling, 'utf8'));
      if (typeof version === 'string' && version) return `${publishable}${version}`;
    }
  }
  if (!publishable || publishable === '*' || publishable === '^' || publishable === '~') {
    throw new Error(
      `${peer}: cannot derive published peer guidance from unresolved workspace range ${range}`,
    );
  }
  return publishable;
}

export function buildPeers(tagFacts) {
  const pkg = JSON.parse(read('package.json'));
  const peers = Object.keys(pkg.peerDependencies ?? {}).sort();
  const componentPeers = peers.filter((peer) => !(peer in TYPE_ONLY_DECLARATION_PEERS));
  const meta = pkg.peerDependenciesMeta ?? {};
  const srcRoot = path.join(packageDir, 'src', 'components');

  // Use the inventory's parser-backed module traversal so docs and autoloader prerequisites are
  // generated from one runtime-edge definition. Comments, examples, strings, and type-only imports
  // cannot become peer requirements, and capability-gated composed children follow the same rule.
  const peersForTag = (facts) =>
    optionalPeersForComponent(
      { registrationModule: `src/components/${facts.tag}.ts`, classModule: facts.modulePath },
      pkg,
    ).filter((peer) => componentPeers.includes(peer));

  const byPeer = new Map(peers.map((p) => [p, []]));
  const alternativesByTag = new Map();
  for (const facts of tagFacts.values()) {
    const tagPeers = peersForTag(facts);
    for (const peer of tagPeers) byPeer.get(peer).push(facts.tag);
    const alternatives = optionalPeerAlternativesForComponent(facts.tag, tagPeers);
    if (alternatives) alternativesByTag.set(facts.tag, alternatives);
  }
  // A tag satisfied by any one peer group names the other groups beside it in each peer's row.
  const neededBy = (peer, tag) => {
    const groups = alternativesByTag.get(tag) ?? [];
    // An enhancement peer belongs to no group, so nothing replaces it.
    const others = groups.some((group) => group.includes(peer)) ? groups.filter((group) => !group.includes(peer)) : [];
    return others.length ? `\`${tag}\` (or ${others.map(peerGroupText).join(' or ')})` : `\`${tag}\``;
  };
  // Peers reached only from a non-component module (e.g. a shared loader) still get a row. A
  // module that imports both the peer and a registration entry is an opt-in integration entry
  // for that tag (lr-flag's `flag-peer.js` resolvers): name the entries and the tag they serve.
  const walkAll = new Set();
  const optInEntries = new Map(peers.map((p) => [p, { entries: new Set(), tags: new Set() }]));
  for (const full of walk(srcRoot)) {
    if (!full.endsWith('.ts') || /\.(test|stories)\.ts$/.test(full)) continue;
    const text = readFileSync(full, 'utf8');
    const specifiers = runtimeModuleSpecifiers(text, full);
    const servedTags = specifiers
      .map((specifier) => /(?:^|\/)(lr-[a-z0-9-]+)\.js$/u.exec(specifier)?.[1])
      .filter(Boolean);
    for (const specifier of specifiers) {
      for (const peer of componentPeers) {
        if (specifier !== peer && !specifier.startsWith(`${peer}/`)) continue;
        walkAll.add(peer);
        if (servedTags.length === 0 || /(?:^|\/)lr-[a-z0-9-]+\.ts$/u.test(full)) continue;
        const relative = path.relative(srcRoot, full).split(path.sep).join('/').replace(/\.ts$/u, '.js');
        optInEntries.get(peer).entries.add(`./components/${relative}`);
        for (const tag of servedTags) optInEntries.get(peer).tags.add(tag);
      }
    }
  }

  const rows = peers.map((peer) => ({
    peer,
    range: publishablePeerRange(peer, pkg.peerDependencies[peer]),
    optional: meta[peer]?.optional !== false,
    tags: [...new Set(byPeer.get(peer))].sort(),
    seenAnywhere: walkAll.has(peer),
    optIn: optInEntries.get(peer),
    declarationEntry: TYPE_ONLY_DECLARATION_PEERS[peer],
    utilityRole: OPT_IN_UTILITY_PEERS[peer],
  }));

  const typeOnlyCount = peers.length - componentPeers.length;

  return [
    GENERATED('package.json + src/components/'),
    '',
    '# Optional peer dependencies',
    '',
    `All ${peers.length} peers are **optional**: nothing here is needed to install or use the library,`,
    'but they have two deliberately different roles.',
    '',
    `**Framework declaration peers (${typeOnlyCount}).** React, Svelte, and Vue are compile-time peers`,
    'only when a project imports their matching opt-in declaration entry. Those entry points emit empty',
    'JavaScript, no component imports these frameworks, and Lyra ships no runtime wrapper.',
    '',
    `**Component-loaded peers (${componentPeers.length}).** No component imports one eagerly. Install a`,
    'peer only when you use a component that needs it.',
    '',
    '**How they load.** Most component-loaded peers resolve through a dynamic `import()` on first use.',
    'Loading and failure behavior is component-specific: placeholders, `aria-busy`, visible localized',
    'fallbacks, events, and console diagnostics vary. Consult the owning component section for its exact',
    'loading and failure contract. `<lr-phone-input>` is the exception: it takes an explicit',
    'consumer-built adapter',
    '(`loadLibphonenumberAdapter()`) instead of importing `libphonenumber-js` itself.',
    '',
    '**SheetJS (`xlsx`).** The supported `>=0.20.3 <0.21.0` releases are distributed by SheetJS',
    'from its CDN, not the public npm registry (whose newest release is 0.18.5). Install the peer',
    'with `pnpm add https://cdn.sheetjs.com/xlsx-0.20.3/xlsx-0.20.3.tgz` (or the equivalent npm',
    'command), matching the range below. The npm-published 0.18.5 release has unresolved advisories;',
    'do not run `npm audit fix --force` to address them when it proposes downgrading lyra-ui. That',
    'changes the component library version without installing a supported SheetJS release.',
    '',
    '**PDF.js (`pdfjs-dist`).** Installing the peer is not sufficient on its own: PDF.js renders in a',
    'web worker, and it has no way to locate that worker inside a bundled app. If nothing configures',
    'it, every document load rejects with `No "GlobalWorkerOptions.workerSrc" specified.` Point',
    '`<lr-pdf-viewer>` at the worker chunk your own bundler emitted, either per element with',
    '`worker-src` (`<lr-pdf-viewer worker-src="/assets/pdf.worker.mjs">`) or once at startup by',
    "importing `pdfjs-dist` yourself and setting `GlobalWorkerOptions.workerSrc`. An already-configured",
    'global always wins, and because that global is process-wide the first viewer to load settles it',
    'for the page.',
    '',
    '**Lyra 3D (`@aceshooting/lyra-3d`).** `three` (`>=0.188.0 <1`) is an optional peer dependency of',
    '`@aceshooting/lyra-3d` rather than `@aceshooting/lyra-ui`. The zero-Three entries',
    '(`@aceshooting/lyra-3d/graph-gl2` — the default `<lr-graph engine="webgl">` backend without custom',
    'node renderers or glow — `@aceshooting/lyra-3d/graph-layout`, and `@aceshooting/lyra-3d/xr`)',
    'require only `pnpm add @aceshooting/lyra-3d`. The Three.js-backed entries (`/core`, `/graph`,',
    '`/points`, `/panorama`, `/model`, `/map` — used by `lr-chart-3d`, `lr-embedding-explorer`,',
    '`lr-image-viewer`, `lr-model-viewer`, `lr-video`, and `<lr-graph>`/`<lr-knowledge-graph-explorer>`',
    'with custom node renderers or glow) also require `three`: `pnpm add @aceshooting/lyra-3d three`.',
    '',
    '| Peer | Range | Needed by |',
    '|---|---|---|',
    ...rows.map(
      (r) =>
        `| \`${r.peer}\` | \`${r.range.replaceAll('|', '\\|')}\` | ${
          r.tags.length
            ? r.tags.map((t) => neededBy(r.peer, t)).join(', ')
            : r.declarationEntry
              ? `type-only \`${r.declarationEntry}\` entry (no runtime import)`
            : r.optIn.entries.size
              ? `opt-in ${[...r.optIn.tags].sort().map((t) => `\`${t}\``).join(', ')} entries ${[...r.optIn.entries].sort().map((e) => `\`${e}\``).join(', ')}`
            : r.utilityRole
              ? r.utilityRole
            : r.seenAnywhere
              ? '_(loaded by a shared internal module)_'
              : '_(not referenced by any component)_'
        } |`,
    ),
    '',
  ].join('\n');
}

/**
 * README's `| Component | Mirrors | Notes |` (Web Awesome) and `| Shoelace | Lyra | Migration note |`
 * (Shoelace) mirror tables each carry a free-text note per row -- e.g. the typed `<lr-chart>`
 * subclasses' "type locked" caveat -- keyed off the upstream tag(s) that row documents. Table
 * detection mirrors buildMirrorMap (scripts/migrate-wa.mjs), but that helper keeps only the tag
 * columns for codemod purposes and discards this third column; this parses it back out so a real
 * per-row caveat can be forwarded into the generated migration disposition instead of silently
 * dropped for every mapping.
 */
function parseReadmeMirrorNotes(readmeText) {
  const notes = new Map();
  let mode = null;
  for (const rawLine of readmeText.split('\n')) {
    const line = rawLine.trim();
    if (/^\|\s*Component\s*\|\s*Mirrors\s*\|\s*Notes\s*\|$/.test(line)) {
      mode = 'wa';
      continue;
    }
    if (/^\|\s*Shoelace\s*\|\s*Lyra\s*\|\s*Migration note\s*\|$/.test(line)) {
      mode = 'sl';
      continue;
    }
    if (!line.startsWith('|')) {
      mode = null;
      continue;
    }
    if (!mode) continue;
    const cells = line.split('|').slice(1, -1).map((cell) => cell.trim());
    if (cells.length < 3 || !cells[2]) continue;
    const tagCell = mode === 'sl' ? cells[0] : cells[1];
    const tags =
      mode === 'sl'
        ? [...tagCell.matchAll(/<sl-([a-z0-9-]+)>/g)].map((match) => `sl-${match[1]}`)
        : [...tagCell.matchAll(/`((?:wa|sl)-[a-z0-9-]+)`/g)].map((match) => match[1]);
    for (const tag of tags) {
      if (!notes.has(tag)) notes.set(tag, cells[2]);
    }
  }
  return notes;
}

/** Extracts the icon names defined in `src/internal/builtin-icons.ts#BUILTIN_ICON_PATHS`. */
export function readBuiltInIconNames(source = read('src', 'internal', 'builtin-icons.ts')) {
  const block = source.match(/export const BUILTIN_ICON_PATHS\b[\s\S]*?=\s*\{([\s\S]*?)\};/u)?.[1];
  if (!block) throw new Error('Cannot extract BUILTIN_ICON_PATHS from src/internal/builtin-icons.ts.');
  const names = [...block.matchAll(/^\s*(?:'([^']+)'|([a-z][a-z0-9-]*))\s*:/gmu)]
    .map((match) => match[1] ?? match[2]);
  if (names.length === 0) throw new Error('BUILTIN_ICON_PATHS in src/internal/builtin-icons.ts is empty.');
  return names;
}

export function buildMigration({ compatibilityContext = readCurrentCompatibilityContextSync(packageDir) } = {}) {
  const inventory = JSON.parse(read('scripts', 'fixtures', 'component-inventory.json'));
  const renameLedger = JSON.parse(read('scripts', 'fixtures', 'lyra-renames.json'));
  const exportDeprecations = assembleComponentMetadata(readComponentMetadataSources(packageDir)).exportDeprecations;
  const readmeNotes = parseReadmeMirrorNotes(read('README.md'));
  const builtInIcons = readBuiltInIconNames();
  const builtInIconList = builtInIcons.length > 1
    ? `${builtInIcons.slice(0, -1).map((name) => `\`${name}\``).join(', ')}, and \`${builtInIcons.at(-1)}\``
    : `\`${builtInIcons[0]}\``;
  const classifications = [
    'exact',
    'rewritten',
    'warning-required',
    'conceptual-only',
    'unsupported',
  ];
  const ruleSections = [
    'attributes',
    'properties',
    'events',
    'slots',
    'parts',
    'cssProperties',
    'methods',
    'defaults',
  ];
  if (
    inventory.schemaVersion !== 1 ||
    !Array.isArray(inventory.components) ||
    !Array.isArray(inventory.mappings) ||
    !Array.isArray(inventory.localMigrations)
  ) {
    throw new Error('Cannot build migration reference: component-inventory.json must use schema version 1.');
  }
  const localMigrationFindings = validateLocalMigrations(inventory);
  if (localMigrationFindings.length > 0) {
    throw new Error(`Cannot build migration reference: ${localMigrationFindings.join('; ')}`);
  }

  const components = new Map(inventory.components.map((component) => [component.tag, component]));
  const componentTags = new Set(components.keys());
  const upstreams = new Map(
    Object.values(inventory.upstreams ?? {}).flatMap((upstream) =>
      (upstream.components ?? []).map((component) => [component.tag, component]),
    ),
  );
  const seen = new Set();
  for (const mapping of inventory.mappings) {
    if (
      !mapping ||
      typeof mapping.upstreamTag !== 'string' ||
      !mapping.upstreamTag ||
      seen.has(mapping.upstreamTag) ||
      !['webawesome', 'shoelace'].includes(mapping.upstream) ||
      !classifications.includes(mapping.classification) ||
      !mapping.rewrites ||
      Object.keys(mapping.rewrites).some((section) => !ruleSections.includes(section)) ||
      ruleSections.some((section) => !Array.isArray(mapping.rewrites[section]))
    ) {
      throw new Error(`Cannot build migration reference: invalid mapping ${mapping?.upstreamTag ?? '<unknown>'}.`);
    }
    if (
      mapping.normalizations !== undefined &&
      (!mapping.normalizations ||
        Object.keys(mapping.normalizations).some((section) => !NORMALIZATION_SECTIONS.includes(section)) ||
        NORMALIZATION_SECTIONS.some((section) => !Array.isArray(mapping.normalizations[section])))
    ) {
      throw new Error(`Cannot build migration reference: invalid normalizations for ${mapping.upstreamTag}.`);
    }
    const normalizationFindings = validateMappingNormalizations(mapping, {
      upstream: upstreams.get(mapping.upstreamTag)?.surface,
      target: components.get(mapping.targetTag)?.surface,
    });
    if (normalizationFindings.length > 0) {
      throw new Error(`Cannot build migration reference: ${normalizationFindings.join('; ')}`);
    }
    const methodEdgeFindings = validateMethodEdgeParity(mapping, {
      upstream: upstreams.get(mapping.upstreamTag)?.surface,
      target: components.get(mapping.targetTag)?.surface,
    });
    if (methodEdgeFindings.length > 0) {
      throw new Error(`Cannot build migration reference: ${methodEdgeFindings.join('; ')}`);
    }
    seen.add(mapping.upstreamTag);
  }

  const count = (classification, upstream = null) =>
    inventory.mappings.filter(
      (mapping) => mapping.classification === classification && (!upstream || mapping.upstream === upstream),
    ).length;
  // These legacy mirror aliases use the original placeholder floor (10.0.0); that floor is not
  // their removal schedule. Keep the consumer-facing list derived from the same authored
  // deprecation records rather than maintaining a second policy list in migration prose.
  const upstreamProtectedAliases = inventory.components.flatMap((component) =>
    (component.maturity?.deprecations ?? [])
      .filter((entry) => entry.removalNotBefore === '10.0.0')
      .map((entry) => ({ tag: component.tag, ...entry })),
  );
  const automatic = (upstream = null) => count('exact', upstream) + count('rewritten', upstream);
  const manual = (upstream = null) => inventory.mappings.filter(
    (mapping) =>
      (!upstream || mapping.upstream === upstream) &&
      !['exact', 'rewritten'].includes(mapping.classification),
  ).length;
  const summarizeRules = (mapping) => {
    const rules = [];
    for (const section of ruleSections) {
      for (const rule of mapping.rewrites[section]) {
        if (section === 'defaults') {
          rules.push(
            rule.action === 'insert-if-absent'
              ? `insert ${rule.member}=${String(rule.value)}`
              : `${rule.member}: ${String(rule.from)} → ${String(rule.to)}`,
          );
        } else {
          rules.push(`${section}: ${rule.from} → ${rule.to}`);
        }
      }
    }
    return rules.join('; ');
  };
  const summarizeNormalizations = (mapping) => {
    const defaults = (mapping.normalizations?.defaultEquivalences ?? []).map(
      (rule) => `${rule.member} defaults ${String(rule.upstream)} ≡ ${String(rule.target)}`,
    );
    const inferred = (mapping.normalizations?.inferredAttributeSuppressions ?? []).map(
      (rule) => `${rule.attribute} is analyzer-inferred for property-only ${rule.property}`,
    );
    const entries = [...defaults, ...inferred];
    return entries.length > 0 ? ` Equivalent surface representation: ${entries.join('; ')}; no source rewrite.` : '';
  };
  const noteSuffix = (mapping) => {
    const note = mapping.notes || readmeNotes.get(mapping.upstreamTag);
    if (!note) return '';
    return ` ${note}${/[.!?]$/.test(note) ? '' : '.'}`;
  };
  const disposition = (mapping) => {
    if (mapping.classification === 'exact') {
      return `Automatic: tag and supported side-effect registration import.${summarizeNormalizations(mapping)}${noteSuffix(mapping)}`;
    }
    if (mapping.classification === 'rewritten') {
      return `Automatic: tag/import plus ${summarizeRules(mapping)}.${summarizeNormalizations(mapping)}${mapping.notes ? ` ${mapping.notes}` : ''}`;
    }
    return `Manual: ${mapping.rationale || 'inspect the target contract before porting.'}`;
  };
  const section = (title, upstream, note) => {
    const rows = inventory.mappings
      .filter((mapping) => mapping.upstream === upstream)
      .sort((left, right) => left.upstreamTag.localeCompare(right.upstreamTag));
    return [
      `## ${title} (${rows.length})`,
      '',
      note,
      '',
      '| From | Lyra target or candidate | Classification | Disposition |',
      '|---|---|---|---|',
      ...rows.map((mapping) => {
        const target = mapping.targetTag
          ? componentTags.has(mapping.targetTag)
            ? `\`<${mapping.targetTag}>\``
            : `not shipped (\`<${mapping.targetTag}>\` candidate)`
          : '—';
        return `| \`<${mapping.upstreamTag}>\` | ${target} | \`${mapping.classification}\` | ${escapeCell(disposition(mapping))} |`;
      }),
      '',
    ];
  };
  return [
    GENERATED('scripts/fixtures/component-inventory.json + scripts/fixtures/lyra-renames.json'),
    '',
    '# Migrating to `lr-*`',
    '',
    'Migration decisions come from the pinned, schema-validated component inventory. A matching name',
    'does not by itself prove API compatibility. The codemod changes only `exact` and `rewritten`',
    'mappings; `warning-required`, `conceptual-only`, `unsupported`, and unknown tags stay unchanged',
    'and receive location-aware warnings.',
    '',
    'The version-matched CLI ships with the package and runs without a repository checkout.',
    'Replace `<version>` with the installed Lyra major/minor/patch you are targeting:',
    '',
    '```bash',
    'npx --package @aceshooting/lyra-ui@<version> lyra-ui-migrate --check --report=lyra-migration.json src',
    '```',
    '',
    '`--check` never writes source files and exits nonzero while rewrites or warnings remain, which',
    'makes it suitable for CI after an applied migration.',
    '',
    'The supported upstream identities are `@awesome.me/webawesome` and `@awesome.me/webawesome-pro`',
    'for Web Awesome, plus `@shoelace-style/shoelace`. The tool scans HTML, standalone CSS,',
    'JavaScript, TypeScript, JSX, Vue, Svelte, MDX, and Markdown. It rewrites inventory-declared',
    'tags, members, defaults, and supported side-effect registration imports.',
    'Tag selectors in standalone CSS, `<style>` blocks, `css` tagged templates and `::slotted()`, and',
    'tags in selector strings passed to an element-scoped `querySelector()`, `querySelectorAll()`,',
    '`closest()` or `matches()`, are renamed when the mapping is automatic. On a renamed Shoelace form',
    'control, the validation attribute selectors (`[data-user-invalid]`, `[data-invalid]`,',
    '`[data-user-valid]`, `[data-valid]`, `[data-required]`, `[data-optional]`) become the matching',
    '`:state()` when the Lyra target documents it, and report `VALIDATION_STATE_REVIEW` when it does not.',
    'Translation side-effect imports and recognized named utility imports are routed to Lyra',
    'subpaths; see the utility migration notes in `llms/shared/native-styles-and-utilities.md`.',
    'Other imports with bindings remain manual because exported names cannot be inferred safely. An',
    'aliased component value that uses a rewritten member blocks that mapping across the scanned',
    'target set, preventing a registration import from changing while an old member remains. A root',
    'Web Awesome or Shoelace registration import changes only when that package identity and tier',
    'prove the registration closure and no manual component use exists anywhere in the scanned target',
    'set. Root-included targets use `@aceshooting/lyra-ui/all.js`; root-excluded targets receive granular registration imports.',
    'An automatic-looking tag with no matching side-effect registration in the scanned target set',
    'stays unchanged with `REGISTRATION_CLOSURE_REQUIRED`; include the registration-owning entry file',
    'in the scan instead of accepting an inert `lr-*` result.',
    'Targets with optional runtime peers also emit an `OPTIONAL_PEER_REQUIRED` report entry naming',
    'each package that must be installed.',
    "Migrated Web Awesome and Shoelace icon tags emit `BEHAVIOR_REVIEW_REQUIRED` because Lyra's",
    `dependency-free default library contains only ${builtInIconList}.`,
    'Replace other names explicitly or provide their vocabulary with',
    "`registerIconLibrary('default', { resolver })`. Web Awesome's Font Awesome names keep working",
    "after `registerFontAwesomeIconLibrary({ name: 'default' })` from",
    '`components/utility/icon/icon-library-font-awesome.js` (add `kitCode` for Pro families), and',
    "Shoelace's Bootstrap Icons names after `registerBootstrapIconLibrary({ name: 'default' })` from",
    '`components/utility/icon/icon-library-bootstrap.js` (add `basePath` to self-host). Each review',
    'message names the preset for its upstream.',
    'Re-running the tool is idempotent; comments, prose, partial strings, and unrelated packages are',
    'left alone.',
    '',
    'The JSON migration report records every rewrite and warning with its file, line, column,',
    'origin, tag/member, action, target, and warning code. Run without `--check` only after inspecting',
    'that report and the target component reference in `llms/components/<tag>.md`.',
    '',
    '`dir` and `lang` are platform-global HTML passthrough attributes, not component-member drift.',
    'Web Awesome\'s `did-ssr` is its runtime hydration marker, not an authored member to recreate or',
    'rename on a Lyra component. The inventory records these exclusions explicitly.',
    '',
    ...buildLyraRenameReference(renameLedger, inventory, { exportDeprecations, compatibilityContext }),
    '## Upstream compatibility spellings',
    '',
    upstreamProtectedAliases.length > 0
      ? `These ${upstreamProtectedAliases.length} legacy spellings remain supported. Prefer the current Lyra spelling for new code; a recorded removal floor is not an automatic removal date.`
      : 'The deprecated upstream compatibility spellings have retired; see the v29 to v30 migration guide for their replacements and review requirements.',
    '',
    ...(upstreamProtectedAliases.length > 0 ? [
      '| Lyra surface | Retained spelling | Preferred spelling for new code |',
      '|---|---|---|',
      ...upstreamProtectedAliases.map((entry) => {
        const retained = entry.kind === 'part'
          ? `::part(${entry.name})`
          : entry.kind === 'property'
            ? `${entry.name} / ${entry.attribute}`
            : entry.name;
        const preferred = entry.replacement?.usage ?? entry.replacement?.name ?? 'review the current API';
        return `| \`<${entry.tag}>\` | \`${escapeCell(retained)}\` | \`${escapeCell(preferred)}\` |`;
      }),
      '',
    ] : []),
    'For `lr-icon`, the retired `auto-width` attribute migrates to `canvas="auto"`. Review selector reach before changing existing `[auto-width]` rules.',
    '',
    '## Classification summary',
    '',
    '| Ecosystem | Exact | Rewritten | Warning required | Conceptual only | Unsupported | Automatic | Manual |',
    '|---|---:|---:|---:|---:|---:|---:|---:|',
    ...[
      ['Web Awesome', 'webawesome'],
      ['Shoelace', 'shoelace'],
    ].map(
      ([label, upstream]) =>
        `| ${label} | ${count('exact', upstream)} | ${count('rewritten', upstream)} | ${count('warning-required', upstream)} | ${count('conceptual-only', upstream)} | ${count('unsupported', upstream)} | ${automatic(upstream)} | ${manual(upstream)} |`,
    ),
    `| **Total** | **${count('exact')}** | **${count('rewritten')}** | **${count('warning-required')}** | **${count('conceptual-only')}** | **${count('unsupported')}** | **${automatic()}** | **${manual()}** |`,
    '',
    ...section(
      'Web Awesome',
      'webawesome',
      'The pinned Web Awesome manifest is authoritative for this inventory; only rows marked automatic are codemod inputs.',
    ),
    ...section(
      'Shoelace',
      'shoelace',
      'Shoelace relationships are classified independently; a same-suffix tag is never treated as proof of compatibility.',
    ),
  ].join('\n');
}

/** A package export specifier (`./x.js`) as the full import specifier a consumer writes. */
function packageSpecifier(specifier) {
  return specifier === '.' ? '@aceshooting/lyra-ui' : `@aceshooting/lyra-ui/${specifier.replace(/^\.\//, '')}`;
}

/**
 * The generated `llms/index.md` section for `component-metadata.json#exportDeprecations`:
 * deprecated entry points, types and runtime exports have no component reference to live in. Empty when
 * nothing is deprecated, so the index carries no placeholder heading.
 */
export function buildExportDeprecationsSection(records) {
  if (!records?.length) return '';
  const lines = records.map((entry) => {
    const subject = entry.module
      ? `**Deprecated ${entry.kind}** \`${entry.name}\` from \`${packageSpecifier(entry.module)}\``
      : `**Deprecated ${entry.kind === 'stylesheet' ? 'stylesheet' : 'entry point'}** \`${packageSpecifier(entry.name)}\``;
    const replacementKind = entry.replacement?.kind === 'entry-point'
      ? 'entry point'
      : entry.replacement?.kind ?? 'API';
    const replacement = entry.replacement?.usage ?? entry.replacement?.name;
    return `- ${subject} since \`${entry.since}\`; use ${replacementKind} \`${replacement}\`; ` +
      `removal not before \`${entry.removalNotBefore}\` — ${entry.rationale}`;
  });
  return [
    '## Deprecated package exports',
    '',
    'These package exports, stylesheets and global DOM contracts still work but are deprecated. Each names its',
    'replacement and the earliest release that may remove it, under the deprecation policy in',
    '`llms/shared/imports-and-registration.md`.',
    '',
    ...lines,
    '',
  ].join('\n');
}

/**
 * The index headline. lyra-ui's own tag count matches every other surface (README, manifest);
 * companion-package tags documented here are counted separately with their package.
 */
export function countElements(tagFacts) {
  const companions = [...tagFacts.values()].filter((facts) => facts.companionPackage);
  const own = tagFacts.size - companions.length;
  const extra = companions.length
    ? ` plus ${companions.length} companion-package ${companions.length === 1 ? 'element' : 'elements'} (${companions.map((facts) => `\`${facts.tag}\` from \`${facts.companionPackage}\``).join(', ')})`
    : '';
  return `${own} lyra-ui custom elements${extra}, grouped by the source family they live in.`;
}

/** `llms/<family>.md`: one line per authored section file. Links in published docs resolve to this page. */
function buildFamilyIndex(family, title, files) {
  const entries = files.map(({ path: file, text }) => {
    const headings = splitSections(text).map((section) => section.title);
    const first = /^(?:#{3,} (.+)|\*\*([^*]+?):?\*\*)/mu.exec(text);
    const label = headings.length ? headings.join('; ') : `continued: ${first?.[1] ?? first?.[2] ?? 'introduction'}`;
    return `- [${file.split('/').at(-1)}](./${family}/${file.split('/').at(-1)}) — ${label}`;
  });
  return [GENERATED(`llms/${family}/*.md`), '', `# ${title}`, '', ...entries, ''].join('\n');
}

function buildIndex(sectionsByFamily, tagFacts, exportDeprecations = [], integration = new Map()) {
  const out = [
    GENERATED('custom-elements.json + llms/<family>/*.md'),
    '',
    '# Component index',
    '',
    countElements(tagFacts),
    '',
    '**Reading one component.** Its reference file path is derived from the tag — no search needed:',
    '`llms/components/<tag>.md` (e.g. `llms/components/lr-table.md`): import path, optional peers,',
    'properties, events, slots, CSS parts, themeable custom properties, a usage snippet, and known',
    'gotchas — a few hundred tokens instead of the whole catalog. A tag documented together with',
    'siblings (e.g. `lr-combobox` / `lr-option`) still gets its own generated facts (import path,',
    'class, status, deprecations, optional peers), but the properties, events, slots, usage snippet,',
    'and gotchas live once in the primary sibling\'s file; the secondary tag\'s file carries a one-line',
    'pointer to it instead of a duplicated copy.',
    '',
    '**Importing.** Registration paths are stable aliases derived from the tag:',
    "`import '@aceshooting/lyra-ui/components/lr-table.js';` registers `<lr-table>` and remains",
    'valid if its internal family folder moves. Class-only `.class.js` entries intentionally keep',
    'their owning family path and do not register the tag. Companion-package elements list their',
    'full package import specifier instead of a `lyra-ui` alias.',
    '',
    '## Library-wide topics',
    '',
    ...SHARED_TOPICS.map(([name, title]) => `- ${title} (\`llms/shared/${name}.md\`)`),
    '',
    'Old links to',
    '`llms/shared.md` still work: it lists every shared heading with its guide. Design tokens: `llms/tokens.md`.',
    'Optional peers: `llms/peers.md`. Safe `wa-*`/`sl-*` migration: `llms/migration.md`.',
    '',
    '**Size.** `~N KiB gzip` is the measured standalone cost of importing that one registration entry',
    'by itself, rounded to whole KiB. The shared Lit and Lyra layers are counted again in every entry',
    'and optional peers are excluded, so a second component usually costs much less than its number.',
    '',
  ];
  for (const [family, title] of FAMILIES) {
    const sections = sectionsByFamily.get(family) ?? [];
    const tags = sections.flatMap((s) => s.tags);
    const ownCount = tags.filter((tag) => !tagFacts.get(tag)?.companionPackage).length;
    const companionCount = tags.length - ownCount;
    const countLabel = companionCount > 0
      ? `${ownCount} + ${companionCount} companion${companionCount === 1 ? '' : 's'}`
      : String(ownCount);
    out.push(`## ${title} — \`components/${family}/\` (${countLabel})`, '');
    for (const section of sections) {
      const fallback = firstSentence(section);
      for (const tag of section.tags) {
        const facts = tagFacts.get(tag);
        if (!facts) continue;
        const shortPath = facts.companionPackage ? facts.importPath : `${tag}.js`;
        out.push(
          `- \`${tag}\` · ${shortPath} · \`${facts.status}\` since \`${facts.since}\`${indexGzipLabel(integration.get(tag))} — ` +
            `${facts.purpose || fallback}`,
        );
      }
    }
    out.push('');
  }
  const exportSection = buildExportDeprecationsSection(exportDeprecations);
  if (exportSection) out.push(exportSection);
  return out.join('\n');
}

/**
 * Groups a component's `@cssprop` names under the `@csspart` names their descriptions reference
 * (`[part="x"]`, `::part(x)` or a backticked part name), so a reference page can point from a part
 * to the tokens that already style it. Parts no description names are omitted.
 */
export function partTokenGroups(facts) {
  const escape = (value) => value.replace(/[.*+?^${}()|[\]\\]/gu, '\\$&');
  const groups = [];
  for (const part of facts.cssParts ?? []) {
    const name = escape(part.name);
    const reference = new RegExp(`part[~*|^$]?=["']?${name}["'\\]]|::part\\(${name}\\)|\`${name}\``, 'u');
    const tokens = (facts.cssProperties ?? [])
      .filter((property) => reference.test(property.description ?? ''))
      .map((property) => property.name);
    if (tokens.length) groups.push({ part: part.name, tokens });
  }
  return groups;
}

/** The index's per-tag standalone gzip label, rounded to whole KiB; empty when unmeasured. */
export function indexGzipLabel(entry) {
  if (entry?.gzip?.status !== 'measured' || !Number.isFinite(entry.gzip.bytes)) return '';
  return ` · ~${Math.max(1, Math.round(entry.gzip.bytes / 1024))} KiB gzip`;
}

/**
 * The tag whose generated `llms/components/<tag>.md` carries a multi-tag section's full body text.
 * `section.tags` is already ordered title-tags-first (see splitSections), so its first entry is
 * exactly "the first lr-* tag in the section's title line; if ambiguous, the first tag found".
 */
export function primaryTagOfSection(section) {
  return section.tags[0];
}

export function buildComponentFile(
  tag,
  section,
  tagFacts,
  peersByTag,
  { familyHasBreakingNotes = false } = {},
) {
  const facts = tagFacts.get(tag);
  const primaryTag = primaryTagOfSection(section);
  const isPrimary = tag === primaryTag;
  const shares = section.tags.filter((t) => t !== tag && tagFacts.has(t));
  const peers = peersByTag.get(tag) ?? [];
  const cssPartNames = facts.cssParts?.map((p) => p.name) ?? [];
  const cssPropNames = facts.cssProperties?.map((p) => p.name) ?? [];
  const partTokens = isPrimary ? partTokenGroups(facts) : [];
  const compoundUsageRegistrations = COMPOUND_USAGE_REGISTRATIONS[tag] ?? [];
  const deprecationLines = facts.deprecations.map((entry) => {
    const subject = formatDeprecationSubject(entry, tag);
    const replacement = entry.replacement?.usage ?? entry.replacement?.name;
    return `- **Deprecated ${entry.kind}** ${subject} since \`${entry.since}\`; use ` +
      `${entry.replacement?.kind ?? 'API'} \`${replacement}\`; removal not before ` +
      `\`${entry.removalNotBefore}\` — ${entry.rationale}`;
  });
  for (const { kind, name, deprecated } of facts.deprecatedMembers ?? []) {
    deprecationLines.push(`- **Deprecated ${kind}** \`${name}\`${typeof deprecated === 'string' ? ` — ${deprecated}` : ''}`);
  }
  // A section shared by several tags publishes its full body only once, in the primary tag's file
  // (the first tag named in the section's own title) -- every sibling gets its own generated facts
  // above plus this one-line pointer instead of a duplicated copy of the shared prose.
  const documentedWithLine = isPrimary
    ? shares.length
      ? `- **Documented with** ${shares.map((t) => `\`${t}\``).join(', ')} (same section below)`
      : null
    : `- **Documented with** \`${primaryTag}\`: see [${primaryTag}.md](./${primaryTag}.md).`;
  const companionDirectory = facts.companionDirectory ?? facts.companionPackage?.split('/').at(-1);
  const themeableWhere = facts.companionPackage
    ? `\`packages/${companionDirectory}/custom-elements.json\``
    : isPrimary
      ? "`@csspart`/`@cssprop` below"
      : `\`${primaryTag}.md\``;
  return [
    GENERATED(section.source ?? `llms/${facts.family}/`),
    '',
    `# \`${tag}\``,
    '',
    facts.companionPackage
      ? `- **Import** \`import '${facts.importPath}';\` (registers the tag; ships in \`${facts.companionPackage}\`)`
      : `- **Import** \`import '@aceshooting/lyra-ui/components/${tag}.js';\` ` +
        '(stable alias, registers tag)',
    compoundUsageRegistrations.length
      ? '- **Compound usage registrations** ' +
        compoundUsageRegistrations
          .map(
            (relatedTag) =>
              `\`import '@aceshooting/lyra-ui/components/${relatedTag}.js';\``,
          )
          .join(', ') +
        ` — required by the consumer-supplied child tags in this reference; usage-only, not ` +
        `registration dependencies of \`${tag}\``
      : null,
    `- **Class** \`${facts.className}\`, unregistered from` +
      ` \`${facts.classImportPath ?? facts.importPath.replace(/\.js$/, '.class.js')}\``,
    `- **Family** \`components/${facts.family}/\` [siblings](../index.md)`,
    `- **Status** \`${facts.status}\` since \`${facts.since}\` — [maturity and deprecation policy](../shared/imports-and-registration.md)`,
    facts.companionPackage
      ? `- **Release history** \`${facts.companionPackage}\` [CHANGELOG.md](https://github.com/aceshooting/lyra-ui/blob/main/packages/${companionDirectory}/CHANGELOG.md)`
      : '- **Release history** [CHANGELOG.md](../../CHANGELOG.md)' +
        (familyHasBreakingNotes
          ? `; family-wide breaking-change summaries: [${facts.family}](https://github.com/aceshooting/lyra-ui/blob/main/packages/lyra-ui/llms/${facts.family}.md)`
          : ''),
    ...(deprecationLines.length ? deprecationLines : ['- **Deprecations** none']),
    optionalPeerLine(tag, peers),
    cssPartNames.length || cssPropNames.length
      ? `- **Themeable via** ${cssPartNames.length} part${cssPartNames.length === 1 ? '' : 's'}, ${cssPropNames.length} custom propert${cssPropNames.length === 1 ? 'y' : 'ies'} — see ${themeableWhere}`
      : '- **Themeable via** shared surface only',
    partTokens.length
      ? '- **Tokens by part** (prefer these over a `::part()` rule) ' +
        partTokens.map(({ part, tokens }) => `\`${part}\`: ${tokens.map((t) => `\`${t}\``).join(', ')}`).join('; ')
      : null,
    documentedWithLine,
    '- [Shared guides](../index.md#library-wide-topics)',
    '',
    ...(isPrimary ? ['---', '', relocateMarkdownLinks(section.text, 'llms', 'llms/components'), ''] : []),
  ]
    .filter((l) => l !== null)
    .join('\n');
}

const SHARED_CHANGELOG_LINK = '[CHANGELOG.md](../CHANGELOG.md)';

const MARKDOWN_LINK_TARGET_RE = /(\]\()([^)\s]+)(?=[\s)])/gu;

/**
 * Re-resolve relative Markdown link targets when text authored in package directory `fromDir` is
 * published in `toDir`, leaving fenced code, inline code, anchors and absolute URLs untouched.
 */
export function relocateMarkdownLinks(text, fromDir, toDir) {
  if (path.posix.normalize(fromDir) === path.posix.normalize(toDir)) return text;
  const relocate = (prose) => prose.replace(MARKDOWN_LINK_TARGET_RE, (match, open, target) => {
    if (/^(?:[a-z][a-z0-9+.-]*:|#|\/)/iu.test(target)) return match;
    const hash = target.indexOf('#');
    const file = hash < 0 ? target : target.slice(0, hash);
    const fragment = hash < 0 ? '' : target.slice(hash);
    const relocated = path.posix.relative(toDir, path.posix.join(fromDir, file)) || '.';
    return `${open}${relocated.startsWith('.') ? relocated : `./${relocated}`}${fragment}`;
  });
  const fence = createFenceTracker();
  const parts = [];
  for (const line of text.split(/(?<=\n)/u)) {
    const { fenced } = fence(line);
    if (parts.at(-1)?.fenced === fenced) parts.at(-1).text += line;
    else parts.push({ fenced, text: line });
  }
  return parts
    .map(({ fenced, text: part }) => (fenced
      ? part
      : part.split(/(\n[ \t]*\n)/u).map((paragraph) => paragraph
        .replace(/(`+)[\s\S]*?\1|[^`]+/gu, (chunk) => (chunk.startsWith('`') ? chunk : relocate(chunk))))
        .join('')))
    .join('');
}

/** The combined text of the focused guides, for llms-full.txt, and the published index of its headings. */
export function buildSharedReferences() {
  const readGuide = (name) => read('llms', 'shared', `${name}.md`);
  const assembled = assembleSharedGuides(readGuide);
  const compatibility =
    `${GENERATED('llms/shared/*.md')}\n${relocateMarkdownLinks(assembled, 'llms/shared', 'llms')}\n`;
  const sourceChangelog = '[CHANGELOG.md](../CHANGELOG.md)';
  const occurrences = compatibility.split(sourceChangelog).length - 1;
  if (occurrences !== 1) {
    throw new Error(`Expected exactly one ${sourceChangelog} in the assembled shared guides, found ${occurrences}.`);
  }
  const published = JSON.parse(read('scripts', 'fixtures', 'shared-guide-anchors.json')).anchors;
  return { compatibility, index: `${GENERATED('llms/shared/*.md')}\n${buildSharedIndex(readGuide, published)}\n` };
}

export function rewriteSharedLinksForRoot(text) {
  const occurrences = text.split(SHARED_CHANGELOG_LINK).length - 1;
  if (occurrences !== 1) {
    throw new Error(
      `Expected exactly one ${SHARED_CHANGELOG_LINK} in the assembled shared guides, found ${occurrences}.`,
    );
  }
  return relocateMarkdownLinks(text, 'llms', '.');
}

// ---------------------------------------------------------------------------------------------
// Main
// ---------------------------------------------------------------------------------------------

export function build({ write = true } = {}) {
  const manifest = mergeManifests(JSON.parse(read('custom-elements.json')), readCompanionManifests());
  const tagFacts = readTagFacts(manifest);

  const preamble = read('llms', '00-preamble.md').trimEnd();
  const sharedReferences = buildSharedReferences();
  const shared = sharedReferences.compatibility.trimEnd();
  const rootShared = rewriteSharedLinksForRoot(shared);

  const sectionsByFamily = new Map();
  const filesByFamily = new Map();
  const sectionByTag = new Map();
  const problems = [];
  for (const [tag, facts] of tagFacts) {
    if (!['stable', 'experimental'].includes(facts.status) ||
        !/^(?:\d+\.\d+\.\d+|unreleased)$/.test(facts.since ?? '')) {
      problems.push(`\`${tag}\` has no valid CEM status/since metadata.`);
    }
  }
  for (const [family] of FAMILIES) {
    if (!hasFamilyDocs(packageDir, family)) {
      problems.push(`llms/${family}/order.json is missing.`);
      continue;
    }
    const files = readFamilyDocFiles(packageDir, family);
    const sections = splitSections(assembleFamilyDoc(files));
    for (const section of sections) {
      section.source = files.find(({ text }) => text.split('\n').includes(section.lines[0])).path;
    }
    filesByFamily.set(family, files);
    sectionsByFamily.set(family, sections);
    for (const section of sections) problems.push(...findDanglingPositionalReferences(section));
    for (const section of sections) {
      for (const tag of section.tags) {
        const facts = tagFacts.get(tag);
        if (!facts) {
          problems.push(`${section.source} documents \`${tag}\`, which no longer exists in custom-elements.json.`);
          continue;
        }
        if (facts.family !== family) {
          problems.push(
            `\`${tag}\` is documented in ${section.source} but declared in src/components/${facts.family}/ — move the file to llms/${facts.family}/.`,
          );
        }
        if (sectionByTag.has(tag)) {
          problems.push(`\`${tag}\` is documented twice: "${sectionByTag.get(tag).title}" and "${section.title}".`);
          continue;
        }
        sectionByTag.set(tag, section);
      }
    }
  }
  for (const tag of tagFacts.keys()) {
    if (!sectionByTag.has(tag)) problems.push(`\`${tag}\` has no section in any llms/<family>/ file.`);
  }
  problems.push(
    ...validateCompoundUsageRegistrations(
      COMPOUND_USAGE_REGISTRATIONS,
      tagFacts,
      sectionByTag,
    ),
  );
  if (problems.length) {
    throw new Error(`Cannot build llms artifacts:\n  - ${problems.join('\n  - ')}`);
  }

  // Peer map, reused by the per-component headers.
  const peersText = buildPeers(tagFacts);
  const peersByTag = new Map();
  for (const line of peersText.split('\n')) {
    const m = line.match(/^\| `([^`]+)` \| `[^`]*` \| (.*) \|$/);
    if (!m) continue;
    for (const tag of m[2].match(/lr-[a-z0-9-]+/g) ?? []) {
      (peersByTag.get(tag) ?? peersByTag.set(tag, []).get(tag)).push(m[1]);
    }
  }

  // llms-full.txt — the single-file reference, unchanged in role since v1.
  const contents = [
    '## Contents',
    '',
    'This file is the concatenation of the per-family sources in `llms/`. When only one component is',
    'in question, read `llms/components/<tag>.md` instead — for a tag documented on its own, that file',
    'holds the same text plus its import path; for a tag documented together with siblings, it holds',
    'the generated facts (import path, status, peers, and so on) plus a pointer to the primary',
    'sibling\'s file for the shared prose. Either way it costs a few hundred tokens instead of the',
    'whole catalog. `llms/index.md` maps every tag to its family and entry point.',
    '',
    '- **Foundation** — base class, form association, events, i18n, theming, TypeScript, frameworks,' +
      ' SSR, packaging (`llms/shared/`)',
    ...FAMILIES.map(([family, title]) => {
      const tags = (sectionsByFamily.get(family) ?? []).flatMap((s) => s.tags).length;
      return `- **${title}** — ${tags} tags in \`components/${family}/\``;
    }),
    '- **Reference tables** — design tokens (`llms/tokens.md`), optional peers (`llms/peers.md`),' +
      ' `wa-*`/`sl-*` migration (`llms/migration.md`)',
  ].join('\n');

  const fullParts = [preamble, '', contents, '', '---', '', '# Foundation', '', rootShared, ''];
  for (const [family, title] of FAMILIES) {
    fullParts.push(`# ${title} (\`components/${family}/\`)`, '');
    for (const section of sectionsByFamily.get(family)) {
      fullParts.push(relocateMarkdownLinks(section.text, 'llms', '.'), '');
    }
  }
  const full = fullParts.join('\n').replace(/\n{3,}/g, '\n\n').trimEnd() + '\n';

  // llms.txt — the short index. Its catalog is generated from the same family sources, so its
  // taxonomy can never drift from llms-full.txt's (it used to carry its own hand-kept grouping).
  const shortIndex = [readFileSync(path.join(llmsDir, '00-llms-txt-intro.md'), 'utf8').trimEnd(), ''];
  for (const [family, title] of FAMILIES) {
    // A companion-package tag is listed with its package and left out of the lyra-ui count.
    const tags = (sectionsByFamily.get(family) ?? []).flatMap((s) => s.tags);
    const companionOf = (t) => tagFacts.get(t)?.companionPackage;
    const own = tags.filter((t) => !companionOf(t)).length;
    shortIndex.push(
      `- **${title}** (\`components/${family}/\`, ${own}) — ${tags.map((t) => companionOf(t) ? `\`${t}\` (\`${companionOf(t)}\`)` : `\`${t}\``).join(', ')}`,
      '',
    );
  }

  const artifacts = new Map([
    [path.join(packageDir, 'llms-full.txt'), full],
    [path.join(packageDir, 'llms.txt'), `${shortIndex.join('\n').trimEnd()}\n`],
    [path.join(llmsDir, 'shared.md'), sharedReferences.index],
    [
      path.join(llmsDir, 'index.md'),
      buildIndex(
        sectionsByFamily,
        tagFacts,
        JSON.parse(read('scripts', 'fixtures', 'component-metadata.json')).exportDeprecations ?? [],
        new Map((JSON.parse(read('scripts', 'fixtures', 'component-integration.json')).components ?? [])
          .map((entry) => [entry.tag, entry])),
      ),
    ],
    [path.join(llmsDir, 'tokens.md'), buildTokens()],
    [path.join(llmsDir, 'peers.md'), peersText],
    [path.join(llmsDir, 'migration.md'), buildMigration()],
  ]);
  for (const [family, title] of FAMILIES) {
    artifacts.set(path.join(llmsDir, `${family}.md`), buildFamilyIndex(family, title, filesByFamily.get(family)));
  }
  for (const [tag, section] of sectionByTag) {
    const facts = tagFacts.get(tag);
    const familyHasBreakingNotes = (sectionsByFamily.get(facts.family) ?? []).some((candidate) =>
      /^Breaking changes\b/iu.test(candidate.title),
    );
    artifacts.set(
      path.join(llmsDir, 'components', `${tag}.md`),
      buildComponentFile(tag, section, tagFacts, peersByTag, { familyHasBreakingNotes }),
    );
  }

  if (write) {
    rmSync(path.join(llmsDir, 'components'), { recursive: true, force: true });
    mkdirSync(path.join(llmsDir, 'components'), { recursive: true });
    for (const [file, text] of artifacts) writeFileSync(file, text);
  }
  return artifacts;
}

if (isMainModule(import.meta.url)) {
  const artifacts = build();
  console.log(
    `Built llms-full.txt + ${artifacts.size - 1} files under llms/ (${[...artifacts.values()].reduce((a, t) => a + t.length, 0)} bytes).`,
  );
}
