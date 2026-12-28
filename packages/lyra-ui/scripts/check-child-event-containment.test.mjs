import assert from 'node:assert/strict';
import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { test } from 'node:test';
import { analyzeChildEventContainment } from './check-child-event-containment.mjs';
import {
  cemEventsByTagFromManifest,
  findUncontainedChildEvents,
} from './event-contract-child-containment.mjs';

const manifest = {
  schemaVersion: '1.0.0',
  modules: [
    {
      path: 'src/components/forms/input/input.class.ts',
      declarations: [
        {
          kind: 'class',
          name: 'LyraInput',
          customElement: true,
          tagName: 'lr-input',
          events: [
            { name: 'lr-input' },
            { name: 'lr-change' },
            { name: 'lr-clear' },
            { name: 'focus' },
            { name: 'blur' },
          ],
        },
      ],
    },
    {
      path: 'src/components/overlays/popover/popover.class.ts',
      declarations: [
        {
          kind: 'class',
          name: 'LyraPopover',
          customElement: true,
          tagName: 'lr-popover',
          events: [{ name: 'lr-show' }, { name: 'lr-hide' }],
        },
      ],
    },
  ],
};

const cemEventsByTag = cemEventsByTagFromManifest(manifest);

test('flags uncontained composed child events from both literal <lr-*> and staticHtml unsafeStatic(tag())', () => {
  const source = `
    import { html } from 'lit';
    import { html as staticHtml, unsafeStatic } from 'lit/static-html.js';
    const popoverTag = unsafeStatic(tag('popover'));
    export class LyraParent {
      render() {
        return html\`
          <lr-input></lr-input>
          \${staticHtml\`<\${popoverTag}></\${popoverTag}>\`}
        \`;
      }
    }
  `;
  const findings = findUncontainedChildEvents({
    source,
    file: 'src/components/demo/parent.class.ts',
    parentTag: 'lr-parent',
    parentEventMapEvents: new Set(['lr-change']),
    cemEventsByTag,
  });
  const events = findings.map((f) => `${f.childTag}:${f.event}`).sort();
  assert.deepEqual(events, [
    'lr-input:blur',
    'lr-input:focus',
    'lr-input:lr-clear',
    'lr-input:lr-input',
    'lr-popover:lr-hide',
    'lr-popover:lr-show',
  ]);
});

test('accepts events stopped via containShadowChildEvents, per-tag stopPropagation/stopChildEvent, EventMap, or opt-out', () => {
  const importedConstants = new Map([
    ['BUILDER_CHILD_EVENTS', ['lr-input', 'lr-change', 'lr-clear']],
  ]);
  const source = `
    import { html } from 'lit';
    const LOCAL_EVENTS = [...BUILDER_CHILD_EVENTS, 'focus'];
    export class LyraParent {
      override createRenderRoot() {
        const root = super.createRenderRoot();
        containShadowChildEvents(root, LOCAL_EVENTS);
        return root;
      }
      private onBlur(event: Event) {
        event.stopPropagation();
      }
      render() {
        return html\`
          <lr-input @blur=\${this.onBlur}></lr-input>
          // child-event-containment-ok(lr-hide): popover cannot close independently in this host
          <lr-popover @lr-show=\${stopChildEvent}></lr-popover>
        \`;
      }
    }
  `;
  const findings = findUncontainedChildEvents({
    source,
    file: 'src/components/demo/parent.class.ts',
    parentTag: 'lr-parent',
    parentEventMapEvents: new Set(),
    cemEventsByTag,
    importedConstants,
  });
  assert.deepEqual(findings, []);
});

test('flags late containShadowChildEvents installed only in firstUpdated()', () => {
  const source = `
    import { html } from 'lit';
    export class LyraParent {
      override firstUpdated() {
        containShadowChildEvents(this.renderRoot, ['lr-show', 'lr-hide']);
      }
      render() {
        return html\`<lr-popover></lr-popover>\`;
      }
    }
  `;
  const findings = findUncontainedChildEvents({
    source,
    file: 'src/components/demo/parent.class.ts',
    parentTag: 'lr-parent',
    parentEventMapEvents: new Set(),
    cemEventsByTag,
  });
  assert.equal(findings.length, 1);
  assert.equal(findings[0].code, 'child-event-containment-late');
  assert.match(findings[0].message, /firstUpdated\(\) instead of createRenderRoot\(\)/);
});

test('an early listener excuses only the late events it stops itself', () => {
  const late = (events) => findUncontainedChildEvents({
    source: `
      import { html } from 'lit';
      export class LyraParent {
        override createRenderRoot() { const root = super.createRenderRoot(); containShadowChildEvents(root, ${JSON.stringify(events)}); return root; }
        override firstUpdated() { containShadowChildEvents(this.renderRoot, ['lr-show', 'lr-hide']); }
        render() { return html\`<lr-popover></lr-popover>\`; }
      }
    `,
    file: 'src/components/demo/parent.class.ts', parentTag: 'lr-parent', cemEventsByTag,
  }).map(({ code, event }) => `${code} ${event}`);
  assert.deepEqual(late(['input']), ['child-event-containment-late lr-show']);
  assert.deepEqual(late(['lr-show']), ['child-event-containment-late lr-hide']);
  assert.deepEqual(late(['lr-show', 'lr-hide']), []);
});

test('ignores recursive self-renders and checks sibling render helper modules', () => {
  const source = `
    export class LyraPopover {
      render() {
        return html\`<lr-popover></lr-popover>\`;
      }
    }
  `;
  const selfFindings = findUncontainedChildEvents({
    source,
    file: 'src/components/overlays/popover/popover.class.ts',
    parentTag: 'lr-popover',
    parentEventMapEvents: new Set(),
    cemEventsByTag,
  });
  assert.deepEqual(selfFindings, []);

  const helperFindings = findUncontainedChildEvents({
    source: 'export class LyraHost {}',
    file: 'src/components/demo/host.class.ts',
    parentTag: 'lr-host',
    parentEventMapEvents: new Set(),
    cemEventsByTag,
    helperSources: [
      {
        file: 'src/components/demo/host-render.ts',
        source: "import { html } from 'lit'; export const renderPop = () => html`<lr-popover></lr-popover>`;",
      },
    ],
  });
  assert.deepEqual(helperFindings.map((f) => f.event).sort(), ['lr-hide', 'lr-show']);
});

test('analyzeChildEventContainment loads shared containment constants, scans sibling helpers, and tracks baseline entries', (t) => {
  const packageDir = mkdtempSync(path.join(os.tmpdir(), 'lyra-child-containment-'));
  t.after(() => rmSync(packageDir, { recursive: true, force: true }));
  mkdirSync(path.join(packageDir, 'src', 'internal'), { recursive: true });
  mkdirSync(path.join(packageDir, 'src', 'demo'), { recursive: true });

  writeFileSync(
    path.join(packageDir, 'src', 'internal', 'child-event-containment.ts'),
    "export const SHARED_INPUT_EVENTS = ['lr-input', 'lr-change'] as const;\n",
  );
  writeFileSync(
    path.join(packageDir, 'src', 'demo', 'input.class.ts'),
    'export class LyraDemoInput {}\n',
  );
  writeFileSync(
    path.join(packageDir, 'src', 'demo', 'host.class.ts'),
    [
      "import { html } from 'lit';",
      "import { renderExtra } from './host-render.js';",
      'export class LyraDemoHost {',
      '  override createRenderRoot() {',
      '    const root = super.createRenderRoot();',
      '    containShadowChildEvents(root, SHARED_INPUT_EVENTS);',
      '    return root;',
      '  }',
      '  render() {',
      '    return html`<lr-demo-input></lr-demo-input>`;',
      '  }',
      '}',
    ].join('\n'),
  );
  writeFileSync(
    path.join(packageDir, 'src', 'demo', 'host-render.ts'),
    "import { html } from 'lit';\nexport const renderExtra = () => html`<lr-demo-input></lr-demo-input>`;\n",
  );

  writeFileSync(
    path.join(packageDir, 'src', 'demo', 'unrelated-render.ts'),
    "import { html } from 'lit';\nexport const renderOther = () => html`<lr-demo-input></lr-demo-input>`;\n",
  );

  const fixtureManifest = {
    schemaVersion: '1.0.0',
    modules: [
      {
        path: 'src/demo/input.class.ts',
        declarations: [
          {
            kind: 'class',
            name: 'LyraDemoInput',
            customElement: true,
            tagName: 'lr-demo-input',
            events: [{ name: 'lr-input' }, { name: 'lr-change' }, { name: 'lr-clear' }],
          },
        ],
      },
      {
        path: 'src/demo/host.class.ts',
        declarations: [
          {
            kind: 'class',
            name: 'LyraDemoHost',
            customElement: true,
            tagName: 'lr-demo-host',
            events: [],
          },
        ],
      },
    ],
  };
  const manifestPath = path.join(packageDir, 'custom-elements.json');
  writeFileSync(manifestPath, `${JSON.stringify(fixtureManifest, null, 2)}\n`);

  const baselinePath = path.join(packageDir, 'baseline.json');
  writeFileSync(
    baselinePath,
    `${JSON.stringify([
      'child-event-uncontained:src/demo/host.class.ts:lr-demo-input:lr-clear',
      'child-event-uncontained:src/demo/host.class.ts:lr-demo-input:lr-stale',
    ], null, 2)}\n`,
  );

  const result = analyzeChildEventContainment({ packageDir, manifestPath, baselinePath });
  assert.equal(result.stats.components, 2);
  assert.deepEqual(
    result.allFindings.map((item) => `${item.file}:${item.event}`).sort(),
    ['src/demo/host-render.ts:lr-clear', 'src/demo/host.class.ts:lr-clear'],
  );
  assert.deepEqual(
    result.findings.map((item) => `${item.file}:${item.event}`),
    ['src/demo/host-render.ts:lr-clear'],
  );
  assert.deepEqual(result.staleBaseline, [
    'child-event-uncontained:src/demo/host.class.ts:lr-demo-input:lr-stale',
  ]);
});

test('accepts a loop that installs the stopping listener per event name on the render root', () => {
  const host = (body) => `
    import { html } from 'lit';
    const EVENTS = ['lr-input', 'lr-change', 'lr-clear', 'focus', 'blur'];
    const PREFIXED = [...EVENTS.filter((type) => type.startsWith('lr-')), 'focus'];
    export class LyraHost {
      private readonly stop = (event) => event.stopPropagation();
      private readonly note = () => {};
      connectedCallback() { ${body} }
      render() { return html\`<lr-input></lr-input>\`; }
    }
  `;
  const uncontained = (body) => findUncontainedChildEvents({
    source: host(body),
    file: 'src/components/demo/host.class.ts',
    parentTag: 'lr-host',
    cemEventsByTag,
  }).map((finding) => finding.event).sort();

  assert.deepEqual(uncontained('for (const type of EVENTS) this.renderRoot.addEventListener(type, containShadowChildEvent);'), []);
  assert.deepEqual(uncontained('for (const type of PREFIXED) this.renderRoot.addEventListener(type, this.stop);'), ['blur']);
  const all = ['blur', 'focus', 'lr-change', 'lr-clear', 'lr-input'];
  assert.deepEqual(uncontained('for (const type of EVENTS) this.renderRoot.addEventListener(type, this.note);'), all);
  assert.deepEqual(uncontained('for (const type of EVENTS) this.addEventListener(type, this.stop);'), all);
});

test('accepts a module-level stopping handler and ignores events the child cannot fire as rendered', () => {
  const uncontained = (attributes) => findUncontainedChildEvents({
    source: `
      const stopOwned = (event) => { if (event.target === event.currentTarget) event.stopPropagation(); };
      function note() {}
      export class LyraHost { render() { return html\`<lr-chip ${attributes}></lr-chip>\`; } }
    `,
    file: 'src/components/demo/host.class.ts',
    parentTag: 'lr-host',
    cemEventsByTag: new Map([['lr-chip', new Set(['lr-change', 'lr-remove'])]]),
  }).map((finding) => finding.event).sort();
  assert.deepEqual(uncontained('@lr-change=${stopOwned}'), []);
  assert.deepEqual(uncontained('@lr-change=${note}'), ['lr-change']);
  assert.deepEqual(uncontained('?removable=${true} @lr-change=${stopOwned}'), ['lr-remove']);
  assert.deepEqual(uncontained('?with-remove=${true} @lr-change=${stopOwned}'), ['lr-remove']);
});
