import assert from 'node:assert/strict';
import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { spawnSync } from 'node:child_process';
import test from 'node:test';
import { checkStylePolicy } from './check-style-policy.mjs';
import { checkTokenReferences } from './check-token-references.mjs';

const checker = fileURLToPath(
  new URL('./check-style-policy.mjs', import.meta.url)
);

function write(root, relative, source) {
  const target = join(root, relative);
  mkdirSync(dirname(target), { recursive: true });
  writeFileSync(target, source);
}

function run(root) {
  return spawnSync(process.execPath, [checker, root], { encoding: 'utf8' });
}

test('allows only the exact path-scoped data-grid compatibility variables', () => {
  const root = mkdtempSync(join(tmpdir(), 'lyra-style-policy-'));
  try {
    const dataGrid = 'src/components/data/data-grid/data-grid.styles.ts';
    write(
      root,
      dataGrid,
      'export const styles = css`\n:host {\n  --accent-color: var(--lr-color-brand);\n}\n`;\n'
    );
    assert.equal(run(root).status, 0);

    write(
      root,
      dataGrid,
      'export const styles = css`\n:host {\n  --accent-color: var(--lr-color-brand);\n  --nineteenth-hook: var(--lr-color-brand);\n}\n`;\n'
    );
    const unlisted = run(root);
    assert.equal(unlisted.status, 1);
    assert.match(unlisted.stderr, /--nineteenth-hook/u);

    write(
      root,
      dataGrid,
      'export const styles = css`\n:host {\n  --accent-color: var(--lr-color-brand);\n}\n`;\n'
    );
    write(
      root,
      'src/components/data/table/table.styles.ts',
      'export const styles = css`\n:host {\n  --accent-color: var(--lr-color-brand);\n}\n`;\n'
    );
    const wrongPath = run(root);
    assert.equal(wrongPath.status, 1);
    assert.match(wrongPath.stderr, /table\.styles\.ts.*--accent-color/u);
  } finally {
    rmSync(root, { recursive: true, force: true });
  }
});

test('requires compatibility variables to resolve through Lyra tokens', () => {
  const root = mkdtempSync(join(tmpdir(), 'lyra-style-policy-'));
  try {
    write(
      root,
      'src/components/data/data-grid/data-grid.styles.ts',
      'export const styles = css`\n:host {\n  --accent-color: currentColor;\n}\n`;\n'
    );
    const result = run(root);
    assert.equal(result.status, 1);
    assert.match(result.stderr, /must resolve through a --lr-\* token/u);
  } finally {
    rmSync(root, { recursive: true, force: true });
  }
});

test('applies raw-value policy to shared internal styles outside token definitions', () => {
  const root = mkdtempSync(join(tmpdir(), 'lyra-style-policy-'));
  try {
    write(
      root,
      'src/components/utility/fixture/fixture.styles.ts',
      "export const styles = css`\n:host { color: var(--lr-color-text); }\n`;\n"
    );
    write(
      root,
      'src/internal/policy-probe.styles.ts',
      "export const styles = css`\n:host { margin-inline-start: 12px; }\n`;\n"
    );

    const result = run(root);
    assert.equal(result.status, 1);
    assert.match(result.stderr, /src\/internal\/policy-probe\.styles\.ts:2: raw dimension literal/u);
  } finally {
    rmSync(root, { recursive: true, force: true });
  }
});

test('allows only the shared container-query threshold definition to use raw dimensions', () => {
  const root = mkdtempSync(join(tmpdir(), 'lyra-style-policy-'));
  try {
    write(
      root,
      'src/internal/container-breakpoints.styles.ts',
      "export const compact = css`(inline-size < 20rem)`;\n"
    );
    assert.equal(run(root).status, 0);

    write(
      root,
      'src/internal/policy-probe.styles.ts',
      "export const styles = css`\n:host { margin-inline-start: 12px; }\n`;\n"
    );
    const result = run(root);
    assert.equal(result.status, 1);
    assert.match(result.stderr, /src\/internal\/policy-probe\.styles\.ts:2: raw dimension literal/u);
  } finally {
    rmSync(root, { recursive: true, force: true });
  }
});

test('rejects documented CSS inputs declared by a component while accepting private defaults', () => {
  const root = mkdtempSync(join(tmpdir(), 'lyra-style-policy-'));
  try {
    const directory = 'src/components/utility/fixture';
    write(
      root,
      `${directory}/fixture.class.ts`,
      `/**\n * @cssprop [--lr-fixture-color=var(--lr-color-brand)] - Paint.\n */\nexport class Fixture {}\n`
    );
    write(
      root,
      `${directory}/fixture.styles.ts`,
      "export const styles = css`\n:host { --lr-fixture-color: var(--lr-color-brand); }\n[part='base'] { color: var(--lr-fixture-color); }\n`;\n"
    );

    const hostDefault = run(root);
    assert.equal(hostDefault.status, 1);
    assert.match(
      hostDefault.stderr,
      /documented CSS custom property.*--lr-fixture-color/u
    );

    write(
      root,
      `${directory}/fixture.styles.ts`,
      "export const styles = css`\n:host { --_lr-fixture-color: var(--lr-color-brand); }\n[part='base'] { color: var(--lr-fixture-color, var(--_lr-fixture-color)); }\n`;\n"
    );
    assert.equal(run(root).status, 0);

    for (const runtimeDeclaration of [
      'return html`<div style="--lr-fixture-color: red"></div>`;',
      `return styleMap({ '--lr-fixture-color': 'red' });`,
      `this.style.setProperty('--lr-fixture-color', 'red');`,
    ]) {
      write(
        root,
        `${directory}/fixture.class.ts`,
        `/**\n * @cssprop [--lr-fixture-color=var(--lr-color-brand)] - Paint.\n */\nexport class Fixture { method() { ${runtimeDeclaration} } }\n`
      );
      const runtimeDefault = run(root);
      assert.equal(runtimeDefault.status, 1);
      assert.match(runtimeDefault.stderr, /runtime code.*--lr-fixture-color/u);
    }
  } finally {
    rmSync(root, { recursive: true, force: true });
  }
});

test('allows typed zero lengths only inside CSS math while still rejecting nonzero design literals', () => {
  const root = mkdtempSync(join(tmpdir(), 'lyra-style-policy-'));
  const target = 'src/internal/math-probe.styles.ts';
  try {
    for (const value of [
      'filter: blur(clamp(0px, var(--lr-theme-surface-blur, 0px), var(--lr-size-1rem)))',
      'min-block-size: max(\n  var(--lr-size-1rem),\n  var(--_lr-density-target-min, 0px)\n)',
      'transform: translate(calc(var(--_lr-offset, 0px) - var(--_lr-padding, 0px)))',
    ]) {
      write(root, target, 'export const styles = css`\n.surface { ' + value + '; }\n`;\n');
      const result = run(root);
      assert.equal(result.status, 0, result.stderr);
    }
    for (const value of ['clamp(0px, 1px, var(--lr-size-1rem))', 'calc(var(--lr-size-1rem) + 0.1px)', 'max(0px, -2rem)', '0px', 'var(--_lr-offset, 0px)']) {
      write(root, target, 'export const styles = css`\n.surface { margin: ' + value + '; }\n`;\n');
      const result = run(root);
      assert.equal(result.status, 1, value);
      assert.match(result.stderr, /raw dimension literal/);
    }
  } finally { rmSync(root, { recursive: true, force: true }); }
});

test('fails when the package holds no stylesheet', () => {
  const root = mkdtempSync(join(tmpdir(), 'lyra-style-policy-'));
  try {
    const result = run(root);
    assert.equal(result.status, 1);
    assert.match(result.stderr, /no \*\.styles\.ts file/u);
  } finally { rmSync(root, { recursive: true, force: true }); }
});

test('judges every declaration of a line, beside an at-rule or another declaration', () => {
  const root = mkdtempSync(join(tmpdir(), 'lyra-style-policy-'));
  const target = 'src/internal/line-probe.styles.ts';
  try {
    for (const [css, finding] of [
      ['@media (max-width: 20rem) { .a { margin: 12px; } }', /raw dimension literal/],
      ['@container (max-width: ${limit}) and (min-width: 10rem) { .a { color: #fff; } }', /raw color literal/],
      ['.a { color: var(--lr-color-text); --stray: var(--lr-color-text); }', /--stray/],
      ['.a { color: var(--lr-color-text); z-index: 4; }', /semantic property/],
      ['.a { container-type: inline-size }', /contain-intrinsic-inline-size/],
      ['.a { container: card / inline-size; }', /contain-intrinsic-inline-size/],
    ]) {
      write(root, target, 'export const styles = css`\n' + css + '\n`;\n');
      const result = run(root);
      assert.equal(result.status, 1, css);
      assert.match(result.stderr, finding, css);
    }
    for (const css of [
      '@media (max-width: 20rem) { .a { margin: var(--lr-space-m); } }',
      '@container card (min-width: 10rem) and\n (max-width: 20rem) { .a { z-index: var(--lr-z); } }',
      '.a { container: card / inline-size; contain-intrinsic-inline-size: var(--lr-size-10rem) }',
      '.a { container: card; }',
    ]) {
      write(root, target, 'export const styles = css`\n' + css + '\n`;\n');
      const result = run(root);
      assert.equal(result.status, 0, result.stderr);
    }
  } finally { rmSync(root, { recursive: true, force: true }); }
});

test('reports a runtime declaration once, however many stylesheets sit beside the class', () => {
  const root = mkdtempSync(join(tmpdir(), 'lyra-style-policy-'));
  const directory = 'src/components/utility/fixture';
  try {
    write(root, `${directory}/fixture.class.ts`, "/** @cssprop --lr-fixture-color - Paint. */\nthis.style.setProperty('--lr-fixture-color', 'red');\n");
    for (const name of ['fixture', 'fixture-extra']) write(root, `${directory}/${name}.styles.ts`, 'export const styles = css`:host {}`;\n');
    assert.equal(run(root).stderr.match(/component runtime code/gu).length, 1);
  } finally { rmSync(root, { recursive: true, force: true }); }
});

test('forced-colors pointer outlines must exclude a keyboard-focused control', () => {
  const root = mkdtempSync(join(tmpdir(), 'lyra-style-policy-'));
  try {
    const file = 'src/components/media/thing/thing.styles.ts';
    const sheet = (rule) => `export const styles = css\`\n[part='x']:focus-visible { outline: var(--lr-focus-ring); }\n@media (forced-colors: active) {\n  ${rule}\n}\n\`;\n`;
    write(root, file, sheet("[part='x']:hover { outline: var(--lr-border-width-thin) solid Highlight; }"));
    const unguarded = run(root);
    assert.equal(unguarded.status, 1);
    assert.match(unguarded.stderr, /thing\.styles\.ts:4: forced-colors pointer-state outline/u);
    for (const guarded of [
      "[part='x']:hover:not(:focus-visible) { outline: var(--lr-border-width-thin) solid Highlight; }",
      "[part='x']:where(:hover:not(:disabled, :focus-visible)) { outline-color: Highlight; }",
      "[part='x']:hover { background: Highlight; }",
    ]) {
      write(root, file, sheet(guarded));
      assert.equal(run(root).status, 0, guarded);
    }
  } finally {
    rmSync(root, { recursive: true, force: true });
  }
});

test('a compound transition token never lands in a duration property', () => {
  const root = mkdtempSync(join(tmpdir(), 'lyra-style-policy-'));
  try {
    const file = 'src/components/media/thing/thing.styles.ts';
    write(root, file, 'export const styles = css`\n[part="x"] { transition-duration: var(--lr-transition-fast); }\n`;\n');
    const compound = run(root);
    assert.equal(compound.status, 1);
    assert.match(compound.stderr, /thing\.styles\.ts:2: .*duration/u);
    write(root, file, 'export const styles = css`\n[part="x"] { transition-duration: var(--lr-duration-fast); transition: var(--lr-transition-fast); }\n`;\n');
    assert.equal(run(root).status, 0);
  } finally {
    rmSync(root, { recursive: true, force: true });
  }
});

test('a companion package without src/components is checked from src', () => {
  const root = mkdtempSync(join(tmpdir(), 'lyra-style-policy-'));
  try {
    write(root, 'src/thing.styles.ts', 'export const styles = css`\n:host { color: #fff; }\n`;\n');
    const raw = run(root);
    assert.equal(raw.status, 1);
    assert.match(raw.stderr, /thing\.styles\.ts:2: raw color literal/u);
  } finally {
    rmSync(root, { recursive: true, force: true });
  }
});

test('a transition token is never paired with a second timing function in one shorthand item', () => {
  const root = mkdtempSync(join(tmpdir(), 'lyra-style-policy-'));
  try {
    const file = 'src/components/media/thing/thing.styles.ts';
    const sheet = (value) => `export const styles = css\`\n[part="x"] { ${value} }\n\`;\n`;
    for (const bad of [
      'animation: lr-spin var(--lr-transition-fast) infinite linear;',
      'transition: opacity var(--lr-transition-fast) var(--lr-easing-standard);',
    ]) {
      write(root, file, sheet(bad));
      const result = run(root);
      assert.equal(result.status, 1, bad);
      assert.match(result.stderr, /thing\.styles\.ts:2: .*timing function/u, bad);
    }
    for (const good of [
      'animation: lr-spin var(--lr-duration-fast) linear infinite;',
      'transition: opacity var(--lr-transition-fast), transform var(--lr-duration-base) ease-out;',
      'animation: var(--_lr-motion-animation, lr-pulse var(--lr-transition-ambient) infinite);',
    ]) {
      write(root, file, sheet(good));
      assert.equal(run(root).status, 0, good);
    }
  } finally {
    rmSync(root, { recursive: true, force: true });
  }
});

test('the duration rule reads a whole declaration and only flags compound transition tokens', () => {
  const root = mkdtempSync(join(tmpdir(), 'lyra-style-policy-'));
  try {
    const file = 'src/components/media/thing/thing.styles.ts';
    write(root, file, 'export const styles = css`\n[part="x"] {\n  transition-duration: var(\n    --_lr-motion-duration,\n    var(--lr-transition-fast)\n  );\n}\n`;\n');
    const multiLine = run(root);
    assert.equal(multiLine.status, 1, 'a multi-line duration declaration is read whole');
    assert.match(multiLine.stderr, /thing\.styles\.ts:3: compound transition token in a duration property/u);
    write(root, file, 'export const styles = css`\n[part="x"] { animation-duration: var(--lr-animation-duration, 300ms); }\n`;\n');
    assert.equal(run(root).status, 0, '--lr-animation-duration is a plain duration');
    write(root, file, 'export const styles = css`\n:host {\n  --_lr-x-show-duration: var(\n    --show-duration,\n    var(--lr-transition-base)\n  );\n}\n`;\n');
    assert.equal(run(root).status, 0, 'a custom property is judged where it is used, not by its name');
  } finally {
    rmSync(root, { recursive: true, force: true });
  }
});

test('scans extracted non-class runtime helper modules for documented CSS property writes', () => {
  const root = mkdtempSync(join(tmpdir(), 'lyra-style-policy-'));
  try {
    const directory = 'src/components/utility/fixture';
    write(
      root,
      `${directory}/fixture.class.ts`,
      '/**\n * @cssprop [--lr-fixture-color=var(--lr-color-brand)] - Paint.\n */\nexport class Fixture {}\n',
    );
    write(
      root,
      `${directory}/fixture.styles.ts`,
      "export const styles = css`\n[part='base'] { color: var(--lr-fixture-color, var(--lr-color-brand)); }\n`;\n",
    );
    write(
      root,
      `${directory}/fixture-shared.ts`,
      "export function paint(el) { el.style.setProperty('--lr-fixture-color', 'red'); }\n",
    );
    write(
      root,
      `${directory}/fixture.test.ts`,
      "el.style.setProperty('--lr-fixture-color', 'red');\n",
    );

    const unexempt = run(root);
    assert.equal(unexempt.status, 1);
    assert.match(unexempt.stderr, /fixture-shared\.ts:1:.*--lr-fixture-color/u);
    assert.doesNotMatch(unexempt.stderr, /fixture\.test\.ts/u);

    const exempted = checkStylePolicy(root, {
      exemptions: new Set(['utility/fixture/fixture-shared.ts:--lr-fixture-color']),
      checkStaleExemptions: true,
    });
    assert.deepEqual(exempted.findings, []);
  } finally {
    rmSync(root, { recursive: true, force: true });
  }
});

test('flags stale runtime CSS property declaration exemptions', () => {
  const root = mkdtempSync(join(tmpdir(), 'lyra-style-policy-'));
  try {
    const directory = 'src/components/utility/fixture';
    write(
      root,
      `${directory}/fixture.class.ts`,
      '/**\n * @cssprop [--lr-fixture-color=var(--lr-color-brand)] - Paint.\n */\nexport class Fixture {}\n',
    );
    write(
      root,
      `${directory}/fixture.styles.ts`,
      "export const styles = css`\n[part='base'] { color: var(--lr-fixture-color, var(--lr-color-brand)); }\n`;\n",
    );
    const result = checkStylePolicy(root, {
      exemptions: new Set(['utility/fixture/fixture-shared.ts:--lr-fixture-color']),
      checkStaleExemptions: true,
    });
    assert.equal(result.findings.length, 1);
    assert.match(result.findings[0], /stale classCssPropertyDeclarationExemptions entry.*fixture-shared\.ts:--lr-fixture-color/u);
  } finally {
    rmSync(root, { recursive: true, force: true });
  }
});

test('component motion rules must reach preferences set on an ancestor', () => {
  const root = mkdtempSync(join(tmpdir(), 'lyra-motion-policy-'));
  try {
    const file = 'src/components/utility/fixture/fixture.styles.ts';
    write(root, file, [
      ':host([data-lr-motion="reduce"]) { animation: none; }',
      ':host(',
      '  :where([data-lr-motion])',
      ') { animation: none; }',
      '/* :host([data-lr-motion]) */',
      ':host([hidden]) { display: none; }',
      ':host([open]) [data-lr-motion] { display: block; }',
      ':host { animation: var(--_lr-motion-animation, none); }',
    ].join('\n'));
    const { findings } = checkStylePolicy(root);
    assert.equal(findings.length, 2);
    assert.match(findings[0], /:1:.*data-lr-motion/u);
    assert.match(findings[1], /:2:.*data-lr-motion/u);
  } finally {
    rmSync(root, { recursive: true, force: true });
  }
});

test('private style tokens must be declared or have a fallback, even inside another fallback', () => {
  const root = mkdtempSync(join(tmpdir(), 'lyra-token-references-'));
  try {
    write(root, 'src/shared.css', ':root { --_lr-css: inherit; }');
    write(root, 'src/fixture.ts', [
      "this.style.setProperty('--_lr-runtime', 'inherit');",
      "styleMap({ '--_lr-map': 'inherit' });",
      "styles['--_lr-assigned'] = 'inherit';",
      "if (styles['--_lr-missing'] === 'inherit') return;",
    ].join('\n'));
    write(root, 'src/fixture.test.ts', "this.style.setProperty('--_lr-missing', 'inherit');");
    write(root, 'src/fixture.styles.ts', [
      ':host { --_lr-local: inherit; }',
      'color: var(--_lr-missing);',
      'border-radius: var(--lr-radius, var(',
      '  --_lr-missing-radius));',
      'margin: var(--_lr-optional, inherit);',
      'padding: var(--_lr-css) var(--_lr-runtime) var(--_lr-map) var(--_lr-local);',
      'width: var(--_lr-assigned);',
    ].join('\n'));
    const { findings } = checkTokenReferences(root);
    assert.equal(findings.length, 2);
    assert.match(findings[0], /:2: --_lr-missing /u);
    assert.match(findings[1], /:3: --_lr-missing-radius /u);
  } finally {
    rmSync(root, { recursive: true, force: true });
  }
});
