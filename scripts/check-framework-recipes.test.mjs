import assert from 'node:assert/strict';
import { cp, mkdir, mkdtemp, readFile, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import test from 'node:test';

import {
  FRAMEWORKS,
  FRAMEWORK_PNPM_CONFIG,
  materializePackageManifest,
  validateFrameworkRecipes,
} from './check-framework-recipes.mjs';

const root = new URL('..', import.meta.url);

test('the committed React, Vue, and Svelte recipes satisfy the executable contract', async () => {
  const result = await validateFrameworkRecipes(new URL('examples/frameworks/', root));

  assert.deepEqual(
    result.map(({ framework }) => framework),
    FRAMEWORKS,
  );
  assert.ok(result.every(({ runtimeImports }) => runtimeImports >= 2));
});

test('materialization replaces only the Lyra dependency with the packed artifact', () => {
  const original = {
    name: 'lyra-framework-recipe-react',
    private: true,
    dependencies: {
      '@aceshooting/lyra-ui': '^21.0.0',
      react: '19.2.8',
    },
  };

  assert.deepEqual(materializePackageManifest(original, 'file:../../packages/lyra-ui.tgz'), {
    ...original,
    dependencies: {
      ...original.dependencies,
      '@aceshooting/lyra-ui': 'file:../../packages/lyra-ui.tgz',
    },
  });
  assert.equal(original.dependencies['@aceshooting/lyra-ui'], '^21.0.0');
});

test('the temporary workspace keeps optional-peer installation settings stable across pnpm runs', () => {
  assert.equal(FRAMEWORK_PNPM_CONFIG, 'auto-install-peers=false\n');
});

test('validation rejects a recipe that relies on the unstable family directory', async () => {
  const workspace = await mkdtemp(join(tmpdir(), 'lyra-framework-recipe-test-'));
  try {
    for (const framework of FRAMEWORKS) {
      const recipe = join(workspace, framework);
      const committed = JSON.parse(
        await readFile(new URL(`examples/frameworks/${framework}/package.json`, root), 'utf8'),
      );
      await mkdir(join(recipe, 'src'), { recursive: true });
      await writeFile(
        join(recipe, 'package.json'),
        `${JSON.stringify({
          name: `lyra-framework-recipe-${framework}`,
          private: true,
          scripts: { dev: 'vite', check: 'tool', build: 'tool && vite build' },
          dependencies: { '@aceshooting/lyra-ui': committed.dependencies['@aceshooting/lyra-ui'] },
        })}\n`,
      );
      await writeFile(join(recipe, 'index.html'), '<main id="app"></main>\n');
      await writeFile(
        join(recipe, 'src', framework === 'react' ? 'main.tsx' : framework === 'vue' ? 'App.vue' : 'App.svelte'),
        `${framework === 'react' ? "import type {} from '@aceshooting/lyra-ui/custom-elements-jsx';" : framework === 'vue' ? "import type {} from '@aceshooting/lyra-ui/vue';" : "import type {} from '@aceshooting/lyra-ui/svelte';"}\n` +
          "import '@aceshooting/lyra-ui/components/forms/input/input.js';\n" +
          "import '@aceshooting/lyra-ui/components/lr-table.js';\n" +
          '<lr-input onlr-change={onChange}></lr-input><lr-table rows={rows}></lr-table>\n',
      );
    }

    await assert.rejects(
      validateFrameworkRecipes(workspace),
      /stable tag-shaped import.*components\/lr-input\.js/u,
    );
  } finally {
    await rm(workspace, { recursive: true, force: true });
  }
});

test('validation rejects a recipe that imports only the type of an element it renders', async () => {
  const workspace = await mkdtemp(join(tmpdir(), 'lyra-framework-recipe-test-'));
  try {
    await cp(new URL('examples/frameworks/', root), workspace, {
      recursive: true,
      filter: (path) => !path.includes('node_modules'),
    });
    const app = join(workspace, 'react/src/main.tsx');
    const source = await readFile(app, 'utf8');
    const registration = "import '@aceshooting/lyra-ui/components/lr-table.js';\n";
    assert.ok(source.includes(registration));
    await writeFile(app, source.replace(registration, ''));
    await assert.rejects(validateFrameworkRecipes(workspace), /react recipe: register lr-table/u);
  } finally {
    await rm(workspace, { recursive: true, force: true });
  }
});

test('validation rejects a Vue property binding that keeps the hyphens in the property name', async () => {
  const workspace = await mkdtemp(join(tmpdir(), 'lyra-framework-recipe-test-'));
  try {
    for (const framework of FRAMEWORKS) {
      await cp(new URL(`examples/frameworks/${framework}`, root), join(workspace, framework), {
        recursive: true,
        filter: (path) => !path.includes('node_modules'),
      });
    }
    await validateFrameworkRecipes(workspace);
    const app = join(workspace, 'vue/src/App.vue');
    await writeFile(app, (await readFile(app, 'utf8')).replace(':row-key.prop.camel=', ':row-key.prop='));
    await assert.rejects(validateFrameworkRecipes(workspace), /:row-key\.prop=.*add \.camel/u);
  } finally {
    await rm(workspace, { recursive: true, force: true });
  }
});

test('validation rejects a Vue recipe that does not declare lr- tags as custom elements', async () => {
  const workspace = await mkdtemp(join(tmpdir(), 'lyra-framework-recipe-test-'));
  try {
    for (const framework of FRAMEWORKS) {
      await cp(new URL(`examples/frameworks/${framework}`, root), join(workspace, framework), {
        recursive: true,
        filter: (path) => !path.includes('node_modules'),
      });
    }
    await writeFile(join(workspace, 'vue/vite.config.ts'), "import vue from '@vitejs/plugin-vue';\nexport default { plugins: [vue()] };\n");
    await assert.rejects(validateFrameworkRecipes(workspace), /isCustomElement/u);
  } finally {
    await rm(workspace, { recursive: true, force: true });
  }
});
