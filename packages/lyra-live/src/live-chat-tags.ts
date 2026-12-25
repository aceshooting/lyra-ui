/**
 * Static custom-element tag handles shared across `<lr-live-chat>` templates, derived from
 * `@aceshooting/lyra-ui`'s `tag()` helper so child templates never hardcode the `lr-` prefix.
 */
import { unsafeStatic, type StaticValue } from 'lit/static-html.js';
import { tag } from '@aceshooting/lyra-ui/utilities/prefix.js';

/** Static Lit tag handles for every custom element rendered inside `<lr-live-chat>`. */
export interface LiveChatTags {
  readonly button: StaticValue;
  readonly chatComposer: StaticValue;
  readonly chatMessage: StaticValue;
  readonly chatViewport: StaticValue;
  readonly checkbox: StaticValue;
  readonly copyButton: StaticValue;
  readonly details: StaticValue;
  readonly dialog: StaticValue;
  readonly dropdown: StaticValue;
  readonly dropdownItem: StaticValue;
  readonly exportButton: StaticValue;
  readonly genView: StaticValue;
  readonly iconButton: StaticValue;
  readonly input: StaticValue;
  readonly option: StaticValue;
  readonly segmented: StaticValue;
  readonly select: StaticValue;
  readonly splitPanel: StaticValue;
  readonly suggestionChips: StaticValue;
  readonly tooltip: StaticValue;
  readonly typingIndicator: StaticValue;
}

/** Build static tag handles with `resolveTag` (defaults to `@aceshooting/lyra-ui`'s `tag`). */
export function liveChatTags(resolveTag: (name: string) => string = tag): LiveChatTags {
  return {
    button: unsafeStatic(resolveTag('button')),
    chatComposer: unsafeStatic(resolveTag('chat-composer')),
    chatMessage: unsafeStatic(resolveTag('chat-message')),
    chatViewport: unsafeStatic(resolveTag('chat-viewport')),
    checkbox: unsafeStatic(resolveTag('checkbox')),
    copyButton: unsafeStatic(resolveTag('copy-button')),
    details: unsafeStatic(resolveTag('details')),
    dialog: unsafeStatic(resolveTag('dialog')),
    dropdown: unsafeStatic(resolveTag('dropdown')),
    dropdownItem: unsafeStatic(resolveTag('dropdown-item')),
    exportButton: unsafeStatic(resolveTag('export-button')),
    genView: unsafeStatic(resolveTag('gen-view')),
    iconButton: unsafeStatic(resolveTag('icon-button')),
    input: unsafeStatic(resolveTag('input')),
    option: unsafeStatic(resolveTag('option')),
    segmented: unsafeStatic(resolveTag('segmented')),
    select: unsafeStatic(resolveTag('select')),
    splitPanel: unsafeStatic(resolveTag('split-panel')),
    suggestionChips: unsafeStatic(resolveTag('suggestion-chips')),
    tooltip: unsafeStatic(resolveTag('tooltip')),
    typingIndicator: unsafeStatic(resolveTag('typing-indicator')),
  };
}

const tags = liveChatTags();

export const buttonTag = tags.button;
export const chatComposerTag = tags.chatComposer;
export const chatMessageTag = tags.chatMessage;
export const chatViewportTag = tags.chatViewport;
export const checkboxTag = tags.checkbox;
export const copyButtonTag = tags.copyButton;
export const detailsTag = tags.details;
export const dialogTag = tags.dialog;
export const dropdownTag = tags.dropdown;
export const dropdownItemTag = tags.dropdownItem;
export const exportButtonTag = tags.exportButton;
export const genViewTag = tags.genView;
export const iconButtonTag = tags.iconButton;
export const inputTag = tags.input;
export const optionTag = tags.option;
export const segmentedTag = tags.segmented;
export const selectTag = tags.select;
export const splitPanelTag = tags.splitPanel;
export const suggestionChipsTag = tags.suggestionChips;
export const tooltipTag = tags.tooltip;
export const typingIndicatorTag = tags.typingIndicator;
