import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import test from 'node:test';

test('passive duplicate diagnostic imports and public utility imports need no browser globals', () => {
  const result = spawnSync(process.execPath, ['--input-type=module', '--eval', `
    import assert from 'node:assert/strict';
    assert.equal(typeof document, 'undefined');
    assert.equal(typeof window, 'undefined');
    const warnings = [];
    console.warn = message => warnings.push(String(message));
    await import('./dist/internal/runtime-diagnostics.js?copy=one');
    await import('./dist/internal/runtime-diagnostics.js?copy=two');
    await import('@aceshooting/lyra-ui/utilities/overlay-manager.js');
    assert.deepEqual(warnings, []);
    assert.equal(typeof document, 'undefined');
    assert.equal(typeof window, 'undefined');
  `], { cwd: new URL('../', import.meta.url), encoding: 'utf8' });
  assert.equal(result.status, 0, result.stderr || result.stdout);
});

test('SSR component rendering emits no document runtime diagnostic', () => {
  const result = spawnSync(process.execPath, ['--input-type=module', '--eval', `
    import assert from 'node:assert/strict';
    import { LitElementRenderer, render } from '@lit-labs/ssr';
    import { collectResult } from '@lit-labs/ssr/lib/render-result.js';
    import { html } from 'lit';
    assert.equal(typeof document, 'undefined');
    const warnings = [];
    console.warn = message => warnings.push(String(message));
    await import('@aceshooting/lyra-ui/components/lr-button.js');
    const markup = await collectResult(render(html\`<lr-button>Continue</lr-button>\`, {
      elementRenderers: [LitElementRenderer],
    }));
    assert.match(markup, /shadowrootmode/);
    assert.match(markup, /Continue/);
    assert.deepEqual(warnings, []);
    assert.equal(typeof document, 'undefined');
  `], { cwd: new URL('../', import.meta.url), encoding: 'utf8' });
  assert.equal(result.status, 0, result.stderr || result.stdout);
});

test('an element that a DOM shim calls connected renders its texts without a document', () => {
  const result = spawnSync(process.execPath, ['--input-type=module', '--eval', `
    import assert from 'node:assert/strict';
    const { LyraElement } = await import('./dist/internal/lyra-element.js');
    class Probe extends LyraElement {
      static defaultStrings = { close: 'Close' };
      render() { return this.localize('close'); }
    }
    customElements.define('shim-probe', Probe);
    const probe = new Probe();
    Object.defineProperty(probe, 'isConnected', { value: true });
    assert.equal(probe.ownerDocument ?? undefined, undefined);
    assert.equal(probe.render(), 'Close');
    assert.equal(probe.render(), 'Close');
  `], { cwd: new URL('../', import.meta.url), encoding: 'utf8' });
  assert.equal(result.status, 0, result.stderr || result.stdout);
});

test('properties about children read as empty on an element without a DOM, also after a server render', () => {
  const result = spawnSync(process.execPath, ['--input-type=module', '--eval', `
    import assert from 'node:assert/strict';
    import { LitElementRenderer, render } from '@lit-labs/ssr';
    import { collectResult } from '@lit-labs/ssr/lib/render-result.js';
    import { html, unsafeStatic } from 'lit/static-html.js';
    import { lyraSsrElementRenderers } from '@aceshooting/lyra-ui/ssr.js';
    for (const [tag, property, empty] of [
      ['lr-tree', 'selectedItems', []],
      ['lr-tree-item', 'hasChildren', false],
    ]) {
      await import('@aceshooting/lyra-ui/components/' + tag + '.js');
      assert.deepEqual(new (customElements.get(tag))()[property], empty, tag);
      let rendered;
      class Renderer extends LitElementRenderer {
        constructor(name) { super(name); if (name === tag) rendered ??= this.element; }
      }
      const name = unsafeStatic(tag);
      await collectResult(render(html\`<\${name}></\${name}>\`, { elementRenderers: lyraSsrElementRenderers(Renderer) }));
      if (rendered) assert.deepEqual(rendered[property], empty, tag + ' after a server render');
    }
    await import('@aceshooting/lyra-ui/components/lr-timeline.js');
    const markup = await collectResult(render(html\`<lr-timeline></lr-timeline>\`, { elementRenderers: [LitElementRenderer] }));
    assert.match(markup, /shadowrootmode/);
    assert.equal(typeof document, 'undefined');
  `], { cwd: new URL('../', import.meta.url), encoding: 'utf8' });
  assert.equal(result.status, 0, result.stderr || result.stdout);
});
