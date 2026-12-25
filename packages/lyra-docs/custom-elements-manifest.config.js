import lyraUiConfig from '../lyra-ui/custom-elements-manifest.config.js';

// Companion manifest: only the element modules, with the same `defineElement()` registration
// handling lyra-ui uses so the tag name resolves. The `LyraElement` superclass stays a reference
// into lyra-ui's own manifest.
export default {
  packagejson: false,
  globs: ['src/docx/docx-editor.class.ts', 'src/docx/editor.ts', 'src/xlsx/xlsx-editor.class.ts', 'src/xlsx/editor.ts'],
  exclude: ['**/*.test.ts', '**/*.styles.ts', '**/*.stories.ts'],
  outdir: '.',
  litelement: true,
  plugins: [
    ...lyraUiConfig.plugins.filter((plugin) => plugin.name === 'lr-define-element-registration'),
    {
      name: 'lr-prune-unexported-variables',
      packageLinkPhase({ customElementsManifest }) {
        for (const module of customElementsManifest.modules ?? []) {
          const exported = new Set((module.exports ?? []).map((entry) => entry.declaration?.name ?? entry.name));
          if (Array.isArray(module.declarations)) {
            module.declarations = module.declarations.filter(
              (declaration) => declaration.kind !== 'variable' || exported.has(declaration.name),
            );
          }
        }
      },
    },
  ],
};
