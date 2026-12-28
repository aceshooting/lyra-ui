// Fails on any circular import among the shipped source modules (src/, excluding tests, stories
// and .d.ts). Circular imports quietly defeat tree-shaking and can scramble the side-effect
// registration order this library depends on (see check-registration-architecture.mjs /
// check-side-effects.mjs), so the gate is zero-tolerance -- consistent with the other bespoke
// contract checks, and with no third-party dependency of its own.
// Both static value imports AND `import type` edges count: `import type` is erased at runtime by
// verbatimModuleSyntax so a type-only cycle is harmless at execution time, but it is still a
// design smell and trivially avoided by extracting the shared type into its own leaf module (see
// tree-item.ts / emoji-types.ts). Dynamic `import()` is intentionally NOT an edge -- it is lazy by
// construction and therefore cannot form a synchronous initialization cycle.

import { existsSync, readFileSync, readdirSync, statSync } from 'node:fs';
import { dirname, join, relative, resolve } from 'node:path';
import process from 'node:process';
import { fileURLToPath } from 'node:url';
import { isMainModule } from './is-main-module.mjs';
import { optionValue, requireScannedFiles } from './lib/checker-cli.mjs';

const DEFAULT_ROOT = resolve(dirname(fileURLToPath(import.meta.url)), '..');

/** Recursively collect shipped .ts/.mjs files (skip tests, stories, ambient decls). */
function collect(dir, out = []) {
  for (const entry of readdirSync(dir)) {
    const full = join(dir, entry);
    if (statSync(full).isDirectory()) {
      collect(full, out);
    } else if (
      /\.(?:ts|mjs)$/u.test(entry) &&
      !/\.(?:test|stories)\.(?:ts|mjs)$/u.test(entry) &&
      !entry.endsWith('.d.ts')
    ) {
      out.push(full);
    }
  }
  return out;
}

/** Strip comments so import specifiers are the only quoted text left of note. */
function stripNoise(code) {
  return code
    .replace(/\/\*[\s\S]*?\*\//g, '')
    .replace(/(^|[^:])\/\/.*$/gm, '$1');
}

/** Resolve a relative specifier from `fromFile` to a known shipped module, or null. */
function resolveSpec(fromFile, spec, known) {
  if (!spec.startsWith('.')) return null; // bare / package import
  const base = resolve(dirname(fromFile), spec);
  const candidates = base.endsWith('.js')
    ? [base.replace(/\.js$/, '.ts'), base.replace(/\.js$/, '.mjs')]
    : [base, `${base}.ts`, `${base}.mjs`, join(base, 'index.ts'), join(base, 'index.mjs')];
  for (const candidate of candidates) if (known.has(candidate)) return candidate;
  return null;
}

/** Analyze `packageDir/src` for static and type-only circular import cycles. */
export function findImportCycles(packageDir = DEFAULT_ROOT) {
  const root = resolve(packageDir);
  const src = join(root, 'src');
  const files = requireScannedFiles(existsSync(src) ? collect(src).sort() : [], root);
  const known = new Set(files);
  const graph = new Map();

  for (const file of files) {
    const code = stripNoise(readFileSync(file, 'utf8'));
    const deps = new Set();
    // `import ... from 'x'` and `export ... from 'x'` (covers `import type`, `export type`).
    for (const match of code.matchAll(/\bfrom\s*['"]([^'"]+)['"]/g)) {
      const target = resolveSpec(file, match[1], known);
      if (target && target !== file) deps.add(target);
    }
    // Side-effect `import 'x';` (require whitespace to avoid matching dynamic `import(`).
    for (const match of code.matchAll(/\bimport\s+['"]([^'"]+)['"]/g)) {
      const target = resolveSpec(file, match[1], known);
      if (target && target !== file) deps.add(target);
    }
    graph.set(file, deps);
  }

  // DFS cycle detection (white/gray/black), recording each distinct cycle once.
  const WHITE = 0;
  const GRAY = 1;
  const BLACK = 2;
  const color = new Map(files.map((file) => [file, WHITE]));
  const stack = [];
  const cycles = [];
  const seen = new Set();

  function visit(node) {
    color.set(node, GRAY);
    stack.push(node);
    for (const dep of graph.get(node) ?? []) {
      if (color.get(dep) === GRAY) {
        const cycle = stack.slice(stack.indexOf(dep)).concat(dep);
        const key = [...cycle].sort().join('|');
        if (!seen.has(key)) {
          seen.add(key);
          cycles.push(cycle.map((entry) => relative(root, entry).replaceAll('\\', '/')));
        }
      } else if (color.get(dep) === WHITE) {
        visit(dep);
      }
    }
    stack.pop();
    color.set(node, BLACK);
  }

  for (const file of files) if (color.get(file) === WHITE) visit(file);
  return { root, files, cycles };
}

function runCli() {
  const explicitDir = optionValue('--package-dir');
  const positional = process.argv
    .slice(2)
    .filter((arg, index, list) => !arg.startsWith('--') && list[index - 1] !== '--package-dir');
  const targets = explicitDir
    ? [explicitDir]
    : positional.length > 0
      ? positional
      : [DEFAULT_ROOT];

  let totalCycles = 0;
  for (const target of targets) {
    const { root, files, cycles } = findImportCycles(target);
    const label = targets.length > 1 ? ` (${relative(process.cwd(), root) || '.'})` : '';
    if (cycles.length > 0) {
      totalCycles += cycles.length;
      console.error(`Found ${cycles.length} circular import(s) among shipped modules${label}:\n`);
      for (const cycle of cycles) {
        console.error('  ' + cycle.join('\n    -> '));
        console.error('');
      }
    } else {
      console.log(`Import-cycle check passed${label}: ${files.length} shipped modules, 0 circular imports.`);
    }
  }

  if (totalCycles > 0) {
    console.error(
      'Break the cycle by extracting the shared symbol into its own leaf module (see tree-item.ts /\n' +
        'emoji-types.ts for the pattern), then re-export it from the original for the public path.',
    );
    process.exitCode = 1;
  }
}

if (isMainModule(import.meta.url)) runCli();
