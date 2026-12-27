// Fails on a `var(--lr-…)` or `var(--_lr-…)` that names a token nothing ever declares AND supplies no fallback.
// This is invisible to every other tool in the repo. The CSS parses, the manifest is happy, the
// type checker has nothing to say — but at computed-value time the whole declaration is dropped and
// the property silently keeps whatever it inherited. Two components shipped a `color:` that never
// applied because the token was `--lr-color-text-muted` and the real name is `--lr-color-text-quiet`.
// A reference WITH a fallback (`var(--lr-x, 1rem)`) is fine by construction: that is the documented
// way a component publishes a consumer-settable knob it also gives a default for.
// A reference with no fallback is fine only when something declares the name. That includes
// declarations the component makes at runtime for a per-instance computed value — via
// `style.setProperty('--lr-x', …)`, a Lit `styleMap({ '--lr-x': … })`, or a documented
// `@cssprop [--lr-x]` the component sets inline itself. All three count, so the scan covers `.ts`
// sources as well as stylesheets.
// Test-only declarations cannot supply a missing production default.
// Run: node scripts/check-token-references.mjs

import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { walk } from './lib/fs-walk.mjs';
import { isMainModule } from './is-main-module.mjs';

export function checkTokenReferences(packageDir) {
  const sources = walk(path.join(packageDir, 'src')).filter((file) =>
    (file.endsWith('.ts') || file.endsWith('.css')) && !file.endsWith('.test.ts'));
  const theme = path.join(packageDir, 'theme.css');
  if (fs.existsSync(theme)) sources.push(theme);

  const declared = new Set();
  const references = [];
  for (const file of sources) {
    const source = fs.readFileSync(file, 'utf8');
    // Public tokens can be supplied through documented runtime hooks.
    for (const match of source.matchAll(/@cssprop\s+\[?(--lr-[a-z0-9-]+)/g)) declared.add(match[1]);
    const text = source.replace(/\/\*[\s\S]*?\*\//g, (comment) => comment.replace(/[^\n]/g, ' '));
    for (const match of text.matchAll(/(--_?lr-[a-z0-9-]+)\s*:/g)) declared.add(match[1]);
    for (const match of text.matchAll(/setProperty\(\s*['"`](--_?lr-[a-z0-9-]+)['"`]/g)) declared.add(match[1]);
    // A styleMap can be built with literal keys or assigned one property at a time.
    for (const match of text.matchAll(/['"`](--_?lr-[a-z0-9-]+)['"`]\s*:/g)) declared.add(match[1]);
    for (const match of text.matchAll(/\[\s*['"`](--_?lr-[a-z0-9-]+)['"`]\s*\]\s*=(?!=|>)/g)) declared.add(match[1]);

    // A terminal var() can span lines and can itself be another token's fallback.
    let line = 1;
    let offset = 0;
    for (const match of text.matchAll(/var\(\s*(--_?lr-[a-z0-9-]+)\s*\)/g)) {
      line += text.slice(offset, match.index).split('\n').length - 1;
      offset = match.index;
      references.push({ file, line, token: match[1] });
    }
  }

  const findings = references.filter(({ token }) => !declared.has(token)).map(({ file, line, token }) =>
    `${path.relative(packageDir, file)}:${line}: ${token} is never declared and has no fallback, so this declaration is dropped at runtime`);
  return { declared, findings };
}

if (isMainModule(import.meta.url)) {
  const { declared, findings } = checkTokenReferences(path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..'));
  if (findings.length) {
    console.error(`Token-reference contract failed with ${findings.length} finding(s):`);
    for (const finding of findings) console.error(`- ${finding}`);
    console.error('\nEither correct the token name, declare it, or give the reference a fallback.');
    process.exitCode = 1;
  } else {
    console.log(`Token-reference contract passed: every no-fallback var() resolves (${declared.size} declared tokens).`);
  }
}
