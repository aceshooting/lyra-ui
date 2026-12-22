/**
 * Registers `<lr-live-chat>` and its chat chrome; the pickers, layout, dialog and `lr-gen-view`
 * register on first use. Import this module once (it has side effects); import
 * `live-chat.class.js` for the class alone.
 */
import '@aceshooting/lyra-ui/components/lr-button.js';
import '@aceshooting/lyra-ui/components/lr-chat-composer.js';
import '@aceshooting/lyra-ui/components/lr-chat-message.js';
import '@aceshooting/lyra-ui/components/lr-chat-viewport.js';
import '@aceshooting/lyra-ui/components/lr-suggestion-chips.js';
import '@aceshooting/lyra-ui/components/lr-typing-indicator.js';
import { defineElement } from '@aceshooting/lyra-ui/utilities/prefix.js';
import { LyraLiveChatElement } from './live-chat.class.js';

defineElement('live-chat', LyraLiveChatElement);

export { LyraLiveChatElement } from './live-chat.class.js';
export type { LiveCatalogSource, LiveChatMode, LiveExportFormat, LivePromptSource, LiveQuickTool, LiveToolResultView, LiveToolStep, LiveTurnDetail, LiveViewElement, LiveViewOptions, LyraLiveChatEventMap } from './live-chat.class.js';
