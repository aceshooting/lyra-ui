import path from 'node:path';
import { SURFACE_SECTIONS, UNSPECIFIED_PUBLIC_DOCUMENTATION, hasOwn, unique } from './schema.mjs';

const INTERNAL_METHOD_NAMES = new Set([
  'constructor',
  'render',
  'update',
  'performUpdate',
  'requestUpdate',
  'shouldUpdate',
  'willUpdate',
  'updated',
  'firstUpdated',
  'createRenderRoot',
  'connectedCallback',
  'disconnectedCallback',
  'adoptedCallback',
  'attributeChangedCallback',
  'addEventListener',
  'removeEventListener',
  'emit',
  'localize',
  'scheduleAfterUpdate',
  'beginAbortableLoad',
  'setCustomStates',
  'setValue',
  'updateValidity',
]);

const PUBLIC_METHOD_NAMES = new Set([
  'focus',
  'blur',
  'click',
  'select',
  'show',
  'hide',
  'open',
  'close',
  'openSubmenu',
  'closeSubmenu',
  'toggle',
  'checkValidity',
  'reportValidity',
  'setCustomValidity',
  'resetValidity',
  'formStateRestoreCallback',
  'getForm',
  'setSelectionRange',
  'setRangeText',
  'showPicker',
  'stepUp',
  'stepDown',
  'play',
  'pause',
  'load',
  'clearSearch',
  'getHeadingTree',
  'renderChart',
  'renderMarkdown',
  'search',
  'searchNext',
  'searchPrevious',
  'handleColumnsChange',
  'handlePageChange',
  'handleSearchTermChange',
]);

const FORM_PROPERTIES = new Set([
  'form',
  'name',
  'type',
  'value',
  'defaultValue',
  'checked',
  'defaultChecked',
  'disabled',
  'required',
  'validity',
  'validationMessage',
  'willValidate',
  'labels',
]);

const FORM_METHODS = new Set(['checkValidity', 'reportValidity', 'setCustomValidity', 'getForm']);

const NATIVE_METHODS = new Set([
  'focus',
  'blur',
  'click',
  'select',
  'setSelectionRange',
  'setRangeText',
  'showPicker',
  'stepUp',
  'stepDown',
  'play',
  'pause',
  'load',
]);

const NATIVE_EVENTS = new Set([
  'beforeinput',
  'input',
  'change',
  'focus',
  'blur',
  'invalid',
  'load',
  'error',
  'play',
  'pause',
  'ended',
  'loadedmetadata',
  'timeupdate',
  'volumechange',
]);

const UNDOCUMENTED_PUBLIC_FIELDS = new Set(['title']);

const FRAMEWORK_CONTROLLER_FIELDS = new Set(['localize']);
const PROPERTY_ONLY_FIELDS = new Set([
  'accessibleLabel',
  'config',
  'chart',
  'currentTime',
  'filter',
  'files',
  'highlights',
  'keyframes',
  'languages',
  'marked',
  'modal',
  'selectedItems',
  'selectedOptions',
  'valueAsDate',
  'valueAsNumber',
  'validationMessage',
  'validity',
  'willValidate',
]);

const textOf = (type) => type?.text?.replace(/\s+/g, ' ').trim() || 'unknown';
const sortByName = (entries) => [...entries].sort((a, b) => a.name.localeCompare(b.name));

function canonicalDefault(raw) {
  if (raw === undefined) return undefined;
  if (raw === null || typeof raw === 'boolean' || typeof raw === 'number') return raw;
  const value = String(raw).trim();
  if (value === 'true') return true;
  if (value === 'false') return false;
  if (value === 'null') return null;
  if (value === 'undefined') return 'undefined';
  if (/^-?(?:\d+\.?\d*|\.\d+)(?:e[+-]?\d+)?$/i.test(value)) return Number(value);
  if ((value.startsWith("'") && value.endsWith("'")) || (value.startsWith('"') && value.endsWith('"'))) {
    return value.slice(1, -1).replace(/\\(['"\\])/g, '$1');
  }
  return value.replace(/\s+/g, ' ');
}

function kebabCase(name) {
  return name
    .replace(/([a-z0-9])([A-Z])/g, '$1-$2')
    .replaceAll('_', '-')
    .toLowerCase();
}

function isInternalMethod(member, ecosystem) {
  if (member.kind !== 'method' || member.static || member.privacy === 'private' || member.privacy === 'protected') {
    return true;
  }
  // As with fields, a directly-authored Lyra method is public TypeScript API unless its source
  // explicitly says otherwise. Naming heuristics (`on*`, `*Callback`, lifecycle names) must not
  // silently erase a callable member from effective governance; implementation hooks belong
  // behind `private`/`protected` in source.
  if (ecosystem === 'lyra' && !member.inheritedFrom) return false;
  if (INTERNAL_METHOD_NAMES.has(member.name)) return true;
  if (/^(?:handle|on|_)[A-Z_]/.test(member.name) && !PUBLIC_METHOD_NAMES.has(member.name)) return true;
  if (member.name.endsWith('Callback') && !PUBLIC_METHOD_NAMES.has(member.name)) return true;
  if (member.inheritedFrom && !PUBLIC_METHOD_NAMES.has(member.name) && !FORM_METHODS.has(member.name)) return true;
  if (ecosystem !== 'lyra' && !member.description && !PUBLIC_METHOD_NAMES.has(member.name) && !FORM_METHODS.has(member.name)) {
    return true;
  }
  return false;
}

function isPublicField(member, attributeNames, ecosystem) {
  if (member.kind !== 'field' || member.static || member.privacy === 'private' || member.privacy === 'protected') return false;
  // TypeScript visibility, not a naming convention or analyzer-description accident, owns Lyra's
  // directly-authored API boundary. Underscore/framework-controller fields must be declared
  // private/protected in source if they are implementation detail.
  if (ecosystem === 'lyra' && !member.inheritedFrom) return true;
  if (member.name.startsWith('_')) return false;
  if (
    FRAMEWORK_CONTROLLER_FIELDS.has(member.name) &&
    !member.attribute &&
    !attributeNames.has(member.name) &&
    !member.description
  ) {
    return false;
  }
  if (attributeNames.has(member.name) || member.attribute) return true;
  if (FORM_PROPERTIES.has(member.name) || PROPERTY_ONLY_FIELDS.has(member.name)) return true;
  if (member.inheritedFrom) return FORM_PROPERTIES.has(member.name) || PROPERTY_ONLY_FIELDS.has(member.name);
  if (ecosystem === 'shoelace') {
    return Boolean(member.description) || FORM_PROPERTIES.has(member.name) || UNDOCUMENTED_PUBLIC_FIELDS.has(member.name);
  }
  return member.privacy === 'public' || Boolean(member.description) || Boolean(member.readonly);
}

// CEM includes several framework configuration hooks on the constructor even though neither
// upstream documents them as consumer API. Keep that reviewed implementation vocabulary narrow;
// every other directly-authored Lyra static is public by TypeScript visibility, while published
// upstream statics require either public documentation or an explicit `public` marker. This keeps
// callable statics such as preload(), getMarked(), updateAll(), and validators without turning
// Lit's style/finalization machinery into migration obligations.
const FRAMEWORK_STATIC_FIELDS = new Set([
  'css',
  'dependencies',
  'elementProperties',
  'formAssociated',
  'observeSlots',
  'shadowRootOptions',
  'styles',
]);

function isPublicStaticField(member, ecosystem) {
  if (
    member.kind !== 'field' ||
    member.static !== true ||
    member.privacy === 'private' ||
    member.privacy === 'protected' ||
    FRAMEWORK_STATIC_FIELDS.has(member.name)
  ) {
    return false;
  }
  if (ecosystem === 'lyra' && !member.inheritedFrom) return true;
  return member.privacy === 'public' || Boolean(member.description) || Boolean(member.readonly);
}

function isPublicStaticMethod(member, ecosystem) {
  if (
    member.kind !== 'method' ||
    member.static !== true ||
    member.privacy === 'private' ||
    member.privacy === 'protected'
  ) {
    return false;
  }
  if (ecosystem === 'lyra' && !member.inheritedFrom) {
    if (INTERNAL_METHOD_NAMES.has(member.name)) return false;
    if (/^(?:handle|on|_)[A-Z_]/u.test(member.name) && !PUBLIC_METHOD_NAMES.has(member.name)) return false;
    if (member.name.endsWith('Callback') && !PUBLIC_METHOD_NAMES.has(member.name)) return false;
    return true;
  }
  return member.privacy === 'public' || Boolean(member.description);
}

function normalizeParameter(parameter, ecosystem) {
  const normalized = {
    name: parameter.name,
    type:
      ecosystem !== 'lyra' && !parameter.type
        ? UNSPECIFIED_PUBLIC_DOCUMENTATION
        : textOf(parameter.type),
    optional: parameter.optional === true,
  };
  if (hasOwn(parameter, 'default')) {
    normalized.hasDefault = true;
    normalized.default = canonicalDefault(parameter.default);
  } else {
    normalized.hasDefault = false;
  }
  return normalized;
}

export function eventCancelabilityFromDescription(description = '', ecosystem = 'lyra', eventName) {
  const text = description.toLowerCase().replace(
    /\b(?:conditionally\s+|non[- ]?|not\s+|never\s+)?cancell?able\s+`(lr-[a-z0-9-]+)`/gu,
    (phrase, referencedEvent) => referencedEvent === eventName ? phrase : '',
  );
  const conditionalPattern = /\bconditionally\s+cancell?able\b/gu;
  const negativePattern = /\b(?:non[- ]?|not\s+|never\s+)cancell?able\b/gu;
  const conditional = conditionalPattern.exec(text);
  const negative = negativePattern.exec(text);
  const withoutQualifiedMarkers = text
    .replace(conditionalPattern, (phrase) => ' '.repeat(phrase.length))
    .replace(negativePattern, (phrase) => ' '.repeat(phrase.length));
  const markers = [
    { kind: 'conditional', match: conditional },
    { kind: 'never', match: negative },
    { kind: 'always', match: /\bcancell?able\b/u.exec(withoutQualifiedMarkers) },
    { kind: 'implicit-always', match: /preventdefault\(\)|\bcancel(?:ing|ling) this event\b/u.exec(text) },
  ].filter(({ match }) => match);
  markers.sort((left, right) => left.match.index - right.match.index);
  const first = markers[0];
  if (!first) return ecosystem === 'lyra' ? 'never' : UNSPECIFIED_PUBLIC_DOCUMENTATION;
  if (first.kind === 'conditional') return 'conditional';
  const kinds = new Set(markers.map(({ kind }) => kind));
  if (kinds.has('always') && kinds.has('never')) return 'conditional';
  if (first.kind === 'always' && /\b(?:except|unless|single\s+exception)\b/u.test(text)) {
    return 'conditional';
  }
  return first.kind === 'implicit-always' ? 'always' : first.kind;
}

function normalizeAttributes(declaration, publicFields, ecosystem) {
  const fields = new Map(publicFields.map((member) => [member.name, member]));
  const declared = declaration.attributes ?? [];
  const source = declared.length
    ? declared
    : publicFields
        .filter((member) => !member.readonly && !PROPERTY_ONLY_FIELDS.has(member.name))
        .map((member) => ({
          name: member.attribute || kebabCase(member.name),
          fieldName: member.name,
          type: member.type,
          ...(hasOwn(member, 'default') ? { default: member.default } : {}),
          inferred: true,
        }));

  return sortByName(
    source.map((attribute) => {
      const field = fields.get(attribute.fieldName || attribute.name) ?? publicFields.find((member) => member.attribute === attribute.name);
      const normalized = {
        name: attribute.name,
        property: attribute.fieldName || field?.name || attribute.name,
        type: textOf(attribute.parsedType || attribute.type || field?.type),
        reflects: field?.reflects === true,
        inferred: attribute.inferred === true || (ecosystem === 'shoelace' && declared.length === 0),
        deprecated: attribute.deprecation ?? attribute.deprecated ?? field?.deprecation ?? field?.deprecated ?? null,
        hasDefault: hasOwn(attribute, 'default') || Boolean(field && hasOwn(field, 'default')),
      };
      if (normalized.hasDefault) normalized.default = canonicalDefault(hasOwn(attribute, 'default') ? attribute.default : field.default);
      return normalized;
    }),
  );
}

function normalizeProperties(publicFields) {
  return sortByName(
    publicFields.map((member) => {
      const normalized = {
        name: member.name,
        attribute: typeof member.attribute === 'string' ? member.attribute : null,
        type: textOf(member.parsedType || member.type),
        readonly: member.readonly === true,
        reflects: member.reflects === true,
        deprecated: member.deprecation || member.deprecated || null,
        hasDefault: hasOwn(member, 'default'),
      };
      if (normalized.hasDefault) normalized.default = canonicalDefault(member.default);
      return normalized;
    }),
  );
}

function normalizeMethodEntries(members, ecosystem) {
  const grouped = new Map();
  for (const member of members) {
    const overload = {
      parameters: (member.parameters ?? []).map((parameter) => normalizeParameter(parameter, ecosystem)),
      returnType:
        ecosystem !== 'lyra' && !member.return?.type
          ? UNSPECIFIED_PUBLIC_DOCUMENTATION
          : textOf(member.return?.type),
    };
    const key = JSON.stringify(overload);
    const current = grouped.get(member.name) ?? new Map();
    current.set(key, overload);
    grouped.set(member.name, current);
  }
  return [...grouped]
    .map(([name, overloads]) => {
      const declaration = members.find((member) => member.kind === 'method' && member.name === name);
      const deprecated = declaration?.deprecation || declaration?.deprecated || null;
      return {
        name,
        overloads: [...overloads.values()],
        ...(deprecated ? { deprecated } : {}),
      };
    })
    .sort((a, b) => a.name.localeCompare(b.name));
}

function normalizeMethods(members, ecosystem) {
  return normalizeMethodEntries(
    members.filter((member) => !isInternalMethod(member, ecosystem)),
    ecosystem,
  );
}

function normalizeStaticProperties(members, ecosystem) {
  return sortByName(
    members
      .filter((member) => isPublicStaticField(member, ecosystem))
      .map((member) => {
        return {
          name: member.name,
          type: textOf(member.parsedType || member.type),
          readonly: member.readonly === true,
          deprecated: member.deprecation || member.deprecated || null,
        };
      }),
  );
}

function normalizeStaticMethods(members, ecosystem) {
  return normalizeMethodEntries(
    members.filter((member) => isPublicStaticMethod(member, ecosystem)),
    ecosystem,
  );
}

function normalizedModulePath(modulePath) {
  if (typeof modulePath !== 'string' || !modulePath) return null;
  return path.posix.normalize(modulePath.replaceAll('\\', '/').replace(/^\/+/, ''));
}

function moduleLookupPath(modulePath) {
  return normalizedModulePath(modulePath)?.replace(/\.(?:[cm]?js|ts)$/u, '') ?? null;
}

function resolvedExportDeclarationPath(exportingModule, declarationModule) {
  const exportingPath = normalizedModulePath(exportingModule);
  const declaredPath = normalizedModulePath(declarationModule);
  if (!exportingPath || !declaredPath) return null;
  return declarationModule.startsWith('.')
    ? path.posix.normalize(path.posix.join(path.posix.dirname(exportingPath), declarationModule))
    : declaredPath;
}

function moduleDeclarationIndex(manifest) {
  const index = new Map();
  for (const module of manifest.modules ?? []) {
    const modulePath = moduleLookupPath(module.path);
    if (!modulePath) continue;
    for (const declaration of module.declarations ?? []) {
      if (!declaration?.name) continue;
      const key = `${modulePath}\0${declaration.name}`;
      const declarations = index.get(key) ?? [];
      declarations.push(declaration);
      index.set(key, declarations);
    }
  }
  return index;
}

function moduleExportDeclaration(index, module, entry) {
  const exportingPath = moduleLookupPath(module.path);
  const declarationName = entry.declaration?.name ?? entry.name;
  const declaredPath = entry.declaration?.module
    ? moduleLookupPath(resolvedExportDeclarationPath(module.path, entry.declaration.module))
    : exportingPath;
  return (
    index.get(`${declaredPath}\0${declarationName}`) ??
    index.get(`${exportingPath}\0${declarationName}`) ??
    []
  );
}

/**
 * Normalizes named runtime exports from the declaring component module and explicitly reviewed
 * sibling modules. Component packages use sibling modules for public catalogs and enumerators, so
 * looking only at the class declaration silently loses callable API. The exporting module path
 * remains on every entry as identity/evidence while mapped comparison requires the public name,
 * kind, and signature.
 */
function normalizeComponentModuleExports(
  manifest,
  componentModulePath,
  { ecosystem, additionalModules = [] },
) {
  const componentPath = normalizedModulePath(componentModulePath);
  if (!componentPath) return [];
  const scopedModules = new Set([
    componentPath,
    ...additionalModules.map((modulePath) => normalizedModulePath(modulePath)).filter(Boolean),
  ]);
  const declarationIndex = moduleDeclarationIndex(manifest);
  const normalized = [];

  for (const module of manifest.modules ?? []) {
    const modulePath = normalizedModulePath(module.path);
    if (!modulePath || !scopedModules.has(modulePath)) continue;
    const explicitlyScoped = modulePath !== componentPath;
    for (const entry of module.exports ?? []) {
      if (entry.kind !== 'js' || !entry.name || entry.name === 'default' || entry.name === '*') continue;
      const declarations = moduleExportDeclaration(declarationIndex, module, entry);
      const functions = declarations.filter(
        (declaration) =>
          declaration.kind === 'function' &&
          declaration.privacy !== 'private' &&
          declaration.privacy !== 'protected' &&
          (ecosystem === 'lyra' || declaration.privacy === 'public' || Boolean(declaration.description)),
      );
      const variable = declarations.find(
        (declaration) =>
          declaration.kind === 'variable' &&
          declaration.privacy !== 'private' &&
          declaration.privacy !== 'protected' &&
          (ecosystem === 'lyra' || declaration.privacy === 'public' || Boolean(declaration.description)),
      );
      if (functions.length > 0) {
        const callable = normalizeMethodEntries(
          functions.map((declaration) => ({ ...declaration, kind: 'method' })),
          ecosystem,
        )[0];
        normalized.push({
          module: modulePath,
          name: entry.name,
          kind: 'function',
          overloads: callable?.overloads ?? [],
          ...(callable?.deprecated ? { deprecated: callable.deprecated } : {}),
        });
      } else if (variable) {
        normalized.push({
          module: modulePath,
          name: entry.name,
          kind: 'variable',
          type:
            ecosystem !== 'lyra' && !variable.type
              ? UNSPECIFIED_PUBLIC_DOCUMENTATION
              : textOf(variable.type),
          readonly: variable.readonly === true,
          deprecated: variable.deprecation || variable.deprecated || null,
        });
      } else if (declarations.length === 0 && explicitlyScoped) {
        // Published CEMs occasionally retain a real JS export while omitting its variable
        // declaration. Preserve the identity and fail only on absence; no type is invented.
        normalized.push({
          module: modulePath,
          name: entry.name,
          kind: 'unknown',
          type: UNSPECIFIED_PUBLIC_DOCUMENTATION,
          deprecated: null,
        });
      }
    }
  }

  return normalized.sort((left, right) =>
    `${left.module}:${left.name}:${left.kind}`.localeCompare(`${right.module}:${right.name}:${right.kind}`),
  );
}

const REVIEWED_COMPONENT_MODULE_EXPORT_SCOPES = new Map([
  // WA publishes its animation catalogs/enumerators from a sibling component module rather than
  // the custom-element module. This association is explicit so an arbitrary exported helper in a
  // component directory is never silently promoted into the tag's migration surface.
  ['webawesome:wa-animation', ['components/animation/animations.js']],
]);

function normalizeNamed(entries) {
  return sortByName(
    (entries ?? []).map((entry) => ({
      name: entry.name ?? '',
      deprecated: entry.deprecation || entry.deprecated || null,
    })),
  );
}

function normalizeCssProperties(entries, tagName = 'custom element') {
  return sortByName(
    (entries ?? []).map((entry) => {
      if (typeof entry?.name !== 'string' || !entry.name) {
        throw new Error(`${tagName}: malformed CSS custom-property manifest entry`);
      }
      const normalized = {
        name: entry.name,
        deprecated: entry.deprecation || entry.deprecated || null,
        hasDefault: hasOwn(entry, 'default'),
      };
      if (normalized.hasDefault) normalized.default = canonicalDefault(entry.default);
      return normalized;
    }),
  );
}

function eventFlag(description, positive, negative) {
  const text = String(description ?? '').toLowerCase();
  if (negative.test(text)) return false;
  if (positive.test(text)) return true;
  return undefined;
}

const EVENT_CONSTRUCTORS = [
  'AnimationEvent',
  'BeforeUnloadEvent',
  'ClipboardEvent',
  'CloseEvent',
  'CompositionEvent',
  'CustomEvent',
  'DeviceMotionEvent',
  'DeviceOrientationEvent',
  'DragEvent',
  'ErrorEvent',
  'Event',
  'FocusEvent',
  'GamepadEvent',
  'HashChangeEvent',
  'InputEvent',
  'KeyboardEvent',
  'MessageEvent',
  'MouseEvent',
  'PageTransitionEvent',
  'PointerEvent',
  'PopStateEvent',
  'ProgressEvent',
  'PromiseRejectionEvent',
  'SecurityPolicyViolationEvent',
  'StorageEvent',
  'SubmitEvent',
  'ToggleEvent',
  'TouchEvent',
  'TrackEvent',
  'TransitionEvent',
  'UIEvent',
  'WheelEvent',
];
const EVENT_CONSTRUCTOR_PATTERN = EVENT_CONSTRUCTORS.join('|');
const SINGLE_EVENT_TYPE = new RegExp(`^(${EVENT_CONSTRUCTOR_PATTERN})(?:<.*>)?$`, 'u');
const EVENT_UNION_TYPE = new RegExp(
  `^(?:${EVENT_CONSTRUCTOR_PATTERN})(?:<.*>)?(?:\\s*\\|\\s*(?:${EVENT_CONSTRUCTOR_PATTERN})(?:<.*>)?)+$`,
  'u',
);
const EVENT_WITH_COMPATIBILITY_DETAIL = new RegExp(
  `^(${EVENT_CONSTRUCTOR_PATTERN})(?:<.*>)?\\s*&\\s*\\{[^]*\\bdetail\\s*:`,
  'u',
);

export function eventConstructor(type) {
  const text = textOf(type);
  const single = SINGLE_EVENT_TYPE.exec(text);
  if (single) return single[1];
  const withCompatibilityDetail = EVENT_WITH_COMPATIBILITY_DETAIL.exec(text);
  if (withCompatibilityDetail) return withCompatibilityDetail[1];
  return EVENT_UNION_TYPE.test(text) ? text : undefined;
}

function normalizeEvents(entries, ecosystem) {
  return sortByName(
    (entries ?? []).map((entry) => {
      const deprecated = entry.deprecation || entry.deprecated || null;
      const normalized = {
        name: entry.name,
        type: textOf(entry.type),
        cancelable: eventCancelabilityFromDescription(entry.description, ecosystem, entry.name),
        ...(deprecated ? { deprecated } : {}),
      };
      const constructor = eventConstructor(entry.type);
      const bubbles = eventFlag(
        entry.description,
        /\b(?:bubbling|bubbles)\b/,
        /\b(?:non[- ]?bubbling|does not bubble|doesn't bubble)\b/,
      );
      const composed = eventFlag(
        entry.description,
        /\bcomposed\b/,
        /\b(?:non[- ]?composed|not composed)\b/,
      );
      if (constructor !== undefined) normalized.constructor = constructor;
      if (bubbles !== undefined) normalized.bubbles = bubbles;
      if (composed !== undefined) normalized.composed = composed;
      return normalized;
    }),
  );
}

function declaredFormAssociation(declaration) {
  if (typeof declaration.formAssociated === 'boolean') return declaration.formAssociated;
  const ownStatic = (declaration.members ?? []).find(
    (member) =>
      member.kind === 'field' &&
      member.name === 'formAssociated' &&
      member.static === true &&
      !member.inheritedFrom,
  );
  if (ownStatic) {
    return ownStatic.default === true || String(ownStatic.default).trim() === 'true';
  }
  if ((declaration.mixins ?? []).some((mixin) => mixin.name === 'FormAssociated' || mixin.name === 'CheckedFormAssociated')) return true;
  return undefined;
}

function canonicalModulePath(modulePath) {
  return typeof modulePath === 'string'
    ? modulePath.replace(/^\/+/, '').replace(/\.js$/u, '.ts')
    : null;
}

/**
 * Resolves the runtime `static formAssociated` value for every declaration in a manifest.
 *
 * Public members such as `form`, `value`, and `setCustomValidity()` are deliberately irrelevant:
 * charts and filter controls can expose those words for unrelated APIs. FACE status comes only from
 * an own static declaration, the shared `FormAssociated`/`CheckedFormAssociated` mixins, or JavaScript static inheritance.
 */
function manifestFormAssociations(manifest) {
  const declarations = [];
  const byModuleAndName = new Map();
  const byName = new Map();
  for (const module of manifest.modules ?? []) {
    for (const declaration of module.declarations ?? []) {
      if (!declaration?.name) continue;
      declarations.push(declaration);
      const modulePath = canonicalModulePath(module.path);
      if (modulePath) byModuleAndName.set(`${modulePath}\0${declaration.name}`, declaration);
      const named = byName.get(declaration.name) ?? [];
      named.push(declaration);
      byName.set(declaration.name, named);
    }
  }

  const resolved = new Map();
  const resolving = new Set();
  const resolve = (declaration) => {
    if (resolved.has(declaration)) return resolved.get(declaration);
    if (resolving.has(declaration)) return false;
    resolving.add(declaration);
    const declared = declaredFormAssociation(declaration);
    let associated = declared;
    if (associated === undefined && declaration.superclass?.name) {
      const modulePath = canonicalModulePath(declaration.superclass.module);
      const exact = modulePath
        ? byModuleAndName.get(`${modulePath}\0${declaration.superclass.name}`)
        : undefined;
      const named = byName.get(declaration.superclass.name) ?? [];
      const superclass = exact ?? (named.length === 1 ? named[0] : undefined);
      if (superclass) associated = resolve(superclass);
    }
    if (associated === undefined) {
      // Some analyzers materialize an inherited static field but omit the intermediate base class.
      associated = (declaration.members ?? []).some(
        (member) =>
          member.kind === 'field' &&
          member.name === 'formAssociated' &&
          member.static === true &&
          Boolean(member.inheritedFrom) &&
          (member.default === true || String(member.default).trim() === 'true'),
      );
    }
    resolving.delete(declaration);
    resolved.set(declaration, associated === true);
    return associated === true;
  };
  for (const declaration of declarations) resolve(declaration);
  return resolved;
}

export function normalizeDeclaration(declaration, { ecosystem, formAssociated }) {
  const attributeFieldNames = new Set(
    (declaration.attributes ?? []).flatMap((attribute) => [attribute.fieldName, attribute.name]).filter(Boolean),
  );
  const publicFields = (declaration.members ?? []).filter((member) => isPublicField(member, attributeFieldNames, ecosystem));
  const properties = normalizeProperties(publicFields);
  const methods = normalizeMethods(declaration.members ?? [], ecosystem);
  const staticProperties = normalizeStaticProperties(declaration.members ?? [], ecosystem);
  const staticMethods = normalizeStaticMethods(declaration.members ?? [], ecosystem);
  const events = normalizeEvents(declaration.events, ecosystem);
  const formProperties = properties.filter((entry) => FORM_PROPERTIES.has(entry.name)).map((entry) => entry.name);
  const formMethods = methods.filter((entry) => FORM_METHODS.has(entry.name)).map((entry) => entry.name);
  const delegatedMethods = methods.filter((entry) => NATIVE_METHODS.has(entry.name)).map((entry) => entry.name);
  const forwardedEvents = events.filter((entry) => NATIVE_EVENTS.has(entry.name)).map((entry) => entry.name);
  const associated = formAssociated ?? declaredFormAssociation(declaration) === true;

  return {
    attributes: normalizeAttributes(declaration, publicFields, ecosystem),
    properties,
    slots: normalizeNamed(declaration.slots),
    events,
    parts: normalizeNamed(declaration.cssParts),
    cssProperties: normalizeCssProperties(declaration.cssProperties, declaration.tagName),
    cssStates: normalizeNamed(declaration.cssStates),
    methods,
    staticProperties,
    staticMethods,
    moduleExports: [],
    form: {
      associated,
      properties: unique(formProperties),
      methods: unique(formMethods),
    },
    native: {
      forwardedEvents: unique(forwardedEvents),
      delegatedMethods: unique(delegatedMethods),
    },
    maturity: {
      status: declaration.status || 'unclassified',
      since: declaration.since || null,
      deprecated: declaration.deprecated || null,
    },
  };
}

export function normalizeManifest(manifest, { ecosystem, tierByTag = new Map() }) {
  const components = [];
  const formAssociations = manifestFormAssociations(manifest);
  for (const module of manifest.modules ?? []) {
    for (const declaration of module.declarations ?? []) {
      if (!declaration.customElement || !declaration.tagName) continue;
      const normalized = normalizeDeclaration(declaration, {
        ecosystem,
        formAssociated: formAssociations.get(declaration),
      });
      normalized.moduleExports = normalizeComponentModuleExports(manifest, module.path, {
        ecosystem,
        additionalModules:
          REVIEWED_COMPONENT_MODULE_EXPORT_SCOPES.get(`${ecosystem}:${declaration.tagName}`) ?? [],
      });
      components.push({
        tag: declaration.tagName,
        module: module.path || declaration.modulePath || declaration.definitionPath || null,
        tier: tierByTag.get(declaration.tagName) || null,
        maturity: normalized.maturity,
        surface: Object.fromEntries(SURFACE_SECTIONS.map((section) => [section, normalized[section]])),
        review: {
          status: 'complete',
          source: 'published-manifest',
          unreviewedSections: [],
        },
      });
    }
  }
  return components.sort((a, b) => a.tag.localeCompare(b.tag));
}

export function manifestDeclarations(manifest) {
  return (manifest.modules ?? [])
    .flatMap((module) =>
      (module.declarations ?? [])
        .filter((declaration) => declaration.customElement && declaration.tagName)
        .map((declaration) => ({ module, declaration })),
    )
    .sort((a, b) => a.declaration.tagName.localeCompare(b.declaration.tagName));
}

export function familyFromModule(modulePath) {
  const segments = modulePath.split(path.posix.sep);
  return segments[2] || null;
}
