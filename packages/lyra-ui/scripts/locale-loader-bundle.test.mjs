import assert from 'node:assert/strict';
import { createRequire } from 'node:module';
import path from 'node:path';
import test from 'node:test';
import { fileURLToPath } from 'node:url';

const packageDir = fileURLToPath(new URL('../', import.meta.url));
const require = createRequire(new URL('../package.json', import.meta.url));
const esbuild = createRequire(require.resolve('@web/dev-server-esbuild'))('esbuild');

test('the catalogue-free factory emits only the offered dynamic chunks', async () => {
  const result = await esbuild.build({
    stdin: {
      resolveDir: packageDir,
      sourcefile: 'locale-loader-consumer.js',
      contents: `
        import { createLocaleLoader } from '@aceshooting/lyra-ui/localization.js';
        export const load = createLocaleLoader({
          fr: () => import('@aceshooting/lyra-translations/fr.js'),
          'pt-BR': () => import('@aceshooting/lyra-translations/pt-BR.js'),
        }, { aliases: { pt: 'pt-BR' } });
      `,
    },
    platform: 'browser',
    bundle: true,
    format: 'esm',
    splitting: true,
    plugins: [{
      name: 'catalog-fixtures',
      setup(build) {
        build.onResolve({ filter: /^@aceshooting\/lyra-translations\// }, args => ({
          path: args.path, namespace: 'catalog-fixture',
        }));
        build.onLoad({ filter: /.*/, namespace: 'catalog-fixture' }, args => ({
          contents: `globalThis.loadedFixtureCatalog = ${JSON.stringify(args.path)};`,
        }));
      },
    }],
    outdir: path.join(packageDir, 'locale-loader-bundle'),
    write: false,
    metafile: true,
  });
  const emitted = Object.values(result.metafile.outputs);
  const entry = emitted.find(item => item.entryPoint === 'locale-loader-consumer.js');
  assert.deepEqual(entry.exports, ['load']);
  assert.equal(entry.imports.filter(({ kind }) => kind === 'dynamic-import').length, 2);
  assert.deepEqual(emitted.flatMap(item => Object.keys(item.inputs))
    .filter(input => input.startsWith('catalog-fixture:')).sort(), [
    'catalog-fixture:@aceshooting/lyra-translations/fr.js',
    'catalog-fixture:@aceshooting/lyra-translations/pt-BR.js',
  ]);
});

/** Bundles `contents` against the built package, minified, and reports the modules that put code
 *  into the output and its size. The metafile's top-level `inputs` also lists every module esbuild
 *  parsed and then dropped, so only the output's own inputs with bytes count. */
async function bundled(contents) {
  const result = await esbuild.build({
    stdin: { resolveDir: packageDir, sourcefile: 'entry-consumer.js', contents },
    platform: 'browser',
    bundle: true,
    format: 'esm',
    minify: true,
    write: false,
    metafile: true,
    logLevel: 'silent',
  });
  return {
    inputs: Object.values(result.metafile.outputs)
      .flatMap((output) => Object.entries(output.inputs))
      .filter(([, input]) => input.bytesInOutput > 0)
      .map(([name]) => name.split(path.sep).join('/')),
    bytes: result.outputFiles.reduce((total, file) => total + file.contents.length, 0),
  };
}

test('the runtime localization functions leave the English default table behind', async () => {
  const { inputs, bytes } = await bundled(
    "export { setLyraLocale, registerLyraLocale, localizedGemstoneName } from '@aceshooting/lyra-ui/localization.js';",
  );
  assert.deepEqual(inputs.filter((input) => input.endsWith('dist/internal/localization.js')), [],
    'the full English defaults module must not be bundled');
  // The runtime itself is about 8 KB; the English defaults it must leave out are about 93 KB.
  assert.ok(bytes < 16 * 1024, `${bytes} bytes minified`);
});

test('pure helpers from the root and the a11y utilities pull in no Lit runtime', async () => {
  for (const contents of [
    "export { nextId } from '@aceshooting/lyra-ui/utilities/a11y.js';",
    "export { DEFAULT_GEMSTONE, GEMSTONE_KEYS, GEMSTONES } from '@aceshooting/lyra-ui';",
  ]) {
    const { inputs, bytes } = await bundled(contents);
    assert.deepEqual(inputs.filter((input) => /node_modules\/(?:\.pnpm\/[^/]+\/node_modules\/)?(?:lit|@lit|lit-html|lit-element)\//u.test(input)), [], contents);
    assert.ok(bytes < 1024, `${contents}: ${bytes} bytes minified`);
  }
});
