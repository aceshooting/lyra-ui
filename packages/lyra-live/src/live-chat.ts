/**
 * Registers `<lr-live-chat>` and its initial chat shell (composer and viewport); buttons, messages,
 * typing indicators, chips, pickers, layout, dialogs and `lr-gen-view` register on first use.
 * Import this module once (it has side effects); import `live-chat.class.js` for the class alone.
 */
import '@aceshooting/lyra-ui/components/lr-chat-composer.js';
import '@aceshooting/lyra-ui/components/lr-chat-viewport.js';
import { defineElement } from '@aceshooting/lyra-ui/utilities/prefix.js';
import { LyraLiveChatElement } from './live-chat.class.js';

defineElement('live-chat', LyraLiveChatElement);

export { LyraLiveChatElement } from './live-chat.class.js';
export type { LiveCatalogSource, LiveChatMode, LiveExportFormat, LivePromptSource, LiveQuickTool, LiveToolResultView, LiveToolStep, LiveTurnDetail, LiveViewElement, LiveViewOptions, LyraLiveChatEventMap } from './live-chat.class.js';
