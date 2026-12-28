import { html, nothing, type ReactiveController, type TemplateResult } from 'lit';
import { repeat } from 'lit/directives/repeat.js';
import { styleMap } from '../../../internal/style-map.js';
import { readOwnArrayLength, readOwnDataValue } from '../../../internal/data-descriptors.js';
import { getNumberFormat } from '../../../internal/intl-cache.js';
import { isRuntimeArray } from '../../../internal/object-guards.js';
import { externalDocumentHref, type LyraViewerLinks } from '../../../internal/viewer-links.js';
import {
  PDF_ANNOTATION_LIMITS,
  pdfRectToViewportBox,
  pdfPageGeometry,
  type PdfPageGeometry,
  snapshotPdfFormValues,
  snapshotPdfRect,
  type LyraPdfFormValue,
  type LyraPdfFormValues,
  type LyraPdfRect,
} from './pdf-annotation-model.js';
import type { PdfFormField, PdfFormFieldRead } from './pdf-annotation-runtime.js';
import type { PdfDocumentApi, PdfPageApi, PdfViewportApi } from './pdf-loader.js';
import type { PdfLoadState } from './pdf-page-renderer.js';

export interface LyraPdfFormFieldChangeDetail {
  /** The PDF field name (untrusted document text). */
  readonly name: string;
  readonly value: LyraPdfFormValue;
  /** Every assigned or edited value after this change. */
  readonly values: LyraPdfFormValues;
}

export interface PdfExternalLink {
  readonly key: string;
  readonly href: string;
  readonly label: string;
  readonly rect: LyraPdfRect;
}

const LINK_ANNOTATION_TYPE = 2;
const MAX_PDF_LINKS = 500;
const MAX_LINK_LABEL_LENGTH = 1024;

function readLinkLabel(item: object, fallbackHref: string): string {
  const title = readOwnDataValue(item, 'title');
  if (typeof title === 'string' && title.trim()) return title.trim().slice(0, MAX_LINK_LABEL_LENGTH);
  const contents = readOwnDataValue(item, 'contents');
  if (typeof contents === 'string' && contents.trim()) return contents.trim().slice(0, MAX_LINK_LABEL_LENGTH);
  const contentsObj = readOwnDataValue(item, 'contentsObj');
  if (contentsObj !== null && typeof contentsObj === 'object') {
    const str = readOwnDataValue(contentsObj, 'str');
    if (typeof str === 'string' && str.trim()) return str.trim().slice(0, MAX_LINK_LABEL_LENGTH);
  }
  return fallbackHref;
}

/** Extracts external HTTP(S) Link annotations from pdf.js `getAnnotations()` data using own data descriptors only. */
function readPdfExternalLinks(raw: unknown, page: number): readonly PdfExternalLink[] {
  if (!isRuntimeArray(raw)) return Object.freeze([]);
  const length = Math.min(readOwnArrayLength(raw) ?? 0, MAX_PDF_LINKS * 8);
  const links: PdfExternalLink[] = [];
  for (let index = 0; index < length && links.length < MAX_PDF_LINKS; index++) {
    const item = readOwnDataValue(raw, index);
    if (item === null || typeof item !== 'object') continue;
    const subtype = readOwnDataValue(item, 'subtype');
    const annotationType = readOwnDataValue(item, 'annotationType');
    if (subtype !== 'Link' && annotationType !== LINK_ANNOTATION_TYPE) continue;
    const rawUrl = readOwnDataValue(item, 'url') ?? readOwnDataValue(item, 'unsafeUrl');
    if (typeof rawUrl !== 'string') continue;
    const href = externalDocumentHref(rawUrl);
    if (!href) continue;
    const rect = snapshotPdfRect(readOwnDataValue(item, 'rect'));
    if (!rect || rect[2] <= rect[0] || rect[3] <= rect[1]) continue;
    links.push(Object.freeze({
      key: `p${page}-l${index}`,
      href,
      label: readLinkLabel(item, href),
      rect,
    }));
  }
  return Object.freeze(links);
}

type PdfAnnotationRuntime = typeof import('./pdf-annotation-runtime.js');

export interface PdfFormsHost extends HTMLElement {
  readonly forms: boolean;
  readonly links: LyraViewerLinks;
  requestUpdate(name?: PropertyKey, oldValue?: unknown): void;
  addController(controller: ReactiveController): void;
}

export interface PdfFormsHooks {
  readonly locale: () => string;
  readonly localize: (key: string, fallback?: string, values?: Record<string, string | number>) => string;
  readonly currentDocument: () => Extract<PdfLoadState, { kind: 'ready' }> | undefined;
  readonly annotationRuntime: () => PdfAnnotationRuntime | undefined;
  readonly refreshPageRows: () => void;
  readonly rerenderPage: (pageNumber: number) => void;
  readonly announcePolite: (message: string) => void;
  readonly openSignatureDialog: (page: number, rect: LyraPdfRect, field: string | undefined, opener: HTMLElement) => void;
  readonly emitFormField: (committed: boolean, detail: LyraPdfFormFieldChangeDetail) => void;
  readonly emitLinkActivate: (href: string) => boolean;
}

/** Coordinates per-page geometry, shared `page.getAnnotations()` reads, AcroForm controls, and PDF link overlays. */
export class PdfFormsController implements ReactiveController {
  #_formValues: LyraPdfFormValues = snapshotPdfFormValues(null);
  #formValuesSource: unknown = this.#_formValues;
  readonly #pageGeometries = new Map<number, PdfPageGeometry>();
  readonly #mountedPages = new Map<number, { page: PdfPageApi; doc: PdfDocumentApi }>();
  readonly #pageAnnotations = new Map<number, Promise<unknown>>();
  readonly #pageFormFields = new Map<number, PdfFormFieldRead | 'failed'>();
  readonly #pageLinks = new Map<number, readonly PdfExternalLink[] | null>();
  readonly #radioGroups = new Map<string, string>();
  #radioGroupDocument = 0;
  #activatingLink = false;

  constructor(
    private readonly host: PdfFormsHost,
    private readonly hooks: PdfFormsHooks,
  ) {
    host.addController(this);
  }

  hostConnected(): void {}

  syncInitialState(initial: {
    readonly formValues: LyraPdfFormValues;
    readonly source: unknown;
    readonly pageGeometries: ReadonlyMap<number, PdfPageGeometry>;
    readonly mountedPages: ReadonlyMap<number, { page: PdfPageApi; doc: PdfDocumentApi }>;
  }): void {
    this.#_formValues = initial.formValues;
    this.#formValuesSource = initial.source;
    for (const [pageNumber, geometry] of initial.pageGeometries) {
      this.#pageGeometries.set(pageNumber, geometry);
    }
    for (const [pageNumber, entry] of initial.mountedPages) {
      this.#mountedPages.set(pageNumber, entry);
      if (this.host.forms && this.hooks.annotationRuntime()) {
        void this.#loadPageFormFields(pageNumber, entry.page, entry.doc);
      }
      if (this.host.links !== 'off' && !this.#pageLinks.has(pageNumber) && typeof entry.page.getAnnotations === 'function') {
        void this.#loadPageLinks(pageNumber, entry.page, entry.doc);
      }
    }
  }

  get formValues(): LyraPdfFormValues {
    return this.#_formValues;
  }

  set formValues(value: LyraPdfFormValues) {
    if (value === this.#_formValues || value === this.#formValuesSource) return;
    const previous = this.#_formValues;
    this.#formValuesSource = value;
    this.#_formValues = snapshotPdfFormValues(value);
    this.host.requestUpdate('formValues', previous);
  }

  get pageGeometries(): ReadonlyMap<number, PdfPageGeometry> {
    return this.#pageGeometries;
  }

  hasNativeFields(pageNumber: number): boolean {
    return this.host.forms && !!this.hooks.annotationRuntime() && this.#pageFormFields.get(pageNumber) !== 'failed';
  }

  releasePage(pageNumber: number): void {
    this.#pageGeometries.delete(pageNumber);
    this.#mountedPages.delete(pageNumber);
    this.#pageAnnotations.delete(pageNumber);
    this.#pageFormFields.delete(pageNumber);
    this.#pageLinks.delete(pageNumber);
  }

  reset(): void {
    this.#pageGeometries.clear();
    this.#mountedPages.clear();
    this.#pageAnnotations.clear();
    this.#pageFormFields.clear();
    this.#pageLinks.clear();
    this.#radioGroups.clear();
    this.#radioGroupDocument++;
  }

  prepareAnnotations(pageNumber: number, page: PdfPageApi, doc: PdfDocumentApi, viewport: PdfViewportApi): void {
    this.#mountedPages.set(pageNumber, { page, doc });
    const geometry = pdfPageGeometry(viewport, this.#pageGeometries.get(pageNumber));
    if (geometry !== this.#pageGeometries.get(pageNumber)) {
      this.#pageGeometries.set(pageNumber, geometry);
      if (this.hooks.annotationRuntime() || (this.#pageLinks.get(pageNumber)?.length ?? 0) > 0) {
        this.hooks.refreshPageRows();
      }
    }
    if (this.host.forms && this.hooks.annotationRuntime()) {
      void this.#loadPageFormFields(pageNumber, page, doc);
    }
    if (this.host.links !== 'off' && !this.#pageLinks.has(pageNumber) && typeof page.getAnnotations === 'function') {
      void this.#loadPageLinks(pageNumber, page, doc);
    }
  }

  /** Retry on an explicit opt-in, never on the canvas repaint that shows the fallback. */
  clearFailedFields(): void {
    for (const [pageNumber, read] of this.#pageFormFields) {
      if (read === 'failed') this.#pageFormFields.delete(pageNumber);
    }
  }

  ensureMountedLinks(): void {
    if (this.host.links === 'off') return;
    for (const [pageNumber, entry] of this.#mountedPages) {
      if (this.#pageLinks.get(pageNumber) === null) this.#pageLinks.delete(pageNumber);
      if (!this.#pageLinks.has(pageNumber) && typeof entry.page.getAnnotations === 'function') {
        void this.#loadPageLinks(pageNumber, entry.page, entry.doc);
      }
    }
  }

  #readRawAnnotations(pageNumber: number, page: PdfPageApi): Promise<unknown> {
    let pending = this.#pageAnnotations.get(pageNumber);
    if (!pending) {
      pending = typeof page.getAnnotations === 'function'
        ? Promise.resolve(page.getAnnotations({ intent: 'display' }))
        : Promise.reject(new Error('Page has no getAnnotations capability.'));
      const read = pending;
      this.#pageAnnotations.set(pageNumber, read);
      // Its readers report a failure; it is only forgotten here, so the next read asks the page again.
      read.catch(() => {
        if (this.#pageAnnotations.get(pageNumber) === read) this.#pageAnnotations.delete(pageNumber);
      });
    }
    return pending;
  }

  async #loadPageLinks(pageNumber: number, page: PdfPageApi, doc: PdfDocumentApi): Promise<void> {
    if (this.#pageLinks.has(pageNumber)) return;
    const pending: readonly PdfExternalLink[] = Object.freeze([]);
    this.#pageLinks.set(pageNumber, pending);
    let links: readonly PdfExternalLink[] | null;
    try {
      links = readPdfExternalLinks(await this.#readRawAnnotations(pageNumber, page), pageNumber);
    } catch {
      links = null;
    }
    if (this.hooks.currentDocument()?.doc !== doc || this.#pageLinks.get(pageNumber) !== pending) return;
    this.#pageLinks.set(pageNumber, links);
    if (links?.length) this.hooks.refreshPageRows();
  }

  async #loadPageFormFields(pageNumber: number, page: PdfPageApi, doc: PdfDocumentApi): Promise<void> {
    const runtime = this.hooks.annotationRuntime();
    if (!runtime || this.#pageFormFields.has(pageNumber)) return;
    const pending: PdfFormFieldRead = { fields: Object.freeze([]), omitted: 0 };
    this.#pageFormFields.set(pageNumber, pending);
    let read: PdfFormFieldRead | 'failed';
    try {
      read = typeof page.getAnnotations === 'function'
        ? runtime.readPdfFormFields(await this.#readRawAnnotations(pageNumber, page), pageNumber)
        : 'failed';
    } catch {
      read = 'failed';
    }
    if (this.hooks.currentDocument()?.doc !== doc || this.#pageFormFields.get(pageNumber) !== pending) return;
    this.#pageFormFields.set(pageNumber, read);
    if (read === 'failed') {
      if (this.host.forms && this.host.isConnected) {
        this.hooks.announcePolite(this.hooks.localize('pdfViewerAnnotationsUnavailable'));
        this.hooks.rerenderPage(pageNumber);
      }
    }
    if (read === 'failed' || read.fields.length || read.omitted) this.hooks.refreshPageRows();
  }

  #radioGroup = (name: string): string => {
    let group = this.#radioGroups.get(name);
    if (!group) {
      group = `pdf-radio-${this.#radioGroupDocument}-${this.#radioGroups.size}`;
      this.#radioGroups.set(name, group);
    }
    return group;
  };

  #onFormValue = (field: PdfFormField, value: LyraPdfFormValue, committed: boolean): void => {
    const name = field.name || field.key;
    const values = Object.assign(Object.create(null) as Record<string, LyraPdfFormValue>, this.#_formValues);
    values[name] = typeof value === 'string' ? value.slice(0, PDF_ANNOTATION_LIMITS.fieldText) : value;
    const previous = this.#_formValues;
    this.#_formValues = Object.freeze(values);
    this.#formValuesSource = this.#_formValues;
    this.host.requestUpdate('formValues', previous);
    const detail = Object.freeze({ name, value: values[name], values: this.#_formValues });
    this.hooks.emitFormField(committed, detail);
    if (field.type === 'radio' || field.type === 'checkbox') this.hooks.refreshPageRows();
  };

  #activateLink(href: string, event: MouseEvent): void {
    const expectedButton = event.type === 'auxclick' ? 1 : 0;
    if (event.button !== expectedButton) return;
    event.preventDefault();
    event.stopPropagation();
    const mode = this.host.links;
    if (this.#activatingLink || (mode !== 'event' && mode !== 'native')) return;
    const doc = this.hooks.currentDocument();
    const ownerDoc = this.host.ownerDocument;
    if (!doc) return;
    this.#activatingLink = true;
    try {
      const uncanceled = this.hooks.emitLinkActivate(href);
      if (
        uncanceled
        && mode === 'native'
        && this.host.links === mode
        && this.host.isConnected
        && this.hooks.currentDocument() === doc
        && this.host.ownerDocument === ownerDoc
      ) {
        ownerDoc.defaultView?.open(href, '_blank', 'noopener,noreferrer');
      }
    } finally {
      this.#activatingLink = false;
    }
  }

  renderFormLayer(pageNumber: number): TemplateResult | typeof nothing {
    const runtime = this.hooks.annotationRuntime();
    const geometry = this.#pageGeometries.get(pageNumber);
    if (!runtime || !geometry || !this.host.forms) return nothing;
    const formRead = this.#pageFormFields.get(pageNumber);
    if (!formRead) return nothing;
    if (formRead === 'failed') {
      return html`<p part="form-limit">${this.hooks.localize('pdfViewerAnnotationsUnavailable')}</p>`;
    }
    const numberFormat = getNumberFormat(this.hooks.locale());
    const page = numberFormat.format(pageNumber);
    return runtime.renderFormLayer({
      page: pageNumber,
      geometry,
      fields: formRead.fields,
      omittedNotice: formRead.omitted ? this.hooks.localize('pdfViewerFormFieldLimit', undefined, {
        count: numberFormat.format(PDF_ANNOTATION_LIMITS.formFields),
        page,
      }) : null,
      groupLabel: this.hooks.localize('pdfViewerFormFieldsOnPage', undefined, { page }),
      values: this.#_formValues,
      fieldLabel: (field, ordinal) => field.label || this.hooks.localize('pdfViewerFormFieldUnnamed', undefined, {
        index: numberFormat.format(ordinal),
      }),
      signLabel: (label) => this.hooks.localize('pdfViewerSignField', undefined, { field: label }),
      radioGroup: this.#radioGroup,
      onValue: (field, value, committed) => {
        if (this.host.forms && this.hooks.currentDocument() && this.#pageFormFields.get(pageNumber) === formRead) {
          this.#onFormValue(field, value, committed);
        }
      },
      onSign: (field, event) => this.hooks.openSignatureDialog(
        pageNumber,
        field.rect,
        field.name || undefined,
        event.currentTarget as HTMLElement,
      ),
    });
  }

  renderLinkLayer(pageNumber: number): TemplateResult | typeof nothing {
    if (this.host.links === 'off') return nothing;
    const geometry = this.#pageGeometries.get(pageNumber);
    const links = this.#pageLinks.get(pageNumber);
    if (!geometry || !links?.length) return nothing;
    const layerStyle = { width: `${geometry.width}px`, height: `${geometry.height}px` };
    return html`<div part="link-layer" style=${styleMap(layerStyle)}>${repeat(
      links,
      (link) => link.key,
      (link) => {
        const box = pdfRectToViewportBox(geometry.transform, link.rect);
        const boxStyles = {
          left: `${box.x}px`,
          top: `${box.y}px`,
          width: `${box.width}px`,
          height: `${box.height}px`,
        };
        // hit-area-exempt: PDF Link annotation target sized to the document's exact link rect in page coordinates.
        return html`<button
          type="button"
          part="pdf-link"
          style=${styleMap(boxStyles)}
          aria-label=${link.label}
          data-href=${link.href}
          @click=${(event: MouseEvent) => this.#activateLink(link.href, event)}
          @auxclick=${(event: MouseEvent) => this.#activateLink(link.href, event)}
        ></button>`;
      },
    )}</div>`;
  }
}
