import { existsSync, readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';

// Companions whose public `<name>/<route>.js` subpaths map one-to-one onto `src/<route>.ts`.
const SOURCE_COMPANIONS = ['lyra-gen', 'lyra-live'];

/** Keep companion imports on the same source modules as component stories, without dist. */
export function sourcePackageExportsPlugin() {
  const packageRoot = new URL('../packages/lyra-ui/', import.meta.url);
  const { exports: packageExports } = JSON.parse(readFileSync(new URL('package.json', packageRoot), 'utf8'));
  const sourceModules = new Map();
  for (const [route, entry] of Object.entries(packageExports)) {
    if (route.includes('*')) continue;
    const target = typeof entry === 'string' ? entry : entry?.default;
    if (typeof target !== 'string' || !target.startsWith('./dist/') || !target.endsWith('.js')) continue;
    const source = new URL(target.replace('./dist/', './src/').replace(/\.js$/, '.ts'), packageRoot);
    if (existsSync(source)) {
      const specifier = `@aceshooting/lyra-ui${route === '.' ? '' : route.slice(1)}`;
      sourceModules.set(specifier, fileURLToPath(source));
    }
  }
  return {
    name: 'lyra-source-package-exports',
    enforce: 'pre',
    resolveId(source) {
      for (const directory of SOURCE_COMPANIONS) {
        const name = `@aceshooting/${directory}`;
        if (source === name) return fileURLToPath(new URL(`../packages/${directory}/src/index.ts`, import.meta.url));
        if (!source.startsWith(`${name}/`) || !source.endsWith('.js')) continue;
        const route = source.slice(name.length + 1, -3);
        if (route.split('/').some(part => !part || part === '.' || part === '..') || /\.(?:test|stories)$/.test(route)) return;
        const target = new URL(`../packages/${directory}/src/${route}.ts`, import.meta.url);
        return existsSync(target) ? fileURLToPath(target) : undefined;
      }
      return sourceModules.get(source);
    },
  };
}
