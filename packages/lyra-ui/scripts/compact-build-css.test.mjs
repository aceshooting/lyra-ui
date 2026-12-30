import assert from 'node:assert/strict';
import { mkdtemp, mkdir, readFile, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { parseProgram, visitAst } from './lib/ast.mjs';
import { walk } from './lib/fs-walk.mjs';
import {
  PURE_STYLE_HELPERS,
  compactBuildCss,
  compactCssModule,
  collapseCssWhitespaceChunks,
  expandForcedColors,
} from './compact-build-css.mjs';
import { DOCUMENT_LAYER_SENTINEL } from './document-token-layer.mjs';

const source =
  `import{css}from'lit';\n` +
  `const gap='4px';\n` +
  `const plain=css\`\n  .a { color: red; padding: 0px 0px 0px 0px; }\n\`;\n` +
  `const interpolated=css\`\n  .b { gap: \${gap}; content: "a   b"; }\n\`;\n` +
  `export{plain,interpolated};\n`;

const compacted = compactCssModule(source, 'entry.js');
const nestedSource = "import{css}from'lit';const fill=x=>x;export const s=css`.a { ${fill(css`var(--a, red)`)} }`;";
assert.equal(compactCssModule(nestedSource, 'nested.js').code,
  "import{css}from'lit';const fill=x=>x;export const s=/* @__PURE__ */(()=>css`.a{${fill(css`var(--a, red)`)}}`)();");
const unwrapped = (code) => code.replaceAll('/* @__PURE__ */(()=>', '').replaceAll(')();', ';');
assert.ok(unwrapped(compacted.code).length < source.length);
assert.ok(compacted.code.includes('${gap}'), 'interpolation source stays byte-identical');
assert.ok(compacted.code.includes('content:"a   b"'), 'CSS string whitespace stays significant');
assert.ok(!compacted.code.includes('0px 0px 0px 0px'));
assert.equal(compactCssModule(compacted.code, 'entry.js').code, compacted.code);

assert.deepEqual(
  collapseCssWhitespaceChunks([
    '\n  .a   .b {\n    width: calc(100% - ',
    ');\n    content: "a   b";\n  }\n',
  ]),
  [' .a .b{width:calc(100% - ', ');content:"a   b"}'],
);

// Combinators, arithmetic operators and the space beside an interpolation stay significant.
assert.deepEqual(
  collapseCssWhitespaceChunks([':host(:hover) .a > b + c ~ d, e :is( f ) { margin: calc(1px + 2px) var(--x, 0) !important; } ', ' ', ' x']),
  [':host(:hover) .a>b + c~d,e :is(f){margin:calc(1px + 2px) var(--x,0)!important}', ' ', ' x'],
);
assert.deepEqual(collapseCssWhitespaceChunks(['.sm\\: .x { }']), ['.sm\\: .x{}']);
assert.deepEqual(collapseCssWhitespaceChunks([':host { --on: ; --off: initial; --tail: }', '--x: ', ';']), [':host{--on: ;--off:initial;--tail: }', '--x: ', ';']);
// Custom property values keep their authored text, including across an interpolation.
assert.deepEqual(
  collapseCssWhitespaceChunks([':host { --a: color-mix(in srgb, red, blue); color: rgb(1, 2); --b: max(', ', 1px) ; }']),
  [':host{--a:color-mix(in srgb, red, blue);color:rgb(1,2);--b:max(', ', 1px) }'],
);
assert.deepEqual(collapseCssWhitespaceChunks(["[part='base'] [part~=\"a b\"] [x='1a'] [y='-z_9'] .c\\=']'{content:'x'}"]), ["[part=base] [part~=\"a b\"] [x='1a'] [y=-z_9] .c\\=']'{content:'x'}"]);

// Module-level fragments become droppable when unused; a component's own `styles` stays as written.
{
  const fragmentSource = "import{css,unsafeCSS}from'lit';const a=css`.a { color: red; }`;export const b=unsafeCSS('x');export const styles=css`.c { color: blue; }`;export{a};";
  const fragmentCode = compactCssModule(fragmentSource, 'fragments.js').code;
  assert.equal(fragmentCode,
    "import{css,unsafeCSS}from'lit';const a=/* @__PURE__ */(()=>css`.a{color:red}`)();export const b=/* @__PURE__ */(()=>unsafeCSS('x'))();export const styles=css`.c{color:#00f}`;export{a};");
  assert.equal(compactCssModule(fragmentCode, 'fragments.js').code.split('@__PURE__').length, 3, 'wrapping is not repeated');
}

// Frozen literal tables become droppable; a freeze of a reachable object or of a call result stays.
{
  const frozen = "const shared={};export const a=Object.freeze({x:1,y:[2,'z'],f:()=>0});export const b=Object.freeze(shared);export const c=Object.freeze([make()]);";
  assert.equal(compactCssModule(frozen, 'frozen.js').code,
    "const shared={};export const a=/* @__PURE__ */(()=>Object.freeze({x:1,y:[2,'z'],f:()=>0}))();export const b=Object.freeze(shared);export const c=Object.freeze([make()]);");
}

// Forced-colors helper calls with literal arguments become text; the unused import goes with them.
{
  const css = (strings, ...values) => ({ cssText: String.raw({ raw: strings }, ...values.map((value) => value.cssText ?? value)) });
  const helpers = {
    forcedColorsPart: (selector, { insetFocus = false } = {}) => css`${selector}${insetFocus ? ' b' : ''} { color: red; content: '\\201c'; }`,
    forcedColorsDivider: (rest) => css`${rest} { color: blue; }`,
  };
  const from = "import{css}from'lit';import{forcedColorsPart,forcedColorsDivider}from'../forced-colors.styles.js';";
  assert.equal(
    expandForcedColors(`${from}const s='.c';export const styles=[css\`.x{} \${forcedColorsPart('.a',{insetFocus:!0})}\`,forcedColorsPart('.b'),css\`\${forcedColorsDivider(s)}\`];`, helpers),
    "import{css}from'lit';import{forcedColorsDivider}from'../forced-colors.styles.js';const s='.c';" +
      "export const styles=[css`.x{} .a b { color: red; content: '\\\\201c'; }`,css`.b { color: red; content: '\\\\201c'; }`,css`${forcedColorsDivider(s)}`];",
  );
  assert.equal(
    expandForcedColors(`${from}export const styles=css\`\${forcedColorsPart('.a')}\${forcedColorsDivider('.b')}\`;`, helpers),
    "import{css}from'lit';export const styles=css`.a { color: red; content: '\\\\201c'; }.b { color: blue; }`;",
  );
  const reexported = `${from}export{forcedColorsPart};export const styles=css\`\${forcedColorsPart(\`.a\`)}\`;`;
  assert.match(expandForcedColors(reexported, helpers), /import\{forcedColorsPart\}from/u, 'a name used elsewhere keeps its import');
}

const fixture = await mkdtemp(path.join(tmpdir(), 'lyra-compact-css-'));
try {
  const styles = path.join(fixture, 'styles');
  await mkdir(styles);
  await writeFile(path.join(fixture, 'entry.js'), source);
  await writeFile(
    path.join(styles, 'theme.css'),
    '/* published CSS comment */\n.a { margin: 0px 0px 0px 0px; }\n',
  );
  const result = await compactBuildCss(fixture);
  assert.equal(result.modules, 1);
  assert.equal(result.stylesheets, 1);
  assert.ok(result.removedBytes > 0);
  assert.doesNotMatch(await readFile(path.join(styles, 'theme.css'), 'utf8'), /published CSS comment|0px 0px/);

  // Only static calls to the shared scrollbar helper should turn into declarations.
  const internal = path.join(fixture, 'internal');
  await mkdir(internal);
  await writeFile(path.join(internal, 'themed-scrollbar.styles.js'),
    'export function themedScrollbar(gutter = "auto") { return { cssText: "scrollbar-gutter:" + gutter + ";" }; }');
  const scrollbar = path.join(styles, 'scrollbar.js');
  const importLine = "import{css}from'lit';import{themedScrollbar}from'../internal/themed-scrollbar.styles.js';";
  await writeFile(scrollbar, importLine + "export const styles=css`.a{${themedScrollbar()}}.b{${themedScrollbar('stable')}}`;");
  await compactBuildCss(fixture);
  const expanded = await readFile(scrollbar, 'utf8');
  assert.match(expanded, /scrollbar-gutter:auto/u);
  assert.match(expanded, /scrollbar-gutter:stable/u);
  assert.doesNotMatch(expanded, /themedScrollbar|themed-scrollbar/u);
  await writeFile(scrollbar, importLine + 'export const styles=gutter=>css`.c{${themedScrollbar(gutter)}}`;');
  await compactBuildCss(fixture);
  assert.match(await readFile(scrollbar, 'utf8'), /themedScrollbar\(gutter\)/u);
} finally {
  await rm(fixture, { recursive: true, force: true });
}

// A nested template is interpolation source, so whitespace and rules inside it stay as authored.
{
  const input = "import{css}from'lit';export const styles=css`.a  { ${on ? css`\n  .b  { color : red }\n` : css``} }`;";
  assert.equal(
    compactCssModule(input, 'nested-rules.js').code,
    "import{css}from'lit';export const styles=css`.a{${on ? css`\n  .b  { color : red }\n` : css``}}`;",
  );
}

// Only a fragment whose evaluation writes nothing, built by the real helpers, may be dropped.
for (const [label, declaration, droppable] of [
  ['plain', 'const x=unsafeCSS(value);', true],
  ['assignment', 'const x=css`${(count+=1)}`;', false],
  ['update', 'const x=unsafeCSS(count++);', false],
  ['await', 'const x=css`${await load()}`;', false],
  ['synchronous callback write', 'const x=css`${names.map(name=>{seen=name;return name})}`;', false],
  ['pure callback', 'const x=unsafeCSS(names.filter(name=>name!==skip).map(name=>`[name="${name}"]`).join(", "));', true],
  ['shared style helper', 'const x=css`a{color:${hoverFill("red")};${formControlLabelTypography({size:css`1px`})}}`;', true],
  ['local pure function', 'const part=name=>`[part="${name}"]`;const x=unsafeCSS(part("a"));', true],
  ['local writing function', 'let n=0;function next(){n+=1;return n}const x=unsafeCSS(next());', false],
  ['local recursive function', 'const loop=value=>loop(value);const x=unsafeCSS(loop(1));', false],
  ['callback by reference', 'const x=unsafeCSS(names.map(sideEffect).join(","));', false],
  ['filter by reference', 'const x=unsafeCSS(names.filter(recordAndReturn).join(","));', false],
  ['member callback', 'const x=unsafeCSS(names.map(obj.mutate).join(","));', false],
  ['missing callback', 'const x=unsafeCSS(names.map().join(","));', false],
  ['local writing callback', 'let n=0;const mutate=v=>{n+=1;return v};const x=unsafeCSS(names.map(mutate).join(","));', false],
  ['local pure callback', 'const quote=v=>`"${v}"`;const x=unsafeCSS(names.map(quote).join(","));', true],
  ['style helper callback', 'const x=unsafeCSS(names.map(hoverFill).join(","));', true],
  ['local style helper name', 'let n=0;function hoverFill(){n+=1;return "red"}const x=css`${hoverFill()}`;', false],
  ['aliased style helper', 'import{sideEffect as hoverFill}from"./other.js";const x=css`${hoverFill()}`;', false],
  ['imported style helper', 'import{hoverFill}from"./fill.js";const x=css`${hoverFill("red")}`;', true],
  ['parameter named unsafeCSS', 'const x=unsafeCSS(names.map((unsafeCSS)=>unsafeCSS(1)).join(""));', false],
  ['local named css in a callback', 'const x=unsafeCSS(names.map(v=>{const css=tag;return css`${v}`}).join(""));', false],
  ['Object from Lit', 'import{Object}from"lit";const x=Object.freeze({a:1});', false],
  ['unknown call', 'const x=unsafeCSS(sideEffect());', false],
  ['unknown call in a template', 'const x=css`${sideEffect()}`;', false],
  ['unknown call in a helper argument', 'const x=css`${hoverFill(sideEffect())}`;', false],
  ['mutating array method', 'const x=unsafeCSS(list.push(1));', false],
  ['constructor', 'const x=unsafeCSS(new SideEffect());', false],
  ['invoked function', 'const x=unsafeCSS((()=>{sideEffect()})());', false],
  ['foreign tagged template', 'const x=css`${other`a`}`;', false],
  ['Lit import', 'import{css}from"lit";const x=css`a`;', true],
  ['imported css', 'import{css}from"./other.js";const x=css`a`;', false],
  ['renamed Lit import', 'import{html as css}from"lit";const x=css`a`;', false],
  ['imported Object', 'import{Object}from"./shadow.js";const x=Object.freeze({a:1});', false],
  ['local css', 'function css(){}const x=css`a`;', false],
  ['local unsafeCSS', 'const{a:unsafeCSS}=helpers;const x=unsafeCSS(value);', false],
  ['local Object', 'const Object=helpers;const x=Object.freeze({a:1});', false],
  ['global Object', 'const x=Object.freeze({a:1});', true],
]) {
  assert.equal(compactCssModule(`${declaration}export{x};`, 'fragment.js').code.includes('@__PURE__'), droppable, label);
}

// A helper missing from the list costs every bundle its fragment, and one that writes is unsafe.
{
  const sources = walk(fileURLToPath(new URL('../src', import.meta.url)))
    .filter((file) => file.endsWith('.ts') && !file.endsWith('.test.ts') && !file.endsWith('.stories.ts'));
  const called = new Set();
  for (const file of sources) {
    const contents = await readFile(file, 'utf8');
    if (!/\b(?:css`|unsafeCSS\()/u.test(contents)) continue;
    for (const statement of parseProgram(file, contents).body) {
      const declaration = statement.type === 'ExportNamedDeclaration' ? statement.declaration : statement;
      if (declaration?.type !== 'VariableDeclaration' || declaration.kind !== 'const') continue;
      for (const { id, init } of declaration.declarations) {
        const fragment = id.name !== 'styles' && ((init?.type === 'TaggedTemplateExpression' && init.tag.name === 'css') ||
          (init?.type === 'CallExpression' && init.callee.name === 'unsafeCSS'));
        if (fragment) visitAst(init, (node) => {
          if (node.type !== 'CallExpression' || node.callee.type !== 'Identifier') return;
          const { name } = node.callee;
          // A function of the same module is judged by its own body.
          if (name !== 'unsafeCSS' && !new RegExp(`^(?:export )?(?:function|const) ${name}\\b`, 'mu').test(contents)) called.add(name);
        });
      }
    }
  }
  assert.deepEqual([...PURE_STYLE_HELPERS].sort(), [...called].sort(), 'PURE_STYLE_HELPERS lists exactly the helpers style fragments call');
}

console.log('published CSS compaction test passed.');

// A module that only uses `unsafeCSS` is compacted like one that also names `css`.
{
  const directory = await mkdtemp(path.join(tmpdir(), 'lyra-unsafe-css-'));
  try {
    const file = path.join(directory, 'only-unsafe.js');
    const input = "import{unsafeCSS}from'lit';const a=unsafeCSS('x');export{a};";
    await writeFile(file, input);
    await compactBuildCss(directory);
    const expected = compactCssModule(input, 'only-unsafe.js').code;
    assert.notEqual(expected, input);
    assert.equal(await readFile(file, 'utf8'), expected);
  } finally {
    await rm(directory, { recursive: true, force: true });
  }
}

// Every published stylesheet carrying the document-token sentinel keeps it in the tail window
// that document-tokens.ts:tailDeclaresSentinel() checks after lightningcss compaction.
{
  const srcDir = fileURLToPath(new URL('../src', import.meta.url));
  const splitTopLevelRules = (css) => {
    const rules = [];
    let depth = 0;
    let start = 0;
    let quote = '';
    for (let index = 0; index < css.length; index++) {
      const ch = css[index];
      if (quote) {
        if (ch === '\\') index += 1;
        else if (ch === quote) quote = '';
        continue;
      }
      if (ch === '"' || ch === '\'') quote = ch;
      else if (ch === '{') depth += 1;
      else if (ch === '}') {
        depth -= 1;
        if (depth === 0) {
          rules.push(css.slice(start, index + 1).trim());
          start = index + 1;
        }
      } else if (ch === ';' && depth === 0) {
        rules.push(css.slice(start, index + 1).trim());
        start = index + 1;
      }
    }
    return rules.filter(Boolean);
  };
  const sentinelFiles = [];
  for (const file of walk(srcDir).filter((entry) => entry.endsWith('.css')).sort()) {
    const text = await readFile(file, 'utf8');
    if (text.includes(DOCUMENT_LAYER_SENTINEL)) sentinelFiles.push([path.relative(srcDir, file), text]);
  }
  assert.deepEqual(
    sentinelFiles.map(([relative]) => relative),
    ['styles/tokens-root.css', 'theme-core.css', 'theme.css'],
    'expected published CSS sources carrying the document-token sentinel',
  );
  const directory = await mkdtemp(path.join(tmpdir(), 'lyra-sentinel-css-'));
  try {
    for (const [relative, text] of sentinelFiles) {
      const target = path.join(directory, relative);
      await mkdir(path.dirname(target), { recursive: true });
      await writeFile(target, text);
    }
    await compactBuildCss(directory);
    for (const [relative] of sentinelFiles) {
      const compacted = await readFile(path.join(directory, relative), 'utf8');
      const rules = splitTopLevelRules(compacted);
      const tail = rules.slice(-3);
      const inTail = tail.some((rule) =>
        new RegExp(`^(?::root|:where\\(:root\\))\\{[^}]*${DOCUMENT_LAYER_SENTINEL}:`, 'u').test(rule) ||
        new RegExp(`^@layer\\s+[\\w.-]+\\{(?::root|:where\\(:root\\))\\{[^}]*${DOCUMENT_LAYER_SENTINEL}:`, 'u').test(rule));
      assert.equal(
        inTail,
        true,
        `${relative}: compacted sentinel must stay in the last 3 top-level rules for fast provider detection (tail: ${tail.map((r) => r.slice(0, 80)).join(' | ')})`,
      );
    }
  } finally {
    await rm(directory, { recursive: true, force: true });
  }
}
