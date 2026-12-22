import { existsSync, readFileSync } from 'node:fs';
import { createRequire } from 'node:module';
import { dirname, extname, join, relative, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { collectConsumerSourceFiles } from './consumer-tokens.mjs';

const usage = `Usage: lyra-ui check-usage [options] [path or glob ...]
Check HTML, TypeScript, JSX, Vue, Svelte and Astro sources for unknown <lr-*> tags,
unknown attributes, deprecated usage, missing registration imports, and missing optional peers.
Directories are scanned recursively. Quote globs to expand them inside the CLI.
With no paths, scan the current directory. Exit 0 when clean, 1 for findings, 2 for input errors.

Options:
  --check-imports  flag <lr-*> tags used without a matching registration import or autoloader
  --check-peers    flag optional-peer components whose peers are missing from package.json
  --json           output machine-readable JSON report to stdout
  --quiet, -q      suppress summary output when no findings are reported
  --help, -h       show this message`;

const USAGE_EXTENSIONS = new Set([
  '.html',
  '.ts',
  '.tsx',
  '.js',
  '.jsx',
  '.vue',
  '.svelte',
  '.astro',
]);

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
          attributes: new Set(),
          properties: new Set(),
          deprecated: null,
          deprecatedAttributes: new Map(),
        };
        elements.set(tag, entry);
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
          entry.deprecatedAttributes.set(
            lower,
            typeof attribute.deprecated === 'string' ? attribute.deprecated : 'Deprecated attribute.',
          );
        }
      }
      for (const member of declaration.members ?? []) {
        if (member.kind === 'field' && typeof member.name === 'string' && member.privacy !== 'private' && member.privacy !== 'protected') {
          entry.properties.add(member.name);
          entry.properties.add(member.name.toLowerCase());
        }
      }
    }
  }
}

function addCompanionManifests(elements, cwd) {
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
        if (manifest) addManifestElements(manifest, elements, name);
      }
      break;
    }
  }
}

function addMetadataDeprecations(metadata, elements) {
  for (const record of metadata?.deprecations ?? []) {
    if (!record || typeof record.tag !== 'string') continue;
    const entry = elements.get(record.tag.toLowerCase());
    if (!entry) continue;
    const detail = [
      record.description || `Deprecated ${record.kind ?? 'member'}.`,
      record.replacement ? `Use ${record.replacement} instead.` : '',
    ].filter(Boolean).join(' ');
    if (record.kind === 'tag') {
      entry.deprecated = detail;
    } else if (record.kind === 'attribute' && typeof record.name === 'string') {
      entry.deprecatedAttributes.set(record.name.toLowerCase(), detail);
    }
  }
}

/**
 * Parses `llms/peers.md`'s generated optional-peer table into per-tag requirement groups.
 * Each requirement for a tag is a list of alternative peer-sets (any satisfied set fulfills it),
 * e.g. `lr-map` accepts `[['@aceshooting/lyra-map'], ['maplibre-gl']]` and `lr-spreadsheet-viewer`
 * accepts `[['xlsx'], ['fflate', 'saxes']]`.
 */
export function parsePeersMarkdown(markdown, allowedOptionalPeers) {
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

function loadUsageCatalog({ packageRoot = resolveLyraPackageRoot(), cwd = process.cwd(), metadataPath } = {}) {
  const manifest =
    readJsonIfExists(join(packageRoot, 'custom-elements.slim.json')) ??
    readJsonIfExists(join(packageRoot, 'custom-elements.json'));
  if (!manifest) {
    throw new Error(`Could not load custom-elements manifest from ${packageRoot}`);
  }
  const elements = new Map();
  addManifestElements(manifest, elements, '@aceshooting/lyra-ui');
  addCompanionManifests(elements, cwd);

  const metadataFile = metadataPath ?? join(packageRoot, 'scripts', 'fixtures', 'component-metadata.json');
  const metadata = readJsonIfExists(metadataFile);
  if (metadata) addMetadataDeprecations(metadata, elements);

  const registrations = readJsonIfExists(join(packageRoot, 'registrations.json'));
  const specifierRegisters = new Map();
  for (const row of [...(registrations?.entries ?? []), ...(registrations?.integrations ?? [])]) {
    if (typeof row.entry !== 'string' || !Array.isArray(row.registers)) continue;
    const normalized = row.entry.replace(/^\.\//, '');
    specifierRegisters.set(normalized, row.registers);
    specifierRegisters.set(normalized.replace(/\.js$/, ''), row.registers);
    specifierRegisters.set(normalized.replace(/\.js$/, '.ts'), row.registers);
  }

  const pkg = readJsonIfExists(join(packageRoot, 'package.json'));
  const optionalPeers = new Set(
    Object.entries(pkg?.peerDependenciesMeta ?? {})
      .filter(([, meta]) => meta?.optional)
      .map(([name]) => name),
  );
  for (const name of Object.keys(pkg?.peerDependencies ?? {})) {
    if (!optionalPeers.size) optionalPeers.add(name);
  }

  const peersMarkdownPath = join(packageRoot, 'llms', 'peers.md');
  const tagPeers = existsSync(peersMarkdownPath)
    ? parsePeersMarkdown(readFileSync(peersMarkdownPath, 'utf8'), optionalPeers)
    : new Map();

  return {
    elements,
    tagNames: [...elements.keys()].sort(),
    specifierRegisters,
    tagPeers,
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

/**
 * Replaces comments with spaces while preserving line breaks and UTF-16 offsets so line/column
 * diagnostics match the original file. Leaves template/string markup intact so HTML inside Lit
 * templates and strings is still scanned.
 */
function blankCommentsPreservingMarkup(text, file) {
  const blank = (segment) => segment.replace(/[^\r\n]/g, ' ');
  const ext = extname(file).toLowerCase();
  const isScript = ext === '.ts' || ext === '.tsx' || ext === '.js' || ext === '.jsx';
  if (!isScript) {
    return text.replace(/<!--(?:-?>|[\s\S]*?(?:--!?>|$))/g, blank);
  }
  // In JS/TS/JSX files, strip line comments (ignoring URL schemes like https://), block comments,
  // and HTML comments without blanking template or string bodies.
  const out = [...text];
  let i = 0;
  const len = text.length;
  const blankRange = (start, end) => {
    for (let k = start; k < end; k++) {
      if (out[k] !== '\r' && out[k] !== '\n') out[k] = ' ';
    }
  };
  while (i < len) {
    const ch = text[i];
    const next = text[i + 1];
    if (ch === '/' && next === '/' && !(i >= 2 && text[i - 1] === ':' && /\w/.test(text[i - 2]))) {
      const start = i;
      while (i < len && text[i] !== '\n' && text[i] !== '\r') i++;
      blankRange(start, i);
      continue;
    }
    if (ch === '/' && next === '*') {
      const start = i;
      const close = text.indexOf('*/', i + 2);
      i = close === -1 ? len : close + 2;
      blankRange(start, i);
      continue;
    }
    if (ch === '<' && text.startsWith('<!--', i)) {
      const start = i;
      let end = len;
      if (text.startsWith('>', i + 4)) end = i + 5;
      else if (text.startsWith('->', i + 4)) end = i + 6;
      else {
        const closeMatch = /--!?>/g;
        closeMatch.lastIndex = i + 4;
        const found = closeMatch.exec(text);
        if (found) end = closeMatch.lastIndex;
      }
      i = end;
      blankRange(start, end);
      continue;
    }
    if (ch === "'" || ch === '"') {
      const quote = ch;
      i++;
      while (i < len) {
        if (text[i] === '\\') { i += 2; continue; }
        if (text[i] === quote || text[i] === '\n') { i++; break; }
        i++;
      }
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
export function scanMarkupTags(text, file) {
  const content = blankCommentsPreservingMarkup(text, file);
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
    tags.push({ tag, ...locate(tagOffset), attributes });
    openRe.lastIndex = i + 1;
  }
  return tags;
}

function isFrameworkOrGlobalAttribute(rawName, isJsx) {
  if (/^[.@:#*([]/.test(rawName)) return true;
  if (rawName.includes(':')) return true;
  const lower = rawName.toLowerCase();
  if (GLOBAL_HTML_ATTRIBUTES.has(lower)) return true;
  if (lower.startsWith('aria-') || lower.startsWith('data-')) return true;
  if (lower.startsWith('v-') || lower.startsWith('x-') || lower.startsWith('hx-') || lower.startsWith('ng-')) return true;
  if (/^on[a-z]+$/u.test(lower)) return true;
  if (isJsx) {
    if (JSX_BUILTIN_ATTRIBUTES.has(lower)) return true;
    if (/^on[A-Z]/u.test(rawName)) return true;
  }
  return false;
}

function collectRegisteredTagsFromSource(text, file, catalog) {
  const content = blankCommentsPreservingMarkup(text, file);
  const covered = new Set();
  let coversAll = false;
  const coveredPackages = new Set();

  const handleSpecifier = (specifier) => {
    if (/^@aceshooting\/lyra-ui\/(?:all|autoloader|autoloader-cdn)(?:\.js)?$/u.test(specifier)) {
      coversAll = true;
      return;
    }
    if (/^@aceshooting\/lyra-cdn(?:\/|$)/u.test(specifier)) {
      coversAll = true;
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
    for (const companion of COMPANIONS) {
      if (specifier === companion || specifier.startsWith(`${companion}/`)) {
        coveredPackages.add(companion);
      }
    }
  };

  for (const match of content.matchAll(/(?:\bfrom\s*|\bimport\s*\(?\s*|\brequire\s*\(\s*)(['"])([^'"]+)\1/gu)) {
    handleSpecifier(match[2]);
  }
  for (const match of content.matchAll(/<script\b[^>]*\bsrc\s*=\s*(['"])([^'"]+)\1/giu)) {
    if (/lyra-ui|lyra-cdn|autoloader/iu.test(match[2])) coversAll = true;
  }
  if (/\bstartLyraAutoloader\s*\(/u.test(content)) coversAll = true;

  return { covered, coversAll, coveredPackages };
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
  } = options;

  const catalog = loadUsageCatalog({ packageRoot, cwd, metadataPath });
  const files = collectConsumerSourceFiles(targets.length ? targets : [cwd], USAGE_EXTENSIONS, cwd);
  const findings = [];
  const firstTagOccurrence = new Map();
  const registeredTags = new Set();
  const registeredPackages = new Set();
  let hasGlobalRegistration = false;

  for (const file of files) {
    const text = readFileSync(file, 'utf8');
    const relFile = relative(cwd, file).replaceAll('\\', '/');
    const ext = extname(file).toLowerCase();
    const isJsx = ext === '.tsx' || ext === '.jsx';

    if (checkImports) {
      const imports = collectRegisteredTagsFromSource(text, file, catalog);
      if (imports.coversAll) hasGlobalRegistration = true;
      for (const tag of imports.covered) registeredTags.add(tag);
      for (const pkg of imports.coveredPackages) registeredPackages.add(pkg);
    }

    for (const occurrence of scanMarkupTags(text, file)) {
      const element = catalog.elements.get(occurrence.tag);
      if (!element) {
        const suggestion = nearest(occurrence.tag, catalog.tagNames);
        findings.push({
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
        });
      }

      if (element.deprecated) {
        findings.push({
          rule: 'deprecated-tag',
          severity: 'warning',
          file: relFile,
          line: occurrence.line,
          column: occurrence.column,
          tag: occurrence.tag,
          message: `Deprecated element <${occurrence.tag}>: ${element.deprecated}`,
        });
      }

      for (const attr of occurrence.attributes) {
        const rawName = attr.rawName;
        const normalized = rawName.startsWith('?') ? rawName.slice(1) : rawName;
        if (!normalized) continue;
        if (isFrameworkOrGlobalAttribute(normalized, isJsx)) continue;
        const lower = normalized.toLowerCase();
        const isKnown =
          element.attributes.has(lower) ||
          (isJsx && (element.properties.has(normalized) || element.properties.has(lower)));
        if (!isKnown) {
          const suggestion = nearest(lower, [...element.attributes].sort());
          findings.push({
            rule: 'unknown-attribute',
            severity: 'error',
            file: relFile,
            line: attr.line,
            column: attr.column,
            tag: occurrence.tag,
            attribute: normalized,
            message: suggestion
              ? `Unknown attribute "${normalized}" on <${occurrence.tag}>. Did you mean "${suggestion}"?`
              : `Unknown attribute "${normalized}" on <${occurrence.tag}>.`,
          });
          continue;
        }
        const deprecation = element.deprecatedAttributes.get(lower);
        if (deprecation) {
          findings.push({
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

  if (checkImports && !hasGlobalRegistration) {
    for (const [tag, location] of firstTagOccurrence) {
      if (registeredTags.has(tag)) continue;
      if (location.ownerPackage !== '@aceshooting/lyra-ui' && registeredPackages.has(location.ownerPackage)) continue;
      const hint = location.ownerPackage === '@aceshooting/lyra-ui'
        ? `import '@aceshooting/lyra-ui/components/${tag}.js';`
        : `import '${location.ownerPackage}';`;
      findings.push({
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

    for (const [tag, location] of firstTagOccurrence) {
      const requirements = catalog.tagPeers.get(tag);
      if (!requirements || requirements.length === 0) continue;
      for (const alternatives of requirements) {
        const satisfied = alternatives.some((group) => group.every(hasPeer));
        if (satisfied) continue;
        const requirementText = alternatives.map((group) => group.join(' + ')).join(' or ');
        findings.push({
          rule: 'missing-peer',
          severity: 'warning',
          file: location.file,
          line: location.line,
          column: location.column,
          tag,
          peers: alternatives,
          message: `<${tag}> uses optional peer ${requirementText}, which is not listed in ${resolvedPackageJson ? relative(cwd, resolvedPackageJson).replaceAll('\\', '/') || 'package.json' : 'package.json'}.`,
        });
      }
    }
  }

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
    summary: {
      files: files.length,
      findings: findings.length,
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

    const report = checkUsage(targets, { ...options, checkImports, checkPeers });
    if (json) {
      console.log(JSON.stringify(report, null, 2));
    } else {
      for (const finding of report.findings) {
        console.error(`${finding.file}:${finding.line}:${finding.column} [${finding.rule}] ${finding.message}`);
      }
      if (!quiet || report.findings.length > 0) {
        console.log(`Checked ${report.summary.files} file(s), found ${report.summary.findings} issue(s).`);
      }
    }
    return report.findings.length > 0 ? 1 : 0;
  } catch (error) {
    console.error(`check-usage: ${error.message}`);
    return 2;
  }
}
