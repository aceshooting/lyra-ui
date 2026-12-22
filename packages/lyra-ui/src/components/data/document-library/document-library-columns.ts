import { html, nothing, type TemplateResult } from 'lit';
import { live } from 'lit/directives/live.js';
import { normalizeLabel } from '../../../internal/accessible-name.js';
import { getDateTimeFormat, getListFormat } from '../../../internal/intl-cache.js';
import { lyraLocaleCatalogVersion } from '../../../internal/localization-runtime.js';
import type { LyraElement } from '../../../internal/lyra-element.js';
import type { TableColumn } from '../table/table.class.js';
import {
  FRESHNESS_TONE,
  type LibraryDocument,
  type LibraryDocumentFreshness,
  type LyraDocumentLibraryEventMap,
} from './document-library-support.js';

export interface DocumentLibraryColumnsHooks {
  readonly locale: () => string;
  readonly messageLocale: () => string;
  readonly localize: LyraElement<LyraDocumentLibraryEventMap>['localize'];
  readonly explicitRefresh: () => number;
  readonly isProviderMode: () => boolean;
  readonly isSourceBlocked: () => boolean;
  readonly isSelectionBlocked: () => boolean;
  readonly documentDate: (document: LibraryDocument) => Date | undefined;
  readonly stopOwnedEvent: (event: Event) => void;
  readonly onToggleSelectAll: (checked: boolean, visible: LibraryDocument[]) => void;
  readonly onToggleSelection: (document: LibraryDocument, checked: boolean) => void;
  readonly onOpenDocument: (document: LibraryDocument) => void;
}

/** Builds memoized `<lr-table>` column definitions and cell templates for `<lr-document-library>`. */
export class DocumentLibraryColumns {
  private columnsMemo?: { inputs: unknown[]; columns: TableColumn<LibraryDocument>[] };
  private currentVisible: LibraryDocument[] = [];
  private currentSelected: ReadonlySet<string> = new Set();

  constructor(
    private readonly host: LyraElement<LyraDocumentLibraryEventMap>,
    private readonly hooks: DocumentLibraryColumnsHooks,
  ) {}

  build(visible: LibraryDocument[], selected: ReadonlySet<string>): TableColumn<LibraryDocument>[] {
    this.currentVisible = visible;
    this.currentSelected = selected;
    const messageLocale = this.hooks.messageLocale();
    const providerMode = this.hooks.isProviderMode();
    const inputs = [
      providerMode ? visible : null,
      providerMode,
      this.hooks.locale(),
      messageLocale,
      this.host.strings,
      lyraLocaleCatalogVersion(messageLocale),
      this.hooks.explicitRefresh(),
      this.hooks.isSelectionBlocked(),
    ];
    if (!this.columnsMemo || inputs.some((input, index) => input !== this.columnsMemo!.inputs[index])) {
      this.columnsMemo = { inputs, columns: this.createColumns(providerMode ? visible : undefined) };
    }
    return this.columnsMemo.columns;
  }

  private freshnessLabel(freshness: LibraryDocumentFreshness): string {
    switch (freshness) {
      case 'fresh':
        return this.hooks.localize('documentLibraryFreshnessFresh');
      case 'aging':
        return this.hooks.localize('documentLibraryFreshnessAging');
      case 'stale':
        return this.hooks.localize('documentLibraryFreshnessStale');
    }
  }

  private renderSelectAllCheckbox(capturedVisible: LibraryDocument[] | undefined): TemplateResult {
    const visible = capturedVisible ?? this.currentVisible;
    const selected = this.currentSelected;
    let allSelected = false;
    let someSelected = false;
    if (visible.length > 0 && selected.size > 0) {
      if (selected.size >= visible.length && visible.every((document) => selected.has(document.id))) {
        allSelected = true;
      } else {
        someSelected = visible.some((document) => selected.has(document.id));
      }
    }
    return html`<lr-checkbox .strings=${this.host.strings}
      .checked=${live(allSelected)}
      .indeterminate=${live(someSelected)}
      aria-label=${this.hooks.localize(
        this.hooks.isProviderMode() ? 'documentLibrarySelectPage' : 'documentLibrarySelectAll',
      )}
      .disabled=${this.hooks.isSelectionBlocked()}
      @lr-checkbox-toggle-request=${this.hooks.stopOwnedEvent}
      @input=${this.hooks.stopOwnedEvent}
      @lr-input=${this.hooks.stopOwnedEvent}
      @change=${this.hooks.stopOwnedEvent}
      @lr-change=${(event: CustomEvent<{ checked?: unknown } | null | undefined>) => {
        event.stopPropagation();
        const checked = event.detail?.checked;
        if (event.target !== event.currentTarget || typeof checked !== 'boolean') return;
        this.hooks.onToggleSelectAll(checked, capturedVisible ?? this.currentVisible);
      }}
    ></lr-checkbox>`;
  }

  private renderRowCheckbox(document: LibraryDocument): TemplateResult {
    return html`<lr-checkbox .strings=${this.host.strings}
      .checked=${live(this.currentSelected.has(document.id))}
      .disabled=${this.hooks.isSelectionBlocked()}
      aria-label=${this.hooks.localize('documentLibrarySelectDocument', undefined, {
        name: normalizeLabel(document.name) ?? document.id,
      })}
      @lr-checkbox-toggle-request=${this.hooks.stopOwnedEvent}
      @input=${this.hooks.stopOwnedEvent}
      @lr-input=${this.hooks.stopOwnedEvent}
      @change=${this.hooks.stopOwnedEvent}
      @lr-change=${(event: CustomEvent<{ checked?: unknown } | null | undefined>) => {
        event.stopPropagation();
        const checked = event.detail?.checked;
        if (event.target !== event.currentTarget || typeof checked !== 'boolean') return;
        this.hooks.onToggleSelection(document, checked);
      }}
    ></lr-checkbox>`;
  }

  private renderNameCell(document: LibraryDocument): TemplateResult {
    return html`<button
      type="button"
      part="document-name"
      @click=${() => this.hooks.onOpenDocument(document)}
      ?disabled=${this.hooks.isSourceBlocked()}
    >${normalizeLabel(document.name) ?? document.id}</button>`;
  }

  private renderTagsCell(document: LibraryDocument): TemplateResult | typeof nothing {
    const tags = document.tags ?? [];
    if (tags.length === 0) return nothing;
    if (this.hooks.isProviderMode()) {
      return html`<span>${getListFormat(this.hooks.locale(), { type: 'unit' }).format(tags)}</span>`;
    }
    return html`<lr-chip-group .strings=${this.host.strings}
      >${tags.map((tag) => html`<lr-chip>${tag}</lr-chip>`)}</lr-chip-group
    >`;
  }

  private renderFreshnessCell(document: LibraryDocument): TemplateResult | typeof nothing {
    if (!document.freshness) return nothing;
    return html`<lr-chip variant=${FRESHNESS_TONE[document.freshness]}
      >${this.freshnessLabel(document.freshness)}</lr-chip
    >`;
  }

  private renderUpdatedCell(document: LibraryDocument): string {
    const date = this.hooks.documentDate(document);
    return date
      ? getDateTimeFormat(this.hooks.locale(), { dateStyle: 'medium' }).format(date)
      : '';
  }

  private createColumns(
    capturedVisible: LibraryDocument[] | undefined,
  ): TableColumn<LibraryDocument>[] {
    return [
      {
        key: 'select',
        label: this.hooks.localize('documentLibrarySelectColumn'),
        headerCell: () => this.renderSelectAllCheckbox(capturedVisible),
        cell: (document) => this.renderRowCheckbox(document),
      },
      {
        key: 'type',
        label: this.hooks.localize('documentLibraryTypeColumn'),
        cell: (document) =>
          html`<lr-file-icon
            .strings=${this.host.strings}
            mime-type=${document.mimeType ?? ''}
            name=${document.name}
            decorative
          ></lr-file-icon>`,
      },
      {
        key: 'name',
        label: this.hooks.localize('documentLibraryNameColumn'),
        sortable: true,
        cell: (document) => this.renderNameCell(document),
      },
      {
        key: 'version',
        label: this.hooks.localize('documentLibraryVersionColumn'),
        sortable: true,
        priority: 'medium',
        cell: (document) => document.version ?? '',
      },
      {
        key: 'owner',
        label: this.hooks.localize('documentLibraryOwnerColumn'),
        sortable: true,
        priority: 'medium',
        cell: (document) => document.owner ?? '',
      },
      {
        key: 'tags',
        label: this.hooks.localize('documentLibraryTagsColumn'),
        priority: 'low',
        cell: (document) => this.renderTagsCell(document),
      },
      {
        key: 'freshness',
        label: this.hooks.localize('documentLibraryFreshnessColumn'),
        sortable: true,
        priority: 'low',
        cell: (document) => this.renderFreshnessCell(document),
      },
      {
        key: 'updatedAt',
        label: this.hooks.localize('documentLibraryUpdatedColumn'),
        sortable: true,
        priority: 'low',
        cell: (document) => this.renderUpdatedCell(document),
      },
    ];
  }
}
