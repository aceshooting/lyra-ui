import assert from 'node:assert/strict';
import test from 'node:test';
import { validateInventory } from '../../component-inventory.mjs';
import {
  optionalPeerAlternativesForComponent,
  optionalPeerEnhancementsForComponent,
  optionalPeersForComponent,
  runtimeModuleSpecifiers,
  sourceForwardsRemoteIconCapability,
  rootRegistrationMetadata,
  rootRegistrationPredecessorTag,
  expandLyraInventoryManifest,
} from '../../generate-component-inventory.mjs';
import { sourcePinsComposedMapToMaplibre } from '../source-analysis.mjs';
import { readJson } from './manifest-fixtures.mjs';

test('chart optional-peer attribution follows only reachable loader capabilities', () => {
  const packageJson = readJson('package.json');
  const peersFor = (registrationModule) =>
    optionalPeersForComponent({ registrationModule }, packageJson);

  assert.deepEqual(
    peersFor('src/components/lr-box-plot.ts'),
    ['@sgratzl/chartjs-chart-boxplot', 'chart.js'],
    'box plots load Chart.js core and their box-plot controller, not unrelated chart features'
  );
  assert.deepEqual(
    peersFor('src/components/lr-chart.ts'),
    ['chart.js', 'chartjs-plugin-annotation', 'chartjs-plugin-datalabels', 'chartjs-plugin-zoom'],
    'the configurable Chart.js wrapper retains its reachable feature peers'
  );
});

test('combobox option-html sanitizer reaches only composites that forward a source', () => {
  const packageJson = readJson('package.json');
  const peersFor = (registrationModule) =>
    optionalPeersForComponent({ registrationModule }, packageJson);

  assert.ok(
    peersFor('src/components/lr-combobox.ts').includes('dompurify'),
    'the combobox itself sanitizes source rows carrying html through the optional dompurify peer'
  );
  for (const tag of ['lr-condition-builder', 'lr-filter-bar', 'lr-country-picker']) {
    assert.ok(
      !peersFor(`src/components/${tag}.ts`).includes('dompurify'),
      `${tag} composes a combobox without forwarding a source, so it cannot reach its sanitizer`
    );
  }
});

test('interchangeable optional-peer groups cover exactly the peers a component loads', () => {
  const packageJson = readJson('package.json');
  const peers = optionalPeersForComponent({ registrationModule: 'src/components/lr-spreadsheet-viewer.ts' }, packageJson);
  assert.deepEqual(peers, ['fflate', 'saxes', 'xlsx'], 'the viewer loads SheetJS and both built-in reader peers');
  assert.deepEqual(
    optionalPeerAlternativesForComponent('lr-spreadsheet-viewer', peers),
    [['fflate', 'saxes'], ['xlsx']],
    'SheetJS alone, or fflate with saxes, satisfies the spreadsheet viewer'
  );
  assert.equal(optionalPeerAlternativesForComponent('lr-email-viewer', ['dompurify', 'postal-mime']), null);
  const table = { 'lr-x': [['a'], ['c', 'b']] };
  assert.deepEqual(optionalPeerAlternativesForComponent('lr-x', ['c', 'a', 'b'], table), [['a'], ['b', 'c']]);
  for (const [groups, discovered, reason] of [
    [[['a'], ['b']], ['a', 'b', 'c'], 'a discovered peer outside every group'],
    [[['a'], ['b', 'c']], ['a', 'b'], 'a group naming a peer the component no longer loads'],
    [[['a', 'b']], ['a', 'b'], 'a single group'],
    [[['a'], []], ['a'], 'an empty group'],
    [[['a', 'a'], ['b']], ['a', 'b'], 'a repeated peer'],
  ]) {
    assert.throws(() => optionalPeerAlternativesForComponent('lr-x', discovered, { 'lr-x': groups }), /lr-x/, reason);
  }
});

test('enhancement peers are a reviewed part of the peers a component loads', () => {
  const packageJson = readJson('package.json');
  const needs = (tag) => {
    const peers = optionalPeersForComponent({ registrationModule: `src/components/${tag}.ts` }, packageJson);
    const extras = optionalPeerEnhancementsForComponent(tag, peers) ?? [];
    return optionalPeerAlternativesForComponent(tag, peers) ?? peers.filter((peer) => !extras.includes(peer));
  };
  for (const tag of ['lr-icon', 'lr-icon-button', 'lr-combobox', 'lr-description-list', 'lr-help', 'lr-image-viewer',
    'lr-video', 'lr-video-playlist', 'lr-data-view', 'lr-code-block', 'lr-dashboard-grid', 'lr-chart-3d']) {
    assert.deepEqual(needs(tag), [], `${tag} works without any optional peer`);
  }
  assert.deepEqual(needs('lr-map'), [['@aceshooting/lyra-map'], ['maplibre-gl']]);
  assert.deepEqual(
    optionalPeersForComponent({ registrationModule: 'src/components/lr-geojson-viewer.ts' }, packageJson),
    ['maplibre-gl'],
    'geojson-viewer pins its internal map to engine="maplibre", so it never loads @aceshooting/lyra-map or dompurify',
  );
  assert.deepEqual(needs('lr-geojson-viewer'), ['maplibre-gl']);
  assert.deepEqual(needs('lr-line-chart'), ['chart.js']);
  assert.deepEqual(needs('lr-markdown-core'), ['dompurify', 'marked']);
  assert.deepEqual(needs('lr-graph'), ['d3-drag', 'd3-force', 'd3-selection', 'd3-zoom']);
  assert.deepEqual(needs('lr-model-viewer'), ['@aceshooting/lyra-3d']);
  assert.deepEqual(needs('lr-svg-viewer'), ['dompurify']);
  assert.equal(optionalPeerEnhancementsForComponent('lr-svg-viewer', ['dompurify']), null);
  assert.deepEqual(optionalPeerEnhancementsForComponent('lr-x', ['a', 'b', 'c'], { 'lr-x': ['c', 'a'] }), ['a', 'c']);
  for (const peers of [[], ['a', 'a'], ['gone']]) {
    assert.throws(() => optionalPeerEnhancementsForComponent('lr-x', ['a'], { 'lr-x': peers }), /lr-x/);
  }
  const groups = { 'lr-x': [['a'], ['b']] };
  assert.deepEqual(optionalPeerAlternativesForComponent('lr-x', ['a', 'b', 'c'], groups, { 'lr-x': ['c'] }), [['a'], ['b']]);
  assert.throws(() => optionalPeerAlternativesForComponent('lr-x', ['a', 'b', 'c'], groups, {}), /lr-x/);
});

test('the inventory contract accepts only alternatives that cover exactly the optional peers', () => {
  const inventory = readJson('scripts/fixtures/component-inventory.json');
  const viewer = inventory.components.find((component) => component.tag === 'lr-spreadsheet-viewer');
  const findingsFor = (patch) => {
    const copy = structuredClone(inventory);
    Object.assign(copy.components.find((component) => component.tag === 'lr-spreadsheet-viewer'), patch);
    return validateInventory(copy, {
      upstreamTags: readJson('scripts/fixtures/upstream-tags.json'),
      lyraManifest: expandLyraInventoryManifest(readJson('custom-elements.json')),
    }).filter((finding) => finding.includes('optionalPeerAlternatives'));
  };
  assert.ok(viewer, 'the inventory lists the spreadsheet viewer');
  assert.deepEqual(findingsFor({ optionalPeers: ['fflate', 'saxes', 'xlsx'], optionalPeerAlternatives: [['fflate', 'saxes'], ['xlsx']] }), []);
  assert.equal(findingsFor({ optionalPeers: ['fflate', 'saxes', 'xlsx'], optionalPeerAlternatives: [['xlsx']] }).length, 1);
  assert.equal(findingsFor({ optionalPeers: ['fflate', 'saxes', 'xlsx'], optionalPeerAlternatives: [['fflate'], ['xlsx']] }).length, 1);
  assert.equal(findingsFor({ optionalPeers: ['xlsx'], optionalPeerAlternatives: 'xlsx' }).length, 1);
  const extra = { optionalPeers: ['dompurify', 'fflate', 'saxes', 'xlsx'], optionalPeerAlternatives: [['fflate', 'saxes'], ['xlsx']] };
  assert.equal(findingsFor(extra).length, 1);
  assert.deepEqual(findingsFor({ ...extra, optionalPeerEnhancements: ['dompurify'] }), []);
});

test('comment examples do not create optional-peer prerequisites', () => {
  const packageJson = readJson('package.json');
  const peersFor = (registrationModule) =>
    optionalPeersForComponent({ registrationModule }, packageJson);

  assert.deepEqual(
    peersFor('src/components/lr-phone-input.ts'),
    [],
    'phone-input accepts a consumer-built adapter but imports no phone-number peer itself'
  );
  assert.deepEqual(
    peersFor('src/components/lr-flag.ts'),
    [],
    'flag-peer entry points, not the base flag registration, import the flags package'
  );
  assert.deepEqual(
    peersFor('src/components/lr-locale-picker.ts'),
    [],
    'locale-picker remains usable without the separately registered flags package'
  );
});

test('optional-peer parsing ignores imports written only in comments, examples, strings, and types', () => {
  assert.deepEqual(
    runtimeModuleSpecifiers(
      `
        /** @example import('comment-only-peer/example') */
        // import value from 'line-comment-peer';
        const prose = "import('string-only-peer')";
        import type { TypeOnly } from 'type-only-peer';
        export type { OtherType } from 'export-type-only-peer';
        import { runtime } from 'runtime-peer/subpath';
        const lazy = () => import('lazy-runtime-peer');
      `,
      'optional-peer-fixture.ts'
    ),
    ['runtime-peer/subpath', 'lazy-runtime-peer']
  );
});

test('HTML comment endings do not hide following composed-icon capabilities', () => {
  for (const comment of ['<!-- hidden -->', '<!-- hidden --!>', '<!-->', '<!--->']) {
    const source = 'class View { render() { return html`' + comment
      + '<lr-icon .src=${this.src}></lr-icon>`; } }';
    assert.equal(sourceForwardsRemoteIconCapability(source, new Set(['src']), 'icon.ts'), true, comment);
  }
});

test('composed-icon capability evidence requires an actual author-settable remote binding', () => {
  assert.equal(
    sourceForwardsRemoteIconCapability(
      `
        class SyntheticViewer {
          render() {
            return html\`<lr-icon .src=\${this.remoteArtwork}></lr-icon>\`;
          }
        }
      `,
      new Set(['remoteArtwork']),
      'synthetic-viewer.ts'
    ),
    true,
    'a differently named public property bound to the child src forwards remote capability'
  );
  assert.equal(
    sourceForwardsRemoteIconCapability(
      `
        class SyntheticToolbar {
          render() {
            return html\`<lr-icon-button library=\${this.brandGlyphs}></lr-icon-button>\`;
          }
        }
      `,
      new Set(['brandGlyphs']),
      'synthetic-toolbar.ts'
    ),
    true,
    'a differently named public property bound to the child library forwards remote capability'
  );
  assert.equal(
    sourceForwardsRemoteIconCapability(
      `
        class ProseBeforeIcon {
          render() {
            return html\`<p>Here's the icon</p><lr-icon .src=\${this.src}></lr-icon>\`;
          }
        }
      `,
      new Set(['src']),
      'prose-before-icon.ts'
    ),
    true,
    'an apostrophe in ordinary template text cannot hide a later live icon binding'
  );
  assert.equal(
    sourceForwardsRemoteIconCapability(
      `
        class QuotedAttributeBeforeIcon {
          render() {
            return html\`<p title="Here's \${this.copy}">Preview</p><lr-icon .src=\${this.src}></lr-icon>\`;
          }
        }
      `,
      new Set(['src']),
      'quoted-attribute-before-icon.ts'
    ),
    true,
    'quoted-attribute state survives an earlier interpolation and ends with its start tag'
  );
  assert.equal(
    sourceForwardsRemoteIconCapability(
      `
        class FixedGlyphWithUnrelatedSource {
          render() {
            void this.src;
            return html\`<lr-icon name="search"></lr-icon>\`;
          }
        }
      `,
      new Set(['src']),
      'fixed-glyph.ts'
    ),
    false,
    'merely declaring or reading a public src property is not forwarding evidence'
  );
  assert.equal(
    sourceForwardsRemoteIconCapability(
      `
        class NativeImage {
          render() {
            return html\`<img .src=\${this.remoteArtwork}>\`;
          }
        }
      `,
      new Set(['remoteArtwork']),
      'native-image.ts'
    ),
    false,
    'a remote binding on an unrelated element is not composed-icon forwarding evidence'
  );
  assert.equal(
    sourceForwardsRemoteIconCapability(
      `
        const internalLibrary = 'system';
        const render = () => html\`<lr-icon .library=\${internalLibrary}></lr-icon>\`;
      `,
      new Set(['brandGlyphs']),
      'internal-icon.ts'
    ),
    false,
    'an internal binding that reads no author-settable property does not expose the capability'
  );
  assert.equal(
    sourceForwardsRemoteIconCapability(
      `
        class CommentedOutIcon {
          render() {
            return html\`<!-- <lr-icon .src=\${this.src}></lr-icon> -->\`;
          }
        }
      `,
      new Set(['src']),
      'commented-out-icon.ts'
    ),
    false,
    'an icon-like binding inside an HTML comment is not a live composed capability'
  );
  assert.equal(
    sourceForwardsRemoteIconCapability(
      `
        class InterpolatedComment {
          render() {
            return html\`<!-- \${this.src}<lr-icon .src=\${this.src}></lr-icon> -->\`;
          }
        }
      `,
      new Set(['src']),
      'interpolated-comment.ts'
    ),
    false,
    'HTML-comment state survives earlier interpolations in the same template'
  );
  assert.equal(
    sourceForwardsRemoteIconCapability(
      `
        class TextareaExample {
          render() {
            return html\`<textarea><lr-icon .src=\${this.src}></lr-icon></textarea>\`;
          }
        }
      `,
      new Set(['src']),
      'textarea-example.ts'
    ),
    false,
    'icon-like source text inside a raw-text element is not a live start tag'
  );
  assert.equal(
    sourceForwardsRemoteIconCapability(
      `
        class LegacyRawTextExample {
          render() {
            return html\`<xmp/><lr-icon .src=\${this.src}></lr-icon>\`;
          }
        }
      `,
      new Set(['src']),
      'legacy-raw-text-example.ts'
    ),
    false,
    'a slash cannot self-close a legacy HTML raw-text container and expose hidden markup'
  );
});

test('composed registrations inherit optional peers only when the parent forwards their capability', () => {
  const packageJson = readJson('package.json');
  const peersFor = (registrationModule) =>
    optionalPeersForComponent({ registrationModule }, packageJson);

  // Positive case: video and video-playlist forward an author-settable `iconLibrary` straight
  // into their composed `<lr-icon library=${...}>`, which a registered resolver can route through
  // the same sanitized-fetch path a direct `src` uses -- so they DO inherit the icon's peer.
  // Video also owns the optional panorama renderer, so its own 3D companion peer is listed too.
  assert.deepEqual(
    peersFor('src/components/lr-video.ts'),
    ['@aceshooting/lyra-3d', 'dompurify'],
    'video forwards iconLibrary to every composed icon and therefore retains sanitizer capability'
  );
  assert.deepEqual(
    peersFor('src/components/lr-video-playlist.ts'),
    ['dompurify'],
    'video-playlist forwards iconLibrary but never a projection, so its video cannot load the 3D renderer'
  );
  assert.ok(
    peersFor(
      'src/components/lr-knowledge-graph-explorer.ts'
    ).includes('@aceshooting/lyra-3d'),
    'the knowledge-graph explorer forwards its engine preference into the composed graph'
  );
  assert.deepEqual(
    peersFor('src/components/lr-command-palette.ts'),
    [],
    'a fixed built-in search glyph does not expose the icon remote-source capability'
  );
  assert.deepEqual(
    peersFor('src/components/lr-condition-builder.ts'),
    [],
    'a fixed built-in remove glyph does not expose the icon-button remote-source capability'
  );
});

test('root registration derives from reviewed peer policy without reading generated artifacts', () => {
  assert.equal(
    rootRegistrationPredecessorTag('lr-geojson-viewer'),
    'lr-geojson-view'
  );
  assert.equal(rootRegistrationPredecessorTag('lr-unrelated'), null);
  assert.deepEqual(
    rootRegistrationMetadata(
      { tag: 'lr-new', rootIncluded: false, rootExclusion: 'unreviewed' },
      [],
      'lr-new'
    ),
    { rootIncluded: true, rootExclusion: null },
    'a newly discovered peer-free component is enrolled automatically'
  );
  assert.deepEqual(
    rootRegistrationMetadata(
      { rootIncluded: true, rootExclusion: null },
      ['lazy-peer'],
      'lr-lazy'
    ),
    { rootIncluded: true, rootExclusion: null },
    'a reviewed lazy-peer component remains in the root barrel'
  );
  assert.deepEqual(
    rootRegistrationMetadata(
      { rootIncluded: false, rootExclusion: 'optional-peer-family' },
      ['eager-peer'],
      'lr-opt-in'
    ),
    { rootIncluded: false, rootExclusion: 'optional-peer-family' },
    'a reviewed opt-in peer family remains excluded'
  );
  assert.deepEqual(
    rootRegistrationMetadata(undefined, ['new-peer'], 'lr-unreviewed-peer'),
    { rootIncluded: false, rootExclusion: 'unreviewed' },
    'new peer-bearing components fail closed pending an explicit policy decision'
  );
  assert.throws(
    () =>
      rootRegistrationMetadata(
        { rootIncluded: false, rootExclusion: 'invented' },
        [],
        'lr-bad'
      ),
    /unsupported root exclusion invented/
  );
});

test('text that looks like a binding inside an attribute value binds nothing', () => {
  for (const [markup, forwards] of [
    ['<lr-icon name="search" title="debug src=${this.src}"></lr-icon>', false],
    ['<lr-icon title=\'debug library="${this.src}"\'></lr-icon>', false],
    ['<lr-icon data-src=${this.src}></lr-icon>', false],
    ['<lr-icon title="debug src=" .src="${this.src}"></lr-icon>', true],
    ['<LR-ICON SRC = ${this.src}></LR-ICON>', true],
  ]) {
    const source = `class Probe { render() { return html\`${markup}\`; } }`;
    assert.equal(sourceForwardsRemoteIconCapability(source, new Set(['src']), 'probe.ts'), forwards, markup);
  }
  for (const [markup, pinned] of [
    ['<lr-map title=\'Use engine="maplibre" here\'></lr-map>', false],
    ['<lr-map engine="maplibre" title="scene=${this.scene}"></lr-map>', true],
    ['<lr-map engine="maplibre" .scene=${this.scene}></lr-map>', false],
    ['<lr-map engine=${this.engine}></lr-map>', false],
    ['<lr-map engine="maplibre"></lr-map><lr-map></lr-map>', false],
    ['<!-- <lr-map></lr-map> --><lr-map engine=maplibre></lr-map>', true],
  ]) {
    assert.equal(sourcePinsComposedMapToMaplibre(`const view = html\`${markup}\`;`), pinned, markup);
  }
});
