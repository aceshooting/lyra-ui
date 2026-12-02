import { run } from './lib/process.mjs';
import { isMainModule } from '../packages/lyra-ui/scripts/is-main-module.mjs';
import {
  access,
  mkdir,
  mkdtemp,
  readFile,
  readdir,
  rm,
  writeFile,
} from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join, relative } from 'node:path';
import { fileURLToPath } from 'node:url';
import { PACKED_TARBALL_ENVIRONMENT, suppliedPackedTarball } from './packed-tarball-input.mjs';

const root = fileURLToPath(new URL('..', import.meta.url));
// Framework runtimes and their typings follow the workspace pins that upgrades keep in the
// peer-compatibility toolchain; only the framework-native checkers below are fixture-local.
const { toolchain } = JSON.parse(
  await readFile(join(root, 'scripts', 'peer-compatibility-profiles.json'), 'utf8'),
);
const uiPackage = join(root, 'packages', 'lyra-ui');
const pnpm = process.platform === 'win32' ? 'pnpm.cmd' : 'pnpm';
const binName = (name) => (process.platform === 'win32' ? `${name}.cmd` : name);


export async function pack(destination, { packageDir = uiPackage, environment = process.env } = {}) {
  const supplied = await suppliedPackedTarball(PACKED_TARBALL_ENVIRONMENT.ui, {
    packageDir,
    environment,
    destination,
    compareExports: true,
  });
  if (supplied) return supplied;
  for (const relativePath of [
    'dist/custom-elements-jsx.d.ts', 'dist/custom-elements-jsx.js',
    'dist/svelte.d.ts', 'dist/svelte.js', 'dist/vue.d.ts', 'dist/vue.js',
  ]) {
    try { await access(join(packageDir, relativePath)); } catch {
      throw new Error(`${relativePath} is missing; run \`pnpm --filter @aceshooting/lyra-ui build\` before this check`);
    }
  }
  const before = new Set((await readdir(destination)).filter((entry) => entry.endsWith('.tgz')));
  await run(
    pnpm,
    ['--config.ignore-scripts=true', 'pack', '--json', '--pack-destination', destination],
    packageDir,
    'framework declaration package pack',
    { capture: true },
  );
  const packed = (await readdir(destination)).filter(
    (entry) => entry.endsWith('.tgz') && !before.has(entry),
  );
  if (packed.length !== 1) {
    throw new Error(
      `Expected one new package tarball, found ${packed.join(', ') || 'none'}`,
    );
  }
  return join(destination, packed[0]);
}

async function writeFixture(fixtureDir, tarball) {
  await mkdir(join(fixtureDir, 'src'), { recursive: true });
  await writeFile(
    join(fixtureDir, 'package.json'),
    `${JSON.stringify(
      {
        name: 'lr-packed-framework-types',
        private: true,
        type: 'module',
        dependencies: {
          '@aceshooting/lyra-ui': `file:${relative(fixtureDir, tarball)}`,
          react: toolchain.react,
          svelte: toolchain.svelte,
          vue: toolchain.vue,
        },
        devDependencies: {
          '@types/react': toolchain['@types/react'],
          // svelte's esrap dependency ships declarations that import this package unconditionally
          // while declaring it only as an optional peer; with peer auto-install off and
          // skipLibCheck disabled, svelte-check cannot resolve it unless it is installed here.
          '@typescript-eslint/types': '8.70.1',
          'svelte-check': '4.7.4',
          // vue-tsc 3.3 resolves TypeScript's public `lib/tsc` compatibility entry. TypeScript 7
          // removed that package export, so this framework-native check stays on Vue's supported
          // TS line; the repository and the general packed consumer separately exercise TS 7.
          typescript: '5.9.3',
          'vue-tsc': '3.3.9',
        },
      },
      null,
      2,
    )}\n`,
  );
  await writeFile(join(fixtureDir, '.npmrc'), 'auto-install-peers=false\n');

  await writeFile(
    join(fixtureDir, 'src', 'react.tsx'),
    `import { createRef } from 'react';
import type { LyraInput } from '@aceshooting/lyra-ui/components/forms/input/input.class.js';
import type { LyraTable } from '@aceshooting/lyra-ui/components/data/table/table.class.js';
import type {} from '@aceshooting/lyra-ui/custom-elements-jsx';

const inputRef = createRef<LyraInput>();
const rows: LyraTable['rows'] = [{ id: 1, label: 'Typed complex property' }];

const input = (
  <lr-input
    ref={inputRef}
    value="ready"
    with-clear
    onlr-change={(event) => {
      const value: string = event.detail.value;
      event.currentTarget.select();
      void value;
    }}
    style={{ '--lr-input-control-height': '3rem' }}
  />
);
const table = <lr-table rows={rows} />;
const cellSize: number | null | undefined = Math.random() > 0.5 ? null : undefined;
const heatmap = <lr-heatmap cellSize={cellSize} rowHeight={null} />;
const editor = <lr-image-editor cropBox={undefined} />;
const avatars = <lr-avatar-group max={null} />;
const currencies = <lr-currency-picker currencies={null} />;
const dialog = <lr-dialog returnFocusTo={() => inputRef.current} />;
const composer = <lr-chat-composer style={{ '--lr-chat-composer-chips-gap': '0.5rem' }} />;
const threads = <lr-thread-list rowsDraggable
  onlr-thread-drag-start={(event) => {
    const id: string = event.detail.conversationId;
    const transfer: DataTransfer = event.detail.dataTransfer;
    void [id, transfer];
  }}
/>;
// @ts-expect-error A focus resolver may not return a boolean.
const badFocusResolver = <lr-dialog returnFocusTo={() => false} />;
// @ts-expect-error A crop override remains a boolean when supplied.
const badCropBox = <lr-image-editor cropBox="true" />;

inputRef.current?.select();

// @ts-expect-error Unknown properties must not leak through the generated intrinsic tag.
const badProperty = <lr-input definitelyNotAProperty="nope" />;
// @ts-expect-error Only the component's documented CSS custom properties are accepted.
const badStyle = <lr-input style={{ '--lr-not-an-input-token': 'red' }} />;
// @ts-expect-error Complex element properties retain their class declaration type.
const badRows = <lr-table rows="not-an-array" />;

void [input, table, heatmap, editor, avatars, currencies, dialog, composer, threads, badFocusResolver, badCropBox, badProperty, badStyle, badRows];
`,
  );

  await writeFile(
    join(fixtureDir, 'src', 'App.vue'),
    `<script setup lang="ts">
import type {} from '@aceshooting/lyra-ui/vue';
import { useTemplateRef } from 'vue';

const input = useTemplateRef('input');
const rows = [{ id: 1, label: 'Typed complex property' }];

function onChange(event: CustomEvent<{ value: string }>): void {
  const value: string = event.detail.value;
  void value;
}

function selectInput(): void {
  input.value?.select();
}
</script>

<template>
  <lr-input
    ref="input"
    value="ready"
    with-clear
    :style="{ '--lr-input-control-height': '3rem' }"
    @lr-change="onChange"
  />
  <lr-table :rows="rows" />
  <lr-heatmap :cellSize="undefined" :rowHeight="null" />
  <lr-image-editor :cropBox="undefined" />
  <lr-avatar-group :max="null" />
  <lr-currency-picker :currencies="null" />
  <button type="button" @click="selectInput">Select</button>
</template>
`,
  );

  await writeFile(
    join(fixtureDir, 'src', 'App.svelte'),
    `<script lang="ts">
  import type { LyraInput } from '@aceshooting/lyra-ui/components/forms/input/input.class.js';
  import type {} from '@aceshooting/lyra-ui/svelte';

  let input: LyraInput;
  const rows = [{ id: 1, label: 'Typed complex property' }];

  function onChange(event: CustomEvent<{ value: string }>): void {
    const value: string = event.detail.value;
    void value;
  }

  function selectInput(): void {
    input.select();
  }
</script>

<lr-input
  bind:this={input}
  value="ready"
  with-clear
  onlr-change={onChange}
  style:--lr-input-control-height="3rem"
></lr-input>
<lr-table {rows}></lr-table>
<lr-heatmap cellSize={undefined} rowHeight={null}></lr-heatmap>
<lr-image-editor cropBox={undefined}></lr-image-editor>
<lr-avatar-group max={null}></lr-avatar-group>
<lr-currency-picker currencies={null}></lr-currency-picker>
<button type="button" onclick={selectInput}>Select</button>
`,
  );

  await writeFile(
    join(fixtureDir, 'src', 'node-imports.mjs'),
    `const typeEntries = [
  '@aceshooting/lyra-ui/custom-elements-jsx',
  '@aceshooting/lyra-ui/vue',
  '@aceshooting/lyra-ui/svelte',
];

for (const entry of typeEntries) {
  const exports = await import(entry);
  if (Object.keys(exports).length !== 0) {
    throw new Error(entry + ' unexpectedly shipped runtime wrapper exports');
  }
}

console.log('Node framework exports passed.');
`,
  );

  const baseCompilerOptions = {
    target: 'ES2022',
    module: 'ESNext',
    moduleResolution: 'Bundler',
    lib: ['ES2022', 'DOM', 'DOM.Iterable'],
    strict: true,
    exactOptionalPropertyTypes: true,
    skipLibCheck: false,
    noEmit: true,
  };
  await writeFile(
    join(fixtureDir, 'tsconfig.react.json'),
    `${JSON.stringify(
      {
        compilerOptions: {
          ...baseCompilerOptions,
          jsx: 'react-jsx',
          types: ['react'],
        },
        include: ['src/react.tsx'],
      },
      null,
      2,
    )}\n`,
  );
  await writeFile(
    join(fixtureDir, 'tsconfig.vue.json'),
    `${JSON.stringify(
      {
        compilerOptions: baseCompilerOptions,
        include: ['src/App.vue'],
      },
      null,
      2,
    )}\n`,
  );
  await writeFile(
    join(fixtureDir, 'tsconfig.svelte.json'),
    `${JSON.stringify(
      {
        compilerOptions: {
          ...baseCompilerOptions,
          allowJs: true,
          checkJs: true,
          isolatedModules: true,
        },
        include: ['src/**/*.svelte'],
      },
      null,
      2,
    )}\n`,
  );
}

export async function verifyInstalledArtifacts(fixtureDir) {
  const installed = join(fixtureDir, 'node_modules', '@aceshooting', 'lyra-ui');
  for (const relativePath of [
    'dist/custom-elements-jsx.d.ts',
    'dist/custom-elements-jsx.js',
    'dist/svelte.d.ts',
    'dist/svelte.js',
    'dist/vue.d.ts',
    'dist/vue.js',
  ]) {
    await access(join(installed, relativePath));
  }

  const packageManifest = JSON.parse(await readFile(join(installed, 'package.json'), 'utf8'));
  // The full manifest and IDE data ship in @aceshooting/lyra-ide; this package points
  // `customElements` only at its slim discovery manifest.
  if (
    packageManifest.customElements !== 'custom-elements.slim.json' ||
    packageManifest.exports?.['./custom-elements.json'] !== undefined
  ) {
    throw new Error('the packed package must point customElements at its slim manifest and not carry the full custom-elements manifest');
  }
  await access(join(installed, packageManifest.customElements));

  for (const runtimeFile of [
    'dist/custom-elements-jsx.js',
    'dist/svelte.js',
    'dist/vue.js',
  ]) {
    const source = await readFile(join(installed, runtimeFile), 'utf8');
    const executable = source.replace(/^\/\/# sourceMappingURL=.*$/gm, '').trim();
    if (executable !== 'export {};') {
      throw new Error(`${runtimeFile} must be an empty type-only runtime module`);
    }
  }
}

async function main() {
  const workspace = await mkdtemp(join(tmpdir(), 'lr-packed-framework-types-'));
  try {
    const packagesDir = join(workspace, 'packages');
    const fixtureDir = join(workspace, 'consumer');
    await Promise.all([
      mkdir(packagesDir, { recursive: true }),
      mkdir(fixtureDir, { recursive: true }),
    ]);

    const tarball = await pack(packagesDir);
    await writeFixture(fixtureDir, tarball);
    await run(
      pnpm,
      ['install', '--ignore-scripts', '--config.auto-install-peers=false'],
      fixtureDir,
      'framework fixture install',
    );
    await verifyInstalledArtifacts(fixtureDir);

    await run(
      process.execPath,
      ['src/node-imports.mjs'],
      fixtureDir,
      'Node framework export check',
    );
    await run(
      join(fixtureDir, 'node_modules', '.bin', binName('tsc')),
      ['-p', 'tsconfig.react.json'],
      fixtureDir,
      'React 19 / TypeScript 5.9 packed declaration check',
    );
    await run(
      join(uiPackage, 'node_modules', '.bin', binName('tsc')),
      ['-p', join(fixtureDir, 'tsconfig.react.json')],
      fixtureDir,
      'React 19 / TypeScript 7 packed declaration check',
    );
    await run(
      join(fixtureDir, 'node_modules', '.bin', binName('vue-tsc')),
      ['-p', 'tsconfig.vue.json'],
      fixtureDir,
      'Vue packed declaration check',
    );
    await run(
      join(fixtureDir, 'node_modules', '.bin', binName('svelte-check')),
      ['--tsconfig', 'tsconfig.svelte.json', '--threshold', 'warning', '--fail-on-warnings'],
      fixtureDir,
      'Svelte packed declaration check',
    );

    console.log('Packed React 19, Vue, and Svelte declaration checks passed.');
  } finally {
    await rm(workspace, { recursive: true, force: true });
  }
}

if (isMainModule(import.meta.url)) {
  main().catch((error) => {
    console.error(error instanceof Error ? error.message : error);
    process.exitCode = 1;
  });
}
