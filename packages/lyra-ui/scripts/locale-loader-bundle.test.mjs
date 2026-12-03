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
