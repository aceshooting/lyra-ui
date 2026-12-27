export default {
  workspaces: {
    '.': {
      entry: [
        '.storybook/{main,preview,manager,story-theme}.js',
        // The upgrade script invokes this peer synchronizer directly.
        'scripts/sync-docx-engine-peer.mjs',
        // The upgrade script also invokes the Playwright container-image synchronizer directly.
        'scripts/sync-playwright-images.mjs',
        // The upgrade script also prunes stale release-age exclusions directly.
        'scripts/prune-release-age-excludes.mjs',
        // The packed runtime consumer copies this driver into its fixture and spawns it with Node.
        'scripts/fixtures/runtime-singleton/driver.mjs',
        // TypeScript resolves this declaration as the authored contract for theme-contract.js.
        '.storybook/theme-contract.d.ts',
        '.storybook/**/*.mdx',
      ],
      project: ['scripts/**/*.mjs', '.storybook/**/*.{js,mdx,css}'],
      // The hosted regression helper invokes wtr in packages/lyra-ui, which declares it. The
      // workflow policy test runs the docs deploy's badge steps with the runner's preinstalled jq.
      // ci-local.mjs probes the host's fontconfig with fc-match, as CI's font step does.
      ignoreBinaries: ['wtr', 'jq', 'fc-match'],
      // storybook-browser.test.js serves this virtual module from its own Vite plugin.
      ignoreUnresolved: ['/@id/virtual:fixture-react'],
      ignoreDependencies: [
        // Spawned by name or referenced as string data in packed-consumer checks.
        'publint',
        '@arethetypeswrong/cli',
        // createRequire resolves these from the disposable consumer or the library workspace,
        // which declares Shiki; they are not imports from the repository-root installation.
        'shiki',
        // Loaded by identifier rather than a JavaScript import.
        'secretlint',
        // Storybook loads this renderer; keep it upgraded alongside its React runtime.
        'react-dom',
      ],
    },
    'packages/lyra-ui': {
      // Edge startup diagnostics probe the hosted runner's OS-installed channel executable.
      ignoreBinaries: ['microsoft-edge'],
      // The duplication checker spawns the pinned CLI from node_modules/.bin. The 3D companion is
      // an optional peer that components import lazily once their engines exist.
      ignoreDependencies: ['jscpd'],
      entry: [
        // Per-mode token records read as codegen inputs by scripts/generate-design-tokens.mjs
        // and scripts/generate-style-axes.mjs (not imported at component runtime).
        'src/internal/tokens.styles.ts!',
        'src/internal/tokens/palette.styles.ts!',
        'src/internal/tokens/specialist-tokens.styles.ts!',
        // Private generated look-input bridge consumed by Storybook's theme builder and
        // scripts/optional-looks.test.mjs (re-exports src/internal/portable-look-resolver.ts).
        'src/theme/look-inputs.ts!',
        'src/**/*.test.ts',
        'src/**/*.stories.ts',
        'type-tests/**/*.ts',
        // Spawned by installed-hydration.mjs as a worker from its absolute fixture path.
        'scripts/fixtures/packed-performance/ssr-worker.mjs',
        // Maintainer CLIs invoked from shell/docs rather than a package.json script.
        'scripts/llms-gap-report.mjs',
        'scripts/scaffold-translation.mjs',
        // The published `lyra-ui` bin: build copies it to dist/cli, and init-agents.test.mjs spawns it.
        'scripts/lyra-ui.mjs',
        'scripts/fixtures/migrate-wa/*.{svelte,vue}',
        '*.config.js',
      ],
      project: [
        'src/**/*.ts!',
        '!src/**/*.test.ts!',
        '!src/**/*.stories.ts!',
        '!src/**/fixtures/**/*.ts!',
        'scripts/**/*.mjs',
        'scripts/fixtures/migrate-wa/*.{svelte,vue}',
        'type-tests/**/*.ts',
        '*.config.js',
      ],
    },
    'packages/lyra-docs': {
      entry: ['src/index.ts!', 'src/docx/index.ts!', 'src/docx/editor.ts!', 'src/docx/docx-editor.class.ts!',
        'src/xlsx/index.ts!', 'src/xlsx/editor.ts!', 'src/xlsx/xlsx-editor.class.ts!', 'src/**/*.test.ts', 'type-tests/**/*.ts',
        // scripts/run-browser.mjs spawns the suites that package.json names as its arguments.
        'scripts/{browser-test,xlsx-browser}.mjs',
        // Vite builds this browser entry in scripts/engine-regressions.mjs.
        'scripts/engine-regression-fixtures/refresh-regressions.mjs'],
      project: ['src/**/*.ts!', '!src/**/*.test.ts!', '!src/**/*-fixtures.ts!', 'scripts/**/*.mjs', 'type-tests/**/*.ts', 'test/**/*.ts'],
      // Coverage reporter delegates to the shared root scripts/lib/coverage/v8-report.mjs module.
      ignoreDependencies: ['istanbul-lib-coverage', 'istanbul-lib-report', 'istanbul-reports', 'v8-to-istanbul'],
    },
    'packages/lyra-gen': {
      entry: [
        'src/index.ts!', 'src/gen-view.ts!', 'src/gen-view.class.ts!',
        'src/dashboard-binding.ts!', 'src/ssr.ts!', 'src/adapters/a2ui.ts!',
        'src/adapters/a2ui-candidate.ts!', 'src/replay.ts!', 'src/evaluation.ts!',
        'src/adapters/{json-patch,ag-ui}.ts!', 'src/{model-context,data-export,dashboard-copy,dashboard-plan,progressive,lines,prompts-lines,scripted-conversation,devtools,mock-data,telemetry,provider-tools,dashboard-input,dashboard-prompt,live-dashboard-catalog}.ts!',
        'src/**/*.test.ts', 'test/**/*.{ts,mjs}', 'scripts/*.test.mjs',
        // Published examples and maintainer qualification CLIs are explicit runnable entries.
        'examples/chat.ts!', 'examples/dashboard.ts!', 'examples/answer-blocks.ts!', 'examples/saved-dashboard/{app.js,host.mjs}!',
        'scripts/{check-catalog-consumer,compare-a2ui-reference,compare-a2ui-dom,openui-experiment,report-catalog-presets}.mjs',
        '*.config.mjs',
      ],
      project: ['src/**/*.ts!', '!src/**/*.test.ts!', 'scripts/**/*.mjs', 'bin/*.mjs', 'examples/**/*.{ts,js,mjs}', 'test/**/*.{ts,mjs}', '*.config.mjs'],
      // The DOM comparison bundles these aliases from pinned source.
      ignoreDependencies: ['@a2ui/web_core', '@a2ui/lit-basic', '@a2ui/lit-surface'],
    },
    'packages/lyra-live': {
      entry: [
        'src/{index,types,providers,sse,loop,tools,mcp-tools,transports,scripted-transport,server-transport,browser-transport,key-storage,history,protocol,server,open-data,live-chat.class,live-chat,localization,testing}.ts!',
        'src/**/*.test.ts', 'test/**/*.{ts,mjs}', '*.config.{js,mjs}',
        // Maintainer-run, never in CI: one real turn per provider preset with keys from the environment.
        'scripts/provider-smoke.mjs',
      ],
      // bin/templates/ are files `lyra-live init` copies into a new app, not modules of this package.
      project: ['src/**/*.ts!', '!src/**/*.test.ts!', 'scripts/**/*.mjs', 'bin/*.mjs', 'test/**/*.{ts,mjs}', '*.config.{js,mjs}'],
      // web-test-runner loads the Playwright launcher by configuration rather than a direct import.
      ignoreDependencies: ['playwright'],
    },
    'packages/lyra-map': {
      // Build inputs produce the public worker/plugin entries and declarations in dist/.
      entry: ['src/vite.mjs!', 'src/vite.d.ts!', 'src/pmtiles.mjs!', 'src/pmtiles.d.ts!', 'src/testing.mjs!', 'src/testing.d.ts!', 'types/features.d.ts!', 'src/scene/index.mjs!', 'types/scene-entry.d.ts!', 'test/*.test.mjs'],
      project: ['src/**/*.{mjs,ts}!', 'types/**/*.ts!', 'scripts/**/*.mjs', 'test/**/*.{mjs,ts}'],
      // Linux browser qualification uses the system font resolver and an isolated display server.
      ignoreBinaries: ['fc-match', 'Xvfb'],
    },
    'packages/lyra-3d': {
      entry: ['test/*.test.{mjs,ts}', 'test/browser/*.mjs'],
      project: ['src/**/*.ts!', 'scripts/**/*.mjs', 'test/**/*.{mjs,ts}'],
      // Linux browser qualification runs Firefox and WebKit headed on an isolated display server.
      ignoreBinaries: ['Xvfb'],
    },
    'packages/lyra-flags': {
      project: ['scripts/**/*.mjs', '*.js'],
    },
    // Companion packages assembled from lyra-ui's build output; the peer is resolved by pnpm, never imported.
    'packages/lyra-ide': {
      project: ['scripts/**/*.mjs'],
      ignoreDependencies: ['@aceshooting/lyra-ui'],
    },
    'packages/lyra-cdn': {
      // Bundler receives these entry paths in scripts/build.mjs.
      entry: ['scripts/{lyra-ui.loader,lyra-docs.entry,lyra-docs-xlsx.entry,lyra-gen.entry,lyra-live.entry,phone-numbers.entry}.mjs!'],
      project: ['scripts/**/*.mjs'],
      // The smoke test's page imports the loader from the server root that the test sets up.
      ignoreUnresolved: ['/lyra-ui.loader.js', '/lyra-ui.loader.js?xml-script'],
      // The build reads these workspace outputs by relative path. Their devDependencies also
      // order recursive builds. Flags are copied as vendor files.
      ignoreDependencies: [
        '@aceshooting/lyra-3d',
        '@aceshooting/lyra-docs',
        '@aceshooting/lyra-flags',
        '@aceshooting/lyra-gen',
        '@aceshooting/lyra-live',
        '@aceshooting/lyra-map',
        '@aceshooting/lyra-translations',
        '@aceshooting/lyra-ui',
        // The phone adapter's bare import resolves from lyra-ui, which declares it.
        'libphonenumber-js',
      ],
    },
    'packages/lyra-translations': {
      project: ['scripts/**/*.mjs'],
    },
  },
  // These modules export block expanders, diagnostic-code tables and a schema-cache counter only for
  // their colocated tests; a JSDoc @internal tag would ship in lyra-gen's published files.
  ignoreIssues: {
    'packages/lyra-docs/src/docx/svg-reference-limits.ts': ['exports'],
    'packages/lyra-live/src/live-chat-save.ts': ['exports'],
    'packages/lyra-gen/src/catalogs/blocks.ts': ['exports'],
    'packages/lyra-gen/src/isolation.ts': ['exports'],
    'packages/lyra-gen/src/json-admission.ts': ['exports'],
    // lyra-3d's bounded graph presentation pipeline and its viewport transactions are qualified by
    // their own tests before the engine adopts them; until then production entries do not reach them.
    'packages/lyra-3d/src/graph/presentation-{roots,work}.ts': ['files', 'types'],
    'packages/lyra-3d/src/graph/{data-appearance-work,data-columns-work,data-preparation,decorations,engine,node-mesh,ordinary-batches,scene-facts-work,spatial-appearance,spatial-appearance-admission,spatial-composite,spatial-edges,spatial-node-meshes,spatial-nodes}.ts': ['exports', 'types'],
    'packages/lyra-3d/src/core/viewport-{resources,transaction,xr}.ts': ['exports', 'types'],
    // The pixel-ratio cap is pure arithmetic with its own unit tests.
    'packages/lyra-3d/src/core/viewport.ts': ['exports'],
    'packages/lyra-3d/src/points/xr-label-layout.ts': ['types'],
    'packages/lyra-3d/src/model/model-prepared-types.ts': ['types'],
    // Typed-array bounds helpers are tested directly by their own unit suite.
    'packages/lyra-3d/src/core/typed-arrays.ts': ['exports'],
    // The browser harness copies these suites beside the fixture before serving it.
    'packages/lyra-3d/test/browser/fixture.mjs': ['unresolved'],
    // The scene entry's native frame and terrain authorities are reached through the renderer source
    // registry the build patches into MapLibre, and its declaration file documents the full contract.
    'packages/lyra-map/src/scene/{completion,completion-observation,geographic,native-frame-authority,native-frame-hook,native-terrain-authority,projection,resource-ledger}.mjs': ['exports'],
    // createSceneGlEnvelope dispatches the three-model and profile envelopes for companion tests while
    // production bridge callers import the tree-shakeable per-profile factories directly.
    'packages/lyra-map/src/scene/gl-state.mjs': ['exports'],
    'packages/lyra-map/src/scene/geometry-chart.mjs': ['files'],
    'packages/lyra-map/types/scene.d.ts': ['exports', 'types'],
  },
};
