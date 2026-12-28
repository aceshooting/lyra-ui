import { html, nothing } from 'lit';
import { keyed } from 'lit/directives/keyed.js';
import { formatFileSize } from '../../../internal/bytes.js';
import { getNumberFormat } from '../../../internal/intl-cache.js';
import type { OpenapiViewContext } from './openapi-context.js';
import { OperationExecution, type ExecutionOutcome } from './openapi-execution.js';
import type { ResolvedMedia, ResolvedOperationDetail } from './openapi-operation.js';
import {
  bodyFields, bodyMode, bodyPrefill, buildRequest, isJsonField, MAX_PARAMETER_LENGTH, mediaEssence, parameterField,
  requestParameters, type RequestField,
} from './openapi-request.js';
import { indentedAnswer } from './openapi-json-indent.js';
import { saveAnswer, type OperationAnswer } from './openapi-response.js';

export { OperationExecution, buildRequest, saveAnswer };

export interface TryItModel {
  readonly detail: ResolvedOperationDetail;
  /** Media type the user chose, or an empty string for the first one. */
  readonly mediaType: string;
  readonly maxBodyLength: number;
  readonly indentJson: boolean;
  readonly outcome: ExecutionOutcome | undefined;
  readonly onSubmit: (event: SubmitEvent) => void;
  readonly onMediaType: (type: string) => void;
  readonly onCancel: (event: Event) => void;
  readonly onSave: (answer: OperationAnswer) => void;
}

/** The media type in use: the chosen one, or the first documented one. */
export function chosenMedia(detail: ResolvedOperationDetail, type: string): ResolvedMedia | undefined {
  const media = detail.requestBody?.media ?? [];
  return media.find(entry => entry.type === type) ?? media[0];
}

export function formatHttpStatus(code: number, locale: string | undefined): string {
  return getNumberFormat(locale, { useGrouping: false }).format(code);
}

/**
 * Marks `json` fields whose text does not parse, reports the first, and returns whether the form
 * can be sent. Native constraints were already checked before the submit event.
 */
export function checkJsonFields(form: HTMLFormElement, message: string): boolean {
  let first: HTMLTextAreaElement | undefined;
  for (const field of form.querySelectorAll<HTMLTextAreaElement>('textarea[data-json]')) {
    if ((!field.required || field.value.trim()) && isJsonField(field.value)) continue;
    field.setCustomValidity(message);
    first ??= field;
  }
  first?.reportValidity();
  return first === undefined;
}

const clearValidity = (event: Event): void => { (event.currentTarget as HTMLTextAreaElement).setCustomValidity(''); };

function renderControl(context: OpenapiViewContext, name: string, field: RequestField, limit: number) {
  switch (field.kind) {
    case 'choice':
      return html`<select name=${name} ?required=${field.required}>
        <option value="">${context.localize('toolParamBooleanUnset')}</option>
        ${field.choices.map(choice => html`<option value=${choice} ?selected=${choice === field.initial}>${choice}</option>`)}
      </select>`;
    case 'file':
    case 'files':
      return html`<input type="file" name=${name} ?multiple=${field.kind === 'files'} accept=${field.mediaType || nothing} ?required=${field.required}>`;
    case 'json':
      return html`<textarea name=${name} data-json maxlength=${limit} spellcheck="false" autocorrect="off" autocapitalize="off"
        ?required=${field.required} .defaultValue=${field.initial} @input=${clearValidity}></textarea>`;
    case 'text':
      // oxlint-disable-next-line lit/no-value-attribute -- uncontrolled Try-It input sets initial HTML value for SSR and preserves user edits across re-renders.
      return html`<input name=${name} maxlength=${limit} spellcheck="false" autocorrect="off" autocapitalize="off" ?required=${field.required} value=${field.initial}>`;
  }
}

function renderBody(context: OpenapiViewContext, model: TryItModel) {
  const { detail, maxBodyLength } = model;
  const content = detail.requestBody;
  if (!content) return nothing;
  const media = chosenMedia(detail, model.mediaType);
  const chooser = content.media.length > 1 ? html`<label><code>Content-Type</code>
    <select data-action="media-type" @change=${(event: Event) => { model.onMediaType((event.currentTarget as HTMLSelectElement).value); }}>
      ${content.media.map(entry => html`<option value=${entry.type} ?selected=${entry === media}>${entry.type}</option>`)}
    </select></label>` : nothing;
  const mode = bodyMode(media);
  const essence = media ? mediaEssence(media.type) : '';
  const fields = mode === 'fields' && media
    ? html`<fieldset><legend><code>requestBody</code></legend>${bodyFields(media, maxBodyLength).map((field, index) =>
        html`<label><code>${field.name}</code> ${renderControl(context, 'b' + index, field, maxBodyLength)}</label>`)}</fieldset>`
    : html`<label><code>requestBody</code>
      ${mode === 'file'
        ? html`<input type="file" name="body" accept=${/^application\/octet-stream$|\*\/|^$/.test(essence) ? nothing : essence} ?required=${detail.requestBodyRequired}>`
        : html`<textarea name="body" maxlength=${maxBodyLength} spellcheck="false" autocorrect="off" autocapitalize="off"
            ?required=${detail.requestBodyRequired} .defaultValue=${bodyPrefill(media, maxBodyLength)}></textarea>`}</label>`;
  // A different media type is a different form; nothing typed for one carries over.
  return html`${chooser}${keyed(media, fields)}`;
}

function renderAnswer(context: OpenapiViewContext, model: TryItModel, answer: OperationAnswer) {
  const size = formatFileSize(answer.size, context.locale);
  return html`<div part="response">
    <code>HTTP ${formatHttpStatus(answer.status, context.locale)}</code>
    ${answer.text === undefined
      ? html`<p>${context.localize('openapiViewerBinaryResponse', undefined, { size })}</p>`
      : html`<lr-code-block-core .code=${model.indentJson ? indentedAnswer(answer) : answer.text} .strings=${context.strings}></lr-code-block-core>`}
    ${answer.truncated ? html`<p part="response-note">${context.localize('openapiViewerResponseTruncated')}</p>` : nothing}
    ${answer.file ? html`<button type="button" part="response-save" @click=${() => model.onSave(answer)}>${context.localize('download')}</button>` : nothing}
    ${answer.headers.length ? html`<dl part="response-headers">${answer.headers.map(([name, value]) =>
      html`<div><dt><code>${name}</code></dt><dd><code>${value}</code></dd></div>`)}</dl>` : nothing}
  </div>`;
}

/** Document-order initial text for every `<textarea>` rendered by `renderTryIt()` for SSR emission. */
export function tryItTextareaTexts(
  model: Pick<TryItModel, 'detail' | 'mediaType' | 'maxBodyLength'>,
): readonly string[] {
  const texts: string[] = [];
  for (const parameter of requestParameters(model.detail)) {
    const field = parameterField(parameter);
    if (field.kind === 'json') texts.push(field.initial);
  }
  const content = model.detail.requestBody;
  if (content) {
    const media = chosenMedia(model.detail, model.mediaType);
    const mode = bodyMode(media);
    if (mode === 'fields' && media) {
      for (const field of bodyFields(media, model.maxBodyLength)) {
        if (field.kind === 'json') texts.push(field.initial);
      }
    } else if (mode !== 'file') {
      texts.push(bodyPrefill(media, model.maxBodyLength));
    }
  }
  return texts;
}

/** The request form of an operation and what its last execution returned. */
export function renderTryIt(context: OpenapiViewContext, model: TryItModel) {
  const { outcome, detail } = model;
  const pending = outcome?.pending === true;
  return html`<form @submit=${model.onSubmit}>
    ${requestParameters(detail).map((parameter, index) => html`<label><code>${parameter.location} ${parameter.name}</code>
      ${renderControl(context, 'p' + index, parameterField(parameter), MAX_PARAMETER_LENGTH)}</label>`)}
    ${renderBody(context, model)}
    <button type="submit" ?disabled=${pending}>${context.localize('openapiViewerTryIt')}</button>
    ${pending ? html`<button type="button" data-action="cancel" @click=${model.onCancel}>${context.localize('cancel')}</button>` : nothing}
    ${pending ? context.localize('loading') : outcome?.failed ? context.localize('statusError') : nothing}
    ${outcome?.answer ? renderAnswer(context, model, outcome.answer) : nothing}
  </form>`;
}
