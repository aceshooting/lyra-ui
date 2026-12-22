import { sweepIconCentring } from '../test/icon-centring.js';

sweepIconCentring('agent tools and conversation', 14, [
  () => import('./components/agent-tools/artifact-panel/artifact-panel.stories.js'),
  () => import('./components/agent-tools/prompt-studio/prompt-studio.stories.js'),
  () => import('./components/agent-tools/trace-tree/trace-tree.stories.js'),
  () => import('./components/agent-tools/tool-result-dialog/tool-result-dialog.stories.js'),
  () => import('./components/agent-tools/tool-select-dialog/tool-select-dialog.stories.js'),
  () => import('./components/conversation/chat-composer/chat-composer.stories.js'),
  () => import('./components/conversation/chat-viewport/chat-viewport.stories.js'),
  () => import('./components/conversation/push-to-talk/push-to-talk.stories.js'),
  () => import('./components/conversation/thread-list/thread-list.stories.js'),
  () => import('./components/conversation/voice-picker/voice-picker.stories.js'),
  () => import('./components/conversation/conversation-item/conversation-item.stories.js'),
  () => import('./components/conversation/generation-metrics/generation-metrics.stories.js'),
  () => import('./components/conversation/message-feedback/message-feedback.stories.js'),
  () => import('./components/conversation/branch-picker/branch-picker.stories.js'),
  () => import('./components/conversation/chat-message/chat-message.stories.js'),
  () => import('./components/conversation/code-block/code-block-core.stories.js'),
  () => import('./components/conversation/code-block/code-block.stories.js'),
]);
