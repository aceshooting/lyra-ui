import { build } from 'esbuild';

await build({
  entryPoints: { app: './app.mjs', 'map-worker': '@aceshooting/lyra-map/worker' },
  outdir: 'dist',
  bundle: true,
  splitting: true,
  format: 'esm',
  target: 'es2022',
  minify: true
});
