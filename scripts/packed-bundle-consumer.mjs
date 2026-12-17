import assert from 'node:assert/strict';
import { spawn } from 'node:child_process';
import { createHash } from 'node:crypto';
import { readdir, readFile, realpath, stat } from 'node:fs/promises';
import { join, relative } from 'node:path';
import { gzipSync } from 'node:zlib';
import { bundleEntries } from './packed-bundle-entries.mjs';

/**
 * Content required by the shadcnTheme canary alongside exact installed module provenance.
 * The base theme includes the default Shadcn look, so content alone cannot prove that the
 * explicitly imported optional look survived. Patterns tolerate consumer minifier whitespace.
 */
const SHADCN_THEME_RETENTION_MARKERS = Object.freeze({
  preset: Object.freeze([
    // The portable look's scoped layer and installation marker must survive bundling.
    /@layer\s+lr-theme-preset\.look\s*\{/u,
    /\[data-lr-look=['"]?shadcn['"]?\]/u,
    /--_lr-look-installed\s*:\s*shadcn-1\s*[;}]/u,
  ]),
  baseTheme: Object.freeze([
    // The base installs the independent style-axis resolver and motion inputs; the look does not.
    /--_lr-style-resolver\s*:\s*1\s*[;}]/u,
    // Shared motion inputs belong to the base rather than the fixed look.
    /--lr-theme-duration-fast\s*:/u,
  ]),
});

async function collectFiles(directory) {
  const entries = await readdir(directory, { withFileTypes: true });
  const files = [];
  for (const entry of entries) {
    const path = join(directory, entry.name);
    if (entry.isDirectory()) files.push(...(await collectFiles(path)));
    else files.push(path);
  }
  return files;
}

async function bundleSize(directory) {
  const files = await collectFiles(directory);
  const rawBytes = (await Promise.all(files.map(async (file) => (await stat(file)).size))).reduce(
    (total, size) => total + size,
    0,
  );
  const gzipBytes = (await Promise.all(files.map(async (file) => gzipSync(await readFile(file)).byteLength))).reduce(
    (total, size) => total + size,
    0,
  );
  return { rawBytes, gzipBytes, files };
}

/** Default graphs must not acquire a binary asset or move its encoded payload into JavaScript. */
function unrequestedShikiAssetFindings({ wasmFiles, javascript, packagedWasm }) {
  const findings = [];
  if (wasmFiles.length) findings.push('a default import graph emitted an unrequested WASM asset');
  if (javascript.includes(packagedWasm.toString('base64').slice(0, 96))) {
    findings.push('a default import graph contains the encoded Shiki binary');
  }
  return findings;
}

/** Allow only the one byte-identical packaged binary, without increasing the remaining graph's cap. */
function requiredShikiAssetFindings({ rawBytes, wasmFiles, packagedWasm, requiredBytes, maxNonAssetRawBytes }) {
  const findings = [];
  const digest = bytes => createHash('sha256').update(bytes).digest('hex');
  if (packagedWasm.length !== requiredBytes) {
    findings.push(`packaged Shiki WASM is ${packagedWasm.length} bytes; reviewed asset allowance is ${requiredBytes}`);
  }
  if (wasmFiles.length !== 1) {
    findings.push(`expected exactly one emitted Shiki WASM asset, found ${wasmFiles.length}`);
  }
  const asset = wasmFiles[0];
  const identical = wasmFiles.length === 1 && packagedWasm.length === requiredBytes &&
    asset.bytes.length === requiredBytes && digest(asset.bytes) === digest(packagedWasm);
  if (wasmFiles.length === 1 && !identical) {
    findings.push('emitted Shiki WASM asset differs from the installed packaged binary');
  }
  const nonAssetRawBytes = rawBytes - (identical ? requiredBytes : 0);
  if (nonAssetRawBytes > maxNonAssetRawBytes) {
    findings.push(`non-asset raw ${nonAssetRawBytes} bytes exceeds unchanged budget ${maxNonAssetRawBytes} bytes`);
  }
  return findings;
}

function formatBytes(bytes) {
  return `${(bytes / 1024).toFixed(1)} KiB`;
}

function matchesOptionalPeer(specifier, peer) {
  return specifier === peer || specifier.startsWith(`${peer}/`);
}

/** Module ids and relative output paths with forward slashes, whatever separator the host uses. */
function toPosixPath(path) {
  return path.replaceAll('\\', '/');
}

/** Module ids of the whole bundle and of the chunks a page loads without any dynamic import. */
function describeBundleGraph(graph) {
  const moduleIds = (chunks) => chunks.flatMap((chunk) => chunk.modules.map(toPosixPath));
  const chunksByName = new Map(graph.chunks.map((chunk) => [chunk.fileName, chunk]));
  const pending = graph.chunks.filter((chunk) => chunk.isEntry).map((chunk) => chunk.fileName);
  const initialChunkNames = new Set();
  while (pending.length > 0) {
    const fileName = pending.pop();
    if (initialChunkNames.has(fileName)) continue;
    initialChunkNames.add(fileName);
    const chunk = chunksByName.get(fileName);
    if (chunk) pending.push(...chunk.imports);
  }
  return {
    bundledModuleIds: moduleIds(graph.chunks),
    initialChunkNames,
    initialModuleIds: moduleIds(graph.chunks.filter((chunk) => initialChunkNames.has(chunk.fileName))),
  };
}

function optionalPeerForModuleId(moduleId, optionalPeers) {
  const normalizedId = toPosixPath(moduleId);
  return optionalPeers.find(
    (peer) => matchesOptionalPeer(moduleId, peer) || normalizedId.includes(`/node_modules/${peer}/`),
  );
}

function inspectOptionalPeerGraph(graph, optionalPeers) {
  const modules = new Map(graph.modules.map((module) => [module.id, module]));
  const pending = graph.modules.filter((module) => module.isEntry).map((module) => module.id);
  const staticallyReachableModules = new Set();
  const eagerPeers = new Set();

  while (pending.length > 0) {
    const moduleId = pending.pop();
    if (staticallyReachableModules.has(moduleId)) continue;
    staticallyReachableModules.add(moduleId);
    const module = modules.get(moduleId);
    if (module == null) continue;
    for (const imported of module.importedIds) {
      const peer = optionalPeerForModuleId(imported, optionalPeers);
      if (peer != null) {
        eagerPeers.add(peer);
      } else if (modules.has(imported)) {
        pending.push(imported);
      }
    }
  }

  const bundledPeers = new Set();
  const lazyPeers = new Set();
  for (const module of graph.modules) {
    for (const imported of module.dynamicallyImportedIds) {
      const peer = optionalPeerForModuleId(imported, optionalPeers);
      if (peer != null) lazyPeers.add(peer);
    }
  }
  for (const chunk of graph.chunks) {
    for (const moduleId of chunk.modules) {
      const peer = optionalPeerForModuleId(moduleId, optionalPeers);
      if (peer != null) bundledPeers.add(peer);
    }
  }

  return {
    bundledPeers: [...bundledPeers].sort(),
    eagerPeers: [...eagerPeers].sort(),
    lazyPeers: [...lazyPeers].sort(),
    staticallyReachableModuleCount: staticallyReachableModules.size,
  };
}

async function runBundle({ run, viteBin, optionalPeers }, fixtureDir, entry, config, maplibreMajor = 6) {
  const noOptionalPeers = config.fixture === 'core';
  const env = {
    ...process.env,
    CI: 'true',
    LYRA_BUNDLE_ENTRY: entry,
    LYRA_NO_OPTIONAL_PEERS: noOptionalPeers ? '1' : '0',
  };
  await new Promise((resolveRun, rejectRun) => {
    const child = spawn(join(fixtureDir, 'node_modules', '.bin', viteBin), ['build', '--config', 'vite.config.mjs'], {
      cwd: fixtureDir,
      env,
      stdio: 'inherit',
    });
    child.once('error', rejectRun);
    child.once('exit', (code, signal) => {
      if (code === 0) resolveRun();
      else rejectRun(new Error(`Vite ${entry} bundle failed${signal ? ` (${signal})` : ` with exit code ${code}`}`));
    });
  });
  const output = await bundleSize(join(fixtureDir, 'bundle', entry));
  const graph = JSON.parse(
    await readFile(join(fixtureDir, `.packed-consumer-${entry}-graph.json`), 'utf8'),
  );
  const peerGraph = inspectOptionalPeerGraph(graph, optionalPeers);
  const violations = [];
  const javascriptFiles = output.files.filter((file) => file.endsWith('.js'));
  const javascript = (await Promise.all(javascriptFiles.map((file) => readFile(file, 'utf8')))).join('\n');
  const { bundledModuleIds, initialChunkNames, initialModuleIds } = describeBundleGraph(graph);
  if (entry === 'compactFlagBulk') {
    assert.ok(bundledModuleIds.some(id => id.endsWith('/flags/eager-compact.js')), 'compact table was retained');
    assert.ok(!bundledModuleIds.some(id => id.includes('/flags/loaders/') || id.includes('/flags/detailed/')
      || id.includes('/flags/compact/loaders/')), 'bulk registration reached a per-code loader or detailed artwork');
    assert.ok(output.files.some(file => file.endsWith('.webp')) && output.files.some(file => file.endsWith('.svg')),
      'compact and fallback artwork must remain independently loadable');
    assert.doesNotMatch(javascript, /data:image\/(?:webp|svg\+xml)[;,]/iu);
  }
  const bundleDir = join(fixtureDir, 'bundle', entry);
  const initialFiles = output.files.filter((file) =>
    initialChunkNames.has(toPosixPath(relative(bundleDir, file))) ||
      (config.includeStaticFallback === true && file.endsWith('.html')),
  );
  const initialGzipBytes = (await Promise.all(
    initialFiles.map(async (file) => gzipSync(await readFile(file)).byteLength),
  )).reduce((total, size) => total + size, 0);
  if (entry === 'core' && initialModuleIds.some((id) => id.endsWith('/dist/theme/gemstones.js'))) {
    violations.push('the initial registration bundle includes the optional gemstone selection styles');
  }
  if (entry === 'autoloaderTreeShaken') {
    if (javascriptFiles.length !== 1 || javascript.includes('data-lr-autoload-pending')) {
      violations.push('the side-effect-free manual autoloader import was not tree-shaken');
    }
  }
  if (entry === 'autoloaderCdn' && !javascript.includes('data-lr-autoload-pending')) {
    violations.push('the bare CDN autoloader import lost its auto-start implementation');
  }
  if (entry === 'ssrHydration' && !javascript.includes('defer-hydration')) {
    violations.push('the packed hydration entry lost its transitive Lit hydration hook');
  }
  if (entry === 'button' && javascript.includes('data-lr-autoload-pending')) {
    violations.push('a granular component import unexpectedly pulled in the optional autoloader');
  }
  if (entry === 'formControlLabel') {
    if (!bundledModuleIds.some((id) => id.endsWith('/internal/form-control-labels.js'))) {
      violations.push('the packed form-control label installer was tree-shaken');
    }
    const forbiddenModules = [
      '/internal/overlay-manager.js',
      '/internal/overlay-stack.js',
      '/internal/nonmodal-overlay-manager.js',
      '/internal/rendered-state.js',
      '/internal/scroll-lock.js',
    ];
    const retainedForbidden = forbiddenModules.filter((suffix) =>
      bundledModuleIds.some((id) => id.endsWith(suffix)),
    );
    if (retainedForbidden.length > 0) {
      violations.push(
        `the form-control label graph retained modal overlay modules: ${retainedForbidden.join(', ')}`,
      );
    }
  }
  if (entry === 'anchoredPopover' || entry === 'anchoredCombobox') {
    const componentName = entry === 'anchoredPopover' ? 'popover' : 'combobox';
    const requiredInitialModules = [
      '/internal/anchored-overlay-runtime.js',
      '/internal/nonmodal-overlay-manager.js',
      '/internal/overlay-stack.js',
    ];
    const missingInitial = requiredInitialModules.filter((suffix) =>
      !initialModuleIds.some((id) => id.endsWith(suffix)),
    );
    if (missingInitial.length > 0) {
      violations.push(
        `the ${componentName} initial graph lost its deferred nonmodal shell: ${missingInitial.join(', ')}`,
      );
    }
    if (
      initialModuleIds.some((id) =>
        id.endsWith('/internal/positioner.js') || id.includes('/node_modules/@floating-ui/'),
      )
    ) {
      violations.push(`the ${componentName} initial graph eagerly retained the positioning runtime`);
    }
    if (!bundledModuleIds.some((id) => id.endsWith('/internal/positioner.js'))) {
      violations.push(`the ${componentName} bundle lost its first-open positioning chunk`);
    }
    const forbiddenModalModules = [
      '/internal/overlay-manager.js',
      '/internal/rendered-state.js',
      '/internal/scroll-lock.js',
    ];
    const retainedModal = forbiddenModalModules.filter((suffix) =>
      bundledModuleIds.some((id) => id.endsWith(suffix)),
    );
    if (retainedModal.length > 0) {
      violations.push(
        `the ${componentName} graph retained modal overlay modules: ${retainedModal.join(', ')}`,
      );
    }
    if (!graph.chunks.some((chunk) => chunk.dynamicImports.length > 0)) {
      violations.push(`the ${componentName} graph emitted no dynamic first-open chunk edge`);
    }
  }
  if (entry === 'firstInteractionPopover' || entry === 'firstInteractionCombobox') {
    const componentName = entry === 'firstInteractionPopover' ? 'popover' : 'combobox';
    const htmlFiles = output.files.filter((file) => file.endsWith('.html'));
    const html = (await Promise.all(htmlFiles.map((file) => readFile(file, 'utf8')))).join('\n');
    const hasFallback = componentName === 'popover'
      ? html.includes('<details') && html.includes('<summary>Account</summary>')
      : html.includes('<input') && html.includes('list="country-options"') && html.includes('<datalist');
    if (!hasFallback) {
      violations.push(
        `the first-interaction ${componentName} entry lost its functional native fallback markup`,
      );
    }
    if (initialModuleIds.some((id) => id.includes('/node_modules/@aceshooting/lyra-ui/'))) {
      violations.push(
        `the first-interaction ${componentName} entry pulled Lyra into the initial shell`,
      );
    }
    const registrationSuffix = componentName === 'popover'
      ? '/components/lr-popover.js'
      : '/components/lr-combobox.js';
    if (!bundledModuleIds.some((id) => id.endsWith(registrationSuffix))) {
      violations.push(
        `the first-interaction ${componentName} entry lost its deferred registration`,
      );
    }
    if (!graph.chunks.some((chunk) => chunk.dynamicImports.length > 0)) {
      violations.push(
        `the first-interaction ${componentName} entry emitted no dynamic registration edge`,
      );
    }
  }
  if (entry === 'rootBarrel' && /customElements\s*\.\s*define/.test(javascript)) {
    violations.push(
      'the registration-free package root defined a custom element in a bare, otherwise-unused import',
    );
  }
  if (entry === 'theme') {
    const cssFiles = output.files.filter((file) => file.endsWith('.css'));
    const css = (await Promise.all(cssFiles.map((file) => readFile(file, 'utf8')))).join('\n');
    if (cssFiles.length === 0 || !css.includes('--lr-theme-color-brand-fill-loud')) {
      violations.push('the bare theme.css import emitted no retained Lyra theme asset');
    }
  }
  if (entry === 'shadcnTheme') {
    const installedDist = join(fixtureDir, 'node_modules', '@aceshooting', 'lyra-ui', 'dist');
    const [presetModule, baseThemeModule] = await Promise.all([
      realpath(join(installedDist, 'looks', 'shadcn.css')),
      realpath(join(installedDist, 'theme.css')),
    ]);
    const modules = new Set(bundledModuleIds.map((id) => id.replaceAll('\\', '/')));
    const retainedPreset = modules.has(presetModule.replaceAll('\\', '/'));
    const retainedBaseTheme = modules.has(baseThemeModule.replaceAll('\\', '/'));
    const cssFiles = output.files.filter((file) => file.endsWith('.css'));
    const css = (await Promise.all(cssFiles.map((file) => readFile(file, 'utf8')))).join('\n');
    const missing = (markers) => markers.filter((marker) => !marker.test(css)).map(String);
    const missingPreset = missing(SHADCN_THEME_RETENTION_MARKERS.preset);
    const missingBaseTheme = missing(SHADCN_THEME_RETENTION_MARKERS.baseTheme);
    if (!retainedPreset || cssFiles.length === 0 || missingPreset.length > 0) {
      violations.push(
        `the bare looks/shadcn.css import emitted no retained look (missing ${!retainedPreset ? 'installed module' : missingPreset.join(', ') || 'CSS output'})`,
      );
    }
    if (!retainedBaseTheme || cssFiles.length === 0 || missingBaseTheme.length > 0) {
      violations.push(
        `the theme.css imported beside the preset emitted no retained base theme (missing ${!retainedBaseTheme ? 'installed module' : missingBaseTheme.join(', ') || 'CSS output'})`,
      );
    }
  }
  if (entry === 'nativeStyles' || entry === 'utilitiesStyles' || entry === 'reservationStyles') {
    const cssFiles = output.files.filter((file) => file.endsWith('.css'));
    const css = (await Promise.all(cssFiles.map((file) => readFile(file, 'utf8')))).join('\n');
    const expectedByEntry = {
      nativeStyles: ['.lr-native', '--lr-native-control-min-block-size'],
      utilitiesStyles: ['.lr-stack', '--lr-layout-gap', '.lr-typography', '--lr-heading-letter-spacing'],
      // Reservations only ever style `:not(:defined)` inside their own cascade layer, so those two
      // markers are what prove the sheet survived bundling rather than being tree-shaken to
      // nothing.
      reservationStyles: ['lr-reservations', ':not(:defined)'],
    };
    const expected = expectedByEntry[entry] ?? [];
    if (cssFiles.length === 0 || expected.some((marker) => !css.includes(marker))) {
      violations.push(`the bare ${entry} import emitted no retained Lyra styles`);
    }
  }
  if (config.forbidShikiWasm) {
    const packagedWasm = await readFile(join(fixtureDir, 'node_modules', '@aceshooting', 'lyra-ui',
      'dist', 'components', 'conversation', 'code-block', 'onig.wasm'));
    violations.push(...unrequestedShikiAssetFindings({
      wasmFiles: output.files.filter(file => file.endsWith('.wasm')), javascript, packagedWasm,
    }));
  }
  if (config.requiredShikiWasmBytes != null) {
    const packagedWasm = await readFile(join(fixtureDir, 'node_modules', '@aceshooting', 'lyra-ui',
      'dist', 'components', 'conversation', 'code-block', 'onig.wasm'));
    const wasmFiles = await Promise.all(output.files.filter(file => file.endsWith('.wasm'))
      .map(async file => ({ bytes: await readFile(file) })));
    violations.push(...requiredShikiAssetFindings({
      rawBytes: output.rawBytes, wasmFiles, packagedWasm,
      requiredBytes: config.requiredShikiWasmBytes,
      maxNonAssetRawBytes: config.maxNonAssetRawBytes,
    }));
  }
  if (config.maxRawBytes != null && output.rawBytes > config.maxRawBytes) {
    violations.push(`raw ${formatBytes(output.rawBytes)} exceeds budget ${formatBytes(config.maxRawBytes)}`);
  }
  if (config.maxGzipBytes != null && output.gzipBytes > config.maxGzipBytes) {
    violations.push(`gzip ${formatBytes(output.gzipBytes)} exceeds budget ${formatBytes(config.maxGzipBytes)}`);
  }
  if (config.maxInitialGzipBytes != null && initialGzipBytes > config.maxInitialGzipBytes) {
    violations.push(
      `initial gzip ${formatBytes(initialGzipBytes)} exceeds budget ${formatBytes(config.maxInitialGzipBytes)}`,
    );
  }
  if (peerGraph.staticallyReachableModuleCount === 0) {
    violations.push('the Vite graph diagnostic recorded no entry module');
  }
  // The locale entry imports the catalogs on purpose: the companion package is what it measures.
  const unexpectedEagerPeers = peerGraph.eagerPeers.filter(
    (peer) => !(entry === 'locale' && peer === '@aceshooting/lyra-translations'),
  );
  if (noOptionalPeers && unexpectedEagerPeers.length > 0) {
    violations.push(`optional peer(s) are statically reachable: ${unexpectedEagerPeers.join(', ')}`);
  }
  const unexpectedBundledPeers = peerGraph.bundledPeers.filter(
    (peer) => !(entry === 'locale' && peer === '@aceshooting/lyra-translations'),
  );
  if (noOptionalPeers && unexpectedBundledPeers.length > 0) {
    violations.push(`optional peer(s) were physically bundled: ${unexpectedBundledPeers.join(', ')}`);
  }
  if (
    entry === 'map' &&
    maplibreMajor === 6 &&
    !output.files.some((file) => /maplibre-gl-worker/.test(file))
  ) {
    violations.push('the Vite consumer did not emit MapLibre v6’s module worker');
  }
  if (violations.length > 0) {
    console.error(JSON.stringify({
      entry,
      emittedFileCount: output.files.length,
      rawBytes: output.rawBytes,
      gzipBytes: output.gzipBytes,
      initialGzipBytes,
    }));
    throw new Error(
      `${entry} bundle is out of budget across ${output.files.length} files: ${violations.join('; ')}`,
    );
  }
  if (entry === 'locale') {
    await run(
      process.execPath,
      [join(fixtureDir, 'bundle', entry, 'index.js')],
      fixtureDir,
      'packed locale side-effect execution check',
    );
  }
  console.log(
    `${entry} bundle: ${formatBytes(output.rawBytes)} raw, ${formatBytes(output.gzipBytes)} gzip ` +
      `(initial ${formatBytes(initialGzipBytes)} gzip; ` +
      `${output.files.length} files; ${peerGraph.staticallyReachableModuleCount} eager modules; ` +
      `${peerGraph.eagerPeers.length} eager/${peerGraph.lazyPeers.length} lazy/` +
      `${peerGraph.bundledPeers.length} bundled optional peers)`,
  );
}


export async function verifyPackedBundles({
  coreFixture, optionalFixture, maplibreV5Fixture, optionalPeers, run, binName,
}) {
  const context = { run, viteBin: binName('vite'), optionalPeers };
  for (const [entry, config] of Object.entries(bundleEntries)) {
    const fixtureDir = config.fixture === 'core' ? coreFixture : optionalFixture;
    await runBundle(context, fixtureDir, entry, config);
  }
  await runBundle(context, optionalFixture, 'compactFlagBulk', { fixture: 'optional' });
  await runBundle(context, maplibreV5Fixture, 'map', bundleEntries.map, 5);
  await runBundle(context, optionalFixture, 'migratedX', { fixture: 'optional' });
}
