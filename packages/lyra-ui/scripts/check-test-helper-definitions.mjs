import { readFileSync, readdirSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { isMainModule } from './is-main-module.mjs';

const packageDir = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const SHARED = 'resolvedInShadow|resolveInShadow|nextFrame|twoFrames|glyphRect|sinkTexts|enterForcedColors|stubClipboard|withClipboard|roundedCenterOf';
// A declaration, or a `const`/`let` bound to a function, an arrow function, or a one-parameter arrow.
const LOCAL_HELPER = new RegExp(
  `\\bfunction\\s+(${SHARED})\\s*\\(|\\b(?:const|let)\\s+(${SHARED})\\s*(?::[^=;]+)?=\\s*(?:async\\s*)?(?:\\(|function\\b|[A-Za-z_$][\\w$]*\\s*=>)`,
  'g',
);
const specialized = new Set([
  // The shared helpers themselves.
  'test/announcements.ts:sinkTexts',
  'test/frames.ts:nextFrame',
  'test/frames.ts:twoFrames',
  'test/geometry.ts:glyphRect',
  'test/shadow-style.ts:resolvedInShadow',
  'test/wtr-media.ts:enterForcedColors',
  'test/clipboard.ts:stubClipboard',
  'test/clipboard.ts:withClipboard',
  'test/geometry.ts:roundedCenterOf',
  // Same-named helpers that do something else.
  'test/table.ts:sinkTexts', // re-exports the polite-region reader under the shared name
  'src/styles/tokens-root.test.ts:enterForcedColors', // checks the media query the style block keys on
  'src/components/data/gantt/gantt-pointer.test.ts:nextFrame', // bypasses the stubbed requestAnimationFrame it counts
  'src/components/conversation/chat-composer/chat-composer.test.ts:glyphRect', // the send glyph inside its button
  'src/components/retrieval/knowledge-graph-explorer/knowledge-graph-explorer.test.ts:sinkTexts',
  'src/components/layout/app-rail/app-rail-sidebar.test.ts:resolvedInShadow',
  'src/components/layout/app-rail/app-rail-mobile-shadow.test.ts:resolvedInShadow',
  'src/components/layout/app-rail/app-rail.test.ts:resolvedInShadow',
  'src/components/forms/locale-picker/locale-picker-managed-popup-overlay.test.ts:resolvedInShadow',
  'src/components/conversation/chat-composer/chat-composer.test.ts:resolveInShadow',
  'src/components/conversation/message-feedback/message-feedback.test.ts:resolveInShadow',
]);

// Raw mouse commands bypass test/wtr-mouse.ts: its reset does not know about their held buttons, and
// the raw reset releases idle buttons (a middle release pastes the primary selection on Linux).
const DIRECT_MOUSE_IMPORT = /\bimport\s*\{([^}]*)\}\s*from\s*['"]@web\/test-runner-commands['"]/g;
const MOUSE_COMMANDS = new Set(['sendMouse', 'resetMouse']);

export function directMouseImports(source, file) {
  return Array.from(source.matchAll(DIRECT_MOUSE_IMPORT), (match) =>
    match[1].split(',').map((name) => name.trim().split(/\s+as\s+/u)[0]).filter((name) => MOUSE_COMMANDS.has(name)))
    .flat()
    .map((name) => `${file}:${name} from @web/test-runner-commands`);
}

/** A test file that moves or presses the mouse must reset it, or a failure leaks the pointer into later tests. */
export function missingMouseReset(source, file) {
  // Shared helpers leave the reset to the test file that calls them.
  if (!file.endsWith('.test.ts') || !/\b(?:sendMouse|hoverUntilMatched)\(/u.test(source)) return [];
  return /\bresetMouse\b/u.test(source) ? [] : [`${file}: moves the mouse but never calls resetMouse()`];
}

export function localHelperDefinitions(source, file) {
  return Array.from(source.matchAll(LOCAL_HELPER), match => `${file}:${match[1] ?? match[2]}`);
}

function testFiles(dir, suffix, prefix = '') {
  const files = [];
  for (const item of readdirSync(dir, { withFileTypes: true })) {
    const relative = path.posix.join(prefix, item.name);
    if (item.isDirectory()) files.push(...testFiles(path.join(dir, item.name), suffix, relative));
    else if (item.name.endsWith(suffix)) files.push(relative);
  }
  return files;
}

export function checkTestHelperDefinitions(root = packageDir) {
  return [...testFiles(path.join(root, 'src'), '.test.ts', 'src'), ...testFiles(path.join(root, 'test'), '.ts', 'test')]
    .flatMap((file) => {
      const source = readFileSync(path.join(root, file), 'utf8');
      return [...localHelperDefinitions(source, file), ...directMouseImports(source, file), ...missingMouseReset(source, file)];
    })
    .filter(definition => !specialized.has(definition));
}

if (isMainModule(import.meta.url)) {
  const unexpected = checkTestHelperDefinitions();
  if (unexpected.length) {
    process.stderr.write(`Use the shared test helpers (test/frames.ts, test/wtr-mouse.ts, ...) instead of:\n${unexpected.join('\n')}\n`);
    process.exitCode = 1;
  }
}
