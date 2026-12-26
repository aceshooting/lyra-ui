import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import {
  applyComponentMetadataToManifest,
  applyMaturityToInventory,
  parseVersion,
  validateComponentMetadata,
} from './component-metadata.mjs';

export const packageDir = path.resolve(
  path.dirname(fileURLToPath(import.meta.url)),
  '..'
);

function readJson(relativePath) {
  return JSON.parse(
    fs.readFileSync(path.join(packageDir, relativePath), 'utf8')
  );
}

export function fixture() {
  const rawManifest = fs.readFileSync(
    path.join(packageDir, 'custom-elements.json'),
    'utf8'
  );
  return {
    metadata: readJson('scripts/fixtures/component-metadata.json'),
    inventory: readJson('scripts/fixtures/component-inventory.json'),
    manifest: JSON.parse(rawManifest),
    packageJson: readJson('package.json'),
    rawManifest,
  };
}

// Synthetic notices exercise policy handling independently of the current retirement cohort.
export function deprecationFixture() {
  const state = fixture();
  for (const [tag, kind, name, replacement, attribute] of [
    ['lr-icon', 'property', 'autoWidth', { kind: 'property', name: 'canvas', usage: 'canvas="auto"' }, 'auto-width'],
    ['lr-known-date', 'part', 'label', { kind: 'part', name: 'form-control-label', usage: '::part(form-control-label)' }],
    ['lr-sparkline', 'part', 'base', { kind: 'part', name: 'sparkline', usage: '::part(sparkline)' }],
  ]) {
    const record = { tag, kind, name, since: '8.0.0', removalNotBefore: '10.0.0', replacement,
      rationale: 'Use the canonical fixture surface.', ...(attribute ? { attribute } : {}) };
    putDeprecation(state.metadata, record);
    const declaration = state.manifest.modules.flatMap(module => module.declarations ?? []).find(entry => entry.tagName === tag);
    const section = kind === 'property' ? 'members' : 'cssParts';
    declaration[section] ??= [];
    declaration[section].push({ name, ...(kind === 'property' ? { kind: 'field', type: { text: 'boolean' } } : {}),
      description: 'Deprecated. Use the canonical fixture surface.', deprecated: 'Use the canonical fixture surface.' });
    if (attribute) {
      declaration.attributes ??= [];
      declaration.attributes.push({ name: attribute, fieldName: name, deprecated: 'Use the canonical fixture surface.' });
    }
  }
  applyComponentMetadataToManifest(state.metadata, state.manifest, { packageVersion: state.packageJson.version });
  state.inventory = applyMaturityToInventory(state.metadata, state.inventory);
  return state;
}

export function recordKey(entry) {
  return `${entry.tag}:${entry.kind}:${entry.name}`;
}

export function currentMajor(state) {
  return parseVersion(state.packageJson.version).major;
}

/** Inserts or replaces one record, keeping the ledger in its required sorted order. */
export function putDeprecation(metadata, record) {
  metadata.deprecations = [
    ...metadata.deprecations.filter((entry) => recordKey(entry) !== recordKey(record)),
    record,
  ].sort((left, right) => recordKey(left).localeCompare(recordKey(right)));
}

/**
 * Re-projects edited metadata into the manifest and inventory, so validation reports only what is
 * wrong with the edit itself rather than the projection drift any metadata edit causes.
 */
export function validateEdited(
  state,
  metadata,
  { manifest = state.manifest, packageJson = state.packageJson, readSource, pendingMajorRelease = false } = {},
) {
  const projected = structuredClone(manifest);
  applyComponentMetadataToManifest(metadata, projected, { packageVersion: packageJson.version });
  const inventory = applyMaturityToInventory(metadata, state.inventory, {
    packageVersion: packageJson.version,
  });
  return validateComponentMetadata(metadata, {
    inventory,
    manifest: projected,
    packageJson,
    ...(readSource ? { readSource } : {}),
    pendingMajorRelease,
  });
}

export function autoWidthRecord(metadata) {
  return metadata.deprecations.find(
    (entry) => entry.tag === 'lr-icon' && entry.kind === 'property' && entry.name === 'autoWidth'
  );
}
