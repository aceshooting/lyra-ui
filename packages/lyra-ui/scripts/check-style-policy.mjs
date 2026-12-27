import { existsSync, readdirSync, readFileSync } from 'node:fs';
import { dirname, join, relative, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { isMainModule } from './is-main-module.mjs';
import { componentRuntimeModules } from './lib/component-runtime-modules.mjs';

const defaultPackageDir = resolve(fileURLToPath(new URL('..', import.meta.url)));

// Web Awesome's public data-grid variables intentionally retain their unprefixed spelling so a
// consumer migration remains a mechanical tag rename. This is a closed, path-scoped compatibility
// set: the same names anywhere else, or a newly invented nineteenth alias, still fail below. Their
// declarations must continue to reference Lyra tokens, so the exception cannot smuggle raw design
// values into a component stylesheet.
const dataGridCompatibilityProperties = new Set([
  '--accent-color',
  '--background-color',
  '--border-color',
  '--border-radius',
  '--border-width',
  '--cell-padding',
  '--focus-ring',
  '--header-background',
  '--header-row-height',
  '--header-text-color',
  '--indent-size',
  '--max-height',
  '--row-height',
  '--row-hover-background',
  '--selected-background',
  '--stripe-background',
  '--text-color',
  '--transition-duration',
]);

// Closed exceptions for documented properties that are intentionally written by component code:
// declarative property/attribute bridges, read-only state outputs, per-record data channels, and
// mapped animation variables forwarded to an internal surface. Every other documented property is
// a consumer input and may not be declared by a production class any more than by its stylesheet.
export const classCssPropertyDeclarationExemptions = new Set([
  'agent-tools/stack-trace/stack-trace.class.ts:--lr-stack-trace-max-height',
  'conversation/code-block/code-block-shared.ts:--lr-code-block-max-height',
  'conversation/markdown/markdown-shared.ts:--lr-markdown-max-height',
  'data/context-meter/context-meter.class.ts:--lr-context-meter-segment-color',
  'data/heatmap/heatmap-semantics.ts:--lr-heatmap-color-steps-gradient',
  'data/table/table-geometry.ts:--lr-table-sticky-offset',
  'data/tree/tree-item.class.ts:--show-duration',
  'data/tree/tree-item.class.ts:--lr-tree-depth',
  'forms/code-editor/code-editor.class.ts:--lr-code-editor-tab-size',
  'forms/color-picker/color-picker-surface.ts:--lr-color-picker-grid-hue',
  'forms/color-picker/color-picker-surface.ts:--lr-color-picker-opacity-gradient',
  'forms/color-picker/color-picker-surface.ts:--lr-color-picker-swatch-color',
  'forms/color-picker/color-picker-swatches.ts:--lr-color-picker-swatch-color',
  'forms/color-picker/color-picker.class.ts:--lr-color-picker-swatch-color',
  'forms/slider/slider.class.ts:--lr-slider-tooltip-distance',
  'layout/split-panel/split-panel.class.ts:--max',
  'layout/widget/widget.class.ts:--lr-widget-backdrop-inset',
  'layout/widget/widget.class.ts:--lr-widget-fullscreen-inset',
  'media/media-card/media-card.class.ts:--lr-media-card-max-height',
  'media/pan-zoom/pan-zoom.class.ts:--lr-pan-zoom-zoom',
  'media/zoomable-frame/zoomable-frame.class.ts:--lr-zoomable-frame-zoom',
  'overlays/dialog/dialog.class.ts:--show-duration',
  'overlays/drawer/drawer.class.ts:--show-duration',
  'overlays/overlay/dropdown.class.ts:--show-duration',
  'overlays/overlay/popover.class.ts:--show-duration',
  'overlays/overlay/tooltip.class.ts:--show-delay',
  'overlays/popup/popup.class.ts:--auto-size-available-height',
  'overlays/popup/popup.class.ts:--auto-size-available-width',
  'retrieval/graph/graph-svg-runtime.ts:--lr-graph-hull-fill',
  'retrieval/graph/graph-svg-runtime.ts:--lr-graph-edge-color',
  'retrieval/graph/graph-svg-runtime.ts:--lr-graph-node-fill',
  'retrieval/source-picker/source-picker.class.ts:--lr-source-picker-depth',
  'utility/diff-view/diff-view.class.ts:--lr-diff-view-max-height',
  'utility/icon/icon.class.ts:--lr-icon-rotate',
  'utility/json-viewer/json-viewer.class.ts:--lr-json-viewer-max-height',
  'viewers/archive-viewer/archive-viewer.class.ts:--lr-archive-viewer-max-height',
  'viewers/calendar-viewer/calendar-viewer.class.ts:--lr-calendar-viewer-max-height',
  'viewers/contact-viewer/contact-viewer.class.ts:--lr-contact-viewer-max-height',
  'viewers/csv-viewer/csv-viewer.class.ts:--lr-csv-viewer-max-height',
  'viewers/dataset-viewer/dataset-viewer.class.ts:--lr-dataset-viewer-max-height',
  'viewers/document-preview/document-preview.class.ts:--lr-document-preview-max-height',
  'viewers/document-preview/document-preview.class.ts:--lr-document-preview-progress',
  'viewers/docx-viewer/docx-viewer.class.ts:--lr-docx-viewer-max-height',
  'viewers/ebook-viewer/ebook-viewer.class.ts:--lr-ebook-viewer-max-height',
  'viewers/email-viewer/email-viewer.class.ts:--lr-email-viewer-max-height',
  'viewers/geojson-view/geojson-viewer.class.ts:--lr-geojson-viewer-max-height',
  'viewers/html-viewer/html-viewer.class.ts:--lr-html-viewer-max-height',
  'viewers/notebook-viewer/notebook-viewer.class.ts:--lr-notebook-viewer-max-height',
  'viewers/pdf-viewer/pdf-viewer.class.ts:--lr-pdf-viewer-height',
  'viewers/pptx-viewer/pptx-viewer.class.ts:--lr-pptx-viewer-max-height',
  'viewers/spreadsheet-viewer/spreadsheet-viewer.class.ts:--lr-spreadsheet-viewer-max-height',
  'viewers/svg-viewer/svg-viewer.class.ts:--lr-svg-viewer-max-height',
  'viewers/xml-viewer/xml-tree-source-controller.ts:--lr-xml-viewer-max-height',
  'viewers/xml-viewer/xml-viewer.class.ts:--lr-xml-viewer-max-height',
]);

function styleFiles(directory) {
  if (!existsSync(directory)) return [];
  return readdirSync(directory, { withFileTypes: true }).flatMap((entry) => {
    const file = join(directory, entry.name);
    if (entry.isDirectory()) return styleFiles(file);
    return entry.name.endsWith('.styles.ts') ? [file] : [];
  });
}

function stripComments(source) {
  return source.replace(/\/\*[\s\S]*?\*\//g, (comment) =>
    comment.replace(/[^\n]/g, ' ')
  );
}

// Media and container conditions cannot consume CSS variables, so their thresholds stay literal.
// Only the condition is blanked: a declaration on the same line is judged like any other.
function maskQueryConditions(source) {
  return source.replace(/@(?:media|container)\b(?:\$\{[^}]*\}|[^{;])*/g, (condition) => condition.replace(/[^\n]/g, ' '));
}

// CSS math does not coerce a number zero to a length. Keep the canonical 0px identity in
// calc/min/max/clamp (including their var() fallbacks); all nonzero design lengths still need tokens.
function maskTypedMathZeros(source) {
  const functions = [];
  return source.replace(/([A-Za-z][\w-]*)\s*\(|\(|\)|(?<![\w.+-])0px\b/g, (token, name) => {
    if (token.endsWith('(')) functions.push(['calc', 'min', 'max', 'clamp'].includes(name));
    else if (token === ')') functions.pop();
    else if (token === '0px' && functions.includes(true)) return '   ';
    return token;
  });
}

const rawColor = /#[0-9a-fA-F]{3,8}\b|\brgb(?:a)?\(/;
const rawDimension = /(?<![\w-])[-+]?(?:\d+(?:\.\d+)?|\.\d+)(?:px|rem|em|ch)\b/;
const semanticProperty =
  /(?:^|[;{])\s*(?:font-size|--[\w-]*font-size|font-weight|line-height|z-index|border(?:-[\w]+)*-radius)\s*:\s*([^;}]+)/g;
const customProperty = /(?:^|[;{])\s*(--[A-Za-z][A-Za-z0-9-]*)\s*:([^;}]*)/g;

export function checkStylePolicy(
  packageDir = defaultPackageDir,
  {
    exemptions = classCssPropertyDeclarationExemptions,
    checkStaleExemptions = resolve(packageDir) === defaultPackageDir,
  } = {},
) {
  const resolvedPackageDir = resolve(packageDir);
  const componentsRoot = join(resolvedPackageDir, 'src', 'components');
  const internalRoot = join(resolvedPackageDir, 'src', 'internal');

  // These files are the reviewed source of the raw token values that every other stylesheet must
  // consume. Shared structural styles remain in scope; only value-definition modules are exempt.
  const internalTokenDefinitionFiles = new Set([
    join(internalRoot, 'sizes.styles.ts'),
    join(internalRoot, 'size-tiers.styles.ts'),
    join(internalRoot, 'minimum-pointer-target.styles.ts'),
    // The host remainder of the document token layer (the per-element reduced-motion safety net).
    join(internalRoot, 'host-tokens.styles.ts'),
    join(internalRoot, 'tokens', 'specialist-tokens.styles.ts'),
    join(internalRoot, 'tokens.styles.ts'),
    join(internalRoot, 'tokens', 'palette.styles.ts'),
    // Container queries cannot consume CSS variables, so shared thresholds stay literal here.
    join(internalRoot, 'container-breakpoints.styles.ts'),
    // lyra-docs: the fixed white-paper colours of a document page, which no theme may change.
    join(resolvedPackageDir, 'src', 'docx', 'docx-paper-tokens.styles.ts'),
  ]);
  const dataGridStyleFile = join(
    componentsRoot,
    'data',
    'data-grid',
    'data-grid.styles.ts'
  );

  // A companion package (lyra-gen, lyra-docs, lyra-live) has no components/internal split: its whole src is
  // component styling and follows the same policy.
  const allStyleFiles = existsSync(componentsRoot)
    ? [...styleFiles(componentsRoot), ...styleFiles(internalRoot)]
    : styleFiles(join(resolvedPackageDir, 'src'));
  const policyStyleFiles = allStyleFiles.filter((file) => !internalTokenDefinitionFiles.has(file));

  const componentDirectories = new Map();

  /** The runtime sources of a directory and the CSS custom properties they document, read once. */
  function componentDirectory(directory) {
    let component = componentDirectories.get(directory);
    if (!component) {
      const runtimeFiles = componentRuntimeModules(directory).map((file) => ({
        file,
        source: readFileSync(file, 'utf8'),
      }));
      const documented = new Set(runtimeFiles.flatMap(({ source }) =>
        [...source.matchAll(/@cssprop\s+(?:\[)?(--[A-Za-z_][A-Za-z0-9_-]*)/g)].map((match) => match[1])));
      component = { runtimeFiles, documented };
      componentDirectories.set(directory, component);
    }
    return component;
  }

  const findings = [];
  const usedExemptions = new Set();

  for (const directory of new Set(policyStyleFiles.map(dirname))) {
    const { runtimeFiles, documented: publicCssProperties } = componentDirectory(directory);
    if (publicCssProperties.size === 0) continue;
    for (const { file: runtimeFile, source: rawRuntimeSource } of runtimeFiles) {
      const runtimeSource = stripComments(rawRuntimeSource);
      const declarations = [
        ...runtimeSource.matchAll(/(["'`])(--[A-Za-z_][A-Za-z0-9_-]*)\1\s*:/g),
        ...runtimeSource.matchAll(/(["'`])(--[A-Za-z_][A-Za-z0-9_-]*)\s*:/g),
        ...runtimeSource.matchAll(
          /\.setProperty\(\s*(["'`])(--[A-Za-z_][A-Za-z0-9_-]*)\1/g
        ),
      ];
      for (const declaration of declarations) {
        const name = declaration[2];
        if (!publicCssProperties.has(name)) continue;
        const exemption = `${relative(componentsRoot, runtimeFile).replaceAll('\\', '/')}:${name}`;
        if (exemptions.has(exemption)) {
          usedExemptions.add(exemption);
          continue;
        }
        const line = runtimeSource.slice(0, declaration.index).split('\n').length;
        findings.push(
          `${runtimeFile}:${line}: documented CSS custom property must not be declared by component runtime code (${name})`
        );
      }
    }
  }

  if (checkStaleExemptions) {
    for (const exemption of exemptions) {
      if (!usedExemptions.has(exemption)) {
        findings.push(
          `scripts/check-style-policy.mjs: stale classCssPropertyDeclarationExemptions entry (${exemption}) matches no live runtime declaration`
        );
      }
    }
  }

  for (const file of policyStyleFiles) {
    const source = stripComments(readFileSync(file, 'utf8'));
    const publicCssProperties = componentDirectory(dirname(file)).documented;

    // The preference may be set on an ancestor. Component rules must use the inherited motion
    // tokens. The shared per-host safety net lives in host-tokens.styles.ts, outside this loop.
    for (const match of source.matchAll(/:host\((?:[^(){};]|\([^(){};]*\))*\)/giu)) {
      if (!/\[\s*data-lr-motion(?=[\s\]=~|^$*])/iu.test(match[0])) continue;
      const line = source.slice(0, match.index).split('\n').length;
      findings.push(`${file}:${line}: use inherited motion tokens instead of matching data-lr-motion on :host`);
    }

    // `container-type: inline-size` applies inline-size containment to the declaration's own box,
    // which removes content-based intrinsic sizing. In a shrink-to-fit flex/grid placement that
    // otherwise resolves the component to zero. Keep the fallback on the exact query-container rule
    // (host or internal part), so every new responsive surface is safe without relying on a distant
    // consumer allocation.
    for (const match of source.matchAll(
      /(?<![\w-])(?:container-type\s*:\s*|container\s*:[^;{}/]*\/\s*)inline-size\s*(?=[;}]|$)/g
    )) {
      const ruleStart = source.lastIndexOf('{', match.index);
      const ruleEnd = source.indexOf('}', match.index);
      const ruleBody = source.slice(ruleStart + 1, ruleEnd);
      if (!/contain-intrinsic-inline-size\s*:/.test(ruleBody)) {
        const line = source.slice(0, match.index).split('\n').length;
        findings.push(
          `${file}:${line}: inline-size query container must declare contain-intrinsic-inline-size in the same rule`
        );
      }
    }

    // A forced-colors hover or press outline that does not exclude :focus-visible replaces the keyboard
    // focus ring whenever the pointer rests on a focused control, because it comes later at equal or
    // higher specificity. Every such rule names :focus-visible (normally in a :not()).
    for (const media of source.matchAll(/@media\s*\(\s*forced-colors\s*:\s*active\s*\)\s*\{/g)) {
      let depth = 1;
      let end = media.index + media[0].length;
      while (depth > 0 && end < source.length) {
        if (source[end] === '{') depth += 1;
        else if (source[end] === '}') depth -= 1;
        end += 1;
      }
      const block = source.slice(media.index + media[0].length, end - 1);
      for (const rule of block.matchAll(/([^{}]+)\{([^{}]*)\}/g)) {
        const selector = rule[1];
        // `::part()` accepts no :not(); such rules keep the ring through a later rule of equal weight.
        if (!/:(?:hover|active)\b/.test(selector) || /focus-visible|::part\(/.test(selector)) continue;
        if (!/(?:^|[;\s])outline(?:-[a-z]+)?\s*:/.test(rule[2])) continue;
        const offset = media.index + media[0].length + rule.index + rule[1].length - rule[1].trimStart().length;
        const line = source.slice(0, offset).split('\n').length;
        findings.push(`${file}:${line}: forced-colors pointer-state outline must exclude :focus-visible`);
      }
    }

    const declarations = maskQueryConditions(source);
    // A --lr-transition-* token is a compound (duration and easing); inside a *-duration property it
    // makes the declaration invalid at computed-value time, so the duration silently falls back to 0s.
    // Read whole declarations, which often span lines. Durations read the --lr-duration-* tokens.
    for (const duration of declarations.matchAll(/(?<![\w-])[a-z][\w-]*-duration\s*:([^;{}]*)/g)) {
      if (/var\(\s*--lr-transition-/.test(duration[1])) {
        const line = declarations.slice(0, duration.index).split('\n').length;
        findings.push(`${file}:${line}: compound transition token in a duration property`);
      }
    }
    // A --lr-transition-* token already carries its timing function; a second one in the same
    // transition or animation item makes the whole declaration invalid at computed-value time.
    for (const shorthand of declarations.matchAll(/(?<![\w-])(?:transition|animation)\s*:([^;{}]*)/g)) {
      const items = [];
      let depth = 0;
      let start = 0;
      const value = shorthand[1];
      for (let index = 0; index <= value.length; index += 1) {
        const char = value[index];
        if (char === '(') depth += 1;
        else if (char === ')') depth -= 1;
        else if ((char === ',' && depth === 0) || index === value.length) {
          items.push(value.slice(start, index));
          start = index + 1;
        }
      }
      for (const item of items) {
        // A var() fallback is its own value, judged as written; only the item's own level counts here.
        const own = item.replace(/var\(\s*--_[\w-]+\s*,([\s\S]*)\)\s*$/, '$1');
        if (!/var\(--lr-transition-/.test(own)) continue;
        const rest = own.replace(/var\(--lr-transition-[\w-]+\)/g, '');
        if (/(?<![\w-])(?:ease(?:-in|-out|-in-out)?|linear|step-start|step-end)(?![\w-])|cubic-bezier\(|steps\(|var\(--lr-easing-/.test(rest)) {
          const line = declarations.slice(0, shorthand.index).split('\n').length;
          findings.push(`${file}:${line}: transition token paired with a second timing function`);
        }
      }
    }
    const dimensionLines = maskTypedMathZeros(declarations).split('\n');
    declarations.split('\n').forEach((line, index) => {
      if (rawColor.test(line) || /\bblack\b/.test(line)) {
        findings.push(`${file}:${index + 1}: raw color literal`);
      }
      if (rawDimension.test(dimensionLines[index])) {
        findings.push(`${file}:${index + 1}: raw dimension literal`);
      }

      for (const [, custom, value] of line.matchAll(customProperty)) {
        const isDataGridCompatibilityProperty =
          file === dataGridStyleFile && dataGridCompatibilityProperties.has(custom);
        if (!/^(?:--lr-|--shiki-)/.test(custom) && !isDataGridCompatibilityProperty) {
          findings.push(
            `${file}:${
              index + 1
            }: custom property must use a library or integration prefix (${custom})`
          );
        }
        if (isDataGridCompatibilityProperty && !value.includes('var(--lr-')) {
          findings.push(
            `${file}:${
              index + 1
            }: data-grid compatibility property must resolve through a --lr-* token (${custom})`
          );
        }
      }

      // A documented CSS custom property is a consumer input, so it must remain undeclared inside
      // the component's own shadow stylesheet. Any local declaration -- on :host, a state selector,
      // or an internal part -- wins over the value inherited from a theme/container ancestor. It can
      // also make a direct host value lose once the declaration sits on a descendant. Defaults belong
      // in the consuming var() fallback, or in a private --_lr-* value selected by size/variant rules;
      // a state rule re-points a private var that the paint site reads bare.
      // Scanning every declaration rather than only :host blocks keeps the invariant true across
      // refactors and catches multiple declarations written on one line.
      for (const declaration of line.matchAll(
        /(--[A-Za-z_][A-Za-z0-9_-]*)\s*:/g
      )) {
        const name = declaration[1];
        if (publicCssProperties.has(name)) {
          findings.push(
            `${file}:${
              index + 1
            }: documented CSS custom property must be consumed through a use-site/private fallback, not declared (${name})`
          );
        }
      }

      for (const property of line.matchAll(semanticProperty)) {
        const value = property[1].trim();
        const isGeometricRadius =
          /border(?:-[\w]+)*-radius/.test(property[0]) &&
          /^(?:0|50%)(?:\s|$)/.test(value);
        const isUnitlessZeroLineHeight =
          /line-height/.test(property[0]) && /^0(?:\s|$)/.test(value);
        if (
          !isGeometricRadius &&
          !isUnitlessZeroLineHeight &&
          /^(?:[-+]?\d|\.\d|bold\b)/.test(value)
        ) {
          findings.push(
            `${file}:${index + 1}: semantic property has a numeric literal`
          );
        }
      }
    });
  }

  return { allStyleFiles, policyStyleFiles, findings, packageDir: resolvedPackageDir };
}

if (isMainModule(import.meta.url)) {
  // Usage: node check-style-policy.mjs [packageDir] -- the argument exists for the self-test.
  const result = checkStylePolicy(process.argv[2] ?? defaultPackageDir);
  if (result.allStyleFiles.length === 0) {
    console.error(`Style policy found no *.styles.ts file below ${result.packageDir}.`);
    process.exitCode = 1;
  } else if (result.findings.length > 0) {
    console.error(`Style policy failed with ${result.findings.length} finding(s):`);
    for (const finding of result.findings) console.error(`- ${finding}`);
    process.exitCode = 1;
  } else {
    console.log(
      `Style policy passed for ${result.policyStyleFiles.length} style files.`
    );
  }
}
