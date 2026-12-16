// Lean entry for a prompt input without model, voice, source, queue or suggestion data.
// Import each corresponding child registration entry when supplying that data; suggestions
// (`mentionItems`, `commandItems`) need `lr-mention-popover.js`.
export * from './prompt-input.class.js';
import { LyraPromptInput } from './prompt-input.class.js';
import { defineElement } from '../../../internal/prefix.js';
import '../../lr-attachment-chip.js';
import '../../lr-attachment-trigger.js';
import '../../lr-chat-composer.js';

defineElement('prompt-input', LyraPromptInput);
