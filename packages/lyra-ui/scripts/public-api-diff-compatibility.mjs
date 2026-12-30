import { findTopLevelOpeningParen, sameValue } from './public-api-diff-entries.mjs';
import { matchingIndex } from './public-api-diff-types.mjs';
import {
  isFrameworkWriteOverrideWidening,
  isHeritageSpecialization,
  isHeritageWidening,
  isParameterWidening,
  propertyAccessBump,
  resetRelocationSpellings,
  typeChangeBump,
  typeAtoms,
} from './public-api-diff-widening.mjs';

export const BUMP_RANK = Object.freeze({ none: 0, patch: 1, minor: 2, major: 3 });
const VALID_BUMPS = new Set(Object.keys(BUMP_RANK));

/** Signature text identifies overloads, but a compatible replacement keeps the same callable.
 * Match complete records one-to-one, so widening parameters cannot hide metadata or return breaks.
 */
function alignCompatibleCallables(before, after, baseline, current) {
  const groups = (entries, other) => {
    const result = new Map();
    for (const [id, entry] of Object.entries(entries)) {
      const marker = /:(?:method|overload):/.exec(id);
      if (other[id] || !marker || entry.semantic !== 'presence' || !id.endsWith(')')) continue;
      const start = marker.index + marker[0].length;
      const opening = findTopLevelOpeningParen(id.slice(start));
      if (opening < 0) continue;
      const family = id.slice(0, start + opening);
      result.set(id, { family, members: { '': entry } });
    }
    if (!result.size) return result;
    // A parameter widening can change signatures on many elements at once. Collect
    // all changed overloads' subentries in one pass over the snapshot.
    for (const [key, entry] of Object.entries(entries)) {
      for (let i = key.indexOf('):'); i !== -1; i = key.indexOf('):', i + 2)) {
        const end = i + 1;
        const group = result.get(key.slice(0, end));
        if (group) group.members[key.slice(end)] = entry;
      }
    }
    return result;
  };
  const oldGroups = groups(before, after);
  if (!oldGroups.size) return after;
  const newGroups = groups(after, before);
  const candidates = new Map();
  for (const [id, old] of oldGroups) {
    if (newGroups.has(id)) continue;
    const matches = [];
    for (const [nextId, next] of newGroups) {
      if (oldGroups.has(nextId) || old.family !== next.family) continue;
      const compatible = Object.entries(old.members).every(([suffix, entry]) => {
        const replacement = next.members[suffix];
        return replacement && replacement.semantic === entry.semantic
          && (sameValue(entry.value, replacement.value)
            || (entry.semantic === 'parameters' && suffix === ':parameters'
              && isParameterWidening(entry.value, replacement.value, baseline, current)));
      });
      if (compatible) matches.push(nextId);
    }
    candidates.set(id, matches);
  }
  const owners = new Map();
  const assign = (id, seen) => {
    for (const candidate of candidates.get(id) ?? []) {
      if (seen.has(candidate)) continue;
      seen.add(candidate);
      const owner = owners.get(candidate);
      if (!owner || assign(owner, seen)) { owners.set(candidate, id); return true; }
    }
    return false;
  };
  for (const id of candidates.keys()) assign(id, new Set());
  if (!owners.size) return after;
  const aligned = { ...after };
  for (const [nextId, id] of owners) {
    for (const [suffix, entry] of Object.entries(newGroups.get(nextId).members)) {
      delete aligned[`${nextId}${suffix}`];
      aligned[`${id}${suffix}`] = entry;
    }
  }
  return aligned;
}

/** Compare a plain property's existing type/readonly surface with an explicit accessor surface.
 * Property-only comparisons retain their established type-widening policy. Optional properties,
 * object projections and incomplete records keep their conservative diff: reconstructing their
 * read contract from normalized text can lose undefined/function-return union precedence. */
function alignPropertyAccess(before, after) {
  const ids = new Set([...Object.entries(before), ...Object.entries(after)]
    .filter(([, entry]) => entry.semantic === 'property-access').map(([id]) => id));
  const align = (entries) => {
    let aligned = entries;
    for (const id of ids) {
      const entry = entries[id];
      if (entry?.semantic !== 'type' || typeof entry.value !== 'string' || !id.endsWith(':type')) continue;
      const base = id.slice(0, -':type'.length);
      const readonly = entries[`${base}:readonly`];
      if (entries[base]?.semantic !== 'presence' || readonly?.semantic !== 'readonly'
        || typeof readonly.value !== 'boolean' || entries[`${base}:optional`]?.value !== false) continue;
      if (aligned === entries) aligned = { ...entries };
      aligned[id] = { ...entry, semantic: 'property-access', value: {
        read: entry.value,
        write: readonly.value ? null : entry.value,
      } };
    }
    return aligned;
  };
  return { before: align(before), after: align(after) };
}

/** A member from an interface has no `declaration` entry, because a class may override it with a
 * field or an accessor. Its absence is compatible while the member itself is still there. */
function lacksDeclarationOnly(id, entry, other) {
  return entry.semantic === 'declaration' && Boolean(other[id.slice(0, -':declaration'.length)]);
}

// One invocation can reach the same declaration through hundreds of exports. Reset between
// comparisons so callers may mutate snapshots between runs without retaining a stale result.
let declarationBumpCache = new WeakMap();

let declarationOrigins = { forward: new Map(), conflicts: new Set() };
let dependencyTopologyBumps = new Map();
function declarationContractBump(before, after, baseline, current, identity) {
  const scopedReview = reviewedDeclaration !== undefined && identity === reviewedDeclaration;
  // Contracts are interned by shape. Another declaration can share both hashes without
  // sharing this review, so its cached result must stay independent.
  const cacheable = !scopedReview && before && after && typeof before === 'object' && typeof after === 'object';
  const cache = cacheable ? declarationBumpCache.get(before) : undefined;
  const cached = cache?.get(after);
  if (cached) return cached;
  const originalBefore = before;
  const originalAfter = after;
  const finish = (bump) => {
    if (cacheable) {
      const entries = cache ?? new WeakMap();
      entries.set(originalAfter, bump);
      declarationBumpCache.set(originalBefore, entries);
    }
    return bump;
  };
  const frameworkMap = 'subpath-export:./framework-types:LyraComponentTypeMap:contract';
  const isFrameworkMap = baseline?.contracts?.[baseline.entries[frameworkMap]?.value] === before
    && current?.contracts?.[current.entries[frameworkMap]?.value] === after;
  ({ before, after } = alignPropertyAccess(before ?? {}, after ?? {}));
  after = alignCompatibleCallables(before, after, baseline, current);
  let bump = 'none';
  const ids = new Set([...Object.keys(before ?? {}), ...Object.keys(after ?? {})]);
  for (const id of ids) {
    const beforeEntry = before?.[id];
    const afterEntry = after?.[id];
    if ((!reviewedDeclaration || scopedReview) && beforeEntry && !sameValue(beforeEntry.value, afterEntry?.value)
      && isReviewedMemberChange(id, before, after)) continue;
    if (!beforeEntry) {
      if (!lacksDeclarationOnly(id, afterEntry, before)) bump = maxBump(bump, 'minor');
    }
    else if (!afterEntry) {
      if (lacksDeclarationOnly(id, beforeEntry, after)) continue;
      if (isFrameworkMap && isFrameworkFirstEventMap(id, before, after)) {
        bump = maxBump(bump, 'minor');
        continue;
      }
      return finish('major');
    } else if (!sameValue(beforeEntry.value, afterEntry.value)) {
      if (isFrameworkMap && isFrameworkWriteOverrideWidening(id, beforeEntry.value, afterEntry.value, baseline, current)) {
        bump = maxBump(bump, 'minor');
        continue;
      }
      // The generated map uses never for a component with no CSS custom property or event names.
      if (isFrameworkMap && /^:property:lr-[a-z0-9-]+:property:(?:cssNames|eventNames):type$/.test(id)
        && beforeEntry.value === 'never' && typeof afterEntry.value === 'string'
        && [...typeAtoms(afterEntry.value)].every((atom) => (id.endsWith(':cssNames:type')
          ? /^'--lr-[a-z0-9-]+'$/ : /^'lr-[a-z0-9-]+'$/).test(atom))) {
        bump = maxBump(bump, 'minor');
        continue;
      }
      bump = maxBump(
        bump,
        changedBump(afterEntry, beforeEntry.value, afterEntry.value, baseline, current,
          (name) => Boolean(after[`:property:${name}`]), id),
      );
    }
  }
  return finish(bump);
}

/** The generated framework map spells a component with no events as `events: {}` and gives it
 * its event map once it has one. Dropping the empty object literal's shape for that named map is
 * the first-event counterpart of the `never` -> names transition, not a removal. */
function isFrameworkFirstEventMap(id, before, after) {
  const match = /^(:property:lr-[a-z0-9-]+:property:events):type-kind$/.exec(id);
  if (!match || before[id]?.value !== 'object') return false;
  const prefix = `${match[1]}:property:`;
  return !Object.keys(before).some((key) => key.startsWith(prefix))
    && typeof after[`${match[1]}:type`]?.value === 'string'
    && /^Lyra[A-Za-z0-9]*EventMap$/.test(after[`${match[1]}:type`].value);
}

// Member-level reviewed exceptions active while a reviewed change is re-evaluated. Each accepts
// one contract member's exact before -> after value (after `null` for a removal, which also
// accepts the removal of that member's own sub-entries).
let reviewedMemberChanges = [];

let reviewedDeclaration;
function isReviewedMemberChange(id, before, after) {
  for (const accepted of reviewedMemberChanges) {
    const exact = id === accepted.key;
    const nested = !exact && accepted.after === null && id.startsWith(`${accepted.key}:`)
      && before[accepted.key] && !after[accepted.key];
    if (!exact && !nested) continue;
    if (nested) {
      if (after[id] !== undefined) continue;
    } else if (!exactValue(before[id]?.value ?? null, accepted.before)
      || !exactValue(after[id]?.value ?? null, accepted.after)) continue;
    accepted.used = true;
    return true;
  }
  return false;
}

/** Physical graph identities remain distinct within each snapshot. Only an unchanged public
 * export can establish correspondence across snapshots, and aliases must agree one-to-one. */
function publicOriginCorrespondence(baseline, current) {
  const proposed = new Map();
  const reverse = new Map();
  for (const [route, before] of Object.entries(baseline.publicOrigins ?? {})) {
    const after = current.publicOrigins?.[route];
    const beforeExport = baseline.entries[route];
    const afterExport = current.entries[route];
    if (!after || beforeExport?.semantic !== 'export' || afterExport?.semantic !== 'export'
      || !sameValue(beforeExport.value, afterExport.value)) continue;
    // A move needs edge evidence from both snapshots; legacy metadata cannot prove it.
    if (before !== after && (!baseline.dependencyTopology || !current.dependencyTopology)) continue;
    if (!proposed.has(before)) proposed.set(before, new Set());
    if (!reverse.has(after)) reverse.set(after, new Set());
    proposed.get(before).add(after);
    reverse.get(after).add(before);
  }
  const forward = new Map();
  const conflicts = new Set();
  for (const [before, targets] of proposed) {
    const [after] = targets;
    if (targets.size !== 1 || reverse.get(after).size !== 1) conflicts.add(before);
    else forward.set(before, after);
  }
  // An unexported declaration has no route to anchor it, but a move between internal modules
  // leaves one identity that exists only before and one that exists only after under the same
  // declaration path. Pair those when the path is unique on both sides; the pair's contracts and
  // edges are then compared exactly like a public relocation, so any shape change still counts.
  if (baseline.dependencyTopology && current.dependencyTopology) {
    const declarationPath = (identity) => identity.slice(identity.indexOf('#') + 1);
    const onlyIn = (left, right) => {
      const byPath = new Map();
      for (const identity of Object.keys(left)) {
        if (Object.hasOwn(right, identity) || forward.has(identity) || reverse.has(identity)
          || conflicts.has(identity)) continue;
        const group = byPath.get(declarationPath(identity)) ?? [];
        group.push(identity);
        byPath.set(declarationPath(identity), group);
      }
      return byPath;
    };
    const removed = onlyIn(baseline.dependencyTopology, current.dependencyTopology);
    const added = onlyIn(current.dependencyTopology, baseline.dependencyTopology);
    for (const [pathKey, [before, ...otherBefore]] of removed) {
      const [after, ...otherAfter] = added.get(pathKey) ?? [];
      if (after && otherBefore.length === 0 && otherAfter.length === 0) forward.set(before, after);
    }
  }
  return { forward, conflicts };
}

/** Compare each declaration's direct edges once, even when many public roots share it. */
function dependencyTopologyBump(identity, baseline, current) {
  if (!baseline.dependencyTopology || !current.dependencyTopology) return 'none';
  if (dependencyTopologyBumps.has(identity)) return dependencyTopologyBumps.get(identity);
  const translated = (value) => declarationOrigins.forward.get(value) ?? value;
  const beforeEdges = baseline.dependencyTopology[identity];
  const afterEdges = current.dependencyTopology[translated(identity)];
  let bump = 'major';
  if (beforeEdges && afterEdges) {
    const afterSet = new Set(afterEdges.map((edge) => JSON.stringify(edge)));
    const lost = beforeEdges.filter(([reference, target]) =>
      !afterSet.has(JSON.stringify([reference, translated(target)])));
    if (!lost.length) {
      bump = afterEdges.length > beforeEdges.length ? 'minor' : 'none';
      dependencyTopologyBumps.set(identity, bump);
      return bump;
    }
    // A dropped edge is explained when nothing else now answers to the target's name (a
    // same-named replacement is a rewiring and stays breaking) and the target is either a deleted
    // internal declaration or one that still exists, e.g. now reached through a base class.
    // A target that still exists stays checked by the reachable-contract comparison, which
    // fails when it is no longer reachable at all.
    // Any edge that replaces a dropped one must lead to a declaration the baseline did not have;
    // re-pointing at an existing declaration, however it is spelled, is a rewiring.
    const beforeSet = new Set(beforeEdges.map(([reference, target]) => JSON.stringify([reference, translated(target)])));
    // Each comparison has its own correspondence. Only build this index if an edge was lost.
    declarationOrigins.targets ??= new Set(declarationOrigins.forward.values());
    const rewired = afterEdges.some((edge) => !beforeSet.has(JSON.stringify(edge))
      && (Object.hasOwn(baseline.dependencyTopology, edge[1]) || declarationOrigins.targets.has(edge[1])));
    const afterPaths = new Set(afterEdges.map(([, target]) => declarationPathKey(target)));
    if (!rewired && lost.every(([, target]) => !afterPaths.has(declarationPathKey(target))
      && (isRetiredInternalDeclaration(target, baseline, current)
        || Object.hasOwn(current.dependencyTopology, translated(target))))) {
      bump = afterEdges.length > beforeEdges.length - lost.length ? 'minor' : 'none';
    }
  }
  dependencyTopologyBumps.set(identity, bump);
  return bump;
}

function declarationPathKey(identity) {
  return String(identity).slice(String(identity).indexOf('#') + 1);
}

/** A declaration no public route ever named, which the current package no longer declares at
 * all and which no relocation explains. Consumers could only observe it through the public
 * declarations that referenced it, and those are compared on their own. */
function isRetiredInternalDeclaration(identity, baseline, current) {
  if (!baseline.dependencyTopology || !current.dependencyTopology) return false;
  if (declarationOrigins.forward.has(identity) || declarationOrigins.conflicts.has(identity)) return false;
  if (Object.hasOwn(current.dependencyTopology ?? {}, identity)) return false;
  return !Object.values(baseline.publicOrigins ?? {}).includes(identity);
}

/** Explain a changed reachable fingerprint using full declaration contracts and direct edges.
 * Older snapshots without retained closures keep their conservative count-based fallback. */
function dependencyContractBump(before, after, baseline, current) {
  const beforeDefinition = baseline?.dependencies?.[before];
  const afterDefinition = current?.dependencies?.[after];
  if (!beforeDefinition || !afterDefinition) return 'major';

  const beforeReachable = beforeDefinition.reachable
    ?? baseline?.reachableClosures?.[beforeDefinition.reachableId];
  const afterReachable = afterDefinition.reachable
    ?? current?.reachableClosures?.[afterDefinition.reachableId];
  if (!beforeReachable || !afterReachable) {
    // A snapshot produced before the `reachable` map existed -- comparing against an older
    // published baseline. Degrade to the count rule rather than failing or silently passing.
    const beforeCount = beforeDefinition.edgeCount;
    const afterCount = afterDefinition.edgeCount;
    if (typeof beforeCount !== 'number' || typeof afterCount !== 'number') return 'major';
    return afterCount > beforeCount ? 'minor' : 'major';
  }

  // Explain the changed fingerprint declaration by declaration, and classify each on its own
  // merits. This is the whole point of retaining the map: an edge digest embeds both endpoints'
  // CONTRACT hashes, so adding a member to any reachable declaration rewrites the fingerprint while
  // leaving the edge count untouched -- indistinguishable, by count alone, from a rewiring that
  // dropped something. Counting could only answer `major`, which made every additive release read
  // as breaking.
  let bump = 'none';
  const translated = (identity) => declarationOrigins.forward.get(identity) ?? identity;
  const matched = new Set();
  const identities = Object.keys(beforeReachable);
  if (beforeDefinition.root) identities.push(beforeDefinition.root);
  for (const identity of identities) {
    if (declarationOrigins.conflicts.has(identity)) return 'major';
    const target = translated(identity);
    if (identity === beforeDefinition.root && target !== afterDefinition.root) return 'major';
    // A deleted internal declaration has no edges of its own left to compare; the edges that
    // referenced it are compared on the declarations that held them.
    if (identity !== beforeDefinition.root && target === identity && afterReachable[identity] === undefined
      && isRetiredInternalDeclaration(identity, baseline, current)) continue;
    // Include the root's edges even though it is excluded from the interned reachable map.
    // Otherwise rewiring a signature could preserve its complete reachable declaration set.
    bump = maxBump(bump, dependencyTopologyBump(identity, baseline, current));
    if (bump === 'major') return bump;
    if (identity === beforeDefinition.root) continue;
    const beforeContract = beforeReachable[identity];
    const afterContract = afterReachable[target];
    // No longer reachable: a consumer's type could have depended on it.
    if (afterContract === undefined) return 'major';
    matched.add(target);
    if (beforeContract === afterContract) continue;
    // Same declaration, different shape -- exactly what declarationContractBump() decides, and the
    // reason a reachable-but-unexported type narrowing is still caught here. It has no entry of its
    // own in the diff, so this is the only place it can surface.
    bump = maxBump(
      bump,
      declarationContractBump(
        baseline?.contracts?.[beforeContract],
        current?.contracts?.[afterContract],
        baseline,
        current,
        identity === target ? identity : undefined,
      ),
    );
  }
  if (Object.keys(afterReachable).some((identity) => !matched.has(identity))) {
    bump = maxBump(bump, 'minor');
  }
  return bump;
}

function changedBump(entry, before, after, baseline, current, ownProperty = () => false, id = '') {
  if (entry.semantic === 'property-access') return propertyAccessBump(before, after, baseline, current);
  if (entry.semantic === 'declaration-contract-ref') {
    const beforeContract = baseline?.contracts?.[before];
    const afterContract = current?.contracts?.[after];
    if (!beforeContract || !afterContract) return 'major';
    return declarationContractBump(beforeContract, afterContract, baseline, current);
  }
  if (entry.semantic === 'dependency-contract-ref') {
    return dependencyContractBump(before, after, baseline, current);
  }
  if (entry.semantic === 'order') return conditionOrderBump(id, before, after, baseline, current);
  if (entry.semantic === 'parameters' && isParameterWidening(before, after, baseline, current)) return 'minor';
  if (entry.semantic === 'type' && typeof before === 'string' && typeof after === 'string') {
    return typeChangeBump(id, before, after, baseline, current);
  }
  if (entry.semantic === 'heritage' && (isHeritageSpecialization(before, after)
    || isHeritageWidening(before, after, ownProperty))) return 'minor';
  if (entry.semantic === 'optional' && before === false && after === true) return 'minor';
  if (entry.semantic === 'readonly' && before === true && after === false) return 'minor';
  if (entry.semantic === 'privacy' && before === 'protected' && after === 'public') return 'minor';
  return 'major';
}

/** A new condition is additive when the previous ones keep their order, TypeScript does not reach it
 * before `types`, and it serves a file the route already had or every value the route exports. */
function conditionOrderBump(id, before, after, baseline, current) {
  if (!sameValue(after.filter((key) => before.includes(key)), before)) return 'major';
  const [, specifier, parents] = /^package-export:(.*):([^:]*):condition-order$/.exec(id);
  const added = after.filter((key) => !before.includes(key));
  if (parents !== 'root' || added.some((key) => after.indexOf(key) < after.indexOf('types'))) return 'major';
  const route = `subpath-export:${specifier}:`;
  const values = Object.entries(baseline.entries).filter(([key, entry]) => key.startsWith(route)
    && entry.semantic === 'export' && entry.value.kind === 'value').map(([key]) => key.slice(route.length))
    .filter((name) => !name.includes(':'));
  const files = before
    .filter((key) => key !== 'types')
    .map((key) => baseline.entries[`package-export:${specifier}:${key}`]?.value)
    // A nested condition has no file of its own, and a declaration file never stands for a runtime entry.
    .filter((file) => file !== undefined && !/\.d\.[cm]?ts$/u.test(file));
  return added.every((key) => {
    const target = current.entries[`package-export:${specifier}:${key}`]?.value;
    if (key === 'types') return after.indexOf('types') === 0 && typeof target === 'string' && /\.d\.[cm]?ts$/u.test(target);
    return files.includes(target)
      // `export *` does not pass on a default export.
      || (files.includes(current.runtimeForwards?.[target]) && !values.includes('default'))
      || (values.length > 0 && values.every((name) =>
        current.entries[`${route}${key}:${name}`]?.value.kind === 'value'));
  }) ? 'minor' : 'major';
}

/** Single-key export routes omit `:condition-order`; recover their prior key(s) when a second condition appears. */
function addedConditionOrderBump(id, after, baseline, current) {
  const match = /^package-export:(.*):([^:]*):condition-order$/.exec(id);
  if (!match) return 'minor';
  const [, specifier, parents] = match;
  const prefix = parents === 'root'
    ? `package-export:${specifier}:`
    : `package-export:${specifier}:${parents}.`;
  const prior = [];
  for (const key of Object.keys(baseline.entries)) {
    if (!key.startsWith(prefix) || key.endsWith(':condition-order') || key.endsWith(':wildcard')) continue;
    const head = key.slice(prefix.length).split('.')[0];
    if (head && !prior.includes(head)) prior.push(head);
  }
  return prior.length > 0 ? conditionOrderBump(id, prior, after, baseline, current) : 'minor';
}

/** Members that an application must now add to the objects it passes in. The contract comparison
 * calls every new member additive, which holds only for the objects that Lyra creates. */
function requiredInputMembers(baseline, current) {
  const changes = [];
  for (const [identity, contract] of Object.entries(baseline.inputContracts ?? {})) {
    const target = declarationOrigins.forward.get(identity) ?? identity;
    const nextContract = current.inputContracts?.[target];
    if (!nextContract || nextContract === contract) continue;
    const before = baseline.contracts[contract];
    const after = current.contracts[nextContract];
    const members = Object.keys(after).filter((id) => after[id].semantic === 'optional')
      .map((id) => id.slice(0, -':optional'.length));
    for (const member of members) {
      if (before[member] || after[`${member}:optional`].value || member.endsWith(':index:index')) continue;
      const method = /^(.*:method:)(.*)$/s.exec(member);
      const opening = method ? findTopLevelOpeningParen(method[2]) : -1;
      // Only a path ending at the signature can be an overload. Its return members follow the closing parenthesis.
      if (opening > 0 && matchingIndex(method[2], opening) === method[2].length - 1
        && Object.keys(before).some((id) => id.startsWith(`${method[1]}${method[2].slice(0, opening + 1)}`))) continue;
      const parent = members.filter((other) => member.startsWith(`${other}:`))
        .reduce((longest, other) => (other.length > longest.length ? other : longest), '');
      // A member inside a new or replaced object is reported with that object.
      if ((parent && !before[parent])
        || !sameValue(before[`${parent}:type-kind`]?.value, after[`${parent}:type-kind`]?.value)) continue;
      changes.push({
        id: `required-input:${target}${member}`,
        surface: 'input-type',
        bump: 'major',
        kind: 'added',
        before: null,
        after: after[`${member}:type`]?.value ?? true,
        summary: `Added required ${member.slice(1)} to ${declarationPathKey(target)}, which applications create`,
      });
    }
  }
  return changes;
}

/** A finite union can keep exactly the same members when its spelling changes. A matching
 * set explains only the alias body, never a change to its other metadata or its dependencies. */
function samePublicLiteralAlias(id, before, after, baseline, current) {
  const separator = id.lastIndexOf(':');
  const field = id.slice(separator + 1);
  if (field !== 'type' && field !== 'contract') return false;
  const base = id.slice(0, separator);
  const origin = baseline.publicOrigins?.[base];
  const proof = baseline.literalAliasSets?.[base];
  if (!proof || origin !== current.publicOrigins?.[base] ||
      proof !== current.literalAliasSets?.[base]) return false;
  if (field === 'type') return before.semantic === 'type' && after.semantic === 'type';
  const old = baseline.contracts?.[before.value];
  const next = current.contracts?.[after.value];
  return old?.[':type']?.semantic === 'type' && next?.[':type']?.semantic === 'type' &&
    Object.keys(old).length === Object.keys(next).length &&
    Object.entries(old).every(([key, entry]) => key === ':type' || sameValue(entry, next[key]));
}

function prepareComparison(baseline, current) {
  declarationBumpCache = new WeakMap();
  declarationOrigins = publicOriginCorrespondence(baseline, current);
  resetRelocationSpellings(declarationOrigins.forward);
  dependencyTopologyBumps = new Map();
}

export function diffPublicApi(baseline, current) {
  prepareComparison(baseline, current);
  if (baseline.packageName !== current.packageName) {
    throw new Error(
      `Cannot compare different packages: ${baseline.packageName} and ${current.packageName}.`,
    );
  }
  const changes = [];
  const aligned = alignPropertyAccess(baseline.entries, current.entries);
  const currentEntries = alignCompatibleCallables(aligned.before, aligned.after, baseline, current);
  const ids = new Set([...Object.keys(aligned.before), ...Object.keys(currentEntries)]);
  for (const id of [...ids].sort()) {
    const beforeEntry = aligned.before[id];
    const afterEntry = currentEntries[id];
    if (!beforeEntry) {
      if (lacksDeclarationOnly(id, afterEntry, aligned.before)) continue;
      changes.push({
        id,
        surface: afterEntry.surface,
        bump: afterEntry.semantic === 'order'
          ? addedConditionOrderBump(id, afterEntry.value, baseline, current)
          : 'minor',
        kind: 'added',
        before: null,
        after: afterEntry.value,
        summary: `Added ${afterEntry.label}`,
      });
      continue;
    }
    if (!afterEntry) {
      if (lacksDeclarationOnly(id, beforeEntry, currentEntries)) continue;
      changes.push({
        id,
        surface: beforeEntry.surface,
        bump: 'major',
        kind: 'removed',
        before: beforeEntry.value,
        after: null,
        summary: `Removed ${beforeEntry.label}`,
      });
      continue;
    }
    if (!sameValue(beforeEntry.value, afterEntry.value)) {
      if (samePublicLiteralAlias(id, beforeEntry, afterEntry, baseline, current)) continue;
      changes.push({
        id,
        surface: afterEntry.surface,
        bump: changedBump(afterEntry, beforeEntry.value, afterEntry.value, baseline, current,
          (name) => Boolean(currentEntries[`${id.slice(0, id.lastIndexOf(':'))}:property:${name}`]), id),
        kind: 'changed',
        before: beforeEntry.value,
        after: afterEntry.value,
        summary: `Changed ${afterEntry.label}`,
      });
    }
  }
  changes.push(...requiredInputMembers(baseline, current));
  return changes;
}

function assertBump(value, label) {
  if (!VALID_BUMPS.has(value)) {
    throw new Error(`${label} must be one of ${[...VALID_BUMPS].join(', ')}; received ${value}.`);
  }
}

export function maxBump(...bumps) {
  for (const bump of bumps) assertBump(bump, 'bump');
  return bumps.reduce((highest, bump) => (BUMP_RANK[bump] > BUMP_RANK[highest] ? bump : highest), 'none');
}

export function minimumRequiredBump(changes) {
  let required = 'none';
  for (const change of changes) required = maxBump(required, change.bump);
  return required;
}

export function parseVersion(version, label) {
  const match = String(version).match(
    /^(0|[1-9]\d*)\.(0|[1-9]\d*)\.(0|[1-9]\d*)(?:-[0-9A-Za-z-]+(?:\.[0-9A-Za-z-]+)*)?(?:\+[0-9A-Za-z-]+(?:\.[0-9A-Za-z-]+)*)?$/,
  );
  if (!match) throw new Error(`${label} must be a semver version; received ${version}.`);
  return match.slice(1).map(Number);
}

export function versionBump(baselineVersion, currentVersion) {
  const before = parseVersion(baselineVersion, 'baselineVersion');
  const after = parseVersion(currentVersion, 'currentVersion');
  for (let index = 0; index < 3; index += 1) {
    if (after[index] < before[index]) {
      throw new Error(`currentVersion ${currentVersion} is older than baselineVersion ${baselineVersion}.`);
    }
    if (after[index] > before[index]) return ['major', 'minor', 'patch'][index];
  }
  return 'none';
}

export function evaluateSemverGate({
  changes,
  baselineVersion,
  currentVersion,
  changesetBump = 'none',
}) {
  assertBump(changesetBump, 'changesetBump');
  const required = minimumRequiredBump(changes);
  const declared = maxBump(versionBump(baselineVersion, currentVersion), changesetBump);
  return { required, declared, passes: BUMP_RANK[declared] >= BUMP_RANK[required] };
}

export function parseChangesetText(text) {
  const frontmatter = String(text).match(/^---\r?\n([\s\S]*?)\r?\n---(?:\r?\n|$)/)?.[1];
  if (!frontmatter) return new Map();
  const releases = [];
  const pattern = /^\s*(["']?)(@?[^"':\s]+(?:\/[^"':\s]+)?)\1\s*:\s*(major|minor|patch)\s*$/gm;
  for (const match of frontmatter.matchAll(pattern)) releases.push([match[2], match[3]]);
  return new Map(releases.sort(([left], [right]) => left.localeCompare(right)));
}

function stableValue(value) {
  if (Array.isArray(value)) return value.map(stableValue);
  if (value && typeof value === 'object') {
    return Object.fromEntries(
      Object.entries(value)
        .sort(([left], [right]) => left.localeCompare(right))
        .map(([key, child]) => [key, stableValue(child)]),
    );
  }
  return value;
}

function exactValue(left, right) {
  return JSON.stringify(stableValue(left)) === JSON.stringify(stableValue(right));
}

/** `*` is the only wildcard; every other character matches itself. */
function changeIdPattern(changeId) {
  return new RegExp(`^${changeId.split('*').map((part) => part.replace(/[\\^$.|?+()[\]{}]/g, '\\$&')).join('.*')}$`);
}

/** Re-evaluate one contract change with reviewed member changes accepted, so everything else in
 * the same contract is still classified normally. */
function reevaluateWithReviewedMembers(change, { baseline, current }) {
  const beforeEntry = baseline.entries[change.id];
  const afterEntry = current.entries[change.id];
  if (!beforeEntry || !afterEntry) return undefined;
  if (afterEntry.semantic === 'declaration-contract-ref') {
    const route = change.id.slice(0, -':contract'.length);
    const identity = baseline.publicOrigins?.[route];
    const oldContract = baseline.contracts?.[beforeEntry.value];
    const nextContract = current.contracts?.[afterEntry.value];
    if (!oldContract || !nextContract) return undefined;
    return declarationContractBump(oldContract, nextContract, baseline, current,
      identity === current.publicOrigins?.[route] ? identity : undefined);
  }
  if (afterEntry.semantic === 'dependency-contract-ref') {
    return dependencyContractBump(beforeEntry.value, afterEntry.value, baseline, current);
  }
  return undefined;
}

/**
 * Lower reviewed changes. A plain exception names one change exactly, with its exact before and
 * after values. A member exception instead lists contract members (`key`, exact `before`, exact
 * `after`, `null` meaning absent) and may use `*` in `changeId` to cover every route that reaches
 * the same declaration; each matching change is re-evaluated with only those members accepted,
 * so any other difference in that contract keeps its own classification. An optional declaration
 * names an exact public route whose origin must be the same in both snapshots. Its member review
 * applies only to that declaration, including when reached through another export. Both forms fail when
 * they no longer match, so a stale review cannot linger.
 */
export function applyReviewedExceptions(changes, config = { exceptions: [] }, snapshots = undefined) {
  if (!config || !Array.isArray(config.exceptions)) {
    throw new Error('Public API exception config must contain an exceptions array.');
  }
  const adjusted = changes.map((change) => ({ ...change }));
  const seenIds = new Set();
  for (const exception of config.exceptions) {
    if (!exception || typeof exception !== 'object') throw new Error('Each API exception must be an object.');
    for (const field of [
      'changeId',
      'requiredBump',
      'allowedBump',
      'reason',
      'reviewer',
      'reviewedOn',
    ]) {
      if (typeof exception[field] !== 'string' || exception[field].trim() === '') {
        throw new Error(`API exception ${exception.changeId ?? '(unknown)'} requires a non-empty ${field}.`);
      }
    }
    assertBump(exception.requiredBump, 'exception.requiredBump');
    assertBump(exception.allowedBump, 'exception.allowedBump');
    if (BUMP_RANK[exception.allowedBump] >= BUMP_RANK[exception.requiredBump]) {
      throw new Error(`API exception ${exception.changeId} must lower the required bump.`);
    }
    if (!/^\d{4}-\d{2}-\d{2}$/.test(exception.reviewedOn)) {
      throw new Error(`API exception ${exception.changeId} reviewedOn must use YYYY-MM-DD.`);
    }
    if (seenIds.has(exception.changeId)) {
      throw new Error(`Duplicate API exception for ${exception.changeId}.`);
    }
    seenIds.add(exception.changeId);
    const review = {
      reason: exception.reason,
      reviewer: exception.reviewer,
      reviewedOn: exception.reviewedOn,
      originalBump: exception.requiredBump,
    };
    if (exception.members !== undefined) {
      if (!Array.isArray(exception.members) || exception.members.length === 0
        || exception.members.some((member) => !member || typeof member.key !== 'string'
          || !Object.hasOwn(member, 'before') || !Object.hasOwn(member, 'after'))) {
        throw new Error(`API exception ${exception.changeId} members need key, before and after.`);
      }
      if (!snapshots) throw new Error(`API exception ${exception.changeId} needs the compared snapshots.`);
      const members = exception.members.map((member) => ({ ...member, used: false }));
      const pattern = changeIdPattern(exception.changeId);
      let applied = 0;
      const { baseline, current } = snapshots;
      const route = exception.declaration;
      const origin = typeof route === 'string' ? baseline.publicOrigins?.[route] : undefined;
      if (route !== undefined && (!origin || origin !== current.publicOrigins?.[route])) {
        throw new Error(`API exception ${exception.changeId} needs the same declaration on both public routes.`);
      }
      prepareComparison(baseline, current);
      reviewedDeclaration = origin;
      reviewedMemberChanges = members;
      try {
        for (const change of adjusted) {
          if (change.exception || change.kind !== 'changed' || change.bump !== exception.requiredBump
            || !pattern.test(change.id)) continue;
          const bump = reevaluateWithReviewedMembers(change, snapshots);
          if (bump === undefined || BUMP_RANK[bump] > BUMP_RANK[exception.allowedBump]) continue;
          change.bump = bump;
          change.exception = review;
          applied += 1;
        }
      } finally {
        reviewedDeclaration = undefined;
        reviewedMemberChanges = [];
        prepareComparison(baseline, current);
      }
      const unused = members.filter((member) => !member.used).map((member) => member.key);
      if (applied === 0 || unused.length > 0) {
        throw new Error(
          `Reviewed API exception ${exception.changeId} does not match the current API changes`
            + (unused.length ? ` (unused members: ${unused.join(', ')})` : '') + '; remove or update it.',
        );
      }
      continue;
    }
    const match = adjusted.find(
      (change) =>
        change.id === exception.changeId &&
        change.bump === exception.requiredBump &&
        exactValue(change.before, exception.before) &&
        exactValue(change.after, exception.after),
    );
    if (!match) {
      throw new Error(
        `Reviewed API exception ${exception.changeId} does not match any current API change; remove or update it.`,
      );
    }
    match.bump = exception.allowedBump;
    match.exception = review;
  }
  return adjusted;
}
