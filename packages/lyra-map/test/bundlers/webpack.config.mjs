import { resolve } from 'node:path';

export default {
  mode: 'production',
  target: ['web', 'es2022'],
  entry: { app: './app.mjs', 'map-worker': '@aceshooting/lyra-map/worker' },
  experiments: { outputModule: true },
  output: { path: resolve('dist'), filename: '[name].js', module: true, chunkFormat: 'module' }
};
