import assert from 'node:assert/strict';
import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { spawnSync } from 'node:child_process';
import test from 'node:test';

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
