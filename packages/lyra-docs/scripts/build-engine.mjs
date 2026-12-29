import assert from 'node:assert/strict';
import { copyFile, mkdir, readFile, realpath, writeFile } from 'node:fs/promises';
import { existsSync, readFileSync, realpathSync } from 'node:fs';
import { createRequire } from 'node:module';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { build } from 'vite';
import { metafileChunks } from './engine/metafile-chunks.mjs';
import { sha256, withPreparedSource } from './engine/source.mjs';

const root = fileURLToPath(new URL('../', import.meta.url));
const scripts = path.join(root, 'scripts');
const require = createRequire(path.join(root, 'package.json'));
const sourceEntries = {
  '@docx-editor.dev/core': 'src/index.ts',
  '@docx-editor.dev/core/automation': 'src/automation/index.ts',
  '@docx-editor.dev/core/binding': 'src/binding/index.ts',
  '@docx-editor.dev/core/collaboration': 'src/collaboration/index.ts',
  '@docx-editor.dev/core/collaboration/replication': 'src/collaboration/replication.ts',
  '@docx-editor.dev/core/contracts/editor': 'src/contracts/editor.ts',
  '@docx-editor.dev/core/contracts/document': 'src/contracts/document.ts',
  '@docx-editor.dev/core/contracts/interaction': 'src/contracts/interaction.ts',
  '@docx-editor.dev/core/contracts/modules': 'src/contracts/modules.ts',
  '@docx-editor.dev/core/contracts/types': 'src/contracts/types-barrel.ts',
  '@docx-editor.dev/core/layout': 'src/layout/index.ts',
  '@docx-editor.dev/core/output': 'src/output/index.ts',
  '@docx-editor.dev/core/store': 'src/store/index.ts',
  '@docx-editor.dev/core/editor': 'src/editor/index.ts',
  '@docx-editor.dev/core/export': 'src/export/index.ts',
  '@lyra-docx-source/features/command-preparation': 'src/features/command-preparation.ts',
  '@lyra-docx-source/features/prepared-runtime': 'src/features/prepared-runtime.ts',
};

const layoutDirectory = `${path.sep}packages${path.sep}core${path.sep}src${path.sep}layout${path.sep}`;

function staticDependencies(root, ctx) {
  const modules = new Set();
  const pending = [root];
  while (pending.length) {
    const id = pending.pop();
    if (modules.has(id)) continue;
    modules.add(id);
    pending.push(...ctx.getModuleInfo(id).importedIds);
  }
  return modules;
}

function packageManifest(name, resolver) {
  for (const directory of resolver.resolve.paths(name) ?? []) {
    const file = path.join(directory, name, 'package.json');
    if (existsSync(file)) return file;
  }
  throw new Error(`Missing maintainer engine dependency: ${name}`);
}

async function verifyBuildPackages(lock, corePackage) {
  const expected = new Map(lock.buildPackages.map(entry => [`${entry.name}@${entry.version}`, entry]));
  const seen = new Set();
  const visit = async file => {
    file = await realpath(file);
    const bytes = await readFile(file);
    const manifest = JSON.parse(bytes);
    const key = `${manifest.name}@${manifest.version}`;
    if (seen.has(key)) return;
    seen.add(key);
    assert(expected.has(key), `Unlocked engine build dependency: ${key}`);
    assert.equal(sha256(bytes), expected.get(key).manifestSha256, `Engine dependency manifest changed: ${key}`);
    const resolver = createRequire(file);
    for (const name of Object.keys(manifest.dependencies ?? {}).sort()) await visit(packageManifest(name, resolver));
  };
  await visit(corePackage);
  assert.equal(seen.size, expected.size, 'Engine build dependency inventory changed');
}

export async function buildEngine({ outputRoot = path.join(root, 'dist') } = {}) {
  const lockBytes = await readFile(path.join(scripts, 'engine-source.lock.json'));
  const lock = JSON.parse(lockBytes);
  assert.equal(process.versions.node, lock.toolchain.node, 'Use the Node version in .nvmrc to build the engine');
  assert.equal(JSON.parse(await readFile(require.resolve('vite/package.json'))).version, lock.toolchain.vite, 'Engine Vite pin changed');
  const corePackage = require.resolve('@docx-editor.dev/core/package.json');
  const coreRequire = createRequire(corePackage);
  await verifyBuildPackages(lock, corePackage);
  const assets = new Map();
  const metafileFiles = new Map();
  for (const asset of lock.assets) {
    let file = (asset.resolveFrom === 'core' ? coreRequire : require).resolve(asset.specifier);
    if (asset.relative) file = path.join(path.dirname(file), asset.relative);
    const bytes = await readFile(file);
    const label = asset.relative ? `${asset.specifier}/${asset.relative}` : asset.specifier;
    assert.equal(bytes.length, asset.bytes, `Engine asset length changed: ${label}`);
    assert.equal(sha256(bytes), asset.sha256, `Engine asset changed: ${label}`);
    if (asset.specifier === 'emf-converter') {
      assert(!metafileFiles.has(asset.relative), `Duplicate metafile asset: ${asset.relative}`);
      metafileFiles.set(asset.relative, await realpath(file));
    } else {
      assets.set(asset.specifier, file);
    }
  }
  const metafile = metafileChunks(metafileFiles);
  const coreEntry = path.join(scripts, 'engine/entries/core.ts');
  const storeEntry = path.join(scripts, 'engine/entries/store.ts');
  let storeDependencies;
  let coreDependencies;
  const harfBuzz = await realpath(path.join(path.dirname(coreRequire.resolve('harfbuzzjs')), 'harfbuzz.js'));
  await withPreparedSource(lock, scripts, async directory => {
    const source = path.join(directory, 'packages/core');
    const sinksFile = path.join(source, 'src/store/package/sinks.ts');
    const clipboardImagesFile = path.join(source, 'src/editor/clipboard-html-images.ts');
    const packageStoreFile = path.join(source, 'src/store/store/tree-package-store.ts');
    const treeSessionFile = path.join(source, 'src/binding/tree-session.ts');
    let harfBuzzTransforms = 0;
    let sinksTransforms = 0;
    let clipboardImageTransforms = 0;
    let packageStoreTransforms = 0;
    let treeSessionTransforms = 0;
    const outputFiles = new Set();
    const bundledPackages = new Map();
    await build({
      configFile: false,
      root,
      base: './',
      publicDir: false,
      define: { __DOCX_HARFBUZZ_WASM_URL_SUPPORTED__: 'true' },
      plugins: [metafile.plugin, {
        name: 'lyra-docx-pinned-source',
        enforce: 'pre',
        async resolveId(id, importer) {
          if (Object.hasOwn(sourceEntries, id)) return path.join(source, sourceEntries[id]);
          if (id === 'module' && importer && path.resolve(importer.split('?')[0]) === harfBuzz) return path.join(source, 'src/layout/node-module-shim.ts');
          if (importer?.startsWith(`${source}${path.sep}`) && !id.startsWith('.') && !id.startsWith('/') && !id.startsWith('\0')) {
            assert(!id.startsWith('@docx-editor.dev/core'), `Unlocked core source route: ${id}`);
            return this.resolve(id, corePackage, { skipSelf: true });
          }
        },
        transform(code, id) {
          const cleanId = path.resolve(id.split('?')[0]);
          if (cleanId === harfBuzz) {
            const needle = 'new URL("harfbuzz.wasm",import.meta.url).href';
            assert.equal(code.split(needle).length - 1, 1, 'Upstream HarfBuzz URL expression changed');
            harfBuzzTransforms++;
            return {
              code: `import{resolveHarfBuzzWasmBinaryUrl as resolveDocxWasmUrl}from${JSON.stringify(path.join(source, 'src/layout/harfbuzz-wasm-binary.ts'))};${code.replace(needle, () => 'resolveDocxWasmUrl(new URL("harfbuzz.wasm?no-inline",import.meta.url).href)')}`,
              map: null,
            };
          }
          if (cleanId === sinksFile) {
            // Align engine hyperlink sanitization with Lyra's DOCX admission policy (`isSafeDocxHyperlink`).
            const needle = `export function sanitizeHref(raw: string): HrefProjection {
  const cleaned = raw.replace(/[\\t\\n\\r]/g, '').trim();
  // TAB, LF, and CR are stripped above; any other C0 control or DEL is refused, because a
  // browser drops a leading control and reads \`\\x01javascript:\` as \`javascript:\`.
  if (CONTROL_RE.test(cleaned)) return { ok: false, inert: true };
  const m = SCHEME_RE.exec(cleaned);
  if (m && !HREF_SCHEMES.has(m[1].toLowerCase())) return { ok: false, inert: true };
  if (hasMalformedAuthority(cleaned)) return { ok: false, inert: true };
  return { ok: true, href: cleaned };
}`;
            assert.equal(code.split(needle).length - 1, 1, 'Upstream sanitizeHref changed');
            sinksTransforms++;
            return {
              code: code.replace(needle, () => `export function sanitizeHref(raw: string): HrefProjection {
  const cleaned = raw.replace(/[\\t\\n\\r]/g, '').trim();
  if (!cleaned || !isValidXmlText(cleaned) || /[\\x00-\\x20\\x7f\\\\]/.test(cleaned)) return { ok: false, inert: true };
  if (cleaned.startsWith('#')) return { ok: true, href: cleaned };
  try {
    const url = new URL(cleaned);
    if (((url.protocol === 'https:' || url.protocol === 'http:') && Boolean(url.hostname) && !url.username && !url.password) || url.protocol === 'mailto:') {
      return { ok: true, href: cleaned };
    }
  } catch { /* Reject unparseable URLs. */ }
  return { ok: false, inert: true };
}`),
              map: null,
            };
          }
          if (cleanId === clipboardImagesFile) {
            // Restrict clipboard HTML image projection to admitted raster formats with valid headers.
            const reNeedle = `const DATA_IMAGE_RE =
  /^data:image\\/(?:png|jpeg|jpg|gif|bmp|webp|svg\\+xml|tiff|tif|x-emf|emf|x-wmf|wmf);base64,([A-Za-z0-9+/=]+)$/i;

const IMAGE_EXTENSIONS: ReadonlyMap<string, string> = new Map([
  ['image/png', 'png'],
  ['image/jpeg', 'jpeg'],
  ['image/gif', 'gif'],
  ['image/bmp', 'bmp'],
  ['image/webp', 'webp'],
  ['image/svg+xml', 'svg'],
  ['image/tiff', 'tiff'],
  ['image/x-emf', 'emf'],
  ['image/x-wmf', 'wmf'],
]);`;
            const headerNeedle = `  const header =
    sniffed === 'image/png' ||
    sniffed === 'image/jpeg' ||
    sniffed === 'image/gif' ||
    sniffed === 'image/bmp' ||
    sniffed === 'image/webp'
      ? validateRasterHeader(bytes, sniffed)
      : null;`;
            assert.equal(code.split(reNeedle).length - 1, 1, 'Upstream clipboard image table changed');
            assert.equal(code.split(headerNeedle).length - 1, 1, 'Upstream clipboard image header check changed');
            clipboardImageTransforms++;
            return {
              code: code
                .replace(reNeedle, () => `const DATA_IMAGE_RE = /^data:image\\/(?:png|jpeg|jpg|gif);base64,([A-Za-z0-9+/=]+)$/i;

const IMAGE_EXTENSIONS: ReadonlyMap<string, string> = new Map([
  ['image/png', 'png'],
  ['image/jpeg', 'jpeg'],
  ['image/gif', 'gif'],
]);`)
                .replace(headerNeedle, () => `  const header =
    sniffed === 'image/png' || sniffed === 'image/jpeg' || sniffed === 'image/gif'
      ? validateRasterHeader(bytes, sniffed)
      : null;
  if (header === null) return;`),
              map: null,
            };
          }
          if (cleanId === packageStoreFile) {
            // Expose history-stack snapshot/restore so rolled-back batches never leave partial edits on Redo.
            const needle = `  private publishSynthetic(
    origin: string,
    impact: ImpactClass,
    story: TreeStoryRef,
    created: readonly string[],
    local?: TreeModelChange
  ): TreeModelChange {
    this.commitCounter += 1;
    const change = syntheticPackageChange(
      this.commitCounter,
      this.packageRev,
      origin,
      local?.impact ?? impact,
      story,
      created,
      local
    );
    this.publish(change);
    return change;
  }
}`;
            assert.equal(code.split(needle).length - 1, 1, 'Upstream TreePackageStore tail changed');
            packageStoreTransforms++;
            return {
              code: code.replace(needle, () => `${needle.slice(0, -1)}
  lyraSnapshotHistory() {
    return {
      undoOrder: this.undoOrder.slice(),
      redoOrder: this.redoOrder.slice(),
      body: this.body.checkpoint(),
      stories: [...this.stories.entries()].map(([name, store]) => [name, store, store.checkpoint()] as const),
    };
  }

  lyraRestoreHistory(snapshot: ReturnType<TreePackageStore['lyraSnapshotHistory']>): void {
    this.closeHistoryGroups();
    this.undoOrder.length = 0;
    this.undoOrder.push(...snapshot.undoOrder);
    this.redoOrder.length = 0;
    this.redoOrder.push(...snapshot.redoOrder);
    this.body.restoreHistoryStacks(snapshot.body);
    const restored = new Set<string>();
    for (const [name, store, checkpoint] of snapshot.stories) {
      restored.add(name);
      if (this.pkg.parts.has(name)) this.stories.set(name, store);
      store.restoreHistoryStacks(checkpoint);
    }
    for (const [name, store] of this.stories) {
      if (!restored.has(name)) store.restoreHistoryStacks({ undoStack: [], redoStack: [] });
    }
    this.evictUnreachableStories();
  }
}`),
              map: null,
            };
          }
          if (cleanId === treeSessionFile) {
            const needle = `      canUndo: () => packageStore.canUndo,
      canRedo: () => packageStore.canRedo,`;
            assert.equal(code.split(needle).length - 1, 1, 'Upstream TreeSession history bindings changed');
            treeSessionTransforms++;
            return {
              code: code.replace(needle, () => `${needle}
      lyraSnapshotHistory: () => packageStore.lyraSnapshotHistory(),
      lyraRestoreHistory: (snapshot: unknown) => packageStore.lyraRestoreHistory(snapshot as never),`),
              map: null,
            };
          }
        },
        generateBundle(_options, bundle) {
          for (const [file, entry] of Object.entries(bundle)) {
            outputFiles.add(file);
            if (entry.type === 'chunk') {
              for (const id of [...entry.imports, ...entry.dynamicImports]) {
                assert(bundle[id]?.type === 'chunk', `Unbundled engine import in ${file}: ${id}`);
              }
              for (const [id, module] of Object.entries(entry.modules)) {
                if (!module.renderedLength || !id.includes(`${path.sep}node_modules${path.sep}`)) continue;
                let directory = path.dirname(id.split('?')[0]);
                while (directory !== path.dirname(directory)) {
                  const manifestFile = path.join(directory, 'package.json');
                  if (existsSync(manifestFile)) {
                    const manifest = JSON.parse(readFileSync(manifestFile, 'utf8'));
                    if (manifest.name && manifest.version) {
                      bundledPackages.set(`${manifest.name}@${manifest.version}`, { name: manifest.name, version: manifest.version, license: manifest.license });
                      break;
                    }
                  }
                  directory = path.dirname(directory);
                }
              }
            }
          }
        },
      }],
      build: {
        outDir: path.join(outputRoot, 'engine'),
        emptyOutDir: true,
        sourcemap: false,
        // Distribution modules must leave application preload URLs to the consumer bundler.
        lib: {
          entry: { core: coreEntry, store: storeEntry },
          formats: ['es'],
          fileName: (_format, name) => `${name}.js`,
        },
        rollupOptions: {
          // Rolldown requires this mode to split groups without pulling in their dependencies.
          preserveEntrySignatures: 'allow-extension',
          output: {
            // Keep module initialization ordered across shared layout chunks.
            strictExecutionOrder: true,
            // Compact library output while preserving annotations used by consumer tree shaking.
            minify: { codegen: true },
            codeSplitting: {
              groups: [
                ...metafile.groups,
                { name: 'editor-strings', test: /[/\\]node_modules[/\\]@docx-editor\.dev[/\\]i18n[/\\]/, tags: ['$initial'] },
                { name: 'editor-model', test: /[/\\]node_modules[/\\](?:prosemirror-model|orderedmap)[/\\]/, tags: ['$initial'] },
                { name: 'bidi', test: /[/\\]node_modules[/\\]bidi-js[/\\]/ },
                { name: 'font-shaping', test: /[/\\]packages[/\\]core[/\\]src[/\\]layout[/\\](?:font-resource|shaped-run)\.ts$/ },
                // Partition by each entry's static closure so the store can still load independently
                // of the editor layout. Split by source size, then check actual emitted bytes below.
                {
                  debugName: 'layout',
                  name(id, ctx) {
                    if (!id.includes(layoutDirectory)) return null;
                    storeDependencies ??= staticDependencies(storeEntry, ctx);
                    coreDependencies ??= staticDependencies(coreEntry, ctx);
                    if (storeDependencies.has(id)) return coreDependencies.has(id) ? 'layout-shared' : 'layout-store';
                    return coreDependencies.has(id) ? 'layout-core' : null;
                  },
                  includeDependenciesRecursively: false,
                  maxSize: 800_000,
                },
                // Keep session and catalog bindings out of the editor's large shared chunk.
                { name: 'editor-binding', test: /[/\\]packages[/\\]core[/\\]src[/\\]binding[/\\]/, tags: ['$initial'], includeDependenciesRecursively: false },
                { name: 'chart-edit', test: /[/\\]store[/\\]package[/\\]chart-edit[/\\]/, tags: ['$initial'], includeDependenciesRecursively: false },
              ],
            },
            comments: { annotation: true, legal: true },
          },
        },
      },
    });
    assert.equal(harfBuzzTransforms, 1, 'Required HarfBuzz loader transform did not run exactly once');
    assert.equal(sinksTransforms, 1, 'Required hyperlink sanitizer transform did not run exactly once');
    assert.equal(clipboardImageTransforms, 1, 'Required clipboard image sanitizer transform did not run exactly once');
    assert.equal(packageStoreTransforms, 1, 'Required package history snapshot transform did not run exactly once');
    assert.equal(treeSessionTransforms, 1, 'Required tree session history binding transform did not run exactly once');
    const outputAssets = [];
    for (const file of [...outputFiles].sort()) {
      const bytes = await readFile(path.join(outputRoot, 'engine', file));
      if (file.endsWith('.js')) {
        // Vite's library mode omits its warning about large chunks, so this is a hard limit. It is above
        // Vite's 500 kB because opening any document loads the largest chunks together: splitting them
        // would add requests and save no bytes.
        assert(bytes.length <= 660_000, `Engine chunk exceeds the 660 kB limit: ${file} (${bytes.length} bytes)`);
        assert(!bytes.includes(Buffer.from('__vite__mapDeps')), `Engine contains application preload URLs: ${file}`);
      }
      outputAssets.push({ file, bytes: bytes.length, sha256: sha256(bytes) });
    }
    const wasmAssets = outputAssets.filter(asset => asset.file.endsWith('.wasm'));
    const expectedWasm = lock.assets.find(asset => asset.relative === 'harfbuzz.wasm');
    assert.equal(wasmAssets.length, 1, 'The engine must emit one external HarfBuzz binary');
    assert.equal(wasmAssets[0].sha256, expectedWasm.sha256, 'Emitted HarfBuzz binary differs from its locked input');
    const buildInputs = [];
    for (const file of ['build-engine.mjs', 'engine/metafile-chunks.mjs', 'engine/source.mjs', 'engine/entries/core.ts', 'engine/entries/store.ts']) {
      buildInputs.push({ file, sha256: sha256(await readFile(path.join(scripts, file))) });
    }
    await mkdir(path.join(outputRoot, 'docx'), { recursive: true });
    await copyFile(assets.get('@docx-editor.dev/core/styles/editor.css'), path.join(outputRoot, 'docx/editor.css'));
    await writeFile(path.join(outputRoot, 'engine/provenance.json'), `${JSON.stringify({
      sourceLockSha256: sha256(lockBytes),
      sourceCommit: lock.upstream.commit,
      archiveSha256: lock.upstream.archiveSha256,
      toolchain: lock.toolchain,
      buildInputs,
      bundledPackages: [...bundledPackages.values()].sort((a, b) => a.name.localeCompare(b.name)),
      assets: outputAssets.sort((a, b) => a.file.localeCompare(b.file)),
    }, null, 2)}\n`);
  });
}

if (process.argv[1] && realpathSync(process.argv[1]) === realpathSync(fileURLToPath(import.meta.url))) await buildEngine();
