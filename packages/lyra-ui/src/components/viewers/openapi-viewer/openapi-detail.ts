import { html, nothing, type TemplateResult } from 'lit';
import { ltrIsolate } from '../../../internal/bidi.js';
import type { Fields } from './openapi-reference.js';
import { renderProse, type OpenapiViewContext } from './openapi-context.js';
import type { ResolvedContent, ResolvedHeader, ResolvedOperationDetail, ResolvedSchema } from './openapi-operation.js';

/** Access to the parts of a schema behind "Show more"; `slot` names its place in the operation. */
export interface SchemaParts {
  /** The parts after the first that the user asked for, and whether another one follows. */
  readonly extra: (slot: string, schema: ResolvedSchema) => { readonly schemas: readonly unknown[]; readonly more: boolean };
  readonly showMore: (slot: string, event: Event) => void;
}

/** Every view is a landmark, so it is named after its place in the operation. */
function renderSchemaView(context: OpenapiViewContext, label: string, value: unknown): TemplateResult {
  return html`<lr-json-schema-viewer .label=${label} .schema=${value as Fields} .strings=${context.strings}></lr-json-schema-viewer>`;
}

function renderSchema(context: OpenapiViewContext, parts: SchemaParts, slot: string, schema: ResolvedSchema) {
  const value = schema.schema;
  if (value === undefined) return nothing;
  if (typeof value === 'boolean') return html`<code>${String(value)}</code>`;
  if (!schema.more) return renderSchemaView(context, slot, value);
  const { schemas, more } = parts.extra(slot, schema);
  return html`${renderSchemaView(context, slot, value)}
    ${schemas.map((part, index) => html`<div class="schema-part" tabindex="-1">${renderSchemaView(context, `${slot} (${index + 2})`, part)}</div>`)}
    ${more ? html`<button type="button" part="schema-more" @click=${(event: Event) => parts.showMore(slot, event)}>${context.localize('showMore')}</button>` : nothing}`;
}

/** One line for alternatives that need a single thing, otherwise a list to choose from. */
export function renderSecurity(context: OpenapiViewContext, security: ResolvedOperationDetail['security']) {
  if (!security) return nothing;
  const alternative = (schemes: NonNullable<typeof security>[number]) => schemes.length
    ? schemes.map((scheme, index) => html`${index ? ' + ' : nothing}<code>${scheme.name}</code>${scheme.type
      ? html` <code>${scheme.type}</code>` : nothing}${scheme.scopes.length
      ? html` ${context.localize('openapiViewerScopes', undefined, { scopes: ltrIsolate(scheme.scopes.join(', ')) })}` : nothing}`)
    : context.localize('openapiViewerNoSecurity');
  return html`<div part="security">
    <h3><code>security</code></h3>
    ${security.length > 1
      ? html`<p>${context.localize('openapiViewerSecurityAny')}</p><ul>${security.map(entry => html`<li>${alternative(entry)}</li>`)}</ul>`
      : html`<p>${alternative(security[0] ?? [])}</p>`}
  </div>`;
}

/** A name with its flags, then its description: inline when plain, below when it is Markdown. */
function renderNamed(context: OpenapiViewContext, name: string, entry: Pick<ResolvedHeader, 'required' | 'description'>) {
  return html`<p><code>${name}</code>${entry.required ? html` ${context.localize('schemaViewerRequired')}` : nothing}</p>
    ${renderProse(context, entry.description)}`;
}

function renderContent(context: OpenapiViewContext, parts: SchemaParts, slot: string, content: ResolvedContent) {
  return html`${renderProse(context, content.description)}${content.ref ? html`<p><code>${content.ref}</code></p>` : nothing}
    ${content.headers.length ? html`<div part="headers">
      <h4><code>headers</code></h4>
      ${content.headers.map(header => html`${renderNamed(context, header.name, header)}
        ${header.ref ? html`<p><code>${header.ref}</code></p>` : nothing}
        ${renderSchema(context, parts, `${slot} / headers / ${header.name}`, header.schema)}`)}
    </div>` : nothing}
    ${content.media.map(media => html`<div><code>${media.type}</code>${renderSchema(context, parts, `${slot} / ${media.type}`, media.schema)}${media.examples.map(example =>
      html`<p><code>${example.name}</code></p><lr-code-block-core language="json" .code=${example.code} .strings=${context.strings}></lr-code-block-core>`)}</div>`)}`;
}

/** The passive description of an operation: security, parameters, body and responses. */
export function renderOperationDetail(context: OpenapiViewContext, parts: SchemaParts, detail: ResolvedOperationDetail) {
  return html`${renderProse(context, detail.description)}
    ${renderSecurity(context, detail.security)}
    ${detail.parameters.length ? html`<h3><code>parameters</code></h3>${detail.parameters.map(p => html`
      ${renderNamed(context, `${p.location} ${p.name || p.ref}`, p)}
      ${renderSchema(context, parts, `parameters / ${p.location} ${p.name}`, p.schema)}`)}` : nothing}
    ${detail.requestBody ? html`<h3><code>requestBody</code></h3>${renderContent(context, parts, 'requestBody', detail.requestBody)}` : nothing}
    ${detail.responses.map(({ code, content }) => html`
      <h3><code>responses / ${code}</code></h3>${renderContent(context, parts, `responses / ${code}`, content)}`)}`;
}

interface SampleSource {
  readonly authored: ResolvedOperationDetail['authoredSamples'];
  readonly method: string;
  readonly path: string;
  readonly clients: readonly string[] | undefined;
  readonly URL: typeof URL;
}

/** Authored samples, or generated ones for the languages in `clients`. */
export function renderSamples(context: OpenapiViewContext, { authored, method, path, clients, URL }: SampleSource) {
  const url = new URL('https://example.invalid');
  url.pathname = path;
  // The URL parser percent-encodes the braces of a path template; the reader fills `{id}` in.
  const readable = (text: string) => text.replaceAll(/%7B([\w.~-]+)%7D/giu, '{$1}');
  const target = readable(url.pathname);
  const href = readable(url.href);
  const http = method + ' ' + target + ' HTTP/1.1';
  const block = (language: string, code: string) =>
    html`<lr-code-block-core .language=${language} .code=${code} .strings=${context.strings}></lr-code-block-core>`;
  if (!clients) {
    return (authored.length ? authored.slice(0, 8) : [{ lang: 'http', source: http }])
      .map(sample => block(sample.lang, sample.source));
  }
  return clients.map(lang => {
    const name = lang.toLowerCase();
    let source = authored.find(sample => sample.lang.toLowerCase() === name)?.source;
    if (!source && name === 'http') source = http;
    if (!source && name === 'javascript') source = 'await fetch(' + JSON.stringify(href) + ', { method: ' + JSON.stringify(method) + ' });';
    // curl expands braces itself unless told not to.
    if (!source && name === 'curl') source = `curl --request ${method}${href.includes('{') ? ' --globoff' : ''} --url '${href.replaceAll("'", '%27')}'`;
    return source ? block(lang, source) : nothing;
  });
}
