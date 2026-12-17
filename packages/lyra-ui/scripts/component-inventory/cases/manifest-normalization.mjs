import assert from 'node:assert/strict';
import test from 'node:test';
import { normalizeDeclaration, normalizeManifest } from '../../component-inventory.mjs';
import { expandLyraInventoryManifest } from '../../generate-component-inventory.mjs';
import cemConfig from '../../../custom-elements-manifest.config.js';
import { compactManifest, expandManifestInheritance } from '../../manifest-compact.mjs';
import { readJson } from './manifest-fixtures.mjs';

test('normalization keeps public contracts and rejects analyzer implementation detail', () => {
  const normalized = normalizeDeclaration(
    {
      tagName: 'wa-example',
      customElement: true,
      status: 'stable',
      since: '3.0',
      attributes: [
        {
          name: 'open',
          fieldName: 'open',
          type: { text: 'boolean' },
          default: 'false',
        },
      ],
      members: [
        {
          kind: 'field',
          name: 'open',
          attribute: 'open',
          type: { text: 'boolean' },
          default: 'false',
        },
        {
          kind: 'field',
          name: 'secret',
          privacy: 'private',
          type: { text: 'string' },
        },
        {
          kind: 'field',
          name: 'currentTime',
          type: { text: 'CSSNumberish' },
        },
        {
          kind: 'field',
          name: 'keyframes',
          type: { text: 'Keyframe[] | undefined' },
          default: 'undefined',
        },
        { kind: 'method', name: 'handleClick' },
        { kind: 'method', name: 'render' },
        {
          kind: 'method',
          name: 'addEventListener',
          inheritedFrom: {
            name: 'WebAwesomeElement',
            module: 'internal/webawesome-element.js',
          },
        },
        {
          kind: 'method',
          name: 'show',
          description: 'Shows the component.',
          return: { type: { text: 'Promise<void>' } },
        },
        {
          kind: 'method',
          name: 'hide',
          description:
            'Hides the component without publishing a return contract.',
        },
        {
          kind: 'method',
          name: 'openSubmenu',
          inheritedFrom: {
            name: 'LyraDropdownItem',
            module: 'dropdown-item.class.js',
          },
          return: { type: { text: 'void' } },
        },
        {
          kind: 'method',
          name: 'closeSubmenu',
          inheritedFrom: {
            name: 'LyraDropdownItem',
            module: 'dropdown-item.class.js',
          },
          return: { type: { text: 'void' } },
        },
        {
          kind: 'method',
          name: 'setCustomValidity',
          parameters: [{ name: 'message', default: "''" }],
        },
      ],
      events: [
        {
          name: 'wa-before-open',
          description: 'Cancelable; preventDefault() keeps it closed.',
        },
        { name: 'wa-after-open', description: 'Emitted after opening.' },
        {
          name: 'wa-request',
          description: 'Not cancelable; preventDefault() has no effect.',
        },
        {
          name: 'wa-mixed',
          description:
            'Cancelable for commits and non-cancelable for live feedback.',
        },
      ],
      slots: [{ name: '', description: 'Default content.' }],
      cssParts: [{ name: 'base' }],
      cssProperties: [{ name: '--duration', default: '200ms' }],
      cssStates: [{ name: 'open' }],
    },
    { ecosystem: 'webawesome' }
  );

  assert.deepEqual(
    normalized.attributes.map((entry) => entry.name),
    ['open']
  );
  assert.deepEqual(
    normalized.methods.map((entry) => entry.name),
    ['closeSubmenu', 'hide', 'openSubmenu', 'setCustomValidity', 'show'],
    'reviewed public submenu controls survive inheritedFrom metadata while unreviewed internals do not'
  );
  assert.deepEqual(
    normalized.properties.map((entry) => entry.name),
    ['currentTime', 'keyframes', 'open'],
    'reviewed Web Animations property-only fields remain public without inventing attributes'
  );
  assert.equal(
    normalized.methods.find(({ name }) => name === 'hide').overloads[0]
      .returnType,
    'unspecified-public-documentation',
    'an absent upstream return contract is a wildcard, not an invented unknown return type'
  );
  assert.equal(
    normalized.methods.find(({ name }) => name === 'show').overloads[0]
      .returnType,
    'Promise<void>',
    'an explicit published return type remains structural comparison data'
  );
  assert.equal(
    normalized.methods.find(({ name }) => name === 'setCustomValidity')
      .overloads[0].parameters[0].type,
    'unspecified-public-documentation',
    'an absent upstream parameter type stays an explicit wildcard rather than invented unknown'
  );
  assert.deepEqual(
    normalized.events.map(({ name, cancelable }) => ({ name, cancelable })),
    [
      { name: 'wa-after-open', cancelable: 'unspecified-public-documentation' },
      { name: 'wa-before-open', cancelable: 'always' },
      { name: 'wa-mixed', cancelable: 'conditional' },
      { name: 'wa-request', cancelable: 'never' },
    ]
  );
  assert.deepEqual(
    normalized.cssStates.map((entry) => entry.name),
    ['open']
  );
  assert.equal(normalized.maturity.status, 'stable');
  assert.equal(normalized.maturity.since, '3.0');

  assert.throws(
    () =>
      normalizeDeclaration(
        {
          customElement: true,
          tagName: 'lr-malformed-css',
          cssProperties: [{}],
        },
        { ecosystem: 'lyra' }
      ),
    /lr-malformed-css: malformed CSS custom-property manifest entry/,
    'a malformed CEM annotation fails with its tag instead of crashing during an anonymous sort'
  );
});

test('normalization retains the documented Markdown API after shared-base extraction', () => {
  const normalized = normalizeDeclaration(
    {
      tagName: 'lr-markdown',
      customElement: true,
      members: [
        {
          kind: 'field',
          name: 'languages',
          type: { text: 'Record<string, unknown> | undefined' },
          inheritedFrom: { name: 'MarkdownRuntimeBase' },
        },
        {
          kind: 'field',
          name: 'marked',
          type: { text: 'LyraMarkedParser | undefined' },
          readonly: true,
          inheritedFrom: { name: 'MarkdownRuntimeBase' },
        },
        {
          kind: 'method',
          name: 'getHeadingTree',
          return: { type: { text: 'MarkdownHeadingItem[]' } },
          inheritedFrom: { name: 'MarkdownRuntimeBase' },
        },
        {
          kind: 'method',
          name: 'renderMarkdown',
          return: { type: { text: 'void' } },
          inheritedFrom: { name: 'MarkdownRuntimeBase' },
        },
      ],
    },
    { ecosystem: 'lyra' }
  );

  assert.deepEqual(
    normalized.properties.map(({ name }) => name),
    ['languages', 'marked']
  );
  assert.deepEqual(
    normalized.methods.map(({ name }) => name),
    ['getHeadingTree', 'renderMarkdown']
  );
});

test('normalization retains the documented typed-chart API inherited from the generic chart', () => {
  const normalized = normalizeDeclaration(
    {
      tagName: 'lr-bar-chart',
      customElement: true,
      members: [
        {
          kind: 'field',
          name: 'chart',
          type: { text: 'LyraChartInstance | undefined' },
          readonly: true,
          inheritedFrom: { name: 'LyraChart' },
        },
        {
          kind: 'method',
          name: 'renderChart',
          return: { type: { text: 'void' } },
          inheritedFrom: { name: 'LyraChart' },
        },
      ],
    },
    { ecosystem: 'lyra' }
  );

  assert.deepEqual(normalized.properties.map(({ name }) => name), ['chart']);
  assert.deepEqual(normalized.methods.map(({ name }) => name), [
    'renderChart',
  ]);
});

test('normalization retains the canonical GeoJSON search API without the retired tag', () => {
  const components = new Map(
    normalizeManifest(
      expandLyraInventoryManifest(readJson('custom-elements.json')),
      { ecosystem: 'lyra' }
    ).map((component) => [component.tag, component])
  );
  const canonical = components.get('lr-geojson-viewer');
  assert.ok(canonical);
  assert.equal(components.has('lr-geojson-view'), false);
  for (const name of ['scrollToAnchor', 'search', 'searchNext', 'searchPrevious']) {
    assert.ok(canonical.surface.methods.some((method) => method.name === name), name);
  }
});

test('direct Lyra nonprivate fields and methods remain normalized even when descriptions are blank', () => {
  const declaration = {
    kind: 'class',
    customElement: true,
    tagName: 'lr-example',
    members: [
      {
        kind: 'field',
        name: 'published',
        type: { text: 'string' },
        default: "''",
      },
      {
        kind: 'field',
        name: '_underscoredButPublic',
        type: { text: 'string' },
        default: "''",
      },
      {
        kind: 'field',
        name: 'privateState',
        privacy: 'private',
        type: { text: 'string' },
      },
      {
        kind: 'method',
        name: 'onActivate',
        return: { type: { text: 'void' } },
      },
      {
        kind: 'method',
        name: 'formResetCallback',
        return: { type: { text: 'void' } },
      },
      { kind: 'method', name: 'render', return: { type: { text: 'unknown' } } },
      {
        kind: 'method',
        name: 'privateHook',
        privacy: 'private',
        return: { type: { text: 'void' } },
      },
    ],
  };
  const surface = normalizeDeclaration(declaration, { ecosystem: 'lyra' });
  assert.deepEqual(
    surface.properties.map(({ name }) => name),
    ['_underscoredButPublic', 'published']
  );
  assert.ok(surface.properties.every(({ name }) => name !== 'privateState'));
  assert.deepEqual(
    surface.methods.map(({ name }) => name),
    ['formResetCallback', 'onActivate', 'render']
  );
});

test('an explicitly current attribute does not inherit its legacy property deprecation', () => {
  const surface = normalizeDeclaration({
    tagName: 'lr-sample',
    members: [{ kind: 'field', name: 'accessibleLabel', attribute: 'aria-label', deprecated: 'Use aria-label.', type: { text: 'string | null' } }],
    attributes: [
      { name: 'aria-label', fieldName: 'accessibleLabel', deprecated: false },
      { name: 'accessible-label', fieldName: 'accessibleLabel' },
    ],
  }, { ecosystem: 'lyra' });
  assert.equal(surface.attributes.find((entry) => entry.name === 'aria-label').deprecated, false);
  assert.equal(surface.attributes.find((entry) => entry.name === 'accessible-label').deprecated, 'Use aria-label.');
  assert.equal(surface.properties.find((entry) => entry.name === 'accessibleLabel').deprecated, 'Use aria-label.');
});

function renderedSubclassPartsFixture() {
  const part = (name) => ({ name, description: `Rendered ${name}` });
  const base = (tagName, name, parts) => ({
    kind: 'class', tagName, name, cssParts: parts.map(part),
    members: [{ kind: 'field', name: 'value', type: { text: 'string' } }],
    events: [{ name: 'lr-change', type: { text: 'CustomEvent' } }],
    slots: [{ name: 'content' }], cssProperties: [{ name: '--shared' }],
  });
  const popover = base('lr-popover', 'LyraPopover', ['popup', 'arrow', 'popup__popup', 'popup__arrow']);
  const item = base('lr-menu-item', 'LyraMenuItem', ['base', 'spinner', 'spinner__base']);
  const subclass = (tagName, name, parent, extra) => ({
    kind: 'class', tagName, name, superclass: { name: parent.name, module: 'parts.ts' },
    cssParts: [...parent.cssParts.map((entry) => ({ ...entry, inheritedFrom: { name: parent.name, module: 'parts.ts' } })), ...extra.map(part)],
  });
  return { schemaVersion: '1.0.0', modules: [{ kind: 'javascript-module', path: 'parts.ts', declarations: [
    popover, item,
    subclass('lr-dropdown', 'LyraDropdown', popover, ['popup-popup', 'popup-arrow']),
    subclass('lr-dropdown-item', 'LyraDropdownItem', item, ['spinner-base']),
  ] }] };
}

function projectRenderedSubclassParts(manifest) {
  cemConfig.plugins.find((plugin) => plugin.name === 'lr-rendered-subclass-css-parts')
    ?.packageLinkPhase({ customElementsManifest: manifest });
}

test('rendered subclass CSS parts preserve parent mirrors and survive compact inheritance expansion', () => {
  const manifest = renderedSubclassPartsFixture();
  const [popover, item, dropdown, dropdownItem] = manifest.modules[0].declarations;
  const parentsBefore = structuredClone([popover, item]);
  projectRenderedSubclassParts(manifest);
  assert.deepEqual(dropdown.cssParts.map(({ name }) => name), ['popup', 'arrow', 'popup-popup', 'popup-arrow']);
  assert.deepEqual(dropdownItem.cssParts.map(({ name }) => name), ['base', 'spinner', 'spinner-base']);
  assert.equal(dropdown.lyraCssPartsComplete, true);
  assert.equal(dropdownItem.lyraCssPartsComplete, true);
  assert.deepEqual([popover, item], parentsBefore);
  assert.equal(dropdown.superclass.name, 'LyraPopover');
  const expanded = expandManifestInheritance(compactManifest(manifest));
  for (const [tag, oldNames, parent] of [
    ['lr-dropdown', ['popup__popup', 'popup__arrow'], popover],
    ['lr-dropdown-item', ['spinner__base'], item],
  ]) {
    const declaration = expanded.modules[0].declarations.find((entry) => entry.tagName === tag);
    assert.equal(declaration.cssParts.some(({ name }) => oldNames.includes(name)), false);
    for (const category of ['members', 'events', 'slots', 'cssProperties']) {
      assert.deepEqual(declaration[category].map(({ name }) => name), parent[category].map(({ name }) => name));
    }
  }
});

test('rendered subclass CSS parts reject stale target, base and part contracts before any mutation', () => {
  const cases = [
    (declarations) => declarations.splice(3, 1),
    (declarations) => declarations.splice(1, 1),
    (declarations) => { declarations[3].superclass.name = 'DifferentItem'; },
    (declarations) => { declarations[3].name = 'DifferentItem'; },
    (declarations) => { declarations[3].cssParts = declarations[3].cssParts.filter(({ name }) => name !== 'spinner-base'); },
    (declarations) => { declarations[3].cssParts = declarations[3].cssParts.filter(({ name }) => name !== 'spinner__base'); },
    (declarations) => { declarations[1].cssParts = declarations[1].cssParts.filter(({ name }) => name !== 'spinner__base'); },
  ];
  for (const mutate of cases) {
    const manifest = renderedSubclassPartsFixture();
    mutate(manifest.modules[0].declarations);
    const before = structuredClone(manifest);
    assert.throws(() => projectRenderedSubclassParts(manifest), /rendered CSS parts/);
    assert.deepEqual(manifest, before);
  }
});

test('inherited property-only accessibleLabel survives inventory without reviving its retired attribute', () => {
  const declaration = {
    tagName: 'lr-naming-child',
    members: [{
      kind: 'field', name: 'accessibleLabel', attribute: false,
      inheritedFrom: { name: 'NamingParent', module: 'naming-parent.ts' },
      type: { text: 'string' }, deprecated: 'Use the host aria-label.',
    }],
    attributes: [],
  };
  const surface = normalizeDeclaration(declaration, { ecosystem: 'lyra' });
  assert.deepEqual(surface.properties.map(({ name }) => name), ['accessibleLabel']);
  assert.equal(surface.properties[0].deprecated, 'Use the host aria-label.');
  assert.deepEqual(surface.attributes, [], 'property preservation must not invent an attribute');
  for (const privacy of ['private', 'protected']) {
    const hidden = structuredClone(declaration);
    hidden.members[0].privacy = privacy;
    assert.deepEqual(normalizeDeclaration(hidden, { ecosystem: 'lyra' }).properties, []);
  }
});
