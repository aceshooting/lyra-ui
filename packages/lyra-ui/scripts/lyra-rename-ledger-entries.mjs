// The shape rules of single rename-ledger entries: which keys, names, modules and versions each list
// accepts. lyra-rename-ledger.mjs applies them to whole profiles and checks entries against the inventory.

/**
 * The `since` of a deprecation record that lands after the current release tag
 * (component-metadata.mjs). The version bump stamps the released version in its place before the
 * build, so only a build made between two releases projects it, and a published CLI never does.
 */
export const UNRELEASED_VERSION = 'unreleased';

/** Member kinds a rename entry can rewrite mechanically. */
const RENAME_KINDS = Object.freeze(['attribute', 'property', 'event', 'part', 'css-property', 'slot']);

/** Deprecation kinds a review entry can report (every kind component-metadata.json records). */
const REVIEW_KINDS = Object.freeze([
  'component',
  'attribute',
  'property',
  'event',
  'slot',
  'part',
  'css-property',
  'css-state',
  'method',
]);

export const TAG_PATTERN = /^lr-[a-z0-9]+(?:-[a-z0-9]+)*$/;

const ELEMENT_PATTERN = /^[a-z][a-z0-9]*(?:-[a-z0-9]+)*$/;

const JS_IDENTIFIER_PATTERN = /^[A-Za-z_$][\w$]*$/;

const VERSION_PATTERN = /^(\d+)\.(\d+)\.(\d+)(?:[-+].*)?$/;

const NAME_PATTERNS = Object.freeze({
  component: TAG_PATTERN,
  attribute: /^[a-z][a-z0-9]*(?:-[a-z0-9]+)*$/,
  property: JS_IDENTIFIER_PATTERN,
  method: JS_IDENTIFIER_PATTERN,
  event: /^lr-[a-z0-9]+(?:-[a-z0-9]+)*$/,
  part: /^[A-Za-z0-9_-]+$/,
  // The empty name is the default slot. It may be reviewed (every unslotted child is reported)
  // but never renamed, because moving unslotted content needs a person to pick what moves.
  slot: /^(?:[A-Za-z0-9_-]+)?$/,
  'css-property': /^--[A-Za-z0-9_-]+$/,
  'css-state': /^[a-z][a-z0-9-]*$/,
});

const MODULE_REVIEW_KINDS = ['entry-point', 'stylesheet', 'function', 'type', 'constant', 'class', 'window-event', 'root-attribute'];

const MODULE_PATH_PATTERN = /^\.\/[A-Za-z0-9_./-]+\.(?:js|css)$/;

/**
 * Entries that no `lr-*` tag owns (RFC 0003). `module` rewrites a package specifier (exactly, or by
 * `prefix` minus `except`; without `to` it only reports a subpath that has no one-to-one successor),
 * `export` re-binds a removed root-barrel name onto its replacement, `retired-export` reports a name
 * that one package entry (`module`) stopped exporting while other entries may keep it, and
 * `locale-key` reports a removed localization string key (`to` names its replacement and may be
 * omitted when there is none; `tag` scopes it to the one component that stopped reading a key others
 * keep), `css-property` a removed custom property (or prefix of them), `part` a part whose meaning
 * changed on one component, or that it no longer has (`removed: true`), `slot` a slot one component
 * no longer has, and `attribute-selector` an attribute one component no longer writes itself, so a
 * selector or `hasAttribute()` misses it while setting it still works; the last five never edit. `keptBy` on an `export` entry lists the modules whose own
 * export of the old name stays.
 */
/** Protected members of the base class: gone, or kept as deprecated forwarders. */
const isMemberKind = (kind) => kind === 'retired-member' || kind === 'deprecated-member';
const GLOBAL_KINDS = Object.freeze(['module', 'export', 'locale-key', 'css-property', 'part', 'slot', 'attribute-selector', 'retired-export', 'changed-export', 'retired-member', 'deprecated-member']);

/** A package entry without a file name, such as `./events`. */
const PACKAGE_ENTRY_PATTERN = /^\.\/[a-z][a-z0-9-]*$/;

const EXPORT_BARREL_PATTERN = /^\.\/components\/[a-z][a-z0-9-]*$/;

const COMPONENT_MODULE_PATTERN = /^\.\/components\/[a-z][a-z0-9-]*(?:\/[a-z][a-z0-9-]*)+\/[a-z][a-z0-9.-]*\.js$/;

/** Structural rules a profile can enable; each is implemented and tested in the codemod. */
const PROFILE_RULES = Object.freeze(['theme-scopes']);

const PACKAGE_SPECIFIER_PATTERN = /^@aceshooting\/lyra-[a-z]+(?:\/[A-Za-z0-9_./-]*)?$/;

export function unknownKeys(value, allowed) {
  return Object.keys(value).filter((key) => !allowed.includes(key));
}

export function compareText(left, right) {
  return left < right ? -1 : left > right ? 1 : 0;
}

export function parseVersion(version) {
  const match = VERSION_PATTERN.exec(String(version ?? ''));
  return match ? match.slice(1, 4).map(Number) : null;
}

/** Numeric comparison of `x.y.z` versions (pre-release suffixes ignored); null when unparseable. */
export function compareVersions(left, right) {
  const a = parseVersion(left);
  const b = parseVersion(right);
  if (!a || !b) return null;
  for (let index = 0; index < 3; index += 1) if (a[index] !== b[index]) return a[index] - b[index];
  return 0;
}

export function majorOf(version) {
  return parseVersion(version)?.[0] ?? null;
}

function validateName(findings, label, kind, field, value) {
  if (typeof value !== 'string' || !NAME_PATTERNS[kind]?.test(value)) {
    findings.push(`${label}: ${field} must be a valid ${kind} name, got ${JSON.stringify(value)}`);
    return false;
  }
  return true;
}

function validateProjectedSince(findings, label, entry, projected) {
  if (projected && entry.since !== UNRELEASED_VERSION && !parseVersion(entry.since)) {
    findings.push(`${label}: since must be a version or ${JSON.stringify(UNRELEASED_VERSION)}`);
  }
}

function validateRemovedIn(findings, label, entry) {
  if (!Object.hasOwn(entry, 'removedIn')) return;
  if (!parseVersion(entry.removedIn) || compareVersions(entry.removedIn, entry.removalNotBefore) < 0) {
    findings.push(`${label}: removedIn must be a version at or after removalNotBefore`);
  }
}

export function validateModuleReviewEntry(findings, label, entry, projected) {
  const unknown = unknownKeys(entry, ['kind', 'module', 'name', 'reexportedBy', 'alias', ...(projected ? ['replacement', 'since', 'removalNotBefore', 'removedIn'] : [])]);
  if (unknown.length) findings.push(`${label}: unknown key(s) ${unknown.join(', ')}`);
  if (!MODULE_REVIEW_KINDS.includes(entry.kind)) findings.push(`${label}: unsupported module review kind ${entry.kind}`);
  if (Object.hasOwn(entry, 'alias') && (entry.alias !== true || entry.kind !== 'type')) findings.push(`${label}: alias may only be true, on a type`);
  const pathKind = entry.kind === 'entry-point' || entry.kind === 'stylesheet';
  if (pathKind) {
    if (Object.hasOwn(entry, 'module')) findings.push(`${label}: path reviews use name, not module`);
    if (typeof entry.name !== 'string' || !MODULE_PATH_PATTERN.test(entry.name) || entry.name.includes('..')) {
      findings.push(`${label}: name must be a package subpath`);
    } else if (entry.name.endsWith('.css') !== (entry.kind === 'stylesheet')) {
      findings.push(`${label}: stylesheet reviews must name CSS; entry-point reviews must name JavaScript`);
    }
  } else {
    if (entry.module !== '.' && (typeof entry.module !== 'string' || !MODULE_PATH_PATTERN.test(entry.module) || !entry.module.endsWith('.js') || entry.module.includes('..'))) {
      findings.push(`${label}: module must be a JavaScript package subpath`);
    }
    if (Object.hasOwn(entry, 'reexportedBy')) {
      const modules = entry.reexportedBy;
      if (!Array.isArray(modules) || !modules.length || !modules.every((module) => isModulePath(module) && module !== entry.module) ||
        JSON.stringify(modules) !== JSON.stringify([...new Set(modules)].sort(compareText))) {
        findings.push(`${label}: reexportedBy must be a sorted, unique list of other package subpaths`);
      }
    }
    const pattern = entry.kind === 'window-event' ? NAME_PATTERNS.event
      : entry.kind === 'root-attribute' ? /^data-lr-[a-z0-9-]+$/ : JS_IDENTIFIER_PATTERN;
    if (typeof entry.name !== 'string' || !pattern.test(entry.name)) findings.push(`${label}: invalid module review name`);
  }
  if (projected) {
    if (typeof entry.replacement !== 'string' || !entry.replacement.trim()) findings.push(`${label}: replacement text missing`);
    if (!parseVersion(entry.removalNotBefore)) findings.push(`${label}: removalNotBefore must be a version`);
    validateRemovedIn(findings, label, entry);
  }
  validateProjectedSince(findings, label, entry, projected);
}

/** A package subpath that names one JavaScript module or an entry without a file name, such as `./events`. */
function isModulePath(value) {
  return typeof value === 'string' && !value.includes('..') &&
    (PACKAGE_ENTRY_PATTERN.test(value) || EXPORT_BARREL_PATTERN.test(value) || (MODULE_PATH_PATTERN.test(value) && value.endsWith('.js')));
}

export function validateGlobalEntry(findings, label, entry) {
  const unknown = unknownKeys(entry, ['kind', 'from', 'to', 'module', 'prefix', 'except', 'keptBy', 'tag', 'removed', 'summary', 'since']);
  if (unknown.length) findings.push(`${label}: unknown key(s) ${unknown.join(', ')}`);
  if (!GLOBAL_KINDS.includes(entry.kind)) {
    findings.push(`${label}: kind must be one of ${GLOBAL_KINDS.join(', ')}`);
    return;
  }
  if (typeof entry.summary !== 'string' || !entry.summary.trim()) findings.push(`${label}: summary text missing`);
  if (!parseVersion(entry.since)) findings.push(`${label}: since must be a version`);
  if (Object.hasOwn(entry, 'removed') && (entry.kind !== 'part' || entry.removed !== true)) findings.push(`${label}: removed may only be true, on a part entry`);
  if (Object.hasOwn(entry, 'keptBy') && (entry.kind !== 'export' || !Array.isArray(entry.keptBy) || !entry.keptBy.length || !entry.keptBy.every(isModulePath))) {
    findings.push(`${label}: keptBy is a list of package subpaths, on an export entry`);
  }
  if (entry.kind === 'retired-export' || entry.kind === 'changed-export' || isMemberKind(entry.kind)) {
    if (['to', 'prefix', 'except', 'tag'].some((field) => Object.hasOwn(entry, field))) {
      findings.push(`${label}: ${entry.kind} entries take only module, from, summary and since; put the guidance in summary`);
    }
    if (typeof entry.from !== 'string' || !JS_IDENTIFIER_PATTERN.test(entry.from)) findings.push(`${label}: from must be an identifier`);
    const entryPoint = entry.module === '.' || isModulePath(entry.module);
    if (isMemberKind(entry.kind) ? entry.module !== '.' : !entryPoint) {
      findings.push(`${label}: module must be ${isMemberKind(entry.kind) ? '"."' : '"." or an exact JavaScript package subpath'}`);
    }
    return;
  }
  const optional = entry.kind === 'locale-key';
  if (entry.kind === 'module') {
    const valid = (value) => typeof value === 'string' && PACKAGE_SPECIFIER_PATTERN.test(value) && !value.includes('..');
    if (!valid(entry.from)) findings.push(`${label}: from must be an @aceshooting package specifier`);
    if ((Object.hasOwn(entry, 'to') || entry.prefix) && !valid(entry.to)) findings.push(`${label}: to must be an @aceshooting package specifier`);
    if (valid(entry.from) && entry.from === entry.to) findings.push(`${label}: from and to must differ`);
    if (Object.hasOwn(entry, 'module')) findings.push(`${label}: module entries do not take a module`);
    if (Object.hasOwn(entry, 'prefix') && entry.prefix !== true) findings.push(`${label}: prefix may only be true`);
    if (entry.prefix === true && !(entry.from?.endsWith('/') && entry.to?.endsWith('/'))) {
      findings.push(`${label}: a prefix entry's from and to must end with a slash`);
    }
    if (Object.hasOwn(entry, 'except')) {
      const exceptions = entry.except;
      if (entry.prefix !== true || !Array.isArray(exceptions) || !exceptions.length ||
        !exceptions.every((value) => typeof value === 'string' && value.startsWith(entry.from) && value.endsWith('/'))) {
        findings.push(`${label}: except needs prefix and a list of slash-terminated prefixes below from`);
      } else if (JSON.stringify(exceptions) !== JSON.stringify([...exceptions].sort(compareText))) {
        findings.push(`${label}: except must be sorted`);
      }
    }
    return;
  }
  if (['css-property', 'part', 'slot', 'attribute-selector'].includes(entry.kind)) {
    // `to` is the replacement guidance, not a name.
    if (typeof entry.to !== 'string' || !entry.to.trim()) findings.push(`${label}: to must name the replacement`);
    if (Object.hasOwn(entry, 'module') || Object.hasOwn(entry, 'except')) findings.push(`${label}: ${entry.kind} entries take no module or except`);
    if (entry.kind !== 'css-property') {
      if (typeof entry.tag !== 'string' || !TAG_PATTERN.test(entry.tag)) findings.push(`${label}: tag must be an lr-* element name`);
      if (Object.hasOwn(entry, 'prefix')) findings.push(`${label}: prefix applies to custom properties only`);
      validateName(findings, label, entry.kind === 'attribute-selector' ? 'attribute' : entry.kind, 'from', entry.from);
    } else {
      if (Object.hasOwn(entry, 'tag')) findings.push(`${label}: custom properties are not tag-owned`);
      validateName(findings, label, 'css-property', 'from', entry.from);
      if (Object.hasOwn(entry, 'prefix') && (entry.prefix !== true || !entry.from.endsWith('-'))) findings.push(`${label}: a prefix needs prefix: true and a name ending in a hyphen`);
    }
    return;
  }
  for (const field of optional ? ['prefix', 'except'] : ['prefix', 'except', 'tag']) {
    if (Object.hasOwn(entry, field)) findings.push(`${label}: ${field} applies to module, part and custom property entries only`);
  }
  if (optional && Object.hasOwn(entry, 'tag') && (typeof entry.tag !== 'string' || !TAG_PATTERN.test(entry.tag))) {
    findings.push(`${label}: tag must be an lr-* element name`);
  }
  if (typeof entry.from !== 'string' || !JS_IDENTIFIER_PATTERN.test(entry.from)) findings.push(`${label}: from must be an identifier`);
  // A removed locale key with no replacement omits `to`.
  if (!(optional && !Object.hasOwn(entry, 'to')) && (typeof entry.to !== 'string' || !JS_IDENTIFIER_PATTERN.test(entry.to))) {
    findings.push(`${label}: to must be an identifier`);
  }
  if (entry.from === entry.to) findings.push(`${label}: from and to must differ`);
  if (entry.kind === 'export' && entry.module !== '.' &&
    !(isModulePath(entry.module) && (EXPORT_BARREL_PATTERN.test(entry.module) || COMPONENT_MODULE_PATTERN.test(entry.module)))) {
    findings.push(`${label}: an export entry needs module "." (the package root) or a ./components/<family> barrel, or a module inside a component directory`);
  }
  if (optional && Object.hasOwn(entry, 'module')) findings.push(`${label}: locale keys do not take a module`);
}

export function validateRulesList(findings, origin, rules) {
  if (!Array.isArray(rules)) {
    findings.push(`${origin}: rules must be an array`);
    return;
  }
  for (const rule of rules) if (!PROFILE_RULES.includes(rule)) findings.push(`${origin}: unknown rule ${JSON.stringify(rule)}`);
  if (JSON.stringify(rules) !== JSON.stringify([...new Set(rules)].sort(compareText))) findings.push(`${origin}: rules must be sorted and unique`);
}

export function validateRenameEntry(findings, label, entry, projected) {
  const allowed = ['tag', 'kind', 'from', 'to', 'polarity', ...(projected ? ['since', 'reflects'] : [])];
  const unknown = unknownKeys(entry, allowed);
  if (unknown.length) findings.push(`${label}: unknown key(s) ${unknown.join(', ')}`);
  if (!RENAME_KINDS.includes(entry.kind)) {
    findings.push(`${label}: kind must be one of ${RENAME_KINDS.join(', ')}`);
    return;
  }
  const validFrom = validateName(findings, label, entry.kind, 'from', entry.from);
  const validTo = validateName(findings, label, entry.kind, 'to', entry.to);
  if (validFrom && validTo && entry.from === entry.to) findings.push(`${label}: from and to must differ`);
  if (entry.kind === 'slot' && (entry.from === '' || entry.to === '')) {
    findings.push(`${label}: the default slot can be reviewed but not renamed`);
  }
  if (Object.hasOwn(entry, 'polarity')) {
    if (entry.polarity !== 'inverted') findings.push(`${label}: polarity may only be "inverted"`);
    if (entry.kind !== 'attribute' && entry.kind !== 'property') {
      findings.push(`${label}: only attribute and property renames can invert polarity`);
    }
  }
  validateProjectedSince(findings, label, entry, projected);
  if (projected && Object.hasOwn(entry, 'reflects') !== (entry.kind === 'attribute')) {
    findings.push(`${label}: reflects is recorded for attribute renames only`);
  }
  if (projected && entry.kind === 'attribute' && typeof entry.reflects !== 'boolean') {
    findings.push(`${label}: reflects must be a boolean`);
  }
}

export function validateDefaultEntry(findings, label, entry, projected) {
  const unknown = unknownKeys(entry, ['tag', 'attribute', 'value', 'when', 'summary', ...(projected ? ['since'] : [])]);
  // The default matters only on an element that also sets this attribute.
  if (Object.hasOwn(entry, 'when') && validateName(findings, label, 'attribute', 'when', entry.when) && Object.hasOwn(entry, 'summary')) {
    findings.push(`${label}: when applies only to a default that is inserted, so it cannot have a summary`);
  }
  // With a summary the old value is reported where the attribute is absent, not inserted.
  if (Object.hasOwn(entry, 'summary')) validateSummary(findings, label, entry.summary);
  if (unknown.length) findings.push(`${label}: unknown key(s) ${unknown.join(', ')}`);
  validateName(findings, label, 'attribute', 'attribute', entry.attribute);
  if (!Object.hasOwn(entry, 'value')) {
    findings.push(`${label}: needs a value`);
  } else if (
    typeof entry.value !== 'string' &&
    entry.value !== true &&
    !(typeof entry.value === 'number' && Number.isFinite(entry.value))
  ) {
    findings.push(`${label}: value must be a string, a finite number, or true (presence)`);
  }
  validateProjectedSince(findings, label, entry, projected);
}

function validateSummary(findings, label, summary) {
  if (typeof summary !== 'string' || summary.trim().length < 16 || /\n/.test(summary)) {
    findings.push(`${label}: summary must be a single-line description of the change`);
  }
}

export function validateDetailEntry(findings, label, entry, projected) {
  const unknown = unknownKeys(entry, ['tag', 'event', 'mirror', 'summary', ...(projected ? ['since'] : [])]);
  if (unknown.length) findings.push(`${label}: unknown key(s) ${unknown.join(', ')}`);
  validateName(findings, label, 'event', 'event', entry.event);
  if (Object.hasOwn(entry, 'mirror') && (typeof entry.mirror !== 'string' || `lr-${entry.mirror}` !== entry.event)) {
    findings.push(`${label}: mirror must be the event name without its lr- prefix`);
  }
  validateSummary(findings, label, entry.summary);
  validateProjectedSince(findings, label, entry, projected);
}

export function validateDetailFieldEntry(findings, label, entry, projected) {
  const allowed = ['tag', 'event', 'module', 'detailType', 'field', 'relation', 'replacement', 'role', 'notice', 'removalNotBefore', 'observedIn', 'removedIn'];
  const unknown = unknownKeys(entry, allowed);
  if (unknown.length) findings.push(`${label}: unknown key(s) ${unknown.join(', ')}`);
  validateName(findings, label, 'event', 'event', entry.event);
  if (typeof entry.module !== 'string' || !/^(?:layout|conversation)\/[a-z0-9-]+\/[a-z0-9-]+(?:\.class|-shared)\.ts$/u.test(entry.module)) {
    findings.push(`${label}: module must be a canonical layout or conversation detail source path`);
  }
  if (typeof entry.detailType !== 'string' || !JS_IDENTIFIER_PATTERN.test(entry.detailType)) findings.push(`${label}: detailType must be an exported type name`);
  if (typeof entry.field !== 'string' || !JS_IDENTIFIER_PATTERN.test(entry.field)) findings.push(`${label}: field must be a property name`);
  if (!['equal', 'inverse'].includes(entry.relation)) findings.push(`${label}: relation must be equal or inverse`);
  if (entry.replacement !== 'expanded') findings.push(`${label}: replacement must be expanded`);
  if (!['request', 'settled'].includes(entry.role) || typeof entry.event !== 'string' || (entry.role === 'request') !== entry.event.endsWith('-request')) {
    findings.push(`${label}: role must match whether the event is a request event`);
  }
  if (typeof entry.notice !== 'string' || !/^\/\*\*[\s\S]*@deprecated\b[\s\S]*\*\/$/u.test(entry.notice)) {
    findings.push(`${label}: notice must preserve the exact deprecation JSDoc`);
  }
  if (entry.removalNotBefore !== '23.0.0') findings.push(`${label}: removalNotBefore must preserve the declared 23.0.0 floor`);
  if (entry.observedIn !== '22.0.0') findings.push(`${label}: observedIn must name the earliest verified packed observation, 22.0.0`);
  if (projected && typeof entry.observedIn === 'string' && !parseVersion(entry.observedIn)) findings.push(`${label}: observedIn must be a semantic version`);
  if (entry.removedIn !== undefined && entry.removedIn !== '24.0.0') findings.push(`${label}: removedIn requires the separately authorized actual 24.0.0 retirement`);
  if (entry.removedIn !== undefined) {
    const removal = parseVersion(entry.removedIn);
    const floor = parseVersion(entry.removalNotBefore);
    const observed = parseVersion(entry.observedIn);
    if (!removal || !floor || !observed || removal[0] < floor[0] + 1 || removal[0] < observed[0] + 2) {
      findings.push(`${label}: removedIn must clear the declared floor and a full intervening published major`);
    }
  }
}

/**
 * A retired event either follows a published deprecation (its policy record is checked against the
 * released retirement history) or is `direct`: removed in the profile's target major without a
 * published deprecation, which only a major release may do. Both are reported. Only `sameDetail`, a pure change of name
 * between two events that no other component dispatches, is rewritten, for a listener on a proven owner.
 * `reportGained` also reports unowned listeners of `replacement`, for a component that joins a name
 * other components already dispatch.
 */
export function validateRetiredEventEntry(findings, label, entry, projected) {
  const unknown = unknownKeys(entry, ['tag', 'event', 'replacement', 'summary', 'direct', 'reportGained', 'sameDetail', ...(projected ? ['since'] : [])]);
  if (unknown.length) findings.push(`${label}: unknown key(s) ${unknown.join(', ')}`);
  if (Object.hasOwn(entry, 'direct') && entry.direct !== true) findings.push(`${label}: direct must be true when present`);
  if (Object.hasOwn(entry, 'reportGained') && entry.reportGained !== true) findings.push(`${label}: reportGained must be true when present`);
  if (Object.hasOwn(entry, 'sameDetail') && entry.sameDetail !== true) findings.push(`${label}: sameDetail must be true when present`);
  validateName(findings, label, 'event', 'event', entry.event);
  validateName(findings, label, 'event', 'replacement', entry.replacement);
  if (entry.event === entry.replacement) findings.push(`${label}: replacement must differ from the retired event`);
  validateSummary(findings, label, entry.summary);
  validateProjectedSince(findings, label, entry, projected);
}

/** Removed property names a change records: one name, or a list when several went together. */
export const formerNames = (entry) => (Array.isArray(entry.former) ? entry.former : entry.former === undefined ? [] : [entry.former]);

/**
 * `reads: true` reports only code that reads the property. `reliesOn` reports, in place of the property,
 * the code that can notice the change: a DOM member (`shadowRoot`), a custom
 * property (`--name`) or queries for an element (`lr-name`).
 */
function validateReportScope(findings, label, entry) {
  if (Object.hasOwn(entry, 'reads') && entry.reads !== true) findings.push(`${label}: reads may only be true`);
  if (!Object.hasOwn(entry, 'reliesOn')) return;
  const names = entry.reliesOn;
  if (!Array.isArray(names) || !names.length || new Set(names).size !== names.length ||
    !names.every((name) => typeof name === 'string' && /^(?:(?:--|lr-)[a-z][a-z0-9-]*|[a-z][A-Za-z0-9]*)$/.test(name))) {
    findings.push(`${label}: reliesOn must be a non-empty list of member names, custom properties or elements without duplicates`);
  }
  if (['reads', 'method', 'former', 'attributes'].some((key) => Object.hasOwn(entry, key))) {
    findings.push(`${label}: reliesOn cannot be combined with reads, method, former or attributes`);
  }
}

export function validatePropertyChangeEntry(findings, label, entry, projected) {
  const unknown = unknownKeys(entry, ['tag', 'property', 'method', 'attribute', 'former', 'attributes', 'reads', 'reliesOn', 'summary', ...(projected ? ['since'] : [])]);
  if (unknown.length) findings.push(`${label}: unknown key(s) ${unknown.join(', ')}`);
  validateName(findings, label, 'property', 'property', entry.property);
  validateReportScope(findings, label, entry);
  // `method: true`: the name is a method whose argument or result changed; its calls are reported.
  if (Object.hasOwn(entry, 'method') && (entry.method !== true || ['attribute', 'former', 'attributes'].some((key) => Object.hasOwn(entry, key)))) {
    findings.push(`${label}: method may only be true, on an entry with only a name and a summary`);
  }
  if (Object.hasOwn(entry, 'attribute')) {
    if (validateName(findings, label, 'attribute', 'attribute', entry.attribute) &&
      Array.isArray(entry.attributes) && entry.attributes.includes(entry.attribute)) {
      findings.push(`${label}: attribute must not repeat a removed attribute`);
    }
  }
  if (Object.hasOwn(entry, 'former')) {
    for (const name of formerNames(entry)) {
      if (validateName(findings, label, 'property', 'former', name) && name === entry.property) findings.push(`${label}: former must differ from property`);
    }
  }
  if (Object.hasOwn(entry, 'attributes')) {
    if (!Array.isArray(entry.attributes)) findings.push(`${label}: attributes must be a list of removed attribute names`);
    else for (const name of entry.attributes) validateName(findings, label, 'attribute', 'attributes', name);
  }
  for (const key of ['former', 'attributes']) {
    if (Array.isArray(entry[key]) && (!entry[key].length || new Set(entry[key]).size !== entry[key].length)) {
      findings.push(`${label}: ${key} must be a non-empty list without duplicates`);
    }
  }
  validateSummary(findings, label, entry.summary);
  validateProjectedSince(findings, label, entry, projected);
}

export function validateSlotContentEntry(findings, label, entry, projected) {
  const unknown = unknownKeys(entry, ['tag', 'slot', 'report', 'allow', 'summary', ...(projected ? ['since'] : [])]);
  if (unknown.length) findings.push(`${label}: unknown key(s) ${unknown.join(', ')}`);
  validateName(findings, label, 'slot', 'slot', entry.slot);
  const lists = ['report', 'allow'].filter((key) => Object.hasOwn(entry, key));
  if (lists.length !== 1) {
    findings.push(`${label}: needs exactly one of report (elements to report) or allow (the only elements kept)`);
  } else {
    const elements = entry[lists[0]];
    if (
      !Array.isArray(elements) ||
      !elements.length ||
      !elements.every((element) => typeof element === 'string' && ELEMENT_PATTERN.test(element)) ||
      JSON.stringify(elements) !== JSON.stringify([...new Set(elements)].sort(compareText))
    ) {
      findings.push(`${label}: ${lists[0]} must be a sorted, unique list of lowercase element names`);
    }
  }
  validateSummary(findings, label, entry.summary);
  validateProjectedSince(findings, label, entry, projected);
}

export function validateReviewEntry(findings, label, entry, projected) {
  const allowed = projected ? ['tag', 'kind', 'name', 'replacement', 'removalNotBefore', 'since', 'removedIn'] : ['tag', 'kind', 'name'];
  const unknown = unknownKeys(entry, allowed);
  if (unknown.length) findings.push(`${label}: unknown key(s) ${unknown.join(', ')}`);
  if (!REVIEW_KINDS.includes(entry.kind)) {
    findings.push(`${label}: kind must be one of ${REVIEW_KINDS.join(', ')}`);
    return;
  }
  if (validateName(findings, label, entry.kind, 'name', entry.name) && entry.kind === 'component' && entry.name !== entry.tag) {
    findings.push(`${label}: a component review must name its own tag`);
  }
  if (projected) {
    if (typeof entry.replacement !== 'string' || !entry.replacement) findings.push(`${label}: replacement text missing`);
    if (majorOf(entry.removalNotBefore) === null) findings.push(`${label}: removalNotBefore must be a version`);
    validateRemovedIn(findings, label, entry);
  }
  validateProjectedSince(findings, label, entry, projected);
}
