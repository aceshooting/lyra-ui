// The package's `exports`, derived from lyra-ui's locales.json. Naming every locale keeps a misspelled
// or unshipped import an error in TypeScript and Node instead of only when it is bundled or loaded.
// `node scripts/package-exports.mjs` rewrites the committed manifest after a locale is added.
import { readFileSync, writeFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { isMainModule } from '../../lyra-ui/scripts/is-main-module.mjs';

const SCOPE = '@aceshooting/lyra-translations/';
const packageDir = dirname(dirname(fileURLToPath(import.meta.url)));

/**
 * The catalogs this package ships, each with its family slices; pseudo-locales stay in lyra-ui. A
 * catalog is named by its import path, which differs from the locale tag for `fil` (`tl.js`) and
 * `lah` (`pnb.js`).
 */
export function shippedLocales({ locales }) {
  return locales.filter(({ aggregateImport }) => aggregateImport?.startsWith(SCOPE))
    .map(({ aggregateImport, familyImports }) => ({
      name: aggregateImport.slice(SCOPE.length, -'.js'.length), families: Object.keys(familyImports).sort(),
    }));
}

/**
 * One entry per locale and one pattern for its slices. The pattern's declaration is shared per family,
 * so an unknown family resolves to nothing; a locale that ships only some families names each of them.
 */
export function translationExports(localeList) {
  const shipped = shippedLocales(localeList);
  const complete = new Set(shipped.flatMap(({ families }) => families)).size;
  const exports = {};
  for (const { name, families } of shipped) {
    exports[`./${name}.js`] = { types: './dist/side-effect-only.d.ts', default: `./dist/${name}.js` };
    for (const slice of families.length === complete ? ['*'] : families) {
      exports[`./${name}/${slice}.js`] = { types: `./dist/types/${slice}.d.ts`, default: `./dist/${name}/${slice}.js` };
    }
  }
  return { ...exports, './package.json': './package.json' };
}

if (isMainModule(import.meta.url)) {
  const file = join(packageDir, 'package.json');
  const manifest = JSON.parse(readFileSync(file, 'utf8'));
  manifest.exports = translationExports(JSON.parse(readFileSync(join(packageDir, '..', 'lyra-ui', 'locales.json'), 'utf8')));
  writeFileSync(file, `${JSON.stringify(manifest, null, 2)}\n`);
  console.log(`lyra-translations exports written: ${Object.keys(manifest.exports).length} entries.`);
}
