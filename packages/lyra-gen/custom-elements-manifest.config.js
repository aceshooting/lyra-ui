import lyraUiConfig from '../lyra-ui/custom-elements-manifest.config.js';

/** Remove unexported analyzer-leaked local variable declarations (e.g. generator loop bindings). */
const pruneUnexportedVariables = {
  name: 'lr-prune-unexported-variables',
  packageLinkPhase({ customElementsManifest }) {
    for (const mod of customElementsManifest.modules ?? []) {
      const exported = new Set((mod.exports ?? []).map((entry) => entry.declaration?.name ?? entry.name));
      if (Array.isArray(mod.declarations)) {
        mod.declarations = mod.declarations.filter((decl) => decl.kind !== 'variable' || exported.has(decl.name));
      }
    }
  },
};

// Companion manifest: only the element modules, with the same `defineElement()` registration
// handling lyra-ui uses so the tag name resolves. The `LyraElement` superclass stays a reference
// into lyra-ui's own manifest.
export default {
  packagejson: false,
  globs: ['src/gen-view.class.ts', 'src/gen-view.ts', 'src/devtools.class.ts', 'src/devtools.ts'],
  exclude: ['**/*.test.ts', '**/*.styles.ts', '**/*.stories.ts'],
  outdir: '.',
  litelement: true,
  plugins: [
    ...lyraUiConfig.plugins.filter((plugin) => plugin.name === 'lr-define-element-registration'),
    pruneUnexportedVariables,
  ],
};
