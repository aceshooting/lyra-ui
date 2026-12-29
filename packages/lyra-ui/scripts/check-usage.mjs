import { existsSync, readFileSync } from 'node:fs';
import { createRequire } from 'node:module';
import { dirname, extname, join, relative, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import {
  contentRanges, filledSlots, hasOpaqueContent, ownEventNames, readRemovedNames, svelteShorthands, templateBinding,
} from './check-usage-members.mjs';
import { collectConsumerSourceFiles, CONSUMER_SCRIPT_EXTENSIONS } from './consumer-tokens.mjs';
import { printDiagnostics } from './lib/diagnostic-locations.mjs';
import { OPTIONAL_PEER_ENHANCEMENTS } from './optional-peer-enhancements.mjs';

const usage = `Usage: lyra-ui check-usage [options] [path or glob ...]
Check HTML, JavaScript, TypeScript, JSX, Vue, Svelte and Astro sources for unknown <lr-*> tags,
unknown attributes, properties and events, removed slots, deprecated usage, missing registration imports and missing
optional peers. Attributes and events are read in the syntax of Lit, React, Vue, Svelte and Angular templates.
Directories are scanned recursively. Quote globs to expand them inside the CLI.
Existing paths with no source files are noted when other paths can be checked.
Identical findings print once with all locations. JSON keeps each occurrence.
With no paths, scan the current directory. Exit 0 when clean, 1 for findings, 2 for input errors.

Options:
  --check-imports  flag <lr-*> tags used without a matching registration import or autoloader
  --check-peers    flag missing required optional peers (extra-feature peers are non-failing advisories)
  --json           output machine-readable JSON report to stdout
  --quiet, -q      suppress summary and advisory output when no findings are reported
  --help, -h       show this message`;

const USAGE_EXTENSIONS = new Set([...CONSUMER_SCRIPT_EXTENSIONS, '.html', '.vue', '.svelte', '.astro']);

const COMPANIONS = [
  '@aceshooting/lyra-gen',
  '@aceshooting/lyra-live',
  '@aceshooting/lyra-docs',
  '@aceshooting/lyra-map',
  '@aceshooting/lyra-3d',
  '@aceshooting/lyra-flags',
];

const GLOBAL_HTML_ATTRIBUTES = new Set([
  'accesskey',
  'anchor',
  'attributionsrc',
  'autocapitalize',
  'autocorrect',
  'autofocus',
  'class',
  'contenteditable',
  'dir',
  'draggable',
  'enterkeyhint',
  'exportparts',
  'hidden',
  'id',
  'inert',
  'inputmode',
  'is',
  'itemid',
  'itemprop',
  'itemref',
  'itemscope',
  'itemtype',
  'lang',
  'nonce',
  'part',
  'popover',
  'popovertarget',
  'popovertargetaction',
  'role',
  'slot',
  'spellcheck',
  'style',
  'tabindex',
  'title',
  'translate',
  'virtualkeyboardpolicy',
  'writingsuggestions',
]);

const JSX_BUILTIN_ATTRIBUTES = new Set([
  'autofocus',
  'children',
  'classname',
  'dangerouslysetinnerhtml',
  'htmlfor',
  'key',
  'readonly',
  'ref',
  'suppresscontenteditablewarning',
  'suppresshydrationwarning',
  'tabindex',
]);

function distance(left, right) {
  let previous = Array.from({ length: right.length + 1 }, (_, index) => index);
  let current = new Array(right.length + 1);
  for (let i = 0; i < left.length; i++) {
    current[0] = i + 1;
    for (let j = 0; j < right.length; j++) {
      current[j + 1] = Math.min(
        previous[j + 1] + 1,
        current[j] + 1,
        previous[j] + Number(left[i] !== right[j]),
      );
    }
    [current, previous] = [previous, current];
  }
  return previous[right.length];
}

function nearest(name, candidates) {
  let best;
  let score = Infinity;
  for (const candidate of candidates) {
    if (Math.abs(name.length - candidate.length) >= score) continue;
    const edits = distance(name, candidate);
    if (edits < score) {
      best = candidate;
      score = edits;
    }
  }
  return score <= Math.max(3, Math.ceil(name.length / 2)) ? best : undefined;
}

function resolveLyraPackageRoot() {
  try {
    const require = createRequire(import.meta.url);
    return dirname(require.resolve('@aceshooting/lyra-ui/package.json'));
  } catch {
    const here = dirname(fileURLToPath(import.meta.url));
    const candidate = resolve(here, '..');
    if (existsSync(join(candidate, 'package.json'))) return candidate;
    return resolve(here, '..', '..');
  }
}

function readJsonIfExists(filePath) {
  if (!existsSync(filePath)) return null;
  try {
    return JSON.parse(readFileSync(filePath, 'utf8'));
  } catch {
    return null;
  }
}

function addManifestElements(manifest, elements, ownerPackage) {
  for (const mod of manifest?.modules ?? []) {
    for (const declaration of mod.declarations ?? []) {
      if (typeof declaration.tagName !== 'string' || !declaration.tagName.startsWith('lr-')) continue;
      const tag = declaration.tagName.toLowerCase();
      let entry = elements.get(tag);
      if (!entry) {
        entry = {
          tag,
          ownerPackage,
          importHint: null,
          attributes: new Set(),
          properties: new Set(),
          events: new Set(),
          slots: new Set(),
          deprecated: null,
          deprecatedAttributes: new Map(),
          deprecatedProperties: new Map(),
          deprecatedEvents: new Map(),
          deprecatedSlots: new Map(),
          deprecatedCssParts: new Map(),
          deprecatedCssProperties: new Map(),
        };
        elements.set(tag, entry);
      }
      // Companion manifests reference the external base class without copying its public fields.
      if (declaration.superclass?.name === 'LyraElement') {
        entry.attributes.add('locale');
        entry.properties.add('locale');
        entry.properties.add('strings');
      }
      if (declaration.deprecated) {
        entry.deprecated = typeof declaration.deprecated === 'string' ? declaration.deprecated : 'Deprecated element.';
      }
      for (const attribute of declaration.attributes ?? []) {
        if (typeof attribute.name !== 'string') continue;
        const lower = attribute.name.toLowerCase();
        entry.attributes.add(lower);
        if (typeof attribute.fieldName === 'string') {
          entry.properties.add(attribute.fieldName);
          entry.properties.add(attribute.fieldName.toLowerCase());
        }
        if (attribute.deprecated) {
          const detail = typeof attribute.deprecated === 'string' ? attribute.deprecated : 'Deprecated attribute.';
          entry.deprecatedAttributes.set(lower, detail);
          if (typeof attribute.fieldName === 'string' && !entry.deprecatedProperties.has(attribute.fieldName)) {
            entry.deprecatedProperties.set(attribute.fieldName, detail);
          }
        }
      }
      for (const member of declaration.members ?? []) {
        if (member.kind === 'field' && typeof member.name === 'string' && member.privacy !== 'private' && member.privacy !== 'protected') {
          entry.properties.add(member.name);
          entry.properties.add(member.name.toLowerCase());
          if (member.deprecated) {
            entry.deprecatedProperties.set(
              member.name,
              typeof member.deprecated === 'string' ? member.deprecated : 'Deprecated property.',
            );
          }
        }
      }
      for (const event of declaration.events ?? []) {
        if (typeof event.name === 'string') entry.events.add(event.name.toLowerCase());
        if (typeof event.name === 'string' && event.deprecated) {
          entry.deprecatedEvents.set(
            event.name.toLowerCase(),
            typeof event.deprecated === 'string' ? event.deprecated : 'Deprecated event.',
          );
        }
      }
      for (const slot of declaration.slots ?? []) {
        if (typeof slot.name === 'string') entry.slots.add(slot.name);
        if (typeof slot.name === 'string' && slot.deprecated) {
          entry.deprecatedSlots.set(
            slot.name,
            typeof slot.deprecated === 'string' ? slot.deprecated : 'Deprecated slot.',
          );
        }
      }
      for (const part of declaration.cssParts ?? []) {
        if (typeof part.name === 'string' && part.deprecated) {
          entry.deprecatedCssParts.set(
            part.name,
            typeof part.deprecated === 'string' ? part.deprecated : 'Deprecated CSS part.',
          );
        }
      }
      for (const cssProp of declaration.cssProperties ?? []) {
        if (typeof cssProp.name === 'string' && cssProp.deprecated) {
          entry.deprecatedCssProperties.set(
            cssProp.name,
            typeof cssProp.deprecated === 'string' ? cssProp.deprecated : 'Deprecated CSS custom property.',
          );
        }
      }
    }
  }
}

const KNOWN_COMPANION_REGISTRATIONS = {
  '@aceshooting/lyra-docs/docx/editor': ['lr-docx-editor'],
  '@aceshooting/lyra-docs/xlsx/editor': ['lr-xlsx-editor'],
  '@aceshooting/lyra-gen/gen-view.js': ['lr-gen-view'],
  '@aceshooting/lyra-gen/devtools.js': ['lr-gen-devtools'],
  '@aceshooting/lyra-gen/dashboard-binding.js': ['lr-gen-view', 'lr-dashboard-grid'],
  '@aceshooting/lyra-live/live-chat.js': ['lr-live-chat', 'lr-chat-composer', 'lr-chat-viewport'],
};

const KNOWN_COMPANION_HINTS = {
  'lr-docx-editor': '@aceshooting/lyra-docs/docx/editor',
  'lr-xlsx-editor': '@aceshooting/lyra-docs/xlsx/editor',
  'lr-gen-view': '@aceshooting/lyra-gen/gen-view.js',
  'lr-gen-devtools': '@aceshooting/lyra-gen/devtools.js',
  'lr-live-chat': '@aceshooting/lyra-live/live-chat.js',
};

function exportTargetPath(target) {
  if (typeof target === 'string') return target;
  if (target && typeof target === 'object') {
    if (typeof target.default === 'string') return target.default;
    if (typeof target.import === 'string') return target.import;
  }
  return null;
}

function normalizeDistPath(modPath) {
  const clean = String(modPath ?? '').replace(/^\//u, '').replace(/^\.\//u, '');
  const dist = clean.startsWith('src/') ? `dist/${clean.slice(4)}` : clean;
  return `./${dist.replace(/\.tsx?$/u, '.js')}`;
}

function addCompanionRegistrations(pkgName, pkgMeta, manifest, elements, companionSpecifierRegisters) {
  const targetToSpecifiers = new Map();
  for (const [subpath, target] of Object.entries(pkgMeta?.exports ?? {})) {
    const resolvedTarget = exportTargetPath(target);
    if (!resolvedTarget) continue;
    const normalizedTarget = resolvedTarget.startsWith('./') ? resolvedTarget : `./${resolvedTarget}`;
    const fullSpecifier = subpath === '.' ? pkgName : `${pkgName}/${subpath.replace(/^\.\//u, '')}`;
    let list = targetToSpecifiers.get(normalizedTarget);
    if (!list) targetToSpecifiers.set(normalizedTarget, (list = []));
    list.push(fullSpecifier);
  }
  const addMapping = (specifier, tag) => {
    let tags = companionSpecifierRegisters.get(specifier);
    if (!tags) companionSpecifierRegisters.set(specifier, (tags = new Set()));
    tags.add(tag);
  };
  for (const mod of manifest?.modules ?? []) {
    const definitions = (mod.exports ?? []).filter(
      (exp) => exp.kind === 'custom-element-definition' && typeof exp.name === 'string' && exp.name.startsWith('lr-'),
    );
    if (definitions.length === 0) continue;
    const distPath = normalizeDistPath(mod.path);
    const specifiers = targetToSpecifiers.get(distPath) ?? [];
    for (const def of definitions) {
      const tag = def.name.toLowerCase();
      for (const specifier of specifiers) addMapping(specifier, tag);
      const entry = elements.get(tag);
      if (entry && !entry.importHint && specifiers.length > 0) {
        entry.importHint = `import '${specifiers[0]}';`;
      }
    }
  }
  for (const [specifier, tags] of Object.entries(KNOWN_COMPANION_REGISTRATIONS)) {
    if (!specifier.startsWith(`${pkgName}/`)) continue;
    for (const tag of tags) addMapping(specifier, tag);
  }
  for (const [tag, specifier] of Object.entries(KNOWN_COMPANION_HINTS)) {
    const entry = elements.get(tag);
    if (entry && entry.ownerPackage === pkgName && !entry.importHint) {
      entry.importHint = `import '${specifier}';`;
    }
  }
}

function addCompanionManifests(elements, cwd, companionSpecifierRegisters) {
  const resolvers = [createRequire(join(cwd, 'package.json')), createRequire(import.meta.url)];
  for (const name of COMPANIONS) {
    for (const req of resolvers) {
      let packageFile;
      try {
        packageFile = req.resolve(`${name}/package.json`);
      } catch {
        continue;
      }
      const metadata = readJsonIfExists(packageFile);
      if (typeof metadata?.customElements === 'string') {
        const manifest = readJsonIfExists(join(dirname(packageFile), metadata.customElements));
        if (manifest) {
          addManifestElements(manifest, elements, name);
          addCompanionRegistrations(name, metadata, manifest, elements, companionSpecifierRegisters);
        }
      }
      break;
    }
  }
}

function formatReplacement(replacement) {
  if (typeof replacement === 'string') return replacement.trim();
  if (replacement && typeof replacement === 'object') {
    const usage = typeof replacement.usage === 'string' ? replacement.usage.trim() : '';
    const name = typeof replacement.name === 'string' ? replacement.name.trim() : '';
    return usage || name;
  }
  return '';
}

function addMetadataDeprecations(metadata, elements, { override = false } = {}) {
  const put = (map, key, detail) => {
    if (override || !map.has(key)) map.set(key, detail);
  };
  for (const record of metadata?.deprecations ?? []) {
    if (!record || typeof record.tag !== 'string') continue;
    const entry = elements.get(record.tag.toLowerCase());
    if (!entry) continue;
    const summary =
      (typeof record.description === 'string' && record.description.trim()) ||
      (typeof record.rationale === 'string' && record.rationale.trim()) ||
      `Deprecated ${record.kind ?? 'member'}.`;
    const replacementText = formatReplacement(record.replacement);
    const detail = [summary, replacementText ? `Use ${replacementText} instead.` : ''].filter(Boolean).join(' ');
    const kind = record.kind;
    if (kind === 'component' || kind === 'tag') {
      if (override || !entry.deprecated) entry.deprecated = detail;
    } else if (kind === 'attribute' && typeof record.name === 'string') {
      put(entry.deprecatedAttributes, record.name.toLowerCase(), detail);
      if (typeof record.property === 'string' && record.property) {
        put(entry.deprecatedProperties, record.property, detail);
      }
    } else if (kind === 'property' && typeof record.name === 'string') {
      put(entry.deprecatedProperties, record.name, detail);
      if (typeof record.attribute === 'string' && record.attribute) {
        put(entry.deprecatedAttributes, record.attribute.toLowerCase(), detail);
      }
    } else if (kind === 'event' && typeof record.name === 'string') {
      put(entry.deprecatedEvents, record.name.toLowerCase(), detail);
    } else if (kind === 'slot' && typeof record.name === 'string') {
      put(entry.deprecatedSlots, record.name, detail);
    } else if ((kind === 'part' || kind === 'csspart') && typeof record.name === 'string') {
      put(entry.deprecatedCssParts, record.name, detail);
    } else if ((kind === 'css-property' || kind === 'cssproperty') && typeof record.name === 'string') {
      put(entry.deprecatedCssProperties, record.name, detail);
    }
  }
}

/**
 * Extracts enhancement-only peers declared in a component's generated `llms/components/<tag>.md`
 * header (`... only for extra features`).
 */
function parseComponentEnhancementPeers(markdown) {
  const match = /^-\s+\*\*Optional peers\*\*\s+(.+?)(?:\s+—\s+see\s+`llms\/peers\.md`)?$/mu.exec(markdown);
  if (!match) return [];
  const enhancements = new Set();
  for (const clause of match[1].split(';')) {
    const extraMatch = /^(.*?)\s+only for extra features$/u.exec(clause.trim());
    if (!extraMatch) continue;
    for (const peerMatch of extraMatch[1].matchAll(/`([^`]+)`/gu)) {
      enhancements.add(peerMatch[1]);
    }
  }
  return [...enhancements].sort();
}

/**
 * Extracts extra-feature (enhancement-only) peers from `llms/peers.md`, matching rows marked
 * `(optional)`, `(enhancement)`, or `(extra feature(s))` or classified in `enhancementPeers`.
 */
function parseEnhancementPeersMarkdown(
  markdown,
  allowedOptionalPeers,
  enhancementPeers = OPTIONAL_PEER_ENHANCEMENTS,
) {
  const result = new Map();
  const lines = markdown.split(/\r?\n/);
  for (const line of lines) {
    const match = /^\|\s*`([^`]+)`\s*\|\s*`[^`]+`\s*\|\s*(.+?)\s*\|$/u.exec(line.trim());
    if (!match) continue;
    const peer = match[1].trim();
    if (allowedOptionalPeers && !allowedOptionalPeers.has(peer)) continue;
    const neededBy = match[2];
    if (neededBy.startsWith('_(') || neededBy.startsWith('opt-in ') || neededBy.startsWith('type-only ')) continue;

    const items = [];
    let depth = 0;
    let start = 0;
    for (let i = 0; i <= neededBy.length; i++) {
      const ch = neededBy[i];
      if (ch === '(') depth++;
      else if (ch === ')') depth--;
      else if ((ch === ',' && depth === 0) || i === neededBy.length) {
        const segment = neededBy.slice(start, i).trim();
        if (segment) items.push(segment);
        start = i + 1;
      }
    }

    for (const item of items) {
      const tagMatch = /^`(lr-[a-z0-9-]+)`(.*)$/u.exec(item);
      if (!tagMatch) continue;
      const tag = tagMatch[1];
      const note = tagMatch[2].trim();
      const isEnhancement =
        /^\((?:optional|enhancement|extra features?)\)$/iu.test(note) ||
        Boolean(enhancementPeers && Object.hasOwn(enhancementPeers, tag) && enhancementPeers[tag].includes(peer));
      if (!isEnhancement) continue;
      let set = result.get(tag);
      if (!set) result.set(tag, (set = new Set()));
      set.add(peer);
    }
  }
  return result;
}

/**
 * Parses `llms/peers.md`'s generated optional-peer table into per-tag required peer groups,
 * excluding enhancement-only peers that a component works without (`OPTIONAL_PEER_ENHANCEMENTS`).
 * Each requirement for a tag is a list of alternative peer-sets (any satisfied set fulfills it),
 * e.g. `lr-map` accepts `[['@aceshooting/lyra-map'], ['maplibre-gl']]` and `lr-spreadsheet-viewer`
 * accepts `[['xlsx'], ['fflate', 'saxes']]`.
 */
export function parsePeersMarkdown(markdown, allowedOptionalPeers, enhancementPeers = OPTIONAL_PEER_ENHANCEMENTS) {
  const peerRows = new Map();
  const lines = markdown.split(/\r?\n/);
  for (const line of lines) {
    const match = /^\|\s*`([^`]+)`\s*\|\s*`[^`]+`\s*\|\s*(.+?)\s*\|$/u.exec(line.trim());
    if (!match) continue;
    const peer = match[1].trim();
    if (allowedOptionalPeers && !allowedOptionalPeers.has(peer)) continue;
    const neededBy = match[2];
    if (neededBy.startsWith('_(') || neededBy.startsWith('opt-in ') || neededBy.startsWith('type-only ')) continue;

    // Split on top-level commas (outside parentheses) so `(or `fflate` + `saxes`)` stays attached to its tag.
    const items = [];
    let depth = 0;
    let start = 0;
    for (let i = 0; i <= neededBy.length; i++) {
      const ch = neededBy[i];
      if (ch === '(') depth++;
      else if (ch === ')') depth--;
      else if ((ch === ',' && depth === 0) || i === neededBy.length) {
        const segment = neededBy.slice(start, i).trim();
        if (segment) items.push(segment);
        start = i + 1;
      }
    }

    for (const item of items) {
      const tagMatch = /^`(lr-[a-z0-9-]+)`(.*)$/u.exec(item);
      if (!tagMatch) continue;
      const tag = tagMatch[1];
      const note = tagMatch[2].trim();
      if (/^\((?:optional|enhancement|extra features?)\)$/iu.test(note)) continue;
      if (enhancementPeers && Object.hasOwn(enhancementPeers, tag) && enhancementPeers[tag].includes(peer)) {
        continue;
      }
      const alternatives = [[peer]];
      const orMatch = /^\(or\s+(.+)\)$/u.exec(note);
      if (orMatch) {
        const altPeers = [...orMatch[1].matchAll(/`([^`]+)`/gu)].map((m) => m[1]);
        if (altPeers.length > 0) alternatives.push(altPeers);
      }
      let tagMap = peerRows.get(tag);
      if (!tagMap) peerRows.set(tag, (tagMap = new Map()));
      const key = alternatives.map((group) => [...group].sort().join('+')).sort().join('|');
      tagMap.set(key, alternatives);
    }
  }
  const isSubsumedBy = (weaker, stronger) =>
    stronger.every((strongGroup) =>
      weaker.some((weakGroup) => weakGroup.every((peer) => strongGroup.includes(peer))),
    );
  const result = new Map();
  for (const [tag, groups] of peerRows) {
    const list = [...groups.values()];
    const minimal = list.filter(
      (candidate, index) =>
        !list.some((other, otherIndex) => otherIndex !== index && isSubsumedBy(candidate, other)),
    );
    result.set(tag, minimal);
  }
  return result;
}

function loadUsageCatalog({ packageRoot = resolveLyraPackageRoot(), cwd = process.cwd(), metadataPath, checkImports, checkPeers } = {}) {
  const manifest =
    readJsonIfExists(join(packageRoot, 'custom-elements.slim.json')) ??
    readJsonIfExists(join(packageRoot, 'custom-elements.json'));
  if (!manifest) {
    throw new Error(`Could not load custom-elements manifest from ${packageRoot}`);
  }
  const elements = new Map();
  const companionSpecifierRegisters = new Map();
  addManifestElements(manifest, elements, '@aceshooting/lyra-ui');
  addCompanionManifests(elements, cwd, companionSpecifierRegisters);

  const metadataFile = metadataPath ?? join(packageRoot, 'scripts', 'fixtures', 'component-metadata.json');
  const metadata = readJsonIfExists(metadataFile);
  if (metadata) addMetadataDeprecations(metadata, elements, { override: Boolean(metadataPath) });

  const registrations = checkImports ? readJsonIfExists(join(packageRoot, 'registrations.json')) : undefined;
  const specifierRegisters = new Map();
  for (const row of [...(registrations?.entries ?? []), ...(registrations?.integrations ?? [])]) {
    if (typeof row.entry !== 'string' || !Array.isArray(row.registers)) continue;
    const normalized = row.entry.replace(/^\.\//, '');
    // A lazily registered tag exists only once the importing element itself needs it, so the import
    // does not cover the same tag used on its own.
    const registers = row.registers.filter((tag) => !row.lazyRegisters?.includes(tag));
    specifierRegisters.set(normalized, registers);
    specifierRegisters.set(normalized.replace(/\.js$/, ''), registers);
    specifierRegisters.set(normalized.replace(/\.js$/, '.ts'), registers);
  }

  const pkg = readJsonIfExists(join(packageRoot, 'package.json'));
  for (const specifier of checkImports ? Object.keys(pkg?.exports ?? {}) : []) {
    const family = /^\.\/components\/([a-z][a-z-]*)$/u.exec(specifier)?.[1];
    if (!family) continue;
    // A family entry registers what its barrel imports or re-exports, which is not every tag of the directory.
    const barrel = [join(packageRoot, 'dist', 'components', family, 'index.js'), join(packageRoot, 'src', 'components', family, 'index.ts')].find(existsSync);
    if (!barrel) continue;
    const registers = new Set();
    for (const [, entry, name] of readFileSync(barrel, 'utf8').matchAll(/\b(?:from|import)\s*['"](?:\.\.\/(lr-[a-z0-9-]+)|\.\/[a-z0-9-]+\/([a-z0-9-]+)-register)\.js['"]/gu)) {
      const tag = entry ?? `lr-${name}`;
      for (const registered of specifierRegisters.get(`components/${tag}`) ?? [tag]) registers.add(registered);
    }
    specifierRegisters.set(`components/${family}`, [...registers]);
  }
  const optionalPeers = new Set(
    Object.entries(pkg?.peerDependenciesMeta ?? {})
      .filter(([, meta]) => meta?.optional)
      .map(([name]) => name),
  );
  for (const name of Object.keys(pkg?.peerDependencies ?? {})) {
    if (!optionalPeers.size) optionalPeers.add(name);
  }

  const peersMarkdownPath = join(packageRoot, 'llms', 'peers.md');
  const peersMarkdown = checkPeers && existsSync(peersMarkdownPath) ? readFileSync(peersMarkdownPath, 'utf8') : null;
  const tagPeers = peersMarkdown
    ? parsePeersMarkdown(peersMarkdown, optionalPeers, OPTIONAL_PEER_ENHANCEMENTS)
    : new Map();
  const tagEnhancementPeers = peersMarkdown
    ? parseEnhancementPeersMarkdown(peersMarkdown, optionalPeers, OPTIONAL_PEER_ENHANCEMENTS)
    : new Map();
  const componentsDocDir = join(packageRoot, 'llms', 'components');
  if (existsSync(componentsDocDir)) {
    const peerBearingTags = new Set([...tagPeers.keys(), ...tagEnhancementPeers.keys()]);
    for (const tag of peerBearingTags) {
      const docPath = join(componentsDocDir, `${tag}.md`);
      if (!existsSync(docPath)) continue;
      const docEnhancements = parseComponentEnhancementPeers(readFileSync(docPath, 'utf8'));
      if (docEnhancements.length === 0) continue;
      let enhSet = tagEnhancementPeers.get(tag);
      if (!enhSet) tagEnhancementPeers.set(tag, (enhSet = new Set()));
      for (const peer of docEnhancements) {
        if (!optionalPeers.size || optionalPeers.has(peer)) enhSet.add(peer);
      }
      const requirements = tagPeers.get(tag);
      if (!requirements) continue;
      const filtered = requirements.filter(
        (alternatives) => !alternatives.every((group) => group.length === 1 && docEnhancements.includes(group[0])),
      );
      if (filtered.length === 0) tagPeers.delete(tag);
      else tagPeers.set(tag, filtered);
    }
  }

  return {
    elements,
    eventNames: new Set([...elements.values()].flatMap((entry) => [...entry.events])),
    removedNames: readRemovedNames(),
    tagNames: [...elements.keys()].sort(),
    specifierRegisters,
    companionSpecifierRegisters,
    tagPeers,
    tagEnhancementPeers,
  };
}

function buildLineIndex(text) {
  const starts = [0];
  for (let i = 0; i < text.length; i++) {
    if (text[i] === '\n') starts.push(i + 1);
  }
  return (offset) => {
    let low = 0;
    let high = starts.length - 1;
    while (low < high) {
      const mid = (low + high + 1) >> 1;
      if (starts[mid] <= offset) low = mid;
      else high = mid - 1;
    }
    return { line: low + 1, column: offset - starts[low] + 1 };
  };
}

function findHtmlCommentEnd(text, start, limit) {
  if (text.startsWith('>', start + 4)) return Math.min(limit, start + 5);
  if (text.startsWith('->', start + 4)) return Math.min(limit, start + 6);
  const closeMatch = /--!?>/gu;
  closeMatch.lastIndex = start + 4;
  const found = closeMatch.exec(text);
  return found && closeMatch.lastIndex <= limit ? closeMatch.lastIndex : limit;
}

function blankRange(out, start, end) {
  for (let k = start; k < end; k++) {
    if (out[k] !== '\r' && out[k] !== '\n') out[k] = ' ';
  }
}

/**
 * Strips JS/TS line and block comments inside `[start, limit)` without blanking `//` or `/*`
 * inside string or template-literal text chunks (so Lit markup containing protocol-relative URLs
 * or unquoted `//` stays intact). Still blanks HTML `<!-- ... -->` comments inside template text
 * and recursively strips JS comments inside `${ ... }` interpolations.
 */
function blankJsComments(text, out, start, limit, stopAtClosingBrace = false) {
  let i = start;
  let braceDepth = 0;
  while (i < limit) {
    const ch = text[i];
    const next = text[i + 1];
    if (stopAtClosingBrace) {
      if (ch === '{') {
        braceDepth++;
        i++;
        continue;
      }
      if (ch === '}') {
        if (braceDepth === 0) return i + 1;
        braceDepth--;
        i++;
        continue;
      }
    }
    if (ch === '/' && next === '/' && !(i >= 2 && text[i - 1] === ':' && /\w/u.test(text[i - 2]))) {
      const commentStart = i;
      while (i < limit && text[i] !== '\n' && text[i] !== '\r') i++;
      blankRange(out, commentStart, i);
      continue;
    }
    if (ch === '/' && next === '*') {
      const commentStart = i;
      const close = text.indexOf('*/', i + 2);
      i = close === -1 || close + 2 > limit ? limit : close + 2;
      blankRange(out, commentStart, i);
      continue;
    }
    if (ch === '<' && text.startsWith('<!--', i)) {
      const end = findHtmlCommentEnd(text, i, limit);
      blankRange(out, i, end);
      i = end;
      continue;
    }
    if (ch === "'" || ch === '"') {
      const quote = ch;
      i++;
      while (i < limit) {
        if (text[i] === '\\') {
          i += 2;
          continue;
        }
        if (text[i] === '<' && text.startsWith('<!--', i)) {
          const end = findHtmlCommentEnd(text, i, limit);
          const quoteInside = text.indexOf(quote, i + 4);
          if (quoteInside === -1 || quoteInside >= end) {
            blankRange(out, i, end);
            i = end;
            continue;
          }
        }
        if (text[i] === quote || text[i] === '\n') {
          i++;
          break;
        }
        i++;
      }
      continue;
    }
    if (ch === '`') {
      i++;
      while (i < limit) {
        if (text[i] === '\\') {
          i += 2;
          continue;
        }
        if (text[i] === '`') {
          i++;
          break;
        }
        if (text[i] === '$' && text[i + 1] === '{') {
          i = blankJsComments(text, out, i + 2, limit, true);
          continue;
        }
        if (text[i] === '<' && text.startsWith('<!--', i)) {
          const end = findHtmlCommentEnd(text, i, limit);
          const tickInside = text.indexOf('`', i + 4);
          if (tickInside === -1 || tickInside >= end) {
            blankRange(out, i, end);
            i = end;
            continue;
          }
        }
        i++;
      }
      continue;
    }
    i++;
  }
  return i;
}

const NON_JS_SCRIPT_TYPES = new Set([
  'application/json',
  'application/ld+json',
  'importmap',
  'speculationrules',
  'text/plain',
  'text/html',
]);

function isJsScriptOpeningTag(openTag) {
  const typeMatch = /\btype\s*=\s*(?:"([^"]*)"|'([^']*)'|([^\s>]+))/iu.exec(openTag);
  if (!typeMatch) return true;
  const rawType = (typeMatch[1] ?? typeMatch[2] ?? typeMatch[3] ?? '').trim().toLowerCase();
  if (!rawType) return true;
  return !NON_JS_SCRIPT_TYPES.has(rawType);
}

/**
 * Replaces comments with spaces while preserving line breaks and UTF-16 offsets so line/column
 * diagnostics match the original file. Leaves template/string markup intact so HTML inside Lit
 * templates and strings is still scanned, and strips JS/TS comments inside `<script>` blocks
 * (and Astro frontmatter) of HTML/Vue/Svelte/Astro files.
 */
function blankCommentsPreservingMarkup(text, file) {
  const ext = extname(file).toLowerCase();
  // UTF-16 units, like every offset below: spreading would split by code point.
  const out = text.split('');
  const len = text.length;
  if (CONSUMER_SCRIPT_EXTENSIONS.has(ext)) {
    blankJsComments(text, out, 0, len, false);
    return out.join('');
  }
  let i = 0;
  // Astro frontmatter (`--- ... ---` at top of file) contains JS/TS code.
  if (ext === '.astro') {
    const frontmatterMatch = /^(?:\uFEFF)?---[ \t]*\r?\n([\s\S]*?)\r?\n---(?=[ \t]*(?:\r?\n|$))/u.exec(text);
    if (frontmatterMatch) {
      const bodyStart = text.indexOf('\n', 3) + 1;
      const bodyEnd = bodyStart + frontmatterMatch[1].length;
      blankJsComments(text, out, bodyStart, bodyEnd, false);
      i = frontmatterMatch[0].length;
    }
  }
  while (i < len) {
    if (text[i] === '<' && text.startsWith('<!--', i)) {
      const end = findHtmlCommentEnd(text, i, len);
      blankRange(out, i, end);
      i = end;
      continue;
    }
    if (text[i] === '<' && /^<script(?=[\s/>])/iu.test(text.slice(i, i + 8))) {
      const tagEnd = text.indexOf('>', i + 7);
      if (tagEnd === -1) break;
      const openTag = text.slice(i, tagEnd + 1);
      if (openTag.endsWith('/>')) {
        i = tagEnd + 1;
        continue;
      }
      const closeRe = /<\/script\s*>/giu;
      closeRe.lastIndex = tagEnd + 1;
      const closeMatch = closeRe.exec(text);
      const bodyStart = tagEnd + 1;
      const bodyEnd = closeMatch ? closeMatch.index : len;
      if (isJsScriptOpeningTag(openTag)) {
        blankJsComments(text, out, bodyStart, bodyEnd, false);
      }
      i = closeMatch ? closeRe.lastIndex : len;
      continue;
    }
    i++;
  }
  return out.join('');
}

function skipBalancedBraces(text, openBraceIndex) {
  let depth = 0;
  let i = openBraceIndex;
  const len = text.length;
  while (i < len) {
    const ch = text[i];
    if (ch === "'" || ch === '"' || ch === '`') {
      const quote = ch;
      i++;
      while (i < len) {
        if (text[i] === '\\') { i += 2; continue; }
        if (quote === '`' && text[i] === '$' && text[i + 1] === '{') {
          i = skipBalancedBraces(text, i + 1);
          continue;
        }
        if (text[i] === quote) { i++; break; }
        i++;
      }
      continue;
    }
    if (ch === '{') depth++;
    else if (ch === '}') {
      depth--;
      if (depth === 0) return i + 1;
    }
    i++;
  }
  return len;
}

function parseOpeningTagAttributes(text, start, end) {
  const attributes = [];
  let i = start;
  while (i < end) {
    while (i < end && /\s/.test(text[i])) i++;
    if (i >= end) break;
    if (text[i] === '/' && i + 1 === end) break;
    if (text[i] === '/' && /\s/.test(text[i + 1] ?? '')) { i++; continue; }
    // Skip Lit `${...}` directives and JSX/Svelte `{...spread}` expressions.
    if (text[i] === '$' && text[i + 1] === '{') {
      i = skipBalancedBraces(text, i + 1);
      continue;
    }
    if (text[i] === '{') {
      i = skipBalancedBraces(text, i);
      continue;
    }
    const nameStart = i;
    while (i < end && !/[\s=/>]/.test(text[i])) {
      if (text[i] === '$' && text[i + 1] === '{') {
        i = skipBalancedBraces(text, i + 1);
        continue;
      }
      if (text[i] === '{') {
        i = skipBalancedBraces(text, i);
        continue;
      }
      i++;
    }
    const rawName = text.slice(nameStart, i);
    while (i < end && /\s/.test(text[i])) i++;
    if (text[i] === '=') {
      i++;
      while (i < end && /\s/.test(text[i])) i++;
      if (i < end) {
        if (text[i] === '"' || text[i] === "'") {
          const quote = text[i];
          i++;
          while (i < end) {
            if (text[i] === '\\') { i += 2; continue; }
            if (text[i] === '$' && text[i + 1] === '{') {
              i = skipBalancedBraces(text, i + 1);
              continue;
            }
            if (text[i] === quote) { i++; break; }
            i++;
          }
        } else if (text[i] === '$' && text[i + 1] === '{') {
          i = skipBalancedBraces(text, i + 1);
        } else if (text[i] === '{') {
          i = skipBalancedBraces(text, i);
        } else {
          while (i < end && !/[\s>]/.test(text[i])) {
            if (text[i] === '/' && i + 1 === end) break;
            i++;
          }
        }
      }
    }
    if (rawName && !rawName.includes('${') && !rawName.includes('{')) {
      attributes.push({ rawName, offset: nameStart });
    }
  }
  return attributes;
}

/** Extracts `<lr-*>` opening tags and their attributes from a source file. */
export function scanMarkupTags(text, file, content = blankCommentsPreservingMarkup(text, file)) {
  const locate = buildLineIndex(text);
  const tags = [];
  const openRe = /<(lr-[a-z][a-z0-9-]*)(?=[\s/>])/giu;
  let match;
  while ((match = openRe.exec(content))) {
    const tag = match[1].toLowerCase();
    const tagOffset = match.index;
    const attrStart = match.index + match[0].length;
    let i = attrStart;
    const len = content.length;
    while (i < len) {
      const ch = content[i];
      if (ch === '"' || ch === "'") {
        const quote = ch;
        i++;
        while (i < len) {
          if (content[i] === '\\') { i += 2; continue; }
          if (content[i] === '$' && content[i + 1] === '{') {
            i = skipBalancedBraces(content, i + 1);
            continue;
          }
          if (content[i] === quote) { i++; break; }
          i++;
        }
        continue;
      }
      if (ch === '$' && content[i + 1] === '{') {
        i = skipBalancedBraces(content, i + 1);
        continue;
      }
      if (ch === '{') {
        i = skipBalancedBraces(content, i);
        continue;
      }
      if (ch === '>') break;
      i++;
    }
    if (i >= len) break;
    const attributes = parseOpeningTagAttributes(content, attrStart, i).map(({ rawName, offset }) => ({
      rawName,
      ...locate(offset),
    }));
    tags.push({ tag, ...locate(tagOffset), attributes, start: tagOffset, nameEnd: attrStart, end: i, selfClosing: content[i - 1] === '/' });
    openRe.lastIndex = i + 1;
  }
  return tags;
}

/** Vue reads these from the template and sets no attribute. */
const VUE_BUILTIN_ATTRIBUTES = new Set(['key', 'ref']);

function isFrameworkOrGlobalAttribute(rawName, isJsx) {
  if (/^[.@:#*([]/.test(rawName)) return true;
  if (rawName.includes(':')) return true;
  const lower = rawName.toLowerCase();
  if (GLOBAL_HTML_ATTRIBUTES.has(lower)) return true;
  if (lower.startsWith('aria-') || lower.startsWith('data-')) return true;
  if (
    lower === 'defer-hydration' ||
    lower.startsWith('hydrate-internals-') ||
    lower.startsWith('_ngcontent-') ||
    lower.startsWith('_nghost-') ||
    lower.startsWith('v-') ||
    lower.startsWith('x-') ||
    lower.startsWith('hx-') ||
    lower.startsWith('ng-')
  ) {
    return true;
  }
  if (/^on[a-z]+$/u.test(lower)) return true;
  if (isJsx) {
    if (JSX_BUILTIN_ATTRIBUTES.has(lower)) return true;
    if (/^on[A-Z]/u.test(rawName)) return true;
  }
  return false;
}

function isTypeOnlyNamedClause(clause) {
  const trimmed = clause.trim();
  if (!trimmed.startsWith('{') || !trimmed.endsWith('}')) return false;
  const inner = trimmed.slice(1, -1).trim();
  // `import {} from '...'` has runtime side effects; only non-empty lists of `type X` are erased.
  if (!inner) return false;
  const entries = inner.split(',').map((item) => item.trim()).filter(Boolean);
  return entries.length > 0 && entries.every((item) => /^type\s+/u.test(item));
}

function extractRuntimeModuleSpecifiers(content) {
  const specifiers = [];
  // 1. Static side-effect imports: `import 'spec'`
  for (const match of content.matchAll(/\bimport\s*(['"])([^'"]+)\1/gu)) {
    specifiers.push(match[2]);
  }
  // 2. Static `import ... from 'spec'` / `export ... from 'spec'` (skipping type-only forms)
  const staticFromRe = /\b(?:import|export)\s+(?!\s)(type\b\s*(?![\s,]*from\b))?((?:(?!\b(?:import|export)\b)[^;'"])*?)\bfrom\s*(['"])([^'"]+)\3/gu;
  for (const match of content.matchAll(staticFromRe)) {
    const [, typeKeyword, clause, , specifier] = match;
    if (typeKeyword) continue;
    if (isTypeOnlyNamedClause(clause)) continue;
    specifiers.push(specifier);
  }
  // 3. Dynamic `import('spec')` (skipping TS type-position `import('spec').SomeType`)
  for (const match of content.matchAll(/\bimport\s*\(\s*(['"])([^'"]+)\1\s*\)/gu)) {
    const after = content.slice(match.index + match[0].length);
    const propAccess = /^\s*\.\s*([A-Za-z_$][\w$]*)/u.exec(after);
    if (propAccess && !['then', 'catch', 'finally'].includes(propAccess[1])) continue;
    specifiers.push(match[2]);
  }
  // 4. CommonJS `require('spec')`
  for (const match of content.matchAll(/\brequire\s*\(\s*(['"])([^'"]+)\1\s*\)/gu)) {
    specifiers.push(match[2]);
  }
  return specifiers;
}

function collectRegisteredTagsFromSource(text, file, catalog) {
  const content = blankCommentsPreservingMarkup(text, file);
  const covered = new Set();
  // Whole packages whose elements this source registers. Only the CDN build brings the companions.
  const coveredPackages = new Set();
  const coverUi = () => coveredPackages.add('@aceshooting/lyra-ui');
  const coverAll = () => coveredPackages.add('*');

  const handleSpecifier = (specifier) => {
    if (/^@aceshooting\/lyra-ui\/(?:all|autoloader-cdn)(?:\.js)?$/u.test(specifier)) {
      coverUi();
      return;
    }
    // The plain autoloader does nothing until it is started; see startsAutoloader().
    if (/^@aceshooting\/lyra-ui\/autoloader(?:\.js)?$/u.test(specifier)) return;
    if (/^@aceshooting\/lyra-cdn(?:\/|$)/u.test(specifier)) {
      coverAll();
      return;
    }
    const lyraMatch = /^@aceshooting\/lyra-ui\/(.+)$/u.exec(specifier);
    if (lyraMatch) {
      const sub = lyraMatch[1].replace(/^\.\//, '');
      const registered = catalog.specifierRegisters.get(sub);
      if (registered) {
        for (const tag of registered) covered.add(tag);
      } else {
        const tagMatch = /^components\/(lr-[a-z0-9-]+)(?:\.(?:js|ts))?$/u.exec(sub);
        if (tagMatch) covered.add(tagMatch[1]);
      }
      return;
    }
    const companionRegistered = catalog.companionSpecifierRegisters.get(specifier);
    if (companionRegistered) {
      for (const tag of companionRegistered) covered.add(tag);
    }
  };

  for (const specifier of extractRuntimeModuleSpecifiers(content)) {
    handleSpecifier(specifier);
  }
  for (const match of content.matchAll(/<script\b[^>]*\bsrc\s*=\s*(['"])([^'"]+)\1/giu)) {
    const source = match[2];
    const single = /\/components\/(lr-[a-z0-9-]+)\.js(?:[?#]|$)/iu.exec(source)?.[1];
    if (single) handleSpecifier(`@aceshooting/lyra-ui/components/${single.toLowerCase()}.js`);
    else if (/\/autoloader\.js(?:[?#]|$)/iu.test(source)) continue;
    else if (/lyra-cdn|lyra-ui\.loader/iu.test(source)) coverAll();
    else if (/\/lyra-ui(?:@[^/]*)?\/(?:dist\/)?lyra\.js(?:[?#]|$)/iu.test(source)) continue; // The root entry registers nothing.
    else if (/lyra-ui|autoloader/iu.test(source)) coverUi();
  }
  if (startsAutoloader(content)) coverUi();

  return { covered, coveredPackages };
}

/**
 * Whether a source starts the autoloader: it uses `start`, its alias `startLoader`, or `discover` of
 * that module, or re-exports it for another module to start. Loading the module alone does nothing.
 */
function startsAutoloader(content) {
  if (!content.includes('@aceshooting/lyra-ui/autoloader')) return false;
  const specifier = String.raw`(?<quote>['"])@aceshooting\/lyra-ui\/autoloader(?:\.js)?\k<quote>`;
  const starter = String.raw`(?:start|startLoader|discover)(?![$\w])`;
  const uses = (pattern) => new RegExp(pattern, 'u').test(content);
  const escaped = (name) => name.replaceAll('$', '\\$');
  // A call, a reference passed on as a value, or a Vue handler. The bare word also occurs as text, as an
  // attribute or CSS value, as an object key and as the name of another method.
  const usesLocal = (name, code) => {
    const word = String.raw`(?<![$\w.])${escaped(name)}`;
    const declared = String.raw`\([^()]*\)\s*(?:(?::\s*[$\w<][^;{}=]*)?\{|:\s*[$\w<>[\]| ]+[;\n])`;
    return [
      String.raw`(?<!\bfunction\s+)${word}(?:\?\.)?(?=\()(?!${declared})`,
      String.raw`\?\s*${word}(?:\(|\s*:)`,
      String.raw`${word}\s*\.\s*(?:bind|call|apply)\b`,
      String.raw`(?:[(,={[?]|=>|&&|\|\||\breturn|\bdefault)\s*${word}\s*(?:[,;)\]}\n?]|\|\||&&|\bas\b|$)`,
      // `{ boot: start }` but not the CSS `{ text-align: start }`, and the last branch of a condition.
      String.raw`[{,]\s*[$\w]+\s*:\s*${word}\s*[,}]`,
      String.raw`\?[^:;?]{1,200}:\s*${word}\s*[,;)\]}\n]`,
      String.raw`(?:@|\bv-on:|:)[\w:.-]+\s*=\s*(['"])\s*${word}\s*\1`,
    ].some((pattern) => new RegExp(pattern, 'u').test(code));
  };
  // `{ start }`, `{ start as scan }` or `{ start: scan }`, whose local name is used outside `declaration`.
  const startsNamed = (names, declaration) => names.split(',').some((name) => {
    const local = new RegExp(String.raw`^\s*${starter}(?:\s*(?:\bas\b|:)\s*([$\w]+))?\s*$`, 'u').exec(name);
    return local !== null && usesLocal(local[1] ?? name.trim(), content.replace(declaration, () => ''));
  });
  // The namespace, or a promise of it: `loader.start()`, `(await loader).start()`, `loader.then(({ start }) => ...)`.
  const member = String.raw`[\s)!]*(?:\?\.|\.)\s*(?:then\s*\([^;]{0,300}?(?<![$\w]))?${starter}`;
  const startsNamespace = (name) => uses(String.raw`(?<![$\w.])${escaped(name)}${member}`) ||
    uses(String.raw`\{[^{}]{0,300}(?<![$\w])${starter}[^{}]{0,300}\}\s*=\s*(?:await\s+)?${escaped(name)}(?![$\w])`);

  for (const match of content.matchAll(new RegExp(String.raw`\b(import|export)\s+(?!\s|type\b)((?:(?!\b(?:import|export)\b)[^;'"])*?)\bfrom\s*${specifier}`, 'gu'))) {
    const [, keyword, clause] = match;
    if (keyword === 'export') {
      if (clause.includes('*') || new RegExp(String.raw`(?<!\btype\s+)(?<![$\w])${starter}`, 'u').test(clause)) return true;
      continue;
    }
    const namespace = /\*\s*as\s+([$\w]+)/u.exec(clause);
    if (namespace ? startsNamespace(namespace[1]) : startsNamed(/\{([^}]*)\}/u.exec(clause)?.[1] ?? '', match[0])) return true;
  }
  const loads = String.raw`\b(?:import|require)\s*\(\s*${specifier}\s*\)`;
  if (uses(loads + member)) return true;
  for (const match of content.matchAll(new RegExp(String.raw`(?:(?<![$\w.])(?<name>[$\w]+)(?:\s*:[^=;]{1,300})?|\{(?<names>[^{}]*)\})\s*=\s*(?:await\s+)?${loads}`, 'gu'))) {
    if (match.groups.name ? startsNamespace(match.groups.name) : startsNamed(match.groups.names, match[0])) return true;
  }
  return false;
}

function findNearestPackageJson(startDir) {
  let current = resolve(startDir);
  for (;;) {
    const candidate = join(current, 'package.json');
    if (existsSync(candidate)) return candidate;
    const parent = dirname(current);
    if (parent === current) return null;
    current = parent;
  }
}

function installedPeerNames(packageJsonPath) {
  const present = new Set();
  if (!packageJsonPath) return present;
  const pkg = readJsonIfExists(packageJsonPath);
  for (const field of ['dependencies', 'devDependencies', 'peerDependencies', 'optionalDependencies']) {
    for (const name of Object.keys(pkg?.[field] ?? {})) present.add(name);
  }
  return present;
}

function isPeerInstalledInNodeModules(peer, packageDir) {
  if (!packageDir) return false;
  return existsSync(join(packageDir, 'node_modules', ...peer.split('/'), 'package.json'));
}

export function checkUsage(targets, options = {}) {
  const {
    cwd = process.cwd(),
    checkImports = false,
    checkPeers = false,
    packageRoot = resolveLyraPackageRoot(),
    metadataPath,
    packageJsonPath,
    onNote,
  } = options;

  const catalog = loadUsageCatalog({ packageRoot, cwd, metadataPath, checkImports, checkPeers });
  const files = collectConsumerSourceFiles(targets.length ? targets : [cwd], USAGE_EXTENSIONS, cwd, onNote);
  const candidates = [];
  const advisories = [];
  const firstTagOccurrence = new Map();
  const registeredTags = new Set();
  const registeredPackages = new Set();

  const ownEvents = new Set();
  for (const file of files) {
    const text = readFileSync(file, 'utf8');
    const relFile = relative(cwd, file).replaceAll('\\', '/');
    const ext = extname(file).toLowerCase();
    const isJsx = ext === '.tsx' || ext === '.jsx';
    // React 19 and Svelte 5 bind a custom event as `onlr-change={...}`; in HTML that attribute does nothing.
    const isSvelte = ext === '.svelte';
    const bindsOnEvents = isJsx || isSvelte;

    if (checkImports) {
      const imports = collectRegisteredTagsFromSource(text, file, catalog);
      for (const name of imports.coveredPackages) registeredPackages.add(name);
      for (const tag of imports.covered) registeredTags.add(tag);
    }

    const content = blankCommentsPreservingMarkup(text, file);
    for (const event of ownEventNames(content)) ownEvents.add(event);
    const locate = buildLineIndex(text);
    const occurrences = scanMarkupTags(text, file, content);
    const ranges = contentRanges(content, occurrences);

    for (const occurrence of occurrences) {
      const element = catalog.elements.get(occurrence.tag);
      if (!element) {
        const suggestion = nearest(occurrence.tag, catalog.tagNames);
        candidates.push({
          rule: 'unknown-tag',
          severity: 'error',
          file: relFile,
          line: occurrence.line,
          column: occurrence.column,
          tag: occurrence.tag,
          message: suggestion
            ? `Unknown element <${occurrence.tag}>. Did you mean <${suggestion}>?`
            : `Unknown element <${occurrence.tag}>.`,
        });
        continue;
      }

      if (!firstTagOccurrence.has(occurrence.tag)) {
        firstTagOccurrence.set(occurrence.tag, {
          file: relFile,
          line: occurrence.line,
          column: occurrence.column,
          ownerPackage: element.ownerPackage,
          importHint: element.importHint,
        });
      }

      if (element.deprecated) {
        candidates.push({
          rule: 'deprecated-tag',
          severity: 'warning',
          file: relFile,
          line: occurrence.line,
          column: occurrence.column,
          tag: occurrence.tag,
          message: `Deprecated element <${occurrence.tag}>: ${element.deprecated}`,
        });
      }

      const report = (rule, severity, { line, column }, name, message) => candidates.push({
        rule, severity, file: relFile, line, column, tag: occurrence.tag, attribute: name, message,
      });
      const removedAs = (kind, name, current) =>
        catalog.removedNames.describe(occurrence.tag, kind, name, (candidate) => current.has(candidate));
      const unknownMessage = (kind, name, replacement, known) => {
        const suggestion = replacement ? undefined : nearest(kind === 'property' ? name : name.toLowerCase(), [...known].sort());
        return `Unknown ${kind} "${name}" on <${occurrence.tag}>.${replacement ? ` ${replacement}` : suggestion ? ` Did you mean "${suggestion}"?` : ''}`;
      };
      const range = ranges.get(occurrence.start);

      const checkEvent = (name, position) => {
        const deprecation = element.deprecatedEvents.get(name);
        if (deprecation) {
          report('deprecated-attribute', 'warning', position, name, `Deprecated event "${name}" on <${occurrence.tag}>: ${deprecation}`);
          return;
        }
        if (!name.startsWith('lr-') || element.events.has(name)) return;
        // Events bubble, so a listener can wait for an element inside this one.
        const firedElsewhere = catalog.eventNames.has(name);
        const formerOwners = catalog.removedNames.formerOwnersOf(name);
        const wasOwn = formerOwners.includes(occurrence.tag);
        if (firedElsewhere && !wasOwn) return;
        if (firedElsewhere && range && occurrences.some(({ tag, start }) =>
          start >= range[0] && start < range[1] && catalog.elements.get(tag)?.events.has(name))) return;
        if (range && (firedElsewhere || !formerOwners.length) && hasOpaqueContent(content, range, (tag) => catalog.elements.has(tag))) return;
        const replacements = new Set((wasOwn ? [occurrence.tag] : formerOwners).map((tag) =>
          catalog.removedNames.describe(tag, 'event', name, (candidate) => catalog.elements.get(tag)?.events.has(candidate))));
        const replacement = replacements.size === 1 ? [...replacements][0] : undefined;
        report('unknown-event', 'error', position, name, unknownMessage('event', name, replacement, element.events));
      };

      const checkBinding = ({ name, kinds, mayBeForeign }, position) => {
        const { property, attribute } = kinds;
        const deprecation = (property && element.deprecatedProperties.get(property)) ||
          (attribute && element.deprecatedAttributes.get(attribute));
        const kind = property ? 'property' : 'attribute';
        if (deprecation) {
          report('deprecated-attribute', 'warning', position, name, `Deprecated ${kind} "${name}" on <${occurrence.tag}>: ${deprecation}`);
          return;
        }
        if ((property && element.properties.has(property)) || (attribute && element.attributes.has(attribute))) return;
        const replacement = (property && removedAs('property', property, element.properties)) ||
          (attribute && removedAs('attribute', attribute, element.attributes));
        if (!replacement && (mayBeForeign || isFrameworkOrGlobalAttribute(name, isJsx))) return;
        // `properties` also holds each camel-case name in lower case, which nobody should write.
        const camel = new Set([...element.properties].filter((entry) => entry !== entry.toLowerCase()).map((entry) => entry.toLowerCase()));
        const known = property ? [...element.properties].filter((entry) => !camel.has(entry)) : element.attributes;
        report(`unknown-${kind}`, 'error', position, name, unknownMessage(kind, name, replacement, known));
      };

      const checkSlots = range && (element.deprecatedSlots.size || catalog.removedNames.slotOwners.has(occurrence.tag));
      for (const { name, offset } of checkSlots ? filledSlots(content, range) : []) {
        const deprecation = element.deprecatedSlots.get(name);
        if (deprecation) {
          report('deprecated-slot', 'warning', locate(offset), name, `Deprecated slot "${name}" on <${occurrence.tag}>: ${deprecation}`);
          continue;
        }
        const removed = element.slots.has(name) ? undefined : removedAs('slot', name, element.slots);
        if (removed) report('unknown-slot', 'error', locate(offset), name, unknownMessage('slot', name, removed, []));
      }

      const shorthands = isSvelte
        ? svelteShorthands(content, occurrence).map(({ rawName, offset }) => ({ rawName, ...locate(offset) }))
        : [];
      for (const attr of [...occurrence.attributes, ...shorthands]) {
        const rawName = attr.rawName;
        const binding = templateBinding(rawName, { bindsOnEvents, isJsx });
        if (binding) {
          if (binding.event) checkEvent(binding.event, attr);
          else if (!binding.ignored) checkBinding(binding, attr);
          continue;
        }
        const normalized = rawName.startsWith('?') ? rawName.slice(1) : rawName;
        if (!normalized) continue;
        // In JSX and Svelte, check exact case-sensitive deprecated properties before global/JSX exemptions
        // so deprecated camelCase aliases (e.g. `autoCorrect`, `readOnly`) still warn while
        // canonical lowercase names (`autocorrect`, `readonly`) remain clean.
        if (bindsOnEvents) {
          const propDeprecation = element.deprecatedProperties.get(normalized);
          if (propDeprecation) {
            candidates.push({
              rule: 'deprecated-attribute',
              severity: 'warning',
              file: relFile,
              line: attr.line,
              column: attr.column,
              tag: occurrence.tag,
              attribute: normalized,
              message: `Deprecated property "${normalized}" on <${occurrence.tag}>: ${propDeprecation}`,
            });
            continue;
          }
        }
        if (isFrameworkOrGlobalAttribute(normalized, isJsx)) continue;
        if (ext === '.vue' && VUE_BUILTIN_ATTRIBUTES.has(normalized)) continue;
        const lower = normalized.toLowerCase();
        const isKnown =
          element.attributes.has(lower) ||
          (bindsOnEvents && (element.properties.has(normalized) || element.properties.has(lower)));
        if (!isKnown) {
          const replacement = removedAs('attribute', lower, element.attributes) ??
            (bindsOnEvents ? removedAs('property', normalized, element.properties) : undefined);
          report('unknown-attribute', 'error', attr, normalized, unknownMessage('attribute', normalized, replacement, element.attributes));
          continue;
        }
        const deprecation = element.deprecatedAttributes.get(lower);
        if (deprecation) {
          candidates.push({
            rule: 'deprecated-attribute',
            severity: 'warning',
            file: relFile,
            line: attr.line,
            column: attr.column,
            tag: occurrence.tag,
            attribute: normalized,
            message: `Deprecated attribute "${normalized}" on <${occurrence.tag}>: ${deprecation}`,
          });
        }
      }
    }
  }

  if (checkImports && !registeredPackages.has('*')) {
    for (const [tag, location] of firstTagOccurrence) {
      if (registeredTags.has(tag) || registeredPackages.has(location.ownerPackage)) continue;
      const hint = location.ownerPackage === '@aceshooting/lyra-ui'
        ? `import '@aceshooting/lyra-ui/components/${tag}.js';`
        : location.importHint ?? `import '${location.ownerPackage}';`;
      candidates.push({
        rule: 'missing-import',
        severity: 'error',
        file: location.file,
        line: location.line,
        column: location.column,
        tag,
        message: `<${tag}> is used without a matching registration import, autoloader, or all.js import (add \`${hint}\`).`,
      });
    }
  }

  if (checkPeers) {
    const resolvedPackageJson = packageJsonPath ?? findNearestPackageJson(files[0] ? dirname(files[0]) : cwd);
    const declaredPeers = installedPeerNames(resolvedPackageJson);
    const consumerPackageDir = resolvedPackageJson ? dirname(resolvedPackageJson) : null;
    const hasPeer = (peer) => declaredPeers.has(peer) || isPeerInstalledInNodeModules(peer, consumerPackageDir);
    const packageLabel = resolvedPackageJson
      ? relative(cwd, resolvedPackageJson).replaceAll('\\', '/') || 'package.json'
      : 'package.json';

    for (const [tag, location] of firstTagOccurrence) {
      const requirements = catalog.tagPeers.get(tag) ?? [];
      for (const alternatives of requirements) {
        const satisfied = alternatives.some((group) => group.every(hasPeer));
        if (satisfied) continue;
        const requirementText = alternatives.map((group) => group.join(' + ')).join(' or ');
        candidates.push({
          rule: 'missing-peer',
          severity: 'error',
          file: location.file,
          line: location.line,
          column: location.column,
          tag,
          peers: alternatives,
          message: `<${tag}> requires optional peer ${requirementText}, which is not listed in ${packageLabel}.`,
        });
      }
      const enhancementPeers = [...(catalog.tagEnhancementPeers.get(tag) ?? [])].sort();
      for (const peer of enhancementPeers) {
        if (hasPeer(peer)) continue;
        advisories.push({
          rule: 'optional-peer-advisory',
          severity: 'advisory',
          file: location.file,
          line: location.line,
          column: location.column,
          tag,
          peer,
          peers: [[peer]],
          message: `<${tag}> uses ${peer} only for extra features (not required for baseline rendering); not listed in ${packageLabel}.`,
        });
      }
    }
  }

  // The application may dispatch this event in a later file. Keep only the names
  // and pending findings across files so scanning a directory can release each source.
  const findings = candidates.filter((finding) => finding.rule !== 'unknown-event' || !ownEvents.has(finding.attribute));
  const byRule = {};
  let errors = 0;
  let warnings = 0;
  for (const finding of findings) {
    byRule[finding.rule] = (byRule[finding.rule] ?? 0) + 1;
    if (finding.severity === 'error') errors++;
    else warnings++;
  }

  return {
    files: files.map((file) => relative(cwd, file).replaceAll('\\', '/')),
    findings,
    advisories,
    summary: {
      files: files.length,
      findings: findings.length,
      advisories: advisories.length,
      errors,
      warnings,
      byRule,
    },
  };
}

export function runCheckUsage(args, options = {}) {
  if (args.includes('--help') || args.includes('-h')) {
    console.log(usage);
    return 0;
  }
  let checkImports = false;
  let checkPeers = false;
  let json = false;
  let quiet = false;
  const targets = [];

  try {
    for (const arg of args) {
      if (arg === '--check-imports') checkImports = true;
      else if (arg === '--check-peers') checkPeers = true;
      else if (arg === '--json') json = true;
      else if (arg === '--quiet' || arg === '-q') quiet = true;
      else if (arg.startsWith('-')) throw new Error(`Unknown option ${arg}`);
      else targets.push(arg);
    }

    const report = checkUsage(targets, { ...options, checkImports, checkPeers, onNote: console.error });
    if (json) {
      console.log(JSON.stringify(report, null, 2));
    } else {
      const describe = (entry) => ` [${entry.rule}] ${entry.message}`;
      printDiagnostics(report.findings, describe, console.error);
      if (!quiet) printDiagnostics(report.advisories, describe, console.log);
      if (!quiet || report.findings.length > 0) {
        const advisorySuffix = report.summary.advisories > 0
          ? ` and ${report.summary.advisories} advisory(s)`
          : '';
        console.log(`Checked ${report.summary.files} file(s), found ${report.summary.findings} issue(s)${advisorySuffix}.`);
      }
    }
    return report.findings.length > 0 ? 1 : 0;
  } catch (error) {
    console.error(`check-usage: ${error.message}`);
    return 2;
  }
}
