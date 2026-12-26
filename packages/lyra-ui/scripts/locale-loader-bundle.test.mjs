import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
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

/** Bundles bare imports only, as an application that wants their import-time effect writes them.
 *  What a dynamic import would load stays outside, so the text is the eager code alone. */
async function bareImport(...routes) {
  const result = await esbuild.build({
    stdin: {
      resolveDir: packageDir,
      sourcefile: 'bare-import-consumer.js',
      contents: routes.map((route) => `import '@aceshooting/lyra-ui/${route}';`).join('\n'),
    },
    platform: 'browser',
    bundle: true,
    format: 'esm',
    minify: true,
    write: false,
    metafile: true,
    logLevel: 'silent',
    plugins: [{
      name: 'lazy-chunks-stay-external',
      setup(build) {
        build.onResolve({ filter: /.*/ }, ({ kind, path: target }) => (kind === 'dynamic-import' ? { path: target, external: true } : undefined));
      },
    }],
  });
  const [output] = Object.values(result.metafile.outputs);
  return {
    text: result.outputFiles[0].text,
    kept: Object.entries(output.inputs).filter(([, input]) => input.bytesInOutput > 0).map(([name]) => name.split(path.sep).join('/')),
  };
}

const officeMimeTypes = {
  docx: ['application/vnd.openxmlformats-officedocument.wordprocessingml.document', 'application/msword'],
  pptx: ['application/vnd.openxmlformats-officedocument.presentationml.presentation', 'application/vnd.ms-powerpoint'],
};
const viewers = 'components/viewers';

test('the documented bare imports keep the Word and PowerPoint renderers of the document viewer', async () => {
  for (const [route, mimeTypes] of [
    [`${viewers}/docx-viewer/docx-viewer-register.js`, officeMimeTypes.docx],
    [`${viewers}/pptx-viewer/pptx-viewer-register.js`, officeMimeTypes.pptx],
    [`${viewers}/document-viewer/document-viewer-kinds.js`, Object.values(officeMimeTypes).flat()],
  ]) {
    const { text } = await bareImport(route);
    assert.deepEqual(mimeTypes.filter((mimeType) => !text.includes(mimeType)), [], route);
  }
});

test('a bare import of any exported register entry survives bundling', async () => {
  const { exports } = JSON.parse(readFileSync(path.join(packageDir, 'package.json'), 'utf8'));
  const routes = Object.keys(exports).filter((route) => route.endsWith('-register.js')).map((route) => route.slice('./'.length));
  assert.ok(routes.length >= 25, `${routes.length} register entries`);
  const { kept } = await bareImport(...routes);
  assert.deepEqual(routes.filter((route) => !kept.some((input) => input.endsWith(`dist/${route}`))), []);
});

test('the emoji data of every locale is bundled into chunks of its own', async () => {
  const result = await esbuild.build({
    stdin: {
      resolveDir: packageDir,
      sourcefile: 'emoji-consumer.js',
      contents: "import '@aceshooting/lyra-ui/components/lr-emoji-picker.js';",
    },
    platform: 'browser',
    bundle: true,
    format: 'esm',
    splitting: true,
    outdir: path.join(packageDir, 'emoji-bundle'),
    write: false,
    metafile: true,
    logLevel: 'silent',
  });
  const outputs = Object.values(result.metafile.outputs);
  const data = /emoji-picker-element-data\/[^/]+\/emojibase\/data\.json/u;
  // An import the bundler left alone keeps the bare package name, which no browser can resolve.
  assert.deepEqual(outputs.flatMap(output => output.imports).filter(item => item.external && data.test(item.path)).map(item => item.path), []);
  assert.deepEqual(result.outputFiles.filter(file => /import\(\s*["']emoji-picker-element-data/u.test(file.text)).map(file => path.basename(file.path)), []);
  const bundledLocales = new Set(outputs.flatMap(output => Object.keys(output.inputs)).filter(input => data.test(input)).map(input => input.match(data)[0]));
  assert.equal(bundledLocales.size, 7);
});
