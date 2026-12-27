import { isMainModule } from './is-main-module.mjs';

import { readFile, readdir, writeFile } from 'node:fs/promises';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { parseModule, visitAst } from './lib/ast.mjs';

async function declarationFiles(directory) {
  const entries = await readdir(directory, { withFileTypes: true });
  const nested = await Promise.all(entries.map(async (entry) => {
    const fullPath = path.join(directory, entry.name);
    if (entry.isDirectory()) return declarationFiles(fullPath);
    return entry.isFile() && entry.name.endsWith('.d.ts') ? [fullPath] : [];
  }));
  return nested.flat();
}

const IDENTIFIER_CONTINUE = /[\p{ID_Continue}$]/u;
const OPERATOR_CHARACTER = /[+\-*/%<>=!&|?^~.]/u;

function needsSeparator(left, right) {
  if (left == null || right == null) return false;
  if (IDENTIFIER_CONTINUE.test(left) && IDENTIFIER_CONTINUE.test(right)) return true;
  // Do not turn two deliberately separate operators into `=>`, `++`, `?.`, `>>`, and so on.
  if (OPERATOR_CHARACTER.test(left) && OPERATOR_CHARACTER.test(right)) return true;
  // `1 .member` must not become the numeric literal `1.` followed by an identifier.
  return /[0-9]/u.test(left) && right === '.';
}

function assertDeclarationParses(source, filename) {
  parseModule(filename, source, { lang: 'dts', sourceType: 'module', allowWarnings: true });
}

/**
 * Drops the ornamental `* ` at the start of each JSDoc line and the line break before the end. A
 * parser skips both, so every editor reads the same text. A comment with an indented line, or a line
 * whose text starts with an asterisk, stays as it is: there the ornament marks where the text begins.
 */
export function compactJsdoc(comment) {
  const [first, ...lines] = comment.slice(0, -2).trimEnd().split('\n');
  if (lines.at(-1) === '') lines.pop();
  if (lines.length === 0 || lines.some((line) => !/^\*(?: ?$| ?[^\s*/])/u.test(line))) return comment;
  const documentation = [first, ...lines.map((line) => line.replace(/^\* ?/u, ''))].join('\n').trimEnd();
  return /[*/]$/u.test(documentation) ? comment : `${documentation}*/`;
}

/** Remove documentation attached to inaccessible class members from the published copy only. */
export function stripPrivateMemberJsdoc(source, filename = 'module.d.ts') {
  const { program, comments } = parseModule(filename, source, {
    lang: 'dts',
    sourceType: 'module',
    allowWarnings: true,
  });
  const removals = [];
  visitAst(program, (node) => {
    if (node.type !== 'ClassBody') return;
    for (const member of node.body) {
      if (member.accessibility !== 'private') continue;
      const preceding = comments.findLast((comment) => comment.end <= member.start);
      if (preceding?.type !== 'Block' || !source.startsWith('/**', preceding.start)) continue;
      if (!/^\s*$/u.test(source.slice(preceding.end, member.start))) continue;
      removals.push({ start: preceding.start, end: preceding.end });
    }
  });

  let stripped = source;
  for (const { start, end } of removals.sort((left, right) => right.start - left.start)) {
    stripped = stripped.slice(0, start) + stripped.slice(end);
  }
  return stripped;
}

/**
 * Removes lexically redundant declaration whitespace and private-member JSDoc while retaining
 * every type token and all public/protected documentation. String and template bodies are copied
 * byte-for-byte. Remaining JSDoc keeps an explicit line boundary on each side.
 */
export function compactDeclarationText(source, filename = 'module.d.ts') {
  source = stripPrivateMemberJsdoc(source, filename);
  let output = '';
  let index = 0;
  let state = 'code';
  let quote = '';
  let jsdoc = false;
  let commentStart = 0;
  let commentOutputStart = 0;
  let multilineComment = false;

  while (index < source.length) {
    const character = source[index];
    const next = source[index + 1];

    if (state === 'block-comment') {
      if (character === '*' && next === '/') {
        // A single framing space is not part of a one-line JSDoc's parsed documentation.
        if (jsdoc && !multilineComment && index > commentStart + 4 &&
          source[index - 1] === ' ' && !/\s/u.test(source[index - 2])) {
          output = output.slice(0, -1);
        }
        output += '*/';
        if (jsdoc) output = output.slice(0, commentOutputStart) + compactJsdoc(output.slice(commentOutputStart));
        index += 2;
        state = 'code';
        if (jsdoc && index < source.length && !output.endsWith('\n')) output += '\n';
        jsdoc = false;
        continue;
      }
      if (character === '\r' && next === '\n') {
        multilineComment = true;
        output += '\n';
        index += 2;
        while (source[index] === ' ' || source[index] === '\t') index += 1;
        continue;
      }
      if (character === '\n') {
        multilineComment = true;
        output += '\n';
        index += 1;
        while (source[index] === ' ' || source[index] === '\t') index += 1;
        continue;
      }
      if (character === '\r') multilineComment = true;
      output += character;
      index += 1;
      continue;
    }

    if (state === 'line-comment') {
      output += character;
      index += 1;
      if (character === '\n') state = 'code';
      continue;
    }

    if (state === 'string' || state === 'template') {
      output += character;
      index += 1;
      if (character === '\\' && index < source.length) {
        output += source[index];
        index += 1;
      } else if (character === quote) {
        state = 'code';
      }
      continue;
    }

    if (character === '/' && next === '*') {
      jsdoc = source[index + 2] === '*';
      commentStart = index;
      multilineComment = false;
      if (jsdoc && output.length > 0 && !output.endsWith('\n')) output += '\n';
      commentOutputStart = output.length;
      output += '/*';
      index += 2;
      state = 'block-comment';
      continue;
    }

    if (character === '/' && next === '/') {
      output += '//';
      index += 2;
      state = 'line-comment';
      continue;
    }

    if (character === '\'' || character === '"' || character === '`') {
      output += character;
      index += 1;
      quote = character;
      state = character === '`' ? 'template' : 'string';
      continue;
    }

    if (/\s/u.test(character)) {
      do index += 1;
      while (index < source.length && /\s/u.test(source[index]));
      if (needsSeparator(output.at(-1), source[index])) output += ' ';
      continue;
    }

    output += character;
    index += 1;
  }

  if (output.length > 0 && !output.endsWith('\n')) output += '\n';
  assertDeclarationParses(output, filename);
  return output;
}

/** Compacts emitted declarations without removing their IDE-facing documentation. */
export async function compactBuildDeclarations(directory) {
  const files = await declarationFiles(directory);
  let beforeBytes = 0;
  let afterBytes = 0;
  await Promise.all(files.map(async (file) => {
    const source = await readFile(file, 'utf8');
    beforeBytes += Buffer.byteLength(source);
    const compacted = compactDeclarationText(source, path.relative(directory, file));
    afterBytes += Buffer.byteLength(compacted);
    if (compacted !== source) await writeFile(file, compacted);
  }));
  return { files: files.length, beforeBytes, afterBytes };
}

if (isMainModule(import.meta.url)) {
  const packageDir = path.dirname(path.dirname(fileURLToPath(import.meta.url)));
  const directory = process.argv[2] ? path.resolve(process.argv[2]) : path.join(packageDir, 'dist');
  const result = await compactBuildDeclarations(directory);
  console.log(
    `Compacted ${result.files} declaration modules: ${result.beforeBytes.toLocaleString('en')} -> ` +
      `${result.afterBytes.toLocaleString('en')} bytes.`,
  );
}
