import fs from 'node:fs';
import path from 'node:path';
import { packageDir } from './paths.mjs';
import { familyFromModule, normalizeManifest } from '../component-inventory.mjs';
import { htmlCommentEnd } from '../html-comments.mjs';
import { parseProgram, visitAst } from '../lib/ast.mjs';
import { runtimeModuleEdges } from '../lib/runtime-module-edges.mjs';
import { OPTIONAL_PEER_ENHANCEMENTS } from '../optional-peer-enhancements.mjs';

function resolveTypeScriptImport(importer, specifier) {
  const target = path.resolve(path.dirname(importer), specifier);
  const candidates = [
    target,
    target.replace(/\.js$/, '.ts'),
    path.join(target, 'index.ts'),
  ];
  return (
    candidates.find(
      (candidate) => fs.existsSync(candidate) && candidate.endsWith('.ts')
    ) || null
  );
}

const visitNodes = visitAst;

function parseOptionalPeerProgram(source, file) {
  return parseProgram(file, source);
}

function runtimeModuleSpecifiersFromProgram(program) {
  return runtimeModuleEdges(program).map(({ specifier }) => specifier);
}

// Every component's walk revisits the same shared modules; parse each source text once per process.
const optionalPeerScans = new Map();
function optionalPeerScan(file) {
  const source = fs.readFileSync(file, 'utf8');
  const cached = optionalPeerScans.get(file);
  if (cached?.source === source) return cached;
  const program = parseOptionalPeerProgram(source, file);
  const scan = { source, program, specifiers: runtimeModuleSpecifiersFromProgram(program) };
  optionalPeerScans.set(file, scan);
  return scan;
}

/** Runtime module specifiers only; comments, examples, strings and type-only edges never count. */
export function runtimeModuleSpecifiers(source, file = 'component.ts') {
  return runtimeModuleSpecifiersFromProgram(parseOptionalPeerProgram(source, file));
}

/** Sorted peers `tag` works without, or `null` when it needs every optional peer. */
export function optionalPeerEnhancementsForComponent(tag, optionalPeers, table = OPTIONAL_PEER_ENHANCEMENTS) {
  const peers = Object.hasOwn(table, tag) ? table[tag] : undefined;
  if (peers === undefined) return null;
  if (!Array.isArray(peers) || peers.length === 0 || new Set(peers).size !== peers.length) {
    throw new Error(`${tag}: optional-peer enhancements must be a non-empty list of distinct peers`);
  }
  const unknown = peers.filter((peer) => !optionalPeers.includes(peer));
  if (unknown.length > 0) {
    throw new Error(`${tag}: the component no longer loads ${unknown.join(', ')}; update OPTIONAL_PEER_ENHANCEMENTS`);
  }
  return [...peers].sort();
}

/**
 * Optional peers that are interchangeable for a tag: any one group satisfies it, rather than every
 * peer the tag needs. The groups must cover exactly the tag's optional peers that are not
 * enhancements, so a peer added or dropped in source fails generation until this table is reviewed.
 */
const OPTIONAL_PEER_ALTERNATIVES = Object.freeze({
  // The default modular engine, or canonical MapLibre with `engine="maplibre"`.
  'lr-map': [['@aceshooting/lyra-map'], ['maplibre-gl']],
  // SheetJS reads every workbook; without it, a built-in reader reads .xlsx through fflate and saxes.
  'lr-spreadsheet-viewer': [['xlsx'], ['fflate', 'saxes']],
});

/** Canonical (sorted) peer groups for `tag`, or `null` when no peer it needs can stand in for another. */
export function optionalPeerAlternativesForComponent(
  tag,
  optionalPeers,
  table = OPTIONAL_PEER_ALTERNATIVES,
  enhancements = OPTIONAL_PEER_ENHANCEMENTS,
) {
  const groups = Object.hasOwn(table, tag) ? table[tag] : undefined;
  if (groups === undefined) return null;
  if (!Array.isArray(groups) || groups.length < 2) {
    throw new Error(`${tag}: optional-peer alternatives need at least two groups`);
  }
  const canonical = groups.map((group) => {
    if (!Array.isArray(group) || group.length === 0 || new Set(group).size !== group.length) {
      throw new Error(`${tag}: each optional-peer alternative must be a non-empty list of distinct peers`);
    }
    return [...group].sort();
  }).sort((left, right) => left.join('\0').localeCompare(right.join('\0')));
  const union = [...new Set(canonical.flat())].sort();
  const extras = optionalPeerEnhancementsForComponent(tag, optionalPeers, enhancements) ?? [];
  const discovered = optionalPeers.filter((peer) => !extras.includes(peer)).sort();
  if (union.join('\0') !== discovered.join('\0')) {
    throw new Error(
      `${tag}: optional-peer alternatives cover ${union.join(', ') || 'nothing'} but the component loads ` +
        `${discovered.join(', ') || 'no optional peer'}; update OPTIONAL_PEER_ALTERNATIVES`
    );
  }
  return canonical;
}

// A composed child lends an optional peer to its parent only when the parent forwards the
// author-settable property that reaches it: a registered icon resolver routes `src`/`library`
// through the sanitized fetch path, each optional 3D renderer loads only once its owning element
// enables it, and a combobox sanitizes option html only from rows its `source` returns.
const CAPABILITY_GATES = [
  {
    modules: [
      'src/components/lr-icon.ts',
      'src/components/lr-icon-button.ts',
    ],
    tags: ['icon-button', 'icon'],
    attributes: ['src', 'library'],
  },
  {
    modules: ['src/internal/media-panorama.ts'],
    tags: ['image-viewer', 'video'],
    attributes: ['projection'],
  },
  {
    modules: ['src/components/retrieval/graph/graph-engine-adapter.ts'],
    tags: ['graph'],
    attributes: ['engine'],
  },
  {
    modules: ['src/components/retrieval/embedding-explorer/embedding-explorer-engine.ts'],
    tags: ['embedding-explorer'],
    attributes: ['engine'],
  },
  {
    // Option html arrives only through rows a `source` returns; a composite that never forwards
    // one cannot hand the combobox markup to sanitize.
    modules: ['src/components/forms/combobox/combobox-option-html.ts'],
    tags: ['combobox'],
    attributes: ['source'],
  },
  {
    // Map SVG image decoding and exported attribution run only when images or export are used;
    // a composite that renders a plain data-layer map cannot reach DOMPurify through `<lr-map>`.
    modules: [
      'src/components/media/map/map-images.ts',
      'src/components/media/map/map-export-attribution.ts',
    ],
    tags: ['map'],
    attributes: ['images', 'image-provider', 'imageProvider'],
  },
].map(({ modules, tags, attributes }) => ({
  modules: new Set(modules.map((module) => path.join(packageDir, module))),
  tags: new Set(tags.map((tag) => `lr-${tag}`)),
  attributes: new Set(attributes.map((name) => name.toLowerCase())),
}));

function rootAuthorSettablePropertyNames(component, rootFile) {
  const names = new Set(
    (component.surface?.properties ?? [])
      .filter(({ readonly }) => readonly !== true)
      .map(({ name }) => name)
  );
  if (names.size > 0) return names;
  // The tag-shaped registration entry re-exports its class module; read the members from there.
  const classModule = component.classModule
    ? path.join(packageDir, component.classModule)
    : (() => {
      if (!fs.existsSync(rootFile)) return null;
      const specifier = /^export \* from '(\.\/[^']+\.class)\.js';$/m.exec(fs.readFileSync(rootFile, 'utf8'))?.[1];
      return specifier ? path.join(path.dirname(rootFile), `${specifier}.ts`) : null;
    })();
  const classFile = classModule;
  if (!classFile || !fs.existsSync(classFile)) return names;
  const program = parseOptionalPeerProgram(fs.readFileSync(classFile, 'utf8'), classFile);
  visitNodes(program, (node) => {
    const hasPublicPropertyDecorator = (node.decorators ?? []).some(({ expression }) => {
      const callee = expression?.type === 'CallExpression' ? expression.callee : expression;
      return callee?.type === 'Identifier' && callee.name === 'property';
    });
    const isSettableField =
      (node.type === 'PropertyDefinition' || node.type === 'AccessorProperty') &&
      node.readonly !== true &&
      hasPublicPropertyDecorator;
    const isSetter = node.type === 'MethodDefinition' && node.kind === 'set';
    if (
      (isSettableField || isSetter) &&
      node.accessibility !== 'private' &&
      node.accessibility !== 'protected' &&
      node.key?.type === 'Identifier'
    ) {
      names.add(node.key.name);
    }
  });
  return names;
}

function expressionReadsAuthorSettableProperty(expression, propertyNames) {
  let found = false;
  visitNodes(expression, (node) => {
    if (found || node.type !== 'MemberExpression' || node.object?.type !== 'ThisExpression') return;
    const name = node.computed
      ? node.property?.type === 'Literal' && typeof node.property.value === 'string'
        ? node.property.value
        : null
      : node.property?.type === 'Identifier'
        ? node.property.name
        : null;
    if (name && propertyNames.has(name)) found = true;
  });
  return found;
}

const RAW_TEXT_TAGS = new Set([
  'script',
  'style',
  'textarea',
  'title',
  'xmp',
  'iframe',
  'noembed',
  'noframes',
  'noscript',
  'plaintext',
]);

/**
 * Reads the live start tags of static HTML, outside comments and raw text. `closed` holds each
 * complete tag as `{ name, attributes }`; `open` is the tag that the text ends in, or null. The last
 * attribute of `open` has `value: null` until its value starts.
 */
function scanLiveStartTags(prefix) {
  let mode = 'data';
  let tagState = null;
  let tagName = '';
  let attributes = [];
  const closed = [];
  let quote = null;
  let rawTextTag = null;

  const closeStartTag = () => {
    closed.push({ name: tagName, attributes });
    // A trailing slash does not make a non-void HTML raw-text element self-closing.
    mode = RAW_TEXT_TAGS.has(tagName) ? 'raw-text' : 'data';
    rawTextTag = mode === 'raw-text' ? tagName : null;
    tagState = null;
    tagName = '';
    quote = null;
  };
  const startAttribute = (character) => {
    attributes.push({ name: character.toLowerCase(), value: null });
    tagState = 'attribute-name';
  };

  for (let index = 0; index < prefix.length; index += 1) {
    const character = prefix[index];

    if (mode === 'raw-text') {
      if (
        rawTextTag !== 'plaintext' &&
        character === '<' &&
        prefix.slice(index + 2, index + 2 + rawTextTag.length).toLowerCase() === rawTextTag &&
        /[\t\n\f\r />]/.test(prefix[index + 2 + rawTextTag.length] ?? '') &&
        prefix[index + 1] === '/'
      ) {
        mode = 'ignored-tag';
        rawTextTag = null;
      }
      continue;
    }

    if (mode === 'ignored-tag') {
      if (character === '>') mode = 'data';
      continue;
    }

    if (mode === 'data') {
      if (prefix.startsWith('<!--', index)) {
        index = htmlCommentEnd(prefix, index) - 1;
      } else if (character === '<') {
        if (/[A-Za-z]/.test(prefix[index + 1] ?? '')) {
          mode = 'start-tag';
          tagState = 'tag-name';
          tagName = '';
          attributes = [];
        } else if (['/', '!', '?'].includes(prefix[index + 1])) {
          mode = 'ignored-tag';
        }
      }
      continue;
    }

    if (tagState === 'quoted-value') {
      if (character === quote) {
        quote = null;
        tagState = 'before-attribute';
      } else attributes.at(-1).value += character;
      continue;
    }

    if (tagState === 'tag-name') {
      if (/[\t\n\f\r ]/.test(character)) tagState = 'before-attribute';
      else if (character === '/') tagState = 'self-closing';
      else if (character === '>') closeStartTag();
      else tagName += character.toLowerCase();
      continue;
    }

    if (tagState === 'before-attribute') {
      if (/[\t\n\f\r ]/.test(character)) continue;
      if (character === '/') tagState = 'self-closing';
      else if (character === '>') closeStartTag();
      else startAttribute(character);
      continue;
    }

    if (tagState === 'attribute-name') {
      if (/[\t\n\f\r ]/.test(character)) tagState = 'after-attribute-name';
      else if (character === '=') tagState = 'before-value';
      else if (character === '/') tagState = 'self-closing';
      else if (character === '>') closeStartTag();
      else attributes.at(-1).name += character.toLowerCase();
      continue;
    }

    if (tagState === 'after-attribute-name') {
      if (/[\t\n\f\r ]/.test(character)) continue;
      if (character === '=') tagState = 'before-value';
      else if (character === '/') tagState = 'self-closing';
      else if (character === '>') closeStartTag();
      else startAttribute(character);
      continue;
    }

    if (tagState === 'before-value') {
      if (/[\t\n\f\r ]/.test(character)) continue;
      if (character === '"' || character === '\'') {
        quote = character;
        attributes.at(-1).value = '';
        tagState = 'quoted-value';
      } else if (character === '>') closeStartTag();
      else {
        attributes.at(-1).value = character;
        tagState = 'unquoted-value';
      }
      continue;
    }

    if (tagState === 'unquoted-value') {
      if (/[\t\n\f\r ]/.test(character)) tagState = 'before-attribute';
      else if (character === '>') closeStartTag();
      else attributes.at(-1).value += character;
      continue;
    }

    if (tagState === 'self-closing') {
      if (character === '>') closeStartTag();
      else if (!/[\t\n\f\r ]/.test(character)) startAttribute(character);
    }
  }
  const awaitsValue = tagState === 'before-value' || tagState === 'quoted-value';
  return { closed, open: mode === 'start-tag' ? { name: tagName, attributes, awaitsValue } : null };
}

/** The attribute that an expression right after `prefix` binds as a whole, with its tag. */
function boundAttribute(prefix) {
  const { open } = scanLiveStartTags(prefix);
  const attribute = open?.awaitsValue ? open.attributes.at(-1) : undefined;
  return attribute && !attribute.value?.trim() ? { tag: open.name, name: attribute.name.replace(/^\./, '') } : null;
}

function programForwardsCapability(program, propertyNames, gate) {
  if (propertyNames.size === 0) return false;
  let forwards = false;
  visitNodes(program, (node) => {
    if (
      forwards ||
      node.type !== 'TaggedTemplateExpression' ||
      node.tag?.type !== 'Identifier' ||
      node.tag.name !== 'html'
    ) return;
    const { expressions, quasis } = node.quasi;
    let prefix = '';
    for (let index = 0; index < expressions.length; index += 1) {
      prefix += quasis[index]?.value?.cooked ?? quasis[index]?.value?.raw ?? '';
      const bound = boundAttribute(prefix);
      if (
        bound &&
        gate.tags.has(bound.tag) &&
        gate.attributes.has(bound.name) &&
        expressionReadsAuthorSettableProperty(expressions[index], propertyNames)
      ) {
        forwards = true;
        return;
      }
      prefix += '\uFFFC';
    }
  });
  return forwards;
}

export function sourceForwardsRemoteIconCapability(
  source,
  propertyNames,
  file = 'component.ts'
) {
  return programForwardsCapability(
    parseOptionalPeerProgram(source, file),
    propertyNames,
    CAPABILITY_GATES[0]
  );
}

/** `programsPinComposedMapToMaplibre()` for one source text. */
export function sourcePinsComposedMapToMaplibre(source, file = 'component.ts') {
  return programsPinComposedMapToMaplibre([parseOptionalPeerProgram(source, file)]);
}

function programDefinesComponent(program) {
  return program.body.some(
    (statement) =>
      statement.type === 'ExpressionStatement' &&
      statement.expression?.type === 'CallExpression' &&
      statement.expression.callee?.type === 'Identifier' &&
      statement.expression.callee.name === 'defineElement'
  );
}

function mapStartTagsInProgram(program) {
  const tags = [];
  visitNodes(program, (node) => {
    if (
      node.type !== 'TaggedTemplateExpression' ||
      node.tag?.type !== 'Identifier' ||
      node.tag.name !== 'html'
    ) return;
    const { expressions, quasis } = node.quasi;
    let combined = '';
    for (let index = 0; index < quasis.length; index += 1) {
      combined += quasis[index]?.value?.cooked ?? quasis[index]?.value?.raw ?? '';
      if (index < expressions.length) combined += '\uFFFC';
    }
    tags.push(...scanLiveStartTags(combined).closed.filter(({ name }) => name === 'lr-map'));
  });
  return tags;
}

/**
 * True when a composite renders at least one `<lr-map>` and statically pins every occurrence to
 * `engine="maplibre"` without dynamically binding `engine` or `scene`. Such a host can never select
 * the modular `@aceshooting/lyra-map` engine or its scene bridge.
 */
function programsPinComposedMapToMaplibre(programs) {
  let seen = 0;
  for (const program of programs) {
    for (const startTag of mapStartTagsInProgram(program)) {
      seen += 1;
      const { attributes } = startTag;
      const binds = ({ name, value }) => /^\.?(?:engine|scene)$/.test(name) && value?.includes('\uFFFC');
      if (attributes.some(binds)) return false;
      if (attributes.find(({ name }) => name === 'engine')?.value?.toLowerCase() !== 'maplibre') return false;
    }
  }
  return seen > 0;
}

/**
 * Root registration follows the component's reviewed optional-peer policy, never the generated
 * allowlist. Peer-free components are safe to enroll automatically. A new peer-bearing component
 * remains fail-closed until its root behavior is reviewed; existing reviewed lazy-peer inclusion
 * and optional-peer-family exclusion decisions are retained.
 */
export function rootRegistrationMetadata(
  previous,
  optionalPeers,
  tag = previous?.tag ?? 'component'
) {
  if (!Array.isArray(optionalPeers))
    throw new TypeError(`${tag}: optionalPeers must be an array`);
  const priorExclusion = previous?.rootExclusion;
  if (
    ![undefined, null, 'optional-peer-family', 'unreviewed'].includes(
      priorExclusion
    )
  ) {
    throw new Error(
      `${tag}: unsupported root exclusion ${String(priorExclusion)}`
    );
  }
  if (optionalPeers.length === 0)
    return { rootIncluded: true, rootExclusion: null };
  if (priorExclusion === 'optional-peer-family') {
    return { rootIncluded: false, rootExclusion: 'optional-peer-family' };
  }
  if (previous?.rootIncluded === true && priorExclusion === null) {
    return { rootIncluded: true, rootExclusion: null };
  }
  return { rootIncluded: false, rootExclusion: 'unreviewed' };
}

/** A hard rename may inherit only the predecessor's reviewed root-registration policy. Component
 * maturity, qualification, dependencies, and public surface still start from the new tag itself. */
export function rootRegistrationPredecessorTag(tag) {
  return tag === 'lr-geojson-viewer' ? 'lr-geojson-view' : null;
}

export function optionalPeersForComponent(component, packageJson) {
  const peers = Object.keys(packageJson.peerDependencies ?? {}).filter(
    (peer) => packageJson.peerDependenciesMeta?.[peer]?.optional === true
  );
  const found = new Set();
  const seen = new Set();
  const programs = new Map();
  const rootFile = path.join(packageDir, component.registrationModule);
  const propertyNames = rootAuthorSettablePropertyNames(component, rootFile);
  const queue = [{ file: rootFile, rootOwned: true }];
  const rootPrograms = [];
  let childModularMapPeer = false;
  const gates = CAPABILITY_GATES.map((gate) => ({
    gate,
    reached: false,
    forwards: false,
    deferred: new Map(),
  }));
  // A gate settles only once the walk reaches one of its child-owned modules: against every root
  // program seen so far, then against each later one, re-queueing what it held back on success.
  const settle = (state, candidates) => {
    if (!state.reached || state.forwards) return;
    state.forwards = candidates.some((program) =>
      programForwardsCapability(program, propertyNames, state.gate)
    );
    if (state.forwards) {
      queue.push(...state.deferred.values());
      state.deferred.clear();
    }
  };

  while (queue.length) {
    const entry = queue.pop();
    if (!entry || !fs.existsSync(entry.file)) continue;
    const { file } = entry;
    let { rootOwned } = entry;
    let scan = programs.get(file);
    if (!scan) {
      scan = optionalPeerScan(file);
      programs.set(file, scan);
    }
    const { program } = scan;

    if (rootOwned && file !== rootFile && programDefinesComponent(program)) {
      rootOwned = false;
    }
    const gate = rootOwned ? undefined : gates.find((state) => state.gate.modules.has(file));
    if (gate && !gate.forwards) {
      if (!gate.reached) {
        gate.reached = true;
        settle(gate, rootPrograms);
      }
      if (!gate.forwards) {
        gate.deferred.set(file, { file, rootOwned });
        continue;
      }
    }

    const visitKey = `${rootOwned ? 'root' : 'child'}\0${file}`;
    if (seen.has(visitKey)) continue;
    seen.add(visitKey);

    if (rootOwned) {
      rootPrograms.push(program);
      for (const state of gates) settle(state, [program]);
    }

    for (const specifier of scan.specifiers) {
      for (const peer of peers) {
        if (specifier === peer || specifier.startsWith(`${peer}/`)) {
          if (!rootOwned && peer === '@aceshooting/lyra-map') childModularMapPeer = true;
          else found.add(peer);
        }
      }
      if (!specifier.startsWith('.')) continue;
      const resolved = resolveTypeScriptImport(file, specifier);
      if (resolved) queue.push({ file: resolved, rootOwned });
    }
  }
  if (childModularMapPeer && !programsPinComposedMapToMaplibre(rootPrograms)) {
    found.add('@aceshooting/lyra-map');
  }
  return [...found].sort();
}

export function retainedComponentQualityMetadata(previous) {
  return {
    qualification: structuredClone(
      previous?.qualification ?? {
        status: 'pending-generation',
        humanReview: 'pending',
        reviewer: null,
        reviewedAt: null,
        accessibility: 'not-recorded',
        scale: 'unmeasured',
        ledger: 'scripts/fixtures/component-qualification.json',
      }
    ),
    dependencies: structuredClone(
      previous?.dependencies ?? {
        direct: [],
        transitive: [],
        ledger: 'scripts/fixtures/component-integration.json',
      }
    ),
  };
}

export function lyraComponents(manifest, existing, packageJson) {
  const normalized = normalizeManifest(manifest, { ecosystem: 'lyra' });
  const existingByTag = new Map(
    (existing?.components ?? []).map((component) => [component.tag, component])
  );

  return normalized.map((entry) => {
    const classModule = entry.module;
    // Each tag registers from its tag-shaped entry, independent of the family/folder layout.
    const registrationModule = `src/components/${entry.tag}.ts`;
    const previous = existingByTag.get(entry.tag);
    const predecessorTag = rootRegistrationPredecessorTag(entry.tag);
    const previousRootRegistration =
      previous ??
      (predecessorTag ? existingByTag.get(predecessorTag) : undefined);
    const component = {
      tag: entry.tag,
      family: familyFromModule(classModule),
      classModule,
      registrationModule,
      rootIncluded: false,
      rootExclusion: 'unreviewed',
      optionalPeers: [],
      maturity: previous?.maturity ?? entry.maturity,
      ...retainedComponentQualityMetadata(previous),
      counterparts: [],
      surface: entry.surface,
    };
    component.optionalPeers = optionalPeersForComponent(component, packageJson);
    const alternatives = optionalPeerAlternativesForComponent(entry.tag, component.optionalPeers);
    const enhancements = optionalPeerEnhancementsForComponent(entry.tag, component.optionalPeers);
    if (alternatives || enhancements) {
      // Keep both beside the peers they qualify in the generated inventory.
      const ordered = {};
      for (const [key, value] of Object.entries(component)) {
        ordered[key] = value;
        if (key !== 'optionalPeers') continue;
        if (alternatives) ordered.optionalPeerAlternatives = alternatives;
        if (enhancements) ordered.optionalPeerEnhancements = enhancements;
      }
      for (const key of Object.keys(component)) delete component[key];
      Object.assign(component, ordered);
    }
    Object.assign(
      component,
      rootRegistrationMetadata(
        previousRootRegistration,
        component.optionalPeers,
        entry.tag
      )
    );
    return component;
  });
}
