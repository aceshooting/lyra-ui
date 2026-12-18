/**
 * Registers `<lr-live-chat>` and every Lyra UI and lyra-gen element it renders. Import this module
 * once (it has side effects); import `live-chat.class.js` for the class alone.
 */
import '@aceshooting/lyra-ui/components/lr-button.js';
import '@aceshooting/lyra-ui/components/lr-chat-composer.js';
import '@aceshooting/lyra-ui/components/lr-chat-message.js';
import '@aceshooting/lyra-ui/components/lr-chat-viewport.js';
import '@aceshooting/lyra-ui/components/lr-checkbox.js';
import '@aceshooting/lyra-ui/components/lr-details.js';
import '@aceshooting/lyra-ui/components/lr-dialog.js';
import '@aceshooting/lyra-ui/components/lr-export-button.js';
import '@aceshooting/lyra-ui/components/lr-input.js';
import '@aceshooting/lyra-ui/components/lr-option.js';
import '@aceshooting/lyra-ui/components/lr-select.js';
import '@aceshooting/lyra-ui/components/lr-split-panel.js';
import '@aceshooting/lyra-ui/components/lr-suggestion-chips.js';
import '@aceshooting/lyra-ui/components/lr-typing-indicator.js';
import '@aceshooting/lyra-gen/gen-view.js';
import { defineElement } from '@aceshooting/lyra-ui/utilities/prefix.js';
import { LyraLiveChatElement } from './live-chat.class.js';

defineElement('live-chat', LyraLiveChatElement);

export { LyraLiveChatElement } from './live-chat.class.js';
export type { LiveChatMode, LiveExportFormat, LivePromptSource, LiveQuickTool, LiveToolResultView, LiveToolStep, LiveTurnDetail, LiveViewElement, LiveViewOptions, LyraLiveChatEventMap } from './live-chat.class.js';
