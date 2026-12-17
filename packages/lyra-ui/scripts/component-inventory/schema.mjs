export const INVENTORY_SCHEMA_VERSION = 1;

export const SURFACE_SECTIONS = [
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
  'form',
  'native',
];

export const MAPPING_CLASSIFICATIONS = ['exact', 'rewritten', 'warning-required', 'conceptual-only', 'unsupported'];

export const REWRITE_RULE_SECTIONS = ['attributes', 'properties', 'events', 'slots', 'parts', 'cssProperties', 'methods', 'defaults'];

// Normalizations describe reviewed analyzer/public-surface equivalences. Unlike rewrites, these
// rules never authorize a source transformation in migrate-wa.
export const NORMALIZATION_SECTIONS = [
  'typeEquivalences',
  'structuralTypeAliases',
  'methodParameterTypeEquivalences',
  'defaultEquivalences',
  'derivedDefaultEquivalences',
  'inferredAttributeSuppressions',
  'unknownMethodReturnTypes',
  'cancelabilityEquivalences',
  'cancelabilityPathAdditions',
  'attributePropertyEquivalences',
  'reflectionEquivalences',
  'cssDefaultEquivalences',
  'deprecationEquivalences',
];

// Cancelability is a summary label over every path that emits an event, ordered by how much veto
// power it hands a listener. A rename may only ever move an event *up* this ladder: widening is a
// superset, because `preventDefault()` on an event that was never cancelable is a silent no-op that
// no shipped consumer can be depending on, while narrowing silently turns a working veto into that
// same no-op.
export const CANCELABILITY_RANK = new Map([
  ['never', 0],
  ['conditional', 1],
  ['always', 2],
]);

export const LOCAL_MIGRATION_ORIGINS = [];
export const LOCAL_MIGRATION_PROFILES = [];

// These manifest attributes do not represent component-specific migration work. `dir`, `lang`,
// `role`, `tabindex`, and `title` are HTMLElement-wide passthrough attributes in both libraries;
// `did-ssr` is Web Awesome's own hydration marker and is not an authored Lyra component member to
// preserve or rename.
export const MIGRATION_ATTRIBUTE_EXCLUSIONS = Object.freeze({
  dir: 'platform-global-passthrough',
  lang: 'platform-global-passthrough',
  role: 'platform-global-passthrough',
  tabindex: 'platform-global-passthrough',
  title: 'platform-global-passthrough',
  'did-ssr': 'upstream-hydration-marker',
});

export function emptyRewrites() {
  return Object.fromEntries(REWRITE_RULE_SECTIONS.map((section) => [section, []]));
}

export function emptyNormalizations() {
  return Object.fromEntries(NORMALIZATION_SECTIONS.map((section) => [section, []]));
}

export const UNSPECIFIED_PUBLIC_DOCUMENTATION = 'unspecified-public-documentation';

export const hasOwn = (value, key) => Object.prototype.hasOwnProperty.call(value, key);

export const unique = (entries) => [...new Set(entries)].sort();

export function exactObjectKeys(value, expected) {
  return value &&
    typeof value === 'object' &&
    !Array.isArray(value) &&
    Object.keys(value).sort().join('\0') === [...expected].sort().join('\0');
}

export function mappedEventName(name, upstreamPrefix) {
  return name.startsWith(upstreamPrefix) ? `lr-${name.slice(upstreamPrefix.length)}` : name;
}

export function normalizationKey(memberKind, member) {
  return `${memberKind}:${member}`;
}

export function sameJson(left, right) {
  return JSON.stringify(left) === JSON.stringify(right);
}

export function emptySurface() {
  return {
    attributes: [],
    properties: [],
    slots: [],
    events: [],
    parts: [],
    cssProperties: [],
    cssStates: [],
    methods: [],
    staticProperties: [],
    staticMethods: [],
    moduleExports: [],
    form: { associated: false, properties: [], methods: [] },
    native: { forwardedEvents: [], delegatedMethods: [] },
  };
}
