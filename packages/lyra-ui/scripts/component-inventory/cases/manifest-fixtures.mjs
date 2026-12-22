import fs from 'node:fs';
import path from 'node:path';
import { packageDir } from '../paths.mjs';

export const readJson = (...segments) =>
  JSON.parse(fs.readFileSync(path.join(packageDir, ...segments), 'utf8'));

// Read the committed manifest (byte-freshness-gated against a live analyzer run by manifest:check)
// once per process; each caller gets a deep copy because the expanders mutate it.
let committedManifest;
export function liveGeneratedManifest() {
  committedManifest ??= readJson('custom-elements.json');
  return Promise.resolve(structuredClone(committedManifest));
}
