// Compiled by tsconfig.type-tests.exact-optional.json, like vite-theme-bootstrap.ts beside it.
import { defineConfig, type Plugin, type Rolldown } from 'vite';
import { lyraHydrationPlugin } from '../../src/vite/hydration.js';

export default defineConfig({ plugins: [lyraHydrationPlugin()] });

const plugin: Plugin = lyraHydrationPlugin();
void plugin;
// A plain Rolldown configuration: its hook options have no `ssr`.
const rolldownPlugin: Rolldown.Plugin = lyraHydrationPlugin();
void rolldownPlugin;
