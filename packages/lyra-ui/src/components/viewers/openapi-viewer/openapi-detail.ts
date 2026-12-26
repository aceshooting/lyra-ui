import { html, nothing, type TemplateResult } from 'lit';
import { ltrIsolate } from '../../../internal/bidi.js';
import type { Fields } from './openapi-reference.js';
import { renderLimitNotice, renderProse, type OpenapiLimitUnit, type OpenapiViewContext } from './openapi-context.js';
import { resolveOperationDetail, type OpenapiTruncationKind, type ResolvedContent, type ResolvedHeader, type ResolvedOperationDetail, type ResolvedSchema } from './openapi-operation.js';
import { MAX_SCHEMA_PARTS, SCHEMA_PART_NODES, schemaPart } from './openapi-schema-pages.js';

export { MAX_SCHEMA_PARTS, resolveOperationDetail, schemaPart };

/** Access to the parts of a schema behind "Show more"; `slot` names its place in the operation. */
export interface SchemaParts {
  /** The parts after the first that the user asked for, and whether another one follows. */
  readonly extra: (slot: string, schema: ResolvedSchema) => {
    readonly schemas: readonly unknown[];
    readonly more: boolean;
    readonly capped: boolean;
  };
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
  const { schemas, more, capped } = parts.extra(slot, schema);
  return html`${renderSchemaView(context, slot, value)}
    ${schemas.map((part, index) => html`<div class="schema-part" tabindex="-1">${renderSchemaView(context, `${slot} (${index + 2})`, part)}</div>`)}
    ${more ? html`<button type="button" part="schema-more" @click=${(event: Event) => parts.showMore(slot, event)}>${context.localize('showMore')}</button>` : nothing}
    ${capped ? renderLimitNotice(context, MAX_SCHEMA_PARTS * SCHEMA_PART_NODES) : nothing}`;
}

/** One line for alternatives that need a single thing, otherwise a list to choose from. */
function renderSecurity(context: OpenapiViewContext, security: ResolvedOperationDetail['security']) {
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

const LIMIT_UNITS: Partial<Record<OpenapiTruncationKind, OpenapiLimitUnit>> = { strings: 'text', 'example-size': 'text', schema: 'levels' };

/** The passive description of an operation: security, parameters, body and responses. */
export function renderOperationDetail(context: OpenapiViewContext, parts: SchemaParts, detail: ResolvedOperationDetail) {
  return html`${renderProse(context, detail.description)}
    ${renderSecurity(context, detail.security)}
    ${detail.parameters.length ? html`<h3><code>parameters</code></h3>${detail.parameters.map(p => html`
      ${renderNamed(context, `${p.location} ${p.name || p.ref}`, p)}
      ${renderSchema(context, parts, `parameters / ${p.location} ${p.name}`, p.schema)}`)}` : nothing}
    ${detail.requestBody ? html`<h3><code>requestBody</code></h3>${renderContent(context, parts, 'requestBody', detail.requestBody)}` : nothing}
    ${detail.responses.map(({ code, content }) => html`
      <h3><code>responses / ${code}</code></h3>${renderContent(context, parts, `responses / ${code}`, content)}`)}
    ${detail.truncations.map(({ kind, limit }) => renderLimitNotice(context, limit, LIMIT_UNITS[kind]))}`;
}
