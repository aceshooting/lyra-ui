import assert from 'node:assert/strict';
import path from 'node:path';
import { mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import test from 'node:test';

import {
  collectSourcePolicyFindings,
  colocatedTestSource,
  findOpaqueReviewTokens,
  findBareGlobalIsNaNCalls,
  findLiteralTagNames,
  findDocumentFocusReads,
  findDoubleQuotedStringLiterals,
  findInlineStyleWrites,
  findUnboundAnnouncerTimerHosts,
  findNulByteLines,
  findUnboundAnnouncementSinks,
  findImplicitShadowLiveComponents,
  findAllInlineTypeBlocks,
  findJsonImportsWithoutAttribute,
  findShadowLiveRegionMarkup,
  isSafeIntlLocaleExpression,
} from './check-source-policy.mjs';
import { isSuppressed } from './lib/source-text.mjs';

const packageDir = path.resolve(import.meta.dirname, '..');

test('all-inline type blocks use type-only declarations', () => {
  const source = [
    "import { type First, type Second as Alias } from './one.js';",
    "export { type Third } from './two.js';",
    "import { type Fourth, runtime } from './three.js';",
    "import type { Fifth } from './four.js';",
  ].join('\n');
  assert.deepEqual(findAllInlineTypeBlocks(source), [
    { line: 1, kind: 'import' },
    { line: 2, kind: 'export' },
  ]);
});

test('internal helpers receive localize-fallback and physical-CSS policy coverage', () => {
  const localizeFindings = collectSourcePolicyFindings({
    file: path.join(packageDir, 'src/internal/policy-probe.ts'),
    source: `this.localize('knownKey', 'English fallback');`,
    knownKeys: new Set(['knownKey']),
  });
  assert.equal(localizeFindings.length, 1);
  assert.match(localizeFindings[0], /\[localize-fallback\]/u);

  const styleFindings = collectSourcePolicyFindings({
    file: path.join(packageDir, 'src/internal/policy-probe.styles.ts'),
    source: `export const styles = css\`:host { margin-left: 1rem; }\`;`,
    knownKeys: new Set(),
  });
  assert.equal(styleFindings.length, 1);
  assert.match(styleFindings[0], /\[physical-css\]/u);

  const typeFindings = collectSourcePolicyFindings({
    file: path.join(packageDir, 'src/internal/policy-probe.styles.ts'),
    source: "import { type Probe } from './probe.js';",
    knownKeys: new Set(),
  });
  assert.equal(typeFindings.length, 1);
  assert.match(typeFindings[0], /\[type-only-import-form\]/u);
});

test('shipped-source hygiene rejects opaque review IDs without flagging public standards', () => {
  const source = [
    '// C-012 and O-318 are private review bookkeeping.',
    'const prose = "Resolved under C-789.";',
    '// WCAG 2.5.8, ISO-8601, SHA-256, and v9.0.0 are public identifiers.',
  ].join('\n');

  assert.deepEqual(findOpaqueReviewTokens(source), [
    { line: 1, token: 'C-012' },
    { line: 1, token: 'O-318' },
    { line: 2, token: 'C-789' },
  ]);
  assert.deepEqual(findOpaqueReviewTokens('WCAG 2.5.8; ISO-8601; SHA-256; issue 123'), []);
});

test('numeric source policy rejects coercive global isNaN while allowing Number.isNaN', () => {
  const source = [
    '// isNaN() in a comment is not executable code.',
    'const text = "isNaN(value)";',
    'function check(value) {',
    '  if (isNaN(value)) return;',
    '  if (Number.isNaN(value)) return;',
    '}',
  ].join('\n');

  assert.deepEqual(findBareGlobalIsNaNCalls(source), [{ line: 4 }]);
});

test('tag-name policy rejects literal lr- tags in selector calls and localName comparisons', () => {
  const source = [
    "this.closest('lr-app-rail');",
    "this.renderRoot.querySelectorAll('[part=\"x\"] > lr-option, lr-group');",
    'el?.matches(`${tag(\'a\')} lr-b`);',
    "if (el.localName === 'lr-checkbox') run();",
    "if ('lr-chip' !== el.localName) run();",
    "// this.closest('lr-comment') in a comment is not code.",
    "this.closest(tag('app-rail'));",
    "this.querySelector('[data-lr-look], .lr-visually-hidden, [part=\"lr-x\"], --lr-token');",
    "const named = el.localName === tag('checkbox') || el.localName.includes('-');",
    "this.emit('lr-change');",
    "class A { @query('lr-pan-zoom') frame; @query(tag('pan-zoom')) other; }",
    "const options = { ownerTag: 'lr-pan-zoom', label: 'lr-not-a-tag-key' };",
    "const ok = { ownerTag: tag('pan-zoom') };",
  ].join('\n');

  assert.deepEqual(findLiteralTagNames(source), [1, 2, 3, 4, 5, 11, 12]);
});

test('Announcer timer policy requires an owner-window binding', () => {
  const unsafe = `
    class Consumer {
      private announcer = new Announcer({ onFlush() {} });
    }
  `;
  assert.deepEqual(findUnboundAnnouncerTimerHosts(unsafe), [{ line: 3 }]);

  const safe = `
    class Consumer {
      private announcer = new Announcer({ onFlush() {} });
      connectedCallback() {
        const ownerWindow = this.ownerDocument.defaultView;
        if (ownerWindow) this.announcer.setTimerHost(ownerWindow);
      }
    }
  `;
  assert.deepEqual(findUnboundAnnouncerTimerHosts(safe), []);
});

test('NUL-byte policy distinguishes a literal byte from an escaped source spelling', () => {
  assert.deepEqual(findNulByteLines("const safe = '\\u0000';\nconst unsafe = '\0\0';\n"), [2]);
});

test('announcement source policy requires a statically bound producer element', () => {
  const source = `
    acquireAnnouncementSink('polite');
    acquireAnnouncementSink('assertive', { document: this.ownerDocument });
    acquireAnnouncementSink('polite', options);
    acquireAnnouncementSink('polite', { document, metadata: { source: this } });
    acquireAnnouncementSink('polite', { document, note: 'source: this' });
    acquireAnnouncementSink('polite', { source: this });
    // acquireAnnouncementSink('polite', { document });
  `;

  assert.deepEqual(findUnboundAnnouncementSinks(source), [
    { line: 2, reason: 'missing inline document and source options' },
    { line: 3, reason: 'missing inline source option' },
    { line: 4, reason: 'missing inline document and source options' },
    { line: 5, reason: 'missing inline source option' },
    { line: 6, reason: 'missing inline source option' },
    { line: 7, reason: 'missing inline document option' },
  ]);
});

test('announcement source policy accepts explicit and shorthand top-level source options', () => {
  const source = `
    acquireAnnouncementSink('polite', {
      document: this.ownerDocument,
      source: this,
    });
    acquireAnnouncementSink(resolveMode(value), { document, source });
  `;

  assert.deepEqual(findUnboundAnnouncementSinks(source), []);
});

test('shadow live-region policy detects unreliable status, alert, and aria-live markup', () => {
  const source = `
    // role="alert" in prose is not markup.
    const status = html\`<span role="status">Loading</span>\`;
    const alert = html\`<p role = 'alert'>Failed</p>\`;
    const polite = html\`<div aria-live="polite">Updated</div>\`;
    const assertive = html\`<div aria-live = 'assertive'>Failed</div>\`;
    this.setAttribute('role', 'status');
  `;

  assert.deepEqual(findShadowLiveRegionMarkup(source), [
    { attribute: 'role', line: 3, value: 'status' },
    { attribute: 'role', line: 4, value: 'alert' },
    { attribute: 'aria-live', line: 5, value: 'polite' },
    { attribute: 'aria-live', line: 6, value: 'assertive' },
  ]);
});

test('shadow live-region policy permits disabled nested regions and light-DOM host semantics', () => {
  const source = `
    const nested = html\`<div aria-live="off">Not independently announced</div>\`;
    this.setAttribute('role', 'status');
    this.setAttribute('aria-live', 'polite');
  `;

  assert.deepEqual(findShadowLiveRegionMarkup(source), []);
});

test('shadow live-region policy requires nested skeletons to disable their host announcement', () => {
  const source = `
    const unsafe = html\`<lr-skeleton variant="rect"></lr-skeleton>\`;
    const hiddenButLive = html\`<lr-skeleton aria-hidden="true"></lr-skeleton>\`;
    const safe = html\`<lr-skeleton variant="rect" .announce=\${false}></lr-skeleton>\`;
    // <lr-skeleton> in prose is not rendered.
  `;

  assert.deepEqual(findImplicitShadowLiveComponents(source), [
    { line: 2, tag: 'lr-skeleton' },
    { line: 3, tag: 'lr-skeleton' },
  ]);
});

test('unsafe Intl locale policy accepts only a proven safe boundary', () => {
  for (const expression of [
    'this.effectiveLocale',
    'resolveIntlLocale(authorLocale)',
    '(this.effectiveLocale)',
    'this.effectiveLocale || undefined',
  ]) {
    assert.equal(isSafeIntlLocaleExpression(expression), true, expression);
  }

  for (const expression of [
    undefined,
    '',
    'undefined',
    'null',
    "'en-US'",
    'this.locale',
    'resolveLyraLocale(this)',
    'getLyraLocale()',
    'rawLocale',
    'effectiveLocale',
  ]) {
    assert.equal(
      isSafeIntlLocaleExpression(expression),
      false,
      `${String(expression)} has no syntactic proof`,
    );
  }
});

test('unsafe Intl locale policy follows safe const aliases without trusting their names', () => {
  const source = `
    const whatever = this.effectiveLocale;
    const canonical = resolveIntlLocale(rawLocale);
    const rawLocale = getLyraLocale();
    const effectiveLocale = document.documentElement.lang;
  `;
  const options = { source, beforeIndex: source.length };
  assert.equal(isSafeIntlLocaleExpression('whatever', options), true);
  assert.equal(isSafeIntlLocaleExpression('canonical', options), true);
  assert.equal(isSafeIntlLocaleExpression('rawLocale', options), false);
  assert.equal(
    isSafeIntlLocaleExpression('effectiveLocale', options),
    false,
    'a reassuring arbitrary variable name cannot evade the rule',
  );
});

test('strings-test-coverage ties each literal localize key to output evidence in the same test', () => {
  const source = `
    class LocalePickerProbe {
      render() {
        return html\`<button aria-label=\${this.localize('localePickerLabel')}></button>\`;
      }
      updateValidity() {
        this.setValidity({ valueMissing: true }, this.localize('localePickerRequired'));
      }
    }
  `;
  const options = {
    file: path.join(packageDir, 'src/components/forms/locale-picker/locale-picker.class.ts'),
    source,
    knownKeys: new Set(['localePickerLabel', 'localePickerRequired']),
  };
  const completeTest = `
    it('renders localized locale-picker output', async () => {
      const el = await fixture(html\`<lr-locale-picker required></lr-locale-picker>\`);
      el.strings = {
        localePickerLabel: 'Langue',
        localePickerRequired: 'Choisissez…',
      };
      await el.updateComplete;
      expect(trigger(el).getAttribute('aria-label')).to.equal('Langue');
      expect(el.validationMessage).to.equal('Choisissez…');
    });
  `;
  assert.deepEqual(collectSourcePolicyFindings({ ...options, testSource: completeTest }), []);

  const appliedCatalogTest = `
    it('renders an applied catalog string on its locale picker', async () => {
      const el = await fixture(html\`<lr-locale-picker required></lr-locale-picker>\`);
      registerLyraLocale('qaa-QA', {
        localePickerLabel: 'Catalog language',
        localePickerRequired: 'Choose from catalog',
      });
      el.locale = 'qaa-QA';
      await el.updateComplete;
      expect(trigger(el).getAttribute('aria-label')).to.equal('Catalog language');
      expect(el.validationMessage).to.equal('Choose from catalog');
    });
  `;
  assert.deepEqual(
    collectSourcePolicyFindings({ ...options, testSource: appliedCatalogTest }),
    [],
    'an applied catalog and its picker-local output count as coverage',
  );

  const incompleteTests = [
    [
      'unrelated key',
      `
        it('uses a different key', () => {
          el.strings = { noData: 'Aucune donnée' };
          expect(trigger(el).getAttribute('aria-label')).to.equal('Aucune donnée');
        });
      `,
    ],
    [
      'unused registration',
      `
        it('registers a catalog without observing it', () => {
          registerLyraLocale('fr', { localePickerLabel: 'Langue', localePickerRequired: 'Choisissez…' });
        });
      `,
    ],
    [
      'comment and token-only mentions',
      `
        it('mentions keys without rendered evidence', () => {
          // localePickerLabel and localePickerRequired render correctly.
          const keys = ['localePickerLabel', 'localePickerRequired'];
          expect(keys).to.have.length(2);
        });
      `,
    ],
    [
      'row-count proxy',
      `
        it('only counts rows', () => {
          el.strings = { localePickerLabel: 'Langue', localePickerRequired: 'Choisissez…' };
          expect(rows(el)).to.have.length(2);
        });
      `,
    ],
    [
      'unrelated document output',
      `
        it('asserts unrelated document text', async () => {
          const el = await fixture(html\`<lr-locale-picker required></lr-locale-picker>\`);
          el.strings = { localePickerLabel: 'Langue', localePickerRequired: 'Choisissez…' };
          expect(document.body.textContent).to.include('Langue');
          expect(document.body.textContent).to.include('Choisissez…');
        });
      `,
    ],
    [
      'unbound control',
      `
        it('asserts a similarly shaped unrelated object', () => {
          const el = {};
          el.strings = { localePickerLabel: 'Langue', localePickerRequired: 'Choisissez…' };
          expect(el.validationMessage).to.include('Langue');
          expect(el.validationMessage).to.include('Choisissez…');
        });
      `,
    ],
  ];
  for (const [description, testSource] of incompleteTests) {
    const findings = collectSourcePolicyFindings({ ...options, testSource });
    const missingKeyFindings = findings.filter((finding) => finding.includes('[strings-test-coverage]'));
    assert.equal(missingKeyFindings.length, 2, `${description} must fail for both literal keys`);
    assert.match(missingKeyFindings[0] ?? '', /localePickerLabel/u, description);
    assert.match(missingKeyFindings[1] ?? '', /localePickerRequired/u, description);
  }

  const stringLiteralSource = `
    class LocalePickerProbe {
      render() {
        const prose = "this.localize('localePickerLabel')";
        return html\`<button>\${prose}</button>\`;
      }
    }
  `;
  const templateLiteralSource = `
    class LocalePickerProbe {
      render() {
        const prose = html\`<button aria-label="this.localize('localePickerLabel')"></button>\`;
        return prose;
      }
    }
  `;
  for (const nonCodeSource of [stringLiteralSource, templateLiteralSource]) {
    assert.deepEqual(
      collectSourcePolicyFindings({ ...options, source: nonCodeSource, testSource: '' }),
      [],
      'string/template content that merely spells a localize call is not a call expression',
    );
  }

  const inertTestString = `
    const forged = \`it('forges localized output coverage', async () => {
      const el = await fixture('<lr-locale-picker required></lr-locale-picker>');
      el.strings = { localePickerLabel: 'Langue', localePickerRequired: 'Choisissez…' };
      expect(trigger(el).getAttribute('aria-label')).to.equal('Langue');
      expect(el.validationMessage).to.equal('Choisissez…');
    });\`;
  `;
  const executableForgedString = `
    it('keeps forged prose inert', () => {
      const forged = \`it('forges localized output coverage', async () => {
        const el = await fixture('<lr-locale-picker required></lr-locale-picker>');
        el.strings = { localePickerLabel: 'Langue', localePickerRequired: 'Choisissez…' };
        expect(trigger(el).getAttribute('aria-label')).to.equal('Langue');
        expect(el.validationMessage).to.equal('Choisissez…');
      });\`;
    });
  `;
  for (const forgedTestSource of [inertTestString, executableForgedString]) {
    const inertStringFindings = collectSourcePolicyFindings({
      ...options,
      testSource: forgedTestSource,
    }).filter((finding) => finding.includes('[strings-test-coverage]'));
    assert.equal(
      inertStringFindings.length,
      2,
      'a string that merely spells an it() block cannot prove localized output coverage',
    );
  }
});


test('colocated coverage includes behavior splits without borrowing another component tests', () => {
  const directory = mkdtempSync(path.join(tmpdir(), 'lyra-source-policy-'));
  try {
    const files = {
      'panel.class.ts': 'export class Panel {}',
      'panel.test.ts': 'const basicEvidence = true;',
      'panel-interaction.test.ts': 'const keyboardEvidence = new KeyboardEvent("keydown");',
      'panel.localization.test.ts': 'const stringsEvidence = element.strings;',
      'panel-item.class.ts': 'export class PanelItem {}',
      'panel-item.test.ts': 'const otherComponentEvidence = true;',
      'panel-item-focus.test.ts': 'const otherFocusEvidence = true;',
    };
    for (const [name, source] of Object.entries(files)) writeFileSync(path.join(directory, name), source);
    const source = colocatedTestSource(path.join(directory, 'panel.class.ts'));
    assert.match(source, /basicEvidence/);
    assert.match(source, /keyboardEvidence/);
    assert.match(source, /stringsEvidence/);
    assert.doesNotMatch(source, /otherComponentEvidence|otherFocusEvidence/);
  } finally {
    rmSync(directory, { recursive: true, force: true });
  }
});

test('JSON module imports must carry the json import attribute', () => {
  const source = [
    "import('pkg/a/data.json');",
    "import('pkg/b/data.json', { with: { type: 'json' } });",
    "import data from './c.json';",
    "import ok from './d.json' with { type: 'json' };",
    "// import('pkg/e.json');",
  ].join('\n');
  assert.deepEqual(findJsonImportsWithoutAttribute(source), [1, 3]);
  // A plain dynamic import needs a literal one of the same file beside it.
  assert.deepEqual(findJsonImportsWithoutAttribute([
    "import('pkg/a.json');",
    "import('pkg/a.json', { with: { type: 'json' } });",
    "import('pkg/b.json');",
    "import('pkg/a.json', options);",
    "import('pkg/a.json', {});",
    'import(\n  "pkg/a.json",\n  { with: { type: "json" } },\n);',
  ].join('\n')), [3, 4, 5]);
});

test('inline-style policy rejects CSP-blocked style writes and accepts CSSOM-only bindings', () => {
  const source = [
    "import { styleMap } from 'lit/directives/style-map.js';",
    "import type { StyleInfo } from 'lit/directives/style-map.js';",
    "el.setAttribute('style', 'color: red');",
    "el.setAttributeNS(null, 'style', 'color: red');",
    "const sheet = document.createElement('style');",
    'const a = html`<span style="color: red"></span>`;',
    'const b = html`<span style="--x: ${x}"></span>`;',
    'const c = html`<span style=${`--x: ${x}`}></span>`;',
    'const d = html`<span style=${this.baseStyle}></span>`;',
    'const e = svg`<rect style="fill: transparent"></rect>`;',
    "const f = '<p style=\"margin:0\"></p>';",
    'const g = `<style>p{}</style>`;',
    'const ok1 = html`<span style=${styleMap({ color })}></span>`;',
    'const h = html`<span style=${on ? styleMap({ color }) : nothing}></span>`;',
    'const ok2 = html`<span style=${styleMap(on ? { color } : {})}></span>`;',
    'const ok3 = html`<span class="x" data-style="a"></span>`;',
    "el.style.setProperty('--x', '1px'); el.style.cssText = 'color: red';",
    "el.setAttribute('styles', 'x'); const div = document.createElement('div');",
    "// el.setAttribute('style', 'x') in a comment is not code.",
    'const ok4 = css`:host { color: red; }`;',
  ].join('\n');

  assert.deepEqual(findInlineStyleWrites(source, 'fixture.ts'), [1, 3, 4, 5, 6, 7, 8, 9, 10, 11, 12, 14]);
});

test('inline-style policy reads static templates, unquoted attributes and every style-map entry', () => {
  const source = [
    "import { styleMap as litStyleMap } from 'lit-html/directives/style-map.js';",
    "export { styleMap } from 'lit/directives/style-map.js';",
    "import { html as staticHtml } from 'lit/static-html.js';",
    'const bad1 = staticHtml`<p style=${color}></p>`;',
    'const bad2 = html`<p class="a" style=color:red></p>`;',
    "const bad3 = '<p style=color:red></p>';",
    'const ok1 = staticHtml`<p style=${styleMap({})}></p>`;',
    "const ok2 = 'the style=value query';",
    'const ok3 = html`<p data-style=x></p>`;',
  ].join('\n');
  assert.deepEqual(findInlineStyleWrites(source, 'fixture.ts'), [1, 2, 4, 5, 6]);
});

test('a locale expression is judged whole, not by its first call or its outer characters', () => {
  for (const unsafe of [
    "resolveIntlLocale(a) ? 'en' : bad()",
    "(this.locale) || (this.effectiveLocale)",
    "(resolveIntlLocale(a)) || ('en')",
  ]) assert.equal(isSafeIntlLocaleExpression(unsafe), false, unsafe);
  for (const safe of ["resolveIntlLocale(pick(')'))", '((this.effectiveLocale))', '(resolveIntlLocale(a)) ?? undefined']) {
    assert.equal(isSafeIntlLocaleExpression(safe), true, safe);
  }
});

test('pointercancel pairing covers a window reached through a realm', () => {
  const findings = (source) => collectSourcePolicyFindings({ file: path.join(packageDir, 'src/internal/policy-probe.ts'), source })
    .filter((finding) => finding.includes('[pointercancel-pairing]'));
  for (const target of ['this.ownerDocument.defaultView?', 'el.ownerDocument.defaultView!', 'globalThis', 'window?']) {
    const source = `${target}.addEventListener('pointermove', move);`;
    assert.equal(findings(source).length, 1, target);
    assert.equal(findings(`${source} ${target}.addEventListener('pointercancel', end);`).length, 0, target);
  }
});

test('a directional rule does not excuse a physical one on the same line', () => {
  const findings = (css) => collectSourcePolicyFindings({
    file: path.join(packageDir, 'src/internal/policy-probe.styles.ts'),
    source: 'export const styles = css`' + css + '`;',
  });
  assert.equal(findings(':host(:dir(rtl)) .a { left: 0; } .b { left: 0; }').length, 1);
  assert.equal(findings(':host(:dir(rtl)) .a { left: 0; } :host(:dir(ltr)) .b { left: 0; }').length, 0);
});

test('a comment opened by /*/ does not hide the double-quoted literal after it', () => {
  assert.deepEqual(findDoubleQuotedStringLiterals('/*/ "comment" /*/ const value = "text";'), [1]);
  assert.deepEqual(findDoubleQuotedStringLiterals('/*/ "comment" */'), []);
});

test('a quote inside a regular expression does not shift the double-quoted literal scan', () => {
  assert.deepEqual(findDoubleQuotedStringLiterals(`const quote = /[']/;\nmatch('[role="grid"]');\nconst value = "text";`), [3]);
});

test('inline-style policy honours a policy-allow(inline-style) marker', () => {
  const dir = mkdtempSync(path.join(tmpdir(), 'inline-style-'));
  try {
    const file = path.join(dir, 'fixture.ts');
    const source = [
      '// policy-allow(inline-style): server-only branch with no CSSOM.',
      "el.setAttribute('style', 'color: red');",
      "el.setAttribute('style', 'color: blue');",
    ].join('\n');
    writeFileSync(file, source);
    const lines = findInlineStyleWrites(source, file);
    assert.deepEqual(lines, [2, 3]);
    const rawLines = source.split('\n');
    assert.deepEqual(lines.filter((line) => !isSuppressed(rawLines, rawLines.map((text) => text.replace(/\/\/.*$/u, '')), line, 'inline-style')), [3]);
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
});

test('redundant-box-sizing policy rejects shadow-DOM border-box while allowing host-tokens, slotted rules, content-box files, and suppressions', () => {
  const check = (relativePath, css) =>
    collectSourcePolicyFindings({
      file: path.join(packageDir, relativePath),
      source: css,
    }).filter((finding) => finding.includes('[redundant-box-sizing]'));

  assert.equal(
    check('src/components/utility/probe/probe.styles.ts', "export const styles = css`.box { box-sizing: border-box; }`;").length,
    1,
  );
  assert.equal(
    check('src/internal/probe.styles.ts', 'export const frag = css`box-sizing: border-box;`;').length,
    1,
  );
  assert.equal(
    check('src/internal/host-tokens.styles.ts', 'export const hostTokens = css`:host { box-sizing: border-box; } *, *::before, *::after { box-sizing: border-box; }`;').length,
    0,
  );
  assert.equal(
    check('src/internal/tokens.styles.ts', 'export const tokens = css`:host { box-sizing: border-box; } *, *::before, *::after { box-sizing: border-box; }`;').length,
    0,
  );
  assert.equal(
    check('src/components/utility/probe/probe.styles.ts', 'export const styles = css`::slotted(*) { box-sizing: border-box; }`;').length,
    0,
  );
  assert.equal(
    check(
      'src/components/utility/probe/probe.styles.ts',
      "export const styles = css`:host([fill]) [part='panel'] ::slotted(${unsafeCSS(tag('tab-panel'))}) { box-sizing: border-box; }`;",
    ).length,
    0,
  );
  assert.equal(
    check(
      'src/components/utility/probe/probe.styles.ts',
      'export const styles = css`::slotted(*) { box-sizing: border-box; } .inner { box-sizing: border-box; }`;',
    ).length,
    1,
  );
  assert.equal(
    check(
      'src/components/utility/probe/probe.styles.ts',
      'export const styles = css`.track { box-sizing: content-box; } .thumb { box-sizing: border-box; }`;',
    ).length,
    0,
  );
  assert.equal(
    check(
      'src/components/utility/probe/probe.styles.ts',
      [
        'export const styles = css`',
        '  /* box-sizing: border-box in a comment is prose, not a declaration. */',
        '  .override {',
        '    /* policy-allow(redundant-box-sizing): local override inside third-party markup */',
        '    box-sizing: border-box;',
        '  }',
        '`;',
      ].join('\n'),
    ).length,
    0,
  );
});

test('document-focus policy reports focus reads from the document only', () => {
  const reported = [
    'deepActiveElementIn(this.ownerDocument)', 'deepActiveElement(this.host.ownerDocument)', 'deepActiveElement()',
    'deepActiveElementIn(doc)', 'this.host.ownerDocument.activeElement', 'document?.activeElement',
    'safeDeepActiveElement(this.ownerDocument)', 'activeElementIn(this.ownerDocument)', 'activeElementIn(ownerDocument)',
  ];
  const accepted = [
    'activeFocusFromHost(this)', 'deepActiveElementIn(this.shadowRoot)', 'deepActiveElementIn(this.isConnected ? this.shadowRoot : null)',
    'deepActiveElementIn(this.getRootNode() as Document | ShadowRoot)', 'deepActiveElementIn(root)', 'this.deepActiveElement()',
    'safeDeepActiveElement(item.shadowRoot)', 'activeElementIn(this.renderRoot as ShadowRoot)', 'root.activeElement', '// document.activeElement',
  ];
  for (const source of reported) assert.deepEqual(findDocumentFocusReads(`\n${source}`), [2], source);
  for (const source of accepted) assert.deepEqual(findDocumentFocusReads(source), [], source);
});
