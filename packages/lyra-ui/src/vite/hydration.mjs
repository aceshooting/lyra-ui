// Node-only build plugin that installs Lit's hydration support before Lit reads it. Published as
// `@aceshooting/lyra-ui/vite/hydration.js`; browser modules never import it, and Vite stays an
// application dependency: the plugin uses only the hook shapes it needs.
import { readFile } from 'node:fs/promises';
import { fileURLToPath } from 'node:url';

const SUPPORT = '@lit-labs/ssr-client/lit-element-hydrate-support.js';
// All that this entry does is import the support, so the plugin resolves it to the support itself.
const ENTRY = '@aceshooting/lyra-ui/hydration.js';
const SUPPORT_PACKAGE = /^.*[\\/]@lit-labs[\\/]ssr-client[\\/]/;
const LIT_ELEMENT = /[\\/]node_modules[\\/]lit-element[\\/](?:development[\\/])?lit-element\.js(?:\?|$)/;
/** The import paths that load `lit-element.js`; `lit/html.js` and the directives do not. */
const LIT_IMPORT = /^(?:lit(?:\/index\.js)?|lit-element(?:\/(?:index|lit-element)\.js)?)$/;
const PREFIX = '\0lyra-hydration/';

/**
 * `lit-element.js` reads the hydration support once, while it evaluates. The support never imports
 * `lit-element.js`, so an import added there makes every bundler evaluate it first, in any chunk.
 *
 * The support does read `lit-html` while it evaluates. A chunk rule that separates it from Lit
 * ("lit" and "vendor") would make the two chunks import each other and fail. Its modules therefore
 * get ids outside `node_modules`: such rules skip them, and the bundler keeps them with Lit.
 */
export function lyraHydrationPlugin() {
  // Private id -> file. The same id always means the same file, so builds can share it.
  const files = new Map();
  return {
    name: 'lyra-hydration',
    apply: 'build',
    enforce: 'pre',
    applyToEnvironment: (environment) => environment.config.consumer !== 'server' && !environment.config.build?.ssr,
    resolveId: {
      order: 'pre',
      async handler(source, importer, options) {
        if (options?.ssr) return null;
        // Applications do not have to install the support: it is a dependency of this package.
        const isSupport = source === SUPPORT || source === ENTRY;
        const from = isSupport ? fileURLToPath(import.meta.url) : files.get(importer);
        if (!from) return null;
        const found = await this.resolve(isSupport ? SUPPORT : source, from, { skipSelf: true });
        if (!found || found.external || !SUPPORT_PACKAGE.test(found.id)) return found;
        const id = PREFIX + found.id.replace(SUPPORT_PACKAGE, '').replaceAll('\\', '/');
        files.set(id, found.id);
        return id;
      },
    },
    load(id) {
      const file = files.get(id);
      return file ? readFile(file, 'utf8') : null;
    },
    transform(code, id, options) {
      if (options?.ssr || !LIT_ELEMENT.test(id)) return null;
      // Imports run first wherever they stand; at the end, the source map stays valid.
      return { code: `${code}\nimport '${SUPPORT}';\n`, map: null };
    },
    generateBundle(_options, bundle) {
      const chunks = Object.values(bundle).filter((output) => output.type === 'chunk');
      const having = (test) => chunks.filter((chunk) => chunk.moduleIds.some(test));
      const supports = having((id) => id.startsWith(PREFIX));
      const litChunks = having((id) => LIT_ELEMENT.test(id));
      if (!litChunks.length) {
        const external = chunks.some((chunk) => [...chunk.imports, ...chunk.dynamicImports].some((id) => LIT_IMPORT.test(id)));
        if (!supports.length && !external) return;
        this.warn(
          'Lit is not in this build (it is external), so its hydration support cannot be placed before it. Lit can then '
          + 'load first, and server-rendered components are rendered again instead of hydrated. Bundle Lit, or load '
          + 'hydration.js in its own <script type="module"> before the application.',
        );
        return;
      }
      for (const support of supports) {
        const reached = new Set([support.fileName]);
        for (const name of reached) for (const next of bundle[name]?.imports ?? []) reached.add(next);
        for (const lit of litChunks) {
          if (support === lit || !reached.has(lit.fileName)) continue;
          this.warn(
            `The chunks ${support.fileName} (Lit's hydration support) and ${lit.fileName} (Lit) import each other, so `
            + 'the page can fail to start or skip hydration. Let your chunk options put modules whose id starts with '
            + '"\\0lyra-hydration/" in the chunk of lit-element, or leave them out.',
          );
        }
      }
    },
  };
}
