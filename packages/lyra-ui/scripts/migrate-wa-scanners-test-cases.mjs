import assert from 'node:assert/strict';
import test from 'node:test';
import { blankComments, htmlCommentRanges } from './migration-lexer.mjs';
import {
  buildMigrationContract,
  migrateText,
  scanUnrewrittenUpstreamReferences,
} from './migrate-wa.mjs';
import { scanClassTokens } from './migration-upstream-assets.mjs';
import { checkedInventory, contract, fixture } from './migrate-wa-test-fixtures.mjs';

test('comments, prose, class names, unrelated packages, and partial strings are false-positive safe', () => {
  const input = fixture('no-false-positives.input.ts');
  const result = migrateText(input, contract, {
    file: 'no-false-positives.ts',
    rewriteBarePackages: new Set(['webawesome', 'shoelace']),
  });
  assert.equal(result.content, input);
  assert.deepEqual(result.changes, []);
  assert.deepEqual(result.warnings, []);
});

test('a longer tag name does not close a script, and unclosed markup stays linear', () => {
  const text = '<script>a(); </script-card> /* <wa-a> */</script><wa-b></wa-b>';
  const blanked = blankComments(text, 'html');
  assert.equal(blanked.includes('<wa-a>'), false);
  assert.equal(blanked.includes('<wa-b>'), true);
  const card = '<script-card>/* <wa-c> */</script-card><wa-d></wa-d>';
  assert.equal(blankComments(card, 'html'), card, 'a custom element named script-card holds no script');
  const titled = '<script>x()</script title="<script>">/* <wa-e> */<wa-f></wa-f>';
  const titledBlanked = blankComments(titled, 'html');
  assert.equal(titledBlanked.includes('<wa-e>'), true, 'text after the closing tag is markup, not script');
  assert.equal(titledBlanked.includes('<wa-f>'), true);
  for (const unclosed of ['<script ', '<script>', '<script></script ']) {
    const started = process.hrtime.bigint();
    blankComments(unclosed.repeat(60_000), 'html');
    assert.ok(Number(process.hrtime.bigint() - started) < 5e9, unclosed);
  }
});

test('script comments are blanked whatever follows the closing tag name', () => {
  for (const close of ['</script>', '</script >', '</script/>', '</script\t\n bar>']) {
    const text = `<script>/* <wa-a> */ run()${close}<wa-b></wa-b>`;
    const blanked = blankComments(text, 'html');
    assert.equal(blanked.length, text.length, close);
    assert.equal(blanked.includes('<wa-a>'), false, close);
    assert.equal(blanked.includes('run()'), true, close);
    assert.equal(blanked.includes('<wa-b>'), true, close);
  }
});

test('HTML comment endings do not hide following live migration sites', () => {
  for (const comment of ['<!-- hidden -->', '<!-- hidden --!>', '<!-->', '<!--->']) {
    const input = comment + '<wa-widget></wa-widget>';
    const result = migrateText(input, contract, { file: 'comments.html' });
    assert.equal(result.content, comment + '<lr-widget placement="start"></lr-widget>', comment);
  }
});

test('CSS rewrites never alter comments inside an otherwise migrated component rule', () => {
  const input = [
    'wa-widget {',
    '  /* Keep --wa-old-color in this migration note. */',
    '  color: var(--wa-old-color);',
    '}',
    '',
  ].join('\n');
  const result = migrateText(input, contract, { file: 'comments.css' });
  assert.equal(
    result.content,
    [
      'lr-widget {',
      '  /* Keep --wa-old-color in this migration note. */',
      '  color: var(--lr-new-color);',
      '}',
      '',
    ].join('\n'),
  );

  const commentOnlySelector = [
    '.unrelated /* wa-widget */ {',
    '  color: var(--wa-old-color);',
    '}',
    '',
  ].join('\n');
  const untouched = migrateText(commentOnlySelector, contract, { file: 'selector-comment.css' });
  assert.equal(untouched.content, commentOnlySelector);
  assert.deepEqual(untouched.changes, []);
});

// Four reference classes were neither rewritten nor warned about, so `--check` -- documented as a
// CI gate -- certified a migration that had visibly broken the component's styling. Each one fails
// silently at runtime: a CSS rule keyed on a removed tag matches nothing, ::slotted() likewise,
// querySelector returns null, and a var() naming a removed token falls back to its second argument.
test('warns about upstream references it cannot rewrite', () => {
  const source = [
    "import { LitElement, html, css } from 'lit';",
    "import '@awesome.me/webawesome/dist/components/card/card.js';",
    'export class A extends LitElement {',
    '  static styles = css`',
    '    wa-card { padding: 1px; }',
    '    ::slotted(wa-option) { display: none; }',
    '    :host { gap: var(--wa-space-m); margin: var(--wa-space-2xl); }',
    '  `;',
    "  a() { return this.querySelectorAll('wa-option'); }",
    "  b() { return this.shadowRoot?.querySelector('wa-card'); }",
    '  render() { return html`<wa-card></wa-card>`; }',
    '}',
  ].join('\n');

  const result = migrateText(source, contract, {});
  const codes = new Set(result.warnings.map((warning) => warning.warningCode));

  assert.ok(codes.has('CSS_IN_JS_SELECTOR_REVIEW'), 'a css`` tag selector must be reported');
  assert.ok(codes.has('SLOTTED_SELECTOR_REVIEW'), '::slotted() must be reported');
  assert.ok(
    codes.has('SELECTOR_STRING_REVIEW'),
    'a selector string reached through this./shadowRoot?. must be reported',
  );
  assert.ok(codes.has('UPSTREAM_TOKEN_REVIEW'), 'an upstream --wa-* token with no Lyra step must be reported');

  // Tokens are rewritten only through the reviewed route table, by resolved value: the two spacing
  // scales are offset by one step, so --wa-space-m (1rem) is --lr-space-l, and 2.5rem has no step.
  assert.match(result.content, /var\(--lr-space-l\)/, 'a token with an exact Lyra step is rewritten by value');
  assert.match(result.content, /var\(--wa-space-2xl\)/, 'a token with no Lyra step stays verbatim, reported');
  assert.match(result.content, /wa-card \{ padding/, 'css`` selectors stay verbatim too');
});

test('rewrites upstream selectors inside style blocks in html tagged templates', () => {
  const source = [
    "import { LitElement, html } from 'lit';",
    "import '@awesome.me/webawesome/dist/components/widget/widget.js';",
    'export class A extends LitElement {',
    '  render() {',
    '    return html`<style>wa-widget { color: red; }</style><wa-widget></wa-widget>`;',
    '  }',
    '}',
  ].join('\n');

  const result = migrateText(source, contract, {});

  assert.match(result.content, /<style>lr-widget \{ color: red; \}<\/style>/);
  assert.match(result.content, /<lr-widget\b[^>]*><\/lr-widget>/);
  assert.ok(
    !result.warnings.some(
      (warning) =>
        warning.warningCode === 'CSS_IN_JS_SELECTOR_REVIEW' &&
        warning.upstreamMember === 'style-template',
    ),
    'a selector that was safely rewritten must not also be reported as left behind',
  );
});

test('stays quiet on a file with nothing left to migrate', () => {
  const clean = [
    "import { LitElement, html, css } from 'lit';",
    'export class A extends LitElement {',
    '  static styles = css`lr-card { padding: 1px; }`;',
    "  a() { return this.querySelectorAll('lr-option'); }",
    '}',
  ].join('\n');

  const result = migrateText(clean, contract, {});
  const noise = result.warnings.filter((warning) =>
    [
      'CSS_IN_JS_SELECTOR_REVIEW',
      'SLOTTED_SELECTOR_REVIEW',
      'SELECTOR_STRING_REVIEW',
      'UPSTREAM_TOKEN_REVIEW',
    ].includes(warning.warningCode),
  );
  assert.deepEqual(noise, [], 'an already-migrated file must not be warned at');
});

test('nested template literals and interpolation comments do not desynchronize the scanners', () => {
  const nested = [
    'const view = html`<p>${on ? html`<a href="https://x.test">it\'s</a>` : ""}</p>`;',
    "const after = customElements.get('wa-badge');",
    '// <wa-badge></wa-badge>',
    'const list = html`${/* it`s } <wa-badge> */ 1}<wa-badge></wa-badge>`;',
    '',
  ].join('\n');
  const { content } = migrateText(nested, buildMigrationContract(checkedInventory), { file: 'view.ts' });
  assert.match(content, /customElements\.get\('lr-badge'\)/);
  assert.match(content, /\/\/ <wa-badge><\/wa-badge>/);
  assert.match(content, /it`s \} <wa-badge> \*\/ 1\}<lr-badge/);
});

test('the unrewritten-reference scan reads whole css templates and ignores comments and BEM modifiers', () => {
  const codes = (text) => scanUnrewrittenUpstreamReferences(text).map((entry) => [entry.code, entry.target]);
  assert.deepEqual(codes('css`${on ? css`a{}` : ""} wa-button { color: red }`'), [['CSS_IN_JS_SELECTOR_REVIEW', 'wa-button']]);
  assert.deepEqual(codes('/* ::slotted(wa-icon) var(--wa-unknown) */\n// this.querySelector("wa-tab")\n'), []);
  assert.deepEqual(codes('css`/* var(--wa-unknown) wa-tab */`'), []);
  assert.deepEqual(codes('<!-- ::slotted(wa-icon) -->'), []);
  assert.deepEqual(codes('.card--wa-large:hover { color: var(--wa-large) }'), [['UPSTREAM_TOKEN_REVIEW', '--wa-large']]);
  assert.deepEqual(codes('.x { background: url(https://x.test/a.png) var(--wa-unknown) }'), [['UPSTREAM_TOKEN_REVIEW', '--wa-unknown']]);
});

test('class tokens are found past comments, nested objects and nested templates', () => {
  const tokens = (text) => scanClassTokens(text).map(({ token }) => token);
  assert.deepEqual(tokens("classMap({ /* don't } */ 'wa-stack': on, 'wa-cluster': pick({ a: 1 }) })"), ['wa-stack', 'wa-cluster']);
  assert.deepEqual(tokens('<div class="a-${f({ b: 1 })} wa-stack">'), ['wa-stack']);
  assert.deepEqual(tokens('<div class="{{ { a: { b: 1 } } }} wa-stack">'), ['wa-stack']);
  assert.deepEqual(tokens("el.classList.add(/* it's */ 'wa-stack')"), ['wa-stack']);
});

test('a placeholder inside an unquoted value does not block a default rewrite', () => {
  const result = migrateText('<wa-widget id=row-{mode}></wa-widget>', contract, { file: 'widget.html' });
  assert.equal(result.content, '<lr-widget id=row-{mode} placement="start"></lr-widget>');
  assert.deepEqual(result.warnings, []);
});

test('only a spread at attribute position blocks a local default', () => {
  const origin = 'sample';
  const tag = 'lr-widget';
  const profile = { origin, tag, defaults: [{ member: 'size', value: 'small' }] };
  const localMigrations = new Map([[origin, new Map([[tag, profile]])]]);
  const migrate = (input) => migrateText(input, { localMigrations }, { file: 'widget.svelte', origin });
  const result = migrate('<lr-widget id=row-{size} data-template=prefix{...rest}></lr-widget>');
  assert.equal(result.content, '<lr-widget id=row-{size} data-template=prefix{...rest} size="small"></lr-widget>');
  assert.deepEqual(result.warnings, []);
  const spread = '<lr-widget id=row-{size} {...rest}></lr-widget>';
  assert.equal(migrate(spread).content, spread);
  assert.ok(migrate(spread).warnings.some((site) => site.warningCode === 'DYNAMIC_VALUE_REVIEW'));
});

test('Lit attribute expressions stay intact across nested interpolations while dynamic defaults still warn', () => {
  const cardSamples = [
    'html`<lr-commit-card message="${a}: ${b}"></lr-commit-card>`;\n',
    'html`<lr-commit-card .message=${`${a}: ${b}`}></lr-commit-card>`;\n',
    'html`<lr-commit-card message=${`feat: ${a} — ${b}`}></lr-commit-card>`;\n',
    'html`<lr-commit-card .message=${msg}></lr-commit-card>`;\n',
  ];
  for (const sample of cardSamples) {
    const result = migrateText(sample, contract, { file: 'card.ts' });
    assert.equal(result.content, sample);
    assert.deepEqual(result.warnings, [], sample);
  }

  // A Lit expression with whitespace and a slash inside an attribute value does not swallow later attributes.
  const rewritten = migrateText(
    'html`<wa-widget label=${`${a} / ${b}`} old-attribute="x"></wa-widget>`;\n',
    contract,
    { file: 'widget.ts' },
  );
  assert.equal(
    rewritten.content,
    'html`<lr-widget label=${`${a} / ${b}`} new-attribute="x" placement="start"></lr-widget>`;\n',
  );
  assert.deepEqual(rewritten.warnings, []);

  // Unquoted Lit expression on a default-replacement attribute is recognized as dynamic and still warns.
  const dynamicDefault = migrateText(
    'html`<wa-widget mode=${mode}></wa-widget>`;\n',
    contract,
    { file: 'widget.ts' },
  );
  assert.equal(
    dynamicDefault.warnings.some((entry) => entry.warningCode === 'DYNAMIC_VALUE_REVIEW' && entry.upstreamMember === 'mode'),
    true,
  );
});

test('template comment ranges keep absolute positions and respect the end boundary', () => {
  const text = 'xx<!--a-->aa<!--b-->';
  assert.deepEqual(htmlCommentRanges(text, 2, 13), [[2, 10], [12, 13]]);
  assert.deepEqual(htmlCommentRanges(text, 10, 12), []);
  assert.deepEqual(htmlCommentRanges(text, 10), [[12, text.length]]);
  assert.equal(blankComments('`x`;'.repeat(1000) + '`<!--y-->`;', 'ts'), '`x`;'.repeat(1000) + '`        `;');
});

test('unrelated CSS rules leave the next mapped selector and token eligible', () => {
  const prefix = '.card { color: red; }\n'.repeat(1000);
  const rule = 'wa-widget { color: var(--wa-old-color); }';
  const result = migrateText(prefix + rule, contract, { file: 'card.css' });
  assert.equal(result.content, prefix + 'lr-widget { color: var(--lr-new-color); }');
});

test('selector filtering retains case sensitivity and nonstandard inventory mappings', () => {
  const options = { file: 'input.css' };
  const upper = 'WA-WIDGET { color: red; }';
  assert.equal(migrateText(upper, contract, options).content, upper);
  const custom = { ...contract, mappings: new Map(contract.mappings) };
  custom.mappings.set('x-widget', { ...contract.mappings.get('wa-widget'), upstreamTag: 'x-widget' });
  assert.equal(migrateText('x-widget { color: red; }', custom, options).content, 'lr-widget { color: red; }');
});
