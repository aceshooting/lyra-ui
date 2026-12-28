import { chmod, cp, mkdir, readFile, rm, writeFile } from 'node:fs/promises';
import { execFile, spawn } from 'node:child_process';
import { promisify } from 'node:util';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { compactBuildCss } from './compact-build-css.mjs';
import { consolidateBuildDeclarations } from './consolidate-build-declarations.mjs';
import { compactBuildDeclarations } from './compact-build-declarations.mjs';
import { pruneUnreachableBuildDeclarations } from './prune-build-declarations.mjs';
import { stripTestOnlyBuildExports } from './strip-test-only-build-exports.mjs';
import { compactBuildJavaScript, pruneEmptyBuildJavaScript } from './compact-build-js.mjs';
import { checkLocalizationSlices, checkTranslationSlices } from './check-localization-slices.mjs';
import { MIGRATION_CONTRACT_FILE, encodeMigrationContract } from './packed-migration-contract.mjs';
import { buildMigrationRuntime } from './build-migration-runtime.mjs';
import {
  assertNormalizedMixinCount,
  normalizeMixinDeclarations,
} from './normalize-mixin-declarations.mjs';
import { stripCssComments } from './strip-css-comments.mjs';
import { generateThemeBootstrapAsset } from './generate-theme-bootstrap.mjs';
import { retargetLocaleLoaders } from './translations-companion.mjs';
import { generateShikiWasm } from './generate-shiki-wasm.mjs';
import { guardBuildPeerImports, optionalPeerNames } from './guard-optional-peer-imports.mjs';

const packageDir = dirname(dirname(fileURLToPath(import.meta.url)));
const tsc = join(
  packageDir,
  'node_modules',
  '.bin',
  process.platform === 'win32' ? 'tsc.cmd' : 'tsc',
);

// Reads only committed sources, so it runs in its own process alongside tsc and compaction.
const migrationContract = promisify(execFile)(process.execPath,
  [join(packageDir, 'scripts', 'migration-contract-projection.mjs')],
  { cwd: packageDir, maxBuffer: 64 * 1024 * 1024 }).then(({ stdout }) => stdout);
migrationContract.catch(() => {}); // reported where it is awaited

await rm(join(packageDir, 'dist'), { recursive: true, force: true });

await new Promise((resolve, reject) => {
  // tsconfig.build.json, not tsconfig.json: the published tree ships `dist` only,
  // so the emit config turns source maps off (see that file's comment).
  const child = spawn(tsc, ['-p', join(packageDir, 'tsconfig.build.json')], {
    cwd: packageDir,
    stdio: 'inherit',
    shell: process.platform === 'win32',
  });
  child.once('error', reject);
  child.once('exit', (code, signal) => {
    if (code === 0) resolve();
    else reject(new Error(`tsc failed${signal ? ` (${signal})` : ` with exit code ${code}`}`));
  });
});

const testOnlyExports = stripTestOnlyBuildExports(packageDir);
console.log(`Test-only build exports stripped: ${testOnlyExports.exports} symbols across ${testOnlyExports.files} emitted files.`);

const packageJson = JSON.parse(await readFile(join(packageDir, 'package.json'), 'utf8'));

// Declaration post-processing only reads/writes `.d.ts` files, completely disjoint from the
// JS/CSS/WASM asset and compaction pipeline, so both pipelines run concurrently.
const declarationPipeline = (async () => {
  const normalizedMixins = await normalizeMixinDeclarations(join(packageDir, 'dist'));
  assertNormalizedMixinCount(normalizedMixins, 21);
  console.log(
    `Published mixin declarations normalized: ${normalizedMixins.replacements} base declaration(s) ` +
      `across ${normalizedMixins.filesChanged} file(s).`,
  );

  const compactedDeclarations = await compactBuildDeclarations(join(packageDir, 'dist'));
  console.log(
    `Published declarations compacted: ${compactedDeclarations.beforeBytes.toLocaleString('en')} -> ` +
      `${compactedDeclarations.afterBytes.toLocaleString('en')} bytes across ` +
      `${compactedDeclarations.files} modules.`,
  );

  const consolidatedDeclarations = consolidateBuildDeclarations(packageDir);
  console.log(`Published declaration entries consolidated: ${consolidatedDeclarations.removed} redundant files removed.`);

  // The Vite plugins' hand-written declarations are published types roots, so they land before pruning.
  await mkdir(join(packageDir, 'dist', 'vite'), { recursive: true });
  for (const name of ['hydration.d.ts', 'theme-bootstrap.d.ts']) {
    await cp(join(packageDir, 'src', 'vite', name), join(packageDir, 'dist', 'vite', name));
  }

  const prunedDeclarations = pruneUnreachableBuildDeclarations(packageDir);
  console.log(`Published unreachable declaration modules removed: ${prunedDeclarations.removedPaths.length}.`);
})();

const runtimePipeline = (async () => {
  const stylesDir = join(packageDir, 'dist', 'styles');
  const [, , , compacted] = await Promise.all([
    Promise.all(
      ['theme.css', 'theme-core.css', 'density.css', 'accents.css', 'accent-roles.css', 'preferences.css', 'looks', 'surfaces'].map(
        (asset) => cp(join(packageDir, 'src', asset), join(packageDir, 'dist', asset), { recursive: true }),
      ),
    ),
    mkdir(stylesDir, { recursive: true }).then(() =>
      Promise.all(
        ['design-tokens.css', 'native.css', 'palette.css', 'reservations.css', 'tokens-root.css', 'utilities.css'].map((name) =>
          cp(join(packageDir, 'src', 'styles', name), join(stylesDir, name)),
        ),
      ),
    ),
    generateShikiWasm(packageDir),
    compactBuildJavaScript(join(packageDir, 'dist')),
  ]);
  console.log(
    `Published JavaScript compacted: ${compacted.beforeBytes.toLocaleString('en')} -> ` +
      `${compacted.afterBytes.toLocaleString('en')} bytes across ${compacted.files} modules.`,
  );

  // esbuild's minifier treats a template literal's body as opaque -- it must, since the tag can read
  // `raw` -- so the CSS comments in every `css` tagged template survive compaction and ship. They
  // were 28% of emitted style bytes. Source keeps them; only the published copy loses them.
  const strippedCss = await stripCssComments(join(packageDir, 'dist'));
  console.log(
    `Published CSS comments stripped: ${strippedCss.removedBytes.toLocaleString('en')} bytes from ` +
      `${strippedCss.filesChanged} of ${strippedCss.files} modules.`,
  );

  const compactedCss = await compactBuildCss(join(packageDir, 'dist'));
  console.log(
    `Published CSS compacted: ${compactedCss.removedBytes.toLocaleString('en')} bytes from ` +
      `${compactedCss.templates.toLocaleString('en')} templates and ` +
      `${compactedCss.stylesheets.toLocaleString('en')} stylesheets.`,
  );

  // The public migration executable is deliberately assembled from only its runtime module closure
  // and a compact, prevalidated migration projection. Publishing scripts/ wholesale would expose
  // contributor-only maintenance helpers, while publishing the 4+ MiB public-surface inventory
  // would violate the package budget for data the CLI never reads. The projection embeds the
  // authored Lyra rename ledger, validated against that inventory, for the `--origin=lyra-v*`
  // rename profiles.
  const migrationCliDir = join(packageDir, 'dist', 'cli');
  buildMigrationRuntime(join(packageDir, 'scripts'), migrationCliDir);
  await writeFile(join(migrationCliDir, MIGRATION_CONTRACT_FILE), encodeMigrationContract(await migrationContract));
  await chmod(join(migrationCliDir, 'migrate-wa.mjs'), 0o755);
  await chmod(join(migrationCliDir, 'lyra-ui.mjs'), 0o755);
})();

await Promise.all([declarationPipeline, runtimePipeline]);

// Must run after declaration pruning finishes: `foldStaticStyles` intentionally skips any
// `.styles.js` whose `.styles.d.ts` sibling still exists on disk, so running it concurrently with
// `pruneUnreachableBuildDeclarations` would race on slower machines.
const prunedRuntime = await pruneEmptyBuildJavaScript(join(packageDir, 'dist'), packageJson, { foldStaticStyles: true });
console.log(`Published private runtime modules consolidated or removed: ${prunedRuntime.removedPaths.length}.`);

await checkLocalizationSlices(packageDir);
console.log('Unbundled localization slice imports and public fallback catalog verified.');

await checkTranslationSlices(packageDir);
console.log('Per-family translation catalog slices and unchanged aggregate imports verified.');

// The real catalogs publish from @aceshooting/lyra-translations (assembled from dist/translations,
// which package.json#files excludes), so the shipped lazy loaders must import them from there.
const localeLoadersFile = join(packageDir, 'dist', 'internal', 'locale-loaders.generated.js');
const localeLoaders = retargetLocaleLoaders(await readFile(localeLoadersFile, 'utf8'));
if (localeLoaders.includes('../translations/')) throw new Error('locale loaders still import catalogs relative to lyra-ui.');
await writeFile(localeLoadersFile, localeLoaders);
console.log('Locale loaders retargeted at @aceshooting/lyra-translations.');

// Last of the JavaScript rewrites: compaction would fold the guard away, and the retargeted locale
// loaders only become peer imports just above.
const guardedPeers = await guardBuildPeerImports(join(packageDir, 'dist'), optionalPeerNames(packageJson));
console.log(`Optional peer imports guarded: ${guardedPeers.imports} across ${guardedPeers.files} modules.`);

// Must run after both pipelines settle: the classic bootstrap's published bytes are copied verbatim
// from the final emitted `dist/theme/theme.js`, and its side-effect-only `.d.ts` stubs must land
// after declaration compaction and pruning so the two never race.
const themeBootstrap = await generateThemeBootstrapAsset(packageDir);
console.log(`Theme bootstrap asset published: ${themeBootstrap.length.toLocaleString('en')} bytes.`);

// The Node-only Vite plugins are authored JavaScript; copied after every JavaScript rewrite so
// their source ships as written, outside the browser module graph.
await Promise.all([
  cp(join(packageDir, 'src', 'vite', 'hydration.mjs'), join(packageDir, 'dist', 'vite', 'hydration.js')),
  cp(join(packageDir, 'src', 'vite', 'theme-bootstrap.mjs'), join(packageDir, 'dist', 'vite', 'theme-bootstrap.js')),
  cp(join(packageDir, 'src', 'theme', 'optional-look-bootstrap.mjs'), join(packageDir, 'dist', 'theme', 'optional-look-bootstrap.mjs')),
  // A bare import of the classic script is its only use, so its declaration has no exports.
  writeFile(join(packageDir, 'dist', 'theme', 'optional-look-bootstrap.d.mts'), 'export {};\n'),
]);
