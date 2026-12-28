import {
  CANCELABILITY_RANK,
  MIGRATION_ATTRIBUTE_EXCLUSIONS,
  UNSPECIFIED_PUBLIC_DOCUMENTATION,
  hasOwn,
  mappedEventName,
  unique,
} from './schema.mjs';
import {
  eventTypeCompatible,
  hasPublishedType,
  mappedPublicType,
  methodOverloadsMatch,
  publicTypeCompatible,
  reviewedTypeEquivalent,
} from './type-compatibility.mjs';

export function polarity(name) {
  if (/^(?:no|not|without|hide|disable)-/.test(name)) return -1;
  if (/^(?:with|show|enable)-/.test(name)) return 1;
  return 0;
}

function polarityStem(name) {
  return name.replace(/^(?:no|not|without|hide|disable|with|show|enable)-/, '');
}

function pushMissing(drift, code, section, name) {
  drift.push({ code, section, member: name });
}

function normalizedExpectedDefault(normalizations, memberKind, member, upstreamDefault) {
  const rule = (normalizations.defaultEquivalences ?? []).find(
    (entry) => entry.memberKind === memberKind && entry.member === member && entry.upstream === upstreamDefault,
  );
  return rule ? rule.target : upstreamDefault;
}

function reviewedAttributeProperty(normalizations, attribute, upstreamProperty, targetProperty) {
  return (normalizations.attributePropertyEquivalences ?? []).some(
    (entry) =>
      entry.attribute === attribute &&
      entry.upstream === upstreamProperty &&
      entry.target === targetProperty,
  );
}

function reviewedReflection(normalizations, memberKind, member, upstreamReflects, targetReflects) {
  return (normalizations.reflectionEquivalences ?? []).some(
    (entry) =>
      entry.memberKind === memberKind &&
      entry.member === member &&
      entry.upstream === upstreamReflects &&
      entry.target === targetReflects,
  );
}

function reviewedCssDefault(normalizations, member, upstreamEntry, targetEntry) {
  return (normalizations.cssDefaultEquivalences ?? []).some(
    (entry) =>
      entry.member === member &&
      entry.upstreamHasDefault === upstreamEntry.hasDefault &&
      (!entry.upstreamHasDefault || entry.upstream === upstreamEntry.default) &&
      entry.targetHasDefault === targetEntry.hasDefault &&
      (!entry.targetHasDefault || entry.target === targetEntry.default),
  );
}

export function deprecationReplacement(value) {
  if (value && typeof value === 'object') {
    const replacement = value.replacement;
    if (!replacement || typeof replacement !== 'object') return null;
    // A replacement can carry a required value as well as a member name (`canvas="auto"`).
    // Preserve that executable spelling when it is a direct attribute/property usage, while
    // host-CSS and selector examples normalize to the public replacement member itself.
    const usage = typeof replacement.usage === 'string' ? replacement.usage.trim() : '';
    const assignment = /^([a-z][a-z0-9-]*)\s*=\s*["'][^"']+["']$/iu.exec(usage);
    if (assignment?.[1] === replacement.name) return usage.replace(/\s+/gu, '');
    return typeof replacement.name === 'string' && replacement.name ? replacement.name : null;
  }
  if (typeof value !== 'string') return null;
  return /\buse\s+(?:the\s+)?`([^`]+)`/iu.exec(value)?.[1] ??
    // The negative lookahead prevents generic prose such as "use the part named after the
    // component" from being misread as a replacement literally named `the`.
    /\buse\s+(?:the\s+)?(?!the\b)([a-z][a-z0-9-]*)\s+(?:part|property|attribute|slot|method)\b/iu.exec(value)?.[1] ??
    null;
}

function reviewedDeprecation(
  normalizations,
  section,
  member,
  upstreamDeprecated,
  upstreamReplacement,
  targetDeprecated,
  targetReplacement,
) {
  return (normalizations.deprecationEquivalences ?? []).some(
    (entry) =>
      entry.section === section &&
      entry.member === member &&
      entry.upstreamDeprecated === upstreamDeprecated &&
      entry.upstreamReplacement === upstreamReplacement &&
      entry.targetDeprecated === targetDeprecated &&
      entry.targetReplacement === targetReplacement,
  );
}

export function rewriteDeprecationReplacement(replacement, rewrites) {
  if (replacement === null) return null;
  const assignment = /^([a-z][a-z0-9-]*)(=.*)$/iu.exec(replacement);
  if (assignment) return `${rewrites.get(assignment[1]) || assignment[1]}${assignment[2]}`;
  return rewrites.get(replacement) || replacement;
}

function reviewedDerivedDefault(normalizations, memberKind, member, upstreamDefault, candidate) {
  if (candidate.hasDefault) return false;
  return (normalizations.derivedDefaultEquivalences ?? []).some(
    (entry) =>
      entry.memberKind === memberKind &&
      entry.member === member &&
      entry.upstream === upstreamDefault,
  );
}

// Both cancelability reviews are keyed on the upstream event name and pin both observed labels, so
// a rule stops matching the moment either side moves and `validateMappingNormalizations` reports it
// as stale rather than letting it keep suppressing a difference nobody reviewed. The direction test
// lives here as well as in that validator on purpose: a hand-written rule pointing the wrong way is
// a finding, not a suppression, so the drift it names has to survive the comparison too.
function reviewedCancelability(normalizations, event, upstreamCancelable, targetCancelable) {
  const upstreamRank = CANCELABILITY_RANK.get(upstreamCancelable);
  const targetRank = CANCELABILITY_RANK.get(targetCancelable);
  if (upstreamRank === undefined || targetRank === undefined) return false;
  const matches = (entry) =>
    entry.event === event && entry.upstream === upstreamCancelable && entry.target === targetCancelable;
  if (targetRank > upstreamRank) return (normalizations.cancelabilityEquivalences ?? []).some(matches);
  // The single reviewable narrowing is a Lyra-only emission path that announces itself
  // non-cancelable while every upstream-documented path stays vetoable. A target that drops to
  // `never` has given up the veto outright and is reviewable by nobody.
  return (
    upstreamCancelable === 'always' &&
    targetCancelable === 'conditional' &&
    (normalizations.cancelabilityPathAdditions ?? []).some(matches)
  );
}

function insertionPreservesDefault(rewrites, memberKind, member, upstreamDefault) {
  return (rewrites.defaults ?? []).some(
    (rule) =>
      rule.action === 'insert-if-absent' &&
      rule.memberKind === memberKind &&
      rule.member === member &&
      rule.value === upstreamDefault,
  );
}

export function compareMappedSurfaces(upstream, target, { upstreamPrefix, rewrites = {}, normalizations = {} } = {}) {
  const drift = [];
  const attributeRewrites = new Map((rewrites.attributes ?? []).map((entry) => [entry.from, entry.to]));
  const propertyRewrites = new Map((rewrites.properties ?? []).map((entry) => [entry.from, entry.to]));
  // A rule carrying `value` migrates a boolean spelling to `to="value"`: the two members differ in
  // type, default and reflection by construction, so only the target's existence is compared.
  const valuedAttributes = new Set((rewrites.attributes ?? []).filter((entry) => entry.value !== undefined).map((entry) => entry.from));
  const valuedProperties = new Set((rewrites.properties ?? []).filter((entry) => entry.value !== undefined).map((entry) => entry.from));
  const eventRewrites = new Map((rewrites.events ?? []).map((entry) => [entry.from, entry.to]));
  const methodRewrites = new Map((rewrites.methods ?? []).map((entry) => [entry.from, entry.to]));
  const sectionDeprecationRewrites = new Map([
    ['attributes', attributeRewrites],
    ['properties', propertyRewrites],
    ['events', eventRewrites],
    ['methods', methodRewrites],
    ['staticProperties', new Map()],
    ['staticMethods', new Map()],
    ['moduleExports', new Map()],
    ...['slots', 'parts', 'cssProperties', 'cssStates'].map((section) => [
      section,
      new Map((rewrites[section] ?? []).map((entry) => [entry.from, entry.to])),
    ]),
  ]);
  const unknownMethodReturnTypes = new Set(
    (normalizations.unknownMethodReturnTypes ?? []).map((entry) => entry.method),
  );
  const inferredAttributeSuppressions = new Map(
    (normalizations.inferredAttributeSuppressions ?? []).map((entry) => [entry.attribute, entry]),
  );
  const suppressionRequiredProperties = new Set();
  const suppressedAttributes = new Set();
  const excludedAttributeProperties = new Set(
    (upstream.attributes ?? [])
      .filter((attribute) => Object.hasOwn(MIGRATION_ATTRIBUTE_EXCLUSIONS, attribute.name))
      .map((attribute) => attribute.property)
      .filter(Boolean),
  );
  const compareDeprecation = (section, upstreamMember, targetMember) => {
    const upstreamDeprecated = Boolean(upstreamMember.deprecated);
    const targetDeprecated = Boolean(targetMember.deprecated);
    const upstreamReplacement = deprecationReplacement(upstreamMember.deprecated);
    const targetReplacement = deprecationReplacement(targetMember.deprecated);
    const expectedReplacement = rewriteDeprecationReplacement(
      upstreamReplacement,
      sectionDeprecationRewrites.get(section) ?? new Map(),
    );
    const mismatch = upstreamDeprecated !== targetDeprecated ||
      (upstreamDeprecated && targetDeprecated && expectedReplacement !== targetReplacement);
    if (
      mismatch &&
      !reviewedDeprecation(
        normalizations,
        section,
        upstreamMember.name,
        upstreamDeprecated,
        upstreamReplacement,
        targetDeprecated,
        targetReplacement,
      )
    ) {
      drift.push({
        code: upstreamDeprecated === targetDeprecated
          ? 'deprecation-replacement-mismatch'
          : 'deprecation-mismatch',
        section,
        member: upstreamMember.name,
        expected: upstreamDeprecated ? expectedReplacement ?? true : false,
        actual: targetDeprecated ? targetReplacement ?? true : false,
      });
    }
  };

  for (const attribute of upstream.attributes ?? []) {
    if (Object.hasOwn(MIGRATION_ATTRIBUTE_EXCLUSIONS, attribute.name)) continue;
    const suppression = inferredAttributeSuppressions.get(attribute.name);
    const requiredProperty = suppression?.property;
    if (requiredProperty && (attribute.inferred === true || suppression.explicit === true)) {
      suppressionRequiredProperties.add(requiredProperty);
      suppressedAttributes.add(attribute.name);
      if (!(target.properties ?? []).some((property) => property.name === requiredProperty)) {
        pushMissing(drift, 'missing-property', 'properties', requiredProperty);
      }
      continue;
    }
    const expectedName = attributeRewrites.get(attribute.name) || attribute.name;
    const candidate = (target.attributes ?? []).find((entry) => entry.name === expectedName);
    if (valuedAttributes.has(attribute.name)) {
      if (!candidate) pushMissing(drift, 'missing-attribute', 'attributes', attribute.name);
      continue;
    }
    if (!candidate) {
      const opposite = (target.attributes ?? []).find(
        (entry) => polarityStem(entry.name) === polarityStem(expectedName) && polarity(entry.name) !== polarity(expectedName),
      );
      if (opposite) {
        drift.push({
          code: 'polarity-mismatch',
          section: 'attributes',
          member: attribute.name,
          expected: expectedName,
          actual: opposite.name,
        });
      } else {
        pushMissing(drift, 'missing-attribute', 'attributes', attribute.name);
      }
      continue;
    }
    const expectedType = mappedPublicType(attribute.type, upstreamPrefix);
    if (
      hasPublishedType(attribute.type) &&
      !publicTypeCompatible(expectedType, candidate.type) &&
      !reviewedTypeEquivalent(normalizations, 'attribute', attribute.name, attribute.type, candidate.type)
    ) {
      drift.push({
        code: 'type-mismatch',
        section: 'attributes',
        member: attribute.name,
        expected: expectedType,
        actual: candidate.type,
      });
    }
    const expectedProperty = propertyRewrites.get(attribute.property) || attribute.property;
    if (
      expectedProperty !== candidate.property &&
      !reviewedAttributeProperty(
        normalizations,
        attribute.name,
        attribute.property,
        candidate.property,
      )
    ) {
      drift.push({
        code: 'attribute-property-mismatch',
        section: 'attributes',
        member: attribute.name,
        expected: expectedProperty,
        actual: candidate.property,
      });
    }
    if (
      attribute.reflects !== candidate.reflects &&
      !reviewedReflection(
        normalizations,
        'attribute',
        attribute.name,
        attribute.reflects,
        candidate.reflects,
      )
    ) {
      drift.push({
        code: 'reflection-mismatch',
        section: 'attributes',
        member: attribute.name,
        expected: attribute.reflects,
        actual: hasOwn(candidate, 'reflects') ? candidate.reflects : null,
      });
    }
    const expectedDefault = normalizedExpectedDefault(normalizations, 'attribute', attribute.name, attribute.default);
    if (
      attribute.hasDefault &&
      (!candidate.hasDefault || candidate.default !== expectedDefault) &&
      !reviewedDerivedDefault(normalizations, 'attribute', attribute.name, attribute.default, candidate) &&
      !insertionPreservesDefault(rewrites, 'attribute', attribute.name, expectedDefault)
    ) {
      drift.push({
        code: 'default-mismatch',
        section: 'attributes',
        member: attribute.name,
        expected: expectedDefault,
        actual: candidate.hasDefault ? candidate.default : null,
      });
    }
    compareDeprecation('attributes', attribute, candidate);
  }

  for (const property of upstream.properties ?? []) {
    if (excludedAttributeProperties.has(property.name)) continue;
    const expectedName = propertyRewrites.get(property.name) || property.name;
    const candidate = (target.properties ?? []).find((entry) => entry.name === expectedName);
    if (!candidate && suppressionRequiredProperties.has(expectedName)) continue;
    if (valuedProperties.has(property.name)) {
      if (!candidate) pushMissing(drift, 'missing-property', 'properties', property.name);
      continue;
    }
    if ((upstream.attributes ?? []).some((attribute) =>
      attribute.property === property.name && !suppressedAttributes.has(attribute.name))) {
      // Attribute comparison already owns this member's type, reflection, and default. The
      // corresponding JavaScript property remains a separate public contract for existence and
      // writability, so deduplication must not erase a writable-to-readonly loss.
      if (!candidate) pushMissing(drift, 'missing-property', 'properties', property.name);
      else if (property.readonly === false && candidate.readonly !== false) {
        drift.push({
          code: 'readonly-mismatch',
          section: 'properties',
          member: property.name,
          expected: property.readonly,
          actual: hasOwn(candidate, 'readonly') ? candidate.readonly : null,
        });
      }
      if (candidate) compareDeprecation('properties', property, candidate);
      continue;
    }
    if (!candidate) pushMissing(drift, 'missing-property', 'properties', property.name);
    else {
      const expectedType = mappedPublicType(property.type, upstreamPrefix);
      if (
        hasPublishedType(property.type) &&
        !publicTypeCompatible(expectedType, candidate.type) &&
        !reviewedTypeEquivalent(normalizations, 'property', property.name, property.type, candidate.type)
      ) {
        drift.push({
          code: 'type-mismatch',
          section: 'properties',
          member: property.name,
          expected: expectedType,
          actual: candidate.type,
        });
      }
      if (
        property.reflects !== candidate.reflects &&
        !reviewedReflection(
          normalizations,
          'property',
          property.name,
          property.reflects,
          candidate.reflects,
        )
      ) {
        drift.push({
          code: 'reflection-mismatch',
          section: 'properties',
          member: property.name,
          expected: property.reflects,
          actual: hasOwn(candidate, 'reflects') ? candidate.reflects : null,
        });
      }
      if (property.readonly === false && candidate.readonly !== false) {
        drift.push({
          code: 'readonly-mismatch',
          section: 'properties',
          member: property.name,
          expected: property.readonly,
          actual: hasOwn(candidate, 'readonly') ? candidate.readonly : null,
        });
      }
      const expectedDefault = normalizedExpectedDefault(normalizations, 'property', property.name, property.default);
      compareDeprecation('properties', property, candidate);
      if (
        !property.hasDefault ||
        (candidate.hasDefault && candidate.default === expectedDefault) ||
        reviewedDerivedDefault(normalizations, 'property', property.name, property.default, candidate) ||
        insertionPreservesDefault(rewrites, 'property', property.name, expectedDefault)
      ) continue;
      drift.push({
        code: 'default-mismatch',
        section: 'properties',
        member: property.name,
        expected: expectedDefault,
        actual: candidate.hasDefault ? candidate.default : null,
      });
    }
  }

  for (const property of upstream.staticProperties ?? []) {
    const candidate = (target.staticProperties ?? []).find((entry) => entry.name === property.name);
    if (!candidate) {
      pushMissing(drift, 'missing-static-property', 'staticProperties', property.name);
      continue;
    }
    const expectedType = mappedPublicType(property.type, upstreamPrefix);
    if (
      hasPublishedType(property.type) &&
      !publicTypeCompatible(expectedType, candidate.type) &&
      !reviewedTypeEquivalent(
        normalizations,
        'staticProperty',
        property.name,
        property.type,
        candidate.type,
      )
    ) {
      drift.push({
        code: 'static-property-type-mismatch',
        section: 'staticProperties',
        member: property.name,
        expected: expectedType,
        actual: candidate.type,
      });
    }
    if (property.readonly === false && candidate.readonly !== false) {
      drift.push({
        code: 'static-property-readonly-mismatch',
        section: 'staticProperties',
        member: property.name,
        expected: false,
        actual: hasOwn(candidate, 'readonly') ? candidate.readonly : null,
      });
    }
    compareDeprecation('staticProperties', property, candidate);
  }

  for (const [section, code] of [
    ['slots', 'missing-slot'],
    ['parts', 'missing-part'],
    ['cssProperties', 'missing-css-property'],
    ['cssStates', 'missing-css-state'],
  ]) {
    const targetEntries = new Map((target[section] ?? []).map((entry) => [entry.name, entry]));
    const sectionRewrites = new Map((rewrites[section] ?? []).map((entry) => [entry.from, entry.to]));
    for (const entry of upstream[section] ?? []) {
      const expectedName = sectionRewrites.get(entry.name) || entry.name;
      const candidate = targetEntries.get(expectedName);
      if (!candidate) {
        pushMissing(drift, code, section, entry.name);
        continue;
      }
      if (section === 'cssProperties') {
        const defaultsMatch =
          entry.hasDefault === candidate.hasDefault &&
          (!entry.hasDefault || entry.default === candidate.default);
        if (
          !defaultsMatch &&
          !reviewedCssDefault(normalizations, entry.name, entry, candidate)
        ) {
          drift.push({
            code: 'css-default-mismatch',
            section,
            member: entry.name,
            expectedHasDefault: entry.hasDefault,
            expected: entry.hasDefault ? entry.default : null,
            actualHasDefault: candidate.hasDefault,
            actual: candidate.hasDefault ? candidate.default : null,
          });
        }
      }
      compareDeprecation(section, entry, candidate);
    }
  }

  for (const method of upstream.methods ?? []) {
    const expectedName = methodRewrites.get(method.name) || method.name;
    const candidate = (target.methods ?? []).find((entry) => entry.name === expectedName);
    if (!candidate) {
      pushMissing(drift, 'missing-method', 'methods', method.name);
    } else if (
      !methodOverloadsMatch(
        method.name,
        method.overloads,
        candidate.overloads,
        upstreamPrefix,
        normalizations,
        unknownMethodReturnTypes.has(method.name),
      )
    ) {
      drift.push({
        code: 'method-signature-mismatch',
        section: 'methods',
        member: method.name,
        expected: method.overloads,
        actual: candidate.overloads,
      });
    }
    if (candidate) compareDeprecation('methods', method, candidate);
  }

  for (const method of upstream.staticMethods ?? []) {
    const candidate = (target.staticMethods ?? []).find((entry) => entry.name === method.name);
    if (!candidate) {
      pushMissing(drift, 'missing-static-method', 'staticMethods', method.name);
    } else if (
      !methodOverloadsMatch(
        method.name,
        method.overloads,
        candidate.overloads,
        upstreamPrefix,
        normalizations,
      )
    ) {
      drift.push({
        code: 'static-method-signature-mismatch',
        section: 'staticMethods',
        member: method.name,
        expected: method.overloads,
        actual: candidate.overloads,
      });
    }
    if (candidate) compareDeprecation('staticMethods', method, candidate);
  }

  for (const exported of upstream.moduleExports ?? []) {
    const candidates = (target.moduleExports ?? []).filter((entry) => entry.name === exported.name);
    if (candidates.length === 0) {
      drift.push({
        code: 'missing-module-export',
        section: 'moduleExports',
        member: exported.name,
        module: exported.module,
      });
      continue;
    }
    if (exported.kind === 'unknown') continue;
    const sameKind = candidates.filter((entry) => entry.kind === exported.kind);
    if (sameKind.length === 0) {
      drift.push({
        code: 'module-export-kind-mismatch',
        section: 'moduleExports',
        member: exported.name,
        module: exported.module,
        expected: exported.kind,
        actual: unique(candidates.map((entry) => entry.kind)),
      });
      continue;
    }
    if (exported.kind === 'function') {
      const compatible = sameKind.some((candidate) =>
        methodOverloadsMatch(
          exported.name,
          exported.overloads,
          candidate.overloads,
          upstreamPrefix,
          normalizations,
        ),
      );
      if (!compatible) {
        drift.push({
          code: 'module-export-signature-mismatch',
          section: 'moduleExports',
          member: exported.name,
          module: exported.module,
          expected: exported.overloads,
          actual: sameKind.map((candidate) => candidate.overloads),
        });
      }
    } else if (
      hasPublishedType(exported.type) &&
      !sameKind.some((candidate) =>
        publicTypeCompatible(mappedPublicType(exported.type, upstreamPrefix), candidate.type) ||
        reviewedTypeEquivalent(
          normalizations,
          'moduleExport',
          exported.name,
          exported.type,
          candidate.type,
        ),
      )
    ) {
      drift.push({
        code: 'module-export-type-mismatch',
        section: 'moduleExports',
        member: exported.name,
        module: exported.module,
        expected: mappedPublicType(exported.type, upstreamPrefix),
        actual: unique(sameKind.map((candidate) => candidate.type)),
      });
    }
  }

  for (const event of upstream.events ?? []) {
    const expectedName = eventRewrites.get(event.name) || mappedEventName(event.name, upstreamPrefix);
    const candidate = (target.events ?? []).find((entry) => entry.name === expectedName);
    if (!candidate) {
      pushMissing(drift, 'missing-event', 'events', event.name);
    } else {
      const expectedType = mappedPublicType(event.type, upstreamPrefix);
      if (
        hasPublishedType(event.type) &&
        !eventTypeCompatible(expectedType, candidate.type, normalizations) &&
        !reviewedTypeEquivalent(
          normalizations,
          'event',
          event.name,
          event.type,
          candidate.type,
        )
      ) {
        drift.push({
          code: 'event-type-mismatch',
          section: 'events',
          member: event.name,
          expected: expectedType,
          actual: candidate.type,
        });
      }
      if (
        event.cancelable !== UNSPECIFIED_PUBLIC_DOCUMENTATION &&
        candidate.cancelable !== event.cancelable &&
        !reviewedCancelability(normalizations, event.name, event.cancelable, candidate.cancelable)
      ) {
        drift.push({
          code: 'cancelability-mismatch',
          section: 'events',
          member: event.name,
          expected: event.cancelable,
          actual: candidate.cancelable,
        });
      }
      for (const [field, code] of [
        ['constructor', 'event-constructor-mismatch'],
        ['bubbles', 'event-bubbles-mismatch'],
        ['composed', 'event-composed-mismatch'],
      ]) {
        if (!hasOwn(event, field) || candidate[field] === event[field]) continue;
        drift.push({
          code,
          section: 'events',
          member: event.name,
          expected: event[field],
          actual: hasOwn(candidate, field) ? candidate[field] : null,
        });
      }
      compareDeprecation('events', event, candidate);
    }
  }

  if (upstream.form?.associated && !target.form?.associated) {
    drift.push({
      code: 'form-association-mismatch',
      section: 'form',
      member: 'associated',
    });
  }
  for (const property of upstream.form?.properties ?? []) {
    if (!(target.form?.properties ?? []).includes(property)) pushMissing(drift, 'missing-form-property', 'form', property);
  }
  for (const method of upstream.form?.methods ?? []) {
    if (!(target.form?.methods ?? []).includes(method)) pushMissing(drift, 'missing-form-method', 'form', method);
  }
  for (const event of upstream.native?.forwardedEvents ?? []) {
    if (!(target.native?.forwardedEvents ?? []).includes(event)) pushMissing(drift, 'missing-native-event', 'native', event);
  }
  for (const method of upstream.native?.delegatedMethods ?? []) {
    if (!(target.native?.delegatedMethods ?? []).includes(method)) pushMissing(drift, 'missing-native-method', 'native', method);
  }

  return drift.sort((a, b) => `${a.section}:${a.member}:${a.code}`.localeCompare(`${b.section}:${b.member}:${b.code}`));
}
