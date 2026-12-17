import { parseSync } from 'oxc-parser';
import { explicitPartialSource, sameValue } from './public-api-diff-entries.mjs';
import { ANONYMOUS_DEFAULT_SEGMENT, MODULE_NAMESPACE_SEGMENT, nodeText } from './public-api-diff-parser.mjs';
import { functionArrowIndex, matchingIndex, normalizeType, splitTopLevel } from './public-api-diff-types.mjs';

export function typeAtoms(typeText) {
  const normalized = normalizeType(typeText);
  return functionArrowIndex(normalized) >= 0
    ? new Set([normalized])
    : new Set(splitTopLevel(normalized, '|').map(normalizeType));
}

/** A type reference without arguments: `Name`, `ns.Name` or `import('./file.js').Name`. */
const TYPE_REFERENCE_NAME =
  /^(?:import\((?:'[^']*'|"[^"]*")\)\.)?[A-Za-z_$][\w$]*(?:\.[A-Za-z_$][\w$]*)*$/;

/**
 * A generic instantiation (`Name<A, B, …>`) split into its name and top-level type arguments, or
 * `null` when `text` is not one.
 */
function genericTypeParts(text) {
  const normalized = normalizeType(text);
  const open = normalized.indexOf('<');
  // `Base<A> & Other<B>` also ends in `>`; only a list that spans to the end makes one instantiation.
  if (open === -1 || matchingIndex(normalized, open) !== normalized.length - 1) return null;
  const name = normalized.slice(0, open).trim();
  // `Alpha & Other<B>`, `keyof Box<A>` and `() => Set<A>` end in an instantiation but are not one.
  if (!TYPE_REFERENCE_NAME.test(name)) return null;
  const args = splitTopLevel(normalized.slice(open + 1, -1), ',').map(normalizeType);
  return { name, args };
}

const FRAMEWORK_ELEMENT_HELPERS = new Set([
  'LyraReactElementProps',
  'LyraSvelteElementProps',
  'LyraVueCustomElement',
]);

/**
 * The generated framework declarations represent a component with no events as the paired
 * arguments `{}, never`. Its first event changes both arguments to `EventMap, 'lr-event'`.
 * Inside the helpers that pair is consumed together to create optional listener props/emits, so
 * the transition is additive even though `{}` -> `EventMap` is not a generally safe generic
 * widening. Keep this exception bound to the three generated helpers and to the complete pair.
 */
function frameworkEventIntroduction(before, after) {
  if (
    before.name !== after.name ||
    !FRAMEWORK_ELEMENT_HELPERS.has(before.name) ||
    before.args.length !== 7 ||
    after.args.length !== 7
  ) {
    return false;
  }
  return before.args[3] === '{}'
    && after.args[3] !== '{}'
    && before.args[4] === 'never'
    && after.args[4] !== 'never';
}

function uniqueAliasDefinition(typeTextValue, snapshot) {
  const normalized = normalizeType(typeTextValue);
  if (!/^[A-Za-z_$][\w$]*(?:\.[A-Za-z_$][\w$]*)*$/.test(normalized)) return undefined;
  const definitions = snapshot?.typeAliases?.[normalized];
  return Array.isArray(definitions) && definitions.length === 1
    ? definitions[0]
    : undefined;
}

function resolveUniqueAliases(typeTextValue, snapshot, seen = new Set()) {
  let value = normalizeType(typeTextValue);
  while (!seen.has(value)) {
    const definition = uniqueAliasDefinition(value, snapshot);
    if (definition === undefined) break;
    seen.add(value);
    value = normalizeType(definition);
  }
  return value;
}

// Inline `import("file").Name` spellings of declarations a comparison proved relocated, mapped
// from the baseline spelling to the current one. Reset by every diffPublicApi() call.
let relocatedImportSpellings = new Map();

/** Rewrite every non-generic, uniquely defined alias, `typeof CONSTANT` and
 * `Interface['member']` reference in a normalized type text to its definition, repeating until
 * nothing changes. Property keys, parameter names, qualified members and string literals are left
 * alone, as is any name the text itself binds as a type parameter. The result is only used to
 * prove two spellings equivalent; it never replaces a recorded contract value. */
function expandTypeReferences(typeTextValue, snapshot) {
  const aliases = snapshot?.typeAliases ?? {};
  const constants = snapshot?.constantTypes ?? {};
  const interfaces = snapshot?.interfaceMembers ?? {};
  const identifier = /[A-Za-z_$][\w$]*/y;
  const expandOnce = (text) => {
    let output = '';
    let changed = false;
    let index = 0;
    while (index < text.length) {
      const character = text[index];
      if (character === "'" || character === '"' || character === '`') {
        let end = index + 1;
        while (end < text.length && text[end] !== character) end += text[end] === '\\' ? 2 : 1;
        const body = text.slice(index + 1, end);
        output += character !== '`' && !/['\\]/.test(body) ? `'${body}'` : text.slice(index, end + 1);
        index = end + 1;
        continue;
      }
      if (!/[A-Za-z_$]/.test(character) || /[\w$.]/.test(text[index - 1] ?? '')) {
        output += character;
        index += 1;
        continue;
      }
      identifier.lastIndex = index;
      const name = identifier.exec(text)[0];
      let end = index + name.length;
      const rest = text.slice(end);
      if (name === 'typeof') {
        identifier.lastIndex = end + (/^\s*/.exec(rest)[0].length);
        const target = identifier.exec(text)?.[0];
        const after = identifier.lastIndex;
        if (target && !/^\s*[.<[]/.test(text.slice(after)) && constants[target] !== undefined) {
          output += `(${constants[target]})`;
          index = after;
          changed = true;
          continue;
        }
        output += name;
        index = end;
        continue;
      }
      // A name the text binds itself (`infer X`, `X extends ...`, `<X>(...)`) is a type parameter.
      const escaped = name.replace(/[\\^$.*+?()[\]{}|]/g, '\\$&');
      const bound = new RegExp(`\\binfer\\s+${escaped}\\b|\\b${escaped}\\s+extends\\b|<[^<>]*\\b${escaped}\\b[^<>]*>\\s*\\(`).test(text);
      if (/^\s*\??:/.test(rest) || /^\s*[(<]/.test(rest) || bound || name.length < 2) {
        output += name;
        index = end;
        continue;
      }
      const member = /^\[\s*'([^'\\]*)'\s*\]/.exec(rest) ?? /^\[\s*"([^"\\]*)"\s*\]/.exec(rest);
      const memberType = member && (interfaces[name] && Object.hasOwn(interfaces[name], member[1])
        ? interfaces[name][member[1]]
        : aliasMemberType(aliases[name], member[1])) || undefined;
      if (memberType !== undefined) {
        output += `(${memberType})`;
        end += member[0].length;
        changed = true;
      } else if (Array.isArray(aliases[name]) && aliases[name].length === 1) {
        output += `(${aliases[name][0]})`;
        changed = true;
      } else output += name;
      index = end;
    }
    return { output, changed };
  };
  // `(readonly['a','b'])[number]` is the element union a `typeof TUPLE[number]` alias names.
  const tupleElements = (text) => text.replace(
    /\(\s*(?:\(\s*)?(?:readonly\s*)?\[\s*('[^'\\]*'(?:\s*,\s*'[^'\\]*')*)\s*,?\s*\](?:\s*\))?\s*\)\s*\[number\]/g,
    (_, elements) => `(${elements.split(',').map((element) => element.trim()).filter(Boolean).join('|')})`,
  );
  let value = normalizeType(typeTextValue);
  for (let pass = 0; pass < 12; pass += 1) {
    const { output, changed } = expandOnce(value);
    const next = normalizeType(tupleElements(output));
    if (!changed && next === value) break;
    value = next;
  }
  // Nested unions only flatten once their parentheses are gone; settle the normal form.
  for (let pass = 0; pass < 4; pass += 1) {
    // Only a grouping parenthesis may go: never a call/parameter list, an array or indexed
    // operand, or one that keeps a union/intersection/function boundary inside a larger type.
    const next = normalizeType(value.replace(/\(([^()]*)\)/g, (match, inner, offset) => {
      const before = value.slice(0, offset);
      const after = value.slice(offset + match.length);
      if (/[\w$\]>)]\s*$/.test(before) || /^\s*(?:=>|\[)/.test(after) || inner.includes(':')) return match;
      const operators = /[|&]/.test(inner);
      const bounded = (/(?:^|[<,|(])\s*$/.test(before) || before.trim() === '')
        && (/^\s*(?:$|[>,|)])/.test(after));
      return !operators || bounded ? inner : match;
    }));
    if (next === value) break;
    value = next;
  }
  return value;
}

/** `Alias['key']` for an alias of object literals (optionally `Readonly<...>`, optionally a
 * union of them) that each declare `key`: the union of those member types. */
function aliasMemberType(definitions, key) {
  if (!Array.isArray(definitions) || definitions.length !== 1) return undefined;
  const types = [];
  for (let atom of typeAtoms(definitions[0])) {
    const readonly = genericTypeParts(atom);
    if (readonly?.name === 'Readonly' && readonly.args.length === 1) atom = readonly.args[0];
    const members = objectTypeMembers(atom);
    if (!members) return undefined;
    const entry = [...members].find(([name]) => name.replace(/^readonly\s+/, '') === key)?.[1];
    if (!entry) return undefined;
    types.push(entry.optional ? `${entry.type}|undefined` : entry.type);
  }
  return types.length > 0 ? normalizeType(types.map((type) => `(${type})`).join('|')) : undefined;
}

/** Apply proven relocations to a baseline type text's inline import spellings. */
function translateRelocatedSpellings(typeTextValue) {
  let value = String(typeTextValue);
  for (const [before, after] of relocatedImportSpellings) value = value.split(before).join(after);
  return value;
}

/** Whether two spellings denote the same type once aliases, constants and relocations resolve. */
function isEquivalentType(before, after, baseline, current) {
  if (typeof before !== 'string' || typeof after !== 'string') return false;
  return expandTypeReferences(translateRelocatedSpellings(before), baseline)
    === expandTypeReferences(after, current);
}

/** Intersections whose members pair up one-to-one, each identical or an object that only gained
 * optional members, e.g. `Detail & {a?: X}` -> `Detail & {a?: X; b?: Y}`. */
function isIntersectionWidening(before, after) {
  const oldMembers = splitTopLevel(normalizeType(before), '&').map(normalizeType);
  const newMembers = splitTopLevel(normalizeType(after), '&').map(normalizeType);
  if (oldMembers.length < 2 || oldMembers.length !== newMembers.length) return false;
  const unclaimed = [...newMembers];
  let widened = false;
  for (const member of oldMembers) {
    let index = unclaimed.indexOf(member);
    if (index < 0) {
      index = unclaimed.findIndex((candidate) => isObjectTypeWidening(member, candidate));
      if (index < 0) return false;
      widened = true;
    }
    unclaimed.splice(index, 1);
  }
  return widened;
}

/**
 * Whether `after` only widens `before`.
 *
 * Two shapes count. A plain union gaining members is the original rule. The second is a generic
 * instantiation whose NAME and arity are unchanged and whose type arguments are each either
 * identical or themselves a widening -- which is the shape every additive component property
 * produces in the generated framework declarations. `LyraFlagReactProps` is
 * `LyraReactElementProps<…, '{}'|'fidelity'|'label'|…, …>`, so adding one optional property widens
 * a union nested inside a type argument; the top-level text has no `|` at all, so the union rule
 * alone sees a single changed atom and classifies a purely additive property as `major`. Without
 * this, every additive property in the library would demand a major release.
 *
 * Caveat worth stating: this assumes the widened argument sits in a covariant position, which is
 * true for the props-name unions this exists for but is not provable in general. It is the same
 * assumption the plain-union rule above already makes.
 */
/**
 * Members of an object-literal type (`{ 'a'?: X; b: Y }`) as a name -> member map, or `null` when
 * `text` is not a single object literal. Keyed by property name so a member whose type changed
 * reads as a change rather than one removal plus one addition.
 */
function objectTypeMembers(text) {
  const normalized = normalizeType(text);
  if (!normalized.startsWith('{') || !normalized.endsWith('}')) return null;
  const body = normalized.slice(1, -1).trim();
  if (body.length === 0) return new Map();
  const members = new Map();
  for (const raw of splitTopLevel(body, [';', ','])) {
    const member = raw.trim();
    if (member.length === 0) continue;
    const separator = member.indexOf(':');
    if (separator === -1) return null;
    const rawName = member.slice(0, separator).trim();
    if (rawName.length === 0) return null;
    members.set(rawName.replace(/\?$/, ''), {
      optional: rawName.endsWith('?'),
      type: normalizeType(member.slice(separator + 1)),
    });
  }
  return members;
}

/**
 * Whether an object-literal type only GAINED optional members, every pre-existing member keeping
 * its name, optionality and type.
 *
 * This is the `AttributeAliases` argument of the generated framework props: adding one attribute
 * rewrites that whole object's text. A gained REQUIRED member stays major -- that breaks anyone
 * implementing the interface -- as does any change to an existing member.
 */
function isObjectTypeWidening(before, after) {
  const oldMembers = objectTypeMembers(before);
  const newMembers = objectTypeMembers(after);
  if (!oldMembers || !newMembers) return false;
  if (newMembers.size <= oldMembers.size) return false;
  for (const [name, member] of oldMembers) {
    const next = newMembers.get(name);
    if (!next || next.optional !== member.optional || next.type !== member.type) return false;
  }
  for (const [name, member] of newMembers) {
    if (!oldMembers.has(name) && !member.optional) return false;
  }
  return true;
}

/** Prove additive literal members in readonly arrays, including unchanged-shape Readonly objects
 * containing them. Other leaves, mutable containers and arbitrary generic wrappers are opaque. */
function isReadonlyLiteralCollectionWidening(before, after, baseline, current) {
  const parseType = (text) => {
    const normalized = normalizeType(text);
    if (!/^(?:readonly\b|Readonly<)/.test(normalized)) return undefined;
    const source = `type Collection = ${normalized};`;
    const parsed = parseSync('readonly-collection.d.ts', source, { lang: 'ts', sourceType: 'module' });
    const declaration = parsed.program.body[0];
    if (parsed.errors.length > 0 || parsed.program.body.length !== 1
      || declaration?.type !== 'TSTypeAliasDeclaration') return undefined;
    return { source, node: declaration.typeAnnotation };
  };
  const oldType = parseType(before);
  const nextType = parseType(after);
  if (!oldType || !nextType) return false;
  const unwrap = (node) => {
    while (node?.type === 'TSTypeAnnotation' || node?.type === 'TSParenthesizedType') {
      node = node.typeAnnotation;
    }
    return node;
  };
  const literalElements = (node) => {
    if (node?.type !== 'TSTypeOperator' || node.operator !== 'readonly') return undefined;
    const array = unwrap(node.typeAnnotation);
    if (array?.type !== 'TSArrayType') return undefined;
    const literals = new Set();
    const collect = (element) => {
      element = unwrap(element);
      if (element?.type === 'TSUnionType') return element.types.every(collect);
      if (element?.type !== 'TSLiteralType' || typeof element.literal?.value !== 'string') return false;
      literals.add(element.literal.value);
      return true;
    };
    return collect(array.elementType) && literals.size > 0 ? literals : undefined;
  };
  const readonlyMembers = (node) => {
    if (baseline?.shadowedReadonly || current?.shadowedReadonly) return undefined;
    if (node?.type !== 'TSTypeReference' || node.typeName?.type !== 'Identifier'
      || node.typeName.name !== 'Readonly' || node.typeArguments?.params?.length !== 1) return undefined;
    const object = unwrap(node.typeArguments.params[0]);
    if (object?.type !== 'TSTypeLiteral') return undefined;
    const members = new Map();
    for (const member of object.members) {
      if (member.type !== 'TSPropertySignature' || member.computed || !member.typeAnnotation) return undefined;
      const key = member.key?.type === 'Identifier' ? member.key.name
        : member.key?.type === 'Literal' && typeof member.key.value === 'string' ? member.key.value
          : undefined;
      if (key === undefined || members.has(key)) return undefined;
      members.set(key, member);
    }
    return members;
  };
  const widen = (oldNode, nextNode) => {
    oldNode = unwrap(oldNode);
    nextNode = unwrap(nextNode);
    const oldElements = literalElements(oldNode);
    const nextElements = literalElements(nextNode);
    if (oldElements || nextElements) {
      return Boolean(oldElements && nextElements && nextElements.size > oldElements.size
        && [...oldElements].every((literal) => nextElements.has(literal)));
    }
    const oldMembers = readonlyMembers(oldNode);
    const nextMembers = readonlyMembers(nextNode);
    if (!oldMembers || !nextMembers || oldMembers.size !== nextMembers.size) return false;
    let widened = false;
    for (const [name, member] of oldMembers) {
      const next = nextMembers.get(name);
      if (!next || Boolean(member.optional) !== Boolean(next.optional)
        || Boolean(member.readonly) !== Boolean(next.readonly)) return false;
      const oldAnnotation = unwrap(member.typeAnnotation);
      const nextAnnotation = unwrap(next.typeAnnotation);
      if (normalizeType(nodeText(oldType, oldAnnotation)) === normalizeType(nodeText(nextType, nextAnnotation))) continue;
      if (!widen(oldAnnotation, nextAnnotation)) return false;
      widened = true;
    }
    return widened;
  };
  return widen(oldType.node, nextType.node);
}

/** Both versions of a callback accept the original calls and implementations when its only
 * change is to append optional arguments. Reject rest, generic and destructured signatures. */
function addsOptionalCallbackParameters(before, after) {
  function callback(text) {
    if (typeof text !== 'string' || !text.startsWith('(') || !text.includes('=>')) return undefined;
    const source = `type Callback = ${text};`;
    const parsed = parseSync('callback.d.ts', source, { lang: 'ts', sourceType: 'module' });
    const node = parsed.program.body[0]?.typeAnnotation;
    if (parsed.errors.length || parsed.program.body.length !== 1 || node?.type !== 'TSFunctionType'
      || node.typeParameters || !node.params.every((parameter) => parameter.type === 'Identifier')) return undefined;
    const signature = (node) => source.slice(node.start, node.end);
    return { result: signature(node.returnType), parameters: node.params.map((parameter) => ({
      text: signature(parameter), optional: Boolean(parameter.optional),
    })) };
  }
  const old = callback(before);
  const next = old && callback(after);
  return Boolean(next && old.result === next.result && next.parameters.length > old.parameters.length
    && old.parameters.every((parameter, index) => parameter.text === next.parameters[index].text)
    && next.parameters.slice(old.parameters.length).every((parameter) => parameter.optional));
}

function isTypeWidening(before, after, baseline, current, allowReadonlyCollections = true) {
  const resolvedBefore = resolveUniqueAliases(before, baseline);
  const resolvedAfter = resolveUniqueAliases(after, current);
  if (resolvedBefore !== normalizeType(before) || resolvedAfter !== normalizeType(after)) {
    return isTypeWidening(resolvedBefore, resolvedAfter, baseline, current, allowReadonlyCollections);
  }
  if (addsOptionalCallbackParameters(before, after)) return true;
  if (allowReadonlyCollections && isReadonlyLiteralCollectionWidening(before, after, baseline, current)) return true;
  if (isObjectTypeWidening(before, after) || isIntersectionWidening(before, after)) return true;
  const oldAtoms = typeAtoms(before);
  const newAtoms = typeAtoms(after);
  if (oldAtoms.size < newAtoms.size && [...oldAtoms].every((atom) => newAtoms.has(atom))) {
    return true;
  }

  // A union can widen on two axes at once: it gains atoms AND one of its existing atoms is itself
  // widened. The generated framework prop types do exactly this -- each is
  // `{'attr-name'?: T; ...} | 'propName' | ...`, so adding ONE component property appends an
  // optional key to the union's object member and appends a literal beside it, in the same edit.
  // The verbatim-superset check above only sees the second axis, so the mutated object atom reads
  // as a removal and the whole type reports as breaking. That single gap produced 39 `:type` plus
  // 39 `:contract` false majors in the 10.0.1 -> 11.0.0 diff.
  //
  // Pair the leftovers up instead: every old atom that did not survive verbatim must be widened by
  // some new atom that is itself unaccounted for, and each new atom may only settle one old atom.
  // An old atom with no widened counterpart -- a genuine removal -- still fails, as does an atom
  // that narrowed.
  // Only when at least one side actually decomposed into multiple atoms. A non-union decomposes to
  // a single atom that IS the input, so pairing it against the other side's single atom would
  // re-enter this branch with the same two strings forever -- a real stack overflow, caught by the
  // existing suite. `typeAtoms()` splits on top-level `|`, so an atom never contains one itself and
  // the recursion below always terminates one level down.
  const decomposedIntoUnion = oldAtoms.size > 1 || newAtoms.size > 1;
  if (decomposedIntoUnion && oldAtoms.size <= newAtoms.size) {
    const dropped = [...oldAtoms].filter((atom) => !newAtoms.has(atom));
    const added = [...newAtoms].filter((atom) => !oldAtoms.has(atom));
    if (dropped.length > 0 && dropped.length <= added.length) {
      const unclaimed = new Set(added);
      const everyDroppedAtomWidened = dropped.every((oldAtom) => {
        for (const candidate of unclaimed) {
          if (isTypeWidening(oldAtom, candidate, baseline, current, false)) {
            unclaimed.delete(candidate);
            return true;
          }
        }
        return false;
      });
      if (everyDroppedAtomWidened) return true;
    }
  }

  const beforeGeneric = genericTypeParts(before);
  const afterGeneric = genericTypeParts(after);
  if (
    !beforeGeneric ||
    !afterGeneric ||
    beforeGeneric.name !== afterGeneric.name ||
    beforeGeneric.args.length !== afterGeneric.args.length
  ) {
    return false;
  }
  const firstFrameworkEvent = frameworkEventIntroduction(beforeGeneric, afterGeneric);
  let widened = false;
  for (const [index, beforeArg] of beforeGeneric.args.entries()) {
    const afterArg = afterGeneric.args[index];
    if (beforeArg === afterArg) continue;
    if (firstFrameworkEvent && (index === 3 || index === 4)) {
      widened = true;
      continue;
    }
    if (!isTypeWidening(beforeArg, afterArg, baseline, current, false)) return false;
    widened = true;
  }
  return widened;
}

// Restrict this proof to input records and their union/intersection branches. Callback
// results, generic arguments, required fields and optional-never discriminants stay opaque.
function isExplicitUndefinedInputWidening(before, after) {
  if (!before.includes('{') || !before.includes('?') || !after.includes('undefined')) return false;
  const parse = (text) => {
    const source = `type Input = ${text};`;
    const result = parseSync('input.d.ts', source, { lang: 'ts', sourceType: 'module' });
    if (result.errors.length || result.program.body.length !== 1) return {};
    return { source, node: result.program.body[0].typeAnnotation };
  };
  const old = parse(before);
  const next = parse(after);
  if (!old.node || !next.node) return false;
  const unwrap = (node) => node.type === 'TSParenthesizedType' ? unwrap(node.typeAnnotation) : node;
  const matches = (left, right, optional = false) => {
    left = unwrap(left);
    right = unwrap(right);
    if (nodeText(old, left) === nodeText(next, right)) return true;
    if (optional && right.type === 'TSUnionType' && right.types.some((t) => t.type === 'TSUndefinedKeyword')) {
      const original = left.type === 'TSUnionType' ? left.types : [left];
      if (!original.some((t) => t.type === 'TSNeverKeyword' || t.type === 'TSUndefinedKeyword')) {
        const remaining = right.types.filter((t) => t.type !== 'TSUndefinedKeyword');
        if (matchAlternatives(original, remaining)) return true;
      }
    }
    if (left.type !== right.type) return false;
    if (left.type === 'TSIntersectionType' || left.type === 'TSUnionType') {
      return matchAlternatives(left.types, right.types);
    }
    if (left.type !== 'TSTypeLiteral' || left.members.length !== right.members.length) return false;
    // The normalizer sorts object keys. Require the same key, modifiers and optionality.
    return left.members.every((a, index) => {
      const b = right.members[index];
      if (nodeText(old, a) === nodeText(next, b)) return true;
      if (a.type !== 'TSPropertySignature' || b.type !== a.type || a.computed || b.computed
        || !a.typeAnnotation || !b.typeAnnotation
        || old.source.slice(a.start, a.typeAnnotation.start) !== next.source.slice(b.start, b.typeAnnotation.start)) return false;
      return matches(a.typeAnnotation.typeAnnotation, b.typeAnnotation.typeAnnotation, a.optional);
    });
  };
  const matchAlternatives = (left, right) => {
    if (left.length !== right.length) return false;
    const remaining = [...right];
    return left.every((member) => {
      const index = remaining.findIndex((other) => matches(member, other));
      if (index < 0) return false;
      remaining.splice(index, 1);
      return true;
    });
  };
  return matches(old.node, next.node);
}

function isExplicitPartialInput(before, after, baseline, current) {
  if (baseline?.shadowedPartial || !before.includes('Partial<')) return false;
  const generic = genericTypeParts(after);
  const target = generic?.args.length === 1 && typeof current?.explicitPartialInputs?.[generic.name] === 'string'
    ? generic.args[0] : explicitPartialSource(after);
  if (!target) return false;
  const sources = typeAtoms(before);
  const partial = `Partial<${target}>`;
  return sources.has(partial) && [...sources].every((type) => type === partial
    || (!baseline?.shadowedReadonly && type === `Readonly<${target}>`));
}

function retainsNamedAlias(before, after, baseline, current) {
  const original = uniqueAliasDefinition(before, baseline);
  return original !== undefined && original === uniqueAliasDefinition(before, current)
    && typeAtoms(resolveUniqueAliases(after, current)).has(before);
}

function retainsInputAlternatives(before, after, baseline, current) {
  const next = [...typeAtoms(after)];
  return [...typeAtoms(before)].every((atom) => next.includes(atom)
    || next.some((candidate) => retainsNamedAlias(atom, candidate, baseline, current)));
}

function retainsReadonlyInputElement(before, after, baseline, current) {
  const namedElement = /^readonly ([A-Za-z_$][\w$]*)\[\]$/;
  const old = namedElement.exec(before);
  const next = namedElement.exec(after);
  return Boolean(old && next && retainsNamedAlias(old[1], next[1], baseline, current));
}

/** Input unions and optional object members preserve existing arguments without assuming
 * covariance of an arbitrary generic or callback type.
 */
function isInputTypeWidening(before, after, baseline, current) {
  const old = resolveUniqueAliases(before, baseline);
  const next = resolveUniqueAliases(after, current);
  if (old === next || isObjectTypeWidening(old, next) || isExplicitUndefinedInputWidening(old, next)
    || retainsReadonlyInputElement(before, after, baseline, current)
    || isExplicitPartialInput(old, next, baseline, current)
    || isEquivalentType(before, after, baseline, current)) return true;
  const oldAtoms = typeAtoms(old);
  const newAtoms = typeAtoms(next);
  return newAtoms.size > oldAtoms.size && [...oldAtoms].every((atom) => newAtoms.has(atom));
}

/** Compare parameters positionally, retaining defaults and required/rest semantics. */
export function isParameterWidening(before, after, baseline, current) {
  if (!Array.isArray(before) || !Array.isArray(after) || after.length < before.length) return false;
  const parameter = (value) => {
    if (typeof value === 'string') {
      const match = /^(value|rest):([^:]+):(optional|required):(.*)$/s.exec(value);
      return match ? { rest: match[1] === 'rest', optional: match[3] === 'optional', type: match[4], default: null } : null;
    }
    if (!value || typeof value.type !== 'string' || typeof value.optional !== 'boolean') return null;
    return { rest: Boolean(value.rest), optional: value.optional, type: value.type, default: value.default };
  };
  for (const [index, raw] of before.entries()) {
    const old = parameter(raw);
    const next = parameter(after[index]);
    if (!old || !next || old.rest !== next.rest || (old.optional && !next.optional)
      || !sameValue(old.default, next.default)
      || !isInputTypeWidening(old.type, next.type, baseline, current)) return false;
  }
  return after.slice(before.length).every((raw) => {
    const next = parameter(raw);
    return next?.optional === true && !next.rest;
  });
}

export function propertyAccessBump(before, after, baseline, current) {
  const valid = (access) => access && typeof access === 'object' && !Array.isArray(access)
    && Object.keys(access).sort().join(',') === 'read,write'
    && [access.read, access.write].every((type) => type === null || typeof type === 'string');
  if (!valid(before) || !valid(after)) return 'major';
  if (before.read !== after.read && before.read !== null) return 'major';
  if (before.write !== after.write && before.write !== null
    && (after.write === null || !isInputTypeWidening(before.write, after.write, baseline, current))) return 'major';
  return 'minor';
}

/**
 * LyraElementProperties takes its default inputs from the component's indexed read types.
 * A new write override replaces that input inside Partial, so it remains optional and must
 * accept every original value. Prove this against the published registration's class.
 */
export function isFrameworkWriteOverrideWidening(id, before, after, baseline, current) {
  const match = /^:property:(lr-[a-z0-9-]+):property:properties:type$/.exec(id);
  if (!match) return false;
  const old = genericTypeParts(before);
  const next = genericTypeParts(after);
  if (old?.name !== 'LyraElementProperties' || next?.name !== old.name
    || old.args.length !== 3 || next.args.length !== 3 || old.args[0] !== next.args[0]) return false;
  const [component, oldKeys, oldOverrides] = old.args;
  const [, nextKeys, nextOverrides] = next.args;
  const oldNames = typeAtoms(oldKeys);
  const nextNames = typeAtoms(nextKeys);
  if (![...oldNames].every((key) => nextNames.has(key))) return false;
  const previous = objectTypeMembers(oldOverrides);
  const overrides = objectTypeMembers(nextOverrides);
  if (!previous || !overrides || overrides.size <= previous.size) return false;
  const route = `subpath-export:./components/${match[1]}.js:${component}:contract`;
  const componentContract = baseline.contracts?.[baseline.entries[route]?.value];
  if (!componentContract) return false;
  for (const [name, member] of previous) {
    if (!sameValue(member, overrides.get(name))) return false;
  }
  for (const [name, member] of overrides) {
    if (previous.has(name)) continue;
    if (!oldNames.has(`'${name}'`)) return false;
    if (componentContract[`:property:${name}:optional`]?.value !== false) return false;
    const field = componentContract[`:property:${name}:type`];
    const readType = field?.semantic === 'property-access' ? field.value.read : field?.value;
    if (typeof readType !== 'string' || (readType !== member.type
      && !isInputTypeWidening(readType, member.type, baseline, current))) return false;
  }
  return true;
}

/**
 * Whether a heritage clause list only SPECIALIZED a defaulted generic, e.g.
 * `LyraElement` -> `LyraElement<LyraSequenceStripEventMap>`.
 *
 * `LyraElement` is declared `class LyraElement<Events = LyraEventMap>`, so naming the argument is
 * how a component gains a typed event map -- the shape every event-emitting component in the
 * library already has. Comparing the clause as an opaque string reports that as a base-class
 * change, which it is not.
 *
 * A different base name, a different list length, or arguments CHANGING rather than being added
 * all stay `major`: those really can break a subclass or a structural assignment.
 */
export function isHeritageSpecialization(before, after) {
  if (!Array.isArray(before) || !Array.isArray(after)) return false;
  if (before.length !== after.length || before.length === 0) return false;
  let specialized = false;
  for (const [index, beforeClause] of before.entries()) {
    const afterClause = after[index];
    if (beforeClause === afterClause) continue;
    const beforeGeneric = genericTypeParts(beforeClause);
    const afterGeneric = genericTypeParts(afterClause);
    // Only "no arguments" -> "arguments" counts; anything else is a real heritage change.
    if (beforeGeneric || !afterGeneric) return false;
    if (normalizeType(beforeClause) !== afterGeneric.name) return false;
    specialized = true;
  }
  return specialized;
}

/** Interface heritage that keeps every clause, adds clauses, or adjusts a `Pick`/`Omit` clause
 * only in ways that cannot lose a member: a `Pick` may name more keys, and an `Omit` may name
 * more keys only when the extending declaration declares each of them itself. */
export function isHeritageWidening(before, after, ownProperty) {
  if (!Array.isArray(before) || !Array.isArray(after) || after.length < before.length) return false;
  const keyed = (clause) => {
    const generic = genericTypeParts(clause);
    if (!generic || !['Omit', 'Pick'].includes(generic.name) || generic.args.length !== 2) return undefined;
    const keys = [...typeAtoms(generic.args[1])];
    if (!keys.every((key) => /^'[^'\\]*'$/.test(key))) return undefined;
    return { name: generic.name, base: generic.args[0], keys: new Set(keys.map((key) => key.slice(1, -1))) };
  };
  const unclaimed = after.map(normalizeType);
  let changed = after.length > before.length;
  for (const clause of before.map(normalizeType)) {
    let index = unclaimed.indexOf(clause);
    if (index < 0) {
      const old = keyed(clause);
      index = old ? unclaimed.findIndex((candidate) => {
        const next = keyed(candidate);
        if (!next || next.name !== old.name || next.base !== old.base
          || ![...old.keys].every((key) => next.keys.has(key))) return false;
        return old.name === 'Pick'
          || [...next.keys].every((key) => old.keys.has(key) || ownProperty(key));
      }) : -1;
      if (index < 0) return false;
      changed = true;
    }
    unclaimed.splice(index, 1);
  }
  return changed;
}

/** Inline `import("file").Name` spellings of every relocated declaration. */
export function resetRelocationSpellings(forward) {
  const spellings = new Map();
  const spelling = (identity) => {
    const separator = identity.indexOf('#');
    let pathParts;
    try {
      pathParts = JSON.parse(identity.slice(separator + 1));
    } catch {
      return undefined;
    }
    if (!Array.isArray(pathParts) || pathParts.some((part) => typeof part !== 'string'
      || part.includes(MODULE_NAMESPACE_SEGMENT) || part.includes(ANONYMOUS_DEFAULT_SEGMENT))) return undefined;
    return `import(${JSON.stringify(identity.slice(0, separator))}).${pathParts.join('.')}`;
  };
  for (const [before, after] of forward) {
    const from = spelling(before);
    const to = spelling(after);
    if (from && to && from !== to) spellings.set(from, to);
  }
  relocatedImportSpellings = spellings;
}

export function typeChangeBump(id, before, after, baseline, current) {
  // Apply the same optional-field rule to a record nested in a declared property,
  // including intersections with a named base. Accessors and callable results have
  // distinct contracts and remain subject to their own checks.
  if (/:property:[^:]+:type$/.test(id) && (isExplicitUndefinedInputWidening(before, after)
    || retainsInputAlternatives(before, after, baseline, current))) return 'minor';
  if (isTypeWidening(before, after, baseline, current)) return 'minor';
  // A spelling change (an extracted alias, `typeof` constant, interface member lookup or a
  // relocated inline import) that resolves to the same structure is no change at all; one that
  // resolves to a widening is the widening.
  if (isEquivalentType(before, after, baseline, current)) return 'none';
  if (isTypeWidening(expandTypeReferences(translateRelocatedSpellings(before), baseline),
    expandTypeReferences(after, current), baseline, current)) return 'minor';
  return 'major';
}
