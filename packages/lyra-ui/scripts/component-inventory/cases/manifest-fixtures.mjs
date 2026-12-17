import fs from 'node:fs';
import path from 'node:path';
import { generateManifest } from '../../generate-manifest.mjs';
import { packageDir } from '../paths.mjs';

// One analyzer run across all inventory cases; each caller gets a deep copy because the expanders mutate it.
let liveManifestPromise;
export async function liveGeneratedManifest() {
  liveManifestPromise ??= generateManifest({ write: false }).then(({ manifest }) => manifest);
  return structuredClone(await liveManifestPromise);
}

export const readJson = (...segments) =>
  JSON.parse(fs.readFileSync(path.join(packageDir, ...segments), 'utf8'));
