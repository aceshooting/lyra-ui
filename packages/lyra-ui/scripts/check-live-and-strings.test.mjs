import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { test } from 'node:test';
import {
  analyzeLiveAndStrings,
  analyzeLiveAndStringsSource,
} from './check-live-and-strings.mjs';

test('flags native input, textarea, and select .value/.checked bindings missing live()', () => {
  const source = `
    import { html } from 'lit';
    export function renderControl(val: string, checked: boolean) {
      return html\`
        <input type="text" .value=\${val}>
        <input type="checkbox" .checked=\${checked}>
        <textarea .value=\${val}></textarea>
        <select .value=\${val}></select>
      \`;
    }
  `;
  const { findings } = analyzeLiveAndStringsSource(source, 'control.class.ts');
  assert.equal(findings.length, 4);
  assert.deepEqual(
    findings.map((item) => `${item.tag}${item.binding}`),
    ['input.value', 'input.checked', 'textarea.value', 'select.value'],
  );
});

test('passes when native bindings use live(), are hidden/submit inputs, or are static radio values', () => {
  const source = `
    import { html } from 'lit';
    import { live } from 'lit/directives/live.js';
    import { liveBooleanProperty } from '../internal/native-boolean-property.js';
    export function renderSafe(val: string, checked: boolean, helpers: { liveBooleanProperty: typeof liveBooleanProperty }) {
      return html\`
        <input type="text" .value=\${live(val)}>
        <input type="radio" .value=\${'option-a'} .checked=\${liveBooleanProperty(checked)}>
        <input type="checkbox" .checked=\${liveBooleanProperty(checked)}>
        <input type="checkbox" .checked=\${helpers.liveBooleanProperty(checked)}>
        <input type="hidden" .value=\${val}>
        <textarea .value=\${live(val)}></textarea>
        <select .value=\${live(val)}></select>
      \`;
    }
  `;
  const { findings, stats } = analyzeLiveAndStringsSource(source, 'safe.class.ts');
  assert.deepEqual(findings, []);
  assert.equal(stats.nativeControlledBindings, 6);
  assert.equal(stats.liveCoveredBindings, 6);
});

test('rejects raw live() for checked inputs and selected options without checking option values or custom elements', () => {
  const { findings } = analyzeLiveAndStringsSource(`
    import { html } from 'lit';
    export const controls = html\`
      <input type="checkbox" .checked=\${live(active)}>
      <input type="radio" .checked=\${helpers.live(active)}>
      <select>
        <option .value=\${id} .selected=\${live(active)}></option>
        <option .selected=\${active}></option>
        <option .selected=\${liveBooleanProperty(active)}></option>
        <option .selected=\${booleanProperty(active)}></option>
      </select>
      <lr-checkbox .checked=\${live(active)}></lr-checkbox>
    \`;
  `, 'booleans.ts');
  assert.deepEqual(findings.map(item => `${item.tag}${item.binding}`),
    ['input.checked', 'input.checked', 'option.selected', 'option.selected']);
});

test('flags non-live booleanProperty() on .checked and liveBooleanProperty() misused on .value', () => {
  const source = `
    import { html } from 'lit';
    import { booleanProperty, liveBooleanProperty } from '../internal/native-boolean-property.js';
    export function renderUnsafe(val: string, checked: boolean) {
      return html\`
        <input type="checkbox" .checked=\${booleanProperty(checked)}>
        <input type="text" .value=\${liveBooleanProperty(val)}>
      \`;
    }
  `;
  const { findings } = analyzeLiveAndStringsSource(source, 'unsafe.class.ts');
  assert.deepEqual(
    findings.map((item) => `${item.tag}${item.binding}`),
    ['input.checked', 'input.value'],
  );
});

test('flags composed localizing lr-* children missing .strings while skipping decorative and forwarded ones', () => {
  const localizingTags = new Set(['lr-pagination', 'lr-icon', 'lr-dropdown']);
  const source = `
    import { html } from 'lit';
    export class DemoHost {
      strings = {};
      render() {
        return html\`
          <lr-pagination .strings=\${this.strings}></lr-pagination>
          <lr-icon aria-hidden="true" name="check"></lr-icon>
          <lr-dropdown></lr-dropdown>
        \`;
      }
    }
  `;
  const { findings, stats } = analyzeLiveAndStringsSource(source, 'host.class.ts', { localizingTags });
  assert.equal(findings.length, 1);
  assert.equal(findings[0].tag, 'lr-dropdown');
  assert.equal(stats.composedLocalizingChildren, 2);
  assert.equal(stats.stringsForwardedChildren, 1);
});

test('honours inline live-binding-exempt and strings-forwarding-exempt comments', () => {
  const localizingTags = new Set(['lr-dropdown']);
  const source = `
    import { html } from 'lit';
    export function renderExempt(val: string) {
      return html\`
        // live-binding-exempt: one-shot initial seed owned imperatively after mount
        <input type="text" .value=\${val}>
        // strings-forwarding-exempt: static container without parent strings
        <lr-dropdown></lr-dropdown>
      \`;
    }
  `;
  const { findings, exempted } = analyzeLiveAndStringsSource(source, 'exempt.class.ts', { localizingTags });
  assert.deepEqual(findings, []);
  assert.equal(exempted.length, 2);
});

test('analyzeLiveAndStrings discovers localizing tags from lr-*.ts registrations and filters baselines', () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'live-strings-'));
  try {
    const compDir = path.join(dir, 'src', 'components');
    const childDir = path.join(compDir, 'utility', 'child');
    const parentDir = path.join(compDir, 'utility', 'parent');
    fs.mkdirSync(childDir, { recursive: true });
    fs.mkdirSync(parentDir, { recursive: true });

    fs.writeFileSync(
      path.join(compDir, 'lr-child.ts'),
      "import { defineLazyChildren } from '../internal/lazy-children.js';\nexport { LyraChild } from './utility/child/child.class.js';\n",
    );
    fs.writeFileSync(
      path.join(childDir, 'child.class.ts'),
      "export class LyraChild { label() { return this.localize('close'); } }\n",
    );
    fs.writeFileSync(
      path.join(parentDir, 'parent.class.ts'),
      [
        "import { html } from 'lit';",
        'export class LyraParent {',
        '  value = "";',
        '  render() { return html`<input .value=${this.value}><lr-child></lr-child>`; }',
        '}',
      ].join('\n'),
    );

    const initial = analyzeLiveAndStrings({ packageDir: dir });
    assert.equal(initial.findings.length, 2);
    assert.equal(initial.stats.localizingTags, 1);

    const baselinePath = path.join(dir, 'baseline.json');
    fs.writeFileSync(
      baselinePath,
      JSON.stringify([...initial.findings.map((item) => item.key), 'strings:stale:lr-old']),
    );
    const filtered = analyzeLiveAndStrings({ packageDir: dir, baselinePath });
    assert.equal(filtered.findings.length, 0);
    assert.deepEqual(filtered.staleBaseline, ['strings:stale:lr-old']);
  } finally {
    fs.rmSync(dir, { recursive: true, force: true });
  }
});

test('analyzeLiveAndStrings scans companion package src/ roots when src/components is absent', () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'live-strings-companion-'));
  try {
    const srcDir = path.join(dir, 'src');
    fs.mkdirSync(srcDir, { recursive: true });
    fs.writeFileSync(
      path.join(srcDir, 'editor.class.ts'),
      [
        "import { html } from 'lit';",
        'export class CompanionEditor {',
        '  value = "";',
        '  render() { return html`<input type="text" .value=${this.value}><lr-pagination></lr-pagination>`; }',
        '}',
      ].join('\n'),
    );

    const result = analyzeLiveAndStrings({ packageDir: dir });
    assert.equal(result.stats.files, 1);
    assert.ok(result.findings.some((item) => item.rule === 'live-binding' && item.tag === 'input'));
    assert.ok(result.findings.some((item) => item.rule === 'strings-forwarding' && item.tag === 'lr-pagination'));
  } finally {
    fs.rmSync(dir, { recursive: true, force: true });
  }
});
