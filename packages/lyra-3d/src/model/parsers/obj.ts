import { LineBasicMaterial, MeshPhongMaterial, PointsMaterial, type Material, type Object3D } from 'three';
import { OBJLoader } from 'three/examples/jsm/loaders/OBJLoader.js';
import {
  isThreeLineBasicMaterial,
  isThreeLineSegments,
  isThreeMesh,
  isThreeMeshPhongMaterial,
  isThreePoints,
  isThreePointsMaterial,
} from '../../core/three-brands.js';
import type { ModelParserContext } from '../model-parser-common.js';

/** The loader reuses one unnamed material across primitive kinds; give each kind its own. */
function separatePrimitiveMaterials(root: Object3D): void {
  const replacements = new Map<string, Material>(); const replaced = new Set<Material>(); const used = new Set<Material>();
  root.traverse((object) => {
    const kind = isThreeLineSegments(object) ? 'line' : isThreePoints(object) ? 'points' : isThreeMesh(object) ? 'mesh' : undefined;
    if (!kind) return;
    const drawable = object as Object3D & { material: Material & { flatShading?: boolean } }; const source = drawable.material;
    if ((kind === 'line' && isThreeLineBasicMaterial(source)) ||
      (kind === 'points' && isThreePointsMaterial(source)) ||
      (kind === 'mesh' && isThreeMeshPhongMaterial(source))) {
      used.add(source); return;
    }
    const key = `${kind}_${!!source.flatShading}_${source.vertexColors}`;
    let material = replacements.get(key);
    if (!material) {
      material = kind === 'points'
        ? new PointsMaterial({ size: 1, sizeAttenuation: false })
        : kind === 'line'
          ? new LineBasicMaterial()
          : new MeshPhongMaterial();
      (material as Material & { flatShading: boolean }).flatShading = !!source.flatShading; material.vertexColors = source.vertexColors;
      replacements.set(key, material);
    }
    drawable.material = material; replaced.add(source);
  });
  for (const material of replaced) if (!used.has(material)) material.dispose();
}

export function parse({ input, manager }: ModelParserContext): Object3D {
  const object = new OBJLoader(manager).parse(new TextDecoder().decode(input.bytes));
  separatePrimitiveMaterials(object);
  return object;
}
