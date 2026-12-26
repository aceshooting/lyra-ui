// The companion packages that register their own `lr-*` custom elements, and the helpers every
// manifest consumer (editor data, llms pages, coverage checks) shares to read them next to
// lyra-ui's own `custom-elements.json`.
import { existsSync, readFileSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const packagesDir = path.dirname(path.dirname(path.dirname(fileURLToPath(import.meta.url))));

/**
 * `status` and `since` are the maturity the companion's own package declares for the tag (the
 * centralized lyra-ui metadata does not cover other packages). `family` places a companion tag in the `llms/<family>.md` that documents it; `importPath` is the
 * module a consumer imports to register it; `classImportPath` exports the class without registering it. `tagImports`
 * holds the paths and `since` of a tag that differ from the package's first one. `sourceRoot` is where its class module and stylesheet live.
 */
export const COMPANION_MANIFESTS = Object.freeze([
  Object.freeze({
    directory: 'lyra-docs',
    package: '@aceshooting/lyra-docs',
    tags: Object.freeze(['lr-docx-editor', 'lr-xlsx-editor']),
    family: 'viewers',
    status: 'experimental',
    since: '0.1.0',
    importPath: '@aceshooting/lyra-docs/docx/editor',
    classImportPath: '@aceshooting/lyra-docs/docx/editor.class',
    tagImports: Object.freeze({
      'lr-xlsx-editor': Object.freeze({
        importPath: '@aceshooting/lyra-docs/xlsx/editor',
        classImportPath: '@aceshooting/lyra-docs/xlsx/editor.class',
        since: 'unreleased',
      }),
    }),
  }),
  Object.freeze({
    directory: 'lyra-gen',
    package: '@aceshooting/lyra-gen',
    tags: Object.freeze(['lr-gen-view', 'lr-gen-devtools']),
    family: 'agent-tools',
    status: 'stable',
    since: '1.0.0',
    importPath: '@aceshooting/lyra-gen/gen-view.js',
    classImportPath: '@aceshooting/lyra-gen/gen-view.class.js',
    tagImports: Object.freeze({
      'lr-gen-devtools': Object.freeze({
        importPath: '@aceshooting/lyra-gen/devtools.js',
        classImportPath: '@aceshooting/lyra-gen/devtools.class.js',
      }),
    }),
  }),
  Object.freeze({
    directory: 'lyra-live',
    package: '@aceshooting/lyra-live',
    tags: Object.freeze(['lr-live-chat']),
    family: 'agent-tools',
    status: 'experimental',
    since: '0.1.0',
    importPath: '@aceshooting/lyra-live/live-chat.js',
    classImportPath: '@aceshooting/lyra-live/live-chat.class.js',
  }),
]);

/** Companion for a tag, when the tag belongs to one. */
export function companionForTag(tag) {
  return COMPANION_MANIFESTS.find((companion) => companion.tags.includes(tag));
}

/** The configured `since` version for one companion element tag. */
export function companionTagSince(companion, tagName) {
  return companion.tagImports?.[tagName]?.since ?? companion.since;
}

const RELEASED_SEMVER = /^(0|[1-9]\d*)\.(0|[1-9]\d*)\.(0|[1-9]\d*)$/u;

/**
 * Replaces `since: 'unreleased'` entries inside `companion-manifests.mjs` for every companion
 * package included in `releasedVersions` (Map or object mapping package name -> released semver).
 */
export function stampCompanionManifestsSource(source, releasedVersions) {
  const versions = releasedVersions instanceof Map
    ? releasedVersions
    : new Map(Object.entries(releasedVersions ?? {}));
  let updated = source;
  for (const companion of COMPANION_MANIFESTS) {
    const version = versions.get(companion.package);
    if (version === undefined) continue;
    if (!RELEASED_SEMVER.test(version)) {
      throw new Error(`Cannot stamp ${companion.package} companion manifest since with invalid version '${version}'.`);
    }
    const marker = `directory: '${companion.directory}',`;
    const start = updated.indexOf(marker);
    if (start < 0) {
      throw new Error(`Could not locate companion entry '${companion.directory}' in companion-manifests.mjs.`);
    }
    const nextEntry = updated.indexOf("directory: '", start + marker.length);
    const listEnd = updated.indexOf('\n]);', start + marker.length);
    const end = nextEntry >= 0 && (listEnd < 0 || nextEntry < listEnd)
      ? nextEntry
      : listEnd >= 0
        ? listEnd
        : updated.length;
    const slice = updated.slice(start, end);
    const stamped = slice.replace(/\bsince:\s*'unreleased'/gu, `since: '${version}'`);
    if (stamped !== slice) {
      updated = updated.slice(0, start) + stamped + updated.slice(end);
    }
  }
  return updated;
}

/**
 * Rejects `"since": "unreleased"` on custom elements of a companion whose current package version
 * is an untagged release candidate (a release commit before tagging).
 */
export function unreleasedCompanionSinceFindings(manifest, { directory, version, isTagged }) {
  if (isTagged) return [];
  const findings = [];
  for (const module of manifest?.modules ?? []) {
    for (const declaration of module.declarations ?? []) {
      if (declaration.customElement && declaration.tagName && declaration.since === 'unreleased') {
        findings.push(
          `${directory}: ${declaration.tagName} has since="unreleased" on untagged release version ${version}; ` +
            'stamp packages/lyra-ui/scripts/companion-manifests.mjs and rerun pnpm manifest:companions.',
        );
      }
    }
  }
  return findings;
}

/** Parsed manifests of every companion, each with the package directory it was read from. */
export function readCompanionManifests(baseDir = packagesDir) {
  return COMPANION_MANIFESTS.map((companion) => {
    const root = path.join(baseDir, companion.directory);
    const file = path.join(root, 'custom-elements.json');
    if (!existsSync(file)) {
      throw new Error(`${file} is missing; run \`pnpm --filter @aceshooting/lyra-ui manifest:companions\`.`);
    }
    return { ...companion, root, manifest: JSON.parse(readFileSync(file, 'utf8')) };
  });
}

const withoutLeadingSlash = (file) => file.replace(/^\/+/u, '');

/** The module a reference names: itself, or the TypeScript source of a compiled `.js` specifier. */
function listedModule(file, ownPaths) {
  return [file, file.replace(/\.js$/u, '.ts'), file.replace(/\.js$/u, '.tsx')].find((candidate) => ownPaths.has(candidate));
}

/**
 * A companion module moved under `<directory>/`, with every reference to one of that companion's own
 * modules (exports, superclasses, mixins, inheritance) moved with it. The analyzer keeps a re-export's
 * specifier as written (`./gen-view.class.js`), so a relative reference is resolved against the module
 * that holds it. References into another package name it through `package` and stay as written.
 */
function prefixCompanionModule(module, directory, ownPaths) {
  const modulePath = withoutLeadingSlash(module.path);
  const moved = (reference) => {
    const relative = /^\.{1,2}\//u.test(reference);
    const file = relative ? path.posix.join(path.posix.dirname(modulePath), reference) : withoutLeadingSlash(reference);
    const listed = listedModule(file, ownPaths);
    if (listed !== undefined) return `${directory}/${listed}`;
    return relative && !file.startsWith('../') ? `${directory}/${file}` : reference;
  };
  const visit = (value) => {
    if (Array.isArray(value)) return value.map(visit);
    if (value === null || typeof value !== 'object') return value;
    const copy = {};
    for (const [key, entry] of Object.entries(value)) copy[key] = visit(entry);
    if (typeof copy.module === 'string' && copy.package === undefined) copy.module = moved(copy.module);
    return copy;
  };
  return { ...visit(module), path: `${directory}/${modulePath}` };
}

/**
 * One manifest holding lyra-ui's modules followed by each companion's, with a companion module's
 * path, and every reference to it, prefixed by its package directory (`lyra-docs/src/docx/...`) so
 * no two modules collide.
 */
export function mergeManifests(base, companions) {
  return {
    ...base,
    modules: [
      ...(base.modules ?? []),
      ...companions.flatMap(({ directory, manifest }) => {
        const modules = manifest.modules ?? [];
        const ownPaths = new Set(modules.map((module) => withoutLeadingSlash(module.path)));
        return modules.map((module) => prefixCompanionModule(module, directory, ownPaths));
      }),
    ],
  };
}
