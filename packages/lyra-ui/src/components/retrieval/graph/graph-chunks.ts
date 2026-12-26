/**
 * The graph's own code that is fetched on first use, in one place so that every caller handles a
 * chunk that cannot load (offline, or a page that outlived a deployment) and may ask for it again.
 * The optional d3 peer is not part of it: see `graph-loader.ts`.
 */
export const graphChunks = {
  svg: () => import('./graph-svg-runtime.js'),
  canvas: () => import('./graph-canvas-runtime.js'),
  scene: () => import('./graph-2d-scene.js'),
  reconciler: () => import('./graph-2d-reconciler.js'),
  builtin3d: () => import('./graph-builtin-3d-engine.js'),
  source: () => import('./graph-source-runtime.js'),
};
