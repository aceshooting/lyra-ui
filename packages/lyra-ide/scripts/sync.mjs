// Copies the editor data lyra-ui generates (`pnpm generate-editor-data`, `pnpm manifest`) into this
// package so the published tarball carries exactly what the same commit's lyra-ui build produced.
import { existsSync, readFileSync, renameSync, rmSync, writeFileSync } from 'node:fs';
import { dirname, join, posix } from 'node:path';
import { fileURLToPath } from 'node:url';
import { isDeepStrictEqual } from 'node:util';
import { COMPANION_MANIFESTS, mergeManifests } from '../../lyra-ui/scripts/companion-manifests.mjs';
import { isMainModule } from '../../lyra-ui/scripts/is-main-module.mjs';

export const IDE_DATA_FILES = Object.freeze([
  'custom-elements.json',
  'web-types.json',
  'vscode-html-data.json',
  'vscode-css-data.json',
]);

const packageDir = dirname(dirname(fileURLToPath(import.meta.url)));
const uiDir = join(packageDir, '..', 'lyra-ui');

/** Companion packages whose elements are listed in the published manifest next to lyra-ui's. */
export const IDE_COMPANION_PACKAGES = Object.freeze(COMPANION_MANIFESTS.map((companion) => companion.directory));

/** Attribute descriptions at least this long that repeat their backing field's text are shipped once. */
const MIN_SHARED_DESCRIPTION = 40;

/**
 * An attribute entry names its backing property in `fieldName`, and the property's member already
 * carries the same long description; keeping both doubles the largest part of the manifest. The
 * attribute's description is dropped only when it is byte-identical to that member's, so a reader
 * resolves it through `fieldName` and nothing is lost.
 */
export function omitSharedAttributeDescriptions(manifest) {
  for (const module of manifest.modules ?? []) {
    for (const declaration of module.declarations ?? []) {
      // An attribute is backed by an instance field; a static member or method may share its name.
      const fields = (declaration.members ?? []).filter((member) => (member.kind ?? 'field') === 'field' && !member.static);
      const members = new Map(fields.map((member) => [member.name, member]));
      for (const attribute of declaration.attributes ?? []) {
        const text = attribute.description;
        if (typeof text === 'string' && text.length >= MIN_SHARED_DESCRIPTION && members.get(attribute.fieldName)?.description === text) {
          delete attribute.description;
        }
      }
    }
  }
  return manifest;
}

/**
 * Every element of a maturity profile carries the same two policy notes. They are shipped once, in the
 * manifest's `maturityProfiles`, and an element resolves them through its `maturity.profile`. A
 * profile whose elements differ keeps its notes on each of them.
 */
export function shareMaturityNotes(manifest) {
  const byProfile = new Map();
  for (const { maturity } of manifest.modules.flatMap((module) => module.declarations ?? [])) {
    if (!maturity?.profile) continue;
    const entries = byProfile.get(maturity.profile) ?? [];
    entries.push(maturity);
    byProfile.set(maturity.profile, entries);
  }
  const maturityProfiles = {};
  for (const [profile, entries] of byProfile) {
    const [{ rationale, graduationCriteria }] = entries;
    if (!entries.every((entry) => entry.rationale === rationale && entry.graduationCriteria === graduationCriteria)) continue;
    maturityProfiles[profile] = { rationale, graduationCriteria };
    for (const entry of entries) {
      delete entry.rationale;
      delete entry.graduationCriteria;
    }
  }
  return { ...manifest, maturityProfiles };
}

const sourceModulePath = (value) => String(value ?? '').replace(/^\.?\//u, '').replace(/^dist\//u, 'src/').replace(/(?:\.d)?\.[jt]s$/u, '.ts');

function selectedModule(module, names) {
  if (names.has('*')) return module;
  const selected = (entry) => names.has(entry.name) || entry.name === '*';
  const copy = { ...module };
  if (module.declarations) copy.declarations = module.declarations.filter(selected);
  if (module.exports) copy.exports = module.exports.filter(selected);
  return copy;
}

// A CEM reference may omit its module when it names a declaration in the same file.
const referenceFields = new Set(['declaration', 'superclass', 'mixins', 'inheritedFrom', 'references']);

function visitReferences(value, visit, field) {
  if (!value || typeof value !== 'object') return;
  if (Array.isArray(value)) {
    for (const entry of value) visitReferences(entry, visit, field);
  } else if (value.package === undefined && (typeof value.module === 'string' || referenceFields.has(field))) {
    visit(value);
  } else {
    for (const [key, child] of Object.entries(value)) visitReferences(child, visit, key);
  }
}

/** Keep public entries and elements intact. A named re-export need not publish the other helpers in its file. */
export function omitPrivateModules(manifest, packageExports) {
  const modules = new Map(manifest.modules.map((module) => [sourceModulePath(module.path), module]));
  const keep = new Map();
  const include = (path, name = '*') => {
    const module = modules.get(path);
    if (!module) return;
    const names = keep.get(path) ?? new Set();
    if (names.has('*') || names.has(name)) return;
    names.add(name);
    keep.set(path, names);
    visitReferences(selectedModule(module, new Set([name])), (reference) => {
      const target = reference.module ?? path;
      // Re-exports may use a relative JS specifier or a package-rooted source path.
      const relative = /^\.{1,2}\//u.test(target) && sourceModulePath(posix.join(posix.dirname(path), target));
      include(modules.has(relative) ? relative : sourceModulePath(target), reference.name);
    });
  };
  // Keep the public registration path when a private entry defines the same element.
  const definitions = new Map();
  const collect = (value) => {
    if (typeof value !== 'string') return Object.values(value ?? {}).forEach(collect);
    const path = sourceModulePath(value);
    include(path);
    for (const entry of modules.get(path)?.exports ?? []) {
      if (entry.kind === 'custom-element-definition') definitions.set(entry.name, entry);
    }
  };
  collect(packageExports);
  for (const [path, module] of modules) {
    // Keep unfamiliar declaration kinds and class modules without export metadata conservatively.
    const root = module.declarations?.some((entry) => entry.customElement || entry.tagName ||
      (entry.kind === 'class' ? !module.exports : entry.kind !== 'function' && entry.kind !== 'variable'));
    if (root || module.exports?.some((entry) => entry.kind === 'custom-element-definition' &&
      !isDeepStrictEqual(entry, definitions.get(entry.name)))) include(path);
  }
  const retained = manifest.modules.flatMap((module) => {
    const names = keep.get(sourceModulePath(module.path));
    return names ? [selectedModule(module, names)] : [];
  });
  return { ...manifest, modules: retained };
}

/** What each editor data file must hold, so a truncated or foreign file is named before anything is written. */
const REQUIRED_ARRAYS = Object.freeze({
  'custom-elements.json': 'modules',
  'vscode-html-data.json': 'tags',
  'vscode-css-data.json': 'properties',
});

function readEditorData(file, requiredArray) {
  let data;
  try {
    data = JSON.parse(readFileSync(file, 'utf8'));
  } catch (error) {
    throw new Error(`${file} is not valid JSON; regenerate the editor data.`, { cause: error });
  }
  if (data === null || typeof data !== 'object' || Array.isArray(data)) throw new Error(`${file} must hold a JSON object.`);
  if (requiredArray && !Array.isArray(data[requiredArray])) throw new Error(`${file} must hold a "${requiredArray}" array.`);
  return data;
}

/**
 * Writes every output beside its target first, so a failed write leaves the targets untouched. The
 * final renames are separate filesystem calls and are not atomic as a set: a rename that fails
 * midway leaves the earlier targets replaced, and the error names them.
 */
function replaceFiles(directory, outputs) {
  const staged = [];
  const replaced = [];
  try {
    for (const [file, text] of outputs) {
      const temporary = join(directory, `.${file}.${process.pid}.tmp`);
      staged.push(temporary);
      writeFileSync(temporary, text);
    }
    outputs.forEach(([file], index) => {
      try {
        renameSync(staged[index], join(directory, file));
      } catch (error) {
        throw new Error(`Could not replace ${file}; already replaced: ${replaced.join(', ') || 'none'}. Rerun the sync.`, { cause: error });
      }
      replaced.push(file);
    });
  } finally {
    for (const temporary of staged) rmSync(temporary, { recursive: true, force: true });
  }
}

export function syncIdeData({ from = uiDir, to = packageDir } = {}) {
  const version = JSON.parse(readFileSync(join(to, 'package.json'), 'utf8')).version;
  for (const file of IDE_DATA_FILES) {
    if (!existsSync(join(from, file))) {
      throw new Error(`${join(from, file)} is missing; run \`pnpm manifest\` and \`pnpm --filter @aceshooting/lyra-ui generate-editor-data\`.`);
    }
  }
  const companionFiles = IDE_COMPANION_PACKAGES.map((name) => join(from, '..', name, 'custom-elements.json'));
  for (const file of companionFiles) {
    if (!existsSync(file)) {
      throw new Error(`${file} is missing; run \`pnpm --filter @aceshooting/lyra-ui manifest:companions\`.`);
    }
  }
  // Every input is parsed and checked before anything is written, so a malformed one leaves the package as it was.
  const data = new Map(IDE_DATA_FILES.map((file) => [file, readEditorData(join(from, file), REQUIRED_ARRAYS[file])]));
  const webTypes = data.get('web-types.json');
  if (webTypes.version !== version) {
    throw new Error(`web-types.json describes lyra-ui ${webTypes.version}, but this package is ${version}; regenerate the editor data.`);
  }
  // The published manifest also lists the companion elements; their module paths carry the package
  // directory so no two modules collide.
  const companions = companionFiles.map((file, index) => ({
    directory: IDE_COMPANION_PACKAGES[index], manifest: readEditorData(file, 'modules'),
  }));
  const { exports: packageExports } = JSON.parse(readFileSync(join(from, 'package.json'), 'utf8'));
  const manifest = omitPrivateModules(data.get('custom-elements.json'), packageExports);
  const merged = shareMaturityNotes(omitSharedAttributeDescriptions(mergeManifests(manifest, companions)));
  const outputs = IDE_DATA_FILES.map((file) => [
    file, file === 'custom-elements.json' ? `${JSON.stringify(merged)}\n` : readFileSync(join(from, file)),
  ]);
  replaceFiles(to, outputs);
  return IDE_DATA_FILES.length;
}

if (isMainModule(import.meta.url)) {
  console.log(`Editor data copied from lyra-ui: ${syncIdeData()} files.`);
}
