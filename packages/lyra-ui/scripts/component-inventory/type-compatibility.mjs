import { splitTopLevel } from '../public-api-diff-types.mjs';
import { eventConstructor } from './manifest-normalization.mjs';
import { UNSPECIFIED_PUBLIC_DOCUMENTATION, mappedEventName, normalizationKey } from './schema.mjs';

function containsTypePositionKeyword(type, keyword) {
  if (typeof type !== 'string') return false;
  let quote = null;
  for (let index = 0; index < type.length;) {
    const character = type[index];
    if (quote) {
      if (character === '\\') {
        index += 2;
        continue;
      }
      if (character === quote) quote = null;
      index++;
      continue;
    }
    if (character === "'" || character === '"' || character === '`') {
      quote = character;
      index++;
      continue;
    }
    if (/[A-Za-z_$]/u.test(character)) {
      let end = index + 1;
      while (end < type.length && /[A-Za-z0-9_$]/u.test(type[end])) end++;
      if (type.slice(index, end) === keyword) {
        let next = end;
        while (next < type.length && /\s/u.test(type[next])) next++;
        if (type[next] === '?') {
          next++;
          while (next < type.length && /\s/u.test(type[next])) next++;
        }
        // A keyword is an ordinary identifier when it names a property/method in a type literal.
        // It is unsafe only in a type position (`value: unknown`, `Array<unknown>`, `unknown[]`,
        // unions, and so on).
        if (type[next] !== ':' && type[next] !== '(') return true;
      }
      index = end;
      continue;
    }
    index++;
  }
  return false;
}

function containsAnyTypeKeyword(type) {
  return containsTypePositionKeyword(type, 'any');
}

function containsUnknownTypeKeyword(type) {
  return containsTypePositionKeyword(type, 'unknown');
}

function containsTemplateInterpolation(type) {
  return typeof type === 'string' && type.includes('$' + '{');
}

function structuralTypeAliasMap(normalizations) {
  return new Map(
    (normalizations?.structuralTypeAliases ?? [])
      .filter(
        (entry) =>
          typeof entry?.name === 'string' &&
          typeof entry.target === 'string',
      )
      .map((entry) => [entry.name, entry.target]),
  );
}

function typeContainsIdentifier(type, identifier) {
  if (typeof type !== 'string') return false;
  return new RegExp(
    `(^|[^A-Za-z0-9_$])${identifier.replace(/[.*+?^${}()|[\]\\]/gu, '\\$&')}([^A-Za-z0-9_$]|$)`,
    'u',
  ).test(type);
}

function expandStructuralTypeAliases(type, normalizations, resolving = new Set()) {
  if (typeof type !== 'string') return type;
  const aliases = structuralTypeAliasMap(normalizations);
  if (aliases.size === 0) return type;
  let expanded = '';
  let quote = null;
  for (let index = 0; index < type.length;) {
    const character = type[index];
    if (quote) {
      expanded += character;
      if (character === '\\' && index + 1 < type.length) {
        expanded += type[index + 1];
        index += 2;
        continue;
      }
      if (character === quote) quote = null;
      index += 1;
      continue;
    }
    if (character === "'" || character === '"' || character === '`') {
      quote = character;
      expanded += character;
      index += 1;
      continue;
    }
    if (/[A-Za-z_$]/u.test(character)) {
      let end = index + 1;
      while (end < type.length && /[A-Za-z0-9_$]/u.test(type[end])) end += 1;
      const identifier = type.slice(index, end);
      const target = aliases.get(identifier);
      if (typeof target === 'string' && !resolving.has(identifier)) {
        expanded += expandStructuralTypeAliases(
          target,
          normalizations,
          new Set([...resolving, identifier]),
        );
      } else {
        expanded += identifier;
      }
      index = end;
      continue;
    }
    expanded += character;
    index += 1;
  }
  return expanded;
}

export function reviewedTypeEquivalent(normalizations, memberKind, member, upstreamType, targetType) {
  // `any` is absence of a public contract, never an opaque-but-reviewed equivalent. Quoted
  // literal values such as `'any'` remain ordinary string-literal members.
  if (containsAnyTypeKeyword(upstreamType) || containsAnyTypeKeyword(targetType)) return false;
  if (memberKind === 'event') {
    // Published upstream manifests sometimes expose an unparameterized CustomEvent. That
    // incomplete source-side label may be related to Lyra's concrete EventMap projection by an
    // exact review, but a target-side bare CustomEvent is implicit `any` and cannot be blessed.
    if (
      isUnknownEventType(upstreamType) ||
      isUnknownEventType(targetType) ||
      isBareCustomEventType(targetType)
    ) {
      return false;
    }
  }
  return (normalizations.typeEquivalences ?? []).some(
    (entry) =>
      entry.memberKind === memberKind &&
      entry.member === member &&
      entry.upstream === upstreamType &&
      entry.target === targetType,
  );
}

function reviewedMethodParameterTypeEquivalent(
  normalizations,
  method,
  parameter,
  upstreamType,
  targetType,
) {
  // A method parameter can use a public named structural interface without changing which
  // upstream object literals callers may pass. This still needs an exact per-method review: a
  // generic alias rule would make a changed parameter contract invisible to migration checks.
  if (
    typeof upstreamType !== 'string' ||
    typeof targetType !== 'string' ||
    containsAnyTypeKeyword(upstreamType) ||
    containsAnyTypeKeyword(targetType) ||
    containsUnknownTypeKeyword(upstreamType) ||
    containsUnknownTypeKeyword(targetType) ||
    containsTemplateInterpolation(upstreamType) ||
    containsTemplateInterpolation(targetType)
  ) {
    return false;
  }
  return (normalizations.methodParameterTypeEquivalences ?? []).some(
    (entry) =>
      entry.method === method &&
      entry.parameter === parameter &&
      entry.upstream === upstreamType &&
      entry.target === targetType,
  );
}

export function mappedPublicType(type, upstreamPrefix) {
  if (typeof type !== 'string') return type;
  const sourcePrefix = upstreamPrefix === 'wa-' ? 'Wa' : upstreamPrefix === 'sl-' ? 'Sl' : null;
  return sourcePrefix
    ? type.replace(new RegExp(`\\b${sourcePrefix}([A-Z][A-Za-z0-9_$]*)\\b`, 'gu'), 'Lyra$1')
    : type;
}

export function hasPublishedType(type) {
  return Boolean(type) && type !== 'unknown' && type !== UNSPECIFIED_PUBLIC_DOCUMENTATION;
}

function splitTopLevelUnion(type) {
  const tokens = [];
  let start = 0;
  let depth = 0;
  let quote = null;
  for (let index = 0; index < type.length; index += 1) {
    const character = type[index];
    if (quote) {
      if (character === quote && type[index - 1] !== '\\') quote = null;
      continue;
    }
    if (character === "'" || character === '"' || character === '`') {
      quote = character;
      continue;
    }
    if ('([{<'.includes(character)) depth += 1;
    else if ([')', ']', '}', '>'].includes(character)) depth = Math.max(0, depth - 1);
    else if (character === '|' && depth === 0) {
      const token = type.slice(start, index).trim();
      if (token) tokens.push(token);
      start = index + 1;
    }
  }
  const token = type.slice(start).trim();
  if (token) tokens.push(token);
  return tokens;
}

function normalizedTypeTokens(type) {
  if (typeof type !== 'string') return [];
  return splitTopLevelUnion(type.replace(/^\s*\|\s*/u, '').replace(/\s+/gu, ' ').trim());
}

function literalPrimitive(token) {
  if (/^(?:'[^']*'|"[^"]*"|`[^`]*`)$/u.test(token)) return 'string';
  if (/^-?(?:\d+(?:\.\d*)?|\.\d+)$/u.test(token)) return 'number';
  if (token === 'true' || token === 'false') return 'boolean';
  return null;
}

export function publicTypeCompatible(expected, actual) {
  if (containsAnyTypeKeyword(expected) || containsAnyTypeKeyword(actual)) return false;
  const expectedTokens = normalizedTypeTokens(expected);
  const actualTokens = normalizedTypeTokens(actual);
  if (expectedTokens.length === actualTokens.length) {
    const actualSet = new Set(actualTokens);
    if (expectedTokens.every((token) => actualSet.has(token))) return true;
  }

  const actualSet = new Set(actualTokens);
  return expectedTokens.every((token) => {
    if (actualSet.has(token)) return true;
    const primitive = literalPrimitive(token);
    if (primitive && actualSet.has(primitive)) return true;
    if (token === 'array' && actualTokens.some((candidate) => /(?:\[\]|Array<.+>)$/u.test(candidate))) return true;
    return false;
  });
}

function canonicalEventType(type) {
  if (typeof type !== 'string') return undefined;
  const trimmed = type.trim();
  const customEvent = /^CustomEvent\s*</u.test(trimmed) && trimmed.endsWith('>');
  const detail = customEvent
    ? trimmed.slice(trimmed.indexOf('<') + 1, -1).trim()
    : trimmed;
  let canonical = '';
  let quote = null;
  let escaped = false;
  let curlyDepth = 0;
  let angleDepth = 0;
  let squareDepth = 0;
  let parenDepth = 0;
  for (const character of detail) {
    if (quote) {
      canonical += character;
      if (escaped) escaped = false;
      else if (character === '\\') escaped = true;
      else if (character === quote) quote = null;
      continue;
    }
    if (character === "'" || character === '"' || character === '`') {
      quote = character;
      canonical += character;
      continue;
    }
    if (/\s/u.test(character)) continue;
    if (character === '{') curlyDepth += 1;
    else if (character === '}') curlyDepth = Math.max(0, curlyDepth - 1);
    else if (character === '<') angleDepth += 1;
    else if (character === '>') angleDepth = Math.max(0, angleDepth - 1);
    else if (character === '[') squareDepth += 1;
    else if (character === ']') squareDepth = Math.max(0, squareDepth - 1);
    else if (character === '(') parenDepth += 1;
    else if (character === ')') parenDepth = Math.max(0, parenDepth - 1);
    if (
      character === ',' &&
      curlyDepth > 0 &&
      angleDepth === 0 &&
      squareDepth === 0 &&
      parenDepth === 0
    ) {
      canonical += ';';
    } else {
      canonical += character;
    }
  }
  return canonical.replace(/\bvoid\b/gu, 'undefined').replace(/;\}/gu, '}');
}

function stripBalancedOuterParentheses(type) {
  let text = type.trim();
  while (text.startsWith('(') && text.endsWith(')')) {
    let depth = 0;
    let quote = null;
    let closesAtEnd = false;
    for (let index = 0; index < text.length; index += 1) {
      const character = text[index];
      if (quote) {
        if (character === quote && text[index - 1] !== '\\') quote = null;
        continue;
      }
      if (character === "'" || character === '"' || character === '`') {
        quote = character;
        continue;
      }
      if (character === '(') depth += 1;
      else if (character === ')') {
        depth -= 1;
        if (depth === 0) {
          closesAtEnd = index === text.length - 1;
          break;
        }
      }
    }
    if (!closesAtEnd) break;
    text = text.slice(1, -1).trim();
  }
  return text;
}

function customEventDetailType(type) {
  const text = type.trim();
  const opening = /^CustomEvent\s*</u.exec(text);
  if (!opening) return undefined;
  const start = opening[0].lastIndexOf('<');
  let depth = 0;
  let quote = null;
  for (let index = start; index < text.length; index += 1) {
    const character = text[index];
    if (quote) {
      if (character === quote && text[index - 1] !== '\\') quote = null;
      continue;
    }
    if (character === "'" || character === '"' || character === '`') {
      quote = character;
      continue;
    }
    if (character === '<') depth += 1;
    else if (character === '>') {
      depth -= 1;
      if (depth === 0) {
        return text.slice(index + 1).trim() === ''
          ? text.slice(start + 1, index).trim()
          : undefined;
      }
    }
  }
  return undefined;
}

function hasTopLevelUnknown(type) {
  return splitTopLevelUnion(stripBalancedOuterParentheses(type)).includes('unknown');
}

function isUnknownEventType(type) {
  if (typeof type !== 'string') return false;
  const trimmed = stripBalancedOuterParentheses(type);
  if (hasTopLevelUnknown(trimmed)) return true;
  const detail = customEventDetailType(trimmed);
  return detail !== undefined && hasTopLevelUnknown(detail);
}

function isBareCustomEventType(type) {
  return typeof type === 'string' && /^CustomEvent\s*$/u.test(type.trim());
}

export function eventTypeCompatible(expected, actual, normalizations = {}) {
  actual = expandStructuralTypeAliases(actual, normalizations);
  if (
    !hasPublishedType(expected) ||
    !hasPublishedType(actual) ||
    containsAnyTypeKeyword(expected) ||
    containsAnyTypeKeyword(actual) ||
    isUnknownEventType(expected) ||
    isUnknownEventType(actual) ||
    isBareCustomEventType(actual)
  ) {
    return false;
  }
  const expectedCustom = /^CustomEvent\s*</u.test(expected.trim());
  const actualCustom = /^CustomEvent\s*</u.test(actual.trim());
  if (expectedCustom !== actualCustom) {
    const unwrappedSide = expectedCustom ? actual : expected;
    if (eventConstructor(unwrappedSide) !== undefined) return false;
  }
  return canonicalEventType(expected) === canonicalEventType(actual);
}

function methodParameterTypesMatch(expected, actual) {
  if (expected === actual) return true;
  if (
    typeof expected !== 'string' || typeof actual !== 'string' ||
    !expected.startsWith('{') || !expected.endsWith('}') ||
    !actual.startsWith('{') || !actual.endsWith('}') || !actual.includes('undefined')
  ) return false;

  const upstreamMembers = splitTopLevel(expected.slice(1, -1), [';', ',']);
  const targetMembers = splitTopLevel(actual.slice(1, -1), [';', ',']);
  if (upstreamMembers.length !== targetMembers.length) return false;

  // Only recognize simple top-level optional-property unions. A function or conditional type
  // can own a trailing union in a different position, so other changed syntax requires review.
  const optionalMember = /^(\s*(?:readonly\s+)?[A-Za-z_$][\w$]*\s*\?\s*:\s*)([A-Za-z_$][\w$]*(?:\s*\|\s*[A-Za-z_$][\w$]*)*)(\s*)$/u;
  return targetMembers.every((member, index) => {
    const upstreamMember = upstreamMembers[index];
    if (member === upstreamMember) return true;
    const upstreamProperty = optionalMember.exec(upstreamMember);
    const targetProperty = optionalMember.exec(member);
    if (!upstreamProperty || !targetProperty) return false;
    const upstreamTypes = splitTopLevelUnion(upstreamProperty[2]);
    const targetTypes = splitTopLevelUnion(targetProperty[2]);
    if (upstreamTypes.includes('undefined') || !targetTypes.includes('undefined')) return false;
    const defined = targetTypes.filter((type) => type !== 'undefined').join(' | ');
    return `${targetProperty[1]}${defined}${targetProperty[3]}` === upstreamMember;
  });
}

function parametersMatch(expected, actual, upstreamPrefix, method, normalizations) {
  const expectedParameters = expected ?? [];
  const actualParameters = actual ?? [];
  if (actualParameters.length < expectedParameters.length) return false;
  const reviewedPrefixMatches = expectedParameters.every((parameter, index) => {
    const candidate = actualParameters[index];
    if (
      !candidate ||
      parameter.name !== candidate.name ||
      (
        parameter.type !== UNSPECIFIED_PUBLIC_DOCUMENTATION &&
        !methodParameterTypesMatch(mappedPublicType(parameter.type, upstreamPrefix), candidate.type) &&
        !reviewedMethodParameterTypeEquivalent(
          normalizations,
          method,
          parameter.name,
          parameter.type,
          candidate.type,
        )
      )
    ) {
      return false;
    }
    // A target default is an additive way to accept an omitted argument. It satisfies a reviewed
    // optional parameter even when the analyzer represents `x = value` as defaulted rather than
    // `x?`, and it does not break a source contract that required the argument. A documented
    // upstream default, however, must remain the same value.
    if ((parameter.optional || parameter.hasDefault) && !(candidate.optional || candidate.hasDefault)) return false;
    return !parameter.hasDefault || (candidate.hasDefault && parameter.default === candidate.default);
  });
  if (!reviewedPrefixMatches) return false;

  // Additional target parameters preserve the reviewed call shape only when callers may omit
  // them. This covers platform callbacks whose implementation exposes an optional browser-supplied
  // mode while still rejecting target APIs that introduce a new required argument.
  return actualParameters
    .slice(expectedParameters.length)
    .every((parameter) => parameter.optional || parameter.hasDefault);
}

function overloadMatches(
  method,
  expected,
  actual,
  upstreamPrefix,
  normalizations,
  unknownReturnTypeIsUnspecified = false,
) {
  return (
    parametersMatch(expected.parameters, actual.parameters, upstreamPrefix, method, normalizations) &&
    (
      expected.returnType === UNSPECIFIED_PUBLIC_DOCUMENTATION ||
      (unknownReturnTypeIsUnspecified && expected.returnType === 'unknown') ||
      mappedPublicType(expected.returnType, upstreamPrefix) === actual.returnType
    )
  );
}

export function methodOverloadsMatch(
  method,
  expected,
  actual,
  upstreamPrefix,
  normalizations,
  unknownReturnTypeIsUnspecified = false,
) {
  return (expected ?? []).every((overload) =>
    (actual ?? []).some((candidate) =>
      overloadMatches(
        method,
        overload,
        candidate,
        upstreamPrefix,
        normalizations,
        unknownReturnTypeIsUnspecified,
      ),
    ),
  );
}

export function validateTypeNormalizations(mapping, { upstream, target }, findings) {
  const { normalizations } = mapping;
  const seenStructuralAliases = new Set();
  const structuralAliasRules = new Map();
  for (const rule of normalizations.structuralTypeAliases ?? []) {
    const keys = rule && typeof rule === 'object' ? Object.keys(rule) : [];
    const valid =
      typeof rule?.name === 'string' &&
      /^[A-Za-z_$][A-Za-z0-9_$]*$/u.test(rule.name) &&
      typeof rule.target === 'string' &&
      Boolean(rule.target.trim()) &&
      !containsAnyTypeKeyword(rule.target) &&
      !containsUnknownTypeKeyword(rule.target) &&
      !containsTemplateInterpolation(rule.target) &&
      keys.length === 2 &&
      keys.every((key) => key === 'name' || key === 'target');
    if (!valid) {
      findings.push(
        `${mapping.upstreamTag}: invalid normalizations.structuralTypeAliases rule`,
      );
      continue;
    }
    if (seenStructuralAliases.has(rule.name)) {
      findings.push(
        `${mapping.upstreamTag}: duplicate structural type alias ${rule.name}`,
      );
    }
    seenStructuralAliases.add(rule.name);
    structuralAliasRules.set(rule.name, rule.target);
  }
  const reachableStructuralAliases = new Set();
  const visitStructuralAlias = (name, trail = new Set()) => {
    if (trail.has(name)) {
      findings.push(`${mapping.upstreamTag}: cyclic structural type alias ${name}`);
      return;
    }
    if (reachableStructuralAliases.has(name)) return;
    const targetType = structuralAliasRules.get(name);
    if (targetType === undefined) return;
    reachableStructuralAliases.add(name);
    const nextTrail = new Set([...trail, name]);
    for (const candidate of structuralAliasRules.keys()) {
      if (typeContainsIdentifier(targetType, candidate)) {
        visitStructuralAlias(candidate, nextTrail);
      }
    }
  };
  for (const event of target?.events ?? []) {
    for (const name of structuralAliasRules.keys()) {
      if (typeContainsIdentifier(event.type, name)) visitStructuralAlias(name);
    }
  }
  for (const name of structuralAliasRules.keys()) {
    if (!reachableStructuralAliases.has(name)) {
      findings.push(
        `${mapping.upstreamTag}: stale structural type alias ${name}`,
      );
    }
  }

  const seenTypes = new Set();
  for (const rule of normalizations.typeEquivalences ?? []) {
    const keys = rule && typeof rule === 'object' ? Object.keys(rule) : [];
    const valid =
      (rule?.memberKind === 'attribute' ||
        rule?.memberKind === 'property' ||
        rule?.memberKind === 'event' ||
        rule?.memberKind === 'staticProperty' ||
        rule?.memberKind === 'moduleExport') &&
      typeof rule.member === 'string' &&
      Boolean(rule.member) &&
      typeof rule.upstream === 'string' &&
      Boolean(rule.upstream) &&
      typeof rule.target === 'string' &&
      Boolean(rule.target) &&
      rule.upstream !== rule.target &&
      keys.length === 4 &&
      keys.every((key) => ['memberKind', 'member', 'upstream', 'target'].includes(key));
    if (!valid) {
      findings.push(`${mapping.upstreamTag}: invalid normalizations.typeEquivalences rule`);
      continue;
    }
    const key = normalizationKey(rule.memberKind, rule.member);
    if (
      containsAnyTypeKeyword(rule.upstream) ||
      containsAnyTypeKeyword(rule.target) ||
      (rule.memberKind === 'event' && isBareCustomEventType(rule.target))
    ) {
      findings.push(`${mapping.upstreamTag}: unsafe any type normalization ${key}`);
    }
    if (
      rule.memberKind === 'event' &&
      (isUnknownEventType(rule.upstream) || isUnknownEventType(rule.target))
    ) {
      findings.push(`${mapping.upstreamTag}: unsafe unknown event type normalization ${key}`);
    }
    if (seenTypes.has(key)) {
      findings.push(`${mapping.upstreamTag}: duplicate normalizations.typeEquivalences rule ${key}`);
    }
    seenTypes.add(key);

    const section =
      rule.memberKind === 'attribute'
        ? 'attributes'
        : rule.memberKind === 'property'
          ? 'properties'
          : rule.memberKind === 'event'
            ? 'events'
            : rule.memberKind === 'staticProperty'
              ? 'staticProperties'
              : 'moduleExports';
    const rewrites = new Map((mapping.rewrites?.[section] ?? []).map((entry) => [entry.from, entry.to]));
    const upstreamPrefix = mapping.upstreamTag?.startsWith('wa-') ? 'wa-' : 'sl-';
    const targetName =
      rewrites.get(rule.member) ||
      (rule.memberKind === 'event'
        ? mappedEventName(rule.member, upstreamPrefix)
        : rule.member);
    const upstreamMember = (upstream?.[section] ?? []).find((entry) => entry.name === rule.member);
    const targetMember = (target?.[section] ?? []).find((entry) => entry.name === targetName);
    if (
      rule.memberKind === 'property' &&
      (upstream?.attributes ?? []).some((attribute) =>
        attribute.property === rule.member &&
        !(normalizations.inferredAttributeSuppressions ?? []).some((entry) => entry?.attribute === attribute.name))
    ) {
      findings.push(`${mapping.upstreamTag}: unreachable property type normalization ${key}`);
    }
    if (!upstreamMember) {
      findings.push(`${mapping.upstreamTag}: dangling upstream type normalization ${key}`);
    } else if (!hasPublishedType(upstreamMember.type) || upstreamMember.type !== rule.upstream) {
      findings.push(`${mapping.upstreamTag}: stale upstream type normalization ${key}`);
    }
    if (!targetMember) {
      findings.push(`${mapping.upstreamTag}: dangling target type normalization ${key}`);
    } else if (targetMember.type !== rule.target) {
      findings.push(`${mapping.upstreamTag}: stale target type normalization ${key}`);
    } else if (
      upstreamMember &&
      hasPublishedType(upstreamMember.type) &&
      (rule.memberKind === 'event'
        ? eventTypeCompatible(
            mappedPublicType(upstreamMember.type, upstreamPrefix),
            targetMember.type,
            normalizations,
          )
        : publicTypeCompatible(
            mappedPublicType(upstreamMember.type, upstreamPrefix),
            targetMember.type,
          ))
    ) {
      findings.push(`${mapping.upstreamTag}: stale compatible type normalization ${key}`);
    }
  }

  const methodRewrites = new Map((mapping.rewrites?.methods ?? []).map((entry) => [entry.from, entry.to]));
  const seenMethodParameters = new Set();
  for (const rule of normalizations.methodParameterTypeEquivalences ?? []) {
    const keys = rule && typeof rule === 'object' ? Object.keys(rule) : [];
    const valid =
      typeof rule?.method === 'string' &&
      Boolean(rule.method.trim()) &&
      typeof rule.parameter === 'string' &&
      Boolean(rule.parameter.trim()) &&
      typeof rule.upstream === 'string' &&
      Boolean(rule.upstream.trim()) &&
      rule.upstream !== UNSPECIFIED_PUBLIC_DOCUMENTATION &&
      typeof rule.target === 'string' &&
      Boolean(rule.target.trim()) &&
      rule.target !== UNSPECIFIED_PUBLIC_DOCUMENTATION &&
      rule.upstream !== rule.target &&
      keys.length === 4 &&
      keys.every((key) => ['method', 'parameter', 'upstream', 'target'].includes(key));
    if (!valid) {
      findings.push(`${mapping.upstreamTag}: invalid normalizations.methodParameterTypeEquivalences rule`);
      continue;
    }
    const key = `${rule.method}:${rule.parameter}`;
    if (seenMethodParameters.has(key)) {
      findings.push(`${mapping.upstreamTag}: duplicate normalizations.methodParameterTypeEquivalences rule ${key}`);
    }
    seenMethodParameters.add(key);
    if (containsAnyTypeKeyword(rule.upstream) || containsAnyTypeKeyword(rule.target)) {
      findings.push(`${mapping.upstreamTag}: unsafe any method-parameter type normalization ${key}`);
    }
    if (containsUnknownTypeKeyword(rule.upstream) || containsUnknownTypeKeyword(rule.target)) {
      findings.push(`${mapping.upstreamTag}: unsafe unknown method-parameter type normalization ${key}`);
    }
    if (containsTemplateInterpolation(rule.upstream) || containsTemplateInterpolation(rule.target)) {
      findings.push(`${mapping.upstreamTag}: unsafe template interpolation method-parameter type normalization ${key}`);
    }

    const upstreamMethod = (upstream?.methods ?? []).find((entry) => entry.name === rule.method);
    const targetMethodName = methodRewrites.get(rule.method) || rule.method;
    const targetMethod = (target?.methods ?? []).find((entry) => entry.name === targetMethodName);
    const upstreamParameters = (upstreamMethod?.overloads ?? []).flatMap((overload) => overload.parameters ?? []);
    const targetParameters = (targetMethod?.overloads ?? []).flatMap((overload) => overload.parameters ?? []);
    const upstreamParameter = upstreamParameters.find((entry) => entry.name === rule.parameter);
    const targetParameter = targetParameters.find((entry) => entry.name === rule.parameter);

    if (!upstreamMethod) {
      findings.push(`${mapping.upstreamTag}: dangling upstream method-parameter type normalization ${key}`);
    } else if (!upstreamParameter) {
      findings.push(`${mapping.upstreamTag}: dangling upstream method parameter normalization ${key}`);
    } else if (upstreamParameter.type !== rule.upstream) {
      findings.push(`${mapping.upstreamTag}: stale upstream method-parameter type normalization ${key}`);
    }

    if (!targetMethod) {
      findings.push(`${mapping.upstreamTag}: dangling target method-parameter type normalization ${key}`);
    } else if (!targetParameter) {
      findings.push(`${mapping.upstreamTag}: dangling target method parameter normalization ${key}`);
    } else if (targetParameter.type !== rule.target) {
      findings.push(`${mapping.upstreamTag}: stale target method-parameter type normalization ${key}`);
    } else if (methodParameterTypesMatch(
      mappedPublicType(rule.upstream, mapping.upstreamTag?.startsWith('wa-') ? 'wa-' : 'sl-'),
      targetParameter.type,
    )) {
      findings.push(`${mapping.upstreamTag}: stale compatible method-parameter type normalization ${key}`);
    }
  }
}
