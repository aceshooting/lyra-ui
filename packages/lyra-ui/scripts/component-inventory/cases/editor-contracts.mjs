import assert from 'node:assert/strict';
import path from 'node:path';
import test from 'node:test';
import { readAuthoredDoc } from '../../lib/family-docs.mjs';
import { normalizeDeclaration } from '../../component-inventory.mjs';
import {
  DOCUMENT_ANCHOR_TARGET_CONTRACT,
  DOCUMENT_ANCHOR_TARGET_TAGS,
} from '../../../custom-elements-manifest.config.js';
import { htmlDataValues, readTypeAliases, webTypesValue } from '../../editor-type-values.mjs';
import { cssPropertyDescription } from '../../editor-css-descriptions.mjs';
import { expandManifestInheritance } from '../../manifest-compact.mjs';
import { packageDir } from '../paths.mjs';
import { liveGeneratedManifest } from './manifest-fixtures.mjs';

test('editor CSS descriptions keep differing defaults in separate component contexts', () => {
  assert.equal(
    cssPropertyDescription([
      {
        tag: 'lr-card',
        description: 'Corner radius.',
        default: 'var(--lr-radius)',
      },
      {
        tag: 'lr-panel',
        description: 'Corner radius.',
        default: 'var(--lr-radius)',
      },
      { tag: 'lr-skeleton', description: 'Corner radius.', default: '0' },
    ]),
    '**`<lr-card>`, `<lr-panel>`** (default: `var(--lr-radius)`) — Corner radius.\n\n' +
      '**`<lr-skeleton>`** (default: `0`) — Corner radius.'
  );

  const absentAndNull = [
    { tag: 'lr-absent', description: 'Shared paint.' },
    { tag: 'lr-null', description: 'Shared paint.', default: null },
  ];
  const expectedAbsentAndNull =
    '**`<lr-absent>`** — Shared paint.\n\n' +
    '**`<lr-null>`** (default: `null`) — Shared paint.';
  assert.equal(cssPropertyDescription(absentAndNull), expectedAbsentAndNull);
  assert.equal(
    cssPropertyDescription([...absentAndNull].reverse()),
    expectedAbsentAndNull.split('\n\n').reverse().join('\n\n'),
    'default presence remains distinct in either input order'
  );
});

test('editor closed-set resolution covers nested aliases, utilities, indexed access, and reviewed externals', () => {
  const registry = readTypeAliases(path.join(packageDir, 'src'));
  const values = (type) =>
    htmlDataValues(type, registry)?.map(({ name }) => name);

  assert.deepEqual(values('ConfirmBarVariant'), ['neutral', 'danger']);
  assert.deepEqual(values('DataGridSize'), [
    'xs',
    's',
    'm',
    'l',
    'xl',
    'small',
    'medium',
    'large',
  ]);
  assert.deepEqual(values("Extract<Placement, 'top' | 'bottom'>"), [
    'top',
    'bottom',
  ]);
  assert.deepEqual(values("Exclude<PlaybackDirection, 'alternate-reverse'>"), [
    'alternate',
    'normal',
    'reverse',
  ]);
  assert.deepEqual(values("LyraNeighborRow['direction']"), [
    'in',
    'out',
    'both',
  ]);
  assert.deepEqual(values('FillMode'), [
    'auto',
    'backwards',
    'both',
    'forwards',
    'none',
  ]);
  assert.deepEqual(values('Placement'), [
    'top',
    'top-start',
    'top-end',
    'right',
    'right-start',
    'right-end',
    'bottom',
    'bottom-start',
    'bottom-end',
    'left',
    'left-start',
    'left-end',
  ]);
  assert.equal(
    values('string'),
    undefined,
    'an open string vocabulary stays intentionally uncompleted'
  );
});

test('every known live editor closed-set gap emits VS Code and WebStorm values', async () => {
  const registry = readTypeAliases(path.join(packageDir, 'src'));
  const liveManifest = expandManifestInheritance(
    (await liveGeneratedManifest())
  );
  const declarations = new Map(
    liveManifest.modules
      .flatMap((module) => module.declarations ?? [])
      .filter(({ tagName }) => tagName)
      .map((declaration) => [declaration.tagName, declaration])
  );
  const closedAttributes = [
    ['lr-confirm-bar', 'variant'],
    ...[
      'lr-chart',
      'lr-bar-chart',
      'lr-bubble-chart',
      'lr-doughnut-chart',
      'lr-histogram',
      'lr-line-chart',
      'lr-pie-chart',
      'lr-polar-area-chart',
      'lr-radar-chart',
      'lr-scatter-chart',
    ].map((tag) => [tag, 'legend-position']),
    ['lr-data-grid', 'size'],
    ['lr-color-picker', 'placement'],
    ['lr-select', 'placement'],
    ['lr-dropdown', 'placement'],
    ['lr-popover', 'placement'],
    ['lr-tooltip', 'placement'],
    ['lr-popup', 'placement'],
    ['lr-tour', 'placement'],
    ['lr-combobox', 'appearance'],
    ['lr-date-input', 'appearance'],
    ['lr-otp-input', 'appearance'],
    ['lr-accordion-item', 'appearance'],
    ['lr-accordion', 'appearance'],
    ['lr-details', 'appearance'],
    ['lr-animation', 'direction'],
    ['lr-animation', 'fill'],
    ['lr-alert', 'variant'],
    ['lr-retrieval-search', 'mode'],
    ['lr-known-date', 'appearance'],
    ['lr-app-rail', 'preferred-mode'],
  ];

  for (const [tag, name] of closedAttributes) {
    const attribute = declarations
      .get(tag)
      ?.attributes?.find((entry) => entry.name === name);
    assert.ok(
      attribute,
      `${tag}[${name}] is present in the effective manifest`
    );
    const htmlValues = htmlDataValues(attribute.type?.text, registry);
    assert.ok(
      htmlValues?.length,
      `${tag}[${name}] emits VS Code values from ${attribute.type?.text}`
    );
    assert.deepEqual(
      webTypesValue(attribute.type?.text, registry),
      { type: htmlValues.map(({ name: value }) => `'${value}'`) },
      `${tag}[${name}] emits the same WebStorm values`
    );
  }

  for (const type of [
    'string',
    'number | "auto"',
    'string | number',
    'TimeZoneLike',
  ]) {
    assert.equal(
      htmlDataValues(type, registry),
      undefined,
      `${type} remains an open editor value`
    );
  }
});

test('effective CEM attributes use resolved field defaults and winning subclass contracts', async () => {
  const liveManifest = await liveGeneratedManifest();
  const declarations = liveManifest.modules.flatMap(
    (module) => module.declarations ?? []
  );
  const declaration = (tag) =>
    declarations.find((entry) => entry.tagName === tag);

  const settings = declaration('lr-model-settings-panel');
  assert.equal(
    settings.members.find(({ name }) => name === 'temperature').default,
    '1'
  );
  assert.equal(
    settings.attributes.find(({ name }) => name === 'temperature').default,
    '1'
  );

  const dropdown = declaration('lr-dropdown');
  assert.equal(
    dropdown.members.find(({ name }) => name === 'placement').default,
    "'bottom-start'"
  );
  assert.equal(
    dropdown.attributes.find(({ name }) => name === 'placement').default,
    "'bottom-start'"
  );
  assert.equal(dropdown.members.some(({ name }) => name === 'arrow'), false);
  assert.equal(dropdown.attributes.some(({ name }) => name === 'arrow'), false);
  assert.equal(
    dropdown.members.find(({ name }) => name === 'popupRole').default,
    "'menu'"
  );
  assert.equal(
    dropdown.attributes.find(({ name }) => name === 'popup-role').default,
    "'menu'"
  );

  for (const component of declarations.filter(({ tagName }) => tagName)) {
    for (const attribute of component.attributes ?? []) {
      const field = (component.members ?? []).find(
        (member) =>
          member.kind === 'field' && member.name === attribute.fieldName
      );
      if (!field) continue;
      assert.equal(
        attribute.fieldName,
        field.name,
        `${component.tagName}[${attribute.name}] field`
      );
      if (field.type?.text)
        assert.equal(
          attribute.type?.text,
          field.type.text,
          `${component.tagName}[${attribute.name}] type`
        );
      if (field.default !== undefined) {
        assert.equal(
          attribute.default,
          field.default,
          `${component.tagName}[${attribute.name}] default`
        );
      }
      assert.doesNotMatch(
        String(attribute.default ?? ''),
        /^[A-Z_$][A-Z0-9_$]*$/u,
        `${component.tagName}[${attribute.name}] must not publish an initializer identifier`
      );
    }
  }
});

test('the raw CEM resolves an imported shared resource size default', async () => {
  const liveManifest = await liveGeneratedManifest();
  const declarations = liveManifest.modules.flatMap((module) => module.declarations ?? []);
  for (const tag of ['lr-csv-viewer', 'lr-dataset-viewer', 'lr-spreadsheet-viewer', 'lr-xml-viewer']) {
    const component = declarations.find(({ tagName }) => tagName === tag);
    assert.equal(component?.members.find(({ name }) => name === 'maxBytes')?.default, '26214400', tag);
    assert.equal(component?.attributes.find(({ name }) => name === 'max-bytes')?.default, '26214400', tag);
  }
});

test('the raw CEM projects complete effective wrapper and source-only mixin surfaces', async () => {
  const liveManifest = await liveGeneratedManifest();
  const declarations = new Map(
    liveManifest.modules
      .flatMap((module) => module.declarations ?? [])
      .filter(({ tagName }) => tagName)
      .map((declaration) => [declaration.tagName, declaration])
  );

  for (const module of liveManifest.modules ?? []) {
    for (const declaration of module.declarations ?? []) {
      if (!declaration.tagName) continue;
      const surface = normalizeDeclaration(declaration, { ecosystem: 'lyra' });
      const propertyNames = new Set(surface.properties.map(({ name }) => name));
      const methodNames = new Set(surface.methods.map(({ name }) => name));
      for (const attribute of declaration.attributes ?? []) {
        assert.ok(
          attribute.type?.text,
          `${declaration.tagName}[${attribute.name}] public type`
        );
      }
      for (const member of declaration.members ?? []) {
        if (
          member.inheritedFrom ||
          member.static ||
          ['private', 'protected'].includes(member.privacy)
        )
          continue;
        if (member.kind === 'field') {
          assert.ok(
            propertyNames.has(member.name),
            `${declaration.tagName}.${member.name} remains governed`
          );
          assert.ok(
            member.type?.text,
            `${declaration.tagName}.${member.name} public type`
          );
        } else if (member.kind === 'method') {
          assert.ok(
            methodNames.has(member.name),
            `${declaration.tagName}.${member.name}() remains governed`
          );
          assert.ok(
            member.return?.type?.text,
            `${declaration.tagName}.${member.name}() return type`
          );
          for (const parameter of member.parameters ?? []) {
            assert.ok(
              parameter.type?.text,
              `${declaration.tagName}.${member.name}(${parameter.name}) parameter type`
            );
          }
        }
      }
    }
  }

  const effectiveManifest = expandManifestInheritance(liveManifest);
  for (const declaration of effectiveManifest.modules
    .flatMap((module) => module.declarations ?? [])
    .filter(({ tagName }) => tagName)) {
    for (const attribute of declaration.attributes ?? []) {
      assert.ok(
        attribute.type?.text,
        `${declaration.tagName}[${attribute.name}] effective public type`
      );
    }
    for (const member of declaration.members ?? []) {
      if (member.static || ['private', 'protected'].includes(member.privacy))
        continue;
      if (member.kind === 'field') {
        assert.ok(
          member.type?.text,
          `${declaration.tagName}.${member.name} effective public type`
        );
      } else if (member.kind === 'method') {
        assert.ok(
          member.return?.type?.text,
          `${declaration.tagName}.${member.name}() effective return type`
        );
        for (const parameter of member.parameters ?? []) {
          assert.ok(
            parameter.type?.text,
            `${declaration.tagName}.${member.name}(${parameter.name}) effective parameter type`
          );
        }
      }
    }
  }

  assert.equal(DOCUMENT_ANCHOR_TARGET_TAGS.length, 22);
  assert.equal(DOCUMENT_ANCHOR_TARGET_TAGS.includes('lr-geojson-view'), false);
  assert.equal(DOCUMENT_ANCHOR_TARGET_TAGS.includes('lr-geojson-viewer'), true);
  assert.deepEqual(DOCUMENT_ANCHOR_TARGET_CONTRACT.cssParts, [
    {
      name: 'anchor-live-region',
      description:
        'The aria-hidden, non-live shadow mirror of the latest anchor-jump message.',
    },
  ]);
  for (const tag of DOCUMENT_ANCHOR_TARGET_TAGS) {
    const declaration = declarations.get(tag);
    assert.ok(declaration, `${tag} is present`);
    for (const [name, contract] of Object.entries(
      DOCUMENT_ANCHOR_TARGET_CONTRACT.fields
    )) {
      const member = declaration.members?.find(
        (entry) => entry.kind === 'field' && entry.name === name
      );
      if (name === 'anchorKinds') {
        assert.match(
          member?.type?.text ?? '',
          /^(?:readonly LyraAnchorKind\[\]|(?:readonly )?\[[^\]]*\])$/u,
          `${tag}.${name} effective type`
        );
        assert.match(
          member?.default ?? '',
          /^\[[^\]]*\]$/u,
          `${tag}.${name} effective default`
        );
      } else {
        assert.equal(member?.type?.text, contract.type, `${tag}.${name} type`);
        assert.equal(
          member?.default,
          contract.default,
          `${tag}.${name} default`
        );
      }
      assert.ok(member?.description, `${tag}.${name} description`);
      if (contract.attribute) {
        const attribute = declaration.attributes?.find(
          (entry) => entry.name === contract.attribute
        );
        assert.equal(
          attribute?.fieldName,
          name,
          `${tag}[${contract.attribute}] association`
        );
      }
    }
    for (const [name, contract] of Object.entries(
      DOCUMENT_ANCHOR_TARGET_CONTRACT.methods
    )) {
      const method = declaration.members?.find(
        (entry) => entry.kind === 'method' && entry.name === name
      );
      assert.equal(
        method?.return?.type?.text,
        contract.returnType,
        `${tag}.${name} return`
      );
    }
    for (const contract of DOCUMENT_ANCHOR_TARGET_CONTRACT.cssParts) {
      const part = declaration.cssParts?.find(
        (entry) => entry.name === contract.name
      );
      assert.equal(
        part?.description,
        contract.description,
        `${tag}::part(${contract.name}) description`
      );
    }
    const eventNames = new Set(
      (declaration.events ?? []).map((entry) => entry.name)
    );
    assert.ok(eventNames.has('lr-anchor-result'), `${tag}#lr-anchor-result`);
  }

  for (const [tag, event] of [
    ['lr-archive-viewer', 'lr-highlight-activate'],
    ['lr-av-player', 'lr-text-select'],
    ['lr-calendar-viewer', 'lr-highlight-activate'],
    ['lr-contact-viewer', 'lr-highlight-activate'],
    ['lr-csv-viewer', 'lr-text-select'],
    ['lr-dataset-viewer', 'lr-text-select'],
    ['lr-email-viewer', 'lr-highlight-activate'],
    ['lr-geojson-viewer', 'lr-highlight-activate'],
    ['lr-html-viewer', 'lr-highlight-activate'],
    ['lr-image-viewer', 'lr-text-select'],
    ['lr-include', 'lr-highlight-activate'],
    ['lr-notebook-viewer', 'lr-highlight-activate'],
    ['lr-notebook-viewer', 'lr-text-select'],
    ['lr-pptx-viewer', 'lr-highlight-activate'],
    ['lr-spreadsheet-viewer', 'lr-text-select'],
    ['lr-svg-viewer', 'lr-text-select'],
    ['lr-xml-viewer', 'lr-text-select'],
  ]) {
    const declaration = declarations.get(tag);
    assert.ok(
      !(declaration.events ?? []).some((entry) => entry.name === event),
      `${tag} must not advertise non-emitted ${event}`
    );
  }

  for (const [tag, event] of [
    ['lr-docx-viewer', 'lr-highlight-activate'],
    ['lr-docx-viewer', 'lr-text-select'],
    ['lr-ebook-viewer', 'lr-highlight-activate'],
    ['lr-ebook-viewer', 'lr-text-select'],
    ['lr-markdown', 'lr-highlight-activate'],
    ['lr-markdown', 'lr-text-select'],
    ['lr-markdown-core', 'lr-highlight-activate'],
    ['lr-markdown-core', 'lr-text-select'],
    ['lr-pdf-viewer', 'lr-highlight-activate'],
    ['lr-pdf-viewer', 'lr-text-select'],
  ]) {
    const declaration = declarations.get(tag);
    assert.ok(
      (declaration.events ?? []).some((entry) => entry.name === event),
      `${tag} preserves emitted ${event}`
    );
  }

  const radio = declarations.get('lr-radio');
  const radioButton = declarations.get('lr-radio-button');
  for (const collection of ['members', 'attributes', 'events']) {
    const identity = (entry) =>
      collection === 'members' ? `${entry.kind}:${entry.name}` : entry.name;
    const buttonSurface = new Map(
      (radioButton[collection] ?? []).map((entry) => [identity(entry), entry])
    );
    const metadata = (entry) => {
      if (collection === 'members') {
        return {
          kind: entry.kind,
          type: entry.type?.text,
          hasDefault: Object.hasOwn(entry, 'default'),
          default: entry.default,
          hasAttribute: Object.hasOwn(entry, 'attribute'),
          attribute: entry.attribute,
          reflects: entry.reflects,
          readonly: entry.readonly,
          returnType: entry.return?.type?.text,
          parameters: entry.parameters?.map((parameter) => ({
            name: parameter.name,
            type: parameter.type?.text,
            default: parameter.default,
            rest: parameter.rest,
          })),
        };
      }
      if (collection === 'attributes') {
        return {
          type: entry.type?.text,
          hasDefault: Object.hasOwn(entry, 'default'),
          default: entry.default,
          fieldName: entry.fieldName,
        };
      }
      return { type: entry.type?.text };
    };
    for (const entry of radio[collection] ?? []) {
      const buttonEntry = buttonSurface.get(identity(entry));
      assert.ok(
        buttonEntry,
        `lr-radio-button ${collection} includes ${identity(entry)}`
      );
      assert.deepEqual(
        metadata(buttonEntry),
        metadata(entry),
        `lr-radio-button ${collection} preserves effective ${identity(
          entry
        )} metadata`
      );
    }
  }

  const contextInspector = declarations.get('lr-context-inspector');
  for (const name of [
    'lr-copy-error',
    'lr-export-error',
    'lr-show',
    'lr-hide',
  ]) {
    assert.ok(
      contextInspector.events?.some((event) => event.name === name),
      `lr-context-inspector#${name}`
    );
  }
  assert.ok(
    !contextInspector.events?.some((event) => event.name === 'lr-error'),
    'lr-context-inspector reports a failed copy as lr-copy-error only'
  );

  // `--lr-positioning-strategy` is a CASCADE INPUT, not a per-component value: it is deliberately
  // left unset on every one of the 18 tags that read it, so the component's own
  // `positioningStrategy` default ('fixed' or 'absolute', per component) is what applies when no
  // ancestor sets it. Documenting a default here would assert a value the property does not have.
  const contextualCssDefaults = new Set([
    'lr-source-picker:--lr-source-picker-checked-bg',
    'lr-citation-badge:--lr-positioning-strategy',
    'lr-entity-chip:--lr-positioning-strategy',
    // Unset forwarding hooks so the composed search `<lr-input>` keeps its own defaults.
    'lr-knowledge-graph-explorer:--lr-knowledge-graph-explorer-search-bg',
    'lr-knowledge-graph-explorer:--lr-knowledge-graph-explorer-search-border-color',
    'lr-knowledge-graph-explorer:--lr-knowledge-graph-explorer-search-padding-inline',
    'lr-knowledge-graph-explorer:--lr-knowledge-graph-explorer-search-padding-block',
    'lr-knowledge-graph-explorer:--lr-knowledge-graph-explorer-search-radius',
  ]);
  for (const module of (liveManifest.modules ?? []).filter(({ path }) =>
    path?.includes('/retrieval/')
  )) {
    for (const declaration of module.declarations ?? []) {
      if (!declaration.tagName) continue;
      for (const member of declaration.members ?? []) {
        if (
          member.inheritedFrom ||
          member.static ||
          ['private', 'protected'].includes(member.privacy)
        )
          continue;
        assert.ok(
          member.description?.trim(),
          `${declaration.tagName}.${member.name} source description`
        );
      }
      for (const property of declaration.cssProperties ?? []) {
        assert.ok(
          property.description?.trim(),
          `${declaration.tagName}.${property.name} CSS description`
        );
        if (
          !contextualCssDefaults.has(`${declaration.tagName}:${property.name}`)
        ) {
          assert.ok(
            Object.hasOwn(property, 'default'),
            `${declaration.tagName}.${property.name} CSS default`
          );
        }
      }
    }
  }

  for (const [tag, names] of [
    ['lr-chat-message', ['status']],
    [
      'lr-map',
      ['center', 'zoom', 'mapStyle', 'legend', 'choropleth', 'markers'],
    ],
    ['lr-qr-code', ['generate']],
  ]) {
    const declaration = declarations.get(tag);
    for (const name of names) {
      const member = declaration?.members?.find((entry) => entry.name === name);
      assert.ok(
        member?.description?.trim(),
        `${tag}.${name} source description`
      );
    }
  }
});

test('the raw CEM and normalization govern lr-terminal.anchorKinds exactly', async () => {
  const manifest = await liveGeneratedManifest();
  const declaration = manifest.modules
    .flatMap((module) => module.declarations ?? [])
    .find(({ tagName }) => tagName === 'lr-terminal');
  const raw = declaration?.members?.find(
    ({ kind, name }) => kind === 'field' && name === 'anchorKinds'
  );

  assert.equal(raw?.type?.text, "readonly LyraAnchor['kind'][]");
  assert.equal(raw?.readonly, true);
  assert.equal(raw?.default, "['line-range']");

  const normalized = normalizeDeclaration(declaration, {
    ecosystem: 'lyra',
  }).properties.find(({ name }) => name === 'anchorKinds');
  assert.equal(normalized?.type, "readonly LyraAnchor['kind'][]");
  assert.equal(normalized?.readonly, true);
  assert.equal(normalized?.default, "['line-range']");
});

test('authored docs enumerate the effective context-inspector and radio-button contracts', () => {
  const agentTools = readAuthoredDoc(packageDir, 'llms/agent-tools.md');
  const contextSection = agentTools.slice(
    agentTools.indexOf('## `lr-context-inspector`'),
    agentTools.indexOf('## `lr-eval-dataset`')
  );
  for (const event of [
    'lr-copy-error',
    'lr-export-error',
    'lr-show',
    'lr-hide',
  ]) {
    assert.match(
      contextSection,
      new RegExp(`\\b${event}\\b`, 'u'),
      `context-inspector docs include ${event}`
    );
  }

  const forms = readAuthoredDoc(packageDir, 'llms/forms.md');
  const radioButtonSection = forms.slice(
    forms.indexOf('## `lr-radio-button`'),
    forms.indexOf('## `lr-otp-input`')
  );
  for (const member of [
    'effectiveDisabled',
    'effectiveRequired',
    'form',
    'labels',
    'validity',
    'validationMessage',
    'willValidate',
    'getForm()',
    'checkValidity()',
    'reportValidity()',
    'setCustomValidity()',
    'resetValidity()',
  ]) {
    assert.ok(
      radioButtonSection.includes(member),
      `radio-button docs include ${member}`
    );
  }
});
