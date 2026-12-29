/**
 * Static custom-element tag handles shared across `<lr-live-chat>` templates, derived from
 * `@aceshooting/lyra-ui`'s `tag()` helper so child templates never hardcode the `lr-` prefix.
 */
import { unsafeStatic } from 'lit/static-html.js';
import { tag } from '@aceshooting/lyra-ui/utilities/prefix.js';

export const buttonTag = unsafeStatic(tag('button'));
export const chatComposerTag = unsafeStatic(tag('chat-composer'));
export const chatMessageTag = unsafeStatic(tag('chat-message'));
export const chatViewportTag = unsafeStatic(tag('chat-viewport'));
export const checkboxTag = unsafeStatic(tag('checkbox'));
export const copyButtonTag = unsafeStatic(tag('copy-button'));
export const detailsTag = unsafeStatic(tag('details'));
export const dialogTag = unsafeStatic(tag('dialog'));
export const dropdownTag = unsafeStatic(tag('dropdown'));
export const dropdownItemTag = unsafeStatic(tag('dropdown-item'));
export const exportButtonTag = unsafeStatic(tag('export-button'));
export const genViewTag = unsafeStatic(tag('gen-view'));
export const iconButtonTag = unsafeStatic(tag('icon-button'));
export const iconTag = unsafeStatic(tag('icon'));
export const inputTag = unsafeStatic(tag('input'));
export const optionTag = unsafeStatic(tag('option'));
export const segmentedTag = unsafeStatic(tag('segmented'));
export const selectTag = unsafeStatic(tag('select'));
export const splitPanelTag = unsafeStatic(tag('split-panel'));
export const suggestionChipsTag = unsafeStatic(tag('suggestion-chips'));
export const thinkingPanelTag = unsafeStatic(tag('thinking-panel'));
export const tooltipTag = unsafeStatic(tag('tooltip'));
export const typingIndicatorTag = unsafeStatic(tag('typing-indicator'));
