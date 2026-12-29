// Declarative ledger of Lyra-only public names that change across a major release, and the narrow
// projection the published migration CLI reads for its `--origin=lyra-v<major>` profiles.
//
// The authored source is scripts/fixtures/lyra-renames.json. It never stands alone: every rename
// and review entry must match a deprecation record in scripts/fixtures/component-metadata.json
// (through the inventory's `maturity.deprecations` or canonical `exportDeprecations`), and -- checked by
// check-migration-coverage.mjs only, so an incomplete ledger fails lint rather than every build --
// every deprecation scheduled for removal in the profile's alias-removal major must be named by
// exactly one entry (a rename or review entry for a member, a slotContent entry for a
// `slot-content` record, or a moduleReviews entry for a module contract). That pairing keeps the
// codemod, the deprecated alias metadata and the generated migration reference from drifting apart.
// Already removed events use retiredEvents instead: the coverage gate checks published policy
// history separately, while this module validates their absence and current replacement surface.

import {
  TAG_PATTERN,
  UNRELEASED_VERSION,
  compareText,
  compareVersions,
  formerNames,
  majorOf,
  parseVersion,
  unknownKeys,
  validateDefaultEntry,
  validateDetailEntry,
  validateDetailFieldEntry,
  validateGlobalEntry,
  validateModuleReviewEntry,
  validatePropertyChangeEntry,
  validateRenameEntry,
  validateRetiredEventEntry,
  validateReviewEntry,
  validateRulesList,
  validateSlotContentEntry,
} from './lyra-rename-ledger-entries.mjs';

export { compareVersions, formerNames } from './lyra-rename-ledger-entries.mjs';

const LYRA_RENAME_LEDGER_SCHEMA_VERSION = 1;

/** Every supported Lyra-to-Lyra rename profile. The ledger must contain exactly these, in order. */
const LYRA_RENAME_PROFILES = Object.freeze([
  Object.freeze({ origin: 'lyra-v21', fromMajor: 21, toMajor: 22, aliasRemovalMajor: 23 }),
  Object.freeze({ origin: 'lyra-v22', fromMajor: 22, toMajor: 23, aliasRemovalMajor: 24 }),
  Object.freeze({ origin: 'lyra-v25', fromMajor: 25, toMajor: 26, aliasRemovalMajor: 28 }),
  Object.freeze({ origin: 'lyra-v26', fromMajor: 26, toMajor: 27, aliasRemovalMajor: 29 }),
  Object.freeze({ origin: 'lyra-v31', fromMajor: 31, toMajor: 32, aliasRemovalMajor: 33 }),
  Object.freeze({ origin: 'lyra-v32', fromMajor: 32, toMajor: 33, aliasRemovalMajor: 34 }),
  Object.freeze({ origin: 'lyra-v38', fromMajor: 38, toMajor: 39, aliasRemovalMajor: 41 }),
]);

export const LYRA_RENAME_ORIGINS = Object.freeze(LYRA_RENAME_PROFILES.map((profile) => profile.origin));

/**
 * Names that are not owned by a single element. An event bubbles to listeners on any ancestor, a
 * `::part()` selector can reach an element through a class or an `exportparts` forward, and a
 * custom property inherits into every nested component. For these kinds the projection records
 * every component exposing each ledger name -- old names AND new names -- so the codemod can tell
 * a rename that keeps a listener's or declaration's reach from one that widens or narrows it.
 */
const EXPOSURE_KINDS = Object.freeze(['event', 'part', 'css-property']);

const SURFACE_SECTIONS = Object.freeze({
  attribute: 'attributes',
  property: 'properties',
  event: 'events',
  part: 'parts',
  'css-property': 'cssProperties',
  slot: 'slots',
  'css-state': 'cssStates',
  method: 'methods',
});

const moduleReviewKey = (entry) => [entry.kind, entry.module ?? '', entry.name].join('\u0000');
const PROFILE_LIST_KEYS = ['renames', 'defaults', 'detailChanges', 'detailFields', 'propertyChanges', 'retiredEvents', 'reviews', 'slotContent', 'moduleReviews', 'globals'];
const OPTIONAL_PROFILE_LISTS = ['propertyChanges', 'retiredEvents', 'detailFields', 'globals'];
const AUTHORED_PROFILE_KEYS = ['origin', 'fromMajor', 'toMajor', 'aliasRemovalMajor', ...PROFILE_LIST_KEYS, 'rules'];

const PROJECTED_PROFILE_KEYS = [...AUTHORED_PROFILE_KEYS, 'exposure'];

function isPlainObject(value) {
  return value !== null && typeof value === 'object' && !Array.isArray(value);
}

/** A ledger with every supported profile and no entries. */
export function emptyRenameLedger() {
  return {
    schemaVersion: LYRA_RENAME_LEDGER_SCHEMA_VERSION,
    profiles: LYRA_RENAME_PROFILES.map((header) => ({
      ...header,
      ...Object.fromEntries(PROFILE_LIST_KEYS.filter((list) => !['detailFields', 'globals'].includes(list)).map((list) => [list, []])),
    })),
  };
}

/** The packaged projection of {@link emptyRenameLedger}. */
export function emptyRenameProjection() {
  return {
    schemaVersion: LYRA_RENAME_LEDGER_SCHEMA_VERSION,
    profiles: emptyRenameLedger().profiles.map((profile) => ({
      ...profile,
      exposure: Object.fromEntries(EXPOSURE_KINDS.map((kind) => [kind, {}])),
    })),
  };
}

function entryLabel(origin, list, entry) {
  if (list === 'globals') return `${origin}: global ${entry?.kind} ${entry?.from}`;
  if (list === 'moduleReviews') return `${origin}: module review ${entry?.kind} ${entry?.module ?? ''} ${entry?.name}`;
  if (list === 'renames') return `${origin}: rename ${entry?.tag} ${entry?.kind} ${entry?.from}`;
  if (list === 'defaults') return `${origin}: default ${entry?.tag} ${entry?.attribute}`;
  if (list === 'retiredEvents') return `${origin}: retired event ${entry?.tag} ${entry?.event}`;
  if (list === 'detailChanges') return `${origin}: detail change ${entry?.tag} ${entry?.event}`;
  if (list === 'detailFields') return `${origin}: detail field ${entry?.tag} ${entry?.event} ${entry?.detailType}.${entry?.field}`;
  if (list === 'propertyChanges') return `${origin}: property change ${entry?.tag} ${entry?.property}`;
  if (list === 'slotContent') return `${origin}: slot content ${entry?.tag} ${JSON.stringify(entry?.slot ?? null)}`;
  return `${origin}: review ${entry?.tag} ${entry?.kind} ${JSON.stringify(entry?.name ?? null)}`;
}

function sortKey(list, entry) {
  if (list === 'moduleReviews') return moduleReviewKey(entry);
  if (list === 'globals') return [entry.kind, entry.from, entry.tag ?? (['export', 'retired-export', 'changed-export', 'retired-member', 'deprecated-member'].includes(entry.kind) ? entry.module : '')].join('\u0000');
  if (list === 'renames') return [entry.tag, entry.kind, entry.from].join('\u0000');
  if (list === 'defaults') return [entry.tag, entry.attribute].join('\u0000');
  if (list === 'detailChanges' || list === 'retiredEvents') return [entry.tag, entry.event].join('\u0000');
  if (list === 'detailFields') return [entry.tag, entry.event, entry.module, entry.detailType, entry.field].join('\u0000');
  if (list === 'propertyChanges') return [entry.tag, entry.property].join('\u0000');
  if (list === 'slotContent') return [entry.tag, entry.slot].join('\u0000');
  return [entry.tag, entry.kind, entry.name].join('\u0000');
}

/** kind -> name -> tags the projection must record as exposing that name. */
function requiredExposure(profile) {
  const required = new Map(EXPOSURE_KINDS.map((kind) => [kind, new Map()]));
  const need = (kind, name, tag) => {
    if (!required.has(kind)) return;
    const tags = required.get(kind).get(name) ?? new Set();
    if (tag) tags.add(tag);
    required.get(kind).set(name, tags);
  };
  for (const entry of profile.renames ?? []) {
    need(entry.kind, entry.from, entry.tag);
    need(entry.kind, entry.to, entry.tag);
  }
  for (const entry of profile.reviews ?? []) need(entry.kind, entry.name, entry.tag);
  for (const entry of profile.detailChanges ?? []) need('event', entry.event, entry.tag);
  for (const entry of profile.retiredEvents ?? []) {
    // The old owner no longer dispatches the name, but other components can still use it.
    need('event', entry.event, null);
    need('event', entry.replacement, entry.tag);
  }
  for (const entry of profile.propertyChanges ?? []) need('property', entry.property, entry.tag);
  return required;
}

function validateExposure(findings, profile) {
  const origin = profile.origin;
  if (!isPlainObject(profile.exposure)) {
    findings.push(`${origin}: exposure must be an object`);
    return;
  }
  const unknown = unknownKeys(profile.exposure, EXPOSURE_KINDS);
  if (unknown.length) findings.push(`${origin}: exposure has unknown kind(s) ${unknown.join(', ')}`);
  const required = requiredExposure(profile);
  for (const kind of EXPOSURE_KINDS) {
    const recorded = profile.exposure[kind];
    if (!isPlainObject(recorded)) {
      findings.push(`${origin}: exposure.${kind} must be an object`);
      continue;
    }
    for (const [name, tags] of Object.entries(recorded)) {
      if (!required.get(kind).has(name)) findings.push(`${origin}: exposure.${kind} records unreferenced name ${name}`);
      if (
        !Array.isArray(tags) ||
        !tags.every((tag) => typeof tag === 'string' && TAG_PATTERN.test(tag)) ||
        JSON.stringify(tags) !== JSON.stringify([...new Set(tags)].sort(compareText))
      ) {
        findings.push(`${origin}: exposure.${kind}.${name} must be a sorted, unique tag list`);
      }
    }
    for (const [name, tags] of required.get(kind)) {
      if (!Object.hasOwn(recorded, name)) {
        findings.push(`${origin}: exposure.${kind}.${name} is missing`);
        continue;
      }
      const recordedTags = new Set(recorded[name] ?? []);
      for (const tag of tags) {
        if (!recordedTags.has(tag)) findings.push(`${origin}: exposure.${kind}.${name} must include ${tag}`);
      }
    }
  }
}

/**
 * Schema validation shared by the authored ledger and its packaged projection. It needs no
 * inventory, so the published CLI can fail closed on a malformed projection.
 */
export function validateRenameLedgerShape(ledger, { projected = false, historicalReleaseMajor = null } = {}) {
  const findings = [];
  if (!isPlainObject(ledger)) return ['rename ledger must be an object'];
  const topKeys = projected ? ['schemaVersion', 'profiles'] : ['$comment', 'schemaVersion', 'profiles'];
  const unknownTop = unknownKeys(ledger, topKeys);
  if (unknownTop.length) findings.push(`rename ledger has unknown key(s) ${unknownTop.join(', ')}`);
  if (ledger.schemaVersion !== LYRA_RENAME_LEDGER_SCHEMA_VERSION) {
    findings.push(`rename ledger schemaVersion must be ${LYRA_RENAME_LEDGER_SCHEMA_VERSION}`);
  }
  if (!Array.isArray(ledger.profiles)) return [...findings, 'rename ledger profiles must be an array'];
  const origins = ledger.profiles.map((profile) => profile?.origin);
  // A verified published capture can predate the v25 profile even when its package version is
  // 25.x. The captured source and packed projection are compared byte-for-byte by the reader.
  const historicalCount = !Number.isInteger(historicalReleaseMajor) || historicalReleaseMajor < 22 ? 0
    : historicalReleaseMajor < 26 ? 2 : historicalReleaseMajor < 27 ? 3 : historicalReleaseMajor < 32 ? 4
      : historicalReleaseMajor < 33 ? 5 : historicalReleaseMajor < 39 ? 6 : 0;
  const expectedOrigins = historicalCount && JSON.stringify(origins) === JSON.stringify(LYRA_RENAME_ORIGINS.slice(0, historicalCount))
    ? LYRA_RENAME_ORIGINS.slice(0, historicalCount) : LYRA_RENAME_ORIGINS;
  if (JSON.stringify(origins) !== JSON.stringify(expectedOrigins)) {
    findings.push(`rename ledger profiles must be exactly ${expectedOrigins.join(', ')} in that order`);
  }

  for (const profile of ledger.profiles) {
    if (!isPlainObject(profile)) {
      findings.push('rename ledger profiles must be objects');
      continue;
    }
    const origin = String(profile.origin);
    const unknown = unknownKeys(profile, projected ? PROJECTED_PROFILE_KEYS : AUTHORED_PROFILE_KEYS);
    if (unknown.length) findings.push(`${origin}: unknown key(s) ${unknown.join(', ')}`);
    const header = LYRA_RENAME_PROFILES.find((candidate) => candidate.origin === profile.origin);
    if (header) {
      for (const field of ['fromMajor', 'toMajor', 'aliasRemovalMajor']) {
        if (profile[field] !== header[field]) findings.push(`${origin}: ${field} must be ${header[field]}`);
      }
    }
    for (const list of PROFILE_LIST_KEYS) {
      if (OPTIONAL_PROFILE_LISTS.includes(list) && profile[list] === undefined) continue;
      if (!Array.isArray(profile[list])) {
        findings.push(`${origin}: ${list} must be an array`);
        continue;
      }
      const seen = new Set();
      const keys = [];
      for (const entry of profile[list]) {
        const label = entryLabel(origin, list, entry);
        if (!isPlainObject(entry)) {
          findings.push(`${origin}: ${list} entries must be objects`);
          continue;
        }
        if (list !== 'moduleReviews' && list !== 'globals' && (typeof entry.tag !== 'string' || !TAG_PATTERN.test(entry.tag))) {
          findings.push(`${label}: tag must be an lr-* element name`);
        }
        if (list === 'globals') validateGlobalEntry(findings, label, entry);
        else if (list === 'moduleReviews') {
          validateModuleReviewEntry(findings, label, entry, projected);
          if (projected && majorOf(entry.removalNotBefore) !== profile.aliasRemovalMajor) {
            findings.push(`${label}: removalNotBefore must match the profile's aliasRemovalMajor`);
          }
        } else if (list === 'renames') validateRenameEntry(findings, label, entry, projected);
        else if (list === 'defaults') validateDefaultEntry(findings, label, entry, projected);
        else if (list === 'detailChanges') validateDetailEntry(findings, label, entry, projected);
        else if (list === 'detailFields') {
          validateDetailFieldEntry(findings, label, entry, projected);
        }
        else if (list === 'retiredEvents') {
          validateRetiredEventEntry(findings, label, entry, projected);
          if (projected && entry.since !== `${profile.toMajor}.0.0`) findings.push(`${label}: since must match the target major release`);
        }
        else if (list === 'propertyChanges') validatePropertyChangeEntry(findings, label, entry, projected);
        else if (list === 'slotContent') validateSlotContentEntry(findings, label, entry, projected);
        else validateReviewEntry(findings, label, entry, projected);
        const key = sortKey(list, entry);
        if (seen.has(key)) findings.push(`${label}: duplicate entry`);
        seen.add(key);
        keys.push(key);
      }
      if (JSON.stringify(keys) !== JSON.stringify([...keys].sort(compareText))) {
        findings.push(`${origin}: ${list} must be sorted by ${list === 'moduleReviews' ? 'kind, module and name' : list === 'globals' ? 'kind and name' : 'tag and name'}`);
      }
    }
    if (profile.rules !== undefined) validateRulesList(findings, origin, profile.rules);
    if (!Array.isArray(profile.renames) || !Array.isArray(profile.reviews)) continue;

    // A rename target that is itself renamed would make a second run rewrite the first run's
    // output. Unowned contexts (bubbling listeners, inherited custom properties) are tag-agnostic,
    // so the chain check spans every tag of the same kind.
    const sources = new Map();
    for (const entry of profile.renames) {
      const names = sources.get(entry.kind) ?? new Set();
      names.add(entry.from);
      sources.set(entry.kind, names);
    }
    for (const entry of profile.renames) {
      if (sources.get(entry.kind)?.has(entry.to)) {
        findings.push(`${entryLabel(origin, 'renames', entry)}: target ${entry.to} is itself renamed; rename directly to the final name`);
      }
    }
    const renamed = new Set(profile.renames.map((entry) => `${entry.tag}\u0000${entry.kind}\u0000${entry.from}`));
    for (const entry of profile.reviews) {
      if (renamed.has(`${entry.tag}\u0000${entry.kind}\u0000${entry.name}`)) {
        findings.push(`${entryLabel(origin, 'reviews', entry)}: a member is either renamed or reviewed, not both`);
      }
    }
    if (projected) validateExposure(findings, profile);
  }
  if (ledger.profiles.length >= 2) {
    const historicalFields = ledger.profiles[0]?.detailFields;
    const nextFields = ledger.profiles[1]?.detailFields;
    if ((Array.isArray(historicalFields) || Array.isArray(nextFields)) &&
      JSON.stringify(historicalFields ?? []) !== JSON.stringify(nextFields ?? [])) {
      findings.push('lyra-v21 and lyra-v22 detailFields must preserve the same verified field exposures');
    }
  }
  return findings;
}

function componentMap(inventory) {
  return new Map((inventory?.components ?? []).map((component) => [component.tag, component]));
}

function surfaceEntry(component, kind, name) {
  return (component?.surface?.[SURFACE_SECTIONS[kind]] ?? []).find((entry) => entry.name === name) ?? null;
}

function hasCurrentSuccessor(component, kind, name) {
  const seen = new Set();
  while (true) {
    const key = `${kind}\u0000${name}`;
    if (seen.has(key)) return false;
    seen.add(key);
    const member = surfaceEntry(component, kind, name);
    if (!member) return false;
    if (!member.deprecated) return true;
    const replacement = deprecationRecordFor(component, kind, name)?.replacement;
    if (!replacement || replacement.kind === 'component' || replacement.kind === 'host-css-property') return false;
    kind = replacement.kind;
    name = replacement.name;
  }
}

function deprecationRecords(component) {
  const records = [...(component?.maturity?.deprecations ?? [])];
  const componentRecord = component?.maturity?.deprecated;
  if (isPlainObject(componentRecord) && !records.some((record) => record.kind === 'component')) {
    records.push(componentRecord);
  }
  return records;
}

/** The deprecation record that retires `name`, including an attribute paired with a property record. */
function deprecationRecordFor(component, kind, name) {
  const records = deprecationRecords(component);
  if (kind === 'component') return records.find((record) => record.kind === 'component') ?? null;
  const direct = records.find((record) => record.kind === kind && record.name === name);
  if (direct || kind !== 'attribute') return direct ?? null;
  return records.find((record) => record.kind === 'property' && record.attribute === name) ?? null;
}

// Historical context is verified by the build-only reader. Keep this lookup dependency-free for
// the packed CLI; a missing context retains the existing current-source validation.
function historicalMember(context, tag, kind, name) {
  const key = JSON.stringify(['member', tag, kind, name]);
  return context?.records?.[key] ?? context?.records?.[context?.aliases?.[key]] ?? null;
}
/** Follows a retired replacement through later retirements to the name that is current today. */
function followReplacement(context, tag, replacement) {
  let current = replacement;
  for (let hops = 0; hops < 8 && isPlainObject(current); hops++) {
    const successor = (context?.successors ?? []).find((item) => item.key.tag === tag && item.key.kind === current.kind && item.key.name === current.name);
    if (successor) { current = successor.replacement; continue; }
    const historical = historicalMember(context, tag, current.kind, current.name);
    const next = historical?.state === 'retired' ? historical.policy?.replacement : null;
    if (!isPlainObject(next) || ['host-css-property', 'component'].includes(next.kind)) break;
    current = next;
  }
  return current;
}
/** Every step from a retired member's published replacement to the member that is current today. */
function replacementChain(context, tag, replacement) {
  const chain = [];
  let current = replacement;
  for (let hops = 0; hops < 9 && isPlainObject(current); hops++) {
    chain.push(current);
    const successor = (context?.successors ?? []).find((item) => item.key.tag === tag && item.key.kind === current.kind && item.key.name === current.name);
    const historical = historicalMember(context, tag, current.kind, current.name);
    const next = successor?.replacement ?? (historical?.state === 'retired' ? historical.policy?.replacement : null);
    if (!isPlainObject(next) || ['host-css-property', 'component'].includes(next.kind)) break;
    current = next;
  }
  return chain;
}
function historicalSourceComponent(context, tag, record = null) {
  const historical = record ?? historicalMember(context, tag, 'component', tag);
  if (historical?.state !== 'retired') return null;
  return historical.sourceComponent ?? context?.sourceComponents?.[tag] ?? null;
}
function historicalExport(context, entry) {
  return context?.records?.[JSON.stringify(['export', entry.kind, entry.module ?? null, entry.name])] ?? null;
}
function ownerFor(components, context, tag) {
  const current = components.get(tag);
  if (current) return current;
  return historicalSourceComponent(context, tag);
}
function policyFor(component, context, tag, kind, name) {
  return deprecationRecordFor(component, kind, name) ?? historicalMember(context, tag, kind, name)?.policy ?? null;
}
function replacementOwner(components, context, tag, kind, name) {
  const historical = historicalMember(context, tag, kind, name);
  return components.get(historical?.state === 'retired' ? historical.replacementOwner : tag);
}

function replacementMatches(component, kind, record, to) {
  const replacement = record?.replacement;
  if (!isPlainObject(replacement)) return false;
  if (replacement.kind === kind && replacement.name === to) return true;
  if (kind === 'attribute' && replacement.kind === 'property') {
    return surfaceEntry(component, 'property', replacement.name)?.attribute === to;
  }
  return false;
}

function isBooleanMember(entry) {
  return String(entry?.type ?? '').split('|').map((part) => part.trim()).includes('boolean');
}

/** nameKey(kind, name) -> the tags whose current surface has that name. */
function currentExposure(inventory) {
  const exposure = new Map();
  for (const component of inventory?.components ?? []) {
    for (const kind of EXPOSURE_KINDS) {
      for (const { name } of component.surface?.[SURFACE_SECTIONS[kind]] ?? []) {
        const key = nameKey(kind, name);
        exposure.set(key, (exposure.get(key) ?? new Set()).add(component.tag));
      }
    }
  }
  return exposure;
}

const UNMIRRORED_CLASSIFICATIONS = new Set(['conceptual-only', 'unsupported']);

/**
 * `${tag}\0${kind}\0${name}` -> the Web Awesome or Shoelace tag a Lyra member mirrors. A member is
 * mirrored when a counterpart mapping keeps its upstream name or rewrites an upstream member onto
 * it. An upstream event whose reviewed drift says that Lyra deliberately lacks it is not mirrored.
 * Mirrored names and their defaults never change, so no ledger entry may name one.
 */
export function mirroredMembers(inventory) {
  const upstreamComponents = new Map();
  for (const ecosystem of Object.values(inventory?.upstreams ?? {})) {
    for (const component of ecosystem?.components ?? []) upstreamComponents.set(component.tag, component);
  }
  const mirrored = new Map();
  for (const mapping of inventory?.mappings ?? []) {
    if (!mapping?.targetTag || UNMIRRORED_CLASSIFICATIONS.has(mapping.classification)) continue;
    const upstream = upstreamComponents.get(mapping.upstreamTag);
    for (const [kind, section] of Object.entries(SURFACE_SECTIONS)) {
      const rewrites = mapping.rewrites?.[section] ?? [];
      const renamedAway = new Set([
        ...rewrites.map((rule) => rule?.from),
        ...(mapping.drift ?? []).filter((entry) => entry.code === 'missing-event' && entry.section === section).map((entry) => entry.member),
      ]);
      const names = [
        ...rewrites.map((rule) => rule?.to).filter((name) => typeof name === 'string'),
        ...(upstream?.surface?.[section] ?? []).map((entry) => entry.name).filter((name) => !renamedAway.has(name))
          .map((name) => (kind === 'event' ? name.replace(/^(?:wa|sl)-/, 'lr-') : name)),
      ];
      for (const name of names) {
        const key = `${mapping.targetTag}\u0000${kind}\u0000${name}`;
        if (!mirrored.has(key)) mirrored.set(key, mapping.upstreamTag);
      }
    }
  }
  return mirrored;
}

/**
 * Cross-checks the authored ledger against the component inventory: every entry names a real,
 * deprecated, Lyra-only member whose policy record agrees with it. With `requireCoverage`, every
 * Lyra-only deprecation scheduled for the profile's alias-removal major must also be named by a
 * rename or review entry; check-migration-coverage.mjs asks for that, the build and CLI do not,
 * so an incomplete ledger fails lint without breaking every build. `sharedTokens` (the canonical
 * token names) keeps document-wide design tokens out of the per-component ledger.
 */
export function validateRenameLedger(ledger, { inventory, exportDeprecations = [], requireCoverage = false, sharedTokens = null, compatibilityContext = null, historicalReleaseMajor = null }) {
  const findings = validateRenameLedgerShape(ledger, { historicalReleaseMajor });
  if (findings.length) return findings;
  const components = componentMap(inventory);
  if (!Array.isArray(exportDeprecations)) return ['exportDeprecations must be an array'];
  if (!exportDeprecations.every(isPlainObject)) return ['exportDeprecations entries must be objects'];
  const moduleRecords = new Map(exportDeprecations.map((record) => [moduleReviewKey(record), record]));
  if (moduleRecords.size !== exportDeprecations.length) findings.push('exportDeprecations contains duplicate module records');
  const mirrored = mirroredMembers(inventory);
  const mirrorOf = (tag, kind, name) => mirrored.get(`${tag}\u0000${kind}\u0000${name}`) ?? null;

  for (const profile of ledger.profiles) {
    const origin = profile.origin;
    const covered = new Set();
    const release = `${profile.toMajor}.0.0`;
    const removalMajorMatches = (record) => majorOf(record?.removalNotBefore) === profile.aliasRemovalMajor;
    const checkRecordWindow = (label, record) => {
      if (!removalMajorMatches(record)) {
        findings.push(`${label}: its deprecation record must set removalNotBefore to ${profile.aliasRemovalMajor}.0.0`);
      }
      // An unreleased record ships in the next release. component-metadata.mjs accepts one only
      // while the current release is tagged, and requires removalNotBefore to preserve one full
      // subsequent major after the release that introduces the deprecation (aliasRemovalMajor =
      // toMajor + 2 when the next release is toMajor.0.0). The version bump stamps the released
      // version, which the comparison below then checks.
      if (record?.since === UNRELEASED_VERSION) return;
      const since = compareVersions(record?.since, release);
      if (since === null || since > 0) {
        findings.push(`${label}: its deprecation record must start no later than ${release} (since ${JSON.stringify(record?.since)})`);
      }
    };
    const checkLyraOnly = (label, tag, kind, name) => {
      const upstream = mirrorOf(tag, kind, name);
      if (upstream) findings.push(`${label}: ${name} mirrors ${upstream}; mirrored names never change`);
    };
    const checkSharedToken = (label, kind, name) => {
      if (kind === 'css-property' && sharedTokens?.has(name)) {
        findings.push(`${label}: ${name} is a canonical design token, not a component-owned custom property`);
      }
    };
    const presenceDefaults = new Set(
      ledger.profiles
        .filter((candidate) => candidate.toMajor <= profile.toMajor)
        .flatMap((candidate) => candidate.defaults)
        .filter((entry) => entry.value === true)
        .map((entry) => `${entry.tag}\u0000${entry.attribute}`),
    );
    // A presence default that completes an inverted rename preserves the retired name's default,
    // not the target's, so the target may be a mirrored name whose own default never changes.
    const inversionCompanions = new Set();

    for (const entry of profile.detailFields ?? []) {
      const label = entryLabel(origin, 'detailFields', entry);
      const component = ownerFor(components, compatibilityContext, entry.tag);
      if (!component) findings.push(`${label}: component is not in the inventory`);
      else if (!surfaceEntry(component, 'event', entry.event) && historicalMember(compatibilityContext, entry.tag, 'event', entry.event)?.state !== 'retired') {
        findings.push(`${label}: the event is not dispatched by ${entry.tag}`);
      }
    }

    for (const entry of profile.renames) {
      const label = entryLabel(origin, 'renames', entry);
      const component = ownerFor(components, compatibilityContext, entry.tag);
      if (!component) {
        findings.push(`${label}: component is not in the inventory`);
        continue;
      }
      covered.add(`${entry.tag}\u0000${entry.kind}\u0000${entry.from}`);
      checkLyraOnly(label, entry.tag, entry.kind, entry.from);
      checkSharedToken(label, entry.kind, entry.from);
      checkSharedToken(label, entry.kind, entry.to);
      const historical = historicalMember(compatibilityContext, entry.tag, entry.kind, entry.from);
      const retired = historical?.state === 'retired';
      const from = surfaceEntry(retired ? historicalSourceComponent(compatibilityContext, entry.tag, historical) : component, entry.kind, entry.from);
      const targetOwner = replacementOwner(components, compatibilityContext, entry.tag, entry.kind, entry.from);
      const to = surfaceEntry(targetOwner, entry.kind, entry.to);
      if (!from) findings.push(`${label}: the deprecated alias ${entry.from} is not on the public surface`);
      else if (!from.deprecated) findings.push(`${label}: the alias ${entry.from} is not marked deprecated in the manifest`);
      const record = policyFor(component, compatibilityContext, entry.tag, entry.kind, entry.from);
      // A retired alias's canonical name may itself have been removed by a later major. The rename
      // stays valid when that name lies on the recorded successor chain and the chain ends at a
      // current member, which the later profile reports.
      const chain = retired && record ? replacementChain(compatibilityContext, entry.tag, record.replacement) : [];
      const onChain = chain.some((step) => step.kind === entry.kind && step.name === entry.to);
      const last = chain.at(-1);
      const current = last ? surfaceEntry(targetOwner, last.kind, last.name) : null;
      const supersededLater = !to && onChain && Boolean(current) && !current.deprecated;
      if (!to && !supersededLater) findings.push(`${label}: the canonical name ${entry.to} is not on the public surface`);
      else if (to?.deprecated && !(retired && hasCurrentSuccessor(targetOwner, entry.kind, entry.to))) {
        findings.push(`${label}: the canonical name ${entry.to} is itself deprecated`);
      }
      if (!record) {
        findings.push(`${label}: no deprecation record retires ${entry.from}`);
      } else {
        checkRecordWindow(label, record);
        const chained = followReplacement(compatibilityContext, entry.tag, record.replacement);
        if (!replacementMatches(targetOwner, entry.kind, record, entry.to) && !(chained?.kind === entry.kind && chained.name === entry.to) && !onChain) {
          findings.push(`${label}: its deprecation record names a different replacement than ${entry.to}`);
        }
      }
      if ((entry.kind === 'attribute' || entry.kind === 'property') && from && to && isBooleanMember(from) && isBooleanMember(to)) {
        const toAttribute = entry.kind === 'attribute' ? entry.to : to.attribute;
        const preservesPresence = Boolean(toAttribute) && presenceDefaults.has(`${entry.tag}\u0000${toAttribute}`);
        if (entry.polarity === 'inverted') {
          // Absent must keep meaning what it meant: `from` defaulting to true matches `to`
          // defaulting to false; `from` defaulting to false needs `to` inserted where absent.
          if (to.default === true) findings.push(`${label}: an inverted rename must target a boolean that defaults to false`);
          if (from.default !== true && toAttribute) inversionCompanions.add(`${entry.tag}\u0000${toAttribute}`);
          if (from.default !== true && !preservesPresence) {
            findings.push(
              `${label}: ${entry.from} defaults to false, so the inverted rename needs a defaults entry inserting ${toAttribute ?? entry.to} where both are absent`,
            );
          }
        } else if (from.default === true && to.default !== true && !preservesPresence) {
          findings.push(
            `${label}: ${entry.from} defaults to true and ${entry.to} to false; declare "polarity": "inverted" or preserve the default with a defaults entry`,
          );
        }
      } else if (entry.polarity === 'inverted' && from && to) {
        findings.push(`${label}: an inverted rename must retire a boolean for a boolean`);
      }
    }

    for (const entry of profile.reviews) {
      const label = entryLabel(origin, 'reviews', entry);
      const component = ownerFor(components, compatibilityContext, entry.tag);
      if (!component) {
        findings.push(`${label}: component is not in the inventory`);
        continue;
      }
      covered.add(`${entry.tag}\u0000${entry.kind}\u0000${entry.name}`);
      if (entry.kind !== 'component') checkLyraOnly(label, entry.tag, entry.kind, entry.name);
      checkSharedToken(label, entry.kind, entry.name);
      const record = policyFor(component, compatibilityContext, entry.tag, entry.kind, entry.name);
      if (!record) findings.push(`${label}: no deprecation record retires ${JSON.stringify(entry.name)}`);
      else checkRecordWindow(label, record);
    }

    for (const entry of profile.detailChanges) {
      const label = entryLabel(origin, 'detailChanges', entry);
      const component = ownerFor(components, compatibilityContext, entry.tag);
      // A detail change keeps the event name, so it may record a mirrored event whose payload changed.
      if (!component) findings.push(`${label}: component is not in the inventory`);
      else if (!surfaceEntry(component, 'event', entry.event)) findings.push(`${label}: the event is not dispatched by ${entry.tag}`);
      else if (entry.mirror && !surfaceEntry(component, 'event', entry.mirror)) findings.push(`${label}: the mirror event is not dispatched by ${entry.tag}`);
    }

    for (const entry of profile.retiredEvents ?? []) {
      const label = entryLabel(origin, 'retiredEvents', entry);
      const component = ownerFor(components, compatibilityContext, entry.tag);
      if (!component) findings.push(`${label}: component is not in the inventory`);
      else {
        if (surfaceEntry(component, 'event', entry.event)) findings.push(`${label}: retired event is still dispatched by ${entry.tag}`);
        if (deprecationRecordFor(component, 'event', entry.event)) findings.push(`${label}: a retired event must not keep a current deprecation record`);
        const target = surfaceEntry(component, 'event', entry.replacement);
        if (!target || target.deprecated) findings.push(`${label}: replacement is not a current event on ${entry.tag}`);
        checkLyraOnly(label, entry.tag, 'event', entry.event);
      }
      const shared = !entry.sameDetail ? [] : [...components].filter(([tag, other]) => tag !== entry.tag &&
        [entry.event, entry.replacement].some((name) => surfaceEntry(other, 'event', name))).map(([tag]) => tag);
      if (shared.length) findings.push(`${label}: sameDetail needs two names that no other component dispatches, unlike ${shared.join(', ')}`);
    }

    for (const entry of profile.propertyChanges ?? []) {
      const label = entryLabel(origin, 'propertyChanges', entry);
      const component = ownerFor(components, compatibilityContext, entry.tag);
      if (!component) findings.push(`${label}: component is not in the inventory`);
      else {
        const historical = historicalMember(compatibilityContext, entry.tag, 'property', entry.property);
        const propertyOwner = historical?.state === 'retired'
          ? historical.sourceComponent ?? historicalSourceComponent(compatibilityContext, entry.tag, historical)
          : component;
        // A property change keeps its name, so it may record a mirrored member whose behavior moved
        // to its upstream meaning; only a `former` name has to be Lyra-only.
        if (!surfaceEntry(propertyOwner, entry.method ? 'method' : 'property', entry.property)) findings.push(`${label}: the ${entry.method ? 'method' : 'property'} is not on the public surface`);
        if (entry.attribute && !surfaceEntry(propertyOwner, 'attribute', entry.attribute)) findings.push(`${label}: the attribute is not on the public surface`);
        if (formerNames(entry).some((name) => surfaceEntry(propertyOwner, 'property', name))) findings.push(`${label}: the former property name is still on the public surface`);
        if ((entry.attributes ?? []).some((name) => surfaceEntry(propertyOwner, 'attribute', name))) findings.push(`${label}: a removed attribute is still on the public surface`);
      }
    }

    for (const entry of profile.slotContent) {
      const label = entryLabel(origin, 'slotContent', entry);
      const component = ownerFor(components, compatibilityContext, entry.tag);
      if (!component) {
        findings.push(`${label}: component is not in the inventory`);
        continue;
      }
      if (!surfaceEntry(component, 'slot', entry.slot)) findings.push(`${label}: the slot is not on the public surface`);
      // A `slot-content` deprecation record is migrated by this entry. When the record lists the
      // content that stays, the codemod must keep exactly that list, or its reports would disagree
      // with the documented deprecation.
      const record = policyFor(component, compatibilityContext, entry.tag, 'slot-content', entry.slot);
      if (!record) continue;
      covered.add(`${entry.tag}\u0000slot-content\u0000${entry.slot}`);
      if (Array.isArray(record.permittedContent) && JSON.stringify(entry.allow ?? null) !== JSON.stringify(record.permittedContent)) {
        findings.push(`${label}: its deprecation record permits ${record.permittedContent.join(', ')}; allow must list exactly those elements`);
      }
    }

    for (const entry of profile.defaults) {
      const label = entryLabel(origin, 'defaults', entry);
      const component = ownerFor(components, compatibilityContext, entry.tag);
      if (!component) {
        findings.push(`${label}: component is not in the inventory`);
        continue;
      }
      const attribute = surfaceEntry(component, 'attribute', entry.attribute);
      if (!attribute) {
        findings.push(`${label}: the attribute is not on the public surface`);
        continue;
      }
      if (!inversionCompanions.has(`${entry.tag}\u0000${entry.attribute}`)) checkLyraOnly(label, entry.tag, 'attribute', entry.attribute);
      if (entry.value === true && !isBooleanMember(attribute)) {
        findings.push(`${label}: presence insertion requires a boolean attribute`);
      }
      if (attribute.hasDefault && String(attribute.default) === String(entry.value)) {
        findings.push(`${label}: the value equals the current default, so there is nothing to preserve`);
      }
    }

    for (const entry of profile.globals ?? []) {
      const label = entryLabel(origin, 'globals', entry);
      if (entry.kind === 'part') {
        const component = ownerFor(components, compatibilityContext, entry.tag);
        // A part renamed outright is gone today; the published capture still records it. One published
        // after the last capture says `removed`, and must be gone.
        const published = compatibilityContext?.sourceComponents?.[entry.tag] ?? null;
        if (!component) findings.push(`${label}: component is not in the inventory`);
        else if (entry.removed) {
          if (surfaceEntry(component, 'part', entry.from)) findings.push(`${label}: the removed part is still on the public surface`);
        } else if (!surfaceEntry(component, 'part', entry.from) && !surfaceEntry(published, 'part', entry.from)) {
          findings.push(`${label}: the part is not on the public surface`);
        }
      } else if (entry.kind === 'attribute-selector') {
        const component = ownerFor(components, compatibilityContext, entry.tag);
        const attribute = component && surfaceEntry(component, 'attribute', entry.from);
        if (!component) findings.push(`${label}: component is not in the inventory`);
        else if (!attribute) findings.push(`${label}: the attribute is not on the public surface`);
        else if (attribute.reflects) findings.push(`${label}: the component still writes the attribute`);
      } else if (entry.kind === 'slot') {
        const component = ownerFor(components, compatibilityContext, entry.tag);
        if (!component) findings.push(`${label}: component is not in the inventory`);
        else if (surfaceEntry(component, 'slot', entry.from)) findings.push(`${label}: the slot is still on the public surface`);
      } else if (entry.kind === 'locale-key' && entry.tag) {
        if (!ownerFor(components, compatibilityContext, entry.tag)) findings.push(`${label}: component is not in the inventory`);
      } else if (entry.kind === 'css-property') {
        const stillThere = [...components.values()].some((component) => (component.surface?.cssProperties ?? [])
          .some((property) => entry.prefix ? property.name.startsWith(entry.from) : property.name === entry.from));
        if (stillThere) findings.push(`${label}: a component still exposes the custom property`);
      }
    }

    const coveredModules = new Set();
    for (const entry of profile.moduleReviews) {
      const label = entryLabel(origin, 'moduleReviews', entry);
      const key = moduleReviewKey(entry);
      coveredModules.add(key);
      const record = moduleRecords.get(key) ?? historicalExport(compatibilityContext, entry)?.policy;
      if (!record) findings.push(`${label}: no canonical exportDeprecations record`);
      else {
        checkRecordWindow(label, record);
        if (!record.replacement?.usage && !record.replacement?.name) findings.push(`${label}: canonical replacement is missing`);
      }
    }
    if (!requireCoverage) continue;
    for (const record of [...exportDeprecations, ...Object.values(compatibilityContext?.records ?? {}).filter(entry => entry.state === 'retired' && entry.key.scope === 'export').map(entry => entry.policy)]) {
      if (removalMajorMatches(record) && !coveredModules.has(moduleReviewKey(record))) {
        findings.push(`${origin}: ${record.kind} ${record.module ?? ''} ${record.name} is removed in ${profile.aliasRemovalMajor}.0.0 but has no moduleReviews entry`);
      }
    }
    // Converse direction: a Lyra-only alias scheduled for removal with this profile must be
    // migrated or reported, never silently left for the removal release to break. A mirrored
    // deprecation follows its upstream and is removed only when upstream's is.
    const coverageOwners = new Map((inventory?.components ?? []).map(component => [component.tag, deprecationRecords(component)]));
    for (const entry of Object.values(compatibilityContext?.records ?? {})) {
      if (entry.state !== 'retired' || entry.key.scope !== 'member') continue;
      coverageOwners.set(entry.key.tag, [...(coverageOwners.get(entry.key.tag) ?? []), entry.policy]);
    }
    for (const [tag, records] of coverageOwners) {
      const component = { tag };
      for (const record of records) {
        if (!removalMajorMatches(record)) continue;
        const keys = [[record.kind, record.kind === 'component' ? component.tag : record.name]];
        if (record.kind === 'property' && record.attribute) keys.push(['attribute', record.attribute]);
        for (const [kind, name] of keys) {
          if (kind !== 'component' && mirrorOf(component.tag, kind, name)) continue;
          if (!covered.has(`${component.tag}\u0000${kind}\u0000${name}`)) {
            findings.push(
              `${origin}: ${component.tag} ${kind} ${JSON.stringify(name)} is removed in ${profile.aliasRemovalMajor}.0.0 ` +
                `but has no ${kind === 'slot-content' ? 'slotContent' : 'rename or review'} entry`,
            );
          }
        }
      }
    }
  }
  return [...new Set(findings)];
}

/**
 * The validated, inventory-derived data the published CLI needs: the authored entries, the version
 * each entry starts in, review replacement text taken from the deprecation records, whether a
 * renamed attribute reflects, and which components expose each shared old and new name. The
 * multi-megabyte inventory itself never ships.
 */
export function projectRenameLedger(ledger, inventory, { exportDeprecations = [], compatibilityContext = null, historicalReleaseMajor = null } = {}) {
  const findings = validateRenameLedger(ledger, { inventory, exportDeprecations, compatibilityContext, historicalReleaseMajor });
  if (findings.length) throw new Error(`Invalid Lyra rename ledger: ${findings.join('; ')}`);
  const components = componentMap(inventory);
  const exposed = currentExposure(inventory);
  const moduleRecords = new Map(exportDeprecations.map((record) => [moduleReviewKey(record), record]));
  const projection = {
    schemaVersion: LYRA_RENAME_LEDGER_SCHEMA_VERSION,
    profiles: ledger.profiles.map((profile) => {
      const release = `${profile.toMajor}.0.0`;
      const exposure = Object.fromEntries(EXPOSURE_KINDS.map((kind) => [kind, {}]));
      for (const [kind, names] of requiredExposure(profile)) {
        for (const name of [...names.keys()].sort(compareText)) exposure[kind][name] = [...new Set([...(exposed.get(nameKey(kind, name)) ?? []), ...(compatibilityContext?.exposure?.[kind]?.[name] ?? [])])].sort(compareText);
      }
      // A rename target a later major removed from its owner (the validator accepts it only on the
      // recorded successor chain) still describes this profile's release, where the owner exposed
      // it; the later profile reports the removal.
      for (const entry of profile.renames) {
        const owners = exposure[entry.kind]?.[entry.to];
        if (owners && !owners.includes(entry.tag)) exposure[entry.kind][entry.to] = [...owners, entry.tag].sort(compareText);
      }
      const recordFor = (entry, kind, name) => policyFor(components.get(entry.tag), compatibilityContext, entry.tag, kind, name);
      return {
        origin: profile.origin,
        fromMajor: profile.fromMajor,
        toMajor: profile.toMajor,
        aliasRemovalMajor: profile.aliasRemovalMajor,
        renames: profile.renames.map((entry) => {
          const target = surfaceEntry(replacementOwner(components, compatibilityContext, entry.tag, entry.kind, entry.from), entry.kind, entry.to);
          const attribute = entry.kind === 'attribute' ? entry.to : target?.attribute;
          const preservesDefault = entry.polarity === 'inverted' && profile.defaults.some(
            (rule) => rule.tag === entry.tag && rule.attribute === attribute,
          );
          // The alias can ship before the default changes. Removing it before the companion
          // default applies would change the meaning of an explicitly set boolean in that release.
          // An unreleased record ships no later than `release` (see checkRecordWindow).
          const since = recordFor(entry, entry.kind, entry.from).since;
          const beforeRelease = since === UNRELEASED_VERSION || compareVersions(since, release) < 0;
          return {
            ...structuredClone(entry),
            since: preservesDefault && beforeRelease ? release : since,
            ...(entry.kind === 'attribute' ? { reflects: Boolean(target?.reflects) } : {}),
          };
        }),
        defaults: profile.defaults.map((entry) => ({ ...structuredClone(entry), since: release })),
        retiredEvents: (profile.retiredEvents ?? []).map((entry) => ({ ...structuredClone(entry), since: release })),
        detailChanges: profile.detailChanges.map((entry) => ({ ...structuredClone(entry), since: release })),
        ...(Array.isArray(profile.detailFields) ? { detailFields: profile.detailFields.map((entry) => structuredClone(entry)) } : {}),
        propertyChanges: (profile.propertyChanges ?? []).map((entry) => ({ ...structuredClone(entry), since: release })),
        ...(Array.isArray(profile.globals) ? { globals: profile.globals.map((entry) => structuredClone(entry)) } : {}),
        ...(Array.isArray(profile.rules) ? { rules: [...profile.rules] } : {}),
        reviews: profile.reviews.map((entry) => {
          const record = recordFor(entry, entry.kind, entry.name);
          const retired = historicalMember(compatibilityContext, entry.tag, entry.kind, entry.name);
          return {
            ...structuredClone(entry),
            replacement: String(record.replacement?.usage || record.replacement?.name),
            ...(retired?.state === 'retired' ? { removedIn: retired.removedIn } : {}),
            removalNotBefore: record.removalNotBefore,
            since: record.since,
          };
        }),
        slotContent: profile.slotContent.map((entry) => ({ ...structuredClone(entry), since: release })),
        moduleReviews: profile.moduleReviews.map((entry) => {
          const retired = historicalExport(compatibilityContext, entry);
          const record = moduleRecords.get(moduleReviewKey(entry)) ?? retired?.policy;
          return {
            ...structuredClone(entry),
            replacement: String(record.replacement.usage || record.replacement.name),
            ...(retired?.state === 'retired' ? { removedIn: retired.removedIn } : {}),
            since: record.since,
            removalNotBefore: record.removalNotBefore,
          };
        }),
        exposure,
      };
    }),
  };
  const shapeFindings = validateRenameLedgerShape(projection, { projected: true, historicalReleaseMajor });
  if (shapeFindings.length) throw new Error(`Invalid Lyra rename projection: ${shapeFindings.join('; ')}`);
  return projection;
}

function indexBy(entries, keyOf) {
  const index = new Map();
  for (const entry of entries) {
    const key = keyOf(entry);
    const list = index.get(key) ?? [];
    list.push(entry);
    index.set(key, list);
  }
  return index;
}

const ownerKey = (tag, kind, name) => `${tag}\u0000${kind}\u0000${name}`;
const nameKey = (kind, name) => `${kind}\u0000${name}`;

/**
 * Builds the lookup structure the codemod queries from a validated projection. Every question the
 * text rewriter asks -- "does this element rename this member?", "does renaming this listener
 * keep the set of events it hears?" -- is answered here, from data, so the scanner never
 * hard-codes a component.
 *
 * `lyraVersion`, when known, is the installed @aceshooting/lyra-ui version: entries that start in
 * a later release are left out (and listed in `skipped`), so a newer CLI never rewrites code
 * toward names the installed package does not have yet.
 */
export function createRenameProfiles(projection, { lyraVersion = null } = {}) {
  const findings = validateRenameLedgerShape(projection, { projected: true });
  if (findings.length) throw new Error(`Invalid Lyra rename projection: ${findings.join('; ')}`);
  if (lyraVersion !== null && !parseVersion(lyraVersion)) throw new Error(`Invalid Lyra version: ${lyraVersion}`);
  const profiles = new Map();
  // A default change and its compatibility alias may belong to different deprecation cohorts.
  // Presence checks must still honor both spellings, and inversion must remain report-only when
  // a separate origin can insert the preserved absent default on a later migration pass.
  const availableAcrossProfiles = (entry) => lyraVersion === null ||
    (entry.since !== UNRELEASED_VERSION && compareVersions(entry.since, lyraVersion) <= 0);
  const allRenames = projection.profiles.flatMap((profile) => profile.renames).filter(availableAcrossProfiles);
  const attributeRenames = indexBy(allRenames.filter((entry) => entry.kind === 'attribute'), (entry) => entry.tag);
  const allDefaults = projection.profiles.flatMap((profile) => profile.defaults).filter(availableAcrossProfiles);
  for (const full of projection.profiles) {
    const skipped = [];
    // An unreleased entry exists only in a build made after the last release tag, and a known
    // installed version cannot show whether that build is the one installed, so it is withheld
    // like any entry from a later release. Only an unknown version applies it.
    const available = (list) =>
      (full[list] ?? []).filter((entry) => {
        if (lyraVersion === null) return true;
        const availableFrom = list === 'detailFields' ? entry.observedIn : entry.since;
        if (availableFrom !== UNRELEASED_VERSION && compareVersions(availableFrom, lyraVersion) <= 0) return true;
        skipped.push({ list, ...entry });
        return false;
      }).map(entry => {
        if (!entry.removedIn || lyraVersion === null || compareVersions(lyraVersion, entry.removedIn) >= 0) return entry;
        const { removedIn, ...beforeRemoval } = entry;
        return beforeRemoval;
      });
    // A structural rule belongs to the target release, like any entry that starts there.
    const rulesApply = lyraVersion === null || compareVersions(lyraVersion, `${full.toMajor}.0.0`) >= 0;
    if (!rulesApply) skipped.push(...(full.rules ?? []).map((rule) => ({ list: 'rules', rule })));
    const data = { ...full, ...Object.fromEntries(PROFILE_LIST_KEYS.map((list) => [list, available(list)])), rules: rulesApply ? [...(full.rules ?? [])] : [] };
    const renamesByOwner = new Map(data.renames.map((entry) => [ownerKey(entry.tag, entry.kind, entry.from), entry]));
    const renamesByName = indexBy(data.renames, (entry) => nameKey(entry.kind, entry.from));
    const renamesByTarget = indexBy(data.renames, (entry) => nameKey(entry.kind, entry.to));
    const reviewsByOwner = new Map(data.reviews.map((entry) => [ownerKey(entry.tag, entry.kind, entry.name), entry]));
    const reviewsByName = indexBy(data.reviews, (entry) => nameKey(entry.kind, entry.name));
    const detailsByOwner = new Map(data.detailChanges.map((entry) => [ownerKey(entry.tag, 'event', entry.event), entry]));
    const detailsByName = indexBy(data.detailChanges, (entry) => entry.event);
    const fieldsByOwnerEvent = new Map((data.detailFields ?? []).map((entry) => [ownerKey(entry.tag, 'event', entry.event), entry]));
    const fieldsByEvent = indexBy(data.detailFields ?? [], (entry) => entry.event);
    const retiredByOwner = new Map(data.retiredEvents.map((entry) => [ownerKey(entry.tag, 'event', entry.event), entry]));
    const retiredByName = indexBy(data.retiredEvents, (entry) => entry.event);
    const propertiesByOwner = new Map(data.propertyChanges.flatMap((entry) => [entry.property, ...formerNames(entry)]
      .map((name) => [ownerKey(entry.tag, 'property', name), entry])));
    const attributesByOwner = new Map(data.propertyChanges.flatMap((entry) => [
      ...(entry.attribute ? [entry.attribute] : []),
      ...(entry.attributes ?? []),
    ].map((name) => [ownerKey(entry.tag, 'attribute', name), entry])));
    const exposure = new Map(
      EXPOSURE_KINDS.map((kind) => [kind, new Map(Object.entries(data.exposure[kind]).map(([name, tags]) => [name, new Set(tags)]))]),
    );
    const defaultsByTag = indexBy(data.defaults, (entry) => entry.tag);
    const slotContentByTag = indexBy(data.slotContent, (entry) => entry.tag);
    const tags = new Set(
      [...data.renames, ...data.reviews, ...data.detailChanges, ...(data.detailFields ?? []), ...data.retiredEvents, ...data.propertyChanges, ...data.defaults, ...data.slotContent].map((entry) => entry.tag),
    );
    const renamesNamed = (kind, name) => renamesByName.get(nameKey(kind, name)) ?? [];
    const exposersOf = (kind, name) => exposure.get(kind)?.get(name) ?? new Set();
    /** Tags that rename `from` to `to` for this kind: the components whose events keep reaching a rewritten listener. */
    const movers = (kind, from, to) =>
      new Set(renamesNamed(kind, from).filter((entry) => entry.to === to && !entry.polarity).map((entry) => entry.tag));
    const subset = (left, right) => [...left].every((tag) => right.has(tag));
    profiles.set(data.origin, {
      origin: data.origin,
      fromMajor: data.fromMajor,
      toMajor: data.toMajor,
      aliasRemovalMajor: data.aliasRemovalMajor,
      reviewUpgrade: rulesApply && data.origin === 'lyra-v38',
      data,
      skipped,
      tags,
      isEmpty: tags.size === 0 && data.moduleReviews.length === 0 && data.globals.length === 0 && data.rules.length === 0,
      renameFor: (tag, kind, name) => renamesByOwner.get(ownerKey(tag, kind, name)) ?? null,
      renamesNamed,
      renamesOnto: (kind, name) => renamesByTarget.get(nameKey(kind, name)) ?? [],
      reviewFor: (tag, kind, name) => reviewsByOwner.get(ownerKey(tag, kind, name)) ?? null,
      reviewsNamed: (kind, name) => reviewsByName.get(nameKey(kind, name)) ?? [],
      detailFor: (tag, event) => detailsByOwner.get(ownerKey(tag, 'event', event)) ?? null,
      detailsNamed: (event) => detailsByName.get(event) ?? [],
      detailFieldFor: (tag, event) => fieldsByOwnerEvent.get(ownerKey(tag, 'event', event)) ?? null,
      detailFieldsNamed: (event) => fieldsByEvent.get(event) ?? [],
      retiredEventFor: (tag, event) => retiredByOwner.get(ownerKey(tag, 'event', event)) ?? null,
      retiredEventsNamed: (event) => retiredByName.get(event) ?? [],
      /** The recorded change behind a property, or behind its live or removed attribute. */
      propertyChangeFor: (tag, name, kind = 'property') =>
        (kind === 'property' ? propertiesByOwner : attributesByOwner).get(ownerKey(tag, kind, name)) ?? null,
      defaultsFor: (tag) => defaultsByTag.get(tag) ?? [],
      preservedDefaultsFor: (tag) => allDefaults.filter((entry) => entry.tag === tag),
      defaultAliasesFor: (tag, attribute) => {
        const aliases = new Set([attribute]);
        for (const rename of attributeRenames.get(tag) ?? []) {
          if (rename.from === attribute) aliases.add(rename.to);
          if (rename.to === attribute) aliases.add(rename.from);
        }
        return [...aliases];
      },
      slotContentFor: (tag) => slotContentByTag.get(tag) ?? [],
      exposes: (kind, name, tag) => Boolean(tag) && exposersOf(kind, name).has(tag),
      exposers: (kind, name) => [...exposersOf(kind, name)],
      /**
       * Components that expose `to` without having renamed `from` onto it. A listener, selector or
       * declaration moved from `from` to `to` would start reaching them, so it is never rewritten.
       */
      targetKeepers(kind, from, to) {
        const moving = movers(kind, from, to);
        return [...exposersOf(kind, to)].filter((tag) => !moving.has(tag));
      },
      /**
       * Components that still expose `from` under that name. An unowned site moved to `to` would
       * stop reaching them.
       */
      sourceKeepers(kind, from, to) {
        const moving = movers(kind, from, to);
        return [...exposersOf(kind, from)].filter((tag) => !moving.has(tag));
      },
      /**
       * True only when an unowned site can move from `from` to `to` without changing what it
       * reaches: every component exposing `from` renamed it to that one target without a polarity
       * flip, and no other component already exposes the target.
       */
      isGlobal(kind, from) {
        const entries = renamesNamed(kind, from);
        if (!entries.length || entries.some((entry) => entry.polarity)) return false;
        const targets = new Set(entries.map((entry) => entry.to));
        if (targets.size !== 1) return false;
        const [to] = targets;
        const moving = movers(kind, from, to);
        return exposersOf(kind, from).size > 0 && subset(exposersOf(kind, from), moving) && subset(exposersOf(kind, to), moving);
      },
      /**
       * For a name that some components newly expose because they renamed onto it, or because a
       * retired event with `reportGained` names it as its replacement: those
       * components, provided another component already exposed the name before. An existing
       * listener or declaration of that name starts reaching them in the target release.
       */
      gainedOwners(kind, name) {
        const onto = [
          ...(renamesByTarget.get(nameKey(kind, name)) ?? []).filter((entry) => !entry.polarity),
          ...(kind === 'event' ? data.retiredEvents.filter((entry) => entry.reportGained && entry.replacement === name) : []),
        ];
        if (!onto.length) return [];
        const gained = new Set(onto.map((entry) => entry.tag));
        const previous = [...exposersOf(kind, name)].filter((tag) => !gained.has(tag));
        return previous.length ? [...gained].sort(compareText) : [];
      },
    });
  }
  return profiles;
}
