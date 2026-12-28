import { activeFocusFromHost } from '../../../internal/active-element.js';
import { RecordCopyFeedback, reportCopyOutcome } from '../../../internal/record-copy-feedback.js';
import { render } from 'lit';
import { checkIcon, copyIcon, warningIcon } from '../../../internal/icons.js';
import type { ReactiveController, ReactiveControllerHost } from 'lit';
import { AnnouncementSinkController } from '../../../internal/announcer.js';
import {
  MARKDOWN_CODE_HEADER_MAX,
  sanitizeCodeLanguageLabel,
  type MarkdownCodeBlockRecord,
} from './markdown-fence.js';

export { MARKDOWN_CODE_HEADER_MAX, sanitizeCodeLanguageLabel, type MarkdownCodeBlockRecord };
type Status = 'rest' | 'success' | 'error';
type HeaderHost = HTMLElement & ReactiveControllerHost;
interface HeaderOptions {
  nonce?: () => string;
  isEnabled(): boolean;
  contentVersion(): unknown;
  getContentRoot(): ParentNode | null;
  getChangedRoots(): readonly ParentNode[];
  localize(key: string, fallback?: string, values?: Record<string, string>): string;
  /** Formats a 1-based block ordinal for the effective locale. */
  formatIndex(index: number): string;
  buildHeader(frame: HTMLElement, language: string): HTMLButtonElement;
  emit: Parameters<typeof reportCopyOutcome>[0]['emit'];
  getLocale?: () => string;
  getStrings?: () => unknown;
  getLocalizationGeneration?: () => number;
}

function partNode<K extends keyof HTMLElementTagNameMap>(
  document: Document, name: K,
  part: 'code-block-header' | 'code-block-language' | 'code-block-copy',
): HTMLElementTagNameMap[K] {
  const element = document.createElement(name);
  element.setAttribute('part', part);
  element.setAttribute('data-lr-code-chrome', '');
  return element;
}

/** What a copy of the block takes. */
const copyText = (record: MarkdownCodeBlockRecord | undefined): string | undefined => record?.original?.() ?? record?.source;

const sameCode = (a: MarkdownCodeBlockRecord | undefined, b: MarkdownCodeBlockRecord | undefined): boolean =>
  a?.language === b?.language && copyText(a) === copyText(b);

const glyphs = new WeakMap<Document, Map<Status, SVGSVGElement>>();

function glyph(button: HTMLButtonElement, status: Status): void {
  const document = button.ownerDocument;
  let cache = glyphs.get(document);
  if (!cache) glyphs.set(document, cache = new Map());
  let icon = cache.get(status);
  if (!icon) {
    const container = document.createElement('div');
    render(status === 'error' ? warningIcon() : status === 'success' ? checkIcon() : copyIcon(), container);
    icon = container.querySelector('svg')!;
    // Keep template markers and surrounding whitespace out of the document text index.
    icon.replaceChildren(...icon.children);
    cache.set(status, icon);
  }
  button.replaceChildren(icon.cloneNode(true));
}

/** Builds only elements and attributes: header decoration never enters the document text corpus. */
export function renderMarkdownCodeHeader(frame: HTMLElement, language: string): HTMLButtonElement {
  const document = frame.ownerDocument;
  const header = partNode(document, 'div', 'code-block-header');
  if (language) {
    const label = partNode(document, 'span', 'code-block-language');
    label.setAttribute('data-language', language);
    label.setAttribute('aria-hidden', 'true');
    header.append(label);
  }
  const button = partNode(document, 'button', 'code-block-copy');
  button.type = 'button';
  glyph(button, 'rest');
  header.append(button);
  if (frame.firstChild !== header) frame.insertBefore(header, frame.firstChild);
  return button;
}

/** Instance-owned copy controls with generation-safe clipboard writes and owner-window timers. */
export class MarkdownCodeHeaderController implements ReactiveController {
  private nonceValue?: string;
  private records: MarkdownCodeBlockRecord[] = [];
  private readonly feedback = new Map<number, RecordCopyFeedback>();
  private readonly buttons = new WeakMap<Element, number>();
  private readonly frames = new WeakMap<Element, HTMLButtonElement>();
  private readonly painted = new WeakMap<Element, Status>();
  private liveButtons = new Map<number, HTMLButtonElement>();
  private liveFrames = new Map<number, HTMLElement>();
  private readonly dirtyButtons = new Set<number>();
  private allMetadataDirty = true;
  private lastMultiple?: boolean;
  private lastLocale?: string;
  private lastStrings?: unknown;
  private lastLocalizationGeneration?: number;
  private contentVersion: unknown;
  private contentRoot: ParentNode | null = null;
  /** `record` only where no other block had the same code, so that it tells where the block went. */
  private remembered?: { button: Element; index: number; record?: MarkdownCodeBlockRecord | undefined };
  private readonly sink: AnnouncementSinkController;

  constructor(private readonly host: HeaderHost, private readonly options: HeaderOptions) {
    this.sink = new AnnouncementSinkController(host, { register: false });
    host.addController(this);
  }

  get nonce(): string {
    if (this.options.nonce) return this.options.nonce();
    if (!this.nonceValue) {
      const values = new Uint32Array(4);
      if (typeof globalThis.crypto?.getRandomValues === 'function') globalThis.crypto.getRandomValues(values);
      else for (let i = 0; i < values.length; i++) values[i] = Math.floor(Math.random() * 0x100000000);
      this.nonceValue = Array.from(values, (value) => value.toString(16).padStart(8, '0')).join('');
    }
    return this.nonceValue;
  }

  setBlocks(next: readonly MarkdownCodeBlockRecord[], start = 0): void {
    this.rememberFocus();
    const previousMultiple = this.records.length > 1;
    const nextMultiple = next.length > 1;
    if (previousMultiple !== nextMultiple) this.allMetadataDirty = true;
    for (let i = start; i < Math.max(this.records.length, next.length); i++) {
      this.replace(i, next[i]);
    }
    for (let index = start; index < next.length; index++) this.records[index] = { ...next[index]! };
    this.records.length = next.length;
  }

  /** Records of the code blocks that are still arriving, behind the settled ones. A copy takes what is there. */
  setProvisional(settled: number, records: readonly MarkdownCodeBlockRecord[]): void {
    this.rememberFocus();
    const previousMultiple = this.records.length > 1;
    const nextLength = settled + records.length;
    const nextMultiple = nextLength > 1;
    if (previousMultiple !== nextMultiple) this.allMetadataDirty = true;
    const end = Math.max(this.records.length, nextLength);
    for (let i = settled; i < end; i++) {
      this.replace(i, i < nextLength ? records[i - settled] : undefined);
    }
    this.records.length = settled;
    for (const record of records) this.records.push({ ...record });
  }

  /** Prepares for another record at this index. Copied feedback stays only while a copy would give the same text. */
  private replace(index: number, current: MarkdownCodeBlockRecord | undefined): void {
    const previous = this.records[index];
    const relabelled = previous?.language !== current?.language;
    if (relabelled || (this.feedback.has(index) && copyText(previous) !== copyText(current))) this.resetIndex(index);
    if (relabelled) this.dirtyButtons.add(index);
  }

  /** Remembers the focused button with the block it was shown for, before other records take over. */
  private rememberFocus(): void {
    const active = activeFocusFromHost(this.host);
    if (active && active === this.remembered?.button) return;
    const index = active ? this.buttons.get(active) : undefined;
    this.remembered = undefined;
    if (!active || index === undefined) return;
    const record = this.records[index];
    const alone = this.records.filter((other) => sameCode(other, record)).length === 1;
    this.remembered = { button: active, index, record: alone ? record : undefined };
  }

  /** Where the block of the remembered button is now. An edited block keeps its place. */
  private blockIndex({ index, record }: { index: number; record?: MarkdownCodeBlockRecord | undefined }): number {
    if (!record || sameCode(this.records[index], record)) return index;
    const moved = this.records.findIndex((other) => sameCode(other, record));
    return moved < 0 ? index : moved;
  }

  private resetIndex(index: number): void {
    const feedback = this.feedback.get(index);
    if (!feedback) return;
    this.feedback.delete(index);
    feedback.reset();
    this.host.removeController(feedback);
    this.dirtyButtons.add(index);
  }

  private release(): void {
    for (const index of this.feedback.keys()) this.resetIndex(index);
    this.sink.disconnect();
    this.remembered = undefined;
    this.contentRoot = null;
    this.dirtyButtons.clear();
    this.allMetadataDirty = true;
    this.lastMultiple = undefined;
    this.lastLocale = undefined;
    this.lastStrings = undefined;
    this.lastLocalizationGeneration = undefined;
  }

  hostConnected(): void {
    if (this.options.isEnabled()) this.sink.current('polite');
  }
  hostDisconnected(): void { this.release(); }
  hostAdopted(): void { this.release(); }

  hostUpdate(): void {
    this.rememberFocus();
  }

  private syncButtonMetadata(index: number, button: HTMLButtonElement): void {
    const record = this.records[index];
    const frame = this.liveFrames.get(index);
    if (!record || !frame) return;
    const { localize } = this.options;
    // Several blocks each carry their ordinal so their regions and copy buttons stay distinct.
    const ordinal = this.records.length > 1 ? this.options.formatIndex(index + 1) : undefined;
    const group = ordinal === undefined
      ? record.language ? localize('codeRegionWithLanguage', undefined, { language: record.language }) : localize('codeRegion')
      : record.language
        ? localize('codeRegionWithLanguageIndexed', undefined, { language: record.language, index: ordinal })
        : localize('codeRegionIndexed', undefined, { index: ordinal });
    if (frame.getAttribute('aria-label') !== group) frame.setAttribute('aria-label', group);
    const status = this.feedback.get(index)?.status ?? 'rest';
    const label = status === 'success' ? localize('copiedToClipboard') : status === 'error' ? localize('copyFailed')
      : ordinal === undefined ? localize('copyCode') : localize('copyCodeIndexed', undefined, { index: ordinal });
    for (const name of ['aria-label', 'title']) if (button.getAttribute(name) !== label) button.setAttribute(name, label);
    const part = status === 'success' ? 'code-block-copy code-block-copy-success'
      : status === 'error' ? 'code-block-copy code-block-copy-error' : 'code-block-copy';
    if (button.getAttribute('part') !== part) button.setAttribute('part', part);
    if (this.painted.get(button) !== status) { glyph(button, status); this.painted.set(button, status); }
  }

  hostUpdated(): void {
    if (!this.options.isEnabled()) { this.sink.disconnect(); this.contentRoot = null; return; }
    if (!this.host.isConnected) return;
    this.hostConnected();
    const root = this.options.getContentRoot();
    if (!root) return;
    const version = this.options.contentVersion();
    if (root !== this.contentRoot || version !== this.contentVersion) {
      const roots = root === this.contentRoot ? this.options.getChangedRoots() : [root];
      this.contentRoot = root;
      this.contentVersion = version;
      if (roots.includes(root)) {
        this.liveButtons.clear();
        this.liveFrames.clear();
        this.allMetadataDirty = true;
      } else {
        for (const [index, frame] of this.liveFrames) {
          if (!frame.isConnected) {
            this.liveFrames.delete(index);
            this.liveButtons.delete(index);
          }
        }
      }
      const nonce = this.nonce;
      const selector = `[data-lr-code-frame^="${nonce}:"]`;
      const frames = roots.flatMap(candidate => [
        ...(candidate.nodeType === 1 && (candidate as Element).matches(selector) ? [candidate as HTMLElement] : []),
        ...candidate.querySelectorAll<HTMLElement>(selector),
      ]);
      let visited = 0;
      for (const frame of frames) {
        if (visited++ >= this.records.length) break;
        const index = Number(frame.getAttribute('data-lr-code-frame')?.slice(nonce.length + 1));
        const record = this.records[index];
        if (!record || frame.getAttribute('data-lr-code-frame') !== `${nonce}:${index}`) continue;
        let button = this.frames.get(frame);
        if (!button) {
          frame.setAttribute('role', 'group');
          frame.setAttribute('data-lr-code-chrome', '');
          button = this.options.buildHeader(frame, record.language);
          this.frames.set(frame, button);
          this.buttons.set(button, index);
          this.dirtyButtons.add(index);
        } else if (this.liveButtons.get(index) !== button || this.liveFrames.get(index) !== frame) {
          this.dirtyButtons.add(index);
        }
        this.liveButtons.set(index, button);
        this.liveFrames.set(index, frame);
      }
    }
    let feedbackChanged = false;
    for (const [index, fb] of this.feedback) {
      const button = this.liveButtons.get(index);
      if (button && this.painted.get(button) !== fb.status) {
        this.dirtyButtons.add(index);
        feedbackChanged = true;
      }
    }
    const multiple = this.records.length > 1;
    const locale = this.options.getLocale?.();
    const strings = this.options.getStrings?.();
    const localizationGeneration = this.options.getLocalizationGeneration?.();
    if (
      this.lastMultiple !== multiple ||
      this.lastLocale !== locale ||
      this.lastStrings !== strings ||
      (!feedbackChanged && this.lastLocalizationGeneration !== localizationGeneration)
    ) {
      this.allMetadataDirty = true;
    }
    this.lastMultiple = multiple;
    this.lastLocale = locale;
    this.lastStrings = strings;
    this.lastLocalizationGeneration = localizationGeneration;

    if (this.allMetadataDirty) {
      for (const [index, button] of this.liveButtons) this.syncButtonMetadata(index, button);
      this.allMetadataDirty = false;
      this.dirtyButtons.clear();
    } else if (this.dirtyButtons.size > 0) {
      for (const index of this.dirtyButtons) {
        const button = this.liveButtons.get(index);
        if (button) this.syncButtonMetadata(index, button);
      }
      this.dirtyButtons.clear();
    }
    const remembered = this.remembered;
    this.remembered = undefined;
    if (remembered && !remembered.button.isConnected) {
      const document = this.host.ownerDocument;
      const active = activeFocusFromHost(this.host);
      if (!active || active === document.body || active === document.documentElement) {
        this.liveButtons.get(this.blockIndex(remembered))?.focus({ preventScroll: true });
      }
    }
  }

  handleClick(event: MouseEvent): boolean {
    for (const target of event.composedPath()) {
      const index = this.buttons.get(target as Element);
      if (index === undefined) continue;
      void this.copy(index);
      return true;
    }
    return false;
  }

  private copy(index: number): Promise<void> | undefined {
    const record = this.records[index];
    if (!record || !this.host.isConnected || !this.options.isEnabled()) return;
    this.resetIndex(index);
    const feedback = new RecordCopyFeedback(this.host, () => record.source, outcome => {
      reportCopyOutcome({
        emit: this.options.emit,
        announce: ok => this.sink.announcePolite(ok ? this.options.localize('copiedToClipboard') : this.options.localize('copyFailed')),
      }, outcome, () => this.feedback.get(index) === feedback && this.options.isEnabled());
    });
    this.feedback.set(index, feedback);
    this.dirtyButtons.add(index);
    return feedback.write(copyText(record)!);
  }
}
