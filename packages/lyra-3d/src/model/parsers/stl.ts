import { Mesh, MeshStandardMaterial, type Object3D } from 'three';
import { STLLoader } from 'three/examples/jsm/loaders/STLLoader.js';
import type { ModelParserContext } from '../model-parser-common.js';

/** The bytes of the admitted variant, so the loader's own probe cannot choose the other one. */
function admittedVariant(bytes: Uint8Array<ArrayBuffer>): ArrayBuffer {
  if (bytes.length >= 84) {
    const faces = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength).getUint32(80, true);
    if (84 + faces * 50 === bytes.length) return bytes.buffer;
  }
  // The loader reads a binary face count at byte 80 and looks for `solid` in the first bytes only.
  return new TextEncoder().encode(new TextDecoder().decode(bytes).trimStart().padEnd(84, '\n')).buffer;
}

export function parse({ input, manager }: ModelParserContext): Object3D {
  const geometry = new STLLoader(manager).parse(admittedVariant(input.bytes));
  return new Mesh(geometry, new MeshStandardMaterial({ vertexColors: geometry.hasAttribute('color'), flatShading: !geometry.hasAttribute('normal') }));
}
