import { expect, fixture, html, waitUntil } from '@open-wc/testing';
import { render } from 'lit';
import { styleMap, type StyleInfo } from '../utilities/style-map.js';
import { adoptStyles } from '../utilities/adopted-styles.js';
import { resolveIsDarkTheme } from './shiki/dark-theme.js';
import { recordInlineStyleWrites } from '../../test/inline-style-writes.js';
import { confirm } from '../components/overlays/dialog/confirm.js';
import { prompt } from '../components/overlays/dialog/prompt.js';
import { MCP_APP_PROXY_DOCUMENT } from '../components/agent-tools/mcp-app/mcp-app-protocol.js';
import '../components/lr-button.js';
import '../components/lr-dialog.js';
import '../components/lr-input.js';
import '../components/lr-select.js';
import '../components/lr-combobox.js';
import '../components/lr-option.js';
import '../components/lr-lite-chart.js';
import '../components/lr-rich-text-editor.js';
import type { LyraSelect } from '../components/lr-select.js';
import type { LyraCombobox } from '../components/lr-combobox.js';
import type { LyraLiteChart } from '../components/lr-lite-chart.js';
import type { LyraRichTextEditor } from '../components/lr-rich-text-editor.js';
import type { LyraDialog } from '../components/lr-dialog.js';

// This page enforces the policy a strict consumer ships: styles only from same-origin sheets, so
// style attributes and <style> elements are refused while CSSOM writes and constructed sheets work.
// A meta policy inserted at runtime applies from that point on, for the rest of this page.
const violations: string[] = [];
before(() => {
  document.addEventListener('securitypolicyviolation', (event) => {
    violations.push(`${event.effectiveDirective}: ${event.sample || event.blockedURI}`);
  });
  const meta = document.createElement('meta');
  meta.httpEquiv = 'Content-Security-Policy';
  meta.content = "style-src 'self'";
  document.head.append(meta);
});

beforeEach(() => {
  violations.length = 0;
});

/** Violation events are queued as tasks; let them land before asserting none arrived. */
async function settledViolations(): Promise<string[]> {
  await new Promise((resolve) => setTimeout(resolve, 50));
  return [...violations];
}

async function closeDialogs(): Promise<void> {
  for (const dialog of document.querySelectorAll<LyraDialog>('lr-dialog')) {
    if (dialog.open) await dialog.close('cancel');
    await waitUntil(() => !dialog.isConnected, 'transient dialog removed');
  }
}

describe('style-src CSP without unsafe-inline', () => {
  it('the policy is active: a style attribute write is refused and reported', async () => {
    const probe = document.createElement('div');
    document.body.append(probe);
    try {
      probe.setAttribute('style', 'outline-width: 7px');
      expect(getComputedStyle(probe).outlineWidth).to.not.equal('7px');
      await waitUntil(() => violations.length > 0, 'violation reported');
    } finally {
      probe.remove();
    }
  });

  it('styleMap() applies its first render and later updates through the CSSOM', async () => {
    const host = document.createElement('div');
    document.body.append(host);
    try {
      const view = (info: Readonly<StyleInfo>) => html`<span style=${styleMap(info)}></span>`;
      const writes = await recordInlineStyleWrites(() => {
        render(view({ outlineStyle: 'solid', '--x': '4px', 'outline-width': 'var(--x) !important' }), host);
      });
      expect(writes).to.deep.equal([]);
      const span = host.querySelector('span')!;
      expect(getComputedStyle(span).outlineWidth).to.equal('4px');
      expect(span.style.getPropertyPriority('outline-width')).to.equal('important');
      render(view({ outlineStyle: 'dashed', flexGrow: 3, '--x': null }), host);
      expect(getComputedStyle(span).flexGrow).to.equal('3');
      expect(span.style.outlineStyle).to.equal('dashed');
      expect(span.style.getPropertyValue('--x')).to.equal('');
      expect(span.style.getPropertyValue('outline-width')).to.equal('');
      expect(await settledViolations()).to.deep.equal([]);
    } finally {
      host.remove();
    }
  });

  it('adoptStyles() shares one constructed sheet per document and adopts it once', () => {
    const before = document.adoptedStyleSheets.length;
    expect(adoptStyles(document, ':where([data-csp-probe]) { outline-style: dotted; }')).to.equal(true);
    expect(adoptStyles(document, ':where([data-csp-probe]) { outline-style: dotted; }')).to.equal(true);
    expect(document.adoptedStyleSheets.length).to.equal(before + 1);
    const probe = document.createElement('div');
    probe.setAttribute('data-csp-probe', '');
    document.body.append(probe);
    try {
      expect(getComputedStyle(probe).outlineStyle).to.equal('dotted');
    } finally {
      probe.remove();
    }
  });

  it('adopts shared application styles in shadow roots under the active CSP', async () => {
    const host = document.createElement('section');
    document.body.append(host);
    try {
      const first = host.attachShadow({ mode: 'open' });
      const second = document.createElement('section').attachShadow({ mode: 'open' });
      const css = ':host { border-top: 3px dashed; }';
      expect(adoptStyles(first, css)).to.equal(true);
      expect(adoptStyles(second, css)).to.equal(true);
      expect(first.adoptedStyleSheets[0] === second.adoptedStyleSheets[0]).to.equal(true);
      expect(getComputedStyle(host).borderTopWidth).to.equal('3px');
      expect(await settledViolations()).to.deep.equal([]);
    } finally { host.remove(); }
  });

  it('lr-select paints option status dots', async () => {
    let el!: LyraSelect;
    const writes = await recordInlineStyleWrites(async () => {
      el = await fixture<LyraSelect>(html`<lr-select><lr-option value="a" dot-color="rgb(0, 128, 0)">A</lr-option></lr-select>`);
      el.open = true;
      await el.updateComplete;
    });
    expect(writes).to.deep.equal([]);
    const dot = el.shadowRoot!.querySelector<HTMLElement>('[part="option-dot"]')!;
    expect(getComputedStyle(dot).backgroundColor).to.equal('rgb(0, 128, 0)');
    expect(await settledViolations()).to.deep.equal([]);
  });

  it('lr-combobox paints option status dots', async () => {
    let el!: LyraCombobox;
    const writes = await recordInlineStyleWrites(async () => {
      el = await fixture<LyraCombobox>(html`<lr-combobox><lr-option value="a" dot-color="rgb(0, 0, 255)">A</lr-option></lr-combobox>`);
      el.open = true;
      await el.updateComplete;
    });
    expect(writes).to.deep.equal([]);
    const dot = el.shadowRoot!.querySelector<HTMLElement>('[part="option-dot"]');
    expect(dot, 'combobox renders the option dot').to.not.equal(null);
    expect(getComputedStyle(dot!).backgroundColor).to.equal('rgb(0, 0, 255)');
    expect(await settledViolations()).to.deep.equal([]);
  });

  it('lr-lite-chart keeps transparent hit targets and the scroll layout width', async () => {
    let el!: LyraLiteChart;
    const labels = Array.from({ length: 12 }, (_, index) => `C${index}`);
    const writes = await recordInlineStyleWrites(async () => {
      el = await fixture<LyraLiteChart>(html`<lr-lite-chart
        type="bar"
        layout="scroll"
        .labels=${labels}
        .datasets=${[{ label: 'S', data: labels.map((_, index) => index + 1) }]}
      ></lr-lite-chart>`);
      await el.updateComplete;
    });
    expect(writes).to.deep.equal([]);
    const svg = el.shadowRoot!.querySelector('svg')!;
    const viewBoxWidth = Number(svg.getAttribute('viewBox')!.split(' ')[2]);
    expect(svg.getBoundingClientRect().width).to.be.closeTo(viewBoxWidth, 1);
    const hit = el.shadowRoot!.querySelector<SVGElement>('[data-mark-hit-target]')!;
    expect(getComputedStyle(hit).pointerEvents).to.equal('all');
    expect(['transparent', 'rgba(0, 0, 0, 0)']).to.include(getComputedStyle(hit).fill);

    const lines = await recordInlineStyleWrites(async () => {
      el.type = 'line';
      await el.updateComplete;
    });
    expect(lines).to.deep.equal([]);
    const point = el.shadowRoot!.querySelector<SVGElement>('[data-mark-hit-target="point"]')!;
    expect(getComputedStyle(point).pointerEvents).to.equal('all');
    expect(await settledViolations()).to.deep.equal([]);
  });

  it('lr-rich-text-editor mounts, edits and opens its link editor without inline styles', async () => {
    let el!: LyraRichTextEditor;
    const writes = await recordInlineStyleWrites(async () => {
      el = await fixture<LyraRichTextEditor>(html`<lr-rich-text-editor label="Notes" rows="3"
        value="<h2>Title</h2><p>Hello <strong>world</strong> <a href='https://example.com/'>link</a></p><ul><li><p>one</p></li></ul>"
      ></lr-rich-text-editor>`);
      expect(await el.editorReady).to.equal(true);
      el.focus();
      el.select();
      expect(el.applyFormat('bold')).to.equal(true);
      expect(el.insertContent('<p>More <em>text</em></p>', { as: 'html' })).to.equal(true);
      el.select();
      el.applyFormat('link');
      await el.updateComplete;
    });
    expect(writes).to.deep.equal([]);
    const base = el.shadowRoot!.querySelector<HTMLElement>('[part="base"]')!;
    expect(getComputedStyle(base).getPropertyValue('--_lr-rich-text-editor-rows').trim()).to.equal('3');
    expect(el.shadowRoot!.querySelector('[part="link-editor"]')).to.not.equal(null);
    expect(el.shadowRoot!.querySelectorAll('style').length).to.equal(0);
    expect(el.value).to.not.include('style');
    expect(await settledViolations()).to.deep.equal([]);
  });

  it('lr-rich-text-editor drops style attributes from its value and never applies them', async () => {
    const el = await fixture<LyraRichTextEditor>(html`<lr-rich-text-editor label="Notes"></lr-rich-text-editor>`);
    expect(await el.editorReady).to.equal(true);
    el.value = '<p style="color: red">Plain <span style="font-weight: 900">text</span></p><style>p { color: red; }</style>';
    await el.updateComplete;
    expect(el.value).to.equal('<p>Plain text</p>');
    const content = el.shadowRoot!.querySelector<HTMLElement>('[part="content"]')!;
    expect(content.querySelector('[style], style') === null).to.equal(true);
    expect(getComputedStyle(content.querySelector('p')!).color).to.not.equal('rgb(255, 0, 0)');
    // WebKit reports (without applying) the style attributes DOMPurify meets while parsing the
    // untrusted input; nothing styled ever reaches the editor or its value.
    expect((await settledViolations()).filter((entry) => !entry.startsWith('style-src-attr'))).to.deep.equal([]);
  });

  it('confirm() styles its description without a <style> element', async () => {
    let pending!: Promise<boolean>;
    const writes = await recordInlineStyleWrites(async () => {
      pending = confirm({ title: 'Proceed?', description: 'Are you sure?' });
      await waitUntil(() => document.querySelector('lr-dialog'), 'the dialog did not mount');
      await document.querySelector<LyraDialog>('lr-dialog')!.updateComplete;
    });
    try {
      expect(writes).to.deep.equal([]);
      const dialog = document.querySelector<LyraDialog>('lr-dialog')!;
      expect(dialog.querySelectorAll('style').length).to.equal(0);
      const description = dialog.querySelector('p')!;
      expect(getComputedStyle(description).marginBlockStart).to.equal('0px');
      expect(await settledViolations()).to.deep.equal([]);
    } finally {
      await closeDialogs();
      expect(await pending).to.equal(false);
    }
  });

  it('prompt() styles its description without a <style> element', async () => {
    let pending!: Promise<string | null>;
    const writes = await recordInlineStyleWrites(async () => {
      pending = prompt({ title: 'Rename', label: 'Name', description: 'Pick a short name.' });
      await waitUntil(() => document.querySelector('lr-dialog'), 'the dialog did not mount');
      await document.querySelector<LyraDialog>('lr-dialog')!.updateComplete;
    });
    try {
      expect(writes).to.deep.equal([]);
      const dialog = document.querySelector<LyraDialog>('lr-dialog')!;
      expect(dialog.querySelectorAll('style').length).to.equal(0);
      const description = dialog.querySelector('p')!;
      expect(getComputedStyle(description).marginBlockStart).to.equal('0px');
      expect(getComputedStyle(description).marginBlockEnd).to.not.equal('0px');
      expect(await settledViolations()).to.deep.equal([]);
    } finally {
      await closeDialogs();
      expect(await pending).to.equal(null);
    }
  });

  it('the syntax-theme probe used by lr-markdown and lr-code-block resolves without a style attribute', async () => {
    const host = await fixture<HTMLDivElement>(html`<div></div>`);
    let dark: boolean | undefined;
    const writes = await recordInlineStyleWrites(() => {
      dark = resolveIsDarkTheme(host);
    });
    expect(writes).to.deep.equal([]);
    expect(typeof dark).to.equal('boolean');
    expect(await settledViolations()).to.deep.equal([]);
  });

  it('the lr-mcp-app proxy document carries no inline style attribute', () => {
    expect(/<body[^>]*\sstyle=/iu.test(MCP_APP_PROXY_DOCUMENT)).to.equal(false);
    expect(MCP_APP_PROXY_DOCUMENT).to.include("document.body.style.margin = '0'");
  });
});

describe('styleMap() declaration edges', () => {
  it('honours any spelling of !important and restores a shorthand after its longhand is dropped', async () => {
    const host = document.body.appendChild(document.createElement('div'));
    try {
      const view = (info: Readonly<StyleInfo>) => html`<span style=${styleMap(info)}></span>`;
      render(view({ outlineColor: 'rgb(1, 2, 3) ! IMPORTANT ', margin: '8px', marginTop: '4px' }), host);
      const span = host.querySelector('span')!;
      expect(span.style.getPropertyPriority('outline-color')).to.equal('important');
      expect(getComputedStyle(span).outlineColor).to.equal('rgb(1, 2, 3)');
      expect(getComputedStyle(span).marginTop).to.equal('4px');
      render(view({ outlineColor: 'rgb(1, 2, 3) ! IMPORTANT ', margin: '8px' }), host);
      expect(getComputedStyle(span).marginTop).to.equal('8px');
    } finally {
      host.remove();
    }
  });

  it('rejects static prefix or suffix style text alongside styleMap()', () => {
    const host = document.createElement('div');
    expect(() => render(html`<span style="color:red; ${styleMap({ opacity: '0.5' })}"></span>`, host))
      .to.throw('styleMap() must be the only part in a style attribute');
    expect(() => render(html`<span style="${styleMap({ opacity: '0.5' })}; color:red"></span>`, host))
      .to.throw('styleMap() must be the only part in a style attribute');
    expect(() => render(html`<span style="${styleMap({ opacity: '0.5' })}"></span>`, host))
      .to.not.throw();
    expect(host.querySelector('span')!.style.opacity).to.equal('0.5');
  });
});
