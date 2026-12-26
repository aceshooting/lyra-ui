import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { test } from 'node:test';
import {
  analyzeForcedColorsContrast,
  analyzeForcedColorsStylesheet,
} from './check-forced-colors-contrast.mjs';

test('flags higher-specificity :hover and :active rules overriding forcedColorsPart Highlight fill', () => {
  const source = `
    import { css } from 'lit';
    import { forcedColorsPart } from '../../../internal/forced-colors.styles.js';
    export const styles = css\`
      [part="item"]:hover:not(:disabled) {
        background: var(--lr-color-brand-quiet);
      }
      [part="item"]:active:not(:disabled) {
        background: var(--lr-color-brand-quiet);
      }
      \${forcedColorsPart('[part="item"][aria-selected="true"]')}
    \`;
  `;
  const { findings } = analyzeForcedColorsStylesheet(source, 'demo.styles.ts');
  assert.equal(findings.length, 2);
  assert.match(findings[0].message, /higher specificity \(0,3,0\) > \(0,2,0\)/);
  assert.match(findings[0].message, /:hover/);
  assert.match(findings[1].message, /:active/);
});

test('flags later equal-specificity :hover rule overriding an earlier forced-colors rule', () => {
  const source = `
    import { css } from 'lit';
    export const styles = css\`
      @media (forced-colors: active) {
        [part="item"][aria-selected="true"] {
          forced-color-adjust: none;
          background-color: Highlight;
          color: HighlightText;
        }
      }
      [part="item"]:hover {
        background-color: var(--lr-color-surface-container);
      }
    \`;
  `;
  const { findings } = analyzeForcedColorsStylesheet(source, 'order.styles.ts');
  assert.equal(findings.length, 1);
  assert.match(findings[0].message, /later equal specificity \(0,2,0\)/);
});

test('flags higher-specificity :hover overriding a forced-color-adjust: none rule', () => {
  const source = `
    import { css } from 'lit';
    export const styles = css\`
      [part="chip"][data-selected]:hover {
        background: var(--lr-color-brand-quiet);
      }
      @media (forced-colors: active) {
        [part="chip"][data-selected] {
          forced-color-adjust: none;
          background: Highlight;
          color: HighlightText;
        }
      }
    \`;
  `;
  const { findings } = analyzeForcedColorsStylesheet(source, 'adjust.styles.ts');
  assert.equal(findings.length, 1);
});

test('passes when :where() keeps hover specificity below or equal-before the forced-colors rule', () => {
  const source = `
    import { css } from 'lit';
    import { forcedColorsPart } from '../../../internal/forced-colors.styles.js';
    export const styles = css\`
      [part~="page-current"]:where(:hover):where(:not(:disabled)) {
        background: var(--lr-color-brand);
      }
      \${forcedColorsPart('[part~="page-current"]')}
    \`;
  `;
  const { findings } = analyzeForcedColorsStylesheet(source, 'where-safe.styles.ts');
  assert.deepEqual(findings, []);
});

test('passes when a covering @media (forced-colors: active) hover/active rule restores Highlight', () => {
  const source = `
    import { css } from 'lit';
    import { forcedColorsPart } from '../../../internal/forced-colors.styles.js';
    export const styles = css\`
      [part="item"]:hover:not(:disabled) {
        background: var(--lr-color-brand-quiet);
        @media (forced-colors: active) {
          forced-color-adjust: none;
          background: Highlight;
          color: HighlightText;
        }
      }
      \${forcedColorsPart('[part="item"][aria-selected="true"]:not(:disabled)')}
    \`;
  `;
  const { findings } = analyzeForcedColorsStylesheet(source, 'covered.styles.ts');
  assert.deepEqual(findings, []);
});

test('ignores mutually exclusive state negations, distinct parts, and unrelated ancestor controls', () => {
  const source = `
    import { css } from 'lit';
    import { forcedColorsPart } from '../../../internal/forced-colors.styles.js';
    export const styles = css\`
      [part="segment"]:hover:not([aria-checked="true"]) {
        background: var(--lr-color-brand-quiet);
      }
      [part="close"]:hover:not(:disabled) {
        background: var(--lr-color-brand-quiet);
      }
      [part="toolbar"] button:hover:not(:disabled) {
        background: var(--lr-color-brand-quiet);
      }
      [part~="day"]:hover:not(:disabled) {
        background: var(--lr-color-brand-quiet);
      }
      \${forcedColorsPart('[part="segment"][aria-checked="true"]')}
      @media (forced-colors: active) {
        :is([part~="bar"], [part~="milestone"]) {
          forced-color-adjust: none;
        }
        [part~="day-disabled"] {
          forced-color-adjust: none;
          color: GrayText;
        }
      }
    \`;
  `;
  const { findings } = analyzeForcedColorsStylesheet(source, 'exclusive.styles.ts');
  assert.deepEqual(findings, []);
});

test('accepts a covering rule that removes the fill, except under HighlightText', () => {
  const findings = (color) => analyzeForcedColorsStylesheet(`
    import { css } from 'lit';
    export const styles = css\`
      [part="mark"]:hover { background: var(--lr-color-brand-quiet); }
      @media (forced-colors: active) {
        [part="mark"] { background: transparent; forced-color-adjust: none; ${color} }
        [part="mark"]:hover { background: transparent; }
      }
    \`;
  `, 'transparent.styles.ts').findings.length;
  assert.equal(findings('color: CanvasText;'), 0);
  assert.equal(findings('color: HighlightText;'), 1);
});

test('honours inline forced-colors-contrast-ok opt-out comments', () => {
  const source = `
    import { css } from 'lit';
    import { forcedColorsPart } from '../../../internal/forced-colors.styles.js';
    export const styles = css\`
      /* forced-colors-contrast-ok: intentional transparent surface with separate border indicator */
      [part="item"]:hover:not(:disabled) {
        background: var(--lr-color-brand-quiet);
      }
      \${forcedColorsPart('[part="item"][aria-selected="true"]')}
    \`;
  `;
  const { findings } = analyzeForcedColorsStylesheet(source, 'opt-out.styles.ts');
  assert.deepEqual(findings, []);
});

test('analyzeForcedColorsContrast filters entries recorded in an optional baseline file', () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'fc-contrast-'));
  try {
    const stylesDir = path.join(dir, 'src', 'components', 'demo');
    fs.mkdirSync(stylesDir, { recursive: true });
    fs.writeFileSync(
      path.join(stylesDir, 'demo.styles.ts'),
      `
        import { css } from 'lit';
        import { forcedColorsPart } from '../../../internal/forced-colors.styles.js';
        export const styles = css\`
          [part="item"]:hover:not(:disabled) { background: var(--lr-color-brand-quiet); }
          \${forcedColorsPart('[part="item"][aria-selected="true"]')}
        \`;
      `,
    );
    const full = analyzeForcedColorsContrast({ packageDir: dir });
    assert.equal(full.findings.length, 1);

    const baselinePath = path.join(dir, 'baseline.json');
    const key = `${full.findings[0].file}:${full.findings[0].hoverSelector}=>${full.findings[0].forcedColorsSelector}`;
    fs.writeFileSync(baselinePath, JSON.stringify([key]));
    const filtered = analyzeForcedColorsContrast({ packageDir: dir, baselinePath });
    assert.equal(filtered.findings.length, 0);
    assert.equal(filtered.stats.totalFindings, 1);
  } finally {
    fs.rmSync(dir, { recursive: true, force: true });
  }
});

test('flags forced-colors Highlight fills that omit forced-color-adjust: none', () => {
  const missing = analyzeForcedColorsStylesheet(`
    import { css } from 'lit';
    export const styles = css\`
      @media (forced-colors: active) {
        [part="tab"][aria-selected="true"] {
          background-color: Highlight;
          color: HighlightText;
        }
      }
    \`;
  `, 'missing-adjust.styles.ts');
  assert.equal(missing.findings.length, 1);
  assert.equal(missing.findings[0].rule, 'missing-forced-color-adjust');

  const covered = analyzeForcedColorsStylesheet(`
    import { css } from 'lit';
    export const styles = css\`
      @media (forced-colors: active) {
        [part="tab"][aria-selected="true"] {
          forced-color-adjust: none;
          background-color: Highlight;
          color: HighlightText;
        }
      }
    \`;
  `, 'has-adjust.styles.ts');
  assert.deepEqual(covered.findings, []);
});

test('rejects foreground-blind forced-colors hover restoration (Canvas without resetting HighlightText)', () => {
  const broken = analyzeForcedColorsStylesheet(`
    import { css } from 'lit';
    export const styles = css\`
      [part="item"]:hover {
        background: var(--lr-color-brand-quiet);
        @media (forced-colors: active) {
          background: Canvas;
        }
      }
      @media (forced-colors: active) {
        [part="item"] {
          forced-color-adjust: none;
          background: Highlight;
          color: HighlightText;
        }
      }
    \`;
  `, 'fg-blind.styles.ts');
  assert.equal(broken.findings.filter((f) => f.rule === 'pointer-override').length, 1);

  const fixed = analyzeForcedColorsStylesheet(`
    import { css } from 'lit';
    export const styles = css\`
      [part="item"]:hover {
        background: var(--lr-color-brand-quiet);
        @media (forced-colors: active) {
          background: Canvas;
          color: CanvasText;
        }
      }
      @media (forced-colors: active) {
        [part="item"] {
          forced-color-adjust: none;
          background: Highlight;
          color: HighlightText;
        }
      }
    \`;
  `, 'fg-restored.styles.ts');
  assert.deepEqual(fixed.findings, []);
});

test('flags disabled controls conflicting with forced-colors Highlight or leaving GrayText on Highlight', () => {
  const unexcluded = analyzeForcedColorsStylesheet(`
    import { css } from 'lit';
    import { forcedColorsPart } from '../../../internal/forced-colors.styles.js';
    export const styles = css\`
      [part="item"]:disabled { opacity: 0.5; }
      \${forcedColorsPart('[part="item"][aria-selected="true"]')}
    \`;
  `, 'disabled-conflict.styles.ts');
  assert.ok(unexcluded.findings.some((f) => f.rule === 'disabled-highlight-conflict'));

  const grayOnHighlight = analyzeForcedColorsStylesheet(`
    import { css } from 'lit';
    import { forcedColorsPart } from '../../../internal/forced-colors.styles.js';
    export const styles = css\`
      \${forcedColorsPart('[part="item"][aria-selected="true"]')}
      @media (forced-colors: active) {
        [part="item"][aria-selected="true"]:disabled {
          color: GrayText;
        }
      }
    \`;
  `, 'gray-on-highlight.styles.ts');
  assert.ok(grayOnHighlight.findings.some((f) => f.rule === 'disabled-highlight-conflict' && /GrayText on Highlight/.test(f.message)));

  const safeExcluded = analyzeForcedColorsStylesheet(`
    import { css } from 'lit';
    import { forcedColorsPart } from '../../../internal/forced-colors.styles.js';
    export const styles = css\`
      [part="item"]:disabled { opacity: 0.5; }
      \${forcedColorsPart('[part="item"][aria-selected="true"]:not(:disabled)')}
      @media (forced-colors: active) {
        [part="item"]:disabled { background: Canvas; color: GrayText; }
      }
    \`;
  `, 'disabled-safe.styles.ts');
  assert.deepEqual(safeExcluded.findings, []);
});

test('flags descendant color leaks under inherited forced-color-adjust: none Highlight parents', () => {
  const rawLeak = analyzeForcedColorsStylesheet(`
    import { css } from 'lit';
    import { forcedColorsPart } from '../../../internal/forced-colors.styles.js';
    export const styles = css\`
      [part="row"] [part="meta"] { color: var(--lr-color-text-quiet); }
      \${forcedColorsPart('[part="row"][aria-selected="true"]')}
    \`;
  `, 'descendant-leak.styles.ts');
  assert.ok(rawLeak.findings.some((f) => f.rule === 'descendant-forced-color-leak'));

  const canvasTextLeak = analyzeForcedColorsStylesheet(`
    import { css } from 'lit';
    import { forcedColorsPart } from '../../../internal/forced-colors.styles.js';
    export const styles = css\`
      \${forcedColorsPart('[part="row"][aria-selected="true"]')}
      @media (forced-colors: active) {
        [part="row"][aria-selected="true"] [part="meta"] { color: CanvasText; }
      }
    \`;
  `, 'descendant-fc-leak.styles.ts');
  assert.ok(canvasTextLeak.findings.some((f) => f.rule === 'descendant-forced-color-leak'));

  const restored = analyzeForcedColorsStylesheet(`
    import { css } from 'lit';
    import { forcedColorsPart } from '../../../internal/forced-colors.styles.js';
    export const styles = css\`
      [part="row"] [part="meta"] { color: var(--lr-color-text-quiet); }
      \${forcedColorsPart('[part="row"][aria-selected="true"]')}
      @media (forced-colors: active) {
        [part="row"][aria-selected="true"] [part="meta"] { color: inherit; }
      }
    \`;
  `, 'descendant-restored.styles.ts');
  assert.deepEqual(restored.findings, []);
});

test('flags interactive stylesheets with zero forced-colors rules and accepts expanded outline helpers', () => {
  const zeroFc = analyzeForcedColorsStylesheet(`
    import { css } from 'lit';
    export const styles = css\`
      [part="btn"] { cursor: pointer; background: var(--lr-color-surface); }
      [part="btn"]:hover { background: var(--lr-color-brand-quiet); }
    \`;
  `, 'zero-fc.styles.ts');
  assert.equal(zeroFc.findings.length, 1);
  assert.equal(zeroFc.findings[0].rule, 'missing-forced-colors-rules');

  const withHelper = analyzeForcedColorsStylesheet(`
    import { css } from 'lit';
    export const styles = css\`
      [part="btn"] { cursor: pointer; background: var(--lr-color-surface); }
      [part="btn"]:hover { background: var(--lr-color-brand-quiet); }
      \${forcedColorsInteractiveOutline('[part="btn"]:not(:disabled)')}
    \`;
  `, 'helper-fc.styles.ts');
  assert.deepEqual(withHelper.findings, []);
});

test('analyzeForcedColorsContrast scans companion src/ roots when src/components is absent', () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'fc-companion-'));
  try {
    const srcDir = path.join(dir, 'src', 'editor');
    fs.mkdirSync(srcDir, { recursive: true });
    fs.writeFileSync(
      path.join(srcDir, 'toolbar.styles.ts'),
      `
        import { css } from 'lit';
        export const styles = css\`
          button { cursor: pointer; }
          button:hover { background: var(--lr-color-brand-quiet); }
        \`;
      `,
    );
    const result = analyzeForcedColorsContrast({ packageDir: dir });
    assert.equal(result.stats.files, 1);
    assert.equal(result.findings.length, 1);
    assert.equal(result.findings[0].rule, 'missing-forced-colors-rules');
  } finally {
    fs.rmSync(dir, { recursive: true, force: true });
  }
});
