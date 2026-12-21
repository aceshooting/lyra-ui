import type { PromptStudioMessage, PromptStudioVersion } from '../src/components/lr-prompt-studio.js';

export const messages: PromptStudioMessage[] = [
  { id: 'system', role: 'system', content: 'Answer for {{audience}}.' },
  { id: 'user', role: 'user', content: 'Explain retrieval.' },
];

export const versions: PromptStudioVersion[] = [{ id: 'v1', label: 'Production', messages }];

export const reorderMessages: PromptStudioMessage[] = [
  { id: 'system', role: 'system', content: 'Define the answer.' },
  { id: 'user', role: 'user', content: 'Explain the tradeoff.' },
  { id: 'assistant', role: 'assistant', content: 'I will compare both options.' },
];
