import { readFile, writeFile } from 'node:fs/promises';
import { join } from 'node:path';

const granularBundleBudgets = JSON.parse(
  await readFile(new URL('../packages/lyra-ui/scripts/bundle-budgets.json', import.meta.url), 'utf8'),
);
if (
  typeof granularBundleBudgets !== 'object' ||
  granularBundleBudgets === null ||
  Array.isArray(granularBundleBudgets)
) {
  throw new TypeError('The granular bundle-budget authority must be a JSON object.');
}
const BUTTON_GRANULAR_ENTRY = 'dist/components/lr-button.js';
const buttonGranularBudgetKilobytes = granularBundleBudgets[BUTTON_GRANULAR_ENTRY];
const buttonGranularBudgetBytes = buttonGranularBudgetKilobytes * 1024;
if (typeof buttonGranularBudgetKilobytes !== 'number' || !Number.isSafeInteger(buttonGranularBudgetBytes) || buttonGranularBudgetBytes <= 0) {
  throw new TypeError(
    `The granular bundle-budget authority must define ${BUTTON_GRANULAR_ENTRY} as a KiB ceiling resolving to a positive safe integer byte count.`,
  );
}

// The 103 files emitted for all.js measured 8,909,407 bytes. Round up to the next
// 64-byte boundary. Only the opt-in Oniguruma graph gets a separate WASM allowance.
const coreRawBudget = {
  reviewedCoreMeasurementBytes: 8_909_407,
  reviewedRequiredShikiAssetBytes: 466_610,
  selectedRegressionHeadroomBytes: 33,
};

export const bundleEntries = {
  core: {
    fixture: 'core',
    // Measures the entire non-optional registration graph from `all.js`; the bare package root
    // has its separate tree-shaking canary below. The reviewed raw sum includes every emitted file.
    maxRawBytes:
      coreRawBudget.reviewedCoreMeasurementBytes +
      coreRawBudget.selectedRegressionHeadroomBytes,
    maxNonAssetRawBytes:
      coreRawBudget.reviewedCoreMeasurementBytes +
      coreRawBudget.selectedRegressionHeadroomBytes,
    forbidShikiWasm: true,
  },
  // The registration-free package root should disappear under tree shaking.
  // runBundle also rejects surviving custom element definitions.
  rootBarrel: {
    fixture: 'core',
    maxRawBytes: 8_192,
  },
  // A single-button import catches unexpected eager dependencies. Apply the same
  // gzip ceiling as the granular bundle check so the two gates cannot drift.
  button: {
    fixture: 'core',
    maxGzipBytes: buttonGranularBudgetBytes,
  },
  // Production retention canary for the opt-in form-label bridge. This entry is deliberately a
  // non-overlay form control: its graph must retain the label installer without inheriting modal
  // stack, inerting, focus-trap, rendered-state, or scroll-lock infrastructure.
  formControlLabel: {
    fixture: 'core',
  },
  // Splitting-aware packed canaries: the component shell stays in the initial graph while the
  // shared Floating UI runtime remains a real first-open chunk. Both graphs must use the lean
  // nonmodal stack adapter and never retain modal inerting/scroll-lock machinery.
  anchoredPopover: {
    fixture: 'core',
  },
  anchoredCombobox: {
    fixture: 'core',
  },
  // A performance-sensitive shell can render a native disclosure before JavaScript and import the
  // richer enhancer only on first interaction. These canaries prove that adoption shape adds zero
  // Lyra modules to the initial graph; the reviewed 3.7 KiB shell ceiling remains available in full.
  firstInteractionPopover: {
    fixture: 'core',
    maxInitialGzipBytes: 3_700,
    includeStaticFallback: true,
  },
  firstInteractionCombobox: {
    fixture: 'core',
    maxInitialGzipBytes: 3_700,
    includeStaticFallback: true,
  },
  // Retention canaries rather than size budgets: these entries are imported only for side effects,
  // so the assertions in runBundle prove a production tree-shaker kept the shipped CSS asset and
  // locale registration module from the packed tarball.
  theme: {
    fixture: 'core',
  },
  // The opt-in look preset is a bare CSS import as well, and only meaningful alongside theme.css.
  // Imported preset-first, so the canary also proves the preset's own layer survives bundling.
  shadcnTheme: {
    fixture: 'core',
  },
  nativeStyles: {
    fixture: 'core',
  },
  reservationStyles: {
    fixture: 'core',
  },
  utilitiesStyles: {
    fixture: 'core',
  },
  locale: {
    fixture: 'core',
  },
  // A bare import of the manual loader is removable, while the dedicated CDN entry is retained
  // for its documented auto-start side effect. These canaries exercise the packed sideEffects
  // metadata with the same production tree-shaker consumers use.
  autoloaderTreeShaken: {
    fixture: 'core',
    forbidShikiWasm: true,
  },
  autoloaderCdn: {
    fixture: 'core',
  },
  ssrHydration: {
    fixture: 'core',
  },
  flag: {
    fixture: 'optional',
    maxRawBytes: 30_000,
  },
  codeBlock: {
    fixture: 'core',
    maxRawBytes: 600_000,
    forbidShikiWasm: true,
  },
  shikiOniguruma: {
    fixture: 'optional',
    maxRawBytes: 600_000 + coreRawBudget.reviewedRequiredShikiAssetBytes,
    maxNonAssetRawBytes: 600_000,
    requiredShikiWasmBytes: coreRawBudget.reviewedRequiredShikiAssetBytes,
  },
  chart: {
    fixture: 'optional',
    maxRawBytes: 1_000_000,
  },
  map: {
    fixture: 'optional',
    // The full MapLibre v6 graph measured 2,859,198 bytes across 33 files.
    maxRawBytes: 2_859_200,
  },
  graph: {
    fixture: 'optional',
    // The full graph, including lazy pagination, preset 2D layout, spatial pick grid, on-demand 2D, SVG and 3D runtimes, and graph-gl2 adapter, measured 675,906 bytes across 35 files.
    maxRawBytes: 675_968,
  },
};

export async function writeBundleEntries(fixtureDir, optionalPeers, maplibreVersion) {
  await writeFile(
    join(fixtureDir, 'vite.config.mjs'),
    `import { defineConfig } from 'vite';
import { writeFileSync } from 'node:fs';
import { resolve } from 'node:path';

const optionalPeers = ${JSON.stringify(optionalPeers)};
const noOptionalPeers = process.env.LYRA_NO_OPTIONAL_PEERS === '1';
const entry = process.env.LYRA_BUNDLE_ENTRY;
const hasStaticFallback = entry.startsWith('firstInteraction');
const mapPlugins = entry === 'migratedX'
  ? [(await import('@aceshooting/lyra-map/vite')).lyraMapWorkerPlugin()]
  : [];

export default defineConfig({
  plugins: [
    ...mapPlugins,
    {
      // Write diagnostics beside (not inside) the measured output. Module edges distinguish an
      // allowed lazy peer import from an eager one; emitted chunk modules independently catch a
      // peer that bypassed externalization and was physically bundled.
      name: 'packed-consumer-graph',
      writeBundle(_options, bundle) {
        const chunks = Object.values(bundle)
          .filter((output) => output.type === 'chunk')
          .map((chunk) => ({
            fileName: chunk.fileName,
            isEntry: chunk.isEntry,
            imports: chunk.imports,
            dynamicImports: chunk.dynamicImports,
            modules: Object.keys(chunk.modules),
          }));
        const modules = [...this.getModuleIds()].map((id) => {
          const info = this.getModuleInfo(id);
          return {
            id,
            isEntry: info?.isEntry === true,
            importedIds: info?.importedIds ?? [],
            dynamicallyImportedIds: info?.dynamicallyImportedIds ?? [],
          };
        });
        writeFileSync(
          resolve(process.cwd(), \`.packed-consumer-\${entry}-graph.json\`),
          JSON.stringify({ chunks, modules }),
        );
      },
    },
  ],
  build: {
    outDir: resolve(process.cwd(), 'bundle', entry),
    emptyOutDir: true,
    rollupOptions: {
      input: resolve(process.cwd(), 'src', \`bundle-\${entry}.\${hasStaticFallback ? 'html' : 'ts'}\`),
      external: entry === 'map'
        ? ['@aceshooting/lyra-map']
        : noOptionalPeers
        ? (id) =>
            // The locale entry measures the catalogs themselves, so they bundle into one registry.
            !(entry === 'locale' && id.startsWith('@aceshooting/lyra-translations')) &&
            optionalPeers.some((peer) => id === peer || id.startsWith(\`\${peer}/\`))
        : [],
      output: {
        entryFileNames: 'index.js',
        chunkFileNames: 'chunks/[name]-[hash].js',
        assetFileNames: 'assets/[name]-[hash][extname]',
      },
    },
  },
});
`,
  );

  const bundleSources = {
    core: `import '@aceshooting/lyra-ui/all.js';\nexport const loaded = true;\n`,
    rootBarrel: `import '@aceshooting/lyra-ui';\nexport const loaded = true;\n`,
    button: `import '@aceshooting/lyra-ui/components/lr-button.js';\nexport const loaded = true;\n`,
    formControlLabel: `import '@aceshooting/lyra-ui/components/lr-input.js';\nexport const loaded = true;\n`,
    anchoredPopover: `import '@aceshooting/lyra-ui/components/lr-popover.js';\nexport const loaded = true;\n`,
    anchoredCombobox: `import '@aceshooting/lyra-ui/components/lr-combobox.js';\nexport const loaded = true;\n`,
    theme: `import '@aceshooting/lyra-ui/theme.css';\nexport const loaded = true;\n`,
    shadcnTheme: `import '@aceshooting/lyra-ui/looks/shadcn.css';\nimport '@aceshooting/lyra-ui/theme.css';\nexport const loaded = true;\n`,
    nativeStyles: `import '@aceshooting/lyra-ui/native.css';\nexport const loaded = true;\n`,
    utilitiesStyles: `import '@aceshooting/lyra-ui/utilities.css';\nexport const loaded = true;\n`,
    reservationStyles: `import '@aceshooting/lyra-ui/reservations.css';\nexport const loaded = true;\n`,
    locale: `import '@aceshooting/lyra-translations/fa.js';
import '@aceshooting/lyra-translations/fr.js';
import '@aceshooting/lyra-translations/he.js';
import { getRegisteredLyraLocales } from '@aceshooting/lyra-ui/localization.js';
const registered = getRegisteredLyraLocales();
for (const locale of ['fa', 'fr', 'he']) {
  if (!registered.includes(locale)) {
    throw new Error(\`the packed \${locale} locale side effect was tree-shaken\`);
  }
}
export const loaded = true;
`,
    autoloaderTreeShaken: `import '@aceshooting/lyra-ui/autoloader.js';
export const loaded = true;
`,
    autoloaderCdn: `import '@aceshooting/lyra-ui/autoloader-cdn.js';
export const loaded = true;
`,
    ssrHydration: `import '@aceshooting/lyra-ui/hydration.js';
export const loaded = true;
`,
    compactFlagBulk: `import '@aceshooting/lyra-ui/components/media/flag/flag-peer-bulk-compact.js';\nexport const loaded = true;\n`,
    flag: `import flagUrl from '@aceshooting/lyra-flags/flags/fr.svg';\nexport { flagUrl };\n`,
    codeBlock: `import '@aceshooting/lyra-ui/components/lr-code-block.js';\nexport const loaded = true;\n`,
    shikiOniguruma: `import { createShikiOnigurumaEngine } from '@aceshooting/lyra-ui/components/conversation/code-block/shiki-oniguruma.js';\nglobalThis.packedShikiEngine = createShikiOnigurumaEngine;\n`,
    chart: `import '@aceshooting/lyra-ui/components/lr-chart.js';\nexport const loaded = true;\n`,
    map: maplibreVersion.startsWith('^5')
      ? `import '@aceshooting/lyra-ui/components/lr-map.js';
import 'maplibre-gl/dist/maplibre-gl.css';
const map = document.createElement('lr-map');
map.engine = 'maplibre';
export { map };
export const loaded = true;
`
      : `import '@aceshooting/lyra-ui/components/lr-map.js';
import { setWorkerUrl } from 'maplibre-gl';
import workerUrl from 'maplibre-gl/dist/maplibre-gl-worker.mjs?worker&url';
setWorkerUrl(workerUrl);
const map = document.createElement('lr-map');
map.engine = 'maplibre';
export { map };
export const loaded = true;
`,
    graph: `import '@aceshooting/lyra-ui/components/lr-graph.js';\nexport const loaded = true;\n`,
  };
  await Promise.all(
    Object.entries(bundleSources).map(([name, source]) => writeFile(join(fixtureDir, 'src', `bundle-${name}.ts`), source)),
  );
  const firstInteractionSources = {
    firstInteractionPopover: `<!doctype html>
<meta charset="utf-8">
<details id="fallback-popover">
  <summary>Account</summary>
  <nav aria-label="Account"><a href="/profile">Profile</a></nav>
</details>
<lr-popover id="enhanced-popover" popup-role="none" hidden>
  <button slot="trigger" type="button">Account</button>
  <nav aria-label="Account"><a href="/profile">Profile</a></nav>
</lr-popover>
<script type="module">
  const fallback = document.querySelector('#fallback-popover');
  const enhanced = document.querySelector('#enhanced-popover');
  let registration;
  fallback.addEventListener('toggle', async () => {
    if (!fallback.open || !enhanced.hidden) return;
    registration ??= import('@aceshooting/lyra-ui/components/lr-popover.js')
      .catch((error) => { registration = undefined; throw error; });
    await registration;
    await customElements.whenDefined('lr-popover');
    fallback.hidden = true;
    enhanced.hidden = false;
    await enhanced.show();
  });
</script>
`,
    firstInteractionCombobox: `<!doctype html>
<meta charset="utf-8">
<div id="fallback-combobox">
  <label for="fallback-country">Country</label>
  <input id="fallback-country" name="country" list="country-options">
  <datalist id="country-options"><option value="France"></option></datalist>
</div>
<lr-combobox id="enhanced-combobox" name="country" label="Country" hidden>
  <lr-option value="France">France</lr-option>
</lr-combobox>
<script type="module">
  const fallback = document.querySelector('#fallback-combobox');
  const input = document.querySelector('#fallback-country');
  const enhanced = document.querySelector('#enhanced-combobox');
  let registration;
  input.addEventListener('focus', async () => {
    if (!enhanced.hidden) return;
    registration ??= import('@aceshooting/lyra-ui/components/lr-combobox.js')
      .catch((error) => { registration = undefined; throw error; });
    await registration;
    await customElements.whenDefined('lr-combobox');
    enhanced.value = input.value;
    fallback.hidden = true;
    enhanced.hidden = false;
    enhanced.focus();
  });
</script>
`,
  };
  await Promise.all(
    Object.entries(firstInteractionSources).map(([name, source]) =>
      writeFile(join(fixtureDir, 'src', `bundle-${name}.html`), source),
    ),
  );
}
