import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { test } from 'node:test';
import {
  analyzeReflectedConverters,
  analyzeReflectedConvertersSource,
} from './check-reflected-converters.mjs';

test('flags reflected closed-set literal union and named alias properties without a converter', () => {
  const source = `
    export type DemoMode = 'auto' | 'manual';
    export class DemoElement {
      @property({ reflect: true }) mode: DemoMode = 'auto';
      @property({ reflect: true }) align: 'start' | 'end' = 'start';
    }
  `;
  const { findings, reflectedClosedSetCount } = analyzeReflectedConvertersSource(source, 'demo.class.ts');
  assert.equal(reflectedClosedSetCount, 2);
  assert.equal(findings.length, 2);
  assert.equal(findings[0].property, 'mode');
  assert.equal(findings[1].property, 'align');
});

test('accepts reflected closed-set properties that specify a converter or normalizing setter', () => {
  const source = `
    export type DemoMode = 'auto' | 'manual';
    export type DemoSize = 's' | 'm' | 'l';
    export class DemoElement {
      @property({ reflect: true, converter: modeConverter }) mode: DemoMode = 'auto';
      @property({ reflect: true, converter: optionalSizeConverter }) size?: DemoSize;
      @property({ reflect: true, attribute: 'active-tab', useDefault: true, converter: tabConverter })
      activeTab: 'a' | 'b' = 'a';
      @property({ reflect: true, converter: modeConverter }) accessor standardMode: DemoMode = 'auto';
      @property({ reflect: true, converter: optionalSizeConverter, noAccessor: true })
      @normalizedOptionalProperty('opt-size', optionalSizeConverter)
      optSize?: DemoSize;

      private _align: 'start' | 'end' = 'start';
      @property({ reflect: true })
      get align(): 'start' | 'end' { return this._align; }
      set align(value: 'start' | 'end') { this._align = value === 'end' ? 'end' : 'start'; }
    }
  `;
  const { findings, reflectedClosedSetCount, converterCoveredCount } = analyzeReflectedConvertersSource(
    source,
    'covered.class.ts',
  );
  assert.deepEqual(findings, []);
  assert.equal(reflectedClosedSetCount, 6);
  assert.equal(converterCoveredCount, 6);
});

test('flags bare plain reflected closed-set fields that leave noAccessor: true without an accessor decorator', () => {
  const source = `
    export type DemoMode = 'auto' | 'manual';
    export class DemoElement {
      @property({ reflect: true, converter: modeConverter, noAccessor: true }) mode: DemoMode = 'auto';
    }
  `;
  const { findings, reflectedClosedSetCount, converterCoveredCount } = analyzeReflectedConvertersSource(
    source,
    'no-accessor.class.ts',
  );
  assert.equal(reflectedClosedSetCount, 1);
  assert.equal(converterCoveredCount, 0);
  assert.equal(findings.length, 1);
  assert.equal(findings[0].property, 'mode');
  assert.match(findings[0].message, /noAccessor: true/);
});

test('ignores boolean, number, attribute: false, and open string reflected properties', () => {
  const source = `
    export type OpenLabel = string;
    export class DemoElement {
      @property({ type: Boolean, reflect: true }) open = false;
      @property({ type: Number, reflect: true }) count = 0;
      @property({ reflect: true }) label: string = '';
      @property({ reflect: true }) freeform: OpenLabel = '';
      @property({ reflect: true }) nullable: string | null = null;
      @property({ reflect: true, attribute: false }) hiddenMode: 'a' | 'b' = 'a';
    }
  `;
  const { findings, reflectedClosedSetCount } = analyzeReflectedConvertersSource(source, 'ignored.class.ts');
  assert.deepEqual(findings, []);
  assert.equal(reflectedClosedSetCount, 0);
});

test('honours inline reflected-converter-exempt comments', () => {
  const source = `
    export class DemoElement {
      // reflected-converter-exempt: normalized synchronously in setter-backed base class
      @property({ reflect: true }) tone: 'info' | 'warn' = 'info';
    }
  `;
  const { findings, exempted } = analyzeReflectedConvertersSource(source, 'exempt.class.ts');
  assert.deepEqual(findings, []);
  assert.equal(exempted.length, 1);
});

test('resolves imported closed-set type aliases across relative modules and enforces baseline freshness', () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'reflected-conv-'));
  try {
    const internalDir = path.join(dir, 'src', 'internal');
    const compDir = path.join(dir, 'src', 'components', 'demo');
    fs.mkdirSync(internalDir, { recursive: true });
    fs.mkdirSync(compDir, { recursive: true });

    fs.writeFileSync(
      path.join(internalDir, 'variants.ts'),
      "export type SharedSize = 's' | 'm' | 'l';\nexport type OpenText = string;\n",
    );
    fs.writeFileSync(
      path.join(compDir, 'demo.class.ts'),
      [
        "import type { OpenText, SharedSize } from '../../internal/variants.js';",
        'export class LyraDemo {',
        "  @property({ reflect: true }) size: SharedSize = 'm';",
        "  @property({ reflect: true }) title: OpenText = '';",
        '}',
      ].join('\n'),
    );

    const initial = analyzeReflectedConverters({ packageDir: dir });
    assert.equal(initial.findings.length, 1);
    assert.equal(initial.findings[0].key, 'src/components/demo/demo.class.ts:LyraDemo.size');

    const baselinePath = path.join(dir, 'baseline.json');
    fs.writeFileSync(
      baselinePath,
      JSON.stringify([initial.findings[0].key, 'src/components/demo/demo.class.ts:LyraDemo.staleProp']),
    );
    const baselined = analyzeReflectedConverters({ packageDir: dir, baselinePath });
    assert.equal(baselined.findings.length, 0);
    assert.deepEqual(baselined.staleBaseline, ['src/components/demo/demo.class.ts:LyraDemo.staleProp']);
  } finally {
    fs.rmSync(dir, { recursive: true, force: true });
  }
});

test('resolves generic class type-parameter constraints and ignores unconstrained or open string type params', () => {
  const source = `
    export type BadgeVariant = 'neutral' | 'brand' | 'danger';
    export class LyraBadge<
      Events = unknown,
      Variant extends BadgeVariant | 'text' = BadgeVariant,
      Label extends string = string,
    > {
      @property({ reflect: true }) variant: Variant = 'neutral' as Variant;
      @property({ reflect: true }) label: Label = '' as Label;
      @property({ reflect: true, converter: variantConverter }) safeVariant: Variant = 'neutral' as Variant;
    }
  `;
  const { findings, reflectedClosedSetCount, converterCoveredCount } = analyzeReflectedConvertersSource(
    source,
    'badge.class.ts',
  );
  assert.equal(reflectedClosedSetCount, 2);
  assert.equal(converterCoveredCount, 1);
  assert.equal(findings.length, 1);
  assert.equal(findings[0].property, 'variant');
});

test('analyzeReflectedConverters scans companion src/ roots when src/components is absent', () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'reflected-companion-'));
  try {
    const srcDir = path.join(dir, 'src', 'editor');
    fs.mkdirSync(srcDir, { recursive: true });
    fs.writeFileSync(
      path.join(srcDir, 'panel.class.ts'),
      `
        export class CompanionPanel {
          @property({ reflect: true }) mode: 'read' | 'edit' = 'read';
        }
      `,
    );
    const result = analyzeReflectedConverters({ packageDir: dir });
    assert.equal(result.stats.files, 1);
    assert.equal(result.findings.length, 1);
    assert.equal(result.findings[0].key, 'src/editor/panel.class.ts:CompanionPanel.mode');
  } finally {
    fs.rmSync(dir, { recursive: true, force: true });
  }
});
