import { parseSync, visitorKeys } from 'oxc-parser';

/** Parse source with the common checker diagnostic; optionally ignore non-fatal warnings. */
export function parseModule(file, source, { allowWarnings = false, ...parseOptions } = {}) {
  const result = parseSync(file, source, parseOptions);
  const errors = allowWarnings
    ? result.errors.filter((error) => error.severity !== 'Warning')
    : result.errors;
  if (errors.length > 0) {
    const details = errors.map((error) => error.message ?? String(error)).join('\n');
    throw new SyntaxError(`${file} could not be parsed:\n${details}`);
  }
  return result;
}

/** Parse source and return its ESTree/TS Program AST with the common checker diagnostic. */
export function parseProgram(file, source, options) {
  return parseModule(file, source, options).program;
}

/** UTF-8 bytes of a script's comments, delimiters included. Comments inside template text are code. */
export function commentBytes(file, source) {
  return parseSync(file, source).comments
    .reduce((total, { start, end }) => total + Buffer.byteLength(source.slice(start, end)), 0);
}

/** 1-based line number for a UTF-16 character offset in `source`. */
export function lineAtOffset(source, offset) {
  let line = 1;
  const limit = Math.min(Math.max(0, offset), source.length);
  for (let index = 0; index < limit; index += 1) {
    if (source.charCodeAt(index) === 10) line += 1;
  }
  return line;
}

/** Visit ESTree-compatible nodes, including TypeScript nodes. Returning `false` skips descendants. */
export function visitAst(node, visitor) {
  if (!node || typeof node !== 'object') return;
  if (typeof node.type === 'string' && visitor(node) === false) return;
  for (const [key, value] of Object.entries(node)) {
    if (key === 'parent' || key === 'type' || key === 'start' || key === 'end') continue;
    if (Array.isArray(value)) {
      for (const child of value) visitAst(child, visitor);
    } else if (value && typeof value === 'object') {
      visitAst(value, visitor);
    }
  }
}

/** Direct child AST nodes according to Oxc's visitor keys table. */
export function childNodes(node) {
  if (!node || typeof node.type !== 'string') return [];
  return (visitorKeys[node.type] ?? []).flatMap((key) => {
    const child = node[key];
    if (Array.isArray(child)) return child.filter(Boolean);
    return child ? [child] : [];
  });
}

/** Pre-order list of `node` and all of its AST descendants via `childNodes`. */
export function descendants(node) {
  const found = [];
  const visit = (current) => {
    if (!current || typeof current !== 'object') return;
    found.push(current);
    for (const child of childNodes(current)) visit(child);
  };
  visit(node);
  return found;
}

/** Whether an abrupt statement prevents later statements in its sequence from running. */
function statementAlwaysStopsFollowingStatements(statement) {
  if (
    statement.type === 'ReturnStatement' ||
    statement.type === 'ThrowStatement' ||
    statement.type === 'BreakStatement' ||
    statement.type === 'ContinueStatement'
  ) {
    return true;
  }
  if (statement.type === 'BlockStatement') {
    return statement.body.some((child) => statementAlwaysStopsFollowingStatements(child));
  }
  if (statement.type === 'TryStatement') {
    // A completing finally controls whether execution can continue after the try statement. When
    // it falls through, an abrupt try still stays abrupt unless a catch can handle the throw. A
    // return cannot be caught; conservatively treat every abrupt try body with no catch as final.
    if (statement.finalizer && statementAlwaysStopsFollowingStatements(statement.finalizer)) return true;
    return !statement.handler && statementAlwaysStopsFollowingStatements(statement.block);
  }
  return false;
}

const CONDITIONAL_OR_NESTED_SCOPE_TYPES = new Set([
  'FunctionDeclaration',
  'FunctionExpression',
  'ArrowFunctionExpression',
  'ClassDeclaration',
  'ClassExpression',
  'IfStatement',
  'DoWhileStatement',
  'WhileStatement',
  'ForStatement',
  'ForInStatement',
  'ForOfStatement',
  'SwitchStatement',
  'ConditionalExpression',
  'LogicalExpression',
]);

/**
 * Whether `statement` synchronously and unconditionally reaches a node matching `predicate`.
 * Nodes inside callbacks, nested declarations, branches, loops, ternaries, or logical
 * short-circuits are excluded.
 */
function statementUnconditionallyReaches(statement, predicate) {
  const visit = (node) => {
    if (!node || typeof node !== 'object') return false;
    if (predicate(node)) return true;
    if (node.type === 'BlockStatement') {
      return statementsUnconditionallyReach(node.body, predicate);
    }
    if (node.type === 'TryStatement') {
      return visit(node.block) || (node.finalizer ? visit(node.finalizer) : false);
    }
    if (CONDITIONAL_OR_NESTED_SCOPE_TYPES.has(node.type)) {
      return false;
    }
    return childNodes(node).some(visit);
  };
  return visit(statement);
}

/** Whether a sequence of statements synchronously and unconditionally reaches `predicate` before stopping. */
export function statementsUnconditionallyReach(statements, predicate) {
  for (const statement of statements) {
    if (statementUnconditionallyReaches(statement, predicate)) return true;
    if (statementAlwaysStopsFollowingStatements(statement)) return false;
  }
  return false;
}

/** Record a module's type aliases, and its named imports and re-exports, in the two maps. */
export function collectModuleTypeTables(program, aliases, imports) {
  for (const statement of program.body) {
    if (statement.type === 'ImportDeclaration') {
      const sourceValue = statement.source?.value;
      for (const specifier of statement.specifiers ?? []) {
        if (specifier.type === 'ImportSpecifier') {
          imports.set(specifier.local.name, {
            source: sourceValue,
            imported: specifier.imported?.name ?? specifier.imported?.value,
          });
        }
      }
      continue;
    }
    const declaration = statement.type === 'ExportNamedDeclaration' ? statement.declaration : statement;
    if (declaration?.type === 'TSTypeAliasDeclaration' && declaration.id?.name) {
      aliases.set(declaration.id.name, declaration.typeAnnotation);
    }
    if (statement.type === 'ExportNamedDeclaration' && statement.source?.value) {
      for (const specifier of statement.specifiers ?? []) {
        if (specifier.type === 'ExportSpecifier') {
          imports.set(specifier.exported?.name ?? specifier.local.name, {
            source: statement.source.value,
            imported: specifier.local.name,
          });
        }
      }
    }
  }
}
