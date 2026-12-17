import {
  INVENTORY_SCHEMA_VERSION,
  LOCAL_MIGRATION_ORIGINS,
  MAPPING_CLASSIFICATIONS,
  REWRITE_RULE_SECTIONS,
  sameJson,
} from './component-inventory/schema.mjs';
import { validateAccessibilityProfiles, validateAccessibilityParity } from './component-inventory/accessibility-contract.mjs';
import { manifestDeclarations, normalizeManifest } from './component-inventory/manifest-normalization.mjs';
import {
  applyRuntimeEventCancelabilityEvidence,
  applyRuntimeMethodEdgeSemanticsEvidence,
  validateMethodEdgeParity,
} from './component-inventory/runtime-evidence.mjs';
import { compareMappedSurfaces, polarity } from './component-inventory/surface-comparison.mjs';
import {
  validateDefaultRewriteSemantics,
  validateMappingNormalizations,
  validateRewrites,
  validateSurface,
} from './component-inventory/mapping-validation.mjs';

export {
  INVENTORY_SCHEMA_VERSION,
  LOCAL_MIGRATION_ORIGINS,
  LOCAL_MIGRATION_PROFILES,
  MIGRATION_ATTRIBUTE_EXCLUSIONS,
  NORMALIZATION_SECTIONS,
  REWRITE_RULE_SECTIONS,
  SURFACE_SECTIONS,
  emptyNormalizations,
  emptyRewrites,
  emptySurface,
} from './component-inventory/schema.mjs';
export {
  ACCESSIBILITY_PROFILE_SECTIONS,
  compareAccessibilityProfiles,
  validateAccessibilityContract,
} from './component-inventory/accessibility-contract.mjs';
export {
  eventCancelabilityFromDescription,
  familyFromModule,
  normalizeDeclaration,
  normalizeManifest,
} from './component-inventory/manifest-normalization.mjs';
export {
  applyRuntimeEventCancelabilityEvidence,
  applyRuntimeMethodEdgeSemanticsEvidence,
  compareMappedSurfaces,
  validateMappingNormalizations,
  validateMethodEdgeParity,
};

/** A parity review is complete only when the normalized source was actually compared with a
 * concrete target. A complete upstream snapshot by itself is evidence input, not a comparison. */
export function deriveStaticApiReviewStatus({ upstreamReviewStatus, targetPresent, comparisonPerformed }) {
  if (upstreamReviewStatus === 'tag-only') return 'tag-only';
  return upstreamReviewStatus === 'complete' && targetPresent === true && comparisonPerformed === true
    ? 'reviewed'
    : 'unreviewed';
}

export function validateLocalMigrations(inventory) {
  const findings = [];
  if (!Array.isArray(inventory?.localMigrations)) {
    return ['localMigrations must be an array'];
  }
  const allowedOrigins = new Set(LOCAL_MIGRATION_ORIGINS);
  const components = new Map((inventory.components ?? []).map((component) => [component.tag, component]));
  const seenProfiles = new Set();

  for (const profile of inventory.localMigrations) {
    if (!profile || typeof profile !== 'object' || Array.isArray(profile)) {
      findings.push('localMigrations entries must be objects');
      continue;
    }
    const unknownProfileKeys = Object.keys(profile).filter((key) => key !== 'origin' && key !== 'tag' && key !== 'defaults');
    if (unknownProfileKeys.length) {
      findings.push(`local migration has unknown key(s) ${unknownProfileKeys.join(', ')}`);
    }
    if (!allowedOrigins.has(profile.origin)) {
      findings.push(`local migration has unknown origin ${String(profile.origin)}`);
    }
    if (typeof profile.tag !== 'string' || !profile.tag.startsWith('lr-')) {
      findings.push(`local migration needs a valid lr-* tag, got ${String(profile.tag)}`);
    }
    const key = `${String(profile.origin)}:${String(profile.tag)}`;
    if (seenProfiles.has(key)) findings.push(`duplicate local migration ${key}`);
    seenProfiles.add(key);
    const component = components.get(profile.tag);
    if (!component) findings.push(`${key}: target tag is not registered`);
    if (!Array.isArray(profile.defaults) || profile.defaults.length === 0) {
      findings.push(`${key}: defaults must be a non-empty array`);
      continue;
    }
    const attributes = new Map((component?.surface?.attributes ?? []).map((attribute) => [attribute.name, attribute]));
    const seenDefaults = new Set();
    for (const rule of profile.defaults) {
      if (!rule || typeof rule !== 'object' || Array.isArray(rule)) {
        findings.push(`${key}: default rules must be objects`);
        continue;
      }
      const unknownRuleKeys = Object.keys(rule).filter((name) => !['memberKind', 'member', 'action', 'value'].includes(name));
      if (unknownRuleKeys.length) {
        findings.push(`${key}: default rule has unknown key(s) ${unknownRuleKeys.join(', ')}`);
      }
      if (rule.memberKind !== 'attribute') {
        findings.push(`${key}: local defaults support only attribute members`);
      }
      if (rule.action !== 'insert-if-absent') {
        findings.push(`${key}: local defaults support only insert-if-absent`);
      }
      if (typeof rule.member !== 'string' || !rule.member) {
        findings.push(`${key}: default rule needs a member`);
        continue;
      }
      if (seenDefaults.has(rule.member)) findings.push(`${key}: duplicate default member ${rule.member}`);
      seenDefaults.add(rule.member);
      const attribute = attributes.get(rule.member);
      if (!attribute) findings.push(`${key}: unknown target attribute ${rule.member}`);
      if (!Object.hasOwn(rule, 'value')) {
        findings.push(`${key}: ${rule.member} needs a value`);
      } else if (
        typeof rule.value !== 'string' &&
        typeof rule.value !== 'boolean' &&
        !(typeof rule.value === 'number' && Number.isFinite(rule.value))
      ) {
        findings.push(`${key}: ${rule.member} value must be a finite string, number, or boolean`);
      } else if (rule.value === false) {
        findings.push(`${key}: false boolean insertion requires explicit converter evidence`);
      } else if (rule.value === true && !String(attribute?.type).includes('boolean')) {
        findings.push(`${key}: true presence insertion requires a boolean target attribute ${rule.member}`);
      }
    }
  }
  return findings;
}

export function validateInventory(inventory, { upstreamTags, lyraManifest, strict = false } = {}) {
  const findings = [];
  if (inventory.schemaVersion !== INVENTORY_SCHEMA_VERSION) {
    findings.push(`schemaVersion must be ${INVENTORY_SCHEMA_VERSION}`);
  }
  if (!Array.isArray(inventory.components)) findings.push('components must be an array');
  if (!Array.isArray(inventory.mappings)) findings.push('mappings must be an array');
  if (findings.length) return findings;

  const lyraByTag = new Map(inventory.components.map((component) => [component.tag, component]));
  validateAccessibilityProfiles(inventory.accessibilityProfiles, findings);
  findings.push(...validateLocalMigrations(inventory));
  if (lyraByTag.size !== inventory.components.length) findings.push('components contain duplicate Lyra tags');
  const expectedLyra = manifestDeclarations(lyraManifest);
  const normalizedLyraByTag = new Map(
    normalizeManifest(lyraManifest, { ecosystem: 'lyra' }).map((component) => [component.tag, component]),
  );
  const expectedLyraTags = expectedLyra.map(({ declaration }) => declaration.tagName);
  const actualLyraTags = [...lyraByTag.keys()].sort();
  if (!sameJson(actualLyraTags, expectedLyraTags)) findings.push('Lyra tag inventory drifted from custom-elements.json');

  for (const { declaration } of expectedLyra) {
    const component = lyraByTag.get(declaration.tagName);
    if (!component) continue;
    validateSurface(component.surface, component.tag, findings);
    const expectedSurface = normalizedLyraByTag.get(declaration.tagName)?.surface;
    if (!sameJson(component.surface, expectedSurface)) findings.push(`${component.tag}: normalized public surface drifted`);
    if (!component.family || !component.classModule || !component.registrationModule) {
      findings.push(`${component.tag}: incomplete registration metadata`);
    }
    if (!Array.isArray(component.optionalPeers) || !Array.isArray(component.counterparts)) {
      findings.push(`${component.tag}: peers/counterparts must be arrays`);
    }
    const enhancements = component.optionalPeerEnhancements ?? [];
    if (!Array.isArray(enhancements) || (component.optionalPeerEnhancements !== undefined && enhancements.length === 0) ||
        enhancements.some((peer) => !component.optionalPeers?.includes(peer))) {
      findings.push(`${component.tag}: optionalPeerEnhancements must be a non-empty subset of optionalPeers`);
    }
    if (component.optionalPeerAlternatives !== undefined) {
      const groups = component.optionalPeerAlternatives;
      const valid = Array.isArray(groups) && groups.length >= 2 && groups.every((group) =>
        Array.isArray(group) && group.length > 0 && group.every((peer) => typeof peer === 'string'));
      const union = valid ? [...new Set(groups.flat())].sort() : [];
      if (!valid || !Array.isArray(component.optionalPeers) || !sameJson(union, component.optionalPeers.filter((peer) => !enhancements.includes(peer)).sort())) {
        findings.push(`${component.tag}: optionalPeerAlternatives must be two or more peer groups covering exactly the optionalPeers that are not enhancements`);
      }
    }
    if (!component.maturity?.status) findings.push(`${component.tag}: missing maturity classification`);
    if (strict && component.maturity.status === 'unclassified') findings.push(`${component.tag}: maturity remains unclassified`);
  }

  // A tag the library deliberately does not mirror carries its reason in `noCounterpart`; it needs
  // neither a member-level review nor a target, so strict mode does not hold the release for it.
  const deliberatelyUnmirrored = (tag) => {
    const reason = upstreamTags.noCounterpart?.[tag];
    return typeof reason === 'string' && reason.trim() !== '';
  };
  const catalogs = {
    webawesome: [...upstreamTags.webawesome.free, ...upstreamTags.webawesome.pro].sort(),
    shoelace: [...upstreamTags.shoelace.tags].sort(),
  };
  const upstreamByTag = new Map();
  for (const ecosystem of ['webawesome', 'shoelace']) {
    const upstream = inventory.upstreams?.[ecosystem];
    if (!upstream) {
      findings.push(`missing ${ecosystem} inventory`);
      continue;
    }
    const expectedPin = upstreamTags[ecosystem];
    if (upstream.version !== expectedPin.version || upstream.commit !== expectedPin.commit) {
      findings.push(`${ecosystem}: pin drifted from upstream-tags.json`);
    }
    const tags = (upstream.components ?? []).map((component) => component.tag).sort();
    if (!sameJson(tags, catalogs[ecosystem])) findings.push(`${ecosystem}: tag catalog drifted from upstream-tags.json`);
    for (const component of upstream.components ?? []) {
      if (upstreamByTag.has(component.tag)) findings.push(`${component.tag}: duplicate upstream tag`);
      upstreamByTag.set(component.tag, { ecosystem, component });
      validateSurface(component.surface, component.tag, findings);
      if (!component.review?.status || !Array.isArray(component.review.unreviewedSections)) {
        findings.push(`${component.tag}: missing surface review metadata`);
      }
      if (strict && component.review.status !== 'complete' && !deliberatelyUnmirrored(component.tag)) {
        findings.push(`${component.tag}: public surface review is incomplete`);
      }
    }
    const expectedRuntimeEvidence = new Set();
    for (const observation of expectedPin.runtimeEventCancelability?.events ?? []) {
      const key = `${observation.tag}#${observation.event}`;
      if (expectedRuntimeEvidence.has(key)) {
        findings.push(`${ecosystem}: duplicate runtime cancelability evidence ${key}`);
        continue;
      }
      expectedRuntimeEvidence.add(key);
      const component = (upstream.components ?? []).find((entry) => entry.tag === observation.tag);
      const event = component?.surface?.events?.find((entry) => entry.name === observation.event);
      if (event?.cancelable !== observation.cancelable || event?.cancelabilityEvidence !== 'pinned-runtime') {
        findings.push(`${key}: stored runtime cancelability evidence drifted from upstream-tags.json`);
      }
    }
    for (const component of upstream.components ?? []) {
      for (const event of component.surface?.events ?? []) {
        if (event.cancelabilityEvidence && !expectedRuntimeEvidence.has(`${component.tag}#${event.name}`)) {
          findings.push(`${component.tag}#${event.name}: stored runtime cancelability evidence is stale`);
        }
      }
    }
    const expectedMethodEdgeEvidence = new Set();
    for (const observation of
      expectedPin.runtimeMethodEdgeSemantics?.methods ?? []) {
      const key = `${observation.tag}#${observation.method}`;
      if (expectedMethodEdgeEvidence.has(key)) {
        findings.push(`${ecosystem}: duplicate runtime method-edge evidence ${key}`);
        continue;
      }
      expectedMethodEdgeEvidence.add(key);
      const component = (upstream.components ?? []).find(
        (entry) => entry.tag === observation.tag,
      );
      const method = component?.surface?.methods?.find(
        (entry) => entry.name === observation.method,
      );
      if (
        !sameJson(method?.edgeSemantics, {
          evidence: 'pinned-runtime',
          cases: observation.cases,
        })
      ) {
        findings.push(
          `${key}: stored runtime method-edge evidence drifted from upstream-tags.json`,
        );
      }
    }
    for (const component of upstream.components ?? []) {
      for (const method of component.surface?.methods ?? []) {
        if (
          method.edgeSemantics &&
          !expectedMethodEdgeEvidence.has(`${component.tag}#${method.name}`)
        ) {
          findings.push(
            `${component.tag}#${method.name}: stored runtime method-edge evidence is stale`,
          );
        }
      }
    }
  }

  const mappingByTag = new Map();
  for (const mapping of inventory.mappings) {
    if (mappingByTag.has(mapping.upstreamTag)) findings.push(`${mapping.upstreamTag}: duplicate mapping`);
    mappingByTag.set(mapping.upstreamTag, mapping);
    if (!upstreamByTag.has(mapping.upstreamTag)) findings.push(`${mapping.upstreamTag}: fictional upstream mapping`);
    if (!MAPPING_CLASSIFICATIONS.includes(mapping.classification)) {
      findings.push(`${mapping.upstreamTag}: invalid mapping classification`);
    }
    validateAccessibilityParity(mapping, inventory.accessibilityProfiles, findings);
    validateRewrites(mapping, findings);
    if (mapping.classification === 'exact' && mapping.rationale !== null) {
      findings.push(`${mapping.upstreamTag}: exact mappings must not carry a rationale`);
    }
    if (mapping.classification === 'exact' && REWRITE_RULE_SECTIONS.some((section) => mapping.rewrites?.[section]?.length)) {
      findings.push(`${mapping.upstreamTag}: exact mappings cannot declare rewrite rules`);
    }
    if (mapping.classification === 'rewritten' && !REWRITE_RULE_SECTIONS.some((section) => mapping.rewrites?.[section]?.length)) {
      findings.push(`${mapping.upstreamTag}: rewritten mappings need a deterministic rule`);
    }
    if (mapping.classification !== 'exact' && !mapping.rationale?.trim()) {
      findings.push(`${mapping.upstreamTag}: non-exact mapping needs a rationale`);
    }
    if (mapping.targetTag && !lyraByTag.has(mapping.targetTag) && mapping.classification !== 'unsupported') {
      findings.push(`${mapping.upstreamTag} -> ${mapping.targetTag}: dangling target`);
    }
    for (const rewrite of mapping.rewrites?.attributes ?? []) {
      const from = polarity(rewrite.from);
      const to = polarity(rewrite.to);
      if (from !== to && (from === -1 || to === -1)) {
        findings.push(`${mapping.upstreamTag}: ${rewrite.from} -> ${rewrite.to} inverts polarity`);
      }
    }

    const upstreamEntry = upstreamByTag.get(mapping.upstreamTag)?.component;
    const target = lyraByTag.get(mapping.targetTag);
    findings.push(
      ...validateMethodEdgeParity(mapping, {
        upstream: upstreamEntry?.surface,
        target: target?.surface,
      }),
    );
    findings.push(
      ...validateDefaultRewriteSemantics(mapping, {
        upstream: upstreamEntry?.surface,
        target: target?.surface,
      }),
    );
    findings.push(
      ...validateMappingNormalizations(mapping, {
        upstream: upstreamEntry?.surface,
        target: target?.surface,
      }),
    );
    if (upstreamEntry?.review.status === 'complete' && target) {
      const expectedDrift = compareMappedSurfaces(upstreamEntry.surface, target.surface, {
        upstreamPrefix: mapping.upstream === 'webawesome' ? 'wa-' : 'sl-',
        rewrites: mapping.rewrites,
        normalizations: mapping.normalizations,
      });
      if (!sameJson(mapping.drift, expectedDrift)) findings.push(`${mapping.upstreamTag}: stored surface drift is stale`);
      if (mapping.classification === 'exact' && expectedDrift.length) {
        findings.push(`${mapping.upstreamTag}: exact mapping has ${expectedDrift.length} surface difference(s)`);
      }
    }
    const expectedStaticApiReview = deriveStaticApiReviewStatus({
      upstreamReviewStatus: upstreamEntry?.review.status,
      targetPresent: Boolean(target),
      comparisonPerformed: upstreamEntry?.review.status === 'complete' && Boolean(target),
    });
    if (mapping.parity?.staticApi !== expectedStaticApiReview) {
      findings.push(
        `${mapping.upstreamTag}: static API review status is stale; expected ${expectedStaticApiReview}`,
      );
    }
    if (strict && mapping.classification === 'unsupported' && !deliberatelyUnmirrored(mapping.upstreamTag)) {
      findings.push(`${mapping.upstreamTag}: unsupported release blocker remains`);
    }
  }
  if (mappingByTag.size !== upstreamByTag.size) findings.push('not every upstream tag has exactly one mapping decision');
  for (const tag of upstreamByTag.keys()) if (!mappingByTag.has(tag)) findings.push(`${tag}: no mapping decision`);

  return findings.sort();
}

export function validatePinnedManifests(inventory, { webawesomeManifest, shoelaceManifest, upstreamTags }) {
  const findings = [];
  const manifests = {
    webawesome: { manifest: webawesomeManifest, prefix: 'wa-' },
    shoelace: { manifest: shoelaceManifest, prefix: 'sl-' },
  };
  for (const [ecosystem, { manifest, prefix }] of Object.entries(manifests)) {
    const checked = new Map(
      applyRuntimeMethodEdgeSemanticsEvidence(
        applyRuntimeEventCancelabilityEvidence(
          normalizeManifest(manifest, { ecosystem }),
          upstreamTags?.[ecosystem]?.runtimeEventCancelability,
          {
            ecosystem,
            version:
              upstreamTags?.[ecosystem]?.version ??
              inventory.upstreams[ecosystem].version,
          },
        ),
        upstreamTags?.[ecosystem]?.runtimeMethodEdgeSemantics,
        {
          ecosystem,
          version:
            upstreamTags?.[ecosystem]?.version ??
            inventory.upstreams[ecosystem].version,
        },
      )
        .filter((entry) => entry.tag.startsWith(prefix))
        .map((entry) => [entry.tag, entry]),
    );
    const stored = new Map(inventory.upstreams[ecosystem].components.map((entry) => [entry.tag, entry]));
    for (const [tag, entry] of checked) {
      const snapshot = stored.get(tag);
      if (!snapshot) {
        findings.push(`${tag}: pinned manifest tag is absent from the inventory`);
        continue;
      }
      if (!sameJson(snapshot.surface, entry.surface)) findings.push(`${tag}: pinned public surface drifted`);
      if (!sameJson(snapshot.maturity, entry.maturity)) findings.push(`${tag}: pinned maturity metadata drifted`);
      if (snapshot.review.status !== 'complete') findings.push(`${tag}: pinned manifest surface is marked unreviewed`);
    }
    for (const [tag, snapshot] of stored) {
      if (snapshot.review.source === 'published-manifest' && !checked.has(tag)) {
        findings.push(`${tag}: stored published-manifest surface is fictional or stale`);
      }
    }
  }
  return findings.sort();
}
