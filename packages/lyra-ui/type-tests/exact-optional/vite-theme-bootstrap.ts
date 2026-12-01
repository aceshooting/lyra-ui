// Compiled by tsconfig.type-tests.exact-optional.json: an application's vite.config.ts under
// `strict` plus `exactOptionalPropertyTypes`, against the real Vite plugin types.
import { defineConfig, type Plugin } from 'vite';
import { lyraThemeBootstrapPlugin } from '../../src/vite/theme-bootstrap.js';

export default defineConfig({
  plugins: [lyraThemeBootstrapPlugin({ optionalLooks: true }), lyraThemeBootstrapPlugin({ restore: ['mode', 'accent'] })],
});

const plugin: Plugin = lyraThemeBootstrapPlugin();
void plugin;
