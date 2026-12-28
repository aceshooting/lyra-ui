import { existsSync, readFileSync } from 'node:fs';
import path from 'node:path';
import { lineAtOffset, parseProgram, visitAst } from './lib/ast.mjs';
import { extractLitTemplateTags } from './lib/lit-template-tags.mjs';
import { expandManifestInheritance } from './manifest-compact.mjs';

const OPT_OUT_RE = /\/\/\s*child-event-containment-ok(?:\(([^)]+)\))?:\s*(\S.+?)\s*$/;
const STOP_HELPER_NAMES = new Set(['stopChildEvent', 'containShadowChildEvent']);
/** Child events that only fire when the child is rendered with one of the named options. */
const OPTION_GATED_EVENTS = new Map([
  ['lr-virtual-list lr-load-more', ['hasmore']],
  ['lr-pagination lr-before-page-size-change', ['pagesizeoptions']],
  ['lr-pagination lr-page-size-change', ['pagesizeoptions']],
  ['lr-chip lr-remove', ['removable', 'withremove']],
  ['lr-tab lr-close', ['closable']],
]);
const INTERACTIVE_NATIVE_EVENTS = new Set(['input', 'change', 'focus', 'blur']);

function stringLiteralValue(node) {
  if (!node) return null;
  if (node.type === 'Literal' && typeof node.value === 'string') return node.value;
  if (node.type === 'TemplateLiteral' && node.expressions.length === 0) {
    return node.quasis[0]?.value?.cooked ?? node.quasis[0]?.value?.raw ?? null;
  }
  return null;
}

function unwrap(node) {
  let current = node;
  while (
    current &&
    (current.type === 'TSAsExpression' ||
      current.type === 'TSSatisfiesExpression' ||
      current.type === 'TSNonNullExpression' ||
      current.type === 'ParenthesizedExpression')
  ) {
    current = current.expression;
  }
  return current;
}

/** The literal of an arrow predicate shaped `(name) => name.startsWith('literal')`, else null. */
function startsWithPrefix(predicate) {
  const call = predicate?.type === 'ArrowFunctionExpression' ? unwrap(predicate.body) : null;
  if (
    call?.type !== 'CallExpression' ||
    call.callee?.type !== 'MemberExpression' ||
    call.callee.property?.name !== 'startsWith' ||
    call.callee.object?.type !== 'Identifier' ||
    call.callee.object.name !== predicate.params?.[0]?.name
  ) return null;
  return stringLiteralValue(call.arguments?.[0]);
}

/** Resolve string-array or object-key event-name constants from one parsed AST. */
function collectStringListConstants(program, importedConstants = new Map()) {
  const lists = new Map(importedConstants);

  function resolveStrings(expr, seen = new Set()) {
    const node = unwrap(expr);
    if (!node) return null;
    if (node.type === 'Identifier') {
      if (seen.has(node.name) || !lists.has(node.name)) return null;
      return [...lists.get(node.name)];
    }
    if (node.type === 'ArrayExpression') {
      const out = [];
      for (const el of node.elements ?? []) {
        if (!el) continue;
        if (el.type === 'SpreadElement') {
          const spread = resolveStrings(el.argument, seen);
          if (spread) out.push(...spread);
          continue;
        }
        const value = stringLiteralValue(unwrap(el));
        if (value) out.push(value);
      }
      return out;
    }
    if (node.type === 'ObjectExpression') {
      const keys = [];
      for (const prop of node.properties ?? []) {
        if (prop.type !== 'Property') continue;
        const name = prop.key?.type === 'Identifier'
          ? prop.key.name
          : stringLiteralValue(unwrap(prop.key));
        if (name) keys.push(name);
      }
      return keys;
    }
    if (node.type === 'CallExpression') {
      const callee = node.callee;
      // LIST.filter((name) => name.startsWith('lr-')) is the one filter whose result is knowable here.
      if (callee?.type === 'MemberExpression' && callee.property?.name === 'filter') {
        const prefix = startsWithPrefix(node.arguments?.[0]);
        const values = prefix === null ? null : resolveStrings(callee.object, seen);
        return values && values.filter((value) => value.startsWith(prefix));
      }
      // Object.freeze([...]) or Object.keys(MAP)
      if (
        callee?.type === 'MemberExpression' &&
        !callee.computed &&
        callee.object?.type === 'Identifier' &&
        callee.object.name === 'Object' &&
        callee.property?.type === 'Identifier'
      ) {
        if (callee.property.name === 'freeze' || callee.property.name === 'keys') {
          return resolveStrings(node.arguments?.[0], seen);
        }
      }
    }
    return null;
  }

  // Two passes allow local constants referencing earlier local constants.
  for (let pass = 0; pass < 2; pass += 1) {
    for (const statement of program.body) {
      const decl = statement.type === 'ExportNamedDeclaration' ? statement.declaration : statement;
      if (decl?.type !== 'VariableDeclaration') continue;
      for (const variable of decl.declarations ?? []) {
        if (variable.id?.type !== 'Identifier' || !variable.init) continue;
        const resolved = resolveStrings(variable.init, new Set([variable.id.name]));
        if (resolved && resolved.length > 0) lists.set(variable.id.name, resolved);
      }
    }
  }
  return { lists, resolveStrings };
}

/** Resolve `const menuTag = unsafeStatic(tag('menu'))` or `staticTag('menu')` bindings to `lr-*`. */
function collectStaticTagBindings(program, prefix = 'lr') {
  const tags = new Map();

  function resolveTagCall(expr) {
    const node = unwrap(expr);
    if (!node || node.type !== 'CallExpression') return null;
    const calleeName = node.callee?.type === 'Identifier' ? node.callee.name : null;
    if (calleeName === 'tag' || calleeName === 'staticTag') {
      const raw = stringLiteralValue(unwrap(node.arguments?.[0]));
      if (raw) return raw.startsWith(`${prefix}-`) ? raw : `${prefix}-${raw}`;
    }
    if (calleeName === 'unsafeStatic') {
      const arg = node.arguments?.[0];
      const literal = stringLiteralValue(unwrap(arg));
      if (literal && literal.startsWith(`${prefix}-`)) return literal;
      return resolveTagCall(arg);
    }
    return null;
  }

  visitAst(program, (node) => {
    if (node.type !== 'VariableDeclarator' || node.id?.type !== 'Identifier' || !node.init) return;
    const resolved = resolveTagCall(node.init);
    if (resolved) tags.set(node.id.name, resolved);
  });

  return (expr) => {
    const node = unwrap(expr);
    if (!node) return null;
    if (node.type === 'Identifier') return tags.get(node.name) ?? null;
    return resolveTagCall(node);
  };
}

function functionCallsStopPropagation(fnNode) {
  let stops = false;
  visitAst(fnNode, (node) => {
    if (stops || node.type !== 'CallExpression') return;
    const callee = node.callee;
    if (
      callee?.type === 'MemberExpression' &&
      !callee.computed &&
      callee.property?.type === 'Identifier' &&
      (callee.property.name === 'stopPropagation' || callee.property.name === 'stopImmediatePropagation')
    ) {
      stops = true;
      return;
    }
    if (callee?.type === 'Identifier' && STOP_HELPER_NAMES.has(callee.name)) {
      stops = true;
    }
  });
  return stops;
}

/** Host methods and module-level functions whose body stops the event, by name. */
function collectStoppingMethods(program) {
  const methods = new Set();
  for (const statement of program.body) {
    const declaration = statement.type === 'ExportNamedDeclaration' ? statement.declaration : statement;
    if (declaration?.type === 'FunctionDeclaration' && functionCallsStopPropagation(declaration)) {
      methods.add(`function ${declaration.id.name}`);
    }
    for (const variable of declaration?.type === 'VariableDeclaration' ? declaration.declarations : []) {
      const init = unwrap(variable.init);
      if (
        (init?.type === 'ArrowFunctionExpression' || init?.type === 'FunctionExpression') &&
        variable.id?.type === 'Identifier' && functionCallsStopPropagation(init)
      ) methods.add(`function ${variable.id.name}`);
    }
  }
  visitAst(program, (node) => {
    if (node.type === 'MethodDefinition' && node.value?.body) {
      const name = node.key?.type === 'Identifier' ? node.key.name : null;
      if (name && functionCallsStopPropagation(node.value.body)) methods.add(name);
    } else if (
      node.type === 'PropertyDefinition' &&
      node.key?.type === 'Identifier' &&
      (node.value?.type === 'ArrowFunctionExpression' || node.value?.type === 'FunctionExpression')
    ) {
      if (functionCallsStopPropagation(node.value)) methods.add(node.key.name);
    }
  });
  return methods;
}

function eventHandlerStopsPropagation(expr, stoppingMethods) {
  const node = unwrap(expr);
  if (!node) return false;
  if (node.type === 'Identifier') {
    return STOP_HELPER_NAMES.has(node.name) || stoppingMethods.has(`function ${node.name}`);
  }
  if (node.type === 'ArrowFunctionExpression' || node.type === 'FunctionExpression') {
    if (functionCallsStopPropagation(node)) return true;
    // Inline wrapper delegating to `this.onX(e)` where `onX` calls stopPropagation.
    let delegatesToStopper = false;
    visitAst(node.body, (inner) => {
      if (delegatesToStopper || inner.type !== 'CallExpression') return;
      const callee = inner.callee;
      if (
        callee?.type === 'MemberExpression' &&
        !callee.computed &&
        callee.object?.type === 'ThisExpression' &&
        callee.property?.type === 'Identifier' &&
        stoppingMethods.has(callee.property.name)
      ) {
        delegatesToStopper = true;
      }
    });
    return delegatesToStopper;
  }
  if (
    node.type === 'MemberExpression' &&
    !node.computed &&
    node.object?.type === 'ThisExpression' &&
    node.property?.type === 'Identifier'
  ) {
    return stoppingMethods.has(node.property.name);
  }
  return false;
}

/** The iterated list of a loop that installs a stopping listener per event name, else null. */
function loopContainmentList(loop, stoppingMethods) {
  const name = loop.left?.type === 'VariableDeclaration' ? loop.left.declarations?.[0]?.id?.name : null;
  if (!name) return null;
  let contains = false;
  visitAst(loop.body, (node) => {
    if (contains || node.type !== 'CallExpression' || node.callee?.type !== 'MemberExpression') return;
    // A listener on the host itself would stop the host's own events, which is not containment.
    contains = node.callee.property?.name === 'addEventListener' &&
      unwrap(node.callee.object)?.type !== 'ThisExpression' &&
      node.arguments?.[0]?.type === 'Identifier' && node.arguments[0].name === name &&
      eventHandlerStopsPropagation(node.arguments[1], stoppingMethods);
  });
  return contains ? loop.right : null;
}

function readTagOptOut(lines, lineNumber) {
  const events = new Set();
  let all = false;
  for (let index = lineNumber - 2; index >= 0 && lineNumber - 2 - index <= 6; index -= 1) {
    const text = lines[index] ?? '';
    if (text.trim() === '') continue;
    const match = OPT_OUT_RE.exec(text);
    if (match) {
      if (!match[1]) {
        all = true;
      } else {
        for (const item of match[1].split(',').map((part) => part.trim()).filter(Boolean)) {
          events.add(item);
        }
      }
      continue;
    }
    if (!/^\s*(?:\/\/|\/\*\*?|\*|<!--)/.test(text)) break;
  }
  return { all, events };
}

/** Build `tagName -> Set<eventName>` from a compact or expanded custom-elements manifest. */
export function cemEventsByTagFromManifest(manifest) {
  const expanded = expandManifestInheritance(manifest);
  const byTag = new Map();
  for (const moduleDoc of expanded.modules ?? []) {
    for (const declaration of moduleDoc.declarations ?? []) {
      if (!declaration.customElement || !declaration.tagName) continue;
      const events = new Set();
      for (const event of declaration.events ?? []) {
        if (event?.name && (event.name.startsWith('lr-') || INTERACTIVE_NATIVE_EVENTS.has(event.name))) {
          events.add(event.name);
        }
      }
      byTag.set(declaration.tagName.toLowerCase(), events);
    }
  }
  return byTag;
}

/** The event-name list constants one module declares, by name. */
export function eventListConstants(file, source, importedConstants) {
  return collectStringListConstants(parseProgram(file, source), importedConstants).lists;
}

/** Load shared event-list constants from `src/internal/child-event-containment.ts` if present. */
export function loadSharedContainmentConstants(packageDir) {
  const file = path.join(path.resolve(packageDir), 'src', 'internal', 'child-event-containment.ts');
  if (!existsSync(file)) return new Map();
  const program = parseProgram(file, readFileSync(file, 'utf8'));
  return collectStringListConstants(program).lists;
}

/**
 * Inspect a component module (and optional same-folder render helpers) for composed `<lr-*>` child
 * events that neither stop propagation at the child/shadow root nor appear in the parent EventMap.
 */
export function findUncontainedChildEvents({
  source,
  file = 'component.class.ts',
  parentTag = '',
  parentEventMapEvents = new Set(),
  cemEventsByTag = new Map(),
  importedConstants = new Map(),
  helperSources = [],
} = {}) {
  const program = parseProgram(file, source);
  const { resolveStrings } = collectStringListConstants(program, importedConstants);
  const stoppingMethods = collectStoppingMethods(program);
  const rootContained = new Set();
  const earlyEvents = new Set();
  const lateContainmentCalls = [];

  // Track root-level containment and whether it is installed only in `firstUpdated`. Two forms count:
  // `containShadowChildEvents(root, events)` and
  // `for (const type of events) root.addEventListener(type, <stopping handler>)`.
  visitAst(program, (node) => {
    if (node.type !== 'MethodDefinition' || !node.value?.body) return;
    const methodName = node.key?.type === 'Identifier' ? node.key.name : '';
    visitAst(node.value.body, (inner) => {
      const list = inner.type === 'ForOfStatement'
        ? loopContainmentList(inner, stoppingMethods)
        : inner.type === 'CallExpression' && inner.callee?.type === 'Identifier' &&
          inner.callee.name === 'containShadowChildEvents'
          ? inner.arguments?.[1]
          : null;
      if (!list) return;
      const events = resolveStrings(list) ?? [];
      for (const event of events) rootContained.add(event);
      const record = { methodName, line: lineAtOffset(source, inner.start ?? 0), events };
      if (methodName === 'firstUpdated' || methodName === 'updated') {
        lateContainmentCalls.push(record);
      } else {
        for (const event of events) earlyEvents.add(event);
      }
    });
  });

  const findings = [];
  for (const call of lateContainmentCalls) {
    const late = call.events.filter((event) => !earlyEvents.has(event));
    // A list that cannot be read says nothing about which events are late once some are early.
    if (late.length > 0 || (call.events.length === 0 && earlyEvents.size === 0)) {
      findings.push({
        code: 'child-event-containment-late',
        file,
        line: call.line,
        parentTag,
        event: late[0] ?? '',
        message:
          `${file}:${call.line}: ${parentTag || 'component'} installs containShadowChildEvents() in ` +
          `${call.methodName}() instead of createRenderRoot(), leaving child events uncontained before first update.`,
      });
    }
  }

  const sourcesToScan = [{ file, source, program }, ...helperSources.map((helper) => ({
    file: helper.file,
    source: helper.source,
    program: parseProgram(helper.file, helper.source),
  }))];

  const seen = new Set();
  for (const unit of sourcesToScan) {
    const unitLines = unit.source.split('\n');
    const unitStoppingMethods = unit.program === program
      ? stoppingMethods
      : new Set([...stoppingMethods, ...collectStoppingMethods(unit.program)]);
    const resolveDynamicTag = collectStaticTagBindings(unit.program);
    const extracted = extractLitTemplateTags(unit.source, unit.file, {
      program: unit.program,
      filter: (name) => name.startsWith('lr-'),
      includeEvents: true,
      resolveDynamicTag,
    });

    for (const entry of extracted.tags) {
      if (parentTag && entry.tag === parentTag.toLowerCase()) continue;
      const childEvents = cemEventsByTag.get(entry.tag);
      if (!childEvents || childEvents.size === 0) continue;

      const optOut = readTagOptOut(unitLines, entry.line);
      if (optOut.all) continue;

      const stoppedOnTag = new Set();
      for (const binding of entry.bindings) {
        if (binding.kind !== 'event') continue;
        const expr = binding.exprIndex >= 0 ? entry.expressions[binding.exprIndex] : null;
        if (eventHandlerStopsPropagation(expr, unitStoppingMethods)) {
          stoppedOnTag.add(binding.name);
        }
      }

      for (const eventName of [...childEvents].sort()) {
        const options = OPTION_GATED_EVENTS.get(`${entry.tag} ${eventName}`);
        if (options && !entry.bindings.some((binding) => options.includes(binding.name.replaceAll('-', '').toLowerCase()))) continue;
        if (parentEventMapEvents.has(eventName)) continue;
        if (rootContained.has(eventName)) continue;
        if (stoppedOnTag.has(eventName)) continue;
        if (optOut.events.has(eventName)) continue;

        const key = `${unit.file}:${entry.line}:${entry.tag}:${eventName}`;
        if (seen.has(key)) continue;
        seen.add(key);

        findings.push({
          code: 'child-event-uncontained',
          file: unit.file,
          line: entry.line,
          parentTag,
          childTag: entry.tag,
          event: eventName,
          message:
            `${unit.file}:${entry.line}: ${parentTag || 'component'} renders <${entry.tag}> which emits ` +
            `\`${eventName}\`, but neither stops propagation, calls containShadowChildEvents(), nor declares it in its EventMap.`,
        });
      }
    }
  }

  return findings;
}
