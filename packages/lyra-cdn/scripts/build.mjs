// Builds `dist/`: every lyra-ui component plus every optional peer, the locale catalogs and the
// lyra-gen, lyra-docs, lyra-live, lyra-map, lyra-3d and lyra-flags companions, bundled into
// relative, code-split chunks so one `<script type="module" src=".../lyra-ui.loader.js">` works
// with no build step and no import map. Everything stays lazy: a page fetches only the chunks of
// the components it renders. Workers and assets that a library locates through `import.meta.url`
// are emitted beside the chunk that references them; lyra-flags, whose per-flag modules resolve
// adjacent SVG files, is copied verbatim under `dist/vendor/`.
import { chmod, copyFile, cp, mkdir, mkdtemp, readdir, readFile, rename, rm, stat, writeFile } from 'node:fs/promises';
import { createHash } from 'node:crypto';
import { createRequire } from 'node:module';
import { dirname, join, relative, resolve as resolvePath, sep } from 'node:path';
import { fileURLToPath } from 'node:url';
import { existsSync, readFileSync, readdirSync, realpathSync } from 'node:fs';
import { execFileSync } from 'node:child_process';
import { isMainModule } from '../../lyra-ui/scripts/is-main-module.mjs';

const packageDir = dirname(dirname(fileURLToPath(import.meta.url)));
const uiDir = join(dirname(packageDir), 'lyra-ui');
// The bundler is this checkout's tool; everything it bundles resolves from the lyra-ui being built.
const vitePkg = createRequire(join(dirname(dirname(packageDir)), 'package.json')).resolve('vite/package.json');
const { rolldown } = createRequire(vitePkg)('rolldown');
/** The workspace `packages/` directory a lyra-ui checkout belongs to: its companions sit beside it. */
const packagesOf = (ui) => dirname(ui);
const requireFrom = (ui) => createRequire(join(ui, 'package.json'));
const isInside = (file, dir) => Boolean(file) && (file === dir || file.startsWith(`${dir}${sep}`));

/** CSS a page links directly; mirrors every published `dist` stylesheet of `@aceshooting/lyra-ui`. */
export const CDN_STYLESHEETS = Object.freeze([
  ['theme.css', 'theme.css'],
  ['theme-core.css', 'theme-core.css'],
  ['density.css', 'density.css'],
  ['accents.css', 'accents.css'],
  ['accent-roles.css', 'accent-roles.css'],
  ['preferences.css', 'preferences.css'],
  ['styles/design-tokens.css', 'design-tokens.css'],
  ['styles/tokens-root.css', 'tokens-root.css'],
  ['styles/native.css', 'native.css'],
  ['styles/reservations.css', 'reservations.css'],
  ['styles/utilities.css', 'utilities.css'],
  ['styles/palette.css', 'palette.css'],
  ['looks/shadcn.css', 'looks/shadcn.css'],
  ['looks/material.css', 'looks/material.css'],
  ['looks/data.css', 'looks/data.css'],
  ['looks/terminal.css', 'looks/terminal.css'],
  ['looks/high-contrast.css', 'looks/high-contrast.css'],
  ['surfaces/glass.css', 'surfaces/glass.css'],
]);

/**
 * Companion packages whose built `dist` the bundle reads. A recursive build orders lyra-gen,
 * lyra-docs and lyra-live first through workspace dependencies; the root build skips the
 * pinned-source lyra-map and lyra-3d, so a missing companion `dist` is built here.
 * lyra-translations supplies the compact locale catalogs that npm consumers get.
 */
export const CDN_COMPANIONS = Object.freeze(['lyra-translations', 'lyra-gen', 'lyra-docs', 'lyra-live', 'lyra-map', 'lyra-3d']);

const FLAG_LOADER_DIRS = Object.freeze([
  join('flags', 'loaders'),
  join('flags', 'detailed', 'loaders'),
  join('flags', 'compact', 'loaders'),
]);

/** Directory of the code-split chunks, relative to `dist`. Runtime-located assets live here too. */
const CHUNKS = 'chunks';
const VENDOR_FLAGS = 'vendor/lyra-flags';
const TRANSLATIONS_PREFIX = '@aceshooting/lyra-translations/';
const SHIM_NAMESPACE = 'lyra-cdn-shim';

/**
 * Modules wrapped so the bundle points a library at the worker shipped beside it. Each wrapper
 * only fills an unset worker URL, so a page that configured its own first keeps it.
 */
const SHIMS = Object.freeze({
  // PDF.js refuses to run without `workerSrc`, and only the bundled worker matches the bundled
  // API version.
  'pdfjs-dist': [
    "import * as pdfjs from 'pdfjs-dist';",
    "if (!pdfjs.GlobalWorkerOptions.workerSrc) pdfjs.GlobalWorkerOptions.workerSrc = new URL('./pdf.worker.min.mjs', import.meta.url).href;",
    "export * from 'pdfjs-dist';",
  ].join('\n'),
  // lyra-map reports a configuration error unless a bundler plugin or `setWorkerUrl()` names its
  // module worker. It wraps the URL in a same-origin blob, so a cross-origin CDN works.
  '@aceshooting/lyra-map': [
    "import { getWorkerUrl, setWorkerUrl } from '@aceshooting/lyra-map';",
    "if (!getWorkerUrl()) setWorkerUrl(new URL('./lyra-map.worker.js', import.meta.url).href);",
    "export * from '@aceshooting/lyra-map';",
  ].join('\n'),
});

const FLAGS_PACKAGE = '@aceshooting/lyra-flags';
const WASM_URL_RE = /new\s+URL\(\s*(['"`])([^'"`$]+\.wasm)\1\s*,\s*import\.meta\.url\s*\)/gu;
const WASM_MAGIC = Buffer.from([0x00, 0x61, 0x73, 0x6d]);
const CORE_INTERNAL_EXCLUDE = /[/\\]internal[/\\](?:document-token-css\.generated|locale-loaders\.generated|component-loaders\.generated|scoped-definitions\.generated|autoloader-|default-strings[/\\](?!shared\.generated)|shiki[/\\]|.*-loader\.|media-panorama\.|map-scene-layer-runtime\.|positioner\.)/u;
const CORE_GROUP_EXTRA = /[/\\]components[/\\]forms[/\\]form-validator\.js$/u;

/**
 * A lyra-flags specifier, resolved through that package's `exports` map to its file in the verbatim
 * copy under `dist/vendor/lyra-flags`, so every published subpath works without a separate list.
 */
export function vendoredFlagsPath(specifier, exportsMap) {
  const subpath = `.${specifier.slice(FLAGS_PACKAGE.length)}`;
  let target = exportsMap[subpath];
  if (target === undefined) {
    for (const [pattern, value] of Object.entries(exportsMap)) {
      const star = pattern.indexOf('*');
      if (star < 0 || !subpath.startsWith(pattern.slice(0, star)) || !subpath.endsWith(pattern.slice(star + 1))) continue;
      const match = subpath.slice(star, subpath.length - (pattern.length - star - 1));
      if (match.length === 0 || match.split('/').includes('..')) continue;
      const resolved = typeof value === 'string' ? value : value?.default;
      target = typeof resolved === 'string' ? resolved.split('*').join(match) : undefined;
      break;
    }
  }
  const file = typeof target === 'string' ? target : target?.default;
  if (typeof file !== 'string' || !file.startsWith('./')) throw new Error(`the CDN build has no vendored mapping for "${specifier}"`);
  // Only chunks import it (asserted below), so the path is relative to `dist/chunks/`.
  return `../${VENDOR_FLAGS}/${file.slice(2)}`;
}

function resolveSingleTslib(ui) {
  const manifestPath = requireFrom(ui).resolve('tslib/package.json');
  const manifest = JSON.parse(readFileSync(manifestPath, 'utf8'));
  return join(dirname(manifestPath), manifest.module ?? manifest.main ?? 'tslib.es6.js');
}

function cdnResolution(ui, scriptsDir) {
  const flagsExports = JSON.parse(readFileSync(join(packagesOf(ui), 'lyra-flags', 'package.json'), 'utf8')).exports;
  const translationsDir = join(packagesOf(ui), 'lyra-translations', 'dist');
  const localizationEntry = join(ui, 'dist', 'localization.js');
  const uiManifest = join(ui, 'package.json');
  const tslibEntry = resolveSingleTslib(ui);
  // Match only the compact assembler's identifier list, before any message data.
  // Leave .split() in the slice so the shared module only exports an immutable string.
  const keyTables = new Map();
  const compactKeys = /^import\{registerLyraLocale\}from"@aceshooting\/lyra-ui\/localization\.js";const strings=\(\(k,v,.{1,160}?return o\}\)\(("[\w: ]{1024,}")\.split\(" "\),/u;
  const canonicalScriptsDir = existsSync(scriptsDir) ? realpathSync(scriptsDir) : scriptsDir;
  return {
    name: 'lyra-cdn-resolution',
    async resolveId(source, importer, options) {
      if (keyTables.has(source)) return source;
      // Unify every transitive tslib import on one copy so the bundle never emits duplicate copies.
      if (source === 'tslib') return tslibEntry;
      if (source === FLAGS_PACKAGE || source.startsWith(`${FLAGS_PACKAGE}/`)) {
        return { id: vendoredFlagsPath(source, flagsExports), external: true };
      }
      if (Object.hasOwn(SHIMS, source)) {
        if (importer === `${SHIM_NAMESPACE}:${source}`) {
          return this.resolve(source, uiManifest, { ...options, skipSelf: true });
        }
        return { id: `${SHIM_NAMESPACE}:${source}`, moduleSideEffects: true };
      }
      // Locale catalogs: the files lyra-translations publishes, registering through the one bundled
      // lyra-ui runtime. A catalog only has side effects, so no import of one may be dropped.
      if (source === '@aceshooting/lyra-ui/localization.js' && isInside(importer, translationsDir)) {
        return localizationEntry;
      }
      if (source.startsWith(TRANSLATIONS_PREFIX)) {
        return { id: join(translationsDir, source.slice(TRANSLATIONS_PREFIX.length)), moduleSideEffects: true };
      }
      if (source.startsWith('.') && isInside(importer, translationsDir)) {
        const resolved = resolvePath(dirname(importer), source);
        if (isInside(resolved, translationsDir)) return { id: resolved, moduleSideEffects: true };
      }
      // This package's own entry modules resolve bare imports as lyra-ui does: its peers are
      // lyra-ui's development dependencies, not this package's.
      if (importer && !source.startsWith('.') && !source.startsWith('/') && !source.startsWith('\0')) {
        const importerDir = dirname(importer);
        if (importerDir === scriptsDir || importerDir === canonicalScriptsDir) {
          return this.resolve(source, uiManifest, { ...options, skipSelf: true });
        }
      }
      return null;
    },
    transform(code, id) {
      if (!isInside(id, translationsDir)) return null;
      const keys = compactKeys.exec(code)?.[1];
      if (!keys) return null;
      const keyId = 'lyra-cdn-keys:' + createHash('sha256').update(keys).digest('hex') + '/catalog-keys.js';
      keyTables.set(keyId, keys);
      return 'import catalogKeys from "' + keyId + '";' + code.replace(keys, 'catalogKeys');
    },
    load(id) {
      if (keyTables.has(id)) return 'export default ' + keyTables.get(id) + ';';
      if (id.startsWith(`${SHIM_NAMESPACE}:`)) return SHIMS[id.slice(SHIM_NAMESPACE.length + 1)];
      return null;
    },
  };
}

function buildMetafile(output, ui) {
  const emitted = new Set(output.map((entry) => entry.fileName));
  const inputs = {};
  const outputs = {};
  for (const entry of output.filter((item) => item.type === 'chunk')) {
    const chunkInputs = {};
    for (const id of entry.moduleIds) {
      if (id.startsWith('\0')) continue;
      const key = id.startsWith(`${SHIM_NAMESPACE}:`) ? id : relative(ui, id.split('?')[0]);
      inputs[key] = {};
      chunkInputs[key] = {};
    }
    const imports = [...entry.imports, ...entry.dynamicImports].map((specifier) => ({
      path: specifier,
      external: !emitted.has(specifier),
    }));
    outputs[entry.fileName] = { inputs: chunkInputs, imports };
  }
  return { inputs, outputs };
}

async function totalBytes(dir) {
  let bytes = 0;
  for (const entry of await readdir(dir, { withFileTypes: true })) {
    const full = join(dir, entry.name);
    bytes += entry.isDirectory() ? await totalBytes(full) : (await stat(full)).size;
  }
  return bytes;
}

async function listFiles(dir) {
  const files = [];
  for (const entry of await readdir(dir, { withFileTypes: true })) {
    const full = join(dir, entry.name);
    if (entry.isDirectory()) files.push(...await listFiles(full));
    else files.push(full);
  }
  return files;
}

/** Same rule as check:build-artifacts for `dist`: no source maps, no map references. */
export async function assertNoSourceMaps(outdir) {
  for (const file of await listFiles(outdir)) {
    if (file.endsWith('.map')) throw new Error(`the CDN output must contain no source maps: ${file}`);
    if (/\.m?js$/.test(file) && /sourceMappingURL=/.test(await readFile(file, 'utf8'))) {
      throw new Error(`the CDN output must not reference a source map: ${file}`);
    }
  }
}

/**
 * The bundle is closed: the only external imports left are the relative ones into the vendored
 * lyra-flags copy, and those come from chunks, which is what their `../` prefix assumes.
 */
export function assertSelfContained(metafile, outputPath) {
  for (const [file, output] of Object.entries(metafile.outputs)) {
    for (const entry of output.imports) {
      if (!entry.external) continue;
      if (!entry.path.startsWith(`../${VENDOR_FLAGS}/`) || !outputPath(file).startsWith(`${CHUNKS}/`)) {
        throw new Error(`the CDN output imports "${entry.path}" from ${file}; every dependency must be bundled`);
      }
    }
  }
}

/** Runtime-located assets must sit beside the chunk that resolves them. */
export function assertAssetsBesideReferences(metafile, outputPath) {
  for (const [file, output] of Object.entries(metafile.outputs)) {
    const shimmed = Object.keys(output.inputs).some((input) => input.startsWith(`${SHIM_NAMESPACE}:`));
    if (shimmed && !outputPath(file).startsWith(`${CHUNKS}/`)) {
      throw new Error(`a worker shim landed outside ${CHUNKS}/ (${file}); its relative worker URL would break`);
    }
  }
}

/** Every `new URL("...wasm", import.meta.url)` in emitted JS must resolve to a valid WASM binary beside it. */
export async function assertWasmAssetsBesideReferences(outdir) {
  const canonicalRoot = resolvePath(outdir);
  for (const file of await listFiles(outdir)) {
    if (!/\.m?js$/u.test(file)) continue;
    const text = await readFile(file, 'utf8');
    for (const [, , specifier] of text.matchAll(WASM_URL_RE)) {
      const target = resolvePath(dirname(file), specifier);
      if (!target.startsWith(`${canonicalRoot}${sep}`) || !existsSync(target)) {
        throw new Error(`the CDN output references "${specifier}" from ${relative(outdir, file)}, but the asset is missing beside it`);
      }
      const bytes = await readFile(target);
      if (bytes.length < 4 || !bytes.subarray(0, 4).equals(WASM_MAGIC)) {
        throw new Error(`the CDN output asset ${relative(outdir, target)} is not a valid WebAssembly binary`);
      }
    }
  }
}

/** Every asset a bundled library fetches by a URL relative to its own module. */
function runtimeAssets(ui) {
  const resolve = (specifier) => requireFrom(ui).resolve(specifier);
  return [
    [resolve('pdfjs-dist/build/pdf.worker.min.mjs'), join(CHUNKS, 'pdf.worker.min.mjs')],
    [join(dirname(resolve('maplibre-gl/package.json')), 'dist', 'maplibre-gl-worker.mjs'), join(CHUNKS, 'maplibre-gl-worker.mjs')],
    [join(packagesOf(ui), 'lyra-docs', 'dist', 'engine', 'harfbuzz.wasm'), join(CHUNKS, 'harfbuzz.wasm')],
    [join(packagesOf(ui), 'lyra-docs', 'dist', 'docx', 'editor.css'), 'docx-editor.css'],
  ].map(([from, to]) => {
    if (!existsSync(from)) throw new Error(`the CDN build needs ${from} beside its chunks; build or install it first`);
    return [from, to];
  });
}

function hasGeneratedFlagLoaders(flagsDir) {
  return FLAG_LOADER_DIRS.every((dir) => {
    const full = join(flagsDir, dir);
    return existsSync(full) && readdirSync(full).some((name) => name.endsWith('.js'));
  });
}

export async function vendorFlags(outdir, packagesDir) {
  const flagsDir = join(packagesDir, 'lyra-flags');
  for (const dir of FLAG_LOADER_DIRS) {
    const full = join(flagsDir, dir);
    if (!existsSync(full) || !readdirSync(full).some((name) => name.endsWith('.js'))) {
      throw new Error(`the CDN build needs generated lyra-flags loaders in ${full}; run \`pnpm --filter @aceshooting/lyra-flags generate\` first`);
    }
  }
  const manifest = JSON.parse(readFileSync(join(flagsDir, 'package.json'), 'utf8'));
  const target = join(outdir, VENDOR_FLAGS);
  // Type declarations and the changelog serve npm consumers only; the README carries the license
  // the copied manifest names.
  for (const entry of [...manifest.files, 'README.md']) {
    if (entry.endsWith('.d.ts') || entry === 'CHANGELOG.md') continue;
    await cp(join(flagsDir, entry), join(target, entry), { recursive: true, filter: (source) => !source.endsWith('.d.ts') });
  }
  await writeFile(join(target, 'package.json'), `${JSON.stringify({ name: manifest.name, version: manifest.version, type: 'module', license: manifest.license }, null, 2)}\n`);
}

/** The npm package directory that owns a bundled input path, or undefined for workspace code. */
export function owningPackage(absolutePath) {
  const marker = `${sep}node_modules${sep}`;
  const at = absolutePath.lastIndexOf(marker);
  if (at < 0) return undefined;
  const rest = absolutePath.slice(at + marker.length).split(sep);
  const name = rest[0].startsWith('@') ? `${rest[0]}/${rest[1]}` : rest[0];
  return join(absolutePath.slice(0, at + marker.length), ...name.split('/'));
}

const LICENSE_FILE = /^(licen[cs]e|copying|notice)(\.(md|txt|markdown))?$/i;

function licenseTexts(directory) {
  return readdirSync(directory)
    .filter((name) => LICENSE_FILE.test(name))
    .sort()
    .map((name) => readFileSync(join(directory, name), 'utf8').trim());
}

/** Orders two semver strings numerically, with code-unit order as the last tie-break. */
export function compareVersions(a = '', b = '') {
  const parts = (version) => version.split(/[.+-]/u).map((part) => (/^\d+$/u.test(part) ? Number(part) : part));
  const left = parts(a);
  const right = parts(b);
  for (let index = 0; index < Math.max(left.length, right.length); index++) {
    const x = left[index] ?? -1;
    const y = right[index] ?? -1;
    if (x === y) continue;
    if (typeof x === 'number' && typeof y === 'number') return x - y;
    return String(x) < String(y) ? -1 : 1;
  }
  return 0;
}

/** Third-party notices for exactly what `dist` contains, derived from the build graph. */
export function renderNotices(metafile, ui, extraPackageDirs) {
  const packages = new Map();
  const consider = (directory) => {
    if (!directory || packages.has(directory)) return;
    const manifest = JSON.parse(readFileSync(join(directory, 'package.json'), 'utf8'));
    if (manifest.name?.startsWith('@aceshooting/')) return;
    packages.set(directory, manifest);
  };
  for (const input of Object.keys(metafile.inputs)) {
    if (input.startsWith(`${SHIM_NAMESPACE}:`)) continue;
    consider(owningPackage(join(ui, input)));
  }
  for (const directory of extraPackageDirs) consider(directory);
  const sections = [...packages].sort(([, a], [, b]) => (
    a.name.localeCompare(b.name, 'en') || compareVersions(a.version, b.version)
  )).map(([directory, manifest]) => {
    const license = typeof manifest.license === 'string' ? manifest.license : 'see the package';
    const texts = licenseTexts(directory);
    const body = texts.length > 0 ? texts.join('\n\n') : `No license file ships with this package; its declared license is ${license}.`;
    return `## ${manifest.name} ${manifest.version}\n\nLicense: ${license}\n\n\`\`\`text\n${body.replaceAll('```', "'''")}\n\`\`\``;
  });
  const companions = ['lyra-map', 'lyra-3d', 'lyra-flags', 'lyra-docs'].filter((name) => existsSync(join(packagesOf(ui), name, 'THIRD_PARTY_NOTICES.md')));
  return [
    '# Third-party notices',
    '',
    'GENERATED by `scripts/build.mjs` from the bundle graph; do not edit by hand.',
    '',
    '`dist/` bundles the npm packages below. The Aceshooting companions it also bundles',
    `(${companions.map((name) => `\`@aceshooting/${name}\``).join(', ')}) carry notices for the code they`,
    'derive from upstream projects; those files ship unchanged under `dist/licenses/<package>/`.',
    '',
    ...sections.flatMap((section) => [section, '']),
  ].join('\n');
}

async function copyCompanionNotices(outdir, packagesDir) {
  for (const name of ['lyra-map', 'lyra-3d', 'lyra-flags', 'lyra-docs']) {
    const directory = join(packagesDir, name);
    const target = join(outdir, 'licenses', name);
    for (const file of ['LICENSE', 'NOTICE', 'THIRD_PARTY_NOTICES.md', 'THIRD_PARTY_LICENSES']) {
      if (existsSync(join(directory, file))) await cp(join(directory, file), join(target, file), { recursive: true });
    }
  }
}

export function buildMissingCompanions(rootDir = packagesOf(uiDir), run = execFileSync) {
  for (const name of CDN_COMPANIONS) {
    if (existsSync(join(rootDir, name, 'dist'))) continue;
    console.log(`packages/${name}/dist is missing; building @aceshooting/${name} first.`);
    run('pnpm', ['--filter', `@aceshooting/${name}`, 'build'], { cwd: rootDir, stdio: 'inherit' });
  }
  if (!hasGeneratedFlagLoaders(join(rootDir, 'lyra-flags'))) {
    console.log('packages/lyra-flags loader modules are missing; generating @aceshooting/lyra-flags first.');
    run('pnpm', ['--filter', '@aceshooting/lyra-flags', 'generate'], { cwd: rootDir, stdio: 'inherit' });
  }
}

/** Puts a finished directory in place of `target`; the previous one returns if the swap fails. */
export async function replaceDirectory(staging, target, move = rename) {
  const previous = `${staging}.previous`;
  const replaces = existsSync(target);
  if (replaces) await move(target, previous);
  try {
    await move(staging, target);
  } catch (error) {
    if (replaces) await move(previous, target);
    throw error;
  }
  await rm(previous, { recursive: true, force: true });
}

/** Bundles the lyra-ui checkout at `ui`, with the companions beside it, into `<root>/dist`. */
export async function buildCdn(root = packageDir, ui = uiDir, { minify = true, run = execFileSync } = {}) {
  const packagesDir = packagesOf(ui);
  buildMissingCompanions(packagesDir, run);
  const outdir = join(root, 'dist');
  const staging = await mkdtemp(join(root, '.dist-staging-'));
  const noticesFile = join(root, 'THIRD_PARTY_NOTICES.md');
  const stagedNotices = `${staging}.notices`;
  const companion = (name, file) => join(packagesDir, name, 'dist', file);
  const internalDir = join(ui, 'dist', 'internal');
  try {
    const bundle = await rolldown({
      cwd: ui,
      input: {
        'lyra-ui.loader': join(root, 'scripts', 'lyra-ui.loader.mjs'),
        'lyra-gen': join(root, 'scripts', 'lyra-gen.entry.mjs'),
        'lyra-docs': join(root, 'scripts', 'lyra-docs.entry.mjs'),
        'lyra-docs-xlsx': join(root, 'scripts', 'lyra-docs-xlsx.entry.mjs'),
        'lyra-live': join(root, 'scripts', 'lyra-live.entry.mjs'),
        'phone-numbers': join(root, 'scripts', 'phone-numbers.entry.mjs'),
        // Module workers resolved as `new URL('./<name>', import.meta.url)` from a chunk.
        [`${CHUNKS}/lyra-map.worker`]: companion('lyra-map', 'worker.mjs'),
        [`${CHUNKS}/layout.worker`]: companion('lyra-3d', 'graph/layout.worker.js'),
        [`${CHUNKS}/model.worker`]: companion('lyra-3d', 'model/model.worker.js'),
      },
      platform: 'browser',
      preserveEntrySignatures: 'exports-only',
      transform: {
        target: 'es2022',
        define: { 'process.env.NODE_ENV': '"production"' },
      },
      moduleTypes: { '.wasm': 'asset' },
      plugins: [cdnResolution(ui, join(root, 'scripts'))],
      logLevel: 'warn',
      onLog(level, log, defaultHandler) { if (log.code !== 'INEFFECTIVE_DYNAMIC_IMPORT') defaultHandler(level, log); },
    });
    let output;
    try {
      ({ output } = await bundle.write({
        dir: staging,
        format: 'esm',
        entryFileNames: '[name].js',
        chunkFileNames: `${CHUNKS}/[name]-[hash].js`,
        assetFileNames: 'assets/[name]-[hash][extname]',
        minify,
        comments: false,
        sourcemap: false,
        strictExecutionOrder: true,
        codeSplitting: {
          // Inline small shared helpers only when duplicating them costs at most two KiB.
          inlineChunks: { maxSize: 1024, maxDuplicatedSize: 2048 },
          groups: [
            {
              name: 'lyra-runtime',
              test: /[/\\]node_modules[/\\](?:lit|lit-html|lit-element|@lit[/\\]|tslib)[/\\]/u,
              priority: 30,
            },
            {
              name: 'lyra-core',
              test: (id) => (isInside(id, internalDir) && !CORE_INTERNAL_EXCLUDE.test(id)) || CORE_GROUP_EXTRA.test(id),
              minShareCount: 18,
              includeDependenciesRecursively: true,
              priority: 20,
            },
          ],
        },
      }));
    } finally {
      await bundle.close();
    }
    const metafile = buildMetafile(output, ui);
    await Promise.all(CDN_STYLESHEETS.map(async ([from, to]) => {
      await mkdir(dirname(join(staging, to)), { recursive: true });
      await cp(join(ui, 'dist', from), join(staging, to));
    }));
    await writeFile(join(staging, 'side-effect-only.d.ts'), 'export {};\n');
    const assets = runtimeAssets(ui);
    for (const [from, to] of assets) {
      const destination = join(staging, to);
      await mkdir(dirname(destination), { recursive: true });
      if (to.endsWith('.wasm')) {
        await copyFile(from, destination);
        continue;
      }
      // Upstream workers end in a `sourceMappingURL` comment for a map this package does not ship.
      const text = await readFile(from, 'utf8');
      await writeFile(destination, text.replace(/\n?\/\/# sourceMappingURL=\S+\s*$/u, '\n'));
    }
    await vendorFlags(staging, packagesDir);
    await copyCompanionNotices(staging, packagesDir);
    await assertNoSourceMaps(staging);
    const outputPath = (file) => file.split(sep).join('/');
    assertSelfContained(metafile, outputPath);
    assertAssetsBesideReferences(metafile, outputPath);
    await assertWasmAssetsBesideReferences(staging);
    const assetPackages = assets.map(([from]) => owningPackage(from)).filter(Boolean);
    const notices = renderNotices(metafile, ui, assetPackages);
    await writeFile(stagedNotices, notices);
    // `mkdtemp` creates a private directory; the output is an ordinary one.
    await chmod(staging, 0o755);
    await replaceDirectory(staging, outdir);
    await rename(stagedNotices, noticesFile);
    const chunks = Object.keys(metafile.outputs).length;
    return { outdir, chunks, bytes: await totalBytes(outdir), relative: relative(root, outdir) };
  } catch (error) {
    await Promise.all([staging, stagedNotices].map((path) => rm(path, { recursive: true, force: true })));
    throw error;
  }
}

// `build.mjs [<package directory>]` builds into that directory's `dist`; the default is this package.
if (isMainModule(import.meta.url)) {
  const { chunks, bytes } = await buildCdn(process.argv[2] ? resolvePath(process.argv[2]) : undefined);
  console.log(`Single-script CDN build: ${chunks} JavaScript files, ${bytes.toLocaleString('en')} bytes in dist.`);
}
