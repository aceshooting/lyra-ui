import { Float32BufferAttribute, type Object3D } from 'three';
import { PCDLoader } from 'three/examples/jsm/loaders/PCDLoader.js';
import type { ModelParserContext } from '../model-parser-common.js';

export function parse({ input, manager }: ModelParserContext): Object3D {
  const points = new PCDLoader(manager).parse(input.bytes.buffer);
  // The loader omits the attribute entirely for a valid cloud without points.
  if (!points.geometry.hasAttribute('position')) points.geometry.setAttribute('position', new Float32BufferAttribute([], 3));
  return points;
}
