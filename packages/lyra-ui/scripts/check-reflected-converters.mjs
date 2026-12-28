#!/usr/bin/env node
import fs from 'node:fs';
import path from 'node:path';
import process from 'node:process';
import { fileURLToPath } from 'node:url';
import { isMainModule } from './is-main-module.mjs';
import { lineAtOffset, parseProgram, visitAst } from './lib/ast.mjs';
import { parseCheckerCliOptions, requireScannedFiles, resolvePackageSourceRoots } from './lib/checker-cli.mjs';
import { walk } from './lib/fs-walk.mjs';

// Reflected non-boolean closed-set properties (`@property({ reflect: true })`) should normalize
// attribute values through a converter (or normalizing setter) so invalid markup cannot leak raw
// strings into the reflected attribute and public property.

const defaultPackageDir = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const EXEMPT_RE = /^\s*\/\/\s*reflected-converter-exempt:\s*(.+?)\s*$/;

function readExemption(lines, lineNumber) {
  for (let index = lineNumber - 2; index >= 0 && lineNumber - 2 - index <= 10; index -= 1) {
    const text = lines[index] ?? '';
    if (text.trim() === '') continue;
    const match = EXEMPT_RE.exec(text);
    if (match) return match[1];
    if (!/^\s*(?:\/\/|\/\*\*?|\*)/.test(text)) break;
  }
  return null;
}

function resolveRelativeTsFile(fromFile, specifier) {
  if (!specifier || !specifier.startsWith('.')) return null;
  const base = path.resolve(path.dirname(fromFile), specifier);
  const candidates = [
    base.replace(/\.js$/, '.ts'),
    base.replace(/\.mjs$/, '.ts'),
    `${base}.ts`,
    path.join(base, 'index.ts'),
  ];
  for (const candidate of candidates) {
    if (fs.existsSync(candidate) && fs.statSync(candidate).isFile()) return candidate;
  }
  return null;
}

export function createTypeResolver() {
  const programCache = new Map();
  const aliasCache = new Map();

  function loadModuleInfo(filePath) {
    const resolved = path.resolve(filePath);
    const cached = programCache.get(resolved);
    if (cached) return cached;
    const source = fs.readFileSync(resolved, 'utf8');
    const program = parseProgram(resolved, source);
    const typeAliases = new Map();
    const imports = new Map();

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
        typeAliases.set(declaration.id.name, declaration.typeAnnotation);
      }
      // Handle `export type { Foo } from './bar.js'`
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

    const info = { file: resolved, source, program, typeAliases, imports };
    programCache.set(resolved, info);
    return info;
  }

  function isClosedStringTypeNode(typeNode, moduleInfo, visiting = new Set(), typeParams = new Map()) {
    if (!typeNode) return false;
    switch (typeNode.type) {
      case 'TSLiteralType':
        return typeNode.literal?.type === 'Literal' && typeof typeNode.literal.value === 'string';
      case 'TSNullKeyword':
      case 'TSUndefinedKeyword':
        return false;
      case 'TSParenthesizedType':
        return isClosedStringTypeNode(typeNode.typeAnnotation, moduleInfo, visiting, typeParams);
      case 'TSUnionType': {
        let sawClosedMember = false;
        for (const member of typeNode.types ?? []) {
          if (member.type === 'TSNullKeyword' || member.type === 'TSUndefinedKeyword') continue;
          if (!isClosedStringTypeNode(member, moduleInfo, visiting, typeParams)) return false;
          sawClosedMember = true;
        }
        return sawClosedMember;
      }
      case 'TSIndexedAccessType': {
        // `typeof FOO_VALUES[number]` idiom for closed string sets backed by `as const` tuples.
        return (
          typeNode.objectType?.type === 'TSTypeQuery' &&
          typeNode.indexType?.type === 'TSNumberKeyword'
        );
      }
      case 'TSTypeReference': {
        const name = typeNode.typeName?.type === 'Identifier' ? typeNode.typeName.name : null;
        if (!name) return false;
        if (name === 'Extract' || name === 'Exclude' || name === 'NonNullable') {
          const firstArg = typeNode.typeArguments?.params?.[0] ?? typeNode.typeParameters?.params?.[0];
          return isClosedStringTypeNode(firstArg, moduleInfo, visiting, typeParams);
        }
        if (typeParams.has(name)) {
          const paramKey = `typeParam:${name}`;
          if (visiting.has(paramKey)) return false;
          const constraint = typeParams.get(name);
          if (!constraint) return false;
          return isClosedStringTypeNode(
            constraint,
            moduleInfo,
            new Set(visiting).add(paramKey),
            typeParams,
          );
        }
        return isClosedAliasName(name, moduleInfo, visiting);
      }
      default:
        return false;
    }
  }

  function isClosedAliasName(name, moduleInfo, visiting) {
    const cacheKey = `${moduleInfo.file}#${name}`;
    if (aliasCache.has(cacheKey)) return aliasCache.get(cacheKey);
    if (visiting.has(cacheKey)) return false;
    const nextVisiting = new Set(visiting).add(cacheKey);

    let result = false;
    if (moduleInfo.typeAliases.has(name)) {
      result = isClosedStringTypeNode(moduleInfo.typeAliases.get(name), moduleInfo, nextVisiting);
    } else if (moduleInfo.imports.has(name)) {
      const imp = moduleInfo.imports.get(name);
      const targetFile = resolveRelativeTsFile(moduleInfo.file, imp.source);
      if (targetFile) {
        const targetInfo = loadModuleInfo(targetFile);
        result = isClosedAliasName(imp.imported, targetInfo, nextVisiting);
      }
    }
    aliasCache.set(cacheKey, result);
    return result;
  }

  return { loadModuleInfo, isClosedStringTypeNode };
}

function collectClassTypeParams(classNode) {
  const params = new Map();
  for (const param of classNode.typeParameters?.params ?? []) {
    const name = param.name?.type === 'Identifier' ? param.name.name : param.name;
    if (typeof name !== 'string' || !name) continue;
    const bound = param.constraint ?? param.default ?? null;
    if (bound) params.set(name, bound);
  }
  return params;
}

function extractPropertyDecoratorOptions(member) {
  for (const decorator of member.decorators ?? []) {
    const expr = decorator.expression;
    if (expr?.type !== 'CallExpression' || expr.callee?.type !== 'Identifier' || expr.callee.name !== 'property') {
      continue;
    }
    const arg = expr.arguments?.[0];
    if (!arg || arg.type !== 'ObjectExpression') return new Map();
    const map = new Map();
    for (const prop of arg.properties ?? []) {
      if (prop.type !== 'Property') continue;
      const key = prop.key?.type === 'Identifier' ? prop.key.name : prop.key?.value;
      if (typeof key === 'string') map.set(key, prop.value);
    }
    return map;
  }
  return null;
}

function isBooleanLiteralTrue(node) {
  return node?.type === 'Literal' && node.value === true;
}

function isBooleanOrNumberType(node) {
  return node?.type === 'Identifier' && (node.name === 'Boolean' || node.name === 'Number');
}

function isAttributeFalse(node) {
  return node?.type === 'Literal' && node.value === false;
}

function hasExtraAccessorDecorator(member) {
  return (member.decorators ?? []).some((decorator) => {
    const expr = decorator.expression;
    const calleeName = expr?.type === 'CallExpression'
      ? (expr.callee?.type === 'Identifier' ? expr.callee.name : null)
      : expr?.type === 'Identifier'
        ? expr.name
        : null;
    return calleeName !== null && calleeName !== 'property';
  });
}

function memberName(node) {
  if (node.key?.type === 'Identifier') return node.key.name;
  if (node.key?.type === 'Literal' && typeof node.key.value === 'string') return node.key.value;
  return null;
}

/** Analyze a single TypeScript source file for reflected closed-set properties missing converters. */
export function analyzeReflectedConvertersSource(source, file = 'component.class.ts', resolver = createTypeResolver()) {
  const absoluteFile = path.resolve(file);
  const program = parseProgram(file, source);
  const moduleInfo = {
    file: absoluteFile,
    source,
    program,
    typeAliases: new Map(),
    imports: new Map(),
  };

  for (const statement of program.body) {
    if (statement.type === 'ImportDeclaration') {
      const sourceValue = statement.source?.value;
      for (const specifier of statement.specifiers ?? []) {
        if (specifier.type === 'ImportSpecifier') {
          moduleInfo.imports.set(specifier.local.name, {
            source: sourceValue,
            imported: specifier.imported?.name ?? specifier.imported?.value,
          });
        }
      }
      continue;
    }
    const declaration = statement.type === 'ExportNamedDeclaration' ? statement.declaration : statement;
    if (declaration?.type === 'TSTypeAliasDeclaration' && declaration.id?.name) {
      moduleInfo.typeAliases.set(declaration.id.name, declaration.typeAnnotation);
    }
  }

  const lines = source.split('\n');
  const findings = [];
  const exempted = [];
  let reflectedClosedSetCount = 0;
  let converterCoveredCount = 0;

  visitAst(program, (node) => {
    if (node.type !== 'ClassDeclaration' && node.type !== 'ClassExpression') return;
    const className = node.id?.name ?? 'AnonymousClass';
    const classTypeParams = collectClassTypeParams(node);
    const body = node.body?.body ?? [];

    const setters = new Set();
    for (const member of body) {
      if (member.type === 'MethodDefinition' && member.kind === 'set') {
        const name = memberName(member);
        if (name) setters.add(name);
      }
    }

    for (const member of body) {
      const isField = member.type === 'PropertyDefinition' || member.type === 'AccessorProperty';
      if (!isField && member.type !== 'MethodDefinition') continue;
      if (member.static) continue;
      const options = extractPropertyDecoratorOptions(member);
      if (!options) continue;
      if (!isBooleanLiteralTrue(options.get('reflect'))) continue;
      if (isAttributeFalse(options.get('attribute'))) continue;
      if (isBooleanOrNumberType(options.get('type'))) continue;

      const propName = memberName(member);
      if (!propName) continue;

      let typeNode = null;
      if (isField) {
        typeNode = member.typeAnnotation?.typeAnnotation ?? null;
      } else if (member.type === 'MethodDefinition') {
        if (member.kind === 'get') {
          typeNode = member.value?.returnType?.typeAnnotation ?? null;
        } else if (member.kind === 'set') {
          typeNode = member.value?.params?.[0]?.typeAnnotation?.typeAnnotation ?? null;
        }
      }

      if (!resolver.isClosedStringTypeNode(typeNode, moduleInfo, new Set(), classTypeParams)) continue;
      reflectedClosedSetCount += 1;

      const noAccessorFieldWithoutDecorator =
        isField &&
        isBooleanLiteralTrue(options.get('noAccessor')) &&
        !hasExtraAccessorDecorator(member);

      if (options.has('converter') && !noAccessorFieldWithoutDecorator) {
        converterCoveredCount += 1;
        continue;
      }

      // A getter/setter pair handles runtime normalization when a setter is declared.
      if (member.type === 'MethodDefinition' && setters.has(propName)) {
        converterCoveredCount += 1;
        continue;
      }

      const line = lineAtOffset(source, member.start ?? 0);
      const exemption = readExemption(lines, line);
      const typeText = typeNode ? source.slice(typeNode.start, typeNode.end).trim() : '';
      const key = `${file}:${className}.${propName}`;

      if (exemption) {
        exempted.push({ file, line, className, property: propName, reason: exemption, key });
        continue;
      }

      const reason = noAccessorFieldWithoutDecorator
        ? 'declares noAccessor: true on a plain reflected closed-set field without an accessor decorator; remove noAccessor so LyraElement normalizes direct property writes'
        : 'declares @property({ reflect: true }) on a closed-set type without a converter or normalizing setter';

      findings.push({
        file,
        line,
        className,
        property: propName,
        typeText,
        key,
        message: `[reflected-converter] ${file}:${line} ${className}.${propName} (${typeText}) ${reason}`,
      });
    }
  });

  return { findings, exempted, reflectedClosedSetCount, converterCoveredCount };
}

/** Scan all runtime TypeScript sources under `packageDir` (`src/{components,internal}` or `src/`). */
export function analyzeReflectedConverters({
  packageDir = defaultPackageDir,
  baselinePath,
} = {}) {
  const absolutePackageDir = path.resolve(packageDir);
  const roots = resolvePackageSourceRoots(absolutePackageDir);
  const files = requireScannedFiles(roots
    .flatMap((root) => walk(root))
    .filter((file) => file.endsWith('.ts') && !/\.(?:test|stories|styles|d)\.ts$/.test(file))
    .sort(), absolutePackageDir);

  const baseline = baselinePath && fs.existsSync(baselinePath)
    ? new Set(JSON.parse(fs.readFileSync(baselinePath, 'utf8')))
    : null;

  const resolver = createTypeResolver();
  const allFindings = [];
  const exempted = [];
  let reflectedClosedSetCount = 0;
  let converterCoveredCount = 0;

  for (const absoluteFile of files) {
    const source = fs.readFileSync(absoluteFile, 'utf8');
    if (!source.includes('reflect')) continue;
    const relativeFile = path.relative(absolutePackageDir, absoluteFile).split(path.sep).join('/');
    const result = analyzeReflectedConvertersSource(source, absoluteFile, resolver);
    reflectedClosedSetCount += result.reflectedClosedSetCount;
    converterCoveredCount += result.converterCoveredCount;
    for (const item of result.findings) {
      allFindings.push({
        ...item,
        file: relativeFile,
        key: `${relativeFile}:${item.className}.${item.property}`,
        message: item.message.replace(absoluteFile, relativeFile),
      });
    }
    for (const item of result.exempted) {
      exempted.push({ ...item, file: relativeFile, key: `${relativeFile}:${item.className}.${item.property}` });
    }
  }

  const findings = baseline
    ? allFindings.filter((item) => !baseline.has(item.key))
    : allFindings;

  const staleBaseline = baseline
    ? [...baseline].filter((key) => !allFindings.some((item) => item.key === key)).sort()
    : [];

  return {
    findings,
    allFindings,
    exempted,
    staleBaseline,
    stats: {
      files: files.length,
      reflectedClosedSetCount,
      converterCoveredCount,
      findings: findings.length,
      totalFindings: allFindings.length,
      exempted: exempted.length,
    },
  };
}

function runCli() {
  const { packageDir, baselinePath, writeBaselinePath, reportOnly } = parseCheckerCliOptions(defaultPackageDir);
  const { findings, allFindings, staleBaseline, stats } = analyzeReflectedConverters({ packageDir, baselinePath });

  if (writeBaselinePath) {
    const keys = allFindings.map((item) => item.key).sort();
    fs.writeFileSync(writeBaselinePath, `${JSON.stringify(keys, null, 2)}\n`);
    console.log(`Wrote ${keys.length} reflected-converter baseline entries to ${writeBaselinePath}.`);
    return;
  }

  if (findings.length > 0 || staleBaseline.length > 0) {
    const out = reportOnly ? console.log : console.error;
    if (findings.length > 0) {
      out(`Reflected closed-set converter check found ${findings.length} finding(s):`);
      for (const finding of findings) out(`- ${finding.message}`);
    }
    if (staleBaseline.length > 0) {
      out(`Reflected closed-set converter baseline has ${staleBaseline.length} stale entry(ies) that can be removed:`);
      for (const key of staleBaseline) out(`- ${key}`);
    }
    out(
      `Scanned ${stats.files} source files (${stats.reflectedClosedSetCount} reflected closed-set properties, ` +
        `${stats.converterCoveredCount} with converter/setter, ${stats.exempted} exempted).`,
    );
    if (!reportOnly) process.exitCode = 1;
    return;
  }

  console.log(
    `Reflected closed-set converter check passed: ${stats.files} source files, ` +
      `${stats.reflectedClosedSetCount} reflected closed-set properties (${stats.converterCoveredCount} covered, ${stats.exempted} exempted).`,
  );
}

if (isMainModule(import.meta.url)) runCli();
