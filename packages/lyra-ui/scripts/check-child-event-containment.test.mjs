import assert from 'node:assert/strict';
import { test } from 'node:test';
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
