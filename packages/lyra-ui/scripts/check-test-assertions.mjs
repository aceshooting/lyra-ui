import { isMainModule } from './is-main-module.mjs';

// Chai preserves actual/expected values for its failure report. When either value is a live DOM
// object, Web Test Runner's cross-process structured clone can fail or hang the whole test file.
// Resolve real TypeScript types when possible and conservatively recognize DOM-producing syntax
// when TypeScript 7 reports a selector expression as `any`/`unknown`/error. Tests must compare a
// boolean or stable primitive projection instead of handing Chai a live node.
import { walk } from './lib/fs-walk.mjs';
import path from 'node:path';
import process from 'node:process';
import { fileURLToPath } from 'node:url';

import { API, SymbolFlags, TypeFlags } from 'typescript/sync';
import {
  isAsExpression,
  isAwaitExpression,
  isBinaryExpression,
  isCallExpression,
  isConditionalExpression,
  isElementAccessExpression,
  isForOfStatement,
  isIdentifier,
  isNonNullExpression,
  isNullLiteral,
  isBigIntLiteral,
  isFalseLiteral,
  isNoSubstitutionTemplateLiteral,
  isNumericLiteral,
  isParenthesizedExpression,
  isPropertyAccessExpression,
  isRegularExpressionLiteral,
  isStringLiteral,
  isTemplateExpression,
  isTrueLiteral,
  isSatisfiesExpression,
  isTypeAssertion,
  isVariableDeclaration,
  isVariableDeclarationList,
  isVoidExpression,
} from 'typescript/ast/is';

const packageDir = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const configFile = path.join(packageDir, 'tsconfig.test-policy.json');
const DOM_NODE_METHODS = new Set([
  'cloneNode',
  'closest',
  'createElement',
  'createElementNS',
  'elementFromPoint',
  'getElementById',
  'getRootNode',
  'querySelector',
]);
const DOM_COLLECTION_METHODS = new Set([
  'querySelectorAll',
  'assignedElements',
  'assignedNodes',
  'composedPath',
  'elementsFromPoint',
  'getElementsByClassName',
  'getElementsByName',
  'getElementsByTagName',
  'getElementsByTagNameNS',
]);
const DOM_NODE_PROPERTIES = new Set([
  'activeElement',
  'assignedSlot',
  'body',
  'documentElement',
  'firstChild',
  'firstElementChild',
  'head',
  'host',
  'lastChild',
  'lastElementChild',
  'nextElementSibling',
  'nextSibling',
  'offsetParent',
  'ownerDocument',
  'parentElement',
  'parentNode',
  'previousElementSibling',
  'previousSibling',
  'scrollingElement',
  'shadowRoot',
]);
const DOM_COLLECTION_PROPERTIES = new Set(['childNodes', 'children']);

function findExpectCall(node) {
  if (isCallExpression(node) && isIdentifier(node.expression) && node.expression.text === 'expect') return node;
  if (isCallExpression(node) || isPropertyAccessExpression(node)) return findExpectCall(node.expression);
  return undefined;
}

export function allRelatedTypes(type, seen = new Set()) {
  if (!type || seen.has(type)) return [];
  seen.add(type);
  const related = [type];
  // The unstable TypeScript sync API can expose a tuple reference whose composite/base accessors
  // throw even though the top-level type remains usable. Retain that type and degrade only the
  // broken relationship traversal; ordinary checker-operation failures still fail closed.
  try {
    if (type.isUnionType() || type.isIntersectionType()) {
      related.push(...type.getTypes().flatMap((part) => allRelatedTypes(part, seen)));
    }
  } catch {
    // The top-level type is already retained above.
  }
  try {
    related.push(...(type.getBaseTypes() ?? []).flatMap((base) => allRelatedTypes(base, seen)));
  } catch {
    // The top-level type is already retained above.
  }
  return related;
}

const PRIMITIVE_TYPE_FLAGS =
  TypeFlags.StringLike |
  TypeFlags.NumberLike |
  TypeFlags.BooleanLike |
  TypeFlags.BigIntLike |
  TypeFlags.ESSymbolLike |
  TypeFlags.Null |
  TypeFlags.Undefined |
  TypeFlags.Void |
  TypeFlags.Never;
const INDETERMINATE_TYPE_FLAGS = TypeFlags.Any | TypeFlags.Unknown;
const NULLISH_OR_NEVER_TYPE_FLAGS = TypeFlags.Null | TypeFlags.Undefined | TypeFlags.Never;
const NON_CONCRETE_TYPE_FLAGS = INDETERMINATE_TYPE_FLAGS | NULLISH_OR_NEVER_TYPE_FLAGS;

function isPrimitiveOnlyType(type) {
  const flags = type?.flags;
  if (typeof flags !== 'number' || flags === 0) return false;
  if ((flags & ~PRIMITIVE_TYPE_FLAGS) === 0) return true;
  if (type.isUnionType()) {
    try {
      const parts = type.getTypes();
      return parts.length > 0 && parts.every((part) => !part.isErrorType() && typeof part.flags === 'number' && part.flags !== 0 && (part.flags & ~PRIMITIVE_TYPE_FLAGS) === 0);
    } catch {
      return false;
    }
  }
  return false;
}

function isIndeterminateType(checker, type) {
  if (!type || type.isErrorType()) return true;
  if (typeof type.flags === 'number' && (type.flags & INDETERMINATE_TYPE_FLAGS) !== 0) return true;
  return allRelatedTypes(type).some((candidate) => {
    if (candidate.isErrorType()) return true;
    if (typeof candidate.flags === 'number') {
      return (candidate.flags & INDETERMINATE_TYPE_FLAGS) !== 0;
    }
    const rendered = checker.typeToString(candidate);
    return rendered === 'any' || rendered === 'unknown';
  });
}

function domNodeType(checker, location) {
  const symbol = checker.resolveName('Node', SymbolFlags.Type, location);
  if (!symbol) return undefined;
  const type = checker.getDeclaredTypeOfSymbol(symbol);
  return type.isErrorType() ? undefined : type;
}

function isDomType(checker, node, targetType) {
  try {
    const type = checker.getTypeAtLocation(node);
    // TypeScript 7 represents some otherwise valid custom-element and DOM projections with its
    // intrinsic error type. That is an indeterminate type result, not a failed checker operation;
    // the syntax/initializer classifier below is the required fallback for it.
    if (!type || type.isErrorType()) return { classification: 'indeterminate', isDom: false };
    if (typeof type.flags === 'number' && (type.flags & INDETERMINATE_TYPE_FLAGS) !== 0) {
      return { classification: 'indeterminate', isDom: false };
    }
    if (isPrimitiveOnlyType(type)) return { classification: 'primitive', isDom: false };
    if (isIndeterminateType(checker, type)) return { classification: 'indeterminate', isDom: false };

    const concreteTypes = allRelatedTypes(type).filter((candidate) => {
      if (candidate.isErrorType()) return false;
      if (typeof candidate.flags === 'number') {
        if (candidate.flags === 0 || (candidate.flags & NON_CONCRETE_TYPE_FLAGS) !== 0) return false;
        // Disjoint intersections retain TypeFlags.Intersection while reducing to `never`, which is
        // assignable to every type including `Node`.
        if ((candidate.flags & TypeFlags.Intersection) !== 0 && checker.typeToString(candidate) === 'never') {
          return false;
        }
        return true;
      }
      const rendered = checker.typeToString(candidate);
      return !['any', 'unknown', 'null', 'undefined', 'never'].includes(rendered);
    });
    if (targetType && concreteTypes.some((candidate) => checker.isTypeAssignableTo(candidate, targetType))) {
      return { classification: 'assignable', isDom: true };
    }

    const rendered = checker.typeToString(type);
    const names = concreteTypes.map((candidate) => candidate.getSymbol()?.name).filter(Boolean);
    if (isDomTypeDescription(rendered, names)) return { classification: 'description', isDom: true };
    return { classification: 'primitive', isDom: false };
  } catch {
    return { classification: 'checker-error', isDom: false };
  }
}

export function isDomTypeDescription(rendered, names = []) {
  return (
    names.some((name) =>
      /^(?:Node|Element|HTMLElement|SVGElement|ShadowRoot|Document|DocumentFragment|NodeList|HTML.+Element|SVG.+Element)$/u.test(
        name
      )
    ) ||
    /\b(?:HTMLCollection|NodeList|ShadowRoot|DocumentFragment|HTML[A-Z]\w*Element|SVG[A-Z]\w*Element|HTMLElement|Element|Node)(?:<|\[|\b)/u.test(
      rendered
    )
  );
}

function unwrapExpression(node) {
  let current = node;
  while (
    current &&
    (isAsExpression(current) ||
      isTypeAssertion(current) ||
      isNonNullExpression(current) ||
      isParenthesizedExpression(current) ||
      isSatisfiesExpression(current) ||
      isAwaitExpression(current))
  ) {
    current = current.expression;
  }
  return current;
}

function callName(node) {
  const expression = unwrapExpression(node.expression);
  if (isIdentifier(expression)) return expression.text;
  if (isPropertyAccessExpression(expression)) return expression.name.text;
  return undefined;
}

function initializerOf(checker, node) {
  const unwrapped = unwrapExpression(node);
  if (!isIdentifier(unwrapped)) return undefined;
  const declarationHandle = checker.getSymbolAtLocation(unwrapped)?.valueDeclaration;
  if (!declarationHandle) return undefined;
  const declaration = declarationHandle.resolve();
  return isVariableDeclaration(declaration) ? declaration.initializer : undefined;
}

function syntaxDomKind(checker, node, targetType, seen = new Set()) {
  const current = unwrapExpression(node);
  if (!current || seen.has(current)) return undefined;
  seen.add(current);

  if (isCallExpression(current)) {
    const name = callName(current);
    if (name && DOM_NODE_METHODS.has(name)) return 'node';
    if (name && DOM_COLLECTION_METHODS.has(name)) return 'collection';
    // These testing helpers resolve to a rendered element. They are an important fallback for
    // custom-element types that TypeScript 7 currently reports as `any`/error.
    if (name && ['fixture', 'fixtureSync', 'litFixture', 'litFixtureSync'].includes(name)) return 'node';
    return undefined;
  }
  if (isPropertyAccessExpression(current)) {
    if (DOM_NODE_PROPERTIES.has(current.name.text) || DOM_COLLECTION_PROPERTIES.has(current.name.text)) {
      const receiverType = isDomType(checker, current.expression, targetType);
      if (receiverType.classification === 'checker-error') {
        throw new Error('TypeScript could not classify a DOM property receiver');
      }
      const receiverKind = receiverType.isDom
        ? 'node'
        : receiverType.classification === 'indeterminate'
          ? syntaxDomKind(checker, current.expression, targetType, seen)
          : undefined;
      if (receiverKind === 'node') {
        return DOM_NODE_PROPERTIES.has(current.name.text) ? 'node' : 'collection';
      }
    }
    // Do not recurse through an arbitrary property. `querySelector(...).textContent` and
    // `assignedElements()[0].id` are stable primitive projections even though their receivers
    // are nodes.
    return undefined;
  }
  if (isElementAccessExpression(current)) {
    return syntaxDomKind(checker, current.expression, targetType, seen) === 'collection' ? 'node' : undefined;
  }
  if (isConditionalExpression(current)) {
    const whenTrue = syntaxDomKind(checker, current.whenTrue, targetType, seen);
    const whenFalse = syntaxDomKind(checker, current.whenFalse, targetType, seen);
    if (whenTrue === 'node' || whenFalse === 'node') return 'node';
    if (whenTrue === 'collection' || whenFalse === 'collection') return 'collection';
    return undefined;
  }

  const initializer = initializerOf(checker, current);
  return initializer ? syntaxDomKind(checker, initializer, targetType, seen) : undefined;
}

function isDefinitelyNullish(checker, node, counters) {
  const current = unwrapExpression(node);
  if (isNullLiteral(current) || isVoidExpression(current)) return true;
  if (isIdentifier(current) && current.text === 'undefined') return true;
  if (isPrimitiveLiteral(current)) return false;
  try {
    const type = checker.getTypeAtLocation(current);
    if (!type || type.isErrorType()) return false;
    if (typeof type.flags === 'number' && type.flags !== 0) {
      if ((type.flags & ~NULLISH_OR_NEVER_TYPE_FLAGS) === 0) {
        return (type.flags & (TypeFlags.Null | TypeFlags.Undefined)) !== 0;
      }
      if (!type.isUnionType()) return false;
      const parts = type.getTypes().filter((part) => typeof part.flags !== 'number' || (part.flags & TypeFlags.Never) === 0);
      return parts.length > 0 && parts.every((part) => typeof part.flags === 'number' && part.flags !== 0 && (part.flags & ~NULLISH_OR_NEVER_TYPE_FLAGS) === 0);
    }
    const concrete = allRelatedTypes(type)
      .map((candidate) => checker.typeToString(candidate))
      .filter((rendered) => rendered !== 'never');
    return concrete.length > 0 && concrete.every((rendered) => rendered === 'null' || rendered === 'undefined');
  } catch {
    counters.errorCount += 1;
    return false;
  }
}

function lineOf(sourceFile, node) {
  return sourceFile.getLineAndCharacterOfPosition(node.getStart(sourceFile)).line + 1;
}

function declarationForIdentifier(checker, node) {
  const identifier = unwrapExpression(node);
  if (!isIdentifier(identifier)) return undefined;
  try {
    const declaration = checker.getSymbolAtLocation(identifier)?.valueDeclaration;
    return declaration?.resolve?.() ?? declaration;
  } catch {
    return undefined;
  }
}

function declarationForBinding(checker, declaration) {
  return isIdentifier(declaration.name) ? declarationForIdentifier(checker, declaration.name) : undefined;
}

function propertyChainIncludes(node, propertyName) {
  const current = unwrapExpression(node);
  if (isPropertyAccessExpression(current))
    return current.name.text === propertyName || propertyChainIncludes(current.expression, propertyName);
  if (isElementAccessExpression(current)) return propertyChainIncludes(current.expression, propertyName);
  if (isCallExpression(current)) return propertyChainIncludes(current.expression, propertyName);
  return false;
}

function isCssStyleRuleCast(node, sourceFile) {
  return (isAsExpression(node) || isTypeAssertion(node)) && node.type.getText(sourceFile).includes('CSSStyleRule');
}

function isCssRuleExpression(checker, node, sourceFile, cssRules) {
  if (isCssStyleRuleCast(node, sourceFile)) return true;
  const current = unwrapExpression(node);
  if (cssRules.size > 0) {
    const declaration = declarationForIdentifier(checker, current);
    if (declaration && cssRules.has(declaration)) return true;
  }
  return propertyChainIncludes(current, 'cssRules');
}

function isCssDeclarationExpression(checker, node, sourceFile, cssRules, cssDeclarations) {
  const current = unwrapExpression(node);
  if (cssDeclarations.size > 0) {
    const declaration = declarationForIdentifier(checker, current);
    if (declaration && cssDeclarations.has(declaration)) return true;
  }
  if (isCallExpression(current)) {
    const receiver = unwrapExpression(current.expression);
    return (
      isPropertyAccessExpression(receiver) &&
      ['getPropertyValue', 'item'].includes(receiver.name.text) &&
      isCssDeclarationExpression(checker, receiver.expression, sourceFile, cssRules, cssDeclarations)
    );
  }
  if (!isPropertyAccessExpression(current)) return false;
  if (current.name.text === 'style')
    return isCssRuleExpression(checker, current.expression, sourceFile, cssRules);
  return isCssDeclarationExpression(checker, current.expression, sourceFile, cssRules, cssDeclarations);
}

function isSyntheticElementExpression(checker, node, syntheticElements) {
  const current = unwrapExpression(node);
  if (syntheticElements.size > 0) {
    const declaration = declarationForIdentifier(checker, current);
    if (declaration && syntheticElements.has(declaration)) return declaration;
  }
  if (isCallExpression(current) && ['createElement', 'createElementNS'].includes(callName(current))) return current;
  return undefined;
}

function syntheticStyleOwner(checker, node, syntheticElements, syntheticStyles) {
  const current = unwrapExpression(node);
  if (syntheticStyles.size > 0) {
    const declaration = declarationForIdentifier(checker, current);
    if (declaration && syntheticStyles.has(declaration)) return syntheticStyles.get(declaration);
  }
  if (!isPropertyAccessExpression(current)) return undefined;
  if (current.name.text === 'style')
    return isSyntheticElementExpression(checker, current.expression, syntheticElements);
  return syntheticStyleOwner(checker, current.expression, syntheticElements, syntheticStyles);
}

function isStyleAttributeCall(node) {
  if (!isCallExpression(node) || callName(node) !== 'setAttribute') return false;
  const name = unwrapExpression(node.arguments[0]);
  return Boolean(name && name.getText().replaceAll("'", '').replaceAll('"', '') === 'style');
}

function isTautologicalLengthComparison(node, sourceFile) {
  const comparison = unwrapExpression(node);
  if (!isBinaryExpression(comparison)) return false;
  const operator = comparison.operatorToken.getText(sourceFile);
  const left = unwrapExpression(comparison.left);
  const right = unwrapExpression(comparison.right);
  const isLength = (expression) => isPropertyAccessExpression(expression) && expression.name.text === 'length';
  const isZero = (expression) => expression.getText(sourceFile) === '0';
  return (
    (operator === '>=' && isLength(left) && isZero(right)) ||
    (operator === '<=' && isZero(left) && isLength(right))
  );
}

function createStructuralFileScanner(checker, sourceFile, fileName, findings) {
  const cssRules = new Set();
  const cssDeclarations = new Set();
  const syntheticElements = new Set();
  const syntheticStyles = new Map();
  const copiedDeclarations = new Map();
  const measuredSyntheticElements = new Set();

  const recordBinding = (binding, initializer) => {
    if (!initializer || !isIdentifier(binding.name)) return;
    const isRule = isCssRuleExpression(checker, initializer, sourceFile, cssRules);
    const isDecl = isCssDeclarationExpression(checker, initializer, sourceFile, cssRules, cssDeclarations);
    const synthetic = isSyntheticElementExpression(checker, initializer, syntheticElements);
    const syntheticOwner = syntheticStyleOwner(checker, initializer, syntheticElements, syntheticStyles);
    if (!isRule && !isDecl && !synthetic && !syntheticOwner) return;
    const declaration = declarationForBinding(checker, binding);
    if (!declaration) return;
    if (isRule) cssRules.add(declaration);
    if (isDecl) cssDeclarations.add(declaration);
    if (synthetic) syntheticElements.add(declaration);
    if (syntheticOwner) syntheticStyles.set(declaration, syntheticOwner);
  };

  const recordStyleCopy = (target, value, node) => {
    if (!value || !isCssDeclarationExpression(checker, value, sourceFile, cssRules, cssDeclarations)) return;
    const syntheticOwner = syntheticStyleOwner(checker, target, syntheticElements, syntheticStyles);
    if (syntheticOwner) copiedDeclarations.set(syntheticOwner, node);
  };

  return {
    visit(node) {
      if (isVariableDeclaration(node)) recordBinding(node, node.initializer);

      if (isForOfStatement(node) && isVariableDeclarationList(node.initializer)) {
        for (const declaration of node.initializer.declarations) recordBinding(declaration, node.expression);
      }

      if (isBinaryExpression(node) && node.operatorToken.getText(sourceFile) === '=') {
        const left = unwrapExpression(node.left);
        if (isIdentifier(left)) recordBinding({ name: left }, node.right);
        recordStyleCopy(node.left, node.right, node);
      }

      if (isCallExpression(node)) {
        const expression = unwrapExpression(node.expression);
        if (isPropertyAccessExpression(expression) && expression.name.text === 'setProperty')
          recordStyleCopy(expression.expression, node.arguments[1], node);
        if (isStyleAttributeCall(node)) recordStyleCopy(expression.expression, node.arguments[1], node);
        if (callName(node) === 'getComputedStyle') {
          const synthetic = isSyntheticElementExpression(checker, node.arguments[0], syntheticElements);
          if (synthetic) measuredSyntheticElements.add(synthetic);
        }
        if (isIdentifier(expression) && expression.text === 'expect' && isTautologicalLengthComparison(node.arguments[0], sourceFile)) {
          findings.push({
            fileName,
            line: lineOf(sourceFile, node),
            kind: 'chai-tautological-length',
          });
        }
      }
    },
    finish() {
      for (const [synthetic, node] of copiedDeclarations) {
        if (!measuredSyntheticElements.has(synthetic)) continue;
        findings.push({
          fileName,
          line: lineOf(sourceFile, node),
          kind: 'cssom-proxy-surface',
        });
      }
    },
  };
}

/**
 * Finds two forms of assertion that have passed without exercising the rendered component:
 * non-negative collection-length predicates passed to Chai, and CSSOM declarations copied onto a
 * newly-created probe before `getComputedStyle()` measures it. CSSOM remains valid for selector or
 * media-rule inspection; the latter only becomes a proxy when a declaration is moved from an
 * adopted sheet/CSSStyleRule to a synthetic element instead of reading the component's own surface.
 */
export function collectStructuralAssertionProxies(project, { includeFile = defaultTestFileFilter } = {}) {
  const findings = [];
  const checker = project.checker;

  for (const fileName of project.program.getSourceFileNames()) {
    if (!includeFile(fileName)) continue;
    const sourceFile = project.program.getSourceFile(fileName);
    if (!sourceFile) continue;
    const scanner = createStructuralFileScanner(checker, sourceFile, fileName, findings);
    const visit = (node) => {
      scanner.visit(node);
      node.forEachChild(visit);
    };
    sourceFile.forEachChild(visit);
    scanner.finish();
  }

  return findings;
}

function assertionPolarity(expectCall, assertionNode) {
  let current = assertionNode;
  while (current && current !== expectCall) {
    current = unwrapExpression(current);
    if (isPropertyAccessExpression(current)) {
      if (current.name.text === 'not') return 'negative';
      current = current.expression;
      continue;
    }
    if (isCallExpression(current)) {
      current = current.expression;
      continue;
    }
    break;
  }
  return 'positive';
}

/** A primitive literal can never be a DOM node, so it needs no checker round trip. */
function isPrimitiveLiteral(node) {
  const current = unwrapExpression(node);
  return (
    isStringLiteral(current) ||
    isNumericLiteral(current) ||
    isBigIntLiteral(current) ||
    isRegularExpressionLiteral(current) ||
    isNoSubstitutionTemplateLiteral(current) ||
    isTemplateExpression(current) ||
    isTrueLiteral(current) ||
    isFalseLiteral(current)
  );
}

function checkPayload(checker, node, targetType, counters) {
  if (isPrimitiveLiteral(node)) return { isDom: false, via: 'literal' };
  const result = isDomType(checker, node, targetType);
  // A syntax classification can preserve useful diagnostics after a checker operation failed,
  // but it must never turn that operational failure into a green policy result.
  if (result.classification === 'checker-error') counters.errorCount += 1;
  if (result.isDom) {
    counters.classifiedCount += 1;
    return { isDom: true, via: result.classification };
  }
  if (result.classification !== 'indeterminate' && result.classification !== 'checker-error') {
    return { isDom: false, via: result.classification };
  }
  try {
    if (syntaxDomKind(checker, node, targetType)) {
      counters.fallbackCount += 1;
      return { isDom: true, via: 'syntax-fallback' };
    }
  } catch {
    counters.errorCount += 1;
    return { isDom: false, via: 'checker-error' };
  }
  return { isDom: false, via: result.classification };
}

function collectTestAssertionPolicies(
  project,
  { includeFile = defaultTestFileFilter, includeStructural = false } = {},
) {
  const findings = [];
  const structuralFindings = [];
  const counters = {
    candidateCount: 0,
    classifiedCount: 0,
    fallbackCount: 0,
    errorCount: 0,
    scannedFileCount: 0,
    scannedFiles: [],
  };
  const checker = project.checker;
  let targetType;
  let targetTypeResolved = false;

  for (const fileName of project.program.getSourceFileNames()) {
    if (!includeFile(fileName)) continue;
    const sourceFile = project.program.getSourceFile(fileName);
    if (!sourceFile) continue;
    counters.scannedFileCount += 1;
    counters.scannedFiles.push(fileName);
    if (!targetTypeResolved) {
      targetTypeResolved = true;
      try {
        targetType = domNodeType(checker, sourceFile);
      } catch {
        targetType = undefined;
      }
      if (!targetType) counters.errorCount += 1;
    }

    const structural = includeStructural
      ? createStructuralFileScanner(checker, sourceFile, fileName, structuralFindings)
      : undefined;

    const visit = (node) => {
      if (structural) structural.visit(node);
      if (isPropertyAccessExpression(node) && ['exist', 'null'].includes(node.name.text)) {
        const expectCall = findExpectCall(node.expression);
        const actual = expectCall?.arguments[0];
        if (actual) {
          counters.candidateCount += 1;
          const classification = checkPayload(checker, actual, targetType, counters);
          if (classification.isDom) {
            const polarity = assertionPolarity(expectCall, node);
            const unsafe =
              (node.name.text === 'exist' && polarity === 'negative') ||
              (node.name.text === 'null' && polarity === 'positive');
            if (unsafe) {
              findings.push({
                fileName,
                line: lineOf(sourceFile, node),
                kind: `${polarity === 'negative' ? 'not.' : ''}${node.name.text}`,
                via: classification.via,
                actualStart: actual.getStart(sourceFile),
                actualEnd: actual.end,
                assertionStart: expectCall.end,
                assertionEnd: node.end,
              });
            }
          }
        }
      }

      if (
        isCallExpression(node) &&
        isPropertyAccessExpression(node.expression) &&
        ['equal', 'equals', 'eq', 'eql', 'eqls'].includes(node.expression.name.text)
      ) {
        const expectCall = findExpectCall(node.expression.expression);
        const actual = expectCall?.arguments[0];
        const expected = node.arguments[0];
        if (actual) {
          counters.candidateCount += 1;
          const actualClassification = checkPayload(checker, actual, targetType, counters);
          const expectedClassification = expected
            ? checkPayload(checker, expected, targetType, counters)
            : { isDom: false, via: 'missing' };
          const polarity = assertionPolarity(expectCall, node);
          const positiveDomComparison =
            polarity === 'positive' && (actualClassification.isDom || expectedClassification.isDom);
          const negativeDomIdentity =
            polarity === 'negative' && actualClassification.isDom && expectedClassification.isDom;
          const negativeNullishCheck =
            polarity === 'negative' && expected && isDefinitelyNullish(checker, expected, counters);
          if ((positiveDomComparison || negativeDomIdentity) && !negativeNullishCheck) {
            findings.push({
              fileName,
              line: lineOf(sourceFile, node),
              kind: `${polarity === 'negative' ? 'not.' : ''}${node.expression.name.text}`,
              via: actualClassification.isDom ? actualClassification.via : expectedClassification.via,
              actualStart: actual.getStart(sourceFile),
              actualEnd: actual.end,
              expectedStart: expected?.getStart(sourceFile),
              expectedEnd: expected?.end,
            });
          }
        }
      }
      node.forEachChild(visit);
    };
    sourceFile.forEachChild(visit);
    if (structural) structural.finish();
  }
  return { findings, structuralFindings, ...counters };
}

export function collectUnsafeAssertions(project, { includeFile = defaultTestFileFilter } = {}) {
  const { structuralFindings: _unused, ...result } = collectTestAssertionPolicies(project, {
    includeFile,
    includeStructural: false,
  });
  return result;
}

/** Every browser test file: a failing assertion on a DOM node hangs any of them, not only components'. */
export function defaultTestFileFilter(fileName) {
  return /\/(?:src|test)\//u.test(fileName) && fileName.endsWith('.test.ts');
}

/** Every browser test file on disk under src/ and test/, found independently of the TypeScript program. */
export function discoverComponentTestFiles(cwd = packageDir) {
  return [path.join(cwd, 'src'), path.join(cwd, 'test')]
    .flatMap((root) => walk(root))
    .map((file) => file.split(path.sep).join('/'))
    .filter(defaultTestFileFilter)
    .sort();
}

/** `expected`: the discovered file names (the scanned set must equal them) or, for fixtures, a count. */
export function policyAccountingFailures(result, expected) {
  const failures = [];
  if (result.errorCount > 0) failures.push(`TypeScript classification produced ${result.errorCount} error payload(s)`);
  if (result.scannedFileCount > 0 && result.candidateCount === 0)
    failures.push(`zero Chai assertion candidates across ${result.scannedFileCount} component test file(s)`);
  else if (result.classifiedCount + result.fallbackCount === 0)
    failures.push(`zero DOM classifications for ${result.candidateCount} Chai assertion candidate(s)`);
  if (Number.isInteger(expected) && result.scannedFileCount !== expected)
    failures.push(`scanned ${result.scannedFileCount} component test file(s), expected ${expected}`);
  if (expected !== undefined && typeof expected === 'object') {
    const onDisk = new Set(expected);
    const scanned = new Set(result.scannedFiles ?? []);
    if (onDisk.size === 0) failures.push('no component test files were discovered on disk');
    const notScanned = [...onDisk].filter((file) => !scanned.has(file)).sort();
    const notOnDisk = [...scanned].filter((file) => !onDisk.has(file)).sort();
    if (notScanned.length > 0)
      failures.push(`${notScanned.length} component test file(s) on disk were not scanned: ${notScanned.join(', ')}`);
    if (notOnDisk.length > 0)
      failures.push(`${notOnDisk.length} scanned component test file(s) were not discovered on disk: ${notOnDisk.join(', ')}`);
  }
  return failures;
}

export function runTestAssertionPolicy({
  cwd = packageDir,
  projectFile = configFile,
  expectedTestFiles = discoverComponentTestFiles(cwd),
  includeFile = defaultTestFileFilter,
} = {}) {
  const api = new API({ cwd });
  const snapshot = api.createSnapshot({ openProjects: [projectFile] });
  try {
    const project = snapshot.getConfiguredProject(projectFile);
    if (!project) throw new Error(`could not load ${projectFile}`);
    const combined = collectTestAssertionPolicies(project, { includeFile, includeStructural: true });
    const { structuralFindings, ...result } = combined;
    const accountingFailures = policyAccountingFailures(result, expectedTestFiles);
    const accounting =
      `${result.candidateCount} candidate(s), ${result.classifiedCount} typed classification(s), ` +
      `${result.fallbackCount} syntax fallback(s), ${result.errorCount} error(s), ` +
      `${result.scannedFileCount} test file(s)`;

    if (result.findings.length > 0 || structuralFindings.length > 0 || accountingFailures.length > 0) {
      console.error(
        `Test assertion policy failed with ${result.findings.length} live-DOM payload(s) and ` +
          `${structuralFindings.length} structural proxy/proxies (${accounting}):`
      );
      for (const finding of result.findings) {
        console.error(
          `- ${path.relative(cwd, finding.fileName)}:${finding.line} [chai-node-payload] ` +
            `${finding.kind} assertion must compare a boolean or stable primitive projection (${finding.via})`
        );
      }
      for (const finding of structuralFindings) {
        const message =
          finding.kind === 'chai-tautological-length'
            ? 'Chai collection-length assertions must prove a positive or exact-zero result, not `length >= 0`'
            : 'CSSStyleRule/adopted-sheet declarations must be asserted on the real rendered surface, not a synthetic probe';
        console.error(
          `- ${path.relative(cwd, finding.fileName)}:${finding.line} [${finding.kind}] ${message}`
        );
      }
      for (const failure of accountingFailures) console.error(`- [test-assertion-accounting] ${failure}`);
      process.exitCode = 1;
    } else {
      console.log(`Test assertion policy passed: no Chai assertion carries a live DOM payload (${accounting})`);
    }
    return { ...result, structuralFindings, accountingFailures };
  } finally {
    snapshot.dispose();
    api.close();
  }
}

if (isMainModule(import.meta.url)) runTestAssertionPolicy();
