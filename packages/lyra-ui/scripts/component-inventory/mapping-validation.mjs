import {
  CANCELABILITY_RANK,
  NORMALIZATION_SECTIONS,
  REWRITE_RULE_SECTIONS,
  SURFACE_SECTIONS,
  UNSPECIFIED_PUBLIC_DOCUMENTATION,
  exactObjectKeys,
  hasOwn,
  mappedEventName,
  normalizationKey,
} from './schema.mjs';
import { validMethodEdgeOutcome } from './runtime-evidence.mjs';
import { deprecationReplacement, rewriteDeprecationReplacement } from './surface-comparison.mjs';
import { validateTypeNormalizations } from './type-compatibility.mjs';

export function validateSurface(surface, label, findings) {
  if (!surface || typeof surface !== 'object') {
    findings.push(`${label}: missing normalized surface`);
    return;
  }
  for (const section of SURFACE_SECTIONS) {
    if (section === 'form' || section === 'native') {
      if (!surface[section] || typeof surface[section] !== 'object') findings.push(`${label}: missing ${section} contract`);
    } else if (!Array.isArray(surface[section])) {
      findings.push(`${label}: ${section} must be an array`);
    }
  }
  for (const event of surface.events ?? []) {
    if (!['always', 'never', 'conditional', UNSPECIFIED_PUBLIC_DOCUMENTATION].includes(event.cancelable)) {
      findings.push(`${label}: event ${event.name} has unreviewed cancelability`);
    }
    if (hasOwn(event, 'cancelabilityEvidence')) {
      const valid = event.cancelable !== UNSPECIFIED_PUBLIC_DOCUMENTATION &&
        event.cancelabilityEvidence === 'pinned-runtime';
      if (!valid) findings.push(`${label}: event ${event.name} has malformed cancelability evidence`);
    }
  }
  for (const method of surface.methods ?? []) {
    if (!hasOwn(method, 'edgeSemantics')) continue;
    const edgeSemantics = method.edgeSemantics;
    const caseNames = new Set();
    const valid =
      exactObjectKeys(edgeSemantics, ['evidence', 'cases']) &&
      edgeSemantics.evidence === 'pinned-runtime' &&
      Array.isArray(edgeSemantics.cases) &&
      edgeSemantics.cases.length > 0 &&
      edgeSemantics.cases.every((entry) => {
        if (
          !exactObjectKeys(entry, ['case', 'arguments', 'outcome']) ||
          typeof entry.case !== 'string' ||
          !entry.case.trim() ||
          caseNames.has(entry.case) ||
          !Array.isArray(entry.arguments) ||
          !entry.arguments.every(
            (argument) =>
              typeof argument === 'string' && Boolean(argument.trim()),
          ) ||
          !validMethodEdgeOutcome(entry.outcome)
        ) {
          return false;
        }
        caseNames.add(entry.case);
        return true;
      });
    if (!valid) {
      findings.push(
        `${label}: method ${method.name} has malformed edge-semantics evidence`,
      );
    }
  }
}

export function validateRewrites(mapping, findings) {
  if (!mapping.rewrites || typeof mapping.rewrites !== 'object') {
    findings.push(`${mapping.upstreamTag}: missing deterministic rewrite contract`);
    return;
  }
  for (const section of REWRITE_RULE_SECTIONS) {
    if (!Array.isArray(mapping.rewrites[section])) {
      findings.push(`${mapping.upstreamTag}: rewrites.${section} must be an array`);
    }
  }
  for (const section of Object.keys(mapping.rewrites)) {
    if (!REWRITE_RULE_SECTIONS.includes(section)) {
      findings.push(`${mapping.upstreamTag}: unknown rewrite section ${section}`);
    }
  }
  for (const section of REWRITE_RULE_SECTIONS.filter((name) => name !== 'defaults')) {
    const seen = new Set();
    for (const rule of mapping.rewrites[section] ?? []) {
      const keys = rule && typeof rule === 'object' ? Object.keys(rule) : [];
      if (
        !rule ||
        typeof rule.from !== 'string' ||
        !rule.from ||
        typeof rule.to !== 'string' ||
        !rule.to ||
        keys.some((key) => key !== 'from' && key !== 'to' && key !== 'value') ||
        (Object.hasOwn(rule, 'value') && (typeof rule.value !== 'string' || !rule.value))
      ) {
        findings.push(`${mapping.upstreamTag}: invalid rewrites.${section} rule`);
        continue;
      }
      if (rule.from === rule.to) findings.push(`${mapping.upstreamTag}: identity rewrites.${section} rule`);
      if (seen.has(rule.from)) findings.push(`${mapping.upstreamTag}: duplicate rewrites.${section} source ${rule.from}`);
      seen.add(rule.from);
    }
  }
  const seenDefaults = new Set();
  for (const rule of mapping.rewrites.defaults ?? []) {
    const action = rule?.action;
    const allowedKeys =
      action === 'insert-if-absent'
        ? new Set(['memberKind', 'member', 'action', 'value'])
        : action === 'replace-value'
        ? new Set(['memberKind', 'member', 'action', 'from', 'to'])
        : new Set();
    const keys = rule && typeof rule === 'object' ? Object.keys(rule) : [];
    const valid =
      (rule?.memberKind === 'attribute' || rule?.memberKind === 'property') &&
      typeof rule.member === 'string' &&
      Boolean(rule.member) &&
      allowedKeys.size > 0 &&
      keys.every((key) => allowedKeys.has(key)) &&
      (action === 'insert-if-absent'
        ? rule.memberKind === 'attribute' &&
          Object.hasOwn(rule, 'value') &&
          (rule.value === null ||
            ['string', 'boolean'].includes(typeof rule.value) ||
            (typeof rule.value === 'number' && Number.isFinite(rule.value)))
        : Object.hasOwn(rule, 'from') &&
          Object.hasOwn(rule, 'to') &&
          rule.from !== rule.to &&
          [rule.from, rule.to].every(
            (value) =>
              value === null || ['string', 'boolean'].includes(typeof value) || (typeof value === 'number' && Number.isFinite(value)),
          ));
    if (!valid) {
      findings.push(`${mapping.upstreamTag}: invalid rewrites.defaults rule`);
      continue;
    }
    const key = `${rule.memberKind}:${rule.member}:${action}`;
    if (seenDefaults.has(key)) findings.push(`${mapping.upstreamTag}: duplicate rewrites.defaults rule ${key}`);
    seenDefaults.add(key);
  }
}

export function validateDefaultRewriteSemantics(mapping, { upstream, target } = {}) {
  const findings = [];
  for (const rule of mapping.rewrites?.defaults ?? []) {
    if (rule?.action !== 'insert-if-absent') continue;
    const section = rule.memberKind === 'attribute' ? 'attributes' : 'properties';
    const sourceMember = (upstream?.[section] ?? []).find((entry) => entry.name === rule.member);
    const targetMember = (target?.[section] ?? []).find((entry) => entry.name === rule.member);
    if (!sourceMember) {
      findings.push(`${mapping.upstreamTag}: dangling upstream default rewrite ${rule.memberKind}:${rule.member}`);
    } else if (!sourceMember.hasDefault || sourceMember.default !== rule.value) {
      findings.push(`${mapping.upstreamTag}: stale upstream default rewrite ${rule.memberKind}:${rule.member}`);
    }
    if (!targetMember) {
      findings.push(`${mapping.upstreamTag}: dangling target default rewrite ${rule.memberKind}:${rule.member}`);
    } else if (targetMember.hasDefault && targetMember.default === rule.value) {
      findings.push(`${mapping.upstreamTag}: stale target default rewrite ${rule.memberKind}:${rule.member}`);
    }
  }
  return findings;
}

function isReviewedScalar(value) {
  return value === null || typeof value === 'string' || typeof value === 'boolean' || (typeof value === 'number' && Number.isFinite(value));
}

export function validateMappingNormalizations(mapping, { upstream, target } = {}) {
  const findings = [];
  const normalizations = mapping.normalizations;
  // Older generated inventories can omit the comparison-only contract. The generator writes an
  // explicit empty contract for fresh mappings; omission itself does not authorize a suppression.
  if (normalizations === undefined) return findings;
  if (!normalizations || typeof normalizations !== 'object' || Array.isArray(normalizations)) {
    return [`${mapping.upstreamTag}: normalizations must be an object`];
  }
  for (const section of NORMALIZATION_SECTIONS) {
    if (!Array.isArray(normalizations[section])) {
      findings.push(`${mapping.upstreamTag}: normalizations.${section} must be an array`);
    }
  }
  for (const section of Object.keys(normalizations)) {
    if (!NORMALIZATION_SECTIONS.includes(section)) {
      findings.push(`${mapping.upstreamTag}: unknown normalization section ${section}`);
    }
  }

  const attributeRewrites = new Map((mapping.rewrites?.attributes ?? []).map((entry) => [entry.from, entry.to]));
  const propertyRewrites = new Map((mapping.rewrites?.properties ?? []).map((entry) => [entry.from, entry.to]));
  const seenAttributeProperties = new Set();
  for (const rule of normalizations.attributePropertyEquivalences ?? []) {
    const valid =
      typeof rule?.attribute === 'string' && Boolean(rule.attribute) &&
      typeof rule.upstream === 'string' && Boolean(rule.upstream) &&
      typeof rule.target === 'string' && Boolean(rule.target) &&
      Object.keys(rule).length === 3;
    if (!valid) {
      findings.push(`${mapping.upstreamTag}: invalid normalizations.attributePropertyEquivalences rule`);
      continue;
    }
    if (seenAttributeProperties.has(rule.attribute)) {
      findings.push(`${mapping.upstreamTag}: duplicate attribute-property normalization ${rule.attribute}`);
    }
    seenAttributeProperties.add(rule.attribute);
    const source = (upstream?.attributes ?? []).find((entry) => entry.name === rule.attribute);
    const targetName = attributeRewrites.get(rule.attribute) || rule.attribute;
    const candidate = (target?.attributes ?? []).find((entry) => entry.name === targetName);
    if (!source) findings.push(`${mapping.upstreamTag}: dangling upstream attribute-property normalization ${rule.attribute}`);
    else if (source.property !== rule.upstream) findings.push(`${mapping.upstreamTag}: stale upstream attribute-property normalization ${rule.attribute}`);
    if (!candidate) findings.push(`${mapping.upstreamTag}: dangling target attribute-property normalization ${rule.attribute}`);
    else if (candidate.property !== rule.target) findings.push(`${mapping.upstreamTag}: stale target attribute-property normalization ${rule.attribute}`);
    else if ((propertyRewrites.get(rule.upstream) || rule.upstream) === rule.target) {
      findings.push(`${mapping.upstreamTag}: stale equivalent attribute-property normalization ${rule.attribute}`);
    }
  }

  const seenReflections = new Set();
  for (const rule of normalizations.reflectionEquivalences ?? []) {
    const valid =
      ['attribute', 'property'].includes(rule?.memberKind) &&
      typeof rule.member === 'string' && Boolean(rule.member) &&
      typeof rule.upstream === 'boolean' && typeof rule.target === 'boolean' &&
      rule.upstream !== rule.target && Object.keys(rule).length === 4;
    if (!valid) {
      findings.push(`${mapping.upstreamTag}: invalid normalizations.reflectionEquivalences rule`);
      continue;
    }
    const key = `${rule.memberKind}:${rule.member}`;
    if (seenReflections.has(key)) findings.push(`${mapping.upstreamTag}: duplicate reflection normalization ${key}`);
    seenReflections.add(key);
    const section = rule.memberKind === 'attribute' ? 'attributes' : 'properties';
    const rewrites = rule.memberKind === 'attribute' ? attributeRewrites : propertyRewrites;
    const source = (upstream?.[section] ?? []).find((entry) => entry.name === rule.member);
    const candidate = (target?.[section] ?? []).find((entry) => entry.name === (rewrites.get(rule.member) || rule.member));
    if (!source) findings.push(`${mapping.upstreamTag}: dangling upstream reflection normalization ${key}`);
    else if (source.reflects !== rule.upstream) findings.push(`${mapping.upstreamTag}: stale upstream reflection normalization ${key}`);
    if (!candidate) findings.push(`${mapping.upstreamTag}: dangling target reflection normalization ${key}`);
    else if (candidate.reflects !== rule.target) findings.push(`${mapping.upstreamTag}: stale target reflection normalization ${key}`);
  }

  const seenCssDefaults = new Set();
  for (const rule of normalizations.cssDefaultEquivalences ?? []) {
    const expectedKeys = new Set(['member', 'upstreamHasDefault', 'targetHasDefault']);
    if (rule?.upstreamHasDefault === true) expectedKeys.add('upstream');
    if (rule?.targetHasDefault === true) expectedKeys.add('target');
    const keys = rule && typeof rule === 'object' ? Object.keys(rule) : [];
    const valid = typeof rule?.member === 'string' && Boolean(rule.member) &&
      typeof rule.upstreamHasDefault === 'boolean' &&
      typeof rule.targetHasDefault === 'boolean' &&
      (rule.upstreamHasDefault !== true || isReviewedScalar(rule.upstream)) &&
      (rule.targetHasDefault !== true || isReviewedScalar(rule.target)) &&
      keys.length === expectedKeys.size && keys.every((key) => expectedKeys.has(key)) &&
      (rule.upstreamHasDefault !== rule.targetHasDefault ||
        (rule.upstreamHasDefault && rule.upstream !== rule.target));
    if (!valid) {
      findings.push(`${mapping.upstreamTag}: invalid normalizations.cssDefaultEquivalences rule`);
      continue;
    }
    if (seenCssDefaults.has(rule.member)) findings.push(`${mapping.upstreamTag}: duplicate CSS-default normalization ${rule.member}`);
    seenCssDefaults.add(rule.member);
    const source = (upstream?.cssProperties ?? []).find((entry) => entry.name === rule.member);
    const targetName = new Map((mapping.rewrites?.cssProperties ?? []).map((entry) => [entry.from, entry.to])).get(rule.member) || rule.member;
    const candidate = (target?.cssProperties ?? []).find((entry) => entry.name === targetName);
    if (!source) findings.push(`${mapping.upstreamTag}: dangling upstream CSS-default normalization ${rule.member}`);
    else if (source.hasDefault !== rule.upstreamHasDefault ||
      (rule.upstreamHasDefault && source.default !== rule.upstream)) {
      findings.push(`${mapping.upstreamTag}: stale upstream CSS-default normalization ${rule.member}`);
    }
    if (!candidate) findings.push(`${mapping.upstreamTag}: dangling target CSS-default normalization ${rule.member}`);
    else if (candidate.hasDefault !== rule.targetHasDefault ||
      (rule.targetHasDefault && candidate.default !== rule.target)) {
      findings.push(`${mapping.upstreamTag}: stale target CSS-default normalization ${rule.member}`);
    }
  }

  const seenDeprecations = new Set();
  for (const rule of normalizations.deprecationEquivalences ?? []) {
    const valid = [
      'attributes',
      'properties',
      'slots',
      'events',
      'parts',
      'cssProperties',
      'cssStates',
      'methods',
      'staticProperties',
      'staticMethods',
      'moduleExports',
    ].includes(rule?.section) &&
      typeof rule.member === 'string' && Boolean(rule.member) &&
      typeof rule.upstreamDeprecated === 'boolean' &&
      (rule.upstreamReplacement === null || typeof rule.upstreamReplacement === 'string') &&
      typeof rule.targetDeprecated === 'boolean' &&
      (rule.targetReplacement === null || typeof rule.targetReplacement === 'string') &&
      Object.keys(rule).length === 6;
    if (!valid) {
      findings.push(`${mapping.upstreamTag}: invalid normalizations.deprecationEquivalences rule`);
      continue;
    }
    const key = `${rule.section}:${rule.member}`;
    if (seenDeprecations.has(key)) findings.push(`${mapping.upstreamTag}: duplicate deprecation normalization ${key}`);
    seenDeprecations.add(key);
    const sectionRewrites = new Map((mapping.rewrites?.[rule.section] ?? []).map((entry) => [entry.from, entry.to]));
    const targetName = sectionRewrites.get(rule.member) || rule.member;
    const source = (upstream?.[rule.section] ?? []).find((entry) => entry.name === rule.member);
    const candidate = (target?.[rule.section] ?? []).find((entry) => entry.name === targetName);
    if (!source) {
      findings.push(`${mapping.upstreamTag}: dangling upstream deprecation normalization ${key}`);
      continue;
    }
    if (!candidate) {
      findings.push(`${mapping.upstreamTag}: dangling target deprecation normalization ${key}`);
      continue;
    }
    const sourceDeprecated = Boolean(source.deprecated);
    const sourceReplacement = deprecationReplacement(source.deprecated);
    const targetDeprecated = Boolean(candidate.deprecated);
    const targetReplacement = deprecationReplacement(candidate.deprecated);
    if (
      sourceDeprecated !== rule.upstreamDeprecated ||
      sourceReplacement !== rule.upstreamReplacement
    ) findings.push(`${mapping.upstreamTag}: stale upstream deprecation normalization ${key}`);
    if (
      targetDeprecated !== rule.targetDeprecated ||
      targetReplacement !== rule.targetReplacement
    ) findings.push(`${mapping.upstreamTag}: stale target deprecation normalization ${key}`);
    const expectedReplacement = rewriteDeprecationReplacement(sourceReplacement, sectionRewrites);
    if (
      sourceDeprecated === targetDeprecated &&
      expectedReplacement === targetReplacement
    ) findings.push(`${mapping.upstreamTag}: stale equivalent deprecation normalization ${key}`);
  }

  validateTypeNormalizations(mapping, { upstream, target }, findings);

  const seenDefaults = new Set();
  for (const rule of normalizations.defaultEquivalences ?? []) {
    const keys = rule && typeof rule === 'object' ? Object.keys(rule) : [];
    const valid =
      (rule?.memberKind === 'attribute' || rule?.memberKind === 'property') &&
      typeof rule.member === 'string' &&
      Boolean(rule.member) &&
      Object.hasOwn(rule, 'upstream') &&
      Object.hasOwn(rule, 'target') &&
      isReviewedScalar(rule.upstream) &&
      isReviewedScalar(rule.target) &&
      rule.upstream !== rule.target &&
      keys.length === 4 &&
      keys.every((key) => ['memberKind', 'member', 'upstream', 'target'].includes(key));
    if (!valid) {
      findings.push(`${mapping.upstreamTag}: invalid normalizations.defaultEquivalences rule`);
      continue;
    }
    const key = normalizationKey(rule.memberKind, rule.member);
    if (seenDefaults.has(key)) {
      findings.push(`${mapping.upstreamTag}: duplicate normalizations.defaultEquivalences rule ${key}`);
    }
    seenDefaults.add(key);

    const section = rule.memberKind === 'attribute' ? 'attributes' : 'properties';
    const upstreamMember = (upstream?.[section] ?? []).find((entry) => entry.name === rule.member);
    const targetMember = (target?.[section] ?? []).find((entry) => entry.name === rule.member);
    if (!upstreamMember) {
      findings.push(`${mapping.upstreamTag}: dangling upstream normalization member ${key}`);
    } else if (!upstreamMember.hasDefault || upstreamMember.default !== rule.upstream) {
      findings.push(`${mapping.upstreamTag}: stale upstream default normalization ${key}`);
    }
    if (!targetMember) {
      findings.push(`${mapping.upstreamTag}: dangling target normalization member ${key}`);
    } else if (!targetMember.hasDefault || targetMember.default !== rule.target) {
      findings.push(`${mapping.upstreamTag}: stale target default normalization ${key}`);
    }
  }

  const seenAttributes = new Set();
  const seenProperties = new Set();
  for (const rule of normalizations.inferredAttributeSuppressions ?? []) {
    const keys = rule && typeof rule === 'object' ? Object.keys(rule) : [];
    const valid =
      typeof rule?.attribute === 'string' &&
      Boolean(rule.attribute) &&
      typeof rule.property === 'string' &&
      Boolean(rule.property) &&
      (rule.explicit === undefined || rule.explicit === true) &&
      keys.every((key) => key === 'attribute' || key === 'property' || key === 'explicit');
    if (!valid) {
      findings.push(`${mapping.upstreamTag}: invalid normalizations.inferredAttributeSuppressions rule`);
      continue;
    }
    if (seenAttributes.has(rule.attribute) || seenProperties.has(rule.property)) {
      findings.push(
        `${mapping.upstreamTag}: duplicate normalizations.inferredAttributeSuppressions rule ` + `${rule.attribute}:${rule.property}`,
      );
    }
    seenAttributes.add(rule.attribute);
    seenProperties.add(rule.property);

    const upstreamAttribute = (upstream?.attributes ?? []).find((entry) => entry.name === rule.attribute);
    const upstreamProperty = (upstream?.properties ?? []).find((entry) => entry.name === rule.property);
    const targetAttribute = (target?.attributes ?? []).find((entry) => entry.name === rule.attribute);
    const targetProperty = (target?.properties ?? []).find((entry) => entry.name === rule.property);
    if (!upstreamAttribute) {
      findings.push(`${mapping.upstreamTag}: dangling inferred upstream attribute ${rule.attribute}`);
    } else {
      if (upstreamAttribute.inferred !== true && rule.explicit !== true) {
        findings.push(`${mapping.upstreamTag}: cannot suppress explicit upstream attribute ${rule.attribute}`);
      }
      if (upstreamAttribute.inferred === true && rule.explicit === true) {
        findings.push(`${mapping.upstreamTag}: stale explicit attribute suppression ${rule.attribute}`);
      }
      if (upstreamAttribute.property !== rule.property) {
        findings.push(`${mapping.upstreamTag}: stale inferred attribute property ${rule.attribute}:${rule.property}`);
      }
    }
    if (!upstreamProperty) {
      findings.push(`${mapping.upstreamTag}: dangling inferred upstream property ${rule.property}`);
    }
    if (!targetProperty) {
      findings.push(`${mapping.upstreamTag}: dangling inferred target property ${rule.property}`);
    }
    if (targetAttribute) {
      findings.push(`${mapping.upstreamTag}: stale inferred attribute suppression ${rule.attribute}`);
    }
  }

  const seenDerivedDefaults = new Set();
  for (const rule of normalizations.derivedDefaultEquivalences ?? []) {
    const keys = rule && typeof rule === 'object' ? Object.keys(rule) : [];
    const valid =
      (rule?.memberKind === 'attribute' || rule?.memberKind === 'property') &&
      typeof rule.member === 'string' &&
      Boolean(rule.member) &&
      Object.hasOwn(rule, 'upstream') &&
      Object.hasOwn(rule, 'target') &&
      isReviewedScalar(rule.upstream) &&
      isReviewedScalar(rule.target) &&
      keys.length === 4 &&
      keys.every((key) => ['memberKind', 'member', 'upstream', 'target'].includes(key));
    if (!valid) {
      findings.push(`${mapping.upstreamTag}: invalid normalizations.derivedDefaultEquivalences rule`);
      continue;
    }
    const key = normalizationKey(rule.memberKind, rule.member);
    if (seenDerivedDefaults.has(key)) {
      findings.push(`${mapping.upstreamTag}: duplicate normalizations.derivedDefaultEquivalences rule ${key}`);
    }
    seenDerivedDefaults.add(key);

    const section = rule.memberKind === 'attribute' ? 'attributes' : 'properties';
    const upstreamMember = (upstream?.[section] ?? []).find((entry) => entry.name === rule.member);
    const targetMember = (target?.[section] ?? []).find((entry) => entry.name === rule.member);
    if (!upstreamMember) {
      findings.push(`${mapping.upstreamTag}: dangling derived-default upstream member ${key}`);
    } else if (!upstreamMember.hasDefault || upstreamMember.default !== rule.upstream) {
      findings.push(`${mapping.upstreamTag}: stale derived upstream default ${key}`);
    }
    if (!targetMember) {
      findings.push(`${mapping.upstreamTag}: dangling derived-default target member ${key}`);
    } else if (targetMember.hasDefault) {
      findings.push(`${mapping.upstreamTag}: stale derived target default ${key}`);
    }
  }

  const seenMethods = new Set();
  for (const rule of normalizations.unknownMethodReturnTypes ?? []) {
    const keys = rule && typeof rule === 'object' ? Object.keys(rule) : [];
    const valid =
      typeof rule?.method === 'string' &&
      Boolean(rule.method) &&
      keys.length === 1 &&
      keys[0] === 'method';
    if (!valid) {
      findings.push(`${mapping.upstreamTag}: invalid normalizations.unknownMethodReturnTypes rule`);
      continue;
    }
    if (seenMethods.has(rule.method)) {
      findings.push(`${mapping.upstreamTag}: duplicate normalizations.unknownMethodReturnTypes rule ${rule.method}`);
    }
    seenMethods.add(rule.method);

    const upstreamMethod = (upstream?.methods ?? []).find((entry) => entry.name === rule.method);
    const targetMethod = (target?.methods ?? []).find((entry) => entry.name === rule.method);
    if (!upstreamMethod) {
      findings.push(`${mapping.upstreamTag}: dangling unknown-return upstream method ${rule.method}`);
    } else if (
      !(upstreamMethod.overloads ?? []).some(
        (overload) =>
          overload.returnType === 'unknown' ||
          overload.returnType === UNSPECIFIED_PUBLIC_DOCUMENTATION,
      )
    ) {
      findings.push(`${mapping.upstreamTag}: stale unknown-return normalization ${rule.method}`);
    }
    if (!targetMethod) {
      findings.push(`${mapping.upstreamTag}: dangling unknown-return target method ${rule.method}`);
    } else if (
      (targetMethod.overloads ?? []).every(
        (overload) =>
          overload.returnType === 'unknown' ||
          overload.returnType === UNSPECIFIED_PUBLIC_DOCUMENTATION,
      )
    ) {
      findings.push(`${mapping.upstreamTag}: stale concrete target return normalization ${rule.method}`);
    }
  }

  // Two shapes of reviewed cancelability difference, kept apart so the safe one can be checked
  // mechanically. `cancelabilityEquivalences` only ever widens (the target hands listeners strictly
  // more veto power than upstream documents), which is a superset no shipped consumer can be
  // relying against. `cancelabilityPathAdditions` covers the one reviewable narrowing: the target
  // stays cancelable on every path upstream documents and adds its own path — named in `addedPath`
  // — that announces itself non-cancelable, so no documented veto is lost. Everything else,
  // above all any target that drops to `never`, keeps reporting cancelability-mismatch.
  const seenCancelabilities = new Set();
  const cancelabilityPrefix = mapping.upstreamTag?.startsWith('sl-') ? 'sl-' : 'wa-';
  const cancelabilityEventRewrites = new Map(
    (mapping.rewrites?.events ?? []).map((entry) => [entry.from, entry.to]),
  );
  for (const [section, allowedKeys] of [
    ['cancelabilityEquivalences', ['event', 'upstream', 'target']],
    ['cancelabilityPathAdditions', ['event', 'upstream', 'target', 'addedPath']],
  ]) {
    for (const rule of normalizations[section] ?? []) {
      const keys = rule && typeof rule === 'object' ? Object.keys(rule) : [];
      const valid =
        typeof rule?.event === 'string' &&
        Boolean(rule.event) &&
        CANCELABILITY_RANK.has(rule.upstream) &&
        CANCELABILITY_RANK.has(rule.target) &&
        keys.length === allowedKeys.length &&
        keys.every((key) => allowedKeys.includes(key)) &&
        (section === 'cancelabilityEquivalences'
          ? CANCELABILITY_RANK.get(rule.target) > CANCELABILITY_RANK.get(rule.upstream)
          : rule.upstream === 'always' &&
            rule.target === 'conditional' &&
            typeof rule.addedPath === 'string' &&
            Boolean(rule.addedPath));
      if (!valid) {
        findings.push(`${mapping.upstreamTag}: invalid normalizations.${section} rule`);
        continue;
      }
      if (seenCancelabilities.has(rule.event)) {
        findings.push(`${mapping.upstreamTag}: duplicate cancelability normalization ${rule.event}`);
      }
      seenCancelabilities.add(rule.event);

      const upstreamEvent = (upstream?.events ?? []).find((entry) => entry.name === rule.event);
      const targetName =
        cancelabilityEventRewrites.get(rule.event) || mappedEventName(rule.event, cancelabilityPrefix);
      const targetEvent = (target?.events ?? []).find((entry) => entry.name === targetName);
      if (!upstreamEvent) {
        findings.push(`${mapping.upstreamTag}: dangling upstream cancelability normalization ${rule.event}`);
      } else if (upstreamEvent.cancelable !== rule.upstream) {
        findings.push(`${mapping.upstreamTag}: stale upstream cancelability normalization ${rule.event}`);
      }
      if (!targetEvent) {
        findings.push(`${mapping.upstreamTag}: dangling target cancelability normalization ${rule.event}`);
      } else if (targetEvent.cancelable !== rule.target) {
        findings.push(`${mapping.upstreamTag}: stale target cancelability normalization ${rule.event}`);
      }
    }
  }

  return findings.sort();
}
