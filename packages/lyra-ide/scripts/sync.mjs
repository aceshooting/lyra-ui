// Copies the editor data lyra-ui generates (`pnpm generate-editor-data`, `pnpm manifest`) into this
// package so the published tarball carries exactly what the same commit's lyra-ui build produced.
import { existsSync, readFileSync, renameSync, rmSync, writeFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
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

const sourceModulePath = (value) => String(value ?? '').replace(/^\.?\//u, '').replace(/^dist\//u, 'src/').replace(/(?:\.d)?\.[jt]s$/u, '.ts');

/**
 * Drops the modules no consumer can use: neither exported by lyra-ui, nor holding a class, nor
 * referenced by a module that stays. They are the internal helper files next to a component.
 */
export function omitPrivateModules(manifest, packageExports) {
  const keep = new Set();
  const collect = (value) => {
    if (typeof value === 'string') keep.add(sourceModulePath(value));
    else Object.values(value ?? {}).forEach(collect);
  };
  collect(packageExports);
  const modules = new Map(manifest.modules.map((module) => [sourceModulePath(module.path), module]));
  for (const [path, module] of modules) {
    if ((module.declarations ?? []).some((declaration) => declaration.kind !== 'function' && declaration.kind !== 'variable')) keep.add(path);
  }
  // A Set visits entries added while it is iterated, so references are followed transitively.
  for (const path of keep) {
    for (const entry of modules.get(path)?.exports ?? []) {
      if (entry.declaration?.module) keep.add(sourceModulePath(entry.declaration.module));
    }
  }
  return { ...manifest, modules: manifest.modules.filter((module) => keep.has(sourceModulePath(module.path))) };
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

/** Writes every output beside its target first, so a failed write never leaves a mix of old and new files. */
function replaceFiles(directory, outputs) {
  const staged = [];
  try {
    for (const [file, text] of outputs) {
      const temporary = join(directory, `.${file}.${process.pid}.tmp`);
      staged.push(temporary);
      writeFileSync(temporary, text);
    }
    outputs.forEach(([file], index) => renameSync(staged[index], join(directory, file)));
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
  const merged = omitSharedAttributeDescriptions(mergeManifests(manifest, companions));
  replaceFiles(to, IDE_DATA_FILES.map((file) => [
    file, file === 'custom-elements.json' ? `${JSON.stringify(merged)}\n` : readFileSync(join(from, file)),
  ]));
  return IDE_DATA_FILES.length;
}

if (isMainModule(import.meta.url)) {
  console.log(`Editor data copied from lyra-ui: ${syncIdeData()} files.`);
}
