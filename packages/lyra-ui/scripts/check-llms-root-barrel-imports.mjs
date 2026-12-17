#!/usr/bin/env node
import { isMainModule } from './is-main-module.mjs';

// Root-barrel import gate: fails when a ```ts/```js code fence in llms/ shows a consumer
// importing from the bare `@aceshooting/lyra-ui` package root. Since 8.0.0 the root is a pure
// export surface -- the registration side effects moved to `src/all.ts`, published as the
// `all.js` subpath -- so a bare-root import no longer *registers* anything. The gate still holds,
// for the reason it always mattered most: the root re-exports every component class and type in
// the library, so a copy-pasted example importing from it hands a consumer's bundler the whole
// named-export graph to prove dead, when the example only wanted one component. That proof is not
// free and not guaranteed -- it is exactly what a `sideEffects` misconfiguration, a CommonJS
// interop step, or an unoptimized dev build fails to do, and the example's reader inherits the
// failure. A granular subpath cannot regress that way at all, so it stays the only correct
// copy-pasteable form, e.g.
// `@aceshooting/lyra-ui/components/lr-select.js` -- see the "Tree-shakeable exports" rule
// in docs/agents/coding-conventions.md. `check-llms-freshness.mjs` (via scripts/llms-gaps.mjs) only
// asserts that a member *name* is mentioned somewhere in a component's section; it does not (and
// structurally cannot, without duplicating this scan) know whether the import path shown alongside
// that name is the root barrel or a subpath. This gate checks that distinction across every document below llms/.
// Deliberately narrow, mirroring check-part-reachability.mjs's stance: a false positive costs a
// contributor a confusing failure, so this only fires on an exact, unambiguous match.
//   * Only the exact `@aceshooting/lyra-ui` specifier is flagged -- never a subpath like
//     `@aceshooting/lyra-ui/components/...` (those are exactly the correct form) and never an
//     unrelated package that merely shares the scope, such as `@aceshooting/lyra-flags`.
//   * Only inside a fenced JavaScript or TypeScript code block (case-insensitive language tag). Prose or an
//     inline `` `code span` `` that merely *mentions* the root package name (e.g. "install
//     `@aceshooting/lyra-ui`") is not a copy-pasteable import example and is left alone.
//   * `import ... from '@aceshooting/lyra-ui'` / `export ... from '@aceshooting/lyra-ui'`, a dynamic
//     `import('@aceshooting/lyra-ui')` and a bare `import '@aceshooting/lyra-ui'` are covered -- each
//     reaches the same whole-library export graph, and the bare form registers nothing.
// Fixtures for both the positive (flagged) and negative (subpath / different package / non-code-
// fence, correctly not flagged) shapes live in check-llms-root-barrel-imports.test.mjs, run by the
// same chain.
// Run directly: `node scripts/check-llms-root-barrel-imports.mjs`. Wired into `pnpm run contract-policy`.
import fs from 'node:fs';
import path from 'node:path';
import process from 'node:process';
import { fileURLToPath } from 'node:url';
import { walk } from './lib/fs-walk.mjs';
import { createFenceTracker } from './lib/markdown-fences.mjs';

const packageDir = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const llmsRoot = path.join(packageDir, 'llms');

/** The bare package-root specifier this gate exists to forbid inside code examples. */
const PACKAGE_NAME = '@aceshooting/lyra-ui';

const rel = (file) => path.relative(packageDir, file).replaceAll('\\', '/');

const lineOf = (source, index) => source.slice(0, index).split('\n').length;

const SCRIPT_FENCE_LANGUAGES = new Set([
  'ts', 'typescript', 'tsx', 'mts', 'cts', 'js', 'javascript', 'jsx', 'mjs', 'cjs',
]);

/**
 * `{ start, end }` character-offset pairs (into `text`) for the *content* of every fenced code
 * block whose language tag names JavaScript or TypeScript (case-insensitive, whatever else the info
 * string says). A block with no closing fence extends to end of file, matching how an unterminated
 * fence renders in practice.
 */
export function tsJsCodeBlocks(text) {
  const blocks = [];
  const fence = createFenceTracker();
  let offset = 0;
  let start = -1;
  for (const line of text.split('\n')) {
    const { fenced, delimiter, language } = fence(line);
    if (delimiter && start >= 0) {
      blocks.push({ start, end: offset });
      start = -1;
    } else if (fenced && delimiter && SCRIPT_FENCE_LANGUAGES.has(language)) {
      start = offset + line.length + 1;
    }
    offset += line.length + 1;
  }
  if (start >= 0) blocks.push({ start: Math.min(start, text.length), end: text.length });
  return blocks;
}

// `from '@aceshooting/lyra-ui'` / `from "@aceshooting/lyra-ui"` / `import('@aceshooting/lyra-ui')`
// -- the closing quote must sit directly against the package name (backreference to the opening
// quote), which is exactly what excludes every subpath: a subpath's string continues with `/...`
// before its closing quote, so it never matches this pattern.
const ESCAPED_PACKAGE_NAME = PACKAGE_NAME.replace(/[.*+?^${}()|[\]\\/]/g, '\\$&');
const IMPORT_PATTERN = new RegExp(String.raw`\b(?:from|import\s*\(|import)\s*(['"])${ESCAPED_PACKAGE_NAME}\1`, 'g');

/**
 * Findings for one `llms/<family>.md` file's text: every bare-root-barrel import found inside a
 * ```ts/```js code fence.
 */
export function checkRootBarrelImports(file, text) {
  const findings = [];
  for (const block of tsJsCodeBlocks(text)) {
    const blockText = text.slice(block.start, block.end);
    for (const match of blockText.matchAll(IMPORT_PATTERN)) {
      const line = lineOf(text, block.start + match.index);
      // Cosmetic only: the pattern itself stops at the closing quote (it never needs to see the
      // matching `)` to know a dynamic import is offending), but showing the closing paren too
      // makes the finding read as a complete expression.
      const shown = /^import\s*\(/.test(match[0]) ? `${match[0]})` : match[0];
      findings.push(
        `${rel(file)}:${line} imports the bare root barrel (\`${shown}\`) -- that reaches every ` +
          `component's exports, leaving the example's cost to whatever tree-shaking the consumer's ` +
          `build happens to do. Use a granular subpath instead, ` +
          `e.g. \`${PACKAGE_NAME}/components/lr-<tag>.js\`.`,
      );
    }
  }
  return findings;
}

/** Every Markdown document below `llms/`: the family sections and indexes, shared guides and component pages. */
export function llmsDocuments(root = llmsRoot) {
  return walk(root).filter((file) => file.endsWith('.md')).sort();
}

function run() {
  const files = llmsDocuments();

  const findings = [];
  for (const file of files) findings.push(...checkRootBarrelImports(file, fs.readFileSync(file, 'utf8')));

  if (findings.length > 0) {
    console.error(`Root-barrel import check failed with ${findings.length} finding(s):`);
    for (const finding of findings.sort()) console.error(`- ${finding}`);
    process.exitCode = 1;
  } else {
    console.log(
      `Root-barrel import check passed: ${files.length} llms/**/*.md file(s) checked, no bare ` +
        `'${PACKAGE_NAME}' imports found inside a code example.`,
    );
  }
}

if (isMainModule(import.meta.url)) run();

export { run };
