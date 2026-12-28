import assert from 'node:assert/strict';
import test from 'node:test';

import {
  builtInGlyphs,
  checkIconCentring,
  checkIconCentringFixture,
  glyphCentringFindings,
  markCentring,
  rendersOnlyAGlyph,
} from './check-icon-centring.mjs';
import { inkBox } from './lib/svg-ink-box.mjs';

test('every built-in glyph in icons.ts and every named lr-icon glyph is centred in its viewBox', () => {
  const glyphs = builtInGlyphs();
  const names = glyphs.map(({ name }) => name);
  // The scan must keep seeing the whole set: a parser regression would otherwise pass vacuously.
  for (const expected of ['chevronIcon', 'closeIcon', 'expandIcon', 'playIcon', 'thumbIcon#1', 'thumbIcon#2', 'lr-icon:check', 'lr-icon:search']) {
    assert.ok(names.includes(expected), `${expected} is measured`);
  }
  assert.ok(glyphs.length >= 60, `measured ${glyphs.length} glyphs`);
  assert.deepEqual(glyphCentringFindings(glyphs), []);
});

test('the ink box measures lines, polylines, rects, circles and arcs', () => {
  assert.deepEqual(
    inkBox('<line x1="18" y1="6" x2="6" y2="18"></line>'),
    { minX: 6, minY: 6, maxX: 18, maxY: 18, cx: 12, cy: 12 },
  );
  assert.equal(inkBox('<polyline points="9 6 15 12 9 18"></polyline>').cx, 12);
  assert.equal(inkBox('<rect x="4" y="11.5" width="16" height="9"></rect>').cy, 16);
  assert.equal(inkBox('<circle cx="12" cy="12" r="9"></circle>').minX, 3);
  const arc = inkBox('<path d="M3 12a9 9 0 0 1 18 0"></path>');
  assert.ok(Math.abs(arc.minY - 3) < 0.01, `arc top ${arc.minY}`);
});

test('an off-centre glyph is reported with its offset', () => {
  const [finding] = glyphCentringFindings([{ name: 'play', markup: '<polygon points="6 4 20 12 6 20 6 4"></polygon>' }]);
  assert.match(finding, /^play: ink centre \(13\.000, 12\.000\) is off the viewBox centre by \(1\.000, 0\.000\)/);
});

test('only controls whose content is a glyph count as icon-only', () => {
  assert.equal(rendersOnlyAGlyph('${closeIcon()}'), true);
  assert.equal(rendersOnlyAGlyph('${renderInertPresentation(html`<slot name="close-icon">${closeIcon()}</slot>`)}'), true);
  assert.equal(rendersOnlyAGlyph('<span aria-hidden="true">${chevronIcon()}</span>'), true);
  assert.equal(rendersOnlyAGlyph('<lr-icon name="close"></lr-icon>'), true);
  assert.equal(rendersOnlyAGlyph('${closeIcon()} ${this.localize(\'close\')}'), false);
  assert.equal(rendersOnlyAGlyph('${closeIcon()}<span part="label">Close</span>'), false);
  assert.equal(rendersOnlyAGlyph('${item.emoji}'), false);
});

const control = (attributes, content = '${closeIcon()}') =>
  `render() { return html\`<button part="close-button" type="button" ${attributes}>${content}</button>\`; }`;

test('an icon-only control passes only when a rule for its part takes iconCentring', () => {
  const imported = "import { iconCentring } from '../../../internal/icon-centring.styles.js';\n";
  const centred = `${imported}export const styles = css\`[part="close-button"] { display: inline-flex; \${iconCentring} }\`;`;
  const plain = 'export const styles = css`[part="close-button"] { display: inline-flex; align-items: center; }`;';
  assert.deepEqual(checkIconCentringFixture(control(''), [centred]).errors, []);
  const [error] = checkIconCentringFixture(control(''), [plain], 'x.class.ts').errors;
  assert.match(error, /^x\.class\.ts:1: <button part="close-button"> renders only a glyph/);
  // A label beside the glyph is not an icon-only control.
  assert.deepEqual(checkIconCentringFixture(control('', '${closeIcon()} Close'), [plain]).errors, []);
});

test('the icon-only action recipe and local aliases count as the rule; the iconAction fragment does not', () => {
  const recipe = "import { iconActionStyles as action } from '../../../internal/icon-action.styles.js';\n" +
    'export const styles = css`${action(\'[part="close-button"]\')}`;';
  assert.deepEqual(checkIconCentringFixture(control(''), [recipe]).errors, []);
  const aliased = "import { iconCentring as centred } from '../../../internal/icon-centring.styles.js';\n" +
    'export const styles = css`[part="close-button"] { display: inline-flex; ${centred} }`;';
  assert.match(markCentring(aliased), /\[part="close-button"\] \{ display: inline-flex; lr-icon-centring: applied; \}/);
  assert.deepEqual(checkIconCentringFixture(control(''), [aliased]).errors, []);
  // The fragment also styles labelled actions, so it keeps their line box and is not the rule.
  const fragment = "import { iconAction } from '../../../internal/icon-action.styles.js';\n" +
    'export const styles = css`[part="close-button"] { ${iconAction} }`;';
  assert.equal(checkIconCentringFixture(control(''), [fragment]).errors.length, 1);
});

test('an exempted control is counted, not reported', () => {
  const source = `// icon-centring-exempt: the glyph is a decorative badge\n${control('')}`;
  const result = checkIconCentringFixture(source, ['']);
  assert.deepEqual(result.errors, []);
  assert.equal(result.exemptCount, 1);
});

test('the package passes', () => {
  const { errors, controls } = checkIconCentring();
  assert.deepEqual(errors, []);
  assert.ok(controls.length >= 80, `found ${controls.length} icon-only controls`);
});

test('close-path requires a fresh command before more coordinates', () => {
  for (const close of ['Z', 'z']) {
    assert.throws(() => inkBox(`<path d="M0 0L24 24${close}1"/>`), /unsupported path command/);
    assert.equal(inkBox(`<path d="M0 0L24 24${close}M30 30z"/>`).maxX, 30);
  }
});
