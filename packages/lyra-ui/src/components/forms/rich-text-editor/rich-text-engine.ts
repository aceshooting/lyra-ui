import type { MarkType, Node as PMNode, NodeType, ResolvedPos, Schema, Slice } from 'prosemirror-model';
import type { Command, EditorState, Plugin, Transaction } from 'prosemirror-state';
import type { EditorView } from 'prosemirror-view';
import { isElementNode } from '../../../internal/dom-guards.js';
import type { HtmlSanitizer } from '../../../internal/optional-peer-capabilities.js';
import type { ProseMirrorKit } from './prosemirror-loader.js';
import {
  richTextFragmentHtml,
  richTextLinkSchemes,
  type RichTextImagePolicy,
} from './rich-text-sanitize.js';
import { safeLinkHrefWithin } from '../../../internal/safe-url.js';
import {
  createCheckedTaskInputRules,
  createSplitTaskItemCommand,
  createTableCellNavigationCommand,
  createTableCommand,
  createTaskItemNodeView,
  createTaskListCommand,
  handleTaskCheckboxMouseDown,
  isInTable,
  isInTaskList,
  sanitizeRichTextHtmlExtended,
  toggleCurrentTaskItem,
  type RichTextAction,
  type RichTextFormatOptions,
} from './rich-text-extensions.js';
import {
  createRichTextSchema,
  nearestHeadingLevel,
  parseHeadingLevels,
  parseOrderedListStart,
  serializeRichTextDoc,
} from './rich-text-schema.js';

export type { RichTextFormatOptions };

/** Where content entering the editor came from. */
export type RichTextIngressSource = 'paste' | 'drop' | 'value' | 'insert';

/** Settings the engine reads live from its host. */
export interface RichTextEngineSettings {
  images(): RichTextImagePolicy;
  headingLevels(): string;
  linkSchemes(): string | null;
  linkTarget(): string;
  linkRel(): string;
  inputRules(): boolean;
  editable(): boolean;
  disabled?(): boolean;
  taskList?(): boolean;
  table?(): boolean;
  /** Attributes of the editable element (role, name, state). */
  attributes(): Record<string, string>;
}

/** Notifications from the engine to its host. */
export interface RichTextEngineCallbacks {
  /** A transaction changed the document; `api` marks a host-initiated edit. */
  documentChanged(origin: 'user' | 'api'): void;
  selectionChanged(): void;
  filtered(source: RichTextIngressSource, removed: number): void;
  /** A keydown the host may claim (formatting chords, `Alt+F10`); `true` consumes it. */
  keydown(event: KeyboardEvent): boolean;
  /** A paste is about to be ingested; `true` means the host took it over. */
  paste(event: ClipboardEvent): boolean;
}

/** The engine surface the element drives; it owns one `EditorView`. */
export interface RichTextEngine {
  readonly dom: HTMLElement;
  /** Canonical HTML and removed count from parsing the initial content once at mount. */
  readonly initial: { readonly html: string; readonly removed: number };
  /** Replaces the document silently (clears history; fires nothing) and returns its canonical HTML. */
  setContent(html: string, options?: { readonly onlyIfChanged?: boolean }): { html: string; removed: number; changed: boolean };
  getHtml(): string;
  isEmpty(): boolean;
  /** Short-circuiting check for non-whitespace text or an image (O(1) on populated documents). */
  hasContent(): boolean;
  getText(): string;
  hasImage(): boolean;
  apply(action: RichTextAction, options?: RichTextFormatOptions): boolean;
  isActive(action: RichTextAction): boolean;
  canApply(action: RichTextAction, options?: RichTextFormatOptions): boolean;
  /** The href of the link at the selection, if any. */
  linkHref(): string | null;
  removeLink(): boolean;
  insert(content: string, as: 'text' | 'html'): boolean;
  selectAll(): void;
  selectedText(): string;
  isSelectionEmpty(): boolean;
  selectionRange(): readonly [number, number];
  selectionRect(): DOMRect | null;
  textBeforeCaret(max: number): string;
  caretRect(): DOMRect | null;
  textAfterCaret(max: number): string;
  replaceBeforeCaret(length: number, text: string, lengthAfter?: number): boolean;
  /** Diff-syncs editable-element attributes without triggering a ProseMirror view prop refresh. */
  syncAttributes(): void;
  /** Re-reads settings that shape the view (editable, attributes, input rules). */
  refresh(): void;
  focus(): void;
  destroy(): void;
}

const API_META = 'lr-rich-text-api';
/** How many items sanitizing removed from the HTML a host-initiated insert carries. */
const INSERT_REMOVED_META = 'lr-rich-text-insert-removed';

/** Mounts a ProseMirror editor into `mount`; the view finds the enclosing shadow root itself. */
export function createRichTextEngine(
  kit: ProseMirrorKit,
  purify: HtmlSanitizer,
  mount: HTMLElement,
  initialHtml: string,
  settings: RichTextEngineSettings,
  callbacks: RichTextEngineCallbacks,
  isMac: boolean,
): RichTextEngine {
  const document = mount.ownerDocument;
  const taskListEnabled = (): boolean => Boolean(settings.taskList?.());
  const tableEnabled = (): boolean => Boolean(settings.table?.());
  const schemaSettings = {
    headingLevels: () => parseHeadingLevels(settings.headingLevels()),
    images: settings.images,
    linkSchemes: settings.linkSchemes,
    linkTarget: settings.linkTarget,
    linkRel: settings.linkRel,
    taskList: taskListEnabled,
    table: tableEnabled,
  };
  const schema: Schema = createRichTextSchema(kit, schemaSettings);
  const parser = kit.model.DOMParser.fromSchema(schema);
  const nodes = schema.nodes as Record<string, NodeType>;
  const marks = schema.marks as Record<string, MarkType>;
  const allMarks = Object.values(marks);
  const { toggleMark, setBlockType, wrapIn, lift, chainCommands, exitCode, baseKeymap } = kit.commands;
  const { wrapInList, splitListItem, sinkListItem, liftListItem } = kit.schemaList;
  const { undo, redo, undoDepth, redoDepth } = kit.history;

  let htmlBlockCache = new WeakMap<PMNode, string>();
  let htmlBlockCacheLinkPolicy = '';
  let cachedHtmlDoc: PMNode | null = null;
  let cachedHtmlLinkPolicy = '';
  let appliedParsePolicy: string | null = null;
  let cachedHtml = '';

  const blockTextCache = new WeakMap<PMNode, { readonly text: string; readonly contributes: boolean }>();
  let cachedTextDoc: PMNode | null = null;
  let cachedText = '';

  let cachedImageDoc: PMNode | null = null;
  let cachedHasImage = false;

  let cachedCmdStateFor: EditorState | null = null;
  let cachedCmdState: EditorState | null = null;

  const currentLinkPolicy = (): string => `${settings.linkTarget()}\u0000${settings.linkRel()}`;
  const currentParsePolicy = (): string =>
    JSON.stringify([settings.images(), settings.linkSchemes(), settings.headingLevels(), taskListEnabled(), tableEnabled()]);

  let pendingSource: RichTextIngressSource | null = null;
  let pendingRemoved = 0;
  let pendingToken = 0;
  let destroyed = false;

  const flushPendingFilter = (expectedToken?: number): void => {
    if (expectedToken !== undefined && expectedToken !== pendingToken) return;
    const source = pendingSource;
    const removed = pendingRemoved;
    pendingSource = null;
    pendingRemoved = 0;
    if (!destroyed && source && removed > 0) callbacks.filtered(source, removed);
  };

  const beginPendingFilter = (source: RichTextIngressSource): void => {
    pendingSource = source;
    pendingRemoved = 0;
    const token = ++pendingToken;
    queueMicrotask(() => flushPendingFilter(token));
  };

  const sanitize = (html: string) => sanitizeRichTextHtmlExtended(purify, html, {
    images: settings.images(),
    linkSchemes: settings.linkSchemes(),
    document,
    taskList: taskListEnabled(),
    table: tableEnabled(),
  });

  const parseDoc = (html: string): { doc: PMNode; removed: number } => {
    const result = sanitize(html);
    return { doc: parser.parse(result.content), removed: result.removed };
  };

  const isEmptyDoc = (doc: PMNode): boolean =>
    doc.childCount === 1 && doc.firstChild!.type === nodes['paragraph'] && doc.firstChild!.content.size === 0;

  const serialize = (doc: PMNode): string => {
    const linkPolicy = currentLinkPolicy();
    if (doc === cachedHtmlDoc && linkPolicy === cachedHtmlLinkPolicy) return cachedHtml;
    if (linkPolicy !== htmlBlockCacheLinkPolicy) {
      htmlBlockCache = new WeakMap<PMNode, string>();
      htmlBlockCacheLinkPolicy = linkPolicy;
    }
    const html = isEmptyDoc(doc) ? '' : serializeRichTextDoc(doc, schemaSettings, htmlBlockCache);
    cachedHtmlDoc = doc;
    cachedHtmlLinkPolicy = linkPolicy;
    cachedHtml = html;
    return html;
  };

  const editableGuard = (command: Command): Command => (state, dispatch, view) =>
    settings.editable() ? command(state, dispatch, view) : false;

  /** Inserts plain text as a paste does: one paragraph per line that is not empty, since a saved line break in the text
   *  itself reads as a space. Code keeps its line breaks. */
  const insertPlainText = (state: EditorState, text: string): Transaction => {
    const { $from } = state.selection;
    if ($from.parent.type.spec.code) return state.tr.insertText(text.replace(/\r\n?/g, '\n'));
    const lines = text.split(/[\r\n]+/);
    if (lines.length === 1) return state.tr.insertText(text);
    const marks = state.storedMarks ?? $from.marks();
    const doc = nodes['doc']!.create(null, lines.map((line) =>
      nodes['paragraph']!.create(null, line ? schema.text(line, marks) : null)));
    // Open at both ends, so the first and the last line join the text around the selection.
    return state.tr.replaceSelection(doc.slice(1, doc.content.size - 1));
  };

  const insertHardBreak: Command = (state, dispatch) => {
    dispatch?.(state.tr.replaceSelectionWith(nodes['hard_break']!.create()).scrollIntoView());
    return true;
  };

  const buildInputRules = (): Plugin => {
    const { inputRules, wrappingInputRule, textblockTypeInputRule } = kit.inputrules;
    return inputRules({
      rules: [
        textblockTypeInputRule(/^(#{1,6})\s$/, nodes['heading']!, (match) => ({
          level: nearestHeadingLevel(match[1]!.length, parseHeadingLevels(settings.headingLevels())),
        })),
        wrappingInputRule(/^\s*>\s$/, nodes['blockquote']!),
        wrappingInputRule(/^\s*([-+*])\s$/, nodes['bullet_list']!),
        wrappingInputRule(
          /^(\d+)\.\s$/,
          nodes['ordered_list']!,
          (match) => ({ start: parseOrderedListStart(match[1]) }),
          (match, node) => {
            const parsed = Number(match[1]);
            return Number.isSafeInteger(parsed) && parsed >= 0 &&
              node.childCount + (node.attrs['start'] as number) === parsed;
          },
        ),
        textblockTypeInputRule(/^```$/, nodes['code_block']!),
      ],
    });
  };

  const guardedBaseKeymap: Record<string, Command> = {};
  for (const [key, command] of Object.entries(baseKeymap)) {
    guardedBaseKeymap[key] = key === 'Mod-a' ? command : editableGuard(command);
  }

  const hostPlugin = new kit.state.Plugin({
    props: {
      handleKeyDown: (_view, event) => callbacks.keydown(event),
      handleDOMEvents: {
        beforeinput: (view, event) => {
          // Synthetic intents (the host's cancelable `beforeinput` before a toolbar edit) are
          // announcements for listeners, not edits: claim them so no later plugin (the history
          // plugin runs undo on `historyUndo`) acts on them a second time.
          if (!event.isTrusted) return true;
          const inputType = (event as InputEvent).inputType;
          // Formatting comes from the toolbar and shortcuts only; the browser's own commands would
          // write markup the editor did not choose.
          if (inputType.startsWith('format')) {
            event.preventDefault();
            return true;
          }
          if (inputType === 'historyUndo' || inputType === 'historyRedo') {
            event.preventDefault();
            if (settings.editable()) (inputType === 'historyUndo' ? undo : redo)(view.state, view.dispatch);
            return true;
          }
          return false;
        },
        paste: (view, event) => {
          if (!settings.editable()) {
            event.preventDefault();
            return true;
          }
          if (callbacks.paste(event) || destroyed || !settings.editable()) {
            event.preventDefault();
            return true;
          }
          const data = event.clipboardData;
          if (data && data.files.length > 0 && !data.getData('text/html') && !data.getData('text/plain')) {
            event.preventDefault();
            return true;
          }
          if (view.composing) {
            event.preventDefault();
            if (!data) return true;
            const html = data.getData('text/html');
            const text = data.getData('text/plain');
            const inCode = Boolean(view.state.selection.$from.parent.type.spec.code);
            if (html && !inCode) {
              const result = sanitize(html);
              const slice: Slice = parser.parseSlice(result.content, { context: view.state.selection.$from });
              pendingSource = 'paste';
              pendingRemoved = result.removed;
              pendingToken++;
              view.dispatch(view.state.tr.replaceSelection(slice).scrollIntoView().setMeta('paste', true).setMeta('uiEvent', 'paste'));
              flushPendingFilter();
            } else if (text) {
              view.dispatch(insertPlainText(view.state, text).scrollIntoView().setMeta('paste', true).setMeta('uiEvent', 'paste'));
            }
            return true;
          }
          beginPendingFilter('paste');
          return false;
        },
        // A read-only cut only copies: ProseMirror's own handler would delete the selection.
        cut: () => !settings.editable(),
        dragover: (_view, event) => {
          const dt = event.dataTransfer;
          const carriesFiles =
            (dt?.files?.length ?? 0) > 0 ||
            Array.from(dt?.types ?? []).includes('Files') ||
            Array.from(dt?.items ?? []).some((item) => item.kind === 'file');
          if (!settings.editable() || carriesFiles) {
            event.preventDefault();
            if (dt) dt.dropEffect = 'none';
            return true;
          }
          return false;
        },
        drop: (view, event) => {
          if (!settings.editable() || (event.dataTransfer?.files?.length ?? 0) > 0) {
            event.preventDefault();
            return true;
          }
          if (!event.dataTransfer || !view.posAtCoords({ left: event.clientX, top: event.clientY })) {
            event.preventDefault();
            return true;
          }
          beginPendingFilter('drop');
          return false;
        },
        click: (_view, event) => {
          const anchor = event.composedPath().find((node): node is HTMLAnchorElement =>
            isElementNode(node) && node.localName === 'a');
          if (!anchor) return false;
          event.preventDefault();
          if (settings.disabled?.()) return true;
          const mod = isMac ? event.metaKey : event.ctrlKey;
          const href = safeLinkHrefWithin(anchor.getAttribute('href'), richTextLinkSchemes(settings.linkSchemes()));
          if (mod && href !== null) document.defaultView?.open(href, '_blank', 'noopener,noreferrer');
          return true;
        },
        mousedown: (view, event) =>
          taskListEnabled()
            ? handleTaskCheckboxMouseDown(view, event as MouseEvent, nodes, () => settings.editable(), API_META)
            : false,
      },
      transformPastedHTML: (html) => {
        const result = sanitize(html);
        pendingRemoved += result.removed;
        return richTextFragmentHtml(result.content);
      },
      handleDrop: (_view, event, slice) => {
        if (!settings.editable() || (event.dataTransfer?.files.length ?? 0) > 0) {
          pendingSource = null;
          pendingRemoved = 0;
          return true;
        }
        if (slice.size === 0) {
          flushPendingFilter();
          return true;
        }
        return false;
      },
    },
  });

  const splitTaskItem = createSplitTaskItemCommand(kit, nodes);
  const toggleTaskItem = toggleCurrentTaskItem(nodes);
  const tableNextCell = createTableCellNavigationCommand(kit, schema, nodes, 1);
  const tablePrevCell = createTableCellNavigationCommand(kit, schema, nodes, -1);
  const taskListCommand = createTaskListCommand(kit, nodes);

  const plugins = (): Plugin[] => [
    hostPlugin,
    kit.history.history(),
    ...(settings.inputRules() ? [buildInputRules()] : []),
    ...(settings.inputRules() && taskListEnabled() ? [createCheckedTaskInputRules(kit, nodes)] : []),
    kit.keymap.keymap({
      'Mod-z': editableGuard(undo),
      'Mod-Shift-z': editableGuard(redo),
      ...(isMac ? {} : { 'Mod-y': editableGuard(redo) }),
      Enter: editableGuard(chainCommands(splitListItem(nodes['list_item']!), splitTaskItem)),
      'Mod-Enter': editableGuard((state, dispatch, view) =>
        taskListEnabled() ? toggleTaskItem(state, dispatch, view) : false),
      'Shift-Enter': editableGuard(chainCommands(exitCode, insertHardBreak)),
      Tab: editableGuard(chainCommands(
        sinkListItem(nodes['list_item']!),
        sinkListItem(nodes['task_item']!),
        (state, dispatch, view) => (tableEnabled() ? tableNextCell(state, dispatch, view) : false),
      )),
      'Shift-Tab': editableGuard(chainCommands(
        liftListItem(nodes['list_item']!),
        liftListItem(nodes['task_item']!),
        (state, dispatch, view) => (tableEnabled() ? tablePrevCell(state, dispatch, view) : false),
      )),
      Backspace: editableGuard(kit.inputrules.undoInputRule),
    }),
    kit.keymap.keymap(guardedBaseKeymap),
  ];

  const createState = (doc: PMNode): EditorState => kit.state.EditorState.create({ doc, plugins: plugins() });

  const initial = initialHtml === ''
    ? { doc: schema.topNodeType.createAndFill()!, removed: 0 }
    : parseDoc(initialHtml);
  const initialCanonical = initialHtml === ''
    ? { html: '', removed: 0 }
    : { html: serialize(initial.doc), removed: initial.removed };
  cachedHtmlDoc = initial.doc;
  cachedHtmlLinkPolicy = currentLinkPolicy();
  appliedParsePolicy = currentParsePolicy();
  cachedHtml = initialCanonical.html;

  let rulesEnabled = settings.inputRules();
  let taskRulesEnabled = rulesEnabled && taskListEnabled();
  let lastEditable = settings.editable();

  let appliedAttributes: Record<string, string> = Object.create(null) as Record<string, string>;
  const syncDomAttributes = (dom: HTMLElement): void => {
    const next = settings.attributes();
    for (const key in appliedAttributes) {
      if (!(key in next)) {
        dom.removeAttribute(key);
        delete appliedAttributes[key];
      }
    }
    for (const key in next) {
      if (key === 'contenteditable' || key === 'class') continue;
      const value = next[key]!;
      if (appliedAttributes[key] !== value) {
        if (dom.getAttribute(key) !== value) dom.setAttribute(key, value);
        appliedAttributes[key] = value;
      }
    }
  };
  const clearDomAttributes = (dom: HTMLElement): void => {
    for (const key in appliedAttributes) {
      if (key === 'contenteditable' || key === 'class' || key === 'translate') continue;
      dom.removeAttribute(key);
    }
    appliedAttributes = Object.create(null) as Record<string, string>;
  };

  // The host renders the editable element itself; ProseMirror adopts it in place.
  // Non-contenteditable attributes are diff-synced directly onto `view.dom` rather than through
  // ProseMirror's `attributes` decoration, so toggling ARIA/native hints never forces a full
  // docView update or selection sync.
  const view: EditorView = new kit.view.EditorView({ mount }, {
    state: createState(initial.doc),
    editable: () => settings.editable(),
    nodeViews: {
      task_item: (node, editorView, getPos) =>
        createTaskItemNodeView(node, editorView, getPos, settings.editable, API_META),
    },
    dispatchTransaction(tr: Transaction) {
      const before = view.state;
      // An edit under different settings can mix policies. Only a full parse can certify the result.
      if (tr.docChanged && appliedParsePolicy !== currentParsePolicy()) appliedParsePolicy = null;
      updateState(before.apply(tr));
      if (pendingSource && (tr.getMeta('paste') || tr.getMeta('uiEvent') === 'drop')) {
        flushPendingFilter();
      }
      const insertRemoved = tr.getMeta(INSERT_REMOVED_META) as number | undefined;
      if (insertRemoved) callbacks.filtered('insert', insertRemoved);
      if (destroyed) return;
      if (tr.docChanged) {
        callbacks.documentChanged(tr.getMeta(API_META) ? 'api' : 'user');
      }
      if (destroyed) return;
      if (tr.docChanged || !before.selection.eq(view.state.selection) || tr.storedMarksSet) callbacks.selectionChanged();
    },
  });
  syncDomAttributes(view.dom);

  const updateState = (state: EditorState): void => {
    // The normalized selection retains its source document and undo history.
    cachedCmdStateFor = null;
    cachedCmdState = null;
    view.updateState(state);
  };

  /** A select-all starts in the document node itself; block commands need it in a text block. */
  const commandState = (state: EditorState): EditorState => {
    if (!(state.selection instanceof kit.state.AllSelection)) return state;
    if (cachedCmdStateFor === state && cachedCmdState) return cachedCmdState;
    const selection = kit.state.TextSelection.between(state.doc.resolve(0), state.doc.resolve(state.doc.content.size));
    const next = state.apply(state.tr.setSelection(selection));
    cachedCmdStateFor = state;
    cachedCmdState = next;
    return next;
  };

  const run = (command: Command): boolean =>
    command(commandState(view.state), (tr) => view.dispatch(tr.setMeta(API_META, true).scrollIntoView()), view);

  const markApplies = (state: EditorState, type: MarkType): boolean => {
    const { from, to, empty, $from } = state.selection;
    if (empty) return $from.parent.type.allowsMarkType(type);
    let applies = false;
    state.doc.nodesBetween(from, to, (node) => {
      if (applies) return false;
      if (node.inlineContent && node.type.allowsMarkType(type)) applies = true;
      return !applies;
    });
    return applies;
  };

  const markActive = (state: EditorState, type: MarkType): boolean => {
    const { from, to, empty, $from } = state.selection;
    if (empty) return Boolean(type.isInSet(state.storedMarks ?? $from.marks()));
    return state.doc.rangeHasMark(from, to, type);
  };

  const ancestor = ($pos: ResolvedPos, types: readonly NodeType[]): { node: PMNode; depth: number } | null => {
    for (let depth = $pos.depth; depth > 0; depth--) {
      const node = $pos.node(depth);
      if (types.includes(node.type)) return { node, depth };
    }
    return null;
  };

  const listTypes = [nodes['bullet_list']!, nodes['ordered_list']!, nodes['task_list']!];

  /** The text block the selection starts in (callers normalize `AllSelection` via `commandState`). */
  const firstTextblock = (state: EditorState): PMNode | null =>
    state.selection.$from.parent.isTextblock ? state.selection.$from.parent : null;

  const linkRange = (state: EditorState): { from: number; to: number } | null => {
    const { $from, from, to, empty } = state.selection;
    const link = marks['link']!;
    if (!empty) return state.doc.rangeHasMark(from, to, link) ? { from, to } : null;
    const parent = $from.parent;
    const index = $from.index();
    const at = parent.maybeChild(index);
    const before = $from.textOffset === 0 && index > 0 ? parent.child(index - 1) : at;
    const anchor = at && link.isInSet(at.marks) ? at : before && link.isInSet(before.marks) ? before : null;
    if (!anchor) return null;
    const mark = link.isInSet(anchor.marks)!;
    let start = index;
    let end = index;
    if (anchor === before && anchor !== at) start = end = index - 1;
    while (start > 0 && mark.isInSet(parent.child(start - 1).marks)) start--;
    while (end < parent.childCount - 1 && mark.isInSet(parent.child(end + 1).marks)) end++;
    let pos = $from.start();
    for (let i = 0; i < start; i++) pos += parent.child(i).nodeSize;
    let endPos = pos;
    for (let i = start; i <= end; i++) endPos += parent.child(i).nodeSize;
    return { from: pos, to: endPos };
  };

  const headingCommand = (level?: number): Command => (state, dispatch) => {
    const levels = parseHeadingLevels(settings.headingLevels());
    const block = firstTextblock(state);
    const current = block && block.type === nodes['heading'] ? (block.attrs['level'] as number) : 0;
    let next: number | null;
    if (level !== undefined) {
      if (!levels.includes(level)) return false;
      next = current === level ? null : level;
    } else {
      const index = levels.indexOf(current);
      next = current === 0 ? levels[0]! : index >= 0 && index + 1 < levels.length ? levels[index + 1]! : null;
    }
    return next === null
      ? setBlockType(nodes['paragraph']!)(state, dispatch)
      : setBlockType(nodes['heading']!, { level: next })(state, dispatch);
  };

  const listCommand = (type: NodeType): Command => (state, dispatch, editorView) => {
    const found = ancestor(state.selection.$from, listTypes);
    if (found && found.node.type === type) return liftListItem(nodes['list_item']!)(state, dispatch, editorView);
    if (found) {
      if (dispatch) {
        const pos = state.selection.$from.before(found.depth);
        if (found.node.type === nodes['task_list']) {
          const items: PMNode[] = [];
          found.node.forEach((child) => {
            items.push(nodes['list_item']!.create(null, child.content));
          });
          const replacement = type.create(type === nodes['ordered_list'] ? { start: 1 } : null, items);
          const tr = state.tr.replaceWith(pos, pos + found.node.nodeSize, replacement);
          const relOffset = Math.max(1, Math.min(state.selection.from - pos, replacement.nodeSize - 1));
          tr.setSelection(kit.state.TextSelection.near(tr.doc.resolve(pos + relOffset), 1));
          dispatch(tr);
        } else {
          dispatch(state.tr.setNodeMarkup(pos, type, type === nodes['ordered_list'] ? { start: 1 } : null));
        }
      }
      return true;
    }
    return wrapInList(type)(state, dispatch, editorView);
  };

  const quoteCommand: Command = (state, dispatch, editorView) =>
    ancestor(state.selection.$from, [nodes['blockquote']!])
      ? lift(state, dispatch)
      : wrapIn(nodes['blockquote']!)(state, dispatch, editorView);

  const codeBlockCommand: Command = (state, dispatch) =>
    firstTextblock(state)?.type === nodes['code_block']
      ? setBlockType(nodes['paragraph']!)(state, dispatch)
      : setBlockType(nodes['code_block']!)(state, dispatch);

  const ruleCommand: Command = (state, dispatch) => {
    // The document itself holds any block, so a rule always fits.
    dispatch?.(state.tr.replaceSelectionWith(nodes['horizontal_rule']!.create()));
    return true;
  };

  const clearCommand: Command = (state, dispatch) => {
    const { from, to, empty, $from } = state.selection;
    if (empty) {
      if (!(state.storedMarks ?? $from.marks()).length) return false;
      dispatch?.(state.tr.setStoredMarks([]));
      return true;
    }
    const any = allMarks.some((type) => state.doc.rangeHasMark(from, to, type));
    if (!any) return false;
    dispatch?.(state.tr.removeMark(from, to));
    return true;
  };

  const linkCommand = (href: string): Command => (state, dispatch) => {
    const link = marks['link']!;
    const { from, to, empty } = state.selection;
    if (!markApplies(state, link)) return false;
    const range = linkRange(state);
    const mark = link.create({ href });
    if (empty && !range) {
      dispatch!(state.tr.insert(from, schema.text(href, [mark])));
      return true;
    }
    const start = range && empty ? range.from : from;
    const end = range && empty ? range.to : to;
    dispatch!(state.tr.removeMark(start, end, link).addMark(start, end, mark));
    return true;
  };

  const command = (action: RichTextAction, options: RichTextFormatOptions = {}): Command | null => {
    switch (action) {
      case 'bold': return toggleMark(marks['strong']!);
      case 'italic': return toggleMark(marks['em']!);
      case 'underline': return toggleMark(marks['underline']!);
      case 'strikethrough': return toggleMark(marks['strike']!);
      case 'code': return toggleMark(marks['code']!);
      case 'heading': return headingCommand(options.level);
      case 'quote': return quoteCommand;
      case 'bulleted-list': return listCommand(nodes['bullet_list']!);
      case 'numbered-list': return listCommand(nodes['ordered_list']!);
      case 'task-list': return taskListEnabled() ? taskListCommand : null;
      case 'table': return tableEnabled() ? createTableCommand(kit, schema, nodes, options) : null;
      case 'code-block': return codeBlockCommand;
      case 'horizontal-rule': return ruleCommand;
      case 'clear-formatting': return clearCommand;
      case 'link': return options.href ? linkCommand(options.href) : null;
      case 'undo': return undo;
      case 'redo': return redo;
      default: return null;
    }
  };

  const leafText = (leaf: PMNode): string => (leaf.type === nodes['hard_break'] ? '\n' : '');
  const textBetween = (doc: PMNode, from: number, to: number): string =>
    doc.textBetween(from, to, '\n', leafText);

  const blockTextEntry = (child: PMNode): { readonly text: string; readonly contributes: boolean } => {
    const cached = blockTextCache.get(child);
    if (cached !== undefined) return cached;
    let entry: { readonly text: string; readonly contributes: boolean };
    if (child.isTextblock) {
      const text = child.childCount === 0
        ? ''
        : child.childCount === 1 && child.firstChild!.isText
          ? child.firstChild!.text!
          : child.textBetween(0, child.content.size, '\n', leafText);
      entry = { text, contributes: true };
    } else if (child.isLeaf) {
      const text = leafText(child);
      entry = { text, contributes: text.length > 0 };
    } else {
      let hasTextblock = false;
      child.descendants((node) => {
        if (node.isTextblock || (node.isBlock && node.isLeaf && leafText(node).length > 0)) {
          hasTextblock = true;
          return false;
        }
        return !hasTextblock;
      });
      entry = hasTextblock
        ? { text: child.textBetween(0, child.content.size, '\n', leafText), contributes: true }
        : { text: '', contributes: false };
    }
    blockTextCache.set(child, entry);
    return entry;
  };

  const fullDocText = (doc: PMNode): string => {
    if (doc === cachedTextDoc) return cachedText;
    if (isEmptyDoc(doc)) {
      cachedTextDoc = doc;
      cachedText = '';
      return '';
    }
    const count = doc.childCount;
    let text: string;
    if (count === 1) {
      text = blockTextEntry(doc.firstChild!).text;
    } else {
      const parts: string[] = [];
      for (let i = 0; i < count; i++) {
        const entry = blockTextEntry(doc.child(i));
        if (entry.contributes) parts.push(entry.text);
      }
      text = parts.join('\n');
    }
    cachedTextDoc = doc;
    cachedText = text;
    return text;
  };

  const docHasImage = (doc: PMNode): boolean => {
    if (doc === cachedImageDoc) return cachedHasImage;
    let found = false;
    doc.descendants((node) => {
      if (node.type === nodes['image']) found = true;
      return !found;
    });
    cachedImageDoc = doc;
    cachedHasImage = found;
    return found;
  };

  const docHasContent = (doc: PMNode): boolean => {
    if (isEmptyDoc(doc)) return false;
    if (doc === cachedTextDoc) return cachedText.trim() !== '' || docHasImage(doc);
    let found = false;
    doc.descendants((node) => {
      if (node.type === nodes['image']) {
        found = true;
        return false;
      }
      if (node.isText && node.text && /\S/.test(node.text)) {
        found = true;
        return false;
      }
      return !found;
    });
    return found;
  };

  const rectAround = (from: number, to: number): DOMRect | null => {
    const DOMRectCtor = document.defaultView?.DOMRect;
    if (!DOMRectCtor) return null;
    try {
      const start = view.coordsAtPos(from);
      const end = to === from ? start : view.coordsAtPos(to);
      const left = Math.min(start.left, end.left);
      const top = Math.min(start.top, end.top);
      return new DOMRectCtor(left, top, Math.max(start.right, end.right) - left, Math.max(start.bottom, end.bottom) - top);
    } catch {
      return null;
    }
  };

  return {
    dom: view.dom,
    initial: initialCanonical,
    setContent(html, options) {
      const parsePolicy = currentParsePolicy();
      const linkPolicy = currentLinkPolicy();
      if (
        options?.onlyIfChanged &&
        view.state.doc === cachedHtmlDoc &&
        linkPolicy === cachedHtmlLinkPolicy &&
        parsePolicy === appliedParsePolicy &&
        html === cachedHtml
      ) {
        return { html: cachedHtml, removed: 0, changed: false };
      }
      const { doc, removed } = parseDoc(html);
      if (options?.onlyIfChanged && doc.eq(view.state.doc)) {
        const currentHtml = serialize(view.state.doc);
        appliedParsePolicy = parsePolicy;
        return { html: currentHtml, removed, changed: false };
      }
      const serialized = serialize(doc);
      cachedHtmlDoc = doc;
      cachedHtmlLinkPolicy = linkPolicy;
      appliedParsePolicy = parsePolicy;
      cachedHtml = serialized;
      updateState(createState(doc));
      syncDomAttributes(view.dom);
      return { html: serialized, removed, changed: true };
    },
    getHtml: () => serialize(view.state.doc),
    isEmpty: () => isEmptyDoc(view.state.doc),
    hasContent: () => docHasContent(view.state.doc),
    getText: () => fullDocText(view.state.doc),
    hasImage: () => docHasImage(view.state.doc),
    apply(action, options) {
      const cmd = command(action, options);
      return cmd ? run(cmd) : false;
    },
    isActive(action) {
      const state = commandState(view.state);
      const $from = state.selection.$from;
      switch (action) {
        case 'bold': return markActive(state, marks['strong']!);
        case 'italic': return markActive(state, marks['em']!);
        case 'underline': return markActive(state, marks['underline']!);
        case 'strikethrough': return markActive(state, marks['strike']!);
        case 'code': return markActive(state, marks['code']!);
        case 'link': return linkRange(state) !== null;
        case 'heading': return firstTextblock(state)?.type === nodes['heading'];
        case 'code-block': return firstTextblock(state)?.type === nodes['code_block'];
        case 'quote': return ancestor($from, [nodes['blockquote']!]) !== null;
        case 'bulleted-list': return ancestor($from, listTypes)?.node.type === nodes['bullet_list'];
        case 'numbered-list': return ancestor($from, listTypes)?.node.type === nodes['ordered_list'];
        case 'task-list': return taskListEnabled() && isInTaskList(state, nodes);
        case 'table': return tableEnabled() && isInTable(state, nodes);
        default: return false;
      }
    },
    canApply(action, options) {
      if (action === 'undo') return undoDepth(view.state) > 0;
      if (action === 'redo') return redoDepth(view.state) > 0;
      if (action === 'link') return markApplies(view.state, marks['link']!);
      const cmd = command(action, options);
      return cmd ? cmd(commandState(view.state), undefined, view) : false;
    },
    linkHref() {
      const range = linkRange(view.state);
      if (!range) return null;
      let href: string | null = null;
      view.state.doc.nodesBetween(range.from, range.to, (node) => {
        const mark = marks['link']!.isInSet(node.marks);
        if (mark && href === null) href = mark.attrs['href'] as string;
      });
      return href;
    },
    removeLink() {
      return run((state, dispatch) => {
        const range = linkRange(state);
        if (!range) return false;
        dispatch?.(state.tr.removeMark(range.from, range.to, marks['link']!));
        return true;
      });
    },
    insert(content, as) {
      if (as === 'text') return run((state, dispatch) => {
        dispatch?.(insertPlainText(state, content));
        return true;
      });
      const result = sanitize(content);
      const slice: Slice = parser.parseSlice(result.content);
      return run((state, dispatch) => {
        dispatch?.(state.tr.replaceSelection(slice).setMeta(INSERT_REMOVED_META, result.removed));
        return true;
      });
    },
    selectAll() {
      view.dispatch(view.state.tr.setSelection(new kit.state.AllSelection(view.state.doc)));
    },
    selectedText() {
      const { from, to } = view.state.selection;
      if (from === to) return '';
      if (from === 0 && to === view.state.doc.content.size) return fullDocText(view.state.doc);
      return textBetween(view.state.doc, from, to);
    },
    isSelectionEmpty: () => view.state.selection.empty,
    selectionRange: () => [view.state.selection.from, view.state.selection.to] as const,
    selectionRect() {
      const { from, to } = view.state.selection;
      return rectAround(from, to);
    },
    textBeforeCaret(max) {
      const { $from, empty } = view.state.selection;
      if (!empty) return '';
      const start = Math.max($from.start(), $from.pos - Math.max(0, max));
      return textBetween(view.state.doc, start, $from.pos);
    },
    caretRect() {
      const { head } = view.state.selection;
      return rectAround(head, head);
    },
    textAfterCaret(max) {
      const { $from, empty } = view.state.selection;
      if (!empty) return '';
      return textBetween(view.state.doc, $from.pos, Math.min($from.end(), $from.pos + Math.max(0, max)));
    },
    replaceBeforeCaret(length, text, lengthAfter = 0) {
      return run((state, dispatch) => {
        const { $from, empty } = state.selection;
        const start = $from.pos - length;
        const end = $from.pos + lengthAfter;
        if (!empty || length < 0 || lengthAfter < 0 || start < $from.start() || end > $from.end()) return false;
        const tr = state.tr.insertText(text, start, end);
        // Mapping keeps a caret at the start of the replaced range before the new text.
        if (lengthAfter > 0) tr.setSelection(kit.state.TextSelection.create(tr.doc, start + text.length));
        dispatch?.(tr);
        return true;
      });
    },
    syncAttributes() {
      syncDomAttributes(view.dom);
    },
    refresh() {
      syncDomAttributes(view.dom);
      const enabled = settings.inputRules();
      const nextTaskRules = enabled && taskListEnabled();
      const nextEditable = settings.editable();
      if (enabled !== rulesEnabled || nextTaskRules !== taskRulesEnabled) {
        rulesEnabled = enabled;
        taskRulesEnabled = nextTaskRules;
        lastEditable = nextEditable;
        updateState(view.state.reconfigure({ plugins: plugins() }));
      } else if (nextEditable !== lastEditable) {
        lastEditable = nextEditable;
        // Re-runs the `editable` prop without touching unrelated DOM attributes.
        view.setProps({});
      }
    },
    focus: () => view.focus(),
    destroy() {
      destroyed = true;
      pendingSource = null;
      pendingRemoved = 0;
      pendingToken++;
      cachedHtmlDoc = null;
      cachedTextDoc = null;
      cachedImageDoc = null;
      cachedCmdStateFor = null;
      cachedCmdState = null;
      clearDomAttributes(view.dom);
      view.destroy();
    },
  };
}
