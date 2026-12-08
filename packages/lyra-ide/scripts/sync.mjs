// Copies the editor data lyra-ui generates (`pnpm generate-editor-data`, `pnpm manifest`) into this
// package so the published tarball carries exactly what the same commit's lyra-ui build produced.
import { copyFileSync, existsSync, readFileSync, writeFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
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
export const IDE_COMPANION_PACKAGES = Object.freeze(['lyra-docs', 'lyra-gen']);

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
 * A companion module moved under `<name>/`, with every reference to one of that companion's own
 * modules (exports, superclasses, mixins, inheritance) moved with it. References into another
 * package name it through `package` and stay as written.
 */
function prefixCompanionModule(module, name, ownPaths) {
  const normalize = (path) => path.replace(/^\/+/u, '');
  const visit = (value) => {
    if (Array.isArray(value)) return value.map(visit);
    if (value === null || typeof value !== 'object') return value;
    const copy = {};
    for (const [key, entry] of Object.entries(value)) copy[key] = visit(entry);
    if (typeof copy.module === 'string' && copy.package === undefined && ownPaths.has(normalize(copy.module))) {
      copy.module = `${name}/${normalize(copy.module)}`;
    }
    return copy;
  };
  return { ...visit(module), path: `${name}/${module.path}` };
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
  const webTypes = JSON.parse(readFileSync(join(from, 'web-types.json'), 'utf8'));
  if (webTypes.version !== version) {
    throw new Error(`web-types.json describes lyra-ui ${webTypes.version}, but this package is ${version}; regenerate the editor data.`);
  }
  // Every input is parsed before anything is written, so a malformed manifest leaves the package as it was.
  // The published manifest also lists the companion elements; their module paths carry the package
  // directory so no two modules collide.
  const merged = JSON.parse(readFileSync(join(from, 'custom-elements.json'), 'utf8'));
  const companions = companionFiles.map((file) => JSON.parse(readFileSync(file, 'utf8')));
  IDE_COMPANION_PACKAGES.forEach((name, index) => {
    const modules = companions[index].modules ?? [];
    const ownPaths = new Set(modules.map((module) => module.path));
    for (const module of modules) merged.modules.push(prefixCompanionModule(module, name, ownPaths));
  });
  for (const file of IDE_DATA_FILES) {
    if (file !== 'custom-elements.json') copyFileSync(join(from, file), join(to, file));
  }
  writeFileSync(join(to, 'custom-elements.json'), `${JSON.stringify(omitSharedAttributeDescriptions(merged))}\n`);
  return IDE_DATA_FILES.length;
}

if (isMainModule(import.meta.url)) {
  console.log(`Editor data copied from lyra-ui: ${syncIdeData()} files.`);
}
