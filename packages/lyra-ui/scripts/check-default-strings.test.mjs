#!/usr/bin/env node

import assert from 'node:assert/strict';
import { parseProgram } from './lib/ast.mjs';
import {
  defaultStringKeys,
  findMissingDefaultStrings,
  literalLocalizeCalls,
  localizeCalls,
  scanLocalizeCalls,
  sharedStringConstants,
  unresolvedLocalizeCalls,
} from './check-default-strings.mjs';

const localization = `
  export type Key = 'present' | 'template-key';
  const DEFAULT_STRINGS: Record<Key, string> = {
    present: 'Present',
    'template-key': 'Template',
  };
`;

assert.deepEqual(
  [...defaultStringKeys(localization)].sort(),
  ['present', 'template-key'],
  'identifier and quoted DEFAULT_STRINGS properties are both recognized',
);

const positive = `
  class Example {
    render() {
      this.localize('present');
      this.localize(\`template-key\`);
      this.localize(this.dynamicKey);
      const text = "this.localize('text-only')";
      // this.localize('comment-only')
      return text;
    }
  }
`;
assert.deepEqual(
  literalLocalizeCalls(positive),
  [
    { key: 'present', line: 4 },
    { key: 'template-key', line: 5 },
  ],
  'only actual calls with static string arguments participate',
);
assert.deepEqual(
  findMissingDefaultStrings([{ file: 'src/components/example.class.ts', source: positive }], localization),
  [],
  'known literal component keys pass',
);

const negative = `
  class Broken {
    render() {
      this.localize('missing');
      this.localize('alsoMissing', 'A fallback does not exempt the key');
    }
  }
`;
assert.deepEqual(
  findMissingDefaultStrings([{ file: 'src/components/broken.class.ts', source: negative }], localization),
  [
    { file: 'src/components/broken.class.ts', key: 'alsoMissing', line: 5 },
    { file: 'src/components/broken.class.ts', key: 'missing', line: 4 },
  ],
  'missing keys are actionable and a local fallback cannot bypass the English-default contract',
);

assert.throws(
  () => defaultStringKeys('const SOMETHING_ELSE = {};'),
  /does not declare DEFAULT_STRINGS/,
  'a renamed or structurally missing registry fails closed',
);

// ---------------------------------------------------------------------------
// Keys that are not plain literals
//
// 131 of this package's 1739 component `localize()` call sites used to fall straight through the
// literal-only reader: every ternary, every module-level lookup table, every shared key table. A
// missing English default behind any of them was invisible to the one gate whose job is to catch
// exactly that. The cases below are reduced from the real shapes (lr-browser-frame's ternary,
// lr-agent-trace's KIND_LABEL_KEY, lr-tool-result-dialog's `?? fallback`, lr-time-input's
// `keys[name]!`, lr-attachment-chip's exported FILE_SIZE_UNIT_KEYS).
// ---------------------------------------------------------------------------

const dynamicDefaults = `
  const DEFAULT_STRINGS = {
    agentControlled: 'Agent',
    userControlled: 'You',
    kindTool: 'Tool',
    kindModel: 'Model',
    pending: 'Pending',
    unitBytes: 'B',
    prefixSuffix: 'Both',
  };
`;

const resolvable = `
  const KIND_LABEL_KEY = { tool: 'kindTool', model: 'kindModel' };
  const FALLBACK = 'pending';
  class Example {
    render() {
      this.localize(this.controller === 'agent' ? 'agentControlled' : 'userControlled');
      this.localize(KIND_LABEL_KEY[this.kind]);
      this.localize(KIND_LABEL_KEY.tool);
      this.localize(KIND_LABEL_KEY[this.kind] ?? FALLBACK);
      this.localize(keysTable[name]!);
      this.localize('prefix' + 'Suffix');
      this.localize(\`\${FALLBACK}\`);
    }
  }
  const keysTable = { a: 'pending' };
`;

assert.deepEqual(
  [...new Set(literalLocalizeCalls(resolvable).map(({ key }) => key))].sort(),
  [
    'agentControlled',
    'kindModel',
    'kindTool',
    'pending',
    'prefixSuffix',
    'userControlled',
  ],
  'ternaries, lookup tables, ?? fallbacks, non-null assertions, concatenation and template literals all resolve',
);
assert.deepEqual(
  unresolvedLocalizeCalls(resolvable),
  [],
  'nothing in the resolvable fixture is left unanalysed',
);
assert.deepEqual(
  findMissingDefaultStrings([{ file: 'src/components/example.class.ts', source: resolvable }], dynamicDefaults),
  [],
  'resolvable keys that all have English defaults pass',
);

const dynamicallyBroken = `
  const KIND_LABEL_KEY = { tool: 'kindTool', model: 'kindMissing' };
  class Broken {
    render() {
      this.localize(this.expanded ? 'agentControlled' : 'ternaryMissing');
      this.localize(KIND_LABEL_KEY[this.kind]);
    }
  }
`;
assert.deepEqual(
  findMissingDefaultStrings(
    [{ file: 'src/components/broken.class.ts', source: dynamicallyBroken }],
    dynamicDefaults,
  ),
  [
    { file: 'src/components/broken.class.ts', key: 'kindMissing', line: 6 },
    { file: 'src/components/broken.class.ts', key: 'ternaryMissing', line: 5 },
  ],
  'a missing default reached through a ternary arm or a lookup-table value is now a finding',
);

const undecidable = `
  class Runtime {
    render() {
      this.localize(key);
      this.localize(descriptor.key);
      this.localize(this.keyFor(x));
    }
  }
`;
assert.deepEqual(
  unresolvedLocalizeCalls(undecidable).map(({ line, expression }) => [line, expression]),
  [
    [4, 'key'],
    [5, 'descriptor.key'],
    [6, 'this.keyFor(x)'],
  ],
  'a key the file cannot decide is reported as unanalysable rather than silently accepted',
);
assert.deepEqual(
  findMissingDefaultStrings([{ file: 'src/components/runtime.class.ts', source: undecidable }], dynamicDefaults),
  [],
  'an unanalysable key is not invented into a finding either',
);
assert.deepEqual(
  localizeCalls(undecidable).map(({ keys }) => keys),
  [undefined, undefined, undefined],
);

// A half-literal table is dropped whole -- a partial key list would read as complete and hide the
// members it could not see.
assert.deepEqual(
  unresolvedLocalizeCalls([
    "const MIXED = { a: 'pending', b: computeIt() };",
    'class Half { render() { this.localize(MIXED[k]); } }',
  ].join('\n')).length,
  1,
);

const sharedSource = "export const FILE_SIZE_UNIT_KEYS = { b: 'unitBytes' };";
const consumer = 'class Consumer { render() { this.localize(FILE_SIZE_UNIT_KEYS[unit]); } }';
assert.deepEqual(
  literalLocalizeCalls(consumer, 'consumer.ts', sharedStringConstants([
    { file: 'shared.ts', source: sharedSource },
  ])).map(({ key }) => key),
  ['unitBytes'],
  'an exported key table resolves for the modules that import it',
);
assert.deepEqual(
  unresolvedLocalizeCalls(consumer).length,
  1,
  'without the shared pool the same call is honestly reported as undecidable',
);
assert.equal(
  sharedStringConstants([
    { file: 'a.ts', source: "export const T = { x: 'one' };" },
    { file: 'b.ts', source: "export const T = { x: 'two' };" },
  ]).has('T'),
  false,
  'two modules disagreeing about a name drops it rather than merging an over-wide key set',
);


// Helpers that receive the component's localize function call it bare; those keys are checked too.
const bareHelper = `
  export function announce({ localize }: { localize: (key: string) => string }) {
    return [localize('present'), localize('misspelled-key')];
  }
`;
assert.deepEqual(
  localizeCalls(bareHelper).map(({ keys }) => keys),
  [['present'], ['misspelled-key']],
  'a bare localize() call is resolved like a member call',
);
assert.deepEqual(
  findMissingDefaultStrings([{ file: 'helper.ts', source: bareHelper }], localization).map(({ key }) => key),
  ['misspelled-key'],
  'a misspelled key in a bare localize() call fails the gate',
);

const localAliases = `
  const LABELS = { known: 'present', absent: 'missingTableKey' };
  function render(kind) {
    const label = LABELS[kind];
    localize(label);
    const error = kind ? 'present' : 'missingConditionalKey';
    const message = () => localize(error);
    const inline = { primary: 'present', secondary: 'missingInlineKey' }[kind];
    localize(inline);
    const runtime = getRuntimeValue();
    localize(runtime);
    ((label) => localize(label))(runtime);
    for (const label of runtime) localize(label);
    const openTable = { primary: 'present', secondary: runtime }[kind];
    localize(openTable);
  }
`;
assert.deepEqual(
  findMissingDefaultStrings([{ file: 'aliases.ts', source: localAliases }], localization)
    .map(({ key }) => key),
  ['missingConditionalKey', 'missingInlineKey', 'missingTableKey'],
  'finite aliases still report missing English defaults',
);
assert.deepEqual(
  unresolvedLocalizeCalls(localAliases).map(({ expression }) => expression),
  ['runtime', 'label', 'label', 'openTable'],
  'runtime values, shadowed parameters and incomplete tables stay unresolved',
);

assert.deepEqual(
  unresolvedLocalizeCalls(`
    const LABELS = { primary: 'present' };
    function renderOther({ LABELS }, kind) {
      const shadowedTable = LABELS[kind];
      localize(shadowedTable);
    }
  `).map(({ expression }) => expression),
  ['shadowedTable'],
  'a runtime table parameter does not resolve through a shadowed module constant',
);

assert.deepEqual(
  unresolvedLocalizeCalls(`
    const LABELS = { primary: 'present' };
    let moduleKey = 'present';
    function assigned(kind) {
      let key = 'present';
      key = kind;
      this.localize(key);
      this.localize(moduleKey);
    }
    function other() { const label = 'present'; return label; }
    function parameter(label) { this.localize(label); }
    function shadowed(LABELS, kind) { this.localize(LABELS[kind]); }
    function hoisted(kind) { if (kind) { var late = 'present'; } this.localize(late); }
    function caught() { try { run(); } catch (label) { this.localize(label); } }
  `).map(({ expression }) => expression),
  ['key', 'moduleKey', 'label', 'LABELS[kind]', 'late', 'label'],
  'a reassignable or shadowing binding never resolves through a same-named constant',
);
assert.deepEqual(
  localizeCalls(`
    const LABELS = { primary: 'present' };
    function local(kind) {
      const LABELS = { primary: 'localKey' };
      items.map((item) => this.localize(LABELS[item]));
    }
    function module(kind) { this.localize(LABELS[kind]); }
  `).map(({ keys }) => keys),
  [['localKey'], ['present']],
  'the innermost constant decides',
);
assert.equal(
  unresolvedLocalizeCalls('let SHARED = pick(); this.localize(SHARED);', 'a.ts',
    new Map([['SHARED', { scalar: 'present', byProperty: new Map(), values: ['present'], exported: true }]])).length,
  1,
  'a shared constant does not stand in for a module binding of the same name',
);

const forwardingSources = [
  {
    file: 'internal/format.ts',
    source: `
      type Unit = 'present' | 'missingUnit';
      export function format(translate: (key: Unit) => string) { return translate('present'); }
      export function region(translate: (key: 'missingRegion') => string) { return translate('missingRegion'); }
      export function notice(translate: (key: string) => string) { return translate('missingNotice'); }
      export function unknown(translate: (key: string) => string) { return translate(getRuntimeValue()); }
      export function escapes(translate: (key: string) => string) {
        giveToOtherCode(translate);
        return translate('notANarrowedKey');
      }
    `,
  },
  {
    file: 'components/example.ts',
    source: `
      import { format as formatUnit, region, notice, unknown, escapes } from '../internal/format.js';
      import { format } from './unrelated.js';
      formatUnit(key => this.localize(key));
      region(key => this.localize(key));
      notice(key => this.localize(key));
      unknown(key => this.localize(key));
      escapes(key => this.localize(key));
      format(key => this.localize(key));
    `,
  },
];
assert.deepEqual(
  findMissingDefaultStrings(forwardingSources, localization)
    .filter(({ file }) => file === 'components/example.ts')
    .map(({ key }) => key),
  ['missingNotice', 'missingRegion', 'missingUnit'],
  'imported forwarders expose actual finite keys while runtime, escaped and unrelated callbacks remain unresolved',
);

assert.deepEqual(
  localizeCalls(`
    function self(cond) { const key = cond ? key : 'present'; this.localize(key); }
    function mutual() { const a = b; const b = a; this.localize(a); }
    function shared(x, y) {
      const key = x ? 'present' : 'missingShared';
      const either = y ? key : key;
      const label = y ? either : key;
      this.localize(label);
    }
  `).map(({ keys }) => keys),
  [undefined, undefined, ['present', 'missingShared']],
  'a cyclic local constant is undecidable, while one read through several paths still resolves',
);

const parsedFiles = [];
// The trailing marker is a syntax error, so a pass that parses the raw source again would throw.
const marker = '\n@@@';
const scanned = scanLocalizeCalls(
  forwardingSources.map(({ file, source }) => ({ file, source: source + marker })),
  (file, source) => {
    parsedFiles.push(file);
    return parseProgram(file, source.slice(0, -marker.length));
  },
);
assert.deepEqual(parsedFiles, forwardingSources.map(({ file }) => file), 'a scan parses each file once');
assert.deepEqual(
  scanned.filter(({ file }) => file === 'components/example.ts').map(({ keys }) => keys),
  [['present', 'missingUnit'], ['missingRegion'], ['missingNotice'], undefined, undefined, undefined],
  'and still resolves keys across files',
);

const optionsForwardingSources = [
  {
    file: 'internal/keys.ts',
    source: [
      "export type SharedEngineKey = 'present' | 'missingSharedUnion';",
      "export type LyraMessageKey = 'present' | 'template-key';",
    ].join('\n'),
  },
  {
    file: 'components/widget-render.ts',
    source: `
      import type { SharedEngineKey } from '../internal/keys.js';
      const STATE_KEYS = { ok: 'present', bad: 'missingTable' };
      export interface RenderOptions {
        readonly localize: (key: string) => string;
        readonly typed: (key: SharedEngineKey) => string;
      }
      function helper(opts: RenderOptions) { return opts.localize(STATE_KEYS[kind]); }
      export function renderWidget(opts: RenderOptions) {
        const { localize } = opts;
        return [localize('present'), helper(opts)];
      }
      export function renderLeaking(opts: RenderOptions) {
        externalSink(opts.localize);
        return opts.localize('present');
      }
      export function renderDynamic(opts: RenderOptions) {
        return opts.localize(getRuntimeKey());
      }
      export interface ControllerHooks {
        readonly localizeMessage: (key: 'present' | 'missingUnionProp') => string;
        readonly localize: (key: string) => string;
      }
      export class WidgetController {
        constructor(private readonly hooks: ControllerHooks) {}
        announce() {
          return this.hooks.localize('missingControllerKey');
        }
      }
      export class LeakingController {
        #hooks: ControllerHooks;
        constructor(hooks: ControllerHooks) { this.#hooks = hooks; }
        run() {
          externalSink(this.#hooks);
          return this.#hooks.localize('present');
        }
      }
    `,
  },
  {
    file: 'components/widget.class.ts',
    source: `
      import type { LyraMessageKey, SharedEngineKey } from '../internal/keys.js';
      import {
        LeakingController,
        renderDynamic,
        renderLeaking,
        renderWidget,
        WidgetController,
      } from './widget-render.js';
      class Widget {
        openForwarder = (key: LyraMessageKey) => this.localize(key);
        ctrl = new WidgetController({
          localizeMessage: (key) => this.localize(key),
          localize: (key) => this.localize(key),
        });
        badCtrl = new LeakingController({
          localizeMessage: (key) => this.localize(key),
          localize: (key) => this.localize(key),
        });
        render() {
          renderWidget({
            localize: (key) => this.localize(key),
            typed: (key) => this.localize(key),
          });
          renderLeaking({
            localize: (key) => this.localize(key),
            typed: (key) => this.localize(key),
          });
          renderDynamic({
            localize: (key) => this.localize(key),
            typed: (key) => this.localize(key),
          });
          return (key: SharedEngineKey) => this.localize(key);
        }
      }
    `,
  },
];

const optionsScanned = scanLocalizeCalls(optionsForwardingSources)
  .filter(({ file }) => file === 'components/widget.class.ts');
assert.deepEqual(
  optionsScanned.map(({ keys }) => keys),
  [
    undefined,
    ['present', 'missingUnionProp'],
    ['missingControllerKey'],
    ['present', 'missingUnionProp'],
    undefined,
    ['present', 'missingTable'],
    ['present', 'missingSharedUnion'],
    undefined,
    ['present', 'missingSharedUnion'],
    undefined,
    ['present', 'missingSharedUnion'],
    ['present', 'missingSharedUnion'],
  ],
  'options-object callbacks on exported functions/classes and narrow imported literal-union types resolve soundly while LyraMessageKey, leaking, or dynamic sinks stay unresolved',
);
assert.deepEqual(
  findMissingDefaultStrings(optionsForwardingSources, localization)
    .filter(({ file }) => file === 'components/widget.class.ts')
    .map(({ key }) => key),
  [
    'missingControllerKey',
    'missingSharedUnion',
    'missingSharedUnion',
    'missingSharedUnion',
    'missingSharedUnion',
    'missingTable',
    'missingUnionProp',
    'missingUnionProp',
  ],
  'missing English defaults inside options-object callbacks and imported union types are reported',
);

console.log('Default-string checker self-tests passed.');
