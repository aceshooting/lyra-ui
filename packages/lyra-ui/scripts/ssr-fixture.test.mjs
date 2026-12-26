import assert from 'node:assert/strict';
import test from 'node:test';
import { spawnSync } from 'node:child_process';
import { LitElementRenderer, render } from '@lit-labs/ssr';
import { collectResult } from '@lit-labs/ssr/lib/render-result.js';
import { html } from 'lit';
import { currencyPickerSsrTemplate, enumeratePublicSsrStateCases, packageDir, renderSsrStateProbe } from './ssr-fixture.mjs';
import { htmlCommentEnd, maskHtmlComments, replaceHtmlComments } from './html-comments.mjs';

test('select SSR retains raw values until its option catalog has been observed', async () => {
  await import('@aceshooting/lyra-ui/components/lr-select.js');
  await import('@aceshooting/lyra-ui/components/lr-option.js');
  let unknownLabelCalls = 0;
  const unknownLabel = (value) => { unknownLabelCalls++; return `Saved ${value}`; };
  const fixtures = [
    html`<lr-select value="USD" .getUnknownLabel=${unknownLabel} with-unknown-option>
      <lr-option value="EUR">Euro</lr-option><lr-option value="USD">US dollar</lr-option>
    </lr-select>`,
    html`<lr-select value="ZZZ" .getUnknownLabel=${unknownLabel} with-unknown-option></lr-select>`,
    html`<lr-select .multiple=${true} .value=${['USD', 'ZZZ']} .getUnknownLabel=${unknownLabel} with-unknown-option>
      <lr-option value="USD">US dollar</lr-option>
    </lr-select>`,
  ];
  for (const template of fixtures) {
    const markup = replaceHtmlComments(await collectResult(render(template, {
      elementRenderers: [LitElementRenderer],
    })), () => '');
    assert.doesNotMatch(markup, /<span[^>]*part="unknown-value"/);
    assert.doesNotMatch(markup, /<[^>]*part="option"[^>]*data-unknown-value/);
    assert.equal(unknownLabelCalls, 0, 'an unobserved slot cannot authorize an unknown-label callback');
    assert.match(markup, /USD|ZZZ/);
  }
});

test('an English-only server releases every rendered element', () => {
  const result = spawnSync(process.execPath, ['--expose-gc', '--input-type=module', '--eval', `
    import assert from 'node:assert/strict';
    import { setTimeout as delay } from 'node:timers/promises';
    import { LitElementRenderer, render } from '@lit-labs/ssr';
    import { collectResult } from '@lit-labs/ssr/lib/render-result.js';
    import { html } from 'lit';
    await import('@aceshooting/lyra-ui/components/lr-callout.js');
    const rendered = [];
    class TrackingRenderer extends LitElementRenderer {
      constructor(tagName) { super(tagName); rendered.push(new WeakRef(this.element)); }
    }
    for (let index = 0; index < 50; index += 1) {
      const markup = await collectResult(render(html\`<lr-callout closable>Text</lr-callout>\`, {
        elementRenderers: [TrackingRenderer],
      }));
      assert.match(markup, /aria-label="Close"/);
    }
    await delay(20);
    globalThis.gc();
    await delay(20);
    globalThis.gc();
    const alive = rendered.filter((reference) => reference.deref()).length;
    assert.equal(rendered.length >= 50, true);
    assert.equal(alive <= 2, true, alive + ' of ' + rendered.length + ' rendered elements are still referenced');
  `], { cwd: packageDir, encoding: 'utf8' });
  assert.equal(result.status, 0, result.stderr || result.stdout);
});

test('a lite chart renders its plot in a server template right after the import', () => {
  const result = spawnSync(process.execPath, ['--input-type=module', '--eval', `
    import assert from 'node:assert/strict';
    import '@aceshooting/lyra-ui/components/lr-lite-chart.js';
    import { LitElementRenderer, render } from '@lit-labs/ssr';
    import { collectResultSync } from '@lit-labs/ssr/lib/render-result.js';
    import { html } from 'lit';
    const markup = (type) => collectResultSync(render(
      html\`<lr-lite-chart type=\${type} .labels=\${['A', 'B']} .datasets=\${[{ label: 'S', data: [1, 2] }]}></lr-lite-chart>\`,
      { elementRenderers: [LitElementRenderer] },
    ));
    for (const type of ['pie', 'doughnut']) assert.match(markup(type), /<path[^>]* d="M/, type);
  `], { cwd: packageDir, encoding: 'utf8' });
  assert.equal(result.status, 0, result.stderr || result.stdout);
});

test('currency picker granular registration imports in isolated Node without browser globals', () => {
  const result = spawnSync(process.execPath, ['--input-type=module', '--eval', `
    import assert from 'node:assert/strict';
    assert.equal(globalThis.window, undefined);
    assert.equal(globalThis.document, undefined);
    await import('@aceshooting/lyra-ui/components/lr-currency-picker.js');
    assert.equal(globalThis.window, undefined);
    assert.equal(globalThis.document, undefined);
    assert.ok(customElements.get('lr-currency-picker'));
  `], { cwd: packageDir, encoding: 'utf8' });
  assert.equal(result.status, 0, result.stderr || result.stdout);
});

test('combobox SSR retains raw values until its local option catalog has been observed', async () => {
  await import('@aceshooting/lyra-ui/components/lr-combobox.js');
  await import('@aceshooting/lyra-ui/components/lr-option.js');
  let unknownLabelCalls = 0;
  const unknownLabel = (value) => { unknownLabelCalls++; return `Saved ${value}`; };
  const fixtures = [
    html`<lr-combobox value="USD" .getUnknownLabel=${unknownLabel} with-unknown-option>
      <lr-option value="EUR">Euro</lr-option><lr-option value="USD">US dollar</lr-option>
    </lr-combobox>`,
    html`<lr-combobox value="ZZZ" .getUnknownLabel=${unknownLabel} with-unknown-option></lr-combobox>`,
    html`<lr-combobox .multiple=${true} .value=${['USD', 'ZZZ']} .getUnknownLabel=${unknownLabel} with-unknown-option>
      <lr-option value="USD">US dollar</lr-option>
    </lr-combobox>`,
  ];
  for (const template of fixtures) {
    const markup = replaceHtmlComments(await collectResult(render(template, {
      elementRenderers: [LitElementRenderer],
    })), () => '');
    assert.doesNotMatch(markup, /<span[^>]*part="unknown-value"/);
    assert.doesNotMatch(markup, /<[a-z][^>]*\bdata-unknown-value\b/);
    assert.equal(unknownLabelCalls, 0, 'an unobserved local slot cannot authorize an unknown-label callback');
    assert.match(markup, /USD|ZZZ/);
  }
});

test('currency picker selected catalog renders its real display before hydration', async () => {
  assert.equal(globalThis.window, undefined);
  assert.equal(globalThis.document, undefined);
  await import('@aceshooting/lyra-ui/components/lr-currency-picker.js');
  const markup = replaceHtmlComments(await collectResult(render(currencyPickerSsrTemplate(), {
    elementRenderers: [LitElementRenderer],
  })), () => '');
  assert.match(markup, /<template[^>]*shadowrootmode="open"/);
  assert.match(markup, /<lr-currency-picker[^>]*\bvalue="USD"[^>]*\bname="currency"/);
  const selectedDisplay = markup.match(/<span[^>]*part="display-input"[^>]*>([\s\S]*?)<\/span\s*>/);
  assert.ok(selectedDisplay, 'the nested select must render its selected display');
  assert.equal(selectedDisplay[1].trim(), '<bdi dir="auto">USD</bdi>', 'the valid selected code renders bidi-isolated, without unavailable feedback');
  assert.match(markup, /<lr-option[^>]*value="USD"/);
  assert.doesNotMatch(markup, /<lr-option[^>]*value="EUR"/);
  assert.equal((markup.match(/<lr-option\s/g) ?? []).length, 1, 'only the selected option mounts before interaction');
  assert.equal(globalThis.window, undefined);
  assert.equal(globalThis.document, undefined);
});

test('currency picker has an explicit SSR classification', async () => {
  const loader = await import('@aceshooting/lyra-ui/ssr.js');
  assert.equal(loader.getLyraSsrMode('lr-currency-picker'), 'render-and-hydrate');
  assert.ok(loader.getLyraSsrStaticSafety('lr-currency-picker'));
});

test('highlight layer renders without an owner document during SSR', async () => {
  assert.equal(globalThis.document, undefined);
  await import('@aceshooting/lyra-ui/components/lr-highlight-layer.js');
  const markup = await collectResult(render(html`<lr-highlight-layer
    .items=${[{ id: 'first', rects: [{ x: 10, y: 20, width: 30, height: 40 }] }]}
  ></lr-highlight-layer>`, { elementRenderers: [LitElementRenderer] }));
  assert.match(markup, /part="rect-target"/);
  assert.match(markup, /part="rect"/);
  assert.equal(globalThis.document, undefined);
});

test('test results normalize the first bounded batch without a browser document', async () => {
  await import('@aceshooting/lyra-ui/components/lr-test-results.js');
  for (const populated of [false, true]) {
    const suites = populated ? [{ id: 'suite', name: 'Server suite', tests: [
      { id: 'result', name: 'Server result', status: 'passed' },
    ] }] : [];
    const markup = replaceHtmlComments(await collectResult(render(html`<lr-test-results
      .suites=${suites}
    ></lr-test-results>`, { elementRenderers: [LitElementRenderer] })), () => '');
    assert.doesNotMatch(markup, /part="source-status"/);
    if (populated) {
      assert.match(markup, /Server suite/);
      assert.match(markup, /Server result/);
    } else assert.match(markup, /part="empty"/);
    assert.equal(globalThis.document, undefined);
  }
});

test('test results keep large SSR inputs pending after one bounded batch', async () => {
  await import('@aceshooting/lyra-ui/components/lr-test-results.js');
  const suites = [{ id: 'large', name: 'Large suite', tests: Array.from({ length: 501 }, (_, index) => ({
    id: String(index), name: `Result ${index}`, status: 'passed',
  })) }];
  const markup = replaceHtmlComments(await collectResult(render(html`<lr-test-results
    .suites=${suites}
  ></lr-test-results>`, { elementRenderers: [LitElementRenderer] })), () => '');
  assert.match(markup, /part="source-status" aria-busy="true"/);
  assert.doesNotMatch(markup, /part="input-error"/);
  assert.equal(globalThis.document, undefined);
});

test('model select renders open states before a shadow root exists during SSR', async () => {
  assert.equal(globalThis.document, undefined);
  await import('@aceshooting/lyra-ui/components/lr-model-select.js');
  for (const value of ['', 'false']) {
    const markup = await renderSsrStateProbe(
      { tag: 'lr-model-select', attribute: 'open', value },
      [LitElementRenderer],
    );
    assert.match(markup, /<template[^>]*shadowrootmode="open"/);
    assert.match(markup, /part="listbox"/);
  }
});

const catalogPickerFixtures = [
  {
    tag: 'lr-country-picker', value: 'US', labels: ['Server United States', 'Server Canada'],
    template: (searchable, disabled) => html`<lr-country-picker
      .countries=${[{ code: 'US', label: 'Server United States' }, { code: 'CA', label: 'Server Canada', disabled: true }]}
      value="US" name="country" label="Server country" hint="Server guidance"
      .searchable=${searchable} .disabled=${disabled}
    ></lr-country-picker>`,
  },
  {
    tag: 'lr-time-zone-picker', value: 'UTC', labels: ['Server UTC', 'Server Paris'],
    template: (searchable, disabled) => html`<lr-time-zone-picker
      .timeZones=${[{ code: 'UTC', label: 'Server UTC' }, { code: 'Europe/Paris', label: 'Server Paris', disabled: true }]}
      value="UTC" name="zone" label="Server zone" hint="Server guidance"
      .searchable=${searchable} .disabled=${disabled}
    ></lr-time-zone-picker>`,
  },
  {
    tag: 'lr-unit-picker', value: 'meter', labels: ['Server meter', 'Server foot'],
    template: (searchable, disabled) => html`<lr-unit-picker
      .units=${[{ code: 'meter', label: 'Server meter' }, { code: 'foot', label: 'Server foot', disabled: true }]}
      value="meter" name="unit" label="Server unit" hint="Server guidance"
      .searchable=${searchable} .disabled=${disabled}
    ></lr-unit-picker>`,
  },
];

for (const fixture of catalogPickerFixtures) {
  test(`${fixture.tag} granular registration imports without browser globals`, () => {
    const result = spawnSync(process.execPath, ['--input-type=module', '--eval', `
      import assert from 'node:assert/strict';
      assert.equal(globalThis.window, undefined);
      assert.equal(globalThis.document, undefined);
      await import('@aceshooting/lyra-ui/components/${fixture.tag}.js');
      assert.ok(customElements.get('${fixture.tag}'));
      assert.equal(globalThis.window, undefined);
      assert.equal(globalThis.document, undefined);
    `], { cwd: packageDir, encoding: 'utf8' });
    assert.equal(result.status, 0, result.stderr || result.stdout);
  });

  test(`${fixture.tag} renders populated compact and searchable fields without browser globals`, async () => {
    await import(`@aceshooting/lyra-ui/components/${fixture.tag}.js`);
    for (const searchable of [false, true]) for (const disabled of [false, true]) {
      assert.equal(globalThis.window, undefined);
      assert.equal(globalThis.document, undefined);
      const markup = replaceHtmlComments(await collectResult(render(fixture.template(searchable, disabled), {
        elementRenderers: [LitElementRenderer],
      })), () => '');
      assert.match(markup, /<template[^>]*shadowrootmode="open"/);
      assert.doesNotMatch(markup, /<span[^>]*part="unknown-value"/);
      assert.doesNotMatch(markup, /<[a-z][^>]*\bdata-unknown-value\b/);
      assert.equal((markup.match(/<lr-option\s/g) ?? []).length, 1, 'only the selected option mounts before interaction');
      assert.ok(markup.includes(fixture.labels[0]), 'the selected catalog label survives SSR');
      assert.equal(markup.includes(fixture.labels[1]), false, 'unselected options wait for interaction');
      assert.ok(markup.includes('Server guidance'), 'field guidance survives SSR');
      const controlTag = searchable ? 'lr-combobox' : 'lr-select';
      const control = markup.match(new RegExp(`<${controlTag}\\b[^>]*>`))?.[0];
      assert.ok(control, `${controlTag} must render`);
      assert.equal(/\sdisabled(?:[\s=>]|$)/.test(control), disabled, 'disabled reaches the composed field');
      if (!searchable) {
        const display = markup.match(/<span[^>]*part="display-input"[^>]*>([\s\S]*?)<\/span\s*>/);
        assert.ok(display, 'the selected identifier is visible before slot observation');
        assert.equal(display[1].trim(), `<bdi dir="auto">${fixture.value}</bdi>`, 'the selected identifier renders bidi-isolated');
      } else {
        const input = markup.match(/<input\b[^>]*role="combobox"[^>]*>/)?.[0];
        assert.ok(input, 'the searchable field renders a native input');
        assert.ok(input.includes(`value="${fixture.value}"`), 'the input retains the committed identifier');
      }
      assert.equal(globalThis.window, undefined);
      assert.equal(globalThis.document, undefined);
    }
  });
}

test('country SSR resolves localized labels and honors decorative flag visibility', async () => {
  await import('@aceshooting/lyra-ui/components/lr-country-picker.js');
  const expectedName = new Intl.DisplayNames(['fr'], { type: 'region' }).of('US');
  for (const flags of [true, false]) {
    const markup = replaceHtmlComments(await collectResult(render(html`<lr-country-picker
      locale="fr" .countries=${['US']} value="US" .flags=${flags}
    ></lr-country-picker>`, { elementRenderers: [LitElementRenderer] })), () => '');
    assert.ok(markup.includes(expectedName), 'the country name is localized on the server');
    assert.equal(/<span[^>]*part="flag"[^>]*aria-hidden="true"/.test(markup), flags);
    assert.equal(markup.includes('🇺🇸'), flags);
  }
});

test('time-zone SSR falls back to its UTC catalog without Intl.supportedValuesOf', () => {
  const result = spawnSync(process.execPath, ['--input-type=module', '--eval', `
    import assert from 'node:assert/strict';
    import { LitElementRenderer, render } from '@lit-labs/ssr';
    import { collectResult } from '@lit-labs/ssr/lib/render-result.js';
    import { html } from 'lit';
    const descriptor = Object.getOwnPropertyDescriptor(Intl, 'supportedValuesOf');
    try {
      Object.defineProperty(Intl, 'supportedValuesOf', { configurable: true, value: undefined });
      const { getTimeZoneCodes } = await import('@aceshooting/lyra-ui/time-zones.js');
      assert.deepEqual(getTimeZoneCodes(), ['UTC']);
      await import('@aceshooting/lyra-ui/components/lr-time-zone-picker.js');
      const markup = await collectResult(render(html\`<lr-time-zone-picker value="UTC"></lr-time-zone-picker>\`, {
        elementRenderers: [LitElementRenderer],
      }));
      assert.equal((markup.match(/<lr-option\\s/g) ?? []).length, 1);
      assert.match(markup, /<lr-option[^>]*value="UTC"/);
      assert.equal(globalThis.window, undefined);
      assert.equal(globalThis.document, undefined);
    } finally {
      if (descriptor) Object.defineProperty(Intl, 'supportedValuesOf', descriptor);
      else delete Intl.supportedValuesOf;
    }
  `], { cwd: packageDir, encoding: 'utf8' });
  assert.equal(result.status, 0, result.stderr || result.stdout);
});

test('SSR comment removal preserves live text and never reparses joined text', () => {
  for (const comment of ['<!-- hidden -->', '<!-- hidden --!>', '<!-->', '<!--->']) {
    assert.equal(replaceHtmlComments(comment + 'Hello<!-- trailing -->', () => ''), 'Hello', comment);
  }
  assert.equal(replaceHtmlComments('Hello<!-- unclosed', () => ''), 'Hello');
  assert.equal(replaceHtmlComments('<!<!-- marker -->--text-->', () => ''), '<!--text-->');
});

test('HTML comment scans respect their source boundary and masking preserves diagnostic offsets', () => {
  const source = '<!-- hidden --!>live';
  assert.equal(htmlCommentEnd(source, 0, 10), 10);
  assert.equal(htmlCommentEnd(source, 0, 14), 14, 'a partial terminator cannot pass the boundary');
  assert.equal(htmlCommentEnd(source, 0), source.indexOf('live'));
  const lines = '<!-- hidden\r\ncomment --!>live';
  const masked = maskHtmlComments(lines);
  assert.equal(masked.length, lines.length);
  assert.equal(masked.indexOf('\r\n'), lines.indexOf('\r\n'));
  assert.equal(masked.indexOf('live'), lines.indexOf('live'));
  assert.equal(maskHtmlComments('<!-- unterminated'), ' '.repeat(17));
});

test('public SSR states include boolean unions, explicit false, enums, and no duplicates', () => {
  const editorData = {
    tags: [
      {
        name: 'lr-covered',
        attributes: [
          { name: 'enabled', description: { value: 'Type: `boolean`' } },
          { name: 'optional', description: 'Type: `boolean | undefined`' },
          {
            name: 'mode',
            description: { value: "Type: `'quiet' | 'loud'`" },
            values: [{ name: 'quiet' }, { name: 'loud' }, { name: 'loud' }],
          },
        ],
      },
      {
        name: 'lr-client-only',
        attributes: [{ name: 'open', description: { value: 'Type: `boolean`' } }],
      },
    ],
  };

  assert.deepEqual(enumeratePublicSsrStateCases(editorData, ['lr-covered']), [
    { tag: 'lr-covered', attribute: 'enabled', value: '' },
    { tag: 'lr-covered', attribute: 'enabled', value: 'false' },
    { tag: 'lr-covered', attribute: 'optional', value: '' },
    { tag: 'lr-covered', attribute: 'optional', value: 'false' },
    { tag: 'lr-covered', attribute: 'mode', value: 'quiet' },
    { tag: 'lr-covered', attribute: 'mode', value: 'loud' },
  ]);
});

test('client-render fallback placeholder is a working event target for nested server connectedCallback dispatches', async () => {
  const { LitElement } = await import('lit');
  const { lyraSsrElementRenderers } = await import('@aceshooting/lyra-ui/ssr.js');
  await import('@aceshooting/lyra-ui/components/lr-tree.js');
  const requestType = 'lyra-ssr-probe-request';
  class ProbeProvider extends LitElement {
    received = [];
    constructor() {
      super();
      this.addEventListener(requestType, (event) => this.received.push(event.detail));
    }
    render() { return html`<slot></slot>`; }
  }
  class ProbeConsumer extends LitElement {
    connectedCallback() {
      super.connectedCallback();
      this.dispatchEvent(new CustomEvent(requestType, {
        bubbles: true, composed: true, detail: this.getAttribute('data-probe'),
      }));
    }
  }
  customElements.define('lyra-ssr-probe-provider', ProbeProvider);
  customElements.define('lyra-ssr-probe-consumer', ProbeConsumer);
  const providers = [];
  const options = (element) => {
    if (element instanceof ProbeProvider) providers.push(element);
    return element instanceof ProbeConsumer || element instanceof ProbeProvider ? { connectedCallback: true } : undefined;
  };
  LitElementRenderer.renderOptions.push(options);
  try {
    const customElementHostStack = [];
    const markup = await collectResult(render(html`<lyra-ssr-probe-provider
      ><lr-tree label="Tree"><lyra-ssr-probe-consumer data-probe="nested"></lyra-ssr-probe-consumer></lr-tree
      ><lyra-ssr-probe-consumer data-probe="sibling"></lyra-ssr-probe-consumer
    ></lyra-ssr-probe-provider>`, {
      elementRenderers: lyraSsrElementRenderers(LitElementRenderer),
      customElementHostStack,
    }));
    assert.equal(providers.length, 1);
    assert.deepEqual(providers[0].received, ['nested', 'sibling'], 'both requests reach the outer provider');
    assert.deepEqual(customElementHostStack, [], 'no renderer is left on the host stack');
    assert.match(markup, /<lr-tree[^>]*label="Tree"/);
    assert.doesNotMatch(markup, /<lyra-ssr-probe-consumer data-probe="sibling"[^>]*defer-hydration/,
      'a following sibling does not inherit a leaked host context');
  } finally {
    LitElementRenderer.renderOptions.splice(LitElementRenderer.renderOptions.indexOf(options), 1);
  }
});
