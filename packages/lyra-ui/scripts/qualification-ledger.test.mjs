import { createHash } from 'node:crypto';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import test from 'node:test';

import { QUALIFICATION_DIMENSIONS } from './qualification-core.mjs';
import {
  buildQualificationLedger,
  parseSsrSource,
  qualificationApplicabilitySignals,
  renderQualificationDashboard,
  validateQualificationLedger,
  validateVisualQualificationManifest,
} from './qualification-ledger.mjs';

const sourceFile = (file, source) => ({ file, source });

test('security applicability recognizes both current and stale generation checks', () => {
  for (const comparison of ['generation === this.requestGeneration', 'generation !== this.requestGeneration']) {
    const signals = qualificationApplicabilitySignals({
      component: component('lr-request', 'stable'),
      packageDir: '/fixture',
      sources: [sourceFile('/fixture/request.class.ts', `const current = () => ${comparison};`)],
      styles: [],
      tests: [],
      interactiveTags: new Set(),
    });
    assert.deepEqual(signals.securitySignal, { file: 'request.class.ts', line: 1 }, comparison);
  }
});

test('qualification applicability ignores prose-only motion tokens', () => {
  const signals = qualificationApplicabilitySignals({
    component: component('lr-static', 'stable'),
    packageDir: '/fixture',
    sources: [sourceFile('/fixture/static.class.ts', `
      /** This component has no transition: or animation: of its own. */
      export class StaticComponent {}
    `)],
    styles: [sourceFile('/fixture/static.styles.ts', `
      export const styles = css\`
        /* prefers-reduced-motion and transition: opacity are documentation only. */
        :host { color: var(--lr-color-text); }
      \`;
    `)],
    tests: [],
    interactiveTags: new Set(),
  });
  assert.equal(signals.motionImplementation, null);
});

test('qualification applicability recognizes actual CSS and programmatic motion', () => {
  const cssSignals = qualificationApplicabilitySignals({
    component: component('lr-moving', 'stable'),
    packageDir: '/fixture',
    sources: [],
    styles: [sourceFile('/fixture/moving.styles.ts', `
      export const styles = css\`:host { transition: opacity var(--lr-transition-fast); }\`;
    `)],
    tests: [],
    interactiveTags: new Set(),
  });
  assert.equal(cssSignals.motionImplementation?.line, 1);

  const programmaticSignals = qualificationApplicabilitySignals({
    component: component('lr-moving', 'stable'),
    packageDir: '/fixture',
    sources: [sourceFile('/fixture/moving.class.ts', `
      export class Moving { run(node) { node.animate([{ opacity: 0 }, { opacity: 1 }]); } }
    `)],
    styles: [],
    tests: [],
    interactiveTags: new Set(),
  });
  assert.equal(programmaticSignals.motionImplementation?.line, 2);
});

test('qualification RTL evidence recognizes finite direction loops but not comments', () => {
  const tests = [sourceFile('/fixture/example.test.ts', `
    // A future test might use dir="rtl".
    const DIRECTIONS = ['ltr', 'rtl'] as const;
    for (const direction of DIRECTIONS) {
      it(direction, async () => {
        const el = await fixture(html\`<lr-example dir=\${direction}></lr-example>\`);
        expect(el.effectiveDirection).to.equal(direction);
      });
    }
  `)];
  const signals = qualificationApplicabilitySignals({
    component: component('lr-example', 'stable'),
    packageDir: '/fixture',
    sources: [],
    styles: [],
    tests,
    interactiveTags: new Set(),
  });
  assert.equal(signals.rtlSignal?.line, 4);

  const commentOnly = qualificationApplicabilitySignals({
    component: component('lr-example', 'stable'),
    packageDir: '/fixture',
    sources: [],
    styles: [],
    tests: [sourceFile('/fixture/comment.test.ts', '// dir="rtl"')],
    interactiveTags: new Set(),
  });
  assert.equal(commentOnly.rtlSignal, null);
});

test('keyboard applicability follows native, peer-created, and composed controls', () => {
  const native = qualificationApplicabilitySignals({
    component: component('lr-range', 'stable'),
    packageDir: '/fixture',
    sources: [sourceFile('/fixture/range.class.ts', `
      export class Range { render() { return html\`<input type="range">\`; } }
    `)],
    styles: [],
    tests: [],
    interactiveTags: new Set(),
  });
  assert.ok(native.interactiveSignal);

  const map = qualificationApplicabilitySignals({
    component: component('lr-map', 'stable', ['maplibre-gl']),
    packageDir: '/fixture',
    sources: [],
    styles: [],
    tests: [],
    interactiveTags: new Set(),
  });
  assert.ok(map.interactiveSignal);

  const wrapper = component('lr-wrapper', 'stable');
  wrapper.dependencies = { direct: ['lr-button'], transitive: [] };
  const composed = qualificationApplicabilitySignals({
    component: wrapper,
    packageDir: '/fixture',
    sources: [],
    styles: [],
    tests: [],
    interactiveTags: new Set(['lr-button']),
  });
  assert.ok(composed.interactiveSignal);
});

function write(file, source) {
  fs.mkdirSync(path.dirname(file), { recursive: true });
  fs.writeFileSync(file, source);
}

function component(tag, maturity, optionalPeers = []) {
  const name = tag.replace(/^lr-/, '');
  return {
    tag,
    family: 'utility',
    classModule: `src/components/utility/${name}/${name}.class.ts`,
    registrationModule: `src/components/${tag}.ts`,
    optionalPeers,
    maturity: { status: maturity },
  };
}

function componentSources(packageDir, tag) {
  const name = tag.replace(/^lr-/, '');
  const directory = path.join(packageDir, 'src', 'components', 'utility', name);
  write(path.join(directory, `${name}.class.ts`), `
    export class Fixture {
      render() { return html\`<button @click=\${this.activate}>Go</button>\`; }
      async load() { return safeFetchUrl(this.src); }
    }
  `);
  write(path.join(directory, `${name}.styles.ts`), `
    export const styles = css\`:host { transition: opacity var(--lr-transition-fast); }\`;
  `);
  write(path.join(directory, `${name}.test.ts`), `
    it('is accessible when populated in RTL at a narrow allocation', async () => {
      const el = await fixture(html\`<${tag} dir="rtl" .items=\${[1]}></${tag}>\`);
      el.style.inlineSize = '320px';
      new KeyboardEvent('keydown', { key: 'Enter' });
      matchMedia('(prefers-reduced-motion: reduce)');
      await expect(el).to.be.accessible();
    });
    it('fails closed when the peer loader rejects', async () => {
      await expect(loadPeer()).to.be.rejected;
    });
  `);
}

function fixture() {
  const packageDir = fs.mkdtempSync(path.join(os.tmpdir(), 'lyra-qualification-'));
  const components = [
    component('lr-stable', 'stable', ['fixture-peer']),
    component('lr-experimental', 'experimental'),
  ];
  for (const entry of components) componentSources(packageDir, entry.tag);
  const inventory = { schemaVersion: 1, components };
  const visualManifest = {
    schemaVersion: 1,
    coverageProfiles: {
      standard: { axes: ['light', 'dark', 'rtl'] },
      forced: { axes: ['light', 'forced-colors'] },
    },
    stories: [
      { id: 'stable--default', profile: 'forced' },
      { id: 'experimental--default', profile: 'standard' },
    ],
    tagCoverage: {
      'lr-stable': ['stable--default'],
      'lr-experimental': ['experimental--default'],
    },
    provenance: {
      generator: 'scripts/visual-regression.mjs',
      generatedBy: 'automated-coding-agent',
      generatedOn: '2026-08-02',
      sourceTree: { baseCommit: 'abc123', dirty: true },
      browser: { name: 'chromium', version: '1' },
      platform: { os: 'linux', arch: 'x64' },
      humanVisualReview: false,
    },
    baselineReview: {
      status: 'pending-human-review',
      reviewer: null,
      reviewedAt: null,
      knownLimitations: ['Fixture captures have no human review.'],
    },
  };
  const ledger = buildQualificationLedger({
    packageDir,
    inventory,
    exemptions: { schemaVersion: 2, exemptions: [] },
    visualManifest,
    ssrSource: `
      export const matrix = {
        [tag('experimental')]: reason('browser-constructor', 'fixture limitation'),
      };
    `,
  });
  return { packageDir, inventory, ledger, visualManifest };
}

test('projects human visual review only for the exact approved captures belonging to a tag', (t) => {
  const { packageDir, inventory, visualManifest } = fixture();
  t.after(() => fs.rmSync(packageDir, { recursive: true, force: true }));
  const bytes = Buffer.from('reviewed renderer output');
  const digest = createHash('sha256').update(bytes).digest('hex');
  visualManifest.axes = [
    { name: 'light', artifactPolicy: 'tracked-baseline' },
    { name: 'narrow', artifactPolicy: 'evidence-only' },
  ];
  visualManifest.coverageProfiles = { regular: { axes: ['light'] }, narrow: { axes: ['narrow'] } };
  visualManifest.stories = [
    { id: 'stable--default', profile: 'regular' },
    { id: 'experimental--default', profile: 'regular', comparisonPolicy: 'evidence-only' },
    { id: 'stable--narrow', profile: 'narrow' },
  ];
  visualManifest.provenance.humanVisualReview = true;
  visualManifest.baselineReview = {
    status: 'complete', reviewer: 'Global maintainer', reviewedAt: '2026-07-12',
    approvedCaptures: [{ story: 'stable--default', reviewer: 'Fixture reviewer', reviewedAt: '2026-06-08', hashes: { light: digest } }],
  };
  const pathToPng = path.join(packageDir, 'visual-baselines', 'stable--default', 'light.png');
  fs.mkdirSync(path.dirname(pathToPng), { recursive: true });
  fs.writeFileSync(pathToPng, bytes);
  const review = tag => {
    const ledger = buildQualificationLedger({ packageDir, inventory, exemptions: { schemaVersion: 2, exemptions: [] }, visualManifest, ssrSource: '' });
    const { status, reviewer, reviewedAt } = ledger.components.find(row => row.tag === tag).dimensions.visual;
    return [status, reviewer, reviewedAt];
  };
  const pending = ['pending-human-review', null, null];
  assert.deepEqual(review('lr-experimental'), pending, 'an evidence-only story never inherits historical approval');
  assert.deepEqual(review('lr-stable'), ['complete', 'Fixture reviewer', '2026-06-08']);
  visualManifest.tagCoverage['lr-stable'].push('stable--narrow');
  assert.deepEqual(review('lr-stable'), pending, 'one approved capture cannot approve a mixed set');
  visualManifest.tagCoverage['lr-stable'].pop();
  fs.writeFileSync(pathToPng, 'changed bytes');
  assert.deepEqual(review('lr-stable'), pending, 'changed pixels require fresh review');
  fs.rmSync(pathToPng);
  assert.deepEqual(review('lr-stable'), pending, 'a missing capture cannot remain approved');
  fs.writeFileSync(pathToPng, bytes);
  visualManifest.baselineReview.approvedCaptures = [];
  assert.deepEqual(review('lr-stable'), pending, 'a retained baseline alone is insufficient');
  delete visualManifest.tagCoverage['lr-stable'];
  assert.deepEqual(review('lr-stable'), ['not-enrolled', null, null]);
});

test('SSR classification distinguishes declared client rendering from render-and-hydrate', () => {
  const result = parseSsrSource(
    `[tag('client')]: reason('browser-constructor', 'requires a browser'),`,
    ['lr-client', 'lr-server'],
  );
  assert.deepEqual(result.get('lr-client'), { mode: 'client-render', reason: 'browser-constructor' });
  assert.deepEqual(result.get('lr-server'), { mode: 'render-and-hydrate', reason: null });
});

test('SSR classification accepts reviewed multiline/double-quoted reason declarations', () => {
  const result = parseSsrSource(
    `[ tag("client") ]: reason(\n      "browser-constructor",\n      "requires a browser",\n    ),`,
    ['lr-client', 'lr-server'],
  );
  assert.deepEqual(result.get('lr-client'), { mode: 'client-render', reason: 'browser-constructor' });
});

test('SSR classification ends the reason table at its own brace, not one in a type, string or comment', () => {
  const result = parseSsrSource(
    `export const LYRA_SSR_CLIENT_RENDER_REASONS: Readonly<Record<string, { code: string }>> = Object.freeze({
      // don't stop at this }
      [tag('client')]: reason('browser-constructor', 'reads a "}" while parsing'),
      [tag('second')]: reason('browser-global', 'later entry'),
    });
    export const OTHER = { [tag('other')]: capability('x') };`,
    ['lr-client', 'lr-second', 'lr-server'],
  );
  assert.equal(result.get('lr-client').mode, 'client-render');
  assert.equal(result.get('lr-second').mode, 'client-render');
  assert.equal(result.get('lr-server').mode, 'render-and-hydrate');
});

test('SSR classification fails closed on unparsed, duplicate, and unknown declarations', () => {
  assert.throws(
    () => parseSsrSource(`[tag('client')]: unsupported('browser-constructor'),`, ['lr-client']),
    /could not parse every client-render declaration/,
  );
  assert.throws(
    () => parseSsrSource(`
      [tag('client')]: reason('browser-constructor', 'one'),
      [tag('client')]: reason('browser-global', 'two'),
    `, ['lr-client']),
    /duplicate client-render declaration/,
  );
  assert.throws(
    () => parseSsrSource(`[tag('unknown')]: reason('browser-global', 'unknown'),`, ['lr-client']),
    /unknown client-render tag lr-unknown/,
  );
});

test('builds all dimensions for stable and experimental tags without conflating maturity', (t) => {
  const { packageDir, inventory, ledger } = fixture();
  t.after(() => fs.rmSync(packageDir, { recursive: true, force: true }));
  assert.equal(ledger.components.length, 2);
  assert.deepEqual(validateQualificationLedger(ledger, inventory), []);
  for (const record of ledger.components) {
    assert.deepEqual(Object.keys(record.dimensions).sort(), [...QUALIFICATION_DIMENSIONS].sort());
    assert.equal(record.dimensions.accessibility.status, 'automated');
    assert.equal(record.qualification.humanReview, 'pending');
    assert.ok(record.qualification.evidenceGaps.includes('assistiveTechnology'));
  }
  assert.equal(ledger.components.find(({ tag }) => tag === 'lr-stable').maturity, 'stable');
  assert.equal(ledger.components.find(({ tag }) => tag === 'lr-experimental').maturity, 'experimental');
  assert.equal(
    ledger.components.find(({ tag }) => tag === 'lr-experimental').dimensions.ssrHydration.mode,
    'client-render',
  );
  assert.equal(ledger.baselineProvenance.sourceCommit, 'abc123');
  assert.equal(ledger.baselineProvenance.sourceTreeDirty, true);
  assert.equal(ledger.baselineProvenance.humanVisualReview, false);
  assert.equal(ledger.summary.forcedColorsEnrolled, 1);
  assert.ok(ledger.components[0].knownLimitations.some((limitation) => /screen reader/i.test(limitation)));
});

test('test evidence uses stable titles instead of line numbers', (t) => {
  const { packageDir, ledger } = fixture();
  t.after(() => fs.rmSync(packageDir, { recursive: true, force: true }));
  for (const record of ledger.components) {
    for (const dimension of Object.values(record.dimensions)) {
      for (const entry of dimension.evidence ?? []) {
        if (!entry.file?.endsWith('.test.ts')) continue;
        assert.equal(typeof entry.test, 'string');
        assert.equal(Object.hasOwn(entry, 'line'), false);
      }
    }
  }
});

test('moving a titled keyboard test leaves its qualification reference unchanged', () => {
  const source = `it('activates with Enter', () => { new KeyboardEvent('keydown'); });`;
  const signals = (text) => qualificationApplicabilitySignals({
    component: component('lr-example', 'stable'), packageDir: '/fixture',
    sources: [], styles: [], interactiveTags: new Set(),
    tests: [sourceFile('/fixture/example.test.ts', text)],
  });
  assert.deepEqual(signals(source).keyboardSignal, signals(`\n// unrelated documentation\n${source}`).keyboardSignal);
  assert.deepEqual(signals(source).keyboardSignal, {
    file: 'example.test.ts', test: 'activates with Enter',
  });
});

test('keyboard and motion evidence ignores unused imports, bindings, and testless helpers', () => {
  const scan = (source) => qualificationApplicabilitySignals({
    component: component('lr-example', 'stable'), packageDir: '/fixture',
    sources: [], styles: [], interactiveTags: new Set(),
    tests: [sourceFile('/fixture/example.test.ts', source)],
  });
  for (const source of [
    `import { sendKeys, pressTab } from './helpers.js';`,
    `import type { KeyboardEvent } from './types.js';`,
    `const sendKeys = undefined; const pressTab = false;`,
    `function unused() { new KeyboardEvent('keydown'); }`,
    `import { stubReducedMotion, motionPreference, prefersReducedMotion } from './helpers.js';`,
    `const motionPreference = false; const prefersReducedMotion = undefined;`,
    `function stubReducedMotion() { matchMedia('(prefers-reduced-motion: reduce)'); }`,
  ]) {
    const signals = scan(`${source}\nit('renders', () => { expect(true).to.equal(true); });`);
    assert.equal(signals.keyboardSignal, null, source);
    assert.equal(signals.motionSignal, null, source);
  }
});

test('invoked keyboard and motion operations retain test titles with imports and local helpers', () => {
  const scan = (source) => qualificationApplicabilitySignals({
    component: component('lr-example', 'stable'), packageDir: '/fixture',
    sources: [], styles: [], interactiveTags: new Set(),
    tests: [sourceFile('/fixture/example.test.ts', source)],
  });
  for (const [prefix, operation, dimension] of [
    [`import { sendKeys } from './helpers.js';`, `await sendKeys({ press: 'Enter' });`, 'keyboardSignal'],
    [`import { sendKeys as keys } from './helpers.js';`, `await keys({ press: 'Enter' });`, 'keyboardSignal'],
    [``, `new window.KeyboardEvent('keydown');`, 'keyboardSignal'],
    [``, `const activate = () => { new KeyboardEvent('keydown'); }; activate();`, 'keyboardSignal'],
    [``, `await waitUntil(() => matchMedia('(prefers-reduced-motion: reduce)').matches);`, 'motionSignal'],
    [``, `window.matchMedia = (query) => ({ matches: query === '(prefers-reduced-motion: reduce)' });`, 'motionSignal'],
    [`function activate() { new KeyboardEvent('keydown'); }`, `activate();`, 'keyboardSignal'],
    [`const activate = () => { new KeyboardEvent('keydown'); };`, `activate();`, 'keyboardSignal'],
    [`function outer() { inner(); } function inner() { outer(); new KeyboardEvent('keydown'); }`, `outer();`, 'keyboardSignal'],
    [`import { stubReducedMotion } from './helpers.js';`, `stubReducedMotion(true);`, 'motionSignal'],
    [`import { stubReducedMotion as stub } from './helpers.js';`, `stub(true);`, 'motionSignal'],
    [`function configureMotion() { matchMedia('(prefers-reduced-motion: reduce)'); }`, `configureMotion();`, 'motionSignal'],
    [``, `matchMedia('(prefers-reduced-motion: no-preference)');`, 'motionSignal'],
  ]) {
    const source = `${prefix}\nit('exercises operation', async () => { ${operation} });`;
    const expected = { file: 'example.test.ts', test: 'exercises operation' };
    assert.deepEqual(scan(source)[dimension], expected, operation);
    assert.deepEqual(scan(`\n// unrelated documentation\n${source}`)[dimension], expected, operation);
  }
});

test('invoked setup hooks preserve operation evidence without crediting unused callbacks', () => {
  const scan = (source) => qualificationApplicabilitySignals({
    component: component('lr-example', 'stable'), packageDir: '/fixture',
    sources: [], styles: [], interactiveTags: new Set(),
    tests: [sourceFile('/fixture/example.test.ts', source)],
  });
  for (const hook of ['before', 'beforeEach', 'after', 'afterEach']) {
    const source = `import { sendKeys } from './helpers.js';\n${hook}(async () => { await sendKeys({ press: 'Tab' }); });`;
    assert.deepEqual(scan(source).keyboardSignal, { file: 'example.test.ts', line: 2 });
  }
  const source = `function configureMotion() { matchMedia('(prefers-reduced-motion: reduce)'); }\nbeforeEach(() => { configureMotion(); });`;
  assert.deepEqual(scan(source).motionSignal, { file: 'example.test.ts', line: 2 });
  const unused = scan(`it('renders', () => {
    const keyboard = () => { new KeyboardEvent('keydown'); };
    function motion() { matchMedia('(prefers-reduced-motion: reduce)'); }
    expect(true).to.equal(true);
  });`);
  assert.equal(unused.keyboardSignal, null);
  assert.equal(unused.motionSignal, null);
});

test('suite-local helpers retain the invoking test and obey lexical helper scope', () => {
  const source = `function activate() { new KeyboardEvent('keydown'); }
    describe('suite', () => {
      const activate = () => {};
      const enterOn = () => { new KeyboardEvent('keydown'); };
      it('does not use the outer helper', () => { activate(); });
      it('submits with Enter', () => { enterOn(); });
    });`;
  const signals = qualificationApplicabilitySignals({
    component: component('lr-example', 'stable'), packageDir: '/fixture',
    sources: [], styles: [], interactiveTags: new Set(),
    tests: [sourceFile('/fixture/example.test.ts', source)],
  });
  assert.deepEqual(signals.keyboardSignal, { file: 'example.test.ts', test: 'submits with Enter' });
});

test('visual qualification schema rejects dangling enrollment and invented pending review provenance', () => {
  const inventory = { components: [component('lr-stable', 'stable')] };
  const findings = validateVisualQualificationManifest({
    schemaVersion: 1,
    coverageProfiles: { standard: { axes: ['light'] } },
    stories: [{ id: 'known--default', profile: 'missing' }],
    tagCoverage: {
      'lr-unknown': ['known--default'],
      'lr-stable': ['missing--story'],
    },
    baselineReview: {
      status: 'pending-human-review',
      reviewer: 'Invented reviewer',
      reviewedAt: '2026-08-02',
    },
    provenance: { humanVisualReview: true },
  }, inventory);
  assert.ok(findings.some((finding) => finding.includes('unknown visual coverage profile')));
  assert.ok(findings.some((finding) => finding.includes('not in the public inventory')));
  assert.ok(findings.some((finding) => finding.includes('unknown story')));
  assert.ok(findings.some((finding) => finding.includes('must not invent')));
  assert.ok(findings.some((finding) => finding.includes('humanVisualReview=false')));
});

test('rejects unknown, duplicate and malformed per-capture human approvals', (t) => {
  const { packageDir, inventory, visualManifest } = fixture();
  t.after(() => fs.rmSync(packageDir, { recursive: true, force: true }));
  const partial = { story: 'stable--default', reviewer: 'Fixture reviewer', reviewedAt: '2026-06-08' };
  const reviewed = { ...partial, hashes: { light: 'a'.repeat(64) } };
  visualManifest.baselineReview.approvedCaptures = [
    reviewed, reviewed, { ...partial, story: 'missing--story', hashes: { light: 'b'.repeat(64) } },
    { ...partial, hashes: { dark: 'malformed' } },
  ];
  const findings = validateVisualQualificationManifest(visualManifest, inventory);
  assert.ok(findings.some(text => text.includes('stable--default/light: visual capture approval')));
  assert.ok(findings.some(text => text.includes('stable--default/dark: visual capture approval')));
  assert.ok(findings.some(text => text.includes('approval needs a known story')));
});

test('requires a real ISO calendar date string for capture and global approvals', (t) => {
  const { packageDir, inventory, visualManifest } = fixture();
  t.after(() => fs.rmSync(packageDir, { recursive: true, force: true }));
  visualManifest.provenance.humanVisualReview = true;
  const digest = '2'.repeat(64);
  for (const date of [['2026-10-08'], '2026-99-99', '2026-02-29', '2026-04-31', '2024-02-29']) {
    visualManifest.baselineReview = {
      status: 'complete', reviewer: 'Fixture reviewer', reviewedAt: date,
      approvedCaptures: [{ story: 'stable--default', reviewer: 'Fixture reviewer', reviewedAt: date, hashes: { light: digest } }],
    };
    const findings = validateVisualQualificationManifest(visualManifest, inventory);
    const invalid = date !== '2024-02-29';
    assert.equal(findings.some(text => text.includes('approval needs a known story')), invalid);
    assert.equal(findings.some(text => text.includes('complete visual review requires reviewer')), invalid);
  }
});

test('reports the visual review scope of enrolled tags independently of historical capture provenance', (t) => {
  const { packageDir, ledger } = fixture();
  t.after(() => fs.rmSync(packageDir, { recursive: true, force: true }));
  ledger.baselineProvenance.humanVisualReview = true;
  ledger.components[0].dimensions.visual.status = 'complete';
  const dashboard = renderQualificationDashboard(ledger);
  assert.match(dashboard, /Tags with human approval for every enrolled capture: 1 of 2/);
  assert.doesNotMatch(dashboard, /Complete human visual review: yes/);
});

test('validation rejects stale maturity, incomplete dimensions, and invented human or AT review', (t) => {
  const { packageDir, inventory, ledger } = fixture();
  t.after(() => fs.rmSync(packageDir, { recursive: true, force: true }));
  const invalid = structuredClone(ledger);
  invalid.components[0].maturity = 'stable' === invalid.components[0].maturity ? 'experimental' : 'stable';
  delete invalid.components[0].dimensions.rtl;
  invalid.components[0].dimensions.assistiveTechnology.status = 'verified';
  invalid.components[0].qualification.humanReview = 'complete';
  invalid.humanReview = { status: 'complete', reviewer: 'Someone', reviewedAt: '2026-08-02' };
  const findings = validateQualificationLedger(invalid, inventory);
  assert.ok(findings.some((finding) => finding.includes('maturity presentation is stale')));
  assert.ok(findings.some((finding) => finding.includes('dimensions are incomplete')));
  assert.ok(findings.some((finding) => finding.includes('assistive-technology')));
  assert.ok(findings.some((finding) => finding.includes('human-review')));
  assert.ok(findings.some((finding) => finding.includes('library-wide human review')));
});

test('dashboard exposes evidence gaps, provenance, and per-tag integration links', (t) => {
  const { packageDir, ledger } = fixture();
  t.after(() => fs.rmSync(packageDir, { recursive: true, force: true }));
  const markdown = renderQualificationDashboard(ledger);
  assert.match(markdown, /Human review status: \*\*pending\*\*/);
  assert.match(markdown, /Reviewer: \*\*none recorded\*\*/);
  assert.match(markdown, /Capture source commit: abc123/);
  assert.match(markdown, /Capture source tree dirty: yes/);
  assert.match(markdown, /component-integration\.md#lr-stable/);
  assert.match(markdown, /not verified/);
});
