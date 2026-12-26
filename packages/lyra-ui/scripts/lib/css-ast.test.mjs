import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { test } from 'node:test';
import { fileURLToPath } from 'node:url';
import {
  compareSpecificity,
  computeSelectorSpecificity,
  formatSpecificity,
  parseCssRules,
  parseStylesheetFile,
} from './css-ast.mjs';
import { walk } from './fs-walk.mjs';

const packageDir = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../..');

test('computeSelectorSpecificity implements Selectors Level 4 rules', () => {
  assert.deepEqual(computeSelectorSpecificity('*'), [0, 0, 0]);
  assert.deepEqual(computeSelectorSpecificity('button'), [0, 0, 1]);
  assert.deepEqual(computeSelectorSpecificity('.item'), [0, 1, 0]);
  assert.deepEqual(computeSelectorSpecificity('[part="item"]'), [0, 1, 0]);
  assert.deepEqual(computeSelectorSpecificity('#root'), [1, 0, 0]);
  assert.deepEqual(computeSelectorSpecificity('[part="item"]:hover:not(:disabled)'), [0, 3, 0]);
  assert.deepEqual(computeSelectorSpecificity('[part="item"]:where(:hover):where(:not(:disabled))'), [0, 1, 0]);
  assert.deepEqual(computeSelectorSpecificity(':where(#id.cls[attr]:hover)'), [0, 0, 0]);
  assert.deepEqual(computeSelectorSpecificity(':is(div, [aria-selected="true"], #x)'), [1, 0, 0]);
  assert.deepEqual(computeSelectorSpecificity(':host'), [0, 1, 0]);
  assert.deepEqual(computeSelectorSpecificity(':host([selected]) [part~="item"]'), [0, 3, 0]);
  assert.deepEqual(computeSelectorSpecificity(':host(:is([aria-selected="true"], [aria-checked="true"])) [part~="item"]'), [0, 3, 0]);
  assert.deepEqual(computeSelectorSpecificity('div::part(row):hover'), [0, 1, 2]);
  assert.deepEqual(computeSelectorSpecificity('::slotted(button.primary)'), [0, 1, 2]);
  assert.deepEqual(computeSelectorSpecificity('li:nth-child(2n+1 of .active, #special)'), [1, 1, 1]);
  assert.deepEqual(computeSelectorSpecificity(':host(:state(checked)) [part="control"]'), [0, 3, 0]);
});

test('compareSpecificity and formatSpecificity order tuples lexicographically', () => {
  assert.equal(compareSpecificity([0, 2, 0], [0, 1, 9]), 1);
  assert.equal(compareSpecificity([0, 2, 0], [0, 2, 0]), 0);
  assert.equal(compareSpecificity([0, 2, 0], [1, 0, 0]), -1);
  assert.equal(formatSpecificity([0, 3, 1]), '(0,3,1)');
});

test('parseCssRules flattens @media blocks and nested @media inside rules', () => {
  const css = `
    [part="item"]:hover {
      background: var(--lr-color-brand-quiet);
      @media (forced-colors: active) {
        background: Highlight;
        color: HighlightText;
      }
    }
    @media (forced-colors: active) {
      [part="item"][aria-selected="true"] {
        background-color: Highlight;
        color: HighlightText;
      }
    }
  `;
  const rules = parseCssRules(css);
  assert.equal(rules.length, 3);
  assert.equal(rules[0].inForcedColors, false);
  assert.equal(rules[1].inForcedColors, true);
  assert.equal(rules[1].selector, '[part="item"]:hover');
  assert.deepEqual(rules[1].specificity, [0, 2, 0]);
  assert.equal(rules[2].inForcedColors, true);
  assert.deepEqual(rules[2].specificity, [0, 2, 0]);
});

test('parseStylesheetFile expands forcedColorsPart, forcedColorsSelected, and preserves line numbers', () => {
  const source = [
    "import { css } from 'lit';",
    "import { forcedColorsPart } from '../../../internal/forced-colors.styles.js';",
    '',
    'export const styles = css`',
    '  [part="item"]:hover:not(:disabled) {',
    "    background: var(--lr-item-hover-bg, ${hoverFill('var(--lr-color-surface)')});",
    '  }',
    '  ${forcedColorsPart(',
    "    '[part=\"item\"][aria-selected=\"true\"]',",
    '  )}',
    '  [part="after"] {',
    '    color: var(--lr-color-text);',
    '  }',
    '`;',
  ].join('\n');

  const { rules } = parseStylesheetFile(source, 'sample.styles.ts');
  const hoverRule = rules.find((rule) => !rule.inForcedColors && rule.selector.includes(':hover'));
  const fcRule = rules.find((rule) => rule.inForcedColors);
  const afterRule = rules.find((rule) => rule.selector.includes('after'));

  assert.ok(hoverRule);
  assert.equal(hoverRule.line, 5);
  assert.deepEqual(hoverRule.specificity, [0, 3, 0]);
  assert.ok(hoverRule.declarations.some((decl) => decl.property === 'background'));

  assert.ok(fcRule);
  assert.equal(fcRule.line, 8);
  assert.deepEqual(fcRule.specificity, [0, 2, 0]);
  assert.ok(fcRule.declarations.some((decl) => decl.property === 'background-color' && decl.value === 'Highlight'));
  assert.ok(fcRule.declarations.some((decl) => decl.property === 'forced-color-adjust' && decl.value === 'none'));

  assert.ok(afterRule);
  assert.equal(afterRule.line, 11);
});

test('parseStylesheetFile expands forcedColorsHoverOutline, forcedColorsInteractiveOutline, outlinedIconActionStyles, and agentActionButtonStyles', () => {
  const source = `
    import { css } from 'lit';
    export const styles = [
      agentActionButtonStyles,
      forcedColorsInteractiveOutline('[part="row"]:not(:disabled)'),
      css\`
        \${outlinedIconActionStyles('[part="copy"]', 'var(--lr-color-brand-quiet)')}
        \${forcedColorsHoverOutline('[part="tab"]:not(:disabled)')}
      \`,
    ];
  `;
  const { rules } = parseStylesheetFile(source, 'helpers.styles.ts');
  const fcRules = rules.filter((rule) => rule.inForcedColors);
  assert.ok(fcRules.some((rule) => rule.selector.includes('button[data-agent-action]') && rule.selector.includes('aria-pressed')));
  assert.ok(fcRules.some((rule) => rule.selector.includes('[part="row"]:not(:disabled):hover')));
  assert.ok(fcRules.some((rule) => rule.selector.includes('[part="row"]:not(:disabled):active')));
  assert.ok(fcRules.some((rule) => rule.selector.includes('[part="copy"]') && rule.selector.includes(':hover')));
  assert.ok(fcRules.some((rule) => rule.selector.includes('[part="tab"]:not(:disabled):hover')));
});

test('parseStylesheetFile parses every component and internal *.styles.ts file in lyra-ui without error', () => {
  const roots = [path.join(packageDir, 'src', 'components'), path.join(packageDir, 'src', 'internal')];
  const files = roots
    .flatMap((root) => (fs.existsSync(root) ? walk(root) : []))
    .filter((file) => file.endsWith('.styles.ts'))
    .sort();
  assert.ok(files.length > 200, `expected >200 stylesheets, saw ${files.length}`);
  let totalRules = 0;
  for (const file of files) {
    const source = fs.readFileSync(file, 'utf8');
    const parsed = parseStylesheetFile(source, path.relative(packageDir, file));
    totalRules += parsed.rules.length;
  }
  assert.ok(totalRules > 2000, `expected >2000 parsed CSS rules, saw ${totalRules}`);
});
