import assert from 'node:assert/strict';
import { render } from '@lit-labs/ssr';
import { collectResult } from '@lit-labs/ssr/lib/render-result.js';
import { html } from 'lit';
import { replaceHtmlComments } from './html-comments.mjs';

/** The markup without its style blocks. A block without an end fails, so that it cannot hide what follows. */
function withoutStyleBlocks(markup) {
  let kept = '';
  let from = 0;
  for (let start = markup.indexOf('<style'); start >= 0; start = markup.indexOf('<style', from)) {
    const end = markup.indexOf('</style>', start);
    assert.notEqual(end, -1, 'every style block of the server markup has an end');
    kept += markup.slice(from, start);
    from = end + '</style>'.length;
  }
  return kept + markup.slice(from);
}

/** Verify populated public inputs whose combinations are absent from the single-attribute crawl. */
export async function assertPublicSsrInputFixtures(elementRenderers) {
  const renderFixture = async (template) => {
    const markup = replaceHtmlComments(await collectResult(render(template, { elementRenderers })), () => '');
    assert.match(markup, /<template shadowroot="open" shadowrootmode="open">/);
    // The coverage run serves uncompacted styles, whose comments can name elements and attributes.
    return withoutStyleBlocks(markup);
  };

  const displayName = Intl.DisplayNames.prototype.of;
  Intl.DisplayNames.prototype.of = tag => tag;
  try {
    const picker = await renderFixture(html`<lr-locale-picker value="ga" without-flags></lr-locale-picker>`);
    assert.match(picker, /part="trigger-label"[^>]*>\s*<bdi[^>]*>Gaeilge<\/bdi>/, 'the server supplies a missing native name');
  } finally {
    Intl.DisplayNames.prototype.of = displayName;
  }

  const formatted = await renderFixture(html`<lr-format-number
    locale="de" scale="si" unit="Wh" unit-separator=" " value="1234500"
    maximum-fraction-digits="2"></lr-format-number>`);
  assert.match(formatted, /<bdi[^>]*>1,23 MWh<\/bdi>/, 'scaled quantities use locale digits and the authored unit separator');

  const unavailable = await renderFixture(html`<lr-format-number
    scale="si" unit="Wh" value="1e309"><span>Reading unavailable</span></lr-format-number>`);
  assert.match(unavailable, /<slot><\/slot>/, 'unrepresentable input renders the caller fallback slot');
  assert.match(unavailable, /<span>Reading unavailable<\/span>/);
  assert.doesNotMatch(unavailable, /<bdi\b[^>]*>/, 'unrepresentable input publishes no numeric reading');

  const range = await renderFixture(html`<lr-date-picker
    mode="range" months="2" caption-layout="dropdown" first-day-of-week="mon"
    min="2026-03-01" max="2026-04-30" value="2026-03-29/2026-04-02"
    with-time start-time="23:15" end-time="02:45"></lr-date-picker>`);
  assert.match(range, /<button(?=[^>]*\bdata-date="2026-03-29")(?=[^>]*\baria-selected="true")[^>]*>/);
  assert.match(range, /<button(?=[^>]*\bdata-date="2026-04-02")(?=[^>]*\baria-selected="true")[^>]*>/);
  assert.match(range, /<select[^>]*\bpart="month-select"/, 'the first month has the authored dropdown caption');
  for (const [part, hour, minute] of [['start-time', 23, 15], ['end-time', 2, 45]]) {
    const field = range.match(new RegExp(`<lr-time-input[^>]*\\bpart="${part}"[^>]*>[\\s\\S]*?<\\/lr-time-input>`))?.[0] ?? '';
    assert.ok(field, `the calendar renders its ${part} control before hydration`);
    const valueOf = (segment) =>
      field.match(new RegExp(`<span(?=[^>]*\\bdata-segment="${segment}")(?=[^>]*\\baria-valuenow="([0-9]+)")[^>]*>`))?.[1];
    const dayPeriod = valueOf('dayPeriod');
    assert.equal(valueOf('hour'), String(dayPeriod === undefined ? hour : hour % 12 || 12));
    assert.equal(valueOf('minute'), String(minute));
    if (dayPeriod !== undefined) assert.equal(dayPeriod, hour >= 12 ? '1' : '0');
  }

  const gauge = await renderFixture(html`<lr-gauge
    shape="linear" min="100" max="0" value="65" label="Battery"
    uncertain show-thresholds aria-valuetext="65% measured" aria-description="Estimated by the controller"
    .thresholds=${[{ at: 20, variant: 'warning' }, { at: 50, variant: 'success' }]}></lr-gauge>`);
  const gaugeHost = gauge.match(/<lr-gauge\b[^>]*>/)?.[0] ?? '';
  assert.match(gaugeHost, /\brole="meter"/);
  assert.match(gaugeHost, /\baria-valuemin="0"/);
  assert.match(gaugeHost, /\baria-valuemax="100"/);
  assert.match(gaugeHost, /\baria-valuenow="65"/);
  assert.match(gaugeHost, /\baria-valuetext="65% measured[^"]+"/);
  assert.match(gaugeHost, /\baria-description="Estimated by the controller"/);
  assert.match(gaugeHost, /data-lr-generated-aria-valuetext-author="65% measured"/);
  assert.equal(gauge.match(/<line[^>]*\bpart="threshold"/g)?.length, 2);

  const command = await renderFixture(html`<lr-tool-call-block
    expanded status="error" name="lookup" .args=${'archive-id'} .errorText=${'Missing <archive>'}>
  </lr-tool-call-block>`);
  assert.match(command, /<div[^>]*\bpart="args"/);
  assert.match(command, /archive-id/, 'opaque string arguments are visible in the JSON preview');
  assert.match(command, /<div[^>]*\bpart="error"/);
  assert.match(command, /Missing &lt;archive&gt;/);
  assert.doesNotMatch(command, /<p[^>]*\bpart="empty"/);

  const batch = await renderFixture(html`<lr-tool-call-block
    expanded status="error" name="lookup" .args=${['north-archive-17', 'south-archive-23']}
    .errorText=${'Private reference 42'} .redactedFields=${['error']}></lr-tool-call-block>`);
  assert.match(batch, /<div[^>]*\bpart="args"/, 'valid structured arguments remain visible before hydration');
  assert.match(batch, /north-archive-17/);
  assert.match(batch, /south-archive-23/);
  assert.match(batch, /<p>Value hidden<\/p>/);
  assert.doesNotMatch(batch, /Private reference 42/, 'redacted error details must never reach first paint');

  const openapi = await renderFixture(html`<lr-openapi-viewer src="https://api.example/openapi.json" .spec=${{
    openapi: '3.1.0', info: { title: 'Orders', version: '1' }, paths: { '/orders': { get: { summary: 'List orders', responses: {} } } },
  }}></lr-openapi-viewer>`);
  assert.match(openapi, /List orders/);

  const search = await renderFixture(html`<lr-search-query-input label="Search"
    .facets=${[{ key: 'status', label: 'Status', options: [{ value: 'open', label: 'Open' }] }]}
    .tokens=${[{ kind: 'facet', key: 'status', operator: ':', value: 'open', negated: false, raw: 'status:open' }]}></lr-search-query-input>`);
  assert.match(search, /part="token-remove"/, 'assigned tokens render before hydration');

  const signature = await renderFixture(html`<lr-signature-pad label="Signature"
    .strokes=${[[[0.1, 0.2], [0.8, 0.9]]]}></lr-signature-pad>`);
  assert.match(signature, /<path\b[^>]*\bd="M/, 'assigned strokes are drawn before hydration');

  const files = await renderFixture(html`<lr-file-input label="Files"
    .files=${[new File(['a'], 'report.txt', { type: 'text/plain' })]}></lr-file-input>`);
  assert.match(files, /report\.txt/, 'assigned files are listed before hydration');

  const hosts = (markup, tag) => markup.match(new RegExp(`<${tag}(?=[\\s>])[^>]*>`, 'g')) ?? [];
  const tabs = await renderFixture(html`<lr-tab-group static-fallback label="Prices">
    <lr-tab panel="old" disabled href="#old">Old</lr-tab><lr-tab panel="now" active href="#now">Now</lr-tab>
    <lr-tab panel="unsafe" href="javascript:alert(1)">Unsafe</lr-tab>
    <lr-tab-panel name="old">Old prices</lr-tab-panel><lr-tab-panel name="now">Prices now</lr-tab-panel>
  </lr-tab-group>`);
  assert.deepEqual(hosts(tabs, 'lr-tab').map((host) => /\sactive\b/.test(host)), [false, true, false], 'the tab marked active is served as active');
  assert.deepEqual(hosts(tabs, 'lr-tab-panel').map((host) => /\sactive\b/.test(host)), [false, true], 'only its panel is served as active');
  assert.match(tabs, /<a[^>]*\bpart="base tab"[^>]*\bhref="#now"[^>]*\baria-current="true"/, 'the active tab is a working link without JavaScript');
  assert.match(tabs, /<a[^>]*\bpart="base tab"[^>]*\brole="link"[^>]*\baria-disabled="true"/, 'a disabled tab is a disabled link');
  assert.doesNotMatch(tabs, /javascript:/, 'an unsafe address is not served');

  for (const [group, checked, disabled] of [
    [html`<lr-radio-group label="Plan" value="team" size="s"><lr-radio value="solo">Solo</lr-radio><lr-radio value="team">Team</lr-radio></lr-radio-group>`, ['false', 'true'], ['false', 'false']],
    [html`<lr-radio-group label="Plan" disabled><lr-radio value="solo" checked>Solo</lr-radio><lr-radio value="team">Team</lr-radio></lr-radio-group>`, ['true', 'false'], ['true', 'true']],
  ]) {
    const radios = (await renderFixture(group)).match(/<[a-z]+[^>]*\brole="radio"[^>]*>/g) ?? [];
    const states = (name) => radios.map((radio) => radio.match(new RegExp(`\\b${name}="([^"]*)"`))?.[1]);
    assert.equal(radios.length, 2, 'both radios are served');
    assert.deepEqual(states('aria-checked'), checked, 'the first paint shows the selection of the group');
    assert.deepEqual(states('aria-disabled'), disabled, 'a disabled group disables its radios');
  }
}
