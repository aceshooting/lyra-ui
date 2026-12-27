import assert from 'node:assert/strict';
import { existsSync, readFileSync, renameSync, rmSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { collectGaps } from '../packages/lyra-ui/scripts/llms-gaps.mjs';
import {
  sourceContractCensus,
  sourceContractKey,
  validateSourceContractBaseline,
} from '../packages/lyra-ui/scripts/llms-source-contracts.mjs';
import { assertSourceContractRequest } from './source-contract-request.mjs';

// This is an explicit documented-owner update, never a blanket census rebaseline. The current
// scanner remains the only authority for fingerprints/routes; authored locators remain reviewed.
export function prepareSourceContractBaseline(census, baseline, request) {
  assertSourceContractRequest(request);
  assert.equal(baseline.schemaVersion, 1, 'Source-contract baseline schemaVersion must be 1');
  assert.ok(Array.isArray(baseline.documented) && Array.isArray(baseline.legacy), 'Invalid source-contract baseline');
  const actual = new Map(census.map(contract => [sourceContractKey(contract), contract]));
  assert.equal(actual.size, census.length, 'Duplicate live source-contract owner');
  const next = structuredClone(baseline);
  const documented = new Map(next.documented.map(owner => [sourceContractKey(owner), owner]));
  const legacy = new Set(next.legacy.map(sourceContractKey));
  assert.equal(documented.size, next.documented.length, 'Duplicate documented source-contract owner');
  // A retired route is a deleted module that re-exported documented owners. It must be recorded,
  // must no longer reach any live owner, and is dropped from every owner before the other operations.
  const retiredRoutes = new Set(request.retiredRoutes ?? []);
  const liveRoutes = new Set(census.flatMap(contract => contract.routes));
  for (const route of retiredRoutes) {
    assert.ok(!liveRoutes.has(route), `Retired source-contract route is still live: ${route}`);
    assert.ok(next.documented.some(owner => owner.routes.includes(route)),
      `Retired source-contract route is not recorded: ${route}`);
  }
  for (const entry of [...request.updates, ...(request.relocations ?? [])]) {
    for (const route of [...(entry.additionalRoutes ?? []), ...(entry.removedRoutes ?? [])]) {
      assert.ok(!retiredRoutes.has(route), `A retired source-contract route cannot also be requested per owner: ${route}`);
      assert.ok(!request.addedRoutes?.includes(route), `An added source-contract route cannot also be requested per owner: ${route}`);
    }
  }
  if (retiredRoutes.size > 0) {
    for (const owner of next.documented) {
      if (!owner.routes.some(route => retiredRoutes.has(route))) continue;
      owner.routes = owner.routes.filter(route => !retiredRoutes.has(route));
      assert.ok(owner.routes.length > 0, `Source-contract owner would keep no routes ${sourceContractKey(owner)}`);
    }
  }
  // An added route is a new module that re-exports documented owners. It must be live and recorded
  // nowhere yet; every documented owner it reaches gets it. Fingerprints still need their own update.
  const addedRoutes = new Set(request.addedRoutes ?? []);
  for (const route of addedRoutes) {
    assert.ok(![...next.documented, ...next.legacy].some(owner => owner.routes.includes(route)),
      `Added source-contract route is already recorded: ${route}`);
    assert.ok(next.documented.some(owner => actual.get(sourceContractKey(owner))?.routes.includes(route)),
      `Added source-contract route reaches no documented owner: ${route}`);
  }
  for (const owner of addedRoutes.size > 0 ? next.documented : []) {
    const reached = (actual.get(sourceContractKey(owner))?.routes ?? []).filter(route => addedRoutes.has(route));
    if (reached.length > 0) owner.routes = [...owner.routes, ...reached].sort();
  }
  for (const relocation of request.relocations ?? []) {
    const key = sourceContractKey(relocation);
    const targetKey = sourceContractKey({ ...relocation, module: relocation.toModule });
    assert.ok(!legacy.has(key), `Cannot relocate legacy source-contract owner ${key}`);
    const owner = documented.get(key);
    const contract = actual.get(targetKey);
    assert.ok(owner && contract, `Relocation requires a documented source and live target ${key}`);
    assert.ok(!actual.has(key), `Relocated source-contract owner remains live ${key}`);
    assert.ok(!documented.has(targetKey) && !legacy.has(targetKey), `Relocation target is already enrolled ${targetKey}`);
    assert.equal(owner.fingerprint, relocation.expectedFingerprint, `Stale source-contract fingerprint preimage ${key}`);
    assert.equal(contract.fingerprint, relocation.expectedTargetFingerprint ?? owner.fingerprint,
      relocation.expectedTargetFingerprint === undefined ? `Relocation changed source-contract signature ${key}`
        : `Reviewed relocation target fingerprint changed ${key}`);
    assert.deepEqual(owner.routes.slice().sort(), contract.routes, `Relocation changed source-contract routes ${key}`);
    owner.module = contract.module;
    owner.fingerprint = contract.fingerprint;
    documented.delete(key);
    documented.set(targetKey, owner);
  }
  for (const update of request.updates) {
    const key = sourceContractKey(update);
    assert.ok(!legacy.has(key), `Cannot update legacy source-contract owner ${key}`);
    const owner = documented.get(key);
    const contract = actual.get(key);
    assert.ok(owner && contract, `Update requires an existing documented and live source-contract owner ${key}`);
    assert.equal(owner.fingerprint, update.expectedFingerprint, `Stale source-contract fingerprint preimage ${key}`);
    const additionalRoutes = update.additionalRoutes ?? [];
    const removedRoutes = update.removedRoutes ?? [];
    const routeChange = additionalRoutes.length + removedRoutes.length > 0;
    assert.ok(Array.isArray(owner.routes) && owner.routes.length > 0,
      `Source-contract owner lacks recorded routes ${key}`);
    if (!routeChange) {
      assert.notEqual(contract.fingerprint, owner.fingerprint, `Source-contract fingerprint is unchanged ${key}`);
    }
    for (const route of additionalRoutes) {
      assert.ok(!owner.routes.includes(route), `Source-contract route is already recorded ${key}: ${route}`);
    }
    for (const route of removedRoutes) {
      assert.ok(owner.routes.includes(route), `Removed source-contract route is not recorded ${key}: ${route}`);
    }
    const expectedRoutes = [...owner.routes.filter(route => !removedRoutes.includes(route)), ...additionalRoutes];
    assert.ok(expectedRoutes.length > 0, `Source-contract owner would keep no routes ${key}`);
    assert.deepEqual(expectedRoutes.sort(), contract.routes,
      routeChange ? `Source-contract routes changed beyond the requested route changes ${key}`
        : `Source-contract routes changed ${key}`);
    if (routeChange) owner.routes = [...contract.routes];
    owner.fingerprint = contract.fingerprint;
  }
  for (const removal of request.removals ?? []) {
    const key = sourceContractKey(removal);
    assert.ok(!legacy.has(key), `Cannot remove legacy source-contract owner ${key}`);
    const owner = documented.get(key);
    assert.ok(owner, `Removal requires an existing documented source-contract owner ${key}`);
    assert.ok(!actual.has(key), `Removed source-contract owner remains live ${key}`);
    assert.equal(owner.fingerprint, removal.expectedFingerprint, `Stale source-contract fingerprint preimage ${key}`);
    documented.delete(key);
    next.documented.splice(next.documented.indexOf(owner), 1);
  }
  for (const enrollment of request.enrollments) {
    const key = sourceContractKey(enrollment);
    assert.ok(!documented.has(key) && !legacy.has(key), `Source-contract owner is already enrolled ${key}`);
    const contract = actual.get(key);
    assert.ok(contract, `Enrollment requires a live source-contract owner ${key}`);
    const owner = {
      module: contract.module,
      exportName: contract.exportName,
      kind: contract.kind,
      fingerprint: contract.fingerprint,
      routes: [...contract.routes],
      document: enrollment.document,
      family: enrollment.family,
      locator: structuredClone(enrollment.locator),
    };
    next.documented.push(owner);
    documented.set(key, owner);
  }
  assert.deepEqual(validateSourceContractBaseline(census, next), [], 'Candidate source-contract baseline has unresolved gaps');
  return next;
}

export function writePreparedSourceContracts(root, request) {
  assert.equal(process.env.GITHUB_ACTIONS, 'true', 'Use the hosted generation workflow');
  assert.equal(process.env.GITHUB_REF, 'refs/heads/main', 'Generation requires main');
  assert.equal(process.env.PREPARATION_MODE, 'source', 'Source-contract enrollment requires source mode');
  const packageDir = join(root, 'packages/lyra-ui');
  const file = join(packageDir, 'scripts/fixtures/llms-source-contracts.json');
  const before = readFileSync(file, 'utf8');
  const baseline = JSON.parse(before);
  for (const route of request.retiredRoutes ?? []) {
    assert.ok(!existsSync(join(packageDir, route)), `Retired source-contract route still exists: ${route}`);
  }
  const census = sourceContractCensus(packageDir);
  const next = prepareSourceContractBaseline(census, baseline, request);
  // Read the real authored documents and the regenerated manifest/shared assembly. No request can
  // supply alternate documents, census data, or relaxed gap findings to this hosted writer.
  assert.deepEqual(collectGaps(undefined, null, { census, baseline: next }), [],
    'Authored documentation has unresolved source-contract or component gaps');
  const relocations = request.relocations ?? [];
  const retiredRoutes = new Set(request.retiredRoutes ?? []);
  const addedRoutes = new Set(request.addedRoutes ?? []);
  const requested = new Set([
    ...next.documented.filter(owner => owner.routes.some(route => addedRoutes.has(route))),
    ...baseline.documented.filter(owner => owner.routes.some(route => retiredRoutes.has(route))),
    ...request.updates,
    ...request.enrollments,
    ...relocations.map(relocation => ({ ...relocation, module: relocation.toModule })),
  ].map(sourceContractKey));
  const oldOwners = new Map(baseline.documented.map(owner => [sourceContractKey(owner), owner]));
  for (const relocation of relocations) {
    oldOwners.set(sourceContractKey({ ...relocation, module: relocation.toModule }),
      oldOwners.get(sourceContractKey(relocation)));
  }
  const changes = [
    ...next.documented.filter(owner => requested.has(sourceContractKey(owner))).map(owner => ({
      before: oldOwners.get(sourceContractKey(owner)) ?? null,
      after: owner,
    })),
    ...(request.removals ?? []).map(removal => ({ before: oldOwners.get(sourceContractKey(removal)), after: null })),
  ];
  assert.equal(readFileSync(file, 'utf8'), before, 'Source-contract baseline changed during preparation');
  const temporary = `${file}.${process.pid}.tmp`;
  let created = false;
  try {
    writeFileSync(temporary, `${JSON.stringify(next, null, 2)}\n`, { flag: 'wx' });
    created = true;
    renameSync(temporary, file);
  } finally {
    if (created) rmSync(temporary, { force: true });
  }
  console.log(JSON.stringify({ sourceContractChanges: changes }, null, 2));
}
