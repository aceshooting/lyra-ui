import type { CanvasTexture, Mesh, PlaneGeometry, ShaderMaterial } from 'three';
import { disposeAll } from '../core/dispose.js';

/** Label rendering resources, independent of semantic text and the application updater. */
export interface PointsLabelResources {
  canvas: HTMLCanvasElement | undefined;
  texture: CanvasTexture | undefined;
  material: ShaderMaterial | undefined;
  geometry: PlaneGeometry | undefined;
  mesh: Mesh<PlaneGeometry, ShaderMaterial> | undefined;
  disposed: boolean;
}

function inactiveDraw(): void {}

/** Clear ownership before callbacks and retire every independent label resource. */
export function disposePointsLabelResources(resources: PointsLabelResources): void {
  if (resources.disposed) return;
  resources.disposed = true;
  const { canvas, texture, material, geometry, mesh } = resources;
  resources.canvas = undefined; resources.texture = undefined; resources.material = undefined;
  resources.geometry = undefined; resources.mesh = undefined;
  if (mesh) { mesh.onBeforeRender = inactiveDraw; mesh.onAfterRender = inactiveDraw; }
  disposeAll([
    () => { mesh?.removeFromParent(); },
    () => { geometry?.dispose(); },
    () => { material?.dispose(); },
    () => { texture?.dispose(); },
    () => { if (canvas) canvas.width = 1; },
    () => { if (canvas) canvas.height = 1; },
  ]);
}
