// Compiled by tsconfig.type-tests.exact-optional.json: an application's vite.config.ts under
// `strict` plus `exactOptionalPropertyTypes`, against the real Vite plugin types.
import { defineConfig, type Plugin } from 'vite';
import { lyraThemeBootstrapIntegrity, lyraThemeBootstrapPlugin } from '../../src/vite/theme-bootstrap.js';

export default defineConfig({
  html: { cspNonce: 'RESPONSE_NONCE' },
  plugins: [
    lyraThemeBootstrapPlugin({ inline: undefined, optionalLooks: true, defaults: { surfaceOpacity: 0.72 } }),
    lyraThemeBootstrapPlugin({ inline: true, restore: ['mode', 'accent'], storage: { type: 'cookie', maxAge: 300 }, before: new URL('./migration.js', import.meta.url), after: undefined }),
  ],
});

const plugin: Plugin = lyraThemeBootstrapPlugin({ integrity: true, fileName: undefined });
void plugin;
const hashes: string[] = [lyraThemeBootstrapPlugin().api.scriptIntegrity(), lyraThemeBootstrapIntegrity('void 0')];
void hashes;
